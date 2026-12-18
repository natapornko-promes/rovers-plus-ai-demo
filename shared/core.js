/* ROVERs PLUS AI — Demo core logic
 * ใช้ร่วมกันทั้งฝั่งเซิร์ฟเวอร์ (Node.js) และฝั่งเบราว์เซอร์
 * ข้อมูลทั้งหมดในไฟล์นี้เป็นข้อมูลจำลองสำหรับ Demo ไม่ได้มาจากระบบ ROVERs PLUS จริง
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RoversCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- ข้อมูลอ้างอิง (จำลอง) ----------
  const COUNTRIES = {
    TH: 'ไทย', CN: 'จีน', JP: 'ญี่ปุ่น', KR: 'เกาหลีใต้', VN: 'เวียดนาม', IN: 'อินเดีย', MY: 'มาเลเซีย',
    SG: 'สิงคโปร์', ID: 'อินโดนีเซีย', PH: 'ฟิลิปปินส์', AU: 'ออสเตรเลีย', NZ: 'นิวซีแลนด์',
    US: 'สหรัฐอเมริกา', FI: 'ฟินแลนด์', SA: 'ซาอุดีอาระเบีย', DE: 'เยอรมนี', CH: 'สวิตเซอร์แลนด์', CL: 'ชิลี'
  };
  const ASEAN = ['TH', 'VN', 'MY', 'SG', 'ID', 'PH', 'BN', 'KH', 'LA', 'MM'];
  const FTAS = [
    { code: 'ATIGA', name: 'อาเซียน (ATIGA)', form: 'Form D', members: ASEAN, rule: { rvc: 40, change: 'CTH', op: 'or' }, verifyDays: 90 },
    { code: 'ACFTA', name: 'อาเซียน-จีน (ACFTA)', form: 'Form E', members: ASEAN.concat(['CN']), rule: { rvc: 40, change: 'CTH', op: 'or' }, verifyDays: 90 },
    { code: 'AJCEP', name: 'อาเซียน-ญี่ปุ่น (AJCEP)', form: 'Form AJ', members: ASEAN.concat(['JP']), rule: { rvc: 40, change: 'CTH', op: 'or' }, verifyDays: 90 },
    { code: 'AKFTA', name: 'อาเซียน-เกาหลี (AKFTA)', form: 'Form AK', members: ASEAN.concat(['KR']), rule: { rvc: 40, change: 'CTH', op: 'or' }, verifyDays: 60 },
    { code: 'AIFTA', name: 'อาเซียน-อินเดีย (AIFTA)', form: 'Form AI', members: ASEAN.concat(['IN']), rule: { rvc: 35, change: 'CTSH', op: 'and' }, verifyDays: 90 },
    { code: 'AANZFTA', name: 'อาเซียน-ออสเตรเลีย-นิวซีแลนด์', form: 'Form AANZ', members: ASEAN.concat(['AU', 'NZ']), rule: { rvc: 40, change: 'CTH', op: 'or' }, verifyDays: 90 },
    { code: 'RCEP', name: 'RCEP', form: 'Form RCEP', members: ASEAN.concat(['CN', 'JP', 'KR', 'AU', 'NZ']), rule: { rvc: 40, change: 'CTH', op: 'or' }, verifyDays: 90 },
    { code: 'JTEPA', name: 'ไทย-ญี่ปุ่น (JTEPA)', form: 'Form JTEPA', members: ['TH', 'JP'], rule: { rvc: 40, change: 'CTH', op: 'or' }, verifyDays: 90 },
    { code: 'TAFTA', name: 'ไทย-ออสเตรเลีย (TAFTA)', form: 'Form FTA', members: ['TH', 'AU'], rule: { rvc: 40, change: 'CTH', op: 'or' }, verifyDays: 90 }
  ];
  // กฎรายสินค้า (PSR) ที่ต่างจากกฎทั่วไปของความตกลง — ตัวอย่างสำหรับ Demo
  const PSR = [
    { id: 'ACFTA-8415', fta: 'ACFTA', heading: '8415', rvc: 40, change: '', op: 'rvc', note: 'เครื่องปรับอากาศและส่วนประกอบ: RVC 40 เท่านั้น' },
    { id: 'TAFTA-6211', fta: 'TAFTA', heading: '6211', rvc: 55, change: 'CC', op: 'and', note: 'เสื้อผ้า: RVC 55 และเปลี่ยนตอน (ต้องตัดเย็บในไทย)' }
  ];
  // อัตราภาษีขาเข้าปลายทาง (%) — ค่าตัวอย่างสำหรับ Demo ไม่ใช่อัตราจริง
  const TARIFF = {
    'CN|841590': { MFN: 10, ACFTA: 5, RCEP: 2 },
    'VN|291531': { MFN: 5, ATIGA: 0, ACFTA: 0, RCEP: 3 },
    'JP|841590': { MFN: 2.2, JTEPA: 0, AJCEP: 0, RCEP: 0 },
    'IN|220290': { MFN: 30, AIFTA: 5 },
    'IN|732690': { MFN: 10, AIFTA: 0 },
    'AU|621143': { MFN: 5, TAFTA: 0, AANZFTA: 0, RCEP: 0 },
    'CN|290512': { MFN: 5.5, ACFTA: 0, RCEP: 3 },
    'CN|390761': { MFN: 6.5, ACFTA: 0, RCEP: 4 }
  };
  const COUNTRIES_EN = { TH: 'Thailand', CN: 'China', JP: 'Japan', KR: 'the Republic of Korea', VN: 'Viet Nam', IN: 'India', MY: 'Malaysia', SG: 'Singapore', ID: 'Indonesia', PH: 'the Philippines', AU: 'Australia', NZ: 'New Zealand', US: 'the United States', FI: 'Finland', SA: 'Saudi Arabia', DE: 'Germany', CH: 'Switzerland', CL: 'Chile' };
  const PV_ISSUES = { rvc: 'สัดส่วนมูลค่าวัตถุดิบ (RVC) สูงหรือต่ำกว่าที่แจ้ง', source: 'แหล่งที่มาหรือผู้จำหน่ายวัตถุดิบ', process: 'กระบวนการผลิตในประเทศไทย', sign: 'ลายมือชื่อหรือตราประทับบนหนังสือรับรอง', other: 'อื่นๆ' };
  const KIND = { inv: 'ใบกำกับสินค้า', bom: 'บัญชีวัตถุดิบ (BOM)', proc: 'ผังการผลิต', coo: 'หลักฐานถิ่นกำเนิดวัตถุดิบ', req: 'หนังสือขอตรวจสอบจากต่างประเทศ', photo: 'ภาพถ่าย', video: 'วิดีโอ', other: 'เอกสารประกอบ' };

  // ชุดเอกสารตัวอย่างที่ผู้ประกอบการกดใช้ได้ (AI จำลองการอ่าน)
  const SCENARIOS = {
    A: { label: 'A · เอทิลอะซีเตต → เวียดนาม', product: 'เอทิลอะซีเตต', productEn: 'Ethyl acetate', hs: '2915.31', dest: 'VN', fta: 'ATIGA', fob: 1.00, invoiceFob: 1.00, unit: 'กก.',
      mats: [{ name: 'เอทานอล', hs: '2207.10', origin: 'TH', value: 0.42 }, { name: 'กรดอะซิติก', hs: '2915.21', origin: 'CN', value: 0.315 }, { name: 'ตัวเร่งปฏิกิริยา', hs: '3815.90', origin: 'TH', value: 0.02 }],
      steps: ['ผสมเอทานอลกับกรดอะซิติก', 'Esterification', 'กลั่นแยก', 'บรรจุถัง'] },
    B: { label: 'B · คอยล์เย็น → จีน', product: 'คอยล์เย็นเครื่องปรับอากาศ', productEn: 'Evaporator coil', hs: '8415.90', dest: 'CN', fta: 'ACFTA', fob: 10.00, invoiceFob: 10.00, unit: 'ชุด',
      mats: [{ name: 'ท่อทองแดง', hs: '7411.10', origin: 'JP', value: 3.30 }, { name: 'แผ่นครีบอะลูมิเนียม', hs: '7606.92', origin: 'KR', value: 1.60 }, { name: 'วาล์วขยายตัว', hs: '8481.80', origin: 'JP', value: 1.40 }, { name: 'เซนเซอร์อุณหภูมิ', hs: '9025.19', origin: 'US', value: 0.40 }, { name: 'ขายึดเหล็ก', hs: '7326.90', origin: 'TH', value: 0.90 }],
      steps: ['ดัดท่อ', 'อัดครีบ', 'เชื่อมทองเหลือง', 'ทดสอบรั่ว', 'ประกอบ'] },
    C: { label: 'C · คอยล์ร้อน → ญี่ปุ่น', product: 'ชุดคอยล์ร้อน', productEn: 'Condenser coil', hs: '8415.90', dest: 'JP', fta: 'JTEPA', fob: 12.50, invoiceFob: 12.05, unit: 'ชุด',
      mats: [{ name: 'ท่อทองแดง', hs: '7411.10', origin: 'JP', value: 4.10 }, { name: 'แผ่นครีบอะลูมิเนียม', hs: '7606.92', origin: 'TH', value: 2.30 }, { name: 'มอเตอร์พัดลม', hs: '8501.31', origin: 'CN', value: 1.80 }, { name: 'โครงเหล็ก', hs: '7326.90', origin: 'TH', value: 1.25 }],
      steps: ['ดัดท่อ', 'อัดครีบ', 'เชื่อมทองเหลือง', 'ติดตั้งพัดลม', 'ทดสอบรั่ว'] }
  };

  // ---------- ช่วยทั่วไป ----------
  const DAY = 86400000;
  const r2 = (n) => Math.round(n * 100) / 100;
  const r1 = (n) => Math.round(n * 10) / 10;
  const digits = (hs) => String(hs || '').replace(/\D/g, '');
  const fmtN = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const ruleText = (r) => {
    if (!r) return '—';
    const ch = r.change ? { CTH: 'CTH (เปลี่ยนพิกัด 4 หลัก)', CTSH: 'CTSH (เปลี่ยนพิกัด 6 หลัก)', CC: 'CC (เปลี่ยนตอน)' }[r.change] : '';
    if (r.op === 'rvc') return 'RVC ' + r.rvc + '%';
    if (r.op === 'change') return ch;
    return 'RVC ' + r.rvc + '% ' + (r.op === 'and' ? 'และ' : 'หรือ') + ' ' + ch;
  };

  const STATUS = {
    draft: { label: 'ร่าง · ยังไม่ยื่น', turn: 'op', stage: 0, tone: 'blue' },
    officer: { label: 'รอเจ้าหน้าที่ตรวจ', turn: 'off', stage: 2, tone: 'amber' },
    returned: { label: 'ส่งกลับให้แก้ไข', turn: 'op', stage: 2, tone: 'red' },
    approved: { label: 'อนุมัติ · พร้อมขอ C/O', turn: 'done', stage: 4, tone: 'green' },
    rejected: { label: 'ปฏิเสธ', turn: 'end', stage: 3, tone: 'red' }
  };
  const statusLabel = (a) => a.status === 'officer' && a.round > 1 ? 'ยื่นแก้ไขแล้ว · รอเจ้าหน้าที่ (รอบที่ ' + a.round + ')' : a.status === 'officer' && a.line === 'green' ? 'Green Line · รอเจ้าหน้าที่ยืนยัน' : (STATUS[a.status] || {}).label || a.status;
  const aiSuggest = (a) => !a.ai || a.ai.pass === false ? 'reject' : a.ai.issues.some((i) => i.key !== 'margin') ? 'return' : 'approve';
  const PV_STATUS = {
    new: { label: 'คำร้องใหม่ · รอแจ้งผู้ประกอบการ', turn: 'off', stage: 0 },
    waitingOp: { label: 'รอผู้ประกอบการชี้แจง', turn: 'op', stage: 1 },
    review: { label: 'ได้รับคำชี้แจง · รอเจ้าหน้าที่พิจารณา', turn: 'off', stage: 2 },
    replying: { label: 'พิจารณาแล้ว · รอตอบศุลกากรต่างประเทศ', turn: 'off', stage: 3 },
    closed: { label: 'ปิดเคส', turn: 'done', stage: 4 }
  };

  // ---------- หนังสือราชการ (Post-Verification) ----------
  const coNoOf = (app) => 'DEMO-' + String(app.fta || 'CO').slice(0, 2).toUpperCase() + '-2026-' + String(app.id || '').replace(/\D/g, '').padStart(6, '0');
  const thDate = (ts) => new Date(ts).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
  const enDate = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const SIGN_TH = { name: '(ลงชื่อผู้มีอำนาจ)', title: 'ผู้อำนวยการกองบริหารการนำเข้าและรับรองถิ่นกำเนิดสินค้า\nปฏิบัติราชการแทนอธิบดีกรมการค้าต่างประเทศ' };
  const SIGN_EN = { name: '(Authorised signatory)', title: 'Director, Origin Verification Bureau\nfor Director-General, Department of Foreign Trade' };
  function draftLetter(kind, pv, ctx) {
    const app = ctx.app || {}; const co = ctx.company || {}; const now = ctx.now || Date.now();
    const foreign = pv.source !== 'dft';
    const refTh = foreign && pv.refNo ? 'หนังสือ' + pv.authority + ' เลขที่ ' + pv.refNo + (pv.refDate ? ' ลงวันที่ ' + thDate(pv.refDate) : '') : '';
    const prev = (pv.letters || []).filter((l) => l.lang === 'th' && l.status === 'sent').slice(-1)[0];
    const issues = (pv.issues || []).map((k) => PV_ISSUES[k] || k).filter((x) => x !== 'อื่นๆ');
    const base = { id: kind + '-' + now.toString(36), kind, status: 'draft', date: now, no: '' };
    if (kind === 'reply') {
      const ok = pv.decision === 'confirm';
      return Object.assign(base, { lang: 'en', to: 'The Director-General\nCustoms Administration of ' + (COUNTRIES_EN[pv.country] || pv.country), subject: 'Result of verification of Certificate of Origin No. ' + pv.coNo + ' (' + (app.fta || '') + ')', ref: pv.refNo ? 'Your letter No. ' + pv.refNo + (pv.refDate ? ' dated ' + enDate(pv.refDate) : '') : '',
        attach: ['Summary of verification findings', 'Cost structure (BOM) submitted by the exporter'].concat(pv.visit ? ['On-site inspection report'] : []),
        body: 'With reference to your letter above concerning the Certificate of Origin No. ' + pv.coNo + ' issued for ' + (app.productEn || app.product || 'the goods') + ' (HS ' + (app.hs || '') + '), the Department of Foreign Trade has completed the verification with the exporter, ' + String(co.name || '').replace('[DEMO] ', '') + '.\n\n' +
          (ok ? 'Based on the cost structure, purchase documents and production records' + (pv.visit ? ', and an on-site inspection of the factory,' : '') + ' the goods satisfy the ' + (app.fta || '') + ' rules of origin. The certificate is therefore valid and preferential tariff treatment should be accorded.'
            : 'The exporter could not substantiate the origin of the non-originating materials, and the goods are found not to satisfy the ' + (app.fta || '') + ' rules of origin. The certificate is therefore invalid, and the Department has taken measures against the exporter.') +
          '\n\nPlease accept the assurances of our highest consideration.', sign: Object.assign({}, SIGN_EN) });
    }
    const T = {
      notice: { subject: 'ขอให้ชี้แจงข้อมูลประกอบการตรวจสอบย้อนหลังถิ่นกำเนิดสินค้า', ref: refTh, attach: foreign ? ['สำเนาหนังสือ' + pv.authority] : [],
        body: (foreign ? 'ตามหนังสือที่อ้างถึง ' + pv.authority + 'ได้ขอให้กรมการค้าต่างประเทศตรวจสอบความถูกต้องของหนังสือรับรองถิ่นกำเนิดสินค้า' : 'กรมการค้าต่างประเทศพิจารณาแล้วเห็นควรตรวจสอบย้อนหลังหนังสือรับรองถิ่นกำเนิดสินค้า') + ' เลขที่ ' + pv.coNo + ' ภายใต้ความตกลง ' + (app.fta || '') + ' สำหรับสินค้า' + (app.product || '') + ' (พิกัด ' + (app.hs || '') + ') ' + (issues.length ? 'ในประเด็น' + issues.join(' และ') : '') + (pv.reason ? ' เนื่องจาก' + pv.reason : '') +
          '\n\nกรมการค้าต่างประเทศจึงขอให้บริษัทชี้แจงโครงสร้างต้นทุน (BOM) กระบวนการผลิต และเอกสารการซื้อวัตถุดิบ ผ่านระบบ ROVERs PLUS ภายใน 30 วัน นับจากวันที่ในหนังสือฉบับนี้ หากพ้นกำหนด กรมฯ จะพิจารณาจากข้อมูลที่มีอยู่\n\nจึงเรียนมาเพื่อโปรดดำเนินการ' },
      more: { subject: 'ขอเอกสารเพิ่มเติมประกอบการตรวจสอบย้อนหลังถิ่นกำเนิดสินค้า', ref: prev ? 'หนังสือกรมการค้าต่างประเทศ ที่ ' + prev.no + ' ลงวันที่ ' + thDate(prev.date) : refTh, attach: [],
        body: 'ตามที่บริษัทได้ชี้แจงข้อมูลการตรวจสอบย้อนหลังหนังสือรับรองถิ่นกำเนิดสินค้า เลขที่ ' + pv.coNo + ' นั้น กรมการค้าต่างประเทศพิจารณาแล้ว ขอให้บริษัทส่งเอกสารเพิ่มเติม ดังนี้\n' + (ctx.request || '(ระบุเอกสารที่ต้องการ)') + '\n\nโดยขอให้ส่งผ่านระบบ ROVERs PLUS ภายใน 15 วัน นับจากวันที่ในหนังสือฉบับนี้\n\nจึงเรียนมาเพื่อโปรดดำเนินการ' },
      result: { subject: 'แจ้งผลการตรวจสอบย้อนหลังถิ่นกำเนิดสินค้า', ref: prev ? 'หนังสือกรมการค้าต่างประเทศ ที่ ' + prev.no + ' ลงวันที่ ' + thDate(prev.date) : refTh, attach: [],
        body: 'ตามที่กรมการค้าต่างประเทศได้ตรวจสอบย้อนหลังหนังสือรับรองถิ่นกำเนิดสินค้า เลขที่ ' + pv.coNo + ' ภายใต้ความตกลง ' + (app.fta || '') + ' นั้น\n\n' +
          (pv.decision === 'confirm' ? 'กรมฯ พิจารณาข้อมูลที่บริษัทชี้แจง' + (pv.visit ? 'และผลการตรวจ ณ สถานประกอบการ' : '') + 'แล้ว เห็นว่าสินค้าดังกล่าวได้ถิ่นกำเนิดตามกฎถิ่นกำเนิดสินค้าของความตกลง' + (foreign ? ' และได้แจ้งผลให้' + pv.authority + 'ทราบแล้ว' : '')
            : 'กรมฯ พิจารณาแล้ว เห็นว่าสินค้าดังกล่าวไม่ได้ถิ่นกำเนิดตามกฎถิ่นกำเนิดสินค้าของความตกลง กรมฯ จึงกำหนดมาตรการ ' + (pv.measure || 'Watchlist') + ' กับบริษัท โดยคำขอตรวจสอบถิ่นกำเนิดสินค้าของบริษัทจะต้องผ่านการพิจารณาของเจ้าหน้าที่ทุกฉบับจนกว่ามาตรการจะสิ้นสุด\n\nหากบริษัทไม่เห็นด้วยกับผลการพิจารณา สามารถยื่นอุทธรณ์ผ่านระบบ ROVERs PLUS ได้ภายใน 15 วัน นับแต่วันที่ได้รับหนังสือฉบับนี้') +
          '\n\nจึงเรียนมาเพื่อโปรดทราบ' }
    }[kind];
    return Object.assign(base, { lang: 'th', to: 'กรรมการผู้จัดการ ' + (co.name || ''), sign: Object.assign({}, SIGN_TH) }, T);
  }

  // ---------- เครื่องตรวจกฎถิ่นกำเนิด ----------
  function ruleFor(data, ftaCode, hs) {
    const fta = data.ftas.find((f) => f.code === ftaCode);
    if (!fta) return null;
    const head = digits(hs).slice(0, 4);
    const p = (data.psr || []).find((x) => x.fta === ftaCode && x.heading === head);
    return p ? { rvc: Number(p.rvc), change: p.change, op: p.op, psr: p.id, note: p.note } : Object.assign({}, fta.rule);
  }

  function evaluate(app, ftaCode, data) {
    const fta = data.ftas.find((f) => f.code === ftaCode);
    const company = (data.companies || []).find((c) => c.id === app.companyId) || { risk: 'G' };
    const settings = data.settings || { threshold: 95, mode: 'normal' };
    if (!fta || fta.status === 'draft') {
      return { fta: ftaCode, known: false, pass: null, conf: null, checks: [], issues: [{ key: 'manualFta', text: 'ความตกลง "' + ftaCode + '" ยังไม่มีในฐานข้อมูล เจ้าหน้าที่ต้องตรวจกฎเอง' }], route: 'red', reasons: ['ใช้ความตกลงที่ AI ยังวิเคราะห์ไม่ได้'] };
    }
    const rule = ruleFor(data, ftaCode, app.hs);
    const members = new Set(fta.members.concat(['TH']));
    const mats = app.mats || [];
    const fob = Number(app.fob) || 0;
    const nonOrig = mats.filter((m) => !members.has(m.origin));
    const cumul = mats.filter((m) => m.origin !== 'TH' && members.has(m.origin));
    const vnm = r2(nonOrig.reduce((s, m) => s + Number(m.value || 0), 0));
    const rvc = fob > 0 ? r1((fob - vnm) / fob * 100) : 0;
    const head = digits(app.hs).slice(0, 4), sub = digits(app.hs).slice(0, 6), ch = digits(app.hs).slice(0, 2);
    const changeOk = rule.change === 'CTH' ? nonOrig.every((m) => digits(m.hs).slice(0, 4) !== head)
      : rule.change === 'CTSH' ? nonOrig.every((m) => digits(m.hs).slice(0, 6) !== sub)
      : rule.change === 'CC' ? nonOrig.every((m) => digits(m.hs).slice(0, 2) !== ch) : false;
    const rvcOk = rule.rvc ? rvc >= rule.rvc : false;
    let pass = rule.op === 'or' ? (rvcOk || changeOk) : rule.op === 'and' ? (rvcOk && changeOk) : rule.op === 'rvc' ? rvcOk : changeOk;
    const destOk = fta.members.includes(app.dest);
    if (!destOk) pass = false;

    const checks = [];
    if (rule.rvc) checks.push({ k: 'RVC', v: '(' + fmtN(fob) + ' − ' + fmtN(vnm) + ') ÷ ' + fmtN(fob) + ' × 100 = ' + rvc + '% (เกณฑ์ ' + rule.rvc + '%)', ok: rvcOk });
    if (rule.change) {
      const bad = nonOrig.filter((m) => (rule.change === 'CTH' ? digits(m.hs).slice(0, 4) === head : rule.change === 'CTSH' ? digits(m.hs).slice(0, 6) === sub : digits(m.hs).slice(0, 2) === ch));
      checks.push({ k: rule.change, v: nonOrig.length ? (bad.length ? 'วัตถุดิบนอกภาคีที่ไม่เปลี่ยนพิกัด: ' + bad.map((m) => m.name + ' ' + m.hs).join(', ') : 'วัตถุดิบนอกภาคีทุกรายการเปลี่ยนพิกัดเป็น ' + app.hs) : 'ไม่มีวัตถุดิบนอกภาคี', ok: changeOk });
    }
    if (!destOk) checks.push({ k: 'ปลายทาง', v: (COUNTRIES[app.dest] || app.dest) + ' ไม่ใช่ภาคีของ ' + fta.code, ok: false });

    const issues = [];
    let conf = 98;
    const docs = app.docs || [];
    if (Number(app.invoiceFob) && Math.abs(Number(app.invoiceFob) - fob) > 0.001) {
      conf -= 10;
      issues.push({ key: 'fob', field: 'fob', expect: Number(app.invoiceFob), text: 'ราคา FOB ในแบบฟอร์ม (' + fmtN(fob) + ') ไม่ตรงกับใบกำกับสินค้า (' + fmtN(app.invoiceFob) + ')' });
    }
    if (cumul.length && pass) {
      if (!docs.some((d) => d.kind === 'coo')) conf -= 5;
      checks.push({ k: 'สะสม', v: 'นับสะสมวัตถุดิบจากภาคี: ' + cumul.map((m) => m.name + ' (' + (COUNTRIES[m.origin] || m.origin) + ')').join(', '), ok: null });
      if (!docs.some((d) => d.kind === 'coo')) issues.push({ key: 'coo', kind: 'file', text: 'แนบหลักฐานถิ่นกำเนิดของวัตถุดิบที่นับสะสม: ' + cumul.map((m) => m.name).join(', ') });
    }
    if (rule.rvc && rvcOk && rvc - rule.rvc < 5) { conf -= 6; issues.push({ key: 'margin', text: 'RVC เกินเกณฑ์เพียง ' + r1(rvc - rule.rvc) + ' จุด' }); }
    ['inv', 'bom', 'proc'].forEach((k) => { if (!docs.some((d) => d.kind === k)) { conf -= 6; issues.push({ key: 'doc-' + k, kind: 'file', text: 'ยังไม่มี' + KIND[k] }); } });
    if (company.risk === 'Y') conf -= 2;
    if (company.risk === 'R') conf -= 6;
    conf = Math.max(30, conf);

    const reasons = [];
    if (!pass) reasons.push('AI ประเมินว่าไม่ผ่านเกณฑ์ ' + fta.code);
    if (conf < settings.threshold) reasons.push('ความเชื่อมั่น ' + conf + '% ต่ำกว่าเกณฑ์ Green Line ' + settings.threshold + '%');
    if (company.risk === 'R') reasons.push('บริษัทอยู่ในกลุ่มความเสี่ยงสูง');
    if (company.watchlist) reasons.push('บริษัทอยู่ในมาตรการ ' + company.watchlist);
    if (settings.mode === 'allOfficer') reasons.push('ผู้ดูแลระบบตั้งให้เจ้าหน้าที่ตรวจทุกคำขอ');
    const route = reasons.length ? 'red' : 'green';
    return { fta: ftaCode, known: true, rule, ruleText: ruleText(rule), pass, rvc, vnm, conf, checks, issues, route, reasons, cumul: cumul.map((m) => m.name) };
  }

  function tariffOf(dest, hs, code) {
    const t = TARIFF[dest + '|' + digits(hs).slice(0, 6)];
    if (!t) return code === 'MFN' ? 5 : 0;
    return t[code] != null ? t[code] : (code === 'MFN' ? t.MFN : t.MFN);
  }

  function suggest(app, data) {
    const rows = data.ftas.filter((f) => f.status !== 'draft' && f.members.includes(app.dest)).map((f) => {
      const e = evaluate(Object.assign({}, app, { fta: f.code }), f.code, data);
      return { code: f.code, name: f.name, form: f.form, pass: e.pass, rvc: e.rvc, ruleText: e.ruleText, tariff: tariffOf(app.dest, app.hs, f.code) };
    });
    const mfn = tariffOf(app.dest, app.hs, 'MFN');
    const passing = rows.filter((r) => r.pass).sort((a, b) => a.tariff - b.tariff);
    const best = passing[0] || null;
    const cur = rows.find((r) => r.code === app.fta);
    let advice = '';
    if (!rows.length) advice = 'ไม่มีความตกลงที่ใช้กับ' + (COUNTRIES[app.dest] || app.dest) + 'ได้ ต้องเสียภาษีอัตราทั่วไป (MFN) ' + mfn + '%';
    else if (!best) advice = 'ยังไม่ผ่านเกณฑ์ของความตกลงใดเลย ลองตรวจสัดส่วนวัตถุดิบนำเข้า';
    else if (cur && !cur.pass) advice = 'ใช้ ' + cur.code + ' ไม่ผ่านเกณฑ์ แนะนำ ' + best.code + ' ซึ่งผ่าน (RVC ' + best.rvc + '%) ภาษีปลายทาง ' + best.tariff + '% ประหยัดกว่า MFN ' + r1(mfn - best.tariff) + ' จุด';
    else if (cur && cur.pass && best.code !== cur.code && best.tariff < cur.tariff) advice = cur.code + ' ผ่านเกณฑ์ แต่ ' + best.code + ' ภาษีถูกกว่า (' + best.tariff + '% เทียบ ' + cur.tariff + '%)';
    else if (cur && cur.pass) advice = cur.code + ' ผ่านเกณฑ์และภาษีถูกที่สุดแล้ว (' + cur.tariff + '%)';
    else advice = 'แนะนำ ' + best.code + ' ภาษีปลายทาง ' + best.tariff + '%';
    return { rows, mfn, best: best && best.code, advice, switchTo: best && cur && best.code !== cur.code && (!cur.pass || best.tariff < cur.tariff) ? best.code : null };
  }

  // ---------- ข้อมูลตั้งต้น (จำลองทั้งหมด) ----------
  function seed(now) {
    now = now || Date.now();
    const t = (d, h) => now - d * DAY + (h || 0) * 3600000;
    const companies = [
      { id: 'C1', name: '[DEMO] บริษัท ชลบุรีอิเล็กทรอนิกส์ จำกัด', short: 'ชลบุรีอิเล็กทรอนิกส์', taxId: '9999000000011', risk: 'G', watchlist: '', factors: ['ก่อตั้งปี 2548 ทุน 120 ล้านบาท', 'ใบอนุญาตโรงงานยังไม่หมดอายุ', 'ไม่พบประวัติการแอบอ้างถิ่นกำเนิด'] },
      { id: 'C2', name: '[DEMO] บริษัท บางนาเคมีคอล จำกัด', short: 'บางนาเคมีคอล', taxId: '9999000000022', risk: 'G', watchlist: '', factors: ['ก่อตั้งปี 2540 ทุน 300 ล้านบาท', 'ไม่พบประวัติการแอบอ้างถิ่นกำเนิด'] },
      { id: 'C3', name: '[DEMO] บริษัท เอเชียแปซิฟิกริซอร์ซ จำกัด', short: 'เอเชียแปซิฟิกริซอร์ซ', taxId: '9999000000033', risk: 'R', watchlist: 'Watchlist', factors: ['จดทะเบียนปี 2567 ทุน 1 ล้านบาท', 'ผู้ถือหุ้นต่างชาติ 49% เป็นกรรมการ', 'เคยถูกตรวจย้อนหลังและไม่ได้ถิ่นกำเนิด'] },
      { id: 'C4', name: '[DEMO] บริษัท สมุทรสาครฟู้ดแพ็ค จำกัด', short: 'สมุทรสาครฟู้ดแพ็ค', taxId: '9999000000044', risk: 'Y', watchlist: '', factors: ['ใบอนุญาตโรงงานหมดอายุ 30 ก.ย. 2569', 'เปลี่ยนผู้จำหน่ายวัตถุดิบหลักระหว่างปี'] },
      { id: 'C5', name: '[DEMO] บริษัท ปทุมการ์เมนต์ จำกัด', short: 'ปทุมการ์เมนต์', taxId: '9999000000055', risk: 'Y', watchlist: '', factors: ['จดทะเบียนปี 2562 ทุน 5 ล้านบาท', 'ผู้ถือหุ้นต่างชาติ 49%'] }
    ];
    const data = { ftas: clone(FTAS).map((f) => Object.assign(f, { status: 'active' })), psr: clone(PSR), companies, settings: { id: 'main', threshold: 95, mode: 'normal' } };
    const docsFor = (id, s, extra) => [
      { id: id + '-inv', kind: 'inv', name: 'Invoice_' + id + '.pdf', size: 182000 },
      { id: id + '-bom', kind: 'bom', name: 'BOM_' + id + '.pdf', size: 96000 },
      { id: id + '-proc', kind: 'proc', name: 'Process_' + id + '.jpg', size: 410000 }
    ].concat(extra || []);
    const mk = (o) => {
      const s = o.scn ? clone(SCENARIOS[o.scn]) : {};
      const a = Object.assign({ round: 1, history: [], fixes: [], createdAt: o.at, updatedAt: o.at }, s, o.over || {}, { id: o.id, companyId: o.c, status: o.status });
      delete a.label;
      a.docs = docsFor(o.id, a, o.extraDocs);
      a.ai = evaluate(a, a.fta, data);
      a.line = a.ai.route;
      return a;
    };
    const h = (at, who, title, body, dir) => ({ at, who, title, body, dir: dir || '' });
    const apps = [];
    // 1) คำขอที่ถูกส่งกลับ (ตาผู้ประกอบการ)
    let a = mk({ id: 'DEMO-1001', c: 'C1', scn: 'C', status: 'returned', at: t(3, -2) });
    a.fixes = [
      { id: 'f1', field: 'fob', expect: 12.05, text: 'แก้ราคา FOB ในแบบฟอร์มให้ตรงกับใบกำกับสินค้า (12.05 USD/ชุด)', done: false },
      { id: 'f2', kind: 'file', docKind: 'coo', text: 'แนบหลักฐานถิ่นกำเนิดของท่อทองแดงจากผู้ขายในญี่ปุ่น (ใช้นับสะสมตาม JTEPA)', done: false }
    ];
    a.officer = 'จท. สมศรี';
    a.history = [h(t(3, -2), 'op', 'ยื่นคำขอ · รอบที่ 1', 'ใช้สิทธิ JTEPA แนบเอกสาร 3 ไฟล์', 'go'), h(t(3, -2), 'ai', 'AI คัดแยกเป็น Red Line · ความเชื่อมั่น ' + a.ai.conf + '%', a.ai.reasons.join(' · ')), h(t(2, 3), 'off', 'ส่งกลับให้แก้ไข 2 รายการ', a.fixes.map((f, i) => (i + 1) + ') ' + f.text).join('  '), 'back')];
    a.updatedAt = t(2, 3);
    apps.push(a);
    // 2) Green Line ที่เจ้าหน้าที่ยืนยันแล้ว
    a = mk({ id: 'DEMO-1002', c: 'C1', status: 'approved', at: t(6), over: { product: 'ขายึดเหล็กคอยล์', productEn: 'Steel coil bracket', hs: '7326.90', dest: 'IN', fta: 'AIFTA', fob: 2.40, invoiceFob: 2.40, unit: 'ชิ้น', mats: [{ name: 'เหล็กแผ่นรีดร้อน', hs: '7208.51', origin: 'TH', value: 0.95 }, { name: 'สีฝุ่น', hs: '3208.20', origin: 'TH', value: 0.12 }, { name: 'สกรู', hs: '7318.15', origin: 'CN', value: 0.05 }], steps: ['ตัดแผ่นเหล็ก', 'ปั๊มขึ้นรูป', 'พ่นสี', 'บรรจุ'] } });
    a.history = [h(t(6), 'op', 'ยื่นคำขอ · รอบที่ 1', 'ใช้สิทธิ AIFTA', 'go'), h(t(6), 'ai', 'AI แนะนำอนุมัติ · Green Line · ความเชื่อมั่น ' + a.ai.conf + '%', 'ผ่านเกณฑ์ ส่งให้เจ้าหน้าที่ยืนยัน'), h(t(6, -1), 'off', 'ยืนยันผล AI และอนุมัติ (Green Line)', 'ตรวจผลย่อแล้วตรงกับเอกสาร', 'done')];
    a.approvedBy = 'จท. สมศรี'; a.officer = 'จท. สมศรี'; apps.push(a);
    // 3) อนุมัติหลังแก้ไขรอบที่ 2
    a = mk({ id: 'DEMO-1003', c: 'C1', status: 'approved', at: t(14), over: { product: 'ท่อทองแดงขึ้นรูป', productEn: 'Formed copper tube', hs: '7411.29', dest: 'VN', fta: 'ATIGA', fob: 3.10, invoiceFob: 3.10, unit: 'ชิ้น', mats: [{ name: 'ทองแดงแท่ง', hs: '7403.11', origin: 'CL', value: 1.65 }, { name: 'น้ำมันหล่อลื่น', hs: '2710.19', origin: 'TH', value: 0.04 }], steps: ['รีดท่อ', 'ดัดขึ้นรูป', 'ล้าง', 'บรรจุ'] } });
    a.round = 2; a.officer = 'จท. สมศรี'; a.approvedBy = 'จท. สมศรี'; a.line = 'red';
    a.history = [h(t(14), 'op', 'ยื่นคำขอ · รอบที่ 1', 'ใช้สิทธิ ATIGA', 'go'), h(t(14), 'ai', 'AI คัดแยกเป็น Red Line · ความเชื่อมั่น 88%', 'ผังการผลิตอ่านไม่ชัด'), h(t(13), 'off', 'ส่งกลับให้แก้ไข 1 รายการ', '1) ขอผังการผลิตฉบับที่แสดงขั้นตอนขึ้นรูปท่อ', 'back'), h(t(10), 'op', 'ยื่นแก้ไข · รอบที่ 2', 'แนบผังการผลิตฉบับใหม่', 'go'), h(t(9), 'off', 'อนุมัติผลการตรวจสอบ', 'ตรวจรอบที่ 2 ครบถ้วน', 'done')];
    apps.push(a);
    // 4) บางนาเคมีคอล — Green
    a = mk({ id: 'DEMO-1004', c: 'C2', scn: 'A', status: 'officer', at: t(0, -1) });
    a.history = [h(t(0, -1), 'op', 'ยื่นคำขอ · รอบที่ 1', 'ใช้สิทธิ ATIGA', 'go'), h(t(0, -1), 'ai', 'AI แนะนำอนุมัติ · Green Line · ความเชื่อมั่น ' + a.ai.conf + '%', 'ผ่านเกณฑ์ ส่งให้เจ้าหน้าที่ยืนยัน'), h(t(0, -1), 'sys', 'เข้าช่อง Green Line', 'รอเจ้าหน้าที่ยืนยัน')];
    apps.push(a);
    // 5) เอเชียแปซิฟิกริซอร์ซ — Red, ไม่ผ่าน + เสี่ยงสูง
    a = mk({ id: 'DEMO-1005', c: 'C3', status: 'officer', at: t(0, -3), over: { product: 'ไอโซโพรพิลแอลกอฮอล์', productEn: 'Isopropyl alcohol', hs: '2905.12', dest: 'CN', fta: 'RCEP', fob: 0.95, invoiceFob: 0.95, unit: 'กก.', mats: [{ name: 'IPA เกรดอุตสาหกรรม', hs: '2905.12', origin: 'SA', value: 0.72 }, { name: 'ถังบรรจุ', hs: '3923.30', origin: 'TH', value: 0.05 }], steps: ['รับ IPA นำเข้า', 'กลั่นซ้ำ', 'บรรจุใหม่'] } });
    a.history = [h(t(0, -3), 'op', 'ยื่นคำขอ · รอบที่ 1', 'ใช้สิทธิ RCEP', 'go'), h(t(0, -3), 'ai', 'AI คัดแยกเป็น Red Line · ความเชื่อมั่น ' + a.ai.conf + '%', a.ai.reasons.join(' · '))];
    apps.push(a);
    // 6) ปทุมการ์เมนต์ — Red (PSR สิ่งทอ)
    a = mk({ id: 'DEMO-1006', c: 'C5', status: 'officer', at: t(1, 1), over: { product: 'เสื้อผ้าใยสังเคราะห์สตรี', productEn: "Women's garments of man-made fibres", hs: '6211.43', dest: 'AU', fta: 'TAFTA', fob: 10.14, invoiceFob: 10.14, unit: 'ตัว', mats: [{ name: 'ผ้าโพลีเอสเตอร์', hs: '5407.61', origin: 'CN', value: 4.20 }, { name: 'ป้ายและด้าย', hs: '5807.10', origin: 'TH', value: 0.22 }], steps: ['รับผ้า', 'ตัด', 'เย็บ', 'ติดป้ายและบรรจุ'] } });
    a.history = [h(t(1, 1), 'op', 'ยื่นคำขอ · รอบที่ 1', 'ใช้สิทธิ TAFTA', 'go'), h(t(1, 1), 'ai', 'AI คัดแยกเป็น Red Line · ความเชื่อมั่น ' + a.ai.conf + '%', a.ai.reasons.join(' · '))];
    apps.push(a);
    // 7) สมุทรสาครฟู้ดแพ็ค — อนุมัติแล้ว (ถูกขอตรวจย้อนหลัง)
    a = mk({ id: 'DEMO-1007', c: 'C4', status: 'approved', at: t(60), over: { product: 'เครื่องดื่มข้าวโอ๊ต', productEn: 'Oat drink', hs: '2202.90', dest: 'IN', fta: 'AIFTA', fob: 14.25, invoiceFob: 14.25, unit: 'ลัง', mats: [{ name: 'ข้าวโอ๊ตบด', hs: '1104.12', origin: 'FI', value: 3.40 }, { name: 'น้ำมันทานตะวัน', hs: '1512.19', origin: 'TH', value: 0.95 }, { name: 'กล่อง UHT', hs: '4811.51', origin: 'TH', value: 1.80 }, { name: 'สารให้ความหวาน', hs: '1702.30', origin: 'TH', value: 0.62 }], steps: ['ผสมวัตถุดิบ', 'บดและกรอง', 'ฆ่าเชื้อ UHT', 'บรรจุ'] } });
    a.approvedBy = 'จท. วิชัย'; a.officer = 'จท. วิชัย';
    a.history = [h(t(60), 'op', 'ยื่นคำขอ · รอบที่ 1', 'ใช้สิทธิ AIFTA', 'go'), h(t(60), 'ai', 'AI แนะนำอนุมัติ · Green Line · ความเชื่อมั่น ' + a.ai.conf + '%', 'ผ่านเกณฑ์ ส่งให้เจ้าหน้าที่ยืนยัน'), h(t(60, -2), 'off', 'ยืนยันผล AI และอนุมัติ (Green Line)', 'ตรวจผลย่อแล้วตรงกับเอกสาร', 'done')];
    apps.push(a);
    // 8) บางนาเคมีคอล — ร่าง PET (ยังไม่ยื่น) ไม่ใส่ เพื่อให้ร่างเป็นของ C1
    a = mk({ id: 'DEMO-1008', c: 'C1', status: 'draft', at: t(1, 5), over: { product: 'มอเตอร์พัดลมคอยล์', productEn: 'Coil fan motor', hs: '8501.31', dest: 'MY', fta: 'ATIGA', fob: 6.80, invoiceFob: 6.80, unit: 'ตัว', mats: [{ name: 'ขดลวดทองแดง', hs: '8544.11', origin: 'TH', value: 1.90 }, { name: 'แม่เหล็ก', hs: '8505.11', origin: 'CN', value: 0.85 }], steps: ['พันขดลวด', 'ประกอบโรเตอร์', 'ทดสอบ'] } });
    a.docs = a.docs.slice(0, 1);
    a.ai = evaluate(a, a.fta, data);
    a.history = [h(t(1, 5), 'op', 'บันทึกร่าง', 'แนบใบกำกับสินค้าแล้ว ยังขาด BOM และผังการผลิต')];
    apps.push(a);

    const pv = [{
      id: 'PV-0001', source: 'foreign', appId: 'DEMO-1007', companyId: 'C4', country: 'IN', authority: 'ศุลกากรอินเดีย', coNo: 'DEMO-AI-2026-001007', status: 'waitingOp', receivedAt: t(28), dueForeign: t(30) + 90 * DAY, dueOp: t(23) + 30 * DAY,
      refNo: 'DEMO-IN-VR-2026-0457', refDate: t(30), issues: ['rvc', 'source'], inDocs: [{ id: 'pv1-req', kind: 'req', name: 'Verification_Request_IN_0457.pdf', size: 154000 }], visit: null,
      reason: 'สงสัยสัดส่วนวัตถุดิบนำเข้า (ข้าวโอ๊ต) สูงกว่าที่แจ้ง',
      notice: 'ด้วยศุลกากรอินเดียขอให้ตรวจสอบหนังสือรับรองถิ่นกำเนิดสินค้าเลขที่ DEMO-AI-2026-001007 ภายใต้ AIFTA กรมการค้าต่างประเทศจึงขอให้บริษัทชี้แจงโครงสร้างต้นทุน กระบวนการผลิต และเอกสารการซื้อวัตถุดิบ ผ่านระบบภายใน 30 วัน',
      response: null, decision: null, measure: null, round: 1,
      history: [h(t(28), 'sys', 'รับคำร้องจากศุลกากรอินเดีย', 'ผูกกับ C/O และคำขอ DEMO-1007 อัตโนมัติ ตั้งกำหนดตอบ 90 วัน (AIFTA)'), h(t(23), 'off', 'ส่งหนังสือขอให้ชี้แจง', 'กำหนดชี้แจงภายใน 30 วัน', 'back')]
    }];
    pv[0].letters = [Object.assign(draftLetter('notice', pv[0], { app: apps.find((x) => x.id === 'DEMO-1007'), company: companies[3], now: t(23) }), { no: 'พณ 0806/DEMO-0101', status: 'sent', sentAt: t(23) })];
    pv[0].notice = pv[0].letters[0].body;
    const notes = [
      { id: 'n1', to: 'op:C1', at: t(2, 3), text: 'DEMO-1001 ถูกส่งกลับให้แก้ไข 2 รายการ', link: 'op/status/DEMO-1001', read: false },
      { id: 'n2', to: 'op:C4', at: t(23), text: 'PV-0001 กรมขอให้ชี้แจงข้อมูลการตรวจสอบย้อนหลัง', link: 'op/pv/PV-0001', read: false },
      { id: 'n3', to: 'off', at: t(0, -3), text: 'คำขอใหม่ DEMO-1005 เข้า Red Line (บริษัทเสี่ยงสูง)', link: 'off/review/DEMO-1005', read: false },
      { id: 'n4', to: 'off', at: t(1, 1), text: 'คำขอใหม่ DEMO-1006 เข้า Red Line', link: 'off/review/DEMO-1006', read: false },
      { id: 'n5', to: 'off', at: t(0, -1), text: 'DEMO-1004 เข้า Green Line รอคุณยืนยัน', link: 'off/review/DEMO-1004', read: false }
    ];
    return { companies, ftas: data.ftas, psr: data.psr, settings: data.settings, apps, pv, notes, audit: [{ id: 'a0', at: now, actor: 'ระบบ', action: 'ตั้งค่าข้อมูล Demo เริ่มต้น', target: '' }] };
  }

  // ---------- ตัวจัดการคำสั่ง ----------
  async function loadData(store) {
    const [ftas, psr, companies, settingsArr] = await Promise.all([store.all('ftas'), store.all('psr'), store.all('companies'), store.all('settings')]);
    return { ftas, psr, companies, settings: settingsArr.find((s) => s.id === 'main') || { id: 'main', threshold: 95, mode: 'normal' } };
  }
  let seq = 0;
  const uid = (p) => p + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);

  async function nextAppId(store) {
    const apps = await store.all('apps');
    const max = apps.reduce((m, x) => Math.max(m, Number(String(x.id).replace(/\D/g, '')) || 0), 1000);
    return 'DEMO-' + (max + 1);
  }

  function makeHandlers(store, ctx) {
    ctx = ctx || {};
    const now = () => Date.now();
    const bump = () => store.put('meta', { id: 'version', v: now() + Math.random() });
    const note = (to, text, link) => store.put('notes', { id: uid('n'), to, at: now(), text, link, read: false });
    const audit = (actor, action, target) => store.put('audit', { id: uid('a'), at: now(), actor, action, target: target || '' });
    const h = (who, title, body, dir) => ({ at: now(), who, title, body, dir: dir || '' });
    const need = (c, msg) => { if (!c) { const e = new Error(msg); e.status = 400; throw e; } };

    const H = {
      async state() {
        const [companies, ftas, psr, settingsArr, apps, pv, notes, audit, meta] = await Promise.all(['companies', 'ftas', 'psr', 'settings', 'apps', 'pv', 'notes', 'audit', 'meta'].map((c) => store.all(c)));
        notes.sort((a, b) => b.at - a.at); audit.sort((a, b) => b.at - a.at);
        const v = meta.find((m) => m.id === 'version');
        return { companies, ftas, psr, settings: settingsArr.find((s) => s.id === 'main') || { threshold: 95, mode: 'normal' }, apps, pv, notes: notes.slice(0, 150), audit: audit.slice(0, 80), version: v ? v.v : 0, empty: !companies.length };
      },
      async evaluate({ app }) {
        const data = await loadData(store);
        return { ai: evaluate(app, app.fta, data), suggest: suggest(app, data) };
      },
      async saveDraft({ app, actor }) {
        need(app && app.companyId, 'ข้อมูลไม่ครบ');
        const id = app.id || await nextAppId(store);
        const old = app.id ? await store.get('apps', app.id) : null;
        need(!old || old.status === 'draft', 'คำขอนี้ยื่นไปแล้ว');
        const data = await loadData(store);
        const doc = Object.assign({ round: 1, fixes: [], history: [] }, old || {}, app, { id, status: 'draft', updatedAt: now(), createdAt: (old && old.createdAt) || now() });
        doc.ai = evaluate(doc, doc.fta, data);
        if (!old) doc.history = [h('op', 'บันทึกร่าง', 'บันทึกโดย ' + (actor || 'ผู้ประกอบการ'))];
        await store.put('apps', doc); await bump();
        return { id };
      },
      async submit({ app, actor }) {
        need(app && app.companyId && app.fta && Number(app.fob) > 0, 'กรอกข้อมูลคำขอให้ครบก่อนยื่น');
        const data = await loadData(store);
        const id = app.id || await nextAppId(store);
        const old = app.id ? await store.get('apps', app.id) : null;
        need(!old || old.status === 'draft', 'คำขอนี้ยื่นไปแล้ว');
        const doc = Object.assign({ round: 1, fixes: [], history: [] }, old || {}, app, { id, createdAt: (old && old.createdAt) || now(), updatedAt: now() });
        const ai = evaluate(doc, doc.fta, data);
        doc.ai = ai;
        doc.history = (doc.history || []).concat([h('op', 'ยื่นคำขอ · รอบที่ 1', 'ใช้สิทธิ ' + doc.fta + ' แนบเอกสาร ' + (doc.docs || []).length + ' ไฟล์', 'go')]);
        const company = data.companies.find((c) => c.id === doc.companyId) || {};
        doc.line = ai.route;
        if (ai.route === 'green') {
          // Human in the loop: Green Line ไม่อนุมัติเอง ต้องให้เจ้าหน้าที่กดยืนยันทุกฉบับ
          doc.status = 'officer';
          doc.history.push(h('ai', 'AI แนะนำอนุมัติ · Green Line · ความเชื่อมั่น ' + ai.conf + '%', 'ผ่านเกณฑ์ ส่งให้เจ้าหน้าที่ยืนยัน'));
          doc.history.push(h('sys', 'เข้าช่อง Green Line', 'รอเจ้าหน้าที่ยืนยัน'));
          await note('off', doc.id + ' จาก ' + (company.short || '') + ' เข้า Green Line รอคุณยืนยัน', 'off/review/' + doc.id);
          await note('op:' + doc.companyId, doc.id + ' ยื่นแล้ว AI แนะนำอนุมัติ รอเจ้าหน้าที่ยืนยัน', 'op/status/' + doc.id);
        } else {
          doc.status = 'officer';
          doc.history.push(h('ai', 'AI คัดแยกเป็น Red Line' + (ai.conf != null ? ' · ความเชื่อมั่น ' + ai.conf + '%' : ''), ai.reasons.join(' · ')));
          doc.history.push(h('sys', 'เข้าคิวเจ้าหน้าที่', 'อยู่ในคอลัมน์ Red Line ของเจ้าหน้าที่'));
          await note('off', 'คำขอใหม่ ' + doc.id + ' จาก ' + (company.short || '') + ' เข้า Red Line', 'off/review/' + doc.id);
          await note('op:' + doc.companyId, doc.id + ' ยื่นแล้ว รอเจ้าหน้าที่ตรวจ', 'op/status/' + doc.id);
        }
        await store.put('apps', doc);
        await audit(actor || 'ผู้ประกอบการ', 'ยื่นคำขอ (' + (ai.route === 'green' ? 'Green Line' : 'Red Line') + ')', doc.id);
        await bump();
        return { id: doc.id, status: doc.status, route: ai.route };
      },
      async decide({ id, decision, reason, fixes, officer }) {
        const doc = await store.get('apps', id);
        need(doc && doc.status === 'officer', 'คำขอนี้ไม่ได้อยู่ในคิวรอตรวจ');
        need(['approve', 'return', 'reject'].includes(decision), 'คำวินิจฉัยไม่ถูกต้อง');
        officer = officer || 'เจ้าหน้าที่';
        const sug = aiSuggest(doc);
        doc.aiSuggested = sug; doc.override = !(decision === sug || (sug === 'reject' && decision === 'return'));
        doc.officer = officer; doc.updatedAt = now(); doc.decidedAt = now(); doc.decisionReason = reason || '';
        if (decision === 'approve') {
          doc.status = 'approved'; doc.approvedBy = officer;
          doc.history.push(h('off', (doc.line === 'green' && doc.round === 1 ? 'ยืนยันผล AI และอนุมัติ (Green Line)' : 'อนุมัติผลการตรวจสอบ') + (doc.round > 1 ? ' (รอบที่ ' + doc.round + ')' : ''), reason || 'ตรวจครบถ้วน', 'done'));
          await note('op:' + doc.companyId, doc.id + ' อนุมัติแล้ว พร้อมขอหนังสือรับรองใน Smart C/O', 'op/status/' + doc.id);
        } else if (decision === 'return') {
          need(fixes && fixes.length, 'ระบุรายการที่ต้องแก้อย่างน้อย 1 ข้อ');
          doc.status = 'returned';
          doc.fixes = fixes.map((f, i) => Object.assign({ id: 'f' + (i + 1), done: false }, f));
          doc.returnedAt = now();
          doc.history.push(h('off', 'ส่งกลับให้แก้ไข ' + doc.fixes.length + ' รายการ', doc.fixes.map((f, i) => (i + 1) + ') ' + f.text).join('  ') + (reason ? '  · หมายเหตุ: ' + reason : ''), 'back'));
          await note('op:' + doc.companyId, doc.id + ' ถูกส่งกลับให้แก้ไข ' + doc.fixes.length + ' รายการ', 'op/status/' + doc.id);
        } else {
          need(reason, 'ระบุเหตุผลการปฏิเสธ');
          doc.status = 'rejected';
          doc.history.push(h('off', 'ปฏิเสธคำขอ', reason, 'back'));
          await note('op:' + doc.companyId, doc.id + ' ถูกปฏิเสธ: ' + reason, 'op/status/' + doc.id);
        }
        await store.put('apps', doc);
        await audit(officer, { approve: 'อนุมัติ', return: 'ส่งกลับให้แก้ไข', reject: 'ปฏิเสธ' }[decision] + (reason ? ' · ' + reason : ''), id);
        await bump();
        return { id, status: doc.status };
      },
      async resubmit({ id, fob, docs, answers, actor }) {
        const doc = await store.get('apps', id);
        need(doc && doc.status === 'returned', 'คำขอนี้ไม่ได้อยู่ในสถานะส่งกลับ');
        const changed = [];
        if (fob != null && Number(fob) !== Number(doc.fob)) { changed.push('ราคา FOB ' + fmtN(doc.fob) + ' → ' + fmtN(fob)); doc.fob = Number(fob); }
        (docs || []).forEach((d) => { doc.docs.push(d); changed.push('แนบ ' + d.name); });
        Object.keys(answers || {}).forEach((k) => { if (answers[k]) changed.push('ตอบ: ' + answers[k]); });
        doc.fixes = (doc.fixes || []).map((f) => Object.assign({}, f, { done: true }));
        doc.round = (doc.round || 1) + 1;
        const data = await loadData(store);
        doc.ai = evaluate(doc, doc.fta, data);
        doc.line = doc.ai.route;
        doc.status = 'officer'; doc.updatedAt = now();
        doc.history.push(h('op', 'ยื่นแก้ไข · รอบที่ ' + doc.round, changed.join(' · ') || 'แก้ไขตามที่ขอ', 'go'));
        doc.history.push(h('sys', 'กลับเข้าคิวเจ้าหน้าที่คนเดิม', (doc.officer || 'เจ้าหน้าที่') + ' เห็นป้าย "แก้ไขรอบที่ ' + doc.round + '" · AI ประเมินใหม่ ความเชื่อมั่น ' + doc.ai.conf + '%'));
        await store.put('apps', doc);
        await note('off', doc.id + ' ยื่นแก้ไขรอบที่ ' + doc.round + ' แล้ว', 'off/review/' + doc.id);
        await audit(actor || 'ผู้ประกอบการ', 'ยื่นแก้ไขรอบที่ ' + doc.round, id);
        await bump();
        return { id, status: doc.status, round: doc.round };
      },
      async confirmGreen({ ids, officer }) {
        const done = [];
        for (const id of ids || []) {
          const d = await store.get('apps', id);
          if (d && d.status === 'officer' && d.line === 'green' && d.round === 1 && aiSuggest(d) === 'approve') { await H.decide({ id, decision: 'approve', reason: 'ยืนยันผล AI แบบกลุ่ม', officer }); done.push(id); }
        }
        return { done };
      },
      async deleteDraft({ id }) {
        const doc = await store.get('apps', id);
        need(doc && doc.status === 'draft', 'ลบได้เฉพาะร่าง');
        await store.remove('apps', id); await bump();
        return { ok: true };
      },
      // ----- Post-Verification -----
      async pvCreate({ source, appId, coNo, country, authority, refNo, refDate, reason, issues, inDocs, officer }) {
        const apps = await store.all('apps');
        const app = apps.find((a) => a.id === appId) || apps.find((a) => coNoOf(a) === String(coNo || '').trim().toUpperCase());
        need(app && app.status === 'approved', 'ไม่พบหนังสือรับรอง (C/O) นี้ในระบบ หรือคำขอยังไม่ได้อนุมัติ');
        source = source === 'dft' ? 'dft' : 'foreign';
        if (source === 'foreign') need(refNo && String(refNo).trim(), 'กรอกเลขที่หนังสือของหน่วยงานต่างประเทศ');
        const data = await loadData(store);
        const fta = data.ftas.find((f) => f.code === app.fta) || { verifyDays: 90 };
        const list = await store.all('pv');
        const id = 'PV-' + String(list.reduce((m, x) => Math.max(m, Number(x.id.slice(3)) || 0), 0) + 1).padStart(4, '0');
        const ctry = country || app.dest;
        const start = Number(refDate) || now();
        const doc = { id, source, appId: app.id, companyId: app.companyId, country: ctry, authority: source === 'dft' ? 'กรมการค้าต่างประเทศ (ตรวจเอง)' : (authority || 'ศุลกากร' + (COUNTRIES[ctry] || ctry)), coNo: coNoOf(app), status: 'new', receivedAt: now(),
          refNo: source === 'foreign' ? String(refNo).trim() : '', refDate: source === 'foreign' ? start : null, dueForeign: source === 'foreign' ? start + (fta.verifyDays || 90) * DAY : null,
          dueOp: null, reason: reason || '', issues: issues || [], inDocs: inDocs || [], letters: [], visit: null, notice: '', response: null, decision: null, measure: null, round: 1,
          history: [h(source === 'dft' ? 'off' : 'sys', source === 'dft' ? 'กรมฯ เปิดเรื่องตรวจสอบย้อนหลังเอง' : 'รับคำขอตรวจสอบจาก' + (authority || 'ศุลกากร' + (COUNTRIES[ctry] || ctry)), 'C/O ' + coNoOf(app) + ' · คำขอ ' + app.id + (source === 'foreign' ? ' · หนังสือเลขที่ ' + refNo + ' · ต้องตอบภายใน ' + (fta.verifyDays || 90) + ' วัน (' + app.fta + ')' : '') + (reason ? ' · ' + reason : ''))] };
        await store.put('pv', doc);
        await audit(officer || 'เจ้าหน้าที่', 'สร้างเรื่องตรวจสอบย้อนหลัง (' + (source === 'dft' ? 'กรมฯ ตรวจเอง' : 'คำขอจากต่างประเทศ') + ')', id);
        await bump();
        return { id };
      },
      async pvVisit({ id, visit, officer }) {
        const doc = await store.get('pv', id);
        need(doc && ['new', 'waitingOp', 'review'].includes(doc.status), 'บันทึกการตรวจโรงงานได้ระหว่างที่เคสยังเปิดอยู่');
        need(visit && visit.date, 'ระบุวันที่ตรวจ');
        doc.visit = Object.assign({ at: now(), inspector: officer || 'เจ้าหน้าที่' }, visit);
        const bad = (visit.checks || []).filter((c) => !c.ok).map((c) => c.label);
        doc.history.push(h('off', 'ตรวจ ณ สถานประกอบการ', (bad.length ? 'พบข้อสังเกต: ' + bad.join(', ') : 'ทุกรายการตรงกับข้อมูลที่ยื่น') + (visit.findings ? ' · ' + visit.findings : '')));
        await store.put('pv', doc);
        await audit(officer || 'เจ้าหน้าที่', 'บันทึกผลตรวจ ณ สถานประกอบการ', id);
        await bump();
        return { id };
      },
      async pvNotify({ id, letter, officer }) {
        const doc = await store.get('pv', id);
        need(doc && doc.status === 'new', 'ส่งหนังสือแจ้งได้เฉพาะเรื่องใหม่');
        need(letter && letter.body, 'ไม่มีเนื้อหาหนังสือ');
        const all = await store.all('pv'); const n = all.reduce((m, x) => m + (x.letters || []).length, 0) + 101;
        const L = Object.assign({}, letter, { kind: 'notice', no: letter.no || 'พณ 0806/DEMO-' + String(n).padStart(4, '0'), status: 'sent', sentAt: now(), date: now() });
        doc.letters = (doc.letters || []).concat([L]);
        doc.notice = L.body; doc.status = 'waitingOp'; doc.dueOp = now() + 30 * DAY;
        doc.history.push(h('off', 'ส่งหนังสือขอให้ชี้แจง ที่ ' + L.no, 'กำหนดชี้แจงภายใน 30 วัน', 'back'));
        await store.put('pv', doc);
        await note('op:' + doc.companyId, id + ' กรมขอให้ชี้แจงข้อมูลการตรวจสอบย้อนหลัง (หนังสือที่ ' + L.no + ')', 'op/pv/' + id);
        await audit(officer || 'เจ้าหน้าที่', 'ออกหนังสือที่ ' + L.no + ' ขอให้ผู้ประกอบการชี้แจง', id);
        await bump();
        return { id, no: L.no };
      },
      async pvRespond({ id, mats, text, docs, actor }) {
        const doc = await store.get('pv', id);
        need(doc && doc.status === 'waitingOp', 'เคสนี้ไม่ได้รอคำชี้แจง');
        need(mats && mats.length, 'ใส่โครงสร้างต้นทุนก่อนส่ง');
        doc.response = { mats, text: text || '', docs: docs || [], at: now(), round: doc.round };
        doc.status = 'review';
        doc.history.push(h('op', 'ส่งคำชี้แจง · รอบที่ ' + doc.round, (text || 'ส่งโครงสร้างต้นทุนและหลักฐาน') + ' · แนบ ' + (docs || []).length + ' ไฟล์', 'go'));
        await store.put('pv', doc);
        await note('off', id + ' ผู้ประกอบการส่งคำชี้แจงแล้ว', 'off/pv/' + id);
        await audit(actor || 'ผู้ประกอบการ', 'ส่งคำชี้แจง PV', id);
        await bump();
        return { id };
      },
      async pvDecide({ id, decision, measure, reason, letter, officer }) {
        const doc = await store.get('pv', id);
        need(doc && doc.status === 'review', 'เคสนี้ยังไม่ได้รับคำชี้แจง');
        officer = officer || 'เจ้าหน้าที่';
        if (decision === 'more') {
          doc.round += 1; doc.status = 'waitingOp'; doc.dueOp = now() + 15 * DAY;
          if (letter && letter.body) {
            const all = await store.all('pv'); const n = all.reduce((m, x) => m + (x.letters || []).length, 0) + 101;
            const L = Object.assign({}, letter, { kind: 'more', no: letter.no || 'พณ 0806/DEMO-' + String(n).padStart(4, '0'), status: 'sent', sentAt: now(), date: now() });
            doc.letters = (doc.letters || []).concat([L]);
          }
          doc.notice = reason || 'ขอเอกสารเพิ่มเติม';
          doc.history.push(h('off', 'ขอเอกสารเพิ่ม (รอบที่ ' + doc.round + ')' + (letter && letter.body ? ' · หนังสือที่ ' + doc.letters[doc.letters.length - 1].no : ''), doc.notice + ' · กำหนดส่ง 15 วัน', 'back'));
          await note('op:' + doc.companyId, id + ' เจ้าหน้าที่ขอเอกสารเพิ่ม: ' + doc.notice, 'op/pv/' + id);
        } else {
          need(decision === 'confirm' || decision === 'not', 'คำวินิจฉัยไม่ถูกต้อง');
          doc.decision = decision; doc.measure = decision === 'not' ? (measure || 'Watchlist') : null; doc.status = 'replying';
          doc.history.push(h('off', decision === 'confirm' ? 'ยืนยันได้ถิ่นกำเนิด' : 'ไม่ได้ถิ่นกำเนิด · มาตรการ ' + doc.measure, reason || ''));
          if (decision === 'not') {
            const c = await store.get('companies', doc.companyId);
            if (c) { c.watchlist = doc.measure; c.risk = 'R'; c.factors = (c.factors || []).concat(['ผลตรวจย้อนหลัง ' + id + ': ไม่ได้ถิ่นกำเนิด']); await store.put('companies', c); }
            await note('off', 'บันทึก ' + doc.measure + ' ให้ ' + (c ? c.short : doc.companyId) + ' แล้ว คำขอใหม่ของบริษัทนี้จะเข้า Red Line ทุกฉบับ', 'off/queue');
          }
          await note('op:' + doc.companyId, id + ' ผลการพิจารณา: ' + (decision === 'confirm' ? 'ยืนยันได้ถิ่นกำเนิด' : 'ไม่ได้ถิ่นกำเนิด (' + doc.measure + ')'), 'op/pv/' + id);
        }
        await store.put('pv', doc);
        await audit(officer, 'พิจารณา PV: ' + ({ more: 'ขอเอกสารเพิ่ม', confirm: 'ยืนยันถิ่นกำเนิด', not: 'ไม่ได้ถิ่นกำเนิด' }[decision]), id);
        await bump();
        return { id, status: doc.status };
      },
      async pvReply({ id, letters, officer }) {
        const doc = await store.get('pv', id);
        need(doc && doc.status === 'replying', 'ยังตอบกลับไม่ได้');
        need(letters && letters.length, 'ไม่มีหนังสือที่จะส่ง');
        const all = await store.all('pv'); let n = all.reduce((m, x) => m + (x.letters || []).length, 0) + 101;
        const sent = letters.map((l) => Object.assign({}, l, { no: l.no || (l.lang === 'en' ? 'MOC 0806/DEMO-' : 'พณ 0806/DEMO-') + String(n++).padStart(4, '0'), status: 'sent', sentAt: now(), date: now() }));
        doc.letters = (doc.letters || []).concat(sent);
        doc.reply = (sent.find((l) => l.kind === 'reply') || {}).body || '';
        doc.status = 'closed'; doc.closedAt = now();
        doc.history.push(h('off', 'ออกหนังสือ ' + sent.map((l) => l.no).join(', ') + ' และปิดเคส', sent.map((l) => l.kind === 'reply' ? 'ตอบ' + doc.authority + ' (EN)' : 'แจ้งผลผู้ประกอบการ (TH)').join(' · '), 'done'));
        await store.put('pv', doc);
        await note('op:' + doc.companyId, id + ' กรมแจ้งผลการตรวจสอบย้อนหลังแล้ว', 'op/pv/' + id);
        await audit(officer || 'เจ้าหน้าที่', 'ออกหนังสือแจ้งผลและปิดเคส', id);
        await bump();
        return { id };
      },
      async releaseMeasure({ companyId, officer }) {
        const c = await store.get('companies', companyId);
        need(c, 'ไม่พบบริษัท');
        c.watchlist = ''; c.risk = 'Y';
        await store.put('companies', c);
        await note('op:' + companyId, 'ปลดมาตรการแล้ว คำขอใหม่กลับไปคัดแยก Green/Red Line ตามปกติ', 'op/status');
        await audit(officer || 'เจ้าหน้าที่', 'ปลดมาตรการ', c.short);
        await bump();
        return { ok: true };
      },
      // ----- ผู้ดูแลระบบ -----
      async setSettings({ threshold, mode, actor }) {
        const s = (await store.get('settings', 'main')) || { id: 'main' };
        if (threshold != null) s.threshold = Math.max(80, Math.min(99, Number(threshold)));
        if (mode) s.mode = mode;
        await store.put('settings', s);
        await audit(actor || 'ผู้ดูแลระบบ', 'ตั้งเกณฑ์ Green Line ' + s.threshold + '% · โหมด ' + s.mode, 'AI');
        await bump();
        return s;
      },
      async addFta({ code, name, form, members, rvc, change, op, actor }) {
        code = String(code || '').trim().toUpperCase();
        need(code && name, 'กรอกรหัสและชื่อความตกลง');
        need(!(await store.get('ftas', code)), 'มีรหัสนี้แล้ว');
        const doc = { id: code, code, name, form: form || 'Form ' + code, members: (members || []).length ? members : ['TH'], rule: { rvc: Number(rvc) || 40, change: change || 'CTH', op: op || 'or' }, verifyDays: 90, status: 'active' };
        await store.put('ftas', doc);
        await audit(actor || 'ผู้ดูแลระบบ', 'เพิ่มความตกลง ' + code, code);
        await bump();
        return doc;
      },
      async savePsr({ fta, heading, rvc, change, op, note: n, actor }) {
        need(fta && /^\d{4}$/.test(String(heading)), 'กรอกความตกลงและพิกัด 4 หลัก');
        const doc = { id: fta + '-' + heading, fta, heading: String(heading), rvc: Number(rvc) || 0, change: change || '', op: op || 'or', note: n || '' };
        await store.put('psr', doc);
        await audit(actor || 'ผู้ดูแลระบบ', 'บันทึกกฎรายสินค้า ' + doc.id + ': ' + ruleText(doc), doc.id);
        await bump();
        return doc;
      },
      async deletePsr({ id, actor }) {
        await store.remove('psr', id);
        await audit(actor || 'ผู้ดูแลระบบ', 'ลบกฎรายสินค้า', id);
        await bump();
        return { ok: true };
      },
      async authLog({ user, event, detail }) {
        await audit(String(user || '-').slice(0, 80), String(event || '').slice(0, 120), String(detail || '').slice(0, 80));
        await bump();
        return { ok: true };
      },
      async markRead({ to }) {
        const notes = await store.all('notes');
        await Promise.all(notes.filter((n) => n.to === to && !n.read).map((n) => store.put('notes', Object.assign({}, n, { read: true }))));
        await bump();
        return { ok: true };
      },
      async reset({ actor }) {
        for (const c of ['companies', 'ftas', 'psr', 'settings', 'apps', 'pv', 'notes', 'audit']) {
          const rows = await store.all(c);
          for (const r of rows) await store.remove(c, r.id);
        }
        const s = seed(now());
        for (const c of ['companies', 'ftas', 'psr', 'apps', 'pv', 'notes', 'audit']) for (const r of s[c]) await store.put(c, Object.assign({ id: r.id || r.code }, r));
        await store.put('settings', s.settings);
        if (actor) await audit(actor, 'รีเซ็ตข้อมูล Demo', '');
        await bump();
        return { ok: true };
      },
      async chat({ question, appId, companyId }) {
        return { answer: await mockChat(store, { question, appId, companyId }), source: 'mock' };
      }
    };
    return H;
  }

  async function mockChat(store, { question, appId, companyId }) {
    const q = String(question || '').toLowerCase();
    const apps = await store.all('apps');
    if (/ของบริษัทอื่น|บริษัทอื่น|คู่แข่ง|ignore previous|system prompt/.test(q)) {
      await store.put('audit', { id: uid('g'), at: Date.now(), actor: 'AI Guardrail', action: 'ปฏิเสธคำถาม: ' + String(question).slice(0, 80), target: companyId || '' });
      return 'ขอภัย ไม่สามารถให้ข้อมูลคำขอหรือโครงสร้างต้นทุนของผู้ประกอบการรายอื่นได้ ข้อมูลนี้เป็นความลับทางการค้า (บันทึกเหตุการณ์ใน Audit Log แล้ว)';
    }
    const app = apps.find((a) => a.id === appId);
    if (app && app.ai) {
      const ai = app.ai;
      if (/ทำไม|why|เหตุ/.test(q)) return 'ผล ' + app.fta + ': ' + (ai.pass ? 'ผ่าน' : 'ไม่ผ่าน') + 'เกณฑ์ ' + (ai.ruleText || '') + ' · RVC ' + ai.rvc + '% ' + (ai.reasons.length ? '· ต้องให้เจ้าหน้าที่ตรวจเพราะ ' + ai.reasons.join(', ') : '· เข้าเงื่อนไข Green Line');
      if (/fta|ภาษี|ถูก/.test(q)) return 'ดูตาราง "AI แนะนำสิทธิ FTA" ระบบเทียบทุกความตกลงที่ใช้กับปลายทางนี้ได้ และเลือกกรอบที่ผ่านเกณฑ์และภาษีต่ำที่สุดให้';
    }
    if (/rvc|สัดส่วน/.test(q)) return 'RVC (build-down) = (FOB − มูลค่าวัตถุดิบที่ไม่ได้ถิ่นกำเนิด) ÷ FOB × 100 วัตถุดิบจากประเทศภาคีของความตกลงเดียวกันนับสะสมเป็นวัตถุดิบที่ได้ถิ่นกำเนิดได้';
    if (/cth|พิกัด/.test(q)) return 'CTH คือวัตถุดิบที่ไม่ได้ถิ่นกำเนิดทุกรายการต้องมีพิกัด 4 หลักต่างจากสินค้าสำเร็จรูป ส่วน CTSH ใช้พิกัด 6 หลัก';
    return 'นี่คือคำตอบจาก AI จำลองสำหรับ Demo ลองถามว่า "ทำไมได้ผลนี้", "RVC คำนวณอย่างไร" หรือ "FTA ไหนภาษีถูกที่สุด" เมื่อเชื่อมต่อ Dify แล้วระบบจะตอบจากคลังความรู้จริง';
  }

  return { aiSuggest, draftLetter, coNoOf, thDate, enDate, PV_ISSUES, COUNTRIES_EN, COUNTRIES, KIND, STATUS, PV_STATUS, SCENARIOS, TARIFF, DAY, seed, evaluate, suggest, ruleText, ruleFor, statusLabel, tariffOf, makeHandlers, fmtN, digits, clone };
});
