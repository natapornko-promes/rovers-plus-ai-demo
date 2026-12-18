/* ROVERs PLUS AI — Demo web app (ฝั่งหน้าจอ)
 * ทำงานได้ทั้งกับเซิร์ฟเวอร์ Node.js (Docker) และในลิงก์ Claude (ผ่าน window.ROVERS_API)
 */
(function () {
  'use strict';
  const C = window.RoversCore;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDT = (ts) => ts ? new Date(ts).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const fmtD = (ts) => ts ? new Date(ts).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const N = (n) => C.fmtN(n);
  const daysLeft = (ts) => Math.ceil((ts - Date.now()) / C.DAY);
  const cn = (code) => C.COUNTRIES[code] || code;
  const ls = { get(k, d) { try { const v = localStorage.getItem('rovers.' + k); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('rovers.' + k, v); } catch (e) { /* ignore */ } } };

  // ---------- API ----------
  function serverApi() {
    return {
      mode: 'server',
      async rpc(action, payload) {
        const r = await fetch('api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, payload }) });
        const j = await r.json().catch(() => ({}));
        if (r.status === 401 && j.needLogin) throw Object.assign(new Error('ต้องใส่รหัสเข้าใช้งาน'), { login: true });
        if (!r.ok) throw new Error(j.error || 'เกิดข้อผิดพลาด');
        return j;
      },
      async upload(file) {
        const r = await fetch('api/upload?name=' + encodeURIComponent(file.name), { method: 'POST', body: file });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'อัปโหลดไม่สำเร็จ');
        return j;
      },
      watch(cb) {
        let last = null;
        const tick = async () => { try { const r = await fetch('api/version'); if (r.ok) { const j = await r.json(); if (last !== null && j.v !== last) cb(); last = j.v; } } catch (e) { /* offline */ } };
        tick(); setInterval(tick, 2500);
      },
      async login(passcode) {
        const r = await fetch('api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }) });
        if (!r.ok) throw new Error('รหัสไม่ถูกต้อง');
      }
    };
  }
  const api = window.ROVERS_API || serverApi();

  // ---------- state ----------
  const S = { st: null, company: ls.get('company', 'C1'), officer: ls.get('officer', 'จท. สมศรี'), ui: {}, notifOpen: false, toast: null, needLogin: false, loadErr: '', lastRoute: '' };
  const U = S.ui;
  const data = () => ({ ftas: S.st.ftas, psr: S.st.psr, companies: S.st.companies, settings: S.st.settings });
  const company = (id) => S.st.companies.find((c) => c.id === id) || { short: id, name: id, risk: 'G', factors: [] };
  const appById = (id) => S.st.apps.find((a) => a.id === id);
  const MEM = api.mode === 'artifact'; // ในลิงก์ Claude ใช้การนำทางภายในหน้า
  let memRoute = 'op/submit';
  const route = () => (MEM ? memRoute : (location.hash || '#/op/submit').replace(/^#\/?/, '')).split('/');
  const go = (h) => { if (MEM) { memRoute = h; S.notifOpen = false; render(); } else location.hash = '#/' + h; };
  function toast(msg, err) { S.toast = { msg, err }; render(); clearTimeout(toast.t); toast.t = setTimeout(() => { S.toast = null; render(); }, 3200); }
  async function refresh() {
    try { S.st = await api.rpc('state'); S.loadErr = ''; S.needLogin = false; } catch (e) { if (e.login) S.needLogin = true; else S.loadErr = e.message; }
    render();
  }
  async function call(action, payload, okMsg) {
    try { const r = await api.rpc(action, payload); await refresh(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message, true); throw e; }
  }

  // ---------- small components ----------
  const TONE = { green: 't-green', amber: 't-amber', red: 't-red', blue: 't-blue', gray: 't-gray' };
  const pill = (text, tone) => '<span class="pill ' + (TONE[tone] || 't-gray') + '"><i></i>' + esc(text) + '</span>';
  const riskPill = (c) => c.risk === 'R' ? pill('เสี่ยงสูง', 'red') : c.risk === 'Y' ? pill('เสี่ยงปานกลาง', 'amber') : pill('เสี่ยงต่ำ', 'green');
  const statusTone = (a) => a.status === 'approved' ? 'green' : a.status === 'returned' || a.status === 'rejected' ? 'red' : a.status === 'draft' ? 'blue' : 'amber';
  function turnBadge(turn, viewer) {
    if (turn === viewer) return '<span class="turn me">ตาคุณ</span>';
    if (turn === 'off') return '<span class="turn t-amber">รอเจ้าหน้าที่</span>';
    if (turn === 'op') return '<span class="turn t-blue">รอผู้ประกอบการ</span>';
    if (turn === 'done') return '<span class="turn t-green">เสร็จแล้ว</span>';
    return '<span class="turn t-gray">จบแล้ว</span>';
  }
  const appTurn = (a) => (C.STATUS[a.status] || {}).turn;
  function stepper(steps, cur, can, act, id) {
    return '<ol class="stepper" style="grid-template-columns:repeat(' + steps.length + ',minmax(0,1fr))">' + steps.map(([l, s], i) => {
      const n = i + 1; const cls = n === cur ? 'cur' : n < cur ? 'done' : '';
      const ok = n !== cur && can(n);
      return '<li class="' + cls + '"><button data-a="' + act + '" data-n="' + n + '" data-id="' + esc(id || '') + '"' + (ok ? '' : ' disabled') + (n === cur ? ' aria-current="step"' : '') + '><div style="display:flex;align-items:center;gap:8px"><span class="d">' + (n < cur ? '✓' : n) + '</span><span class="l">' + esc(l) + '</span></div><div class="s">' + esc(s) + '</div></button></li>';
    }).join('') + '</ol>';
  }
  function tracker(labels, idx, tone, subs) {
    const T = { green: ['var(--g-bg)', 'var(--g-fg)', 'var(--g-dot)', '✓'], amber: ['var(--a-bg)', 'var(--a-fg)', 'var(--a-dot)', '!'], red: ['var(--r-bg)', 'var(--r-fg)', 'var(--r-dot)', '!'], blue: ['var(--b-bg)', 'var(--blue)', 'var(--blue)', ''] }[tone] || ['var(--b-bg)', 'var(--blue)', 'var(--blue)', ''];
    return '<ol class="track">' + labels.map((l, i) => {
      const done = i < idx, cur = i === idx;
      const dot = cur ? '<span class="dot" style="background:' + T[0] + ';color:' + T[1] + ';border-color:' + T[2] + '">' + (T[3] || i + 1) + '</span>' : '<span class="dot">' + (done ? '✓' : i + 1) + '</span>';
      return '<li class="' + (done ? 'done' : cur ? 'cur' : '') + '"><div class="top2">' + dot + (i < labels.length - 1 ? '<span class="bar"></span>' : '') + '</div><div class="lab">' + esc(l) + '</div><div class="sub"' + (cur ? ' style="color:' + T[1] + '"' : '') + '>' + esc((subs || [])[i] || '') + '</div></li>';
    }).join('') + '</ol>';
  }
  function history(list, viewer) {
    const W = { op: ['ผู้ประกอบการ', 'var(--blue)', '#fff', '→'], ai: ['ระบบ AI', '#e2e8f0', 'var(--sub)', '•'], off: ['เจ้าหน้าที่', 'var(--a-dot)', '#fff', '←'], sys: ['ระบบ', '#e2e8f0', 'var(--sub)', '•'] };
    const dirTxt = (d) => d === 'go' ? (viewer === 'op' ? ['ส่งไปถึงเจ้าหน้าที่', 't-blue'] : ['ส่งมาถึงคุณ', 't-blue']) : d === 'back' ? (viewer === 'op' ? ['ส่งกลับถึงคุณ', 't-red'] : ['ส่งกลับถึงผู้ประกอบการ', 't-red']) : d === 'done' ? ['จบ', 't-green'] : null;
    return '<ol class="hist">' + list.slice().reverse().map((e) => {
      const w = W[e.who] || W.sys; const d = dirTxt(e.dir);
      return '<li><div class="w"><b style="color:' + (e.who === 'off' ? '#b45309' : e.who === 'op' ? 'var(--blue)' : 'var(--sub)') + '">' + w[0] + '</b><span class="xs muted">' + fmtDT(e.at) + '</span></div><div class="ic"><span style="background:' + w[1] + ';color:' + w[2] + '">' + w[3] + '</span><em></em></div><div class="b"><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><b style="font-weight:600;color:var(--head)">' + esc(e.title) + '</b>' + (d ? '<span class="pill ' + d[1] + '">' + d[0] + '</span>' : '') + '</div><div class="small" style="color:var(--sub);margin-top:2px">' + esc(e.body) + '</div></div></li>';
    }).join('') + '</ol>';
  }
  const kv = (k, v) => '<div class="kv"><div class="k">' + esc(k) + '</div><div class="v">' + v + '</div></div>';
  const docExt = (d) => { const m = /\.(\w+)$/.exec(d.name || ''); return m ? m[1].toUpperCase().slice(0, 4) : 'DOC'; };
  function docRow(d, sel, actPrev, extra) {
    const ext = docExt(d); const img = /JPG|JPEG|PNG|WEBP/.test(ext);
    return '<div class="doc' + (sel ? ' sel' : '') + '"><span class="ext' + (img ? ' img' : '') + '">' + esc(ext) + '</span><div style="flex:1;min-width:0"><div style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(d.name) + '</div><div class="xs muted">' + esc(C.KIND[d.kind] || 'เอกสาร') + (d.size ? ' · ' + (d.size / 1024 / 1024).toFixed(2) + ' MB' : '') + (d.url ? '' : ' · ไฟล์ตัวอย่าง') + '</div></div>' + (actPrev ? '<button class="btn sm" ' + actPrev + '>ดู</button>' : '') + (extra || '') + '</div>';
  }
  function paper(app, d) {
    const co = company(app.companyId);
    if (d && d.url && /^(\/_blob\/|\/uploads\/|https:\/\/)/.test(d.url)) {
      const u = api.mode === 'server' ? d.url.replace(/^\//, '') : d.url;
      if (/\.(png|jpe?g|webp)$/i.test(d.name)) return '<div class="prevbox"><img src="' + esc(u) + '" alt="' + esc(d.name) + '"></div>';
      if (/\.pdf$/i.test(d.name) && MEM) return '<div class="prevbox"><div class="paper">ไฟล์ PDF ที่อัปโหลด: ' + esc(d.name) + ' · <a href="' + esc(u) + '" target="_blank" rel="noopener">เปิดไฟล์</a></div></div>';
      if (/\.pdf$/i.test(d.name)) return '<div class="prevbox"><iframe src="' + esc(u) + '" title="' + esc(d.name) + '"></iframe></div>';
      return '<div class="prevbox"><div class="paper">ไฟล์นี้แสดงตัวอย่างไม่ได้ <a href="' + esc(u) + '" target="_blank" rel="noopener">เปิดไฟล์</a></div></div>';
    }
    const k = d ? d.kind : 'inv';
    let h = '';
    if (k === 'inv') h = '<div style="display:flex;justify-content:space-between;gap:16px"><div><div style="font-size:15px;font-weight:700">' + esc(co.name.replace('[DEMO] ', '').toUpperCase()) + '</div><div>Thailand · Tax ID ' + esc(co.taxId || '') + '</div></div><div style="text-align:right"><div style="font-size:20px;font-weight:700;letter-spacing:1px">COMMERCIAL INVOICE</div><div>No. <span class="hl">INV-' + esc(app.id || 'NEW') + '</span></div></div></div><div style="margin:16px 0;padding:10px 0;border-top:1px solid #d1d5db;border-bottom:1px solid #d1d5db"><b>Buyer</b> · Demo Importer, <span class="hl">' + esc(cn(app.dest)) + '</span></div><div style="display:grid;grid-template-columns:3fr 1.2fr 1.2fr;gap:6px 10px;font-weight:700;border-bottom:1px solid #9ca3af;padding-bottom:6px"><span>Description</span><span>HS Code</span><span style="text-align:right">Unit FOB USD</span></div><div style="display:grid;grid-template-columns:3fr 1.2fr 1.2fr;gap:6px 10px;padding:8px 0"><span class="hl">' + esc(app.productEn || app.product) + '</span><span><span class="hl">' + esc(app.hs) + '</span></span><span style="text-align:right"><span class="hl">' + esc(N(app.invoiceFob || app.fob)) + '</span></span></div>';
    else if (k === 'bom') h = '<div style="font-size:17px;font-weight:700">BILL OF MATERIALS — ' + esc(app.productEn || app.product) + '</div><div style="color:#6b7280;margin-bottom:12px">per ' + esc(app.unit || 'unit') + '</div><div style="display:grid;grid-template-columns:2.4fr 1fr 1.2fr 1fr;gap:6px 10px;font-weight:700;border-bottom:1px solid #9ca3af;padding-bottom:6px"><span>Material</span><span>HS</span><span>Origin</span><span style="text-align:right">USD</span></div>' + (app.mats || []).map((m) => '<div style="display:grid;grid-template-columns:2.4fr 1fr 1.2fr 1fr;gap:6px 10px;padding:7px 0;border-bottom:1px solid #e5e7eb"><span>' + esc(m.name) + '</span><span>' + esc(m.hs) + '</span><span>' + esc(cn(m.origin)) + '</span><span style="text-align:right">' + esc(N(m.value)) + '</span></div>').join('');
    else if (k === 'proc') h = '<div style="font-size:17px;font-weight:700;margin-bottom:14px">PROCESS FLOW — ' + esc(app.productEn || app.product) + ' (scan)</div><div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;transform:rotate(-0.6deg)">' + (app.steps || []).map((s, i, a) => '<span style="border:1.5px solid #374151;padding:8px 12px;border-radius:4px">' + esc(s) + '</span>' + (i < a.length - 1 ? '→' : '')).join('') + '</div>';
    else h = '<div style="font-size:17px;font-weight:700">' + esc(C.KIND[k] || 'DOCUMENT') + '</div><p>' + esc(d ? d.name : '') + '</p><p>Certificate of origin of materials issued by the supplier (sample file for Demo)</p>';
    return '<div class="prevbox"><div class="paper">' + h + '</div></div>';
  }
  const guessKind = (n) => /inv|ใบกำกับ/i.test(n) ? 'inv' : /bom|วัตถุดิบ/i.test(n) ? 'bom' : /proc|ผัง|flow|ผลิต/i.test(n) ? 'proc' : /coo|origin|ถิ่น/i.test(n) ? 'coo' : 'other';

  // ---------- top bar ----------
  const ROLES = [
    ['op', 'ผู้ประกอบการ', [['op/submit', 'ยื่นคำขอ'], ['op/status', 'สถานะงาน'], ['op/pv', 'ชี้แจง PV']]],
    ['off', 'เจ้าหน้าที่', [['off/queue', 'ตรวจคำขอ C/O'], ['off/pv', 'Post-Verification']]],
    ['exec', 'ผู้บริหาร', [['exec', 'แดชบอร์ด']]],
    ['admin', 'ผู้ดูแลระบบ', [['admin', 'ตั้งค่า AI และ Master']]],
    ['flow', 'คู่มือ', [['flow', 'Flow การส่งไป–ส่งกลับ']]]
  ];
  const audience = (r) => r === 'op' ? 'op:' + S.company : r === 'off' ? 'off' : null;
  function topbar(r) {
    const role = r[0];
    const path = r.slice(0, 2).join('/');
    const aud = audience(role);
    const notes = aud ? S.st.notes.filter((n) => n.to === aud) : [];
    const unread = notes.filter((n) => !n.read).length;
    let who = '';
    if (role === 'op') who = '<label class="small muted" for="who">บริษัท</label><select id="who" data-a2="company">' + S.st.companies.map((c) => '<option value="' + c.id + '"' + (c.id === S.company ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>';
    else if (role === 'off') who = '<label class="small muted" for="who">เจ้าหน้าที่</label><select id="who" data-a2="officer">' + ['จท. สมศรี', 'จท. วิชัย'].map((o) => '<option' + (o === S.officer ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>';
    else who = '<span>' + (role === 'exec' ? 'ผู้บริหาร · กรมการค้าต่างประเทศ' : role === 'admin' ? 'ผู้ดูแลระบบ' : '') + '</span>';
    return '<header class="top"><div class="brand"><span class="logo">R</span>ROVERs PLUS <span style="color:var(--blue)">AI</span><span class="pill t-gray" style="margin-left:4px">Demo</span></div><nav class="roles" aria-label="เมนูตามบทบาท">' +
      ROLES.map(([k, l, items]) => '<div class="role' + (k === role ? ' on' : '') + '"><b>' + l + '</b>' + items.map(([h, t]) => '<a href="#/' + h + '"' + (h === path || (h === 'off/queue' && path.startsWith('off/review')) ? ' class="cur" aria-current="page"' : '') + '>' + t + '</a>').join('') + '</div>').join('') +
      '</nav><div class="who"><span class="live" title="ข้อมูลอัปเดตอัตโนมัติ"><i></i>ข้อมูลสด</span>' + who + (S.auth ? '<span class="userchip" title="' + esc(S.auth.u + ' · ยืนยันตัวตนด้วย ' + (METHODS[S.auth.method] || 'อุปกรณ์ที่จดจำไว้')) + '"><span class="av">' + esc(S.auth.name.replace(/^จท\. /, '').slice(0, 1)) + '</span><span class="un">' + esc(S.auth.name) + '<span class="xs muted">' + ROLE_TH[S.auth.role] + ' · 2FA ✓</span></span><button class="link" data-a="logout">ออกจากระบบ</button></span>' : '') + (aud ? '<button class="bell" data-a="bell" aria-label="การแจ้งเตือน ' + unread + ' รายการใหม่">🔔' + (unread ? '<span class="n">' + unread + '</span>' : '') + '</button>' : '') + '</div>' +
      (S.notifOpen && aud ? '<div class="notif" role="dialog" aria-label="การแจ้งเตือน"><div style="display:flex;align-items:center;padding:6px 10px"><h3>การแจ้งเตือน</h3><button class="link" style="margin-left:auto" data-a="bell">ปิด</button></div>' + (notes.length ? notes.slice(0, 30).map((n) => '<button class="it' + (n.read ? '' : ' unread') + '" data-a="note" data-link="' + esc(n.link || '') + '"><div>' + esc(n.text) + '</div><div class="xs muted">' + fmtDT(n.at) + '</div></button>').join('') : '<div class="empty">ยังไม่มีการแจ้งเตือน</div>') + '</div>' : '') +
      '</header>';
  }
  const hero = (crumb, title, lead, extra) => '<section class="hero"><div class="in"><div class="crumb">' + esc(crumb) + '</div><h1>' + title + '</h1>' + (lead ? '<p class="lead">' + esc(lead) + '</p>' : '') + (extra || '') + '</div></section>';

  // =====================================================================
  // ผู้ประกอบการ · ยื่นคำขอ
  // =====================================================================
  const SUB_STEPS = [['แนบเอกสาร', 'ให้ AI อ่านเอกสาร'], ['ตรวจข้อมูล', 'แบบฟอร์มและ BOM'], ['ผล AI และสิทธิ FTA', 'เกณฑ์และภาษี'], ['ยืนยันและยื่น', 'สรุปก่อนยื่น']];
  function newSub() { return { step: 1, max: 1, id: null, docs: [], readAs: 'B', reading: 0, read: false, f: { product: '', productEn: '', hs: '', unit: '', dest: '', fta: '', fob: '', invoiceFob: '' }, ftaOther: '', mats: [], steps: '', agree: false, chat: [], q: '', prev: 0 }; }
  function subApp() {
    const s = U.sub; const f = s.f;
    return { id: s.id || undefined, companyId: S.company, product: f.product, productEn: f.productEn, hs: f.hs, unit: f.unit, dest: f.dest, fta: f.fta === '__other' ? s.ftaOther.trim().toUpperCase() : f.fta, fob: Number(f.fob) || 0, invoiceFob: Number(f.invoiceFob) || 0,
      mats: s.mats.map((m) => ({ name: m.name, hs: m.hs, origin: m.origin, value: Number(m.value) || 0 })), steps: String(s.steps).split(/[,،\n]/).map((x) => x.trim()).filter(Boolean), docs: s.docs.map((d) => ({ id: d.id, kind: d.kind, name: d.name, size: d.size || 0, url: d.url || '' })) };
  }
  function viewSubmit(r) {
    if (r[2] && (!U.sub || U.sub.id !== r[2])) {
      const a = appById(r[2]);
      if (a && a.status === 'draft' && a.companyId === S.company) {
        U.sub = Object.assign(newSub(), { id: a.id, step: 2, max: 4, read: true, docs: C.clone(a.docs || []), f: { product: a.product, productEn: a.productEn, hs: a.hs, unit: a.unit, dest: a.dest, fta: S.st.ftas.some((x) => x.code === a.fta) ? a.fta : '__other', fob: a.fob, invoiceFob: a.invoiceFob }, ftaOther: S.st.ftas.some((x) => x.code === a.fta) ? '' : a.fta, mats: C.clone(a.mats || []), steps: (a.steps || []).join(', ') });
      }
    }
    if (!U.sub) U.sub = newSub();
    const s = U.sub;
    const can = (n) => n === 1 || (s.read && n <= s.max);
    let body = '';
    if (s.step === 1) body = subStep1(s);
    if (s.step === 2) body = subStep2(s);
    if (s.step === 3) body = subStep3(s);
    if (s.step === 4) body = subStep4(s);
    return hero('ผู้ประกอบการ / ยื่นคำขอตรวจสอบถิ่นกำเนิดสินค้า' + (s.id ? ' · ' + s.id : ''), SUB_STEPS[s.step - 1][0], ['อัปโหลดใบกำกับสินค้า BOM และผังการผลิต ให้ AI อ่านและกรอกแบบฟอร์มให้', 'ตรวจทานช่องที่ AI กรอก แก้ไขได้ทุกช่อง', 'ดูว่าผ่านเกณฑ์ไหม และกรอบไหนเสียภาษีถูกที่สุด', 'ตรวจสรุปและรับรองข้อมูลก่อนยื่น'][s.step - 1],
      stepper(SUB_STEPS, s.step, can, 'subgo')) + '<div class="main">' + body + '</div>';
  }
  function subStep1(s) {
    const prog = ['อ่านใบกำกับสินค้า', 'สกัดรายการวัตถุดิบจาก BOM', 'อ่านผังการผลิต (OCR)', 'จับคู่พิกัดและกฎถิ่นกำเนิด'];
    const real = s.docs.some((d) => d.url);
    return '<div class="row"><div class="col grow"><div class="card"><div class="cardhead"><h2>เอกสารประกอบ</h2><span class="small muted">PDF หรือรูปภาพ ไม่เกิน 10 MB ต่อไฟล์</span></div>' +
      '<div class="small muted" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px">ชุดเอกสารตัวอย่าง:' + Object.keys(C.SCENARIOS).map((k) => '<button class="btn sm' + (s.readAs === k && s.docs.length && !real ? ' on' : '') + '" data-a="scn" data-v="' + k + '">' + esc(C.SCENARIOS[k].label) + '</button>').join('') + '</div>' +
      '<div class="drop"><input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp" data-up="sub" aria-label="เลือกไฟล์เอกสาร"><div style="font-size:26px;color:var(--blue)">⇪</div><div style="font-weight:500">คลิกเพื่อเลือกไฟล์ หรือลากไฟล์มาวางที่นี่</div><div class="small muted">ใบกำกับสินค้า · บัญชีวัตถุดิบ (BOM) · ผังกระบวนการผลิต</div></div>' +
      (s.uploading ? '<p class="small"><span class="spin"></span> กำลังอัปโหลด…</p>' : '') +
      (s.docs.length ? '<div style="display:flex;flex-direction:column;gap:8px;margin-top:14px">' + s.docs.map((d, i) => docRow(d, s.prev === i, 'data-a="subprev" data-i="' + i + '"', '<select class="inp" style="width:auto;padding:6px 8px" data-m="sub.docs.' + i + '.kind" aria-label="ประเภทเอกสาร">' + Object.keys(C.KIND).map((k) => '<option value="' + k + '"' + (d.kind === k ? ' selected' : '') + '>' + C.KIND[k] + '</option>').join('') + '</select><button class="btn sm danger" data-a="subdel" data-i="' + i + '" aria-label="ลบ ' + esc(d.name) + '">ลบ</button>')).join('') + '</div>' : '') +
      (s.docs.length ? '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)">' + (real ? '<label class="small muted">AI จำลองการอ่านเป็นข้อมูลชุด <select class="inp" style="width:auto;display:inline-block" data-m="sub.readAs">' + Object.keys(C.SCENARIOS).map((k) => '<option value="' + k + '"' + (s.readAs === k ? ' selected' : '') + '>' + esc(C.SCENARIOS[k].label) + '</option>').join('') + '</select></label>' : '') + '<button class="btn pri" data-a="subread" style="margin-left:auto"' + (s.reading ? ' disabled' : '') + '>' + (s.read ? 'ให้ AI อ่านใหม่' : 'ให้ AI อ่านเอกสาร') + '</button></div>' : '') +
      (s.reading ? '<div style="margin-top:12px;display:flex;flex-direction:column;gap:6px">' + prog.map((p, i) => '<div class="small">' + (i < s.reading - 1 ? '✓' : i === s.reading - 1 ? '<span class="spin"></span>' : '○') + ' ' + p + '</div>').join('') + '</div>' : '') +
      (s.read && !s.reading ? '<div class="banner blue" style="margin-top:12px">AI อ่านเอกสารเสร็จแล้ว กรอกแบบฟอร์มและ BOM ให้ ' + s.mats.length + ' รายการ</div>' : '') +
      '</div>' + footer(s, null, s.read && !s.reading ? 'ตรวจข้อมูล' : null, s.read ? '' : 'แนบเอกสารแล้วกดให้ AI อ่านก่อน') + '</div>' +
      '<div class="col side">' + (s.docs[s.prev] ? '<div class="card"><h3 style="margin-bottom:10px">ตัวอย่างเอกสาร</h3>' + paper(Object.assign(subApp(), { id: s.id }), s.docs[s.prev]) + '</div>' : '<div class="card flat"><h3>ขั้นตอนทั้งหมด</h3><p class="small muted">แนบเอกสาร → AI อ่านและกรอกแบบฟอร์ม → ตรวจผลและสิทธิ FTA → ยื่น → ระบบส่งคำขอไปคิวเจ้าหน้าที่ทันที (Green Line ยืนยันแบบเร็ว หรือ Red Line ตรวจละเอียด) ติดตามได้ที่ "สถานะงาน"</p></div>') + '</div></div>';
  }
  function footer(s, back, next, hint, nextDisabled) {
    return '<div class="footer">' + (back ? '<button class="btn" data-a="subgo" data-n="' + (s.step - 1) + '">← ' + esc(back) + '</button>' : '<span></span>') + '<span class="small hint warn">' + esc(hint || '') + '</span>' + (next ? '<button class="btn pri" data-a="subnext"' + (nextDisabled ? ' disabled' : '') + '>' + esc(next) + ' →</button>' : '') + '</div>';
  }
  function subStep2(s) {
    const f = s.f; const ftaOpts = S.st.ftas.filter((x) => x.status !== 'draft').map((x) => '<option value="' + x.code + '"' + (f.fta === x.code ? ' selected' : '') + '>' + esc(x.code + ' · ' + x.name) + '</option>').join('') + '<option value="__other"' + (f.fta === '__other' ? ' selected' : '') + '>อื่นๆ (กรอกเอง)</option>';
    const mismatch = Number(f.invoiceFob) && Number(f.fob) !== Number(f.invoiceFob);
    const ok = f.product && f.hs && f.dest && (f.fta && (f.fta !== '__other' || s.ftaOther.trim())) && Number(f.fob) > 0 && s.mats.length;
    const inp = (m, v, extra) => '<input class="inp ai" data-m="sub.f.' + m + '" value="' + esc(v) + '"' + (extra || '') + '>';
    return '<div class="row"><div class="col grow"><div class="card"><div class="cardhead"><h2>ข้อมูลคำขอ</h2><span class="pill t-blue">AI กรอกให้ · แก้ไขได้</span></div><div class="grid g2">' +
      '<label class="f">ชื่อสินค้า (ไทย)' + inp('product', f.product) + '</label><label class="f">ชื่อสินค้า (อังกฤษ)' + inp('productEn', f.productEn) + '</label>' +
      '<label class="f">พิกัดศุลกากร (HS)' + inp('hs', f.hs, ' data-r="1"') + '</label><label class="f">หน่วย' + inp('unit', f.unit) + '</label>' +
      '<label class="f">ประเทศปลายทาง<select class="inp ai" data-m="sub.f.dest" data-r="1"><option value="">เลือก</option>' + Object.keys(C.COUNTRIES).filter((k) => k !== 'TH').map((k) => '<option value="' + k + '"' + (f.dest === k ? ' selected' : '') + '>' + esc(C.COUNTRIES[k]) + '</option>').join('') + '</select></label>' +
      '<label class="f">ความตกลงที่ขอใช้สิทธิ<select class="inp ai" data-m="sub.f.fta" data-r="1"><option value="">เลือก</option>' + ftaOpts + '</select><span class="hint">รายการจาก Master ความตกลง ถ้ายังไม่มีเลือก "อื่นๆ"</span></label>' +
      (f.fta === '__other' ? '<label class="f">ชื่อความตกลง (กรอกเอง)<input class="inp warn" data-m="sub.ftaOther" value="' + esc(s.ftaOther) + '" placeholder="เช่น ไทย-EFTA"><span class="hint warn">ความตกลงที่ยังไม่มีใน Master จะเข้า Red Line ให้เจ้าหน้าที่ตรวจ</span></label>' : '') +
      '<label class="f">ราคา FOB (USD ต่อหน่วย)<input class="inp ' + (mismatch ? 'warn' : 'ai') + '" data-m="sub.f.fob" data-r="1" inputmode="decimal" value="' + esc(f.fob) + '">' + (Number(f.invoiceFob) ? '<span class="hint' + (mismatch ? ' warn' : '') + '">ใบกำกับสินค้าระบุ ' + N(f.invoiceFob) + (mismatch ? ' · ไม่ตรงกับที่กรอก' : ' · ตรงกัน') + '</span>' : '') + '</label>' +
      '</div></div><div class="card"><div class="cardhead"><h2>บัญชีวัตถุดิบ (BOM)</h2><span class="small muted">ต่อ 1 ' + esc(f.unit || 'หน่วย') + '</span><button class="btn sm r" data-a="matadd">+ เพิ่มรายการ</button></div><div class="tw"><table class="t"><thead><tr><th scope="col">วัตถุดิบ</th><th scope="col">พิกัด</th><th scope="col">ประเทศกำเนิด</th><th scope="col" class="num">มูลค่า (USD)</th><th scope="col"><span class="sr">ลบ</span></th></tr></thead><tbody>' +
      s.mats.map((m, i) => '<tr><td><input class="inp" data-m="sub.mats.' + i + '.name" value="' + esc(m.name) + '" aria-label="ชื่อวัตถุดิบ"></td><td><input class="inp" style="width:100px" data-m="sub.mats.' + i + '.hs" data-r="1" value="' + esc(m.hs) + '" aria-label="พิกัด"></td><td><select class="inp" data-m="sub.mats.' + i + '.origin" data-r="1" aria-label="ประเทศกำเนิด">' + Object.keys(C.COUNTRIES).map((k) => '<option value="' + k + '"' + (m.origin === k ? ' selected' : '') + '>' + esc(C.COUNTRIES[k]) + '</option>').join('') + '</select></td><td class="num"><input class="inp num" style="width:100px" data-m="sub.mats.' + i + '.value" data-r="1" inputmode="decimal" value="' + esc(m.value) + '" aria-label="มูลค่า"></td><td><button class="link" data-a="matdel" data-i="' + i + '" aria-label="ลบแถว">ลบ</button></td></tr>').join('') +
      '</tbody></table></div><label class="f" style="margin-top:12px">ขั้นตอนการผลิต (คั่นด้วยจุลภาค)<input class="inp" data-m="sub.steps" value="' + esc(s.steps) + '"></label></div>' +
      footer(s, 'แนบเอกสาร', 'ดูผล AI', ok ? '' : 'กรอกข้อมูลที่จำเป็นให้ครบ', !ok) + '</div><div class="col side">' + chatBox('sub', null) + '</div></div>';
  }
  function aiCard(ai, compact) {
    if (!ai.known) return '<div class="card"><div class="cardhead"><h2>ผลวิเคราะห์จาก AI</h2>' + pill('ต้องให้เจ้าหน้าที่ตรวจ', 'amber') + '</div><p>' + esc(ai.issues[0].text) + '</p></div>';
    return '<div class="card"><div class="cardhead"><h2>ผลวิเคราะห์จาก AI</h2>' + (ai.pass ? pill('ผ่านเกณฑ์', 'green') : pill('ไม่ผ่านเกณฑ์', 'red')) + '<span class="r" style="display:flex;align-items:baseline;gap:6px"><span class="mono" style="font-size:24px;color:' + (ai.conf >= (S.st.settings.threshold || 95) ? 'var(--blue)' : 'var(--a-fg)') + '">' + ai.conf + '%</span><span class="xs muted">ความเชื่อมั่น</span></span></div>' +
      '<div class="small muted">กฎ ' + esc(ai.fta) + (ai.rule && ai.rule.psr ? ' (กฎรายสินค้า ' + esc(ai.rule.psr) + ')' : '') + ': ' + esc(ai.ruleText) + '</div><div style="display:flex;flex-direction:column;gap:8px;margin-top:12px">' +
      ai.checks.map((k) => '<div style="display:flex;gap:12px;align-items:flex-start;padding:11px 14px;border-radius:12px;background:var(--soft)"><b style="flex:none;min-width:64px;font-weight:600">' + esc(k.k) + '</b><span style="flex:1;font-size:14px;color:var(--sub)">' + esc(k.v) + '</span><b style="flex:none;font-weight:600;color:' + (k.ok === true ? 'var(--g-fg)' : k.ok === false ? 'var(--r-fg)' : 'var(--a-fg)') + '">' + (k.ok === true ? 'ผ่าน' : k.ok === false ? 'ไม่ผ่าน' : 'ต้องตรวจ') + '</b></div>').join('') + '</div>' +
      (!compact && ai.issues.length ? '<h3 style="margin:14px 0 6px">ประเด็นที่พบ</h3><ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.7">' + ai.issues.map((i) => '<li>' + esc(i.text) + '</li>').join('') + '</ul>' : '') + '</div>';
  }
  function routeBox(ai) {
    return ai.route === 'green' ? '<div class="banner" style="background:var(--g-bg);color:var(--g-fg)"><b>คาดว่าเข้า Green Line</b> · ผ่านเกณฑ์และความเชื่อมั่นถึงเกณฑ์ AI แนะนำอนุมัติ แล้วเจ้าหน้าที่กดยืนยันแบบเร็ว ไม่ต้องตรวจละเอียด</div>'
      : '<div class="banner amber"><b>ต้องให้เจ้าหน้าที่ตรวจ (Red Line)</b> · ' + esc(ai.reasons.join(' · ')) + ' หลังยื่น คำขอจะเข้าคิวเจ้าหน้าที่ทันที</div>';
  }
  function subStep3(s) {
    const app = subApp(); const ai = C.evaluate(app, app.fta, data()); const sg = C.suggest(app, data());
    const fixable = ai.issues.filter((i) => i.key === 'fob' || i.key === 'coo');
    return '<div class="row"><div class="col grow">' + aiCard(ai) + routeBox(ai) +
      (fixable.length ? '<div class="card flat"><h3>แก้ได้ก่อนยื่น</h3><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">' + fixable.map((i) => i.key === 'fob' ? '<button class="btn sm pri" data-a="fixfob">ใช้ราคา FOB ตามใบกำกับ (' + N(i.expect) + ')</button>' : '<button class="btn sm pri" data-a="addcoo">แนบหลักฐานถิ่นกำเนิดวัตถุดิบ (ไฟล์ตัวอย่าง)</button>').join('') + '</div></div>' : '') +
      '<div class="card"><div class="cardhead"><h2>AI แนะนำสิทธิ FTA และภาษีที่ถูกที่สุด</h2><span class="small muted">ปลายทาง' + esc(cn(app.dest)) + ' · MFN ' + sg.mfn + '%</span></div><div class="tw"><table class="t"><thead><tr><th scope="col">ความตกลง</th><th scope="col">กฎ</th><th scope="col" class="num">RVC</th><th scope="col">ผล</th><th scope="col" class="num">ภาษีปลายทาง</th></tr></thead><tbody>' +
      sg.rows.map((x) => '<tr class="' + (x.code === sg.best ? 'best' : '') + '"><td><b style="font-weight:600">' + esc(x.code) + '</b>' + (x.code === app.fta ? ' <span class="pill t-blue">ที่เลือก</span>' : '') + (x.code === sg.best ? ' <span class="pill t-green">ถูกที่สุด</span>' : '') + '</td><td class="small">' + esc(x.ruleText) + '</td><td class="num">' + x.rvc + '%</td><td>' + (x.pass ? pill('ผ่าน', 'green') : pill('ไม่ผ่าน', 'red')) + '</td><td class="num">' + x.tariff + '%</td></tr>').join('') +
      '</tbody></table></div><div class="banner blue" style="margin-top:12px"><span style="flex:1 1 300px">' + esc(sg.advice) + '</span>' + (sg.switchTo ? '<button class="btn sm pri" data-a="switchfta" data-v="' + esc(sg.switchTo) + '">เปลี่ยนเป็น ' + esc(sg.switchTo) + '</button>' : '') + '</div><p class="xs muted" style="margin:8px 0 0">อัตราภาษีเป็นค่าตัวอย่างสำหรับ Demo</p></div>' +
      footer(s, 'ตรวจข้อมูล', 'ยืนยันและยื่น') + '</div><div class="col side">' + chatBox('sub', null) + '</div></div>';
  }
  function subStep4(s) {
    const app = subApp(); const ai = C.evaluate(app, app.fta, data()); const fta = S.st.ftas.find((x) => x.code === app.fta);
    return '<div class="row"><div class="col grow"><div class="card"><h2 style="margin-bottom:12px">สรุปก่อนยื่นคำขอ</h2><div class="grid g3">' + kv('สินค้า', esc(app.product)) + kv('พิกัด', esc(app.hs)) + kv('ปลายทาง', esc(cn(app.dest))) + kv('ความตกลง', esc(app.fta + (fta ? ' · ' + fta.form : ''))) + kv('ราคา FOB', N(app.fob) + ' USD') + kv('เอกสารแนบ', app.docs.length + ' ไฟล์') + '</div><div style="margin-top:14px">' + routeBox(ai) + '</div>' +
      '<label class="chk" style="margin-top:16px"><input type="checkbox" data-m="sub.agree" data-r="1"' + (s.agree ? ' checked' : '') + '>ข้าพเจ้าขอรับรองว่าข้อมูลและเอกสารที่ยื่นถูกต้องตามความจริง และตรวจทานข้อมูลที่ AI กรอกให้แล้ว</label></div>' +
      '<div class="footer"><button class="btn" data-a="subgo" data-n="3">← ผล AI และสิทธิ FTA</button><span style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="subdraft">บันทึกร่าง</button><button class="btn solid" data-a="subsubmit"' + (s.agree ? '' : ' disabled') + '>' + (ai.route === 'green' ? 'ยื่นคำขอ' : 'ยื่นให้เจ้าหน้าที่ตรวจ') + ' →</button></span></div>' + (s.agree ? '' : '<p class="small hint warn" style="text-align:right;margin:0">ติ๊กรับรองข้อมูลก่อนยื่น</p>') + '</div>' +
      '<div class="col side"><div class="card flat"><h3>หลังกดยื่น</h3><p class="small" style="color:var(--sub);margin:6px 0 0">' + (ai.route === 'green' ? 'คำขอเข้าช่อง Green Line ของเจ้าหน้าที่ทันที เจ้าหน้าที่ดูผล AI แล้วกดยืนยัน จากนั้นคุณขอหนังสือรับรองใน Smart C/O ได้' : 'คำขอเข้าคอลัมน์ Red Line ของเจ้าหน้าที่ทันที เจ้าหน้าที่ตรวจละเอียดแล้วอนุมัติหรือส่งกลับให้แก้') + ' · ทุกคำขอมีเจ้าหน้าที่ยืนยันก่อนเสมอ ติดตามได้ที่ "สถานะงาน"' + '</p></div></div></div>';
  }
  function chatBox(key, appId) {
    const st = key === 'sub' ? U.sub : (U.chat = U.chat || {}, U.chat[key] = U.chat[key] || { chat: [], q: '' });
    return '<div class="card"><div class="cardhead"><h2>ถาม AI</h2><span class="xs muted r">' + (S.cfgDify ? 'เชื่อมต่อ Dify' : 'AI จำลอง') + '</span></div><div class="chat">' +
      (st.chat.length ? st.chat.map((m) => '<div class="msg ' + (m.me ? 'me' : 'ai') + '">' + esc(m.t) + '</div>').join('') : '<div class="msg ai">ถามเรื่องกฎถิ่นกำเนิด พิกัด หรือสิทธิ FTA ได้ เช่น "RVC คำนวณอย่างไร" หรือ "ทำไมได้ผลนี้"</div>') +
      (st.wait ? '<div class="msg ai"><span class="spin"></span></div>' : '') +
      '<div style="display:flex;gap:8px"><input class="inp" data-m="' + (key === 'sub' ? 'sub.q' : 'chat.' + key + '.q') + '" value="' + esc(st.q) + '" placeholder="พิมพ์คำถาม…" aria-label="คำถามถึง AI" data-enter="ask"><button class="btn sm pri" data-a="ask" data-k="' + esc(key) + '" data-app="' + esc(appId || '') + '">ถาม</button></div></div></div>';
  }

  // =====================================================================
  // ผู้ประกอบการ · สถานะงาน
  // =====================================================================
  const STAGES = ['ยื่นคำขอ', 'AI ตรวจสอบ', 'เจ้าหน้าที่ตรวจ', 'แจ้งผล', 'ขอหนังสือรับรอง'];
  function appTrack(a) {
    const st = C.STATUS[a.status] || C.STATUS.officer;
    const green = a.line === 'green' && (a.round || 1) === 1;
    const subs = [a.status === 'draft' ? 'ร่าง' : 'รอบที่ ' + (a.round || 1), a.status === 'draft' ? '' : (green ? 'Green Line' : 'Red Line') + (a.ai && a.ai.conf != null ? ' · ' + a.ai.conf + '%' : ''),
      a.status === 'returned' ? 'ส่งกลับให้แก้ไข' : a.status === 'officer' ? (a.round > 1 ? 'ตรวจรอบที่ ' + a.round : green ? 'รอยืนยัน · Green Line' : 'กำลังตรวจ') : a.status === 'draft' ? '' : green && a.status === 'approved' ? 'ยืนยันแล้ว · ' + (a.approvedBy || '') : 'ตรวจแล้ว · ' + (a.officer || ''),
      a.status === 'approved' ? 'อนุมัติ' : a.status === 'rejected' ? 'ปฏิเสธ' : '', a.status === 'approved' ? 'Smart C/O' : ''];
    return tracker(STAGES, st.stage, a.status === 'approved' ? 'blue' : st.tone, subs);
  }
  function nowText(a) {
    const n = (a.fixes || []).length;
    return { draft: 'ยังไม่ได้ยื่น ' + (a.ai && a.ai.issues.filter((i) => i.key.startsWith('doc-')).map((i) => i.text).join(', ') || ''),
      officer: a.line === 'green' && a.round === 1 ? 'AI ตรวจแล้วผ่านเกณฑ์ (Green Line) รอเจ้าหน้าที่กดยืนยัน คุณไม่ต้องทำอะไร' : a.round > 1 ? 'ส่งการแก้ไขรอบที่ ' + a.round + ' แล้ว ' + (a.officer || 'เจ้าหน้าที่') + ' ตรวจเฉพาะจุดที่แก้ คุณไม่ต้องทำอะไรเพิ่ม' : 'เจ้าหน้าที่กำลังตรวจ คุณไม่ต้องทำอะไร ระบบจะแจ้งเตือนเมื่อมีผลหรือถ้าต้องแก้ไข',
      returned: 'เจ้าหน้าที่ส่งกลับมาให้แก้ ' + n + ' รายการ แก้ด้านล่างแล้วกดยื่นแก้ไข คำขอจะกลับไปคิวเจ้าหน้าที่คนเดิม',
      approved: 'ผ่านการตรวจสอบแล้ว (อนุมัติโดย ' + (a.approvedBy || 'เจ้าหน้าที่') + ') ขั้นต่อไปคือขอหนังสือรับรองในระบบ Smart C/O',
      rejected: 'คำขอถูกปฏิเสธ: ' + (a.decisionReason || '') + ' ยื่นคำขอใหม่ได้' }[a.status] || '';
  }
  const grp = (a) => { const t = appTurn(a); return t === 'op' ? 'me' : t === 'off' ? 'off' : 'done'; };
  function viewStatus(r) {
    const mine = S.st.apps.filter((a) => a.companyId === S.company);
    const f = U.stf || 'all';
    const ord = { me: 0, off: 1, done: 2 };
    const list = mine.filter((a) => f === 'all' || grp(a) === f).sort((a, b) => ord[grp(a)] - ord[grp(b)] || b.updatedAt - a.updatedAt);
    const cnt = (g) => mine.filter((a) => grp(a) === g).length;
    const K = [['all', 'ทั้งหมด', mine.length, 'คำขอของบริษัท', '#94a3b8'], ['me', 'ตาคุณต้องทำ', cnt('me'), 'ถูกส่งกลับ หรือยังไม่ยื่น', 'var(--blue)'], ['off', 'รอเจ้าหน้าที่', cnt('off'), 'ไม่ต้องทำอะไร', 'var(--a-dot)'], ['done', 'เสร็จแล้ว', cnt('done'), 'อนุมัติ / ปฏิเสธ', 'var(--g-dot)']];
    const sel = (r[2] && mine.find((a) => a.id === r[2])) || list[0];
    const co = company(S.company);
    return hero('ผู้ประกอบการ / สถานะงาน · ' + co.short, 'สถานะงาน<em>ของฉัน</em>', '', '<div class="grid g4" style="margin-top:16px">' + K.map(([k, l, n, s, d]) => '<button class="kpi' + (f === k ? ' on' : '') + '" data-a="stf" data-v="' + k + '"><div class="k"><i style="width:8px;height:8px;border-radius:9px;background:' + d + '"></i>' + l + '</div><div class="v">' + n + '</div><div class="s">' + s + '</div></button>').join('') + '</div>') +
      '<div class="main">' + (co.watchlist ? '<div class="banner red" style="margin-bottom:16px">บริษัทอยู่ในมาตรการ <b>' + esc(co.watchlist) + '</b> คำขอทุกฉบับจะเข้า Red Line ให้เจ้าหน้าที่ตรวจ</div>' : '') +
      '<div class="row"><div class="col" style="flex:1 1 360px;gap:10px"><div style="display:flex;align-items:center"><span class="small muted">' + (list.length ? 'เรียงงานที่ต้องทำก่อน' : '') + '</span><a class="btn sm pri" style="margin-left:auto" href="#/op/submit" data-a="newsub">+ ยื่นคำขอใหม่</a></div>' +
      (list.length ? list.map((a) => { const st = C.STATUS[a.status]; const tone = statusTone(a); return '<button class="item' + (sel && sel.id === a.id ? ' sel' : '') + '" data-a="go" data-h="op/status/' + esc(a.id) + '"><div style="display:flex;align-items:center;gap:8px"><span class="mono xs muted">' + esc(a.id) + '</span><span style="margin-left:auto">' + turnBadge(appTurn(a), 'op') + '</span></div><div style="font-weight:600;margin-top:6px">' + esc(a.product) + '</div><div class="small" style="color:var(--sub)">' + esc(a.fta + ' → ' + cn(a.dest)) + '</div><div class="minibar">' + STAGES.map((_, i) => '<span style="background:' + (i < st.stage ? 'var(--blue)' : i === st.stage ? (a.status === 'approved' || tone === 'blue' ? 'var(--blue)' : 'var(--' + (tone === 'red' ? 'r' : 'a') + '-dot)') : 'var(--line)') + '"></span>').join('') + '</div><div style="display:flex;gap:8px;margin-top:8px;font-size:13px"><span style="font-weight:500;color:var(--' + (tone === 'red' ? 'r' : tone === 'amber' ? 'a' : tone === 'green' ? 'g' : 'b') + '-fg)">' + esc(C.statusLabel(a)) + '</span><span class="muted" style="margin-left:auto">' + fmtD(a.updatedAt) + '</span></div></button>'; }).join('') : '<div class="empty">ไม่มีคำขอในกลุ่มนี้</div>') +
      '</div><div class="col grow">' + (sel ? statusDetail(sel) : '<div class="empty">ยังไม่มีคำขอ เริ่มที่ "ยื่นคำขอ"</div>') + '</div></div></div>';
  }
  function statusDetail(a) {
    const st = C.STATUS[a.status]; const tone = statusTone(a);
    const nowBg = { red: 'var(--r-bg)', amber: 'var(--a-bg)', green: 'var(--g-bg)', blue: 'var(--b-bg)' }[tone];
    const nowFg = { red: 'var(--r-fg)', amber: 'var(--a-fg)', green: 'var(--g-fg)', blue: 'var(--blue)' }[tone];
    let act = '';
    if (a.status === 'returned') act = fixPanel(a);
    if (a.status === 'draft') act = '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn danger" data-a="deldraft" data-id="' + esc(a.id) + '">ลบร่าง</button><button class="btn pri" data-a="go" data-h="op/submit/' + esc(a.id) + '">ทำคำขอต่อ →</button></div>';
    if (a.status === 'approved') act = '<div class="grid g3" style="margin-top:14px">' + kv('เลขที่หนังสือรับรอง (C/O)', '<span class="mono">' + esc(C.coNoOf(a)) + '</span>') + kv('ใช้ขอหนังสือรับรอง', esc((S.st.ftas.find((x) => x.code === a.fta) || {}).form || '')) + kv('ระบบถัดไป', 'Smart C/O (ระบบภายนอก)') + '</div>';
    const ui = (U.std = U.std || {}); const di = ui[a.id] || 0;
    return '<div class="card' + (a.status === 'returned' ? '' : ' hl') + '"' + (a.status === 'returned' ? ' style="border:1px solid #fbd5d0"' : '') + '><div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px"><span class="mono" style="color:var(--blue)">' + esc(a.id) + '</span><span class="small" style="color:var(--sub)">' + esc(a.fta + ' → ' + cn(a.dest) + ' · พิกัด ' + a.hs) + '</span><span style="margin-left:auto">' + turnBadge(st.turn, 'op') + '</span></div><div style="font-size:24px;font-weight:600;letter-spacing:-.5px;color:var(--head);margin-top:8px">' + esc(a.product) + '</div>' + appTrack(a) +
      '<div class="now" style="background:' + nowBg + '"><b style="color:' + nowFg + '">ตอนนี้:</b> ' + esc(nowText(a)) + '</div>' + act + '</div>' +
      '<div class="card"><div class="cardhead"><h2>เอกสาร</h2></div><div class="row"><div class="col" style="flex:1 1 260px;gap:8px">' + (a.docs || []).map((d, i) => docRow(d, i === di, 'data-a="stdoc" data-id="' + esc(a.id) + '" data-i="' + i + '"')).join('') + '</div><div class="col" style="flex:2 1 360px">' + ((a.docs || [])[di] ? paper(a, a.docs[di]) : '') + '</div></div></div>' +
      '<div class="card"><div class="cardhead"><h2>ประวัติการส่งไป–ส่งกลับ</h2><span class="small muted">' + (a.round > 1 ? a.round + ' รอบ' : 'รอบที่ 1') + '</span><a class="small r" href="#/flow">ดูแผนภาพ flow →</a></div>' + history(a.history || [], 'op') + '</div>';
  }
  function fixPanel(a) {
    const f = (U.fix = U.fix || {})[a.id] = U.fix[a.id] || { fob: a.fob, files: {}, ans: {} };
    const items = a.fixes.map((x, i) => {
      let ok = false, ctl = '';
      if (x.field === 'fob') { ok = Math.abs(Number(f.fob) - Number(x.expect)) < 0.0001; ctl = '<label class="f" style="flex-direction:row;align-items:center;margin-top:8px">ราคา FOB (USD)<input class="inp" style="width:130px" data-m="fix.' + a.id + '.fob" data-r="1" inputmode="decimal" value="' + esc(f.fob) + '"></label>'; }
      else if (x.kind === 'file') { ok = !!f.files[x.id]; ctl = '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px">' + (f.files[x.id] ? '<span class="small" style="padding:7px 12px;border-radius:10px;background:var(--wash)">' + esc(f.files[x.id].name) + '</span>' : '') + '<label class="btn sm" style="position:relative;border-style:dashed;border-color:var(--blue);color:var(--blue)">' + (ok ? 'เปลี่ยนไฟล์' : '+ แนบไฟล์') + '<input type="file" accept=".pdf,.png,.jpg,.jpeg" data-up="fix:' + esc(a.id) + ':' + esc(x.id) + '" style="position:absolute;width:1px;height:1px;opacity:0" aria-label="แนบไฟล์สำหรับรายการ ' + (i + 1) + '"></label><button class="link" data-a="fixsample" data-id="' + esc(a.id) + '" data-f="' + esc(x.id) + '">ใช้ไฟล์ตัวอย่าง</button></div>'; }
      else { ok = !!String(f.ans[x.id] || '').trim(); ctl = '<textarea class="inp" style="margin-top:8px" rows="2" data-m="fix.' + a.id + '.ans.' + x.id + '" data-r="1" placeholder="ตอบหรืออธิบายการแก้ไข">' + esc(f.ans[x.id] || '') + '</textarea>'; }
      return { ok, html: '<div style="display:flex;gap:12px;align-items:flex-start"><span style="flex:none;width:24px;height:24px;border-radius:100px;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;background:' + (ok ? 'var(--g-bg)' : 'var(--r-bg)') + ';color:' + (ok ? 'var(--g-fg)' : 'var(--r-fg)') + '">' + (ok ? '✓' : '!') + '</span><div style="flex:1;min-width:0"><div style="font-weight:500">' + (i + 1) + '. ' + esc(x.text) + '</div>' + ctl + '</div></div>' };
    });
    const done = items.filter((x) => x.ok).length; const all = done === items.length;
    const due = (a.returnedAt || a.updatedAt) + 15 * C.DAY;
    return '<div style="margin-top:16px;border:1px solid #fbd5d0;border-radius:16px;overflow:hidden"><div style="padding:12px 16px;background:#fff5f4;display:flex;flex-wrap:wrap;gap:8px"><b style="color:#7a1d14">สิ่งที่เจ้าหน้าที่ขอให้แก้ (' + done + '/' + items.length + ')</b><span class="small" style="margin-left:auto;color:var(--r-fg)">แก้ภายใน ' + fmtD(due) + ' · เหลือ ' + daysLeft(due) + ' วัน</span></div><div style="padding:16px;display:flex;flex-direction:column;gap:14px">' + items.map((x) => x.html).join('') +
      '<div class="footer" style="border-top:1px solid var(--line);padding-top:12px"><span class="small muted">' + (all ? 'แก้ครบแล้ว' : 'แก้ให้ครบทุกรายการก่อนยื่น') + '</span><button class="btn solid" data-a="resubmit" data-id="' + esc(a.id) + '"' + (all ? '' : ' disabled') + '>ยื่นแก้ไข (รอบที่ ' + ((a.round || 1) + 1) + ') →</button></div></div></div>';
  }

  // =====================================================================
  // ผู้ประกอบการ · ชี้แจง PV
  // =====================================================================
  const PV_OP = ['รับหนังสือแจ้ง', 'ส่งคำชี้แจง', 'เจ้าหน้าที่พิจารณา', 'ตอบศุลกากรต่างประเทศ', 'ปิดเคส'];
  function viewOpPv(r) {
    const list = S.st.pv.filter((p) => p.companyId === S.company && p.status !== 'new').sort((a, b) => b.receivedAt - a.receivedAt);
    const sel = (r[2] && list.find((p) => p.id === r[2])) || list[0];
    const co = company(S.company);
    return hero('ผู้ประกอบการ / การตรวจสอบย้อนหลังถิ่นกำเนิดสินค้า · ' + co.short, 'เคส<em>ตรวจสอบย้อนหลัง</em>', 'เมื่อศุลกากรต่างประเทศขอตรวจสอบ C/O ของบริษัท กรมจะแจ้งที่นี่ ชี้แจงและติดตามสถานะได้ในหน้าเดียว') + '<div class="main">' +
      (co.watchlist ? '<div class="banner red" style="margin-bottom:16px">บริษัทอยู่ในมาตรการ <b>' + esc(co.watchlist) + '</b> · คำขอทุกฉบับต้องให้เจ้าหน้าที่ตรวจ ติดต่อกรมเพื่อขอปลดมาตรการ</div>' : '') +
      (list.length ? '<div class="row"><div class="col" style="flex:1 1 340px;gap:10px">' + list.map((p) => { const st = C.PV_STATUS[p.status]; return '<button class="item' + (sel.id === p.id ? ' sel' : '') + '" data-a="go" data-h="op/pv/' + esc(p.id) + '"><div style="display:flex;gap:8px;align-items:center"><span class="mono xs muted">' + esc(p.id) + '</span><span style="margin-left:auto">' + turnBadge(st.turn, 'op') + '</span></div><div style="font-weight:600;margin-top:6px">' + esc(p.authority) + ' ขอตรวจสอบ C/O</div><div class="small" style="color:var(--sub)">' + esc(p.coNo + ' · คำขอ ' + p.appId) + '</div><div class="small" style="margin-top:6px">' + esc(st.label) + '</div></button>'; }).join('') + '</div><div class="col grow">' + opPvDetail(sel) + '</div></div>' : '<div class="empty">บริษัทนี้ไม่มีเคสตรวจสอบย้อนหลัง · ลองเลือกบริษัท "สมุทรสาครฟู้ดแพ็ค" ที่มุมขวาบน</div>') + '</div>';
  }
  function opPvDetail(p) {
    const st = C.PV_STATUS[p.status]; const app = appById(p.appId) || { mats: [] };
    const idx = { waitingOp: 1, review: 2, replying: 3, closed: 4 }[p.status];
    const res = p.status === 'closed' ? (p.decision === 'confirm' ? 'ยืนยันได้ถิ่นกำเนิด' : 'ไม่ได้ถิ่นกำเนิด · ' + p.measure) : '';
    let form = '';
    if (p.status === 'waitingOp') {
      const f = (U.pvr = U.pvr || {})[p.id] = U.pvr[p.id] || { mats: C.clone((p.response && p.response.mats) || app.mats), docs: [], text: '' };
      const test = C.evaluate(Object.assign({}, app, { mats: f.mats.map((m) => Object.assign({}, m, { value: Number(m.value) || 0 })), docs: app.docs }), app.fta, data());
      const ready = [[f.mats.length > 0, 'มีโครงสร้างต้นทุน ' + f.mats.length + ' รายการ'], [f.docs.length > 0, 'แนบหลักฐานแล้ว ' + f.docs.length + ' ไฟล์'], [!!f.text.trim(), 'มีคำอธิบายประกอบ'], [test.pass, 'RVC ตามข้อมูลที่ชี้แจง ' + test.rvc + '% ' + (test.pass ? 'ยังผ่านเกณฑ์ ' + app.fta : 'ไม่ผ่านเกณฑ์ ' + app.fta)]];
      const okAll = ready.slice(0, 3).every((x) => x[0]);
      form = '<div class="card"><div class="cardhead"><h2>โครงสร้างต้นทุน (BOM)</h2><span class="small muted">คัดลอกจากคำขอ ' + esc(p.appId) + ' แก้เฉพาะส่วนที่เปลี่ยน</span><button class="btn sm r" data-a="pvmatadd" data-id="' + esc(p.id) + '">+ เพิ่มรายการ</button></div><div class="tw"><table class="t"><thead><tr><th scope="col">วัตถุดิบ</th><th scope="col">พิกัด</th><th scope="col">ประเทศกำเนิด</th><th scope="col" class="num">มูลค่า (USD)</th></tr></thead><tbody>' +
        f.mats.map((m, i) => { const o = app.mats[i]; const ch = !o || o.name !== m.name || o.origin !== m.origin || Number(o.value) !== Number(m.value) || (m.supplier || '') !== (o.supplier || ''); return '<tr' + (ch ? ' style="background:#fffaf3"' : '') + '><td><input class="inp" data-m="pvr.' + p.id + '.mats.' + i + '.name" value="' + esc(m.name) + '" aria-label="วัตถุดิบ"><input class="inp" style="margin-top:4px" data-m="pvr.' + p.id + '.mats.' + i + '.supplier" value="' + esc(m.supplier || '') + '" placeholder="ผู้จำหน่าย / ผู้ผลิต" aria-label="ผู้จำหน่าย"></td><td><input class="inp" style="width:100px" data-m="pvr.' + p.id + '.mats.' + i + '.hs" value="' + esc(m.hs) + '" aria-label="พิกัด"></td><td><select class="inp" data-m="pvr.' + p.id + '.mats.' + i + '.origin" data-r="1" aria-label="ประเทศ">' + Object.keys(C.COUNTRIES).map((k) => '<option value="' + k + '"' + (m.origin === k ? ' selected' : '') + '>' + esc(C.COUNTRIES[k]) + '</option>').join('') + '</select></td><td class="num"><input class="inp num" style="width:100px" data-m="pvr.' + p.id + '.mats.' + i + '.value" data-r="1" inputmode="decimal" value="' + esc(m.value) + '" aria-label="มูลค่า">' + (o && Number(o.value) !== Number(m.value) ? '<div class="xs muted">เดิม ' + N(o.value) + '</div>' : '') + '</td></tr>'; }).join('') +
        '</tbody></table></div></div><div class="card"><div class="cardhead"><h2>หลักฐานและคำชี้แจง</h2></div><div style="display:flex;flex-direction:column;gap:8px">' + f.docs.map((d, i) => docRow(d, false, '', '<button class="btn sm danger" data-a="pvdocdel" data-id="' + esc(p.id) + '" data-i="' + i + '">ลบ</button>')).join('') +
        '<div style="display:flex;flex-wrap:wrap;gap:8px"><label class="btn sm" style="position:relative;border-style:dashed;border-color:var(--blue);color:var(--blue)">+ แนบไฟล์<input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.mp4" data-up="pvr:' + esc(p.id) + '" style="position:absolute;width:1px;height:1px;opacity:0" aria-label="แนบหลักฐาน"></label><button class="link" data-a="pvsample" data-id="' + esc(p.id) + '">ใช้ไฟล์ตัวอย่าง</button></div></div>' +
        '<label class="f" style="margin-top:12px">คำชี้แจง<textarea class="inp" rows="3" data-m="pvr.' + p.id + '.text" data-r="1" placeholder="อธิบายการเปลี่ยนแปลงต้นทุนหรือผู้จำหน่าย">' + esc(f.text) + '</textarea></label>' +
        '<h3 style="margin:16px 0 8px">AI ตรวจความพร้อมก่อนส่ง</h3><div style="display:flex;flex-direction:column;gap:6px">' + ready.map(([ok, t], i) => '<div class="small" style="display:flex;gap:8px"><b style="color:' + (ok ? 'var(--g-fg)' : i === 3 ? 'var(--r-fg)' : 'var(--a-fg)') + '">' + (ok ? '✓' : '!') + '</b>' + esc(t) + '</div>').join('') + '</div>' +
        '<div class="footer" style="margin-top:14px"><span class="small muted">' + (okAll ? 'พร้อมส่ง' : 'ใส่ข้อมูลให้ครบก่อนส่ง') + '</span><button class="btn solid" data-a="pvsend" data-id="' + esc(p.id) + '"' + (okAll ? '' : ' disabled') + '>ส่งคำชี้แจง →</button></div></div>';
    }
    return '<div class="card hl"><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><span class="mono" style="color:var(--blue)">' + esc(p.id) + '</span><span class="small" style="color:var(--sub)">' + esc(app.fta + ' · ' + p.coNo) + '</span><span style="margin-left:auto">' + turnBadge(st.turn, 'op') + '</span></div><div style="font-size:22px;font-weight:600;color:var(--head);margin-top:8px">' + esc(p.authority) + ' ขอตรวจสอบ ' + esc(app.product || '') + '</div>' +
      tracker(PV_OP, idx, p.status === 'closed' ? (p.decision === 'confirm' ? 'green' : 'red') : st.turn === 'op' ? 'red' : 'amber', ['', 'รอบที่ ' + p.round, p.status === 'review' ? 'กำลังพิจารณา' : '', p.status === 'replying' ? 'กำลังออกหนังสือ' : '', res]) +
      '<div class="now" style="background:' + (st.turn === 'op' ? 'var(--r-bg)' : 'var(--a-bg)') + '"><b>ตอนนี้:</b> ' + esc(p.status === 'waitingOp' ? 'กรมขอให้ชี้แจง กำหนดส่งภายใน ' + fmtD(p.dueOp) + ' (เหลือ ' + daysLeft(p.dueOp) + ' วัน)' : p.status === 'review' ? 'ส่งคำชี้แจงแล้ว เจ้าหน้าที่กำลังพิจารณา' : p.status === 'replying' ? 'พิจารณาแล้ว กรมกำลังออกหนังสือตอบ' + p.authority : 'ปิดเคส: ' + res) + '</div>' +
      '</div>' + ((p.letters || []).some((l) => l.lang === 'th') ? '<div class="card"><div class="cardhead"><h2>หนังสือจากกรม</h2><span class="small muted">' + (p.letters || []).filter((l) => l.lang === 'th').length + ' ฉบับ</span></div>' + lettersList(p, (l) => l.lang === 'th', 'op-' + p.id) + '</div>' : '') + form +
      '<div class="card"><div class="cardhead"><h2>ประวัติการส่งไป–ส่งกลับ</h2></div>' + history(p.history, 'op') + '</div>';
  }

  // =====================================================================
  // เจ้าหน้าที่ · คิวงาน
  // =====================================================================
  function viewQueue() {
    const apps = S.st.apps.filter((a) => a.status !== 'draft');
    const q = String(U.qq || '').trim().toLowerCase();
    const flt = (a) => !q || (a.id + a.product + company(a.companyId).short + a.fta).toLowerCase().includes(q);
    const lane = (title, sub, dot, items, note, extra) => '<section class="lane"><div class="lh"><i style="width:7px;height:7px;border-radius:9px;background:' + dot + '"></i><h3>' + title + '</h3><span class="small" style="margin-left:auto;color:var(--blue);font-weight:500">' + items.length + '</span></div><div class="xs muted" style="padding:0 4px">' + sub + '</div>' + (extra ? '<div>' + extra + '</div>' : '') +
      (items.length ? items.map((a) => { const co = company(a.companyId); return '<button class="qcard" data-a="go" data-h="off/review/' + esc(a.id) + '"><div style="display:flex;gap:8px;align-items:center"><span class="mono xs muted">' + esc(a.id) + '</span>' + (a.round > 1 && a.status === 'officer' ? '<span class="pill t-blue">แก้ไขรอบที่ ' + a.round + '</span>' : '') + '<span style="margin-left:auto">' + riskPill(co) + '</span></div><div style="font-weight:600;font-size:14px;margin-top:6px">' + esc(a.product) + '</div><div class="small" style="color:var(--sub)">' + esc(co.short) + '</div><div style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px"><span class="pill t-gray">' + esc(a.fta) + '</span><span class="muted" style="margin-left:auto">AI</span><span class="mono" style="color:' + (a.ai && a.ai.conf >= S.st.settings.threshold ? 'var(--blue)' : 'var(--r-fg)') + '">' + (a.ai && a.ai.conf != null ? a.ai.conf + '%' : '—') + '</span></div><div class="xs muted" style="margin-top:6px;line-height:1.45">' + esc(note(a)) + '</div></button>'; }).join('') : '<div class="xs muted" style="padding:8px 4px">ไม่มีรายการ</div>') + '</section>';
    const byAge = (a, b) => a.updatedAt - b.updatedAt;
    const grn = apps.filter((a) => a.status === 'officer' && a.line === 'green' && a.round === 1 && flt(a)).sort(byAge);
    const red = apps.filter((a) => a.status === 'officer' && !(a.line === 'green' && a.round === 1) && flt(a)).sort(byAge);
    const ret = apps.filter((a) => a.status === 'returned' && flt(a)).sort((a, b) => b.updatedAt - a.updatedAt);
    const ok = apps.filter((a) => a.status === 'approved' && flt(a)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 10);
    const rej = apps.filter((a) => a.status === 'rejected' && flt(a));
    const wl = S.st.companies.filter((c) => c.watchlist && red.some((a) => a.companyId === c.id));
    const batch = grn.filter((a) => C.aiSuggest(a) === 'approve');
    const batchBtn = batch.length ? '<button class="btn sm ' + (U.qarm ? 'solid' : 'pri') + '" data-a="batchok">' + (U.qarm ? 'กดอีกครั้งเพื่อยืนยัน ' + batch.length + ' รายการ' : 'ยืนยันทั้งหมดตาม AI (' + batch.length + ')') + '</button>' : '';
    return hero('เจ้าหน้าที่ / ตรวจคำขอตรวจสอบถิ่นกำเนิดสินค้า · ' + S.officer, 'คิว<em>คำขอ</em>', 'AI คัดแยกเส้นทางมาให้ แต่ทุกคำขอต้องมีเจ้าหน้าที่กดยืนยันก่อนอนุมัติ (Human in the loop) · Green Line ยืนยันแบบเร็ว · Red Line ตรวจละเอียด', '<div class="grid g4" style="margin-top:16px">' + [['Green Line รอยืนยัน', grn.length, 'AI แนะนำอนุมัติ'], ['Red Line รอตรวจ', red.length, 'ตรวจละเอียด'], ['รอผู้ประกอบการแก้', ret.length, 'ส่งกลับแล้ว'], ['เกณฑ์ Green Line', S.st.settings.threshold + '%', 'ตั้งค่าโดยผู้ดูแลระบบ']].map(([k, v, s2]) => '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s2 + '</div></div>').join('') + '</div>') +
      '<div class="main">' + wl.map((c) => '<div class="banner red" style="margin-bottom:12px"><b>แจ้งเตือน ' + esc(c.watchlist) + ':</b> ' + esc(c.name) + ' มีคำขอรอตรวจ</div>').join('') +
      '<div style="display:flex;gap:10px;align-items:center;margin-bottom:14px"><input class="inp" style="max-width:340px" data-m="qq" data-r="1" value="' + esc(U.qq || '') + '" placeholder="ค้นหาเลขคำขอ สินค้า บริษัท" aria-label="ค้นหาคำขอ"></div>' +
      '<div class="kanban">' + lane('Green Line · รอยืนยัน', 'AI แนะนำอนุมัติ · ดูผลย่อแล้วกดยืนยัน', 'var(--g-dot)', grn, (a) => 'ยื่น ' + fmtDT(a.createdAt) + ' · RVC ' + (a.ai ? a.ai.rvc : '') + '%', batchBtn) +
      lane('Red Line · ตรวจละเอียด', 'ต้องให้เจ้าหน้าที่ตัดสิน · เก่าสุดก่อน', 'var(--r-dot)', red, (a) => (a.round > 1 ? 'ยื่นแก้ไข ' + fmtDT(a.updatedAt) + ' · ' : '') + (a.ai ? a.ai.reasons.join(' · ') : '')) +
      lane('ส่งกลับแก้ไข', 'รอผู้ประกอบการแก้ไข', 'var(--a-dot)', ret, (a) => 'ส่งกลับ ' + fmtDT(a.returnedAt || a.updatedAt) + ' · ' + (a.fixes || []).length + ' รายการ') +
      lane('อนุมัติแล้ว', 'ล่าสุด 10 รายการ', '#3b82f6', ok, (a) => (a.line === 'green' && a.round === 1 ? 'ยืนยัน Green Line โดย ' : 'อนุมัติโดย ') + (a.approvedBy || '') + (a.override ? ' · ต่างจาก AI' : '')) +
      (rej.length ? lane('ปฏิเสธ', 'แจ้งผลแล้ว', '#94a3b8', rej, (a) => a.decisionReason || '') : '') + '</div></div>';
  }

  // =====================================================================
  // เจ้าหน้าที่ · ตรวจคำขอ (process flow 6 ขั้น)
  // =====================================================================
  const REV = [['ข้อมูลคำขอ', 'รับเรื่องจากคิว'], ['ตรวจเอกสาร', 'Preview ไฟล์ที่ยื่น'], ['ผลวิเคราะห์ AI', 'เกณฑ์และเหตุผล'], ['ความเสี่ยง', 'ข้อมูลหน่วยงานภายนอก'], ['วินิจฉัย', 'อนุมัติ / ส่งกลับ / ปฏิเสธ'], ['เสร็จสิ้น', 'บันทึกและส่งต่อ']];
  const aiPick = (a) => C.aiSuggest(a);
  function autoFixes(a) {
    return (a.ai ? a.ai.issues : []).filter((i) => i.key !== 'margin').map((i) => i.key === 'fob' ? { key: 'fob', field: 'fob', expect: i.expect, text: 'แก้ราคา FOB ในแบบฟอร์มให้ตรงกับใบกำกับสินค้า (' + N(i.expect) + ' USD)' } : i.key === 'coo' ? { key: 'coo', kind: 'file', docKind: 'coo', text: i.text } : i.key.startsWith('doc-') ? { key: i.key, kind: 'file', docKind: i.key.slice(4), text: 'แนบ' + C.KIND[i.key.slice(4)] } : { key: i.key, text: i.text });
  }
  function viewReview(r) {
    const a = appById(r[2]);
    if (!a) return hero('เจ้าหน้าที่', 'ไม่พบคำขอ', '') + '<div class="main"><a href="#/off/queue">← กลับคิวงาน</a></div>';
    const R = (U.rev = U.rev || {})[a.id] = U.rev[a.id] || { step: a.status === 'officer' ? 1 : 6, doc: 0, pick: null, reason: '', fx: {}, custom: [], ct: '', decided: null };
    if (a.status !== 'officer' && R.step < 6 && !R.decided) R.step = 6;
    const co = company(a.companyId);
    const can = (n) => a.status === 'officer' ? n <= 5 : n === 6;
    const lastFix = a.round > 1 ? (a.history || []).filter((h) => h.who === 'off' && h.dir === 'back').slice(-1)[0] : null;
    const lastResub = a.round > 1 ? (a.history || []).filter((h) => h.who === 'op' && h.dir === 'go').slice(-1)[0] : null;
    const head = '<div class="card" style="padding:14px 18px;display:flex;flex-wrap:wrap;gap:10px;align-items:center"><span class="mono" style="color:var(--blue)">' + esc(a.id) + '</span><b style="font-size:16px;color:var(--head)">' + esc(a.product) + '</b><span class="small" style="color:var(--sub)">' + esc(co.short + ' · ' + a.fta + ' → ' + cn(a.dest) + ' · พิกัด ' + a.hs) + '</span><span style="margin-left:auto;display:flex;gap:6px">' + riskPill(co) + pill(C.statusLabel(a), statusTone(a)) + '</span></div>' +
      (lastFix && a.status === 'officer' ? '<div class="banner blue"><b>แก้ไขรอบที่ ' + a.round + '</b> · รอบก่อนขอ: ' + esc(lastFix.body) + (lastResub ? ' · ผู้ประกอบการแก้: ' + esc(lastResub.body) : '') + '</div>' : '');
    let body = '';
    if (R.step === 1) body = '<div class="card"><h2 style="margin-bottom:12px">ข้อมูลคำขอ</h2><div class="grid g3">' + kv('ผู้ยื่น', esc(co.name)) + kv('สินค้า', esc(a.product + ' (' + (a.productEn || '') + ')')) + kv('พิกัด', esc(a.hs)) + kv('ปลายทาง', esc(cn(a.dest))) + kv('ความตกลง', esc(a.fta)) + kv('ราคา FOB', N(a.fob) + ' USD') + kv('ยื่นเมื่อ', fmtDT(a.createdAt)) + kv('รอบที่', a.round || 1) + kv('ผล AI', esc(a.ai ? (a.ai.pass === null ? 'ต้องตรวจเอง' : a.ai.pass ? 'ผ่าน' : 'ไม่ผ่าน') + (a.ai.conf != null ? ' · ' + a.ai.conf + '%' : '') : '—')) + '</div>' + (a.line === 'green' && a.round === 1 && a.status === 'officer' ? '<div class="banner" style="margin-top:16px;background:var(--g-bg);color:var(--g-fg)"><span style="flex:1 1 320px"><b>Green Line · AI แนะนำอนุมัติ</b> ผ่านเกณฑ์และความเชื่อมั่นถึงเกณฑ์ ตรวจผลย่อแล้วกดยืนยัน หรือเปิดดูทีละขั้นก็ได้</span><button class="btn sm pri" data-a="quickok" data-id="' + esc(a.id) + '">ไปยืนยัน →</button></div>' : a.ai ? '<div class="now" style="background:var(--a-bg)"><b>เหตุที่เข้า Red Line:</b> ' + esc(a.ai.reasons.join(' · ')) + '</div>' : '') + '</div>';
    if (R.step === 2) body = '<div class="row"><div class="col" style="flex:1 1 300px;gap:8px"><div class="card"><h2 style="margin-bottom:10px">เอกสารที่ยื่น</h2><div style="display:flex;flex-direction:column;gap:8px">' + (a.docs || []).map((d, i) => docRow(d, i === R.doc, 'data-a="revdoc" data-id="' + esc(a.id) + '" data-i="' + i + '"')).join('') + '</div><div style="margin-top:14px;display:flex;flex-direction:column;gap:6px;font-size:14px">' + ['inv', 'bom', 'proc'].map((k) => (a.docs || []).some((d) => d.kind === k) ? '<div><b style="color:var(--g-fg)">✓</b> มี' + C.KIND[k] + '</div>' : '<div><b style="color:var(--r-fg)">!</b> ไม่มี' + C.KIND[k] + '</div>').join('') + (Number(a.invoiceFob) && Number(a.invoiceFob) !== Number(a.fob) ? '<div><b style="color:var(--a-fg)">!</b> FOB แบบฟอร์ม ' + N(a.fob) + ' ≠ ใบกำกับ ' + N(a.invoiceFob) + '</div>' : '<div><b style="color:var(--g-fg)">✓</b> FOB ตรงกับใบกำกับสินค้า</div>') + '</div></div></div><div class="col grow">' + ((a.docs || [])[R.doc] ? paper(a, a.docs[R.doc]) : '<div class="empty">ไม่มีเอกสาร</div>') + '</div></div>';
    if (R.step === 3) body = '<div class="row"><div class="col grow">' + aiCard(a.ai) + '</div><div class="col side">' + chatBox('rev-' + a.id, a.id) + '</div></div>';
    if (R.step === 4) { const others = S.st.apps.filter((x) => x.companyId === a.companyId && x.id !== a.id && x.status !== 'draft'); const pvs = S.st.pv.filter((p) => p.companyId === a.companyId);
      body = '<div class="card"><div class="cardhead"><h2>ความเสี่ยงการแอบอ้างถิ่นกำเนิด</h2>' + riskPill(co) + (co.watchlist ? pill(co.watchlist, 'red') : '') + '<span class="small muted r">ข้อมูลจำลองจาก DBD · กรมโรงงานฯ · ศุลกากร · ROVERs</span></div><div class="grid g2">' + (co.factors || []).map((t) => '<div style="display:flex;gap:10px;padding:13px;border:1px solid var(--line);border-radius:12px;font-size:14px"><i style="flex:none;width:8px;height:8px;margin-top:7px;border-radius:9px;background:' + (co.risk === 'R' ? 'var(--r-dot)' : co.risk === 'Y' ? 'var(--a-dot)' : 'var(--g-dot)') + '"></i>' + esc(t) + '</div>').join('') + '</div><div class="grid g3" style="margin-top:12px">' + kv('คำขออื่นของบริษัท', others.length + ' รายการ · ส่งกลับ ' + others.filter((x) => x.status === 'returned').length) + kv('ตรวจสอบย้อนหลัง', pvs.length ? pvs.map((p) => p.id + ' ' + C.PV_STATUS[p.status].label).join(', ') : 'ไม่มี') + kv('มาตรการ', esc(co.watchlist || 'ไม่มี')) + '</div>' + (co.watchlist ? '<div class="footer" style="margin-top:12px"><span class="small muted">ปลดมาตรการได้เมื่อบริษัทแก้ไขครบตามที่กรมกำหนด</span><button class="btn sm" data-a="release" data-id="' + esc(co.id) + '">ปลดมาตรการ</button></div>' : '') + '</div>'; }
    if (R.step === 5) {
      const ai = aiPick(a); const af = autoFixes(a);
      af.forEach((f) => { if (R.fx[f.key] === undefined) R.fx[f.key] = true; });
      const over = R.pick && R.pick !== ai && !(ai === 'reject' && R.pick === 'return');
      const L = { approve: 'อนุมัติ', return: 'ส่งกลับให้แก้ไข', reject: 'ปฏิเสธ' };
      body = '<div class="card"><h2>คำวินิจฉัย</h2><p class="small" style="color:var(--sub)">AI แนะนำ: <b>' + L[ai] + '</b></p><div style="display:flex;flex-wrap:wrap;gap:8px">' + Object.keys(L).map((k) => '<button class="btn' + (R.pick === k ? ' on' : '') + '" data-a="pick" data-id="' + esc(a.id) + '" data-v="' + k + '">' + L[k] + '</button>').join('') + '</div>' +
        (R.pick === 'return' ? '<div style="margin-top:16px;border:1px solid var(--line);border-radius:14px;padding:14px"><h3>รายการที่ให้ผู้ประกอบการแก้</h3><p class="xs muted" style="margin:2px 0 10px">ผู้ประกอบการจะเห็นเป็นรายการ แก้เฉพาะข้อเหล่านี้ ไม่ต้องกรอกใหม่ทั้งฟอร์ม</p>' + af.map((f) => '<label class="chk" style="margin-bottom:8px"><input type="checkbox" data-m="rev.' + a.id + '.fx.' + f.key + '" data-r="1"' + (R.fx[f.key] ? ' checked' : '') + '>' + esc(f.text) + ' <span class="pill t-blue">AI เสนอ</span></label>').join('') + R.custom.map((t, i) => '<div class="chk" style="margin-bottom:8px"><span style="width:20px">•</span>' + esc(t) + '<button class="link" data-a="custdel" data-id="' + esc(a.id) + '" data-i="' + i + '">ลบ</button></div>').join('') + '<div style="display:flex;gap:8px;margin-top:6px"><input class="inp" data-m="rev.' + a.id + '.ct" value="' + esc(R.ct) + '" placeholder="เพิ่มรายการเอง เช่น ขอใบอนุญาตโรงงานฉบับต่ออายุ" data-enter="custadd" data-id="' + esc(a.id) + '"><button class="btn sm" data-a="custadd" data-id="' + esc(a.id) + '">เพิ่ม</button></div></div>' : '') +
        (over ? '<div class="banner amber" style="margin-top:14px">คำวินิจฉัยนี้ต่างจากที่ AI แนะนำ ต้องระบุเหตุผล (บันทึกเพื่อใช้ปรับปรุง AI)</div>' : '') +
        '<label class="f" style="margin-top:14px">เหตุผล / หมายเหตุ ' + (over || R.pick === 'reject' ? '(จำเป็น)' : '(ไม่บังคับ)') + '<textarea class="inp" rows="3" data-m="rev.' + a.id + '.reason" data-r="1">' + esc(R.reason) + '</textarea></label></div>';
    }
    if (R.step === 6) {
      const next = S.st.apps.filter((x) => x.status === 'officer' && x.id !== a.id).sort((x, y) => x.updatedAt - y.updatedAt)[0];
      const D = { approved: ['✓', 'var(--g-bg)', 'var(--g-fg)', a.line === 'green' && a.round === 1 ? 'ยืนยันผล AI และอนุมัติแล้ว' : 'อนุมัติแล้ว', 'บันทึกชื่อผู้ยืนยัน (' + (a.approvedBy || '') + ') ใน Audit Log ส่งต่อข้อมูลไปขอหนังสือรับรองใน Smart C/O และแจ้งผู้ประกอบการแล้ว'], returned: ['↺', 'var(--a-bg)', 'var(--a-fg)', 'ส่งกลับให้ผู้ประกอบการแก้ไขแล้ว', 'ผู้ประกอบการเห็นรายการที่ต้องแก้ในหน้า "สถานะงาน" ทันที เมื่อยื่นแก้ไขจะกลับมาที่คิวของคุณพร้อมป้ายรอบที่'], rejected: ['×', 'var(--r-bg)', 'var(--r-fg)', 'ปฏิเสธคำขอแล้ว', 'แจ้งผลผู้ประกอบการและเพิ่มประวัติในข้อมูลความเสี่ยงของบริษัท'], officer: ['…', 'var(--a-bg)', 'var(--a-fg)', 'รอตรวจ', ''], draft: ['', '', '', '', ''] }[a.status] || ['', '', '', C.statusLabel(a), ''];
      body = '<div class="card hl"><div style="display:flex;gap:12px;align-items:center"><span style="width:40px;height:40px;border-radius:100px;background:' + D[1] + ';color:' + D[2] + ';font-size:20px;font-weight:600;display:flex;align-items:center;justify-content:center">' + D[0] + '</span><div><div style="font-size:20px;font-weight:600;color:var(--head)">' + esc(D[3]) + '</div><div class="small muted">' + esc(a.id + ' · ' + C.statusLabel(a)) + '</div></div></div><p style="color:var(--sub)">' + esc(D[4]) + '</p><div class="footer"><a class="btn" href="#/off/queue">กลับคิวงาน</a>' + (next ? '<button class="btn pri" data-a="go" data-h="off/review/' + esc(next.id) + '">ตรวจคำขอถัดไป · ' + esc(next.id) + ' →</button>' : '') + '</div></div><div class="card"><div class="cardhead"><h2>ประวัติการส่งไป–ส่งกลับ</h2></div>' + history(a.history || [], 'off') + '</div>';
    }
    const foot = R.step >= 1 && R.step <= 5 && a.status === 'officer' ? '<div class="footer"><button class="btn" data-a="' + (R.step === 1 ? 'go' : 'revgo') + '" data-h="off/queue" data-id="' + esc(a.id) + '" data-n="' + (R.step - 1) + '">← ' + (R.step === 1 ? 'คิวงาน' : REV[R.step - 2][0]) + '</button>' + (R.step < 5 ? '<button class="btn pri" data-a="revgo" data-id="' + esc(a.id) + '" data-n="' + (R.step + 1) + '">' + REV[R.step][0] + ' →</button>' : '<button class="btn solid" data-a="decide" data-id="' + esc(a.id) + '"' + (R.pick ? '' : ' disabled') + '>ยืนยันคำวินิจฉัย →</button>') + '</div>' : '';
    return hero('เจ้าหน้าที่ / ตรวจคำขอ · ' + S.officer, REV[R.step - 1][0], '', stepper(REV, R.step, can, 'revgo', a.id)) + '<div class="main"><div class="col">' + head + body + foot + '</div></div>';
  }

  // ---------- หนังสือราชการ ----------
  function letterPaper(L) {
    const lines = (t) => esc(t || '').replace(/\n/g, '<br>');
    const paras = (t) => String(t || '').split(/\n\s*\n/).map((p) => '<p class="ind">' + lines(p.trim()) + '</p>').join('');
    const att = (L.attachT != null ? String(L.attachT).split('\n') : (L.attach || [])).map((x) => x.trim()).filter(Boolean);
    if (L.lang === 'en') return '<div class="letter en"><div class="wm">DEMO · SAMPLE</div><div style="text-align:center"><div class="emb" style="margin:0 auto 8px">emblem</div><b>DEPARTMENT OF FOREIGN TRADE</b><br>Ministry of Commerce, Thailand</div><div style="display:flex;justify-content:space-between;margin:20px 0 14px"><span>No. ' + esc(L.no || 'MOC 0806/……') + '</span><span>' + esc(C.enDate(L.date || Date.now())) + '</span></div><p>' + lines(L.to) + '</p><p><b>Subject:</b> ' + esc(L.subject) + '</p>' + (L.ref ? '<p><b>Reference:</b> ' + esc(L.ref) + '</p>' : '') + paras(L.body).replace(/class="ind"/g, '') + (att.length ? '<p><b>Enclosures:</b><br>' + att.map((a, i) => (i + 1) + '. ' + esc(a)).join('<br>') + '</p>' : '') + '<div class="sig" style="margin-left:50%;text-align:left">Yours faithfully,<br><br><br>' + esc((L.sign || {}).name) + '<br>' + lines((L.sign || {}).title) + '</div></div>';
    return '<div class="letter"><div class="wm">ตัวอย่างสำหรับ Demo</div><div class="lh"><div style="padding-top:40px">ที่ ' + esc(L.no || 'พณ 0806/……') + '</div><div class="emb">ตรา<br>ส่วนราชการ</div><div class="addr" style="padding-top:40px">กรมการค้าต่างประเทศ<br>กระทรวงพาณิชย์</div></div><div class="dt">' + esc(C.thDate(L.date || Date.now())) + '</div><p><b>เรื่อง</b>&nbsp; ' + esc(L.subject) + '</p><p><b>เรียน</b>&nbsp; ' + lines(L.to) + '</p>' + (L.ref ? '<p><b>อ้างถึง</b>&nbsp; ' + esc(L.ref) + '</p>' : '') + (att.length ? '<p><b>สิ่งที่ส่งมาด้วย</b>&nbsp; ' + att.map((a, i) => (att.length > 1 ? (i + 1) + '. ' : '') + esc(a)).join('<br><span style="padding-left:7.2em"></span>') + '</p>' : '') + '<div style="margin-top:10px">' + paras(L.body) + '</div><div class="sig">ขอแสดงความนับถือ<br><br><br>' + esc((L.sign || {}).name) + '<br>' + lines((L.sign || {}).title) + '</div><div class="ft">กองบริหารการนำเข้าและรับรองถิ่นกำเนิดสินค้า<br>ออกผ่านระบบ ROVERs PLUS</div></div>';
  }
  function letterEditor(path, L) {
    const f = (k, label, rows, ph) => '<label class="f">' + label + (rows ? '<textarea class="inp" rows="' + rows + '" data-m="' + path + '.' + k + '" data-r="1"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(L[k] || '') + '</textarea>' : '<input class="inp" data-m="' + path + '.' + k + '" data-r="1" value="' + esc(L[k] || '') + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>') + '</label>';
    const en = L.lang === 'en';
    return '<div class="row"><div class="col" style="flex:1 1 360px;gap:10px">' + f('no', en ? 'No.' : 'ที่', 0, en ? 'ออกเลขอัตโนมัติเมื่อส่ง' : 'ออกเลขอัตโนมัติเมื่อส่ง') + f('subject', en ? 'Subject' : 'เรื่อง') + f('to', en ? 'To' : 'เรียน', 2) + f('ref', en ? 'Reference' : 'อ้างถึง') + f('attachT', en ? 'Enclosures (หนึ่งบรรทัดต่อรายการ)' : 'สิ่งที่ส่งมาด้วย (หนึ่งบรรทัดต่อรายการ)', 2) + f('body', en ? 'Body' : 'เนื้อความ', 11) + '<div class="grid g2">' + '<label class="f">' + (en ? 'Signatory' : 'ผู้ลงนาม') + '<input class="inp" data-m="' + path + '.sign.name" data-r="1" value="' + esc((L.sign || {}).name) + '"></label><label class="f">' + (en ? 'Title' : 'ตำแหน่ง') + '<textarea class="inp" rows="2" data-m="' + path + '.sign.title" data-r="1">' + esc((L.sign || {}).title) + '</textarea></label></div></div>' +
      '<div class="col" style="flex:1 1 420px"><div class="small muted" style="display:flex;align-items:center;gap:8px">ตัวอย่างหนังสือ' + (MEM ? '' : '<button class="btn sm" style="margin-left:auto" data-a="printdraft" data-path="' + esc(path) + '">พิมพ์ / บันทึก PDF</button>') + '</div>' + letterPaper(L) + '</div></div>';
  }
  const edState = (L) => Object.assign({}, L, { attachT: (L.attach || []).join('\n'), sign: Object.assign({}, L.sign) });
  const edOut = (L) => { const o = Object.assign({}, L, { attach: String(L.attachT || '').split('\n').map((x) => x.trim()).filter(Boolean) }); delete o.attachT; return o; };
  function lettersList(p, pred, key) {
    const ls2 = (p.letters || []).filter(pred);
    if (!ls2.length) return '<div class="empty">ยังไม่มีหนังสือ</div>';
    const sel = U.lsel && U.lsel[key] ? ls2.find((l) => l.id === U.lsel[key]) || ls2[ls2.length - 1] : ls2[ls2.length - 1];
    return '<div class="row"><div class="col" style="flex:1 1 280px;gap:8px">' + ls2.map((l) => '<button class="doc' + (l.id === sel.id ? ' sel' : '') + '" style="text-align:left;cursor:pointer" data-a="lsel" data-k="' + esc(key) + '" data-id="' + esc(l.id) + '"><span class="ext img">' + (l.lang === 'en' ? 'EN' : 'TH') + '</span><div style="flex:1;min-width:0"><div style="font-size:14px">' + esc(l.subject) + '</div><div class="xs muted">ที่ ' + esc(l.no) + ' · ' + fmtD(l.sentAt || l.date) + '</div></div></button>').join('') + '</div><div class="col" style="flex:2 1 420px">' + (MEM ? '' : '<div style="text-align:right"><button class="btn sm" data-a="printsent" data-pv="' + esc(p.id) + '" data-id="' + esc(sel.id) + '">พิมพ์ / บันทึก PDF</button></div>') + letterPaper(sel) + '</div></div>';
  }
  function reqPaper(p) {
    return '<div class="prevbox"><div class="paper"><div style="text-align:center;font-weight:700;font-size:16px">' + esc(String(C.COUNTRIES_EN[p.country] || p.country).toUpperCase()) + ' CUSTOMS ADMINISTRATION</div><div style="text-align:center;margin-bottom:14px">Request for Retroactive Verification (sample)</div><div>Ref. No. <span class="hl">' + esc(p.refNo) + '</span> · Date <span class="hl">' + esc(C.enDate(p.refDate || p.receivedAt)) + '</span></div><p>To: Department of Foreign Trade, Thailand</p><p>We request verification of Certificate of Origin No. <span class="hl">' + esc(p.coNo) + '</span>. Reason: ' + esc((p.issues || []).map((k) => ({ rvc: 'regional value content', source: 'source of materials', process: 'production process', sign: 'signature / seal' }[k] || k)).join(', ') || 'as stated') + '.</p></div></div>';
  }
  function printHTML(L) {
    const w = window.open('', '_blank');
    if (!w) { toast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ อนุญาต pop-up แล้วลองใหม่', true); return; }
    const css = Array.from(document.styleSheets).map((ss) => { try { return Array.from(ss.cssRules).map((r) => r.cssText).join('\n'); } catch (e) { return ''; } }).join('\n');
    w.document.write('<!doctype html><html lang="th"><head><meta charset="utf-8"><title>' + esc(L.subject) + '</title><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600&display=swap" rel="stylesheet"><style>' + css + '@page{size:A4;margin:0}body{background:#fff;margin:0}.letter{box-shadow:none;border-radius:0;min-height:297mm}</style></head><body>' + letterPaper(L) + '<script>setTimeout(function(){window.print()},600)<\/script></body></html>');
    w.document.close();
  }

  // =====================================================================
  // เจ้าหน้าที่ · Post-Verification
  // =====================================================================
  const PVO = [['รับเรื่อง', 'ที่มาและกำหนดเวลา'], ['แจ้งผู้ประกอบการ', 'ออกหนังสือขอให้ชี้แจง'], ['รับคำชี้แจง', 'หลักฐานที่ได้รับ'], ['วิเคราะห์และตรวจโรงงาน', 'AI เทียบ BOM · ตรวจ ณ สถานประกอบการ'], ['พิจารณา', 'ผลและมาตรการ'], ['ออกหนังสือแจ้งผล', 'ตอบต่างประเทศ / แจ้งผู้ประกอบการ']];
  const pvMax = (p) => ({ new: 2, waitingOp: 4, review: 5, replying: 6, closed: 6 }[p.status]);
  const dateIn = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const dateOut = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : Date.now(); };
  const ctxOf = (p) => ({ app: appById(p.appId) || {}, company: company(p.companyId) });
  function viewPvNew() {
    const used = new Set(S.st.pv.filter((x) => x.status !== 'closed').map((x) => x.appId));
    const elig = S.st.apps.filter((a) => a.status === 'approved');
    const N = U.pvnew = U.pvnew || { source: 'foreign', country: 'IN', authority: '', refNo: '', refDate: dateIn(Date.now()), coNo: '', issues: { rvc: true }, reason: '', inDocs: [], reading: 0, read: false };
    const match = elig.find((a) => C.coNoOf(a) === String(N.coNo).trim().toUpperCase());
    const fta = match ? S.st.ftas.find((f) => f.code === match.fta) || { verifyDays: 90 } : null;
    const foreign = N.source === 'foreign';
    const ok = match && (!foreign || String(N.refNo).trim()) && !used.has(match.id);
    const due = match && foreign ? dateOut(N.refDate) + (fta.verifyDays || 90) * C.DAY : null;
    return hero('เจ้าหน้าที่ / Post-Verification / สร้างเรื่องใหม่', 'สร้างเรื่อง<em>ตรวจสอบย้อนหลัง</em>', 'บันทึกคำขอตรวจสอบจากศุลกากรต่างประเทศ หรือเปิดเรื่องตรวจเอง ระบบผูกกับ C/O และคำขอเดิม และตั้งกำหนดตอบตามความตกลงให้') + '<div class="main"><div class="row"><div class="col grow">' +
      '<div class="card"><h2 style="margin-bottom:12px">ที่มาของเรื่อง</h2><div style="display:flex;flex-wrap:wrap;gap:8px">' + [['foreign', 'ศุลกากรประเทศปลายทางขอให้ตรวจ'], ['dft', 'กรมฯ ตรวจเอง']].map(([k, l]) => '<button class="btn' + (N.source === k ? ' on' : '') + '" data-a="pvsrc" data-v="' + k + '">' + l + '</button>').join('') + '</div>' +
      (foreign ? '<div class="grid g2" style="margin-top:14px"><label class="f">ประเทศ<select class="inp" data-m="pvnew.country">' + Object.keys(C.COUNTRIES).filter((k) => k !== 'TH').map((k) => '<option value="' + k + '"' + (N.country === k ? ' selected' : '') + '>' + esc(C.COUNTRIES[k]) + '</option>').join('') + '</select></label><label class="f">หน่วยงานที่ขอ<input class="inp" data-m="pvnew.authority" value="' + esc(N.authority) + '" placeholder="ศุลกากร' + esc(C.COUNTRIES[N.country] || '') + '"></label><label class="f">เลขที่หนังสือของต่างประเทศ<input class="inp" data-m="pvnew.refNo" data-r="1" value="' + esc(N.refNo) + '"></label><label class="f">ลงวันที่<input class="inp" type="date" data-m="pvnew.refDate" data-r="1" value="' + esc(N.refDate) + '"></label></div>' +
        '<h3 style="margin:16px 0 8px">หนังสือคำขอจากต่างประเทศ</h3><div style="display:flex;flex-direction:column;gap:8px">' + N.inDocs.map((d, i) => docRow(d, false, '', '<button class="btn sm danger" data-a="pvindel" data-i="' + i + '">ลบ</button>')).join('') + '</div><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;align-items:center"><label class="btn sm" style="position:relative;border-style:dashed;border-color:var(--blue);color:var(--blue)">+ แนบไฟล์<input type="file" accept=".pdf,.png,.jpg,.jpeg" data-up="pvin" style="position:absolute;width:1px;height:1px;opacity:0" aria-label="แนบหนังสือคำขอ"></label><button class="link" data-a="pvinsample">ใช้หนังสือตัวอย่าง</button>' + (N.inDocs.length ? '<button class="btn sm pri" style="margin-left:auto" data-a="pvinread"' + (N.reading ? ' disabled' : '') + '>' + (N.reading ? '<span class="spin"></span> AI กำลังอ่าน…' : 'ให้ AI อ่านหนังสือ') + '</button>' : '') + '</div>' + (N.read ? '<div class="banner blue" style="margin-top:10px">AI อ่านหนังสือแล้ว กรอกเลข C/O เลขที่หนังสือ และประเด็นที่ขอตรวจให้ ตรวจทานก่อนสร้างเรื่อง</div>' : '') : '') + '</div>' +
      '<div class="card"><h2 style="margin-bottom:12px">หนังสือรับรองที่ถูกขอตรวจ</h2><div class="grid g2"><label class="f">เลขที่ C/O<input class="inp mono" data-m="pvnew.coNo" data-r="1" value="' + esc(N.coNo) + '" placeholder="เช่น DEMO-AI-2026-001002"></label><label class="f">หรือเลือกจาก C/O ที่ออกแล้ว<select class="inp" data-m="pvnew.coNo"><option value="">เลือก</option>' + elig.map((a) => '<option value="' + esc(C.coNoOf(a)) + '"' + (match && match.id === a.id ? ' selected' : '') + '>' + esc(C.coNoOf(a) + ' · ' + a.product + ' · ' + company(a.companyId).short) + '</option>').join('') + '</select></label></div>' +
      (N.coNo ? (match ? '<div class="banner ' + (used.has(match.id) ? 'amber' : 'blue') + '" style="margin-top:12px"><span style="flex:1 1 320px"><b>' + esc(match.product) + '</b> · ' + esc(company(match.companyId).name) + ' · ' + esc(match.fta + ' → ' + cn(match.dest)) + ' · คำขอ ' + esc(match.id) + ' อนุมัติ ' + fmtD(match.updatedAt) + (used.has(match.id) ? ' · มีเรื่องตรวจสอบย้อนหลังที่ยังเปิดอยู่แล้ว' : '') + '</span></div>' : '<div class="banner red" style="margin-top:12px">ไม่พบ C/O นี้ในระบบ</div>') : '') +
      '<h3 style="margin:16px 0 8px">ประเด็นที่ขอตรวจ</h3><div style="display:flex;flex-wrap:wrap;gap:6px 16px">' + Object.keys(C.PV_ISSUES).map((k) => '<label class="chk small"><input type="checkbox" data-m="pvnew.issues.' + k + '"' + (N.issues[k] ? ' checked' : '') + '>' + esc(C.PV_ISSUES[k]) + '</label>').join('') + '</div><label class="f" style="margin-top:12px">รายละเอียด / เหตุที่ขอตรวจ<textarea class="inp" rows="2" data-m="pvnew.reason">' + esc(N.reason) + '</textarea></label></div></div>' +
      '<div class="col side"><div class="card hl"><h2 style="margin-bottom:10px">สรุปก่อนสร้างเรื่อง</h2><div style="display:flex;flex-direction:column;gap:8px">' + kv('ที่มา', foreign ? esc((N.authority || 'ศุลกากร' + (C.COUNTRIES[N.country] || '')) + (N.refNo ? ' · ' + N.refNo : '')) : 'กรมฯ ตรวจเอง') + kv('ผู้ส่งออก', match ? esc(company(match.companyId).short) : '—') + kv('ต้องตอบต่างประเทศภายใน', due ? fmtD(due) + ' (' + esc(match.fta) + ' ' + (fta.verifyDays || 90) + ' วัน)' : foreign ? '—' : 'ไม่มีกำหนดตอบต่างประเทศ') + '</div><div class="footer" style="margin-top:14px"><a class="btn" href="#/off/pv">ยกเลิก</a><button class="btn solid" data-a="pvcreate"' + (ok ? '' : ' disabled') + '>สร้างเรื่อง →</button></div>' + (ok ? '' : '<p class="small hint warn" style="margin:6px 0 0">' + (!match ? 'ระบุเลข C/O ที่มีในระบบ' : used.has(match.id) ? 'C/O นี้มีเรื่องเปิดอยู่แล้ว' : 'กรอกเลขที่หนังสือของต่างประเทศ') + '</p>') + '</div></div></div></div>';
  }
  function visitCard(p) {
    if (p.visit) { const v = p.visit; const bad = (v.checks || []).filter((c) => !c.ok); return '<div class="card"><div class="cardhead"><h2>ตรวจ ณ สถานประกอบการ</h2>' + (bad.length ? pill('พบข้อสังเกต ' + bad.length + ' รายการ', 'amber') : pill('ตรงกับข้อมูลที่ยื่น', 'green')) + '</div><div class="grid g3">' + kv('วันที่ตรวจ', fmtD(v.date)) + kv('ผู้ตรวจ', esc(v.inspector)) + kv('ภาพ / ไฟล์', (v.docs || []).length + ' ไฟล์') + '</div><div style="display:flex;flex-direction:column;gap:6px;margin-top:12px">' + (v.checks || []).map((c) => '<div class="small"><b style="color:' + (c.ok ? 'var(--g-fg)' : 'var(--r-fg)') + '">' + (c.ok ? '✓' : '!') + '</b> ' + esc(c.label) + '</div>').join('') + '</div>' + (v.findings ? '<p class="small" style="background:var(--soft);padding:10px 12px;border-radius:10px">' + esc(v.findings) + '</p>' : '') + '</div>'; }
    if (!['new', 'waitingOp', 'review'].includes(p.status)) return '';
    const P = U.pvo[p.id]; const V = P.vf = P.vf || { open: false, date: dateIn(Date.now()), checks: [['สายการผลิตตรงกับผังที่ยื่น', true], ['มีวัตถุดิบตามที่แจ้งในคลังสินค้า', true], ['เครื่องจักรพร้อมผลิตตามกำลังการผลิตที่แจ้ง', true], ['ใบอนุญาตโรงงานยังไม่หมดอายุ', true]], findings: '', docs: [] };
    if (!V.open) return '<div class="card flat"><div class="footer"><span class="small" style="color:var(--sub)">ถ้าข้อมูลยังไม่ชัด ส่งเจ้าหน้าที่ไปตรวจ ณ สถานประกอบการ แล้วบันทึกผลที่นี่ (ไม่บังคับ)</span><button class="btn sm pri" data-a="visitopen" data-id="' + esc(p.id) + '">+ บันทึกผลตรวจโรงงาน</button></div></div>';
    return '<div class="card"><h2 style="margin-bottom:12px">บันทึกผลตรวจ ณ สถานประกอบการ</h2><div class="grid g2"><label class="f">วันที่ตรวจ<input class="inp" type="date" data-m="pvo.' + p.id + '.vf.date" value="' + esc(V.date) + '"></label>' + kv('ผู้ตรวจ', esc(S.officer)) + '</div><div style="display:flex;flex-direction:column;gap:8px;margin-top:12px">' + V.checks.map((c, i) => '<label class="chk"><input type="checkbox" data-m="pvo.' + p.id + '.vf.checks.' + i + '.1"' + (c[1] ? ' checked' : '') + '>' + esc(c[0]) + '</label>').join('') + '</div><label class="f" style="margin-top:12px">ข้อสังเกต<textarea class="inp" rows="2" data-m="pvo.' + p.id + '.vf.findings">' + esc(V.findings) + '</textarea></label><div style="display:flex;flex-direction:column;gap:6px;margin-top:10px">' + V.docs.map((d) => docRow(d, false, '')).join('') + '</div><div class="footer" style="margin-top:10px"><span style="display:flex;gap:8px"><label class="btn sm" style="position:relative;border-style:dashed;border-color:var(--blue);color:var(--blue)">+ แนบภาพถ่าย<input type="file" multiple accept=".jpg,.jpeg,.png,.mp4" data-up="visit:' + esc(p.id) + '" style="position:absolute;width:1px;height:1px;opacity:0" aria-label="แนบภาพถ่าย"></label><button class="link" data-a="visitsample" data-id="' + esc(p.id) + '">ใช้ภาพตัวอย่าง</button></span><button class="btn solid" data-a="visitsave" data-id="' + esc(p.id) + '">บันทึกผลตรวจ</button></div></div>';
  }
  function viewOffPv(r) {
    if (r[2] === 'new') return viewPvNew();
    const list = S.st.pv.slice().sort((a, b) => b.receivedAt - a.receivedAt);
    const p = r[2] && list.find((x) => x.id === r[2]);
    if (!p) {
      return hero('เจ้าหน้าที่ / การตรวจสอบย้อนหลังถิ่นกำเนิดสินค้า', 'เรื่อง<em>ตรวจสอบย้อนหลัง</em>', 'คำขอจากศุลกากรต่างประเทศและเรื่องที่กรมฯ ตรวจเอง ระบบผูกกับ C/O และคำขอเดิม และตั้งกำหนดตอบตามความตกลงให้อัตโนมัติ') + '<div class="main"><div style="display:flex;justify-content:flex-end;margin-bottom:12px"><a class="btn solid" href="#/off/pv/new" data-a="pvnewgo">+ สร้างเรื่องใหม่</a></div><div class="col">' +
        (list.length ? list.map((x) => { const st = C.PV_STATUS[x.status]; const app = appById(x.appId) || {}; return '<button class="item" data-a="go" data-h="off/pv/' + esc(x.id) + '"><div style="display:flex;gap:8px;align-items:center"><span class="mono xs muted">' + esc(x.id) + '</span>' + pill(x.source === 'dft' ? 'กรมฯ ตรวจเอง' : 'คำขอจากต่างประเทศ', x.source === 'dft' ? 'gray' : 'blue') + '<span style="margin-left:auto">' + turnBadge(st.turn, 'off') + '</span></div><div style="font-weight:600;margin-top:6px">' + esc(x.authority) + ' · C/O ' + esc(x.coNo) + '</div><div class="small" style="color:var(--sub)">' + esc(company(x.companyId).short + ' · ' + (app.product || '') + ' · ' + (app.fta || '')) + '</div><div style="display:flex;gap:8px;margin-top:6px;font-size:13px"><span>' + esc(st.label) + '</span><span class="muted" style="margin-left:auto">' + (x.dueForeign ? 'ตอบภายใน ' + fmtD(x.dueForeign) + (x.status !== 'closed' ? ' · เหลือ ' + daysLeft(x.dueForeign) + ' วัน' : '') : 'ไม่มีกำหนดตอบต่างประเทศ') + '</span></div></button>'; }).join('') : '<div class="empty">ยังไม่มีเรื่อง กด "สร้างเรื่องใหม่"</div>') + '</div></div>';
    }
    const ctx = ctxOf(p); const app = ctx.app; const co = ctx.company;
    const P = (U.pvo = U.pvo || {})[p.id] = U.pvo[p.id] || { step: 0, pick: null, measure: 'Watchlist', reason: '', doc: 0, L: {}, lt: 'reply' };
    const max = pvMax(p);
    if (!P.step || P.step > max || P.seen !== p.status + p.round) { P.step = { new: P.step === 2 ? 2 : 1, waitingOp: 3, review: 4, replying: 6, closed: 6 }[p.status]; P.seen = p.status + p.round; }
    const can = (n) => n <= max;
    const resp = p.response;
    const respApp = resp ? Object.assign({}, app, { mats: resp.mats.map((m) => Object.assign({}, m, { value: Number(m.value) || 0 })) }) : null;
    const before = C.evaluate(app, app.fta, data()); const after = respApp ? C.evaluate(respApp, app.fta, data()) : null;
    const foreign = p.source !== 'dft';
    let body = '';
    if (P.step === 1) body = '<div class="row"><div class="col grow"><div class="card"><h2 style="margin-bottom:12px">รายละเอียดเรื่อง</h2><div class="grid g3">' + kv('ที่มา', foreign ? 'คำขอจาก' + esc(p.authority) : 'กรมฯ ตรวจเอง') + (foreign ? kv('หนังสือต่างประเทศ', esc(p.refNo) + (p.refDate ? ' · ' + fmtD(p.refDate) : '')) : '') + kv('เลข C/O', '<span class="mono">' + esc(p.coNo) + '</span>') + kv('คำขอเดิม', esc(p.appId + ' · ' + (app.product || ''))) + kv('ผู้ส่งออก', esc(co.name)) + kv('ความตกลง', esc((app.fta || '') + ' → ' + cn(app.dest))) + kv('รับเรื่อง', fmtD(p.receivedAt)) + kv('ต้องตอบต่างประเทศ', p.dueForeign ? fmtD(p.dueForeign) + (p.status !== 'closed' ? ' (เหลือ ' + daysLeft(p.dueForeign) + ' วัน)' : '') : '—') + '</div><div class="now" style="background:var(--a-bg)"><b>ประเด็น:</b> ' + esc((p.issues || []).map((k) => C.PV_ISSUES[k] || k).join(' · ') || '—') + (p.reason ? ' · ' + esc(p.reason) : '') + '</div>' + (p.status === 'new' ? '<div class="footer" style="margin-top:14px"><span></span><button class="btn pri" data-a="pvgo" data-id="' + esc(p.id) + '" data-n="2">ออกหนังสือแจ้งผู้ประกอบการ →</button></div>' : '') + '</div></div>' +
      (foreign && (p.inDocs || []).length ? '<div class="col side"><div class="card"><h3 style="margin-bottom:8px">หนังสือคำขอจากต่างประเทศ</h3>' + (p.inDocs || []).map((d) => docRow(d, false, '')).join('') + '<div style="margin-top:10px">' + ((p.inDocs[0] || {}).url ? paper(app, p.inDocs[0]) : reqPaper(p)) + '</div></div></div>' : '') + '</div>';
    if (P.step === 2) {
      if (p.status === 'new') { P.L.notice = P.L.notice || edState(C.draftLetter('notice', p, ctx)); body = '<div class="card"><div class="cardhead"><h2>หนังสือขอให้ชี้แจง</h2><span class="pill t-blue">AI ร่างให้ · แก้ไขได้</span></div>' + letterEditor('pvo.' + p.id + '.L.notice', P.L.notice) + '<div class="footer" style="margin-top:14px"><button class="link" data-a="ltreset" data-id="' + esc(p.id) + '" data-k="notice">ร่างใหม่จากข้อมูลเรื่อง</button><button class="btn solid" data-a="pvnotify" data-id="' + esc(p.id) + '">ออกเลขและส่งหนังสือถึงผู้ประกอบการ →</button></div></div>'; }
      else body = '<div class="card"><h2 style="margin-bottom:12px">หนังสือที่ส่งถึงผู้ประกอบการ</h2>' + lettersList(p, (l) => l.lang === 'th' && (l.kind === 'notice' || l.kind === 'more'), 'n-' + p.id) + '<p class="small muted" style="margin:10px 0 0">กำหนดชี้แจงรอบปัจจุบัน ' + fmtD(p.dueOp) + '</p></div>';
    }
    if (P.step === 3) body = !resp || p.status === 'waitingOp' ? '<div class="card"><div class="empty">รอผู้ประกอบการชี้แจง (รอบที่ ' + p.round + ') · ครบกำหนด ' + fmtD(p.dueOp) + '<br><span class="small">สลับเป็นบทบาทผู้ประกอบการ บริษัท ' + esc(co.short) + ' แล้วส่งคำชี้แจง</span></div></div>' + visitCard(p)
      : '<div class="row"><div class="col" style="flex:1 1 300px"><div class="card"><h2 style="margin-bottom:8px">คำชี้แจง · รอบที่ ' + resp.round + '</h2><p class="small" style="background:var(--soft);padding:12px;border-radius:12px;margin:0 0 12px">' + esc(resp.text || '—') + '</p><div style="display:flex;flex-direction:column;gap:8px">' + (resp.docs || []).map((d, i) => docRow(d, i === P.doc, 'data-a="pvdoc" data-id="' + esc(p.id) + '" data-i="' + i + '"')).join('') + '</div></div></div><div class="col grow">' + ((resp.docs || [])[P.doc] ? paper(app, resp.docs[P.doc]) : '<div class="empty">ไม่มีไฟล์แนบ</div>') + '</div></div>';
    if (P.step === 4) {
      const rows = (resp ? resp.mats : []).map((m, i) => { const o = app.mats[i] || {}; const dv = o.value ? Math.round((Number(m.value) - o.value) / o.value * 100) : null; return '<tr' + (o.name !== m.name || o.origin !== m.origin || Number(o.value) !== Number(m.value) || (m.supplier || '') !== (o.supplier || '') ? ' style="background:#fffaf3"' : '') + '><td>' + esc(m.name) + '</td><td class="small">' + esc(o.supplier || '—') + (m.supplier && m.supplier !== o.supplier ? ' → ' + esc(m.supplier) : '') + '</td><td>' + esc(cn(o.origin || '')) + (o.origin && o.origin !== m.origin ? ' → ' + esc(cn(m.origin)) : '') + '</td><td class="num">' + (o.value != null ? N(o.value) : '—') + '</td><td class="num">' + N(m.value) + '</td><td class="num">' + (dv != null && dv !== 0 ? (dv > 0 ? '+' : '') + dv + '%' : '') + '</td></tr>'; }).join('');
      body = (resp ? '<div class="card hl"><div class="cardhead"><h2>AI เปรียบเทียบข้อชี้แจงกับผลที่อนุมัติ</h2>' + (after ? (after.pass ? pill('ยังผ่านเกณฑ์', 'green') : pill('ไม่ผ่านเกณฑ์', 'red')) : '') + '</div><div class="grid g3">' + kv('RVC ตอนอนุมัติ → ตามข้อชี้แจง', before.rvc + '% → ' + after.rvc + '%') + kv('กฎ ' + app.fta, esc(before.ruleText)) + kv('FOB', N(app.fob) + ' USD') + '</div><div class="tw" style="margin-top:14px"><table class="t"><thead><tr><th scope="col">วัตถุดิบ</th><th scope="col">ผู้จำหน่าย</th><th scope="col">ประเทศกำเนิด</th><th scope="col" class="num">ตอนอนุมัติ</th><th scope="col" class="num">ตามข้อชี้แจง</th><th scope="col" class="num">เปลี่ยน</th></tr></thead><tbody>' + rows + '</tbody></table></div><div class="grid g2" style="margin-top:12px">' + kv('กระบวนการผลิตตอนอนุมัติ', esc((app.steps || []).join(' → '))) + kv('ตามข้อชี้แจง', esc(resp.text || '—')) + '</div></div>' : '<div class="card"><div class="empty">ยังไม่ได้รับคำชี้แจง</div></div>') + visitCard(p);
    }
    if (P.step === 5) {
      const badVisit = p.visit && (p.visit.checks || []).some((c) => !c.ok);
      const sug = !after ? 'more' : !after.pass ? 'not' : badVisit ? 'more' : (resp.docs || []).length < 2 ? 'more' : 'confirm';
      const L = { confirm: 'ยืนยันได้ถิ่นกำเนิด', more: 'ขอเอกสารเพิ่ม', not: 'ไม่ได้ถิ่นกำเนิด' };
      if (P.pick === 'more' && !P.L.more) P.L.more = edState(C.draftLetter('more', p, Object.assign({ request: P.reason }, ctx)));
      body = p.status !== 'review' ? '<div class="card"><h2>ผลการพิจารณา</h2><p>' + esc(p.decision ? L[p.decision] + (p.measure ? ' · มาตรการ ' + p.measure : '') : '—') + '</p></div>' : '<div class="card"><h2>ผลการพิจารณา</h2><p class="small" style="color:var(--sub)">AI แนะนำ: <b>' + L[sug] + '</b>' + (badVisit ? ' (ผลตรวจโรงงานมีข้อสังเกต)' : '') + '</p><div style="display:flex;flex-wrap:wrap;gap:8px">' + Object.keys(L).map((k) => '<button class="btn' + (P.pick === k ? ' on' : '') + '" data-a="pvpick" data-id="' + esc(p.id) + '" data-v="' + k + '">' + L[k] + '</button>').join('') + '</div>' +
        (P.pick === 'not' ? '<div class="banner red" style="margin-top:14px"><span>มาตรการกับผู้ประกอบการ</span><select class="inp" style="width:auto" data-m="pvo.' + p.id + '.measure"><option' + (P.measure === 'Watchlist' ? ' selected' : '') + '>Watchlist</option><option' + (P.measure === 'Blacklist' ? ' selected' : '') + '>Blacklist</option></select><span class="small">คำขอใหม่ของบริษัทนี้จะเข้า Red Line ทุกฉบับทันที ผู้ประกอบการอุทธรณ์ได้ใน 15 วัน</span></div>' : '') +
        '<label class="f" style="margin-top:14px">' + (P.pick === 'more' ? 'เอกสารที่ขอเพิ่ม' : 'เหตุผลประกอบ') + '<textarea class="inp" rows="3" data-m="pvo.' + p.id + '.reason" data-r="1">' + esc(P.reason) + '</textarea></label>' +
        (P.pick === 'more' ? '<div class="footer" style="margin:10px 0"><span class="small muted">หนังสือขอเอกสารเพิ่ม (กำหนดส่ง 15 วัน)</span><button class="link" data-a="ltreset" data-id="' + esc(p.id) + '" data-k="more">ร่างหนังสือใหม่จากรายการเอกสาร</button></div>' + letterEditor('pvo.' + p.id + '.L.more', P.L.more) : '') +
        '<div class="footer" style="margin-top:12px"><span></span><button class="btn solid" data-a="pvdecide" data-id="' + esc(p.id) + '"' + (P.pick && (P.pick !== 'more' || P.reason.trim()) ? '' : ' disabled') + '>' + (P.pick === 'more' ? 'ออกเลขและส่งหนังสือขอเอกสาร →' : 'ยืนยันผล →') + '</button></div></div>';
    }
    if (P.step === 6) {
      if (p.status === 'closed') body = '<div class="card"><h2 style="margin-bottom:12px">หนังสือแจ้งผล</h2>' + lettersList(p, (l) => l.kind === 'reply' || l.kind === 'result', 'r-' + p.id) + '</div>';
      else {
        const kinds = foreign ? ['reply', 'result'] : ['result'];
        kinds.forEach((k) => { if (!P.L[k]) P.L[k] = edState(C.draftLetter(k, p, ctx)); });
        if (!kinds.includes(P.lt)) P.lt = kinds[0];
        body = '<div class="card"><div class="cardhead"><h2>ออกหนังสือแจ้งผล</h2><span class="pill t-blue">AI ร่างตามผลพิจารณา · แก้ไขได้</span></div><div style="display:flex;gap:8px;margin-bottom:14px">' + kinds.map((k) => '<button class="btn sm' + (P.lt === k ? ' on' : '') + '" data-a="ltab" data-id="' + esc(p.id) + '" data-v="' + k + '">' + (k === 'reply' ? 'ตอบ' + esc(p.authority) + ' (EN)' : 'แจ้งผลผู้ประกอบการ (TH)') + '</button>').join('') + '</div>' + letterEditor('pvo.' + p.id + '.L.' + P.lt, P.L[P.lt]) + '<div class="footer" style="margin-top:14px"><span class="small muted">ส่ง ' + kinds.length + ' ฉบับพร้อมกัน แล้วปิดเคส</span><button class="btn solid" data-a="pvreply" data-id="' + esc(p.id) + '">ออกเลข ส่งหนังสือ และปิดเคส →</button></div></div>';
      }
    }
    return hero('เจ้าหน้าที่ / Post-Verification · ' + p.id, PVO[P.step - 1][0], '', stepper(PVO, P.step, can, 'pvgo', p.id)) + '<div class="main"><div class="col"><div class="card" style="padding:14px 18px;display:flex;flex-wrap:wrap;gap:10px;align-items:center"><a href="#/off/pv" class="small">← รายการเรื่อง</a><span class="mono" style="color:var(--blue)">' + esc(p.id) + '</span><b style="color:var(--head)">' + esc(p.authority + ' · ' + (app.product || '')) + '</b><span class="small" style="color:var(--sub)">' + esc(co.short + ' · C/O ' + p.coNo) + '</span><span style="margin-left:auto;display:flex;gap:6px">' + turnBadge(C.PV_STATUS[p.status].turn, 'off') + pill(C.PV_STATUS[p.status].label, p.status === 'closed' ? 'green' : 'amber') + '</span></div>' + body +
      '<div class="card"><div class="cardhead"><h2>ประวัติการส่งไป–ส่งกลับ</h2></div>' + history(p.history, 'off') + '</div></div></div>';
  }

  // =====================================================================
  // ผู้บริหาร
  // =====================================================================
  function bars(rows) { const max = Math.max(1, ...rows.map((r) => r[1])); return '<div class="bars">' + rows.map(([l, v, note]) => '<div class="b" title="' + esc(l + ': ' + v) + '"><span>' + esc(l) + '</span><span class="tr"><span class="fl" style="width:' + (v / max * 100) + '%"></span></span><span class="num">' + esc(note != null ? note : v) + '</span></div>').join('') + '</div>'; }
  function viewExec() {
    const apps = S.st.apps.filter((a) => a.status !== 'draft');
    const green = apps.filter((a) => a.line === 'green').length;
    const decided = apps.filter((a) => a.aiSuggested); const over = decided.filter((a) => a.override).length;
    const dec = apps.map((a) => { const s = (a.history || []).find((h) => h.who === 'op'); const d = (a.history || []).find((h) => h.who === 'off' && (h.dir === 'done' || h.dir === 'back')); return s && d ? (d.at - s.at) / 3600000 : null; }).filter((x) => x != null);
    const avg = dec.length ? Math.round(dec.reduce((x, y) => x + y, 0) / dec.length) : 0;
    const Q = [
      ['fta', 'คำขอแยกตามความตกลงการค้า', () => { const m = {}; apps.forEach((a) => { m[a.fta] = (m[a.fta] || 0) + 1; }); return bars(Object.entries(m).sort((a, b) => b[1] - a[1])); }],
      ['status', 'สถานะคำขอทั้งหมดตอนนี้', () => bars([['Green Line รอยืนยัน', apps.filter((a) => a.status === 'officer' && a.line === 'green' && a.round === 1).length], ['Red Line รอตรวจ', apps.filter((a) => a.status === 'officer' && !(a.line === 'green' && a.round === 1)).length], ['ส่งกลับให้แก้ไข', apps.filter((a) => a.status === 'returned').length], ['อนุมัติแล้ว', apps.filter((a) => a.status === 'approved').length], ['ปฏิเสธ', apps.filter((a) => a.status === 'rejected').length]])],
      ['why', 'เหตุผลที่คำขอเข้า Red Line', () => { const m = {}; apps.filter((a) => a.ai && a.ai.route === 'red').forEach((a) => a.ai.reasons.forEach((r) => { const k = r.replace(/\d+%/g, 'x%').replace(/ (RCEP|ACFTA|ATIGA|JTEPA|TAFTA|AIFTA|\w+)$/, ''); m[k] = (m[k] || 0) + 1; })); return bars(Object.entries(m).sort((a, b) => b[1] - a[1])); }],
      ['risk', 'ผู้ประกอบการที่ต้องจับตา', () => '<div class="tw"><table class="t"><thead><tr><th scope="col">บริษัท</th><th scope="col">ความเสี่ยง</th><th scope="col">มาตรการ</th><th scope="col" class="num">คำขอ</th></tr></thead><tbody>' + S.st.companies.filter((c) => c.risk !== 'G').map((c) => '<tr><td>' + esc(c.short) + '</td><td>' + riskPill(c) + '</td><td>' + esc(c.watchlist || '—') + '</td><td class="num">' + apps.filter((a) => a.companyId === c.id).length + '</td></tr>').join('') + '</tbody></table></div>']
    ];
    const q = U.eq || 'fta'; const cur = Q.find((x) => x[0] === q) || Q[0];
    return hero('ผู้บริหาร / ภาพรวม', 'ภาพรวม<em>การใช้สิทธิและความเสี่ยง</em>', 'ตัวเลขคำนวณสดจากฐานข้อมูล Demo เดียวกับที่ผู้ประกอบการและเจ้าหน้าที่ใช้ เปลี่ยนทันทีเมื่อมีการยื่นหรือตัดสินคำขอ', '<div class="grid g4" style="margin-top:16px">' + [['คำขอที่ยื่นแล้ว', apps.length, 'ไม่รวมร่าง'], ['เข้า Green Line', (apps.length ? Math.round(green / apps.length * 100) : 0) + '%', 'AI แนะนำอนุมัติ · เจ้าหน้าที่ยืนยันทุกฉบับ'], ['เจ้าหน้าที่ตัดสินต่างจาก AI', (decided.length ? Math.round(over / decided.length * 100) : 0) + '%', over + ' จาก ' + decided.length + ' คำวินิจฉัย'], ['เวลาตัดสินเฉลี่ย (Red Line)', avg + ' ชม.', 'จากยื่นถึงเจ้าหน้าที่ตัดสิน'], ['ตรวจสอบย้อนหลังที่เปิดอยู่', S.st.pv.filter((p) => p.status !== 'closed').length, 'จาก ' + S.st.pv.length + ' เคส']].map(([k, v, s]) => '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>').join('') + '</div>') +
      '<div class="main"><div class="row"><div class="col grow"><div class="card"><h2>ถาม AI เป็นภาษาไทย</h2><div style="display:flex;gap:8px;margin-top:10px"><input class="inp" data-m="eqt" value="' + esc(U.eqt || '') + '" placeholder="เช่น คำขอแยกตามความตกลง" data-enter="eask" aria-label="คำถาม"><button class="btn pri" data-a="eask">ถาม</button></div><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">' + Q.map(([k, l]) => '<button class="btn sm' + (q === k ? ' on' : '') + '" data-a="eq" data-v="' + k + '">' + l + '</button>').join('') + '</div>' + (U.eans ? '<div class="msg ai" style="margin-top:12px;max-width:100%">' + esc(U.eans) + '</div>' : '') + '</div><div class="card"><div class="cardhead"><h2>' + esc(cur[1]) + '</h2><span class="small muted r">ข้อมูล Demo</span></div>' + cur[2]() + '</div></div>' +
      '<div class="col side"><div class="card"><h2 style="margin-bottom:10px">กิจกรรมล่าสุด</h2>' + S.st.audit.slice(0, 12).map((x) => '<div style="padding:8px 0;border-bottom:1px solid var(--line);font-size:13px"><b style="font-weight:600">' + esc(x.actor) + '</b> ' + esc(x.action) + ' <span class="mono muted">' + esc(x.target) + '</span><div class="xs muted">' + fmtDT(x.at) + '</div></div>').join('') + '</div></div></div></div>';
  }

  // =====================================================================
  // ผู้ดูแลระบบ
  // =====================================================================
  function viewAdmin() {
    const A = U.adm = U.adm || { th: S.st.settings.threshold, mode: S.st.settings.mode, nf: { code: '', name: '', form: '', members: ['TH'], rvc: 40, change: 'CTH', op: 'or' }, np: { fta: 'RCEP', heading: '', rvc: 40, change: 'CTH', op: 'or', note: '' }, resetArm: false };
    const apps = S.st.apps.filter((a) => a.status !== 'draft');
    const sim = apps.filter((a) => { const e = C.evaluate(a, a.fta, Object.assign(data(), { settings: { threshold: Number(A.th), mode: A.mode } })); return e.route === 'green'; }).length;
    const ops = { or: 'หรือ', and: 'และ', rvc: 'RVC อย่างเดียว', change: 'เปลี่ยนพิกัดอย่างเดียว' };
    return hero('ผู้ดูแลระบบ', 'ควบคุม<em>ระบบ AI</em> และ Master', 'ทุกการเปลี่ยนแปลงมีผลกับคำขอใหม่ทันทีและบันทึกใน Audit Log') + '<div class="main"><div class="row"><div class="col grow">' +
      '<div class="card"><h2>เกณฑ์ Green Line และโหมดการทำงาน</h2><label class="f" style="margin-top:12px">เกณฑ์ความเชื่อมั่นขั้นต่ำ: <b style="color:var(--blue);font-size:18px">' + esc(A.th) + '%</b><input type="range" min="80" max="99" data-m="adm.th" data-r="1" value="' + esc(A.th) + '" style="accent-color:var(--blue)"></label><p class="small" style="color:var(--sub)">ถ้าใช้เกณฑ์นี้กับคำขอ ' + apps.length + ' รายการในระบบ จะเข้าช่อง Green Line (เจ้าหน้าที่ยืนยันแบบเร็ว) <b>' + sim + '</b> รายการ (' + (apps.length ? Math.round(sim / apps.length * 100) : 0) + '%)</p><div style="display:flex;flex-wrap:wrap;gap:8px">' + [['normal', 'ปกติ (Green Line ยืนยันเร็ว + Red Line)'], ['allOfficer', 'ตรวจละเอียดทุกคำขอ (Red Line ทั้งหมด)']].map(([k, l]) => '<button class="btn sm' + (A.mode === k ? ' on' : '') + '" data-a="admmode" data-v="' + k + '">' + l + '</button>').join('') + '<button class="btn pri" style="margin-left:auto" data-a="admsave">บันทึก</button></div></div>' +
      '<div class="card"><div class="cardhead"><h2>Master ความตกลง (' + S.st.ftas.length + ')</h2></div><div class="tw"><table class="t"><thead><tr><th scope="col">รหัส</th><th scope="col">ความตกลง</th><th scope="col">แบบฟอร์ม</th><th scope="col">กฎทั่วไป</th><th scope="col" class="num">ภาคี</th></tr></thead><tbody>' + S.st.ftas.map((f) => '<tr><td class="mono">' + esc(f.code) + '</td><td>' + esc(f.name) + '</td><td>' + esc(f.form) + '</td><td class="small">' + esc(C.ruleText(f.rule)) + '</td><td class="num">' + f.members.length + '</td></tr>').join('') + '</tbody></table></div>' +
      '<h3 style="margin:16px 0 8px">เพิ่มความตกลงใหม่</h3><div class="grid g3"><label class="f">รหัส<input class="inp" data-m="adm.nf.code" value="' + esc(A.nf.code) + '" placeholder="เช่น TEFTA"></label><label class="f">ชื่อ<input class="inp" data-m="adm.nf.name" value="' + esc(A.nf.name) + '" placeholder="ไทย-EFTA"></label><label class="f">แบบฟอร์ม<input class="inp" data-m="adm.nf.form" value="' + esc(A.nf.form) + '"></label><label class="f">RVC ขั้นต่ำ (%)<input class="inp" data-m="adm.nf.rvc" value="' + esc(A.nf.rvc) + '"></label><label class="f">การเปลี่ยนพิกัด<select class="inp" data-m="adm.nf.change">' + ['CTH', 'CTSH', 'CC'].map((x) => '<option' + (A.nf.change === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></label><label class="f">เงื่อนไข<select class="inp" data-m="adm.nf.op">' + Object.keys(ops).map((x) => '<option value="' + x + '"' + (A.nf.op === x ? ' selected' : '') + '>' + ops[x] + '</option>').join('') + '</select></label></div><div class="small muted" style="margin:10px 0 6px">ประเทศภาคี</div><div style="display:flex;flex-wrap:wrap;gap:6px 14px">' + Object.keys(C.COUNTRIES).map((k) => '<label class="chk small"><input type="checkbox" data-a="nfmem" data-v="' + k + '"' + (A.nf.members.includes(k) ? ' checked' : '') + '>' + esc(C.COUNTRIES[k]) + '</label>').join('') + '</div><div style="text-align:right;margin-top:12px"><button class="btn pri" data-a="addfta">+ เพิ่มความตกลง</button></div></div>' +
      '<div class="card"><div class="cardhead"><h2>กฎรายสินค้า (PSR)</h2><span class="small muted">ใช้แทนกฎทั่วไปของความตกลงสำหรับพิกัดนั้น</span></div><div class="tw"><table class="t"><thead><tr><th scope="col">ความตกลง</th><th scope="col">พิกัด 4 หลัก</th><th scope="col">กฎ</th><th scope="col">หมายเหตุ</th><th scope="col"></th></tr></thead><tbody>' + S.st.psr.map((p) => '<tr><td>' + esc(p.fta) + '</td><td class="mono">' + esc(p.heading) + '</td><td class="small">' + esc(C.ruleText(p)) + '</td><td class="small">' + esc(p.note) + '</td><td><button class="link" data-a="delpsr" data-id="' + esc(p.id) + '">ลบ</button></td></tr>').join('') + '</tbody></table></div>' +
      '<div class="grid g3" style="margin-top:12px"><label class="f">ความตกลง<select class="inp" data-m="adm.np.fta">' + S.st.ftas.map((f) => '<option' + (A.np.fta === f.code ? ' selected' : '') + '>' + esc(f.code) + '</option>').join('') + '</select></label><label class="f">พิกัด 4 หลัก<input class="inp" data-m="adm.np.heading" value="' + esc(A.np.heading) + '" placeholder="8415"></label><label class="f">RVC (%)<input class="inp" data-m="adm.np.rvc" value="' + esc(A.np.rvc) + '"></label><label class="f">การเปลี่ยนพิกัด<select class="inp" data-m="adm.np.change"><option value="">—</option>' + ['CTH', 'CTSH', 'CC'].map((x) => '<option' + (A.np.change === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></label><label class="f">เงื่อนไข<select class="inp" data-m="adm.np.op">' + Object.keys(ops).map((x) => '<option value="' + x + '"' + (A.np.op === x ? ' selected' : '') + '>' + ops[x] + '</option>').join('') + '</select></label><label class="f">หมายเหตุ<input class="inp" data-m="adm.np.note" value="' + esc(A.np.note) + '"></label></div><div style="text-align:right;margin-top:12px"><button class="btn pri" data-a="savepsr">บันทึกกฎ</button></div></div>' +
      '</div><div class="col side"><div class="card"><h2 style="margin-bottom:10px">Audit Log</h2>' + S.st.audit.slice(0, 30).map((x) => '<div style="padding:8px 0;border-bottom:1px solid var(--line);font-size:13px"><b style="font-weight:600;color:' + (x.actor === 'AI Guardrail' ? 'var(--r-fg)' : 'var(--head)') + '">' + esc(x.actor) + '</b> ' + esc(x.action) + ' <span class="mono muted">' + esc(x.target) + '</span><div class="xs muted">' + fmtDT(x.at) + '</div></div>').join('') + '</div>' +
      '<div class="card"><h2 style="margin-bottom:10px">นโยบายยืนยันตัวตน</h2><div style="display:flex;flex-direction:column;gap:8px">' + kv('การยืนยันตัวตน 2 ชั้น', 'บังคับทุกบัญชี') + kv('วิธีที่รองรับ', 'SMS OTP · อีเมล OTP · แอปยืนยันตัวตน (TOTP)') + kv('ผู้ดูแลระบบ', 'ต้องใช้แอปยืนยันตัวตนเท่านั้น') + kv('อายุรหัส OTP', '5 นาที · ขอใหม่ได้ทุก 60 วินาที') + kv('ป้องกันการเดารหัส', 'รหัสผ่านผิด 5 ครั้ง ระงับ 60 วินาที · OTP ผิด 3 ครั้ง ระงับ 30 วินาที') + kv('จดจำอุปกรณ์', '30 วัน (ผู้ใช้เลือกเอง)') + '</div><p class="xs muted" style="margin:10px 0 0">ค่าทั้งหมดเป็นค่าจำลอง ในระบบจริงตั้งได้ตามนโยบายของกรมฯ · การเข้าสู่ระบบทุกครั้งบันทึกใน Audit Log</p><button class="link" style="margin-top:8px" data-a="forgettrust">ล้างอุปกรณ์ที่จดจำไว้บนเครื่องนี้</button></div>' +
      '<div class="card flat"><h3>รีเซ็ตข้อมูล Demo</h3><p class="small muted">ลบคำขอและเคสทั้งหมดที่สร้างระหว่าง Demo แล้วกลับไปใช้ข้อมูลตั้งต้น</p><button class="btn danger" data-a="reset">' + (A.resetArm ? 'กดอีกครั้งเพื่อยืนยันการรีเซ็ต' : 'รีเซ็ตข้อมูล Demo') + '</button></div></div></div></div>';
  }

  // =====================================================================
  // คู่มือ Flow
  // =====================================================================
  function viewFlow() {
    const rows = [['1', 'ร่าง / ยื่นแล้ว', 'op', '—', 'กรอกและกดยื่น'], ['2', 'AI กำลังตรวจ', 'sys', '—', 'รอ (ไม่กี่วินาที)'], ['3', 'รอเจ้าหน้าที่ยืนยัน (Green Line) / รอเจ้าหน้าที่ตรวจ (Red Line)', 'off', 'คอลัมน์ Green Line หรือ Red Line', 'รอ ระบบแจ้งเมื่อมีผล'], ['4', 'ส่งกลับให้แก้ไข', 'op', 'คอลัมน์ ส่งกลับแก้ไข', 'แก้เฉพาะข้อที่เจ้าหน้าที่ขอ แล้วกดยื่นแก้ไข ภายในกำหนด'], ['5', 'ยื่นแก้ไขแล้ว · รอเจ้าหน้าที่', 'off', 'Red Line พร้อมป้าย "แก้ไขรอบที่ 2"', 'รอ เจ้าหน้าที่ตรวจเฉพาะจุดที่แก้'], ['6', 'อนุมัติ', 'op', 'อนุมัติแล้ว', 'ขอหนังสือรับรองใน Smart C/O'], ['7', 'ปฏิเสธ', 'end', 'ปฏิเสธ', 'ยื่นคำขอใหม่ได้']];
    const T = { op: ['ตาผู้ประกอบการ', 't-blue'], off: ['ตาเจ้าหน้าที่', 't-amber'], sys: ['ระบบทำงาน', 't-gray'], end: ['จบแล้ว', 't-gray'] };
    return hero('คู่มือ · ใช้ร่วมกันทุกหน้าจอ', 'Flow การ<em>ส่งไป–ส่งกลับ</em> ของคำขอ', 'ทุกคำขอต้องมีเจ้าหน้าที่ยืนยันก่อนอนุมัติ (Human in the loop) AI แยกเป็น Green Line ที่ผ่านเกณฑ์ให้เจ้าหน้าที่ยืนยันแบบเร็ว และ Red Line ที่ต้องตรวจละเอียด ถ้าเจ้าหน้าที่ส่งกลับ งานวนกลับไปที่ผู้ประกอบการ แก้แล้วยื่นใหม่ และกลับเข้าคิวเจ้าหน้าที่คนเดิม') +
      '<div class="main"><div class="col"><div class="card"><img class="flowimg" src="flow.svg" alt="แผนภาพการส่งไปและส่งกลับระหว่างผู้ประกอบการ ระบบ AI และเจ้าหน้าที่"><p class="xs muted" style="margin:8px 0 0">ตัวเลขในวงกลมตรงกับตารางด้านล่าง · เกณฑ์ Green Line ปรับได้ที่หน้าผู้ดูแลระบบ</p></div>' +
      '<div class="card"><h2 style="margin-bottom:12px">สถานะที่ใช้ร่วมกัน</h2><div class="tw"><table class="t"><thead><tr><th scope="col">#</th><th scope="col">สถานะที่ผู้ประกอบการเห็น</th><th scope="col">ตาใคร</th><th scope="col">ฝั่งเจ้าหน้าที่เห็นเป็น</th><th scope="col">ผู้ประกอบการต้องทำ</th></tr></thead><tbody>' + rows.map((r) => '<tr><td class="mono" style="color:var(--blue)">' + r[0] + '</td><td>' + esc(r[1]) + '</td><td><span class="turn ' + T[r[2]][1] + '">' + T[r[2]][0] + '</span></td><td>' + esc(r[3]) + '</td><td>' + esc(r[4]) + '</td></tr>').join('') + '</tbody></table></div></div>' +
      '<div class="card flat"><h3>ลองเดิน Demo</h3><ol class="small" style="color:var(--sub);line-height:1.9;margin:6px 0 0;padding-left:20px"><li>ผู้ประกอบการ (ชลบุรีอิเล็กทรอนิกส์) → ยื่นคำขอ → ใช้ชุดตัวอย่าง B (เข้า Red Line) หรือ A (เข้า Green Line) → ยื่น</li><li>เปิดอีกแท็บเป็นเจ้าหน้าที่ → คำขอใหม่โผล่ในคอลัมน์ Red Line และมีแจ้งเตือน</li><li>เจ้าหน้าที่ส่งกลับให้แก้ → ผู้ประกอบการเห็นรายการที่ต้องแก้ในหน้าสถานะงาน → แก้และยื่นรอบที่ 2</li><li>เจ้าหน้าที่อนุมัติ → สถานะฝั่งผู้ประกอบการเปลี่ยนเป็นอนุมัติ และแดชบอร์ดผู้บริหารอัปเดตทันที · คำขอ Green Line ก็ต้องรอเจ้าหน้าที่กดยืนยันเช่นกัน</li></ol></div></div></div>';
  }

  // ---------- render ----------
  // =====================================================================
  // เข้าสู่ระบบ + ยืนยันตัวตน 2 ชั้น (จำลอง · ใช้บัญชีทดลองเท่านั้น)
  // =====================================================================
  const ss = { get(k) { try { return JSON.parse(sessionStorage.getItem('rovers.' + k)); } catch (e) { return null; } }, set(k, v) { try { if (v == null) sessionStorage.removeItem('rovers.' + k); else sessionStorage.setItem('rovers.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
  const DEMO_PASS = 'Demo@1234';
  const ACCOUNTS = [
    { u: 'chonburi.export', role: 'op', company: 'C1', title: 'ผู้รับมอบอำนาจ', phone: '08x-xxx-4417', mail: 'n****@chonburi-demo.test' },
    { u: 'samutsakhon.export', role: 'op', company: 'C4', title: 'ผู้รับมอบอำนาจ', phone: '09x-xxx-2280', mail: 'p****@samutsakhon-demo.test' },
    { u: 'somsri.dft', role: 'off', officer: 'จท. สมศรี', name: 'จท. สมศรี', title: 'เจ้าหน้าที่ตรวจสอบถิ่นกำเนิด', phone: '08x-xxx-1123', mail: 's****@dft-demo.test' },
    { u: 'wichai.dft', role: 'off', officer: 'จท. วิชัย', name: 'จท. วิชัย', title: 'เจ้าหน้าที่ตรวจสอบถิ่นกำเนิด', phone: '08x-xxx-5561', mail: 'w****@dft-demo.test' },
    { u: 'exec.dft', role: 'exec', name: 'ผู้บริหาร (Demo)', title: 'ผู้อำนวยการกอง', phone: '08x-xxx-9002', mail: 'd****@dft-demo.test' },
    { u: 'admin.dft', role: 'admin', name: 'ผู้ดูแลระบบ (Demo)', title: 'ผู้ดูแลระบบ', phone: '', mail: '', totpOnly: true }
  ];
  const HOME = { op: 'op/submit', off: 'off/queue', exec: 'exec', admin: 'admin' };
  const ROLE_TH = { op: 'ผู้ประกอบการ', off: 'เจ้าหน้าที่', exec: 'ผู้บริหาร', admin: 'ผู้ดูแลระบบ' };
  const accName = (a) => a.name || (company(a.company).short + ' · ' + a.title);
  const METHODS = { sms: 'SMS', email: 'อีเมล', totp: 'แอปยืนยันตัวตน' };
  S.auth = ss.get('auth');
  const totpOf = (u, t) => { let h = 2166136261; const s = u + ':' + Math.floor((t || Date.now()) / 30000); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return String(h % 1000000).padStart(6, '0'); };
  const rnd6 = () => String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
  const refOf = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const trusted = (u) => { const t = Number(ls.get('trust.' + u, 0)); return t > Date.now(); };
  function newLg() { return { step: 1, u: '', p: '', err: '', fails: 0, lockUntil: 0, method: 'sms', code: '', ref: '', sentAt: 0, expires: 0, tries: 0, remember: false, otpLock: 0 }; }
  function authLog(user, event, detail) { api.rpc('authLog', { user, event, detail }).catch(() => {}); }
  function viewLogin() {
    const L = U.lg = U.lg || newLg();
    const acc = ACCOUNTS.find((a) => a.u === L.u);
    const now = Date.now();
    const shell = (inner, side) => '<div class="login"><div class="lg-card"><div class="brand" style="margin-bottom:6px"><span class="logo">R</span>ROVERs PLUS <span style="color:var(--blue)">AI</span><span class="pill t-gray" style="margin-left:4px">Demo</span></div><div class="lg-steps">' + ['ชื่อผู้ใช้และรหัสผ่าน', 'เลือกวิธียืนยัน', 'กรอกรหัส OTP'].map((t, i) => '<span class="' + (L.step === i + 1 ? 'on' : L.step > i + 1 ? 'done' : '') + '">' + (L.step > i + 1 ? '✓' : i + 1) + ' ' + t + '</span>').join('') + '</div>' + inner + '<p class="xs muted" style="margin:18px 0 0;text-align:center">ระบบสาธิตเพื่อประกอบการนำเสนอ ใช้บัญชีทดลองเท่านั้น ห้ามใส่รหัสผ่านจริง<br>ไม่มีการส่ง SMS หรืออีเมลจริง รหัส OTP แสดงในกล่องจำลอง</p></div>' + (side || '') + '</div>';
    if (L.step === 1) {
      const locked = L.lockUntil > now;
      return shell('<h1 style="font-size:26px;margin:14px 0 4px">เข้าสู่ระบบ</h1><p class="small muted" style="margin:0 0 16px">ระบบตรวจสอบถิ่นกำเนิดสินค้า · ยืนยันตัวตน 2 ชั้นทุกบัญชี</p>' +
        '<label class="f">ชื่อผู้ใช้<input class="inp" id="lg-u" data-m="lg.u" value="' + esc(L.u) + '" autocomplete="off" data-enter="lgpass" spellcheck="false"></label><label class="f" style="margin-top:10px">รหัสผ่าน<input class="inp" id="lg-p" type="password" data-m="lg.p" value="' + esc(L.p) + '" autocomplete="off" data-enter="lgpass"></label>' +
        (L.err ? '<div class="banner red" style="margin-top:12px">' + esc(L.err) + '</div>' : '') +
        '<button class="btn solid" style="width:100%;margin-top:16px;justify-content:center" data-a="lgpass"' + (locked ? ' disabled' : '') + '>' + (locked ? 'ลองใหม่ได้ใน <span data-cd="' + L.lockUntil + '">' + mmss(L.lockUntil - now) + '</span>' : 'ถัดไป →') + '</button>',
        '<div class="lg-side"><h3>บัญชีทดลอง</h3><p class="xs muted" style="margin:2px 0 10px">กดเพื่อกรอกให้ · รหัสผ่านทุกบัญชี <span class="mono">' + DEMO_PASS + '</span></p>' + ACCOUNTS.map((a) => '<button class="lg-acc' + (a.u === L.u ? ' sel' : '') + '" data-a="lgfill" data-u="' + a.u + '"><span class="pill ' + ({ op: 't-blue', off: 't-amber', exec: 't-green', admin: 't-gray' }[a.role]) + '">' + ROLE_TH[a.role] + '</span><div style="flex:1;min-width:0;text-align:left"><div style="font-size:14px;font-weight:600">' + esc(accName(a)) + '</div><div class="xs muted mono">' + a.u + (trusted(a.u) ? ' · อุปกรณ์ที่จดจำไว้' : '') + '</div></div></button>').join('') + '</div>');
    }
    if (L.step === 2) {
      const ms = acc.totpOnly ? ['totp'] : ['sms', 'email', 'totp'];
      if (!ms.includes(L.method)) L.method = ms[0];
      const sub = { sms: 'ส่งรหัสไปที่ ' + acc.phone, email: 'ส่งรหัสไปที่ ' + acc.mail, totp: 'ดูรหัส 6 หลักจากแอปในโทรศัพท์ (เปลี่ยนทุก 30 วินาที)' };
      return shell('<h1 style="font-size:24px;margin:14px 0 4px">ยืนยันตัวตนชั้นที่ 2</h1><p class="small muted" style="margin:0 0 16px">สวัสดี ' + esc(accName(acc)) + ' เลือกวิธีรับรหัสยืนยัน</p>' +
        (acc.totpOnly ? '<div class="banner blue" style="margin-bottom:12px">นโยบาย: บัญชีผู้ดูแลระบบต้องใช้แอปยืนยันตัวตนเท่านั้น</div>' : '') +
        '<div style="display:flex;flex-direction:column;gap:8px">' + ms.map((m) => '<label class="lg-opt' + (L.method === m ? ' sel' : '') + '"><input type="radio" name="lgm" data-m="lg.method" value="' + m + '"' + (L.method === m ? ' checked' : '') + '><div><b>' + METHODS[m] + '</b><div class="xs muted">' + esc(sub[m]) + '</div></div></label>').join('') + '</div>' +
        '<div class="footer" style="margin-top:16px"><button class="link" data-a="lgback">← เปลี่ยนบัญชี</button><button class="btn solid" data-a="lgsend">' + (L.method === 'totp' ? 'ถัดไป →' : 'ส่งรหัส OTP →') + '</button></div>');
    }
    const totp = L.method === 'totp';
    const expired = !totp && L.expires <= now;
    const otpLocked = L.otpLock > now;
    const canResend = !totp && now - L.sentAt >= 60000;
    const box = '<div class="otp" role="group" aria-label="รหัส OTP 6 หลัก">' + [0, 1, 2, 3, 4, 5].map((i) => '<input class="otp-i" inputmode="numeric" maxlength="1" data-otp="' + i + '" aria-label="หลักที่ ' + (i + 1) + '"' + (otpLocked || expired ? ' disabled' : '') + '>').join('') + '</div>';
    const sim = totp
      ? '<div class="lg-phone"><div class="xs" style="opacity:.7">แอปยืนยันตัวตน (จำลอง)</div><div style="font-weight:600;margin-top:4px">ROVERs PLUS · ' + esc(acc.u) + '</div><div class="mono lg-code" data-totp="' + esc(acc.u) + '">' + totpOf(acc.u).replace(/(\d{3})/, '$1 ') + '</div><div class="lg-bar"><i data-tbar style="width:' + (100 - ((now / 300) % 100)) + '%"></i></div></div>'
      : '<div class="lg-phone"><div class="xs" style="opacity:.7">' + (L.method === 'sms' ? 'ข้อความ SMS จำลอง · ' + esc(acc.phone) : 'อีเมลจำลอง · ' + esc(acc.mail)) + '</div><div style="margin-top:8px;line-height:1.6"><b>ROVERs-DEMO:</b> รหัส OTP ของคุณคือ <b class="mono" style="font-size:17px">' + L.code + '</b> (Ref: ' + L.ref + ') ใช้ได้ภายใน 5 นาที ห้ามบอกรหัสนี้แก่ผู้อื่น</div></div>';
    return shell('<h1 style="font-size:24px;margin:14px 0 4px">กรอกรหัสยืนยัน</h1><p class="small muted" style="margin:0 0 16px">' + (totp ? 'กรอกรหัส 6 หลักที่แสดงในแอปยืนยันตัวตน' : 'ส่งรหัสทาง ' + METHODS[L.method] + ' แล้ว · <b>Ref: ' + L.ref + '</b> · ' + (expired ? '<span style="color:var(--r-fg)">รหัสหมดอายุแล้ว</span>' : 'หมดอายุใน <span data-cd="' + L.expires + '">' + mmss(L.expires - now) + '</span>')) + '</p>' + box +
      (L.err ? '<div class="banner red" style="margin-top:12px">' + esc(L.err) + (otpLocked ? ' · ลองใหม่ได้ใน <span data-cd="' + L.otpLock + '">' + mmss(L.otpLock - now) + '</span>' : '') + '</div>' : '') +
      '<label class="chk small" style="margin-top:14px"><input type="checkbox" data-m="lg.remember"' + (L.remember ? ' checked' : '') + '>จดจำอุปกรณ์นี้ 30 วัน (ไม่ต้องกรอก OTP บนเครื่องนี้)</label>' +
      '<button class="btn solid" style="width:100%;margin-top:14px;justify-content:center" data-a="lgverify"' + (otpLocked || expired ? ' disabled' : '') + '>ยืนยันและเข้าสู่ระบบ</button>' +
      '<div class="footer" style="margin-top:12px"><button class="link" data-a="lgmethod">← เปลี่ยนวิธียืนยัน</button>' + (totp ? '' : '<button class="link" data-a="lgresend"' + (canResend ? '' : ' disabled') + '>ส่งรหัสอีกครั้ง' + (canResend ? '' : ' (<span data-cd="' + (L.sentAt + 60000) + '">' + mmss(L.sentAt + 60000 - now) + '</span>)') + '</button>') + '</div>', '<div class="lg-side">' + sim + '<p class="xs muted" style="margin:10px 2px 0">กล่องนี้จำลองสิ่งที่ผู้ใช้เห็นบนโทรศัพท์ ในระบบจริงรหัสจะส่งผ่าน SMS Gateway / อีเมล / แอปยืนยันตัวตน และไม่แสดงบนหน้าจอนี้</p></div>');
  }
  function finishLogin(acc, method) {
    S.auth = { u: acc.u, name: accName(acc), role: acc.role, method, at: Date.now() };
    ss.set('auth', S.auth);
    if (acc.company) { S.company = acc.company; ls.set('company', acc.company); }
    if (acc.officer) { S.officer = acc.officer; ls.set('officer', acc.officer); }
    authLog(accName(acc), 'เข้าสู่ระบบ (' + (method === 'trusted' ? 'อุปกรณ์ที่จดจำไว้' : '2FA · ' + METHODS[method]) + ')', acc.u);
    U.lg = null; U.sub = null; S.lastRoute = '';
    go(HOME[acc.role]); render();
  }
  function otpValue() { return Array.from(document.querySelectorAll('.otp-i')).map((x) => x.value).join(''); }
  document.addEventListener('input', (e) => {
    const el = e.target; if (!el.dataset || el.dataset.otp == null) return;
    const v = el.value.replace(/\D/g, '');
    if (v.length > 1) { const all = document.querySelectorAll('.otp-i'); v.slice(0, 6).split('').forEach((d, i) => { if (all[i]) all[i].value = d; }); (all[Math.min(v.length, 6) - 1] || el).focus(); }
    else { el.value = v; if (v) { const n = document.querySelector('[data-otp="' + (Number(el.dataset.otp) + 1) + '"]'); if (n) n.focus(); } }
    if (otpValue().length === 6) A.lgverify();
  });
  document.addEventListener('keydown', (e) => { const el = e.target; if (!el.dataset || el.dataset.otp == null) return; if (e.key === 'Backspace' && !el.value) { const p = document.querySelector('[data-otp="' + (Number(el.dataset.otp) - 1) + '"]'); if (p) { p.value = ''; p.focus(); e.preventDefault(); } } if (e.key === 'Enter') A.lgverify(); });
  document.addEventListener('paste', (e) => { const el = e.target; if (!el.dataset || el.dataset.otp == null) return; const t = (e.clipboardData && e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (!t) return; e.preventDefault(); const all = document.querySelectorAll('.otp-i'); t.split('').forEach((d, i) => { if (all[i]) all[i].value = d; }); if (t.length === 6) A.lgverify(); });
  setInterval(() => {
    if (S.auth || !U.lg) return;
    const now = Date.now(); let rerender = false;
    document.querySelectorAll('[data-cd]').forEach((n) => { const left = Number(n.dataset.cd) - now; if (left <= 0) rerender = true; else n.textContent = mmss(left); });
    document.querySelectorAll('[data-totp]').forEach((n) => { n.textContent = totpOf(n.dataset.totp).replace(/(\d{3})/, '$1 '); });
    document.querySelectorAll('[data-tbar]').forEach((n) => { n.style.width = (100 - ((now / 300) % 100)) + '%'; });
    if (rerender) { const vals = otpValue(); render(); const all = document.querySelectorAll('.otp-i'); vals.split('').forEach((d, i) => { if (all[i]) all[i].value = d; }); }
  }, 1000);

  function render() {
    const root = $('#app');
    if (S.needLogin) { root.innerHTML = '<div class="main" style="max-width:420px;margin:12vh auto"><div class="card"><div class="brand" style="margin-bottom:14px"><span class="logo">R</span>ROVERs PLUS AI Demo</div><label class="f">รหัสเข้าใช้งาน Demo<input class="inp" type="password" id="pass" data-enter="login" autocomplete="current-password"></label><div style="margin-top:12px;text-align:right"><button class="btn pri" data-a="login">เข้าสู่ระบบ</button></div></div></div>'; return; }
    if (!S.st) { root.innerHTML = '<div class="boot">' + (S.loadErr ? 'โหลดข้อมูลไม่สำเร็จ: ' + esc(S.loadErr) + ' <button class="btn sm" data-a="retry">ลองใหม่</button>' : 'กำลังโหลด…') + '</div>'; return; }
    if (S.st.empty) { root.innerHTML = '<div class="main" style="max-width:560px;margin:12vh auto"><div class="card"><h2>ยังไม่มีข้อมูล Demo</h2><p class="small" style="color:var(--sub)">กดปุ่มด้านล่างเพื่อสร้างข้อมูลจำลองชุดตั้งต้น (บริษัท คำขอ และเคสตรวจสอบย้อนหลังที่เป็นข้อมูลสมมติทั้งหมด)</p><button class="btn pri" data-a="seed">สร้างข้อมูล Demo</button></div></div>'; return; }
    if (!S.auth) { const otpKeep = document.querySelector('.otp-i') ? otpValue() : ''; const act0 = document.activeElement; const km = act0 && act0.dataset && act0.dataset.m; root.innerHTML = viewLogin() + (S.toast ? '<div class="toast' + (S.toast.err ? ' err' : '') + '" role="status">' + esc(S.toast.msg) + '</div>' : ''); if (otpKeep) { const all = document.querySelectorAll('.otp-i'); otpKeep.split('').forEach((d, i) => { if (all[i] && !all[i].disabled) all[i].value = d; }); } if (km) { const el = document.querySelector('[data-m="' + km + '"]'); if (el && el.type !== 'radio') el.focus(); } else { const f = document.querySelector('.otp-i:not([disabled])') || (!U.lg.u ? document.getElementById('lg-u') : null); if (f) f.focus(); } S.lastRoute = 'login'; return; }
    const r = route(); const key = r.join('/');
    const act = document.activeElement; let keep = null;
    if (act && act.dataset && act.dataset.m) keep = { m: act.dataset.m, s: act.selectionStart, e: act.selectionEnd };
    const y = window.scrollY;
    let v = '';
    switch (r[0] + '/' + (r[1] || '')) {
      case 'op/submit': v = viewSubmit(r); break;
      case 'op/status': v = viewStatus(r); break;
      case 'op/pv': v = viewOpPv(r); break;
      case 'off/queue': v = viewQueue(r); break;
      case 'off/review': v = viewReview(r); break;
      case 'off/pv': v = viewOffPv(r); break;
      default: v = r[0] === 'exec' ? viewExec() : r[0] === 'admin' ? viewAdmin() : r[0] === 'flow' ? viewFlow() : viewSubmit(['op', 'submit']);
    }
    root.innerHTML = topbar(r) + '<main id="view">' + v + '</main>' + (S.toast ? '<div class="toast' + (S.toast.err ? ' err' : '') + '" role="status">' + esc(S.toast.msg) + '</div>' : '');
    if (keep) { const el = document.querySelector('[data-m="' + keep.m.replace(/"/g, '\\"') + '"]'); if (el) { el.focus(); try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch (e) { /* select */ } } }
    if (S.lastRoute !== key) { window.scrollTo(0, 0); S.lastRoute = key; } else window.scrollTo(0, y);
  }

  // ---------- model binding ----------
  function setPath(obj, path, val) { const ks = path.split('.'); let o = obj; for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null) o[ks[i]] = {}; o = o[ks[i]]; } o[ks[ks.length - 1]] = val; }
  document.addEventListener('input', (e) => { const el = e.target; if (!el.dataset || !el.dataset.m) return; setPath(U, el.dataset.m, el.type === 'checkbox' ? el.checked : el.value); if (el.dataset.r) render(); });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.a2 === 'company') { S.company = el.value; ls.set('company', el.value); U.sub = null; S.notifOpen = false; const r = route(); if (r[0] === 'op') go(r[0] + '/' + r[1]); render(); return; }
    if (el.dataset && el.dataset.a2 === 'officer') { S.officer = el.value; ls.set('officer', el.value); render(); return; }
    if (el.dataset && el.dataset.a === 'nfmem') { const m = U.adm.nf.members; const k = el.dataset.v; const i = m.indexOf(k); if (el.checked && i < 0) m.push(k); if (!el.checked && i >= 0) m.splice(i, 1); return; }
    if (el.dataset && el.dataset.up) { upload(el.dataset.up, Array.from(el.files || [])); el.value = ''; return; }
    if (el.dataset && el.dataset.m) { setPath(U, el.dataset.m, el.type === 'checkbox' ? el.checked : el.value); if (el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio' || el.type === 'range') render(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.enter && e.target.tagName === 'INPUT') { e.preventDefault(); const b = document.createElement('button'); b.dataset.a = e.target.dataset.enter; Object.assign(b.dataset, { id: e.target.dataset.id || '' }); const host = e.target.parentElement.querySelector('[data-a="' + e.target.dataset.enter + '"]'); A[e.target.dataset.enter](host || b); } });

  async function upload(target, files) {
    if (!files.length) return;
    const parts = target.split(':');
    const sizeOk = files.filter((f) => f.size <= 10 * 1024 * 1024);
    if (sizeOk.length < files.length) toast('บางไฟล์ใหญ่เกิน 10 MB', true);
    if (parts[0] === 'sub') U.sub.uploading = true; render();
    for (const f of sizeOk) {
      try {
        const up = await api.upload(f);
        const d = { id: 'up' + Date.now() + Math.random().toString(36).slice(2, 6), name: up.name || f.name, size: up.size || f.size, url: up.url || '', kind: guessKind(f.name) };
        if (parts[0] === 'sub') { U.sub.docs.push(d); U.sub.prev = U.sub.docs.length - 1; }
        if (parts[0] === 'fix') { const fx = U.fix[parts[1]]; const a = appById(parts[1]); const item = a.fixes.find((x) => x.id === parts[2]); d.kind = item.docKind || d.kind; fx.files[parts[2]] = d; }
        if (parts[0] === 'pvr') U.pvr[parts[1]].docs.push(d);
        if (parts[0] === 'pvin') { d.kind = 'req'; U.pvnew.inDocs = [d]; U.pvnew.read = false; }
        if (parts[0] === 'visit') { d.kind = /\.mp4$/i.test(d.name) ? 'video' : 'photo'; U.pvo[parts[1]].vf.docs.push(d); }
      } catch (e) { toast(e.message, true); }
    }
    if (parts[0] === 'sub') U.sub.uploading = false;
    render();
  }

  // ---------- actions ----------
  const A = {
    retry: () => refresh(),
    seed: () => call('reset', { actor: 'ผู้ดูแลระบบ' }, 'สร้างข้อมูล Demo แล้ว'),
    async login() { try { await api.login($('#pass').value); await refresh(); } catch (e) { toast(e.message, true); } },
    go: (el) => { go(el.dataset.h); },
    bell: () => { S.notifOpen = !S.notifOpen; render(); },
    note: (el) => { const aud = audience(route()[0]); S.notifOpen = false; if (aud) api.rpc('markRead', { to: aud }).then(refresh).catch(() => {}); if (el.dataset.link) go(el.dataset.link); else render(); },
    // submit wizard
    newsub: () => { U.sub = null; },
    subgo: (el) => { U.sub.step = Number(el.dataset.n); render(); },
    subnext: () => { const s = U.sub; s.step += 1; s.max = Math.max(s.max, s.step); render(); },
    scn: (el) => { const k = el.dataset.v; const sc = C.SCENARIOS[k]; U.sub = Object.assign(newSub(), { readAs: k, docs: [{ kind: 'inv', name: 'Invoice_' + sc.productEn.replace(/\s+/g, '') + '.pdf', size: 182000 }, { kind: 'bom', name: 'BOM_' + sc.productEn.replace(/\s+/g, '') + '.pdf', size: 96000 }, { kind: 'proc', name: 'Process_' + sc.productEn.replace(/\s+/g, '') + '.jpg', size: 410000 }] }); U.sub.f = { product: sc.product, productEn: sc.productEn, hs: sc.hs, unit: sc.unit, dest: sc.dest, fta: sc.fta, fob: sc.fob, invoiceFob: sc.invoiceFob }; U.sub.mats = C.clone(sc.mats); U.sub.steps = sc.steps.join(', '); render(); },
    subdel: (el) => { U.sub.docs.splice(Number(el.dataset.i), 1); U.sub.prev = 0; render(); },
    subprev: (el) => { U.sub.prev = Number(el.dataset.i); render(); },
    subread: () => {
      const s = U.sub; const sc = C.SCENARIOS[s.readAs] || C.SCENARIOS.B;
      s.reading = 1; render();
      const tick = () => { s.reading += 1; if (s.reading > 4) { s.reading = 0; s.read = true; s.max = Math.max(s.max, 2); s.f = { product: sc.product, productEn: sc.productEn, hs: sc.hs, unit: sc.unit, dest: sc.dest, fta: sc.fta, fob: sc.fob, invoiceFob: sc.invoiceFob }; s.mats = C.clone(sc.mats); s.steps = sc.steps.join(', '); render(); return; } render(); setTimeout(tick, 450); };
      setTimeout(tick, 450);
    },
    matadd: () => { U.sub.mats.push({ name: '', hs: '', origin: 'TH', value: 0 }); render(); },
    matdel: (el) => { U.sub.mats.splice(Number(el.dataset.i), 1); render(); },
    fixfob: () => { U.sub.f.fob = U.sub.f.invoiceFob; render(); },
    addcoo: () => { U.sub.docs.push({ kind: 'coo', name: 'COO_Materials_Supplier.pdf', size: 240000 }); render(); },
    switchfta: (el) => { U.sub.f.fta = el.dataset.v; toast('เปลี่ยนเป็น ' + el.dataset.v + ' แล้ว'); },
    async subdraft() { const r = await call('saveDraft', { app: subApp(), actor: company(S.company).short }, 'บันทึกร่างแล้ว'); U.sub.id = r.id; },
    async subsubmit() {
      if (!U.sub.agree) return;
      const r = await call('submit', { app: subApp(), actor: company(S.company).short }, '');
      U.sub = null;
      toast(r.route === 'green' ? r.id + ' เข้า Green Line รอเจ้าหน้าที่ยืนยัน' : r.id + ' ส่งถึงคิวเจ้าหน้าที่แล้ว (Red Line)');
      go('op/status/' + r.id);
    },
    async ask(el) {
      const key = el.dataset.k || 'sub'; const st = key === 'sub' ? U.sub : U.chat[key];
      const q = String(st.q || '').trim(); if (!q) return;
      st.chat.push({ me: true, t: q }); st.q = ''; st.wait = true; render();
      try { const r = await api.rpc('chat', { question: q, appId: el.dataset.app || (key === 'sub' ? null : null), companyId: S.company }); st.chat.push({ t: r.answer }); } catch (e) { st.chat.push({ t: 'ขออภัย ตอบไม่ได้ตอนนี้' }); }
      st.wait = false; render();
    },
    // status page
    stf: (el) => { U.stf = el.dataset.v; render(); },
    stdoc: (el) => { (U.std = U.std || {})[el.dataset.id] = Number(el.dataset.i); render(); },
    fixsample: (el) => { const a = appById(el.dataset.id); const it = a.fixes.find((x) => x.id === el.dataset.f); U.fix[a.id].files[it.id] = { id: 'smp' + Date.now(), kind: it.docKind || 'other', name: (it.docKind === 'coo' ? 'COO_' : 'Doc_') + a.id + '.pdf', size: 210000 }; render(); },
    async resubmit(el) {
      const a = appById(el.dataset.id); const f = U.fix[a.id];
      await call('resubmit', { id: a.id, fob: a.fixes.some((x) => x.field === 'fob') ? Number(f.fob) : null, docs: Object.values(f.files), answers: f.ans, actor: company(S.company).short }, 'ยื่นแก้ไขแล้ว กลับเข้าคิวเจ้าหน้าที่คนเดิม');
      delete U.fix[a.id];
    },
    async deldraft(el) { await call('deleteDraft', { id: el.dataset.id }, 'ลบร่างแล้ว'); go('op/status'); },
    // operator PV
    pvmatadd: (el) => { U.pvr[el.dataset.id].mats.push({ name: '', hs: '', origin: 'TH', value: 0 }); render(); },
    pvdocdel: (el) => { U.pvr[el.dataset.id].docs.splice(Number(el.dataset.i), 1); render(); },
    pvsample: (el) => { const f = U.pvr[el.dataset.id]; const n = f.docs.length; f.docs.push([{ kind: 'inv', name: 'ใบกำกับซื้อวัตถุดิบ_2569.pdf', size: 180000 }, { kind: 'proc', name: 'กระบวนการผลิต.pdf', size: 220000 }, { kind: 'coo', name: 'COO_ผู้ผลิตวัตถุดิบ.pdf', size: 150000 }][n % 3]); render(); },
    async pvsend(el) { const f = U.pvr[el.dataset.id]; await call('pvRespond', { id: el.dataset.id, mats: f.mats.map((m) => Object.assign({}, m, { value: Number(m.value) || 0 })), text: f.text, docs: f.docs, actor: company(S.company).short }, 'ส่งคำชี้แจงถึงเจ้าหน้าที่แล้ว'); delete U.pvr[el.dataset.id]; },
    // officer review
    revgo: (el) => { const R = U.rev[el.dataset.id]; if (!R) return; R.step = Number(el.dataset.n); render(); },
    revdoc: (el) => { U.rev[el.dataset.id].doc = Number(el.dataset.i); render(); },
    pick: (el) => { U.rev[el.dataset.id].pick = el.dataset.v; render(); },
    custadd: (el) => { const R = U.rev[el.dataset.id]; if (R && R.ct.trim()) { R.custom.push(R.ct.trim()); R.ct = ''; render(); } },
    custdel: (el) => { U.rev[el.dataset.id].custom.splice(Number(el.dataset.i), 1); render(); },
    quickok: (el) => { const R = U.rev[el.dataset.id]; R.step = 5; R.pick = 'approve'; render(); },
    async batchok() {
      if (!U.qarm) { U.qarm = true; render(); setTimeout(() => { U.qarm = false; render(); }, 5000); return; }
      U.qarm = false;
      const ids = S.st.apps.filter((a) => a.status === 'officer' && a.line === 'green' && a.round === 1 && C.aiSuggest(a) === 'approve').map((a) => a.id);
      await call('confirmGreen', { ids, officer: S.officer }, 'ยืนยันและอนุมัติ ' + ids.length + ' รายการแล้ว (บันทึกชื่อผู้ยืนยันทุกฉบับ)');
    },
    async release(el) { await call('releaseMeasure', { companyId: el.dataset.id, officer: S.officer }, 'ปลดมาตรการแล้ว'); },
    async decide(el) {
      const a = appById(el.dataset.id); const R = U.rev[a.id];
      const ai = aiPick(a); const over = R.pick !== ai && !(ai === 'reject' && R.pick === 'return');
      if ((over || R.pick === 'reject') && !R.reason.trim()) { toast('ระบุเหตุผลก่อนยืนยัน', true); return; }
      const fixes = R.pick === 'return' ? autoFixes(a).filter((f) => R.fx[f.key]).map((f) => { const o = Object.assign({}, f); delete o.key; return o; }).concat(R.custom.map((t) => ({ text: t }))) : null;
      if (R.pick === 'return' && !fixes.length) { toast('เลือกรายการที่ต้องแก้อย่างน้อย 1 ข้อ', true); return; }
      await call('decide', { id: a.id, decision: R.pick, reason: R.reason, fixes, officer: S.officer }, R.pick === 'return' ? 'ส่งกลับถึงผู้ประกอบการแล้ว' : 'บันทึกคำวินิจฉัยแล้ว');
      R.step = 6; R.decided = R.pick; render();
    },
    // officer PV
    pvgo: (el) => { U.pvo[el.dataset.id].step = Number(el.dataset.n); render(); },
    pvdoc: (el) => { U.pvo[el.dataset.id].doc = Number(el.dataset.i); render(); },
    pvpick: (el) => { U.pvo[el.dataset.id].pick = el.dataset.v; render(); },
    pvnewgo: () => { U.pvnew = null; },
    pvsrc: (el) => { U.pvnew.source = el.dataset.v; render(); },
    pvindel: (el) => { U.pvnew.inDocs.splice(Number(el.dataset.i), 1); U.pvnew.read = false; render(); },
    pvinsample: () => { const N = U.pvnew; N.inDocs = [{ id: 'req' + Date.now(), kind: 'req', name: 'Verification_Request_' + N.country + '.pdf', size: 150000 }]; N.read = false; render(); },
    pvinread: () => {
      const N = U.pvnew; N.reading = 1; render();
      setTimeout(() => {
        const used = new Set(S.st.pv.filter((x) => x.status !== 'closed').map((x) => x.appId));
        const elig = S.st.apps.filter((a) => a.status === 'approved' && !used.has(a.id));
        const pick = elig.find((a) => a.dest === N.country) || elig[0];
        if (pick) { N.coNo = C.coNoOf(pick); N.country = pick.dest; }
        if (!N.refNo) N.refNo = 'DEMO-' + N.country + '-VR-2026-' + String(Math.floor(Math.random() * 9000) + 1000);
        N.issues = { rvc: true, source: true }; N.reason = N.reason || 'สงสัยสัดส่วนวัตถุดิบนำเข้าและแหล่งที่มาของวัตถุดิบ';
        N.reading = 0; N.read = true; render();
      }, 1400);
    },
    async pvcreate() {
      const N = U.pvnew; const app = S.st.apps.find((a) => a.status === 'approved' && C.coNoOf(a) === String(N.coNo).trim().toUpperCase());
      const r = await call('pvCreate', { source: N.source, appId: app && app.id, coNo: N.coNo, country: N.country, authority: N.authority, refNo: N.refNo, refDate: dateOut(N.refDate), reason: N.reason, issues: Object.keys(N.issues).filter((k) => N.issues[k]), inDocs: N.source === 'foreign' ? N.inDocs : [], officer: S.officer }, 'สร้างเรื่องแล้ว');
      U.pvnew = null; go('off/pv/' + r.id);
    },
    pvgo: (el) => { U.pvo[el.dataset.id].step = Number(el.dataset.n); render(); },
    pvdoc: (el) => { U.pvo[el.dataset.id].doc = Number(el.dataset.i); render(); },
    pvpick: (el) => { U.pvo[el.dataset.id].pick = el.dataset.v; render(); },
    ltab: (el) => { U.pvo[el.dataset.id].lt = el.dataset.v; render(); },
    lsel: (el) => { (U.lsel = U.lsel || {})[el.dataset.k] = el.dataset.id; render(); },
    ltreset: (el) => { const p = S.st.pv.find((x) => x.id === el.dataset.id); const P = U.pvo[p.id]; P.L[el.dataset.k] = edState(C.draftLetter(el.dataset.k, p, Object.assign({ request: P.reason }, ctxOf(p)))); render(); },
    printdraft: (el) => { const ks = el.dataset.path.split('.'); let o = U; ks.forEach((k) => { o = o[k]; }); printHTML(o); },
    printsent: (el) => { const p = S.st.pv.find((x) => x.id === el.dataset.pv); const L = (p.letters || []).find((l) => l.id === el.dataset.id); if (L) printHTML(L); },
    visitopen: (el) => { visitCard(S.st.pv.find((x) => x.id === el.dataset.id)); U.pvo[el.dataset.id].vf.open = true; render(); },
    visitsample: (el) => { const V = U.pvo[el.dataset.id].vf; V.docs.push({ id: 'ph' + Date.now(), kind: 'photo', name: 'ภาพสายการผลิต_' + (V.docs.length + 1) + '.jpg', size: 820000 }); render(); },
    async visitsave(el) { const V = U.pvo[el.dataset.id].vf; await call('pvVisit', { id: el.dataset.id, visit: { date: dateOut(V.date), checks: V.checks.map((c) => ({ label: c[0], ok: !!c[1] })), findings: V.findings, docs: V.docs }, officer: S.officer }, 'บันทึกผลตรวจโรงงานแล้ว'); delete U.pvo[el.dataset.id].vf; },
    async pvnotify(el) { const P = U.pvo[el.dataset.id]; const r = await call('pvNotify', { id: el.dataset.id, letter: edOut(P.L.notice), officer: S.officer }, 'ออกหนังสือที่ ส่งถึงผู้ประกอบการแล้ว'); P.step = 2; delete P.L.notice; render(); if (r && r.no) toast('ส่งหนังสือที่ ' + r.no + ' ถึงผู้ประกอบการแล้ว'); },
    async pvdecide(el) { const P = U.pvo[el.dataset.id]; await call('pvDecide', { id: el.dataset.id, decision: P.pick, measure: P.measure, reason: P.reason, letter: P.pick === 'more' && P.L.more ? edOut(P.L.more) : null, officer: S.officer }, P.pick === 'more' ? 'ส่งหนังสือขอเอกสารเพิ่มแล้ว' : 'บันทึกผลแล้ว'); P.step = P.pick === 'more' ? 2 : 6; P.pick = null; P.reason = ''; delete P.L.more; render(); },
    async pvreply(el) { const p = S.st.pv.find((x) => x.id === el.dataset.id); const P = U.pvo[p.id]; const kinds = p.source !== 'dft' ? ['reply', 'result'] : ['result']; await call('pvReply', { id: p.id, letters: kinds.map((k) => edOut(P.L[k])), officer: S.officer }, 'ออกหนังสือและปิดเคสแล้ว'); P.L = {}; },
    lgfill: (el) => { const L = U.lg; L.u = el.dataset.u; L.p = DEMO_PASS; L.err = ''; render(); },
    lgpass: () => {
      const L = U.lg; if (L.lockUntil > Date.now()) return;
      const acc = ACCOUNTS.find((a) => a.u === String(L.u).trim().toLowerCase());
      const ok = acc && L.p === DEMO_PASS;
      L.p = '';
      if (!ok) { L.fails++; L.err = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' + (L.fails >= 5 ? ' · ผิดครบ 5 ครั้ง ระงับ 60 วินาที' : ' (เหลือ ' + (5 - L.fails) + ' ครั้ง)'); if (L.fails >= 5) { L.lockUntil = Date.now() + 60000; L.fails = 0; authLog(String(L.u || '-'), 'เข้าสู่ระบบไม่สำเร็จ 5 ครั้ง · ระงับชั่วคราว', ''); } render(); return; }
      L.u = acc.u; L.err = ''; L.fails = 0;
      if (trusted(acc.u)) { toast('อุปกรณ์นี้ได้รับการจดจำ · ข้ามขั้น OTP'); finishLogin(acc, 'trusted'); return; }
      L.step = 2; render();
    },
    lgback: () => { U.lg = Object.assign(newLg(), { u: U.lg.u }); render(); },
    lgmethod: () => { Object.assign(U.lg, { step: 2, err: '', tries: 0, otpLock: 0 }); render(); },
    lgsend: () => { const L = U.lg; Object.assign(L, { step: 3, err: '', tries: 0, otpLock: 0, sentAt: Date.now(), ref: refOf() }); if (L.method !== 'totp') { L.code = rnd6(); L.expires = Date.now() + 300000; } render(); },
    lgresend: () => { const L = U.lg; Object.assign(L, { err: '', tries: 0, otpLock: 0, sentAt: Date.now(), ref: refOf(), code: rnd6(), expires: Date.now() + 300000 }); toast('ส่งรหัสใหม่แล้ว · รหัสเดิมใช้ไม่ได้'); },
    lgverify: () => {
      const L = U.lg; if (!L || L.step !== 3 || L.otpLock > Date.now()) return;
      const acc = ACCOUNTS.find((a) => a.u === L.u); const v = otpValue();
      if (v.length < 6) { L.err = 'กรอกรหัสให้ครบ 6 หลัก'; render(); return; }
      const ok = L.method === 'totp' ? (v === totpOf(acc.u) || v === totpOf(acc.u, Date.now() - 30000)) : (v === L.code && L.expires > Date.now());
      if (!ok) {
        L.tries++;
        if (L.tries >= 3) { L.otpLock = Date.now() + 30000; L.tries = 0; if (L.method !== 'totp') { L.code = ''; L.expires = 0; } L.err = 'กรอกรหัสผิด 3 ครั้ง ระงับ 30 วินาที' + (L.method !== 'totp' ? ' แล้วขอรหัสใหม่' : ''); authLog(accName(acc), 'ยืนยัน OTP ผิด 3 ครั้ง · ระงับชั่วคราว', acc.u); }
        else L.err = 'รหัสไม่ถูกต้อง (เหลือ ' + (3 - L.tries) + ' ครั้ง)';
        render(); return;
      }
      if (L.remember) ls.set('trust.' + acc.u, String(Date.now() + 30 * C.DAY));
      finishLogin(acc, L.method);
    },
    logout: () => { if (S.auth) authLog(S.auth.name, 'ออกจากระบบ', S.auth.u); S.auth = null; ss.set('auth', null); U.lg = null; S.notifOpen = false; render(); },
    forgettrust: () => { ACCOUNTS.forEach((a) => ls.set('trust.' + a.u, '0')); toast('ล้างอุปกรณ์ที่จดจำไว้แล้ว'); },
    // exec
    eq: (el) => { U.eq = el.dataset.v; U.eans = ''; render(); },
    async eask() {
      const q = String(U.eqt || '').trim(); if (!q) return;
      const m = /ความตกลง|fta/i.test(q) ? 'fta' : /สถานะ|ค้าง|รอ/.test(q) ? 'status' : /red|เหตุ|ทำไม/i.test(q) ? 'why' : /เสี่ยง|จับตา|watch|black/i.test(q) ? 'risk' : null;
      if (m) { U.eq = m; U.eans = ''; render(); return; }
      U.eans = 'กำลังค้นหา…'; render();
      try { const r = await api.rpc('chat', { question: q }); U.eans = r.answer; } catch (e) { U.eans = 'ตอบไม่ได้ตอนนี้'; }
      render();
    },
    // admin
    admmode: (el) => { U.adm.mode = el.dataset.v; render(); },
    admsave: () => call('setSettings', { threshold: Number(U.adm.th), mode: U.adm.mode, actor: 'ผู้ดูแลระบบ' }, 'บันทึกการตั้งค่าแล้ว'),
    async addfta() { const n = U.adm.nf; await call('addFta', Object.assign({}, n, { actor: 'ผู้ดูแลระบบ' }), 'เพิ่ม ' + n.code + ' แล้ว ผู้ประกอบการเลือกใช้ได้ทันที'); U.adm.nf = { code: '', name: '', form: '', members: ['TH'], rvc: 40, change: 'CTH', op: 'or' }; render(); },
    async savepsr() { await call('savePsr', Object.assign({}, U.adm.np, { actor: 'ผู้ดูแลระบบ' }), 'บันทึกกฎรายสินค้าแล้ว'); },
    delpsr: (el) => call('deletePsr', { id: el.dataset.id, actor: 'ผู้ดูแลระบบ' }, 'ลบกฎแล้ว'),
    async reset() { if (!U.adm.resetArm) { U.adm.resetArm = true; render(); setTimeout(() => { if (U.adm) { U.adm.resetArm = false; render(); } }, 5000); return; } await call('reset', { actor: 'ผู้ดูแลระบบ' }, 'รีเซ็ตข้อมูล Demo แล้ว'); U.adm = null; Object.keys(U).forEach((k) => delete U[k]); render(); }
  };
  document.addEventListener('click', (e) => {
    const ln = e.target.closest('a[href^="#/"]');
    if (ln && MEM) { e.preventDefault(); if (ln.dataset.a && A[ln.dataset.a]) A[ln.dataset.a](ln, e); go(ln.getAttribute('href').slice(2)); return; }
    const el = e.target.closest('[data-a]');
    if (S.notifOpen && !e.target.closest('.notif') && !e.target.closest('.bell')) { S.notifOpen = false; render(); }
    if (!el || el.tagName === 'INPUT' && el.type === 'checkbox' && el.dataset.a === 'nfmem') return;
    const fn = A[el.dataset.a]; if (!fn) return;
    if (el.tagName === 'A' && !String(el.getAttribute('href') || '').startsWith('#/')) e.preventDefault();
    if (el.disabled) return;
    Promise.resolve(fn(el, e)).catch(() => {});
  });
  window.addEventListener('hashchange', () => { S.notifOpen = false; render(); });

  // ---------- start ----------
  const hot = window.claude && window.claude.hot;
  async function boot(d) {
    if (d && d.ui) Object.assign(U, d.ui);
    if (d && d.route && MEM) memRoute = d.route;
    try { if (api.mode === 'server') { const r = await fetch('api/config'); if (r.ok) S.cfgDify = (await r.json()).dify; } } catch (e) { /* ignore */ }
    if (!MEM && !location.hash) location.hash = '#/op/submit';
    await refresh();
    api.watch(refresh);
  }
  if (hot && hot.snapshot) hot.snapshot(() => ({ ui: JSON.parse(JSON.stringify(U)), route: MEM ? memRoute : null }));
  if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});
})();
