/**
 * site-api.gs  ·  API ของเว็บสมาชิก THAI-AUSTRIAN CLUB (Google Apps Script)
 *
 * เก็บข้อมูลใน Google Sheet 3 แท็บ: "สมาชิก", "ใบสมัคร", "ตั้งค่า"
 *
 * ติดตั้ง (ทำครั้งเดียว)
 *  1. เปิด Google Sheet ที่จะใช้เป็นทะเบียน > ส่วนขยาย > Apps Script แล้ววางไฟล์นี้ทั้งหมด
 *  2. ไอคอนเฟือง (Project Settings) > ติ๊ก "Show appsscript.json" แล้วตั้ง "timeZone": "Asia/Bangkok"
 *  3. Project Settings > Script properties > Add: ชื่อ ADMIN_PASSWORD ค่า = รหัสผ่านเจ้าหน้าที่ (ยาว 10 ตัวขึ้นไป)
 *  4. เลือกฟังก์ชัน setup แล้วกด Run (อนุญาตสิทธิ์ครั้งแรก) จะสร้างแท็บและหัวคอลัมน์ให้ ไม่ทับข้อมูลเดิม
 *  5. Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone
 *  6. คัดลอกลิงก์ /exec ไปใส่ที่ API_URL ในบล็อก CONFIG ของ index.html
 *  แก้โค้ดนี้ภายหลังต้อง Deploy > Manage deployments > Edit > New version ลิงก์เดิมจึงใช้โค้ดใหม่
 *
 * ความเป็นส่วนตัว
 *  - รายชื่อสาธารณะส่งเฉพาะคนที่คอลัมน์ "แสดงสาธารณะ" = ใช่
 *  - LINE อีเมล และหมายเหตุ ไม่ถูกส่งออกทางหน้าสาธารณะเลย เห็นได้เฉพาะหลังเข้าสู่ระบบผู้ดูแล
 *  - ตรวจบัตร (lookup) ต้องพิมพ์สัญญาณเรียกขานหรือเลขสมาชิกให้ตรงตัว ได้ข้อมูลเท่าที่อยู่บนบัตร
 */

var SHEETS = { members: 'สมาชิก', apps: 'ใบสมัคร', cfg: 'ตั้งค่า' };
var CLASSES = ['B', 'I', 'A', 'N'];
var CLASS_TH = { 'ขั้นต้น': 'B', 'ขั้นกลาง': 'I', 'ขั้นสูง': 'A', 'ยังไม่มีใบอนุญาต': 'N' };
var PENDING = 'รอตรวจ', APPROVED = 'อนุมัติ', REJECTED = 'ปฏิเสธ';
var TOKEN_TTL = 21600;           // 6 ชั่วโมง (สูงสุดของ CacheService)
var MAX_FAILS = 8;               // ใส่รหัสผิดได้กี่ครั้งต่อ 15 นาที
var APPLY_PER_HOUR = 60;         // ใบสมัครสูงสุดต่อชั่วโมง กันสแปม
var DEFAULT_YEARS = 5;

/* [key, หัวคอลัมน์ที่ setup สร้าง, ชื่ออื่นที่ยอมรับ] */
var MEMBER_FIELDS = [
  ['no', 'เลขสมาชิก', ['เลขที่สมาชิก', 'no', 'member no']],
  ['name', 'ชื่อ-นามสกุล', ['ชื่อนามสกุล', 'ชื่อ', 'name']],
  ['nameEn', 'ชื่ออังกฤษ', ['ชื่อ-นามสกุล (อังกฤษ)', 'name en', 'english name']],
  ['nick', 'ชื่อเล่น', ['nickname', 'nick']],
  ['callsign', 'สัญญาณเรียกขาน', ['เครื่องหมายเรียกขาน', 'call sign', 'callsign']],
  ['cls', 'ชั้น', ['ชั้นใบอนุญาต', 'class', 'cls']],
  ['type', 'ประเภท', ['ประเภทสมาชิก', 'type']],
  ['issued', 'วันออกบัตร', ['วันที่ออกบัตร', 'issued']],
  ['expires', 'วันหมดอายุ', ['หมดอายุ', 'expires', 'expiry']],
  ['showPublic', 'แสดงสาธารณะ', ['แสดงในรายชื่อ', 'show public', 'public']],
  ['line', 'LINE', ['line id', 'ไลน์']],
  ['email', 'อีเมล', ['email', 'e-mail']],
  ['note', 'หมายเหตุ', ['note']]
];
var APP_FIELDS = [
  ['ref', 'เลขอ้างอิง', ['ref']],
  ['time', 'เวลาสมัคร', ['เวลา', 'time']],
  ['reqType', 'ประเภทคำขอ', ['คำขอ', 'request type']],
  ['cls', 'ชั้น', ['ชั้นใบอนุญาต', 'class']],
  ['name', 'ชื่อ-นามสกุล', ['ชื่อ', 'name']],
  ['nameEn', 'ชื่ออังกฤษ', ['name en']],
  ['nick', 'ชื่อเล่น', ['nick']],
  ['callsign', 'สัญญาณเรียกขาน', ['เครื่องหมายเรียกขาน', 'callsign']],
  ['line', 'LINE', ['line id']],
  ['email', 'อีเมล', ['email']],
  ['note', 'หมายเหตุ', ['note']],
  ['showPublic', 'แสดงสาธารณะ', ['public']],
  ['status', 'สถานะ', ['status']],
  ['memberNo', 'เลขสมาชิกที่ออกให้', ['เลขสมาชิก', 'member no']],
  ['handledAt', 'เวลาตรวจ', ['handled']]
];

/* ====================== ทางเข้า ====================== */

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    switch (p.action) {
      case 'members': return out_({ ok: true, members: publicMembers_() });
      case 'stats':   return out_({ ok: true, stats: stats_() });
      case 'lookup':  return out_({ ok: true, member: lookup_(p.q) });
      case 'config':  return out_({ ok: true, config: readConfig_() });
      default:        return out_({ ok: true, service: 'site-api', actions: ['members', 'stats', 'lookup', 'config'] });
    }
  } catch (err) { return fail_out_(err); }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > 120000) throw userErr_('ข้อมูลใหญ่เกินไป');
    var b = JSON.parse(raw || '{}');
    switch (b.action) {
      case 'apply': return out_(apply_(b));
      case 'login': return out_(login_(b.password));
    }
    requireAdmin_(b.token);
    switch (b.action) {
      case 'logout':       return out_(logout_(b.token));
      case 'apps':         return out_({ ok: true, apps: adminApps_(b.status) });
      case 'approve':      return out_(approve_(b));
      case 'reject':       return out_(reject_(b));
      case 'members':      return out_({ ok: true, members: adminMembers_() });
      case 'memberSave':   return out_(memberSave_(b.member, b.orig));
      case 'memberDelete': return out_(memberDelete_(b.no));
      case 'configSave':   return out_(configSave_(b.config));
      default: throw userErr_('ไม่รู้จักคำสั่ง');
    }
  } catch (err) { return fail_out_(err); }
}

/* ====================== ผู้ใช้ทั่วไป ====================== */

function publicMembers_() {
  return table_(SHEETS.members, MEMBER_FIELDS, ['name', 'callsign', 'cls', 'expires']).rows
    .filter(function (r) { return truthy_(r.showPublic); })
    .map(memberPublic_);
}

function stats_() {
  var today = todayIso_(), total = 0, active = 0, soon = 0;
  table_(SHEETS.members, MEMBER_FIELDS, ['name', 'expires']).rows.forEach(function (r) {
    total++;
    var d = daysBetween_(today, iso_(r.expires));
    if (d === null || d >= 0) active++;
    if (d !== null && d >= 0 && d <= 90) soon++;
  });
  return { total: total, active: active, soon: soon };
}

function lookup_(q) {
  var k = key_(q);
  if (!k) return null;
  var rows = table_(SHEETS.members, MEMBER_FIELDS, ['name', 'callsign', 'no', 'cls', 'expires']).rows;
  for (var i = 0; i < rows.length; i++) {
    if (key_(rows[i].callsign) === k || key_(rows[i].no) === k) return memberPublic_(rows[i]);
  }
  return null;
}

function apply_(b) {
  var d = {
    reqType: b.type === 'ต่ออายุ' ? 'ต่ออายุ' : 'สมัครใหม่',
    cls: cls_(b.cls),
    name: clip_(b.name, 120),
    nameEn: clip_(b.nameEn, 120),
    nick: clip_(b.nick, 60),
    callsign: key_(b.callsign),
    line: clip_(b.line, 80),
    email: clip_(b.email, 120),
    note: clip_(b.note, 500),
    showPublic: b.showPublic === true ? 'ใช่' : 'ไม่'
  };
  if (!d.name) throw userErr_('กรอกชื่อ-นามสกุล');
  if (!d.line && !d.email) throw userErr_('กรอก LINE ID หรืออีเมลอย่างน้อยหนึ่งช่องทาง');
  if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) throw userErr_('อีเมลไม่ถูกรูปแบบ');
  if (d.callsign && !/^[A-Z0-9]{4,8}$/.test(d.callsign)) throw userErr_('สัญญาณเรียกขานต้องเป็นตัวอักษรและตัวเลข 4 ถึง 8 ตัว');
  if (b.consent !== true) throw userErr_('ต้องยินยอมให้เก็บและใช้ข้อมูล');

  var cache = CacheService.getScriptCache();
  var hk = 'apply_' + Utilities.formatDate(new Date(), tz_(), 'yyyyMMddHH');
  var n = parseInt(cache.get(hk) || '0', 10);
  if (n >= APPLY_PER_HOUR) throw userErr_('มีผู้ส่งใบสมัครมากผิดปกติ รออีกสักครู่แล้วลองใหม่');
  cache.put(hk, String(n + 1), 3600);

  return withLock_(function () {
    var t = table_(SHEETS.apps, APP_FIELDS, ['ref', 'name', 'status']);
    var ref = 'A' + Utilities.formatDate(new Date(), tz_(), 'yyMMdd') + '-' + ('000' + (t.rows.length + 1)).slice(-4);
    d.ref = ref;
    d.time = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd'T'HH:mm:ss");
    d.status = PENDING;
    writeRow_(t, t.sh.getLastRow() + 1, d);
    return { ok: true, ref: ref };
  });
}

/* ====================== ผู้ดูแล ====================== */

function login_(password) {
  var cache = CacheService.getScriptCache();
  var fails = parseInt(cache.get('fails') || '0', 10);
  if (fails >= MAX_FAILS) throw userErr_('ใส่รหัสผิดหลายครั้ง รอ 15 นาทีแล้วลองใหม่');
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!real) throw userErr_('ยังไม่ได้ตั้ง ADMIN_PASSWORD ใน Script properties');
  if (!safeEq_(String(password || ''), real)) {
    cache.put('fails', String(fails + 1), 900);
    throw userErr_('รหัสผ่านไม่ถูกต้อง');
  }
  cache.remove('fails');
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  cache.put('tok_' + token, '1', TOKEN_TTL);
  return { ok: true, token: token, ttlHours: TOKEN_TTL / 3600 };
}

function requireAdmin_(token) {
  if (!token || !CacheService.getScriptCache().get('tok_' + token)) {
    var e = userErr_('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    e.code = 'auth';
    throw e;
  }
}

function logout_(token) {
  CacheService.getScriptCache().remove('tok_' + token);
  return { ok: true };
}

function adminApps_(status) {
  var rows = table_(SHEETS.apps, APP_FIELDS, ['ref', 'name', 'status']).rows;
  var want = status === 'all' ? null : (status || PENDING);
  return rows
    .filter(function (r) { return !want || String(r.status) === want; })
    .map(function (r) {
      return {
        ref: str_(r.ref), time: str_(r.time), reqType: str_(r.reqType), cls: cls_(r.cls),
        name: str_(r.name), nameEn: str_(r.nameEn), nick: str_(r.nick), callsign: key_(r.callsign),
        line: str_(r.line), email: str_(r.email), note: str_(r.note), showPublic: truthy_(r.showPublic),
        status: str_(r.status), memberNo: str_(r.memberNo), handledAt: str_(r.handledAt)
      };
    })
    .reverse();
}

function approve_(b) {
  return withLock_(function () {
    var at = table_(SHEETS.apps, APP_FIELDS, ['ref', 'name', 'status']);
    var app = null;
    at.rows.forEach(function (r) { if (str_(r.ref) === str_(b.ref)) app = r; });
    if (!app) throw userErr_('ไม่พบใบสมัครเลขอ้างอิงนี้');
    if (str_(app.status) !== PENDING) throw userErr_('ใบสมัครนี้ตรวจไปแล้ว');
    var years = Math.min(10, Math.max(1, parseInt(b.years, 10) || DEFAULT_YEARS));
    var today = todayIso_();
    var mt = table_(SHEETS.members, MEMBER_FIELDS, ['no', 'name', 'callsign', 'cls', 'issued', 'expires']);
    var call = key_(app.callsign), result;

    if (str_(app.reqType) === 'ต่ออายุ' && b.mode !== 'new') {
      var old = null;
      mt.rows.forEach(function (r) {
        if (call && key_(r.callsign) === call) old = r;
        else if (!call && !old && str_(r.name) === str_(app.name)) old = r;
      });
      if (!old) throw userErr_('ไม่พบสมาชิกเดิมของคำขอต่ออายุนี้ ถ้าเป็นสมาชิกใหม่ให้เลือก "อนุมัติเป็นสมาชิกใหม่"');
      var oldExp = iso_(old.expires);
      var base = (oldExp && oldExp > today) ? oldExp : today;
      old.issued = today;
      old.expires = addYears_(base, years);
      old.cls = cls_(app.cls);
      if (str_(app.line)) old.line = str_(app.line);
      if (str_(app.email)) old.email = str_(app.email);
      writeRow_(mt, old._row, old);
      result = { ok: true, memberNo: str_(old.no), expires: old.expires, renewed: true };
    } else {
      if (call) mt.rows.forEach(function (r) {
        if (key_(r.callsign) === call) throw userErr_('สัญญาณเรียกขาน ' + call + ' มีในทะเบียนแล้ว ถ้าเป็นการต่ออายุให้ใช้ปุ่ม "อนุมัติต่ออายุ"');
      });
      var m = {
        name: str_(app.name), nameEn: str_(app.nameEn), nick: str_(app.nick), callsign: call,
        cls: cls_(app.cls), type: '', issued: today, expires: addYears_(today, years),
        showPublic: truthy_(app.showPublic) ? 'ใช่' : 'ไม่', line: str_(app.line), email: str_(app.email), note: str_(app.note)
      };
      m.no = makeNo_(m.cls, today, m.nameEn, mt.rows);
      writeRow_(mt, mt.sh.getLastRow() + 1, m);
      result = { ok: true, memberNo: m.no, expires: m.expires, renewed: false };
    }
    app.status = APPROVED;
    app.memberNo = result.memberNo;
    app.handledAt = nowIso_();
    writeRow_(at, app._row, app);
    return result;
  });
}

function reject_(b) {
  return withLock_(function () {
    var at = table_(SHEETS.apps, APP_FIELDS, ['ref', 'name', 'status']);
    var app = null;
    at.rows.forEach(function (r) { if (str_(r.ref) === str_(b.ref)) app = r; });
    if (!app) throw userErr_('ไม่พบใบสมัครเลขอ้างอิงนี้');
    if (str_(app.status) !== PENDING) throw userErr_('ใบสมัครนี้ตรวจไปแล้ว');
    app.status = REJECTED;
    app.handledAt = nowIso_();
    var why = clip_(b.reason, 200);
    if (why) app.note = (str_(app.note) ? str_(app.note) + ' | ' : '') + 'เหตุผลที่ปฏิเสธ: ' + why;
    writeRow_(at, app._row, app);
    return { ok: true };
  });
}

function adminMembers_() {
  return table_(SHEETS.members, MEMBER_FIELDS, ['name', 'callsign', 'cls', 'expires']).rows.map(function (r) {
    var o = memberPublic_(r);
    o.showPublic = truthy_(r.showPublic);
    o.line = str_(r.line); o.email = str_(r.email); o.note = str_(r.note);
    return o;
  });
}

function memberSave_(m, orig) {
  m = m || {};
  var d = {
    name: clip_(m.name, 120), nameEn: clip_(m.nameEn, 120), nick: clip_(m.nick, 60),
    callsign: key_(m.callsign), cls: cls_(m.cls), type: clip_(m.type, 60),
    issued: iso_(m.issued), expires: iso_(m.expires),
    showPublic: m.showPublic === true || m.showPublic === 'ใช่' ? 'ใช่' : 'ไม่',
    line: clip_(m.line, 80), email: clip_(m.email, 120), note: clip_(m.note, 500)
  };
  if (!d.name) throw userErr_('กรอกชื่อ-นามสกุล');
  if (!d.issued || !d.expires) throw userErr_('ใส่วันออกบัตรและวันหมดอายุเป็นรูปแบบ ปปปป-ดด-วว เช่น 2026-12-21');
  if (d.expires < d.issued) throw userErr_('วันหมดอายุต้องไม่ก่อนวันออกบัตร');
  if (d.callsign && !/^[A-Z0-9]{4,8}$/.test(d.callsign)) throw userErr_('สัญญาณเรียกขานต้องเป็นตัวอักษรและตัวเลข 4 ถึง 8 ตัว');
  return withLock_(function () {
    var mt = table_(SHEETS.members, MEMBER_FIELDS, ['no', 'name', 'callsign', 'cls', 'issued', 'expires']);
    var target = null;
    if (orig) mt.rows.forEach(function (r) { if (str_(r.no) === str_(orig)) target = r; });
    if (orig && !target) throw userErr_('ไม่พบสมาชิกเลขนี้ อาจถูกลบหรือแก้ไปแล้ว ลองโหลดรายการใหม่');
    if (d.callsign) mt.rows.forEach(function (r) {
      if (key_(r.callsign) === d.callsign && (!target || r._row !== target._row)) throw userErr_('สัญญาณเรียกขาน ' + d.callsign + ' มีสมาชิกคนอื่นใช้อยู่แล้ว');
    });
    if (target) {
      Object.keys(d).forEach(function (k) { target[k] = d[k]; });
      writeRow_(mt, target._row, target);
      return { ok: true, no: str_(target.no) };
    }
    d.no = makeNo_(d.cls, d.issued, d.nameEn, mt.rows);
    writeRow_(mt, mt.sh.getLastRow() + 1, d);
    return { ok: true, no: d.no };
  });
}

function memberDelete_(no) {
  return withLock_(function () {
    var mt = table_(SHEETS.members, MEMBER_FIELDS, ['no', 'name']);
    var target = null;
    mt.rows.forEach(function (r) { if (str_(r.no) === str_(no)) target = r; });
    if (!target) throw userErr_('ไม่พบสมาชิกเลขนี้');
    mt.sh.deleteRow(target._row);
    return { ok: true };
  });
}

/* ====================== เนื้อหาเว็บ (แท็บ "ตั้งค่า") ====================== */

function readConfig_() {
  var sh = ss_().getSheetByName(SHEETS.cfg);
  if (!sh || sh.getLastRow() < 1) return {};
  var vals = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]) === 'config') {
      try { return cleanConfig_(JSON.parse(String(vals[i][1] || '{}'))); } catch (e) { return {}; }
    }
  }
  return {};
}

function configSave_(c) {
  var clean = cleanConfig_(c || {});
  var json = JSON.stringify(clean);
  if (json.length > 45000) throw userErr_('เนื้อหายาวเกินไป ตัดข้อความลงบ้าง');
  return withLock_(function () {
    var sh = ss_().getSheetByName(SHEETS.cfg);
    if (!sh) throw userErr_('ไม่พบแท็บ "ตั้งค่า" รัน setup ก่อน');
    var vals = sh.getLastRow() ? sh.getRange(1, 1, sh.getLastRow(), 2).getValues() : [];
    var row = 0;
    for (var i = 0; i < vals.length; i++) if (String(vals[i][0]) === 'config') row = i + 1;
    if (!row) row = sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, 2).setNumberFormat('@').setValues([['config', json]]);
    return { ok: true, config: clean };
  });
}

function cleanConfig_(c) {
  var o = {};
  function s(k, n) { if (typeof c[k] === 'string') o[k] = clip_(c[k], n); }
  function list(v, max) { return Array.isArray(v) ? v.slice(0, max) : []; }
  s('callsign', 12); if (o.callsign !== undefined) o.callsign = key_(o.callsign);
  s('kicker', 120); s('motto', 300); s('address', 300); s('email', 120); s('line', 80);
  s('orgName', 80); s('orgNameTh', 160);
  if (c.orgType === 'สมาคม' || c.orgType === 'ชมรม' || c.orgType === 'กลุ่ม') o.orgType = c.orgType;
  if (c.classes && typeof c.classes === 'object') {
    o.classes = {};
    ['B', 'I', 'A', 'N'].forEach(function (k) { var v = clip_(c.classes[k], 40); if (v) o.classes[k] = v; });
  }
  if (Array.isArray(c.steps)) o.steps = list(c.steps, 8).map(function (x) {
    x = x || {};
    return { t: clip_(x.t, 100), d: clip_(x.d, 300) };
  }).filter(function (x) { return x.t; });
  s('facebook', 200); s('hours', 300); s('feeNote', 500); s('committeeNote', 300);
  if (Array.isArray(c.about)) o.about = list(c.about, 6).map(function (x) { return clip_(x, 1200); }).filter(Boolean);
  if (Array.isArray(c.docs)) o.docs = list(c.docs, 12).map(function (x) { return clip_(x, 200); }).filter(Boolean);
  if (Array.isArray(c.committee)) o.committee = list(c.committee, 30).map(function (x) {
    x = x || {};
    return { role: clip_(x.role, 80), name: clip_(x.name, 120), call: key_(x.call).slice(0, 12) };
  }).filter(function (x) { return x.role || x.name; });
  if (Array.isArray(c.phones)) o.phones = list(c.phones, 8).map(function (x) {
    x = x || {};
    return { name: clip_(x.name, 80), call: key_(x.call).slice(0, 12), tel: clip_(String(x.tel || '').replace(/[^0-9+\-\s()]/g, ''), 30) };
  }).filter(function (x) { return x.tel; });
  if (Array.isArray(c.fees)) o.fees = list(c.fees, 10).map(function (x) {
    x = x || {};
    var a = typeof x.amount === 'number' && isFinite(x.amount) ? x.amount : clip_(x.amount, 40);
    return { label: clip_(x.label, 120), amount: a };
  }).filter(function (x) { return x.label; });
  return o;
}

/* ====================== ตัวช่วย ====================== */

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function tz_() { return Session.getScriptTimeZone() || 'Asia/Bangkok'; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function userErr_(m) { var e = new Error(m); e.user = true; return e; }
function fail_out_(err) {
  if (!err.user) Logger.log('ERROR ' + (err && err.stack || err));
  return out_({ ok: false, error: err.user ? err.message : 'ระบบขัดข้อง ลองใหม่อีกครั้ง', code: err.code || undefined });
}
function withLock_(fn) {
  var l = LockService.getScriptLock();
  l.waitLock(20000);
  try { return fn(); } finally { l.releaseLock(); }
}
function str_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function clip_(v, n) { return str_(v).slice(0, n); }
function key_(s) { return String(s === null || s === undefined ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function norm_(s) { return String(s === null || s === undefined ? '' : s).toLowerCase().replace(/[\s\-_().]/g, ''); }
function truthy_(v) { return v === true || ['ใช่', 'true', 'yes', 'y', '1'].indexOf(str_(v).toLowerCase()) >= 0; }
function cls_(v) {
  var s = str_(v);
  if (CLASS_TH[s]) return CLASS_TH[s];
  s = s.toUpperCase();
  return CLASSES.indexOf(s) >= 0 ? s : 'N';
}
function safeEq_(a, b) {
  var n = Math.max(a.length, b.length), diff = a.length ^ b.length;
  for (var i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function nowIso_() { return Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd'T'HH:mm:ss"); }
function todayIso_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function iso_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  var s = String(v).trim(), m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return fmtYmd_(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) return fmtYmd_(+m[3] > 2400 ? +m[3] - 543 : +m[3], +m[2], +m[1]);
  return '';
}
function fmtYmd_(y, mo, d) {
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
}
function daysBetween_(fromIso, toIso) {
  if (!fromIso || !toIso) return null;
  var a = fromIso.split('-'), b = toIso.split('-');
  return Math.round((Date.UTC(+b[0], +b[1] - 1, +b[2]) - Date.UTC(+a[0], +a[1] - 1, +a[2])) / 86400000);
}
function addYears_(isoDate, years) {
  var p = isoDate.split('-'), y = +p[0] + years, mo = +p[1], d = +p[2];
  var last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return fmtYmd_(y, mo, Math.min(d, last));
}
function makeNo_(cls, issuedIso, nameEn, rows) {
  var p = issuedIso.split('-');
  var base = (cls || 'N') + p[2] + '-' + p[1] + p[0].slice(2) + str_(nameEn).charAt(0).toUpperCase();
  var used = {};
  rows.forEach(function (r) { used[str_(r.no)] = true; });
  var no = base, i = 2;
  while (used[no]) no = base + '-' + (i++);
  return no;
}
function memberPublic_(r) {
  return {
    no: str_(r.no), name: str_(r.name), nameEn: str_(r.nameEn), nick: str_(r.nick),
    callsign: str_(r.callsign).toUpperCase(), cls: cls_(r.cls), type: str_(r.type),
    issued: iso_(r.issued), expires: iso_(r.expires)
  };
}

/* อ่านแท็บเป็นรายการ โดยจับคู่หัวคอลัมน์จากชื่อหลักหรือชื่ออื่นที่ยอมรับ */
function table_(sheetName, fields, required) {
  var sh = ss_().getSheetByName(sheetName);
  if (!sh) throw userErr_('ไม่พบแท็บ "' + sheetName + '" ในชีต ให้รัน setup ก่อน');
  var lastCol = Math.max(sh.getLastColumn(), 1), lastRow = sh.getLastRow();
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(norm_);
  var col = {};
  fields.forEach(function (f) {
    var names = [f[1]].concat(f[2]).map(norm_);
    for (var i = 0; i < head.length; i++) if (names.indexOf(head[i]) >= 0) { col[f[0]] = i; return; }
  });
  required.forEach(function (k) {
    if (col[k] === undefined) {
      var title = fields.filter(function (f) { return f[0] === k; })[0][1];
      throw userErr_('แท็บ "' + sheetName + '" ไม่มีคอลัมน์ "' + title + '" ตรวจหัวคอลัมน์แถวที่ 1');
    }
  });
  var rows = [];
  if (lastRow > 1) {
    sh.getRange(2, 1, lastRow - 1, lastCol).getValues().forEach(function (v, i) {
      var o = { _row: i + 2 }, any = false;
      Object.keys(col).forEach(function (k) { o[k] = v[col[k]]; if (str_(v[col[k]]) !== '') any = true; });
      if (any) rows.push(o);
    });
  }
  return { sh: sh, col: col, lastCol: lastCol, rows: rows };
}

/* เขียนทั้งแถว ตั้งรูปแบบเซลล์เป็นข้อความ (@) ก่อน จึงไม่ถูกตีเป็นสูตรหรือแปลงเป็นวันที่ คอลัมน์ที่ไม่รู้จักคงค่าเดิม */
function writeRow_(t, rowNum, obj) {
  var exists = rowNum <= t.sh.getLastRow();
  var arr = exists ? t.sh.getRange(rowNum, 1, 1, t.lastCol).getValues()[0] : new Array(t.lastCol).fill('');
  Object.keys(t.col).forEach(function (k) {
    if (obj[k] !== undefined) arr[t.col[k]] = obj[k];
  });
  var rg = t.sh.getRange(rowNum, 1, 1, t.lastCol);
  rg.setNumberFormat('@');
  rg.setValues([arr.map(function (v) { return v === null || v === undefined ? '' : (typeof v === 'object' ? iso_(v) : String(v)); })]);
}
/* ====================== ติดตั้ง ====================== */

/** รันครั้งเดียวจากเมนู Run: สร้างแท็บที่ขาด และเติมหัวคอลัมน์ที่ขาดไว้ท้ายแท็บ ไม่ลบหรือทับข้อมูลเดิม */
function setup() {
  var ss = ss_();
  ensureSheet_(ss, SHEETS.members, MEMBER_FIELDS);
  ensureSheet_(ss, SHEETS.apps, APP_FIELDS);
  var cfg = ss.getSheetByName(SHEETS.cfg) || ss.insertSheet(SHEETS.cfg);
  if (cfg.getLastRow() === 0) {
    cfg.getRange(1, 1, 1, 2).setNumberFormat('@').setValues([['config', '{}']]);
    cfg.getRange(3, 1).setValue('แท็บนี้เก็บเนื้อหาเว็บที่แก้จากหน้าหลังบ้าน (แถว config เป็น JSON) ไม่ต้องแก้ด้วยมือ');
  }
  var m = ss.getSheetByName(SHEETS.members), mt = table_(SHEETS.members, MEMBER_FIELDS, ['cls', 'showPublic']);
  m.getRange(2, mt.col.cls + 1, 999, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CLASSES, true).setAllowInvalid(false).build());
  m.getRange(2, mt.col.showPublic + 1, 999, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['ใช่', 'ไม่'], true).setAllowInvalid(false).build());
  if (!PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD')) {
    Logger.log('ยังไม่ได้ตั้ง ADMIN_PASSWORD ที่ Project Settings > Script properties');
  }
  Logger.log('setup เสร็จแล้ว');
}

function ensureSheet_(ss, name, fields) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, fields.length).setValues([fields.map(function (f) { return f[1]; })]);
    sh.setFrozenRows(1);
    return;
  }
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(norm_);
  var add = [];
  fields.forEach(function (f) {
    var names = [f[1]].concat(f[2]).map(norm_);
    if (!names.some(function (n) { return head.indexOf(n) >= 0; })) add.push(f[1]);
  });
  if (add.length) sh.getRange(1, lastCol + 1, 1, add.length).setValues([add]);
}
