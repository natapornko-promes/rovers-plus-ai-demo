// ROVERs PLUS AI — Demo web server (Node.js 22+, ไม่ต้องติดตั้งแพ็กเกจเพิ่ม)
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const Core = require('../shared/core.js');

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const SHARED_DIR = path.join(__dirname, '..', 'shared');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const MAX_UPLOAD = Number(process.env.MAX_UPLOAD_MB || 10) * 1024 * 1024;
const DIFY_API_URL = (process.env.DIFY_API_URL || '').replace(/\/$/, '');
const DIFY_API_KEY = process.env.DIFY_API_KEY || '';
const DEMO_PASSCODE = process.env.DEMO_PASSCODE || '';

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- SQLite store ----------
const db = new DatabaseSync(path.join(DATA_DIR, 'rovers-demo.db'));
db.exec(`PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS docs (
  coll TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (coll, id));
CREATE INDEX IF NOT EXISTS docs_coll ON docs(coll);`);
const qAll = db.prepare('SELECT json FROM docs WHERE coll = ?');
const qGet = db.prepare('SELECT json FROM docs WHERE coll = ? AND id = ?');
const qPut = db.prepare('INSERT INTO docs (coll, id, json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(coll, id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at');
const qDel = db.prepare('DELETE FROM docs WHERE coll = ? AND id = ?');
const store = {
  async all(coll) { return qAll.all(coll).map((r) => JSON.parse(r.json)); },
  async get(coll, id) { const r = qGet.get(coll, String(id)); return r ? JSON.parse(r.json) : null; },
  async put(coll, doc) { qPut.run(coll, String(doc.id), JSON.stringify(doc), Date.now()); },
  async remove(coll, id) { qDel.run(coll, String(id)); }
};
const handlers = Core.makeHandlers(store);

// คำสั่งทีละคำสั่ง เพื่อไม่ให้การเขียนชนกัน
let chain = Promise.resolve();
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

// ---------- Dify (ไม่บังคับ) ----------
async function difyChat(question, ctx) {
  const res = await fetch(DIFY_API_URL + '/chat-messages', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + DIFY_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ inputs: { application: ctx || '' }, query: String(question).slice(0, 2000), response_mode: 'blocking', user: 'rovers-demo' }),
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error('Dify ' + res.status);
  const j = await res.json();
  return j.answer || '';
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf', '.json': 'application/json', '.ico': 'image/x-icon', '.webp': 'image/webp' };
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN' };

function send(res, code, body, type) {
  res.writeHead(code, Object.assign({ 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC));
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error('ไฟล์ใหญ่เกินกำหนด'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function serveFile(res, base, rel) {
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base)) return send(res, 403, { error: 'forbidden' });
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: 'not found' });
    const ext = path.extname(p).toLowerCase();
    const headers = Object.assign({ 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' }, SEC);
    if (base === UPLOAD_DIR && !['.pdf', '.png', '.jpg', '.jpeg', '.webp'].includes(ext)) { headers['Content-Disposition'] = 'attachment'; headers['Content-Security-Policy'] = "default-src 'none'; sandbox"; }
    res.writeHead(200, headers);
    fs.createReadStream(p).pipe(res);
  });
}
function authed(req) {
  if (!DEMO_PASSCODE) return true;
  const c = String(req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith('demo_pass='));
  return c && decodeURIComponent(c.slice(10)) === DEMO_PASSCODE;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (p === '/healthz') return send(res, 200, { ok: true });
    if (p === '/api/login' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req, 4096)).toString() || '{}');
      if (!DEMO_PASSCODE || body.passcode === DEMO_PASSCODE) {
        res.setHeader('Set-Cookie', 'demo_pass=' + encodeURIComponent(DEMO_PASSCODE) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800');
        return send(res, 200, { ok: true });
      }
      return send(res, 401, { error: 'รหัสไม่ถูกต้อง' });
    }
    if (p.startsWith('/api/') && !authed(req)) return send(res, 401, { error: 'login', needLogin: true });
    if (p === '/api/config') return send(res, 200, { mode: 'server', dify: !!(DIFY_API_URL && DIFY_API_KEY) });
    if (p === '/api/version') { const v = await store.get('meta', 'version'); return send(res, 200, { v: v ? v.v : 0 }); }
    if (p === '/api/rpc' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req, 2 * 1024 * 1024)).toString() || '{}');
      const fn = handlers[body.action];
      if (!fn || body.action === 'constructor') return send(res, 404, { error: 'ไม่รู้จักคำสั่ง ' + body.action });
      if (body.action === 'chat' && DIFY_API_URL && DIFY_API_KEY) {
        try {
          const app = body.payload && body.payload.appId ? await store.get('apps', body.payload.appId) : null;
          const ctx = app ? JSON.stringify({ id: app.id, fta: app.fta, hs: app.hs, dest: app.dest, ai: app.ai && { pass: app.ai.pass, rvc: app.ai.rvc, conf: app.ai.conf, reasons: app.ai.reasons } }) : '';
          return send(res, 200, { answer: await difyChat(body.payload.question, ctx), source: 'dify' });
        } catch (e) { console.error('Dify error:', e.message); }
      }
      const out = await serial(() => fn(body.payload || {}));
      return send(res, 200, out);
    }
    if (p === '/api/upload' && req.method === 'POST') {
      const name = String(url.searchParams.get('name') || 'file').replace(/[^\w.\-\u0E00-\u0E7F ]/g, '_').slice(0, 120);
      const buf = await readBody(req, MAX_UPLOAD);
      const id = crypto.randomUUID();
      const ext = path.extname(name).toLowerCase();
      fs.writeFileSync(path.join(UPLOAD_DIR, id + ext), buf);
      return send(res, 200, { name, size: buf.length, url: '/uploads/' + id + ext });
    }
    if (p.startsWith('/uploads/')) { if (!authed(req)) return send(res, 401, { error: 'login' }); return serveFile(res, UPLOAD_DIR, decodeURIComponent(p.slice(9))); }
    if (p === '/core.js') return serveFile(res, SHARED_DIR, 'core.js');
    if (p === '/' || p === '/index.html') return serveFile(res, PUBLIC_DIR, 'index.html');
    return serveFile(res, PUBLIC_DIR, decodeURIComponent(p.slice(1)));
  } catch (e) {
    send(res, e.status || 500, { error: e.message || 'error' });
  }
});

(async () => {
  const companies = await store.all('companies');
  if (!companies.length) { await handlers.reset({}); console.log('ตั้งค่าข้อมูล Demo เริ่มต้นแล้ว'); }
  server.listen(PORT, () => console.log('ROVERs PLUS AI Demo พร้อมใช้ที่ http://localhost:' + PORT + (DIFY_API_URL ? ' (เชื่อมต่อ Dify)' : ' (AI จำลอง)')));
})();
