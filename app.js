const express = require('express');
const app = express();
const port = process.env.PORT || 3000;
app.use('/api/save', express.json({ limit: '600kb' }));
app.use(express.json({ limit: '64kb' }));


// ===== v10 账号系统：激活码 + 登录 + 云存档 =====
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const QY_CODE_HASHES = new Set(["d84d2316f000db2fc1e516d204a512aab1933bf96ae0c1fea57872da48755506"]);
const QY_DATA_FILE = process.env.QINGYUN_DATA_FILE || path.join(process.cwd(), 'qingyun-data.json');
let qyData = { users: {}, usedCodes: [], tokens: {}, seq: 0 };
function qyLoadData() {
  try {
    if (!fs.existsSync(QY_DATA_FILE)) return;
    const raw = fs.readFileSync(QY_DATA_FILE, 'utf8');
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object' && obj.users && typeof obj.users === 'object') {
      qyData = { users: obj.users || {}, usedCodes: Array.isArray(obj.usedCodes) ? obj.usedCodes : [],
        tokens: (obj.tokens && typeof obj.tokens === 'object') ? obj.tokens : {}, seq: Number(obj.seq) || 0 };
    } else { throw new Error('bad shape'); }
  } catch (e) {
    try { fs.renameSync(QY_DATA_FILE, QY_DATA_FILE + '.bak-' + Date.now()); } catch (e2) {}
    qyData = { users: {}, usedCodes: [], tokens: {}, seq: 0 };
  }
}
function qySaveData() {
  try {
    const tmp = QY_DATA_FILE + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(qyData));
    fs.renameSync(tmp, QY_DATA_FILE);
  } catch (e) { console.error('qingyun data save failed', e && e.message); }
}
qyLoadData();
function qyHash(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function qyPwHash(salt, pw) { return qyHash(salt + ':' + pw); }
const qyAttempts = {};
function qyRateLimited(key, max, windowMs) {
  const now = Date.now();
  const arr = (qyAttempts[key] || []).filter(t => now - t < windowMs);
  qyAttempts[key] = arr;
  return arr.length >= max;
}
function qyRecordAttempt(key) {
  if (!qyAttempts[key]) qyAttempts[key] = [];
  qyAttempts[key].push(Date.now());
}
function qyIp(req) { return String(req.ip || (req.socket && req.socket.remoteAddress) || 'unknown'); }
function qyAuthUser(req) {
  const h = String(req.headers.authorization || '');
  if (!h.startsWith('Bearer ')) return null;
  const th = qyHash(h.slice(7).trim());
  const t = qyData.tokens[th];
  if (!t || t.exp < Date.now()) { if (t) { delete qyData.tokens[th]; qySaveData(); } return null; }
  return qyData.users[t.user] ? t.user : null;
}
function qyIssueToken(user) {
  const token = crypto.randomBytes(32).toString('hex');
  qyData.tokens[qyHash(token)] = { user, exp: Date.now() + 30 * 864e5 };
  return token;
}
function qyPublicUser(name) {
  const u = qyData.users[name];
  return { user: name, cardNo: u.cardNo, createdAt: u.createdAt, saveAt: u.saveAt || null,
    notices: Array.isArray(u.notices) ? u.notices.slice(-20) : [] };
}
const QY_USER_RE = /^[A-Za-z0-9_一-龥]{2,12}$/;
app.post('/api/auth/register', (req, res) => {
  const ipKey = 'reg:' + qyIp(req);
  if (qyRateLimited(ipKey, 10, 10 * 60 * 1000)) return res.status(429).json({ ok: false, error: '尝试过于频繁，请稍后再试' });
  const b = req.body || {};
  const code = String(b.code || '').trim().toUpperCase();
  const user = String(b.user || '').trim();
  const pw = String(b.password || '');
  const codeHash = qyHash(code);
  const generic = '注册信息有误，请检查激活码、用户名与密码';
  if (!QY_USER_RE.test(user) || pw.length < 6 || pw.length > 64 ||
      !QY_CODE_HASHES.has(codeHash) || qyData.usedCodes.includes(codeHash) || qyData.users[user]) {
    qyRecordAttempt(ipKey);
    return res.status(400).json({ ok: false, error: generic });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  qyData.seq += 1;
  const cardNo = 'QY2026-' + String(qyData.seq).padStart(4, '0');
  qyData.users[user] = { salt, pwHash: qyPwHash(salt, pw), codeHash, cardNo, createdAt: Date.now(),
    save: null, saveAt: null, profile: null, notices: [], cheerDay: '', cheerCount: 0, cheeredTotal: 0 };
  qyData.usedCodes.push(codeHash);
  const token = qyIssueToken(user);
  qySaveData();
  res.json({ ok: true, token, ...qyPublicUser(user) });
});
app.post('/api/auth/login', (req, res) => {
  const b = req.body || {};
  const user = String(b.user || '').trim();
  const pw = String(b.password || '');
  const key = 'login:' + qyIp(req) + ':' + user;
  if (qyRateLimited(key, 5, 10 * 60 * 1000)) return res.status(429).json({ ok: false, error: '登录失败次数过多，请10分钟后再试' });
  const u = qyData.users[user];
  if (!u || u.pwHash !== qyPwHash(u.salt, pw)) {
    qyRecordAttempt(key);
    return res.status(401).json({ ok: false, error: '用户名或密码不正确' });
  }
  delete qyAttempts[key];
  const token = qyIssueToken(user);
  qySaveData();
  res.json({ ok: true, token, ...qyPublicUser(user) });
});
app.post('/api/auth/logout', (req, res) => {
  const h = String(req.headers.authorization || '');
  if (h.startsWith('Bearer ')) { delete qyData.tokens[qyHash(h.slice(7).trim())]; qySaveData(); }
  res.json({ ok: true });
});
app.get('/api/auth/me', (req, res) => {
  const user = qyAuthUser(req);
  if (!user) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });
  res.json({ ok: true, ...qyPublicUser(user) });
});
app.post('/api/auth/password', (req, res) => {
  const user = qyAuthUser(req);
  if (!user) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });
  const b = req.body || {};
  const u = qyData.users[user];
  if (u.pwHash !== qyPwHash(u.salt, String(b.oldPassword || '')) ||
      String(b.newPassword || '').length < 6 || String(b.newPassword || '').length > 64) {
    return res.status(400).json({ ok: false, error: '旧密码不正确或新密码不符合要求（至少6位）' });
  }
  u.salt = crypto.randomBytes(16).toString('hex');
  u.pwHash = qyPwHash(u.salt, String(b.newPassword));
  qySaveData();
  res.json({ ok: true });
});
app.post('/api/auth/notices/clear', (req, res) => {
  const user = qyAuthUser(req);
  if (!user) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });
  qyData.users[user].notices = [];
  qySaveData();
  res.json({ ok: true });
});
app.get('/api/save', (req, res) => {
  const user = qyAuthUser(req);
  if (!user) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });
  const u = qyData.users[user];
  res.json({ ok: true, save: u.save || null, saveAt: u.saveAt || null });
});
app.put('/api/save', (req, res) => {
  const user = qyAuthUser(req);
  if (!user) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });
  const b = req.body || {};
  const state = b.state;
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return res.status(400).json({ ok: false, error: '存档格式不正确' });
  }
  let size = 0;
  try { size = Buffer.byteLength(JSON.stringify(state), 'utf8'); } catch (e) { size = Infinity; }
  if (size > 512 * 1024) return res.status(413).json({ ok: false, error: '存档过大' });
  const u = qyData.users[user];
  if (u.save) u.prevSave = { save: u.save, saveAt: u.saveAt || null, profile: u.profile || null };
  u.save = state;
  u.saveAt = Date.now();
  if (b.profile && typeof b.profile === 'object') {
    const clean = v => String(v == null ? '' : v).replace(/[<>&"']/g, '').trim().slice(0, 40);
    u.profile = { unit: clean(b.profile.unit), rankName: clean(b.profile.rankName),
      grade: clean(b.profile.grade), turn: Math.max(0, Math.min(100000, Math.floor(Number(b.profile.turn) || 0))),
      score: Math.max(0, Math.min(10000000, Math.floor(Number(b.profile.score) || 0))),
      achievements: Math.max(0, Math.min(10000, Math.floor(Number(b.profile.achievements) || 0))),
      title: clean(b.profile.title), titles: Math.max(0, Math.min(1000, Math.floor(Number(b.profile.titles) || 0))) };
  }
  qySaveData();
  res.json({ ok: true, saveAt: u.saveAt });
});
app.get('/api/save/prev', (req, res) => {
  const user = qyAuthUser(req);
  if (!user) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });
  const u = qyData.users[user];
  const prev = (u.prevSave && u.prevSave.save) ? u.prevSave : null;
  res.json({ ok: true, prevSave: prev ? prev.save : null, prevSaveAt: prev ? (prev.saveAt || null) : null });
});
app.post('/api/save/restore-prev', (req, res) => {
  const user = qyAuthUser(req);
  if (!user) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });
  const u = qyData.users[user];
  if (!u.prevSave || !u.prevSave.save) return res.status(400).json({ ok: false, error: '暂无上一版云存档备份' });
  const cur = { save: u.save || null, saveAt: u.saveAt || null, profile: u.profile || null };
  u.save = u.prevSave.save;
  u.saveAt = Date.now();
  u.profile = u.prevSave.profile || u.profile || null;
  u.prevSave = cur.save ? cur : null;
  qySaveData();
  res.json({ ok: true, save: u.save, saveAt: u.saveAt });
});
app.get('/api/friend/:name', (req, res) => {
  const name = String(req.params.name || '').trim();
  const u = qyData.users[name];
  if (!u) return res.status(404).json({ ok: false, error: '没有找到这位干部，请核对账号名' });
  res.json({ ok: true, card: { user: name, cardNo: u.cardNo, profile: u.profile || null,
    cheeredTotal: u.cheeredTotal || 0 } });
});
app.post('/api/friend/cheer', (req, res) => {
  const user = qyAuthUser(req);
  if (!user) return res.status(401).json({ ok: false, error: '登录后才能助威' });
  const target = String((req.body || {}).name || '').trim();
  const tu = qyData.users[target];
  if (!tu || target === user) return res.status(400).json({ ok: false, error: '助威对象不正确' });
  const today = new Date().toISOString().slice(0, 10);
  const me = qyData.users[user];
  if (me.cheerDay !== today) { me.cheerDay = today; me.cheerCount = 0; }
  if (me.cheerCount >= 5) return res.status(429).json({ ok: false, error: '今日助威次数已用完（每天5次）' });
  me.cheerCount += 1;
  tu.cheeredTotal = (tu.cheeredTotal || 0) + 1;
  if (!Array.isArray(tu.notices)) tu.notices = [];
  tu.notices.push({ from: user, type: 'cheer', at: Date.now() });
  if (tu.notices.length > 50) tu.notices = tu.notices.slice(-50);
  qySaveData();
  res.json({ ok: true, left: 5 - me.cheerCount });
});

function beijingTime(date) {
 return new Intl.DateTimeFormat('zh-CN', {
   timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
   hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
 }).format(date);
}

const scores = [];
app.get('/api/scores', (req, res) => { res.json({ scores: scores.slice(0, 10) }); });
app.post('/api/score', (req, res) => {
 let name = qyAuthUser(req) || String((req.body && req.body.name) || '无名玩家').replace(/[<>&"']/g, '').trim().slice(0, 12) || '无名玩家';
 let score = Math.floor(Number(req.body && req.body.score));
 if (!Number.isFinite(score) || score < 0 || score > 10000000) {
   return res.status(400).json({ ok: false, error: 'bad score' });
 }
 const entry = { name, score, at: Date.now() };
 scores.push(entry);
 scores.sort((a, b) => b.score - a.score);
 if (scores.length > 100) scores.length = 100;
 res.json({ ok: true, rank: scores.indexOf(entry) + 1, scores: scores.slice(0, 10) });
});

// ===== v7 同服竞争赛季（自然月赛季，内存存储，重启清零）=====
const seasonStore = {}; // seasonKey -> { name: entry }
function seasonKeyOf(d) {
 const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(d);
 return p.slice(0, 7); // YYYY-MM
}
function seasonList(key) {
 const m = seasonStore[key] || {};
 return Object.values(m).sort((a, b) => b.score - a.score).slice(0, 20);
}
app.get('/api/season', (req, res) => {
 const now = new Date();
 const key = seasonKeyOf(now);
 const prev = seasonKeyOf(new Date(now.getTime() - 32 * 864e5));
 const prevList = seasonList(prev);
 const bj = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
 const end = new Date(bj.getFullYear(), bj.getMonth() + 1, 1);
 res.json({
   season: key,
   endsInDays: Math.max(0, Math.ceil((end - bj) / 864e5)),
   list: seasonList(key),
   championPrev: prevList.length ? prevList[0] : null,
   note: '赛季榜为服务端内存存储，服务重启后清零'
 });
});
app.post('/api/season', (req, res) => {
 const b = req.body || {};
 const name = qyAuthUser(req) || String(b.name || '无名玩家').replace(/[<>&"']/g, '').trim().slice(0, 12) || '无名玩家';
 const score = Math.floor(Number(b.score));
 if (!Number.isFinite(score) || score < 0 || score > 10000000) {
   return res.status(400).json({ ok: false, error: 'bad score' });
 }
 const rank = Math.max(0, Math.min(10, Math.floor(Number(b.rank) || 0)));
 const turn = Math.max(0, Math.min(100000, Math.floor(Number(b.turn) || 0)));
 const ending = String(b.ending || '').replace(/[<>&"']/g, '').trim().slice(0, 24);
 const key = seasonKeyOf(new Date());
 if (!seasonStore[key]) seasonStore[key] = {};
 const old = seasonStore[key][name];
 // 防刷：同名只保留最高分，低分上报不覆盖
 if (!old || score >= old.score) {
   seasonStore[key][name] = { name, score, rank, turn, ending, at: Date.now() };
 }
 const names = Object.keys(seasonStore[key]);
 if (names.length > 500) { // 防灌水：只留前 500 名
   const keep = seasonList(key).concat(
     Object.values(seasonStore[key]).sort((a, c) => c.score - a.score).slice(20, 500));
   seasonStore[key] = {};
   keep.forEach(e => { seasonStore[key][e.name] = e; });
 }
 const list = seasonList(key);
 const mine = seasonStore[key][name];
 const full = Object.values(seasonStore[key]).sort((a, c) => c.score - a.score);
 res.json({ ok: true, season: key, rank: full.indexOf(mine) + 1, best: mine.score, list });
});

app.get('/api/health', (req, res) => {
 res.json({ ok: true, uptime: process.uptime(), time: new Date().toISOString() });
});
app.get('/api/time', (req, res) => {
 const now = new Date();
 res.json({ time: now.toISOString(), beijing: beijingTime(now), timestamp: now.getTime() });
});
app.get('/', (req, res) => {
 res.set({
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  'Pragma': 'no-cache',
  'Expires': '0',
  'Surrogate-Control': 'no-store'
 });
 res.type('html').send(PAGE);
});

const PAGE = `<!DOCTYPE html>
<!-- qingyun-version: v20 -->
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>青云之路 · 现代仕途模拟</title>
<style>
*{margin:0;padding:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;background:#f3efe6;color:#26303a;min-height:100vh}
.wrap{max-width:540px;margin:0 auto;padding:0 12px 28px}
.topbar{background:linear-gradient(135deg,#7d161c,#a81e24 55%,#8f1d22);color:#fff;margin:0 -12px;padding:15px 18px 12px;box-shadow:0 4px 14px rgba(130,20,25,.35)}
.topbar h1{font-size:25px;letter-spacing:4px;font-weight:800;display:flex;justify-content:space-between;align-items:baseline}
.topbar h1 .turn{font-size:13px;letter-spacing:1px;font-weight:700;color:#ffd9a8;white-space:nowrap}
.topbar .unit{font-size:13px;opacity:.92;margin-top:4px;letter-spacing:1px}
.capsules{display:flex;gap:8px;margin-top:11px;flex-wrap:wrap}
.capsules button{flex:1;min-width:70px;border:1px solid rgba(255,255,255,.55);background:rgba(255,255,255,.14);color:#fff;border-radius:99px;padding:8px 4px;font-family:inherit;font-size:13.5px;font-weight:700;cursor:pointer}
.capsules button:active{background:rgba(255,255,255,.32)}
.profile{background:#fffdf7;border-radius:14px;margin-top:12px;padding:14px 16px;box-shadow:0 6px 18px rgba(60,45,20,.12);border-top:4px solid #1d3a5f}
.profile .name{font-size:20px;font-weight:800}
.profile .rank{display:inline-block;background:#a81e24;color:#fff;font-size:13px;font-weight:700;border-radius:6px;padding:2px 9px;margin-left:8px;vertical-align:2px}
.profile .grade{display:inline-block;background:#1d3a5f;color:#f5d98b;font-size:12px;font-weight:700;border-radius:6px;padding:2px 8px;margin-left:6px;vertical-align:2px}
.profile .meta{font-size:13px;color:#6b6252;margin-top:6px;line-height:1.65}
.profile .meta b{color:#a81e24}
.promo{margin-top:10px;background:#f7f1df;border:1px dashed #d9c48a;border-radius:10px;padding:9px 12px;font-size:12.5px;line-height:1.7;color:#6b5a2e}
.promo button{margin-top:7px;width:100%;border:none;background:linear-gradient(135deg,#1d3a5f,#2c5a8f);color:#f5d98b;font-family:inherit;font-weight:800;font-size:14.5px;letter-spacing:2px;border-radius:9px;padding:11px 0;cursor:pointer}
.card{background:#fffdf7;border-radius:14px;padding:14px 16px;margin-top:12px;box-shadow:0 4px 14px rgba(60,45,20,.09)}
.card h2{font-size:15px;color:#1d3a5f;letter-spacing:2px;margin-bottom:10px;border-left:4px solid #a81e24;padding-left:8px}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:9px 16px}
.stat{font-size:13px}
.stat .row{display:flex;justify-content:space-between;margin-bottom:3px}
.stat .bar{height:8px;background:#ece5d3;border-radius:99px;overflow:hidden}
.stat .fill{height:100%;border-radius:99px;background:linear-gradient(90deg,#1d3a5f,#3a7bd5);transition:width .5s}
.stat.warn .fill{background:linear-gradient(90deg,#a81e24,#e05252)}
.moneyline{display:flex;gap:10px;margin-top:12px}
.moneyline .box{flex:1;background:#f7f1df;border-radius:10px;padding:9px 6px;text-align:center}
.moneyline .k{font-size:11px;color:#6B7686}
.moneyline .v{font-size:18px;font-weight:800;color:#1d3a5f}
.moneyline .v.red{color:#a81e24}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.act{border:1.5px solid #e3d5ae;background:#fffef9;border-radius:12px;padding:12px 10px;text-align:left;cursor:pointer;font-family:inherit;transition:transform .05s}
.act:active{transform:scale(.97)}
.act:disabled{opacity:.45;cursor:default}
.act .t{font-size:15.5px;font-weight:700;color:#24344a}
.act .d{font-size:11.5px;color:#6B7686;margin-top:3px;line-height:1.45}
.act .eff{font-size:11px;color:#c07a1a;margin-top:4px}
.nextbtn{width:100%;margin-top:14px;border:none;cursor:pointer;font-family:inherit;background:linear-gradient(135deg,#a81e24,#c92a30);color:#fff;font-size:17px;font-weight:800;letter-spacing:2px;border-radius:12px;padding:15px 0;box-shadow:0 5px 0 #7d161c}
.nextbtn:active{transform:translateY(3px);box-shadow:0 2px 0 #7d161c}
.nextbtn:disabled{background:#c9bfa5;box-shadow:0 5px 0 #a99c7c;cursor:default}
.logbox{max-height:200px;overflow-y:auto;font-size:13px;line-height:1.75;color:#4a4234}
.logbox .lt{color:#a99c7c;font-size:11.5px;margin-right:6px}
.logbox .good{color:#147a3f}.logbox .bad{color:#a81e24}.logbox .gold{color:#b97a10;font-weight:700}
.headbtns{display:flex;gap:8px;margin-top:12px}
.headbtns button{flex:1;border:1.5px solid #e3d5ae;background:#fffdf7;border-radius:10px;padding:10px 0;font-family:inherit;font-size:13.5px;font-weight:700;color:#5c5340;cursor:pointer}
.overlay{position:fixed;inset:0;background:rgba(20,16,8,.62);display:none;align-items:flex-end;justify-content:center;z-index:50}
.overlay.show{display:flex}
.sheet{background:#fffdf7;width:100%;max-width:540px;max-height:93vh;overflow-y:auto;border-radius:20px 20px 0 0;padding:22px 20px 26px;animation:up .28s ease}
@keyframes up{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
.sheet.navy{background:linear-gradient(170deg,#12263f,#1d3a5f 60%,#24466e);color:#eef2f8;border-top:4px solid #d9b45b}
.sheet.navy h2{color:#f5d98b}
.sheet.navy p{color:#6B7686}
.sheet.navy .kicker{color:#d9b45b}
.sheet .kicker{font-size:12px;color:#a81e24;font-weight:800;letter-spacing:3px}
.sheet h2{font-size:21px;margin:5px 0 9px;color:#24344a;line-height:1.4}
.sheet p{font-size:14.5px;line-height:1.75;color:#4a4234}
.sheet .delta{margin-top:11px;background:#f7f1df;border-radius:10px;padding:10px 13px;font-size:13.5px;line-height:1.8;color:#4a4234}
.sheet.navy .delta{background:rgba(255,255,255,.09);color:#e8eef6}
.prob{text-align:center;margin:14px 0 4px}
.prob .big{font-size:52px;font-weight:900;color:#f5d98b;line-height:1.1}
.prob .cap{font-size:12.5px;color:#b9c8da;letter-spacing:2px}
.factors{margin-top:12px;font-size:13.5px;line-height:2}
.factors .plus{color:#7ee2a0}.factors .minus{color:#D64550}
.factors .row{display:flex;justify-content:space-between;border-bottom:1px dashed rgba(255,255,255,.18)}
.opts{margin-top:16px;display:flex;flex-direction:column;gap:10px}
.opt{border:1.5px solid #1d3a5f;background:#f2f6fb;color:#24344a;border-radius:12px;padding:14px;font-family:inherit;font-size:15px;font-weight:700;text-align:left;cursor:pointer;line-height:1.5}
.opt:active{background:#dcebfb}
.opt small{display:block;font-weight:400;font-size:12px;color:#6B7686;margin-top:2px}
.opt.primary{background:#a81e24;border-color:#a81e24;color:#fff;text-align:center}
.opt.primary small{color:rgba(255,255,255,.85)}
.opt.gold{background:linear-gradient(135deg,#c9a13b,#e3c266);border-color:#c9a13b;color:#2a2008;text-align:center}
.opt.ghostnavy{background:transparent;border-color:rgba(255,255,255,.5);color:#eef2f8;text-align:center}
.opt:disabled{opacity:.45;cursor:default}
.postlist{margin-top:14px;display:flex;flex-direction:column;gap:8px}
.post{display:flex;gap:10px;align-items:flex-start;border:1.5px solid #e3d5ae;background:#fffef9;border-radius:11px;padding:11px 12px;cursor:pointer;text-align:left;font-family:inherit;width:100%}
.post:active{border-color:#a81e24;background:#fdf3f3}
.post .no{font-size:12px;font-weight:800;color:#a99c7c;min-width:30px;padding-top:2px}
.post .pt{font-size:14.5px;font-weight:700;color:#24344a;line-height:1.45}
.post .pd{font-size:11.5px;color:#6B7686;margin-top:2px;line-height:1.5}
.tag{display:inline-block;font-size:10.5px;font-weight:800;border-radius:5px;padding:1px 6px;margin-left:6px;vertical-align:1px;color:#fff;background:#1d3a5f}
.tag.money{background:#b97a10}.tag.calm{background:#2e8b6e}.tag.hot{background:#a81e24}.tag.net{background:#3a7bd5}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 4px}
.chip{border:1.5px solid #e3d5ae;background:#fffef9;border-radius:99px;padding:9px 15px;font-family:inherit;font-size:14px;font-weight:700;color:#5c5340;cursor:pointer}
.chip.sel{background:#1d3a5f;border-color:#1d3a5f;color:#f5d98b}
.field{margin-top:14px}
.field label{font-size:13px;font-weight:800;color:#1d3a5f;letter-spacing:1px}
.field input{width:100%;margin-top:7px;padding:12px 13px;border:1.5px solid #e3d5ae;border-radius:11px;font-size:16px;font-family:inherit;outline:none;background:#fff}
.field input:focus{border-color:#1d3a5f}
.talent{border:1.5px solid #ecd9ae;background:#fffaf0;border-radius:12px;padding:12px 14px;margin-top:9px;cursor:pointer;text-align:left;width:100%;font-family:inherit}
.talent.sel{border-color:#a81e24;background:#fdf1f1}
.talent .tt{font-size:15.5px;font-weight:800;color:#8a5a10}
.talent .td{font-size:12.5px;color:#6B7686;margin-top:2px;line-height:1.5}
.toast{position:fixed;left:50%;top:14%;transform:translateX(-50%) translateY(-8px);background:rgba(24,32,48,.94);color:#fff;font-size:14px;font-weight:700;border-radius:99px;padding:10px 20px;z-index:80;opacity:0;pointer-events:none;transition:all .25s;max-width:90vw;text-align:center;line-height:1.5}
.toast.show{opacity:1;transform:translateX(-50%)}
.board{list-style:none}
.board li{display:flex;justify-content:space-between;padding:6px 2px;font-size:14px;border-bottom:1px dashed #e8dfc6}
.board li:last-child{border-bottom:none}
.board .empty{color:#a99c7c;justify-content:center;font-size:13px}
.timeline{font-size:13.5px;line-height:1.9;color:#4a4234}
.timeline b{color:#1d3a5f}
.finalscore{text-align:center;font-size:40px;font-weight:900;color:#a81e24;margin:8px 0 2px}

.avwrap{position:relative;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;color:#fff;font-weight:800;overflow:hidden;flex:none;vertical-align:middle}
.avwrap img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.profile .phead{display:flex;gap:13px;align-items:center}
.rels{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.relcard{display:flex;gap:9px;align-items:center;background:#f7f1df;border:1px solid #e3d5ae;border-radius:12px;padding:8px 10px}
.relcard .rn{font-size:13.5px;font-weight:800;color:#24344a;line-height:1.3}
.relcard .rt{font-size:11px;color:#6B7686;line-height:1.3}
.relcard .rbar{height:5px;background:#ece5d3;border-radius:99px;overflow:hidden;margin-top:4px;width:86px}
.relcard .rfill{height:100%;background:linear-gradient(90deg,#b97a10,#e3c266)}
.whorow{display:flex;gap:11px;align-items:center;background:#f7f1df;border-radius:12px;padding:9px 12px;margin:10px 0}
.whorow .wq{font-size:13px;color:#5c5340;line-height:1.55;font-style:italic}
.whorow .wn{font-size:13px;font-weight:800;color:#1d3a5f;font-style:normal}
.sheet.navy .whorow{background:rgba(255,255,255,.1)}
.sheet.navy .whorow .wq{color:#6B7686}.sheet.navy .whorow .wn{color:#f5d98b}
.mapbox{background:#f6efdc;border:1.5px solid #d9c48a;border-radius:14px;padding:6px;margin-top:10px}
.mapbox svg{width:100%;height:auto;display:block}
.citypoly{cursor:pointer;stroke:#fffdf7;stroke-width:1.6}
.citypoly:hover{filter:brightness(1.07)}
.citypoly.cur{stroke:#a81e24;stroke-width:3;animation:citypulse 1.4s ease-in-out infinite}
@keyframes citypulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.22)}}
.cityinfo{margin-top:10px;background:#f7f1df;border-radius:11px;padding:11px 13px;font-size:13.5px;line-height:1.75;color:#4a4234}
.cityinfo b{color:#1d3a5f}
.post.sel{border-color:#a81e24;background:#fdf1f1;box-shadow:0 0 0 2px rgba(168,30,36,.25)}
.post .loc{font-size:11.5px;color:#a81e24;font-weight:700}
.preview{margin-top:12px}
.foot{text-align:center;font-size:11.5px;color:#a99c7c;margin-top:16px;line-height:1.7}

/* ===== v4 UI仿真 ===== */
body{background:linear-gradient(180deg,#f6f0df,#efe6d0 40%,#e9dec6);padding-bottom:86px}
.wrap{max-width:560px}
.topbar{background:linear-gradient(135deg,#6d1218,#a81e24 52%,#7d161c);border-bottom:3px solid #d9b45b;box-shadow:0 8px 24px rgba(110,18,22,.4)}
.card,.profile{border-radius:18px;box-shadow:0 10px 26px rgba(80,55,18,.14),inset 0 1px 0 #fff;border:1px solid #eadfc4}
.card h2{letter-spacing:3px}
.stat .bar{height:10px;box-shadow:inset 0 1px 3px rgba(0,0,0,.15)}
.stat .fill{background:linear-gradient(90deg,#16324f,#2c5a8f 55%,#57a7e8);transition:width .7s cubic-bezier(.2,.8,.2,1)}
.act{border-radius:15px;box-shadow:0 4px 12px rgba(80,55,18,.08);transition:transform .08s,box-shadow .15s}
.act:hover{box-shadow:0 8px 18px rgba(80,55,18,.16)}
.sheet{border-radius:24px 24px 0 0;box-shadow:0 -14px 44px rgba(0,0,0,.35);animation:up .34s cubic-bezier(.2,.9,.25,1)}
.dock{position:fixed;left:50%;transform:translateX(-50%);bottom:10px;width:min(544px,calc(100vw - 16px));z-index:60;
 background:rgba(255,253,247,.92);backdrop-filter:blur(10px);border:1px solid #e3d5ae;border-radius:22px;
 box-shadow:0 14px 34px rgba(60,45,20,.28);display:grid;grid-template-columns:repeat(9,1fr);padding:8px 4px 6px}
.dock button{border:none;background:none;font-family:inherit;cursor:pointer;padding:2px 0 0;position:relative;color:#4a4234}
.dock .ic{display:flex;align-items:center;justify-content:center;width:40px;height:40px;margin:0 auto;border-radius:12px;font-size:21px;color:#fff;box-shadow:0 4px 10px rgba(0,0,0,.18)}
.dock .lb{display:block;font-size:10px;margin-top:3px;font-weight:700}
.dock .bdg{position:absolute;top:-2px;right:calc(50% - 24px);background:#e02b20;color:#fff;font-size:10px;font-weight:800;border-radius:99px;min-width:17px;height:17px;line-height:17px;padding:0 4px}
.riskline{margin-top:10px;border-radius:11px;padding:9px 12px;font-size:13px;font-weight:800;display:flex;justify-content:space-between;align-items:center}
.risk-low{background:#e6f4ea;color:#147a3f}.risk-mid{background:#fdf3d7;color:#9a6b10}
.risk-high{background:#fde8d7;color:#b3540a}.risk-max{background:#fbdcdc;color:#a81e24}
.wx{background:#ededed;border-radius:16px;padding:12px;margin-top:10px}
.wx .wxhead{text-align:center;font-size:12px;color:#888;margin-bottom:10px}
.wxmsg{display:flex;gap:8px;margin:10px 0;align-items:flex-start}
.wxmsg.me{flex-direction:row-reverse}
.wxbubble{background:#fff;border-radius:8px;padding:9px 12px;font-size:14px;line-height:1.55;max-width:76%;box-shadow:0 1px 3px rgba(0,0,0,.08);position:relative}
.wxmsg.me .wxbubble{background:#95ec69}
.wxname{font-size:11px;color:#888;margin-bottom:2px}
.wxvoice{display:inline-flex;align-items:center;gap:7px;min-width:110px}
.reddoc{background:#fffef9;border:1px solid #e8dfc6;border-radius:8px;padding:26px 22px 20px;margin-top:12px;position:relative;box-shadow:0 8px 22px rgba(80,55,18,.14)}
.reddoc .rd-head{text-align:center;color:#c0161d;font-size:23px;font-weight:900;letter-spacing:3px;line-height:1.35}
.reddoc .rd-line{height:3px;background:#c0161d;margin:12px 0 4px;position:relative}
.reddoc .rd-line:after{content:'';position:absolute;left:0;right:0;top:5px;height:1px;background:#c0161d}
.reddoc .rd-no{text-align:center;font-size:12.5px;color:#5c5340;margin:10px 0 14px}
.reddoc .rd-title{text-align:center;font-size:18px;font-weight:800;color:#222;margin-bottom:12px;line-height:1.5}
.reddoc p{font-size:14.5px;line-height:2;color:#222;text-indent:2em}
.reddoc .rd-sign{text-align:right;margin-top:18px;font-size:14.5px;line-height:1.9;color:#222;position:relative}
.seal{display:inline-flex;align-items:center;justify-content:center;width:92px;height:92px;border:3px solid rgba(192,22,29,.75);border-radius:50%;
 color:rgba(192,22,29,.85);font-size:14px;font-weight:900;letter-spacing:2px;text-align:center;transform:rotate(-9deg);
 position:absolute;right:6px;bottom:-16px;background:rgba(192,22,29,.04);line-height:1.35;padding:8px}
.newsbox{background:linear-gradient(180deg,#0d2c52,#16457e);border-radius:16px;padding:16px;margin-top:12px;color:#fff;overflow:hidden;position:relative}
.newsbox .nlogo{display:inline-block;background:#c0161d;color:#fff;font-weight:900;letter-spacing:2px;border-radius:5px;padding:3px 10px;font-size:13px}
.newsbox .nhead{font-size:21px;font-weight:900;line-height:1.45;margin:12px 0 8px}
.newsbox .nsub{background:linear-gradient(90deg,#c0161d,rgba(192,22,29,.25));margin:12px -16px -16px;padding:10px 16px;font-size:13.5px;font-weight:700}
.apptable{width:100%;border-collapse:collapse;margin-top:12px;font-size:13.5px;background:#fff}
.apptable td{border:1.5px solid #8a9bb0;padding:8px 10px;line-height:1.55;vertical-align:top}
.apptable .k{background:#eef2f8;font-weight:800;color:#1d3a5f;width:26%;text-align:center;letter-spacing:1px}
.boardwall{background:linear-gradient(180deg,#8a6b4a,#75572f);border-radius:14px;padding:14px;margin-top:12px}
.notice{background:#fffef4;border-radius:4px;padding:20px 18px;box-shadow:0 6px 16px rgba(0,0,0,.3);transform:rotate(-.4deg)}
.notice h3{text-align:center;color:#a81e24;letter-spacing:6px;font-size:20px;margin-bottom:10px}
.notice p{font-size:14px;line-height:1.95;color:#333;text-indent:2em}
.sms{background:#f2f2f7;border-radius:16px;padding:14px;margin-top:12px}
.sms .smsmsg{background:#e9e9eb;border-radius:16px;padding:11px 14px;font-size:13.5px;line-height:1.7;color:#222;max-width:92%}
.sms .smstime{text-align:center;font-size:11px;color:#999;margin-bottom:8px}
.facbar{height:12px;background:#ece5d3;border-radius:99px;overflow:hidden;margin:5px 0 9px}
.facfill{height:100%;border-radius:99px;transition:width .6s}
.projbar{height:10px;background:#ece5d3;border-radius:99px;overflow:hidden}
.map3d{width:100%;height:auto;display:block;border-radius:14px;touch-action:none;cursor:grab;background:#dfe9d8}

/* ===== v6 遮挡修复 ===== */
html,body{overflow-x:hidden}
body{padding-bottom:calc(118px + env(safe-area-inset-bottom))}
.wrap{padding-bottom:calc(118px + env(safe-area-inset-bottom))}
.overlay{z-index:90}
.sheet{max-height:94dvh;padding-bottom:calc(30px + env(safe-area-inset-bottom));overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.sheet .opts{padding-bottom:4px}
.opt{min-height:48px}
.dock{z-index:60;bottom:calc(8px + env(safe-area-inset-bottom))}
.dock button{min-height:56px;padding:4px 0 2px}
.capsules{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding-bottom:2px}
.capsules::-webkit-scrollbar{display:none}
.capsules button{flex:0 0 auto;min-width:78px;min-height:38px}
.toast{z-index:120}
img{max-width:100%}
.apptable{word-break:break-word}
.achgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-top:12px}
.achcard{background:#f3ecda;border:1.5px solid #e3d5ae;border-radius:13px;padding:11px 7px;text-align:center;opacity:.62}
.achcard.on{background:linear-gradient(170deg,#fff8e2,#fdf0c4);border-color:#d9b45b;opacity:1;box-shadow:0 5px 14px rgba(160,120,20,.18)}
.achcard b{font-size:13.5px;color:#6b4d08}
.achdesc{font-size:11px;color:#6B7686;line-height:1.45;margin-top:2px}
.achdate{font-size:10.5px;color:#b97a10;margin-top:3px;font-weight:700}
.v9ta{width:100%;box-sizing:border-box;border:1.5px solid #e3d5ae;border-radius:12px;padding:11px 12px;font-family:inherit;font-size:15px;line-height:1.6;background:#fffef9;min-height:84px;resize:vertical}
.v9bar{height:9px;background:#eee3c8;border-radius:99px;overflow:hidden;margin:4px 0 8px}
.v9fill{height:100%;border-radius:99px;transition:width .5s}
.v9tbl{width:100%;border-collapse:collapse;font-size:13.5px;margin:8px 0}
.v9tbl th,.v9tbl td{border:1px solid #e3d5ae;padding:7px 8px;text-align:left}
.v9tbl th{background:#f7efdb;color:#5c5340}
.v9tbl tr.me td{background:#fdf3d7;font-weight:800}
.v9book{background:linear-gradient(180deg,#fffdf4,#f7efdb);border:1px solid #d9c68f;border-radius:6px;padding:20px 18px;box-shadow:inset 4px 0 0 #a81e24;font-family:Georgia,'Songti SC',serif;line-height:1.95;font-size:15px;white-space:pre-wrap;word-break:break-word}
.v9dim{display:flex;justify-content:space-between;font-size:13px;color:#5c5340}
@media (max-width:400px){.achgrid{grid-template-columns:repeat(2,1fr)}.dock .ic{width:36px;height:36px;font-size:19px}.dock .lb{font-size:9.5px}}

/* ===== v7 赛季/饭局/抢险/直播/暗访/深夜电话/战报 ===== */
.seasonrow{display:flex;justify-content:space-between;align-items:center;padding:8px 4px;border-bottom:1px dashed #e3d5ae;font-size:14px}
.seasonrow.me{background:#fdf0c4;border-radius:8px;font-weight:800;padding-left:8px;padding-right:8px}
.seatwrap{text-align:center;margin:8px 0}
.livebox{background:linear-gradient(160deg,#2b1055,#7597de);border-radius:16px;color:#fff;padding:14px;position:relative;overflow:hidden}
.livebox .livebadge{background:#e02b20;border-radius:6px;padding:1px 8px;font-size:11px;font-weight:800}
.danmu{height:118px;overflow:hidden;position:relative;margin-top:10px;font-size:13px}
.danmu div{position:absolute;white-space:nowrap;background:rgba(0,0,0,.35);border-radius:99px;padding:2px 12px;animation:dm 7s linear infinite}
@keyframes dm{from{left:105%}to{left:-70%}}
.callbox{background:linear-gradient(170deg,#1c2733,#0d141c);border-radius:20px;color:#fff;text-align:center;padding:26px 16px 20px}
.callbox .cname{font-size:24px;font-weight:800;margin-top:12px;letter-spacing:2px}
.callbox .csub{opacity:.75;font-size:13px;margin-top:4px}
.callbtns{display:flex;justify-content:space-around;margin-top:24px}
.callbtns button{border:none;width:66px;height:66px;border-radius:50%;font-size:27px;cursor:pointer;color:#fff}
.rescuebar{height:16px;background:#e8dfc8;border-radius:99px;overflow:hidden;margin:6px 0}
.rescuebar i{display:block;height:100%;background:linear-gradient(90deg,#e8a13a,#c0161d);transition:width .6s}
.dangerpt{display:inline-block;background:#fdecea;border:1.5px solid #e8a09a;color:#8f1d22;border-radius:10px;padding:6px 10px;margin:3px;font-size:13px;font-weight:700;animation:blink 1.1s infinite}
@keyframes blink{50%{opacity:.45}}
.reportimg{width:100%;border-radius:14px;box-shadow:0 8px 24px rgba(60,45,20,.25)}

/* ===== v8 体验修复：Dock固定/地图/微信会话 ===== */
body{min-height:100dvh;padding-bottom:calc(108px + env(safe-area-inset-bottom))}
.wrap{padding-bottom:calc(108px + env(safe-area-inset-bottom))}
.dock{position:fixed;left:0;right:0;bottom:0;transform:none;width:min(560px,100%);margin:0 auto;z-index:60;
 border:none;border-top:1px solid rgba(190,165,105,.6);border-radius:20px 20px 0 0;
 background:rgba(255,253,247,.88);backdrop-filter:blur(16px) saturate(1.5);-webkit-backdrop-filter:blur(16px) saturate(1.5);
 box-shadow:0 -10px 30px rgba(60,45,20,.20);padding:8px 4px calc(7px + env(safe-area-inset-bottom))}
.sheet{max-height:94dvh}
.sheet .opts:last-child{position:sticky;bottom:-2px;z-index:6;padding:12px 0 2px;
 background:linear-gradient(180deg,rgba(255,253,247,0),#fffdf7 26%)}
.sheet.navy .opts:last-child{background:linear-gradient(180deg,rgba(18,38,63,0),#1a3355 26%)}
.mapwrap{position:relative;margin-top:10px;border-radius:16px;overflow:hidden;box-shadow:0 10px 28px rgba(30,50,80,.28);border:1px solid #c9d6e2;background:#bcd7ea}
.map3d{width:100%;height:auto;aspect-ratio:720/520;display:block;border-radius:0;touch-action:none;cursor:grab;background:#bcd7ea}
.maptools{position:absolute;top:8px;right:8px;display:flex;gap:6px;z-index:3}
.maptools button{border:1px solid rgba(255,255,255,.75);background:rgba(20,40,66,.55);color:#fff;border-radius:99px;
 padding:5px 11px;font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;backdrop-filter:blur(6px)}
.maptools button:active{background:rgba(168,30,36,.75)}
.wxlist{margin-top:10px;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e8e2d2}
.wxrow{display:flex;align-items:center;gap:11px;width:100%;border:none;background:#fff;font-family:inherit;
 padding:12px 13px;cursor:pointer;text-align:left;border-bottom:1px solid #f0ead8;position:relative}
.wxrow:last-child{border-bottom:none}
.wxrow:active{background:#f6f1e2}
.wxrow .wic{flex:0 0 auto;width:46px;height:46px;border-radius:13px;display:flex;align-items:center;justify-content:center;
 font-size:23px;color:#fff;box-shadow:0 4px 10px rgba(0,0,0,.16)}
.wxrow .wmain{flex:1;min-width:0}
.wxrow .wname{font-size:15.5px;font-weight:800;color:#26303a;display:flex;justify-content:space-between;align-items:baseline}
.wxrow .wtime{font-size:11px;color:#a3987d;font-weight:600;white-space:nowrap;margin-left:8px}
.wxrow .wprev{font-size:13px;color:#8a7f68;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px}
.wxrow .wbdg{position:absolute;top:8px;left:47px;background:#e02b20;color:#fff;font-size:10.5px;font-weight:800;
 border-radius:99px;min-width:18px;height:18px;line-height:18px;text-align:center;padding:0 5px}
.wxchat{background:#ededed;border-radius:16px;padding:12px 12px 6px;margin-top:10px;max-height:52dvh;overflow-y:auto;-webkit-overflow-scrolling:touch}
.wxsys{text-align:center;font-size:11.5px;color:#9a9a9a;margin:8px 0}
.wxback{display:inline-flex;align-items:center;gap:4px;border:none;background:none;font-family:inherit;
 font-size:15px;font-weight:800;color:#1d3a5f;cursor:pointer;padding:2px 0}
@media (max-width:400px){.dock .ic{width:35px;height:35px}.wxrow .wname{font-size:15px}}
#errBar{display:none;position:fixed;top:0;left:0;right:0;z-index:9999;background:#b00020;color:#fff;padding:10px 12px;font-size:13px;line-height:1.5;box-shadow:0 4px 16px rgba(0,0,0,.35)}
#errBar button{margin-left:8px;border:none;background:#fff;color:#b00020;font-weight:800;border-radius:7px;padding:6px 10px;font-family:inherit;cursor:pointer}
#errBar .x{background:transparent;color:#fff;font-size:16px;padding:2px 6px}

/* ===== v12 UI 全面大改：场景化 / 资源条 / 五栏导航 / 宣纸金边 ===== */
:root{--ink:#2b2118;--red:#a81e24;--red-d:#6d1218;--gold:#c9a13b;--gold-l:#e9d28a;--navy:#1d3a5f;--paper:#fffdf6}
body{font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;color:var(--ink);
 background:
  radial-gradient(ellipse 90% 340px at 50% -60px,rgba(201,161,59,.30),rgba(201,161,59,0) 70%),
  repeating-linear-gradient(0deg,rgba(150,120,60,.035) 0 1px,transparent 1px 5px),
  repeating-linear-gradient(90deg,rgba(150,120,60,.028) 0 1px,transparent 1px 7px),
  linear-gradient(180deg,#f7efdb,#f1e5cb 45%,#eadfc4);
 padding-bottom:calc(96px + env(safe-area-inset-bottom))}
.wrap{max-width:560px;margin:0 auto;padding:0 12px 24px}
h1,h2,.sheet h2,.card h2,.nextbtn,.titlescreen .bigtitle{font-family:"Songti SC","STSong","SimSun","PingFang SC",serif}
/* 顶部资源条 */
.topbar{position:sticky;top:0;z-index:55;margin:0 -12px;padding:10px 14px 10px;color:#fff;
 background:linear-gradient(120deg,#5d0e13,#8f1d22 45%,#a81e24 70%,#7d161c);
 border-bottom:2px solid var(--gold);box-shadow:0 8px 22px rgba(93,14,19,.45)}
.toprow{display:flex;align-items:center;gap:10px}
.toprow .avwrap{border:2px solid var(--gold-l);box-shadow:0 3px 10px rgba(0,0,0,.35)}
.topname{flex:1;min-width:0;line-height:1.25}
.topname .tn{font-size:17px;font-weight:900;letter-spacing:2px;font-family:"Songti SC","STSong",serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.topname .tr{font-size:11.5px;color:#ffd9a8;letter-spacing:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.topbar h1{font-size:15px;letter-spacing:3px;font-weight:900;text-align:right;line-height:1.3}
.topbar h1 .turn{display:block;font-size:12.5px;letter-spacing:1px;color:#ffe3ae;font-weight:800;white-space:nowrap}
.topbar .unit{font-size:12px;color:rgba(255,255,255,.88);letter-spacing:1px;margin-top:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.resbar{display:flex;gap:7px;margin-top:9px}
.res{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;background:rgba(0,0,0,.28);
 border:1px solid rgba(233,210,138,.55);border-radius:99px;padding:5px 4px;font-size:12.5px;font-weight:800;color:#ffe9bd;white-space:nowrap}
.res svg{width:15px;height:15px;stroke:var(--gold-l);flex:none}
.res b{color:#fff;font-size:13.5px}
.capsules{display:none!important}
/* 场景头图 */
.scene{position:relative;margin:0 -12px;height:172px;overflow:hidden;background:#bcd7ea}
.scene svg{width:100%;height:100%;display:block}
.scene .scenetag{position:absolute;left:14px;bottom:44px;color:#fff;font-family:"Songti SC","STSong",serif;
 font-size:13px;font-weight:900;letter-spacing:4px;text-shadow:0 2px 8px rgba(0,0,0,.55)}
.flagwave{transform-origin:0 0;animation:flagw 2.6s ease-in-out infinite}
@keyframes flagw{0%,100%{transform:skewY(0deg)}50%{transform:skewY(-2.4deg)}}
.cloudmove{animation:cloudm 46s linear infinite}
.cloudmove2{animation:cloudm 68s linear infinite reverse}
@keyframes cloudm{from{transform:translateX(-30px)}to{transform:translateX(46px)}}
/* 主角立绘卡 */
.profile{position:relative;z-index:3;margin-top:-38px;background:linear-gradient(175deg,#fffef9,#faf1da);
 border:1px solid #d9c48a;border-radius:18px;padding:15px 16px 13px;
 box-shadow:0 16px 34px rgba(80,55,18,.24),inset 0 3px 0 var(--gold)}
.profile .phead{display:flex;gap:14px;align-items:center}
.profile .avwrap{width:78px!important;height:78px!important;border:3px solid var(--gold);border-radius:18px;
 box-shadow:0 8px 20px rgba(80,55,18,.35)}
.profile .name{font-size:23px;font-weight:900;letter-spacing:3px;font-family:"Songti SC","STSong",serif;color:#3a2410}
.profile .rank{background:linear-gradient(135deg,#c92a30,#8f1d22);border:1px solid #e9d28a;border-radius:7px;padding:2px 10px}
.profile .grade{background:linear-gradient(135deg,#24466e,#12263f);color:var(--gold-l);border:1px solid rgba(233,210,138,.7);border-radius:7px}
.herotags{margin-top:7px;display:flex;flex-wrap:wrap;gap:6px}
.herotags span{font-size:11.5px;font-weight:800;color:#7a5a10;background:linear-gradient(180deg,#fdf3d0,#f7e6b4);
 border:1px solid #d9c48a;border-radius:99px;padding:2px 10px}
.profile .meta{font-size:12.5px;color:#7a6a4d}
.promo{background:linear-gradient(180deg,#fdf8e8,#f7edcb);border:1px solid #d9c48a;border-radius:12px}
.promo button{background:linear-gradient(180deg,#2c5a8f,#16324f);border:1px solid var(--gold);border-bottom:4px solid #0d2036;
 color:#ffe9bd;border-radius:11px;padding:12px 0;letter-spacing:3px}
.promo button:active{transform:translateY(2px);border-bottom-width:2px}
/* 账号条 */
#acctBar{margin-top:12px;padding:10px 14px!important}
#acctBarBtn{width:auto;padding:8px 18px!important}
/* 通用面板：宣纸金边 */
.card{background:linear-gradient(175deg,#fffef9,#fbf4e1);border:1px solid #ddc992;border-radius:16px;
 padding:15px 16px;margin-top:13px;box-shadow:0 10px 24px rgba(80,55,18,.13),inset 0 3px 0 rgba(201,161,59,.75)}
.card h2{font-size:16.5px;font-weight:900;color:#3a2410;letter-spacing:4px;margin-bottom:12px;
 border-left:5px solid var(--red);padding-left:9px;line-height:1.25}
.card h2:after{content:'';display:block;height:1px;margin-top:7px;margin-left:-14px;
 background:linear-gradient(90deg,rgba(201,161,59,.85),rgba(201,161,59,0))}
/* 属性条 */
.stats{gap:11px 18px}
.stat .row{font-size:13px;font-weight:700;color:#5c4a2a;align-items:center}
.stat .row span{display:inline-flex;align-items:center;gap:5px}
.stat .row svg{width:15px;height:15px;stroke:#a87f24}
.stat .row b{background:linear-gradient(180deg,#fdf3d0,#f3dfa4);border:1px solid #d9c48a;color:#7a5a10;
 border-radius:99px;padding:0 8px;font-size:12px;line-height:19px;min-width:34px;text-align:center}
.stat .bar{height:11px;background:#eadfc2;border:1px solid #ddc992;box-shadow:inset 0 2px 4px rgba(80,55,18,.22)}
.stat .fill{background:linear-gradient(180deg,rgba(255,255,255,.55),rgba(255,255,255,0) 45%),linear-gradient(90deg,#16324f,#2c5a8f 55%,#57a7e8);
 box-shadow:inset 0 -2px 3px rgba(0,0,0,.22)}
.stat.warn .fill{background:linear-gradient(180deg,rgba(255,255,255,.5),rgba(255,255,255,0) 45%),linear-gradient(90deg,#8f1d22,#e05252)}
.moneyline .box{background:linear-gradient(180deg,#fdf8e8,#f7edcb);border:1px solid #ddc992;border-radius:12px}
.moneyline .k{color:#8a6d2f;font-weight:800;letter-spacing:1px}
.moneyline .v{color:#3a2410;font-family:"Songti SC","STSong",serif}
.riskline{border:1px solid rgba(0,0,0,.08)}
/* 人物立绘卡 */
.rels{gap:10px}
.relcard{gap:11px;background:linear-gradient(160deg,#fffef9,#f7edcb);border:1px solid #ddc992;border-radius:15px;
 padding:10px 12px;box-shadow:0 6px 16px rgba(80,55,18,.12)}
.relcard .avwrap{width:54px!important;height:54px!important;border:2px solid var(--gold);border-radius:14px;flex:none}
.relcard .rn{font-size:14.5px;color:#3a2410}
.relcard .rt{font-size:11.5px}
.relcard .rbar{width:100%;height:7px;background:#eadfc2;border:1px solid #ddc992}
.relcard .rfill{background:linear-gradient(180deg,rgba(255,255,255,.55),rgba(255,255,255,0) 45%),linear-gradient(90deg,#a87f24,#e3c266)}
.relcard .rtag{display:inline-block;margin-top:5px;font-size:10.5px;font-weight:800;color:#8f1d22;
 background:#fbe9e4;border:1px solid #eec9bd;border-radius:99px;padding:1px 8px}
.whorow{background:linear-gradient(160deg,#fffef9,#f7edcb);border:1px solid #ddc992;border-radius:15px;box-shadow:0 6px 16px rgba(80,55,18,.10)}
.whorow .avwrap{width:56px!important;height:56px!important;border:2px solid var(--gold);border-radius:14px}
/* 行动任务卡 */
.actions{gap:11px}
.act{position:relative;border:1px solid #ddc992;border-bottom:4px solid #cbb276;border-radius:16px;
 background:linear-gradient(165deg,#fffef9,#faf0d4);padding:13px 12px 11px;box-shadow:0 7px 16px rgba(80,55,18,.12)}
.act:active{transform:translateY(2px);border-bottom-width:2px}
.act .aic{display:flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;
 background:radial-gradient(circle at 32% 28%,#fff6da,#f3dfa4 70%);border:1.5px solid var(--gold);
 box-shadow:0 4px 10px rgba(160,120,20,.28);margin-bottom:8px}
.act .aic svg{width:22px;height:22px;stroke:#8a5f10}
.act .t{font-size:15.5px;font-weight:900;color:#3a2410;letter-spacing:1px}
.act .d{font-size:11.5px;color:#8a7550}
.act .eff{color:#b3540a;font-weight:800}
.nextbtn{background:linear-gradient(180deg,#c92a30,#8f1d22);color:#ffe9bd;border:1px solid var(--gold);
 border-bottom:6px solid #5d0e13;border-radius:15px;padding:16px 0;font-size:18px;letter-spacing:5px;
 box-shadow:0 12px 26px rgba(143,29,34,.38)}
.nextbtn:active{transform:translateY(3px);border-bottom-width:3px;box-shadow:0 6px 16px rgba(143,29,34,.35)}
.nextbtn:disabled{background:linear-gradient(180deg,#d8cba6,#bfb088);color:#fff8e6;border-color:#cbb276;border-bottom-color:#a08c5c;box-shadow:none}
/* 动态与底部按钮 */
.logbox{font-size:13px}
.logbox>div{padding:5px 2px;border-bottom:1px dashed #e8d9b4}
.logbox>div:last-child{border-bottom:none}
.headbtns button{border:1px solid #ddc992;border-bottom:4px solid #cbb276;border-radius:13px;
 background:linear-gradient(180deg,#fffef9,#f7edcb);color:#5c4a2a;padding:12px 0}
.headbtns button:active{transform:translateY(2px);border-bottom-width:2px}
.foot{color:#a08c5c;letter-spacing:1px}
/* 底部五栏导航 */
.dock{display:none!important}
.tabbar{position:fixed;left:0;right:0;bottom:0;z-index:60;width:min(560px,100%);margin:0 auto;
 display:grid;grid-template-columns:repeat(5,1fr);
 background:rgba(255,252,242,.90);backdrop-filter:blur(18px) saturate(1.5);-webkit-backdrop-filter:blur(18px) saturate(1.5);
 border-top:1.5px solid rgba(201,161,59,.75);border-radius:20px 20px 0 0;
 box-shadow:0 -12px 32px rgba(80,55,18,.26);padding:7px 6px calc(6px + env(safe-area-inset-bottom))}
.tabbar button{border:none;background:none;font-family:inherit;cursor:pointer;position:relative;
 padding:5px 0 3px;border-radius:14px;color:#8a7550;min-height:56px}
.tabbar .tic{display:flex;align-items:center;justify-content:center;width:44px;height:32px;margin:0 auto;border-radius:99px;transition:all .18s}
.tabbar .tic svg{width:24px;height:24px;stroke:#a08c5c;transition:all .18s}
.tabbar .tlb{display:block;font-size:11.5px;font-weight:800;letter-spacing:3px;margin-top:2px}
.tabbar button.on{color:#8f1d22}
.tabbar button.on .tic{background:linear-gradient(180deg,#c92a30,#8f1d22);box-shadow:0 6px 14px rgba(143,29,34,.4)}
.tabbar button.on .tic svg{stroke:#ffe9bd}
.tabbar .bdg{position:absolute;top:1px;right:calc(50% - 27px);background:#e02b20;color:#fff;font-size:10px;font-weight:800;
 border-radius:99px;min-width:17px;height:17px;line-height:17px;padding:0 4px;border:1.5px solid #fffdf6}
/* 分组入口页 */
.entrygrid{display:grid;grid-template-columns:repeat(4,1fr);gap:13px 8px;margin-top:16px}
.entry{border:none;background:none;font-family:inherit;cursor:pointer;padding:2px 0;color:#4a3a20}
.entry .eic{display:flex;align-items:center;justify-content:center;width:56px;height:56px;margin:0 auto;border-radius:50%;
 background:radial-gradient(circle at 32% 26%,#fffdf2,#f7e6b4 72%);border:1.5px solid var(--gold);
 box-shadow:0 7px 16px rgba(160,120,20,.26),inset 0 -3px 6px rgba(160,120,20,.18);transition:transform .1s}
.entry:active .eic{transform:scale(.93)}
.entry .eic svg{width:27px;height:27px;stroke:#8a5f10}
.entry .elb{display:block;font-size:12px;font-weight:800;margin-top:6px;letter-spacing:1px;line-height:1.3}
.grouphead{display:flex;align-items:center;gap:10px}
.grouphead .gic{display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:50%;
 background:linear-gradient(180deg,#c92a30,#8f1d22);border:1.5px solid var(--gold);box-shadow:0 7px 16px rgba(143,29,34,.35)}
.grouphead .gic svg{width:24px;height:24px;stroke:#ffe9bd}
/* 弹窗与按钮 */
.overlay{background:rgba(26,18,8,.66);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
.sheet{background:linear-gradient(178deg,#fffef9,#faf1da);border:1px solid #d9c48a;border-bottom:none;
 border-radius:24px 24px 0 0;box-shadow:0 -18px 50px rgba(0,0,0,.4),inset 0 3px 0 var(--gold)}
.sheet.navy{background:linear-gradient(172deg,#0e2138,#1d3a5f 58%,#24466e);border-color:var(--gold);
 box-shadow:0 -18px 50px rgba(0,0,0,.5),inset 0 3px 0 var(--gold)}
.sheet h2{font-weight:900;letter-spacing:2px;color:#3a2410}
.sheet.navy h2{color:#ffe9bd}
.sheet .kicker{letter-spacing:4px}
.opt{border:1px solid #b9c9dc;border-bottom:4px solid #8fa9c4;border-radius:14px;
 background:linear-gradient(180deg,#ffffff,#eef4fb);box-shadow:0 5px 13px rgba(29,58,95,.12)}
.opt:active{transform:translateY(2px);border-bottom-width:2px}
.opt.primary{background:linear-gradient(180deg,#c92a30,#8f1d22);border-color:var(--gold);border-bottom:5px solid #5d0e13;color:#ffe9bd;letter-spacing:2px}
.opt.gold{background:linear-gradient(180deg,#ecd27e,#c9a13b);border-color:#a87f24;border-bottom:5px solid #8a5f10;color:#3a2a05}
.chip{border:1px solid #ddc992;border-bottom:3px solid #cbb276;background:linear-gradient(180deg,#fffef9,#f7edcb)}
.chip:active{transform:translateY(1px)}
.chip.sel{background:linear-gradient(180deg,#2c5a8f,#16324f);border-color:var(--gold);color:#ffe9bd}
.talent{border:1px solid #ddc992;border-bottom:4px solid #cbb276;border-radius:15px;background:linear-gradient(165deg,#fffef9,#faf0d4)}
.talent.sel{border-color:#c92a30;background:linear-gradient(165deg,#fff6f2,#fbe9e4)}
.field label{color:#7a5a10;letter-spacing:2px}
.field input{border:1.5px solid #ddc992;background:#fffef9;border-radius:12px}
.field input:focus{border-color:var(--gold);box-shadow:0 0 0 3px rgba(201,161,59,.22)}
.post{border:1px solid #ddc992;border-bottom:3px solid #cbb276;border-radius:14px;background:linear-gradient(165deg,#fffef9,#faf0d4)}
.board li{border-bottom:1px dashed #e8d9b4}
.toast{background:linear-gradient(180deg,rgba(36,48,72,.97),rgba(18,30,48,.97));border:1px solid rgba(233,210,138,.65);color:#ffe9bd}
/* 标题屏 */
.titlescreen{position:relative;margin:-6px -4px 4px;border-radius:20px;overflow:hidden;
 background:linear-gradient(180deg,#7fb6dd 0%,#bcd7ea 34%,#e9e2c8 62%,#d9c48a 100%);
 border:1px solid #d9c48a;box-shadow:0 16px 36px rgba(80,55,18,.3);padding:30px 20px 22px;text-align:center}
.titlescreen .tscene{position:absolute;left:0;right:0;bottom:0;width:100%;height:150px;opacity:.95}
.titlescreen .bigtitle{position:relative;font-size:52px;font-weight:900;letter-spacing:12px;color:#6d1218;
 text-shadow:0 2px 0 #ffe9bd,0 5px 14px rgba(93,14,19,.35);margin:8px 0 2px;text-indent:12px}
.titlescreen .subtitle{position:relative;font-size:13px;font-weight:800;letter-spacing:6px;color:#5c4a2a;text-indent:6px}
.titlescreen .sealstamp{position:absolute;top:18px;right:18px;width:44px;height:44px;border-radius:8px;
 background:linear-gradient(160deg,#c92a30,#8f1d22);color:#ffe9bd;font-family:"Songti SC","STSong",serif;
 font-size:15px;font-weight:900;line-height:1.15;display:flex;align-items:center;justify-content:center;
 transform:rotate(4deg);box-shadow:0 6px 14px rgba(143,29,34,.45);letter-spacing:1px}
.titlescreen .tsbtns{position:relative;margin-top:118px;display:flex;flex-direction:column;gap:10px}
.titlescreen .tsnote{position:relative;margin-top:12px;font-size:12px;color:#6b5a2e;line-height:1.7}
@media (max-width:400px){
 .entrygrid{grid-template-columns:repeat(4,1fr);gap:11px 4px}
 .entry .eic{width:50px;height:50px}.entry .eic svg{width:24px;height:24px}
 .titlescreen .bigtitle{font-size:42px;letter-spacing:9px}
 .scene{height:150px}.profile .avwrap{width:66px!important;height:66px!important}
 .res{font-size:11.5px}.res b{font-size:12.5px}
}
@media (min-width:700px){.wrap{max-width:600px}.tabbar{width:600px}}

/* ===== v12.1 浮层关闭体系 + 截图瑕疵修复 ===== */
.sheet{position:relative}
.sheetClose{position:sticky;top:0;float:right;z-index:999;width:44px;height:44px;min-width:44px;
 margin:-8px -6px 6px 10px;border-radius:50%;cursor:pointer;padding:0;
 background:linear-gradient(180deg,#24466e,#12263f);border:1.5px solid var(--gold);
 color:#ffe9bd;font-size:19px;font-weight:900;line-height:1;font-family:inherit;
 box-shadow:0 6px 16px rgba(18,38,63,.45),inset 0 1px 0 rgba(255,233,189,.5)}
.sheetClose:active{transform:scale(.92)}
.sheet h2,.sheet .kicker{padding-right:54px}
.sheet .grouphead h2,.sheet .grouphead .kicker{padding-right:0}
.groupBack{flex:none;width:44px;height:44px;border-radius:50%;cursor:pointer;padding:0;
 background:linear-gradient(180deg,#24466e,#12263f);border:1.5px solid var(--gold);
 color:#ffe9bd;font-size:24px;font-weight:900;line-height:1;font-family:inherit;
 box-shadow:0 6px 16px rgba(18,38,63,.4)}
.groupBack:active{transform:scale(.92)}
.tabbar{z-index:100}
.overlay{padding-bottom:calc(76px + env(safe-area-inset-bottom));box-sizing:border-box}
.sheet{max-height:calc(94dvh - 76px)}
/* 场景文字加底衬，不再被楼体遮挡 */
.scene .scenetag{left:12px;bottom:12px;z-index:2;background:rgba(18,38,63,.74);
 border:1px solid rgba(233,210,138,.85);border-radius:99px;padding:6px 13px 6px 17px;
 text-shadow:0 1px 4px rgba(0,0,0,.6)}
/* 主角卡不再上拉压住账号卡 */
.profile{margin-top:12px}
#acctBar{position:relative;z-index:1}

/* ===== v13 深色沉浸风：深青墨绿 + 金字 + 夜景场景（学浮社视觉语言） ===== */
:root{--teal:#0a2e26;--teal2:#0d3b30;--teal3:#11503f;--gold:#d9b45b;--gold-l:#f0d98c;
 --cream:#f5eeda;--dim:#b9c9bd;--green:#1d9e6b;--green-d:#0f6b46}
html{background:#04140f}
body{font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;color:var(--cream);
 background:linear-gradient(180deg,#06231b 0%,#041a14 34%,#03120e 70%,#020d0a 100%);
 padding-bottom:calc(96px + env(safe-area-inset-bottom))}
.nightbg{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden}
.nightbg svg{position:absolute;left:50%;transform:translateX(-50%);bottom:0;width:max(900px,100vw);height:46vh;opacity:.9}
.nightbg .tw{animation:tw13 2.8s ease-in-out infinite}
.nightbg .tw2{animation:tw13 3.9s ease-in-out infinite reverse}
@keyframes tw13{0%,100%{opacity:.25}50%{opacity:1}}
.wrap{position:relative;z-index:1;max-width:560px}
h1,h2,.sheet h2,.card h2,.nextbtn,.titlescreen .bigtitle,.topname .tn,.profile .name,.moneyline .v,.scene .scenetag{
 font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;font-weight:900}
/* 顶部 HUD 信息牌 */
.topbar{position:sticky;top:0;z-index:55;margin:0 -12px;padding:12px 14px 11px;color:#fff;
 background:linear-gradient(160deg,rgba(10,46,38,.94),rgba(6,32,26,.94) 60%,rgba(4,24,19,.96));
 backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
 border-bottom:1px solid rgba(217,180,91,.85);box-shadow:0 10px 28px rgba(0,0,0,.55)}
.topname .tn{font-size:18px;letter-spacing:2px;color:#fff}
.topname .tr{color:var(--gold-l);font-weight:800}
.topbar h1{color:#fff}
.topbar h1 .turn{color:var(--gold-l)}
.topbar .unit{color:var(--gold-l);font-weight:800;font-size:13px}
.res{background:rgba(4,26,20,.72);border:1px solid rgba(217,180,91,.55);color:var(--dim)}
.res b{color:var(--gold-l);font-size:14px}
.res svg{stroke:var(--gold)}
.hudquick{position:absolute;right:10px;top:64px;display:flex;flex-direction:column;gap:6px;z-index:56}
.hudquick button{position:relative;border:1px solid rgba(217,180,91,.6);background:rgba(13,59,48,.88);color:var(--cream);
 border-radius:9px;padding:6px 10px;font-family:inherit;font-size:12px;font-weight:800;letter-spacing:1px;cursor:pointer;min-width:58px}
.hudquick button.main{background:linear-gradient(180deg,#23b57a,#12805a);border-color:rgba(240,217,140,.8);color:#fff}
.hudquick button:active{transform:scale(.95)}
.hudquick .hbdg{position:absolute;top:-6px;right:-6px;background:#e02b20;color:#fff;font-size:10px;font-weight:900;
 border-radius:99px;min-width:17px;height:17px;line-height:17px;padding:0 4px;border:1.5px solid #06231b}
/* 场景头图转夜景 */
.scene{background:#04140f;height:186px}
.scene svg{filter:brightness(.52) saturate(.85) hue-rotate(-14deg) contrast(1.08)}
.scene:after{content:'';position:absolute;inset:0;pointer-events:none;
 background:linear-gradient(180deg,rgba(4,20,15,.12),rgba(4,20,15,0) 42%,rgba(3,16,12,.88) 96%)}
.scene .scenetag{background:rgba(4,26,20,.82);border:1px solid rgba(217,180,91,.8);color:var(--gold-l);z-index:2}
/* 主角档案：中央立绘 + 金边信息牌 + 两侧纵排按钮 */
.profile{position:relative;z-index:3;margin-top:-46px;text-align:center;
 background:linear-gradient(175deg,rgba(13,59,48,.88),rgba(7,38,30,.92));
 backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
 border:1px solid rgba(217,180,91,.85);border-radius:14px;padding:16px 64px 14px;
 box-shadow:0 18px 40px rgba(0,0,0,.55),inset 0 1px 0 rgba(240,217,140,.35)}
.profile .phead{flex-direction:column;gap:9px;align-items:center}
.profile .avwrap{width:104px!important;height:104px!important;border:2.5px solid var(--gold);border-radius:14px;
 box-shadow:0 12px 30px rgba(0,0,0,.6),0 0 0 4px rgba(217,180,91,.18)}
.profile .name{font-size:24px;letter-spacing:3px;color:#fff}
.profile .rank{background:linear-gradient(180deg,#23b57a,#12805a);border:1px solid rgba(240,217,140,.85);color:#fff}
.profile .grade{background:rgba(4,26,20,.85);color:var(--gold-l);border:1px solid rgba(217,180,91,.7)}
.profile .meta{color:var(--dim)}
.profile .meta b{color:var(--gold-l)}
.herotags{justify-content:center}
.herotags span{color:var(--gold-l);background:rgba(4,26,20,.7);border:1px solid rgba(217,180,91,.55)}
.promo{background:rgba(4,26,20,.66);border:1px dashed rgba(217,180,91,.6);color:var(--cream);text-align:left}
.promo button{background:linear-gradient(180deg,#23b57a,#12805a);border:1px solid rgba(240,217,140,.85);
 border-bottom:4px solid var(--green-d);color:#fff}
.sidebtns{position:absolute;top:14px;display:flex;flex-direction:column;gap:7px;z-index:4}
.sidebtns.l{left:8px}.sidebtns.r{right:8px}
.sidebtns button{border:1px solid rgba(217,180,91,.55);background:rgba(4,26,20,.78);color:var(--cream);
 border-radius:9px;padding:7px 0;width:48px;font-family:inherit;font-size:11.5px;font-weight:800;letter-spacing:1px;cursor:pointer}
.sidebtns button:active{background:var(--teal3);transform:scale(.95)}
/* 胶囊标签页 */
.capsuletabs{display:flex;gap:7px;margin-top:13px}
.capsuletabs button{flex:1;border:1px solid rgba(217,180,91,.5);background:rgba(10,46,38,.72);color:var(--dim);
 border-radius:99px;padding:9px 0;font-family:inherit;font-size:13.5px;font-weight:900;letter-spacing:2px;cursor:pointer}
.capsuletabs button.on{background:linear-gradient(180deg,#23b57a,#12805a);color:#fff;border-color:rgba(240,217,140,.9);
 box-shadow:0 6px 16px rgba(18,128,90,.45)}
/* 通用面板深青半透明金边 */
.card{background:linear-gradient(175deg,rgba(13,59,48,.84),rgba(7,38,30,.88));
 backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
 border:1px solid rgba(217,180,91,.55);border-radius:12px;
 box-shadow:0 14px 32px rgba(0,0,0,.5),inset 0 1px 0 rgba(240,217,140,.22)}
.card h2{color:#fff;letter-spacing:3px;border-left:5px solid var(--gold)}
.card h2:after{background:linear-gradient(90deg,rgba(217,180,91,.8),rgba(217,180,91,0))}
#acctBar{color:var(--cream)}
/* 属性条 */
.stat .row{color:var(--cream)}
.stat .row svg{stroke:var(--gold)}
.stat .row b{background:rgba(4,26,20,.8);border:1px solid rgba(217,180,91,.6);color:var(--gold-l)}
.stat .bar{background:rgba(2,14,10,.85);border:1px solid rgba(217,180,91,.35)}
.stat .fill{background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(255,255,255,0) 45%),linear-gradient(90deg,#12805a,#23b57a 55%,#d9b45b)}
.stat.warn .fill{background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(255,255,255,0) 45%),linear-gradient(90deg,#7d161c,#e05252)}
.moneyline .box{background:rgba(4,26,20,.66);border:1px solid rgba(217,180,91,.45)}
.moneyline .k{color:var(--dim)}
.moneyline .v{color:var(--gold-l)}
.risk-low{background:rgba(18,128,90,.28);color:#178A4C}.risk-mid{background:rgba(217,180,91,.22);color:var(--gold-l)}
.risk-high{background:rgba(224,138,30,.25);color:#ffb35c}.risk-max{background:rgba(192,22,29,.3);color:#D64550}
/* 人物卡 */
.relcard{background:linear-gradient(160deg,rgba(17,80,63,.75),rgba(7,38,30,.85));border:1px solid rgba(217,180,91,.5)}
.relcard .rn{color:#fff}.relcard .rt{color:var(--dim)}
.relcard .rbar{background:rgba(2,14,10,.85);border:1px solid rgba(217,180,91,.35)}
.relcard .rtag{color:var(--gold-l);background:rgba(4,26,20,.75);border:1px solid rgba(217,180,91,.55)}
.whorow{background:linear-gradient(160deg,rgba(17,80,63,.75),rgba(7,38,30,.85));border:1px solid rgba(217,180,91,.5)}
.whorow .wq{color:var(--cream)}.whorow .wn{color:var(--gold-l)}
/* 行动卡与主按钮 */
.act{border:1px solid rgba(217,180,91,.5);border-bottom:4px solid rgba(15,107,70,.9);border-radius:12px;
 background:linear-gradient(165deg,rgba(17,80,63,.8),rgba(7,38,30,.9));box-shadow:0 8px 20px rgba(0,0,0,.45)}
.act .aic{background:radial-gradient(circle at 32% 28%,rgba(240,217,140,.35),rgba(4,26,20,.85) 72%);border:1.5px solid var(--gold)}
.act .aic svg{stroke:var(--gold-l)}
.act .t{color:#fff}.act .d{color:var(--dim)}.act .eff{color:var(--gold-l)}
.nextbtn{background:linear-gradient(180deg,#26c282,#12805a);color:#fff;border:1px solid rgba(240,217,140,.9);
 border-bottom:6px solid var(--green-d);border-radius:12px;box-shadow:0 14px 30px rgba(18,128,90,.5)}
.nextbtn:active{box-shadow:0 6px 16px rgba(18,128,90,.45)}
.nextbtn:disabled{background:linear-gradient(180deg,#3a4a42,#2a3831);color:#9db3a6;border-color:rgba(217,180,91,.3);border-bottom-color:#1c2822}
.logbox{color:var(--cream)}
.logbox>div{border-bottom:1px dashed rgba(217,180,91,.3)}
.logbox .lt{color:#8fa89a}.logbox .good{color:#178A4C}.logbox .bad{color:#D64550}.logbox .gold{color:var(--gold-l)}
.headbtns button{border:1px solid rgba(217,180,91,.5);border-bottom:4px solid rgba(15,107,70,.9);border-radius:11px;
 background:rgba(10,46,38,.8);color:var(--cream)}
.foot{color:#7d968a}
/* 五栏导航 */
.tabbar{background:rgba(5,28,22,.92);border-top:1px solid rgba(217,180,91,.8);
 box-shadow:0 -14px 36px rgba(0,0,0,.6)}
.tabbar button{color:#8fa89a}
.tabbar .tic svg{stroke:#8fa89a}
.tabbar button.on{color:var(--gold-l)}
.tabbar button.on .tic{background:linear-gradient(180deg,#23b57a,#12805a);box-shadow:0 6px 16px rgba(18,128,90,.55)}
.tabbar button.on .tic svg{stroke:#fff}
.tabbar .bdg{border-color:#06231b}
.entry{color:var(--cream)}
.entry .eic{background:radial-gradient(circle at 32% 26%,rgba(240,217,140,.32),rgba(4,26,20,.9) 74%);border:1.5px solid var(--gold)}
.entry .eic svg{stroke:var(--gold-l)}
.grouphead .gic{background:linear-gradient(180deg,#23b57a,#12805a);border:1.5px solid var(--gold)}
.grouphead .gic svg{stroke:#fff}
/* 弹窗深青金边 */
.overlay{background:rgba(1,10,8,.72)}
.sheet{background:linear-gradient(178deg,rgba(13,59,48,.97),rgba(6,32,26,.98));
 border:1px solid rgba(217,180,91,.8);border-bottom:none;border-radius:18px 18px 0 0;color:var(--cream);
 box-shadow:0 -20px 54px rgba(0,0,0,.65),inset 0 2px 0 rgba(240,217,140,.5)}
.sheet.navy{background:linear-gradient(172deg,#0a2e26,#0d3b30 58%,#11503f);border-color:var(--gold);color:var(--cream)}
.sheet h2{color:#fff;letter-spacing:1px}
.sheet.navy h2{color:#fff}
.sheet .kicker{color:var(--gold-l)}
.sheet p{color:var(--cream)}
.sheet.navy p{color:var(--cream)}
.sheet .delta{background:rgba(4,26,20,.7);border:1px solid rgba(217,180,91,.4);color:var(--cream)}
.sheet.navy .delta{background:rgba(4,26,20,.7);color:var(--cream)}
.opt{border:1px solid rgba(217,180,91,.55);border-bottom:4px solid rgba(15,107,70,.85);border-radius:11px;
 background:linear-gradient(180deg,rgba(17,80,63,.85),rgba(10,46,38,.92));color:var(--cream)}
.opt:hover{border-color:var(--gold-l)}
.opt:active{background:var(--teal3)}
.opt small{color:var(--dim)}
.opt.primary{background:linear-gradient(180deg,#26c282,#12805a);border-color:rgba(240,217,140,.9);
 border-bottom:5px solid var(--green-d);color:#fff}
.opt.gold{background:linear-gradient(180deg,#ecd27e,#c9a13b);border-color:#a87f24;border-bottom:5px solid #8a5f10;color:#2a2008}
.opt.ghostnavy{border-color:rgba(217,180,91,.6);color:var(--cream)}
.chip{border:1px solid rgba(217,180,91,.5);border-bottom:3px solid rgba(15,107,70,.85);
 background:rgba(10,46,38,.85);color:var(--cream)}
.chip.sel{background:linear-gradient(180deg,#23b57a,#12805a);border-color:rgba(240,217,140,.9);color:#fff}
.talent{border:1px solid rgba(217,180,91,.5);border-bottom:4px solid rgba(15,107,70,.85);
 background:linear-gradient(165deg,rgba(17,80,63,.8),rgba(7,38,30,.9))}
.talent.sel{border-color:var(--gold-l);background:linear-gradient(165deg,rgba(35,181,122,.4),rgba(10,46,38,.92))}
.talent .tt{color:var(--gold-l)}.talent .td{color:var(--dim)}
.field label{color:var(--gold-l)}
.field input{border:1.5px solid rgba(217,180,91,.5);background:rgba(4,26,20,.8);color:#fff;border-radius:11px}
.field input:focus{border-color:var(--gold-l);box-shadow:0 0 0 3px rgba(217,180,91,.25)}
.post{border:1px solid rgba(217,180,91,.5);border-bottom:3px solid rgba(15,107,70,.85);
 background:linear-gradient(165deg,rgba(17,80,63,.8),rgba(7,38,30,.9));color:var(--cream)}
.post .pt{color:#fff}.post .pd{color:var(--dim)}.post .no{color:var(--gold-l)}.post .loc{color:var(--gold-l)}
.post.sel{border-color:var(--gold-l);background:linear-gradient(165deg,rgba(35,181,122,.4),rgba(10,46,38,.92));
 box-shadow:0 0 0 2px rgba(217,180,91,.4)}
.board li{border-bottom:1px dashed rgba(217,180,91,.3);color:var(--cream)}
.board .empty{color:#8fa89a}
.timeline{color:var(--cream)}.timeline b{color:var(--gold-l)}
.finalscore{color:var(--gold-l)}
.prob .big{color:var(--gold-l)}
.factors{color:var(--cream)}
.cityinfo{background:rgba(4,26,20,.7);border:1px solid rgba(217,180,91,.45);color:var(--cream)}
.cityinfo b{color:var(--gold-l)}
.mapbox{background:#07231b;border:1.5px solid rgba(217,180,91,.6)}
.map3d{background:#07231b}
.achcard{background:rgba(10,46,38,.8);border:1.5px solid rgba(217,180,91,.4)}
.achcard.on{background:linear-gradient(170deg,rgba(217,180,91,.35),rgba(10,46,38,.92));border-color:var(--gold)}
.achcard b{color:var(--gold-l)}.achdesc{color:var(--dim)}.achdate{color:var(--gold-l)}
.v9ta{border:1.5px solid rgba(217,180,91,.5);background:rgba(4,26,20,.8);color:#fff}
.facbar,.projbar{background:rgba(2,14,10,.85)}
.toast{background:linear-gradient(180deg,rgba(13,59,48,.97),rgba(6,32,26,.97));
 border:1px solid rgba(217,180,91,.75);color:var(--gold-l)}
.sheetClose,.groupBack{background:linear-gradient(180deg,#11503f,#0a2e26);border:1.5px solid var(--gold);color:var(--gold-l)}
/* 仿真界面保持真实样式，只统一外框 */
.wx,.reddoc,.sms,.notice,.apptable{color:#26303a}
.apptable td{color:#26303a}
.wx{border:1px solid rgba(217,180,91,.55)}
.reddoc{border:1px solid rgba(217,180,91,.7)}
.newsbox{border:1px solid rgba(217,180,91,.6)}
/* 标题屏夜景大桥 */
.titlescreen{background:linear-gradient(180deg,#041a14 0%,#07231b 38%,#0a2e26 68%,#03120e 100%);
 border:1px solid rgba(217,180,91,.85);box-shadow:0 20px 44px rgba(0,0,0,.65)}
.titlescreen .tscene{filter:brightness(.5) saturate(.85) hue-rotate(-14deg)}
.titlescreen .bigtitle{color:#fff;letter-spacing:10px;
 text-shadow:0 0 2px #f0d98c,0 2px 0 rgba(217,180,91,.9),0 6px 22px rgba(0,0,0,.8)}
.titlescreen .subtitle{color:var(--gold-l)}
.titlescreen .tsnote{color:var(--dim)}
@media (max-width:400px){
 .profile{padding:14px 58px 12px}
 .profile .avwrap{width:88px!important;height:88px!important}
 .sidebtns button{width:44px;font-size:11px}
 .hudquick{top:60px}.hudquick button{min-width:52px;padding:5px 7px}
 .scene{height:164px}
}

/* ===== v14 瑕疵修复 + 场景履职 ===== */
/* 修复1：HUD快捷改资源条下方横排，不再绝对定位压住廉政胶囊 */
.hudquick{position:static;flex-direction:row;gap:7px;margin-top:9px;z-index:auto}
.hudquick button{flex:1;min-width:0;padding:7px 6px}
.resbar{position:relative;z-index:1}
/* 修复2：账号卡已移至主角卡之后（JS），层叠归零、间距正常 */
#acctBar{position:relative;z-index:1;margin-top:12px}
.profile{z-index:3}
/* 修复3：场景溢出裁剪 + 标签区不透明底，夜景红旗不再透出残影 */
.scene{overflow:hidden;isolation:isolate}
.scene svg{display:block}
.nightbg svg{opacity:.5}
.capsuletabs{position:relative;z-index:2}
.capsuletabs button{background:rgba(8,38,30,.96)}
.capsuletabs button.on{background:linear-gradient(180deg,#23b57a,#12805a)}
.card{background:linear-gradient(175deg,rgba(13,59,48,.94),rgba(7,38,30,.96))}
/* 场景全屏层 */
.scene14{position:fixed;inset:0;z-index:96;display:none;flex-direction:column;overflow-y:auto;
 background:linear-gradient(180deg,#06231b 0%,#041a14 40%,#020d0a 100%);color:var(--cream);
 padding-bottom:calc(84px + env(safe-area-inset-bottom))}
.scene14.show{display:flex}
.sc14-head{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;
 padding:12px 14px;background:rgba(6,32,26,.96);border-bottom:1px solid rgba(217,180,91,.85);
 backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.sc14-ht{flex:1;min-width:0}
.sc14-kicker{font-size:11.5px;letter-spacing:3px;color:var(--gold-l);font-weight:800}
.sc14-title{font-size:20px;font-weight:900;letter-spacing:2px;color:#fff}
.sc14-close{flex:none;width:44px;height:44px;border-radius:50%;cursor:pointer;padding:0;
 background:linear-gradient(180deg,#11503f,#0a2e26);border:1.5px solid var(--gold);
 color:var(--gold-l);font-size:19px;font-weight:900;font-family:inherit;
 box-shadow:0 6px 16px rgba(0,0,0,.5)}
.sc14-close:active{transform:scale(.92)}
.sc14-body{width:100%;max-width:600px;margin:0 auto;padding:12px 12px 20px}
.sc14-hud{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;justify-content:space-between;
 background:rgba(4,26,20,.88);border:1px solid rgba(217,180,91,.6);border-radius:11px;
 padding:8px 12px;font-size:12.5px;color:var(--dim);margin-bottom:10px}
.sc14-hud b{color:var(--gold-l);font-size:14px}
.sc14-hint{font-size:12.5px;color:var(--dim);line-height:1.7;margin:10px 2px}
.sc14-row{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.scene14 .delta{background:rgba(4,26,20,.8);border:1px solid rgba(217,180,91,.45);color:var(--cream);
 border-radius:11px;padding:11px 13px;font-size:13.5px;line-height:1.8;margin:10px 0}
.scene14 .kicker{font-size:12px;color:var(--gold-l);font-weight:800;letter-spacing:3px}
.scene14 h3{color:#fff;font-size:18px;margin:5px 0 8px;letter-spacing:1px}
.scene14 p{font-size:14px;line-height:1.75}
.sc14-dialog{position:fixed;inset:0;z-index:97;display:flex;align-items:center;justify-content:center;
 background:rgba(1,10,8,.72);padding:18px}
.sc14-dcard{position:relative;width:100%;max-width:520px;max-height:86dvh;overflow-y:auto;
 background:linear-gradient(178deg,rgba(13,59,48,.98),rgba(6,32,26,.99));
 border:1px solid rgba(217,180,91,.85);border-radius:16px;padding:18px 16px 16px;color:var(--cream);
 box-shadow:0 24px 54px rgba(0,0,0,.65)}
.sc14-dclose{position:absolute;top:10px;right:10px;width:40px;height:40px;border-radius:50%;cursor:pointer;
 background:linear-gradient(180deg,#11503f,#0a2e26);border:1.5px solid var(--gold);color:var(--gold-l);
 font-size:17px;font-weight:900;font-family:inherit;z-index:2}
.sc14-dcard h3,.sc14-dcard .kicker{padding-right:48px}
/* 大院走动 */
.yardwrap{position:relative;border:1.5px solid rgba(217,180,91,.7);border-radius:14px;overflow:hidden;
 background:#1c4630;box-shadow:0 16px 36px rgba(0,0,0,.55)}
#yardCv{display:block;width:100%;height:min(58dvh,460px);touch-action:none;cursor:pointer}
.joystick{position:absolute;left:14px;bottom:14px;width:104px;height:104px;border-radius:50%;
 background:rgba(4,26,20,.55);border:1.5px solid rgba(217,180,91,.75);touch-action:none;
 display:flex;align-items:center;justify-content:center}
.joyknob{width:44px;height:44px;border-radius:50%;pointer-events:none;
 background:radial-gradient(circle at 35% 30%,#f0d98c,#12805a 72%);border:1.5px solid var(--gold);
 box-shadow:0 6px 16px rgba(0,0,0,.5)}
.sc14-prompt{margin-top:10px}
.sc14-actbtn{width:100%;border:1px solid rgba(217,180,91,.6);border-bottom:4px solid rgba(15,107,70,.9);
 border-radius:12px;background:linear-gradient(180deg,#26c282,#12805a);color:#fff;
 font-family:inherit;font-size:15.5px;font-weight:900;letter-spacing:1px;padding:14px 10px;cursor:pointer}
.sc14-actbtn:disabled{background:rgba(10,46,38,.85);color:#8fa89a;border-bottom-color:rgba(15,107,70,.5);cursor:default}
/* 中巴车窗 */
.buswin{position:relative;height:228px;border-radius:16px;overflow:hidden;
 border:2px solid rgba(217,180,91,.75);box-shadow:0 16px 36px rgba(0,0,0,.55),inset 0 0 0 6px rgba(30,20,10,.55);
 background:linear-gradient(180deg,#bfe3f2 0%,#e8f3d8 55%,#9dbb7a 100%)}
.bus-sky{position:absolute;inset:0;background:radial-gradient(circle at 82% 16%,rgba(255,240,180,.95),rgba(255,240,180,0) 26%)}
.bus-layer{position:absolute;left:0;width:200%;background-repeat:repeat-x;animation:busSlide14 7s linear infinite}
.bus-layer.far{bottom:52px;height:86px;opacity:.55;
 background-image:linear-gradient(180deg,transparent 34%,#5b7d8a 34%,#5b7d8a 100%);
 background-size:150px 86px;animation-duration:11s}
.bus-layer.near{bottom:40px;height:64px;opacity:.8;
 background-image:linear-gradient(180deg,transparent 42%,#2e6b45 42%,#2e6b45 100%);
 background-size:96px 64px}
@keyframes busSlide14{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.bus-road{position:absolute;left:0;right:0;bottom:0;height:44px;background:#39424a;
 border-top:3px solid #f0d98c}
.bus-road:after{content:'';position:absolute;left:0;right:0;top:20px;height:4px;
 background:repeating-linear-gradient(90deg,#fff 0 34px,transparent 34px 64px);
 animation:busSlide14 1.1s linear infinite}
.bus-place{position:absolute;left:12px;top:12px;background:rgba(4,26,20,.88);color:#fff;
 border:1px solid rgba(217,180,91,.8);border-radius:11px;padding:7px 12px;font-weight:900;letter-spacing:1px}
.bus-place small{display:block;color:var(--gold-l);font-size:11.5px;font-weight:700;margin-top:2px}
.bus-plate{position:absolute;right:12px;top:12px;background:#0d3b30;color:#f0d98c;
 border:1.5px solid var(--gold);border-radius:8px;padding:5px 10px;font-weight:900;letter-spacing:2px}
.bus-seats{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:space-around;pointer-events:none}
.bus-seats span{width:64px;height:42px;border-radius:14px 14px 0 0;
 background:repeating-linear-gradient(45deg,#e6d3a8 0 9px,#d9c48a 9px 18px);
 border:1px solid rgba(90,64,20,.55);box-shadow:0 -4px 12px rgba(0,0,0,.3)}
.bus-prog{position:absolute;left:12px;right:12px;bottom:48px;height:7px;border-radius:99px;
 background:rgba(4,26,20,.55);overflow:hidden}
.bus-prog i{display:block;height:100%;background:linear-gradient(90deg,#23b57a,#f0d98c);transition:width .6s}
/* 会议室 */
.meetroom{border:1.5px solid rgba(217,180,91,.7);border-radius:16px;overflow:hidden;
 background:linear-gradient(180deg,#3a2a1a 0%,#5d1418 46%,#7d161c 100%);
 box-shadow:0 16px 36px rgba(0,0,0,.55);padding:12px 10px 14px;margin-bottom:10px}
.meet-screen{background:linear-gradient(180deg,#f7f3e6,#e9e2cc);color:#26303a;border-radius:10px;
 border:3px solid #2b2b2b;padding:12px 14px;text-align:center;box-shadow:0 10px 24px rgba(0,0,0,.45)}
.meet-screen-k{font-size:11.5px;letter-spacing:3px;color:#a81e24;font-weight:900}
.meet-screen-t{font-size:18px;font-weight:900;letter-spacing:1px;margin-top:4px;line-height:1.45}
.meet-screen-d{font-size:12.5px;color:#5c5340;margin-top:5px;line-height:1.6}
.meet-bubble{margin-top:10px;background:rgba(4,26,20,.9);border:1px solid rgba(217,180,91,.7);
 border-radius:12px;padding:10px 13px;font-size:13.5px;line-height:1.75;color:var(--cream)}
.meet-head{display:flex;align-items:center;gap:10px;justify-content:center;margin-top:12px;color:#fff}
.meet-head .avwrap{border:2px solid var(--gold);border-radius:12px}
.meet-role{font-size:11px;color:#e8d9ae}
.meet-tablewrap{display:grid;grid-template-columns:1fr 92px 1fr;gap:8px;margin-top:10px;align-items:start}
.meet-col{display:flex;flex-direction:column;gap:8px}
.meet-table{min-height:220px;border-radius:14px;display:flex;align-items:center;justify-content:center;
 background:linear-gradient(180deg,#6d4c2f,#4a3018);border:2px solid rgba(217,180,91,.65);
 box-shadow:inset 0 0 0 6px rgba(0,0,0,.22),0 12px 26px rgba(0,0,0,.5)}
.meet-table span{writing-mode:vertical-rl;letter-spacing:4px;color:#f0d98c;font-size:12px;font-weight:800}
.meet-seat{text-align:center;background:rgba(4,26,20,.82);border:1px solid rgba(217,180,91,.45);
 border-radius:12px;padding:8px 4px 7px;transition:transform .18s,border-color .18s,box-shadow .18s}
.meet-seat .avwrap{border:1.5px solid rgba(217,180,91,.7);border-radius:10px}
.meet-seat.hl{border-color:var(--gold-l);transform:scale(1.06);
 box-shadow:0 0 0 2px rgba(240,217,140,.65),0 10px 22px rgba(0,0,0,.5)}
.meet-name{font-size:12.5px;font-weight:900;color:#fff;margin-top:4px}
.meet-vote{min-height:17px;font-size:12px;margin-top:2px}
.vote-yes{color:#178A4C}.vote-no{color:#D64550}
@media (max-width:400px){
 .hudquick button{font-size:11.5px;padding:6px 3px}
 .meet-tablewrap{grid-template-columns:1fr 64px 1fr}
 .bus-seats span{width:52px}
 .joystick{width:92px;height:92px}
}


/* ===== v15 现代浅色 UI：政务蓝白 / 大圆角白卡 / 克制留白 ===== */
:root{--blue:#2563EB;--blue-d:#1D4ED8;--blue-soft:#EAF1FE;--ink:#1A2233;--sub:#6B7686;--weak:#9AA3B2;
 --line:#EEF1F6;--red:#E63946;--bg:#F4F6FA;--shadow:0 4px 24px rgba(30,50,90,.06)}
html{background:var(--bg)}
body{background:var(--bg);color:var(--ink);font-family:-apple-system,"PingFang SC","Microsoft YaHei",system-ui,sans-serif;
 letter-spacing:0;padding-bottom:calc(104px + env(safe-area-inset-bottom))}
.nightbg{display:none!important}
.wrap{max-width:560px;padding:0 16px calc(104px + env(safe-area-inset-bottom))}
@keyframes fadeUp15{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.card,.profile{animation:fadeUp15 .35s ease both}
button{transition:transform .12s ease,background .15s ease}
button:active{transform:scale(.97)}
/* 顶部蓝色横幅 */
.topbar{position:relative;top:auto;z-index:5;margin:0 -16px;padding:20px 20px 44px;color:#fff;border:none;
 background:linear-gradient(135deg,#2E7CF6 0%,var(--blue) 45%,var(--blue-d) 100%);box-shadow:none;border-radius:0 0 28px 28px}
.toprow{display:flex;align-items:center;gap:12px}
#topAvatar .avwrap{border:2.5px solid #fff;border-radius:50%;box-shadow:0 4px 14px rgba(20,50,120,.35)}
.topname .tn{font-size:19px;font-weight:700;letter-spacing:0;color:#fff}
.topname .tr{font-size:12.5px;color:rgba(255,255,255,.85);letter-spacing:0;font-weight:500}
.topbar h1{margin-left:auto;font-size:15px;font-weight:700;letter-spacing:0;color:#fff;text-align:right}
.topbar h1 .turn{display:block;font-size:12px;font-weight:500;color:rgba(255,255,255,.85);letter-spacing:0;margin-top:2px}
.topbar .unit{font-size:12.5px;color:rgba(255,255,255,.85);letter-spacing:0;margin-top:8px;font-weight:500}
/* 资源条白卡悬浮压横幅下沿 */
.resbar{position:relative;z-index:6;display:flex;gap:0;margin:14px -4px -64px;background:#fff;border-radius:20px;
 padding:14px 6px;box-shadow:0 10px 30px rgba(30,50,90,.14)}
.res{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;background:none;border:none;color:var(--sub);
 font-size:11.5px;font-weight:500;padding:0 2px}
.res+.res{border-left:1px solid var(--line)}
.res svg{width:19px;height:19px;stroke:var(--blue)}
.res b{color:var(--ink);font-size:17px;font-weight:800;line-height:1.15}
.res:last-child b{color:var(--red)}
.hudquick{position:relative;z-index:1;display:flex;flex-direction:row;gap:8px;margin:76px 0 0}
.hudquick button{flex:1;position:relative;border:none;background:rgba(255,255,255,.18);color:#fff;border-radius:99px;
 padding:9px 6px;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer}
.hudquick button.main{background:#fff;color:var(--blue-d);font-weight:700}
.hudquick .hbdg{position:absolute;top:-5px;right:-3px;background:var(--red);color:#fff;font-size:10px;font-weight:700;
 border-radius:99px;min-width:17px;height:17px;line-height:17px;padding:0 4px}
/* 场景头图浅色 */
.scene{position:relative;margin:16px 0 0;height:158px;border-radius:20px;overflow:hidden;isolation:isolate;
 background:#DCECFB;box-shadow:var(--shadow)}
.scene svg{width:100%;height:100%;display:block;filter:none}
.scene:after{content:none}
.scene .scenetag{position:absolute;left:14px;bottom:12px;z-index:2;background:rgba(255,255,255,.88);border:none;
 color:var(--blue-d);font-family:inherit;font-size:12.5px;font-weight:700;letter-spacing:2px;
 border-radius:99px;padding:6px 14px;box-shadow:0 4px 14px rgba(30,50,90,.12)}
/* 白卡通用 */
.card,.profile{background:#fff;border:none;border-radius:20px;box-shadow:var(--shadow);
 padding:18px;margin-top:14px;color:var(--ink)}
.card h2{font-size:16px;font-weight:700;color:var(--ink);letter-spacing:0;border:none;padding:0;margin-bottom:14px}
.card h2:after{content:none}
#acctBar{color:var(--ink);margin-top:14px}
#acctBarText{color:var(--sub);font-weight:600}
#acctBarBtn{border:none;background:var(--blue-soft);color:var(--blue-d);border-radius:99px;font-weight:700}
/* 主角卡 */
.profile{position:relative;z-index:3;margin-top:-30px;text-align:left;display:flex;flex-wrap:wrap;column-gap:10px}
.profile .phead{display:flex;gap:14px;align-items:center;flex-direction:row;width:100%}
.profile .avwrap{width:76px!important;height:76px!important;border:none;border-radius:16px;
 box-shadow:0 6px 18px rgba(30,50,90,.14);flex:none}
.profile .name{font-size:21px;font-weight:700;letter-spacing:0;color:var(--ink);font-family:inherit}
.profile .rank{background:var(--blue-soft);color:var(--blue-d);border:none;border-radius:99px;
 font-size:12px;font-weight:700;padding:3px 11px;margin-left:8px}
.profile .grade{background:#F1F4F9;color:var(--sub);border:none;border-radius:99px;
 font-size:12px;font-weight:600;padding:3px 11px;margin-left:6px}
.profile .meta{font-size:13px;color:var(--sub);line-height:1.65;margin-top:6px}
.profile .meta b{color:var(--blue-d)}
.herotags{justify-content:flex-start;margin-top:8px;display:flex;flex-wrap:wrap;gap:6px}
.herotags span{font-size:11.5px;font-weight:600;color:var(--sub);background:#F1F4F9;border:none;
 border-radius:99px;padding:3px 10px}
.promo{width:100%;background:#F7FAFF;border:none;border-radius:14px;padding:12px 14px;margin-top:14px;
 font-size:12.5px;line-height:1.7;color:var(--sub)}
.promo button{width:100%;margin-top:9px;border:none;border-radius:99px;padding:12px 0;cursor:pointer;
 background:linear-gradient(135deg,var(--blue),var(--blue-d));color:#fff;font-family:inherit;
 font-weight:700;font-size:14.5px;letter-spacing:0;box-shadow:0 8px 20px rgba(37,99,235,.28)}
.promo button:active{transform:scale(.97)}
/* 两侧快捷改横排图标宫格 */
.sidebtns{display:contents}
.sidebtns button{flex:1 1 28%;margin-top:12px;border:none;background:none;color:var(--ink);cursor:pointer;
 font-family:inherit;font-size:12.5px;font-weight:600;padding:8px 2px;border-radius:14px;width:auto}
.sidebtns button:before{content:'';display:block;width:44px;height:44px;margin:0 auto 6px;border-radius:50%;
 background:var(--blue-soft)}
.sidebtns button:active{background:#F7FAFF;transform:scale(.97)}
/* iOS 分段控件标签 */
.capsuletabs{position:relative;z-index:2;display:flex;gap:4px;margin-top:14px;background:#E9EEF6;
 border-radius:99px;padding:4px}
.capsuletabs button{flex:1;border:none;background:transparent;color:var(--sub);border-radius:99px;
 padding:9px 4px;font-family:inherit;font-size:13.5px;font-weight:600;cursor:pointer}
.capsuletabs button.on{background:#fff;color:var(--blue-d);font-weight:700;
 box-shadow:0 3px 10px rgba(30,50,90,.12)}
/* 属性 */
.stats{gap:14px 20px}
.stat .row{font-size:13px;font-weight:600;color:var(--ink);align-items:center}
.stat .row span{display:inline-flex;align-items:center;gap:6px}
.stat .row svg{width:16px;height:16px;stroke:var(--blue)}
.stat .row b{background:none;border:none;color:var(--ink);font-size:15px;font-weight:800;padding:0}
.stat .bar{height:7px;background:#EDF1F7;border:none;border-radius:99px;box-shadow:none;overflow:hidden}
.stat .fill{background:linear-gradient(90deg,#5B9BFF,var(--blue));border-radius:99px}
.stat.warn .fill{background:linear-gradient(90deg,#FF8A94,var(--red))}
.moneyline{display:flex;gap:10px;margin-top:16px}
.moneyline .box{flex:1;background:#F7FAFF;border:none;border-radius:16px;padding:12px 6px;text-align:center}
.moneyline .k{font-size:11.5px;color:var(--weak);font-weight:500;letter-spacing:0}
.moneyline .v{font-size:20px;font-weight:800;color:var(--blue-d);font-family:inherit;margin-top:2px}
.moneyline .v.red{color:var(--red)}
.riskline{border:none;border-radius:14px;padding:11px 14px;font-size:13px;font-weight:600;
 display:flex;justify-content:space-between;align-items:center;margin-top:12px}
.risk-low{background:#E8F7EE;color:#178A4C}.risk-mid{background:#FFF4DE;color:#B97A10}
.risk-high{background:#FFEDE0;color:#D96C06}.risk-max{background:#FFE9EB;color:var(--red)}
/* 人脉卡 */
.rels{gap:10px}
.relcard{gap:11px;background:#F7FAFF;border:none;border-radius:16px;padding:10px 12px;box-shadow:none}
.relcard .avwrap{width:50px!important;height:50px!important;border:none;border-radius:14px;flex:none}
.relcard .rn{font-size:14px;font-weight:700;color:var(--ink)}
.relcard .rt{font-size:11.5px;color:var(--weak)}
.relcard .rbar{width:100%;height:6px;background:#E4EBF7;border:none;border-radius:99px;overflow:hidden}
.relcard .rfill{background:linear-gradient(90deg,#5B9BFF,var(--blue));border-radius:99px}
.relcard .rtag{display:inline-block;margin-top:5px;font-size:10.5px;font-weight:600;color:var(--blue-d);
 background:var(--blue-soft);border:none;border-radius:99px;padding:2px 8px}
.whorow{background:#F7FAFF;border:none;border-radius:16px;box-shadow:none;padding:12px 14px}
.whorow .avwrap{width:52px!important;height:52px!important;border:none;border-radius:14px}
.whorow .wq{color:var(--sub);font-style:normal}
.whorow .wn{color:var(--ink);font-weight:700}
/* 行动宫格 + 主按钮 */
.actions{gap:10px}
.act{border:none;background:#F7FAFF;border-radius:16px;padding:14px 12px;text-align:left;cursor:pointer;
 font-family:inherit;box-shadow:none}
.act:active{transform:scale(.97)}
.act .aic{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;
 background:var(--blue-soft);border:none;margin-bottom:9px}
.act .aic svg{width:22px;height:22px;stroke:var(--blue)}
.act .t{font-size:15px;font-weight:700;color:var(--ink);letter-spacing:0}
.act .d{font-size:11.5px;color:var(--weak);margin-top:3px;line-height:1.5}
.act .eff{font-size:11.5px;color:var(--blue-d);font-weight:600;margin-top:4px}
.nextbtn{width:100%;margin-top:16px;border:none;cursor:pointer;font-family:inherit;border-radius:99px;
 background:linear-gradient(135deg,var(--blue),var(--blue-d));color:#fff;font-size:16.5px;font-weight:700;
 letter-spacing:0;padding:16px 0;box-shadow:0 10px 24px rgba(37,99,235,.32)}
.nextbtn:active{transform:scale(.97);box-shadow:0 6px 16px rgba(37,99,235,.3)}
.nextbtn:disabled{background:#D7DEEA;color:#fff;box-shadow:none;cursor:default}
.logbox{font-size:13px;color:var(--sub);line-height:1.7}
.logbox>div{padding:7px 2px;border-bottom:1px solid var(--line)}
.logbox>div:last-child{border-bottom:none}
.logbox .lt{color:var(--weak)}
.logbox .good{color:#178A4C}.logbox .bad{color:var(--red)}.logbox .gold{color:var(--blue-d);font-weight:700}
.headbtns{display:flex;gap:10px;margin-top:14px}
.headbtns button{flex:1;border:none;background:#fff;border-radius:99px;padding:12px 0;font-family:inherit;
 font-size:13.5px;font-weight:600;color:var(--sub);cursor:pointer;box-shadow:var(--shadow)}
.foot{color:var(--weak);letter-spacing:0;font-size:11.5px;margin-top:18px;line-height:1.8}
/* 悬浮底部导航 */
.tabbar{position:fixed;left:50%;transform:translateX(-50%);right:auto;
 bottom:calc(12px + env(safe-area-inset-bottom));z-index:100;width:min(528px,calc(100vw - 28px));
 margin:0;background:rgba(255,255,255,.94);backdrop-filter:blur(16px) saturate(1.4);
 -webkit-backdrop-filter:blur(16px) saturate(1.4);border:none;border-radius:24px;
 box-shadow:0 12px 36px rgba(30,50,90,.16);display:grid;grid-template-columns:repeat(5,1fr);padding:8px 6px}
.tabbar button{border:none;background:none;font-family:inherit;cursor:pointer;position:relative;
 color:var(--weak);padding:4px 0 2px;border-radius:16px}
.tabbar .tic{display:flex;align-items:center;justify-content:center;width:46px;height:30px;margin:0 auto;
 border-radius:99px;transition:all .18s}
.tabbar .tic svg{width:23px;height:23px;stroke:var(--weak);transition:all .18s}
.tabbar .tlb{display:block;font-size:11px;font-weight:600;letter-spacing:0;margin-top:2px}
.tabbar button.on{color:var(--blue-d)}
.tabbar button.on .tic{background:linear-gradient(135deg,var(--blue),var(--blue-d));
 box-shadow:0 6px 16px rgba(37,99,235,.35)}
.tabbar button.on .tic svg{stroke:#fff}
.tabbar .bdg{position:absolute;top:0;right:calc(50% - 26px);background:var(--red);color:#fff;font-size:10px;
 font-weight:700;border:2px solid #fff;border-radius:99px;min-width:18px;height:18px;line-height:14px;padding:0 4px}
/* 五栏分组宫格 */
.entrygrid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px 8px;margin-top:18px}
.entry{border:none;background:none;font-family:inherit;cursor:pointer;padding:2px 0;color:var(--ink)}
.entry .eic{display:flex;align-items:center;justify-content:center;width:56px;height:56px;margin:0 auto;
 border-radius:50%;background:var(--blue-soft);border:none;box-shadow:none;transition:transform .12s}
.entry:active .eic{transform:scale(.93)}
.entry .eic svg{width:26px;height:26px;stroke:var(--blue)}
.entry .elb{display:block;font-size:12px;font-weight:600;margin-top:7px;letter-spacing:0;line-height:1.3}
.grouphead{display:flex;align-items:center;gap:12px}
.grouphead .gic{display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:50%;
 background:var(--blue-soft);border:none}
.grouphead .gic svg{width:23px;height:23px;stroke:var(--blue)}
/* 弹窗 sheet */
.overlay{background:rgba(20,32,56,.45);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);
 padding-bottom:calc(92px + env(safe-area-inset-bottom))}
.sheet{position:relative;background:#fff;border:none;border-radius:24px 24px 0 0;color:var(--ink);
 box-shadow:0 -12px 44px rgba(20,40,80,.18);padding:26px 20px calc(28px + env(safe-area-inset-bottom));
 max-height:calc(94dvh - 92px)}
.sheet:before{content:'';position:absolute;top:9px;left:50%;transform:translateX(-50%);
 width:40px;height:4.5px;border-radius:99px;background:#DDE4EF}
.sheet.navy{background:#fff;color:var(--ink)}
.sheet h2,.sheet.navy h2{font-size:20px;font-weight:700;letter-spacing:0;color:var(--ink);line-height:1.4}
.sheet .kicker{font-size:12px;color:var(--blue);font-weight:700;letter-spacing:1px}
.sheet.navy .kicker{color:var(--red)}
.sheet p,.sheet.navy p{font-size:14.5px;line-height:1.75;color:var(--sub)}
.sheet .delta,.sheet.navy .delta{background:#F7FAFF;border:none;border-radius:14px;padding:12px 14px;
 font-size:13.5px;line-height:1.8;color:var(--sub)}
.sheetClose,.groupBack{background:#F1F4F9;border:none;color:var(--sub);box-shadow:none}
.sheetClose:active,.groupBack:active{transform:scale(.92)}
.opts{margin-top:16px;display:flex;flex-direction:column;gap:10px}
.opt{border:none;background:#F4F7FC;color:var(--ink);border-radius:14px;padding:15px 16px;font-family:inherit;
 font-size:15px;font-weight:600;text-align:left;cursor:pointer;line-height:1.5;min-height:50px}
.opt:active{background:var(--blue-soft);transform:scale(.98)}
.opt small{display:block;font-weight:400;font-size:12px;color:var(--weak);margin-top:2px}
.opt.primary{background:linear-gradient(135deg,var(--blue),var(--blue-d));color:#fff;text-align:center;
 border-radius:99px;box-shadow:0 8px 20px rgba(37,99,235,.28);letter-spacing:0}
.opt.primary small{color:rgba(255,255,255,.85)}
.opt.gold{background:linear-gradient(135deg,var(--blue),var(--blue-d));color:#fff;text-align:center;
 border-radius:99px;box-shadow:0 8px 20px rgba(37,99,235,.28)}
.opt.ghostnavy{background:#F4F7FC;color:var(--sub);text-align:center;border-radius:99px}
.opt:disabled{opacity:.45;cursor:default}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 4px}
.chip{border:none;background:#F4F7FC;color:var(--sub);border-radius:99px;padding:10px 16px;
 font-family:inherit;font-size:14px;font-weight:600;cursor:pointer}
.chip.sel{background:linear-gradient(135deg,var(--blue),var(--blue-d));color:#fff}
.talent{border:none;background:#F7FAFF;border-radius:16px;padding:14px 16px;margin-top:10px;cursor:pointer;
 text-align:left;width:100%;font-family:inherit}
.talent.sel{background:var(--blue-soft);box-shadow:inset 0 0 0 2px var(--blue)}
.talent .tt{font-size:15.5px;font-weight:700;color:var(--ink)}
.talent .td{font-size:12.5px;color:var(--sub);margin-top:2px;line-height:1.55}
.field label{font-size:13px;font-weight:700;color:var(--ink);letter-spacing:0}
.field input{border:1.5px solid #E3EAF4;background:#FBFCFE;border-radius:14px;color:var(--ink)}
.field input:focus{border-color:var(--blue);box-shadow:0 0 0 3px rgba(37,99,235,.15);outline:none}
.post{border:none;background:#F7FAFF;border-radius:16px;padding:13px 14px;color:var(--ink)}
.post .pt{color:var(--ink);font-weight:700}.post .pd{color:var(--weak)}
.post .no{color:var(--blue);font-weight:800}.post .loc{color:var(--blue-d);font-weight:600}
.post.sel{background:var(--blue-soft);box-shadow:inset 0 0 0 2px var(--blue)}
.tag{background:var(--blue-soft);color:var(--blue-d);border-radius:99px;font-weight:700}
.tag.money{background:#FFF4DE;color:#B97A10}.tag.calm{background:#E8F7EE;color:#178A4C}
.tag.hot{background:#FFE9EB;color:var(--red)}.tag.net{background:var(--blue-soft);color:var(--blue-d)}
.board li{border-bottom:1px solid var(--line);color:var(--ink);padding:8px 2px}
.board .empty{color:var(--weak)}
.timeline{color:var(--sub)}.timeline b{color:var(--ink)}
.finalscore{color:var(--blue-d);font-weight:800}
.prob .big{color:var(--blue-d);font-weight:800}
.prob .cap{color:var(--weak);letter-spacing:1px}
.factors{color:var(--sub)}
.factors .plus{color:#178A4C}.factors .minus{color:var(--red)}
.factors .row{border-bottom:1px solid var(--line)}
.cityinfo{background:#F7FAFF;border:none;border-radius:14px;color:var(--sub)}
.cityinfo b{color:var(--ink)}
.mapbox{background:#EAF3E4;border:none;border-radius:20px;box-shadow:var(--shadow)}
.mapwrap{border:none;border-radius:20px;box-shadow:var(--shadow);background:#DCECFB}
.map3d{background:#DCECFB}
.maptools button{border:none;background:rgba(255,255,255,.92);color:var(--blue-d);border-radius:99px;
 box-shadow:0 4px 14px rgba(30,50,90,.14)}
.maptools button:active{background:var(--blue-soft)}
.achcard{background:#F7FAFF;border:none;border-radius:16px;opacity:.65}
.achcard.on{background:var(--blue-soft);opacity:1;box-shadow:none}
.achcard b{color:var(--ink)}.achdesc{color:var(--weak)}.achdate{color:var(--blue-d)}
.v9ta{border:1.5px solid #E3EAF4;background:#FBFCFE;border-radius:14px;color:var(--ink)}
.v9bar{background:#EDF1F7}
.v9tbl th,.v9tbl td{border:1px solid var(--line)}
.v9tbl th{background:#F7FAFF;color:var(--sub)}
.v9tbl tr.me td{background:var(--blue-soft)}
.v9book{background:#fff;border:none;border-radius:16px;box-shadow:var(--shadow);
 font-family:inherit;color:var(--ink)}
.v9dim{color:var(--sub)}
.seasonrow{border-bottom:1px solid var(--line);color:var(--ink)}
.seasonrow.me{background:var(--blue-soft);border-radius:12px}
.facbar,.projbar{background:#EDF1F7}
.toast{background:rgba(26,34,51,.94);border:none;color:#fff;border-radius:99px;
 box-shadow:0 10px 28px rgba(20,40,80,.28)}
/* 仿真界面保持真实样式 */
.wx,.reddoc,.sms,.notice,.apptable{color:#26303a}
.wx{border:none;box-shadow:var(--shadow)}
.reddoc{border:none;box-shadow:var(--shadow)}
.newsbox{border:none;box-shadow:var(--shadow)}
.wxlist{border:none;box-shadow:var(--shadow)}
.wxrow{border-bottom:1px solid var(--line)}
.wxrow:active{background:#F7FAFF}
/* 标题屏浅色 */
.titlescreen{position:relative;margin:0 -4px 4px;border-radius:24px;overflow:hidden;border:none;
 background:linear-gradient(180deg,#EAF3FE 0%,#F7FAFF 55%,#fff 100%);box-shadow:var(--shadow);
 padding:34px 22px 24px;text-align:center}
.titlescreen .tscene{filter:none;opacity:.9}
.titlescreen .bigtitle{position:relative;font-size:46px;font-weight:800;letter-spacing:6px;color:#173A7A;
 font-family:inherit;text-shadow:none}
.titlescreen .subtitle{position:relative;font-size:13px;font-weight:600;letter-spacing:4px;color:var(--sub)}
.titlescreen .sealstamp{background:var(--red);color:#fff;border:none;border-radius:10px}
.titlescreen .tsnote{position:relative;color:var(--weak)}
/* 场景层 HUD 白卡（画面本身保留） */
.scene14{background:var(--bg);color:var(--ink)}
.sc14-head{background:rgba(255,255,255,.94);border-bottom:1px solid var(--line);
 backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.sc14-kicker{color:var(--blue);letter-spacing:1px;font-weight:700}
.sc14-title{color:var(--ink);font-weight:700;letter-spacing:0}
.sc14-close{background:#F1F4F9;border:none;color:var(--sub);box-shadow:none}
.sc14-hud{background:rgba(255,255,255,.92);border:none;border-radius:16px;color:var(--sub);
 box-shadow:var(--shadow);padding:11px 14px}
.sc14-hud b{color:var(--blue-d)}
.sc14-hint{color:var(--weak)}
.scene14 .delta{background:#fff;border:none;border-radius:16px;color:var(--sub);box-shadow:var(--shadow)}
.scene14 .kicker{color:var(--blue);letter-spacing:1px}
.scene14 h3{color:var(--ink);font-weight:700;letter-spacing:0}
.scene14 p{color:var(--sub)}
.sc14-dialog{background:rgba(20,32,56,.45)}
.sc14-dcard{background:#fff;border:none;border-radius:24px;color:var(--ink);
 box-shadow:0 24px 54px rgba(20,40,80,.22)}
.sc14-dclose{background:#F1F4F9;border:none;color:var(--sub)}
.yardwrap{border:none;border-radius:20px;box-shadow:0 12px 32px rgba(30,50,90,.16)}
.joystick{background:rgba(255,255,255,.45);border:1.5px solid rgba(255,255,255,.85)}
.joyknob{background:radial-gradient(circle at 35% 30%,#7FB0FF,var(--blue) 72%);border:1.5px solid #fff;
 box-shadow:0 6px 16px rgba(30,50,90,.35)}
.sc14-actbtn{border:none;border-radius:99px;background:linear-gradient(135deg,var(--blue),var(--blue-d));
 color:#fff;font-weight:700;letter-spacing:0;box-shadow:0 10px 24px rgba(37,99,235,.3)}
.sc14-actbtn:disabled{background:#D7DEEA;color:#fff;box-shadow:none}
.buswin{border:none;border-radius:20px;box-shadow:0 12px 32px rgba(30,50,90,.16)}
.bus-place{background:rgba(255,255,255,.92);color:var(--ink);border:none;border-radius:14px;letter-spacing:0}
.bus-place small{color:var(--blue-d)}
.bus-plate{background:var(--blue-d);color:#fff;border:none;border-radius:8px}
.bus-road{border-top:3px solid #fff}
.bus-prog{background:rgba(255,255,255,.55)}
.bus-prog i{background:linear-gradient(90deg,#5B9BFF,var(--blue))}
.meetroom{border:none;border-radius:20px;box-shadow:0 12px 32px rgba(30,50,90,.16)}
.meet-bubble{background:rgba(255,255,255,.94);border:none;border-radius:16px;color:var(--sub)}
.meet-head{color:#fff}
.meet-head .avwrap{border:2px solid #fff;border-radius:14px}
.meet-role{color:rgba(255,255,255,.85)}
.meet-table{border:2px solid rgba(255,255,255,.35)}
.meet-table span{color:#F3E2B8}
.meet-seat{background:rgba(255,255,255,.94);border:none;border-radius:16px}
.meet-seat .avwrap{border:none;border-radius:12px}
.meet-seat.hl{box-shadow:0 0 0 2.5px var(--blue),0 10px 22px rgba(30,50,90,.3)}
.meet-name{color:var(--ink)}
.vote-yes{color:#178A4C}.vote-no{color:var(--red)}
@media (max-width:400px){
 .wrap{padding:0 12px calc(104px + env(safe-area-inset-bottom))}
 .topbar{margin:0 -12px;padding:18px 16px 42px}
 .profile{padding:16px}
 .profile .avwrap{width:66px!important;height:66px!important}
 .scene{height:140px}
 .res b{font-size:15.5px}
 .hudquick button{font-size:12px;padding:8px 3px}
 .entry .eic{width:52px;height:52px}
 .meet-tablewrap{grid-template-columns:1fr 64px 1fr}
 .bus-seats span{width:52px}
 .joystick{width:92px;height:92px}
}
@media (min-width:700px){.wrap{max-width:600px}.tabbar{width:572px}}

body{background-color:#F4F6FA}
.card,.profile{border-top-left-radius:20px;border-top-right-radius:20px;border-bottom-left-radius:20px;border-bottom-right-radius:20px}
.tabbar{border-top-left-radius:24px;border-top-right-radius:24px;border-bottom-left-radius:24px;border-bottom-right-radius:24px}
.nextbtn{border-top-left-radius:99px;border-top-right-radius:99px;border-bottom-left-radius:99px;border-bottom-right-radius:99px}


/* ===== v16 瑕疵修复：胶囊对比度 / 快捷图标 / 资源条不折行 ===== */
.hudquick button{background:#fff;color:var(--blue-d);font-weight:700;box-shadow:0 6px 18px rgba(30,50,90,.14)}
.hudquick button.main{background:linear-gradient(135deg,var(--blue),var(--blue-d));color:#fff}
.sidebtns button:before{content:none;display:none}
.sidebtns .sic{display:flex;align-items:center;justify-content:center;width:44px;height:44px;margin:0 auto 6px;
 border-radius:50%;background:var(--blue-soft)}
.sidebtns .sic svg{width:22px;height:22px;stroke:var(--blue);display:block}
.entry .eic svg,.act .aic svg,.tabbar .tic svg,.res svg,.stat .row svg{stroke:var(--blue)}
.tabbar button.on .tic svg{stroke:#fff}
.res{white-space:nowrap;min-width:0}
.res .reslab{display:block;font-size:11.5px;color:var(--sub);font-weight:500;white-space:nowrap}
.res .resv{display:flex;align-items:baseline;justify-content:center;gap:1px;white-space:nowrap;line-height:1.15}
.res .resv b{white-space:nowrap}
.res .resunit{font-size:11.5px;color:var(--sub);font-weight:600;white-space:nowrap}
@media (max-width:400px){.res b{font-size:15px}.res .resunit{font-size:10.5px}}
</style>

</head>
<body>
<div class="wrap">
 <div class="topbar">
   <div class="toprow">
     <span id="topAvatar"></span>
     <div class="topname"><div class="tn" id="topName">青云之路</div><div class="tr" id="topRank">现代仕途模拟</div></div>
     <h1>青云之路<span class="turn" id="turnInfo">第 1 回合 · 2026年1月</span></h1>
   </div>
   <div class="unit" id="unitInfo">江州省江州市青溪区委办公室</div>
   <div class="resbar">
     <span class="res"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="6"/><path d="M14.5 5.2A6 6 0 1 1 9 15.5"/><path d="M9 6.5v5"/><path d="M7.2 8h3.6"/></svg><span class="reslab">资金</span><span class="resv"><b id="resMoney">0</b><span class="resunit">万</span></span></span>
     <span class="res"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M21 20c0-2.8-1.6-4.4-4-4.9"/></svg><span class="reslab">人脉</span><span class="resv"><b id="resNet">0</b></span></span>
     <span class="res"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/></svg><span class="reslab">行动</span><span class="resv"><b id="resActs">2 次</b></span></span>
     <span class="res"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg><span class="reslab">廉政</span><span class="resv"><b id="resRisk">低</b></span></span>
   </div>
   <div class="capsules" aria-hidden="true">
     <button data-panel="map">map</button>
     <button data-panel="visit">visit</button>
     <button data-panel="faction">faction</button>
     <button data-panel="team">team</button>
     <button data-panel="money">money</button>
     <button data-panel="projects">projects</button>
     <button data-panel="budget">budget</button>
     <button data-panel="policies">policies</button>
     <button data-panel="committee">committee</button>
     <button data-panel="opinion">opinion</button>
     <button data-panel="patrol">patrol</button>
     <button data-panel="achieve">achieve</button>
     <button data-panel="season">season</button>
     <button data-panel="banquet">banquet</button>
     <button data-panel="rescue">rescue</button>
     <button data-panel="live">live</button>
     <button data-panel="undercover">undercover</button>
     <button data-panel="report">report</button>
     <button data-panel="talk9">talk9</button>
     <button data-panel="econ9">econ9</button>
     <button data-panel="city9">city9</button>
     <button data-panel="talent9">talent9</button>
     <button data-panel="health9">health9</button>
     <button data-panel="speech9">speech9</button>
     <button data-panel="aid9">aid9</button>
     <button data-panel="partner9">partner9</button>
     <button data-panel="bio9">bio9</button>
     <button data-panel="idle9">idle9</button>
     <button data-panel="account">account</button>
     <button data-panel="daily10">daily10</button>
     <button data-panel="moments10">moments10</button>
     <button data-panel="friend10">friend10</button>
     <button data-panel="mentor11">mentor11</button>
     <button data-panel="auction11">auction11</button>
     <button data-panel="beijing11">beijing11</button>
     <button data-panel="exchange11">exchange11</button>
     <button data-panel="titles11">titles11</button>
     <button data-panel="annual11">annual11</button>
     <button data-panel="walk14">walk14</button>
     <button data-panel="bus14">bus14</button>
     <button data-panel="meet14">meet14</button>
     <button data-panel="docs18">docs18</button>
     <button data-panel="check18">check18</button>
     <button data-panel="records18">records18</button>
   </div>
 </div>
 <div class="scene" aria-hidden="true">
  <svg viewBox="0 0 560 172" preserveAspectRatio="xMidYMid slice">
   <defs><linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
    <stop id="skyTop" offset="0" stop-color="#7FB5F2"/><stop id="skyBot" offset="1" stop-color="#EAF3FE"/>
   </linearGradient></defs>
   <rect x="0" y="0" width="560" height="172" fill="url(#skyGrad)"/>
   <circle id="sceneSun" cx="420" cy="34" r="17" fill="#ffe9a8" opacity="0.95"/>
   <g class="cloudmove" fill="#ffffff" opacity="0.85"><ellipse cx="96" cy="34" rx="42" ry="12"/><ellipse cx="126" cy="27" rx="28" ry="10"/></g>
   <g class="cloudmove2" fill="#ffffff" opacity="0.7"><ellipse cx="452" cy="52" rx="48" ry="12"/><ellipse cx="486" cy="45" rx="28" ry="9"/></g>
   <path d="M0 128 L70 84 L132 118 L206 76 L282 116 L356 80 L430 118 L496 88 L560 122 L560 172 L0 172 Z" fill="#CFE3F7" opacity="0.55"/>
   <g fill="#A9C6EE" opacity="0.75"><rect x="14" y="92" width="30" height="80"/><rect x="52" y="72" width="24" height="100"/><rect x="84" y="102" width="34" height="70"/><rect x="442" y="78" width="28" height="94"/><rect x="478" y="98" width="36" height="74"/><rect x="520" y="84" width="26" height="88"/></g>
   <g fill="#DCE9FB" opacity="0.9"><rect x="22" y="104" width="5" height="7"/><rect x="34" y="120" width="5" height="7"/><rect x="59" y="88" width="5" height="7"/><rect x="59" y="108" width="5" height="7"/><rect x="95" y="116" width="5" height="7"/><rect x="451" y="94" width="5" height="7"/><rect x="490" y="112" width="5" height="7"/><rect x="529" y="100" width="5" height="7"/></g>
   <g>
    <rect x="196" y="116" width="168" height="56" fill="#FFFFFF"/>
    <path d="M184 116 L280 80 L376 116 Z" fill="#2563EB"/>
    <rect x="206" y="110" width="148" height="7" fill="#93C5FD"/>
    <g fill="#DCE9FB"><rect x="214" y="124" width="10" height="44"/><rect x="240" y="124" width="10" height="44"/><rect x="266" y="124" width="10" height="44"/><rect x="292" y="124" width="10" height="44"/><rect x="318" y="124" width="10" height="44"/><rect x="340" y="124" width="10" height="44"/></g>
    <rect x="278.5" y="30" width="3" height="54" fill="#64748B"/>
    <g class="flagwave"><path d="M281.5 31 C297 26 310 33 325 29 L325 46 C310 50 297 43 281.5 48 Z" fill="#c0161d"/></g>
   </g>
   <g fill="none" stroke="#93C5FD" stroke-width="2" opacity="0.55">
    <path d="M18 158 a10 10 0 1 1 10-10 a7 7 0 1 0 7 7"/><path d="M64 164 a8 8 0 1 1 8-8 a6 6 0 1 0 6 6"/>
    <path d="M486 160 a10 10 0 1 1 10-10 a7 7 0 1 0 7 7"/><path d="M528 166 a7 7 0 1 1 7-7 a5 5 0 1 0 5 5"/>
   </g>
   <rect x="0" y="168" width="560" height="4" fill="#BFD8F5"/>
  </svg>
  <div class="scenetag">江 州 省 · 青 云 直 上</div>
 </div>
 <div class="card" id="acctBar" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div id="acctBarText" style="font-size:14px;font-weight:700">游客模式（本地存档）</div><button class="opt" id="acctBarBtn" style="width:auto;padding:8px 16px">登录 / 激活</button></div>
 <div id="reviveBanner" role="button" style="display:none;margin-top:12px;padding:16px;border-radius:18px;background:linear-gradient(135deg,#c0161d,#e5484d);color:#fff;font-size:17px;font-weight:800;text-align:center;cursor:pointer;box-shadow:0 10px 26px rgba(192,22,29,.35)">仕途已结束 · 点此恢复</div>
 <div class="profile" id="profile">
   <div class="phead"><span id="heroAvatar"></span><div>
   <span class="name" id="pName">—</span><span class="rank" id="pRank">科员</span><span class="grade" id="pGrade">四级主任科员</span>
   <div class="meta" id="pMeta">—</div><div class="herotags" id="heroTags"></div></div></div>
   <div class="promo" id="promoBox"></div>
 </div>
 <div class="card" id="modeCard" style="display:none"></div>
 <div class="card">
   <h2>个人档案</h2>
   <div class="stats" id="stats"></div>
   <div class="moneyline">
     <div class="box"><div class="k">个人资金（万元）</div><div class="v" id="mMoney">0</div></div>
     <div class="box"><div class="k">综合人脉</div><div class="v" id="mNet">0</div></div>
     <div class="box"><div class="k">本月行动</div><div class="v" id="mActs">2 次</div></div>
   </div>
 </div>
 <div class="card">
   <h2>人脉网络</h2>
   <div class="rels" id="rels"></div>
 </div>
 <div class="card">
   <h2>本月工作安排</h2>
   <div class="actions" id="actions"></div>
   <button class="nextbtn" id="nextBtn">进入下一月</button>
 </div>
 <div class="card">
   <h2>工作动态</h2>
   <div class="logbox" id="logbox"></div>
 </div>
 <div class="headbtns">
   <button id="reviveBtn" style="display:none">恢复仕途</button>
   <button id="resignBtn">辞职下海</button>
   <button id="repairBtn">修复存档</button>
   <button id="restartBtn">重新开始</button>
 </div>
 <div class="foot">纯属虚构 · 江州省为虚构省份<br>廉洁是底线，把柄攒多了巡视组会找上门<br><span id="verTag">青云之路 v20</span></div>
</div>

<nav class="tabbar" id="tabbar" aria-label="主导航">
 <button data-tab="career" class="on"><span class="tic"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 5c4-2 8 2 14 0v9c-6 2-10-2-14 0"/></svg></span><span class="tlb">仕途</span></button>
 <button data-tab="work" class=""><span class="tic"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M3 13h18"/></svg></span><span class="tlb">工作</span></button>
 <button data-tab="map" class=""><span class="tic"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14"/><path d="M15 6v14"/></svg></span><span class="tlb">地图</span></button>
 <button data-tab="social" class=""><span class="tic"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M21 20c0-2.8-1.6-4.4-4-4.9"/></svg></span><span class="tlb">社交</span><span class="bdg" id="wxBadge" style="display:none">0</span></button>
 <button data-tab="mine" class=""><span class="tic"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg></span><span class="tlb">我的</span></button>
</nav>
<div id="errBar" role="alert"><span id="errMsg"></span><button id="errFix" type="button">一键修复并刷新</button><button class="x" id="errClose" type="button" aria-label="关闭">×</button></div>
<div class="overlay" id="overlay"><div class="sheet" id="sheet"></div></div>
<div class="toast" id="toast"></div>
<script>
(function(){
function showErr(msg){
 try{
  var bar=document.getElementById('errBar'),m=document.getElementById('errMsg');
  if(!bar||!m)return;
  m.textContent='页面出现异常：'+String(msg||'未知错误').slice(0,120)+'。可一键清除损坏存档（保留成就图鉴）后刷新。';
  bar.style.display='block';
 }catch(e){}
}
window.__qingyunShowErr=showErr;
function backupBeforeKill193(kill){
  try{
   kill.forEach(function(k,idx){
    try{
     var raw=localStorage.getItem(k);if(!raw)return;
     var obj=JSON.parse(raw);
     var st=(obj&&obj.state&&obj.state.name)?obj.state:obj;
     if(!st||!st.name)return;
     var ts=Date.now()+idx;
     while(localStorage.getItem('qingyun-backup-'+ts))ts++;
     localStorage.setItem('qingyun-backup-'+ts,JSON.stringify({qingyunBackup193:true,savedAt:ts,label:'一键修复删除前自动备份',state:st}));
    }catch(e){}
   });
   var bks=[];
   for(var i=0;i<localStorage.length;i++){var kk=localStorage.key(i);if(kk&&kk.indexOf('qingyun-backup-')===0)bks.push(kk);}
   bks.sort(function(a,b){return (parseInt(b.slice(15),10)||0)-(parseInt(a.slice(15),10)||0);});
   bks.slice(3).forEach(function(k){localStorage.removeItem(k);});
  }catch(e){}
 }
 window.__qyBackupBeforeKill193=backupBeforeKill193;

window.onerror=function(msg,src,line,col,err){
 showErr((err&&err.message)||msg||'脚本错误');
 return false;
};
window.addEventListener('unhandledrejection',function(ev){
 showErr((ev&&ev.reason&&ev.reason.message)||(ev&&ev.reason)||'异步错误');
});
document.addEventListener('DOMContentLoaded',function(){
 var fix=document.getElementById('errFix'),close=document.getElementById('errClose'),bar=document.getElementById('errBar');
 if(close)close.onclick=function(){if(bar)bar.style.display='none';};
 if(fix)fix.onclick=function(){
  try{
   var kill=[];
   for(var i=0;i<localStorage.length;i++){
    var k=localStorage.key(i);
    if(k&&k.indexOf('qingyun-save')===0)kill.push(k);
   }
   backupBeforeKill193(kill);
   kill.forEach(function(k){localStorage.removeItem(k);});
  }catch(e){}
  location.reload();
 };
});

// 看门狗：主脚本若在启动前崩溃/卡死，静态默认值会保留——2秒后自检并保底填充，绝不空白
setTimeout(function(){
 try{
  var nameEl=document.getElementById('pName');
  var statsEl=document.getElementById('stats');
  var overlay=document.getElementById('overlay');
  if(overlay&&overlay.className&&overlay.className.indexOf('show')>=0)return; // 开局弹窗正常打开
  var nameOk=nameEl&&nameEl.textContent&&nameEl.textContent.trim()&&nameEl.textContent.trim()!=='—';
  var statsOk=statsEl&&statsEl.innerHTML&&statsEl.innerHTML.indexOf('stat')>=0;
  if(nameOk&&statsOk)return;
  showErr('游戏启动未完成，档案未能加载');
  var nm='李青云';
  try{
   var raw=localStorage.getItem('qingyun-save-v9');
   var o=raw?JSON.parse(raw):null;
   if(typeof o==='string')o=JSON.parse(o);
   if(o&&o.name)nm=String(o.name);
  }catch(e){}
  if(nameEl)nameEl.textContent=nm;
  var defs=[['🧠 能力',45],['⚙️ 执行力',42],['📚 经验',30],['🔥 魄力',40],['🪷 廉洁',80],['🚩 忠诚',55],['👑 野心',45],['💪 健康',85]];
  if(statsEl)statsEl.innerHTML=defs.map(function(d){
   return '<div class="stat"><div class="row"><span>'+d[0]+'</span><b>'+d[1]+'</b></div><div class="bar"><div class="fill" style="width:'+d[1]+'%"></div></div></div>';
  }).join('');
  var rels=document.getElementById('rels');
  if(rels&&!rels.innerHTML)rels.innerHTML=['赵国梁 · 直属领导','周文斌 · 组织部长','孙浩然 · 同事对手','林小梅 · 配偶','马长青 · 老领导','高铁军 · 纪委干部'].map(function(t){
   return '<div class="relcard"><div><div class="rn">'+t+'</div><div class="rt">档案修复中</div></div></div>';
  }).join('');
  var acts=document.getElementById('actions');
  if(acts&&acts.innerHTML.indexOf('data-act')<0){
   acts.innerHTML='<button class="act" id="wdFix"><div class="t">🛠️ 一键修复存档</div><div class="d">清除损坏存档（保留成就图鉴）并刷新重开</div></button>';
   var b=document.getElementById('wdFix');
   if(b)b.onclick=function(){
    try{var kill=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf('qingyun-save')===0)kill.push(k);}
    backupBeforeKill193(kill);kill.forEach(function(k){localStorage.removeItem(k);});}catch(e){}
    location.reload();
   };
  }
  var log=document.getElementById('logbox');
  if(log&&!log.innerHTML)log.innerHTML='<div>档案加载异常已拦截，点上方「一键修复并刷新」即可恢复游玩。</div>';
 }catch(e){}
},2000);
})();
</script>
<script>
(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var RANKS=['科员','副科长','科长','副局长','局长','副县长','县长','副市长','市长','副省长','省长'];
var GRADES=['四级主任科员','三级主任科员','二级主任科员','一级主任科员','四级调研员','三级调研员','二级调研员','一级调研员','二级巡视员','一级巡视员','省部级正职'];
var LEVELS=['科员级','副科级','正科级','副处级','正处级','副处级','正处级','副厅级','正厅级','副部级','正部级'];
var SALARY=[9,11,13,16,19,23,27,32,38,45,55];
var MINMONTHS=[0,18,24,24,30,30,36,36,42,42,48];
var STATS=[
['cap','能力'],['exe','执行力'],['exp','经验'],['grit','魄力'],
['clean','廉洁'],['loyal','忠诚'],['amb','野心'],['health','健康']
];
var LABEL={cap:'能力',exe:'执行力',exp:'经验',grit:'魄力',clean:'廉洁',loyal:'忠诚',amb:'野心',
health:'健康',net:'人脉',money:'资金',babi:'把柄',child:'子女成才',happy:'家庭幸福',
rL:'领导好感',rO:'组织部长好感',rR:'对手关系',rS:'配偶感情',rM:'老领导好感',rJ:'纪委印象'};
var RELDEF=[['rL','直属领导'],['rO','组织部长'],['rR','同事对手'],['rS','配偶'],['rM','老领导'],['rJ','纪委干部']];
var IMG='https://raw.githubusercontent.com/ygwbl/altare-playground/main/images/';
var PEOPLE={
hero:{name:'你',title:'主角',img:'hero.jpg',color:'#a81e24',quotes:[]},
leader:{name:'赵国梁',title:'直属领导',img:'leader.jpg',color:'#1d3a5f',quotes:[
 '材料要再打磨，数据必须经得起核。','年轻干部多到一线去，别总在办公室里转。','这件事你牵头，我给你撑腰，放手干。','汇报要讲重点，三分钟说清一件事。']},
org:{name:'周文斌',title:'组织部长',img:'org.jpg',color:'#2c5a8f',quotes:[
 '干部考察看的是日常表现，临时抱佛脚没用。','组织上对你有期待，更要自律。','民主推荐的票，是一点点攒出来的。','档案里的每一笔，组织都看得见。']},
rival:{name:'孙浩然',title:'同事对手',img:'rival.jpg',color:'#7a4a21',quotes:[
 '听说你最近很受领导赏识啊，恭喜恭喜。','这个项目我也想牵头，咱们公平竞争。','别太拼了，身体要紧——我是真心话。','下次考察，咱们各凭本事。']},
spouse:{name:'林小梅',title:'配偶',img:'spouse.jpg',color:'#b0526b',quotes:[
 '再忙也要回家吃饭，孩子都想你了。','官当多大不重要，平平安安就好。','礼物我都替你退了，别沾那些。','周末陪我去趟菜市场吧，像以前一样。']},
elder:{name:'马长青',title:'老领导',img:'elder.jpg',color:'#4a5d3a',quotes:[
 '我退休了，说话不算数喽，你自己把握。','当年我提拔你，是看中你踏实。','人走茶凉是常态，别指望谁一直罩着你。','有空来家里坐坐，陪我下盘棋。']},
discipline:{name:'高铁军',title:'纪委干部',img:'discipline.jpg',color:'#333f4e',quotes:[
 '谈话是提醒，不是针对谁，组织程序而已。','小问题早提醒，是对干部的保护。','收了的赶紧退，退了的留好凭证。','廉洁这根弦，松不得。']}
};
var RELKEY={rL:'leader',rO:'org',rR:'rival',rS:'spouse',rM:'elder',rJ:'discipline'};
function avatarHTML(key,size,heroName){
var pp=PEOPLE[key]||PEOPLE.hero;var nm=key==='hero'?(heroName||(S?S.name:'我')):pp.name;nm=String(nm||'我');if(!nm)nm='我';
var initial=nm.charAt(0);
return '<span class="avwrap" style="width:'+size+'px;height:'+size+'px;background:'+pp.color+
 ';font-size:'+Math.round(size*0.42)+'px">'+esc(initial)+
 '<img src="'+IMG+pp.img+'" alt="" onerror="this.remove()"></span>';
}
function whoRow(key){
var pp=PEOPLE[key];if(!pp)return '';
return '<div class="whorow">'+avatarHTML(key,46)+'<div><span class="wn">'+pp.name+' · '+pp.title+
 '</span><div class="wq">「'+pick(pp.quotes)+'」</div></div></div>';
}
var CITYDATA=[
{name:'云岭市',pts:'48,42 132,34 138,122 52,130',cx:92,cy:84,fill:'#dfe8cf',pop:286,gdp:1980,ind:'生态旅游、中药材、风电',sec:'吴山岳',mayor:'郑云飞'},
{name:'石门市',pts:'132,34 224,40 220,124 138,122',cx:180,cy:82,fill:'#f3e3c2',pop:412,gdp:3560,ind:'钢铁、建材、装备制造',sec:'韩铁生',mayor:'刘石磊'},
{name:'青原市',pts:'224,40 308,34 312,120 220,124',cx:266,cy:80,fill:'#dcebd8',pop:358,gdp:3120,ind:'现代农业、食品加工、物流',sec:'田青山',mayor:'何嘉禾'},
{name:'望海市',pts:'308,34 368,52 364,126 312,120',cx:338,cy:82,fill:'#d3e4f0',pop:329,gdp:4010,ind:'海洋渔业、船舶修造、海工装备',sec:'海天明',mayor:'江望潮'},
{name:'安平市',pts:'52,130 138,122 134,214 46,220',cx:92,cy:172,fill:'#f6e7c8',pop:445,gdp:2980,ind:'纺织服装、家具、农产品加工',sec:'安志平',mayor:'罗平安'},
{name:'江州市',pts:'138,122 220,124 224,216 134,214',cx:179,cy:170,fill:'#f8d9c9',pop:926,gdp:11860,ind:'省会 · 电子信息、生物医药、金融总部',sec:'江文澜',mayor:'沈江河',capital:true},
{name:'临江市',pts:'220,124 312,120 308,212 224,216',cx:266,cy:168,fill:'#e2ecd2',pop:518,gdp:5240,ind:'汽车零部件、化工新材料、港口物流',sec:'林江涛',mayor:'陈临川'},
{name:'沧江市',pts:'312,120 364,126 370,208 308,212',cx:339,cy:166,fill:'#d8e6f2',pop:274,gdp:2890,ind:'临港石化、造纸、远洋渔业',sec:'沧海平',mayor:'于沧澜'},
{name:'丰原市',pts:'46,220 134,214 140,300 58,306',cx:94,cy:260,fill:'#e8efcf',pop:392,gdp:2410,ind:'粮食主产区、畜牧养殖、农机',sec:'丰收年',mayor:'谷丰登'},
{name:'锦城市',pts:'134,214 224,216 220,304 140,300',cx:180,cy:260,fill:'#f3dfd2',pop:604,gdp:6890,ind:'商贸会展、文化创意、智能家居',sec:'锦文华',mayor:'苏锦程'},
{name:'安澜市',pts:'224,216 308,212 312,298 220,304',cx:266,cy:258,fill:'#dcedda',pop:337,gdp:2740,ind:'水电能源、茶叶、康养旅游',sec:'安澜江',mayor:'澜清波'},
{name:'归雁市',pts:'308,212 370,208 362,292 312,298',cx:339,cy:254,fill:'#e6e0f0',pop:231,gdp:1860,ind:'边境贸易、林业、特色养殖',sec:'归鸿雁',mayor:'雁南飞'}
];
function cityByName(n){for(var i=0;i<CITYDATA.length;i++)if(CITYDATA[i].name===n)return CITYDATA[i];return CITYDATA[5];}
function cityBrief(n){
var c=cityByName(n);
return '常住人口约 '+c.pop+' 万 · 地区生产总值约 '+c.gdp+' 亿元<br>主导产业：'+c.ind+
 '<br>市委书记 '+c.sec+' · 市长 '+c.mayor;
}
function mapSVG(highlight,clickable){
var h='<svg viewBox="0 0 400 340" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="江州省地图">';
h+='<rect x="0" y="0" width="400" height="340" fill="#f6efdc"/>';
h+='<path d="M48,42 L132,34 L224,40 L308,34 L368,52 L364,126 L370,208 L362,292 L312,298 L220,304 L140,300 L58,306 L46,220 L52,130 Z" fill="none" stroke="#a81e24" stroke-width="3" stroke-linejoin="round"/>';
CITYDATA.forEach(function(c){
 h+='<polygon class="citypoly'+(c.name===highlight?' cur':'')+'" points="'+c.pts+'" fill="'+c.fill+'"'+
  (clickable?' data-city="'+c.name+'"':'')+'/>';
});
h+='<path d="M14,196 C90,178 150,206 215,192 C285,177 340,158 392,170" fill="none" stroke="#5b93c4" stroke-width="5" stroke-linecap="round" opacity="0.55"/>';
h+='<path d="M180,20 C176,80 186,140 205,190" fill="none" stroke="#5b93c4" stroke-width="3" stroke-linecap="round" opacity="0.45"/>';
h+='<text x="300" y="150" font-size="11" fill="#3a6b96" font-style="italic">江 州 江</text>';
CITYDATA.forEach(function(c){
 if(c.capital)h+='<text x="'+(c.cx-7)+'" y="'+(c.cy-12)+'" font-size="15" fill="#a81e24">★</text>';
 h+='<text x="'+c.cx+'" y="'+(c.cy+4)+'" font-size="13" font-weight="700" fill="#3a3a2e" text-anchor="middle" pointer-events="none">'+c.name+'</text>';
 if(c.name===highlight)h+='<text x="'+c.cx+'" y="'+(c.cy+20)+'" font-size="10.5" font-weight="800" fill="#a81e24" text-anchor="middle" pointer-events="none">◆ 现任职地</text>';
});
h+='<g font-size="10" fill="#5c5340"><rect x="16" y="312" width="12" height="9" fill="#f8d9c9" stroke="#a99c7c"/><text x="32" y="320">地级市</text>'+
 '<text x="86" y="320" fill="#a81e24" font-size="12">★</text><text x="102" y="320">省会</text>'+
 '<path d="M140,317 L164,317" stroke="#5b93c4" stroke-width="4" opacity="0.6"/><text x="168" y="320">河流</text></g>';
h+='<g font-size="9.5" fill="#5c5340"><rect x="252" y="314" width="40" height="5" fill="#3a3a2e"/><rect x="292" y="314" width="40" height="5" fill="#fff" stroke="#3a3a2e"/>'+
 '<text x="252" y="310">0</text><text x="286" y="310">50</text><text x="322" y="310">100km</text></g>';
h+='<g><text x="382" y="26" font-size="13" font-weight="800" fill="#1d3a5f" text-anchor="middle">N</text>'+
 '<path d="M382,30 L377,46 L382,42 L387,46 Z" fill="#1d3a5f"/></g>';
h+='<text x="200" y="24" font-size="15" font-weight="800" fill="#7d161c" text-anchor="middle" letter-spacing="4">江州省行政区划图</text>';
h+='</svg>';
return h;
}
function panelMap(){
var cur=S.city||'江州市';
showSheet('<div class="kicker">江州省地图</div><h2>🗺️ 全省一盘棋</h2>'+
 '<p>你现任职于 <b>'+esc(cur)+'</b> · '+esc(S.unit)+'（'+RANKS[S.rank]+'·'+GRADES[S.rank]+'）。点任意地市查看简介。</p>'+
 '<div class="mapbox">'+mapSVG(cur,true)+'</div>'+
 '<div class="cityinfo" id="cityInfo"><b>'+cur+'</b>'+(cityByName(cur).capital?'（省会）':'')+'<br>'+cityBrief(cur)+'</div>'+
 panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-city]'),function(el){
 el.addEventListener('click',function(){
  var n=el.getAttribute('data-city'),c=cityByName(n);
  $('cityInfo').innerHTML='<b>'+n+'</b>'+(c.capital?'（省会）':'')+(n===cur?' · ◆ 你的现任职地':'')+'<br>'+cityBrief(n);
 });
});
}
var SMALLDYN=[
'12345热线转来一件噪音扰民工单，分管科室已办结回复。',
'单位组织保密自查，你的涉密文件台账无一差错。',
'上级转发了基层减负典型案例，要求对照整改报表。',
'政务服务大厅上线「一件事一次办」新场景。',
'气象台发布大风蓝色预警，应急值班表已排好。',
'河长制巡河发现一处漂浮物，保洁队当天下午清走。',
'老旧小区加装电梯征求意见，低层住户还有顾虑。',
'反诈宣传进社区，民警讲的案例把大爷大妈听入神了。',
'单位停车场新增了十个充电桩，电车同事们乐坏了。',
'窗口同事收到一面锦旗，群众说「办事快多了」。',
'森林防火宣传车在乡镇巡回广播。',
'校园周边食品安全联合检查，整改了两家小卖部。',
'退役军人服务站帮老兵补办了优待证。',
'垃圾分类督导员上岗，小区投放准确率明显提升。',
'医保经办窗口开通异地就医备案绿色通道。',
];
function smallDynamic(){
if(Math.random()<0.85)log('📌 '+pick(SMALLDYN));
}

PEOPLE.leader.quotes.push('功成不必在我，功成必定有我。','出了问题先想办法，别先想推卸。','年轻干部要经风雨、见世面。');
PEOPLE.org.quotes.push('德才兼备，以德为先。','群众公认是硬杠杠。','想进步是好事，更要沉得住气。');
PEOPLE.rival.quotes.push('听说组织部最近在摸底，你有戏啊。','咱们这批人里，你跑得最快。','饭局上少喝点，胃是自己的。');
PEOPLE.spouse.quotes.push('孩子家长会你又缺席了。','别把工作情绪带回家。','你当多大的官，我都只认你这个人。');
PEOPLE.elder.quotes.push('为官一任，造福一方。','权力是把双刃剑，握紧了伤手。','我那会儿条件比现在苦多了。');
PEOPLE.discipline.quotes.push('监督执纪，既要严管也要厚爱。','早发现早提醒，是组织在保护你。','人情债最难还，能不欠就不欠。');

var ORIGINS=[
{id:'nc',n:'农村家庭',d:'忠诚+8 廉洁+5 资金2万',delta:{loyal:8,clean:5},money:2},
{id:'gx',n:'工薪家庭',d:'能力+5 资金8万',delta:{cap:5},money:8},
{id:'gb',n:'干部家庭',d:'人脉+12 野心+6 资金15万',delta:{net:12,amb:6,clean:-3},money:15},
{id:'sj',n:'经商家庭',d:'资金35万 人脉+6',delta:{net:6,cap:3,clean:-5},money:35}
];
var ENTRIES=[
{id:'gk',n:'国考',d:'能力+5，起点扎实',delta:{cap:5},age:24},
{id:'sk',n:'省考',d:'忠诚+5，熟悉本地',delta:{loyal:5},age:24},
{id:'xd',n:'选调生',d:'野心+6 人脉+5，23岁入职',delta:{amb:6,net:5},age:23},
{id:'rc',n:'人才引进',d:'能力+12 资金+10，27岁入职',delta:{cap:12},money:10,age:27}
];
var TALENTS=[
{id:'bigan',n:'✒️ 笔杆子',d:'能力成长翻倍，材料写得领导直点头'},
{id:'jiu',n:'🍶 酒量好',d:'饭局应酬不伤身，人脉涨得更快'},
{id:'bamian',n:'🌀 八面玲珑',d:'人脉与忠诚成长 +60%'},
{id:'gugan',n:'🔧 业务骨干',d:'经验成长 +60%，执行力过人'},
{id:'beijing',n:'🏛️ 背景深厚',d:'组织考察概率 +8%，领导更赏识你'},
{id:'qinglian',n:'🪷 清廉自守',d:'把柄累积减半，廉洁不易下滑'},
{id:'licai',n:'📈 理财高手',d:'资金运营收益大增、爆雷概率大降'},
{id:'tiyu',n:'🏃 身体倍棒',d:'健康衰减减半，休养效果翻倍'}
];
var S=null,busy=false;
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function ri(a,b){return a+Math.floor(Math.random()*(b-a+1));}
function pick(arr){return arr[Math.floor(Math.random()*arr.length)];}
function esc(s){return String(s).replace(/[<>&"]/g,'');}
function toast(msg){var t=$('toast');t.textContent=msg;t.classList.add('show');
clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('show');},2400);}
function curYear(){return 2026+Math.floor((S.turn-1)/12);}
function curMonth(){return ((S.turn-1)%12)+1;}
function avgAttr(){var ks=['cap','exe','exp','grit','clean','loyal','amb'],s=0;
ks.forEach(function(k){s+=S.st[k];});return s/ks.length;}
function talentMul(key){
if(!S)return 1;var t=S.talent;
if(t==='bigan'&&key==='cap')return 2;
if(t==='bamian'&&(key==='net'||key==='loyal'))return 1.6;
if(t==='gugan'&&key==='exp')return 1.6;
if(t==='qinglian'&&key==='babi')return 0.5;
if(t==='jiu'&&key==='net')return 1.4;
return 1;
}
function routeMul(key){
if(!S||!S.route)return 1;
if(key==='exp'&&S.route.expMul)return S.route.expMul;
if(key==='net'&&S.route.netMul)return S.route.netMul;
if(key==='cap'&&S.route.capMul)return S.route.capMul;
return 1;
}
function applyDelta(d,scale){
scale=scale==null?1:scale;var parts=[];
// v4 数值联动：把柄与廉洁同步，拒绝贿赂/整改降低把柄
d=Object.assign({},d);
if(d.babi!=null&&d.babi>0&&d.clean==null)d.clean=-Math.max(2,Math.round(d.babi*0.8));
if(d.clean!=null&&d.clean>=4&&d.babi==null)d.babi=-2;
if(d.babi!=null&&d.babi<=-6&&d.clean==null)d.clean=3;
for(var k in d){
 var v=d[k];
 if(v>0&&k!=='money'&&k!=='babi')v=Math.round(v*scale*talentMul(k)*routeMul(k));
 if(k==='babi'&&v>0)v=Math.round(v*talentMul('babi')*(S.route&&S.route.babiMul?S.route.babiMul:1));
 if(v===0)continue;
 if(k==='money'){S.money=Math.round((S.money+v)*10)/10;}
 else if(k==='babi'){S.babi=clamp(S.babi+v,0,100);}
 else if(k==='child'){S.child=clamp(S.child+v,0,100);}
 else if(k==='happy'){S.happy=clamp(S.happy+v,0,100);}
 else if(k==='net'){S.net=clamp(S.net+v,0,100);}
 else if(k.charAt(0)==='r'&&k.length===2){S.rel[k]=clamp(S.rel[k]+v,0,100);}
 else{S.st[k]=clamp(S.st[k]+v,0,100);}
 if(k!=='babi')parts.push(LABEL[k]+(v>0?' +':' ')+v+(k==='money'?'万':''));
}
return parts.join(' · ');
}
function log(msg,cls){
S.log.unshift({t:curYear()+'年'+curMonth()+'月',m:msg,c:cls||''});
if(S.log.length>70)S.log.length=70;
}
function history(msg){S.history.push({y:curYear(),m:msg});}
function save(){try{localStorage.setItem('qingyun-save-v9',JSON.stringify(S));}catch(e){}try{if(window.__qyCloudSync)window.__qyCloudSync();}catch(e){}}
function _unwrapSave(obj,depth){
 depth=depth||0;if(depth>5||obj==null)return null;
 if(typeof obj==='string'){
  var t=obj.trim();if(!t)return null;
  try{return _unwrapSave(JSON.parse(t),depth+1);}catch(e){return null;}
 }
 if(Array.isArray(obj)){
  for(var i=0;i<obj.length;i++){var r=_unwrapSave(obj[i],depth+1);if(r)return r;}
  return null;
 }
 if(typeof obj==='object'){
  if(obj.name||obj.st||obj.turn||obj.rank!=null||obj.unit)return obj;
  var wraps=['S','state','data','save','game','player'];
  for(var j=0;j<wraps.length;j++){
   if(obj[wraps[j]]!=null){var r2=_unwrapSave(obj[wraps[j]],depth+1);if(r2)return r2;}
  }
  return obj;
 }
 return null;
}
function load(){
var keys=['qingyun-save-v9','qingyun-save-v8','qingyun-save-v7','qingyun-save-v6','qingyun-save-v5'];
try{
 for(var n=0;n<localStorage.length;n++){
  var k=localStorage.key(n);
  if(k&&k.indexOf('qingyun-save')===0&&keys.indexOf(k)<0)keys.push(k);
 }
}catch(e){}
for(var i=0;i<keys.length;i++){
 try{
  var raw=localStorage.getItem(keys[i]);if(!raw)continue;
  var obj=_unwrapSave(raw,0);
  if(obj&&typeof obj==='object'&&!Array.isArray(obj)){obj._saveKey=keys[i];return obj;}
 }catch(e){/* 单个存档损坏则尝试更旧版本，不让整页崩溃 */}
}
return null;
}

var ACTIONS=[
{id:'material',i:'📝',n:'写材料搞业务',d:'能力↑ 经验↑，领导看在眼里',
 run:function(){return{d:{cap:ri(2,4),exp:ri(1,3),exe:ri(1,2)},
  t:pick(['连夜赶出一份高质量汇报材料，领导批示「写得不错」。','把积压的业务台账全部理清，科室效率大涨。','牵头做了一套业务流程优化，被当作典型推广。'])};}},
{id:'project',i:'🏭',n:'跑项目招商',d:'经验大涨或白跑，拼人脉',
 run:function(){var p=0.42+S.net/260+S.st.cap/420;
  if(Math.random()<p)return{d:{exp:ri(4,8),grit:ri(1,3),health:-2,net:2},
   t:pick(['成功引进一个亿元项目，签约仪式上了本地新闻。','跑了三趟外地，终于把企业负责人请来考察并落地。','争取到一笔专项资金，几个民生项目有着落了。'])};
  return{d:{exp:1,health:-2,money:-0.3},t:pick(['项目谈崩了，企业选择了邻市，白跑一趟。','招商会开了三天，意向很多，落地的没有。'])};}},
{id:'grass',i:'🌾',n:'下基层调研',d:'忠诚↑ 经验↑，有点累',
 run:function(){return{d:{loyal:ri(2,4),exp:ri(1,3),health:-1,cap:1},
  t:pick(['在村里蹲点一周，解决了饮水难题，村民送来锦旗。','走访了十几个社区，把群众诉求列成清单逐项销号。','田间地头听民声，调研报告被主要领导圈阅。'])};}},
{id:'inspect',i:'📋',n:'接待检查考核',d:'执行力↑ 经验↑，花点经费',
 run:function(){return{d:{exe:ri(2,4),exp:ri(1,3),money:-0.6,health:-1},
  t:pick(['上级检查组对工作很满意，座谈会上点名表扬。','考核台账准备得滴水不漏，顺利过关。','陪检查组跑了一天点位，腿都细了，好在结果不错。'])};}},
{id:'dinner',i:'🍻',n:'饭局应酬',d:'人脉↑↑ 伤健康，偶有把柄',
 run:function(){var d={net:ri(3,5),amb:ri(0,2),health:S.talent==='jiu'?0:-3,money:-0.5};
  if(Math.random()<0.28)d.babi=ri(2,4);
  return{d:d,t:pick(['几场饭局下来，认识了不少关键部门的人。','酒桌上把一个卡了半年的审批聊通了。','推杯换盏间，消息灵通了许多，就是胃有点抗议。'])};}},
{id:'leader',i:'🚪',n:'拜访领导',d:'野心↑ 领导好感↑，花钱留把柄风险',
 run:function(){var d={amb:ri(2,4),rL:ri(3,5),loyal:ri(1,2),money:-1.2};
  if(Math.random()<0.42)d.babi=ri(2,5);
  return{d:d,t:pick(['去领导家坐了坐，汇报了思想和工作，领导很受用。','逢年过节的「心意」送到了，领导记住了你。','单独汇报了一次重点工作，领导当场拍板支持。'])};}},
{id:'family',i:'🏠',n:'陪家人休养',d:'健康↑↑ 家庭幸福↑ 子女成才↑',
 run:function(){var h=S.talent==='tiyu'?ri(8,12):ri(4,8);
  return{d:{health:h,rS:ri(3,5),child:ri(1,3),happy:ri(3,5)},
   t:pick(['陪家人去了趟近郊，辅导孩子功课，岁月静好。','规律作息、坚持晨跑，体检指标好转。','给父母打了长电话，又陪配偶逛了菜市场。'])};}},
{id:'study',i:'🎓',n:'在职学习进修',d:'能力↑↑ 花学费，文凭是敲门砖',
 run:function(){S.degree=(S.degree||0)+1;
  return{d:{cap:ri(3,5),money:-1.5,health:-1,exp:1},
   t:S.degree>=6?'又拿下一个学位，成了单位里的「学霸型干部」。':'周末上课、深夜写论文，理论水平明显提升。'};}},
{id:'people',i:'❤️',n:'帮群众办事',d:'忠诚↑↑ 廉洁↑，经验小涨',
 run:function(){return{d:{loyal:ri(3,5),clean:ri(1,2),exp:ri(1,2)},
  t:pick(['帮老人办好了拖了两年的低保，老人拉着你的手不放。','协调解决了小区停车难，居民群里一片点赞。','窗口服务被群众拍视频表扬，意外小火了一把。'])};}},
{id:'party',i:'🚩',n:'参加组织生活',d:'忠诚↑↑ 魄力↑，政治站位拉满',
 run:function(){return{d:{loyal:ri(3,5),grit:ri(1,3),rO:ri(1,3)},
  t:pick(['主题党日发言有深度，组织部长频频点头。','认真过组织生活，批评与自我批评都很坦诚。','红色教育基地参观学习，初心使命又擦亮了。'])};}}
];
function effOf(id){var f=S.fatigue[id]||0;var sec=(S&&S.secretary)?1+S.secretary.cap/600:1;return sec/(1+0.4*f);}
function doAction(act){
if(busy||S.over||S.acts<=0)return;
var eff=effOf(act.id);
S.fatigue[act.id]=(S.fatigue[act.id]||0)+1;
var r=act.run();
var sum=applyDelta(r.d,eff);
S.acts--;
log(act.i+' '+act.n+'：'+r.t+(sum?'（'+sum+'）':''),'good');
if(act.id==='leader'&&S.faction)S.faction.favor.sec=clamp(S.faction.favor.sec+2,0,100);
if(act.id==='party'&&S.faction)S.faction.favor.gov=clamp(S.faction.favor.gov+1,0,100);
if(Math.random()<0.3){var pk=pick(Object.keys(PEOPLE));if(pk!=='hero')log('💬 '+PEOPLE[pk].name+'：「'+pick(PEOPLE[pk].quotes)+'」');}
toast(act.i+' '+act.n+(sum?'：'+sum:''));
afterChange();
maybeEvent(0.26);
}
function promoEligible(){
if(S.rank>=RANKS.length-1)return null;
var target=S.rank+1;
var needMonths=MINMONTHS[target];
var avgNeed=42+target*2.2;
var expNeed=34+target*3;
return {target:target,needMonths:needMonths,avgNeed:Math.round(avgNeed),expNeed:expNeed,
 ok:S.monthsInRank>=needMonths&&avgAttr()>=avgNeed&&S.st.exp>=expNeed&&S.st.clean>=35};
}
function render(){
if(!S)return;
try{healState(S);}catch(e){}
try{
$('turnInfo').textContent='第 '+S.turn+' 回合 · '+curYear()+'年'+curMonth()+'月';
$('unitInfo').textContent=S.unit;
$('heroAvatar').innerHTML=avatarHTML('hero',58,S.name);
$('pName').textContent=S.name;
$('pRank').textContent=RANKS[S.rank]+'（'+LEVELS[S.rank]+'）';
$('pGrade').textContent=GRADES[S.rank];
$('pMeta').innerHTML=esc(S.originName)+' · '+esc(S.entryName)+'入职 · 天赋「'+esc(S.talentName)+'」<br>'+
 '<b>'+S.age+'</b> 岁 · 本级任职 <b>'+S.monthsInRank+'</b> 个月 · 任职地 <b>'+esc(S.city||'江州市')+'</b><br>家庭幸福 <b>'+Math.round(S.happy)+'</b> · 子女成才 <b>'+Math.round(S.child)+'</b>';
var pe=promoEligible(),pb=$('promoBox');
var rvb=$('reviveBtn');if(rvb){rvb.style.display=S.over?'':'none';if(S.over){rvb.style.background='#c0161d';rvb.style.color='#fff';rvb.style.fontWeight='800';}}
var rvBanner=$('reviveBanner');if(rvBanner)rvBanner.style.display=S.over?'block':'none';
if(S.over){pb.innerHTML='🏁 仕途已落幕 <button id="reviveBtn2" style="margin-left:8px">误触了？恢复仕途</button>';
 var rb2=$('reviveBtn2');if(rb2)rb2.addEventListener('click',function(){confirmRevive191();});}
else if(!pe){pb.innerHTML='👑 已位列省长，主政一方，守好晚节。';}
else{
 var cool=S.turn<S.coolUntil;
 pb.innerHTML='🎯 晋升'+LEVELS[pe.target]+'条件（当前值/门槛）：本级任职 '+S.monthsInRank+'/'+pe.needMonths+' 月 · 综合属性 '+
  Math.round(avgAttr())+'/'+pe.avgNeed+' · 经验 '+Math.round(S.st.exp)+'/'+pe.expNeed+' · 廉洁 '+Math.round(S.st.clean)+'（门槛 35）· 组织好感 '+Math.round(S.rel.rO)+'（影响考察概率，非硬门槛）'+
  (cool?'<br>⏳ 考察未通过冷却中，还需 '+(S.coolUntil-S.turn)+' 个月可再次申请。':'')+
  (pe.ok&&!cool?'<button id="applyPromo">满足条件 · 申请组织考察</button>':'');
 var ab=$('applyPromo');
 if(ab)ab.addEventListener('click',function(){if(!busy)showInspection();});
}
}catch(e){try{$('pName').textContent=S.name||'李青云';$('promoBox').innerHTML='档案已自动修复，可继续游玩。';}catch(e2){}}
try{
var sh='';
STATS.forEach(function(st){
 var v=S.st[st[0]];
 sh+='<div class="stat'+(v<30?' warn':'')+'"><div class="row"><span>'+st[1]+'</span><b>'+Math.round(v)+'</b></div>'+
  '<div class="bar"><div class="fill" style="width:'+clamp(v,0,100)+'%"></div></div></div>';
});
$('stats').innerHTML=sh;
$('mMoney').textContent=S.money;
$('mMoney').className='v'+(S.money<0?' red':'');
$('mNet').textContent=Math.round(S.net);
$('mActs').textContent=S.acts+' 次';
var rk=riskLevel();
var rb=$('riskBox');
if(!rb){rb=document.createElement('div');rb.id='riskBox';$('stats').parentNode.appendChild(rb);}
rb.className='riskline risk-'+rk.cls;
rb.innerHTML='<span>🛡️ 廉政风险</span><span>'+rk.label+' · '+rk.hint+'</span>';
}catch(e){try{$('stats').innerHTML='<div class="stat">属性数据已修复，刷新后恢复显示。</div>';}catch(e2){}}
var wb=$('wxBadge');
if(wb){var wn=S.wxBadge||0;wb.style.display=wn>0?'block':'none';wb.textContent=wn;}
try{
$('rels').innerHTML=RELDEF.map(function(r){
 var v=Math.round(S.rel[r[0]]);var pp=PEOPLE[RELKEY[r[0]]];
 return '<div class="relcard">'+avatarHTML(RELKEY[r[0]],42)+'<div><div class="rn">'+pp.name+' · '+v+'</div>'+
  '<div class="rt">'+pp.title+'</div><div class="rbar"><div class="rfill" style="width:'+clamp(v,0,100)+'%"></div></div></div></div>';
}).join('');
}catch(e){try{$('rels').innerHTML='<div class="relcard">人脉数据已修复，可继续游玩。</div>';}catch(e2){}}
try{
$('actions').innerHTML=ACTIONS.map(function(a,i){
 var eff=Math.round(effOf(a.id)*100);
 return '<button class="act" data-act="'+i+'" '+(S.acts<=0||busy||S.over?'disabled':'')+'>'+
  '<div class="t">'+a.i+' '+a.n+'</div><div class="d">'+a.d+'</div>'+
  (eff<100?'<div class="eff">连做疲劳，效果 '+eff+'%</div>':'')+'</button>';
}).join('');
Array.prototype.forEach.call(document.querySelectorAll('[data-act]'),function(btn){
 btn.addEventListener('click',function(){doAction(ACTIONS[+btn.getAttribute('data-act')]);});
});
}catch(e){try{$('actions').innerHTML=ACTIONS.map(function(a,i){return '<button class="act" data-act="'+i+'"><div class="t">'+a.i+' '+a.n+'</div><div class="d">'+a.d+'</div></button>';}).join('');}catch(e2){}}
var nb=$('nextBtn');
if(S.over){nb.disabled=true;nb.textContent='仕途已落幕';}
else if(S.acts>0){nb.disabled=true;nb.textContent='本月还可行动 '+S.acts+' 次';}
else{nb.disabled=busy;nb.textContent='进入下一月 →';}
try{
$('logbox').innerHTML=S.log.map(function(l){
 return '<div><span class="lt">'+esc(l.t||'')+'</span><span class="'+esc(l.c||'')+'">'+esc(l.m||'')+'</span></div>';
}).join('')||'<div>暂无动态</div>';
}catch(e){try{$('logbox').innerHTML='<div>暂无动态</div>';}catch(e2){}}
}
function afterChange(){save();render();checkFatal();}
function showSheet(html,navy){
var sh=$('sheet');sh.innerHTML=html;sh.className='sheet'+(navy?' navy':'');
$('overlay').classList.add('show');busy=true;render();
}
function hideSheet(){$('overlay').classList.remove('show');busy=false;if(typeof mapAnim!=='undefined'&&mapAnim)cancelAnimationFrame(mapAnim);render();}

// ===== v10 账号 / 云存档 / 每日 / 朋友圈 / 好友 =====
function authInfo(){try{return JSON.parse(localStorage.getItem('qingyun-auth')||'null');}catch(e){return null;}}
function setAuth(a){try{if(a)localStorage.setItem('qingyun-auth',JSON.stringify(a));else localStorage.removeItem('qingyun-auth');}catch(e){}updateAcctBar();}
function authHeaders(){var h={'Content-Type':'application/json'};var a=authInfo();if(a&&a.token)h['Authorization']='Bearer '+a.token;return h;}
function apiFetch(url,opt){opt=opt||{};opt.headers=authHeaders();return fetch(url,opt).then(function(r){return r.json().then(function(d){return{status:r.status,data:d};});});}
function updateAcctBar(){var t=$('acctBarText'),b=$('acctBarBtn');if(!t||!b)return;var a=authInfo();
 if(a&&a.user){t.textContent='👤 '+a.user+' · '+(a.cardNo||'')+(a.syncAt?' · 云同步 '+a.syncAt:' · 已登录');b.textContent='账号';}
 else{t.textContent='👤 游客模式（本地存档）';b.textContent='登录 / 激活';}}
function profileOf(){var ach=0;try{ach=Object.keys(DEX.ach||{}).length;}catch(e){}
 return{unit:S?S.unit:'',rankName:(typeof RANKS!=='undefined'&&S)?RANKS[S.rank]:'',grade:S?S.grade:'',
 turn:S?S.turn:0,score:S?Math.round(avgAttr()*100+S.turn*10):0,achievements:ach};}
var _syncTimer=null;
window.__qyCloudSync=function(){var a=authInfo();if(!a||!a.token||!S)return;
 clearTimeout(_syncTimer);_syncTimer=setTimeout(function(){
  apiFetch('/api/save',{method:'PUT',body:JSON.stringify({state:S,profile:profileOf()})}).then(function(r){
   if(r.data&&r.data.ok){var a2=authInfo();if(a2){a2.syncAt=new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});setAuth(a2);}}
  }).catch(function(){});
 },1500);};
function applyCloudSave(state){S=state;try{healState(S);}catch(e){}try{ensureAllSafe();}catch(e){}
 try{localStorage.setItem('qingyun-save-v9',JSON.stringify(S));}catch(e){}hideSheet();render();}
function afterLoginChoice(){apiFetch('/api/save').then(function(r){
 var cloud=r.data&&r.data.save;
 if(cloud&&S){showSheet('<div class="kicker">云存档</div><h2>选择要保留的进度</h2>'+
  '<p>云端已有进度（第 '+(cloud.turn||'?')+' 回合），本机也有进度（第 '+S.turn+' 回合）。选一个为准，另一个会被覆盖。</p>'+
  '<div class="opts"><button class="opt primary" id="qyUseCloud">下载云端进度（覆盖本机）</button>'+
  '<button class="opt" id="qyUseLocal">上传本机进度（覆盖云端）</button></div>');
  $('qyUseCloud').addEventListener('click',function(){applyCloudSave(cloud);toast('已恢复云端进度');});
  $('qyUseLocal').addEventListener('click',function(){hideSheet();window.__qyCloudSync();toast('本机进度已绑定账号');});
 }else if(cloud){applyCloudSave(cloud);toast('已恢复云端进度');}
 else{window.__qyCloudSync();toast('本机进度已上传云端');}
}).catch(function(){toast('云存档拉取失败，稍后再试');});}
function panelAccount(){var a=authInfo();
 if(a&&a.user){
  showSheet('<div class="kicker">干部账号</div><h2>'+esc(a.user)+'</h2>'+
  '<p>专属干部编号：<b>'+esc(a.cardNo||'—')+'</b><br>云同步状态：'+(a.syncAt?('已同步 '+esc(a.syncAt)):'登录后保存自动同步')+'</p>'+
  '<p style="font-size:12px;opacity:.75">云存档保存在服务器数据文件中，服务重启不丢；若服务器重建，云端数据可能丢失，请保留本地进度。</p>'+
  '<div class="opts"><button class="opt" id="qySyncNow">立即同步到云端</button>'+
  '<button class="opt" id="qyPull">拉取云端进度</button>'+
  '<button class="opt" id="qyRestorePrev">恢复上一版云存档</button>'+
  '<button class="opt" id="qyPw">修改密码</button>'+
  '<button class="opt" id="qyLogout">退出登录</button></div>');
  $('qySyncNow').addEventListener('click',function(){window.__qyCloudSync();toast('正在同步…');});
  $('qyPull').addEventListener('click',function(){afterLoginChoice();});
  $('qyRestorePrev').addEventListener('click',function(){
   apiFetch('/api/save/prev').then(function(r){
    var prev=r.data&&r.data.prevSave;
    if(!prev){toast('暂无上一版云存档备份');return;}
    var at=r.data.prevSaveAt?new Date(r.data.prevSaveAt).toLocaleString('zh-CN'):'未知时间';
    showSheet('<div class="kicker">云存档备份</div><h2>恢复上一版云存档？</h2>'+
     '<p>上一版备份：第 '+(prev.turn||'?')+' 回合 · '+(prev.name||'')+'（备份于 '+esc(at)+'）。恢复后当前云端进度会变成新的备份，可再恢复回来；本机进度将被上一版覆盖。</p>'+
     '<div class="opts"><button class="opt" id="qyPrevCancel" style="text-align:center">取消</button>'+
     '<button class="opt primary" id="qyPrevGo">确认恢复上一版</button></div>');
    $('qyPrevCancel').addEventListener('click',hideSheet);
    $('qyPrevGo').addEventListener('click',function(){
     apiFetch('/api/save/restore-prev',{method:'POST',body:'{}'}).then(function(r2){
      if(r2.data&&r2.data.ok&&r2.data.save){applyCloudSave(r2.data.save);toast('已恢复上一版云存档');}
      else toast((r2.data&&r2.data.error)||'恢复失败');
     }).catch(function(){toast('网络异常，稍后再试');});
    });
   }).catch(function(){toast('网络异常，稍后再试');});
  });
  $('qyPw').addEventListener('click',function(){
   showSheet('<div class="kicker">修改密码</div><h2>设置新密码</h2>'+
   '<p><input id="qyOldPw" type="password" placeholder="旧密码" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px"></p>'+
   '<p style="margin-top:8px"><input id="qyNewPw" type="password" placeholder="新密码（至少6位）" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px"></p>'+
   '<div class="opts"><button class="opt primary" id="qyPwGo">确认修改</button></div>');
   $('qyPwGo').addEventListener('click',function(){
    apiFetch('/api/auth/password',{method:'POST',body:JSON.stringify({oldPassword:$('qyOldPw').value,newPassword:$('qyNewPw').value})})
    .then(function(r){toast(r.data.ok?'密码已修改':(r.data.error||'修改失败'));if(r.data.ok)hideSheet();});
   });});
  $('qyLogout').addEventListener('click',function(){
   apiFetch('/api/auth/logout',{method:'POST',body:'{}'}).catch(function(){});
   setAuth(null);hideSheet();toast('已退出登录，本地进度保留');});
  apiFetch('/api/auth/me').then(function(r){
   if(r.data&&r.data.notices&&r.data.notices.length&&S){
    var n=r.data.notices.length;applyDelta({net:Math.min(3,n)});
    log('🤝 收到 '+n+' 位好友助威，人脉 +'+Math.min(3,n));save();render();
    apiFetch('/api/auth/notices/clear',{method:'POST',body:'{}'}).catch(function(){});
    toast('收到 '+n+' 位好友助威！');
   }}).catch(function(){});
  return;
 }
 showSheet('<div class="kicker">政务账号</div><h2>登录 / 激活账号</h2>'+
 '<p>每个人的进度独立保存。先用专属激活码激活账号，之后用用户名密码登录，换设备也能继续玩。不登录也能以游客模式玩本地存档。</p>'+
 '<p style="margin-top:10px"><input id="qyCode" placeholder="激活码（注册时填，如 QY-XXXX-XXXX）" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px;text-transform:uppercase"></p>'+
 '<p style="margin-top:8px"><input id="qyUser" placeholder="用户名（2-12字）" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px"></p>'+
 '<p style="margin-top:8px"><input id="qyPw2" type="password" placeholder="密码（至少6位）" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px"></p>'+
 '<div class="opts"><button class="opt primary" id="qyLogin">登录</button>'+
 '<button class="opt" id="qyRegister">用激活码注册</button></div>'+
 '<p style="font-size:12px;opacity:.75">云存档保存在服务器数据文件中，服务重启不丢；若服务器重建，云端数据可能丢失。</p>');
 $('qyLogin').addEventListener('click',function(){
  apiFetch('/api/auth/login',{method:'POST',body:JSON.stringify({user:$('qyUser').value.trim(),password:$('qyPw2').value})})
  .then(function(r){if(r.data.ok){setAuth({token:r.data.token,user:r.data.user,cardNo:r.data.cardNo});
    toast('欢迎回来，'+r.data.user+'（'+r.data.cardNo+'）');hideSheet();afterLoginChoice();}
   else toast(r.data.error||'登录失败');}).catch(function(){toast('网络异常，稍后再试');});});
 $('qyRegister').addEventListener('click',function(){
  apiFetch('/api/auth/register',{method:'POST',body:JSON.stringify({code:$('qyCode').value.trim().toUpperCase(),user:$('qyUser').value.trim(),password:$('qyPw2').value})})
  .then(function(r){if(r.data.ok){setAuth({token:r.data.token,user:r.data.user,cardNo:r.data.cardNo});
    toast('激活成功！专属干部编号 '+r.data.cardNo);hideSheet();afterLoginChoice();}
   else toast(r.data.error||'注册失败');}).catch(function(){toast('网络异常，稍后再试');});});
}
function todayStr(){var d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();}
function ensureV10(){if(!S.v10||typeof S.v10!=='object')S.v10={};
 var v=S.v10;if(!v.claimed)v.claimed={};if(!Array.isArray(v.moments))v.moments=[];if(!v.liked)v.liked={};
 var t=todayStr();
 if(v.day!==t){v.day=t;v.baseTurn=S.turn;v.baseNet=S.net;v.baseMoney=S.money;v.baseAvg=avgAttr();v.claimed={};}
 return v;}
function panelDaily10(){var v=ensureV10();var t=todayStr();var signed=v.signLast===t;
 var tasks=[
  {id:'turn',n:'推进仕途 1 个月',cur:Math.max(0,S.turn-v.baseTurn),goal:1,reward:{exp:2},rt:'经验 +2'},
  {id:'net',n:'人脉或资金有增长（合计 +2）',cur:Math.max(0,Math.round((S.net-v.baseNet)+(S.money-v.baseMoney))),goal:2,reward:{money:1},rt:'资金 +1万'},
  {id:'avg',n:'综合属性提升 1 点',cur:Math.max(0,Math.floor(avgAttr()-v.baseAvg)),goal:1,reward:{cap:1},rt:'能力 +1'}];
 var html='<div class="kicker">每日任务</div><h2>📅 今日任务与签到</h2>'+
 '<p>连续签到 <b>'+(v.streak||0)+'</b> 天'+(signed?'（今日已签到）':'')+'</p>'+
 '<div class="opts"><button class="opt primary" id="qySign" '+(signed?'disabled style="opacity:.5"':'')+'>'+(signed?'今日已签到':'签到领奖励')+'</button></div>';
 tasks.forEach(function(tk){var done=tk.cur>=tk.goal;var claimed=!!v.claimed[tk.id];
  html+='<div class="card" style="margin-top:10px"><b>'+tk.n+'</b><br>进度 '+Math.min(tk.cur,tk.goal)+'/'+tk.goal+' · 奖励 '+tk.rt+
  '<div class="opts"><button class="opt" data-task="'+tk.id+'" '+((!done||claimed)?'disabled style="opacity:.5"':'')+'>'+(claimed?'已领取':(done?'领取奖励':'未完成'))+'</button></div></div>';});
 showSheet(html);
 var sb=$('qySign');if(sb&&!signed)sb.addEventListener('click',function(){
  var y=new Date(Date.now()-864e5);var ys=y.getFullYear()+'-'+(y.getMonth()+1)+'-'+y.getDate();
  v.streak=(v.signLast===ys)?((v.streak||0)+1):1;v.signLast=t;
  var gain=Math.min(3,0.5*v.streak);applyDelta({money:gain,exp:1});
  log('📅 每日签到（连签 '+v.streak+' 天），资金 +'+gain+'万、经验 +1');save();render();panelDaily10();});
 Array.prototype.forEach.call(document.querySelectorAll('[data-task]'),function(btn){
  btn.addEventListener('click',function(){var id=btn.getAttribute('data-task');
   var tk=tasks.filter(function(x){return x.id===id;})[0];if(!tk||v.claimed[id])return;
   v.claimed[id]=1;applyDelta(tk.reward);log('📅 完成每日任务：'+tk.n+'，'+tk.rt);
   save();render();panelDaily10();});});
}
function panelMoments10(){var v=ensureV10();
 var feed=[
  {id:'m1',who:'孙浩然 · 同事',txt:'刚参加完全市重点项目推进会，收获满满，继续加油！',likes:12},
  {id:'m2',who:'赵国梁 · 领导',txt:'到基层调研了一整天，群众的诉求就是我们工作的方向。',likes:38},
  {id:'m3',who:'周文斌 · 组织部',txt:'新一批干部培训班开班，年轻干部要沉下心来练本领。',likes:21},
  {id:'m4',who:'林小梅 · 家人',txt:'周末去江边走了走，江州的秋天真美。',likes:9}];
 v.moments.forEach(function(m,i){feed.unshift({id:'own'+i,who:(S.name||'我')+' · 我',txt:m,likes:3+i*2});});
 var html='<div class="kicker">官场朋友圈</div><h2>🌐 朋友圈</h2>'+
 '<div class="opts"><button class="opt" id="qyPostLow">低调发圈（汇报工作）</button>'+
 '<button class="opt" id="qyPostHigh">高调发圈（晒政绩，有舆情风险）</button></div>';
 feed.forEach(function(m){var liked=!!v.liked[m.id];
  html+='<div class="card" style="margin-top:10px"><b>'+esc(m.who)+'</b><p style="margin:6px 0">'+esc(m.txt)+'</p>'+
  '<button class="opt" data-like="'+m.id+'" style="width:auto;padding:6px 14px">'+(liked?'❤️ 已赞':'🤍 点赞')+' '+(m.likes+(liked?1:0))+'</button> '+
  '<button class="opt" data-comment="'+m.id+'" style="width:auto;padding:6px 14px">💬 评论</button></div>';});
 showSheet(html);
 $('qyPostLow').addEventListener('click',function(){
  v.moments.unshift('扎实推进本月重点工作，向组织和群众交一份踏实答卷。');
  applyDelta({net:1});log('🌐 低调发朋友圈，人脉 +1');save();render();panelMoments10();});
 $('qyPostHigh').addEventListener('click',function(){
  v.moments.unshift('本月工作再创佳绩！感谢组织的信任和群众的支持！');
  if(Math.random()<0.35){applyDelta({net:2});log('🌐 高调晒政绩引发网友质疑，舆情升温（人脉 +2）','bad');
   try{if(S.opinion)S.opinion.heat=Math.min(100,(S.opinion.heat||0)+15);}catch(e){}}
  else{applyDelta({net:3});log('🌐 高调发圈收获一片点赞，人脉 +3','gold');}
  save();render();panelMoments10();});
 Array.prototype.forEach.call(document.querySelectorAll('[data-like]'),function(btn){
  btn.addEventListener('click',function(){var id=btn.getAttribute('data-like');
   if(v.liked[id])return;v.liked[id]=1;applyDelta({net:1});save();render();panelMoments10();});});
 Array.prototype.forEach.call(document.querySelectorAll('[data-comment]'),function(btn){
  btn.addEventListener('click',function(){var id=btn.getAttribute('data-comment');
   if(v.liked['c'+id]){toast('已经评论过了');return;}v.liked['c'+id]=1;
   applyDelta({net:1,loyal:1});log('💬 在朋友圈留言互动，人脉 +1、忠诚 +1');save();render();panelMoments10();});});
}
function panelFriend10(){
 showSheet('<div class="kicker">好友互访</div><h2>🤝 查看好友仕途名片</h2>'+
 '<p>输入好友的账号名，查看其公开名片（最高职务、评分、成就数），不涉及存档细节。登录后每天可助威 5 次。</p>'+
 '<p style="margin-top:10px"><input id="qyFriendName" placeholder="好友账号名" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px"></p>'+
 '<div class="opts"><button class="opt primary" id="qyFriendGo">查看名片</button></div><div id="qyFriendCard"></div>');
 $('qyFriendGo').addEventListener('click',function(){
  var name=$('qyFriendName').value.trim();if(!name)return;
  fetch('/api/friend/'+encodeURIComponent(name)).then(function(r){return r.json();}).then(function(d){
   if(!d.ok){toast(d.error||'没有找到');return;}
   var c=d.card;var pr=c.profile||{};
   $('qyFriendCard').innerHTML='<div class="card" style="margin-top:12px"><b>'+esc(c.user)+'</b> · '+esc(c.cardNo)+
   '<br>现任：'+esc(pr.unit||'—')+'<br>职务职级：'+esc(pr.rankName||'—')+' / '+esc(pr.grade||'—')+
   '<br>回合：第 '+(pr.turn||0)+' 回合 · 评分 '+(pr.score||0)+' · 成就 '+(pr.achievements||0)+' 个'+(pr.title?'<br>佩戴称号：'+esc(pr.title):'')+
   '<br>累计收到助威：'+(c.cheeredTotal||0)+' 次'+
   '<div class="opts"><button class="opt primary" id="qyCheer">👏 为他助威</button></div></div>';
   $('qyCheer').addEventListener('click',function(){
    apiFetch('/api/friend/cheer',{method:'POST',body:JSON.stringify({name:name})}).then(function(r){
     toast(r.data.ok?('助威成功，今日还剩 '+r.data.left+' 次'):(r.data.error||'助威失败'));})
    .catch(function(){toast('网络异常');});});
  }).catch(function(){toast('网络异常，稍后再试');});});
}
try{var _ab=$('acctBarBtn');if(_ab)_ab.addEventListener('click',function(){panelAccount();});}catch(e){}
try{updateAcctBar();}catch(e){}


function showResult(kicker,title,body,sum,cb){
showSheet('<div class="kicker">'+kicker+'</div><h2>'+title+'</h2><p>'+body+'</p>'+
 (sum?'<div class="delta">'+esc(sum)+'</div>':'')+
 '<div class="opts"><button class="opt primary" id="okBtn">知道了</button></div>');
$('okBtn').addEventListener('click',function(){hideSheet();if(cb)cb();});
}

var EVENTS=[
{id:'zs',i:'🏭',t:'招商引资大项目',d:'一家新能源企业有意落户，但邻市也在抢，条件开得很高。',o:[
['亲自盯办，陪企业跑手续',{ach:8,favor:4,health:-4},'你全程陪跑，企业被诚意打动，项目签约落地。'],
['开出超规格优惠政策',{ach:10,babi:6,clean:-4},'项目是抢来了，但违规承诺的税收返还留下了隐患。'],
['按规矩来，随缘',{ach:1,rep:2},'企业去了邻市，领导有点不高兴，但你问心无愧。']]},
{id:'xf',i:'📣',t:'信访群众堵门',d:'几十名群众因征地补偿问题聚集在单位门口，情绪激动。',o:[
['亲自接访，现场办公',{rep:7,ach:3,health:-3},'你耐心听完诉求，当场协调解决，群众散去时有人喊「好干部」。'],
['让保安和信访办先稳住',{rep:-5,favor:2},'事情暂时压下去了，但群众的怨气在发酵。'],
['承诺一周内给答复并落实',{rep:5,ach:2,money:-1},'说到做到，补偿款补发到位，口碑涨了。']]},
{id:'aq',i:'🦺',t:'安全生产大检查',d:'上级要求全覆盖排查隐患，你分管的领域有几家老企业问题不少。',o:[
['真查真改，停产整顿',{ach:5,rep:4,net:-3},'隐患清零，老板们怨声载道，但群众安全有保障。'],
['提前打招呼，走个过场',{favor:2,babi:5,clean:-3},'检查顺利通过，你和企业都松了口气——只是把柄又多了一点。'],
['抓典型，从严处罚',{ach:6,favor:3,net:-2},'通报了两家企业，震慑效果明显。']]},
{id:'fx',i:'🌊',t:'防汛抗旱',d:'汛期将至，辖区一条河堤多年未修，气象预报今年雨水偏多。',o:[
['争取资金抢修河堤',{ach:6,rep:5,money:-1,health:-3},'河堤加固完成，汛期安然度过。'],
['组织群众转移演练',{rep:5,ach:3},'演练搞得扎实，老人孩子都知道往哪跑。'],
['听天由命，赌今年没事',{ach:-2},'你心里直打鼓，只能祈祷老天爷给面子。']]},
{id:'xc',i:'🌻',t:'乡村振兴考核',d:'年度考核临近，几个村的产业项目进度滞后，数据不太好看。',o:[
['下村蹲点帮扶',{ach:6,rep:5,health:-3},'帮村里对接了电商渠道，农产品卖出去了。'],
['在报表上「优化」一下',{ach:7,babi:8,clean:-6},'考核排名上去了，但数据造假的雷埋下了。'],
['如实上报，说明困难',{ach:-2,clean:3,favor:-2},'排名靠后被约谈，但你睡得踏实。']]},
{id:'yq',i:'📱',t:'舆情上热搜',d:'一段「窗口工作人员态度冷漠」的视频在网上发酵，播放量破百万。',o:[
['第一时间道歉整改',{rep:4,ach:2,favor:2},'回应及时诚恳，舆情平息，你的危机处理被点赞。'],
['冷处理，等热度过去',{rep:-7,favor:-4},'越捂越大，领导在会上点名批评。'],
['查清真相后公布完整视频',{rep:6,biz:2},'原来是断章取义，完整视频一出，舆论反转。']]},
{id:'sk',i:'💳',t:'老板请吃饭送卡',d:'一位工程老板约你吃饭，席间塞来一张购物卡，说「一点心意」。',o:[
['当场退回，饭也不吃',{clean:6,rep:2,net:-2},'老板讪讪而去，你的清廉名声传开了。'],
['收下，工程上关照一下',{money:5,babi:10,clean:-8},'卡里的钱花着顺手，心里却总不踏实。'],
['饭吃完，卡退回',{net:3,clean:3},'面子给了，底线守住了，老板反而更敬重你。']]},
{id:'pt',i:'✍️',t:'领导打招呼批条子',d:'一位老领导递来条子，想让亲戚的公司中标一个项目。',o:[
['按程序公开招标',{clean:5,rM:-6,favor:-2},'老领导不太高兴，但项目干干净净。'],
['照办，安排中标',{rM:8,babi:12,clean:-9,favor:2},'老领导很满意，你却在招标档案上留了痕迹。'],
['拖一拖，找个理由推掉',{clean:2,rM:-2,biz:2},'既没办成，也没撕破脸，太极打得不错。']]},
{id:'xs',i:'🔍',t:'巡视组进驻',d:'省委巡视组进驻一个月，谈话名单里有你的名字。',need:{},o:[
['如实汇报，主动说明情况',{clean:3,favor:2},'巡视组对你的坦诚印象不错。'],
['提前统一口径，销毁痕迹',{babi:-8,clean:-4},'痕迹清理了不少，但做贼心虚的感觉更重了。', {p:0.35,fatal:1,ft:'销毁证据被巡视组当场发现，纪委直接介入，你被留置调查。'}],
['装病请假躲一躲',{favor:-5,health:3},'躲得过初一躲不过十五，领导对你很失望。']]},
{id:'sj',i:'🧮',t:'审计发现问题',d:'审计组指出你分管项目有几笔支出手续不全，金额不小。',o:[
['积极整改，补齐手续',{ach:2,biz:3},'问题整改到位，审计报告给了正面评价。'],
['找财务「做平」账目',{babi:9,clean:-7},'账面平了，但审计底稿还在人家手里。'],
['主动向纪委说明',{clean:4,rJ:5,favor:-2},'主动说明赢得了信任，纪委干部对你印象改观。']]},
{id:'gb',i:'📬',t:'提拔公示被举报',d:'你进入提拔考察名单，公示期间一封匿名举报信寄到了组织部。',o:[
['坦然接受调查',{clean:3,rO:4},'查无实据，组织部反而更信任你。'],
['托人打听举报人是谁',{babi:6,net:2,rO:-4},'打听的举动被组织部知道了，印象分大跌。'],
['请群众和同事写证明',{rep:4,rO:3},'一摞证明材料送上去，举报不攻自破。']]},
{id:'cq',i:'🏚️',t:'拆迁纠纷',d:'老城区改造涉及上百户，几户钉子户开出天价，工期被拖住。',o:[
['一户一策，耐心谈判',{rep:6,ach:4,health:-4},'谈了两个月，全部签约，还没发生一起冲突。'],
['强拆推进',{ach:6,rep:-10,babi:5},'进度是快了，视频却上了网，口碑崩了。'],
['调整规划，绕开钉子户',{ach:2,biz:3,money:-2},'方案改了又改，总算兼顾了各方。']]},
{id:'wh',i:'🎥',t:'网红打卡带火县城',d:'一位网红拍的夜市视频爆火，周末游客暴增，接待能力告急。',o:[
['连夜部署，增派人手疏导',{ach:7,rep:6,health:-4,favor:4},'游客体验拉满，县城上了央视新闻。'],
['趁热招商，打造文旅品牌',{ach:6,net:3,money:2},'几家民宿和餐饮品牌闻风而来。'],
['怕出事，限流劝退',{rep:-4,ach:-2},'热度散了，商户们骂声一片。']]},
{id:'hb',i:'🌫️',t:'环保督察',d:'中央环保督察组点名辖区一家化工厂偷排，限期整改。',o:[
['顶住压力关停整改',{ach:5,rep:6,net:-4,clean:3},'工厂老板找了很多人说情，你都没松口。'],
['帮企业打掩护拖延',{babi:10,clean:-8,money:3},'企业「感谢费」到账，督察组的回头看却在路上。'],
['推动企业转型升级',{ach:6,biz:3,rep:3},'企业上了环保设备，还成了绿色工厂示范。']]},
{id:'qx',i:'👷',t:'农民工欠薪讨薪',d:'一群农民工拉着横幅讨薪，包工头跑路，开发商推诿。',o:[
['协调开发商先行垫付',{rep:8,ach:3,health:-2},'工资发到手，工人们给你鞠躬。'],
['走法律程序，慢慢来',{rep:-4},'程序没错，但工人们等不起，舆情发酵。'],
['动用保证金并追究责任',{rep:6,ach:4,clean:2},'既发了钱，又把包工头列入黑名单。']]},
{id:'lm',i:'⚖️',t:'老领导落马',d:'提拔过你的老领导被纪委带走，坊间都在猜会不会牵连到你。',o:[
['主动向组织说明交往情况',{clean:4,rJ:4,rM:-5},'说明清楚，组织让你安心工作。'],
['赶紧切割，删聊天记录',{babi:5,clean:-3},'越切割越显得心虚，纪委的目光投了过来。'],
['相信组织，照常工作',{favor:2,rep:2},'风波过去，你安然无恙，还显得沉稳。']]},
{id:'tj',i:'🎓',t:'同学聚会攀比',d:'大学同学聚会，有人开豪车、有人当高管，轮到你介绍近况。',o:[
['坦然分享基层故事',{rep:2,net:3,health:2},'你的故事最接地气，老同学们听得入神。'],
['打肿脸充胖子请客',{money:-3,net:2,health:-2},'一顿饭花了半个月工资，回家心疼。'],
['借机拓展人脉资源',{net:6,biz:2},'几个同学在企业和高校，成了你的资源库。']]},
{id:'xq',i:'🏫',t:'学区房与孩子升学',d:'孩子快上小学了，好学区的房子价格不菲，配偶天天念叨。',o:[
['咬牙买学区房',{money:-25,child:10,rS:6,health:-2},'掏空积蓄，但孩子进了好学校，配偶很满意。'],
['就近入学，靠陪伴弥补',{child:6,rS:-2,money:2},'省下钱多陪孩子，成绩照样不错。'],
['托关系打招呼进名校',{child:9,babi:7,clean:-5,rS:5},'孩子进了名校，你却欠下人情和把柄。']]},
{id:'po',i:'💼',t:'配偶工作调动',d:'配偶单位效益下滑，想调到清闲些的事业单位，托你想办法。',o:[
['按公开招考走程序',{clean:4,rS:-3},'配偶有点埋怨，但理解你的难处。'],
['找人打招呼安排',{rS:8,babi:8,clean:-6,net:-2},'调动办成了，欠的人情和把柄也记下了。'],
['鼓励配偶考证转行',{rS:4,money:-2,child:2},'配偶考下了新证书，收入反而涨了。']]},
{id:'ds',i:'🥊',t:'竞争对手使绊',d:'同单位的竞争对手在背后散布你的「黑料」，还抢你的功劳。',o:[
['用业绩说话，不理会',{ach:4,favor:3,rR:-3},'领导心里有杆秤，你的沉稳加分了。'],
['搜集证据反击',{net:2,rR:-8,health:-3},'对手被警告，但你也落了个「不好惹」的名声。'],
['请他吃饭，化敌为友',{net:4,rR:10,money:-1},'一顿饭冰释前嫌，后来他还帮了你大忙。']]},
{id:'lw',i:'🏗️',t:'重大项目烂尾',d:'你引进的项目资金链断裂，工地停工，供应商堵门要钱。',o:[
['牵头重组，引入新投资方',{ach:5,rep:4,health:-5},'项目盘活，成了处置烂尾的典型案例。'],
['甩锅给前任和企业',{favor:-4,rep:-5},'没人买账，领导觉得你没担当。'],
['政府兜底垫付',{ach:-3,money:-3,rep:3},'群众的钱保住了，财政却背了包袱。']]},
{id:'lg',i:'🤧',t:'流感季来袭',d:'流感高发，医院人满为患，学校停课，群众有点恐慌。',o:[
['统筹医疗资源，公开信息',{rep:6,ach:4,health:-3},'信息透明、调度有序，恐慌很快平息。'],
['自己先病倒了，带病坚持',{health:-8,ach:3,favor:3},'领导来看望你，感动之余让你好好休息。'],
['居家办公，遥控指挥',{health:4,ach:-2},'身体保住了，工作效率打了折扣。']]},
{id:'xz',i:'❄️',t:'雪灾保供',d:'暴雪封路，蔬菜和天然气供应紧张，居民抢购囤货。',o:[
['连夜协调物资调运',{rep:7,ach:5,health:-5},'天亮前物资到位，居民群里全是感谢。'],
['发布保供承诺，稳定预期',{rep:5,biz:2},'承诺兑现，抢购潮退去。'],
['等雪自己化',{rep:-6,ach:-3},'三天没菜买，群众怨气冲天。']]},
{id:'db',i:'🧓',t:'低保户的难处',d:'一位独居老人因材料问题低保被停，拄着拐杖来找你。',o:[
['特事特办，恢复低保',{rep:6,clean:2},'老人逢人就夸你，口碑在社区传开。'],
['按规定让她补材料',{rep:-3,biz:1},'规定是规定，可老人跑了三趟也没补齐。'],
['自掏腰包先垫上',{rep:5,money:-0.5,clean:3},'钱不多，情意重，老人哭了。']]},
{id:'td',i:'🌱',t:'土地流转纠纷',d:'村集体土地流转租金分配不均，两派村民闹到乡政府。',o:[
['公开账目，重新分配',{rep:6,ach:3,clean:3},'账目一晒，矛盾化解大半。'],
['压一压，别闹大',{rep:-5,babi:3},'表面平静，私下告状信不断。'],
['引入第三方评估',{ach:4,biz:2,money:-1},'评估结果服众，流转顺利推进。']]},
{id:'yb',i:'🏥',t:'医保报销纠纷',d:'一位大病患者报销被卡，家属在政务大厅情绪崩溃。',o:[
['协调医保局特事特办',{rep:6,ach:2},'救命钱报下来了，家属送来锦旗。'],
['解释政策，爱莫能助',{rep:-4},'政策没错，但人心凉了。'],
['推动优化报销流程',{ach:5,biz:3,rep:4},'流程简化后，类似纠纷少了一大半。']]},
{id:'sp',i:'🍱',t:'校园食品安全',d:'家长反映学校食堂饭菜有异味，照片在家长群疯传。',o:[
['突击检查，公开结果',{rep:6,ach:4,clean:2},'查实一家供应商问题，立即更换，家长安心。'],
['让学校自查自纠',{rep:-5},'自查报告写得漂亮，家长根本不信。'],
['引入家长陪餐制度',{rep:7,ach:3},'家长轮流陪餐，食堂质量肉眼可见变好。']]},
{id:'sg',i:'🚑',t:'突发交通事故',d:'辖区发生多车相撞，伤亡不明，媒体记者已经赶到现场。',o:[
['第一时间赶赴现场指挥',{ach:6,favor:5,health:-4,rep:4},'处置果断有序，领导在会上表扬你。'],
['等汇报，遥控指挥',{favor:-4,rep:-3},'现场一团乱，记者拍到了指挥缺位。'],
['全力救人并安抚家属',{rep:7,ach:3,health:-3},'家属情绪稳定，善后工作顺利。']]},
{id:'cz',i:'💸',t:'财政紧张',d:'今年财政吃紧，单位经费砍了三成，几个项目要停。',o:[
['精打细算，保民生项目',{ach:4,biz:3,favor:3},'钱花在刀刃上，领导刮目相看。'],
['向上级哭穷争取转移支付',{net:3,ach:3,health:-2},'跑了几趟，争取到一笔补助。'],
['砍掉群众项目保运转',{rep:-6,ach:-2},'机关舒服了，群众骂娘了。']]},
{id:'sz',i:'💻',t:'数字政务创新',d:'上级推广「一网通办」，你单位基础差，排名倒数。',o:[
['亲自带队攻坚',{biz:6,ach:6,health:-3},'三个月冲到全市前列，成了观摩点。'],
['外包给科技公司',{ach:4,money:-4,babi:3},'效果不错，就是合同价格有点说不清。'],
['应付了事',{ach:-3,favor:-3},'考核垫底，被约谈整改。']]},
{id:'mt',i:'🎤',t:'媒体专访',d:'省台记者想采访你谈基层治理，这可是露脸的机会。',o:[
['认真准备，讲真话讲实事',{rep:6,favor:4,net:2},'节目播出反响好，你成了「网红干部」。'],
['大谈成绩，回避问题',{rep:-3,favor:2},'观众不买账，弹幕一片嘘声。'],
['婉拒采访，低调做事',{clean:2,ach:2},'领导说你沉稳，同事说你傻。']]},
{id:'zc',i:'🏡',t:'驻村帮扶',d:'组织选派干部驻村两年，这是锻炼机会，但家里孩子还小。',o:[
['主动报名去驻村',{ach:8,rep:7,favor:6,health:-4,rS:-5},'两年把村子带出了名堂，回来直接进入提拔名单。'],
['以家庭困难推辞',{rS:4,favor:-4},'陪了家人，机会给了别人。'],
['去半年轮换',{ach:4,rep:4,rS:-2},'两头兼顾，成绩也不差。']]},
{id:'dx',i:'🏫',t:'党校培训名额',d:'市委党校中青班只有一个名额，几个科长都在争。',o:[
['凭业绩争取',{biz:6,net:5,favor:4},'培训期间认识了一批各县区的骨干。'],
['让给老同志',{net:4,rep:3,favor:1},'老同志感激你，口碑也好了。'],
['托组织部长打招呼',{rO:5,babi:4,net:4,biz:5},'名额拿到了，人情也欠下了。']]},
{id:'jd',i:'🔄',t:'借调上级机关',d:'省厅想借调你去帮忙半年，活多累，但见世面、攒人脉。',o:[
['欣然前往，拼命干',{net:8,biz:5,favor:5,health:-4},'省厅领导记住你了，回来后路子宽了许多。'],
['婉拒，守好自己一亩三分地',{ach:3,rS:3},'本职工作稳扎稳打，就是少了个跳板。'],
['去，但谈好回来安排',{net:6,favor:3,biz:3},'有言在先，借调回来顺利解决了职级。']]},
{id:'fy',i:'🍷',t:'开发商的宴请',d:'房地产开发商设宴，席间暗示拿地后有「表示」，数额惊人。',o:[
['起身离席，严词拒绝',{clean:7,net:-3,rep:2},'开发商碰了钉子，你的底线人尽皆知。'],
['心动了，私下接触',{money:20,babi:18,clean:-12},'钱到账了，觉却睡不踏实了。'],
['虚与委蛇，收集证据举报',{clean:6,rJ:6,ach:3},'你把线索交给了纪委，开发商被查。']]},
{id:'jq',i:'🚩',t:'群众送锦旗',d:'你帮过的群众敲锣打鼓送来锦旗，记者也跟来了。',need:{rep:55},o:[
['谦逊接受，继续努力',{rep:5,favor:4},'锦旗挂在办公室，成了你的动力。'],
['请群众代表座谈听意见',{rep:6,ach:3},'又收集到一批民生诉求，逐项落实。'],
['低调婉拒',{clean:3,rep:2},'群众更敬重你了。']]},
{id:'jb',i:'✉️',t:'匿名举报信',d:'纪委转来一封举报信，称你「生活奢侈、与商人勾肩搭背」。',o:[
['主动说明，接受核查',{clean:3,rJ:5},'核查属实是误会，纪委为你澄清。'],
['慌了神，到处托人',{babi:5,favor:-3},'本来没事，托人托出了事。'],
['反思作风，低调做人',{clean:4,net:-2},'从此饭局能推就推，名声反而好了。']]},
{id:'sc',i:'🏭',t:'安全生产事故',d:'一家企业发生事故，虽无人员死亡，但影响恶劣，问责在即。',o:[
['主动担责，全面整改',{ach:3,favor:2,rep:3,health:-3},'态度诚恳、整改彻底，问责从轻。'],
['推卸责任给企业',{favor:-6,rep:-5},'调查组一查，你的监管责任跑不掉。'],
['连夜开展全域排查',{ach:6,rep:4,health:-5},'排查出几十处隐患，亡羊补牢。']]},
{id:'ys',i:'🤝',t:'营商环境座谈会',d:'企业家们吐槽审批慢、检查多，话说得很不客气。',o:[
['当场认领问题，限期整改',{ach:6,rep:4,net:3},'三个月后企业家们送来感谢信。'],
['打官腔，强调困难',{rep:-4,ach:-2},'企业家们摇头离场。'],
['建立企业家直通车机制',{ach:7,biz:4,net:4},'机制被全市推广，你成了改革典型。']]},
{id:'gq',i:'🏘️',t:'老旧小区改造',d:'改造资金有限，居民对加装电梯意见不一，低层住户强烈反对。',o:[
['挨家挨户做工作',{rep:7,ach:4,health:-4},'磨破嘴皮子，电梯装上了，低层也给了补偿。'],
['一刀切强行推进',{ach:4,rep:-8},'电梯装了，民心丢了。'],
['申请专项债扩大资金盘',{ach:5,net:3,money:-1},'资金到位，改造标准还提高了。']]},
{id:'zb',i:'📦',t:'直播带货助农',d:'农产品滞销，有人建议你出镜直播带货，干部直播可是双刃剑。',o:[
['放下架子亲自上镜',{rep:8,ach:6,money:2},'一晚卖空滞销果，你成了「带货书记」式人物。'],
['请网红来帮忙',{ach:4,money:-2,rep:3},'销量不错，你也落个务实名声。'],
['怕违规，拒绝尝试',{ach:-2,rep:-3},'果子烂在地里，农民叹气。']]},
{id:'zd',i:'♟️',t:'站队难题',d:'两位主要领导意见相左，都在拉拢你表态，站错队后果严重。',o:[
['只认工作，不站队',{clean:4,favor:-2,rep:3},'两边都不讨好，但都觉得你可靠。'],
['押注强势一方',{favor:7,net:3,babi:4},'押对了，前途一片光明；押错了……这次你押对了。', {p:0.4,fd:{favor:-12,net:-5},ft:'你押错了宝，新领导上任后把你边缘化了。'}],
['装糊涂，拖字诀',{biz:2,favor:-1},'风波过去，你安然无恙。']]},
{id:'th',i:'🗣️',t:'纪委谈话提醒',d:'纪委干部约你喝茶，提醒你「注意与商人的交往边界」。',need:{babi:20},o:[
['虚心接受，立即整改',{clean:5,babi:-6,rJ:5},'及时刹车，纪委对你的态度很满意。'],
['表面答应，私下照旧',{babi:6,clean:-5},'谈话记录在案，下次就不是喝茶了。'],
['主动交代小问题',{clean:6,babi:-12,rJ:7,favor:-2},'主动交代从轻处理，你卸下了包袱。']]},
{id:'kh',i:'📊',t:'组织考察谈话',d:'组织部来考察干部，找你谈话了解班子和同事情况。',o:[
['客观公正，实事求是',{rO:6,favor:3,clean:2},'组织部觉得你政治素质过硬。'],
['趁机给对手上眼药',{rR:-8,rO:-3,babi:3},'组织部见多识广，你的小心思被看穿了。'],
['多谈工作，少谈人事',{rO:4,biz:2},'谈话滴水不漏，印象分拉满。']]},
{id:'qm',i:'🎁',t:'节前「慰问」',d:'逢年过节，几个下属和企业送来土特产和红包，推都推不掉。',o:[
['全部退回并登记',{clean:6,rep:3},'廉洁过节，你的规矩立住了。'],
['土特产留下，红包退回',{clean:2,net:2,babi:2},'人情世故拿捏得恰到好处。'],
['来者不拒',{money:4,babi:9,clean:-8},'节过得很滋润，心里却埋了雷。']]},
{id:'gz',i:'🏠',t:'购房置业',d:'房价在涨，配偶催着换大房子，首付还差一截。',o:[
['贷款买房，月供压力大',{money:-30,child:5,rS:7,health:-2},'住进新房，月供让你不敢躺平。'],
['继续租房攒钱',{money:3,rS:-3},'配偶有点失落，但现金流健康。'],
['买远郊小户型过渡',{money:-15,rS:3,child:3},'通勤远了点，总算有了自己的窝。']]},{id:'e01',i:'☎️',t:'12345热线工单积压',d:'市长热线转来一批工单，涉及噪音、违停、路灯不亮，要求3个工作日内办结回复。',o:[
['逐件督办，亲自回访',{exe:4,loyal:4,health:-2},'办结率冲到全区前列，群众满意度回访给了好评。'],
['转给街道社区了事',{exe:-2,loyal:-3},'工单在系统里转圈，群众打了第二次电话。'],
['建台账分类限时办',{cap:3,exe:3},'台账一清，积压工单一周清零。']]}
,{id:'e02',i:'🌆',t:'创文迎检冲刺',d:'文明城市测评组下周暗访，背街小巷、农贸市场都是扣分重灾区。',o:[
['全员上街，包片整改',{exe:5,loyal:3,health:-4},'测评顺利过关，市里通报表扬。'],
['临时突击，检查组走后恢复',{exe:2,babi:3},'面子工程被暗访拍到，反而扣了分。'],
['发动商户居民共治',{loyal:5,cap:2},'商户自发落实门前三包，氛围上来了。']]}
,{id:'e03',i:'🏗️',t:'耕地保护图斑整改',d:'卫星图斑显示辖区有几处耕地被占用建大棚房，限期整改恢复。',o:[
['依法拆除，恢复耕种',{clean:4,loyal:3,net:-2},'图斑销号，守住了耕地红线。'],
['找关系申请「调图」',{babi:7,clean:-5,net:2},'图是调了，督察组下来可不好交代。'],
['分类处置，补办手续',{cap:3,exe:3},'合规的补手续、违规的拆，稳妥过关。']]}
,{id:'e04',i:'🏘️',t:'老旧小区改造',d:'上世纪90年代的小区要改造，居民对加装电梯和停车位意见不一。',o:[
['挨家挨户征求意见',{loyal:6,exe:3,health:-3},'方案几易其稿，居民代表签字同意。'],
['按设计方案直接施工',{exe:3,loyal:-5},'施工队被堵在门口，工期拖了一个月。'],
['引入社会资本参与',{cap:4,net:2,money:1},'改造不花财政多少钱，还新增了养老驿站。']]}
,{id:'e05',i:'🔥',t:'燃气安全排查',d:'外地燃气爆炸事故后，上级要求全覆盖排查餐饮场所燃气隐患。',o:[
['逐户过筛，隐患清零',{exe:5,loyal:4,health:-2},'查出并整改隐患上百处，群众安心。'],
['发个通知让商户自查',{exe:-2,babi:3},'自查流于形式，督查组抽查发现问题。'],
['加装燃气报警器补贴',{loyal:5,money:-1},'小投入大安全，商户纷纷点赞。']]}
,{id:'e06',i:'🛵',t:'电动车充电棚',d:'居民电动车飞线充电屡禁不止，社区想建集中充电棚，选址却吵翻了天。',o:[
['协调选址，居民投票',{loyal:5,cap:2},'投票选出大家都接受的位置，充电棚建成。'],
['强行拆除飞线',{exe:3,loyal:-4},'飞线拆了，怨气也攒下了。'],
['引入运营商免费建棚',{cap:4,net:2},'企业出资建设运营，居民扫码充电便宜。']]}
,{id:'e07',i:'🌾',t:'秸秆禁烧巡查',d:'秋收季秸秆焚烧多发，卫星火点监测天天通报，乡镇干部疲于奔命。',o:[
['秸秆还田补贴+巡查',{loyal:4,exe:4,money:-1},'火点清零，农民还得了补贴。'],
['见烟就罚，从严处理',{exe:3,loyal:-5},'火点少了，干群关系也紧了。'],
['引进秸秆回收企业',{cap:4,exp:3},'秸秆变饲料，农民抢着卖。']]}
,{id:'e08',i:'⛏️',t:'尾矿库治理',d:'辖区一座尾矿库坝体渗漏，汛期临近，下游还有两个村庄。',rankMin:3,o:[
['立即排险，加固坝体',{exp:6,loyal:5,health:-3},'汛期安然度过，省厅专门表扬。'],
['先监测观察再说',{exp:-3,babi:4},'渗漏扩大，半夜紧急转移群众，虚惊一场。'],
['争取专项治理资金',{cap:4,exp:4,net:2},'资金到位，尾矿库闭库治理提上日程。']]}
,{id:'e09',i:'🌧️',t:'防汛值班夜',d:'暴雨红色预警，你带班值守，低洼地带几个村需要提前转移。',o:[
['连夜组织转移群众',{loyal:6,grit:3,health:-4},'全员安全转移，天亮后群众送来热粥。'],
['电话通知村干部注意',{loyal:-3,exe:-2},'一户老人被困，消防员蹚水救出，险些出事。'],
['坐镇指挥部调度物资',{exe:5,cap:3},'调度有序，险情逐一化解。']]}
,{id:'e10',i:'📂',t:'信访积案化解',d:'一件拖了八年的信访积案，信访人每月都来，扬言进京上访。',who:'leader',o:[
['包案化解，找准症结',{loyal:6,cap:3,health:-3},'历史遗留问题一次解决，信访人送来锦旗。'],
['花钱买平安',{money:-3,babi:5,loyal:-2},'钱花了，人下个月又来了。'],
['依法终结，耐心解释',{clean:3,cap:2},'程序走完，信访人虽不满意但不再闹了。']]}
,{id:'e11',i:'🔎',t:'巡察整改回头看',d:'巡察组反馈的问题整改期限将至，还有几项硬骨头没啃完。',who:'discipline',o:[
['逐项销号，举一反三',{clean:5,exe:4},'整改报告一次通过，巡察组评价很高。'],
['纸面整改，应付交差',{babi:6,clean:-5},'回头看被抓了现行，通报批评。'],
['主动向纪委汇报进度',{rJ:6,clean:3},'纪委干部高铁军点头：「态度是端正的。」']]}
,{id:'e12',i:'🧾',t:'预算绩效评价',d:'财政要求对重点项目开展绩效评价，几个项目花钱多、效果差。',o:[
['该砍的砍，该压的压',{cap:4,clean:3,net:-2},'压减低效支出，钱用在刀刃上。'],
['评价走过场，皆大欢喜',{babi:4,net:3},'报告写得漂亮，问题一个没解决。'],
['引入第三方评估',{cap:5,exe:2},'评估结果公开，部门主动整改。']]}
,{id:'e13',i:'🛒',t:'政府采购争议',d:'一个采购项目落标供应商投诉，称评标不公，要求废标重招。',o:[
['依法复核，公开答复',{clean:4,cap:3},'复核结论经得起检验，投诉人服气了。'],
['息事宁人，废标重招',{exe:-2,babi:3},'项目拖了三个月，供应商反而更多疑虑。'],
['请纪委全程监督',{rJ:5,clean:4},'监督下重招，结果无可挑剔。']]}
,{id:'e14',i:'📐',t:'工程招投标围标线索',d:'群众举报某工程存在围标串标，几家投标公司法人互相是亲戚。',who:'discipline',o:[
['移交纪委和公安侦查',{clean:6,rJ:5,net:-3},'围标团伙被端，招投标市场清净了。'],
['内部约谈，警告了事',{babi:6,clean:-5},'风声传出去，举报人转而向上级反映。'],
['暂停招标，重新设计标段',{cap:4,clean:3},'标段拆分后竞争充分，造价还降了。']]}
,{id:'e15',i:'🤝',t:'招商对赌协议',d:'引进的企业要求签对赌协议：税收达不到约定，政府要补差价。',o:[
['审慎签约，设置退出条款',{cap:5,exp:4},'企业超额完成税收，对赌双赢。'],
['为完成任务全盘接受',{exp:6,babi:6},'企业经营不善，财政真金白银补了差价。'],
['拒绝对赌，改给政策扶持',{clean:3,exp:2},'企业最终还是落户了，风险可控。']]}
,{id:'e16',i:'🏦',t:'土地出让金下滑',d:'房地产市场低迷，土地出让收入腰斩，财政收支压力陡增。',rankMin:4,o:[
['盘活存量资产，压减开支',{cap:5,exe:4},'过紧日子，保住了三保支出。'],
['举债上项目拉投资',{exp:5,babi:5,health:-2},'投资上去了，债务率也亮了黄灯。'],
['培育税源，扶持实体企业',{exp:6,loyal:3},'工业税收补上了土地出让的窟窿。']]}
,{id:'e17',i:'🏚️',t:'保交楼攻坚',d:'一个楼盘停工两年，购房者每月维权，要求保交楼专班拿出方案。',o:[
['协调银行续贷，复工建设',{loyal:7,exp:5,health:-4},'楼盘复工，业主群里一片感谢。'],
['推给开发商自行解决',{loyal:-6,amb:-2},'业主堵了售楼部，视频上了热搜。'],
['引入国企接盘续建',{cap:5,loyal:5},'国企接手，交付有了时间表。']]}
,{id:'e18',i:'💸',t:'农民工工资支付',d:'年底农民工讨薪高峰，几个工地拖欠工资，专班要求清零。',o:[
['约谈开发商，动用保证金',{loyal:6,exe:4},'工资全部发放，农民工安心回家过年。'],
['让工人走劳动仲裁',{loyal:-4,exe:-2},'程序太慢，工人拉横幅去了市政府。'],
['建立工资专户长效机制',{cap:4,loyal:4},'从源头堵住欠薪，经验被推广。']]}
,{id:'e19',i:'👵',t:'养老诈骗宣传',d:'辖区老人被「保健品投资」骗走养老钱，派出所建议联合宣传。',o:[
['进社区开防骗讲座',{loyal:5,cap:2},'老人们学会了识别套路，还当起宣传员。'],
['发发传单了事',{loyal:-2},'传单被当废纸卖了，骗子又来了。'],
['联合银行拦截异常转账',{loyal:6,exe:3},'成功拦截三起，保住老人积蓄。']]}
,{id:'e20',i:'💻',t:'一网通办改革',d:'数字政府建设要求政务服务事项网上办，几个部门数据不通。',o:[
['牵头打通数据壁垒',{cap:6,exe:4,net:-2},'群众办事不用跑第二趟，改革上了省报。'],
['各部门各搞一套系统',{cap:-2,exe:-2},'系统林立，群众更糊涂了。'],
['先试点高频事项',{cap:4,loyal:4},'出生、入学、退休一件事办成，口碑很好。']]}
,{id:'e21',i:'🎙️',t:'领导调研接待',d:'省领导下周来调研，点名要看基层治理，接待方案要你把关。',who:'leader',o:[
['实事求是，展示真实面貌',{loyal:3,rL:4,clean:2},'领导看得很细，夸你们不搞花架子。'],
['精心布置「盆景」点位',{rL:5,babi:4,loyal:-2},'调研圆满，但基层干部怨声载道。'],
['提前把问题清单备好汇报',{cap:4,rL:5},'领导当场协调解决了两个难题。']]}
,{id:'e22',i:'📅',t:'会议减负',d:'基层反映会议太多，一天三场视频会，要求整治「指尖上的形式主义」。',o:[
['合并会议，严控发文',{exe:4,loyal:4,net:-2},'基层干部欢呼，工作效率反而高了。'],
['口头强调，照旧开会',{loyal:-3},'减负文件发了，会议一场没少。'],
['推行无会日制度',{cap:4,exe:3},'每周两天无会日，干部能下基层了。']]}
,{id:'e23',i:'🔄',t:'借调市直机关',d:'市直部门缺人，想借调你去帮忙半年，回来可能有位置。',who:'org',o:[
['去，开阔眼界攒人脉',{net:6,cap:3,health:-2},'借调期间表现突出，组织部记住了你。'],
['婉拒，基层更需要你',{loyal:4,rO:-2},'扎根基层，群众基础更牢了。'],
['去，但谈好借调期限',{net:4,cap:2,rO:2},'进退有据，两边都满意。']]}
,{id:'e24',i:'🏕️',t:'驻村第一书记',d:'组织选派第一书记驻村两年，名单里有你，村里条件艰苦。',who:'org',o:[
['欣然接受，带项目进村',{loyal:8,exp:6,health:-4,happy:-3},'村集体收入翻番，你成了村民的贴心人。'],
['以家庭困难推辞',{rO:-5,amb:-3,happy:3},'组织上没说什么，印象分却扣了。'],
['去，但争取配套政策',{loyal:6,exp:5,net:2},'带着政策和资金进村，干得风生水起。']]}
,{id:'e25',i:'🌐',t:'东西部协作',d:'对口帮扶的西部县来招商，希望引进你们的企业和人才。',o:[
['牵线搭桥，产业协作',{exp:5,loyal:4,net:3},'两地共建产业园，协作上了新闻联播。'],
['捐点物资应付',{loyal:-2,money:-1},'对方礼貌道谢，心里并不买账。'],
['派干部挂职交流',{cap:4,net:4},'挂职干部带回了新思路。']]}
,{id:'e26',i:'🏢',t:'营商环境评价',d:'全省营商环境评价排名公布，你们排在中游，企业反映审批慢。',o:[
['对标先进，流程再造',{cap:5,exp:5},'审批时限压缩一半，企业点赞。'],
['找评价机构「沟通」',{babi:6,net:2},'排名上去了，问题还在原地。'],
['开企业家座谈会听真话',{loyal:4,cap:3,net:3},'企业家直言不讳，整改清单列了二十条。']]}
,{id:'e27',i:'🪟',t:'政务服务窗口改革',d:'群众反映窗口排队久、材料反复交，要求推行综合窗口。',o:[
['一窗受理，后台流转',{loyal:6,exe:4},'办事时间减半，群众满意度创新高。'],
['增加窗口人员硬扛',{exe:2,money:-1},'队是短了，成本也上去了。'],
['推行预约和网上办',{cap:4,loyal:4},'年轻人网上办，老人有帮办专员。']]}
,{id:'e28',i:'🏞️',t:'河湖清四乱',d:'河道管理范围内有违建和堆场，河长制考核要求限期清理。',o:[
['依法拆除，恢复河道',{clean:4,loyal:4,net:-2},'河道通畅，汛期行洪无忧。'],
['只清理表面应付考核',{babi:4,exe:-2},'考核组无人机一飞，全露馅了。'],
['疏堵结合，异地安置堆场',{cap:4,loyal:3},'企业有去处，河道也清了。']]}
,{id:'e29',i:'🧱',t:'违建拆除风波',d:'城中村一栋违建要拆，房主是烈属，情绪激动，媒体在关注。',o:[
['上门沟通，妥善安置',{loyal:6,cap:3,health:-2},'房主理解配合，拆除平稳完成。'],
['强拆，速战速决',{exe:4,loyal:-8,babi:3},'视频上网，舆情发酵了三天。'],
['暂缓拆除，先做工作',{loyal:2,exe:-2},'拖了两个月，违建反而又加盖了一层。']]}
,{id:'e30',i:'⛰️',t:'矿山修复',d:'废弃矿山生态修复项目资金到位，施工方想偷工减料。',o:[
['全程监理，验收从严',{clean:5,exp:4},'矿山披上绿装，成了网红打卡地。'],
['睁只眼闭只眼',{money:3,babi:8,clean:-6},'修复成了刷绿漆，督察组一眼看穿。'],
['引入专业机构评估',{cap:4,clean:3},'评估报告公开，施工方不敢造假。']]}
,{id:'e31',i:'🎓',t:'人才引进安家费',d:'引进的博士团队要求兑现安家费和科研启动资金，财政有点紧。',o:[
['按约兑现，诚信留人',{exp:5,net:3,money:-2},'博士团队安心扎根，还带回了项目。'],
['拖一拖再说',{exp:-3,net:-3},'人才寒心，两个骨干跳槽去了邻市。'],
['分期兑现并配套服务',{cap:4,exp:4},'人才专员全程服务，口碑传开了。']]}
,{id:'e32',i:'🔬',t:'科技型企业培育',d:'高新技术企业申报季，企业反映不懂政策，科技局人手不足。',o:[
['组织申报辅导会',{exp:5,cap:3},'新增高企十几家，奖励资金到账。'],
['让企业自己找中介',{exp:-2,net:-2},'中介收费高，企业怨声载道。'],
['建立梯度培育库',{cap:5,exp:4},'后备企业源源不断，创新氛围浓了。']]}
,{id:'e33',i:'🚜',t:'高标准农田建设',d:'高标准农田项目涉及土地平整，几户农民不愿流转土地。',o:[
['算清收益账，逐户动员',{loyal:5,exp:4,health:-2},'土地连片整治，亩产明显提升。'],
['行政命令强推',{exe:3,loyal:-6},'推土机被拦在田头，闹上了县里。'],
['调整设计避开争议地块',{cap:3,loyal:3},'方案微调，各方都接受了。']]}
,{id:'e34',i:'🚻',t:'厕所革命验收',d:'农村改厕验收发现部分厕所不能用，群众戏称「摆设厕所」。',o:[
['逐户排查，整改到位',{loyal:6,exe:4},'改厕真正好用，群众竖起大拇指。'],
['验收表上签字了事',{babi:5,loyal:-4},'督查暗访曝光，你被约谈。'],
['建立管护长效机制',{cap:4,loyal:4},'粪污清运有人管，厕所长久好用。']]}
,{id:'e35',i:'🅿️',t:'停车难治理',d:'老城区停车难，居民和商户为车位吵架，12345投诉不断。',o:[
['错时共享+新建停车场',{loyal:6,cap:4},'新增车位上千个，投诉量大降。'],
['严管重罚违停',{exe:3,loyal:-3,money:1},'秩序好了，民怨也起来了。'],
['推广智慧停车系统',{cap:4,loyal:3},'手机找车位，方便又透明。']]}
,{id:'e36',i:'🔌',t:'充电桩进小区',d:'新能源车主越来越多，小区电容不足，物业和业主僵持不下。',o:[
['协调电力扩容，分批安装',{loyal:5,cap:3},'充电桩进小区，车主们安心了。'],
['让业主自己想办法',{loyal:-4},'飞线充电又出现了，安全隐患大。'],
['建设集中充电站',{exp:4,loyal:4},'快充站建成，成了便民亮点。']]}
,{id:'e37',i:'👶',t:'托育养老难题',d:'双职工家庭反映托育贵、养老难，人大代表联名提出建议。',o:[
['推动普惠托育和社区养老',{loyal:7,exp:4},'家门口的托育园和老年食堂开起来了。'],
['回复「正在研究」',{loyal:-4,amb:-2},'代表不满意，建议被列为重点督办。'],
['引入社会力量运营',{cap:4,loyal:5},'专业机构运营，价格还便宜。']]}
,{id:'e38',i:'📑',t:'基层报表负担',d:'乡镇干部反映报表多、APP多，一天要填十几个系统。',o:[
['清理整合，数据共享',{exe:5,loyal:5,net:-2},'报表砍掉一半，基层拍手叫好。'],
['口头减负，实际照旧',{loyal:-4},'干部们私下吐槽「减负减了个寂寞」。'],
['推行一次采集多方复用',{cap:5,exe:3},'数据跑路代替干部跑腿。']]}
,{id:'e39',i:'🛡️',t:'值班值守抽查',d:'节假日期间上级电话抽查值班，你带班那天正好有事外出。',o:[
['如实说明并立即返岗',{clean:3,exe:2},'态度诚恳，抽查组未予追究。'],
['让下属冒名接听',{babi:5,clean:-4},'声音被听出来，通报批评。'],
['提前调班，安排妥当',{exe:4,cap:2},'值班表滴水不漏，抽查顺利通过。']]}
,{id:'e40',i:'🔐',t:'保密检查',d:'保密局检查发现个别干部用微信传工作文件，要求整改。',o:[
['全员培训，配齐保密设备',{exe:4,clean:3},'保密意识入脑入心，检查过关。'],
['批评教育了事',{exe:-2,babi:3},'下次检查又发现同样问题。'],
['建章立制，纳入考核',{cap:4,exe:3},'保密工作成了单位标杆。']]}
,{id:'e41',i:'🎖️',t:'退役军人安置',d:'一批退役士兵安置岗位不理想，联名要求重新分配。',o:[
['挖掘优质岗位，公开选岗',{loyal:6,exe:4},'阳光安置，退役军人满意而归。'],
['按原方案强行分配',{loyal:-5},'信访不断，市里挂牌督办。'],
['鼓励自主就业加扶持',{cap:4,loyal:4,money:-1},'创业扶持到位，几人成了致富带头人。']]}
,{id:'e42',i:'🚨',t:'应急演练',d:'全市地震应急演练，你负责的片区脚本写得太理想化。',o:[
['按实战标准重排脚本',{exe:5,grit:3},'演练逼真，评估组给了高分。'],
['照脚本演完就行',{exe:-2},'评估组指出多处脱离实际。'],
['邀请群众参与演练',{loyal:5,exe:3},'群众自救互救能力提升了。']]}
,{id:'e43',i:'🌡️',t:'高温干旱保供水',d:'持续高温，农村饮水困难，送水车天天跑，群众盼着长效解决。',o:[
['应急送水+管网延伸',{loyal:7,exp:4,health:-3},'自来水通到村里，群众放鞭炮庆祝。'],
['只送水不治本',{loyal:-2,money:-1},'年年送水，年年被骂。'],
['打深井建水厂',{exp:5,loyal:5},'水源有了保障，旱情不再愁。']]}
,{id:'e44',i:'🏔️',t:'地质灾害隐患点',d:'监测员报告山体裂缝扩大，下方住着十几户人家。',o:[
['立即转移，专业勘查',{loyal:7,grit:4,health:-3},'滑坡发生时无人伤亡，决策救了命。'],
['再观察几天',{loyal:-6,babi:3},'裂缝夜里扩大，紧急转移手忙脚乱。'],
['搬迁安置一劳永逸',{exp:5,loyal:6},'村民搬进新居，隐患点销号。']]}
,{id:'e45',i:'🌲',t:'森林防火季',d:'清明前后上坟烧纸多发，护林员人手不足，火险等级高。',o:[
['设卡检查，倡导文明祭扫',{loyal:4,exe:4},'整个防火季零火情。'],
['封山禁入，一刀切',{exe:3,loyal:-4},'群众怨气大，偷偷进山的更多了。'],
['无人机巡护+地面巡查',{cap:4,exe:4},'科技防灭火，效率翻倍。']]}
,{id:'e46',i:'💊',t:'药品安全抽检',d:'抽检发现一家药店销售过期药品，店主是下岗职工，哭诉不易。',o:[
['依法处罚并帮其整改',{clean:4,loyal:3},'罚得心服口服，药店规范经营。'],
['同情放行',{babi:5,clean:-5},'过期药卖给老人，差点出事。'],
['全辖区药店大排查',{exe:5,loyal:4},'排查整改一批，群众用药更安心。']]}
,{id:'e47',i:'🚌',t:'校车安全整治',d:'农村校车超员问题突出，家长担心，运营方哭穷。',o:[
['财政补贴+严格监管',{loyal:6,exe:4,money:-1},'校车规范运营，家长放心。'],
['严查严罚，停运整顿',{exe:3,loyal:-3},'孩子没车坐，家长又来投诉。'],
['开通定制公交接送',{cap:4,loyal:5},'公交进村接送学生，安全又便宜。']]}
,{id:'e48',i:'🏊',t:'防溺水工作',d:'暑期来临，野泳溺水事故高发，水域看管人手不足。',o:[
['重点水域专人值守+宣传',{loyal:6,exe:4,health:-2},'整个暑期零溺亡。'],
['立块警示牌了事',{loyal:-3,babi:2},'还是出了事故，家属到政府讨说法。'],
['建游泳池疏堵结合',{exp:4,loyal:5},'孩子们有了安全去处。']]}
,{id:'e49',i:'🧒',t:'未成年人保护',d:'发现一名留守儿童长期无人照料，辍学在家，情况令人揪心。',o:[
['协调民政教育联合救助',{loyal:7,cap:2},'孩子重返校园，有了结对帮扶干部。'],
['通知其父母回来管',{loyal:-3},'父母在外打工，问题依旧。'],
['纳入困境儿童保障',{loyal:6,exe:3},'生活补贴和监护指导都到位了。']]}
,{id:'e50',i:'♿',t:'残疾人补贴发放',d:'残疾人两项补贴发放不及时，残疾人朋友到窗口反映。',o:[
['查清堵点，按月足额发',{loyal:6,exe:4},'补贴准时到账，残疾人送来感谢信。'],
['让他们回去等通知',{loyal:-5},'事情被发到网上，舆论哗然。'],
['主动发现，免申即享',{cap:5,loyal:5},'数据比对自动发放，不漏一人。']]}
,{id:'e51',i:'🆘',t:'临时救助申请',d:'一户家庭因病致贫，申请临时救助，材料还缺几样。',o:[
['容缺受理，先救助后补材料',{loyal:6,clean:2},'救命钱及时到账，一家人缓过劲来。'],
['材料不全不受理',{loyal:-5,clean:1},'群众寒心，锦旗变投诉。'],
['链接慈善资源帮扶',{loyal:5,net:2},'政府救助加社会捐赠，难关渡过。']]}
,{id:'e52',i:'🎗️',t:'慈善捐赠风波',d:'企业捐赠物资被质疑去向不明，捐赠方要求公开明细。',o:[
['全面公开，接受审计',{clean:6,loyal:4},'账目清清白白，公信力反而提升。'],
['含糊回应，拖延公布',{clean:-5,babi:4},'质疑声越来越大，纪委介入调查。'],
['请捐赠方参与分配',{loyal:5,net:3},'阳光操作，企业追加了捐赠。']]}
,{id:'e53',i:'👴',t:'老干部工作',d:'退休老干部反映活动场所太小，医疗报销跑腿多。',who:'elder',o:[
['改造活动中心，优化报销',{loyal:5,rM:6,money:-1},'老干部们满意，马长青直夸你念旧情。'],
['经费紧张，往后排排',{rM:-5,loyal:-2},'老干部们联名写信反映。'],
['组织老干部发挥余热',{loyal:5,net:3,rM:4},'老干部宣讲团成了品牌。']]}
,{id:'e54',i:'🧑‍🤝‍🧑',t:'青年人才驿站',d:'外地青年求职住宿贵，团委提议建青年人才驿站免费住七天。',o:[
['盘活闲置资产建驿站',{exp:4,loyal:5,amb:2},'驿站火了，年轻人愿意留下来。'],
['没预算，做不了',{amb:-2,loyal:-2},'人才流向了邻市。'],
['与酒店合作补贴房费',{cap:3,loyal:4,money:-1},'轻资产运营，效果一样好。']]}
,{id:'e55',i:'📣',t:'扫黑除恶线索',d:'群众举报村霸把持村务、强揽工程，村干部敢怒不敢言。',o:[
['移交公安纪委联合查办',{clean:6,loyal:6,grit:3},'村霸落网，村民放鞭炮庆祝。'],
['怕惹麻烦，压下线索',{babi:7,clean:-6,loyal:-4},'村霸变本加厉，举报人进京上访。'],
['先摸排取证再收网',{cap:4,clean:4},'证据扎实，一网打尽。']]}
,{id:'e56',i:'🛍️',t:'消费维权调解',d:'健身房跑路，上百名会员预付卡打水漂，集体投诉。',o:[
['约谈商场，协调退费',{loyal:6,exe:4},'大部分会员拿回退款，事态平息。'],
['让会员走司法程序',{loyal:-4},'维权群越闹越大，媒体跟进报道。'],
['推行预付卡资金监管',{cap:5,loyal:4},'从源头防范跑路，经验全市推广。']]}
,{id:'e57',i:'🍜',t:'食品安全抽检不合格',d:'一家网红餐厅抽检出添加剂超标，老板托人说情想压下结果。',o:[
['依法公布，停业整改',{clean:6,loyal:4,net:-2},'消费者拍手称快，餐厅整改后更规范。'],
['收钱压下抽检结果',{money:4,babi:9,clean:-8},'钱收了，抽检报告却在人家手里。'],
['公布结果并指导整改',{clean:4,loyal:4,cap:2},'处罚与帮扶并重，行业风气好转。']]}
,{id:'e58',i:'🏭',t:'特种设备隐患',d:'一台老旧电梯故障频发，物业和业委会互相推诿维修责任。',o:[
['协调维修基金紧急启用',{loyal:6,exe:4},'电梯修好了，老人不用爬楼了。'],
['贴封条停用电梯',{exe:2,loyal:-5},'高层居民出行难，投诉不断。'],
['推动电梯保险+维保改革',{cap:4,loyal:4},'保险兜底，维保质量上来了。']]}
,{id:'e59',i:'🌧️',t:'城市内涝治理',d:'一场暴雨多处积水，网友调侃「看海模式」，排水管网欠账多。',o:[
['系统治理，改造管网',{exp:6,loyal:5,health:-2},'第二年暴雨，积水点明显减少。'],
['临时抽排，应付过去',{exe:2,loyal:-3},'年年看海，年年被骂。'],
['海绵城市试点建设',{cap:5,exp:4},'试点片区告别内涝，成了示范。']]}
,{id:'e60',i:'🚗',t:'网约车合规整治',d:'非法营运车辆扰乱市场，出租车司机集体反映不公平。',o:[
['疏堵结合，合规化引导',{cap:4,loyal:4},'市场秩序恢复，从业者都有饭吃。'],
['一律严打扣车',{exe:3,loyal:-3,money:1},'矛盾激化，围堵运管所。'],
['搭建合规平台对接',{exp:4,net:2},'司机转入合规平台，收入还稳了。']]}
,{id:'e61',i:'📚',t:'农家书屋闲置',d:'农家书屋书籍陈旧无人问津，检查要求提质增效。',o:[
['更新图书，办读书活动',{loyal:4,cap:2},'书屋热闹起来，孩子放学就来。'],
['刷墙换牌应付检查',{babi:3,exe:-2},'检查组翻开借阅登记，一眼看穿。'],
['与学校共建共享',{loyal:5,cap:3},'书屋成了第二课堂。']]}
,{id:'e62',i:'🎭',t:'送戏下乡',d:'文化惠民演出下乡，村民反映节目老套，年轻人没兴趣。',o:[
['按群众点单排节目',{loyal:5,cap:2},'广场坐满了人，掌声不断。'],
['照旧演完走人',{loyal:-2},'台上热闹，台下没几个人。'],
['培育本土文艺队伍',{loyal:6,exp:3},'村民自己演自己，越演越红火。']]}
,{id:'e63',i:'🧑‍🌾',t:'合作社带头人',d:'返乡青年创办合作社想扩大规模，缺资金缺技术。',o:[
['对接贷款和农技专家',{exp:5,loyal:5},'合作社带动上百户增收。'],
['让其自己想办法',{loyal:-3},'青年心灰意冷，又外出打工了。'],
['纳入乡村振兴扶持名单',{exp:4,loyal:4,net:2},'政策资金到位，产业做大做强。']]}
,{id:'e64',i:'🏥',t:'县域医共体改革',d:'乡镇卫生院留不住医生，群众小病也往县城跑。',rankMin:3,o:[
['专家下沉，远程会诊',{loyal:6,exp:5},'群众在家门口看上专家号。'],
['提高乡镇医生待遇',{loyal:5,money:-2,exp:3},'医生愿意留下来了。'],
['维持现状',{loyal:-3},'卫生院越来越冷清。']]}
,{id:'e65',i:'🎒',t:'课后服务提质',d:'双减后课后服务家长不满意，反映变成变相补课。',o:[
['丰富社团课程，严查补课',{loyal:6,cap:3},'孩子开心，家长放心。'],
['收费标准一刀切',{loyal:-3,exe:2},'学校积极性受挫，服务缩水。'],
['引入社会资源进校园',{loyal:5,net:2},'非遗、体育、科技课程百花齐放。']]}
,{id:'e66',i:'🧓',t:'适老化改造',d:'独居老人家中适老化改造申请多，施工质量参差不齐。',o:[
['一户一策，验收把关',{loyal:6,exe:3},'扶手、夜灯装到位，老人直夸好。'],
['打包给一家公司了事',{babi:4,loyal:-3},'偷工减料被曝光，整改又花一笔。'],
['发动志愿者结对帮扶',{loyal:5,net:2},'改造之外还有陪伴，老人不孤单。']]}
,{id:'e67',i:'🚦',t:'交通信号优化',d:'一个路口拥堵严重，群众建议优化信号灯配时。',o:[
['大数据分析，绿波通行',{cap:4,loyal:4},'通行效率提升三成，司机点赞。'],
['加派交警疏导',{exe:3,health:-1},'高峰有人管，平时还是堵。'],
['拓宽路口渠化改造',{exp:4,loyal:4,money:-1},'堵点打通，周边商户也受益。']]}
,{id:'e68',i:'🌿',t:'黑臭水体治理',d:'城区一条河沟发黑发臭，周边居民投诉多年。',o:[
['截污纳管，生态修复',{loyal:7,exp:5,health:-2},'河水变清，岸边成了散步好去处。'],
['撒药除臭，应付检查',{babi:4,loyal:-4},'药效一过，臭味依旧。'],
['河长巡河，源头管控',{loyal:5,exe:4},'排污口全封堵，水质持续改善。']]}
,{id:'e69',i:'🏪',t:'夜市经济规范',d:'夜市火爆但油烟噪音扰民，商户和居民矛盾尖锐。',o:[
['划定区域，统一管理',{loyal:5,cap:4},'烟火气与安静兼得，夜市更红火。'],
['取缔夜市',{exe:3,loyal:-6},'商户失业，居民也觉得冷清了。'],
['油烟净化补贴+限时经营',{loyal:5,money:-1},'商户居民都接受，投诉清零。']]}
,{id:'e70',i:'📞',t:'越级上访预警',d:'信访局通报：你辖区一名信访人已购票进京，要求劝返化解。',needFlag:'e10',o:[
['连夜上门，解决问题',{loyal:6,grit:3,health:-4},'问题解决，信访人退了车票。'],
['派人去车站拦截',{loyal:-6,babi:4},'拦人视频上网，舆情雪上加霜。'],
['领导包案，限期办结',{cap:4,loyal:5},'积案化解，信访人息诉罢访。']]},
{id:'v16a',i:'🏭',cat:'招商',t:'外资企业考察团',d:'一家外资企业考察团来访，对营商环境问得很细，还提出要见主要领导。',o:[['亲自陪同讲透政策',{ach:6,net:3,health:-2},'考察团印象极佳，签约意向敲定。'],['安排部门对接接待',{ach:2,net:1},'接待中规中矩，企业还在比较。'],['开出土地零地价承诺',{ach:7,babi:7,clean:-5},'承诺一出企业心动，审计风险也埋下了。']]},
{id:'v16b',i:'🌫️',cat:'环保',t:'秸秆焚烧季',d:'秋收后秸秆焚烧多发，空气质量连续三天轻度污染，省里发来预警。',o:[['疏堵结合综合利用',{ach:5,rep:5,clean:2},'秸秆变饲料肥料，火点清零。'],['网格巡查严防死守',{ach:3,rep:2,health:-2},'巡查到位，焚烧明显减少。'],['罚款了事一罚了之',{rep:-4,money:1},'农民怨气大，夜里偷烧更隐蔽。']]},
{id:'v16c',i:'🦺',cat:'安全',t:'燃气安全排查',d:'老旧小区燃气软管老化，入户排查发现隐患上千处，整改资金缺口不小。',o:[['争取资金免费更换',{rep:7,ach:4},'隐患清零，居民安全感拉满。'],['分批整改先重后轻',{ach:3,rep:2},'重点隐患先消除，进度稳步推进。'],['发通知让居民自查',{rep:-3},'自查流于形式，隐患依旧。']]},
{id:'v16d',i:'🎓',cat:'教育',t:'课后服务争议',d:'家长对课后服务收费和质量意见不一，联名信寄到了教育局。',o:[['公开成本优化课程',{rep:5,ach:3},'收费透明，课程丰富，家长满意。'],['家校座谈协商方案',{rep:4,biz:2},'座谈达成共识，争议平息。'],['一刀切取消服务',{rep:-5},'双职工家长犯了难，投诉不断。']]},
{id:'v16e',i:'🏥',cat:'医疗',t:'村医队伍流失',d:'几个村卫生室村医辞职去城里，村民看病要跑十几里路。',o:[['提高待遇定向培养',{rep:6,ach:4},'村医队伍稳住，新人也来了。'],['县医院派驻轮诊',{rep:4,ach:2},'专家下沉，村民看病方便了。'],['回复正在招人',{rep:-4},'卫生室关门，村民怨声载道。']]},
{id:'v16f',i:'🚦',cat:'交通',t:'校门口拥堵',d:'学校门口上下学堵成一锅粥，交警和家长天天吵架，视频上了本地热搜。',o:[['错峰放学加护学岗',{rep:6,ach:3},'秩序井然，家长群里点赞。'],['新建停车场疏导',{ach:4,money:-2},'停车问题解决，拥堵缓解。'],['严管贴条一贴了之',{rep:-4,money:1},'罚单贴了，堵还是堵。']]},
{id:'v16g',i:'🏘️',cat:'城建',t:'加装电梯纠纷',d:'老楼加装电梯，一楼住户坚决反对，工程停了两个月。',o:[['一户一策补偿协商',{rep:6,ach:3,health:-2},'协商成功，电梯顺利开工。'],['调整设计减少影响',{biz:3,rep:3},'方案优化，各方都接受。'],['多数表决强行开工',{ach:2,rep:-6},'一楼住户天天堵工地，舆情发酵。']]},
{id:'v16h',i:'💼',cat:'营商',t:'企业注销难',d:'一家企业注销跑了六趟还没办完，老板把经历发到网上引发共鸣。',o:[['专班帮办全程跟踪',{rep:5,ach:4},'一天办结，企业送来锦旗。'],['梳理流程压减材料',{biz:4,ach:3},'注销流程简化，投诉少了大半。'],['解释规定爱莫能助',{rep:-5},'帖子越传越广，营商环境被质疑。']]},
{id:'v16i',i:'💻',cat:'数字政务',t:'数据共享壁垒',d:'群众办事还要开各种证明，部门之间数据不共享，窗口互相推诿。',o:[['牵头打通数据壁垒',{biz:5,ach:5},'证明材料大幅压减，群众点赞。'],['先试点高频事项',{ach:3,biz:2},'试点成功，逐步推广。'],['各部门自扫门前雪',{rep:-3},'群众跑断腿，满意度垫底。']]},
{id:'v16j',i:'🌊',cat:'防汛',t:'城市内涝点',d:'一场暴雨让三个涵洞积水半米，车辆被淹的视频刷屏。',o:[['系统治理排水管网',{ach:6,rep:6,money:-2},'内涝点清零，雨天不再看海。'],['应急抽排加警示',{rep:3,ach:2},'处置及时，损失降到最低。'],['等雨停自然消退',{rep:-6},'群众涉水上班，怨气冲天。']]},
{id:'v16k',i:'🔥',cat:'防火',t:'高层消防隐患',d:'高层小区消防通道被占、电动车进楼充电，物业管不了也不敢管。',o:[['联合执法集中整治',{ach:5,rep:4,net:-2},'通道畅通，居民安全感提升。'],['建充电棚疏堵结合',{rep:5,ach:3},'充电方便了，隐患也消除了。'],['发通知提醒了事',{rep:-2},'通知贴了，车照样进楼。']]},
{id:'v16l',i:'🍱',cat:'食安',t:'外卖后厨曝光',d:'网红探店拍到一家外卖店后厨脏乱，订单量却排全市前列。',o:[['突击检查停业整改',{rep:6,ach:4,clean:2},'整改后重新开业，卫生达标。'],['约谈平台加强监管',{ach:3,biz:2},'平台上线后厨直播，透明多了。'],['怕影响就业轻轻放过',{babi:4,rep:-3},'食品安全无小事，舆情反噬。']]},
{id:'v16m',i:'👷',cat:'欠薪',t:'工程款拖欠',d:'政府项目拖欠中小企业工程款，企业主联名反映要撑不下去了。',o:[['清欠专班限时拨付',{rep:6,ach:4,clean:2},'欠款清零，企业恢复元气。'],['分期拨付先解燃眉',{rep:3,ach:2},'企业缓过劲来，继续施工。'],['以财政紧张推脱',{rep:-5},'企业停工，项目也停了。']]},
{id:'v16n',i:'📣',cat:'信访',t:'重复访治理',d:'一位信访人同一诉求跑了十几次，扬言要去省里，基层干部束手无策。',o:[['亲自接访查清症结',{rep:5,biz:3,health:-2},'症结查清，诉求合理部分解决。'],['引入律师参与调解',{rep:4,biz:2},'依法调解，信访人息诉。'],['稳控人员盯守',{rep:-4,babi:3},'越盯越访，矛盾升级。']]},
{id:'v16o',i:'📱',cat:'舆情',t:'谣言辟谣',d:'一条「水厂停水三天」的谣言在居民群疯传，超市矿泉水被抢购一空。',o:[['权威发布快速辟谣',{rep:6,biz:3},'谣言平息，抢购潮退去。'],['公布水质检测数据',{rep:5,clean:2},'数据透明，群众安心。'],['删帖封群压消息',{rep:-5},'越删越传，恐慌蔓延。']]},
{id:'v16p',i:'🪞',cat:'作风',t:'文山会海整治',d:'基层干部反映会议文件太多，一周开十几个会，根本没时间下村。',o:[['合并会议压减文件',{rep:5,biz:4},'基层减负，干部有时间干实事。'],['无会周制度试点',{biz:3,rep:3},'试点效果好，推广开来。'],['以会议落实会议',{rep:-3},'会越开越多，基层苦不堪言。']]},
{id:'v16q',i:'🧮',cat:'审计',t:'专项资金绩效',d:'一笔乡村振兴专项资金趴在账上一年没花，审计问责到你头上。',o:[['加快项目落地支出',{ach:5,rep:4},'资金用在刀刃上，项目见效。'],['调整用途盘活资金',{biz:4,ach:3},'闲置资金活起来了。'],['突击花钱赶进度',{babi:5,ach:1},'钱花出去了，效益没人管。']]},
{id:'v16r',i:'🌱',cat:'土地',t:'耕地占补平衡',d:'重点项目占了耕地，占补平衡指标迟迟落实不了，项目无法开工。',o:[['垦造水田补足指标',{ach:5,biz:3},'指标落实，项目顺利开工。'],['跨区域购买指标',{ach:3,money:-2},'花钱买指标，进度保住了。'],['未批先建抢工期',{babi:8,clean:-6},'卫星拍到违法占地，被通报。']]},
{id:'v16s',i:'🏚️',cat:'棚改',t:'回迁安置延期',d:'棚改回迁房延期一年交付，安置户在外租房，集体来讨说法。',o:[['倒排工期加租房补贴',{rep:6,ach:4},'交付提前，补贴到位，群众满意。'],['公开进度每月通报',{rep:4,biz:2},'信息透明，焦虑缓解。'],['承诺新日期再拖延',{rep:-7},'信任崩塌，信访量激增。']]},
{id:'v16t',i:'💧',cat:'河长',t:'黑臭水体治理',d:'一条内河又黑又臭，沿岸居民窗户都不敢开，投诉了三年。',o:[['截污纳管生态修复',{rep:7,ach:5},'河水变清，居民在岸边散步。'],['清淤换水应急治理',{rep:3,ach:2},'臭味减轻，治本还需时日。'],['喷除臭剂掩盖',{rep:-4,babi:3},'治标不治本，督查被点名。']]},
{id:'v16u',i:'♻️',cat:'垃圾',t:'建筑垃圾偷倒',d:'城乡结合部频频有人偷倒建筑垃圾，清理速度赶不上偷倒速度。',o:[['源头管控加监控执法',{ach:5,rep:4},'偷倒者被抓现行，乱象遏制。'],['设正规消纳场疏导',{biz:4,ach:3},'有地方倒了，偷倒少了。'],['只清理不执法',{rep:-2,money:-1},'清了又倒，财政白花钱。']]},
{id:'v16v',i:'🅿️',cat:'停车',t:'僵尸车清理',d:'小区里十几辆僵尸车占着车位，落满灰尘，居民意见很大。',o:[['依法公示拖移处置',{rep:5,ach:3},'车位腾出来，居民点赞。'],['联系车主协商处理',{rep:3,biz:2},'多数车主配合移车。'],['物业无权管推脱',{rep:-3},'僵尸车越来越多，矛盾激化。']]},
{id:'v16w',i:'🧓',cat:'养老',t:'适老化改造',d:'独居老人家中跌倒无人知，子女联名建议推广适老化改造和一键呼叫。',o:[['补贴改造安装呼叫器',{rep:7,ach:4},'老人安全有保障，子女放心。'],['社区网格员定期探访',{rep:5,ach:2},'探访常态化，隐患早发现。'],['发宣传册了事',{rep:-3},'册子发了，风险还在。']]},
{id:'v16x',i:'👶',cat:'托育',t:'普惠托育收费',d:'普惠托育机构收费标准引争议，家长觉得贵，机构说亏本。',o:[['成本核算定价补贴',{rep:5,biz:3},'价格合理，机构也能运转。'],['政府购买服务降价',{rep:6,money:-1},'家长负担轻了，入托率上升。'],['市场定价不管了',{rep:-4},'托位闲置，家长望而却步。']]},
{id:'v16y',i:'🧑‍💼',cat:'就业',t:'灵活就业保障',d:'外卖骑手快递员反映社保难缴、工伤无保障，群体规模越来越大。',o:[['试点职业伤害保险',{rep:6,ach:4},'骑手有了保障，行业更稳定。'],['建暖心驿站服务站',{rep:5,ach:2},'驿站成骑手之家，口碑很好。'],['回复政策在研究',{rep:-3},'群体诉求积压，隐患暗藏。']]},
{id:'v16z',i:'🎭',cat:'文旅',t:'夜市规范管理',d:'夜市火爆但油烟噪音扰民，摊贩和居民天天吵架。',o:[['划定区域统一管理',{rep:6,ach:4},'夜市规范了，烟火气还在。'],['油烟净化设备补贴',{rep:4,money:-1},'油烟少了，居民投诉降了。'],['一关了之取缔夜市',{rep:-5},'摊贩生计没了，城市冷清了。']]},
{id:'v161',i:'🏅',cat:'体育',t:'全民健身设施',d:'群众反映健身器材坏了没人修，广场舞和篮球场抢场地天天吵。',o:[['维修更新错时共享',{rep:6,ach:3},'器材修好，场地和谐共享。'],['新建口袋体育公园',{ach:5,rep:5,money:-2},'公园建成，居民健身热情高涨。'],['锁上场地避免纠纷',{rep:-4},'场地锁了，怨气更了。']]},
{id:'v162',i:'🔬',cat:'科技',t:'科技成果转化',d:'高校实验室成果躺在抽屉里，企业找不到技术，校企对接不畅。',o:[['搭建转化平台路演',{biz:5,ach:5},'三项成果签约转化。'],['选派科技特派员',{ach:4,rep:3},'特派员进企业，难题解决。'],['发文件号召对接',{ach:0},'文件发了，对接还是没人牵线。']]},
{id:'v163',i:'🎓',cat:'人才',t:'青年人才安居',d:'青年人才反映房租太高留不住，人才公寓排队要等两年。',o:[['扩建人才公寓房源',{rep:6,ach:4},'人才安居，城市吸引力上升。'],['发放租房补贴过渡',{rep:4,money:-1},'补贴缓解压力，人才稳住。'],['回复房源紧张慢慢等',{rep:-4},'人才流失，邻市笑纳。']]},
{id:'v164',i:'🌻',cat:'乡村',t:'农村人居环境',d:'村里污水横流、旱厕脏乱，返乡青年直摇头，整治资金却有限。',o:[['改厕治污分步推进',{rep:6,ach:4},'村容焕然一新，青年愿意回乡。'],['积分制发动群众参与',{rep:5,biz:3},'村民自己动手，环境大变样。'],['刷墙涂白应付检查',{babi:4,rep:-3},'检查组走后原形毕露。']]},
{id:'v165',i:'🌾',cat:'粮食',t:'高标准农田管护',d:'高标准农田建成后管护跟不上，沟渠淤塞，农户抱怨不好用。',o:[['落实管护责任经费',{ach:5,rep:5},'设施恢复，产量提升。'],['合作社托管运营',{biz:4,ach:3},'专业管护，农户省心。'],['建完不管了之',{rep:-4},'设施荒废，投资打水漂。']]},
{id:'v166',i:'🚰',cat:'供水',t:'二次供水卫生',d:'高层小区二次供水水箱多年未清洗，居民反映水有异味。',o:[['强制清洗公示结果',{rep:6,ach:3},'水质达标，居民安心用水。'],['老旧水箱改造更新',{ach:4,money:-1},'设备更新，水质稳定。'],['让物业自查自报',{rep:-3},'自查走过场，异味还在。']]},
{id:'v167',i:'♨️',cat:'供暖',t:'供暖计量收费',d:'居民反映供暖按面积收费不公平，家里太热开窗户浪费。',o:[['试点分户计量收费',{rep:5,biz:4},'用多少交多少，居民满意。'],['室温监测精准调控',{biz:3,rep:3},'温度均衡，投诉大减。'],['维持现状不改了',{rep:-3},'浪费与投诉并存。']]},
{id:'v168',i:'📚',cat:'干部',t:'年轻干部培养',d:'年轻干部反映成长通道窄、历练机会少，几个骨干想辞职去企业。',o:[['压担子轮岗历练',{biz:4,rep:3,rO:3},'骨干成长快，队伍稳住了。'],['导师帮带结对培养',{biz:3,rO:2},'传帮带见效，新人上手快。'],['论资排辈慢慢熬',{rep:-3},'骨干流失，队伍断层。']]},
{id:'v169',i:'🏥',cat:'医疗',t:'异地就医结算',d:'群众反映异地就医报销跑断腿，备案手续复杂，老人更不会办。',o:[['推进直接结算帮办',{rep:6,ach:4},'出院直接结算，群众点赞。'],['窗口帮办代办服务',{rep:5,ach:2},'老人办事有人帮，满意度高。'],['解释政策让群众自办',{rep:-4},'政策好落实难，投诉不断。']]},
{id:'v16A',i:'🎓',cat:'教育',t:'校外培训治理',d:'学科类培训转入地下，家长焦虑不减，地下班收费更贵。',o:[['疏堵结合课后提质',{rep:5,ach:4},'校内吃饱，地下班失去市场。'],['联合执法查处地下班',{ach:4,rep:2},'查处一批，震慑明显。'],['睁只眼闭只眼',{rep:-3,babi:2},'地下班越办越大，家长负担更重。']]},
{id:'v16B',i:'🚦',cat:'交通',t:'农村道路安全',d:'农村道路弯道多、标志少，农用车事故频发，村民盼着整治。',o:[['安防工程全覆盖',{rep:6,ach:5},'事故大减，村民出行安心。'],['重点路段先行整治',{ach:3,rep:3},'危险路段消除隐患。'],['发宣传单提醒注意',{rep:-3},'宣传代替工程，事故依旧。']]},
{id:'v16C',i:'💼',cat:'营商',t:'拖欠账款清偿',d:'民营企业反映政府拖欠账款多年，企业资金链紧绷，员工工资都难发。',o:[['摸清底数限期清偿',{rep:7,ach:5,clean:2},'欠款清偿，企业活过来了。'],['分期偿付达成协议',{rep:4,ach:2},'企业看到希望，继续经营。'],['新官不理旧账',{rep:-6},'政府信用受损，招商更难。']]},
{id:'v16D',i:'🌫️',cat:'环保',t:'扬尘治理攻坚',d:'建筑工地扬尘严重，周边居民窗户不敢开，监测数据频频超标。',o:[['智慧监管喷淋全覆盖',{ach:5,rep:5},'扬尘降下来，居民点赞。'],['停工整改达标复工',{ach:4,net:-2},'工地规范了，进度也保住了。'],['洒水应付检查',{babi:3,rep:-3},'检查一走，扬尘依旧。']]},
{id:'v16E',i:'🦺',cat:'安全',t:'电动车充电安全',d:'电动车飞线充电屡禁不止，楼道停放堵塞逃生通道，居民提心吊胆。',o:[['建集中充电棚疏导',{rep:6,ach:4},'充电方便安全，飞线消失。'],['联合执法清理楼道',{ach:4,rep:2},'通道畅通，隐患消除。'],['贴通知提醒了事',{rep:-2},'通知贴了，飞线还在。']]},
{id:'v16F',i:'📣',cat:'信访',t:'网上信访办理',d:'网上信访件量激增，办理质量参差不齐，群众评价不满意率高。',o:[['规范流程限时办结',{rep:5,biz:4},'满意率大幅提升。'],['领导网上接访示范',{rep:6,ach:3},'示范带动，办理质量上台阶。'],['复制粘贴式答复',{rep:-5},'群众怒斥敷衍，评价垫底。']]},
{id:'v16G',i:'🪞',cat:'作风',t:'窗口服务评比',d:'政务大厅窗口服务质量参差，群众给差评的窗口月月垫底。',o:[['红黑榜公开评比',{biz:4,rep:4},'比学赶超，服务整体提升。'],['培训轮岗提升能力',{biz:3,rep:2},'业务熟练了，差评少了。'],['内部通报不公开',{rep:-2},'垫底窗口无动于衷。']]},
];


var KEYMAP={biz:'cap',ach:'exp',rep:'loyal',favor:'amb'};
EVENTS.forEach(function(ev){
if(ev.need){var nn={};for(var k in ev.need)nn[KEYMAP[k]||k]=ev.need[k];ev.need=nn;}
ev.o.forEach(function(o){var nd={};for(var k2 in o[1])nd[KEYMAP[k2]||k2]=o[1][k2];o[1]=nd;});
});
function needVal(k){
if(k==='babi')return S.babi;if(k==='money')return S.money;if(k==='net')return S.net;
if(k==='happy')return S.happy;if(k==='child')return S.child;if(k==='age')return S.age;
if(k.charAt(0)==='r'&&k.length===2)return S.rel[k];
return S.st[k];
}
function eventPool(){
return EVENTS.filter(function(ev){
 var last=S.usedEv[ev.id];
 if(last!=null&&S.turn-last<36)return false;
 if(ev.rankMin!=null&&S.rank<ev.rankMin)return false;
 if(ev.rankMax!=null&&S.rank>ev.rankMax)return false;
 if(ev.route&&(!S.route||S.route.tag!==ev.route))return false;
 if(ev.needFlag){
  var nf=ev.needFlag,fid=typeof nf==='string'?nf:nf.id;
  if(!S.flags||S.flags[fid]==null)return false;
  if(typeof nf==='object'&&nf.c!=null&&S.flags[fid]!==nf.c)return false;
 }
 if(ev.need){for(var k in ev.need){if(needVal(k)<ev.need[k])return false;}}
 if(ev.needMax){for(var k2 in ev.needMax){if(needVal(k2)>ev.needMax[k2])return false;}}
 return true;
});
}
function maybeEvent(p){
if(S.over||busy)return;
var boost=(S.babi>=40&&S.st.clean<70?0.1:0);
if(S.budget){if(S.budget.alloc.minsheng<22)boost+=0.08;if(S.budget.alloc.wewen>=16)boost-=0.05;if(S.budget.debt>100)boost+=0.06;}
if(S.secretary&&S.secretary.loyal>=70)p*=0.85;
var mul=(S.route&&S.route.eventMul)?S.route.eventMul:1;
if(Math.random()<(p+boost)*mul)setTimeout(function(){fireEvent();},350);
}

//GEN-START
var SURNAMES=['王','李','张','刘','陈','杨','黄','周','吴','徐','孙','胡','朱','高','林','何','郭','马','罗','梁','宋','郑','谢','韩','唐','冯','于','董','萧','程','曹','袁','邓','许','傅','沈','曾','彭','吕','苏'];
var GIVEN=['建国','建军','国强','志强','秀英','玉兰','春梅','秋菊','海涛','文斌','晓明','雪梅','俊杰','丽华','国栋','长青','铁柱','桂花','玉珍','福生','金宝','银花','大山','小燕','春生','秋生','国庆','红梅','建平','志刚','淑芬','玉琴','海峰','文革','向东','卫东','春花','秋月','冬梅','夏雨'];
var ROLES=['村支书','村主任','社区书记','企业老板','合作社理事长','信访群众','退休教师','个体户','养殖大户','施工队长','校长','卫生院院长','网格员','老党员','人大代表','政协委员','商会会长','物业经理','快递站长','种粮大户'];
var PLACE_A=['青溪','白沙','临港','云山','平原','丰乐','安澜','长兴','石桥','柳林','枫桥','竹山','梅岭','杏花','桃花','桂花','荷塘','松柏','杨柳','槐树','枣园','梨园','桃源','清泉','碧水','金山','银滩','玉带','龙潭','凤凰'];
var PLACE_B=['街道','镇','乡','村','社区','工业园区','开发区','新村','集镇'];
var SEASONS={1:'岁末年初',2:'春节前后',3:'春耕备耕时节',4:'清明前后',5:'五一假期临近',6:'汛期将至',7:'主汛期',8:'高温酷暑',9:'秋收时节',10:'国庆假期前后',11:'年底考核冲刺',12:'年终岁尾'};
function rndName(){return pick(SURNAMES)+pick(GIVEN);}
function rndPlace(){return pick(PLACE_A)+pick(PLACE_B);}
function rndPerson(){return rndName()+'（'+pick(ROLES)+'）';}
var TPL_FALLBACK={person:'一位群众',place:'辖区',season:'日常工作',issue:'群众反映的问题',work:'重点工作',proj:'重点项目',people:'多',days:'7',times:'3',amt:'200',area:'100',num:'多'};
function fillTpl(tpl,ctx){
return String(tpl==null?'':tpl).replace(/\\{(\\w+)\\}/g,function(m,k){
 var v=ctx?ctx[k]:null;
 if(v==null||v===''||(typeof v==='number'&&!isFinite(v)))v=TPL_FALLBACK[k];
 return v==null?'相关事项':String(v);
});
}
function cleanText(t){
var out=String(t==null?'':t);
out=out.replace(/\\{(\\w+)\\}/g,function(m,k){return TPL_FALLBACK[k]||'相关事项';});
out=out.replace(/\\bundefined\\b/g,'相关情况').replace(/\\bNaN\\b/g,'若干')
 .replace(/\\[object Object\\]/g,'相关事项').replace(/\\bnull\\b/g,'');
return out;
}
function badText(t){
return /\\{\\w+\\}/.test(t)||/\\bundefined\\b/.test(t)||/\\bNaN\\b/.test(t)||/\\[object Object\\]/.test(t);
}
function cleanEvent(ev){
if(!ev)return ev;
ev.t=cleanText(ev.t);ev.d=cleanText(ev.d);
if(ev.o)ev.o=ev.o.map(function(o){
 var c=o.slice();c[0]=cleanText(c[0]);if(c[2]!=null)c[2]=cleanText(c[2]);return c;
});
return ev;
}
var SKELETONS=[
{id:'xf',i:'📣',cat:'信访',t:['{place}群众反映{issue}','{person}上门反映问题','{place}信访件交办'],d:['{season}，{place}{people}名群众联名反映{issue}，情绪比较激动，要求{days}天内给答复。','{person}带着材料来到办公室，反映{issue}，说已经跑了{times}趟。'],o:[
{t:'亲自接访，现场办公',base:{loyal:5,exe:3,health:-2},txt:'你耐心听完诉求，当场协调相关部门，群众满意而归。'},
{t:'转交分管部门处理',base:{loyal:-3,exe:1},txt:'材料转出去了，群众却觉得又被推诿。'},
{t:'限期办结并回访',base:{loyal:4,cap:2},txt:'按期办结回访，群众在满意度评价上打了五星。'}],mem:'helped'},
{id:'jc',i:'📋',cat:'检查',t:['上级检查{place}{work}','{work}专项督查','迎检{work}台账'],d:['上级督查组{days}天后到{place}检查{work}，台账和现场都要过硬。','{season}，{work}考核排名通报，你分管的指标排在后几位。'],o:[
{t:'逐项自查，真改实改',base:{exe:5,exp:3,health:-2},txt:'自查发现的问题全部整改，督查组评价很高。'},
{t:'突击补台账',base:{exe:2,babi:3},txt:'台账补得漂亮，现场一问却露了怯。'},
{t:'抓典型促整改',base:{exe:4,grit:2,net:-2},txt:'通报了两个落后单位，整体进度提速。'}]},
{id:'xm',i:'🏭',cat:'项目',t:['{place}{proj}项目推进','{amt}万元{proj}项目落地难','{person}的{proj}项目'],d:['总投资{amt}万元的{proj}项目卡在{issue}上，{person}天天跑来催进度。','{place}的{proj}项目开工{days}天，施工方反映{issue}。'],o:[
{t:'专班推进，逐项解难',base:{exp:6,exe:3,health:-3},txt:'项目顺利推进，投产日期提前了。'},
{t:'开协调会压责任',base:{exp:3,cap:2},txt:'各部门领了任务，堵点逐个打通。'},
{t:'先放一放，等条件成熟',base:{exp:-2,amb:-1},txt:'项目凉了半截，企业有了撤资念头。'}],mem:'project'},
{id:'yq',i:'📱',cat:'舆情',t:['{place}视频上热搜','{issue}舆情发酵','网友爆料{place}{issue}'],d:['一段关于{place}{issue}的视频播放量破{people}万，评论区吵翻了天。','{season}，{place}的{issue}被自媒体盯上，转发量还在涨。'],o:[
{t:'第一时间回应整改',base:{loyal:5,cap:3},txt:'回应及时诚恳，舆情很快平息。'},
{t:'冷处理等热度过去',base:{loyal:-6,amb:-2},txt:'越捂越大，领导在会上点名批评。'},
{t:'公布真相，依法处置',base:{loyal:4,clean:2,cap:2},txt:'真相公布后舆论反转，造谣者被依法处理。'}]},
{id:'fj',i:'🍻',cat:'饭局',t:['{person}设宴相邀','{place}商会聚餐','老同学{person}请客'],d:['{person}在{place}一家酒楼订了包间，说有{amt}万元的项目想聊聊。','{season}，{person}组局请客，席间都是本地有头有脸的人物。'],o:[
{t:'婉拒，工作餐标准接待',base:{clean:5,net:-2},txt:'对方愣了一下，随即竖起大拇指。'},
{t:'赴宴但守住底线',base:{net:4,health:-2,babi:2},txt:'消息灵通了不少，酒也喝了不少。'},
{t:'来者不拒，称兄道弟',base:{net:5,money:2,babi:6,clean:-5},txt:'席间收了「土特产」，心里有点打鼓。'}]},
{id:'dy',i:'🌾',cat:'调研',t:['到{place}调研{work}','{place}{work}蹲点调研'],d:['{season}，你带队到{place}调研{work}，{person}陪同汇报。','群众反映{place}{issue}，你决定亲自去看一看。'],o:[
{t:'走村入户听真话',base:{loyal:5,exp:3,health:-2},txt:'摸清了真实情况，调研报告被领导圈阅。'},
{t:'听汇报看点位',base:{exp:2,exe:1},txt:'点位看得很光鲜，问题一个没发现。'},
{t:'现场办公解难题',base:{loyal:6,grit:2,health:-3},txt:'当场拍板解决了三个难题，群众鼓掌。'}],mem:'helped'},
{id:'hy',i:'🎙️',cat:'会议',t:['{work}推进会','全市{work}部署会','{place}{work}现场会'],d:['{work}推进会开了{days}个小时，各部门汇报进度参差不齐。','{season}，上级召开{work}视频会，点名要求你发言。'],o:[
{t:'发言直指问题，部署有力',base:{cap:4,amb:2,rL:2},txt:'发言被领导肯定，会议纪要采纳了你的建议。'},
{t:'照稿念完，平安无事',base:{cap:1},txt:'无功无过，散会后没人记得你说了啥。'},
{t:'提出创新举措',base:{cap:5,exp:3,grit:2},txt:'新举措被列为试点，你成了改革先锋。'}]},
{id:'qz',i:'❤️',cat:'群众求助',t:['{person}求助','{place}困难群众上门','{people}户群众的难处'],d:['{person}找到办公室，说家里遇到了{issue}，实在没办法了。','{place}有{people}户群众反映{issue}，盼着政府帮忙。'],o:[
{t:'想方设法帮到底',base:{loyal:6,health:-1,money:-1},txt:'事情办成了，对方拉着你的手连声道谢。'},
{t:'按政策解释清楚',base:{loyal:2,clean:2},txt:'政策讲透了，对方虽失望但理解了。'},
{t:'让窗口按程序走',base:{loyal:-4},txt:'程序走完要等两个月，群众寒了心。'}],mem:'helped'},
{id:'jb',i:'📌',cat:'上级交办',t:['领导交办{work}','{days}天办结的急件','市委督查室交办件'],d:['主要领导批示：{place}{issue}，请{days}天内办结反馈。','{season}，上级交办{work}，时间紧、要求高。'],o:[
{t:'加班加点高质量办结',base:{exe:5,rL:4,health:-3},txt:'办结报告送上去，领导批示「办得好」。'},
{t:'按部就班推进',base:{exe:1,rL:-2},txt:'超期两天，督查室打来电话催办。'},
{t:'协调各方合力攻坚',base:{cap:4,exe:3,net:2},txt:'合力攻坚提前完成，经验被推广。'}]},
{id:'tc',i:'🥊',cat:'同事摩擦',t:['与{person}的摩擦','科室之间推诿扯皮','{person}抢功劳'],d:['{person}把你们科室的功劳报成了自己的，还在会上含沙射影。','{work}职责划分不清，几个科室互相推诿，{person}找你评理。'],o:[
{t:'大局为重，私下沟通',base:{cap:3,net:2,rR:2},txt:'把话说开，合作反而更顺畅了。'},
{t:'会上据理力争',base:{grit:3,net:-2,rL:1},txt:'理是争回来了，气氛有点僵。'},
{t:'忍气吞声',base:{amb:-2,health:-1},txt:'功劳被抢，夜里越想越憋屈。'}]},
{id:'aq',i:'🦺',cat:'安全',t:['{place}安全隐患排查','{person}的企业隐患'],d:['检查发现{place}一家企业存在{issue}，整改需要停产{days}天。','{season}，{place}{people}处隐患点需要挂牌督办。'],o:[
{t:'停产整改，不留死角',base:{exe:5,loyal:4,net:-2},txt:'隐患清零，企业负责人心服口服。'},
{t:'边生产边整改',base:{exe:1,babi:4},txt:'整改打了折扣，督查组抽查发现了。'},
{t:'专家会诊，精准整改',base:{cap:4,exe:3},txt:'专家开方，企业整改到位还省了钱。'}]},
{id:'hb',i:'🌫️',cat:'环保',t:['{place}环保投诉','{issue}污染治理'],d:['{place}居民投诉{issue}，环保督察信访件转办到你手里。','监测显示{place}{issue}超标，周边群众意见大。'],o:[
{t:'源头治理，关停整改',base:{loyal:6,clean:3,net:-2},txt:'污染源清除，居民送来锦旗。'},
{t:'约谈企业，限期整改',base:{exe:3,loyal:2},txt:'企业投入改造，排放达标了。'},
{t:'检测数据「优化」一下',base:{babi:7,clean:-6},txt:'数据造假被上级复核发现，挨了处分。'}]},
{id:'ny',i:'🚜',cat:'农业',t:['{place}{work}','{person}的合作社难题'],d:['{season}，{place}{work}进度滞后，{person}急得团团转。','{place}{people}亩土地流转出现纠纷，租金分配谈不拢。'],o:[
{t:'下田头现场协调',base:{loyal:5,exp:3,health:-2},txt:'纠纷化解，农时没耽误。'},
{t:'政策扶持加技术指导',base:{exp:4,loyal:4},txt:'合作社规模扩大，带动农户增收。'},
{t:'让乡镇自己处理',base:{loyal:-3},txt:'矛盾升级，村民堵了乡政府大门。'}],mem:'helped'},
{id:'jy',i:'🎓',cat:'教育',t:['{place}学校{issue}','家长反映{issue}'],d:['{place}家长联名反映{issue}，要求教育局给说法。','{season}，{place}学校{people}名学生的{issue}问题亟待解决。'],o:[
{t:'实地核查，立行立改',base:{loyal:6,exe:3},txt:'问题整改到位，家长群里一片点赞。'},
{t:'发文要求学校自查',base:{exe:1,loyal:-2},txt:'自查报告写得好，问题依旧。'},
{t:'家校座谈共商方案',base:{loyal:5,cap:3},txt:'家校达成共识，矛盾化解。'}]},
{id:'yl',i:'🏥',cat:'医疗',t:['{place}看病难','{person}的医保难题'],d:['{place}群众反映{issue}，{person}在窗口情绪激动。','{season}就诊高峰，{place}卫生院人满为患。'],o:[
{t:'优化流程，增派人手',base:{loyal:5,exe:3},txt:'就诊秩序明显好转，群众满意。'},
{t:'解释政策，安抚情绪',base:{loyal:2,cap:2},txt:'情绪稳住了，问题还在排队解决。'},
{t:'推给医保部门',base:{loyal:-4},txt:'群众来回跑了三趟，投诉到市长热线。'}]},
{id:'cz',i:'🏘️',cat:'城建',t:['{place}{proj}改造','{issue}整治'],d:['{place}{proj}改造涉及{people}户居民，{issue}成了拦路虎。','{season}，{place}{issue}问题突出，居民投诉不断。'],o:[
{t:'一户一策，耐心攻坚',base:{loyal:6,exp:4,health:-3},txt:'全部签约改造，居民住上新房。'},
{t:'强势推进',base:{exe:4,loyal:-6},txt:'进度快了，舆情也起来了。'},
{t:'调整方案，兼顾各方',base:{cap:4,loyal:3},txt:'方案优化后各方都接受了。'}],mem:'project'},
{id:'jt',i:'🚦',cat:'交通',t:['{place}交通拥堵','{issue}道路整治'],d:['{place}路口早晚高峰堵成一锅粥，群众建议{issue}。','{place}一条道路破损严重，{people}辆车每天颠簸通行。'],o:[
{t:'科学组织，优化通行',base:{cap:4,loyal:4},txt:'拥堵明显缓解，司机们点赞。'},
{t:'修路拓宽，一步到位',base:{exp:5,loyal:4,money:-2},txt:'道路焕然一新，周边商户受益。'},
{t:'贴罚单严管',base:{exe:2,loyal:-3,money:1},txt:'秩序好了，怨气也大了。'}]},
{id:'sw',i:'💧',cat:'水利',t:['{place}饮水安全','河道{issue}治理'],d:['{place}{people}名群众饮水困难，{season}用水更紧张。','巡河发现{place}河道{issue}，需要限期清理。'],o:[
{t:'管网延伸，源头解决',base:{loyal:7,exp:4},txt:'自来水通到家家户户，群众放鞭炮。'},
{t:'应急送水解渴',base:{loyal:3,money:-1},txt:'燃眉之急解了，长远问题还在。'},
{t:'打井找水源',base:{exp:3,loyal:4},txt:'新水源找到，用水有了保障。'}],mem:'helped'},
{id:'zs2',i:'🤝',cat:'招商',t:['{person}来考察投资','{amt}万元项目洽谈'],d:['{person}带队来考察，拟投资{amt}万元建{proj}，但对{issue}有顾虑。','{season}招商推介会，{people}家企业有意向，{person}最有诚意。'],o:[
{t:'全程陪同，政策讲透',base:{exp:6,net:3,health:-2},txt:'企业当场签约，项目落地。'},
{t:'开出超规格优惠',base:{exp:7,babi:5,clean:-3},txt:'项目抢来了，违规承诺埋了雷。'},
{t:'按规矩谈，随缘',base:{exp:1,clean:2},txt:'企业去了邻市，你问心无愧。'}],mem:'project'},
{id:'rl',i:'👥',cat:'人事',t:['{person}的人事请托','科室人员调整'],d:['{person}托人带话，想把亲戚调到{place}的好岗位。','科室缺人，{person}和另一位同事都在竞争副科长位置。'],o:[
{t:'按程序公开竞聘',base:{clean:5,rO:3,net:-2},txt:'竞聘公平公正，落选者也服气。'},
{t:'卖个人情安排了',base:{net:3,babi:6,clean:-5},txt:'人情欠下了，把柄也留下了。'},
{t:'推荐更合适的人选',base:{cap:3,rO:4},txt:'组织部对你的推荐很满意。'}]},
{id:'cw',i:'🧮',cat:'财务',t:['{amt}万元资金安排','审计整改{work}'],d:['一笔{amt}万元的专项资金要分配，几个部门都盯着。','审计指出{work}有{people}笔支出手续不全。'],o:[
{t:'按绩效科学分配',base:{cap:4,clean:3,net:-2},txt:'资金用在刀刃上，各方没话说。'},
{t:'照顾关系好的部门',base:{net:3,babi:5,clean:-4},txt:'关系户满意了，审计却盯上了。'},
{t:'公开评审，专家打分',base:{cap:5,clean:4},txt:'评审全程公开，公信力拉满。'}]},
{id:'fz',i:'⚖️',cat:'法治',t:['{place}矛盾纠纷调解','{person}的行政复议'],d:['{place}两户人家因{issue}闹上法庭，村里调解多次无效。','{person}对行政处罚不服，申请行政复议。'],o:[
{t:'人民调解，情理法并重',base:{loyal:5,cap:3},txt:'握手言和，邻里关系修复了。'},
{t:'依法处理，不偏不倚',base:{clean:4,cap:2},txt:'处理结果经得起检验。'},
{t:'和稀泥各打五十大板',base:{loyal:-3},txt:'双方都不满意，矛盾升级。'}]},
{id:'wh2',i:'🎭',cat:'文化',t:['{place}文化活动','{issue}非遗传承'],d:['{place}想办一场{work}活动，缺资金缺人手，{person}来求助。','{season}，{place}的{issue}传承人年事已高，技艺面临失传。'],o:[
{t:'整合资源办起来',base:{loyal:5,cap:2},txt:'活动热热闹闹，群众文化生活丰富了。'},
{t:'批点经费了事',base:{loyal:1,money:-1},txt:'活动办了，效果平平。'},
{t:'培育本土队伍长效化',base:{loyal:6,exp:3},txt:'本土文艺队伍成了品牌。'}]},
{id:'st',i:'🌿',cat:'生态',t:['{place}生态修复','{issue}环境整治'],d:['{place}{area}亩土地{issue}，生态修复迫在眉睫。','群众举报{place}有人{issue}，执法队已经赶到。'],o:[
{t:'依法整治，生态修复',base:{loyal:5,clean:3,exp:3},txt:'绿水青山恢复，群众拍手称快。'},
{t:'罚款了事',base:{money:1,babi:3,loyal:-2},txt:'罚完继续犯，群众举报不断。'},
{t:'疏堵结合，转型发展',base:{cap:4,exp:4},txt:'产业转型，生态经济双赢。'}]},
{id:'mz',i:'🏠',cat:'民生',t:['{place}民生实事','{people}户群众的期盼'],d:['{place}群众最盼着解决{issue}，人大代表也提了建议。','{season}，{place}{people}户低收入家庭生活困难。'],o:[
{t:'列入民生实事清单办',base:{loyal:7,exp:3},txt:'实事办成，群众送来锦旗。'},
{t:'回复正在研究',base:{loyal:-4,amb:-1},txt:'代表不满意，列为重点督办。'},
{t:'发动社会力量参与',base:{loyal:5,net:3},txt:'企业和社会组织纷纷出力。'}],mem:'helped'},
{id:'jj',i:'🚨',cat:'应急',t:['{place}突发{issue}','{season}应急处置'],d:['{place}突发{issue}，{people}名群众受影响，需要立即处置。','{season}，{place}出现{issue}险情，指挥部连夜调度。'],o:[
{t:'靠前指挥，连夜处置',base:{grit:4,loyal:6,health:-4},txt:'险情化解，群众安全无虞。'},
{t:'按预案分工处置',base:{exe:4,cap:2},txt:'处置有序，损失降到最低。'},
{t:'等上级指示再行动',base:{loyal:-5,grit:-2},txt:'贻误时机，损失扩大，挨了批评。'}]},
{id:'gb2',i:'📚',cat:'学习',t:['{work}专题培训','干部能力提升班'],d:['组织安排{work}专题培训，为期{days}天，名额有限。','{season}，上级调训你参加{work}研讨班。'],o:[
{t:'珍惜机会，认真学习',base:{cap:5,net:2},txt:'结业论文被评为优秀，认识了各路同行。'},
{t:'派下属替你去',base:{cap:-1,rO:-2},txt:'组织部知道了，印象分扣了。'},
{t:'带着问题去学',base:{cap:6,exp:3},txt:'学以致用，回来就解决了实际问题。'}]},
{id:'tz',i:'🏢',cat:'企业服务',t:['{person}企业诉求','{place}企业{issue}'],d:['{person}反映企业{issue}，生产受到影响，急需协调。','{place}{people}家企业联名反映{issue}。'],o:[
{t:'专班服务，限时解决',base:{exp:5,net:3,loyal:2},txt:'企业恢复生产，老板逢人夸营商环境。'},
{t:'开协调会慢慢研究',base:{exp:1,net:-2},txt:'会开了三次，问题还在原地。'},
{t:'政策宣讲+一对一帮扶',base:{cap:4,exp:4},txt:'企业享受到政策红利，扩大了投资。'}],mem:'project'}
];

/* v16 新增34个程序化骨架（28→62）+ 老骨架补齐3标题/3开场 + 语料池扩充 */
SKELETONS.push(
{id:'zs16',i:'🤝',cat:'招商',t:['{place}招商引资攻坚','{season}招商引资攻坚攻坚','招商引资攻坚专项推进'],d:['{person}带着{amt}万元的{proj}项目来考察，点名要看{place}的厂房和用工，邻市也在抢人。','{season}，{place}的招商引资攻坚成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}招商引资攻坚滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'一把手工程，全程陪跑',base:{loyal:5,exe:3,health:-2},txt:'你陪企业跑完所有手续，企业当场拍板落户。'},{t:'开推介会集中对接',base:{loyal:2,cap:2},txt:'推介会热闹，企业还在观望比较。'},{t:'开超规格优惠抢项目',base:{loyal:-5,babi:3},txt:'项目抢来了，违规承诺的返还政策埋了雷。'}],mem:'project'},
{id:'hb16',i:'🌫️',cat:'环保',t:['环保督察整改：{person}来反映','{people}名群众关切环保督察整改','{place}环保督察整改引热议'],d:['督察组交办{place}{issue}问题，{people}件信访件要求{days}天内整改反馈。','督查通报点名{place}环保督察整改滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了环保督察整改，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'挂牌督办，真改实改',base:{exp:5,loyal:4},txt:'整改销号，督察组回访给了好评。'},{t:'约谈企业限期整改',base:{exe:2,loyal:1},txt:'企业投入改造，排放逐步达标。'},{t:'帮企业打掩护拖延',base:{loyal:-4,amb:-1},txt:'回头看时问题反弹，你被约谈。'}]},
{id:'aq16',i:'🦺',cat:'安全',t:['{season}安全生产攻坚攻坚','安全生产攻坚专项推进','{place}安全生产攻坚'],d:['{place}一家企业被查出重大隐患，{person}说停产整改要损失{amt}万元订单。','人大代表建议、政协提案都提到了安全生产攻坚，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的安全生产攻坚成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'停产整改，守住底线',base:{cap:4,loyal:4},txt:'隐患清零，企业后来反而成了示范。'},{t:'边生产边整改',base:{cap:3,loyal:2},txt:'整改打折，抽查时露了馅。'},{t:'提前通风报信',base:{babi:5,clean:-4},txt:'检查走了过场，隐患还在原地。'}]},
{id:'jy16',i:'🎓',cat:'教育',t:['{people}名群众关切教育均衡难题','{place}教育均衡难题引热议','教育均衡难题：{person}来反映'],d:['{place}家长联名反映{issue}，{people}名学生家长要求{days}天内答复。','{season}，{place}的教育均衡难题成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}教育均衡难题滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'实地核查，立行立改',base:{loyal:6,clean:2},txt:'问题整改到位，家长群里点赞。'},{t:'发文要求学校自查',base:{loyal:3},txt:'自查报告漂亮，问题依旧。'},{t:'压下舆情不回应',base:{loyal:-6},txt:'家长把材料寄到了省里。'}],mem:'helped'},
{id:'yl16',i:'🏥',cat:'医疗',t:['医疗服务提升专项推进','{place}医疗服务提升','{season}医疗服务提升攻坚'],d:['{place}卫生院{issue}，{person}在窗口等了{times}个小时情绪激动。','督查通报点名{place}医疗服务提升滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了医疗服务提升，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'优化流程，增派人手',base:{exe:5,exp:3,health:-2},txt:'就诊秩序好转，群众满意度上升。'},{t:'解释政策安抚情绪',base:{exp:2,loyal:2},txt:'情绪稳住了，排队问题还在。'},{t:'推给医保部门',base:{loyal:-3,babi:2},txt:'群众跑了三趟，投诉到热线。'}],mem:'helped'},
{id:'jt16',i:'🚦',cat:'交通',t:['{place}交通拥堵治理引热议','交通拥堵治理：{person}来反映','{people}名群众关切交通拥堵治理'],d:['{place}路口高峰堵成一锅粥，{people}辆车每天被困，群众建议{issue}。','人大代表建议、政协提案都提到了交通拥堵治理，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的交通拥堵治理成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'科学组织，优化通行',base:{loyal:5,net:2},txt:'拥堵明显缓解，司机们点赞。'},{t:'修路拓宽一步到位',base:{loyal:2,cap:2},txt:'道路焕然一新，商户受益。'},{t:'贴罚单严管秩序',base:{loyal:-5,babi:3},txt:'秩序好了，怨气也大了。'}]},
{id:'lq16',i:'🏘️',cat:'城建',t:['{place}老旧小区改造','{season}老旧小区改造攻坚','老旧小区改造专项推进'],d:['{place}老旧小区改造涉及{people}户，{issue}让施工停了{days}天。','{season}，{place}的老旧小区改造成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}老旧小区改造滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'一户一策耐心攻坚',base:{loyal:5,exe:3,health:-2},txt:'全部签约改造，居民住上新房。'},{t:'调整方案兼顾各方',base:{exe:2,loyal:1},txt:'方案优化后各方都接受。'},{t:'强势推进赶工期',base:{loyal:-4,amb:-1},txt:'进度快了，舆情也起来了。'}],mem:'project'},
{id:'ysh16',i:'💼',cat:'营商',t:['营商环境优化：{person}来反映','{people}名群众关切营商环境优化','{place}营商环境优化引热议'],d:['{place}{people}家企业联名反映{issue}，{person}说审批跑了{times}趟还没办完。','督查通报点名{place}营商环境优化滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了营商环境优化，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'专班服务限时办结',base:{exp:5,loyal:4},txt:'企业恢复生产，老板夸营商环境。'},{t:'开协调会研究',base:{cap:3,loyal:2},txt:'会开了三次，问题还在原地。'},{t:'让企业自己想办法',base:{babi:5,clean:-4},txt:'两家企业悄悄迁去了邻市。'}],mem:'project'},
{id:'sz16',i:'💻',cat:'数字政务',t:['{season}数字政务改革攻坚','数字政务改革专项推进','{place}数字政务改革'],d:['政务服务平台上线后{place}群众反映{issue}，老年人办事更难了。','人大代表建议、政协提案都提到了数字政务改革，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的数字政务改革成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'保留线下窗口并帮办',base:{cap:4,loyal:4},txt:'线上线下都顺畅，老人夸贴心。'},{t:'加强宣传培训',base:{loyal:3},txt:'年轻人用熟了，老人还是犯难。'},{t:'一刀切只办线上',base:{loyal:-6},txt:'投诉量暴增，被上级通报。'}]},
{id:'fx16',i:'🌊',cat:'防汛',t:['{people}名群众关切防汛抗旱部署','{place}防汛抗旱部署引热议','防汛抗旱部署：{person}来反映'],d:['{season}，{place}河堤多年未修，预报雨水偏多，{people}名群众住在低洼地带。','{season}，{place}的防汛抗旱部署成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}防汛抗旱部署滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'抢修河堤转移演练',base:{loyal:6,clean:2},txt:'汛期安然度过，群众心里有底。'},{t:'储备物资加强值守',base:{exp:2,loyal:2},txt:'物资到位，值守排班扎实。'},{t:'赌今年没大事',base:{loyal:-3,babi:2},txt:'你心里直打鼓，夜里睡不踏实。'}]},
{id:'sl16',i:'🔥',cat:'防火',t:['森林防火巡查专项推进','{place}森林防火巡查','{season}森林防火巡查攻坚'],d:['{place}山林干燥，{person}反映有人违规用火，护林员只有{people}人。','督查通报点名{place}森林防火巡查滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了森林防火巡查，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'增派巡护严管火源',base:{exe:5,exp:3,health:-2},txt:'火源管住，整个防火期平安。'},{t:'宣传教育全覆盖',base:{loyal:2,cap:2},txt:'村民防火意识明显提高。'},{t:'等下雨自然解决',base:{loyal:-5,babi:3},txt:'一场小火烧了半面山坡。'}]},
{id:'sp16',i:'🍱',cat:'食安',t:['{place}食品安全抽检引热议','食品安全抽检：{person}来反映','{people}名群众关切食品安全抽检'],d:['抽检发现{place}一家商户{issue}，{people}名消费者买过问题食品。','人大代表建议、政协提案都提到了食品安全抽检，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的食品安全抽检成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'下架召回公开结果',base:{loyal:5,net:2},txt:'处置果断，消费者安心了。'},{t:'约谈商户限期整改',base:{exe:2,loyal:1},txt:'商户整改到位，恢复经营。'},{t:'内部处理不公开',base:{loyal:-4,amb:-1},txt:'自媒体曝光后舆情发酵。'}]},
{id:'qx16',i:'👷',cat:'欠薪',t:['{place}农民工欠薪治理','{season}农民工欠薪治理攻坚','农民工欠薪治理专项推进'],d:['{place}工地{people}名农民工被欠薪{amt}万元，包工头失联{days}天。','{season}，{place}的农民工欠薪治理成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}农民工欠薪治理滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'协调垫付先发工资',base:{loyal:5,exe:3,health:-2},txt:'工资到手，工人们给你鞠躬。'},{t:'走法律程序维权',base:{cap:3,loyal:2},txt:'程序没错，工人们等不起。'},{t:'压一压别闹大',base:{babi:5,clean:-4},txt:'横幅拉到了市政府门口。'}],mem:'helped'},
{id:'xf16',i:'📣',cat:'信访',t:['信访积案化解：{person}来反映','{people}名群众关切信访积案化解','{place}信访积案化解引热议'],d:['{person}的信访积案拖了{times}年，{season}又来上访，要求见领导。','督查通报点名{place}信访积案化解滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了信访积案化解，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'领导包案限期办结',base:{exp:5,loyal:4},txt:'积案化解，信访人息诉罢访。'},{t:'重新调查核实情况',base:{loyal:3},txt:'查清了症结，方案有了眉目。'},{t:'派人拦访稳控',base:{loyal:-6},txt:'拦人视频上网，舆情雪上加霜。'}],mem:'helped'},
{id:'yq16',i:'📱',cat:'舆情',t:['{season}舆情发酵处置攻坚','舆情发酵处置专项推进','{place}舆情发酵处置'],d:['{place}{issue}的视频播放量破{people}万，评论区要求官方回应。','人大代表建议、政协提案都提到了舆情发酵处置，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的舆情发酵处置成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'第一时间回应整改',base:{cap:4,loyal:4},txt:'回应诚恳及时，舆情平息。'},{t:'公布真相依法处置',base:{exp:2,loyal:2},txt:'真相公布后舆论反转。'},{t:'冷处理等热度过去',base:{loyal:-3,babi:2},txt:'越捂越大，领导点名批评。'}]},
{id:'zf16',i:'🪞',cat:'作风',t:['{people}名群众关切干部作风整顿','{place}干部作风整顿引热议','干部作风整顿：{person}来反映'],d:['暗访发现{place}窗口{issue}，{people}名群众排队干等，工作人员刷手机。','{season}，{place}的干部作风整顿成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}干部作风整顿滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'通报批评立行立改',base:{loyal:6,clean:2},txt:'窗口作风焕然一新，群众点赞。'},{t:'约谈提醒加强教育',base:{loyal:2,cap:2},txt:'短期改观，怕是会反弹。'},{t:'内部消化不通报',base:{loyal:-5,babi:3},txt:'暗访视频流出，单位被曝光。'}]},
{id:'sj16',i:'🧮',cat:'审计',t:['财政审计整改专项推进','{place}财政审计整改','{season}财政审计整改攻坚'],d:['审计指出{place}{people}笔支出手续不全，涉及{amt}万元，要求{days}天整改。','督查通报点名{place}财政审计整改滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了财政审计整改，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'积极整改补齐手续',base:{exe:5,exp:3,health:-2},txt:'整改到位，审计给了正面评价。'},{t:'主动向纪委说明',base:{exe:2,loyal:1},txt:'主动说明赢得信任。'},{t:'找财务做平账目',base:{loyal:-4,amb:-1},txt:'账面平了，底稿还在人家手里。'}]},
{id:'td16',i:'🌱',cat:'土地',t:['{place}土地征收补偿引热议','土地征收补偿：{person}来反映','{people}名群众关切土地征收补偿'],d:['{place}征地涉及{area}亩，{people}户对补偿标准有意见，{person}带头上访。','人大代表建议、政协提案都提到了土地征收补偿，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的土地征收补偿成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'公开标准一户一谈',base:{loyal:5,net:2},txt:'补偿谈妥，征地顺利推进。'},{t:'引入第三方评估',base:{cap:3,loyal:2},txt:'评估服众，纠纷化解。'},{t:'强行进场施工',base:{babi:5,clean:-4},txt:'村民堵路，项目停工半月。'}],mem:'helped'},
{id:'ph16',i:'🏚️',cat:'棚改',t:['{place}棚户区改造','{season}棚户区改造攻坚','棚户区改造专项推进'],d:['{place}棚改{people}户签约过半，剩下几户开出高价，工期被拖住。','{season}，{place}的棚户区改造成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}棚户区改造滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'耐心谈判阳光征收',base:{loyal:5,exe:3,health:-2},txt:'全部签约，还没发生一起冲突。'},{t:'调整户型方案',base:{loyal:3},txt:'方案优化，观望户陆续签约。'},{t:'强拆推进',base:{loyal:-6},txt:'视频上了网，口碑崩了。'}],mem:'project'},
{id:'hz16',i:'💧',cat:'河长',t:['河长制巡河：{person}来反映','{people}名群众关切河长制巡河','{place}河长制巡河引热议'],d:['巡河发现{place}河道{issue}，{area}米岸线堆满垃圾，群众拍照举报。','督查通报点名{place}河长制巡河滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了河长制巡河，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'立即清理源头治理',base:{exp:5,loyal:4},txt:'河道恢复清澈，群众点赞。'},{t:'约谈沿岸企业村庄',base:{exp:2,loyal:2},txt:'责任落实，巡查加密了。'},{t:'拍照留痕走过场',base:{loyal:-3,babi:2},txt:'督查组暗访拍到了原样。'}]},
{id:'lj16',i:'♻️',cat:'垃圾',t:['{season}垃圾分类推进攻坚','垃圾分类推进专项推进','{place}垃圾分类推进'],d:['{place}垃圾分类推行{days}天，{people}户居民嫌麻烦混投，物业叫苦。','人大代表建议、政协提案都提到了垃圾分类推进，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的垃圾分类推进成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'入户宣传积分激励',base:{cap:4,loyal:4},txt:'分类准确率大幅提升。'},{t:'增设督导员桶边指导',base:{loyal:2,cap:2},txt:'慢慢养成习惯，成效显现。'},{t:'罚款强制推行',base:{loyal:-5,babi:3},txt:'居民抵触，垃圾桶边吵成一团。'}]},
{id:'tc16',i:'🅿️',cat:'停车',t:['{people}名群众关切停车难治理','{place}停车难治理引热议','停车难治理：{person}来反映'],d:['{place}停车位缺口{people}个，居民把车停上人行道，{person}天天投诉。','{season}，{place}的停车难治理成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}停车难治理滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'盘活存量共享停车',base:{loyal:6,clean:2},txt:'错峰共享，停车难缓解大半。'},{t:'新建停车场增供给',base:{exe:2,loyal:1},txt:'停车场建成，居民拍手叫好。'},{t:'贴条拖车严管',base:{loyal:-4,amb:-1},txt:'怨气冲天，投诉电话被打爆。'}]},
{id:'ylf16',i:'🧓',cat:'养老',t:['养老服务提升专项推进','{place}养老服务提升','{season}养老服务提升攻坚'],d:['{place}{people}名独居老人吃饭难，{person}反映助餐点{issue}。','督查通报点名{place}养老服务提升滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了养老服务提升，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'建助餐点送餐上门',base:{exe:5,exp:3,health:-2},txt:'老人吃上热乎饭，子女放心。'},{t:'引入社会组织运营',base:{cap:3,loyal:2},txt:'服务专业了，口碑传开。'},{t:'发补贴让老人自己解决',base:{babi:5,clean:-4},txt:'钱发了，饭还是没着落。'}],mem:'helped'},
{id:'ty16',i:'👶',cat:'托育',t:['{place}托育服务扩容引热议','托育服务扩容：{person}来反映','{people}名群众关切托育服务扩容'],d:['{place}年轻父母反映托位难求，{people}个家庭排队等入托。','人大代表建议、政协提案都提到了托育服务扩容，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的托育服务扩容成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'盘活闲置校舍办托育',base:{loyal:5,net:2},txt:'新增托位，家长群里报喜。'},{t:'补贴民办托育机构',base:{loyal:3},txt:'托位增加了，价格降了些。'},{t:'回复正在规划',base:{loyal:-6},txt:'家长失望，生育意愿又降了。'}]},
{id:'jyf16',i:'🧑‍💼',cat:'就业',t:['{place}就业招聘服务','{season}就业招聘服务攻坚','就业招聘服务专项推进'],d:['{season}，{place}{people}名高校毕业生待就业，企业却招不到人。','{season}，{place}的就业招聘服务成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}就业招聘服务滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'专场招聘精准对接',base:{loyal:5,exe:3,health:-2},txt:'签约率创新高，企业也满意。'},{t:'技能培训提升匹配',base:{exp:2,loyal:2},txt:'培训后上岗率明显提高。'},{t:'发通知让企业自招',base:{loyal:-3,babi:2},txt:'供需错配依旧，数字难看。'}]},
{id:'wl16',i:'🎭',cat:'文旅',t:['文旅活动策划：{person}来反映','{people}名群众关切文旅活动策划','{place}文旅活动策划引热议'],d:['{place}想办{work}文旅活动，缺{amt}万元资金，{person}来求助。','督查通报点名{place}文旅活动策划滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了文旅活动策划，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'整合资源办出品牌',base:{exp:5,loyal:4},txt:'活动火爆，带动周边消费。'},{t:'批点经费小办一场',base:{loyal:2,cap:2},txt:'活动办了，效果平平。'},{t:'怕担风险叫停',base:{loyal:-5,babi:3},txt:'商户失望，热度散了。'}]},
{id:'tyh16',i:'🏅',cat:'体育',t:['{season}体育赛事承办攻坚','体育赛事承办专项推进','{place}体育赛事承办'],d:['{place}承办市级赛事，{people}名运动员参赛，场馆{issue}待解决。','人大代表建议、政协提案都提到了体育赛事承办，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的体育赛事承办成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'周密筹备保障到位',base:{cap:4,loyal:4},txt:'赛事圆满，城市形象加分。'},{t:'社会力量参与保障',base:{exe:2,loyal:1},txt:'志愿者给力，秩序井然。'},{t:'临时抱佛脚',base:{loyal:-4,amb:-1},txt:'开幕式出了岔子，挨了批评。'}]},
{id:'kj16',i:'🔬',cat:'科技',t:['{people}名群众关切科技创新扶持','{place}科技创新扶持引热议','科技创新扶持：{person}来反映'],d:['{place}一家科技企业研发卡在{issue}，需要{amt}万元扶持和人才。','{season}，{place}的科技创新扶持成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}科技创新扶持滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'政策礼包精准滴灌',base:{loyal:6,clean:2},txt:'企业突破瓶颈，拿到新订单。'},{t:'对接高校产学研',base:{cap:3,loyal:2},txt:'合作落地，成果转化加速。'},{t:'按老政策慢慢审',base:{babi:5,clean:-4},txt:'企业核心团队被邻市挖走。'}],mem:'project'},
{id:'rc16',i:'🎓',cat:'人才',t:['人才引进攻坚专项推进','{place}人才引进攻坚','{season}人才引进攻坚攻坚'],d:['{place}急需{people}名专业人才，{person}说待遇比邻市低了一截。','督查通报点名{place}人才引进攻坚滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了人才引进攻坚，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'出台人才新政',base:{exe:5,exp:3,health:-2},txt:'引进一批骨干，团队补齐了。'},{t:'柔性引才周末工程师',base:{loyal:3},txt:'专家定期来指导，效果不错。'},{t:'等编制慢慢招',base:{loyal:-6},txt:'岗位空缺大半年，工作受影响。'}]},
{id:'xc16',i:'🌻',cat:'乡村',t:['{place}乡村振兴帮扶引热议','乡村振兴帮扶：{person}来反映','{people}名群众关切乡村振兴帮扶'],d:['{place}产业项目进度滞后，{people}户脱贫户增收乏力，考核临近。','人大代表建议、政协提案都提到了乡村振兴帮扶，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的乡村振兴帮扶成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'下村蹲点对接渠道',base:{loyal:5,net:2},txt:'农产品卖出去了，收入涨了。'},{t:'引入电商直播带货',base:{exp:2,loyal:2},txt:'村书记成了网红，销量翻番。'},{t:'报表上优化一下',base:{loyal:-3,babi:2},txt:'排名上去了，造假的雷埋下了。'}],mem:'helped'},
{id:'ls16',i:'🌾',cat:'粮食',t:['{place}粮食安全保障','{season}粮食安全保障攻坚','粮食安全保障专项推进'],d:['{place}{area}亩耕地出现{issue}，{person}反映种粮收益低想改种经济作物。','{season}，{place}的粮食安全保障成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}粮食安全保障滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'落实补贴稳住粮田',base:{loyal:5,exe:3,health:-2},txt:'种粮积极性恢复，面积保住了。'},{t:'高标准农田改造',base:{loyal:2,cap:2},txt:'产量提升，农户算得过账了。'},{t:'睁只眼闭只眼',base:{loyal:-5,babi:3},txt:'耕地非粮化被卫星拍到通报。'}]},
{id:'sg16',i:'🚰',cat:'供水',t:['供水供气保障：{person}来反映','{people}名群众关切供水供气保障','{place}供水供气保障引热议'],d:['{place}老管网{issue}，{people}户居民用水受影响，{season}投诉激增。','督查通报点名{place}供水供气保障滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。','人大代表建议、政协提案都提到了供水供气保障，{place}群众呼声很高，{person}盼着你拍板。'],o:[{t:'抢修管网应急送水',base:{exp:5,loyal:4},txt:'供水恢复，居民群里感谢。'},{t:'管网改造列入计划',base:{exe:2,loyal:1},txt:'改造启动，问题逐步解决。'},{t:'解释原因慢慢修',base:{loyal:-4,amb:-1},txt:'停水三天，舆情发酵。'}],mem:'helped'},
{id:'gn16',i:'♨️',cat:'供暖',t:['{season}冬季供暖保障攻坚','冬季供暖保障专项推进','{place}冬季供暖保障'],d:['供暖季临近，{place}{people}户反映去年{issue}，热力公司说煤价太高。','人大代表建议、政协提案都提到了冬季供暖保障，{place}群众呼声很高，{person}盼着你拍板。','{season}，{place}的冬季供暖保障成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。'],o:[{t:'提前检修储备燃料',base:{cap:4,loyal:4},txt:'今冬供暖平稳，室温达标。'},{t:'补贴困难群众取暖',base:{cap:3,loyal:2},txt:'困难户温暖过冬。'},{t:'等冷了再说',base:{babi:5,clean:-4},txt:'寒潮来袭，投诉电话被打爆。'}]},
{id:'gb16',i:'📚',cat:'干部',t:['{people}名群众关切干部培训选派','{place}干部培训选派引热议','干部培训选派：{person}来反映'],d:['上级调训{people}名干部参加{work}研讨班，为期{days}天，名额抢手。','{season}，{place}的干部培训选派成为焦点。{person}带着材料找到你，说问题已经拖了{days}天，{people}名群众都在等一个说法。','督查通报点名{place}干部培训选派滞后，{person}私下向你反映{issue}，要求{days}天内拿出方案。'],o:[{t:'选派骨干带着问题学',base:{loyal:6,clean:2},txt:'学员回来就解决了实际问题。'},{t:'轮流选派全覆盖',base:{loyal:3},txt:'队伍整体能力提升。'},{t:'派闲人去凑数',base:{loyal:-6},txt:'组织部知道了，印象分扣了。'}]}
);
SKELETONS.forEach(function(sk,ix){
 if(sk.t.length<3)sk.t.push('{place}'+sk.cat+'工作推进','{season}'+sk.cat+'专项部署');
 if(sk.d.length<3)sk.d.push('{season}，{place}'+sk.cat+'工作被督查点名，{person}反映{issue}，要求{days}天内整改反馈。',
  '群众通过热线反映{place}{issue}，'+sk.cat+'领域的短板暴露出来，{person}盼着尽快解决。');
});
var ISSUES=['征地补偿不到位','噪音扰民','路灯长期不亮','排水不畅积水','停车位不足','物业服务差','拆迁安置慢','工资被拖欠','水质浑浊','道路破损','违建占道','油烟扰民','供暖不热','电梯故障','垃圾清运不及时','农田灌溉缺水','校车不安全','看病排队久','养老金发放慢','土地流转纠纷'];
var WORKS=['安全生产','乡村振兴','营商环境','基层治理','生态环保','民生保障','项目建设','招商引资','信访维稳','党建工作','文明创建','河长制','耕地保护','医保扩面','就业创业'];
var PROJS=['新能源','智能制造','现代农业','文旅融合','生物医药','电子信息','农产品加工','冷链物流','康养小镇','数字经济'];
function seasonName(){return SEASONS[curMonth()]||'日常工作';}
ISSUES.push('电梯加装纠纷','充电桩不足','快递进村难','农产品滞销','校外培训乱象','医保异地结算难','养老助餐点少','托位紧张','停车位缺口大','供暖温度不达标','燃气隐患','飞线充电','僵尸车占位','夜市油烟','河道漂浮物','秸秆焚烧','扬尘污染','欠薪问题','工程款拖欠','数据不共享');
WORKS.push('数字政府建设','城市更新','县域经济','基层减负','安全生产治本攻坚','生态环境治理','公共服务提升','人才强市','科技创新','文旅融合发展');
PROJS.push('半导体','低空经济','氢能','储能','预制菜','银发经济','冰雪旅游','跨境电商','智能网联汽车','合成生物');
function genCtx(){
return {place:rndPlace(),person:rndPerson(),issue:pick(ISSUES),work:pick(WORKS),proj:pick(PROJS),
 people:ri(3,300),days:ri(2,30),times:ri(2,9),amt:pick([50,80,120,200,350,500,800,1200,2000,3500,5000]),
 area:ri(20,800),season:seasonName()};
}
function jitterDelta(base,sevMul){
var d={};
for(var k in base){
 var v=base[k]*sevMul*(0.7+Math.random()*0.6);
 if(k==='money')v=Math.round(v*10)/10;
 else{v=Math.round(v);if(v===0&&base[k]!==0)v=base[k]>0?1:-1;}
 d[k]=v;
}
return d;
}

/* ===== v16 突发事件重复治理：长记忆/冷却/未见优先/同月主题互斥 ===== */
function ensureEv16(){
 if(!S.flags)S.flags={};if(!S.fp)S.fp=[];if(!S.fpT)S.fpT=[];
 if(!S.skelLast)S.skelLast={};if(!S.memory)S.memory=[];
 if(!Array.isArray(S.evHist))S.evHist=[];
 if(!S.evSeen||typeof S.evSeen!=='object'||Array.isArray(S.evSeen))S.evSeen={};
 if(!S.evMonth||S.evMonth.turn!==S.turn)S.evMonth={turn:S.turn,cats:[]};
 if(!Array.isArray(S.evMonth.cats))S.evMonth.cats=[];
}
function evCat16(ev){
 if(ev&&ev.cat)return ev.cat;
 var t=(ev&&ev.t)||'';
 var map=[['信访','信访'],['巡视','纪检'],['审计','审计'],['招商','招商'],['环保','环保'],['安全','安全'],
  ['舆情','舆情'],['拆迁','城建'],['农民工','欠薪'],['学区','教育'],['医保','医疗'],['雪','应急'],['流感','医疗'],
  ['土地','土地'],['低保','民生'],['同学','社交'],['配偶','家庭'],['老领导','纪检'],['举报','纪检'],['饭','饭局']];
 for(var i=0;i<map.length;i++)if(t.indexOf(map[i][0])>=0)return map[i][1];
 return '综合';
}
function titleRecent16(t){
 ensureEv16();
 var h=S.evHist,n=h.length;
 for(var i=Math.max(0,n-36);i<n;i++)if(h[i]&&h[i].t===t)return true;
 return S.fpT.indexOf(t)>=0;
}
function skelRecent16(id){
 var h=S.evHist||[],n=h.length;
 for(var i=Math.max(0,n-12);i<n;i++)if(h[i]&&h[i].skel===id)return true;
 return false;
}
function weightedPick16(list,wf){
 if(!list.length)return null;
 var tot=0,ws=list.map(function(x){var w=Math.max(0.01,wf(x));tot+=w;return w;});
 var r=Math.random()*tot;
 for(var i=0;i<list.length;i++){r-=ws[i];if(r<=0)return list[i];}
 return list[list.length-1];
}
function recordEv16(ev){
 if(!ev)return ev;
 ensureEv16();
 var cat=evCat16(ev);
 S.evHist.push({id:ev.id,t:ev.t,turn:S.turn,cat:cat,gen:ev.gen?1:0,skel:ev.skel||null});
 if(S.evHist.length>60)S.evHist.splice(0,S.evHist.length-60);
 if(ev.gen){if(ev.skel)S.evSeen['sk:'+ev.skel]=(S.evSeen['sk:'+ev.skel]||0)+1;}
 else{S.evSeen[ev.id]=(S.evSeen[ev.id]||0)+1;S.usedEv[ev.id]=S.turn;}
 if(S.evMonth.cats.indexOf(cat)<0)S.evMonth.cats.push(cat);
 return ev;
}
function chooseEvent16(){
 ensureEv16();
 if(Math.random()<0.72){var gev=genEvent();if(gev)return recordEv16(gev);}
 var pool=eventPool().filter(function(ev){return S.evMonth.cats.indexOf(evCat16(ev))<0;});
 if(!pool.length)pool=eventPool();
 if(pool.length){
  var ev=weightedPick16(pool,function(e){
   var w=S.evSeen[e.id]?1:3;
   var last=S.usedEv[e.id];
   if(last!=null)w*=1+Math.min(2,(S.turn-last)/36);
   return w;
  });
  return recordEv16(ev);
 }
 var gev2=genEvent();
 return gev2?recordEv16(gev2):null;
}
function genEvent(){
ensureEv16();
var ev=null,tries=0;
while(tries<24){
 tries++;
 if(S.memory.length&&Math.random()<0.30){ev=genFollowUp();if(ev)break;}
 var pool=SKELETONS.filter(function(sk){
  if(S.evMonth.cats.indexOf(sk.cat)>=0)return false;
  if(skelRecent16(sk.id))return false;
  var last=S.skelLast[sk.id];return last==null||S.turn-last>=8;});
 if(!pool.length)pool=SKELETONS.filter(function(sk){return !skelRecent16(sk.id);});
 if(!pool.length)pool=SKELETONS;
 var sk=weightedPick16(pool,function(x){return S.evSeen['sk:'+x.id]?1:3;}),ctx=genCtx();
 var sevR=Math.random(),sev=sevR<0.35?0.7:(sevR<0.8?1:1.5);
 var sevName=sev<1?'（小事一桩）':(sev>1?'（情况紧急）':'');
 var title=fillTpl(pick(sk.t),ctx),body=fillTpl(pick(sk.d),ctx)+sevName;
 if(badText(title)||badText(body))continue;
 var fp=title+'|'+ctx.place+'|'+ctx.person+'|'+ctx.amt;
 if(S.fp.indexOf(fp)>=0)continue;
if(titleRecent16(title))continue;S.fpT.push(title);if(S.fpT.length>500)S.fpT.splice(0,S.fpT.length-500);
 S.fp.push(fp);if(S.fp.length>500)S.fp.splice(0,S.fp.length-500);
 S.skelLast[sk.id]=S.turn;
 ev={id:'gen'+S.turn+'_'+ri(1000,9999),skel:sk.id,cat:sk.cat,i:sk.i,t:title,d:body,gen:true,memKind:sk.mem||'generic',
  memPlace:ctx.place,memPerson:ctx.person,
  o:sk.opts?[]:sk.o.map(function(o){
   var twist=Math.random()<0.22;
   var delta=jitterDelta(o.base,sev);
   var txt=o.txt;
   if(twist){
    if(Math.random()<0.5){txt+=' 没想到还带来了意外之喜，群众自发宣传你的好。';delta.loyal=(delta.loyal||0)+2;}
    else{txt+=' 只是过程一波三折，你累得够呛。';delta.health=(delta.health||0)-2;}
   }
   return [fillTpl(o.t,ctx),delta,fillTpl(txt,ctx)];
  })};
 if(ev&&(badText(ev.t)||badText(ev.d)))continue;
 break;
}
if(!ev)ev={id:'genfb'+S.turn,i:'📌',cat:'日常调度',t:'辖区日常工作调度',d:'日常工作千头万绪，你逐项梳理了本周重点，盯紧落实。',gen:true,memKind:'generic',
 memPlace:S.city||'江州市',memPerson:'基层干部',
 o:[['逐项盯办落实',{exe:3,exp:2},'重点工作推进有序。'],['开会统一思想',{loyal:2,cap:1},'大家劲往一处使。']]};
return cleanEvent(ev);
}
function genFollowUp(){
var mi=Math.floor(Math.random()*S.memory.length);var m=S.memory[mi];if(!m)return null;
var templates={
 helped:[
  {t:m.person+'送来锦旗',d:'上次你帮过的'+m.place+'，'+m.person+'带着群众送来锦旗，说「这样的干部我们信得过」。',o:[
   ['谦逊接受，勉励大家',{loyal:4,net:2},'锦旗挂上墙，干劲更足了。'],
   ['请大家监督今后工作',{loyal:3,clean:2},'群众代表当场提了三条建议，你一一记下。']]},
  {t:m.place+'又来求助',d:m.person+'又找上门：上次的事办得好，这次'+m.place+'又遇到了新难题，第一个想到的就是你。',o:[
   ['二话不说，继续帮忙',{loyal:5,health:-2},'难题解决，你的口碑在当地传开了。'],
   ['介绍对口部门并跟踪',{loyal:3,cap:2},'部门接手，你全程跟踪，事情办成了。']]}],
 project:[
  {t:m.place+'项目回头看',d:'你主抓的'+m.place+'项目投产在即，'+m.person+'邀请你去剪彩，也汇报了新问题。',o:[
   ['参加剪彩，现场办公',{exp:5,net:3,loyal:2},'项目投产带动就业，你的名字上了本地新闻。'],
   ['低调调研，不搞仪式',{exp:4,clean:2},'实地看了生产线，问题当场协调解决。']]}],
 suppressed:[
  {t:m.place+'问题反弹',d:'上次压下去的'+m.place+'问题又冒头了，'+m.person+'这次直接找到了市里。',o:[
   ['正视问题，彻底解决',{loyal:4,grit:3,health:-3},'这次把根子治好了，群众息诉。'],
   ['继续压制，维稳优先',{loyal:-5,babi:4},'压得了一时，压不了一世，怨气更深了。']]}],
 generic:[
  {t:m.person+'回访',d:m.person+'专程来回访，说起上次在'+m.place+'的事，感慨良多。',o:[
   ['热情接待，听取意见',{net:3,loyal:2},'老朋友般的交谈，收获不少真话。'],
   ['公务繁忙，简短见面',{net:-1,exe:1},'对方有些失落，礼貌告辞。']]}]
};
var list=templates[m.kind]||templates.generic;
var tpl=pick(list);
if(titleRecent16(tpl.t))return null;
S.fpT.push(tpl.t);S.memory.splice(mi,1);
ensureEv16();if(S.evMonth.cats.indexOf('链式后续')>=0)return null;
return {id:'genfu'+S.turn+'_'+ri(1000,9999),i:'🔁',cat:'链式后续',t:tpl.t,d:tpl.d,gen:true,memKind:'generic',
 memPlace:m.place,memPerson:m.person,
 o:tpl.o.map(function(o){return [o[0],jitterDelta(o[1],1),o[2]];})};
}
//GEN-END

function fireEvent(){
if(S.over||busy)return;
var ev=chooseEvent16();
if(ev)showEvent(ev);
}
function showEvent(ev){
ev=cleanEvent(ev);
showSheet('<div class="kicker">突发事件 · '+curYear()+'年'+curMonth()+'月</div>'+
 '<h2>'+ev.i+' '+ev.t+'</h2>'+(ev.who?whoRow(ev.who):'')+'<p>'+ev.d+'</p>'+
 '<div class="opts">'+ev.o.map(function(o,i){
  return '<button class="opt" data-ev="'+i+'">'+o[0]+'</button>';}).join('')+'</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-ev]'),function(btn){
 btn.addEventListener('click',function(){var ix=+btn.getAttribute('data-ev');resolveEvent(ev,ev.o[ix],ix);});
});
}
function resolveEvent(ev,o,idx){
if(!S.flags)S.flags={};S.flags[ev.id]=idx==null?0:idx;
if(!S.memory)S.memory=[];
if(ev.gen&&ev.memKind)S.memory.push({kind:ev.memKind,place:ev.memPlace,person:ev.memPerson,turn:S.turn});
else if((ev.id==='xf'||ev.id==='cq')&&idx>0)S.memory.push({kind:'suppressed',place:S.city||'江州市',person:'信访群众',turn:S.turn});
if(S.memory.length>12)S.memory.splice(0,S.memory.length-12);
var sum=applyDelta(o[1]);
log(ev.i+' '+ev.t+'：'+o[2]+(sum?'（'+sum+'）':''),'gold');
save();render();
var risk=o[3];
if(risk&&Math.random()<risk.p){
 if(risk.fatal){showDiscipline('巡视组现场核查',risk.ft,18);return;}
 var fd={};for(var k in (risk.fd||{}))fd[KEYMAP[k]||k]=risk.fd[k];
 var fs=applyDelta(fd);
 log('⚠️ '+risk.ft+(fs?'（'+fs+'）':''),'bad');
 save();render();
 showResult('事与愿违',ev.i+' '+ev.t,o[2]+'<br><br>'+risk.ft,sum+(fs?'；'+fs:''));
 checkFatal();return;
}
showResult('事件结果',ev.i+' '+ev.t,o[2],sum);
checkFatal();
}

function nextTurn(){
if(busy||S.over||S.acts>0)return;
for(var k in S.fatigue)S.fatigue[k]=Math.max(0,S.fatigue[k]-1);
var wasDec=curMonth()===12;
S.turn++;S.monthsInRank++;S.acts=2;
var salaryM=SALARY[S.rank]/12;
var routeM=(S.route&&S.route.moneyMonthly)?S.route.moneyMonthly:0;
var living=[0.45,0.85,1.6][S.lifeStyle]+S.rank*0.04;
var fin=0;
if(S.money>0&&S.finance==='steady')fin=S.money*0.0032;
if(S.money>0&&S.finance==='aggressive'){
 var r=(Math.random()*0.055-0.02)+(S.talent==='licai'?0.012:0);
 fin=S.money*r;
 if(Math.abs(fin)>=2)log('📈 资金运营本月'+(fin>=0?'盈利':'亏损')+' '+Math.abs(Math.round(fin*10)/10)+' 万元',fin>=0?'good':'bad');
}
var net=salaryM+routeM+0.55-living+fin;
// v4 把柄随廉洁衰减/滋生
var babiBefore=S.babi;
if(S.st.clean>=85)S.babi=clamp(S.babi-2,0,100);
else if(S.st.clean>=70)S.babi=clamp(S.babi-1,0,100);
else if(S.st.clean<30)S.babi=clamp(S.babi+2,0,100);
else if(S.st.clean<45)S.babi=clamp(S.babi+1,0,100);
if(babiBefore>=20&&S.babi<babiBefore)log('🪷 廉洁自守，旧账的隐患在慢慢消散，廉政风险下降。','good');
S.lastPay={y:curYear(),m:curMonth(),salary:Math.round(salaryM*100)/100,route:routeM,spouse:0.55,living:Math.round(living*100)/100,fin:Math.round(fin*100)/100,net:Math.round(net*100)/100};
S.wxSceneTurn=0;if(typeof wxEnsureScene==='function')wxEnsureScene();
factionMonthly();
secretaryMonthly();
if(typeof v5Monthly==='function')v5Monthly();
smallDynamic();
S.money=Math.round((S.money+net)*10)/10;
if(S.route&&S.route.healthRegen)S.st.health=clamp(S.st.health+S.route.healthRegen,0,100);
if(S.happy>=70)S.st.health=clamp(S.st.health+1,0,100);
if(S.happy<35)S.st.health=clamp(S.st.health-1,0,100);
S.happy=clamp(S.happy+(S.rel.rS>=65?1:(S.rel.rS<40?-1:0)),0,100);
if(S.money<0){S.st.health=clamp(S.st.health-2,0,100);S.happy=clamp(S.happy-2,0,100);}
if(wasDec){
 var bonus=Math.round(S.st.exp/10)+S.rank;
 S.money=Math.round((S.money+bonus)*10)/10;
 S.age++;
 var decay=S.age>=50?4:(S.age>=40?3:2);
 if(S.talent==='tiyu')decay=Math.ceil(decay/2);
 S.st.health=clamp(S.st.health-decay+(S.rel.rS>=65?2:0),0,100);
 S.child=clamp(S.child+ri(0,2),0,100);
 log('🧧 年终结算：绩效奖金 '+bonus+' 万元到账。'+curYear()+'年，'+S.age+' 岁的你继续在'+RANKS[S.rank]+'岗位上奋斗。','gold');
 save();render();
 if(checkFatal())return;
 showResult('年终结算','🧧 '+curYear()+' 年开局',
  '绩效奖金 <b>'+bonus+' 万元</b>到账，个人资金 '+S.money+' 万元。<br>新的一年，'+S.age+' 岁的你继续在'+RANKS[S.rank]+'（'+GRADES[S.rank]+'）岗位上奋斗。',
  '健康 '+Math.round(S.st.health)+' · 家庭幸福 '+Math.round(S.happy),
  function(){maybeInspectionOrEvent();});
 return;
}
afterChange();
if(checkFatal())return;
maybeInspectionOrEvent();
}
function maybeInspectionOrEvent(){
if(S.over||busy)return;
if(S.budgetDue){S.budgetDue=false;save();panelBudget();return;}
var pe=promoEligible();
if(pe&&pe.ok&&S.turn>=S.coolUntil&&S.turn>=S.deferUntil){showInspection();return;}
maybeEvent(0.38);
}

function calcInspection(){
var target=S.rank+1;
var factors=[];
var base=60-target*5.2;
factors.push(['职级竞争激烈度（'+LEVELS[target]+'）',base]);
var avg=(avgAttr()-55)*0.55;
factors.push(['综合属性 '+Math.round(avgAttr()),avg]);
var net=(S.net-50)*0.18;
factors.push(['人脉网络 '+Math.round(S.net),net]);
var rel=((S.rel.rO+S.rel.rL)/2-50)*0.22;
factors.push(['组织部长与领导好感',rel]);
var loyal=(S.st.loyal-50)*0.15;
factors.push(['忠诚 '+Math.round(S.st.loyal),loyal]);
var amb=(S.st.amb-50)*0.12;
factors.push(['野心 '+Math.round(S.st.amb),amb]);
var clean=(S.st.clean-70)*0.1;
factors.push(['廉洁 '+Math.round(S.st.clean),clean]);
var tenure=Math.min(10,Math.max(0,S.monthsInRank-MINMONTHS[target])*0.3);
if(tenure>0.05)factors.push(['任职资历加成',tenure]);
if(S.talent==='beijing')factors.push(['天赋·背景深厚',8]);
var comp=Math.round((Math.random()*10-8)*10)/10;
factors.push(['本轮竞争对手强弱',comp]);
if(S.babi>0)factors.push(['把柄隐患',-S.babi*0.45]);
factors.push(['派系势力与站队',factionPromoBonus()]);
if(typeof projPromoBonus==='function'&&projPromoBonus()>0)factors.push(['重大项目建成见效',projPromoBonus()]);
var prob=0;factors.forEach(function(f){prob+=f[1];});
prob=Math.round(clamp(prob,3,92)*10)/10;
return {target:target,prob:prob,factors:factors};
}
function factorRows(factors){
return '<div class="factors">'+factors.map(function(f){
 var v=Math.round(f[1]*10)/10;
 return '<div class="row"><span>'+f[0]+'</span><b class="'+(v>=0?'plus':'minus')+'">'+(v>=0?'+':'')+v+'%</b></div>';
}).join('')+'</div>';
}
function showInspection(){
var c=calcInspection();
showSheet('<div class="kicker">组织考察 · 民主推荐</div>'+whoRow('org')+
 '<h2>晋升 '+LEVELS[c.target]+' 考察</h2>'+
 '<p>你已满足晋升'+LEVELS[c.target]+'的条件，组织部门启动民主推荐与考察。考察通过后即可选岗就任；失败则保留原职，次年可再次申请。</p>'+
 '<div class="prob"><div class="cap">综合晋升概率约</div><div class="big">'+c.prob+'%</div></div>'+
 factorRows(c.factors)+
 '<div class="opts"><button class="opt gold" id="acceptInsp">接受考察</button>'+
 '<button class="opt ghostnavy" id="deferInsp">暂缓（下月再议）</button></div>',true);
$('deferInsp').addEventListener('click',function(){
 S.deferUntil=S.turn+1;save();hideSheet();toast('已暂缓，下月可再次申请考察');});
$('acceptInsp').addEventListener('click',function(){
 var roll=Math.random()*100;
 if(roll<c.prob){
  log('🎉 组织考察通过！（概率 '+c.prob+'%）','gold');
  history('通过组织考察，冲击'+LEVELS[c.target]);
  save();
  showPublicity(c.target,c.prob,function(){
   if(c.target>=7)showElection(c);
   else showPosts(c.target,c.prob);
  });
 }else{
  S.coolUntil=S.turn+12;
  var edge=Math.random()<0.15;
  var sum=edge?applyDelta({amb:-6,net:-5,loyal:-3}):applyDelta({amb:-2});
  log('📋 组织考察未通过（概率 '+c.prob+'%），保留原职，次年可再次申请。'+(edge?'风声传开，你被悄悄边缘化了。':''),'bad');
  save();render();
  showResult('考察结果','📋 考察未通过',
   '民主推荐得票未达预期，组织决定你保留'+RANKS[S.rank]+'原职，<b>次年可再次申请</b>。'+
   (edge?'<br>更糟的是，考察落选的风声传开，一些重要工作开始绕开你。':'<br>别灰心，把属性和人脉再往上抬一抬。'),
   sum);
 }
});
}
function calcElection(target){
var factors=[];
var base=48-(target-7)*6;
factors.push(['全会选举基础票',base]);
factors.push(['人脉网络 '+Math.round(S.net),(S.net-50)*0.25]);
factors.push(['忠诚 '+Math.round(S.st.loyal),(S.st.loyal-50)*0.2]);
factors.push(['野心 '+Math.round(S.st.amb),(S.st.amb-50)*0.15]);
factors.push(['综合属性 '+Math.round(avgAttr()),(avgAttr()-55)*0.3]);
factors.push(['组织部长好感',(S.rel.rO-50)*0.15]);
if(S.babi>0)factors.push(['把柄隐患',-S.babi*0.3]);
factors.push(['派系支持',Math.round(factionPromoBonus()*0.7*10)/10]);
var prob=0;factors.forEach(function(f){prob+=f[1];});
prob=Math.round(clamp(prob,5,90)*10)/10;
return {prob:prob,factors:factors};
}
function showElection(insp){
var e=calcElection(insp.target);
showSheet('<div class="kicker">全会会场 · 主席台</div>'+whoRow('leader')+
 '<h2>江州省委员会全体会议</h2>'+
 '<p>组织考察已经通过。按照程序，你的任职还需经全会选举表决——票数过半，方能就任'+LEVELS[insp.target]+'。</p>'+
 '<div class="prob"><div class="cap">当选概率约</div><div class="big">'+e.prob+'%</div></div>'+
 '<p style="text-align:center">未当选概率 '+(Math.round((100-e.prob)*10)/10)+'%</p>'+
 factorRows(e.factors)+
 '<div class="opts"><button class="opt gold" id="voteBtn">进入表决</button></div>',true);
$('voteBtn').addEventListener('click',function(){
 if(Math.random()*100<e.prob){
  var miracle=e.prob<25?'低概率当选，全场哗然——机会果然得握在自己手中！':'表决通过，全场掌声。';
  log('🗳️ 全会选举当选！（当选概率 '+e.prob+'%）'+miracle,'gold');
  history('全会选举当选'+LEVELS[insp.target]);
  save();
  showPosts(insp.target,e.prob,miracle);
 }else{
  S.coolUntil=S.turn+12;
  var sum=applyDelta({amb:-4,net:-3});
  log('🗳️ 全会选举未当选（当选概率 '+e.prob+'%），保留原职，次年可再次申请。','bad');
  save();render();
  showResult('选举结果','🗳️ 未当选',
   '表决票数未过半，你保留'+RANKS[S.rank]+'原职，<b>次年可再次申请</b>。会场散去时，有人拍了拍你的肩膀。',sum);
 }
});
}

var ROUTES={
ting:{tag:'省直厅局',cls:'net',desc:'人脉涨得快，离权力中心近',netMul:1.5},
city:{tag:'地市班子',cls:'hot',desc:'主政一方经验涨得快，突发事件更凶',expMul:1.5,eventMul:1.4},
univ:{tag:'高校',cls:'calm',desc:'清闲养生，健康每月恢复',healthRegen:2},
soe:{tag:'省属国企',cls:'money',desc:'年薪丰厚，但把柄风险高',moneyMonthly:2.2,babiMul:1.5},
county:{tag:'县区党政',cls:'hot',desc:'一线主政，经验成长快，压力也大',expMul:1.35,eventMul:1.3},
organ:{tag:'党委机关',cls:'net',desc:'人脉与能力成长快',netMul:1.3,capMul:1.2}
};
var CITIES=CITYDATA.map(function(c){return c.name;});
var DEPTS=['发展和改革委员会','教育厅','科学技术厅','工业和信息化厅','公安厅','民政厅','司法厅','财政厅',
'人力资源和社会保障厅','自然资源厅','生态环境厅','住房和城乡建设厅','交通运输厅','水利厅','农业农村厅',
'商务厅','文化和旅游厅','卫生健康委员会','退役军人事务厅','应急管理厅','审计厅','国有资产监督管理委员会',
'市场监督管理局','广播电视局','体育局','统计局','医疗保障局','信访局','地方金融监督管理局','林业局'];
var UNIVS=['江州大学','江州工业大学','江州理工大学','江州农业大学','江州医科大学','江州师范大学','江州财经大学','江州职业技术学院'];
var SOES=['江州能源集团','江州交通投资集团','江州城市建设投资集团','江州医药集团','江州文化旅游集团','江州水利投资集团','江州农业发展集团','江州港口集团'];
var DISTRICTS=['青溪区','白沙区','临港区','云山县','平原县','丰乐县','安澜县','长兴县'];
function deptRole(dept,level){
var suf=dept.slice(-1);
if(level==='deputy')return suf==='会'?'副主任':(suf==='局'?'副局长':'副厅长');
return suf==='会'?'主任':(suf==='局'?'局长':'厅长');
}
function genPosts(target){
var posts=[];
function add(name,route){
 var city='江州市';
 for(var ci=0;ci<CITYDATA.length;ci++){if(name.indexOf(CITYDATA[ci].name)===0){city=CITYDATA[ci].name;break;}}
 posts.push({name:name,route:route,city:city});
}
if(target<=2){
 var units=['青溪区委办公室','青溪区政府办公室','区发展和改革局','区教育局','区财政局','区人力资源和社会保障局',
  '区住房和城乡建设局','区城市管理局','区农业农村局','区文化和旅游局','区卫生健康局','区市场监督管理局',
  '团区委','区妇联','区总工会','青溪街道办事处'];
 units.forEach(function(u,i){
  add(u+(target===1?(i%2?'副科长':'副主任'):(i%2?'科长':'主任')),i%3===0?'organ':'county');
 });
 ['综合科','秘书科','组织科','宣传科','财务科','业务科','督查科','人事科'].forEach(function(k){
  add('青溪区委办公室'+k+(target===1?'副科长':'科长'),'organ');
  add('青溪区政府办公室'+k+(target===1?'副科长':'科长'),'organ');
 });
 return posts;
}
if(target<=6){
 var cityDepts=['发展和改革委员会','教育局','财政局','人力资源和社会保障局','住房和城乡建设局','交通运输局',
  '农业农村局','商务局','文化和旅游局','卫生健康委员会','应急管理局','市场监督管理局','城市管理局','信访局'];
 cityDepts.forEach(function(d){
  add('江州市'+d+(target<=3?'副局长':'局长'),'ting');
  add('临江市'+d+(target<=3?'副局长':'局长'),'ting');
 });
 DISTRICTS.forEach(function(d){
  var isQu=d.slice(-1)==='区';
  if(target<=3)add('江州市'+d+(isQu?'副区长':'副县长'),'county');
  else if(target===4)add('江州市'+d+(isQu?'区长':'县长'),'county');
  else if(target===5)add('江州市'+d+'党委常委、常务'+(isQu?'副区长':'副县长'),'county');
  else add('江州市'+d+(isQu?'区长':'县长'),'county');
 });
 DEPTS.slice(0,12).forEach(function(d){
  add('江州省'+d+(target<=4?'副处长':'处长'),'ting');
 });
 ['市委办公室','市政府办公室','市委组织部','市委宣传部','市委政法委'].forEach(function(u){
  add('江州'+u+(target<=4?'副主任':'主任'),'organ');
 });
 return posts;
}
if(target===7||target===8){
 var dep=target===7;
 DEPTS.forEach(function(d){add('江州省'+d+deptRole(d,dep?'deputy':'chief'),'ting');});
 CITIES.forEach(function(c){
  if(dep){
   ['市委常委、宣传部部长','市委常委、统战部部长','市委常委、政法委书记','市委常委、组织部部长','副市长','市委秘书长']
    .forEach(function(r){add(c+r,'city');});
  }else{
   ['市委书记','市长','市人大常委会主任','市政协主席'].forEach(function(r){add(c+r,'city');});
  }
 });
 UNIVS.forEach(function(u){
  add(u+(dep?'副校长':'校长'),'univ');
  add(u+(dep?'党委副书记':'党委书记'),'univ');
 });
 SOES.forEach(function(u){
  add(u+(dep?'副总经理':'总经理'),'soe');
  add(u+(dep?'党委副书记':'董事长'),'soe');
 });
 if(dep){
  DISTRICTS.forEach(function(d){add('江州市'+d+'党委书记','county');});
 }else{
  ['省总工会主席','团省委书记','省妇联主席','省科协主席','省文联主席','省残联理事长','省工商联主席','省社科联主席']
   .forEach(function(r){add('江州'+r,'organ');});
 }
 return posts;
}
if(target===9){
 ['工业和信息化','农业农村','交通运输','住房城乡建设','生态环境','教育','卫生健康','文化旅游','应急管理','市场监管','金融','水利']
  .forEach(function(f){add('江州省人民政府副省长（分管'+f+'）','city');});
 ['组织部部长','宣传部部长','统战部部长','政法委书记','秘书长','纪委书记'].forEach(function(r){
  add('江州省委常委、'+r,'organ');});
 add('江州省委常委、江州市委书记','city');
 add('江州省人大常委会副主任','organ');
 add('江州省政协副主席','organ');
 add('江州省高级人民法院院长','organ');
 add('江州省人民检察院检察长','organ');
 add('江州大学党委书记','univ');
 add('江州能源集团董事长','soe');
 return posts;
}
['江州省人民政府省长','江州省委书记','江州省人大常委会主任','江州省政协主席'].forEach(function(r){
 add(r,'city');});
return posts;
}
function showPosts(target,prob,note){
var posts=genPosts(target);
var sel=-1;
function draw(){
 showSheet('<div class="kicker">组织谈话 · 选岗就任</div>'+
  '<h2>🎉 晋升 '+LEVELS[target]+'，请选择岗位</h2>'+
  '<p>'+(note?esc(note)+'<br>':'')+'组织部门拿出 '+posts.length+' 个'+LEVELS[target]+'岗位供你选择。点岗位可在地图上预览任职地，确认后就任'+RANKS[target]+'。</p>'+
  (sel>=0?'<div class="preview"><div class="mapbox">'+mapSVG(posts[sel].city,false)+'</div>'+
   '<div class="cityinfo">📍 <b>'+esc(posts[sel].name)+'</b> · 所在地市：<b>'+posts[sel].city+'</b><br>'+cityBrief(posts[sel].city)+'</div>'+
   '<div class="opts"><button class="opt primary" id="confirmPost">就任此岗 →</button></div></div>':'')+
  '<div class="postlist">'+posts.map(function(p,i){
   var r=ROUTES[p.route];
   return '<button class="post'+(i===sel?' sel':'')+'" data-post="'+i+'"><span class="no">'+(i+1)+'</span>'+
    '<span><span class="pt">'+esc(p.name)+'<span class="tag '+r.cls+'">'+r.tag+'</span></span>'+
    '<div class="pd"><span class="loc">📍'+p.city+'</span> · '+r.desc+'</div></span></button>';
  }).join('')+'</div>');
 Array.prototype.forEach.call(document.querySelectorAll('[data-post]'),function(btn){
  btn.addEventListener('click',function(){
   sel=+btn.getAttribute('data-post');draw();
   var sh=$('sheet');if(sh)sh.scrollTop=0;
  });
 });
 var cf=$('confirmPost');
 if(cf)cf.addEventListener('click',function(){choosePost(posts[sel],target,prob);});
}
draw();
}
function choosePost(post,target,prob){
var oldCity=S.city||'江州市';
S.rank=target;S.monthsInRank=0;S.unit=post.name;S.city=post.city||'江州市';
if(S.city!==oldCity)log('🗺️ 组织调动：由'+oldCity+'调往'+S.city+'任职，地图上的高亮随之迁移。','gold');
S.route=ROUTES[post.route];S.routeName=ROUTES[post.route].tag;
genTeamIfNeeded();
var sum=applyDelta({amb:3,net:3,health:-2});
history('晋升'+RANKS[target]+'，就任'+post.name);
log('🎉 就任新职：'+post.name+'（'+RANKS[target]+'·'+GRADES[target]+'）','gold');
save();render();
showRedDoc('干部任免通知','江组任〔'+curYear()+'〕'+ri(10,99)+'号',
 '经组织考察、民主推荐'+(target>=7?'、全会选举':'')+'，决定：'+esc(S.name)+'同志任<b>'+esc(post.name)+'</b>（'+RANKS[target]+'·'+GRADES[target]+'）。'+
 (prob&&prob<25?'这一跃只有 '+prob+'% 的概率，你硬是闯过来了——机会得握在自己手中！':'')+
 '任职地'+esc(S.city)+'，岗位路线「'+S.routeName+'」：'+S.route.desc+'。'+(sum?'（'+sum+'）':''),
 function(){showNews(esc(S.name)+'任'+esc(post.name),'江州新闻 · 组织人事',null);});
}

function spendAct(){
if(S.acts<=0){toast('本月行动次数已用完，进入下一月再说');return false;}
S.acts--;return true;
}
function panelClose(){return '<div class="opts"><button class="opt" id="panelClose" style="text-align:center">关闭</button></div>';}
function bindClose(){var b=$('panelClose');if(b)b.addEventListener('click',hideSheet);}
function panelMoney(){
var finName=S.finance==='steady'?'稳健理财（月收益约0.32%）':(S.finance==='aggressive'?'进取投资（月波动 -2%~+3.5%）':'未运营（躺在账户里）');
var houseCost=[40,90,180][S.house];
showSheet('<div class="kicker">子系统</div><h2>💰 资金运营</h2>'+
 '<p>个人资金 <b>'+S.money+' 万元</b> · 当前模式：'+finName+'<br>房产：'+(['无房','小户型','改善房','大平层'][S.house])+' · 本月行动剩 '+S.acts+' 次</p>'+
 '<div class="opts">'+
 '<button class="opt" data-m="steady">🛡️ 稳健理财<small>每月约 +0.32%，不耗行动</small></button>'+
 '<button class="opt" data-m="aggressive">📈 进取投资<small>每月 -2%~+3.5% 浮动，不耗行动</small></button>'+
 '<button class="opt" data-m="none">💤 不运营<small>资金闲置，不耗行动</small></button>'+
 (S.house<3?'<button class="opt" data-m="house">🏠 置业升级（'+houseCost+' 万元）<small>家庭幸福↑ 人脉面子↑，耗 1 次行动</small></button>':'')+
 '<button class="opt" data-m="side10">🧑‍💼 副业投资 10 万元<small>高风险高回报，可能爆雷增把柄，耗 1 次行动</small></button>'+
 '<button class="opt" data-m="side30">🏢 副业投资 30 万元<small>赌一把大的，爆雷后果更重，耗 1 次行动</small></button>'+
 '</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-m]'),function(btn){
 btn.addEventListener('click',function(){
  var m=btn.getAttribute('data-m');
  if(m==='steady'||m==='aggressive'||m==='none'){
   S.finance=m;save();toast('资金运营模式已切换');panelMoney();render();return;
  }
  if(!spendAct())return;
  if(m==='house'){
   if(S.money<houseCost){S.acts++;toast('资金不够，还差 '+Math.round((houseCost-S.money)*10)/10+' 万元');return;}
   S.house++;var sum=applyDelta({money:-houseCost,happy:8,net:3,rS:5});
   log('🏠 置业升级，住进'+(['','小户型','改善房','大平层'][S.house])+'（'+sum+'）','good');
   hideSheet();afterChange();toast('🏠 新房入住，家庭幸福大涨');return;
  }
  var amt=m==='side10'?10:30;
  if(S.money<amt){S.acts++;toast('资金不够副业投资');return;}
  var p=S.talent==='licai'?0.62:0.45;
  if(Math.random()<p){
   var gain=Math.round(amt*(0.6+Math.random()*0.9)*10)/10;
   var s1=applyDelta({money:gain});
   log('🧑‍💼 副业投资大获成功，净赚 '+gain+' 万元（'+s1+'）','gold');
   hideSheet();afterChange();toast('🧑‍💼 副业赚了 '+gain+' 万元');
  }else{
   var loss=Math.round(amt*(0.5+Math.random()*0.5)*10)/10;
   var s2=applyDelta({money:-loss,babi:ri(4,8),happy:-4});
   log('💥 副业投资爆雷，亏了 '+loss+' 万元，还被人盯上了（'+s2+'）','bad');
   hideSheet();afterChange();toast('💥 副业爆雷，亏 '+loss+' 万元');
  }
 });
});
}
function panelLife(){
var styles=['节俭（月开支低，幸福微降）','适中（收支平衡）','讲究（月开支高，健康幸福涨）'];
showSheet('<div class="kicker">子系统</div><h2>🏠 生活起居</h2>'+
 '<p>健康 <b>'+Math.round(S.st.health)+'</b> · 家庭幸福 <b>'+Math.round(S.happy)+'</b> · 本月行动剩 '+S.acts+' 次<br>消费档次：'+styles[S.lifeStyle]+'</p>'+
 '<div class="field"><label>消费档次（不耗行动）</label><div class="chips">'+
 styles.map(function(s,i){return '<button class="chip'+(i===S.lifeStyle?' sel':'')+'" data-life="'+i+'">'+s.split('（')[0]+'</button>';}).join('')+
 '</div></div>'+
 '<div class="opts">'+
 '<button class="opt" data-l="sport">🏃 锻炼养生<small>健康↑↑，耗 1 次行动</small></button>'+
 '<button class="opt" data-l="fam">👨‍👩‍👧 陪伴家人<small>家庭幸福↑ 配偶感情↑ 子女成才↑，耗 1 次行动</small></button>'+
 '<button class="opt" data-l="check">🩺 全面体检<small>花 0.5 万元，健康↑，耗 1 次行动</small></button>'+
 '</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-life]'),function(btn){
 btn.addEventListener('click',function(){
  S.lifeStyle=+btn.getAttribute('data-life');save();panelLife();render();});
});
Array.prototype.forEach.call(document.querySelectorAll('[data-l]'),function(btn){
 btn.addEventListener('click',function(){
  if(!spendAct())return;
  var m=btn.getAttribute('data-l'),sum,msg;
  if(m==='sport'){sum=applyDelta({health:S.talent==='tiyu'?ri(9,13):ri(5,9),grit:1});msg='🏃 坚持锻炼，身体倍儿棒';}
  else if(m==='fam'){sum=applyDelta({happy:ri(4,7),rS:ri(3,5),child:ri(1,3),health:2});msg='👨‍👩‍👧 陪伴家人，岁月静好';}
  else{sum=applyDelta({money:-0.5,health:ri(3,6)});msg='🩺 体检完成，小毛病早发现早调理';}
  log(msg+'（'+sum+'）','good');hideSheet();afterChange();toast(msg);
 });
});
}
function panelFamily(){
showSheet('<div class="kicker">子系统</div><h2>👨‍👩‍👧 家族</h2>'+
 '<p>配偶感情 <b>'+Math.round(S.rel.rS)+'</b> · 子女成才 <b>'+Math.round(S.child)+'</b> · 家庭幸福 <b>'+Math.round(S.happy)+'</b><br>'+
 '家庭幸福影响健康恢复与结局评分 · 本月行动剩 '+S.acts+' 次</p>'+
 '<div class="opts">'+
 '<button class="opt" data-f="kid">🎒 子女培养投入（5 万元）<small>子女成才↑↑ 家庭幸福↑，耗 1 次行动</small></button>'+
 '<button class="opt" data-f="parent">🧓 赡养父母（2 万元）<small>忠诚↑ 家庭幸福↑，耗 1 次行动</small></button>'+
 '<button class="opt" data-f="spouse">💬 与配偶深谈<small>配偶感情↑↑ 家庭幸福↑，耗 1 次行动</small></button>'+
 '<button class="opt" data-f="gather">🍲 家族聚会（1 万元）<small>人脉↑ 家庭幸福↑，耗 1 次行动</small></button>'+
 '</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-f]'),function(btn){
 btn.addEventListener('click',function(){
  var m=btn.getAttribute('data-f');
  var cost={kid:5,parent:2,spouse:0,gather:1}[m];
  if(S.money<cost){toast('资金不够');return;}
  if(!spendAct())return;
  var sum,msg;
  if(m==='kid'){sum=applyDelta({money:-5,child:ri(5,8),happy:3});msg='🎒 给孩子报了名师辅导，进步明显';}
  else if(m==='parent'){sum=applyDelta({money:-2,loyal:3,happy:4,clean:1});msg='🧓 回老家看望父母，老人笑得合不拢嘴';}
  else if(m==='spouse'){sum=applyDelta({rS:ri(5,8),happy:ri(4,6)});msg='💬 和配偶推心置腹，感情升温';}
  else{sum=applyDelta({money:-1,net:ri(2,4),happy:4});msg='🍲 家族聚会热热闹闹，亲戚们都夸你有出息';}
  log(msg+'（'+sum+'）','good');hideSheet();afterChange();toast(msg);
 });
});
}
function panelBoard(){
showSheet('<div class="kicker">子系统</div><h2>🏆 仕途排行榜</h2>'+
 '<ol class="board" id="panelBoardList"><li class="empty">加载中…</li></ol>'+panelClose());
bindClose();
fetch('/api/scores').then(function(r){return r.json();}).then(function(d){
 var el=$('panelBoardList');if(!el)return;
 var list=d.scores||[];
 if(!list.length){el.innerHTML='<li class="empty">还没有人上榜，来当第一个 🏛️</li>';return;}
 var medals=['🥇','🥈','🥉'];
 el.innerHTML=list.map(function(s,i){
  return '<li><span>'+(medals[i]||(i+1)+'.')+' '+esc(s.name)+'</span><b>'+s.score+' 分</b></li>';
 }).join('');
}).catch(function(){
 var el=$('panelBoardList');if(el)el.innerHTML='<li class="empty">排行榜暂时连不上</li>';
});
}

function checkFatal(){
if(!S||S.over)return true;
if(S.babi>=95&&S.st.clean<=40){endGame('fall','把柄累积到了临界点且廉洁底线早已失守，纪委立案调查，证据链完整，你被双开并移送司法。');return true;}
if(S.st.health<=0){endGame('sick','长期透支身体，你倒在了工作岗位上，不得不病退离岗。');return true;}
if(S.age>=60){endGame('retire');return true;}
return false;
}
function finalScore(){
var s=S.rank*1500+Math.round(avgAttr()*18)
 +Math.round(Math.max(0,S.money)*3)+Math.round(S.child*6)+Math.round(S.happy*4)
 +(S.degree||0)*100-Math.round(S.babi*8*(100-S.st.clean)/100);
return Math.max(0,s);
}
function endingOf(cause){
if(cause==='fall'&&S.st.clean>=85)cause='retire';
if(cause==='fall')return{i:'⛓️',t:'落马被查',d:'从意气风发到阶下囚，只隔着一次次「下不为例」。廉洁底线一旦失守，把柄就会变成催命符。'};
if(cause==='sick')return{i:'🏥',t:'病退离岗',d:'身体是革命的本钱，你却把本钱花光了。组织安排你病退，仕途提前画上句号。'};
if(cause==='resign'){
 if(S.money>=80||S.net>=70)return{i:'💼',t:'辞职下海 · 商海弄潮',d:'你脱下制服投身商海，凭借多年积累的人脉与眼光，生意做得风生水起。'};
 return{i:'🧳',t:'辞职下海 · 从头再来',d:'你离开体制去闯荡，前景未卜，但至少活得自在。'};
}
if(S.rank>=10)return{i:'👑',t:'主政一方 · 省长',d:'从科员到省长，你走完了绝大多数人想都不敢想的路。主政江州的岁月里，百姓记住了你的名字。'};
if(S.rank>=8&&S.st.clean>=75)return{i:'🪷',t:'清廉公仆 · 一方青天',d:'位高而不忘本，两袖清风。退休那天，群众自发送你到车站。'};
if(S.rank>=7)return{i:'🏛️',t:'封疆大吏 · 功成身退',d:'你主政一方多年，经验丰富、魄力过人，平安落地，晚年含饴弄孙。'};
if(S.rank>=5&&S.st.loyal>=75)return{i:'❤️',t:'百姓口碑 · 县太爷',d:'官不大，口碑却响当当。你修的路、办的事，老百姓都记在心里。'};
if(S.rank>=4)return{i:'📈',t:'仕途稳健 · 中层骨干',d:'没有大起大落，你是单位里不可或缺的中坚力量，平安退休。'};
if(S.st.clean>=85)return{i:'🍵',t:'清流一生 · 问心无愧',d:'官没当大，但一辈子干干净净。退休金不高，觉睡得香。'};
if(S.money>=100)return{i:'💰',t:'闷声发财 · 富足晚年',d:'仕途平平，资金运营有道。退休后你环游世界，朋友圈全是风景。'};
if(S.rank<=1)return{i:'🛋️',t:'躺平科员 · 岁月静好',d:'一辈子科员，准时下班，陪家人、养花草。谁说这不是一种幸福？'};
return{i:'🌅',t:'功成身退 · 平安是福',d:'几十年体制生涯，平平安安就是最大的福气。'};
}
function doRevive191(){
if(!S||!S.over)return false;
S.over=false;S.cause=null;S.acts=2;
if(S._finalAch)S._finalAch=false;
if(S.st&&S.st.health<=0)S.st.health=35;
if(S.babi>=95&&S.st&&S.st.clean<=40)S.babi=85;
if(S.age>=60)S.age=59;
history('仕途恢复：组织挽留，继续履职');
log('↩️ 仕途已恢复，回到结束前的状态，继续履职。','gold');
hideSheet();save();render();
toast('仕途已恢复，本月行动 2 次');
return true;
}
function confirmRevive191(){
if(!S||!S.over){toast('仕途进行中，无需恢复');return;}
showSheet('<div class="kicker">恢复仕途</div><h2>恢复到结束前的状态？</h2>'+
 '<p>当前进度：第 '+S.turn+' 回合 · '+RANKS[S.rank]+'（'+GRADES[S.rank]+'）· '+esc(S.unit||'')+'。恢复后仕途继续，职务、属性、资金、人脉、项目等全部保留，本月行动恢复为 2 次，并自动同步云端。</p>'+
 '<div class="opts"><button class="opt" id="reviveCancel" style="text-align:center">取消，先不恢复</button>'+
 '<button class="opt primary" id="reviveGo">确认恢复仕途</button></div>');
$('reviveCancel').addEventListener('click',hideSheet);
$('reviveGo').addEventListener('click',function(){doRevive191();});
}
function saveInfo192(st){
 if(!st)return '无存档';
 var rk=(typeof st.rank==='number'&&RANKS[st.rank])?RANKS[st.rank]:'未知职级';
 var gd=(typeof st.rank==='number'&&GRADES[st.rank])?GRADES[st.rank]:'';
 return '第 '+(st.turn||'?')+' 回合 · '+(st.name||'')+' · '+rk+(gd?'（'+gd+'）':'')+' · '+(st.unit||'')+' · '+(st.over?'已结束':'进行中');
}
function panelRevive192(){
 if(!S){toast('先开始仕途，再使用恢复');return;}
 var a=authInfo();
 var html='<div class="kicker">恢复仕途</div><h2>存档恢复中心</h2>';
 if(S.over){
  html+='<p style="color:#c0161d;font-weight:800">当前仕途已结束。点下面按钮即可恢复到结束前的状态，职务、属性、资金、人脉、项目全部保留。</p>';
 }else{
  html+='<p>当前仕途进行中，无需恢复；若误结束/存档不对，点此查看恢复选项。</p>';
 }
 html+='<div class="delta"><b>本地存档自查</b><br>'+esc(saveInfo192(S))+'</div>';
 html+='<div class="delta" id="rvPrevInfo192"><b>上一版云存档</b><br>'+(a&&a.user?'正在查询云端备份…':'未登录账号，登录后可查看并恢复云端备份。')+'</div>';
 html+='<div class="opts">';
 if(S.over)html+='<button class="opt primary" id="rvNow192">立即恢复仕途</button>';
 html+='<button class="opt primary" id="rvScan193">扫描本地全部存档（找回旧档）</button>'+
  '<button class="opt" id="rvPrev192">恢复上一版云存档</button>'+
  '<button class="opt" id="rvPull192">从云端重新拉取存档</button>'+
  '<button class="opt" id="rvClose192" style="text-align:center">关闭</button></div>';
 showSheet(html);
 var rn=$('rvNow192');if(rn)rn.addEventListener('click',function(){confirmRevive191();});
 $('rvScan193').addEventListener('click',function(){panelScan193();});
 $('rvClose192').addEventListener('click',hideSheet);
 $('rvPull192').addEventListener('click',function(){
  var a2=authInfo();
  if(!a2||!a2.token){toast('请先在「我的-账号登录」登录，再拉取云端存档');return;}
  afterLoginChoice();
 });
 $('rvPrev192').addEventListener('click',function(){
  var a2=authInfo();
  if(!a2||!a2.token){toast('请先在「我的-账号登录」登录，再恢复云端备份');return;}
  apiFetch('/api/save/prev').then(function(r){
   var prev=r.data&&r.data.prevSave;
   if(!prev){toast('暂无上一版云存档备份');return;}
   var at=r.data.prevSaveAt?new Date(r.data.prevSaveAt).toLocaleString('zh-CN'):'未知时间';
   showSheet('<div class="kicker">云存档备份</div><h2>恢复上一版云存档？</h2>'+
    '<p>上一版备份：'+esc(saveInfo192(prev))+'（备份于 '+esc(at)+'）。恢复后当前云端进度会变成新的备份，可再恢复回来；本机进度将被上一版覆盖。</p>'+
    '<div class="opts"><button class="opt" id="rvPrevCancel192" style="text-align:center">取消</button>'+
    '<button class="opt primary" id="rvPrevGo192">确认恢复上一版</button></div>');
   $('rvPrevCancel192').addEventListener('click',hideSheet);
   $('rvPrevGo192').addEventListener('click',function(){
    apiFetch('/api/save/restore-prev',{method:'POST',body:'{}'}).then(function(r2){
     if(r2.data&&r2.data.ok&&r2.data.save){applyCloudSave(r2.data.save);toast('已恢复上一版云存档');}
     else toast((r2.data&&r2.data.error)||'恢复失败');
    }).catch(function(){toast('网络异常，稍后再试');});
   });
  }).catch(function(){toast('网络异常，稍后再试');});
 });
 if(a&&a.user){
  apiFetch('/api/save/prev').then(function(r){
   var el=$('rvPrevInfo192');if(!el)return;
   var prev=r.data&&r.data.prevSave;
   if(!prev){el.innerHTML='<b>上一版云存档</b><br>暂无备份（云存档每次覆盖前会自动留上一版）。';return;}
   var at=r.data.prevSaveAt?new Date(r.data.prevSaveAt).toLocaleString('zh-CN'):'未知时间';
   el.innerHTML='<b>上一版云存档</b><br>'+esc(saveInfo192(prev))+'<br>备份时间：'+esc(at);
  }).catch(function(){
   var el=$('rvPrevInfo192');if(el)el.innerHTML='<b>上一版云存档</b><br>查询失败，稍后再试。';
  });
 }
}
try{var _rvb=$('reviveBtn');if(_rvb)_rvb.addEventListener('click',function(){panelRevive192();});}catch(e){}
try{var _rvBanner=$('reviveBanner');if(_rvBanner)_rvBanner.addEventListener('click',function(){confirmRevive191();});}catch(e){}
window.__v191={version:'v20',confirmRevive:confirmRevive191,doRevive:doRevive191};
window.__v192={version:'v20',panelRevive:panelRevive192,saveInfo:saveInfo192};
function endGame(cause,extra){
if(S.over)return;
S.over=true;S.cause=cause;
var e=endingOf(cause);
history('结局：'+e.t);
log('🏁 仕途落幕：'+e.t,'gold');
save();render();
var fs=finalScore();
var tl=S.history.map(function(h){return '<div><b>'+h.y+'年</b> · '+esc(h.m)+'</div>';}).join('');
showSheet('<div class="kicker">仕途结局</div>'+
 '<h2>'+e.i+' '+e.t+'</h2><p>'+(extra?esc(extra)+'<br>':'')+e.d+'</p>'+
 '<div class="finalscore">'+fs+' 分</div>'+
 '<p style="text-align:center">最终职务：'+RANKS[S.rank]+'（'+GRADES[S.rank]+'）· '+S.age+' 岁 · 个人资金 '+S.money+' 万 · 子女成才 '+Math.round(S.child)+' · 家庭幸福 '+Math.round(S.happy)+'</p>'+
 '<div class="delta"><b>仕途回顾</b><div class="timeline">'+tl+'</div></div>'+
 '<div class="field"><label>留名排行榜</label><input id="rankName" maxlength="12" value="'+esc(S.name)+'"></div>'+
 '<div class="opts"><button class="opt primary" id="reviveEndBtn">误触了？恢复仕途继续玩</button>'+
 '<button class="opt" id="submitScore">上榜并再来一局</button>'+
 '<button class="opt" id="againBtn" style="text-align:center">直接再来一局</button></div>');
$('reviveEndBtn').addEventListener('click',function(){confirmRevive191();});
$('againBtn').addEventListener('click',function(){hideSheet();showStart();});
$('submitScore').addEventListener('click',function(){
 var name=$('rankName').value.trim()||S.name;
 fetch('/api/score',{method:'POST',headers:authHeaders(),
  body:JSON.stringify({name:name,score:fs})})
  .then(function(r){return r.json();})
  .then(function(){toast('已上榜！');})
  .catch(function(){})
  .then(function(){hideSheet();showStart();});
});
}
var selOrigin=0,selEntry=0,selTalent=0,talentChoices=[];
function showStart(){
talentChoices=[];
var idx=TALENTS.map(function(_,i){return i;});
for(var i=0;i<3;i++){talentChoices.push(idx.splice(Math.floor(Math.random()*idx.length),1)[0]);}
selTalent=0;
showSheet('<div class="kicker">新的人生</div><h2>🏛️ 青云之路</h2>'+
 '<p>江州省，2026 年。从科员起步，每月一回合、每回合两次行动。能力、执行力、经验、魄力、廉洁、忠诚、野心互相牵制；满足条件触发<b>组织考察</b>，概率判定晋升，通过后从上百个岗位里选岗就任。把柄攒多了，巡视组会找上门——你能走到哪一步？</p>'+
 '<div class="field"><label>你的姓名</label><input id="inName" maxlength="8" placeholder="如：李青云"></div>'+
 '<div class="field"><label>家庭出身</label><div class="chips" id="originChips">'+
  ORIGINS.map(function(o,i){return '<button class="chip'+(i===selOrigin?' sel':'')+'" data-o="'+i+'">'+o.n+'</button>';}).join('')+
 '</div><p id="originDesc" style="font-size:12.5px;color:#6B7686">'+ORIGINS[selOrigin].d+'</p></div>'+
 '<div class="field"><label>入职方式</label><div class="chips" id="entryChips">'+
  ENTRIES.map(function(o,i){return '<button class="chip'+(i===selEntry?' sel':'')+'" data-e="'+i+'">'+o.n+'</button>';}).join('')+
 '</div><p id="entryDesc" style="font-size:12.5px;color:#6B7686">'+ENTRIES[selEntry].d+'</p></div>'+
 '<div class="field"><label>选择天赋（三选一）</label><div id="talentBox">'+
  talentChoices.map(function(ti,i){var t=TALENTS[ti];
   return '<button class="talent'+(i===selTalent?' sel':'')+'" data-t="'+i+'"><div class="tt">'+t.n+'</div><div class="td">'+t.d+'</div></button>';}).join('')+
 '</div></div>'+
 '<div class="opts"><button class="opt primary" id="startBtn">踏入仕途 →</button></div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-o]'),function(b){
 b.addEventListener('click',function(){selOrigin=+b.getAttribute('data-o');
  Array.prototype.forEach.call(document.querySelectorAll('[data-o]'),function(x){x.classList.toggle('sel',x===b);});
  $('originDesc').textContent=ORIGINS[selOrigin].d;});});
Array.prototype.forEach.call(document.querySelectorAll('[data-e]'),function(b){
 b.addEventListener('click',function(){selEntry=+b.getAttribute('data-e');
  Array.prototype.forEach.call(document.querySelectorAll('[data-e]'),function(x){x.classList.toggle('sel',x===b);});
  $('entryDesc').textContent=ENTRIES[selEntry].d;});});
Array.prototype.forEach.call(document.querySelectorAll('[data-t]'),function(b){
 b.addEventListener('click',function(){selTalent=+b.getAttribute('data-t');
  Array.prototype.forEach.call(document.querySelectorAll('[data-t]'),function(x){x.classList.toggle('sel',x===b);});});});
$('startBtn').addEventListener('click',startGame);
}
function startGame(){
var name=($('inName').value||'').trim()||'李青云';
var origin=ORIGINS[selOrigin],entry=ENTRIES[selEntry],talent=TALENTS[talentChoices[selTalent]];
S={name:name,originName:origin.n,entryName:entry.n,talent:talent.id,talentName:talent.n.replace(/^[^ ]+ /,''),
 age:entry.age,turn:1,acts:2,rank:0,monthsInRank:0,
 unit:'江州省江州市青溪区委办公室',city:'江州市',flags:{},route:ROUTES.organ,routeName:'党委机关',
 st:{cap:45,exe:42,exp:30,grit:40,clean:80,loyal:55,amb:45,health:85},
 net:35,money:origin.money+(entry.money||0),babi:0,child:10,happy:65,degree:0,
 finance:'none',lifeStyle:1,house:0,coolUntil:0,deferUntil:0,
 rel:{rL:50,rO:45,rR:40,rS:70,rM:55,rJ:50},
 fatigue:{},usedEv:{},fp:[],skelLast:{},memory:[],log:[],history:[],over:false,cause:null,
 faction:null,secretary:null,secCands:null,team:null,unity:60,visits:{},wxBadge:2,lastPay:null,docs:[]};
ensureV4();
applyDelta(origin.delta);applyDelta(entry.delta);
if(talent.id==='beijing')S.net=clamp(S.net+6,0,100);
history('以'+entry.n+'方式入职江州省，成为一名科员');
log('🎉 '+name+' 通过'+entry.n+'进入体制，成为江州市青溪区委办公室一名科员。天赋：'+talent.n,'gold');
hideSheet();save();render();
toast('仕途开始！每月可行动 2 次');
}
$('nextBtn').addEventListener('click',nextTurn);
Array.prototype.forEach.call(document.querySelectorAll('[data-panel]'),function(btn){
btn.addEventListener('click',function(){
 var p=btn.getAttribute('data-panel');
 if(p==='account'){panelAccount();return;}
 if(busy||!S)return;
 if(p==='daily10')panelDaily10();
 else if(p==='moments10')panelMoments10();
 else if(p==='friend10')panelFriend10();
 else if(p==='mentor11')panelMentor11();
 else if(p==='auction11')panelAuction11();
 else if(p==='beijing11')panelBeijing11();
 else if(p==='exchange11')panelExchange11();
 else if(p==='titles11')panelTitles11();
 else if(p==='annual11')panelAnnual11();
 else if(p==='walk14')panelWalk14();
 else if(p==='bus14')panelBus14();
 else if(p==='meet14')panelMeet14();
 else if(p==='board')panelBoard();
 if(p==='board')panelBoard();
 else if(p==='map')panelMap();
 else if(p==='wechat')panelWechat();
 else if(p==='oa')panelOA();
 else if(p==='news')panelNews();
 else if(p==='bank')panelBank();
 else if(p==='faction')panelFaction();
 else if(p==='team')panelTeam();
 else if(p==='visit')panelVisit();
 else if(p==='projects')panelProjects();
 else if(p==='budget')panelBudget();
 else if(p==='policies')panelPolicies();
 else if(p==='committee')panelCommittee();
 else if(p==='opinion')panelOpinion();
 else if(p==='patrol')panelPatrol();
 else if(p==='achieve')panelAchieve();
 else if(p==='season')panelSeason();
 else if(p==='banquet')panelBanquet();
 else if(p==='rescue')panelRescue();
 else if(p==='live')panelLive();
 else if(p==='undercover')panelUndercover();
 else if(p==='report')panelReport();
 else if(p==='talk9')panelTalk9();
 else if(p==='econ9')panelEcon9();
 else if(p==='city9')panelCity9();
 else if(p==='talent9')panelTalent9();
 else if(p==='health9')panelHealth9();
 else if(p==='speech9')panelSpeech9();
 else if(p==='aid9')panelAid9();
 else if(p==='partner9')panelPartner9();
 else if(p==='bio9')panelBio9();
 else if(p==='idle9')panelIdle9();
 else if(S.over)toast('仕途已落幕');
 else if(p==='money')panelMoney();
 else if(p==='life')panelLife();
 else if(p==='family')panelFamily();
});
});
$('restartBtn').addEventListener('click',function(){
if(busy)return;
showSheet('<div class="kicker">防误触确认</div><h2>重新开始？</h2><p>当前仕途进度将被清除，从科员重新来过。此操作不可恢复（云端会保留上一版备份）。请在下方输入「重开」两个字再继续。</p>'+
 '<p style="margin-top:10px"><input id="cfRestartInput" placeholder="输入：重开" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px"></p>'+
 '<div class="opts"><button class="opt primary" id="cfCancel">继续当前仕途</button>'+
 '<button class="opt" id="cfRestartStep" disabled style="opacity:.5;text-align:center">下一步</button></div>');
var ri191=$('cfRestartInput'),rs191=$('cfRestartStep');
ri191.addEventListener('input',function(){var ok=ri191.value.trim()==='重开';rs191.disabled=!ok;rs191.style.opacity=ok?'1':'.5';});
$('cfCancel').addEventListener('click',hideSheet);
rs191.addEventListener('click',function(){
 if(ri191.value.trim()!=='重开')return;
 showSheet('<div class="kicker">最后确认</div><h2>真的清除当前仕途？</h2><p>第 '+(S?S.turn:'?')+' 回合的进度将被清除。想好了再点右边的按钮。</p>'+
  '<div class="opts"><button class="opt" id="cfRestartBack" style="text-align:center">不重开了，返回</button>'+
  '<button class="opt primary" id="cfRestart">确认清除并重开</button></div>');
 $('cfRestartBack').addEventListener('click',hideSheet);
 $('cfRestart').addEventListener('click',function(){try{backupCurrent193('重新开始前自动备份');var _b193=bestLocal193(true);if(_b193&&(!S||_b193.state.name!==S.name||_b193.state.turn!==S.turn))backupState193(_b193.state,'重新开始前旧档备份');}catch(e){}localStorage.removeItem('qingyun-save-v9');localStorage.removeItem('qingyun-save-v8');localStorage.removeItem('qingyun-save-v7');localStorage.removeItem('qingyun-save-v6');localStorage.removeItem('qingyun-save-v5');showStart();});
});
});
$('resignBtn').addEventListener('click',function(){
if(busy||!S||S.over)return;
showSheet('<div class="kicker">人生抉择 · 防误触</div><h2>辞职下海？</h2><p>离开体制，仕途就此结束。个人资金和人脉越厚，下海越有底气。请在下方输入「辞职」两个字再继续。</p>'+
 '<p style="margin-top:10px"><input id="cfResignInput" placeholder="输入：辞职" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px"></p>'+
 '<div class="opts"><button class="opt primary" id="cfStay">再想想，继续干</button>'+
 '<button class="opt" id="cfResignStep" disabled style="opacity:.5;text-align:center">下一步</button></div>');
var gi191=$('cfResignInput'),gs191=$('cfResignStep');
gi191.addEventListener('input',function(){var ok=gi191.value.trim()==='辞职';gs191.disabled=!ok;gs191.style.opacity=ok?'1':'.5';});
$('cfStay').addEventListener('click',hideSheet);
gs191.addEventListener('click',function(){
 if(gi191.value.trim()!=='辞职')return;
 showSheet('<div class="kicker">最后确认</div><h2>真的递交辞呈？</h2><p>递交后仕途结束（之后可在「我的」里恢复仕途）。想好了再点右边的按钮。</p>'+
  '<div class="opts"><button class="opt" id="cfResignBack" style="text-align:center">不辞了，返回</button>'+
  '<button class="opt primary" id="cfResign">下定决心，递交辞呈</button></div>');
 $('cfResignBack').addEventListener('click',hideSheet);
 $('cfResign').addEventListener('click',function(){hideSheet();endGame('resign');});
});
});

// ===== v4: 数值一致性 / UI仿真 / 派系 / 班子秘书 / 3D地图寻访 =====
function ensureV4(){
if(!S)return;
if(!S.faction)S.faction={mine:null,
 favor:{sec:50,gov:50,local:50,air:50},
 power:{sec:ri(52,68),gov:ri(48,64),local:ri(45,60),air:ri(40,58)}};
if(S.secretary===undefined)S.secretary=null;
if(S.secCands===undefined)S.secCands=null;
if(S.team===undefined)S.team=null;
if(S.unity==null)S.unity=60;
if(!S.visits)S.visits={};
if(S.wxBadge==null)S.wxBadge=0;
if(!S.docs)S.docs=[];
if(typeof ensureV5==='function')ensureV5();
}
function riskLevel(){
var b=S.babi,c=S.st.clean;
if(c>=85&&b<70)return{cls:'low',label:'低',hint:'廉洁过硬，巡视无忧'};
if(b>=70&&c<=55)return{cls:'max',label:'极高',hint:'把柄缠身，落马风险大'};
if(b>=50&&c<70)return{cls:'high',label:'高',hint:'隐患不小，尽快整改'};
if(b>=28||c<55)return{cls:'mid',label:'中',hint:'注意交往边界'};
return{cls:'low',label:'低',hint:'守住底线'};
}
function disciplineProb(extra){
extra=extra||0;
var b=S.babi,c=S.st.clean;
var protect=(S.net-50)*0.08+(S.rel.rJ-50)*0.12+(S.rel.rM-50)*0.06;
if(S.secretary)protect+=(S.secretary.loyal-50)*0.08;
var fall=0;
if(c<85&&b>=70&&c<=55){
 fall=(b-45)*0.95+(60-c)*0.75-protect+extra;
 fall=clamp(fall,2,88);
}
var warn=0;
if(c<85&&b>=35)warn=clamp((b-25)*0.8+(70-c)*0.4-protect+extra*0.5,0,80);
if(c>=85)warn=Math.min(warn,12);
return {fall:Math.round(fall*10)/10,warn:Math.round(warn*10)/10,protect:Math.round(protect*10)/10};
}
function showDiscipline(title,desc,extra){
var dp=disciplineProb(extra);
var factors=[
 ['把柄累积程度（'+(S.babi>=70?'严重':(S.babi>=40?'较多':'轻微'))+'）',S.babi>=70?24:(S.babi>=40?10:2)],
 ['廉洁度 '+Math.round(S.st.clean),S.st.clean>=85?-40:Math.round((60-S.st.clean)*0.5)],
 ['人脉与保护伞',-dp.protect],
 ['纪委印象 '+Math.round(S.rel.rJ),Math.round((50-S.rel.rJ)*0.15)]
];
if(extra)factors.push(['现场被抓现行加成',extra]);
showSheet('<div class="kicker">纪委监委 · 核查</div>'+whoRow('discipline')+
 '<h2>⚖️ '+esc(title)+'</h2><p>'+esc(desc)+'</p>'+
 '<div class="prob"><div class="cap">落马（立案留置）概率约</div><div class="big">'+dp.fall+'%</div></div>'+
 '<p style="text-align:center">警告/处分概率约 '+dp.warn+'% · '+(S.st.clean>=85?'你廉洁度过硬，组织以谈话提醒为主，绝不冤枉清官。':'廉洁与把柄共同决定结果，账算得明明白白。')+'</p>'+
 factorRows(factors)+
 '<div class="opts"><button class="opt gold" id="discGo">配合核查，如实说明</button></div>',true);
$('discGo').addEventListener('click',function(){
 var roll=Math.random()*100;
 if(roll<dp.fall){
  endGame('fall','核查坐实了违纪违法事实：把柄缠身、廉洁失守，你被立案审查调查，双开并移送司法。');
  return;
 }
 if(roll<dp.fall+dp.warn){
  var demote=S.rank>0&&S.babi>=60&&S.st.clean<60&&Math.random()<0.45;
  if(demote){
   S.rank--;S.monthsInRank=0;S.babi=clamp(S.babi-25,0,100);
   var s1=applyDelta({amb:-6,net:-6,rO:-5});
   log('⚠️ 核查后给予党内警告、降职处理，降为'+RANKS[S.rank]+'。','bad');
   history('受处分降职为'+RANKS[S.rank]);
   save();render();
   showRedDoc('处分决定','江纪处〔'+curYear()+'〕'+ri(10,99)+'号',
    '经核查，'+esc(S.name)+'同志存在违纪问题，决定给予党内警告处分，降为'+RANKS[S.rank]+'。希望汲取教训，知耻后勇。'+(s1?'（'+s1+'）':''));
  }else{
   S.babi=clamp(S.babi-15,0,100);
   var s2=applyDelta({clean:3,rJ:3,amb:-3});
   log('⚠️ 核查后给予诫勉谈话、警告处理，隐患部分消除。','bad');
   save();render();
   showResult('核查结果','⚠️ 诫勉谈话',
    '问题属实但情节较轻，组织给予诫勉谈话。把柄隐患部分消除，再犯就不是谈话了。',s2);
  }
  return;
 }
 var s3=applyDelta({clean:2,rJ:5,loyal:2});
 S.babi=clamp(S.babi-8,0,100);
 log('✅ 核查结束：未发现违纪违法问题，组织为你澄清正名。','good');
 save();render();
 showResult('核查结果','✅ 澄清正名',
  '核查组查遍了账目和交往记录，你的廉洁经得起检验。组织在一定范围内为你澄清正名——清官不怕查。',s3);
});
}

// ---------- 派系 ----------
var FACTIONS={
sec:{n:'书记派',leader:'省委书记 江文澜',color:'#a81e24',desc:'一把手嫡系，晋升话语权最重'},
gov:{n:'省长派',leader:'省长 沈江河',color:'#1d3a5f',desc:'政府口实权派，项目资金说了算'},
local:{n:'本地派',leader:'本土干部群体',color:'#2e8b6e',desc:'江州土生土长，基层根基深'},
air:{n:'空降派',leader:'部委下派干部',color:'#7a5fb0',desc:'自带上级资源，上升通道快'}
};
function factionPromoBonus(){
ensureV4();
var f=S.faction;
if(!f.mine)return -2;
var pw=f.power[f.mine],fv=f.favor[f.mine];
var b=(pw-55)*0.22+(fv-50)*0.14;
return Math.round(clamp(b,-9,11)*10)/10;
}
function factionMonthly(){
ensureV4();
if(S.turn%60!==0)return;
var f=S.faction,oldMine=f.mine,oldPower=oldMine?f.power[oldMine]:0;
for(var k in f.power)f.power[k]=clamp(f.power[k]+ri(-16,16),22,88);
log('♟️ 省委换届，派系势力重新洗牌：'+Object.keys(FACTIONS).map(function(k){
 return FACTIONS[k].n+' '+Math.round(f.power[k]);}).join(' · '),'gold');
history('省委换届，派系洗牌');
if(oldMine){
 if(f.power[oldMine]>=70){
  var s1=applyDelta({amb:5,net:6,rO:4});
  log('🚀 你所在的'+FACTIONS[oldMine].n+'大获全胜，你被列入重点培养名单。'+(s1?'（'+s1+'）':''),'gold');
 }else if(f.power[oldMine]<35&&oldPower>=45){
  var s2=applyDelta({amb:-6,net:-7,rO:-5});
  S.coolUntil=Math.max(S.coolUntil,S.turn+12);
  log('🧊 你所在的'+FACTIONS[oldMine].n+'失势，你被边缘化，重要工作开始绕开你。'+(s2?'（'+s2+'）':''),'bad');
 }
}
}
function panelFaction(){
ensureV4();
var f=S.faction;
var rows=Object.keys(FACTIONS).map(function(k){
 var fc=FACTIONS[k];
 return '<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:14px">'+
  '<b style="color:'+fc.color+'">♟️ '+fc.n+(f.mine===k?'（你的阵营）':'')+'</b>'+
  '<span>势力 '+Math.round(f.power[k])+' · 好感 '+Math.round(f.favor[k])+'</span></div>'+
  '<div class="facbar"><div class="facfill" style="width:'+clamp(f.power[k],0,100)+'%;background:'+fc.color+'"></div></div>'+
  '<div style="font-size:12px;color:#6B7686">'+fc.leader+' · '+fc.desc+'</div>'+
  '<div class="opts" style="margin-top:7px"><button class="opt" data-fac="'+k+'" style="padding:10px 14px;font-size:13.5px">'+
  (f.mine===k?'向本派系表态靠拢':'靠拢'+fc.n)+'<small>耗 1 次行动：本派好感↑，其他派系好感微降</small></button></div></div>';
}).join('');
showSheet('<div class="kicker">官场生态</div><h2>♟️ 派系站队</h2>'+
 '<p>当前阵营：<b>'+(f.mine?FACTIONS[f.mine].n:'中立（晋升概率 -2%，但换届不遭清洗）')+'</b> · 站队对晋升的影响：<b>'+(factionPromoBonus()>=0?'+':'')+factionPromoBonus()+'%</b><br>'+
 '每 5 年换届洗牌，站对队火箭提拔，站错队边缘化。本月行动剩 '+S.acts+' 次。</p>'+rows+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-fac]'),function(btn){
 btn.addEventListener('click',function(){
  if(S.over){toast('仕途已落幕');return;}
  if(!spendAct())return;
  var k=btn.getAttribute('data-fac');
  var switched=f.mine&&f.mine!==k;
  f.mine=k;
  for(var kk in f.favor)f.favor[kk]=clamp(f.favor[kk]+(kk===k?9:-3),0,100);
  var sum=applyDelta({amb:2,loyal:1});
  log('♟️ '+(switched?'改换门庭，':'')+'向'+FACTIONS[k].n+'表态靠拢，'+FACTIONS[k].leader+'对你印象加深。'+(sum?'（'+sum+'）':''),'gold');
  hideSheet();afterChange();toast('♟️ 已靠拢'+FACTIONS[k].n);
 });
});
}

// ---------- 秘书与班子 ----------
var SECNAMES=['陈晓峰','刘思远','王梓涵','张明轩','李佳怡','赵子昂','周雨桐','吴俊杰'];
function genSecCands(){
var pool=SECNAMES.slice(),out=[];
for(var i=0;i<3;i++){
 var nm=pool.splice(Math.floor(Math.random()*pool.length),1)[0];
 out.push({name:nm,cap:ri(45,92),loyal:ri(35,95),bg:pick(['名校硕士','基层遴选','部队转业','本地世家','选调生','文字功底强']),
  color:pick(['#1d3a5f','#2e8b6e','#7a4a21','#b0526b','#333f4e'])});
}
return out;
}
function avatarName(name,color,size){
return '<span class="avwrap" style="width:'+size+'px;height:'+size+'px;background:'+color+
 ';font-size:'+Math.round(size*0.42)+'px">'+esc(name.charAt(0))+'</span>';
}
function secretaryMonthly(){
if(!S.secretary||S.over)return;
var sec=S.secretary;
if(sec.loyal<40&&Math.random()<0.16){
 var s=applyDelta({babi:ri(3,6),money:ri(1,3)});
 log('🤐 秘书'+sec.name+'打着你的旗号收了企业的好处，风声传到了你耳朵里。'+(s?'（'+s+'）':''),'bad');
}else if(sec.loyal>=75&&Math.random()<0.2){
 S.babi=clamp(S.babi-3,0,100);
 log('🛡️ 秘书'+sec.name+'提前提醒你注意交往边界，替你挡掉了一次不当请托。','good');
}else if(sec.cap>=75&&Math.random()<0.18){
 var s2=applyDelta({cap:1,exe:1});
 log('📑 秘书'+sec.name+'把材料和日程打理得井井有条，你省了不少心。'+(s2?'（'+s2+'）':''),'good');
}
}
function genTeamIfNeeded(){
if(S.rank<6||S.team)return;
var roles=['常务副手','分管经济副手','分管民生副手','纪检组长','组织部长'];
S.team=roles.map(function(r){
 return {name:rndName(),role:r,cap:ri(45,90),loyal:ri(35,92),
  color:pick(['#1d3a5f','#2e8b6e','#7a4a21','#b0526b','#333f4e','#a81e24'])};
});
S.unity=clamp(45+Math.round(S.team.reduce(function(a,m){return a+m.loyal;},0)/S.team.length*0.5),0,100);
log('👥 你主政一方，班子成员配备到位，团结度 '+S.unity+'。','gold');
}
function panelTeam(){
ensureV4();genTeamIfNeeded();
var html='<div class="kicker">身边人</div><h2>👥 班子与秘书</h2>';
if(S.rank<3){
 html+='<p>你目前是'+RANKS[S.rank]+'，还不够格配秘书（晋升副处级后可配）。先把本职工作干好。</p>';
}else if(!S.secretary){
 if(!S.secCands)S.secCands=genSecCands();
 html+='<p>组织部门推荐了 3 名秘书候选人，能力、忠诚、背景各不相同。秘书影响行动效率、挡事概率，忠诚太低可能背着你收钱埋雷。</p>'+
  S.secCands.map(function(c,i){
   return '<div class="relcard" style="margin-bottom:9px">'+avatarName(c.name,c.color,46)+
    '<div style="flex:1"><div class="rn">'+c.name+' · '+c.bg+'</div>'+
    '<div class="rt">能力 '+c.cap+' · 忠诚 '+c.loyal+'</div></div>'+
    '<button class="chip" data-sec="'+i+'">选他</button></div>';
  }).join('');
}else{
 var sec=S.secretary;
 html+='<div class="relcard">'+avatarName(sec.name,sec.color,52)+
  '<div><div class="rn">'+sec.name+' · 你的秘书</div><div class="rt">'+sec.bg+' · 能力 '+sec.cap+' · 忠诚 '+sec.loyal+'</div>'+
  '<div class="rt">行动效率 +'+Math.round(sec.cap/6)+'%'+(sec.loyal>=70?' · 能替你挡事':'')+(sec.loyal<40?' · ⚠️ 忠诚堪忧':'')+'</div></div></div>'+
  '<div class="opts"><button class="opt" id="secTalk">与秘书谈心<small>耗 1 次行动：忠诚↑</small></button>'+
  '<button class="opt" id="secChange">更换秘书<small>耗 1 次行动：重新选人</small></button></div>';
}
if(S.team){
 html+='<h2 style="margin-top:18px;font-size:17px">🏛️ 领导班子 · 团结度 '+Math.round(S.unity)+'</h2>'+
  S.team.map(function(m){
   return '<div class="relcard" style="margin-bottom:8px">'+avatarName(m.name,m.color,42)+
    '<div><div class="rn">'+m.name+' · '+m.role+'</div><div class="rt">能力 '+m.cap+' · 对你忠诚 '+m.loyal+'</div></div></div>';
  }).join('')+
  '<div class="opts"><button class="opt" id="teamBond">召开民主生活会谈心<small>耗 1 次行动：团结度↑</small></button>'+
  '<button class="opt" id="teamVote">重大事项班子表决<small>耗 1 次行动：票数受团结度与派系影响</small></button></div>';
}else if(S.rank>=3){
 html+='<p style="margin-top:14px">主政一方（副县长以上正职岗位）后将配备副手班子。</p>';
}
html+='<p style="margin-top:10px;font-size:12.5px;color:#6B7686">本月行动剩 '+S.acts+' 次</p>'+panelClose();
showSheet(html);bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-sec]'),function(btn){
 btn.addEventListener('click',function(){
  S.secretary=S.secCands[+btn.getAttribute('data-sec')];S.secCands=null;
  log('👥 '+S.secretary.name+'成为你的秘书（能力'+S.secretary.cap+' 忠诚'+S.secretary.loyal+'）。','gold');
  hideSheet();afterChange();toast('👥 秘书到位：'+S.secretary.name);
 });
});
var st=$('secTalk');
if(st)st.addEventListener('click',function(){
 if(!spendAct())return;
 S.secretary.loyal=clamp(S.secretary.loyal+ri(5,9),0,100);
 log('💬 与秘书'+S.secretary.name+'推心置腹，忠诚提升到 '+S.secretary.loyal+'。','good');
 hideSheet();afterChange();
});
var sc=$('secChange');
if(sc)sc.addEventListener('click',function(){
 if(!spendAct())return;
 log('👥 你更换了秘书，'+S.secretary.name+'被调往其他岗位。');
 S.secretary=null;S.secCands=genSecCands();save();panelTeam();render();
});
var tb=$('teamBond');
if(tb)tb.addEventListener('click',function(){
 if(!spendAct())return;
 S.unity=clamp(S.unity+ri(5,10),0,100);
 S.team.forEach(function(m){m.loyal=clamp(m.loyal+ri(1,4),0,100);});
 log('🏛️ 民主生活会开得坦诚，班子团结度提升到 '+Math.round(S.unity)+'。','good');
 hideSheet();afterChange();
});
var tv=$('teamVote');
if(tv)tv.addEventListener('click',function(){
 if(!spendAct())return;
 var issue=pick(['重大项目上马','人事调整方案','财政预算安排','土地出让计划','招商优惠政策','民生工程排序']);
 var votes=S.team.map(function(m){
  var p=0.25+S.unity/220+m.loyal/320+(S.faction&&S.faction.mine?0.06:0);
  return {m:m,yes:Math.random()<p};
 });
 var yes=votes.filter(function(v){return v.yes;}).length;
 var pass=yes>=Math.ceil(S.team.length/2);
 var detail=votes.map(function(v){return v.m.name+'（'+v.m.role+'）'+(v.yes?'✅赞成':'❌反对');}).join('<br>');
 var sum=pass?applyDelta({exp:4,grit:2,loyal:2}):applyDelta({amb:-3,net:-2});
 S.unity=clamp(S.unity+(pass?2:-4),0,100);
 log('🗳️ 班子表决「'+issue+'」'+yes+':'+(S.team.length-yes)+(pass?' 通过':' 未通过')+'。',pass?'gold':'bad');
 save();render();
 showResult('常委会表决','🗳️ '+issue,detail+'<br><br>'+(pass?'方案通过，你的威信进一步树立。':'方案被否，你需要重新沟通酝酿。'),sum);
});
}

// ---------- UI仿真：微信/OA/红头文件/新闻/公示/银行 ----------
var WXSCENES=[
{who:'leader',msg:'@'+'你 明天上午的汇报材料再核一遍，数据口径要统一。',opts:[
 ['秒回：收到，今晚加班核完',{rL:4,health:-1},'领导回了个大拇指。'],
 ['谨慎回复：好的，我再与统计部门对一遍',{rL:3,cap:1},'领导说：这样稳妥。'],
 ['装没看见，明天再说',{rL:-4},'领导半夜又@了你一次。']]},
{who:'org',msg:'干部档案专项审核开始了，个人事项报告如实填，不要漏项。',opts:[
 ['秒回表态：坚决如实填报',{rO:4,clean:2},'组织部长点点头。'],
 ['私下请教填报口径',{rO:3,cap:1},'口径问清了，填得规范。'],
 ['随便填填交差',{rO:-3,babi:3},'漏报被抽查发现，挨了提醒。']]},
{who:'rival',msg:'听说你最近在推进那个大项目？需要帮忙尽管开口啊😏',opts:[
 ['大方回应：欢迎一起干',{rR:3,net:2},'对手一时摸不透你的底。'],
 ['打太极：还在调研阶段',{rR:1,cap:1},'滴水不漏。'],
 ['已读不回',{rR:-3},'对手在小群里阴阳怪气。']]},
{who:'spouse',msg:'今晚回来吃饭吗？孩子说想你了。',opts:[
 ['回：一定回，带孩子爱吃的',{rS:5,happy:4},'家里其乐融融。'],
 ['回：要加班，你们先吃',{rS:-3,happy:-2,exe:1},'配偶回了个「哦」。'],
 ['发个红包哄一哄',{rS:2,money:-0.2},'红包收了，气消了一半。']]},
{who:'elder',msg:'小同志，最近工作还顺利吗？有空来家里坐坐。',opts:[
 ['秒回：周末就去看您',{rM:5,net:2},'老领导很高兴，聊了许多往事。'],
 ['客气回复：改天登门拜访',{rM:2},'老领导回：好，好。'],
 ['忙忘了回',{rM:-4},'老领导叹了口气。']]},
{who:'discipline',msg:'【廉政提醒】节假日将至，请严守中央八项规定精神，严禁收受礼品礼金。',opts:[
 ['回复：收到，坚决执行',{rJ:4,clean:2},'纪委干部对你印象不错。'],
 ['只看不回',{rJ:-1},'无事发生。'],
 ['转发到科室群并强调',{rJ:5,loyal:2},'廉政意识传导到位。']]}
];
function panelWechat(){
ensureV4();
var scene=pick(WXSCENES);
var pp=PEOPLE[scene.who];
S.wxBadge=0;save();
var groupName=pick(['工作推进群','班子成员群','重点项目专班群','科室工作群']);
showSheet('<div class="kicker">微信</div><h2>💬 '+groupName+'</h2>'+
 '<div class="wx"><div class="wxhead">'+curYear()+'年'+curMonth()+'月 · '+ri(7,23)+':'+(ri(10,59))+'</div>'+
 '<div class="wxmsg">'+avatarHTML(scene.who,38)+'<div><div class="wxname">'+pp.name+' · '+pp.title+'</div>'+
 '<div class="wxbubble">'+esc(scene.msg.replace('@你','@'+S.name))+'</div></div></div>'+
 '<div class="wxmsg"><span class="avwrap" style="width:38px;height:38px;background:#888;font-size:16px">📢</span>'+
 '<div><div class="wxname">群公告</div><div class="wxbubble"><span class="wxvoice">▶︎〰〰〰 '+ri(8,45)+'″</span></div></div></div>'+
 '</div><p style="margin-top:10px;font-size:12.5px;color:#6B7686">你怎么回复？（不耗行动，每月群消息刷新）</p>'+
 '<div class="opts">'+scene.opts.map(function(o,i){
  return '<button class="opt" data-wx="'+i+'">'+o[0]+'</button>';}).join('')+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-wx]'),function(btn){
 btn.addEventListener('click',function(){
  var o=scene.opts[+btn.getAttribute('data-wx')];
  var sum=applyDelta(o[1]);
  log('💬 微信回复：'+o[2]+(sum?'（'+sum+'）':''),'good');
  hideSheet();afterChange();toast('💬 '+o[2]);
 });
});
}
function redDocHTML(kind,no,body){
return '<div class="reddoc"><div class="rd-head">中共江州市委组织部文件</div>'+
 '<div class="rd-line"></div><div class="rd-no">'+esc(no)+'</div>'+
 '<div class="rd-title">'+esc(kind)+'</div><p>'+body+'</p>'+
 '<div class="rd-sign">中共江州市委组织部<br>'+curYear()+'年'+curMonth()+'月'+ri(1,28)+'日'+
 '<span class="seal">江州市委<br>组织部</span></div></div>';
}
function showRedDoc(kind,no,body,cb){
ensureV4();
S.docs.unshift({kind:kind,no:no,body:body,y:curYear(),m:curMonth()});
if(S.docs.length>20)S.docs.length=20;
save();
showSheet('<div class="kicker">红头文件</div>'+redDocHTML(kind,no,body)+
 '<div class="opts"><button class="opt primary" id="rdOk">收文阅办</button></div>');
$('rdOk').addEventListener('click',function(){hideSheet();if(cb)cb();});
}
function showNews(headline,sub,body){
showSheet('<div class="kicker">江州新闻</div>'+
 '<div class="newsbox"><span class="nlogo">江州新闻</span>'+
 '<div class="nhead">'+headline+'</div>'+
 '<p style="color:#6B7686;font-size:14px;line-height:1.8">'+(body||'本台消息：'+headline+'。与会同志表示，要以更加昂扬的斗志推动江州高质量发展。')+'</p>'+
 '<div class="nsub">'+esc(sub)+' · '+curYear()+'年'+curMonth()+'月</div></div>'+
 '<div class="opts"><button class="opt primary" id="newsOk">看完新闻</button></div>');
$('newsOk').addEventListener('click',hideSheet);
}
function panelNews(){
var items=S.history.slice(-4).reverse();
var head=items.length?esc(items[0].m):'江州各项工作稳步推进';
showNews(head,'江州新闻 · 时政要闻',
 items.map(function(h){return h.y+'年，'+esc(h.m)+'。';}).join('')||'全市上下凝心聚力，奋力谱写中国式现代化江州篇章。');
}
function panelOA(){
ensureV4();
showSheet('<div class="kicker">OA 办公系统</div><h2>🗂️ 协同办公</h2>'+
 '<p>待办事项：文件阅办、干部档案、公示公告、文件柜。</p>'+
 '<div class="opts">'+
 '<button class="opt" id="oaTable">📋 干部任免审批表<small>你的档案全貌</small></button>'+
 '<button class="opt" id="oaWall">📌 公示栏<small>任前公示与举报箱</small></button>'+
 '<button class="opt" id="oaDocs">🗄️ 文件柜（'+S.docs.length+' 份）<small>历次任免/处分红头文件</small></button>'+
 '</div>'+panelClose());
bindClose();
$('oaTable').addEventListener('click',panelAppTable);
$('oaWall').addEventListener('click',function(){showPublicityWall(null);});
$('oaDocs').addEventListener('click',function(){
 if(!S.docs.length){toast('文件柜还是空的');return;}
 showSheet('<div class="kicker">OA · 文件柜</div><h2>🗄️ 红头文件柜</h2>'+
  S.docs.map(function(d){return redDocHTML(d.kind,d.no,d.body);}).join('')+panelClose());
 bindClose();
});
}
function panelAppTable(){
var resume=S.history.slice(-6).map(function(h){return h.y+'年 '+esc(h.m);}).join('<br>')||'—';
showSheet('<div class="kicker">OA · 干部档案</div><h2>📋 干部任免审批表</h2>'+
 '<table class="apptable">'+
 '<tr><td class="k">姓名</td><td><b>'+esc(S.name)+'</b></td><td class="k">年龄</td><td>'+S.age+' 岁</td>'+
 '<td rowspan="3" style="text-align:center;width:92px">'+avatarHTML('hero',76,S.name)+'</td></tr>'+
 '<tr><td class="k">现任职务</td><td colspan="3">'+esc(S.unit)+'</td></tr>'+
 '<tr><td class="k">职级</td><td colspan="3">'+RANKS[S.rank]+' · '+GRADES[S.rank]+'（'+LEVELS[S.rank]+'）</td></tr>'+
 '<tr><td class="k">出身/入职</td><td colspan="4">'+esc(S.originName)+' · '+esc(S.entryName)+' · 天赋「'+esc(S.talentName)+'」</td></tr>'+
 '<tr><td class="k">任职地</td><td colspan="4">'+esc(S.city||'江州市')+' · 本级任职 '+S.monthsInRank+' 个月</td></tr>'+
 '<tr><td class="k">派系</td><td colspan="4">'+(S.faction&&S.faction.mine?FACTIONS[S.faction.mine].n:'中立')+'</td></tr>'+
 '<tr><td class="k">简历</td><td colspan="4">'+resume+'</td></tr>'+
 '<tr><td class="k">考核意见</td><td colspan="4">综合属性 '+Math.round(avgAttr())+' · 廉洁 '+Math.round(S.st.clean)+' · 忠诚 '+Math.round(S.st.loyal)+' · 廉政风险 '+riskLevel().label+'。组织意见：'+(S.st.clean>=85?'清正廉洁，群众公认。':(S.babi>=50?'需加强廉政提醒。':'表现稳健，继续培养。'))+'</td></tr>'+
 '</table>'+panelClose());
bindClose();
}
function showPublicityWall(cb){
showSheet('<div class="kicker">公示栏</div><h2>📌 任前公示</h2>'+
 '<div class="boardwall"><div class="notice"><h3>公示</h3>'+
 '<p>经组织考察，'+esc(S.name)+'同志拟任'+LEVELS[Math.min(S.rank+1,10)]+'职务，现予以公示。公示期 5 个工作日，如有异议，请向组织部门反映。</p>'+
 '<p style="text-indent:0;text-align:right">中共江州市委组织部<br>'+curYear()+'年'+curMonth()+'月</p></div></div>'+
 '<p style="margin-top:10px;font-size:12.5px;color:#6B7686">公示栏旁挂着举报箱。廉洁过硬的人，公示期最安稳。</p>'+
 '<div class="opts"><button class="opt primary" id="wallOk">'+(cb?'公示期满，继续程序':'关闭')+'</button></div>');
$('wallOk').addEventListener('click',function(){hideSheet();if(cb)cb();});
}
function showPublicity(target,prob,cb){
var reportP=S.st.clean>=85?0.03:clamp(0.05+S.babi*0.006+(60-S.st.clean)*0.004,0.03,0.75);
showSheet('<div class="kicker">任前公示 · 5个工作日</div><h2>📌 公示期</h2>'+
 '<div class="boardwall"><div class="notice"><h3>公示</h3>'+
 '<p>'+esc(S.name)+'同志拟任'+LEVELS[target]+'职务，现予以公示。如对人选有异议，可在公示期内向组织部门反映。</p>'+
 '<p style="text-indent:0;text-align:right">中共江州市委组织部</p></div></div>'+
 '<p style="margin-top:10px">被举报概率约 <b>'+Math.round(reportP*100)+'%</b>（由把柄与廉洁决定，廉洁≥85 时仅 3%）。</p>'+
 '<div class="opts"><button class="opt primary" id="pubGo">公示期满</button></div>');
$('pubGo').addEventListener('click',function(){
 if(Math.random()<reportP){
  log('📮 公示期内有人举报，组织部门启动核查。','bad');
  showDiscipline('公示举报核查','公示期内收到实名举报，反映你有关问题。组织部门按程序核查——查实与否，看你的底子干不干净。',4);
  var iv=setInterval(function(){
   if(!busy){clearInterval(iv);if(!S.over)cb();}
  },600);
 }else{
  log('📌 公示期满，无异议反映。','good');
  hideSheet();cb();
 }
});
}
function panelBank(){
var p=S.lastPay;
var sms=p?('【江州银行】您尾号8848账户工资入账 '+(Math.round(p.salary*10000))+' 元'+
 (p.route?'，岗位津贴 '+Math.round(p.route*10000)+' 元':'')+
 '，配偶收入 '+Math.round(p.spouse*10000)+' 元，生活支出 '+Math.round(p.living*10000)+' 元'+
 (p.fin?'，理财收益 '+Math.round(p.fin*10000)+' 元':'')+
 '，本月净增 '+Math.round(p.net*10000)+' 元，余额 '+S.money+' 万元。'):'【江州银行】暂无工资入账记录，进入下一月后生成工资条。';
showSheet('<div class="kicker">银行短信</div><h2>🏦 工资条</h2>'+
 '<div class="sms"><div class="smstime">'+(p?p.y+'年'+p.m+'月':'—')+'</div>'+
 '<div class="smsmsg">'+esc(sms)+'</div></div>'+
 (p?'<div class="delta">基本工资 '+p.salary+' 万 · 津贴 '+p.route+' 万 · 配偶收入 '+p.spouse+' 万 · 生活支出 -'+p.living+' 万 · 理财 '+(p.fin>=0?'+':'')+p.fin+' 万<br>个人资金余额 <b>'+S.money+' 万元</b>（年薪约 '+SALARY[S.rank]+' 万元 · '+RANKS[S.rank]+'）</div>':'')+
 panelClose());
bindClose();
}

// ---------- 3D地图 v8 精致重做（Canvas 等距沙盘）+ 寻访 ----------
var mapAnim=null,mapPan={x:0,y:0},mapFocus=null,mapDrag=null;
var mapZoom=1,mapLayer='gdp',mapDay='night',mapTarget=null,mapPointers={};
var MAPW=720,MAPH=520;
function mapSeed(seed){var x=Math.sin(seed*127.1+311.7)*43758.5453;return x-Math.floor(x);}
function isoP(x,y){
 var z=1.22*mapZoom;
 return [MAPW/2+((x-y)*0.86-32)*z+mapPan.x, 96+((x+y)*0.42-70)*z+mapPan.y];
}
function iso(x,y){return isoP(x,y);}
function mapPalette(){
 var m=curMonth();
 var season=(m>=11||m<=2)?'winter':(m<=5?'spring':(m<=8?'summer':'autumn'));
 var P={season:season};
 if(mapDay==='night'){
  P.sky=['#04140f','#07231b','#0b3328'];P.ground=['#12351f','#17402a','#1d4d30'];
  P.band=['#153d24','#1a472b','#1f5231','#18442a'];P.mtn=['#1c2f33','#27414a','#38565e'];
  P.river='#1d5f7a';P.riverHi='#7fd4e8';P.tree='#1e5c38';P.field=['#1c4a2a','#245c30','#2c6b38'];
  P.road='rgba(255,255,255,0.75)';P.roadLine='#ffd678';P.labelBg='rgba(4,26,20,0.85)';P.labelTx='#f5eeda';
  P.title='#f5d98b';P.sub='#c9d4e6';P.winLit=0.85;P.dark=0.45;
 }else if(mapDay==='dusk'){
  P.sky=['#f7b267','#f4845f','#c65d7b'];P.ground=['#7fae56','#93bc60','#a9c46e'];
  P.band=['#86b25a','#97bd63','#a8c46e','#8fb45e'];P.mtn=['#7a6a8f','#97839f','#b79bb0'];
  P.river='#5b93c4';P.riverHi='#ffd9a8';P.tree='#4a7d3a';P.field=['#c9a94e','#b7c25e','#d9b45b'];
  P.road='#8d8578';P.roadLine='#fff3d6';P.labelBg='rgba(255,248,232,0.92)';P.labelTx='#4a2c14';
  P.title='#7d161c';P.sub='#6b4a2e';P.winLit=0.55;P.dark=0.82;
 }else{
  P.sky=['#a8d4f0','#cde9f7','#eaf6e3'];P.ground=['#8fbf63','#a4cc72','#bcd98a'];
  P.band=['#93c267','#a6cf76','#b7d98a','#9cc96e'];P.mtn=['#7d9bb5','#9db8cc','#c3d5e2'];
  P.river='#4a90c9';P.riverHi='#cfeaff';P.tree='#3e7d3a';P.field=['#d9c25e','#a9c46e','#e3d27a'];
  P.road='#9a9484';P.roadLine='#ffffff';P.labelBg='rgba(255,253,247,0.94)';P.labelTx='#33301f';
  P.title='#7d161c';P.sub='#5c5340';P.winLit=0.12;P.dark=1;
 }
 if(season==='winter'&&mapDay==='day'){P.ground=['#cfe0c8','#dde9d2','#e9f0dc'];P.band=['#d4e4ca','#e0ecd4','#eaf2de','#d9e8cd'];}
 if(season==='autumn'){P.tree=mapDay==='night'?'#5c4a26':'#c47b2a';P.field=['#d9a441','#c98f3a','#e3b45b'];}
 if(season==='spring'&&mapDay==='day'){P.tree='#5da24e';}
 return P;
}
function shade(hex,f){
 var n=parseInt(hex.slice(1),16);
 var r=Math.min(255,Math.round((n>>16&255)*f)),g=Math.min(255,Math.round((n>>8&255)*f)),b=Math.min(255,Math.round((n&255)*f));
 return 'rgb('+r+','+g+','+b+')';
}
var BLD_COLORS=['#e8eef4','#f2e3c9','#dfe8f2','#f5d9c9','#e6e0f0','#d8ecd8','#f7ecd2','#ccd9e8'];
var ROOF_COLORS=['#8a4a3a','#5a6e85','#a85f3a','#4a5d7a','#7a8a99','#b0526b'];
function drawBuilding(ctx,bx,by,bw,bh,ci,i,P,t){
 var z=1.22*mapZoom;
 var col=BLD_COLORS[Math.floor(mapSeed(ci*31+i*7)*BLD_COLORS.length)];
 var roof=ROOF_COLORS[Math.floor(mapSeed(ci*17+i*13)*ROOF_COLORS.length)];
 var dx=bw*0.5,dy=bw*0.26;
 // 左面
 ctx.fillStyle=shade(col,0.72*P.dark);
 ctx.beginPath();ctx.moveTo(bx-dx,by-dy);ctx.lineTo(bx,by);ctx.lineTo(bx,by-bh);ctx.lineTo(bx-dx,by-dy-bh);ctx.closePath();ctx.fill();
 // 右面
 ctx.fillStyle=shade(col,0.92*P.dark);
 ctx.beginPath();ctx.moveTo(bx+dx,by-dy);ctx.lineTo(bx,by);ctx.lineTo(bx,by-bh);ctx.lineTo(bx+dx,by-dy-bh);ctx.closePath();ctx.fill();
 // 屋顶
 ctx.fillStyle=shade(roof,P.dark);
 ctx.beginPath();ctx.moveTo(bx-dx,by-dy-bh);ctx.lineTo(bx,by-bh);ctx.lineTo(bx+dx,by-dy-bh);ctx.lineTo(bx,by-2*dy-bh);ctx.closePath();ctx.fill();
 // 窗户
 var cols=Math.max(1,Math.round(bw/7)),rows=Math.max(1,Math.floor(bh/11));
 for(var r=0;r<rows;r++)for(var c=0;c<cols;c++){
  var lit=mapSeed(ci*101+i*37+r*11+c*5)<P.winLit;
  var wx=bx+2+c*(dx-4)/Math.max(1,cols)+(r%2)*0.6;
  var wy=by-bh+5+r*10-(wx-bx)*0.5;
  if(wy>by-4)continue;
  ctx.fillStyle=lit?'rgba(255,214,120,0.98)':(mapDay==='night'?'rgba(70,90,120,0.8)':'rgba(90,130,170,0.75)');
  ctx.fillRect(wx,wy,Math.max(1.6,2.4*z),Math.max(2,3.2*z));
 }
}
function pill(ctx,x,y,w,h,r){
 ctx.beginPath();
 ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);
 ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
 ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);
 ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();
}
function drawMapScene(ctx,t,cur){
 var P=mapPalette();
 var z=1.22*mapZoom;
 // 天空
 var g=ctx.createLinearGradient(0,0,0,MAPH);
 g.addColorStop(0,P.sky[0]);g.addColorStop(0.55,P.sky[1]);g.addColorStop(1,P.sky[2]);
 ctx.fillStyle=g;ctx.fillRect(0,0,MAPW,MAPH);
 // 日/月
 if(mapDay==='night'){
  ctx.fillStyle='#f5ecd2';ctx.beginPath();ctx.arc(640,58,20,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=P.sky[0];ctx.beginPath();ctx.arc(652,50,17,0,Math.PI*2);ctx.fill();
  for(var si=0;si<70;si++){
   ctx.fillStyle='rgba(255,255,255,'+(0.35+0.6*mapSeed(si*3)*Math.abs(Math.sin(t/900+si)))+')';
   ctx.fillRect(mapSeed(si*7)*MAPW,mapSeed(si*11)*170,1.8,1.8);
  }
 }else{
  var sunX=mapDay==='dusk'?120:636,sunY=mapDay==='dusk'?150:62;
  var sg=ctx.createRadialGradient(sunX,sunY,4,sunX,sunY,66);
  sg.addColorStop(0,mapDay==='dusk'?'rgba(255,170,90,0.95)':'rgba(255,240,170,0.95)');
  sg.addColorStop(1,'rgba(255,220,140,0)');
  ctx.fillStyle=sg;ctx.beginPath();ctx.arc(sunX,sunY,66,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=mapDay==='dusk'?'#ff9a4d':'#ffe89a';
  ctx.beginPath();ctx.arc(sunX,sunY,mapDay==='dusk'?26:21,0,Math.PI*2);ctx.fill();
 }
 // 云层
 for(var ci2=0;ci2<7;ci2++){
  var cx=((mapSeed(ci2*13)*900+t/(90+ci2*22))%(MAPW+260))-130;
  var cy=26+mapSeed(ci2*17)*96,cs=0.7+mapSeed(ci2*19)*0.9;
  ctx.fillStyle=mapDay==='night'?'rgba(40,58,88,0.75)':(mapDay==='dusk'?'rgba(255,205,180,0.85)':'rgba(255,255,255,0.88)');
  [[0,0,34],[30,4,26],[-32,5,24],[8,-11,24]].forEach(function(o){
   ctx.beginPath();ctx.ellipse(cx+o[0]*cs,cy+o[1]*cs,o[2]*cs,o[2]*0.42*cs,0,0,Math.PI*2);ctx.fill();
  });
 }
 // 远山
 for(var layer=0;layer<2;layer++){
  ctx.beginPath();
  var baseY=196-layer*34;
  ctx.moveTo(-20,baseY);
  for(var mx=0;mx<=12;mx++){
   var px=-20+mx*(MAPW+40)/12;
   var ph=44+mapSeed(layer*50+mx*7)*(layer?58:86);
   ctx.lineTo(px-26,baseY);ctx.lineTo(px,baseY-ph);ctx.lineTo(px+26,baseY);
  }
  ctx.lineTo(MAPW+20,baseY);ctx.closePath();
  ctx.fillStyle=P.mtn[layer];ctx.globalAlpha=layer?0.75:0.95;ctx.fill();ctx.globalAlpha=1;
  // 雪顶
  if(P.season==='winter'||layer===1){
   ctx.fillStyle=mapDay==='night'?'rgba(220,232,248,0.85)':'rgba(255,255,255,0.92)';
   for(var mx2=0;mx2<=12;mx2++){
    var px2=-20+mx2*(MAPW+40)/12;
    var ph2=44+mapSeed(layer*50+mx2*7)*(layer?58:86);
    ctx.beginPath();ctx.moveTo(px2-9,baseY-ph2+15);ctx.lineTo(px2,baseY-ph2);ctx.lineTo(px2+9,baseY-ph2+15);
    ctx.lineTo(px2+3,baseY-ph2+11);ctx.lineTo(px2,baseY-ph2+15);ctx.lineTo(px2-3,baseY-ph2+11);ctx.closePath();ctx.fill();
   }
  }
 }
 // 省界地面（分层地形）
 var pts=[[48,42],[224,40],[368,52],[370,208],[362,292],[220,304],[58,306],[46,220]];
 function provPath(){
  ctx.beginPath();
  pts.forEach(function(pt,i){var q=isoP(pt[0],pt[1]);if(i===0)ctx.moveTo(q[0],q[1]);else ctx.lineTo(q[0],q[1]);});
  ctx.closePath();
 }
 // 地面厚度（沙盘侧面）
 var top0=isoP(58,306),top1=isoP(220,304),top2=isoP(362,292),top3=isoP(370,208);
 ctx.fillStyle=shade('#8a6b4a',P.dark);
 ctx.beginPath();ctx.moveTo(top0[0],top0[1]);ctx.lineTo(top1[0],top1[1]);ctx.lineTo(top2[0],top2[1]);ctx.lineTo(top3[0],top3[1]);
 ctx.lineTo(top3[0],top3[1]+16*z);ctx.lineTo(top2[0],top2[1]+16*z);ctx.lineTo(top1[0],top1[1]+16*z);ctx.lineTo(top0[0],top0[1]+16*z);
 ctx.closePath();ctx.fill();
 provPath();
 var gg=ctx.createLinearGradient(0,120,0,MAPH);
 gg.addColorStop(0,P.ground[0]);gg.addColorStop(0.55,P.ground[1]);gg.addColorStop(1,P.ground[2]);
 ctx.fillStyle=gg;ctx.fill();
 ctx.save();provPath();ctx.clip();
 // 地形色带
 for(var b=0;b<7;b++){
  ctx.fillStyle=P.band[b%P.band.length];ctx.globalAlpha=0.5;
  ctx.beginPath();
  var yb=110+b*62;
  ctx.moveTo(-40,yb);
  for(var bx2=0;bx2<=8;bx2++)ctx.lineTo(-40+bx2*(MAPW+80)/8,yb+Math.sin(bx2*1.4+b*2.1)*17);
  ctx.lineTo(MAPW+40,yb+64);ctx.lineTo(-40,yb+64);ctx.closePath();ctx.fill();
 }
 ctx.globalAlpha=1;
 // 农田色块
 for(var fi=0;fi<46;fi++){
  var fx=60+mapSeed(fi*23)*300,fy=60+mapSeed(fi*29)*230;
  var fq=isoP(fx,fy),fw=(16+mapSeed(fi*31)*30)*z,fh=fw*0.42;
  ctx.fillStyle=P.field[fi%P.field.length];ctx.globalAlpha=0.55;
  ctx.beginPath();ctx.moveTo(fq[0]-fw/2,fq[1]);ctx.lineTo(fq[0],fq[1]-fh/2);ctx.lineTo(fq[0]+fw/2,fq[1]);ctx.lineTo(fq[0],fq[1]+fh/2);ctx.closePath();ctx.fill();
 }
 ctx.globalAlpha=1;
 // 湖泊
 [[118,238,30],[316,86,24]].forEach(function(lk){
  var lq=isoP(lk[0],lk[1]);
  ctx.fillStyle=P.river;ctx.globalAlpha=0.85;
  ctx.beginPath();ctx.ellipse(lq[0],lq[1],lk[2]*z,lk[2]*0.42*z,0,0,Math.PI*2);ctx.fill();
  ctx.globalAlpha=0.5;ctx.fillStyle=P.riverHi;
  ctx.beginPath();ctx.ellipse(lq[0]-lk[2]*0.3*z,lq[1]-3*z,lk[2]*0.45*z,lk[2]*0.16*z,0,0,Math.PI*2);ctx.fill();
  ctx.globalAlpha=1;
 });
 // 江州江（蜿蜒+波光）
 var river=[[6,206],[78,190],[140,198],[205,182],[262,172],[322,158],[396,164]];
 function riverPath(off){
  ctx.beginPath();
  river.forEach(function(pt,i){
   var q=isoP(pt[0],pt[1]+(off||0));
   if(i===0)ctx.moveTo(q[0],q[1]);
   else{
    var pq=isoP(river[i-1][0],river[i-1][1]+(off||0));
    ctx.quadraticCurveTo(pq[0],pq[1],(pq[0]+q[0])/2,(pq[1]+q[1])/2);
   }
  });
 }
 ctx.lineCap='round';ctx.lineJoin='round';
 riverPath(0);ctx.strokeStyle=shade('#2e6ea8',P.dark);ctx.lineWidth=13*z;ctx.globalAlpha=0.55;ctx.stroke();
 riverPath(0);ctx.strokeStyle=P.river;ctx.lineWidth=9*z;ctx.globalAlpha=0.95;ctx.stroke();
 riverPath(-2);ctx.strokeStyle=P.riverHi;ctx.lineWidth=2.4*z;ctx.globalAlpha=0.85;
 ctx.setLineDash([14*z,22*z]);ctx.lineDashOffset=-t/28;ctx.stroke();ctx.setLineDash([]);
 ctx.globalAlpha=1;
 // 道路网（省会辐射+环线）
 var cap=cityByName('江州市');
 var roads=[];
 CITYDATA.forEach(function(c){if(!c.capital)roads.push([cap,c]);});
 roads.push([CITYDATA[0],CITYDATA[1]],[CITYDATA[1],CITYDATA[2]],[CITYDATA[2],CITYDATA[3]],
  [CITYDATA[4],CITYDATA[8]],[CITYDATA[8],CITYDATA[9]],[CITYDATA[9],CITYDATA[10]],[CITYDATA[10],CITYDATA[11]],
  [CITYDATA[7],CITYDATA[11]]);
 roads.forEach(function(rd){
  var a=isoP(rd[0].cx,rd[0].cy),b2=isoP(rd[1].cx,rd[1].cy);
  var mxp=(a[0]+b2[0])/2+(mapSeed(rd[0].cx+rd[1].cy)-0.5)*30*z;
  var myp=(a[1]+b2[1])/2-8*z;
  ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.quadraticCurveTo(mxp,myp,b2[0],b2[1]);
  ctx.strokeStyle=P.road;ctx.lineWidth=4.6*z;ctx.globalAlpha=0.9;ctx.stroke();
  ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.quadraticCurveTo(mxp,myp,b2[0],b2[1]);
  ctx.strokeStyle=P.roadLine;ctx.lineWidth=1.3*z;ctx.setLineDash([7*z,8*z]);ctx.globalAlpha=0.95;ctx.stroke();ctx.setLineDash([]);
  ctx.globalAlpha=1;
 });
 // 车流光点
 for(var vi=0;vi<34;vi++){
  var rd2=roads[vi%roads.length];
  var tt=((t/(5200+vi*170))+mapSeed(vi*7))%1;
  var a2=isoP(rd2[0].cx,rd2[0].cy),b3=isoP(rd2[1].cx,rd2[1].cy);
  var mxq=(a2[0]+b3[0])/2+(mapSeed(rd2[0].cx+rd2[1].cy)-0.5)*30*z;
  var myq=(a2[1]+b3[1])/2-8*z;
  var vx=(1-tt)*(1-tt)*a2[0]+2*(1-tt)*tt*mxq+tt*tt*b3[0];
  var vy=(1-tt)*(1-tt)*a2[1]+2*(1-tt)*tt*myq+tt*tt*b3[1];
  ctx.fillStyle=mapDay==='day'?(vi%3?'#ffffff':'#e05252'):'#ffd678';
  ctx.beginPath();ctx.arc(vx,vy,2.1*z,0,Math.PI*2);ctx.fill();
  if(mapDay!=='day'){ctx.fillStyle='rgba(255,214,120,0.35)';ctx.beginPath();ctx.arc(vx,vy,5*z,0,Math.PI*2);ctx.fill();}
 }
 // 绿化树木
 for(var ti=0;ti<150;ti++){
  var tx=54+mapSeed(ti*37)*308,ty=48+mapSeed(ti*41)*250;
  var tq=isoP(tx,ty),ts=(2.6+mapSeed(ti*43)*3.4)*z;
  ctx.fillStyle=shade('#6b4a2a',P.dark);ctx.fillRect(tq[0]-0.8*z,tq[1]-ts*0.7,1.6*z,ts*0.7);
  ctx.fillStyle=P.tree;
  ctx.beginPath();ctx.arc(tq[0],tq[1]-ts,ts,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(tq[0]-ts*0.6,tq[1]-ts*0.55,ts*0.66,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(tq[0]+ts*0.6,tq[1]-ts*0.55,ts*0.66,0,Math.PI*2);ctx.fill();
  if(P.season==='spring'&&mapDay==='day'&&ti%5===0){
   ctx.fillStyle='rgba(248,180,205,0.95)';
   ctx.beginPath();ctx.arc(tq[0],tq[1]-ts*1.25,ts*0.55,0,Math.PI*2);ctx.fill();
  }
  if(P.season==='winter'){
   ctx.fillStyle='rgba(255,255,255,0.9)';
   ctx.beginPath();ctx.arc(tq[0],tq[1]-ts*1.3,ts*0.5,0,Math.PI*2);ctx.fill();
  }
 }
 ctx.restore();
 provPath();ctx.strokeStyle='#a81e24';ctx.lineWidth=3;ctx.stroke();
 provPath();ctx.strokeStyle='rgba(255,255,255,0.55)';ctx.lineWidth=1;ctx.stroke();
 // 数据热力光圈
 var cities=CITYDATA.slice().sort(function(a,b){return (a.cx+a.cy)-(b.cx+b.cy);});
 cities.forEach(function(c,ci3){
  var base=isoP(c.cx,c.cy);
  var val=mapLayer==='gdp'?c.gdp/11860:(mapLayer==='petition'?0.25+mapSeed(ci3*53)*0.75:0.3+mapSeed(ci3*59)*0.7);
  var hr=(26+val*44)*z;
  var hg=ctx.createRadialGradient(base[0],base[1],2,base[0],base[1],hr);
  var hc=mapLayer==='gdp'?'255,190,60':(mapLayer==='petition'?'240,70,50':'70,200,160');
  hg.addColorStop(0,'rgba('+hc+','+(0.34*val+0.08)+')');hg.addColorStop(1,'rgba('+hc+',0)');
  ctx.fillStyle=hg;
  ctx.beginPath();ctx.ellipse(base[0],base[1],hr,hr*0.46,0,0,Math.PI*2);ctx.fill();
 });
 // 城市建筑群
 cities.forEach(function(c,ci){
  var base=isoP(c.cx,c.cy);
  // 城市地基
  ctx.fillStyle=mapDay==='night'?'rgba(30,44,66,0.55)':'rgba(240,238,228,0.65)';
  ctx.beginPath();ctx.ellipse(base[0],base[1]+3*z,(34+c.gdp/260)*z,(15+c.gdp/560)*z,0,0,Math.PI*2);ctx.fill();
  var nB=9+Math.round(c.gdp/850);
  var blist=[];
  for(var i=0;i<nB;i++){
   var ang=mapSeed(ci*31+i*7)*Math.PI*2;
   var rad=(0.25+mapSeed(ci*17+i*11)*0.75)*(30+c.gdp/300);
   blist.push({x:base[0]+Math.cos(ang)*rad*z,y:base[1]+Math.sin(ang)*rad*0.42*z,i:i});
  }
  blist.sort(function(a,b){return a.y-b.y;});
  blist.forEach(function(bl){
   var bw=(8+mapSeed(ci*13+bl.i*3)*10)*z;
   var bh=(13+mapSeed(ci*19+bl.i*5)*42)*(0.5+c.gdp/8200)*z;
   if(c.capital&&bl.i===0)bh*=1.9;
   drawBuilding(ctx,bl.x,bl.y,bw,bh,ci,bl.i,P,t);
  });
  // 政府大楼（红顶+国旗）
  var gw=17*z,gh=(c.capital?40:27)*z;
  drawBuilding(ctx,base[0],base[1]+2*z,gw,gh,ci,99,P,t);
  ctx.fillStyle='#a81e24';
  ctx.beginPath();
  ctx.moveTo(base[0]-gw*0.62,base[1]+2*z-gw*0.32-gh);ctx.lineTo(base[0],base[1]+2*z-gh);
  ctx.lineTo(base[0]+gw*0.62,base[1]+2*z-gw*0.32-gh);ctx.lineTo(base[0],base[1]+2*z-gw*0.64-gh);
  ctx.closePath();ctx.fill();
  ctx.strokeStyle=mapDay==='night'?'#c9d4e6':'#5c5340';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.moveTo(base[0],base[1]+2*z-gw*0.32-gh);ctx.lineTo(base[0],base[1]-14*z-gw*0.32-gh);ctx.stroke();
  var wave=Math.sin(t/240+ci)*2.4*z;
  ctx.fillStyle='#e02b20';
  ctx.beginPath();
  ctx.moveTo(base[0],base[1]-14*z-gw*0.32-gh);
  ctx.quadraticCurveTo(base[0]+6*z,base[1]-13*z-gw*0.32-gh+wave,base[0]+12*z,base[1]-11.5*z-gw*0.32-gh+wave);
  ctx.lineTo(base[0],base[1]-8.5*z-gw*0.32-gh);ctx.closePath();ctx.fill();
  // 任职地光柱
  if(c.name===cur){
   var pulse=0.5+0.5*Math.sin(t/320);
   var lg=ctx.createLinearGradient(base[0],base[1]-150*z,base[0],base[1]);
   lg.addColorStop(0,'rgba(255,90,60,0)');lg.addColorStop(1,'rgba(255,90,60,'+(0.32+0.3*pulse)+')');
   ctx.fillStyle=lg;ctx.fillRect(base[0]-6*z,base[1]-150*z,12*z,150*z);
   ctx.beginPath();ctx.ellipse(base[0],base[1]+5*z,(30+9*pulse)*z,(12+3.5*pulse)*z,0,0,Math.PI*2);
   ctx.strokeStyle='#ff5040';ctx.lineWidth=2.6;ctx.stroke();
   ctx.beginPath();ctx.ellipse(base[0],base[1]+5*z,17*z,7*z,0,0,Math.PI*2);
   ctx.strokeStyle='rgba(255,214,120,0.95)';ctx.lineWidth=2;ctx.stroke();
  }
  if(c.name===mapFocus&&c.name!==cur){
   ctx.beginPath();ctx.ellipse(base[0],base[1]+5*z,27*z,11*z,0,0,Math.PI*2);
   ctx.strokeStyle='#1d6fb8';ctx.lineWidth=2.6;ctx.stroke();
  }
 });
 // 项目工地塔吊（任职地）
 if(typeof S!=='undefined'&&S&&S.projects){
  var homeC=cityByName(cur),hb=isoP(homeC.cx,homeC.cy);
  S.projects.forEach(function(p,pi){
   if(p.stage!=='build'&&p.stage!=='accept')return;
   var px=hb[0]+(-44+pi*44)*z,py=hb[1]+20*z;
   ctx.strokeStyle='#e08a1e';ctx.lineWidth=2.6;
   ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px,py-46*z);ctx.lineTo(px+28*z,py-46*z);ctx.stroke();
   ctx.beginPath();ctx.moveTo(px,py-46*z);ctx.lineTo(px-12*z,py-40*z);ctx.stroke();
   var hookY=py-(30+Math.sin(t/700+pi)*5)*z;
   ctx.beginPath();ctx.moveTo(px+23*z,py-46*z);ctx.lineTo(px+23*z,hookY);ctx.stroke();
   ctx.fillStyle='#8a5a10';ctx.fillRect(px+18*z,hookY,10*z,7*z);
   ctx.fillStyle='rgba(0,0,0,0.35)';ctx.fillRect(px-16*z,py+4*z,36*z,6*z);
   ctx.fillStyle='#ffb020';ctx.fillRect(px-16*z,py+4*z,36*z*Math.min(1,p.progress/100),6*z);
   ctx.font='bold '+Math.round(11*z)+'px sans-serif';ctx.textAlign='center';
   ctx.fillStyle=mapDay==='night'?'#ffd678':'#8a5a10';
   ctx.fillText(p.icon+Math.round(p.progress)+'%',px+2*z,py+22*z);
  });
  (S.projDone||[]).slice(-3).forEach(function(p,pi){
   ctx.fillStyle=mapDay==='night'?'#ffd678':'#c9a13b';
   ctx.font=Math.round(17*z)+'px sans-serif';ctx.textAlign='center';
   var hb2=isoP(homeC.cx,homeC.cy);
   ctx.fillText('★',hb2[0]+(38+pi*22)*z,hb2[1]-8*z);
  });
 }
 // 城市名牌（引线+圆角底）
 cities.forEach(function(c){
  var base=isoP(c.cx,c.cy);
  var label=(c.capital?'★ ':'')+c.name;
  ctx.font='bold 13.5px sans-serif';
  var tw=ctx.measureText?ctx.measureText(label).width:label.length*14;
  var lw=tw+16,lh=21;
  var lx=base[0]-lw/2,ly=base[1]+16*z;
  ctx.strokeStyle=mapDay==='night'?'rgba(245,217,139,0.8)':'rgba(125,22,28,0.65)';
  ctx.lineWidth=1.2;
  ctx.beginPath();ctx.moveTo(base[0],base[1]+7*z);ctx.lineTo(base[0],ly);ctx.stroke();
  ctx.fillStyle=P.labelBg;pill(ctx,lx,ly,lw,lh,10);ctx.fill();
  ctx.strokeStyle=c.name===cur?'#e02b20':(mapDay==='night'?'rgba(245,217,139,0.6)':'rgba(190,165,105,0.9)');
  ctx.lineWidth=c.name===cur?2:1;pill(ctx,lx,ly,lw,lh,10);ctx.stroke();
  ctx.fillStyle=c.name===cur?'#c0161d':P.labelTx;ctx.textAlign='center';
  ctx.fillText(label,base[0],ly+15);
 });
 // 标题 / 图例 / 指北针 / 比例尺
 ctx.textAlign='left';
 ctx.font='900 19px sans-serif';ctx.fillStyle=P.title;
 ctx.fillText('江州省 · 3D沙盘',16,30);
 ctx.font='12px sans-serif';ctx.fillStyle=P.sub;
 var layerName=mapLayer==='gdp'?'经济体量':(mapLayer==='petition'?'信访热度':'生态环保');
 var dayName=mapDay==='day'?'白天':(mapDay==='dusk'?'黄昏':'夜晚');
 ctx.fillText(curYear()+'年'+curMonth()+'月 · '+dayName+' · 图层：'+layerName+' · ◆任职地 '+cur,16,50);
 // 图例
 var lgx=16,lgy=MAPH-64;
 ctx.fillStyle=mapDay==='night'?'rgba(13,26,46,0.78)':'rgba(255,253,247,0.88)';
 pill(ctx,lgx,lgy,168,52,10);ctx.fill();
 ctx.font='11.5px sans-serif';ctx.fillStyle=P.labelTx;
 ctx.fillStyle='#a81e24';ctx.fillRect(lgx+10,lgy+9,14,10);
 ctx.fillStyle=P.labelTx;ctx.fillText('政府大楼',lgx+30,lgy+18);
 ctx.fillStyle=P.river;ctx.fillRect(lgx+92,lgy+9,14,10);
 ctx.fillStyle=P.labelTx;ctx.fillText('江州江',lgx+112,lgy+18);
 ctx.fillStyle='#e08a1e';ctx.fillRect(lgx+10,lgy+29,14,10);
 ctx.fillStyle=P.labelTx;ctx.fillText('在建项目',lgx+30,lgy+38);
 ctx.fillStyle=P.tree;ctx.beginPath();ctx.arc(lgx+99,lgy+34,6,0,Math.PI*2);ctx.fill();
 ctx.fillStyle=P.labelTx;ctx.fillText('生态绿化',lgx+112,lgy+38);
 // 比例尺
 ctx.strokeStyle=P.labelTx;ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(MAPW-132,MAPH-22);ctx.lineTo(MAPW-72,MAPH-22);ctx.stroke();
 ctx.beginPath();ctx.moveTo(MAPW-132,MAPH-27);ctx.lineTo(MAPW-132,MAPH-17);
 ctx.moveTo(MAPW-72,MAPH-27);ctx.lineTo(MAPW-72,MAPH-17);ctx.stroke();
 ctx.font='11px sans-serif';ctx.fillStyle=P.labelTx;ctx.textAlign='center';
 ctx.fillText('50 km',MAPW-102,MAPH-30);
 // 指北针
 var nx=MAPW-38,ny=MAPH-52;
 ctx.fillStyle=mapDay==='night'?'rgba(13,26,46,0.78)':'rgba(255,253,247,0.88)';
 ctx.beginPath();ctx.arc(nx,ny,21,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#c0161d';
 ctx.beginPath();ctx.moveTo(nx,ny-16);ctx.lineTo(nx+6,ny+4);ctx.lineTo(nx,ny);ctx.lineTo(nx-6,ny+4);ctx.closePath();ctx.fill();
 ctx.fillStyle=P.labelTx;ctx.font='bold 11px sans-serif';ctx.fillText('北',nx,ny+17);
 ctx.textAlign='left';
}
function panelMap(){
ensureV4();
var cur=S.city||'江州市';
mapFocus=cur;mapPan={x:0,y:0};mapZoom=1;mapTarget=null;mapPointers={};
showSheet('<div class="kicker">江州省 · 3D地图</div><h2>🗺️ 全省一盘棋</h2>'+
 '<p>现任职于 <b>'+esc(cur)+'</b> · '+esc(S.unit)+'。拖动平移、双指或滚轮缩放，点城市镜头飞入看简介；建筑高低对应经济体量，右上角可切换数据图层与昼夜。</p>'+
 '<div class="mapwrap"><canvas id="map3d" class="map3d" width="720" height="520"></canvas>'+
 '<div class="maptools"><button id="mapLayerBtn">图层·经济</button><button id="mapDayBtn">🌙 夜晚</button><button id="mapResetBtn">复位</button></div></div>'+
 '<div class="cityinfo" id="cityInfo3d"></div>'+
 '<div class="opts"><button class="opt" id="mapVisit">🧭 出发寻访<small>夜访群众、拜访企业、跑省城厅局…</small></button>'+
 '<button class="opt" id="map2d">🗂️ 查看2D行政区划图</button></div>'+panelClose());
bindClose();
function setInfo(n){
 var c=cityByName(n);
 $('cityInfo3d').innerHTML='<b>'+n+'</b>'+(c.capital?'（省会）':'')+(n===cur?' · ◆ 你的现任职地':'')+'<br>'+cityBrief(n);
}
setInfo(cur);
var cv=$('map3d'),ctx=cv.getContext('2d');
var dpr=Math.min(2.5,window.devicePixelRatio||1);
cv.width=MAPW*dpr;cv.height=MAPH*dpr;
function frame(t){
 if(!document.body.contains(cv)){cancelAnimationFrame(mapAnim);mapAnim=null;return;}
 if(mapTarget){
  mapPan.x+=(mapTarget.x-mapPan.x)*0.14;
  mapPan.y+=(mapTarget.y-mapPan.y)*0.14;
  mapZoom+=(mapTarget.z-mapZoom)*0.14;
  if(Math.abs(mapTarget.x-mapPan.x)<0.6&&Math.abs(mapTarget.z-mapZoom)<0.01)mapTarget=null;
 }
 ctx.setTransform(dpr,0,0,dpr,0,0);
 drawMapScene(ctx,t||0,cur);
 mapAnim=requestAnimationFrame(frame);
}
mapAnim=requestAnimationFrame(frame);
function cvPos(e){
 var r=cv.getBoundingClientRect();
 return [(e.clientX-r.left)/r.width*MAPW,(e.clientY-r.top)/r.height*MAPH];
}
cv.addEventListener('pointerdown',function(e){
 cv.setPointerCapture(e.pointerId);
 mapPointers[e.pointerId]=cvPos(e);
 var ids=Object.keys(mapPointers);
 if(ids.length===1)mapDrag={p:cvPos(e),pan:{x:mapPan.x,y:mapPan.y},moved:false};
 else if(ids.length===2){
  var a=mapPointers[ids[0]],b=mapPointers[ids[1]];
  mapDrag={pinch:Math.hypot(a[0]-b[0],a[1]-b[1]),zoom:mapZoom,moved:true};
 }
 mapTarget=null;
});
cv.addEventListener('pointermove',function(e){
 if(!mapPointers[e.pointerId])return;
 mapPointers[e.pointerId]=cvPos(e);
 var ids=Object.keys(mapPointers);
 if(ids.length===2&&mapDrag&&mapDrag.pinch){
  var a=mapPointers[ids[0]],b=mapPointers[ids[1]];
  var d=Math.hypot(a[0]-b[0],a[1]-b[1]);
  mapZoom=Math.max(0.65,Math.min(2.6,mapDrag.zoom*d/mapDrag.pinch));
  return;
 }
 if(!mapDrag||!mapDrag.p)return;
 var p=cvPos(e);
 var dx=p[0]-mapDrag.p[0],dy=p[1]-mapDrag.p[1];
 if(Math.abs(dx)+Math.abs(dy)>6)mapDrag.moved=true;
 mapPan.x=mapDrag.pan.x+dx;mapPan.y=mapDrag.pan.y+dy;
});
function endPointer(e){
 var wasDrag=mapDrag;
 delete mapPointers[e.pointerId];
 if(Object.keys(mapPointers).length===0){
  if(wasDrag&&wasDrag.p&&!wasDrag.moved){
   var p=cvPos(e),best=null,bd=1e9;
   CITYDATA.forEach(function(c){
    var q=isoP(c.cx,c.cy);var d=(q[0]-p[0])*(q[0]-p[0])+(q[1]-p[1])*(q[1]-p[1]);
    if(d<bd){bd=d;best=c;}
   });
   if(best&&bd<9000){
    mapFocus=best.name;setInfo(best.name);
    var q2=isoP(best.cx,best.cy);
    mapTarget={x:mapPan.x+(MAPW/2-q2[0])*0.55,y:mapPan.y+(MAPH/2-40-q2[1])*0.55,
     z:Math.max(mapZoom,1.35)};
   }
  }
  mapDrag=null;
 }
}
cv.addEventListener('pointerup',endPointer);
cv.addEventListener('pointercancel',endPointer);
cv.addEventListener('wheel',function(e){
 e.preventDefault();
 mapZoom=Math.max(0.65,Math.min(2.6,mapZoom*(e.deltaY<0?1.12:0.89)));
 mapTarget=null;
},{passive:false});
$('mapLayerBtn').addEventListener('click',function(){
 mapLayer=mapLayer==='gdp'?'petition':(mapLayer==='petition'?'eco':'gdp');
 this.textContent='图层·'+(mapLayer==='gdp'?'经济':(mapLayer==='petition'?'信访':'环保'));
});
$('mapDayBtn').addEventListener('click',function(){
 mapDay=mapDay==='day'?'dusk':(mapDay==='dusk'?'night':'day');
 this.textContent=mapDay==='day'?'☀️ 白天':(mapDay==='dusk'?'🌇 黄昏':'🌙 夜晚');
});
$('mapResetBtn').addEventListener('click',function(){
 mapTarget={x:0,y:0,z:1};mapFocus=cur;setInfo(cur);
});
$('mapVisit').addEventListener('click',function(){cancelAnimationFrame(mapAnim);mapAnim=null;panelVisit();});
$('map2d').addEventListener('click',function(){
 cancelAnimationFrame(mapAnim);mapAnim=null;
 showSheet('<div class="kicker">江州省地图</div><h2>🗂️ 行政区划图</h2>'+
  '<div class="mapbox">'+mapSVG(cur,true)+'</div>'+
  '<div class="cityinfo" id="cityInfo"><b>'+cur+'</b><br>'+cityBrief(cur)+'</div>'+panelClose());
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-city]'),function(el){
  el.addEventListener('click',function(){
   var n=el.getAttribute('data-city'),c=cityByName(n);
   $('cityInfo').innerHTML='<b>'+n+'</b>'+(c.capital?'（省会）':'')+(n===cur?' · ◆ 你的现任职地':'')+'<br>'+cityBrief(n);
  });
 });
});
}
var VISITS=[
{id:'night',i:'🌙',n:'夜访群众',place:'城中村出租屋',who:'rival',stages:[
 ['打听情况','你换上便装走进城中村，小卖部老板娘欲言又止。',['买瓶水慢慢聊','亮明身份直接问']],
 ['摸清底数','原来片区排水和路灯问题拖了三年，群众意见很大。',['连夜协调市政部门','记录在案，回去研究']],
 ['见面抉择','群众代表握着你的手：领导，这次是真的吗？',['当场承诺限期解决','先解决一半，留个尾巴']]],
 fx:[{loyal:5,exp:3},{loyal:2,cap:2}]},
{id:'biz',i:'🏭',n:'拜访企业',place:'工业园区',who:'leader',stages:[
 ['打听情况','企业负责人诉苦：审批慢、用工难、订单不稳。',['逐项记录，专班跟进','先听听再说']],
 ['引荐对接','你把人社、金融部门负责人请到企业现场办公。',['一企一策解难题','开协调会走流程']],
 ['见面抉择','企业提出扩大投资，但希望政策再优惠些。',['政策范围内全力支持','超规格承诺先拿下']]],
 fx:[{exp:6,net:3},{exp:7,babi:5,clean:-3}]},
{id:'oldcadre',i:'🧓',n:'走访老干部',place:'老干部活动中心',who:'elder',stages:[
 ['打听情况','老干部们对年轻干部作风颇有微词。',['虚心倾听，逐条回应','汇报近年工作成绩']],
 ['引荐座谈','座谈会上，老同志讲起当年的奋斗故事。',['认真记录，请教经验','听听就好']],
 ['见面抉择','一位老领导私下提醒你注意身边人。',['铭记在心，回去自查','觉得是危言耸听']]],
 fx:[{loyal:4,cap:3,rM:4},{loyal:1,amb:1}]},
{id:'elder',i:'🏠',n:'寻访老领导',place:'老领导家中',who:'elder',stages:[
 ['打听情况','老领导身体欠佳，家里冷清。',['带营养品探望，陪聊家常','汇报工作，请示指点']],
 ['引荐人脉','老领导提起几位老部下，说可以引荐。',['感激接受，登门拜访','婉拒，不想欠人情']],
 ['见面抉择','老领导问起你的下一步打算。',['坦诚汇报，听取意见','含糊其辞，报喜不报忧']]],
 fx:[{rM:6,net:4,amb:2},{rM:1}]},
{id:'whistle',i:'📮',n:'寻访举报人',place:'举报人住处',who:'discipline',stages:[
 ['打听情况','举报人情绪激动，说材料递了多次没回音。',['耐心倾听，登记线索','劝他走正规渠道']],
 ['核实线索','你暗中核实，发现线索基本属实。',['移交纪委依法核查','先压一压看看风向']],
 ['见面抉择','举报人问：你们会不会官官相护？',['郑重承诺，一查到底','打官腔安抚']]],
 fx:[{clean:5,loyal:5,rJ:4},{babi:5,loyal:-4}]},
{id:'province',i:'🏛️',n:'跑省城厅局',place:'省直机关大楼',who:'org',stages:[
 ['打听情况','项目资金申报窗口即将关闭，竞争激烈。',['带齐材料，逐个处室汇报','托关系打招呼']],
 ['引荐对接','处长对你们的项目很感兴趣，但名额有限。',['用数据和成效说话','饭局加深感情']],
 ['见面抉择','厅领导点头：回去等通知吧。',['回去抓紧完善方案','觉得稳了，放松下来']]],
 fx:[{exp:6,net:4,rO:3},{net:3,babi:4}]},
{id:'expert',i:'🎓',n:'拜访专家学者',place:'江州大学',who:'org',stages:[
 ['打听情况','教授团队的研究成果正愁转化落地。',['邀请到本地考察合作','客套寒暄一番']],
 ['引荐对接','校地合作意向达成，教授愿意带团队来。',['签约共建研究院','先挂个牌子再说']],
 ['见面抉择','教授提出人才待遇要求不低。',['政策范围内全力保障','觉得太贵，搁置']]],
 fx:[{cap:5,exp:5,net:3},{cap:1}]},
{id:'poor',i:'❤️',n:'走访困难户',place:'偏远山村',who:'spouse',stages:[
 ['打听情况','老两口住着漏雨的土坯房，儿子在外打工。',['当场联系民政救助','记录情况回去研究']],
 ['引荐帮扶','帮扶干部和村干部都来了，危房改造排上日程。',['盯紧进度，定期回访','交办下去就不管了']],
 ['见面抉择','老人塞给你一篮鸡蛋，怎么推都推不掉。',['婉拒心意，留下慰问金','收下鸡蛋，回赠米面']]],
 fx:[{loyal:7,clean:3,happy:3},{loyal:3}]}
];
function panelVisit(){
ensureV4();
showSheet('<div class="kicker">寻访</div><h2>🧭 出发寻访</h2>'+
 '<p>寻访分三步跨回合推进：打听→引荐→见面抉择，每步耗 1 次行动，路上可能有随机遭遇。本月行动剩 '+S.acts+' 次。</p>'+
 '<div class="opts">'+VISITS.map(function(v){
  var st=S.visits[v.id]||0;
  return '<button class="opt" data-visit="'+v.id+'">'+v.i+' '+v.n+'<small>'+v.place+' · 进度 '+st+'/3'+(st>0?'（进行中）':'')+'</small></button>';
 }).join('')+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-visit]'),function(btn){
 btn.addEventListener('click',function(){
  var v=VISITS.filter(function(x){return x.id===btn.getAttribute('data-visit');})[0];
  showVisitStep(v);
 });
});
}
function showVisitStep(v){
if(S.over){toast('仕途已落幕');return;}
if(!spendAct())return;
ensureV4();
var stage=S.visits[v.id]||0;
var st=v.stages[stage];
var road='';
if(Math.random()<0.3){
 var enc=pick([
  '路上遇到堵车，你下车帮忙疏导，交警向你敬礼。',
  '半路下起雨，路边小店老板硬塞给你一把伞。',
  '司机走错了路，你顺路看了个计划外的点位，反而发现真问题。',
  '手机没信号，你和群众聊了一路，听到不少真话。']);
 road='<p style="color:#6B7686">🛣️ '+enc+'</p>';
 log('🧭 寻访路上：'+enc);
}
showSheet('<div class="kicker">寻访 · 第'+(stage+1)+'步/共3步</div>'+whoRow(v.who)+
 '<h2>'+v.i+' '+v.n+' · '+st[0]+'</h2><p>📍 '+v.place+'<br>'+st[1]+'</p>'+road+
 '<div class="opts">'+st[2].map(function(o,i){
  return '<button class="opt" data-vs="'+i+'">'+o+'</button>';}).join('')+'</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-vs]'),function(btn){
 btn.addEventListener('click',function(){
  var ix=+btn.getAttribute('data-vs');
  if(stage<2){
   S.visits[v.id]=stage+1;
   var sum=applyDelta(ix===0?{loyal:1,exp:1}:{cap:1});
   log('🧭 寻访「'+v.n+'」推进到第'+(stage+2)+'步。'+(sum?'（'+sum+'）':''),'good');
   hideSheet();afterChange();toast('🧭 寻访推进，下回合继续');
  }else{
   S.visits[v.id]=0;
   var fx=v.fx[ix]||v.fx[0];
   var sum2=applyDelta(fx);
   if(!S.memory)S.memory=[];
   S.memory.push({kind:'helped',place:v.place,person:PEOPLE[v.who].name,turn:S.turn});
   log('🧭 寻访「'+v.n+'」完成：'+st[2][ix]+'。'+(sum2?'（'+sum2+'）':''),'gold');
   hideSheet();afterChange();toast('🧭 寻访完成');
   maybeEvent(0.2);
  }
 });
});
}


// ===== v5: 重大项目 / 财政预算 / 政策 / 常委会 / 工作群深化 =====
var PROJPOOL=[
['产业园区扩园工程','🏭','image',60,24,10,3,'招商不及预期'],['新能源基地','🔋','image',85,30,12,4,'并网消纳'],
['老旧小区改造','🏘️','life',18,14,5,9,'居民意见不一'],['跨江大桥','🌉','image',120,36,14,6,'征地拆迁'],
['县医院新院区','🏥','life',26,20,6,10,'设备采购'],['职业教育园','🎓','life',22,18,6,8,'生源不足'],
['文旅古镇开发','🏮','image',35,22,9,6,'过度商业化'],['智慧城市平台','💻','image',28,16,8,3,'数据安全'],
['污水处理厂提标','💧','life',15,15,5,8,'邻避效应'],['高标准农田建设','🌾','life',12,12,5,9,'管护不到位'],
['冷链物流园','🚚','mixed',30,18,8,5,'运营亏损'],['科技企业孵化器','🧪','mixed',20,16,8,4,'入驻率低'],
['低空经济产业园','🛩️','image',45,24,11,3,'空域审批'],['养老服务中心','🧓','life',10,12,4,10,'运营补贴'],
['体育中心','🏟️','image',55,26,10,5,'赛后利用'],['市图书馆新馆','📚','life',16,18,5,8,'藏书经费'],
['棚改安置房','🏠','life',70,28,8,10,'回迁安置'],['工业污水治理','🏭','life',24,18,6,8,'企业偷排'],
['乡村振兴示范带','🌻','life',14,14,6,9,'同质化建设'],['数字政府平台','🖥️','mixed',18,14,7,4,'系统重复建设'],
['城市快速路','🛣️','image',95,30,12,5,'拆迁补偿'],['综合保税区','📦','image',65,26,11,4,'外贸波动']];
var POLICIES=[
['人才引进新政','🎓','talent',{cap:0.5,net:0.4},'人才'],['营商环境优化','💼','biz',{exp:0.5,net:0.3},'县域经济'],
['环保限产整治','🌿','green',{clean:0.3,loyal:0.3,exp:-0.2},'双碳'],['房地产调控','🏠','house',{loyal:0.4,amb:-0.2},'民生'],
['生育支持政策','👶','birth',{happy:0.5,loyal:0.3},'银发经济'],['养老服务提升','🧓','elder',{loyal:0.5,happy:0.3},'银发经济'],
['数字经济扶持','💻','digital',{cap:0.5,exp:0.4},'数字经济'],['文旅消费券','🎟️','tour',{loyal:0.4,net:0.3},'县域经济'],
['农业补贴加码','🌾','agri',{loyal:0.5,exp:0.2},'县域经济'],['安全生产整治','🦺','safety',{exe:0.5,clean:0.2},'民生'],
['基层减负','📉','burden',{exe:0.4,health:0.4},'民生'],['清廉机关建设','🪷','clean',{clean:0.6,loyal:0.2},'双碳'],
['低空经济试点','🛩️','lowalt',{exp:0.6,amb:0.3},'低空经济'],['新能源产业扶持','🔋','newenergy',{exp:0.6,cap:0.3},'双碳']];
var WINDS=['双碳','数字经济','低空经济','银发经济','县域经济','民生'];
var BUDGETCATS=[['minsheng','🏠 民生保障',30],['jijian','🏗️ 基础设施',25],['zhaoshang','🏭 招商引资',15],
['wewen','🛡️ 维稳信访',10],['jiaoyu','🎓 教育医疗',12],['zhaiwu','💳 债务还本付息',8]];
function ensureV5(){
if(!S)return;
if(!S.projects)S.projects=[];
if(!S.projDone)S.projDone=[];
if(!S.budget)S.budget={year:curYear(),alloc:{minsheng:30,jijian:25,zhaoshang:15,wewen:10,jiaoyu:12,zhaiwu:8},
 debt:35,landDep:40,adjusted:false,rev:null,finalReport:null};
if(!S.policies)S.policies=[];
if(!S.wind)S.wind={tag:pick(WINDS),until:S.turn+ri(24,36)};
if(!S.debts)S.debts=[];
if(!S.wxFeed)S.wxFeed=[];
if(S.wxUrgent===undefined)S.wxUrgent=null;
if(S.budgetDue===undefined)S.budgetDue=false;
if(!S.committee)S.committee=null;
}
function pushWx(who,msg,conv){
ensureV5();
var c=conv||(who==='spouse'?'family':(who==='discipline'?'discipline':'work'));
if(typeof wxPushMsg==='function')wxPushMsg(c,who,msg);
S.wxFeed.unshift({who:who,msg:msg,t:curYear()+'年'+curMonth()+'月'});
if(S.wxFeed.length>24)S.wxFeed.length=24;
}
function projPromoBonus(){
ensureV5();
var b=S.projDone.reduce(function(a,p){return a+(p.kind==='image'?1.6:(p.kind==='life'?1.0:1.3));},0);
return Math.round(clamp(b,0,9)*10)/10;
}
function budgetRevenue(){
ensureV5();
var base=[2,3,4,6,9,14,20,45,70,160,260][S.rank];
var cycle=0.65+Math.random()*0.65;
var land=base*(S.budget.landDep/100)*cycle;
var rev={tax:Math.round(base*0.55*10)/10,land:Math.round(land*10)/10,
 transfer:Math.round(base*0.28*10)/10,special:Math.round(base*(0.08+Math.random()*0.14)*10)/10,cycle:Math.round(cycle*100)/100};
rev.total=Math.round((rev.tax+rev.land+rev.transfer+rev.special)*10)/10;
return rev;
}
function v5Monthly(){
ensureV5();
var m=curMonth();
// 政策风口轮换
if(S.turn>=S.wind.until){
 S.wind={tag:pick(WINDS),until:S.turn+ri(24,36)};
 log('🧭 上级导向出现新风口：「'+S.wind.tag+'」成为未来两三年的重点方向，契合政策加成翻倍。','gold');
 pushWx('leader','上级最新导向：'+S.wind.tag+'，各单位结合实际抓好落实。');
}
// 政策月度效果
S.policies.forEach(function(pid){
 var pol=POLICIES.filter(function(p){return p[2]===pid;})[0];
 if(!pol)return;
 var mul=pol[4]===S.wind.tag?2:1;
 var d={};for(var k in pol[3])d[k]=pol[3][k]*mul;
 applyDelta(d);
 if(mul===1&&Math.random()<0.05)log('🔍 政策「'+pol[0]+'」与当前导向不完全契合，督查组提醒注意节奏。');
});
// 财政月度演化
var a=S.budget.alloc;
S.budget.debt=clamp(S.budget.debt+(a.jijian+a.zhaoshang-40)*0.05-a.zhaiwu*0.09+ri(-1,1)*0.3,5,170);
if(a.minsheng<22&&Math.random()<0.4)log('📣 民生投入偏低，12345热线工单量明显上升。','bad');
if(a.zhaoshang>=22&&Math.random()<0.3)log('🏭 招商经费充足，又有两家企业来考察选址。','good');
if(S.budget.debt>90&&Math.random()<0.35){
 log('⚠️ 债务率 '+Math.round(S.budget.debt)+'%，上级财政部门约谈化债进度，新增项目从严控制。','bad');
 pushWx('leader','财政化债是硬任务，债务率必须压下来。');
}
if(S.budget.debt>120&&Math.random()<0.3){
 var hs=applyDelta({exp:-2,amb:-2});
 log('🧊 债务压力传导，几个项目拨款延迟，施工方开始催款。'+(hs?'（'+hs+'）':''),'bad');
}
// 已完工项目长期见效
if(S.projDone.length&&Math.random()<0.5){
 var pd=pick(S.projDone);
 applyDelta(pd.kind==='life'?{loyal:1}:{exp:1});
}
// 在建项目推进
S.projects.forEach(function(p){
 if(p.stage!=='build')return;
 var speed=100/p.months;
 if(S.budget.debt>120)speed*=0.5;
 if(a.jijian>=30)speed*=1.15;
 p.progress=Math.min(100,p.progress+speed*(0.8+Math.random()*0.45));
 p.quality=clamp(p.quality+ri(-2,2),30,100);
 if(!p.problem&&Math.random()<0.3){
  p.problem=pick(['征地受阻','资金链紧张','施工安全隐患','环保督察发现问题','原材料涨价','群众投诉施工扰民']);
  log('🏗️ 项目「'+p.name+'」遇到问题：'+p.problem+'，需在项目面板处置。','bad');
  pushWx('rival','听说'+p.name+'那边出状况了？需要帮忙协调吗。');
 }
 if(p.progress>=100){p.stage='accept';log('🏁 项目「'+p.name+'」主体完工，等待验收审计。','gold');
  pushWx('leader',p.name+'完工了，验收审计要经得起检验。');}
});
// 人情债到期
S.debts=S.debts.filter(function(d){
 if(S.turn>d.due+3){
  var s=applyDelta({net:-5,amb:-3});
  log('🤝 你欠'+d.name+'的人情（'+d.what+'）逾期未兑现，对方很失望，圈子里传开了。'+(s?'（'+s+'）':''),'bad');
  return false;
 }
 if(S.turn===d.due)log('🤝 提醒：你曾承诺'+d.name+'「'+d.what+'」，该兑现了（常委会面板可办）。');
 return true;
});
// 工作群催办与晒成绩
if(S.wxUrgent&&!S.wxUrgent.done&&S.turn>S.wxUrgent.turn){
 var us=applyDelta({rL:-4,exe:-1});
 log('📱 领导在工作群@你催办，你迟迟未回，领导很不满意。'+(us?'（'+us+'）':''),'bad');
 S.wxUrgent=null;
}
if(!S.wxUrgent&&Math.random()<0.25){
 S.wxUrgent={turn:S.turn,who:'leader',done:false,
  msg:pick(['@你 重点工作进展怎么样了？今天下班前报一下。','@你 明天调研的点位再确认一遍，不能出岔子。','@你 群众反映的问题核实了吗？给我一个说法。'])};
 pushWx('leader',S.wxUrgent.msg);
 log('📱 工作群里领导@你催办，记得本月内回复。');
}
if(Math.random()<0.16){
 var cs=applyDelta({amb:2});
 log('📱 同事在工作群晒出新成绩，群里一片点赞，你默默攥紧了拳头。'+(cs?'（'+cs+'）':'')); 
 pushWx('rival','刚拿到全省先进个人，感谢组织培养🙏');
}
// 年初预算 / 年终决算
if(m===1){S.budget.year=curYear();S.budget.adjusted=false;S.budget.rev=budgetRevenue();S.budgetDue=true;}
if(m===12){
 var rev=S.budget.rev||budgetRevenue();
 S.budget.finalReport={year:curYear(),rev:rev,debt:Math.round(S.budget.debt),
  alloc:Object.assign({},S.budget.alloc)};
}
}
// ---------- 重大项目 ----------
function panelProjects(){
ensureV5();
var act=S.projects.map(function(p,i){
 var stageName={fund:'融资阶段',bid:'招投标阶段',build:'建设中 '+Math.round(p.progress)+'%',accept:'待验收审计'}[p.stage];
 return '<div class="relcard" style="margin-bottom:9px;align-items:flex-start"><div style="flex:1">'+
  '<div class="rn">'+p.icon+' '+p.name+' <span class="tag '+(p.kind==='image'?'hot':(p.kind==='life'?'calm':'net'))+'">'+
  (p.kind==='image'?'形象工程':(p.kind==='life'?'民生工程':'产业项目'))+'</span></div>'+
  '<div class="rt">总投资 '+p.invest+' 亿 · 周期 '+p.months+' 月 · '+stageName+' · 质量 '+Math.round(p.quality)+'</div>'+
  (p.stage==='build'?'<div class="facbar"><div class="facfill" style="width:'+Math.round(p.progress)+'%;background:#e08a1e"></div></div>':'')+
  (p.problem?'<div class="rt" style="color:#a81e24">⚠️ 当前问题：'+p.problem+'</div>':'')+
  '<div class="opts" style="margin-top:7px"><button class="opt" data-proj="'+i+'" style="padding:10px 14px;font-size:13.5px">'+
  ({fund:'💰 制定融资方案',bid:'📑 组织招投标',build:'🔧 处置/督导项目',accept:'✅ 组织验收审计'}[p.stage])+'</button></div></div></div>';
}).join('');
var done=S.projDone.length?'<p style="margin-top:8px">🏆 已完工见效：'+S.projDone.map(function(p){return p.icon+p.name;}).join('、')+
 '（晋升加成 +'+projPromoBonus()+'%）</p>':'';
var pool=PROJPOOL.filter(function(t){
 return !S.projects.some(function(p){return p.name===t[0];})&&
  !S.projDone.some(function(p){return p.name===t[0];});
});
showSheet('<div class="kicker">重大项目</div><h2>🏗️ 项目全周期管理</h2>'+
 '<p>在建/推进中 <b>'+S.projects.length+'/3</b> 个 · 债务率 '+Math.round(S.budget.debt)+'%'+
 (S.budget.debt>90?'（⚠️ 化债压力大，新项目从严）':'')+' · 本月行动剩 '+S.acts+' 次<br>'+
 '形象工程见效快、升官加成大，烂尾追责重；民生工程慢，但口碑稳、群众记好。</p>'+
 (act||'<p>暂无推进中项目，从下面选一个立项。</p>')+done+
 '<h2 style="margin-top:16px;font-size:16px">📋 可立项项目库</h2>'+
 '<div class="postlist">'+pool.map(function(t,i){
  return '<button class="post" data-newproj="'+i+'"><span class="no">'+t[1]+'</span><span>'+
   '<span class="pt">'+t[0]+'</span><span class="tag '+(t[2]==='image'?'hot':(t[2]==='life'?'calm':'net'))+'">'+
   (t[2]==='image'?'形象':(t[2]==='life'?'民生':'产业'))+'</span>'+
   '<div class="pd">投资 '+t[3]+' 亿 · 周期 '+t[4]+' 月 · 政绩+'+t[5]+' 口碑+'+t[6]+' · 风险：'+t[7]+
   (t[3]>=25?' · 需常委会审议':'')+'</div></span></button>';
 }).join('')+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-proj]'),function(btn){
 btn.addEventListener('click',function(){projStep(S.projects[+btn.getAttribute('data-proj')]);});
});
Array.prototype.forEach.call(document.querySelectorAll('[data-newproj]'),function(btn){
 btn.addEventListener('click',function(){
  var t=pool[+btn.getAttribute('data-newproj')];
  if(S.projects.length>=3){toast('同时最多推进3个项目，先完工一个再说');return;}
  if(S.over){toast('仕途已落幕');return;}
  var start=function(){
   S.projects.push({name:t[0],icon:t[1],kind:t[2],invest:t[3],months:t[4],ach:t[5],rep:t[6],risk:t[7],
    stage:'fund',progress:0,quality:ri(62,82),problem:null,bid:null,fund:null,city:S.city||'江州市'});
   log('🏗️ 项目「'+t[0]+'」立项，总投资 '+t[3]+' 亿元，进入融资阶段。','gold');
   history('立项'+t[0]);
   pushWx('leader',t[0]+'立项了，这是今年的重点工程，盯紧点。');
   hideSheet();afterChange();toast('🏗️ '+t[0]+' 已立项');
  };
  if(t[3]>=25)showCommittee('重大项目立项：'+t[0]+'（投资'+t[3]+'亿）',function(pass){
   if(pass)start();else{var s=applyDelta({amb:-3,net:-2});
    log('🗳️ 常委会否决了「'+t[0]+'」立项。'+(s?'（'+s+'）':''),'bad');hideSheet();afterChange();}
  },t[2]==='image'?14:6);
  else start();
 });
});
}
function projStep(p){
if(!p)return;
if(p.stage==='fund'){
 showSheet('<div class="kicker">项目融资</div><h2>'+p.icon+' '+p.name+'</h2>'+
  '<p>总投资 '+p.invest+' 亿元。钱从哪来，决定债务与风险：财政出资稳但吃预算，专项债加杠杆，社会资本可能附带利益输送。</p>'+
  '<div class="opts">'+
  '<button class="opt" data-fund="fiscal">🏛️ 财政为主（财政70%/专项债30%）<small>债务率小涨，干干净净</small></button>'+
  '<button class="opt" data-fund="bond">💳 专项债为主（专项债70%）<small>上得快，债务率明显上升</small></button>'+
  '<button class="opt" data-fund="social">🤝 社会资本为主（PPP模式）<small>财政压力小，但企业诉求多，埋把柄风险</small></button>'+
  '</div>'+panelClose());
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-fund]'),function(btn){
  btn.addEventListener('click',function(){
   p.fund=btn.getAttribute('data-fund');p.stage='bid';
   var d={};
   if(p.fund==='fiscal'){S.budget.debt=clamp(S.budget.debt+3,5,170);d={clean:2};}
   if(p.fund==='bond'){S.budget.debt=clamp(S.budget.debt+9,5,170);d={exp:2};}
   if(p.fund==='social'){S.budget.debt=clamp(S.budget.debt+2,5,170);d={babi:ri(3,6),net:3};}
   var sum=applyDelta(d);
   log('💰 「'+p.name+'」融资方案确定，债务率升至 '+Math.round(S.budget.debt)+'%。'+(sum?'（'+sum+'）':''),'gold');
   hideSheet();afterChange();toast('💰 融资到位，进入招投标');
  });
 });
 return;
}
if(p.stage==='bid'){
 showSheet('<div class="kicker">招投标</div><h2>'+p.icon+' '+p.name+'</h2>'+
  '<p>施工招标在即。一家关系户企业私下递话，希望「关照一下」，承诺事后感谢。</p>'+
  '<div class="opts">'+
  '<button class="opt" data-bid="clean">⚖️ 规范招标，专家评审<small>质量有保障，廉洁↑</small></button>'+
  '<button class="opt" data-bid="favor">🤐 照顾关系户中标<small>人脉资金来得快，把柄大埋、质量堪忧</small></button>'+
  '<button class="opt" data-bid="low">💸 低价中标优先<small>省钱，但质量风险高</small></button>'+
  '</div>'+panelClose());
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-bid]'),function(btn){
  btn.addEventListener('click',function(){
   p.bid=btn.getAttribute('data-bid');p.stage='build';
   var d={};
   if(p.bid==='clean'){p.quality=clamp(p.quality+12,30,100);d={clean:3,rJ:2};}
   if(p.bid==='favor'){p.quality=clamp(p.quality-16,30,100);d={babi:ri(7,11),money:ri(2,5),net:3};}
   if(p.bid==='low'){p.quality=clamp(p.quality-9,30,100);d={exp:2};}
   var sum=applyDelta(d);
   log('📑 「'+p.name+'」招投标完成，施工单位进场开工。'+(sum?'（'+sum+'）':''),'gold');
   pushWx('rival',p.name+'开工了，工地塔吊都立起来了，排场不小。');
   hideSheet();afterChange();toast('🏗️ 开工建设');
  });
 });
 return;
}
if(p.stage==='build'){
 if(!p.problem){toast('项目推进顺利，进度 '+Math.round(p.progress)+'%，等完工验收');return;}
 showSheet('<div class="kicker">项目处置</div><h2>'+p.icon+' '+p.name+'</h2>'+
  '<p>当前问题：<b>'+p.problem+'</b> · 进度 '+Math.round(p.progress)+'% · 质量 '+Math.round(p.quality)+'</p>'+
  '<div class="opts">'+
  '<button class="opt" data-fix="hard">🔧 亲自督导，依法依规解决<small>耗1次行动，质量↑ 口碑↑</small></button>'+
  '<button class="opt" data-fix="money">💰 追加资金摆平<small>耗1次行动，债务率↑ 进度↑</small></button>'+
  '<button class="opt" data-fix="hide">🤐 先压一压，瞒报进度<small>把柄↑，验收审计时可能爆雷</small></button>'+
  '</div>'+panelClose());
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-fix]'),function(btn){
  btn.addEventListener('click',function(){
   var m=btn.getAttribute('data-fix');
   if(m!=='hide'&&!spendAct())return;
   var d={};
   if(m==='hard'){p.quality=clamp(p.quality+7,30,100);d={loyal:3,exp:3,health:-2};}
   if(m==='money'){S.budget.debt=clamp(S.budget.debt+4,5,170);p.progress=Math.min(100,p.progress+12);d={exp:2};}
   if(m==='hide'){p.quality=clamp(p.quality-8,30,100);p.hidden=true;d={babi:ri(4,7)};}
   var prob=p.problem;p.problem=null;
   var sum=applyDelta(d);
   log('🔧 「'+p.name+'」问题（'+prob+'）已处置。'+(sum?'（'+sum+'）':''),'good');
   hideSheet();afterChange();
  });
 });
 return;
}
if(p.stage==='accept'){
 var auditP=S.st.clean>=85?2:clamp(4+S.babi*0.55+(p.bid==='favor'?26:0)+(p.hidden?18:0)+(100-p.quality)*0.35-(S.st.clean-60)*0.3,2,88);
 showSheet('<div class="kicker">验收审计</div><h2>'+p.icon+' '+p.name+'</h2>'+
  '<p>主体完工，质量评分 '+Math.round(p.quality)+'。审计组进场，查出重大问题概率约 <b>'+Math.round(auditP)+'%</b>'+
  (S.st.clean>=85?'（你廉洁过硬，审计以规范提升为主）':'（与把柄、招标规范、工程质量联动）')+'。</p>'+
  '<div class="opts"><button class="opt primary" id="acceptGo">组织验收审计</button></div>'+panelClose());
 bindClose();
 $('acceptGo').addEventListener('click',function(){
  S.projects=S.projects.filter(function(x){return x!==p;});
  if(Math.random()*100<auditP){
   var bad=p.quality<55||p.bid==='favor';
   if(bad&&Math.random()<0.45){
    var s1=applyDelta({exp:-6,amb:-6,loyal:-5});
    log('🧨 「'+p.name+'」验收发现重大质量问题，项目烂尾问责，相关责任人被处理。'+(s1?'（'+s1+'）':''),'bad');
    history(p.name+'烂尾问责');
    save();render();
    showResult('问责通报','🧨 项目烂尾问责','「'+p.name+'」质量问题触目惊心，审计移交纪委核查。'+
     (S.st.clean>=85?'你个人廉洁无问题，以领导责任处分、降职风险为主，不涉及落马。':'你的把柄与廉洁状况，将决定核查走向。'),s1,
     function(){showDiscipline('项目审计核查','审计移交的问题线索指向「'+p.name+'」决策与招投标环节，纪委启动核查。',6);});
    return;
   }
   var s2=applyDelta({exp:-3,amb:-3});
   S.projDone.push({name:p.name,icon:p.icon,kind:p.kind});
   log('⚠️ 「'+p.name+'」验收通过但审计指出问题，限期整改。'+(s2?'（'+s2+'）':''),'bad');
   save();render();
   showResult('验收结果','⚠️ 带问题通过','审计发现程序瑕疵，项目勉强验收，整改台账挂账督办。',s2);
   return;
  }
  var gain={exp:p.ach,loyal:p.rep,amb:p.kind==='image'?4:2,net:2};
  if(p.kind==='life')gain.clean=2;
  var s3=applyDelta(gain);
  S.projDone.push({name:p.name,icon:p.icon,kind:p.kind});
  log('🎉 「'+p.name+'」验收审计顺利通过，正式投用见效！'+(s3?'（'+s3+'）':''),'gold');
  history(p.name+'建成投用');
  pushWx('leader',p.name+'建成投用，群众反响很好，辛苦了。');
  if(p.kind==='life')log('🧧 群众代表送来锦旗：「为民办实事的好干部」。','gold');
  save();render();
  showNews(p.name+'建成投用，群众点赞','江州新闻 · 民生工程',
   '备受关注的'+p.name+'今日正式投用。'+esc(S.name)+'在验收现场表示，要把好事办好、实事办实。');
 });
 return;
}
}
// ---------- 财政预算 ----------
function panelBudget(){
ensureV5();
if(!S.budget.rev)S.budget.rev=budgetRevenue();
var rev=S.budget.rev,a=S.budget.alloc;
var total=BUDGETCATS.reduce(function(s,c){return s+a[c[0]];},0);
var rows=BUDGETCATS.map(function(c){
 return '<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;align-items:center;font-size:14px">'+
  '<b>'+c[1]+'</b><span><button class="chip" data-bdec="'+c[0]+'" style="padding:4px 12px">−</button> '+
  '<b>'+a[c[0]]+'%</b> <button class="chip" data-binc="'+c[0]+'" style="padding:4px 12px">＋</button></span></div>'+
  '<div class="facbar"><div class="facfill" style="width:'+a[c[0]]*2.2+'%;background:#1d6fb8"></div></div></div>';
}).join('');
var fr=S.budget.finalReport;
showSheet('<div class="kicker">财政预算</div><h2>🧾 '+curYear()+' 年度预算</h2>'+
 '<p>财政收入约 <b>'+rev.total+' 亿元</b>：税收 '+rev.tax+' · 土地出让 '+rev.land+'（房地产周期系数 '+rev.cycle+'）· '+
 '转移支付 '+rev.transfer+' · 上级专项 '+rev.special+'<br>'+
 '债务率 <b style="color:'+(S.budget.debt>90?'#a81e24':'#147a3f')+'">'+Math.round(S.budget.debt)+'%</b> · 土地财政依赖度 '+S.budget.landDep+'%<br>'+
 '支出分配合计 '+total+'%'+(total!==100?'（⚠️ 需调至100%）':'')+'。民生投入低则信访多，招商投入高则项目机会多，基建拉债务、还本付息降债务。</p>'+
 rows+
 '<div class="opts">'+
 '<button class="opt" id="budgetSell">🏗️ 卖地增收<small>土地出让收入↑，依赖度↑，埋化债隐患</small></button>'+
 '<button class="opt" id="budgetAdjust" '+(S.budget.adjusted?'disabled':'')+'>🔄 年中预算调整'+
 (S.budget.adjusted?'（本年已调整）':'<small>追加民生/压减一般性支出，每年一次</small>')+'</button>'+
 (fr?'<button class="opt" id="budgetFinal">📊 查看 '+fr.year+' 年决算报告</button>':'')+
 '</div>'+panelClose());
bindClose();
function bindAdj(attr,delta){
 Array.prototype.forEach.call(document.querySelectorAll('['+attr+']'),function(btn){
  btn.addEventListener('click',function(){
   var k=btn.getAttribute(attr);
   a[k]=clamp(a[k]+delta,2,60);save();panelBudget();render();
  });
 });
}
bindAdj('data-binc',2);bindAdj('data-bdec',-2);
$('budgetSell').addEventListener('click',function(){
 var gain=Math.round(rev.total*0.08*10)/10;
 S.budget.landDep=clamp(S.budget.landDep+4,10,85);
 S.budget.rev.land=Math.round((S.budget.rev.land+gain)*10)/10;
 S.budget.rev.total=Math.round((S.budget.rev.total+gain)*10)/10;
 var s=applyDelta({exp:3});
 log('🏗️ 挂牌出让一宗商住用地，土地出让金增收 '+gain+' 亿元，土地依赖度升至 '+S.budget.landDep+'%。'+(s?'（'+s+'）':''),'gold');
 save();panelBudget();render();
});
var ba=$('budgetAdjust');
if(ba)ba.addEventListener('click',function(){
 if(S.budget.adjusted)return;
 showCommittee('年中预算调整方案',function(pass){
  if(pass){S.budget.adjusted=true;a.minsheng=clamp(a.minsheng+4,2,60);a.jijian=clamp(a.jijian-4,2,60);
   var s=applyDelta({loyal:3,exe:2});
   log('🧾 预算调整通过：追加民生、压减基建。'+(s?'（'+s+'）':''),'gold');}
  else log('🗳️ 预算调整方案被常委会否决。','bad');
  hideSheet();afterChange();
 },8);
});
var bf=$('budgetFinal');
if(bf)bf.addEventListener('click',function(){
 showSheet('<div class="kicker">财政决算</div><h2>📊 '+fr.year+' 年决算报告</h2>'+
  '<table class="apptable">'+
  '<tr><td class="k">收入总计</td><td>'+fr.rev.total+' 亿元（税收'+fr.rev.tax+' 土地'+fr.rev.land+' 转移支付'+fr.rev.transfer+' 专项'+fr.rev.special+'）</td></tr>'+
  BUDGETCATS.map(function(c){return '<tr><td class="k">'+c[1]+'</td><td>'+fr.alloc[c[0]]+'%</td></tr>';}).join('')+
  '<tr><td class="k">年末债务率</td><td>'+fr.debt+'%'+(fr.debt>90?'（⚠️ 超警戒线）':'（安全区间）')+'</td></tr>'+
  '<tr><td class="k">审计意见</td><td>'+(S.st.clean>=85?'预算执行规范，未发现违纪问题。':'个别项目程序需进一步规范。')+'</td></tr>'+
  '</table>'+panelClose());
 bindClose();
});
}
// ---------- 政策 ----------
function panelPolicies(){
ensureV5();
showSheet('<div class="kicker">政策工具箱</div><h2>📜 出台政策</h2>'+
 '<p>当前上级导向风口：<b>'+S.wind.tag+'</b>（契合政策加成翻倍）· 生效中 '+S.policies.length+'/3 项<br>'+
 '出台新政策需常委会表决；废止不耗行动。政策每月持续生效。</p>'+
 '<div class="postlist">'+POLICIES.map(function(p){
  var on=S.policies.indexOf(p[2])>=0;
  var fit=p[4]===S.wind.tag;
  return '<button class="post'+(on?' sel':'')+'" data-pol="'+p[2]+'"><span class="no">'+p[1]+'</span><span>'+
   '<span class="pt">'+p[0]+(on?'（生效中，点击废止）':'')+'</span>'+
   (fit?'<span class="tag hot">契合风口×2</span>':'<span class="tag">'+p[4]+'</span>')+
   '<div class="pd">月度效果：'+Object.keys(p[3]).map(function(k){return LABEL[k]+(p[3][k]>0?'↑':'↓');}).join(' ')+'</div></span></button>';
 }).join('')+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-pol]'),function(btn){
 btn.addEventListener('click',function(){
  var id=btn.getAttribute('data-pol');
  var pol=POLICIES.filter(function(p){return p[2]===id;})[0];
  var ix=S.policies.indexOf(id);
  if(ix>=0){S.policies.splice(ix,1);log('📜 废止政策「'+pol[0]+'」。');save();panelPolicies();render();return;}
  if(S.policies.length>=3){toast('同时生效政策上限3项，先废止一项');return;}
  showCommittee('出台政策：'+pol[0],function(pass){
   if(pass){S.policies.push(id);
    var s=applyDelta({loyal:pol[4]===S.wind.tag?3:1,amb:2});
    log('📜 政策「'+pol[0]+'」出台实施'+(pol[4]===S.wind.tag?'，正契合上级导向，上下一片叫好':'')+'。'+(s?'（'+s+'）':''),'gold');
    pushWx('leader',pol[0]+'出台了，抓好落实，做出江州特色。');
   }else log('🗳️ 政策「'+pol[0]+'」未获常委会通过。','bad');
   hideSheet();afterChange();
  },pol[4]===S.wind.tag?-4:8);
 });
});
}
// ---------- 常委会 ----------
function genCommittee(){
ensureV5();
var size=S.rank>=9?13:(S.rank>=7?11:(S.rank>=5?9:7));
var levelName=S.rank>=9?'省委常委会':(S.rank>=7?'市委常委会':(S.rank>=5?'县委常委会':'局党组会'));
var roles=['书记','副书记','常务副职','组织部长','纪委书记','宣传部长','政法委书记','统战部长','秘书长','军分区政委','分管经济常委','分管民生常委','常委'];
var facKeys=Object.keys(FACTIONS);
var members=[];
for(var i=0;i<size;i++){
 members.push({name:i===0?'江文澜':(i===1?'沈江河':rndName()),role:roles[i]||'常委',
  fac:facKeys[i%4],loyal:ri(30,90),revealed:false,
  color:pick(['#1d3a5f','#2e8b6e','#7a4a21','#b0526b','#333f4e','#a81e24'])});
}
return {levelName:levelName,members:members};
}
function memberStance(m,controversy){
var p=38+(S.unity-55)*0.35+(m.loyal-55)*0.3+(S.net-50)*0.15-(controversy||0);
if(S.faction&&S.faction.mine===m.fac)p+=13;
if(S.faction&&S.faction.mine&&S.faction.mine!==m.fac)p-=5;
p+=(S.faction? (S.faction.favor[m.fac]-50)*0.12:0);
return clamp(p,4,96);
}
function showCommittee(issue,cb,controversy){
ensureV5();genTeamIfNeeded();
if(!S.committee||S.committee.rank!==S.rank){S.committee=genCommittee();S.committee.rank=S.rank;}
var com=S.committee;
com.members.forEach(function(m){m.revealed=false;m.visited=false;});
var speechMul=0;
function drawCommittee(){
 var seats=com.members.map(function(m,i){
  var st=memberStance(m,controversy)+speechMul;
  var tend=m.revealed?(st>=58?'🟢 倾向支持':(st>=42?'🟡 态度中立':'🔴 倾向反对')):'⚪ 态度未知';
  return '<div class="relcard" style="margin-bottom:7px">'+avatarName(m.name,m.color,40)+
   '<div style="flex:1"><div class="rn">'+m.name+' · '+m.role+'</div>'+
   '<div class="rt">'+FACTIONS[m.fac].n+' · '+tend+(m.visited?' · 已拜访':'')+'</div></div>'+
   '<button class="chip" data-visitcom="'+i+'" style="padding:6px 10px;font-size:12px">拜访</button></div>';
 }).join('');
 var debts=S.debts.length?'<p style="margin-top:8px">🤝 人情债：'+S.debts.map(function(d,i){
   return d.name+'（'+d.what+'，'+(S.turn>d.due?'已逾期':'还剩'+(d.due-S.turn)+'月')+
   '）<button class="chip" data-debt="'+i+'" style="padding:3px 9px;font-size:11.5px">兑现</button>';
  }).join('；')+'</p>':'';
 showSheet('<div class="kicker">'+com.levelName+' · 会议室</div><h2>🗳️ 常委会审议</h2>'+
  '<p>议题：<b>'+esc(issue)+'</b><br>长桌两侧座位牌整齐，会前可逐个拜访常委摸态度、拉票（耗行动），也可承诺人情换支持。'+
  '本月行动剩 '+S.acts+' 次 · 班子团结度 '+Math.round(S.unity)+'</p>'+seats+debts+
  '<div class="opts">'+
  '<button class="opt" data-speech="strong">🎤 强势推进：势在必行<small>魄力高效果好，惹恼中立派</small></button>'+
  '<button class="opt" data-speech="data">📊 摆数据讲道理<small>能力高效果好，稳扎稳打</small></button>'+
  '<button class="opt" data-speech="soft">🤝 以退为进：充分酝酿<small>忠诚高效果好，团结度↑</small></button>'+
  '<button class="opt primary" id="comVote">进入表决（'+com.members.length+' 票，过半通过）</button>'+
  '</div>'+panelClose(),true);
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-visitcom]'),function(btn){
  btn.addEventListener('click',function(){
   var m=com.members[+btn.getAttribute('data-visitcom')];
   if(m.visited){toast('已经拜访过'+m.name+'了');return;}
   if(!spendAct())return;
   m.visited=true;m.revealed=Math.random()<0.85;
   m.loyal=clamp(m.loyal+ri(6,12),0,100);
   if(Math.random()<0.4){
    var what=pick(['其亲属岗位安排','分管领域项目倾斜','下次人事推荐支持','其老家道路硬化']);
    S.debts.push({name:m.name,what:what,due:S.turn+ri(6,12)});
    log('🤝 拜访'+m.name+'，对方暗示希望关照「'+what+'」，你记下了这笔人情债。');
   }else log('🤝 拜访'+m.name+'，沟通了议题，对方态度'+(memberStance(m,controversy)>=55?'积极':'保留')+'。');
   save();drawCommittee();render();
  });
 });
 Array.prototype.forEach.call(document.querySelectorAll('[data-debt]'),function(btn){
  btn.addEventListener('click',function(){
   var d=S.debts[+btn.getAttribute('data-debt')];
   S.debts.splice(+btn.getAttribute('data-debt'),1);
   var s=applyDelta({net:3,amb:1});
   log('🤝 兑现了对'+d.name+'的承诺（'+d.what+'），对方记在心里。'+(s?'（'+s+'）':''),'good');
   save();drawCommittee();render();
  });
 });
 Array.prototype.forEach.call(document.querySelectorAll('[data-speech]'),function(btn){
  btn.addEventListener('click',function(){
   var m=btn.getAttribute('data-speech');
   if(m==='strong')speechMul=S.st.grit>=65?9:-4;
   if(m==='data')speechMul=S.st.cap>=60?8:3;
   if(m==='soft'){speechMul=S.st.loyal>=60?7:3;S.unity=clamp(S.unity+3,0,100);}
   toast('🎤 发言完毕，常委们若有所思');
   drawCommittee();render();
  });
 });
 $('comVote').addEventListener('click',function(){
  var yes=0,idx=0;
  var rows=com.members.map(function(m){
   return '<div class="relcard" style="margin-bottom:7px" id="voteRow-'+m.name+'">'+avatarName(m.name,m.color,38)+
    '<div style="flex:1"><div class="rn">'+m.name+' · '+m.role+'</div><div class="rt voteState">等待表决…</div></div></div>';
  }).join('');
  showSheet('<div class="kicker">'+com.levelName+' · 表决中</div><h2>🗳️ '+esc(issue)+'</h2>'+
   '<div class="prob"><div class="cap">赞成票</div><div class="big" id="voteCount">0 / '+com.members.length+'</div></div>'+rows,true);
  var iv=setInterval(function(){
   if(idx>=com.members.length){
    clearInterval(iv);
    var pass=yes>com.members.length/2;
    setTimeout(function(){
     var s=pass?applyDelta({grit:2,amb:2,exp:2}):applyDelta({amb:-3,net:-2});
     S.unity=clamp(S.unity+(pass?2:-4),0,100);
     log('🗳️ '+com.levelName+'表决「'+issue+'」'+yes+':'+(com.members.length-yes)+(pass?' 通过':' 未通过')+'。'+(s?'（'+s+'）':''),pass?'gold':'bad');
     pushWx('leader',issue+'常委会表决结果：'+yes+'票赞成，'+(pass?'通过':'未通过')+'。');
     save();render();
     if(cb)cb(pass);
     else showResult('表决结果',pass?'✅ 审议通过':'❌ 审议未通过',
      '赞成 '+yes+' 票，反对 '+(com.members.length-yes)+' 票。'+(pass?'你的威信进一步树立。':'方案搁置，需要重新沟通酝酿。'),s);
    },650);
    return;
   }
   var m=com.members[idx++];
   var st=memberStance(m,controversy)+speechMul;
   var yesVote=Math.random()*100<st;
   if(yesVote)yes++;
   var row=document.getElementById('voteRow-'+m.name);
   if(row){var vs=row.querySelector('.voteState');
    if(vs)vs.innerHTML=yesVote?'<b style="color:#7ee2a0">✅ 赞成</b>':'<b style="color:#D64550">❌ 反对</b>';}
   var vc=$('voteCount');if(vc)vc.textContent=yes+' / '+com.members.length;
  },420);
 });
}
drawCommittee();
}
function panelCommittee(){
showCommittee(pick(['重大项目上马','人事调整方案','财政预算安排','土地出让计划','招商优惠政策','民生工程排序']),null,ri(4,12));
}
// ---------- 微信会话拆分 v8（工作群/家庭群/领导私聊/老同学/纪委提醒） ----------
var WXCONVS=[
{id:'work',name:'工作推进群',icon:'💼',color:'#1d6fb8',sub:'领导与同事 · 工作消息'},
{id:'family',name:'相亲相爱一家人',icon:'🏠',color:'#b0526b',sub:'配偶 · 孩子 · 父母'},
{id:'leader',name:'赵国梁',icon:'🧑‍💼',color:'#1d3a5f',sub:'直属领导 · 私聊'},
{id:'classmate',name:'老同学陈小军',icon:'🎓',color:'#2e8b6e',sub:'大学室友 · 私聊'},
{id:'discipline',name:'江州纪委监委',icon:'🛡️',color:'#333f4e',sub:'廉政提醒 · 公众号'}
];
var WXSCENE_CONV={leader:'leader',org:'work',rival:'work',spouse:'family',elder:'leader',discipline:'discipline'};
var WXEXTRA=[
{conv:'family',who:'spouse',msg:'周末孩子家长会，你能去吗？老师点名想见见你。',opts:[
 ['回：我去，提前把工作排开',{rS:5,happy:4,child:3},'孩子高兴得蹦起来。'],
 ['回：你先去，我尽量赶到',{rS:1,happy:1},'配偶回：好吧。'],
 ['回：工作忙，你去吧',{rS:-4,happy:-3,child:-2},'孩子有点失落。']]},
{conv:'family',who:'spouse',msg:'爸妈说想来城里住几天，看看孩子。',opts:[
 ['回：好啊，我去接他们',{rS:4,happy:5},'一家人热热闹闹。'],
 ['回：住酒店吧，家里挤',{rS:-2,happy:-1,money:-0.3},'爸妈有点见外。'],
 ['回：等忙完这阵再说',{rS:-3,happy:-2},'电话那头沉默了。']]},
{conv:'classmate',who:'classmate',msg:'老同学，听说你现在混得不错啊！周末同学聚会，来不来？',opts:[
 ['回：去！好久没聚了',{net:3,happy:3},'老同学情谊还在。'],
 ['回：看工作安排，尽量到',{net:1},'对方回：等你消息。'],
 ['回：忙，就不去了',{net:-2},'群里安静了。']]},
{conv:'classmate',who:'classmate',msg:'兄弟，我公司想投个标，你那边能不能帮忙说句话？',opts:[
 ['回：按规矩走流程，我帮你问政策',{clean:3,net:1},'老同学表示理解。'],
 ['回：这事我不方便插手',{clean:2,net:-2},'对方回了个「哦」。'],
 ['回：行，我打个招呼',{net:3,babi:5,clean:-3},'人情欠下了，把柄也留下了。']]},
{conv:'discipline',who:'discipline',msg:'【廉政提醒】严禁违规收送名贵特产和礼品礼金，严禁违规吃喝。',opts:[
 ['回复：收到，坚决执行',{rJ:4,clean:2},'廉政意识在线。'],
 ['转发到工作群并强调',{rJ:5,loyal:2},'传导到位。'],
 ['只看不回',{rJ:-1},'无事发生。']]}
];
function wxConvDef(id){for(var i=0;i<WXCONVS.length;i++)if(WXCONVS[i].id===id)return WXCONVS[i];return WXCONVS[0];}
function wxTimeLabel(turn){
 var y=2026+Math.floor((turn-1)/12),m=((turn-1)%12)+1;
 return y+'年'+m+'月';
}
function ensureWx(){
 ensureV5();
 if(!S.wxConvs){
  S.wxConvs={};
  WXCONVS.forEach(function(c){S.wxConvs[c.id]={msgs:[],unread:0};});
  // 迁移旧 wxFeed（新→旧存储）到工作群，恢复时间正序
  var feed=(S.wxFeed||[]).slice().reverse();
  feed.forEach(function(f){
   S.wxConvs.work.msgs.push({who:f.who,msg:f.msg,t:f.t||wxTimeLabel(S.turn),turn:S.turn});
  });
  // 各会话种子消息
  S.wxConvs.family.msgs.push({who:'spouse',msg:'路上注意安全，到了报个平安。',t:wxTimeLabel(S.turn),turn:S.turn});
  S.wxConvs.leader.msgs.push({who:'leader',msg:'最近状态不错，继续保持，有困难直接跟我说。',t:wxTimeLabel(S.turn),turn:S.turn});
  S.wxConvs.classmate.msgs.push({who:'classmate',msg:'老同学，好久不见！有空聚聚。',t:wxTimeLabel(S.turn),turn:S.turn});
  S.wxConvs.discipline.msgs.push({who:'discipline',msg:'【廉政提醒】请广大党员干部严守纪律规矩，筑牢廉洁防线。',t:wxTimeLabel(S.turn),turn:S.turn});
  if(!S.wxConvs.work.msgs.length)
   S.wxConvs.work.msgs.push({who:'org',msg:'各位同志，本月重点工作已下发，请抓好落实。',t:wxTimeLabel(S.turn),turn:S.turn});
  S.wxBadge=0;
 }
 if(S.wxSceneTurn==null)S.wxSceneTurn=0;
 wxSyncBadge();
}
function wxSyncBadge(){
 if(!S||!S.wxConvs)return;
 var n=0;
 WXCONVS.forEach(function(c){n+=S.wxConvs[c.id].unread||0;});
 S.wxBadge=n;
}
function wxPushMsg(conv,who,msg){
 if(!S)return;
 ensureWx();
 var box=S.wxConvs[conv]||S.wxConvs.work;
 box.msgs.push({who:who,msg:msg,t:wxTimeLabel(S.turn),turn:S.turn});
 if(box.msgs.length>60)box.msgs.splice(0,box.msgs.length-60);
 box.unread=(box.unread||0)+1;
 wxSyncBadge();
}
function wxWhoInfo(who){
 if(who==='classmate')return {name:'陈小军',title:'老同学',color:'#2e8b6e'};
 if(who==='me')return {name:S.name,title:'我',color:'#07c160'};
 return PEOPLE[who]||PEOPLE.leader;
}
function wxAvatar(who,size){
 if(who==='classmate'||who==='me'){
  var info=wxWhoInfo(who);
  return '<span class="avwrap" style="width:'+size+'px;height:'+size+'px;background:'+info.color+
   ';font-size:'+Math.round(size*0.42)+'px">'+esc(info.name.charAt(0))+'</span>';
 }
 return avatarHTML(who,size);
}
function wxEnsureScene(){
 ensureWx();
 if(S.wxSceneTurn===S.turn&&S.wxScene)return S.wxScene;
 var useExtra=Math.random()<0.4;
 var scene,conv;
 if(useExtra){
  scene=pick(WXEXTRA);conv=scene.conv;
 }else{
  scene=pick(WXSCENES);conv=WXSCENE_CONV[scene.who]||'work';
 }
 S.wxScene={conv:conv,who:scene.who,msg:scene.msg,opts:scene.opts,answered:false};
 S.wxSceneTurn=S.turn;
 wxPushMsg(conv,scene.who,scene.msg);
 save();
 return S.wxScene;
}
function panelWechat(){
 ensureWx();
 var scene=wxEnsureScene();
 var rows=WXCONVS.map(function(c){
  var box=S.wxConvs[c.id];
  var last=box.msgs[box.msgs.length-1];
  var prev=last?((last.who==='me'?'我：':wxWhoInfo(last.who).name+'：')+last.msg.replace('@你','@'+S.name)):'暂无消息';
  var nm=c.id==='leader'?PEOPLE.leader.name:c.name;
  return '<button class="wxrow" data-conv="'+c.id+'">'+
   '<span class="wic" style="background:'+c.color+'">'+c.icon+'</span>'+
   (box.unread?'<span class="wbdg">'+box.unread+'</span>':'')+
   '<span class="wmain"><span class="wname">'+esc(nm)+'<span class="wtime">'+(last?esc(last.t):'')+'</span></span>'+
   '<span class="wprev">'+esc(prev)+'</span></span></button>';
 }).join('');
 showSheet('<div class="kicker">微信</div><h2>💬 消息</h2>'+
  '<p style="font-size:13px;color:#6B7686">工作归工作，家庭归家庭——家属不会出现在工作群里。</p>'+
  '<div class="wxlist">'+rows+'</div>'+panelClose());
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-conv]'),function(btn){
  btn.addEventListener('click',function(){panelWxConv(btn.getAttribute('data-conv'));});
 });
}
function panelWxConv(convId){
 ensureWx();
 var scene=wxEnsureScene();
 var def=wxConvDef(convId);
 var box=S.wxConvs[convId];
 box.unread=0;wxSyncBadge();save();
 var msgs=box.msgs.slice().sort(function(a,b){return (a.turn||0)-(b.turn||0);});
 var html=msgs.map(function(m){
  var info=wxWhoInfo(m.who);
  var me=m.who==='me';
  return '<div class="wxmsg'+(me?' me':'')+'">'+wxAvatar(m.who,38)+
   '<div><div class="wxname">'+esc(info.name)+(me?'':' · '+esc(info.title))+' · '+esc(m.t||'')+'</div>'+
   '<div class="wxbubble">'+esc(String(m.msg).replace('@你','@'+S.name))+'</div></div></div>';
 }).join('');
 var extra='';
 if(convId==='work'&&S.wxUrgent&&!S.wxUrgent.done){
  extra+='<div class="opts" style="margin-top:8px"><button class="opt" id="wxUrgentReply">⚡ 立即回复领导催办<small>领导好感↑ 执行力↑</small></button></div>';
 }
 if(scene&&scene.conv===convId&&!scene.answered){
  extra+='<p style="margin-top:12px;font-size:12.5px;color:#6B7686">你怎么回复？（不耗行动）</p><div class="opts">'+
   scene.opts.map(function(o,i){return '<button class="opt" data-wx="'+i+'">'+esc(o[0])+'</button>';}).join('')+'</div>';
 }
 if(convId==='work'){
  extra+='<div class="opts"><button class="opt" id="wxRedGrab">🧧 抢工作群红包<small>手气红包，金额随机</small></button>'+
   '<button class="opt" id="wxRedSend">🧧 发个大红包活跃气氛（2万元）<small>人脉↑，但大额红包埋把柄</small></button></div>';
 }
 if(convId==='family'){
  extra+='<div class="opts"><button class="opt" id="wxFamRed">🧧 给家人发个红包（0.2万元）<small>家庭幸福↑ 配偶感情↑</small></button></div>';
 }
 var title=convId==='leader'?PEOPLE.leader.name:def.name;
 showSheet('<button class="wxback" id="wxBack">‹ 消息</button>'+
  '<div class="kicker" style="margin-top:6px">微信 · '+esc(def.sub)+'</div><h2>'+def.icon+' '+esc(title)+'</h2>'+
  '<div class="wxchat" id="wxChat">'+html+'</div>'+extra+panelClose());
 bindClose();
 var chat=$('wxChat');
 if(chat)chat.scrollTop=chat.scrollHeight;
 var sheet=$('sheet');
 if(sheet)sheet.scrollTop=sheet.scrollHeight;
 $('wxBack').addEventListener('click',function(){panelWechat();});
 var ur=$('wxUrgentReply');
 if(ur)ur.addEventListener('click',function(){
  S.wxUrgent.done=true;S.wxUrgent=null;
  box.msgs.push({who:'me',msg:'收到，马上汇报进展。',t:wxTimeLabel(S.turn),turn:S.turn});
  var s=applyDelta({rL:4,exe:2});
  log('📱 秒回领导催办并汇报进展，领导回了个大拇指。'+(s?'（'+s+'）':''),'good');
  save();render();toast('⚡ 已回复催办');panelWxConv(convId);
 });
 Array.prototype.forEach.call(document.querySelectorAll('[data-wx]'),function(btn){
  btn.addEventListener('click',function(){
   var o=scene.opts[+btn.getAttribute('data-wx')];
   scene.answered=true;
   box.msgs.push({who:'me',msg:o[0].replace(/^回：/,''),t:wxTimeLabel(S.turn),turn:S.turn});
   var sum=applyDelta(o[1]);
   log('💬 微信回复（'+def.name+'）：'+o[2]+(sum?'（'+sum+'）':''),'good');
   save();render();toast('💬 '+o[2]);panelWxConv(convId);
  });
 });
 var grab=$('wxRedGrab');
 if(grab)grab.addEventListener('click',function(){
  var amt=Math.round((0.01+Math.random()*0.6)*100)/100;
  var big=Math.random()<0.12;
  if(big){amt=ri(2,6);var s1=applyDelta({money:amt,babi:ri(3,6)});
   log('🧧 抢到企业老板的大红包 '+amt+' 万元，群里都看见了……'+(s1?'（'+s1+'）':''),'bad');
   save();render();toast('🧧 大红包 '+amt+' 万，有点烫手');panelWxConv(convId);return;}
  var s2=applyDelta({money:amt,happy:1});
  log('🧧 抢到红包 '+amt+' 万元，手气不错。'+(s2?'（'+s2+'）':''),'good');
  save();render();toast('🧧 抢到 '+amt+' 万元');panelWxConv(convId);
 });
 var send=$('wxRedSend');
 if(send)send.addEventListener('click',function(){
  if(S.money<2){toast('资金不够发大红包');return;}
  var s=applyDelta({money:-2,net:4,babi:ri(2,4),rR:2});
  log('🧧 你在工作群发了个大红包，群里瞬间沸腾，纪委的同志也在群里。'+(s?'（'+s+'）':''),'gold');
  save();render();toast('🧧 红包已发，群里沸腾');panelWxConv(convId);
 });
 var fam=$('wxFamRed');
 if(fam)fam.addEventListener('click',function(){
  if(S.money<0.2){toast('资金不够');return;}
  box.msgs.push({who:'me',msg:'🧧 红包：给家人的心意',t:wxTimeLabel(S.turn),turn:S.turn});
  var s=applyDelta({money:-0.2,happy:4,rS:3});
  log('🧧 你在家庭群发了个红包，家人很开心。'+(s?'（'+s+'）':''),'good');
  save();render();toast('🧧 家人收到红包啦');panelWxConv(convId);
 });
}


// ===== v6: 舆情 / 巡视 / 家族深化 / 成就图鉴 / 剧本挑战 / 构筑开局 =====
var TRAITS=[
{id:'biganzi',n:'✒️ 笔杆子',d:'能力+6，能力成长×1.6',init:{cap:6},mul:{cap:1.6}},
{id:'jiuliang',n:'🍶 酒量好',d:'人脉+4，人脉成长×1.3',init:{net:4},mul:{net:1.3}},
{id:'beijing2',n:'🏛️ 背景深厚',d:'人脉+10 野心+4 廉洁-3，考察概率+6%',init:{net:10,amb:4,clean:-3}},
{id:'yewu',n:'🔧 业务骨干',d:'执行力+7 经验+5，经验成长×1.4',init:{exe:7,exp:5},mul:{exp:1.4}},
{id:'qinglian2',n:'🪷 清廉自守',d:'廉洁+10，把柄累积×0.6',init:{clean:10},mul:{babi:0.6}},
{id:'bamian2',n:'🌀 八面玲珑',d:'人脉+8，人脉/忠诚成长×1.4',init:{net:8},mul:{net:1.4,loyal:1.4}},
{id:'zhixing',n:'🗣️ 直性子',d:'魄力+8 忠诚+5，人脉-5',init:{grit:8,loyal:5,net:-5}},
{id:'tiruo',n:'🤒 体弱多病',d:'健康-18，健康衰减加快',init:{health:-18}},
{id:'pinhan',n:'🌾 家境贫寒',d:'资金-6万，忠诚+6 魄力+4',init:{loyal:6,grit:4},money:-6},
{id:'mingxiao',n:'🎓 名校毕业',d:'能力+9，自带一个学位',init:{cap:9},degree:1},
{id:'jiceng',n:'🧱 基层历练',d:'经验+8 忠诚+6 执行力+4',init:{exp:8,loyal:6,exe:4}},
{id:'guiren',n:'🍀 贵人相助',d:'老领导好感+15 领导好感+8 人脉+6',init:{rM:15,rL:8,net:6}},
{id:'zhaohei',n:'🎯 招黑体质',d:'野心+5，但舆情种子概率大增',init:{amb:5}},
{id:'licai2',n:'📈 理财高手',d:'能力+3，存款每月自动增值',init:{cap:3}},
{id:'yanjiang',n:'🎤 演讲天才',d:'野心+6 人脉+5，舆情回应效果增强',init:{amb:6,net:5}},
{id:'laoshi',n:'🐂 老实人',d:'廉洁+8 忠诚+8，野心-8',init:{clean:8,loyal:8,amb:-8}},
{id:'jiyi',n:'🧠 记忆力强',d:'能力+5，经验成长×1.3',init:{cap:5},mul:{exp:1.3}},
{id:'shoucang',n:'🏺 嗜好收藏',d:'家庭幸福+8 资金-5万，收藏圈子易沾把柄',init:{happy:8},money:-5}
];
function traitById(id){for(var i=0;i<TRAITS.length;i++)if(TRAITS[i].id===id)return TRAITS[i];return null;}
function hasTrait(id){return !!(S&&S.traits&&S.traits.indexOf(id)>=0);}
var SCRIPTS=[
{id:'fupin',n:'🌾 扶贫县挂职',d:'挂职云山县副县长，2年内贫困发生率从12%降到2%以下',months:24,rank:5,unit:'丰原市云山县人民政府（挂职副县长）',city:'丰原市',
 goal:'贫困发生率降至2%以下',start:20,target:100,unitName:'脱贫进度',fmt:function(v){return '贫困发生率约 '+(12-(v-20)/80*10.5).toFixed(1)+'%';},
 acts:[['🏭 产业扶贫','引进扶贫车间与合作社',9,'exp'],['🚶 入户走访','逐户摸清致贫原因',7,'loyal'],['💰 争取资金','跑省市争取扶贫专项',8,'net'],['🛣️ 修路通水','基础设施补短板',8,'exe']],
 evs:['贫困户老周的羊出栏了，合作社分红到户。','扶贫车间招工，留守妇女在家门口就业。','驻村工作队夜里还在核对扶贫手册。','山货直播间开播，土特产卖出了大山。']},
{id:'kaifaqu',n:'🏭 开发区招商对赌',d:'任临港开发区管委会主任，3年引进投资50亿元，完不成主动辞职',months:36,rank:4,unit:'江州市临港经济开发区管委会',city:'江州市',
 goal:'3年引进投资50亿元',start:0,target:50,unitName:'引进投资（亿元）',fmt:function(v){return '已引进 '+Math.round(v*10)/10+' 亿元';},
 acts:[['✈️ 外出招商','拜访龙头企业谈落户',5,'net'],['📋 优化政策包','土地/税收/人才政策打包',4,'cap'],['💼 营商环境','一站式审批提速',4,'exe'],['🏗️ 项目落地','盯开工、盯投产',5,'grit']],
 evs:['一家新能源企业来园区考察，厂房看得很仔细。','邻市开发区开出更低地价，招商团队连夜改方案。','园区新签约项目举行奠基仪式。','企业反映用电成本高，你协调了直购电试点。']},
{id:'xinfang',n:'📣 信访局灭火',d:'任江州市信访局局长，1年化解120件信访积案',months:12,rank:4,unit:'江州市信访局',city:'江州市',
 goal:'1年化解120件积案',start:0,target:120,unitName:'已化解积案（件）',fmt:function(v){return '已化解 '+Math.round(v)+' / 120 件';},
 acts:[['🤝 领导接访','亲自接访疑难案件',11,'loyal'],['📌 包案化解','一人一策包案到底',10,'exe'],['🌱 源头治理','把矛盾化解在基层',9,'cap'],['🔍 督查督办','对责任单位挂牌督办',10,'grit']],
 evs:['一位上访十年的老人终于签了息诉罢访协议。','信访大厅新装了便民座椅和饮水机。','重复信访量同比下降，省信访局通报表扬。','一封感谢信寄到局里，字迹工工整整。']},
{id:'zhucun',n:'🏡 驻村第一书记',d:'驻安澜市枫桥村，2年村集体收入从30万翻倍到60万',months:24,rank:2,unit:'安澜市安澜县枫桥村（驻村第一书记）',city:'安澜市',
 goal:'村集体收入翻倍至60万元',start:30,target:60,unitName:'村集体收入（万元）',fmt:function(v){return '村集体收入约 '+Math.round(v)+' 万元';},
 acts:[['🍵 做强茶产业','品牌化运营村茶园',4,'exp'],['🏕️ 发展乡村旅游','民宿与采摘园',4,'cap'],['🧑‍🤝‍🧑 盘活闲置资产','老厂房出租增收',3,'exe'],['📱 直播带货','村书记亲自上镜卖山货',4,'amb']],
 evs:['村里的茶叶上了电商平台，订单排到下个月。','返乡青年小林把民宿开了起来。','村民议事会上，大家一致同意修文化广场。','村集体分红大会，老人们笑得合不拢嘴。']}
];
var CHALLENGES=[
{id:'speed',n:'⚡ 速通副厅',d:'10年（120回合）内晋升副厅级（副市长）'},
{id:'cleanlife',n:'🪷 清廉一生',d:'全程廉洁度不低于90，坚持到退休/结局'},
{id:'rich',n:'💰 闷声发财',d:'个人资金达到200万元且不落马'},
{id:'lieflat',n:'🛋️ 躺平退休',d:'低调熬到60岁退休，退休时职级不超过科长'}
];
function scriptById(id){for(var i=0;i<SCRIPTS.length;i++)if(SCRIPTS[i].id===id)return SCRIPTS[i];return null;}
function chalById(id){for(var i=0;i<CHALLENGES.length;i++)if(CHALLENGES[i].id===id)return CHALLENGES[i];return null;}
function loadDex(){try{var d=localStorage.getItem('qingyun-dex-v6');if(d)return JSON.parse(d);}catch(e){}
 return {ach:{},endings:{},posts:[],events:{},talentPoints:0,scriptWins:[],challengeWins:[]};}
var DEX=loadDex();
function saveDex(){try{localStorage.setItem('qingyun-dex-v6',JSON.stringify(DEX));}catch(e){}}
function ensureV6(){
if(!S)return;
if(!S.mode)S.mode='standard';
if(S.script===undefined)S.script=null;
if(S.challenge===undefined)S.challenge=null;
if(!S.traits)S.traits=[];
if(!S.opinion)S.opinion={heat:12,media:50,public:55,active:null,reporter:{name:'苏晴',rel:50,met:0}};
if(!S.patrol)S.patrol={next:S.turn+ri(36,60),active:null,rectify:[],rounds:0,cleanPass:0};
if(!S.family6)S.family6={spouseCareer:55,childPath:null,childPending:false,spousePending:false,parentsHealth:75,style:60,parentSick:false};
if(!S.stats6)S.stats6={opinionResolved:0,minClean:S.st.clean,patrolDone:0};
if(S.stats6.minClean==null)S.stats6.minClean=S.st.clean;
}
var ENDING_DEX=['⛓️ 落马被查','🏥 病退离岗','💼 辞职下海 · 商海弄潮','🧳 辞职下海 · 从头再来','👑 主政一方 · 省长',
'🪷 清廉公仆 · 一方青天','🏛️ 封疆大吏 · 功成身退','❤️ 百姓口碑 · 县太爷','📈 仕途稳健 · 中层骨干',
'🍵 清流一生 · 问心无愧','💰 闷声发财 · 富足晚年','🛋️ 躺平科员 · 岁月静好','🌅 功成身退 · 平安是福'];
function achCond(id){
ensureV6();
switch(id){
case 'r1':return S.rank>=1;case 'r2':return S.rank>=2;case 'r3':return S.rank>=3;
case 'r4':return S.rank>=4;case 'r5':return S.rank>=5;case 'r6':return S.rank>=6;
case 'r7':return S.rank>=7;case 'r8':return S.rank>=8;case 'r9':return S.rank>=9;case 'r10':return S.rank>=10;
case 'clean90':return S.st.clean>=90;case 'clean95':return S.st.clean>=95;
case 'babi0':return S.turn>=120&&S.babi===0;
case 'money100':return S.money>=100;case 'money300':return S.money>=300;
case 'net80':return S.net>=80;case 'happy90':return S.happy>=90;case 'child85':return S.child>=85;
case 'degree3':return (S.degree||0)>=3;
case 'proj1':return S.projDone&&S.projDone.length>=1;
case 'proj3':return S.projDone&&S.projDone.length>=3;
case 'proj5':return S.projDone&&S.projDone.length>=5;
case 'projlife':return !!(S.projDone&&S.projDone.some(function(p){return p.kind==='life';}));
case 'faction':return !!(S.faction&&S.faction.mine);
case 'fac80':return !!(S.faction&&S.faction.mine&&S.faction.favor[S.faction.mine]>=80);
case 'sec85':return !!(S.secretary&&S.secretary.loyal>=85);
case 'unity85':return S.unity>=85;
case 'op1':return S.stats6.opinionResolved>=1;case 'op3':return S.stats6.opinionResolved>=3;
case 'public85':return S.opinion.public>=85;
case 'patrol1':return S.patrol.rounds>=1;case 'patrolclean':return S.patrol.cleanPass>=1;
case 'style85':return S.family6.style>=85;
case 'script1':return DEX.scriptWins.length>=1;case 'script4':return DEX.scriptWins.length>=4;
case 'chal1':return DEX.challengeWins.length>=1;
case 'lieflat':return S.age>=55&&S.rank<=1;
case 'end3':return Object.keys(DEX.endings).length>=3;
case 'end6':return Object.keys(DEX.endings).length>=6;
case 'posts5':return DEX.posts.length>=5;
case 'ev50':return Object.keys(DEX.events).length>=50;
case 'policy3':return S.policies&&S.policies.length>=3;
case 'debt30':return S.turn>60&&S.budget&&S.budget.debt<30;
case 'minsheng':return !!(S.budget&&S.budget.alloc.minsheng>=35);
case 'reporter80':return S.opinion.reporter.rel>=80;
case 'spouse90':return S.rel.rS>=90;
case 'health95':return S.st.health>=95;
case 'amb90':return S.st.amb>=90;case 'loyal95':return S.st.loyal>=95;
}
return false;
}
var ACHS=[
['r1','🎖️','初露锋芒','晋升副科长'],['r2','🎖️','独当一面','晋升科长'],['r3','🎖️','副处之门','晋升副局长'],
['r4','🎖️','正处实职','晋升局长'],['r5','🎖️','县领导','晋升副县长'],['r6','🎖️','一县之长','晋升县长'],
['r7','🏛️','副厅门槛','晋升副市长'],['r8','🏛️','主政一市','晋升市长'],['r9','🏛️','省部级后备','晋升副省长'],
['r10','👑','封疆大吏','晋升省长'],
['clean90','🪷','清廉标兵','廉洁度达到90'],['clean95','🪷','两袖清风','廉洁度达到95'],
['babi0','🛡️','零把柄','仕途10年把柄为零'],
['money100','💰','百万身家','个人资金达到100万'],['money300','💰','闷声发大财','个人资金达到300万'],
['net80','🤝','八面来风','综合人脉达到80'],['happy90','🏠','家庭美满','家庭幸福达到90'],
['child85','🎓','教子有方','子女成才达到85'],['degree3','📚','学霸干部','取得3个学位'],
['proj1','🏗️','项目落地','建成第一个重大项目'],['proj3','🏗️','建设者','建成3个重大项目'],
['proj5','🏙️','城市缔造者','建成5个重大项目'],['projlife','❤️','民生为本','建成一个民生工程'],
['faction','♟️','站队入局','加入一个派系'],['fac80','♟️','派系红人','本派系好感达到80'],
['sec85','🧑‍💼','得力秘书','秘书忠诚达到85'],['unity85','👥','班子团结','班子团结度达到85'],
['op1','📣','舆情处置者','成功化解一次舆情'],['op3','📣','危机公关高手','成功化解3次舆情'],
['public85','🌟','网民口碑','网民口碑达到85'],
['patrol1','🔍','巡视过关','完成一轮巡视专项'],['patrolclean','🔍','巡视零问题','巡视只查出形式主义小问题'],
['style85','🏮','清廉家风','家风值达到85'],
['script1','🎬','剧本通关','通关任意一个剧本'],['script4','🎬','全剧本制霸','通关全部4个剧本'],
['chal1','⚡','挑战达成','完成任意一个挑战'],
['lieflat','🛋️','躺平达人','55岁仍是科员/副科'],
['end3','📖','多面人生','收集3种结局'],['end6','📖','仕途百科','收集6种结局'],
['posts5','🗺️','历任五岗','图鉴收集5个岗位'],['ev50','🎲','阅历丰富','图鉴触发50种事件'],
['policy3','📜','政策组合拳','同时生效3项政策'],['debt30','💳','化债能手','债务率压到30%以下'],
['minsheng','🏠','民生优先','民生预算占比达到35%'],['reporter80','📰','媒体之友','记者关系达到80'],
['spouse90','💑','伉俪情深','配偶感情达到90'],['health95','💪','身体倍棒','健康达到95'],
['amb90','👑','野心勃勃','野心达到90'],['loyal95','🚩','忠诚担当','忠诚达到95']
];
var pendingAch=[];
function checkAchievements(){
if(!S||S.over&&!S._finalAch)return;
ACHS.forEach(function(a){
 if(!DEX.ach[a[0]]&&achCond(a[0])){
  DEX.ach[a[0]]=curYear()+'年'+curMonth()+'月';saveDex();
  pendingAch.push(a);
  log('🎖️ 成就解锁：「'+a[2]+'」——'+a[3],'gold');
 }
});
tryShowAch();
}
function tryShowAch(){
if(busy||!pendingAch.length)return;
var ov=$('overlay');if(ov&&ov.classList.contains('show'))return;
var a=pendingAch.shift();
showSheet('<div class="kicker">成就解锁</div>'+
 '<div class="reddoc" style="text-align:center"><div style="font-size:44px">'+a[1]+'</div>'+
 '<div class="rd-title" style="color:#a81e24">🎖️ '+a[2]+'</div>'+
 '<p style="text-indent:0;text-align:center">'+a[3]+'<br>特发此状，以资鼓励。</p>'+
 '<div class="rd-sign">江州省组织部<span class="seal">江州省<br>组织部</span></div></div>'+
 '<div class="opts"><button class="opt primary" id="achOk">收下奖状</button></div>');
$('achOk').addEventListener('click',function(){hideSheet();});
}

// ---------- 舆情媒体 ----------
function opinionTemp(h){return h<25?'平稳':(h<50?'关注':(h<75?'发酵':'沸腾'));}
var OPINION_SEEDS=[
['群众发帖','有网友发帖反映窗口办事「脸难看、事难办」，配图拍到了工作人员玩手机。'],
['记者暗访','省台记者暗访发现个别单位午休时间大门紧闭，群众吃闭门羹。'],
['自媒体爆料','本地自媒体爆料：某工程围挡占道半年没人管，评论区炸了锅。'],
['直播问政','直播问政节目里，市民连线质问供暖温度不达标，镜头对准了你。'],
['群众发帖','短视频平台上，一段「干部下乡摆拍」的视频被大量转发。'],
['自媒体爆料','有博主整理「奇葩证明」清单，你辖区被点名两次。']
];
function seedOpinion(force){
ensureV6();
if(S.opinion.active)return false;
var topic;
var projProb=S.projects&&S.projects.some(function(p){return p.problem;});
if(projProb&&Math.random()<0.6)topic=['项目舆情','在建项目被群众拍视频吐槽：施工扰民、进度拖沓，质疑「是不是烂尾了」。'];
else if(S.budget&&S.budget.alloc.minsheng<22&&Math.random()<0.5)topic=['民生舆情','网友晒出排队办事的长队，吐槽民生投入不足，帖子热度攀升。'];
else if(S.policies&&S.policies.length>=3&&Math.random()<0.4)topic=['政策争议','你出台的政策组合拳引发网上争议，有人叫好有人质疑「折腾」。'];
else topic=pick(OPINION_SEEDS);
var heat=ri(28,45)+(hasTrait('zhaohei')?10:0)-Math.round((S.opinion.reporter.rel-50)*0.15);
S.opinion.active={stage:0,heat:clamp(heat,15,80),topic:topic[0],desc:topic[1],age:0,paused:false};
S.opinion.heat=clamp(S.opinion.active.heat,0,100);
log('📣 舆情出现：'+topic[0]+'——'+topic[1],'bad');
pushWx('leader','网上有点声音，你关注一下，妥善处置，别发酵。');
return true;
}
function opinionMonthly(){
ensureV6();
var o=S.opinion;
o.media=clamp(o.media+(o.media>50?-0.4:0.4),0,100);
o.public=clamp(o.public+(S.st.loyal>=70?0.5:-0.3),0,100);
if(o.active){
 var a=o.active;a.age++;
 if(a.paused){
  a.paused=false;a.heat-=18;
  log('📣 调查结果公布，舆情热度回落，网友评价「态度还算诚恳」。','good');
 }else{
  a.heat=clamp(a.heat+ri(8,15),0,100);
  if(a.heat>=75&&a.stage<3)a.stage=3;
  else if(a.heat>=55&&a.stage<2)a.stage=2;
  else if(a.heat>=38&&a.stage<1)a.stage=1;
  if(a.stage>=2)log('🔥 舆情「'+a.topic+'」'+(a.stage>=3?'已惊动上级批示':'冲上本地热搜')+'，热度 '+Math.round(a.heat)+'，再不回应要出事。','bad');
  if(a.stage>=3){
   var ps=applyDelta({amb:-3,rL:-4,loyal:-2});
   log('📄 上级对舆情作出批示，要求限期整改并报送情况。'+(ps?'（'+ps+'）':'') ,'bad');
  }
 }
 o.heat=a.heat;
 if(a.heat<15)resolveOpinion('舆情自然降温，关注度消退。');
}else{
 o.heat=clamp(o.heat-4,0,100);
 var p=0.055+S.babi/600+(S.st.clean<60?0.04:0)+(hasTrait('zhaohei')?0.08:0)
  +(S.budget&&S.budget.alloc.minsheng<22?0.04:0)
  +(S.projects&&S.projects.some(function(x){return x.problem;})?0.05:0);
 if(Math.random()<p)seedOpinion();
}
}
function resolveOpinion(msg){
var o=S.opinion;
o.active=null;o.heat=clamp(o.heat-10,0,100);
o.public=clamp(o.public+4,0,100);o.media=clamp(o.media+2,0,100);
S.stats6.opinionResolved++;
log('✅ '+msg+' 网民口碑回升。','good');
checkAchievements();
}
function panelOpinion(){
ensureV6();
var o=S.opinion,a=o.active;
var stageNames=['发现','发酵','上热搜','上级批示'];
var head='<p>舆情热度 <b>'+Math.round(o.heat)+'</b>（温度：<b>'+opinionTemp(o.heat)+'</b>）· 媒体关系 <b>'+Math.round(o.media)+'</b> · 网民口碑 <b>'+Math.round(o.public)+'</b><br>'+
 '长期跟踪你的记者：<b>'+o.reporter.name+'</b>（江州日报，关系 '+Math.round(o.reporter.rel)+'）· 已化解舆情 '+S.stats6.opinionResolved+' 次<br>回应舆情不耗行动，宣传与记者互动耗 1 次行动。本月行动剩 '+S.acts+' 次。</p>';
var activeHtml='';
if(a){
 activeHtml='<div class="delta" style="background:#fdecec"><b>🔥 进行中舆情：'+a.topic+'</b>（阶段：'+stageNames[a.stage]+' · 热度 '+Math.round(a.heat)+'）<br>'+a.desc+'</div>'+
 '<div class="opts">'+
 '<button class="opt" data-op="open">📢 第一时间公开回应+整改<small>热度大降、口碑涨；把柄缠身时可能被追问露馅</small></button>'+
 '<button class="opt" data-op="investigate">🔍 调查核实后回应<small>热度小降，下月公布结果再降一波</small></button>'+
 '<button class="opt" data-op="cold">🧊 冷处理<small>不回应，可能自然降温，也可能发酵上热搜</small></button>'+
 '<button class="opt" data-op="delete">🗑️ 删帖压热度<small>热度速降但埋把柄，35%被截图二次发酵</small></button>'+
 '<button class="opt" data-op="blame">👉 甩锅下属<small>热度降，班子团结与忠诚受损，可能反噬</small></button>'+
 '</div>';
}else{
 activeHtml='<div class="delta">当前无进行中舆情，网络一片祥和。主动宣传可以涨口碑与赏识。</div>';
}
showSheet('<div class="kicker">舆情媒体</div><h2>📣 舆情处置中心</h2>'+head+activeHtml+
 '<div class="opts">'+
 '<button class="opt" data-op="promo">📰 政绩宣传报道<small>耗行动：口碑↑ 领导赏识↑，过度包装有风险</small></button>'+
 '<button class="opt" data-op="typical">🏅 典型经验推广<small>耗行动：组织部长好感↑ 口碑↑</small></button>'+
 '<button class="opt" data-op="interview">🎙️ 接受记者专访<small>耗行动：选话术，记者关系与口碑双涨</small></button>'+
 '<button class="opt" data-op="leak">🤫 给记者提供线索<small>耗行动：记者关系大涨，爆料杀伤力下降</small></button>'+
 '<button class="opt" data-op="refuse">🚪 拒绝采访<small>耗行动：记者关系下降，下次爆料更狠</small></button>'+
 '</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-op]'),function(btn){
 btn.addEventListener('click',function(){
  var m=btn.getAttribute('data-op');
  if(m==='open'||m==='investigate'||m==='cold'||m==='delete'||m==='blame'){respondOpinion(m);return;}
  if(S.over){toast('仕途已落幕');return;}
  if(!spendAct())return;
  var sum,msg;
  if(m==='promo'){
   if(Math.random()<0.18){sum=applyDelta({loyal:-3,amb:-2});o.public=clamp(o.public-6,0,100);
    msg='📰 宣传稿过度包装被网友扒出数据注水，口碑受损';}
   else{sum=applyDelta({loyal:3,rL:3,exp:2});o.public=clamp(o.public+5,0,100);o.media=clamp(o.media+3,0,100);
    msg='📰 政绩宣传报道刊发，群众点赞，领导很满意';}
  }else if(m==='typical'){
   sum=applyDelta({rO:4,loyal:3,cap:2});o.public=clamp(o.public+4,0,100);
   msg='🏅 你的工作经验被上级转发推广，成了典型';
  }else if(m==='interview'){
   var good=Math.random()<(hasTrait('yanjiang')?0.85:0.65);
   if(good){sum=applyDelta({amb:3,net:3,loyal:2});o.reporter.rel=clamp(o.reporter.rel+8,0,100);o.public=clamp(o.public+6,0,100);
    msg='🎙️ 专访对答如流，金句被剪成短视频传播';}
   else{sum=applyDelta({amb:-2});o.reporter.rel=clamp(o.reporter.rel+3,0,100);o.public=clamp(o.public-3,0,100);
    msg='🎙️ 专访时一句话说得不严谨，被断章取义传播';}
  }else if(m==='leak'){
   sum=applyDelta({net:2});o.reporter.rel=clamp(o.reporter.rel+12,0,100);o.media=clamp(o.media+5,0,100);
   msg='🤫 你给'+o.reporter.name+'提供了一条有价值的线索，她记下了这份人情';
  }else{
   sum=applyDelta({amb:1});o.reporter.rel=clamp(o.reporter.rel-10,0,100);o.media=clamp(o.media-5,0,100);
   msg='🚪 你拒绝了采访，'+o.reporter.name+'在笔记本上重重记了一笔';
  }
  o.reporter.met++;
  log(msg+(sum?'（'+sum+'）':''),'good');
  hideSheet();afterChange();toast(msg);
 });
});
}
function respondOpinion(m){
ensureV6();
var o=S.opinion,a=o.active;if(!a)return;
var bonus=(hasTrait('yanjiang')?8:0)+Math.round((o.reporter.rel-50)*0.12);
var sum,msg;
if(m==='open'){
 var drop=24+Math.round(S.st.loyal/5)+bonus;
 a.heat-=drop;
 if(S.babi>=55&&Math.random()<0.35){
  a.heat+=22;sum=applyDelta({amb:-3,clean:-2});
  msg='📢 你公开回应，但网友追问细节时露出破绽，热度反弹';
 }else{
  sum=applyDelta({loyal:3,rL:2});o.public=clamp(o.public+6,0,100);o.media=clamp(o.media+3,0,100);
  msg='📢 第一时间公开回应并公布整改措施，网友评价「有担当」';
 }
}else if(m==='investigate'){
 a.heat-=12+bonus;a.paused=true;
 sum=applyDelta({exe:2});o.public=clamp(o.public+3,0,100);
 msg='🔍 你宣布成立调查组核实，承诺一周内公布结果，舆情暂时稳住';
}else if(m==='cold'){
 if(Math.random()<0.42){a.heat-=20;msg='🧊 冷处理奏效，热点被其他新闻盖过，舆情降温';sum=applyDelta({amb:1});}
 else{a.heat+=16;a.stage=Math.min(3,a.stage+1);msg='🧊 冷处理失败，舆情继续发酵，质疑「装聋作哑」';sum=applyDelta({loyal:-3,rL:-2});o.public=clamp(o.public-5,0,100);}
}else if(m==='delete'){
 a.heat-=30;
 if(Math.random()<0.35){
  a.heat+=48;a.stage=Math.min(3,a.stage+1);
  sum=applyDelta({babi:6,loyal:-4});o.public=clamp(o.public-9,0,100);o.media=clamp(o.media-7,0,100);
  msg='🗑️ 删帖被网友截图存档，「删帖实锤」二次发酵，热度爆表';
 }else{
  sum=applyDelta({babi:4});o.media=clamp(o.media-3,0,100);
  msg='🗑️ 相关帖子被清理，热度迅速下降，但圈子里都心知肚明';
 }
}else{
 a.heat-=18;S.unity=clamp(S.unity-8,0,100);
 if(Math.random()<0.25){
  a.heat+=26;sum=applyDelta({loyal:-5,net:-4});o.public=clamp(o.public-7,0,100);
  msg='👉 被甩锅的下属站出来自证清白，舆论反噬到你身上';
 }else{
  sum=applyDelta({loyal:-4,amb:2});o.public=clamp(o.public-4,0,100);
  msg='👉 责任推给了具体经办人，你暂时脱身，班子里却有了怨气';
 }
}
a.heat=clamp(a.heat,0,100);o.heat=a.heat;
log(msg+(sum?'（'+sum+'）':''),a.heat<15?'good':'bad');
if(a.heat<15)resolveOpinion('舆情处置得当，热度消退。');
hideSheet();afterChange();toast(msg);
}
// ---------- 巡视专项 ----------
var PATROL_STEPS=[
['动员会','省委巡视组进驻，召开巡视工作动员会，组长讲话意味深长。',
 [['表态坚决配合','loyal:3','你表态全盘接受监督，组长微微点头。'],
  ['汇报成绩为主','amb:2,loyal:-2','你大谈成绩，对问题轻描淡写，组长在本子上记了几笔。'],
  ['私下打听巡视重点','babi:3,net:2','你托人打听巡视组的关注点，心里有了底，但也留下了痕迹。']]],
['个别谈话','巡视组与你单独谈话，问到了几个敏感问题。',
 [['如实汇报','clean:2,loyal:2','你如实汇报工作与问题，谈话氛围坦诚。'],
  ['遮遮掩掩','babi:2,amb:-1','你避重就轻，巡视组明显不满意。'],
  ['主动交代小问题','clean:4,babi:-6','你主动交代了几个小问题，组织认为态度端正。']]],
['查阅资料','巡视组调阅近三年的会议记录、财务凭证与项目档案。',
 [['全程配合调阅','exe:2,clean:1','资料齐全规范，巡视组查阅顺利。'],
  ['连夜补台账','health:-3,exe:3','你连夜组织补齐台账，表面过关。'],
  ['销毁敏感痕迹','babi:9,clean:-6','你让人处理了几份敏感材料——这是巡视大忌。']]],
['下沉调研','巡视组不打招呼下沉到基层走访群众。',
 [['陪同走访听真话','loyal:4,exp:2','群众反映的问题你当场认领整改。'],
  ['提前打招呼布置','babi:5,loyal:-3','基层提前「统一口径」，群众却说了实话。'],
  ['不干预、不陪同','clean:2,loyal:1','你严格遵守巡视纪律，不干扰调研。']]],
['反馈意见','巡视组反馈意见，问题清单摆在桌上。',
 [['全盘认领','loyal:3,clean:2','你全盘认领问题，表态立行立改。'],
  ['部分申辩','amb:2,loyal:-2','你对部分问题提出申辩，巡视组保留意见。'],
  ['强调客观原因','amb:-2,net:-2','你大谈客观困难，组长脸色沉了下来。']]],
['整改落实','进入整改阶段，逐项销号、举一反三。',
 [['真改实改','clean:4,loyal:3,exe:2','你挂牌督办逐项整改，群众看得见变化。'],
  ['纸面整改','babi:4,clean:-3','整改报告写得漂亮，问题原地打转。'],
  ['借机整肃队伍','grit:3,unity:-4','你借巡视东风整肃作风，队伍震动不小。']]]
];
function patrolIssues(){
ensureV6();
var issues=[];
if(S.babi>=55)issues.push({t:'违规收受礼品礼金问题线索',sev:3});
else if(S.babi>=32)issues.push({t:'公务接待与交往边界不够规范',sev:2});
if(S.projects&&S.projects.some(function(p){return p.problem;}))issues.push({t:'重大项目推进不力、问题处置迟缓',sev:2});
if(S.budget&&S.budget.debt>90)issues.push({t:'政府债务风险防控不到位',sev:2});
if(S.budget&&S.budget.alloc.minsheng<22)issues.push({t:'民生领域短板突出、信访积压',sev:2});
if(S.opinion.public<42)issues.push({t:'群众满意度不高、舆情处置被动',sev:1});
if(!issues.length||(S.st.clean>=85&&S.babi<30)){
 issues=[{t:'形式主义仍有表现：会议偏多、文风不实',sev:1},
         {t:'台账资料规范化水平有待提升',sev:1}];
}else{
 issues.push({t:'形式主义、官僚主义问题仍需整治',sev:1});
}
return issues;
}
function patrolMonthly(){
ensureV6();
var p=S.patrol;
p.rectify.forEach(function(r){
 if(!r.done&&S.turn>r.due&&!r.warned){
  r.warned=true;
  var s=applyDelta({amb:-3,rO:-3});
  log('📋 巡视整改事项「'+r.t+'」逾期未销号，被上级通报批评。'+(s?'（'+s+'）':'') ,'bad');
 }
});
if(!p.active&&!S.over&&S.turn>=p.next){
 p.active={step:0,risk:0,honest:0,issues:null};
 log('🔍 省委巡视组进驻！为期数月的巡视专项开始，在「巡视」面板逐步应对。','gold');
 pushWx('leader','巡视组到了，全力配合，实事求是。');
 toast('🔍 巡视组进驻，打开巡视面板应对');
}
}
function panelPatrol(){
ensureV6();
var p=S.patrol;
var rectHtml='';
if(p.rectify.length){
 rectHtml='<div class="delta"><b>📋 整改清单</b><br>'+p.rectify.map(function(r,i){
  return (r.done?'✅ ':'⏳ ')+esc(r.t)+(r.done?'（已销号）':'（期限 '+r.due+' 回合前）')+
   (!r.done?' <button class="chip" data-rect="'+i+'" style="padding:4px 12px;font-size:12px">整改销号（耗行动）</button>':'');
 }).join('<br>')+'</div>';
}
if(!p.active){
 showSheet('<div class="kicker">巡视专项</div><h2>🔍 巡视工作</h2>'+
  '<p>已完成巡视 <b>'+p.rounds+'</b> 轮 · 零问题过关 <b>'+p.cleanPass+'</b> 次<br>'+
  '下一轮巡视预计在第 <b>'+p.next+'</b> 回合前后进驻（每3-5年一轮，把柄风险高时可能提前）。<br>'+
  '巡视问题清单与你的真实情况挂钩：廉洁过硬，查到的只有形式主义小问题。</p>'+rectHtml+panelClose());
 bindClose();bindRectify();return;
}
var a=p.active;
if(a.step>=PATROL_STEPS.length){finishPatrol();return;}
var st=PATROL_STEPS[a.step];
var issuesHtml='';
if(a.step>=4&&a.issues){
 issuesHtml='<div class="delta" style="background:#fdf3d7"><b>巡视发现问题清单：</b><br>'+
  a.issues.map(function(x){return '· '+esc(x.t)+'（'+['','一般','较重','严重'][x.sev]+'）';}).join('<br>')+'</div>';
}
showSheet('<div class="kicker">巡视专项 · 第'+(a.step+1)+'/6步</div><h2>🔍 '+st[0]+'</h2>'+
 '<p>'+st[1]+'<br>每步抉择耗 1 次行动。本月行动剩 '+S.acts+' 次。</p>'+issuesHtml+
 '<div class="opts">'+st[2].map(function(o,i){
  return '<button class="opt" data-pat="'+i+'">'+o[0]+'</button>';}).join('')+
 '</div>'+rectHtml+panelClose());
bindClose();bindRectify();
Array.prototype.forEach.call(document.querySelectorAll('[data-pat]'),function(btn){
 btn.addEventListener('click',function(){
  if(S.over){toast('仕途已落幕');return;}
  if(!spendAct())return;
  var o=st[2][+btn.getAttribute('data-pat')];
  var d={};
  o[1].split(',').forEach(function(kv){var p2=kv.split(':');d[p2[0]]=+p2[1];});
  if(d.unity!=null){S.unity=clamp(S.unity+d.unity,0,100);delete d.unity;}
  var sum=applyDelta(d);
  if(o[0].indexOf('销毁')>=0||o[0].indexOf('打招呼')>=0)a.risk+=3;
  if(o[0].indexOf('如实')>=0||o[0].indexOf('主动交代')>=0||o[0].indexOf('全盘认领')>=0||o[0].indexOf('真改')>=0)a.honest+=1;
  log('🔍 巡视·'+st[0]+'：'+o[2]+(sum?'（'+sum+'）':''),'gold');
  a.step++;
  if(a.step===4&&!a.issues)a.issues=patrolIssues();
  save();
  if(a.step>=PATROL_STEPS.length){finishPatrol();return;}
  panelPatrol();
 });
});
}
function bindRectify(){
Array.prototype.forEach.call(document.querySelectorAll('[data-rect]'),function(btn){
 btn.addEventListener('click',function(){
  if(!spendAct())return;
  var r=S.patrol.rectify[+btn.getAttribute('data-rect')];
  r.done=true;
  var sum=applyDelta({clean:2,loyal:2,exe:1});
  log('✅ 巡视整改销号：「'+r.t+'」整改到位。'+(sum?'（'+sum+'）':''),'good');
  if(S.patrol.rectify.every(function(x){return x.done;})){
   var s2=applyDelta({rO:4,clean:2});
   log('🏅 巡视整改全部销号，上级验收通过，给予肯定。'+(s2?'（'+s2+'）':''),'gold');
  }
  save();panelPatrol();render();
 });
});
}
function finishPatrol(){
ensureV6();
var p=S.patrol,a=p.active;
var issues=a.issues||patrolIssues();
var severe=issues.some(function(x){return x.sev>=3;});
var onlySmall=issues.every(function(x){return x.sev<=1;});
p.rounds++;S.stats6.patrolDone++;
p.active=null;
p.next=S.turn+ri(36,60);
if(Math.random()<0.2){p.next=Math.min(p.next,S.turn+12);
 log('🔍 上级表示将适时开展巡视「回头看」，整改不能松劲。');}
history('完成一轮巡视专项');
if(severe&&(S.babi>=70&&S.st.clean<=55)){
 save();render();
 showDiscipline('巡视移交问题线索','巡视组将严重问题线索移交纪委监委核查。账目、交往、项目档案一并封存，你的仕途悬于一线。',10);
 checkAchievements();return;
}
issues.forEach(function(x){
 p.rectify.push({t:x.t,due:S.turn+6,done:false,warned:false});
});
var sum,msg;
if(onlySmall){
 p.cleanPass++;
 sum=applyDelta({clean:3,loyal:3,rO:3});
 S.opinion.public=clamp(S.opinion.public+3,0,100);
 msg='巡视只查出形式主义等小问题，你的廉洁经得起检验。整改后过关，组织更加信任你。';
}else{
 sum=applyDelta({amb:-2,clean:1});
 msg='巡视反馈了 '+issues.length+' 个问题，已列入整改清单，6个月内逐项销号。';
}
log('🔍 巡视专项结束：'+msg+(sum?'（'+sum+'）':''),'gold');
save();render();
showResult('巡视反馈','🔍 巡视专项结束',msg+'<br>问题清单已进入「巡视」面板整改清单，逐项销号。',sum);
checkAchievements();
}

// ---------- 家族深化（覆盖 v5 panelFamily） ----------
function familyMonthly(){
ensureV6();
var f=S.family6;
f.spouseCareer=clamp(f.spouseCareer+(S.rel.rS>=65?0.6:-0.4)+ri(-1,1)*0.4,5,100);
f.parentsHealth=clamp(f.parentsHealth-(S.age>=40?0.55:0.3)+ri(-1,1)*0.3,5,100);
if(f.style>=70){S.babi=clamp(S.babi-1,0,100);S.st.clean=clamp(S.st.clean+0.2,0,100);}
if(f.style<40&&S.st.clean<70)S.babi=clamp(S.babi+1,0,100);
if(!f.childPending&&!f.childPath&&S.turn>=96&&Math.random()<0.2){
 f.childPending=true;
 log('🎓 孩子到了人生岔路口：考公、经商还是出国？在「家族」面板抉择。','gold');
}
if(!f.spousePending&&Math.random()<0.03){
 f.spousePending=true;
 log('💬 配偶单位要调整岗位，有人暗示你打个招呼就能去好部门（家族面板处理）。');
}
if(!f.parentSick&&f.parentsHealth<45&&Math.random()<0.12){
 f.parentSick=true;
 var s=applyDelta({happy:-5,health:-2});
 log('🏥 父母身体亮起红灯，住院治疗需要陪护与费用。'+(s?'（'+s+'）':'') ,'bad');
}
if(f.childPath==='biz'&&Math.random()<0.06){
 var s2=applyDelta({money:ri(4,9),happy:2});
 log('🧑‍💼 孩子公司接了个新单子，家里喜气洋洋。'+(s2?'（'+s2+'）':''),'good');
}
if(f.childPath==='exam'&&Math.random()<0.05){
 var s3=applyDelta({child:3,happy:3});
 log('🎓 孩子在体制内站稳脚跟，逢人就夸家教好。'+(s3?'（'+s3+'）':''),'good');
}
}
function panelFamily(){
ensureV6();
var f=S.family6;
var pathName={exam:'考公上岸',biz:'下海经商',abroad:'出国深造'}[f.childPath]||'尚未抉择';
var pend='';
if(f.childPending){
 pend+='<div class="delta" style="background:#fdf3d7"><b>🎓 子女人生抉择</b>：孩子大学毕业，路怎么走？</div><div class="opts">'+
 '<button class="opt" data-fam="pathExam">🏛️ 支持考公<small>子女成才↑ 家风↑，仕途有传承</small></button>'+
 '<button class="opt" data-fam="pathBiz">🧑‍💼 支持经商<small>赚钱机会多，但利益输送风险随之而来</small></button>'+
 '<button class="opt" data-fam="pathAbroad">✈️ 送出国深造（30万元）<small>子女成才大涨，家庭幸福微降</small></button></div>';
}
if(f.spousePending){
 pend+='<div class="delta" style="background:#fdf3d7"><b>💬 配偶调动</b>：打个招呼就能去好部门，帮不帮？</div><div class="opts">'+
 '<button class="opt" data-fam="spouseHelp">📞 打招呼帮忙<small>配偶感情↑ 幸福↑，但埋把柄、伤家风</small></button>'+
 '<button class="opt" data-fam="spouseNo">🪷 婉拒，靠自己<small>家风↑ 廉洁↑，配偶一时不理解</small></button></div>';
}
if(f.parentSick){
 pend+='<div class="delta" style="background:#fdecec"><b>🏥 父母住院</b>：需要陪护与治疗费用。</div><div class="opts">'+
 '<button class="opt" data-fam="parentCare">🧓 请假陪护并承担费用（3万元）<small>父母健康↑ 家庭幸福↑</small></button></div>';
}
showSheet('<div class="kicker">子系统</div><h2>👨‍👩‍👧 家族</h2>'+
 '<p>配偶感情 <b>'+Math.round(S.rel.rS)+'</b> · 配偶事业 <b>'+Math.round(f.spouseCareer)+'</b> · 子女成才 <b>'+Math.round(S.child)+'</b>（'+pathName+'）<br>'+
 '父母健康 <b>'+Math.round(f.parentsHealth)+'</b> · 家庭幸福 <b>'+Math.round(S.happy)+'</b> · <b>家风值 '+Math.round(f.style)+'</b>（家风好把柄消散快，家风差隐患滋生）<br>本月行动剩 '+S.acts+' 次</p>'+
 pend+
 '<div class="opts">'+
 '<button class="opt" data-fam="kid">🎒 子女培养投入（5 万元）<small>子女成才↑↑ 家庭幸福↑，耗行动</small></button>'+
 '<button class="opt" data-fam="parent">🧓 赡养父母（2 万元）<small>忠诚↑ 幸福↑ 父母健康↑，耗行动</small></button>'+
 '<button class="opt" data-fam="spouse">💬 与配偶深谈<small>配偶感情↑↑ 幸福↑，耗行动</small></button>'+
 '<button class="opt" data-fam="spouseCareer">💼 支持配偶事业<small>配偶事业↑↑ 感情↑，耗行动</small></button>'+
 '<button class="opt" data-fam="style">🏮 家风建设<small>家风↑ 廉洁↑，立规矩、划界限，耗行动</small></button>'+
 (f.childPath==='biz'?'<button class="opt" data-fam="childProj">🏗️ 孩子公司想承揽辖区项目<small>资金大涨，但利益输送埋大把柄、伤家风，耗行动</small></button>':'')+
 '<button class="opt" data-fam="relative">🚧 亲属想插手工程<small>默许赚钱埋雷 / 拒绝伤亲情但守家风，耗行动</small></button>'+
 '<button class="opt" data-fam="gather">🍲 家族聚会（1 万元）<small>人脉↑ 幸福↑，耗行动</small></button>'+
 '</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-fam]'),function(btn){
 btn.addEventListener('click',function(){
  var m=btn.getAttribute('data-fam');
  var costs={kid:5,parent:2,gather:1,pathAbroad:30,parentCare:3};
  var cost=costs[m]||0;
  if(S.money<cost){toast('资金不够');return;}
  if(!spendAct())return;
  var sum,msg;
  if(m==='kid'){sum=applyDelta({money:-5,child:ri(5,8),happy:3});msg='🎒 给孩子报了名师辅导，进步明显';}
  else if(m==='parent'){sum=applyDelta({money:-2,loyal:3,happy:4,clean:1});f.parentsHealth=clamp(f.parentsHealth+5,0,100);msg='🧓 回老家看望父母，老人笑得合不拢嘴';}
  else if(m==='spouse'){sum=applyDelta({rS:ri(5,8),happy:ri(4,6)});msg='💬 和配偶推心置腹，感情升温';}
  else if(m==='spouseCareer'){f.spouseCareer=clamp(f.spouseCareer+ri(6,10),0,100);sum=applyDelta({rS:3,happy:3});msg='💼 你支持配偶进修晋升，她在单位站稳了脚跟';}
  else if(m==='style'){f.style=clamp(f.style+6,0,100);sum=applyDelta({clean:2,loyal:2,happy:1});msg='🏮 召开家庭会议立规矩：不收礼、不插手工程、不打招呼';}
  else if(m==='gather'){sum=applyDelta({money:-1,net:ri(2,4),happy:4});msg='🍲 家族聚会热热闹闹，亲戚们都夸你有出息';}
  else if(m==='pathExam'){f.childPath='exam';f.childPending=false;f.style=clamp(f.style+4,0,100);sum=applyDelta({child:8,happy:4});msg='🎓 孩子考公上岸，传承了你的衣钵';}
  else if(m==='pathBiz'){f.childPath='biz';f.childPending=false;sum=applyDelta({child:5,happy:3,money:5});msg='🧑‍💼 孩子下海经商，闯劲十足';}
  else if(m==='pathAbroad'){f.childPath='abroad';f.childPending=false;sum=applyDelta({money:-30,child:12,happy:-3});msg='✈️ 孩子出国深造，前途光明，就是家里冷清了些';}
  else if(m==='spouseHelp'){f.spousePending=false;f.spouseCareer=clamp(f.spouseCareer+12,0,100);f.style=clamp(f.style-6,0,100);
   sum=applyDelta({rS:6,happy:6,babi:6});msg='📞 一个电话，配偶调去了好部门，家里皆大欢喜——只是这份人情记在了账上';}
  else if(m==='spouseNo'){f.spousePending=false;f.style=clamp(f.style+7,0,100);
   sum=applyDelta({clean:3,rS:-4,happy:-2});msg='🪷 你婉拒了打招呼，配偶起初不理解，后来也想通了';}
  else if(m==='parentCare'){f.parentSick=false;f.parentsHealth=clamp(f.parentsHealth+14,0,100);
   sum=applyDelta({money:-3,happy:5,loyal:2});msg='🧓 你陪护在病床前，父母转危为安';}
  else if(m==='childProj'){
   if(Math.random()<0.5){f.style=clamp(f.style-8,0,100);
    sum=applyDelta({money:ri(14,24),babi:ri(9,14),happy:3});
    msg='🏗️ 孩子公司顺利承揽了辖区项目，利润丰厚——但利益输送的把柄也埋下了';}
   else{f.style=clamp(f.style+5,0,100);
    sum=applyDelta({clean:4,happy:-4,child:-2});
    msg='🚧 你划清界限，明确孩子公司不得参与辖区项目，家里闹了几天别扭';}
  }
  else if(m==='relative'){
   if(Math.random()<0.5){f.style=clamp(f.style-7,0,100);
    sum=applyDelta({money:ri(6,12),babi:ri(7,11),net:2});
    msg='🏗️ 亲属顺利插手工程分了一杯羹，逢年过节更殷勤了——把柄也更深了';}
   else{f.style=clamp(f.style+6,0,100);
    sum=applyDelta({clean:3,happy:-3,net:-2});
    msg='🚧 你严词拒绝亲属插手工程，亲戚背后说你「六亲不认」';}
  }
  log(msg+(sum?'（'+sum+'）':''),'good');
  hideSheet();afterChange();toast(msg);
 });
});
}
// ---------- 成就图鉴面板 ----------
function panelAchieve(){
ensureV6();
var got=Object.keys(DEX.ach).length;
var grid=ACHS.map(function(a){
 var on=!!DEX.ach[a[0]];
 return '<div class="achcard'+(on?' on':'')+'"><div style="font-size:22px">'+(on?a[1]:'🔒')+'</div>'+
  '<b>'+a[2]+'</b><div class="achdesc">'+a[3]+'</div>'+
  (on?'<div class="achdate">'+DEX.ach[a[0]]+'</div>':'')+'</div>';
}).join('');
var endings=ENDING_DEX.map(function(e){
 var c=DEX.endings[e]||0;
 return '<span class="chip'+(c?' sel':'')+'" style="cursor:default">'+(c?e+' ×'+c:'？？？ 未解锁')+'</span>';
}).join('');
showSheet('<div class="kicker">成就图鉴</div><h2>🎖️ 成就墙 '+got+' / '+ACHS.length+'</h2>'+
 '<p>图鉴跨存档保留 · 天赋点 <b>'+DEX.talentPoints+'</b>（新局构筑加点+'+(DEX.talentPoints*2)+'）· 剧本通关 '+DEX.scriptWins.length+'/4 · 挑战达成 '+DEX.challengeWins.length+' 次<br>'+
 '岗位图鉴 '+DEX.posts.length+' 个 · 事件图鉴 '+Object.keys(DEX.events).length+' 种 · 结局图鉴 '+Object.keys(DEX.endings).length+'/13</p>'+
 '<div class="achgrid">'+grid+'</div>'+
 '<div class="field"><label>结局图鉴（13）</label><div class="chips">'+endings+'</div></div>'+
 '<div class="field"><label>岗位图鉴</label><p style="font-size:13px;line-height:1.8">'+
 (DEX.posts.length?DEX.posts.map(function(p){return esc(p);}).join(' · '):'暂无')+'</p></div>'+
 panelClose());
bindClose();
}
// ---------- 剧本 / 挑战 ----------
function scriptProgressText(){
if(!S.script)return '';
var sc=scriptById(S.script.id);
var left=S.script.deadline-S.turn;
return '🎬 剧本「'+sc.n+'」目标：'+sc.goal+' · '+sc.fmt(S.script.progress)+' · 剩余 '+Math.max(0,left)+' 个月';
}
function challengeProgressText(){
if(!S.challenge)return '';
var id=S.challenge.id;
if(id==='speed')return '⚡ 挑战「速通副厅」：当前'+RANKS[S.rank]+'，剩余 '+(S.challenge.deadline-S.turn)+' 个月';
if(id==='cleanlife')return '🪷 挑战「清廉一生」：当前廉洁 '+Math.round(S.st.clean)+' · 历史最低 '+Math.round(S.stats6.minClean)+'（须≥90）';
if(id==='rich')return '💰 挑战「闷声发财」：资金 '+S.money+' / 200 万元';
if(id==='lieflat')return '🛋️ 挑战「躺平退休」：'+S.age+' 岁 · '+RANKS[S.rank]+'（退休时不超过科长）';
return '';
}
function panelScript(){
ensureV6();
if(!S.script){toast('当前不在剧本模式');return;}
var sc=scriptById(S.script.id);
var pct=clamp((S.script.progress-sc.start)/(sc.target-sc.start)*100,0,100);
showSheet('<div class="kicker">剧本模式</div><h2>'+sc.n+'</h2>'+
 '<p>'+sc.d+'<br>目标：<b>'+sc.goal+'</b> · 当前：<b>'+sc.fmt(S.script.progress)+'</b> · 剩余 <b>'+Math.max(0,S.script.deadline-S.turn)+'</b> 个月<br>推进剧本耗 1 次行动，属性越高效果越好。本月行动剩 '+S.acts+' 次。</p>'+
 '<div class="projbar" style="margin:10px 0"><div class="facfill" style="width:'+pct+'%;background:linear-gradient(90deg,#a81e24,#e3c266)"></div></div>'+
 '<div class="opts">'+sc.acts.map(function(a,i){
  return '<button class="opt" data-script="'+i+'">'+a[0]+'<small>'+a[1]+'（看'+LABEL[a[3]]+'）</small></button>';
 }).join('')+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-script]'),function(btn){
 btn.addEventListener('click',function(){
  if(S.over||!S.script)return;
  if(!spendAct())return;
  var a=sc.acts[+btn.getAttribute('data-script')];
  var gain=a[2]*(0.7+S.st[a[3]]/130)*(0.85+Math.random()*0.4);
  S.script.progress=Math.round((S.script.progress+gain)*10)/10;
  var sum=applyDelta({exp:2,health:-1});
  log('🎬 '+a[0]+'：'+sc.fmt(S.script.progress)+'（'+sum+'）','good');
  hideSheet();afterChange();toast('🎬 '+sc.fmt(S.script.progress));
  checkScriptEnd();
 });
});
}
function checkScriptEnd(){
if(!S.script||S.over)return;
var sc=scriptById(S.script.id);
if(S.script.progress>=sc.target){
 DEX.scriptWins.indexOf(sc.id)<0&&DEX.scriptWins.push(sc.id);
 DEX.talentPoints+=1;saveDex();
 var sum=applyDelta({amb:6,exp:6,loyal:5,rO:6,net:5});
 history('剧本通关：'+sc.n);
 log('🎬🏆 剧本「'+sc.n+'」通关！'+sc.goal+'达成，奖励天赋点+1。'+(sum?'（'+sum+'）':''),'gold');
 S.script=null;S.mode='standard';
 S.unit='江州市人民政府办公室';S.city='江州市';
 save();render();
 showResult('剧本通关','🏆 '+sc.n+' · 圆满完成',
  '你提前完成了组织交办的任务：'+sc.goal+'。上级给予通报表扬，你回到常规仕途轨道，奖励<b>天赋点+1</b>（下局构筑可用）。',sum);
 checkAchievements();
}else if(S.turn>=S.script.deadline){
 var sum2=applyDelta({amb:-6,net:-5,rO:-5});
 S.coolUntil=Math.max(S.coolUntil,S.turn+12);
 history('剧本未达标：'+sc.n);
 log('🎬 剧本「'+sc.n+'」期限已到，目标未达成（'+sc.fmt(S.script.progress)+'），组织调整了你的岗位。'+(sum2?'（'+sum2+'）':''),'bad');
 S.script=null;S.mode='standard';
 S.unit='江州市人民政府办公室';S.city='江州市';
 save();render();
 showResult('剧本结束','📋 '+sc.n+' · 未达标',
  '期限已到，目标未完全达成。组织决定调整你的岗位，考察冷却12个月。胜败乃兵家常事，仕途继续。',sum2);
}
}
function scriptMonthly(){
ensureV6();
if(S.script){
 var sc=scriptById(S.script.id);
 S.script.progress=Math.round((S.script.progress+(sc.target-sc.start)*0.008)*10)/10;
 if(Math.random()<0.4)log('🎬 '+pick(sc.evs));
 checkScriptEnd();
}
if(S.challenge){
 var id=S.challenge.id,win=false,fail=false;
 if(id==='speed'){if(S.rank>=7)win=true;else if(S.turn>=S.challenge.deadline)fail=true;}
 if(id==='cleanlife'&&S.stats6.minClean<90)fail=true;
 if(id==='rich'&&S.money>=200)win=true;
 if(id==='lieflat'&&S.rank>=5)fail=true;
 if(win){
  DEX.challengeWins.push(id);DEX.talentPoints+=1;saveDex();
  var sum=applyDelta({amb:5,loyal:3});
  log('⚡🏆 挑战「'+chalById(id).n+'」达成！奖励天赋点+1。'+(sum?'（'+sum+'）':''),'gold');
  history('挑战达成：'+chalById(id).n);
  S.challenge=null;S.mode='standard';
  toast('🏆 挑战达成：'+chalById(id).n);
  checkAchievements();
 }else if(fail){
  log('⚡ 挑战「'+chalById(id).n+'」失败，回到常规仕途。','bad');
  S.challenge=null;S.mode='standard';
  toast('挑战失败，继续常规仕途');
 }
}
}
// ---------- v6 月度总线与渲染附加 ----------
function v6Monthly(){
ensureV6();
S.stats6.minClean=Math.min(S.stats6.minClean,S.st.clean);
if(hasTrait('tiruo'))S.st.health=clamp(S.st.health-(S.age>=40?2:1),0,100);
if(hasTrait('licai2')&&S.money>0)S.money=Math.round((S.money+S.money*0.003)*10)/10;
if(hasTrait('shoucang')&&curMonth()===12){
 var sc2=applyDelta({money:-2,happy:3});
 log('🏺 年末收藏圈聚会，你淘到一件心头好。'+(sc2?'（'+sc2+'）':''));
}
opinionMonthly();
patrolMonthly();
familyMonthly();
scriptMonthly();
checkAchievements();
}
function v6RenderExtra(){
if(!S)return;
ensureV6();
var mc=$('modeCard');
if(mc){
 var lines=[];
 if(S.script)lines.push(scriptProgressText()+' <button class="chip" id="scriptGo" style="padding:4px 14px;font-size:12.5px">推进剧本 →</button>');
 if(S.challenge)lines.push(challengeProgressText());
 if(S.opinion.active)lines.push('🔥 舆情进行中：'+S.opinion.active.topic+'（热度 '+Math.round(S.opinion.active.heat)+'）<button class="chip" id="opGo" style="padding:4px 14px;font-size:12.5px">去处置 →</button>');
 if(S.patrol.active)lines.push('🔍 巡视组进驻中：第'+(S.patrol.active.step+1)+'/6步 <button class="chip" id="patGo" style="padding:4px 14px;font-size:12.5px">应对巡视 →</button>');
 var rectLeft=S.patrol.rectify.filter(function(r){return !r.done;}).length;
 if(rectLeft)lines.push('📋 巡视整改待销号 '+rectLeft+' 项');
 if(lines.length){
  mc.style.display='block';
  mc.innerHTML='<h2>📌 当前要务</h2><div style="font-size:13.5px;line-height:2.1">'+lines.join('<br>')+'</div>';
  var sg=$('scriptGo');if(sg)sg.addEventListener('click',function(){if(!busy)panelScript();});
  var og=$('opGo');if(og)og.addEventListener('click',function(){if(!busy)panelOpinion();});
  var pg=$('patGo');if(pg)pg.addEventListener('click',function(){if(!busy)panelPatrol();});
 }else mc.style.display='none';
}
if(S.traits&&S.traits.length){
 var pm=$('pMeta');
 if(pm&&pm.innerHTML.indexOf('词条')<0){
  pm.innerHTML+='<br>词条：<b>'+S.traits.map(function(id){var t=traitById(id);return t?t.n:id;}).join(' · ')+'</b>'+
   (S.family6?' · 家风 <b>'+Math.round(S.family6.style)+'</b>':'');
 }
}
var ob=document.querySelector('[data-panel="opinion"]');
if(ob)ob.textContent='📣 舆情'+(S.opinion.active?'🔥':'');
var pb2=document.querySelector('[data-panel="patrol"]');
if(pb2)pb2.textContent='🔍 巡视'+(S.patrol.active?'●':'');
}

// ---------- 构筑开局（覆盖 showStart / startGame） ----------
var selMode='standard',selScript=0,selChallenge=0,selTraits=[],buildPts={},buildPool=0;
var BUILD_KEYS=['cap','exe','exp','grit','clean','loyal','amb'];
var BUILD_BASE={cap:45,exe:42,exp:30,grit:40,clean:80,loyal:55,amb:45};
function buildTotal(){var s=0;BUILD_KEYS.forEach(function(k){s+=buildPts[k];});return s;}
function buildBudget(){var s=0;BUILD_KEYS.forEach(function(k){s+=BUILD_BASE[k];});return s+30+DEX.talentPoints*2;}
function showStart(){
talentChoices=[];
var idx=TALENTS.map(function(_,i){return i;});
for(var i=0;i<3;i++){talentChoices.push(idx.splice(Math.floor(Math.random()*idx.length),1)[0]);}
selTalent=0;selMode='standard';selScript=0;selChallenge=0;selTraits=[];
buildPts=Object.assign({},BUILD_BASE);
function draw(){
 var remain=buildBudget()-buildTotal();
 showSheet('<div class="kicker">新的人生</div><h2>🏛️ 青云之路</h2>'+
  '<p>江州省，2026 年。每月一回合、每回合两次行动；组织考察概率晋升，选岗就任。把柄攒多了巡视组会找上门——你能走到哪一步？</p>'+
  '<div class="field"><label>你的姓名</label><input id="inName" maxlength="8" placeholder="如：李青云" value="'+esc(draw._name||'')+'"></div>'+
  '<div class="field"><label>游戏模式</label><div class="chips">'+
   [['standard','🏛️ 标准仕途'],['script','🎬 剧本模式'],['challenge','⚡ 挑战模式']].map(function(m){
    return '<button class="chip'+(selMode===m[0]?' sel':'')+'" data-mode="'+m[0]+'">'+m[1]+'</button>';}).join('')+
  '</div></div>'+
  (selMode==='script'?'<div class="field"><label>选择剧本</label><div id="scriptBox">'+
   SCRIPTS.map(function(sc,i){return '<button class="talent'+(i===selScript?' sel':'')+'" data-scriptsel="'+i+'"><div class="tt">'+sc.n+'</div><div class="td">'+sc.d+'</div></button>';}).join('')+
  '</div></div>':'')+
  (selMode==='challenge'?'<div class="field"><label>选择挑战</label><div id="chalBox">'+
   CHALLENGES.map(function(c,i){return '<button class="talent'+(i===selChallenge?' sel':'')+'" data-chalsel="'+i+'"><div class="tt">'+c.n+'</div><div class="td">'+c.d+'</div></button>';}).join('')+
  '</div></div>':'')+
  '<div class="field"><label>家庭出身</label><div class="chips">'+
   ORIGINS.map(function(o,i){return '<button class="chip'+(i===selOrigin?' sel':'')+'" data-o="'+i+'">'+o.n+'</button>';}).join('')+
  '</div><p style="font-size:12.5px;color:#6B7686">'+ORIGINS[selOrigin].d+'</p></div>'+
  '<div class="field"><label>入职方式</label><div class="chips">'+
   ENTRIES.map(function(o,i){return '<button class="chip'+(i===selEntry?' sel':'')+'" data-e="'+i+'">'+o.n+'</button>';}).join('')+
  '</div><p style="font-size:12.5px;color:#6B7686">'+ENTRIES[selEntry].d+'</p></div>'+
  '<div class="field"><label>选择天赋（三选一）</label><div>'+
   talentChoices.map(function(ti,i){var t=TALENTS[ti];
    return '<button class="talent'+(i===selTalent?' sel':'')+'" data-t="'+i+'"><div class="tt">'+t.n+'</div><div class="td">'+t.d+'</div></button>';}).join('')+
  '</div></div>'+
  '<div class="field"><label>构筑词条（选 3 个，已选 '+selTraits.length+'/3）</label><div class="chips">'+
   TRAITS.map(function(t){return '<button class="chip'+(selTraits.indexOf(t.id)>=0?' sel':'')+'" data-trait="'+t.id+'" title="'+t.d+'">'+t.n+'</button>';}).join('')+
  '</div><p style="font-size:12.5px;color:#6B7686;line-height:1.7">'+
   (selTraits.length?selTraits.map(function(id){var t=traitById(id);return t.n+'：'+t.d;}).join('<br>'):'点选词条查看效果，正负词条搭配出你的开局流派。')+'</p></div>'+
  '<div class="field"><label>属性构筑（总点数 '+buildBudget()+' · 已用 '+buildTotal()+' · 剩余 '+remain+(DEX.talentPoints?'，含天赋点加成 +'+(DEX.talentPoints*2):'')+'）</label>'+
   BUILD_KEYS.map(function(k){
    return '<div style="display:flex;align-items:center;gap:10px;margin:7px 0;font-size:14px">'+
     '<span style="width:52px;font-weight:700">'+LABEL[k]+'</span>'+
     '<button class="chip" data-build="'+k+':-1" style="padding:5px 14px">−</button>'+
     '<b style="width:34px;text-align:center">'+buildPts[k]+'</b>'+
     '<button class="chip" data-build="'+k+':1" style="padding:5px 14px">＋</button>'+
     '<span class="projbar" style="flex:1"><span class="facfill" style="display:block;width:'+buildPts[k]+'%;background:linear-gradient(90deg,#1d3a5f,#57a7e8)"></span></span></div>';
   }).join('')+
  '<p style="font-size:12px;color:#6B7686">总点数 '+buildBudget()+' 点 = 基础属性 '+(buildBudget()-30-DEX.talentPoints*2)+' 点 + 自由分配 30 点'+(DEX.talentPoints?' + 天赋点加成 '+(DEX.talentPoints*2)+' 点':'')+'；已用 '+buildTotal()+' 点，剩余 '+remain+' 点。加一点扣一点剩余，剩余为 0 时须先减其他属性（单项 20–85）。出身/入职/天赋/词条在此基础上再修正。</p></div>'+
  '<div class="opts"><button class="opt primary" id="startBtn">踏入仕途 →</button></div>');
 function keepName(){var n=$('inName');if(n)draw._name=n.value;}
 Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'),function(b){
  b.addEventListener('click',function(){keepName();selMode=b.getAttribute('data-mode');draw();});});
 Array.prototype.forEach.call(document.querySelectorAll('[data-scriptsel]'),function(b){
  b.addEventListener('click',function(){keepName();selScript=+b.getAttribute('data-scriptsel');draw();});});
 Array.prototype.forEach.call(document.querySelectorAll('[data-chalsel]'),function(b){
  b.addEventListener('click',function(){keepName();selChallenge=+b.getAttribute('data-chalsel');draw();});});
 Array.prototype.forEach.call(document.querySelectorAll('[data-o]'),function(b){
  b.addEventListener('click',function(){keepName();selOrigin=+b.getAttribute('data-o');draw();});});
 Array.prototype.forEach.call(document.querySelectorAll('[data-e]'),function(b){
  b.addEventListener('click',function(){keepName();selEntry=+b.getAttribute('data-e');draw();});});
 Array.prototype.forEach.call(document.querySelectorAll('[data-t]'),function(b){
  b.addEventListener('click',function(){keepName();selTalent=+b.getAttribute('data-t');draw();});});
 Array.prototype.forEach.call(document.querySelectorAll('[data-trait]'),function(b){
  b.addEventListener('click',function(){keepName();
   var id=b.getAttribute('data-trait'),ix=selTraits.indexOf(id);
   if(ix>=0)selTraits.splice(ix,1);
   else if(selTraits.length>=3){toast('词条最多选 3 个，先取消一个');return;}
   else selTraits.push(id);
   draw();});});
 Array.prototype.forEach.call(document.querySelectorAll('[data-build]'),function(b){
  b.addEventListener('click',function(){keepName();
   var p=b.getAttribute('data-build').split(':'),k=p[0],d=+p[1];
   var nv=buildPts[k]+d;
   if(nv<20||nv>85){toast('单项属性须在 20–85 之间');return;}
   if(d>0&&buildBudget()-buildTotal()<=0){toast('点数已用完，先减其他属性');return;}
   buildPts[k]=nv;draw();});});
 $('startBtn').addEventListener('click',function(){keepName();startGame();});
 var sh=$('sheet');if(sh&&draw._scroll!=null)sh.scrollTop=draw._scroll;
}
draw._name='';draw._scroll=null;
draw();
}
function startGame(){
if(selTraits.length!==3){toast('请先选满 3 个构筑词条');return;}
var name=(($('inName')&&$('inName').value)||'').trim()||'李青云';
var origin=ORIGINS[selOrigin],entry=ENTRIES[selEntry],talent=TALENTS[talentChoices[selTalent]];
S={name:name,originName:origin.n,entryName:entry.n,talent:talent.id,talentName:talent.n.replace(/^[^ ]+ /,''),
 age:entry.age,turn:1,acts:2,rank:0,monthsInRank:0,
 unit:'江州省江州市青溪区委办公室',city:'江州市',flags:{},route:ROUTES.organ,routeName:'党委机关',
 st:{cap:buildPts.cap,exe:buildPts.exe,exp:buildPts.exp,grit:buildPts.grit,clean:buildPts.clean,loyal:buildPts.loyal,amb:buildPts.amb,health:85},
 net:35,money:origin.money+(entry.money||0),babi:0,child:10,happy:65,degree:0,
 finance:'none',lifeStyle:1,house:0,coolUntil:0,deferUntil:0,
 rel:{rL:50,rO:45,rR:40,rS:70,rM:55,rJ:50},
 fatigue:{},usedEv:{},fp:[],skelLast:{},memory:[],log:[],history:[],over:false,cause:null,
 faction:null,secretary:null,secCands:null,team:null,unity:60,visits:{},wxBadge:2,lastPay:null,docs:[],
 mode:selMode,traits:selTraits.slice(),script:null,challenge:null};
ensureV4();ensureV6();
applyDelta(origin.delta);applyDelta(entry.delta);
if(talent.id==='beijing')S.net=clamp(S.net+6,0,100);
selTraits.forEach(function(id){
 var t=traitById(id);if(!t)return;
 if(t.init)applyDelta(t.init);
 if(t.money)S.money=Math.max(1,Math.round((S.money+t.money)*10)/10);
 if(t.degree)S.degree+=t.degree;
});
if(DEX.talentPoints>0){DEX.talentPoints=0;saveDex();}
if(selMode==='script'){
 var sc=SCRIPTS[selScript];
 S.rank=sc.rank;S.unit=sc.unit;S.city=sc.city;S.age=Math.max(S.age,29+sc.rank);
 S.script={id:sc.id,progress:sc.start,deadline:1+sc.months};
 genTeamIfNeeded();
 history('剧本开局：'+sc.n+'，就任'+sc.unit);
 log('🎬 剧本「'+sc.n+'」开始：'+sc.d+'。在「当前要务」里推进剧本。','gold');
}else if(selMode==='challenge'){
 var c=CHALLENGES[selChallenge];
 S.challenge={id:c.id,deadline:1+120};
 if(c.id==='cleanlife')S.st.clean=Math.max(S.st.clean,92);
 S.stats6.minClean=S.st.clean;
 history('挑战开局：'+c.n);
 log('⚡ 挑战「'+c.n+'」开始：'+c.d,'gold');
}
history('以'+entry.n+'方式入职江州省，成为一名科员');
log('🎉 '+name+' 通过'+entry.n+'进入体制。天赋：'+talent.n+'；词条：'+
 selTraits.map(function(id){return traitById(id).n;}).join('、'),'gold');
if(DEX.posts.indexOf(S.unit)<0){DEX.posts.push(S.unit);saveDex();}
hideSheet();save();render();
toast(selMode==='script'?'剧本开始！在当前要务推进目标':(selMode==='challenge'?'挑战开始！':'仕途开始！每月可行动 2 次'));
checkAchievements();
}
// ---------- v6 挂钩 ----------
var _talentMul=talentMul;
talentMul=function(key){
 var m=_talentMul(key);
 if(S&&S.traits)S.traits.forEach(function(id){
  var t=traitById(id);
  if(t&&t.mul&&t.mul[key])m*=t.mul[key];
 });
 return m;
};
var _calcInspection=calcInspection;
calcInspection=function(){
 var c=_calcInspection();
 if(hasTrait('beijing2')){
  c.factors.push(['词条·背景深厚',6]);
  c.prob=Math.round(clamp(c.prob+6,3,92)*10)/10;
 }
 if(S&&S.opinion&&S.opinion.public>=75){
  c.factors.push(['网民口碑良好',3]);
  c.prob=Math.round(clamp(c.prob+3,3,92)*10)/10;
 }
 return c;
};
var _v5Monthly=v5Monthly;
v5Monthly=function(){_v5Monthly();v6Monthly();};
var _render=render;
render=function(){_render();v6RenderExtra();};
var _hideSheet=hideSheet;
hideSheet=function(){_hideSheet();setTimeout(tryShowAch,60);};
var _afterChange=afterChange;
afterChange=function(){_afterChange();checkAchievements();};
var _showEvent=showEvent;
showEvent=function(ev){
 if(ev&&ev.id&&!DEX.events[ev.id]){DEX.events[ev.id]=ev.t||ev.id;saveDex();}
 _showEvent(ev);
};
var _choosePost=choosePost;
choosePost=function(post,target,prob){
 if(DEX.posts.indexOf(post.name)<0){DEX.posts.push(post.name);saveDex();}
 _choosePost(post,target,prob);
 checkAchievements();
};
var _finalScore=finalScore;
finalScore=function(){
 var extra=S&&S.family6?Math.round(S.family6.style*2):0;
 return _finalScore()+extra;
};
var _endGame=endGame;
endGame=function(cause,extra){
 if(S&&!S.over){
  ensureV6();
  var e=endingOf(cause);
  DEX.endings[e.t]=(DEX.endings[e.t]||0)+1;saveDex();
  if(S.challenge){
   var id=S.challenge.id,win=false;
   if(id==='cleanlife'&&cause!=='fall'&&S.stats6.minClean>=90)win=true;
   if(id==='lieflat'&&cause==='retire'&&S.rank<=2)win=true;
   if(id==='rich'&&cause!=='fall'&&S.money>=200)win=true;
   if(id==='speed'&&S.rank>=7)win=true;
   if(win&&DEX.challengeWins.indexOf(id)<0){
    DEX.challengeWins.push(id);DEX.talentPoints+=1;saveDex();
    log('⚡🏆 挑战「'+chalById(id).n+'」达成！奖励天赋点+1。','gold');
   }
   S.challenge=null;
  }
  S._finalAch=true;
 }
 _endGame(cause,extra);
 checkAchievements();
};


// ===== v7: 同服赛季 / 二周目继承 / 战报 / 饭局 / 抢险 / 直播助农 / 暗访 / 深夜电话 =====
var RIVAL_NAMES=[['孙浩然','同事对手'],['吴启明','选调生同期'],['郑雅琴','组织部新星'],['何建军','基层实干派'],['罗子豪','背景深厚派']];
function ensureV7(){
if(!S)return;
if(!S.rivals){
 S.rivals=RIVAL_NAMES.map(function(r,i){
  return {name:r[0],tag:r[1],score:ri(500,1500)+i*ri(0,300),pace:ri(55,115),rank:0,fac:pick(['sec','gov','local','air'])};
 });
}
if(!S.season7)S.season7={reported:-1,reportedTurn:0,firstViceDept:null};
if(S.gen==null)S.gen=1;
if(!S.chronicle)S.chronicle=[];
if(S.banquetN==null)S.banquetN=0;
if(S.liveN==null)S.liveN=0;
if(S.underN==null)S.underN=0;
if(S.nightN==null)S.nightN=0;
if(S.rescue===undefined)S.rescue=null;
if(S.nightPending===undefined)S.nightPending=null;
if(S.rescueDone==null)S.rescueDone=0;
}
function rivalRank(r){return clamp(Math.floor(r.score/1500),0,10);}
function mySeasonScore(){return finalScore();}
function reportSeason(force){
if(!S)return;
ensureV7();
var sc=mySeasonScore();
if(!force&&sc<=S.season7.reported&&S.turn===S.season7.reportedTurn)return;
S.season7.reported=Math.max(S.season7.reported,sc);
S.season7.reportedTurn=S.turn;
fetch('/api/season',{method:'POST',headers:authHeaders(),
 body:JSON.stringify({name:S.name,score:sc,rank:S.rank,turn:S.turn,
  ending:S.over?endingOf(S.cause).t:''})}).catch(function(){});
}
function seasonDaysLeft(){
var now=new Date();
var bj=new Date(now.toLocaleString('en-US',{timeZone:'Asia/Shanghai'}));
var end=new Date(bj.getFullYear(),bj.getMonth()+1,1);
return Math.max(0,Math.ceil((end-bj)/864e5));
}
function panelSeason(){
ensureV7();
reportSeason(true);
var sc=mySeasonScore();
var rivals=S.rivals.slice().sort(function(a,b){return b.score-a.score;});
var rivalRows=rivals.map(function(r){
 var rr=rivalRank(r);
 return '<div class="seasonrow"><span>'+(rr>S.rank?'🔺':(rr<S.rank?'🔻':'▪️'))+' '+esc(r.name)+' <small style="color:#6B7686">'+esc(r.tag)+'</small></span>'+
  '<span>'+RANKS[rr]+' · '+Math.round(r.score)+' 分</span></div>';
}).join('');
var fd=S.season7.firstViceDept;
showSheet('<div class="kicker">同服竞争 · 自然月赛季</div><h2>🏟️ 赛季冲榜</h2>'+
 '<p>本赛季还剩 <b>'+seasonDaysLeft()+'</b> 天。你的当前仕途评分 <b>'+sc+' 分</b>（'+RANKS[S.rank]+' · 第 '+S.turn+' 回合），已自动上报赛季榜。同名只保留最高分，刷分无效；赛季榜为服务端内存存储，服务重启后清零。</p>'+
 '<div class="delta"><b>🎯 冲榜里程碑</b><br>'+
 (fd?('本局「先上副厅」已被 <b>'+esc(fd)+'</b> 拿下。'):'本局尚无人晋升副厅级（副市长），「先上副厅」里程碑虚位以待——影子对手们也在冲。')+
 '<br>下一目标：'+(S.rank>=10?'守住省长宝座，冲赛季总冠军':('晋升'+RANKS[S.rank+1]+'，评分再涨约 1500 分'))+'</div>'+
 '<h3 style="margin:12px 0 4px">👥 影子对手（与你同台竞争同一批岗位）</h3>'+rivalRows+
 '<div class="seasonrow me"><span>⭐ '+esc(S.name)+'（你）</span><span>'+RANKS[S.rank]+' · '+sc+' 分</span></div>'+
 '<h3 style="margin:14px 0 4px">🏆 本赛季全服榜单</h3>'+
 '<div id="seasonList"><p style="color:#6B7686">加载中…</p></div>'+
 '<div class="opts"><button class="opt" id="seasonRefresh" style="text-align:center">🔄 刷新榜单</button></div>'+
 panelClose());
bindClose();
function loadList(){
 fetch('/api/season').then(function(r){return r.json();}).then(function(d){
  var el=$('seasonList');if(!el)return;
  var list=d.list||[];
  var html='';
  if(d.championPrev)html+='<p style="font-size:13px;color:#8a6d1f">👑 上赛季冠军：<b>'+esc(d.championPrev.name)+'</b>（'+d.championPrev.score+' 分）</p>';
  if(!list.length){el.innerHTML=html+'<p style="color:#6B7686">本赛季还没有人上榜，你的成绩马上就来。</p>';return;}
  var myIx=-1;
  list.forEach(function(e,i){if(e.name===S.name)myIx=i;});
  html+=list.map(function(e,i){
   var medals=['🥇','🥈','🥉'];
   return '<div class="seasonrow'+(e.name===S.name?' me':'')+'"><span>'+(medals[i]||(i+1)+'.')+' '+esc(e.name)+
    ' <small style="color:#6B7686">'+RANKS[clamp(e.rank||0,0,10)]+(e.ending?' · '+esc(e.ending):'')+'</small></span><b>'+e.score+' 分</b></div>';
  }).join('');
  if(myIx>0)html+='<p style="font-size:13px;margin-top:8px">你排第 <b>'+(myIx+1)+'</b> 名，距上一名 <b>'+esc(list[myIx-1].name)+'</b> 还差 <b>'+(list[myIx-1].score-list[myIx].score)+'</b> 分。</p>';
  else if(myIx===0)html+='<p style="font-size:13px;margin-top:8px">👑 你暂居本赛季榜首，守住！</p>';
  else html+='<p style="font-size:13px;margin-top:8px">你尚未进入前 20，继续升官涨分。</p>';
  el.innerHTML=html;
 }).catch(function(){
  var el=$('seasonList');if(el)el.innerHTML='<p style="color:#6B7686">赛季榜暂时连不上，影子对手榜照常可看。</p>';
 });
}
setTimeout(loadList,550);
var rb=$('seasonRefresh');
if(rb)rb.addEventListener('click',function(){reportSeason(true);loadList();toast('已上报最新评分并刷新');});
}
function v7Monthly(){
ensureV7();
if(S.over)return;
// 影子对手推进
S.rivals.forEach(function(r){
 var before=rivalRank(r);
 r.score+=r.pace*(0.65+Math.random()*0.75);
 var after=rivalRank(r);
 if(after>before){
  log('👥 影子对手 '+r.name+' 晋升'+RANKS[after]+'，同台竞争压力+1。',after>S.rank?'bad':'');
  if(after>=7&&!S.season7.firstViceDept){
   S.season7.firstViceDept=r.name;
   log('🏟️ 里程碑：'+r.name+' 率先晋升副厅级，拿下本局「先上副厅」。','bad');
   pushWx('rival','不好意思，先走一步了。副厅的岗位，咱们下轮再争。');
  }
 }
});
if(S.rank>=7&&!S.season7.firstViceDept){
 S.season7.firstViceDept=S.name;
 log('🏟️ 里程碑：你率先晋升副厅级，拿下本局「先上副厅」！','gold');
}
reportSeason(false);
// 抢险触发（季节+随机）
if(!S.rescue&&S.rank>=2){
 var m=curMonth(),p=0,kind=null;
 if(m>=6&&m<=8){p=0.13;kind='flood';}
 else if(m===12||m===1){p=0.06;kind='fire';}
 else if(m>=3&&m<=5){p=0.05;kind='fire';}
 if(Math.random()<0.018){p=1;kind='quake';}
 if(kind&&Math.random()<p)startRescue(kind);
}
// 深夜电话排队（由 maybeEvent 弹出）
if(!S.nightPending&&Math.random()<0.2){
 S.nightPending=pick(NIGHT_CALLS).id;
}
}
function v7RenderExtra(){
if(!S)return;
ensureV7();
var mc=$('modeCard');if(!mc)return;
var lines=[];
if(S.rescue)lines.push('🚨 抢险进行中：'+S.rescue.title+'（险情 '+Math.round(S.rescue.sev)+'）<button class="chip" id="rescueGo" style="padding:4px 14px;font-size:12.5px">指挥调度 →</button>');
if(S.nightPending)lines.push('📞 深夜来电未接：'+nightCallById(S.nightPending).who+'<button class="chip" id="nightGo" style="padding:4px 14px;font-size:12.5px">查看来电 →</button>');
var ahead=S.rivals.filter(function(r){return rivalRank(r)>S.rank;}).length;
if(ahead>=2)lines.push('🏟️ 已有 '+ahead+' 名影子对手职级超过你，赛季榜告急。');
if(!lines.length)return;
if(mc.style.display==='none'){mc.style.display='block';mc.innerHTML='<h2>📌 当前要务</h2>';}
if(mc.innerHTML.indexOf('抢险进行中')<0&&mc.innerHTML.indexOf('深夜来电')<0&&mc.innerHTML.indexOf('影子对手职级')<0){
 mc.innerHTML+='<div style="font-size:13.5px;line-height:2.1">'+lines.join('<br>')+'</div>';
}
var rg=$('rescueGo');if(rg)rg.addEventListener('click',function(){if(!busy)panelRescue();});
var ng=$('nightGo');if(ng)ng.addEventListener('click',function(){if(!busy)showNightCall();});
}

// ---------- 战报分享 ----------
function drawReportCard(cb){
ensureV7();
var c=document.createElement('canvas');c.width=750;c.height=1125;
var x=c.getContext('2d');
var g=x.createLinearGradient(0,0,0,1125);
g.addColorStop(0,'#7d161c');g.addColorStop(0.32,'#a81e24');g.addColorStop(0.34,'#fffdf7');g.addColorStop(1,'#f3ead2');
x.fillStyle=g;x.fillRect(0,0,750,1125);
x.strokeStyle='#d9b45b';x.lineWidth=6;x.strokeRect(18,18,714,1089);
x.fillStyle='#ffd9a8';x.textAlign='center';
x.font='700 30px "PingFang SC","Microsoft YaHei",sans-serif';
x.fillText('江 州 省 · 仕 途 战 报',375,72);
x.fillStyle='#fff';x.font='800 64px "PingFang SC","Microsoft YaHei",sans-serif';
x.fillText('青 云 之 路',375,150);
x.font='700 27px "PingFang SC","Microsoft YaHei",sans-serif';x.fillStyle='#ffe9c4';
x.fillText(S.over?endingOf(S.cause).t:('现任 · '+RANKS[S.rank]),375,205);
function body(img){
 // 立绘
 x.save();
 x.beginPath();x.arc(375,345,92,0,Math.PI*2);x.clip();
 if(img){x.drawImage(img,283,253,184,184);}
 else{x.fillStyle='#1d3a5f';x.fillRect(283,253,184,184);
  x.fillStyle='#f5d98b';x.font='800 84px sans-serif';x.fillText(S.name.charAt(0),375,378);}
 x.restore();
 x.strokeStyle='#d9b45b';x.lineWidth=5;
 x.beginPath();x.arc(375,345,92,0,Math.PI*2);x.stroke();
 x.fillStyle='#26303a';x.font='800 46px "PingFang SC","Microsoft YaHei",sans-serif';
 x.fillText(S.name,375,505);
 x.font='700 28px "PingFang SC","Microsoft YaHei",sans-serif';x.fillStyle='#a81e24';
 x.fillText(RANKS[S.rank]+'（'+GRADES[S.rank]+'）· '+esc(S.unit).slice(0,22),375,552);
 x.fillStyle='#6b6252';x.font='400 25px "PingFang SC","Microsoft YaHei",sans-serif';
 x.fillText(S.age+' 岁 · 仕途第 '+S.turn+' 回合 · 第 '+S.gen+' 代'+(S.traits&&S.traits.length?' · '+S.traits.map(function(id){var t=traitById(id);return t?t.n.replace(/^[^ ]+ /,''):'';}).join(' '):''),375,595);
 x.fillStyle='#1d3a5f';x.font='800 58px sans-serif';
 x.fillText(finalScore()+' 分',375,672);
 // 属性条
 var keys=[['cap','能力'],['exe','执行'],['exp','经验'],['grit','魄力'],['clean','廉洁'],['loyal','忠诚'],['amb','野心'],['health','健康']];
 keys.forEach(function(k,i){
  var col=i%4,row=Math.floor(i/4);
  var bx=70+col*165,by=712+row*74;
  x.fillStyle='#6b6252';x.font='700 22px sans-serif';x.textAlign='left';
  x.fillText(k[1]+' '+Math.round(S.st[k[0]]),bx,by);
  x.fillStyle='#e8dfc8';x.fillRect(bx,by+10,140,12);
  x.fillStyle=k[0]==='clean'?'#2e8b6e':'#a81e24';
  x.fillRect(bx,by+10,140*clamp(S.st[k[0]],0,100)/100,12);
 });
 x.textAlign='center';
 // 任职年表
 x.fillStyle='#7d161c';x.font='800 27px "PingFang SC","Microsoft YaHei",sans-serif';
 x.fillText('— 任 职 年 表 —',375,902);
 x.fillStyle='#4a4234';x.font='400 23px "PingFang SC","Microsoft YaHei",sans-serif';
 var hist=S.history.slice(-4);
 hist.forEach(function(h,i){
  var t=h.y+'年 · '+h.m;if(t.length>30)t=t.slice(0,30)+'…';
  x.fillText(t,375,942+i*34);
 });
 // 二维码占位 + 地址
 var qx=596,qy=966,qs=104,cell=qs/12;
 x.fillStyle='#fff';x.fillRect(qx-8,qy-8,qs+16,qs+16);
 x.fillStyle='#26303a';
 for(var i2=0;i2<12;i2++)for(var j2=0;j2<12;j2++){
  var seed=Math.sin((i2*31+j2*17+7)*127.1)*43758.5453;
  if(seed-Math.floor(seed)>0.52)x.fillRect(qx+i2*cell,qy+j2*cell,cell-1,cell-1);
 }
 x.fillRect(qx,qy,cell*3,cell*3);x.fillRect(qx+qs-cell*3,qy,cell*3,cell*3);x.fillRect(qx,qy+qs-cell*3,cell*3,cell*3);
 x.fillStyle='#6b6252';x.font='400 21px sans-serif';x.textAlign='left';
 x.fillText('扫码同台竞技（示意）',70,1006);
 x.fillText('sxltx-container.go.altare.global',70,1042);
 x.fillText('纯属虚构 · 江州省为虚构省份',70,1078);
 cb(c.toDataURL('image/png'));
}
var img=new Image();
img.crossOrigin='anonymous';
img.onload=function(){body(img);};
img.onerror=function(){body(null);};
img.src=IMG+'hero.jpg';
}
function panelReport(){
ensureV7();
showSheet('<div class="kicker">战报分享</div><h2>🖼️ 仕途战报卡</h2>'+
 '<p>正在绘制战报图（立绘、最高职务、任职年表、评分）…</p><div id="reportBox"></div>'+panelClose());
bindClose();
drawReportCard(function(url){
 var box=$('reportBox');if(!box)return;
 box.innerHTML='<img class="reportimg" src="'+url+'" alt="仕途战报">'+
  '<div class="opts"><a class="opt primary" href="'+url+'" download="青云之路战报.png" '+
  'style="display:block;text-align:center;text-decoration:none">⬇️ 下载战报图</a></div>'+
  '<p style="font-size:12.5px;color:#6B7686;text-align:center">手机上也可长按图片保存，发朋友圈晒仕途。</p>';
});
}

// ---------- 二周目继承 ----------
function inheritPreview(){
ensureV7();
return {
 net:clamp(Math.round(35+S.net*0.4),0,95),
 money:Math.max(15,Math.round(S.money*0.6*10)/10),
 style:S.family6?Math.round(S.family6.style):60,
 prestige:S.rank,
 facMine:S.faction?S.faction.mine:null,
 facFavor:S.faction?Math.round(S.faction.favor[S.faction.mine||'sec']):50
};
}
function showInherit(){
ensureV7();
var p=inheritPreview();
var facName=p.facMine?FACTIONS[p.facMine].n:'无派系';
showSheet('<div class="kicker">二周目 · 家族传承</div><h2>👨‍👧 子女接棒</h2>'+
 '<p>'+esc(S.name)+'的仕途落幕，但家族的故事还没结束。子女以<b>干部家庭</b>出身入职，继承上一代的积累：</p>'+
 '<div class="factors">'+
 '<div class="row"><span>🤝 人脉网络（继承 40%）</span><b class="plus">'+p.net+'</b></div>'+
 '<div class="row"><span>💰 家产（继承 60%）</span><b class="plus">'+p.money+' 万</b></div>'+
 '<div class="row"><span>🏮 家风</span><b class="plus">'+p.style+'</b></div>'+
 '<div class="row"><span>♟️ 派系渊源</span><b class="plus">'+facName+'（好感 '+p.facFavor+'）</b></div>'+
 '<div class="row"><span>🏛️ 家族声望（上一代最高 '+RANKS[S.rank]+'）</span><b class="plus">第 '+(S.gen+1)+' 代</b></div>'+
 '<div class="row"><span>🎁 传承词条</span><b class="plus">背景深厚 · '+(p.style>=70?'清廉自守':'八面玲珑')+' · 基层历练</b></div>'+
 '</div>'+
 '<div class="field"><label>子女姓名</label><input id="childName" maxlength="8" value="'+esc(S.name.charAt(0))+'承志"></div>'+
 '<div class="opts"><button class="opt primary" id="inheritGo">子女接棒，开启第 '+(S.gen+1)+' 代仕途 →</button>'+
 '<button class="opt" id="inheritBack" style="text-align:center">再想想</button></div>');
$('inheritBack').addEventListener('click',hideSheet);
$('inheritGo').addEventListener('click',function(){
 var nm=($('childName').value||'').trim()||(S.name.charAt(0)+'承志');
 startChildGame(nm,p);
});
}
function startChildGame(nm,p){
var old=S;
var talent=pick(TALENTS);
var traits=['beijing2',p.style>=70?'qinglian2':'bamian2','jiceng'];
S={name:nm,originName:'干部家庭',entryName:'选调生',talent:talent.id,
 talentName:talent.n.replace(/^[^ ]+ /,''),
 age:24,turn:1,acts:2,rank:0,monthsInRank:0,
 unit:'江州省江州市青溪区委办公室',city:'江州市',flags:{},route:ROUTES.organ,routeName:'党委机关',
 st:{cap:48,exe:45,exp:32,grit:42,clean:p.style>=70?86:78,loyal:58,amb:52,health:88},
 net:p.net,money:p.money,babi:0,child:10,happy:68,degree:0,
 finance:'none',lifeStyle:1,house:0,coolUntil:0,deferUntil:0,
 rel:{rL:58,rO:52,rR:40,rS:70,rM:68,rJ:55},
 fatigue:{},usedEv:{},fp:[],skelLast:{},memory:[],log:[],history:[],over:false,cause:null,
 faction:null,secretary:null,secCands:null,team:null,unity:60,visits:{},wxBadge:2,lastPay:null,docs:[],
 mode:'standard',traits:traits,script:null,challenge:null,
 gen:old.gen+1,
 chronicle:(old.chronicle||[]).concat([
  '第'+old.gen+'代 '+old.name+'：最高任'+RANKS[old.rank]+'，结局「'+endingOf(old.cause).t+'」，评分 '+finalScoreOf(old)+' 分'])
};
ensureV4();ensureV6();ensureV7();
if(p.facMine&&S.faction){
 S.faction.mine=p.facMine;
 S.faction.favor[p.facMine]=clamp(p.facFavor,0,100);
}
if(S.family6)S.family6.style=p.style;
traits.forEach(function(id){var t=traitById(id);if(t&&t.init)applyDelta(t.init);});
S.net=p.net;S.money=p.money; // 继承数值与清单明示一致
history('第'+S.gen+'代接棒：'+nm+'以选调生身份入职，家族声望加持');
log('👨‍👧 '+nm+' 接过上一代的接力棒。父亲/母亲最高任'+RANKS[old.rank]+'，老领导们都念旧情，人脉与家风一并继承。','gold');
log('📜 家族大事记：'+S.chronicle.join('；'));
hideSheet();save();render();
toast('第 '+S.gen+' 代仕途开始！');
}
function finalScoreOf(o){
var keep=S;S=o;var v=finalScore();S=keep;return v;
}

// ---------- 饭局座次敬酒 ----------
function banquetSVG(){
var seats=[['主宾\\n赵国梁',200,52,'#a81e24'],['副宾\\n周文斌',292,86,'#1d3a5f'],
 ['企业家\\n钱总',318,168,'#b97a10'],['同事\\n孙浩然',262,232,'#7a4a21'],
 ['秘书\\n小陈',138,232,'#2e8b6e'],['下属\\n小刘',82,168,'#5b93c4'],
 ['陪客\\n老吴',108,86,'#8a5a10']];
var h='<svg viewBox="0 0 400 290" style="width:100%;height:auto" role="img" aria-label="饭局圆桌座次图">';
h+='<circle cx="200" cy="150" r="86" fill="#f8ecd2" stroke="#c9a45c" stroke-width="4"/>';
h+='<circle cx="200" cy="150" r="40" fill="#fffdf7" stroke="#e3d5ae" stroke-width="2"/>';
h+='<text x="200" y="146" font-size="15" font-weight="800" fill="#7d161c" text-anchor="middle">江州大酒店</text>';
h+='<text x="200" y="168" font-size="12" fill="#6B7686" text-anchor="middle">牡丹厅 · 圆桌</text>';
seats.forEach(function(s){
 var lines=s[0].split('\\n');
 h+='<circle cx="'+s[1]+'" cy="'+s[2]+'" r="30" fill="'+s[3]+'"/>';
 h+='<text x="'+s[1]+'" y="'+(s[2]-3)+'" font-size="12.5" font-weight="800" fill="#fff" text-anchor="middle">'+lines[0]+'</text>';
 h+='<text x="'+s[1]+'" y="'+(s[2]+14)+'" font-size="11.5" fill="#ffe9c4" text-anchor="middle">'+lines[1]+'</text>';
});
h+='<circle cx="200" cy="248" r="30" fill="#fff" stroke="#a81e24" stroke-width="3" stroke-dasharray="5 4"/>';
h+='<text x="200" y="245" font-size="12.5" font-weight="800" fill="#a81e24" text-anchor="middle">你的</text>';
h+='<text x="200" y="260" font-size="11.5" fill="#a81e24" text-anchor="middle">位置？</text>';
h+='</svg>';
return h;
}
function panelBanquet(){
ensureV7();
if(S.over){toast('仕途已落幕');return;}
if(!spendAct())return;
S.banquetN++;
var state={score:0,drunk:0};
var jiu=S.talent==='jiu'||hasTrait('jiuliang');
showSheet('<div class="kicker">饭局规矩 · 第 '+S.banquetN+' 局</div><h2>🍶 今晚这局，你坐哪？</h2>'+
 '<div class="seatwrap">'+banquetSVG()+'</div>'+
 '<p>主宾是直属领导赵国梁，副宾组织部长周文斌，企业家钱总做东想谈项目，同事孙浩然也在。座次就是政治——你选哪个位置？</p>'+
 '<div class="opts">'+
 '<button class="opt" data-seat="main">🪑 坐主陪位（正对主宾，负责全场节奏）</button>'+
 '<button class="opt" data-seat="sub">🪑 坐副陪位（主宾左手边，贴身服务）</button>'+
 '<button class="opt" data-seat="last">🪑 坐末座（靠门上菜位，低调倒酒）</button>'+
 '<button class="opt" data-seat="boss">🪑 抢坐主宾旁边的高位（显眼）</button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-seat]'),function(b){
 b.addEventListener('click',function(){
  var seat=b.getAttribute('data-seat');
  if(seat==='main'){state.score+=2;toast('主陪位：你负责控场，领导很放心');}
  else if(seat==='sub'){state.score+=1;toast('副陪位：贴身服务领导，稳妥');}
  else if(seat==='last'){state.score+=0;toast('末座：低调，但存在感也低');}
  else{state.score-=2;toast('⚠️ 抢了高位，周文斌脸色不太好看');}
  banquetToast(state,jiu);
 });
});
}
function banquetToast(state,jiu){
showSheet('<div class="kicker">饭局规矩 · 敬酒顺序</div><h2>🍶 第一杯，先敬谁？</h2>'+
 '<p>酒过一巡，轮到你敬酒了。顺序错了，整晚白忙。'+(jiu?'你酒量好，心里有底。':'你酒量一般，悠着点。')+'</p>'+
 '<div class="opts">'+
 '<button class="opt" data-t="leader">🥂 先敬主宾赵国梁，再敬周文斌</button>'+
 '<button class="opt" data-t="boss">🥂 先敬做东的钱总（人家请客）</button>'+
 '<button class="opt" data-t="rival">🥂 先敬孙浩然（同僚先干为敬）</button>'+
 '<button class="opt" data-t="all">🥂 举杯敬全场，一杯全带过</button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-t]'),function(b){
 b.addEventListener('click',function(){
  var t=b.getAttribute('data-t');
  if(t==='leader'){state.score+=2;state.drunk+=1;toast('规矩到位，赵国梁笑着干了');}
  else if(t==='boss'){state.score-=1;state.drunk+=1;toast('⚠️ 先敬企业家，领导们笑容淡了');}
  else if(t==='rival'){state.score-=2;state.drunk+=1;toast('⚠️ 越过领导先敬同僚，失礼了');}
  else{state.score+=0;toast('全场一杯，省事但没重点');}
  banquetFinale(state,jiu);
 });
});
}
function banquetFinale(state,jiu){
showSheet('<div class="kicker">饭局规矩 · 收尾</div><h2>🍶 酒到酣处，钱总凑过来</h2>'+
 '<p>钱总低声说：「领导，项目的事还得您多关照。今晚我买单，再给您备了点『土特产』放车里了。」赵国梁已经有点上头，还在举杯。</p>'+
 '<div class="opts">'+
 '<button class="opt" data-f="block">🛡️ 替领导挡酒，土特产坚决退回</button>'+
 '<button class="opt" data-f="drink">🍶 自己干了这杯，陪领导尽兴，土特产不收</button>'+
 '<button class="opt" data-f="take">🎁 笑纳土特产，项目的事好说</button>'+
 '<button class="opt" data-f="leave">🚪 借口家里有事，提前离席</button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-f]'),function(b){
 b.addEventListener('click',function(){
  var f=b.getAttribute('data-f'),d,txt;
  var drunkHurt=jiu?0:-3;
  if(f==='block'){state.score+=2;d={rL:5,rO:3,net:4,clean:2,health:drunkHurt};
   txt='你替领导挡下三杯，又当面退回土特产。赵国梁拍着你的肩：「懂规矩，守底线，好同志。」';}
  else if(f==='drink'){state.score+=1;state.drunk+=2;d={rL:4,net:5,health:jiu?-1:-5};
   txt='你陪领导喝到尽兴，土特产没收。领导记住了你的酒量和分寸。';}
  else if(f==='take'){state.score-=1;d={net:6,money:3,babi:ri(5,8),clean:-4};
   txt='土特产里是两瓶名酒和一张购物卡。钱总笑得意味深长——把柄就这么留下了。';}
  else{d={rL:-2,net:-2,health:2,happy:3};
   txt='你提前离席，领导有点扫兴，但胃和家人都得到了照顾。';}
  if(state.score>=4){d.net=(d.net||0)+3;d.rL=(d.rL||0)+2;
   txt+=' 整场座次敬酒无可挑剔，你成了圈子里「懂规矩」的人。';}
  if(state.score<=-2){d.rO=(d.rO||0)-3;d.net=(d.net||0)-2;
   txt+=' 座次敬酒接连失礼，散席时周文斌意味深长地看了你一眼。';}
  var mishap=false;
  if(!jiu&&state.drunk>=2&&Math.random()<0.3){
   mishap=true;d.health=(d.health||0)-4;d.rL=(d.rL||0)-3;
   txt+=' 你喝多了，席间说了几句不该说的话，第二天追悔莫及。';
  }
  var sum=applyDelta(d);
  log('🍶 饭局应酬（规矩分 '+state.score+'）：'+txt+(sum?'（'+sum+'）':''),mishap?'bad':'good');
  save();render();
  showResult('饭局散场','🍶 规矩分 '+state.score,txt,sum);
  checkFatal();
 });
});
}

// ---------- 抢险指挥调度 ----------
var RESCUE_KINDS={
 flood:{i:'🌊',t:'防汛抢险',unit:'水位',pts:['青溪河堤防段','低洼棚户区','水库溢洪道'],
  teams:'消防救援、武警官兵、医疗队、物资车队'},
 fire:{i:'🔥',t:'火灾扑救',unit:'火势',pts:['老旧小区火场','化工仓库','山林火线'],
  teams:'消防支队、森林消防、医疗队、供水保障车'},
 quake:{i:'🏚️',t:'抗震救灾',unit:'险情',pts:['倒塌民房废墟','受损学校','断路的山村'],
  teams:'消防搜救、武警、医疗队、工程抢险队'}
};
function startRescue(kind){
var k=RESCUE_KINDS[kind];
S.rescue={kind:kind,title:k.t,sev:ri(45,72),step:0,score:0,
 city:S.city||'江州市',pts:k.pts.slice()};
log('🚨 '+k.i+' '+S.rescue.city+'发生险情：'+k.t+'！'+k.unit+'指数 '+S.rescue.sev+'，指挥部已成立，等你调度。','bad');
pushWx('leader','险情就是命令，你牵头指挥调度，我马上到现场。');
save();
}
function panelRescue(){
ensureV7();
if(!S.rescue){
 showSheet('<div class="kicker">应急指挥</div><h2>🚨 抢险指挥调度</h2>'+
  '<p>当前辖区无重大险情。汛期（6–8月）防汛、冬春防火、地震随机触发，届时地图上险情点闪烁，你来调度'+
  '消防/武警/医疗/物资队伍。已成功处置险情 <b>'+S.rescueDone+'</b> 次。</p>'+
  '<div class="opts"><button class="opt" id="rescueDrill">🧯 组织一次应急演练（耗1行动）</button></div>'+panelClose());
 bindClose();
 $('rescueDrill').addEventListener('click',function(){
  if(!spendAct())return;
  var sum=applyDelta({exe:ri(2,4),loyal:2,health:-1});
  log('🧯 应急演练完成，队伍拉得出、打得响。'+(sum?'（'+sum+'）':''),'good');
  hideSheet();afterChange();toast('演练完成，执行力提升');
 });
 return;
}
var r=S.rescue,k=RESCUE_KINDS[r.kind];
var pts=r.pts.map(function(p){return '<span class="dangerpt">'+k.i+' '+esc(p)+'</span>';}).join('');
showSheet('<div class="kicker">应急指挥部 · 第 '+(r.step+1)+'/3 步决策</div>'+
 '<h2>'+k.i+' '+r.title+' · '+esc(r.city)+'</h2>'+
 mapSVG(r.city,false)+
 '<div style="text-align:center;margin-top:6px">'+pts+'</div>'+
 '<p>'+k.unit+'指数 <b>'+Math.round(r.sev)+'</b>/100（越低越安全）。可调度力量：'+k.teams+'。怎么部署？</p>'+
 '<div class="rescuebar"><i style="width:'+clamp(r.sev,0,100)+'%"></i></div>'+
 '<div class="opts">'+
 '<button class="opt" data-r="focus">🎯 集中力量保重点（主攻最危险点位）</button>'+
 '<button class="opt" data-r="spread">🧭 分兵把口（各点位均衡布防）</button>'+
 '<button class="opt" data-r="evac">🏃 先疏散群众，再处置险情</button>'+
 '<button class="opt" data-r="help">📞 请求上级增援（慢，但力量足）</button>'+
 '<button class="opt" data-r="front">🦺 亲临一线靠前指挥（涨口碑，伤身体）</button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-r]'),function(b){
 b.addEventListener('click',function(){rescueStep(b.getAttribute('data-r'));});
});
}
function rescueStep(choice){
var r=S.rescue,k=RESCUE_KINDS[r.kind];
var eff=0,txt='',d={};
if(choice==='focus'){eff=ri(14,24)+(S.st.exe-50)*0.12;r.score+=2;
 txt='主力压到最危险点位，险情被遏制住势头。';}
else if(choice==='spread'){eff=ri(10,18);r.score+=1;
 txt='各点位均衡布防，没有一处失守，但推进偏慢。';}
else if(choice==='evac'){eff=ri(6,12);r.score+=3;d.loyal=3;
 txt='群众全部安全转移，零伤亡。险情还在，但人命保住了——这是最大的政绩。';}
else if(choice==='help'){eff=r.step>=1?ri(20,30):ri(2,6);r.score+=1;d.rL=2;
 txt=r.step>=1?'上级增援赶到，专业力量接管，处置提速。':'增援还在路上，你只能先顶住。';}
else if(choice==='front'){eff=ri(16,26)+(S.st.grit-50)*0.1;r.score+=3;
 d.health=-ri(3,6);d.loyal=4;d.rL=3;
 txt='你穿着雨靴站在堤坝/火场一线，镜头记录下这一幕，队伍士气大振。';}
var surge=Math.random()<0.3?ri(6,14):0;
r.sev=clamp(r.sev-eff+surge,0,100);
r.step++;
if(surge)txt+=' 但'+k.unit+'突然反扑，指数回升 '+surge+'。';
log('🚨 '+r.title+'第'+r.step+'步：'+txt+'（'+k.unit+'指数 '+Math.round(r.sev)+'）',surge?'bad':'good');
var sum=applyDelta(d);
save();render();
if(r.sev<=15||r.step>=3){finishRescue(txt,sum);return;}
showResult('指挥调度','🚨 第 '+r.step+' 步完成',txt+'<br>'+k.unit+'指数现为 <b>'+Math.round(r.sev)+'</b>，还需继续决策。',sum,
 function(){panelRescue();});
}
function finishRescue(lastTxt,lastSum){
var r=S.rescue,k=RESCUE_KINDS[r.kind];
var win=r.sev<=35;
S.rescue=null;
var d,txt;
if(win){
 S.rescueDone++;
 d={loyal:ri(4,7),amb:3,rL:4,exp:3};
 txt=r.title+'处置成功，'+k.unit+'指数压到 '+Math.round(r.sev)+'，群众安全转移，无人员伤亡。';
}else{
 d={amb:-4,rL:-5,loyal:-3};
 txt=r.title+'处置不力，'+k.unit+'指数仍高达 '+Math.round(r.sev)+'，造成较大损失，上级启动问责调查。';
 if(Math.random()<0.6)seedOpinion(true);
}
var sum=applyDelta(d);
log((win?'✅':'⚠️')+' '+txt+(sum?'（'+sum+'）':''),win?'gold':'bad');
history(r.title+(win?'处置成功':'处置不力被问责'));
save();render();
showResult('抢险结束',(win?'✅ ':'⚠️ ')+r.title,lastTxt+'<br><br>'+txt,
 (lastSum?lastSum+'；':'')+sum,
 function(){
  showNews(esc(S.name)+(win?'靠前指挥，':'坐镇指挥，')+r.title+(win?'取得决定性胜利':'仍在紧张进行'),
   '江州新闻 · 应急一线',null);
 });
checkFatal();
}

// ---------- 直播助农带货 ----------
var LIVE_PRODUCTS=[
 {n:'🍊 赣南脐橙',base:39,story:'果农老周种了二十年橙子，今年丰收却愁销路'},
 {n:'🍵 高山云雾茶',base:128,story:'海拔八百米的茶园，采茶阿姨们凌晨四点上山'},
 {n:'🍯 土蜂蜜',base:89,story:'深山养蜂人老李，一年只取两次蜜'},
 {n:'🥓 农家腊肉',base:68,story:'村民自家熏制的腊肉，柴火香十足'},
 {n:'🌰 板栗',base:29,story:'村集体板栗林，今年产量翻番'}
];
function panelLive(){
ensureV7();
if(S.over){toast('仕途已落幕');return;}
if(S.rank<2){toast('直播助农至少副科长牵头，先升一级再来');return;}
showSheet('<div class="kicker">直播助农</div><h2>📱 选品上架</h2>'+
 '<p>县长/局长亲自下场直播带货，帮农户打开销路。选一款农产品（耗 1 行动）：</p>'+
 '<div class="opts">'+LIVE_PRODUCTS.map(function(p,i){
  return '<button class="opt" data-prod="'+i+'">'+p.n+'<small style="display:block;color:#6B7686;font-weight:400">'+p.story+'</small></button>';
 }).join('')+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-prod]'),function(b){
 b.addEventListener('click',function(){
  if(!spendAct())return;
  livePrice(LIVE_PRODUCTS[+b.getAttribute('data-prod')]);
 });
});
}
function livePrice(p){
showSheet('<div class="kicker">直播助农 · 定价</div><h2>'+p.n+'</h2>'+
 '<p>市场参考价约 '+p.base+' 元。定价策略？</p>'+
 '<div class="opts">'+
 '<button class="opt" data-price="0.8">💸 补贴价 '+Math.round(p.base*0.8)+' 元（走量，农户薄利）</button>'+
 '<button class="opt" data-price="1">⚖️ 平价 '+p.base+' 元（农户与消费者双赢）</button>'+
 '<button class="opt" data-price="1.3">💎 品牌价 '+Math.round(p.base*1.3)+' 元（溢价，考验口碑）</button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-price]'),function(b){
 b.addEventListener('click',function(){
  liveTalk(p,parseFloat(b.getAttribute('data-price')));
 });
});
}
function liveTalk(p,mul){
showSheet('<div class="kicker">直播助农 · 话术</div><h2>🎤 开播了，你怎么介绍？</h2>'+
 '<p>'+p.story+'。直播间涌入观众，弹幕开始滚动……</p>'+
 '<div class="opts">'+
 '<button class="opt" data-talk="plain">🌾 朴实介绍：产地、规格、吃法，实话实说</button>'+
 '<button class="opt" data-talk="story">❤️ 讲故事：把农户的故事讲给大家听</button>'+
 '<button class="opt" data-talk="slogan">📣 喊口号：家人们冲啊，错过等一年！</button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-talk]'),function(b){
 b.addEventListener('click',function(){liveResult(p,mul,b.getAttribute('data-talk'));});
});
}
function liveResult(p,mul,talk){
S.liveN++;
var pop=(S.opinion?S.opinion.public:55);
var base=ri(800,3000)*(1+S.rank*0.25)*(0.7+S.net/160);
var talkMul=talk==='story'?1.45:(talk==='slogan'?1.15:1.0);
var priceMul=mul<1?1.5:(mul>1?0.55:1.0);
var orders=Math.round(base*talkMul*priceMul*(0.75+pop/220));
var sales=Math.round(orders*p.base*mul/10000*10)/10;
var likes=ri(2,18)*1000+orders;
var danmus=talk==='story'?
 ['听哭了，下单支持','这才是助农直播','果农不容易','已拍两箱','领导好亲民','品质看着不错']:
 (talk==='slogan'?
 ['冲冲冲','真的假的这么便宜','已下单','别喊了上链接','家人们给力']:
 ['看着挺实在','价格公道','拍了','支持本地农产品','发货快点哈']);
var dm=danmus.map(function(t,i){
 return '<div style="top:'+(i*19)+'px;animation-delay:'+(i*0.9)+'s">'+t+'</div>';
}).join('');
var flip=Math.random()<(mul>1?0.24:0.12);
var d={loyal:ri(3,6),net:2,exp:2};
var txt='直播 2 小时，'+orders.toLocaleString()+' 单，销售额约 '+sales+' 万元，农户增收实实在在。';
if(mul<1){d.loyal+=2;txt+=' 补贴价让利消费者，口碑爆棚。';}
if(talk==='story'){d.loyal+=2;txt+=' 故事打动了网友，直播间上了同城热榜。';}
if(flip){
 d.loyal-=4;d.amb-=2;
 txt+=' 但翻车了：'+pick(['价格标错被网友截图质疑','个别包裹品质不佳，投诉涌入评论区','库存超卖，发货延迟被骂上热搜'])+'，舆情开始发酵。';
}
var sum=applyDelta(d);
log('📱 直播助农「'+p.n+'」：'+txt+(sum?'（'+sum+'）':''),flip?'bad':'gold');
if(flip)seedOpinion(true);
save();render();
showSheet('<div class="kicker">直播助农 · 结算</div>'+
 '<div class="livebox"><span class="livebadge">● 直播回放</span> '+
 '<span style="font-size:13px">'+esc(S.name)+'的助农直播间 · ❤️ '+likes.toLocaleString()+'</span>'+
 '<div style="display:flex;gap:12px;align-items:center;margin-top:10px">'+avatarHTML('hero',64,S.name)+
 '<div><div style="font-size:19px;font-weight:800">'+p.n+'</div>'+
 '<div style="font-size:13px;opacity:.9">🛒 '+orders.toLocaleString()+' 单 · 销售额约 '+sales+' 万元</div></div></div>'+
 '<div class="danmu">'+dm+'</div></div>'+
 '<p style="margin-top:12px">'+txt+'</p>'+
 (sum?'<div class="delta">'+esc(sum)+'</div>':'')+
 '<div class="opts"><button class="opt primary" id="liveOk">下播，收工</button></div>');
$('liveOk').addEventListener('click',hideSheet);
checkFatal();
}

// ---------- 暗访微服 ----------
var UNDER_PLACES=[
 {n:'🏛️ 政务大厅',issue:'窗口工作人员玩手机、群众排长队，咨询台空无一人'},
 {n:'🍚 学校食堂',issue:'后厨卫生堪忧，留样记录是补填的，学生反映饭菜有异味'},
 {n:'🏥 乡镇卫生院',issue:'药品过期未清理，值班医生不在岗，输液室人满为患'},
 {n:'🏗️ 在建工地',issue:'工人未戴安全帽，塔吊检测牌过期，扬尘治理形同虚设'},
 {n:'🥬 菜市场',issue:'缺斤短两普遍，消防通道被摊位堵死，价格牌形同虚设'}
];
function underSeverity(){
var sev=ri(1,3);
if(S.budget&&S.budget.alloc.minsheng<22)sev++;
if(S.projects&&S.projects.some(function(p){return p.problem||(p.quality!=null&&p.quality<45);}))sev++;
if(S.opinion&&S.opinion.public<45)sev++;
return clamp(sev,1,5);
}
function panelUndercover(){
ensureV7();
if(S.over){toast('仕途已落幕');return;}
if(S.rank<3){toast('暗访督查至少副局长带队，先升一级');return;}
showSheet('<div class="kicker">暗访微服</div><h2>🕵️ 不打招呼，直插一线</h2>'+
 '<p>明察看盆景，暗访看真相。选一个点位（耗 1 行动）：</p>'+
 '<div class="opts">'+UNDER_PLACES.map(function(p,i){
  return '<button class="opt" data-up="'+i+'">'+p.n+'</button>';
 }).join('')+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-up]'),function(b){
 b.addEventListener('click',function(){
  if(!spendAct())return;
  underIdentity(UNDER_PLACES[+b.getAttribute('data-up')]);
 });
});
}
function underIdentity(place){
showSheet('<div class="kicker">暗访微服 · '+place.n+'</div><h2>🎭 你扮成谁？</h2>'+
 '<p>职级越高越容易被认出来（你现在是'+RANKS[S.rank]+'）。伪装身份：</p>'+
 '<div class="opts">'+
 '<button class="opt" data-id="citizen">🧑 普通群众（最自然，问话要技巧）</button>'+
 '<button class="opt" data-id="reporter">📰 记者（对方紧张，但可能打草惊蛇）</button>'+
 '<button class="opt" data-id="biz">💼 企业家（谈合作套话，看吃拿卡要）</button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-id]'),function(b){
 b.addEventListener('click',function(){
  underResult(place,b.getAttribute('data-id'));
 });
});
}
function underResult(place,identity){
S.underN++;
var sev=underSeverity();
var recogP=0.12+S.rank*0.045+(identity==='reporter'?0.15:0)-(identity==='citizen'?0.05:0);
var recognized=Math.random()<recogP;
var sevTxt=['','轻微','一般','较重','严重','触目惊心'][sev];
showSheet('<div class="kicker">暗访实录 · '+place.n+'</div>'+
 '<h2>🔍 发现问题（'+sevTxt+'）</h2>'+
 '<p>你以'+({citizen:'普通群众',reporter:'记者',biz:'企业家'}[identity])+'身份暗访，发现：'+place.issue+'。'+
 (sev>=4?'问题比想象中严重得多，民生投入/项目质量的短板全暴露了。':'')+
 (recognized?'<br><b>⚠️ 有人认出了你，消息正在往上通报，现场负责人小跑着赶来。</b>':'<br>全程没人认出你，第一手情况摸得清清楚楚。')+
 '</p><p>怎么处置？</p>'+
 '<div class="opts">'+
 '<button class="opt" data-ud="spot">📢 当场亮明身份，现场办公整改</button>'+
 '<button class="opt" data-ud="record">📋 记录在案，回去督办销号</button>'+
 '<button class="opt" data-ud="hint">🤫 私下提醒负责人，给个改正机会</button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-ud]'),function(b){
 b.addEventListener('click',function(){
  var how=b.getAttribute('data-ud'),d,txt;
  if(how==='spot'){
   d={loyal:3+sev,grit:3,amb:2,net:-2};
   txt='你当场亮明身份，负责人满头大汗，问题连夜整改。群众拍手叫好，暗访视频上了本地新闻。';
   if(recognized){d.loyal+=1;txt+=' 既然被认出来了，索性把声势做足。';}
  }else if(how==='record'){
   d={exe:3,loyal:2+Math.floor(sev/2),cap:2};
   txt='你把问题逐条记录，回去后以督查通报形式交办销号，不搞突然袭击，但整改不打折。';
  }else{
   d={net:3,rR:2,loyal:-1};
   if(sev>=4){d.babi=ri(3,6);d.clean=-3;
    txt='问题这么严重你还私下提醒，负责人感激涕零——但这份「人情」成了隐患，群众知道了会怎么想？';}
   else txt='你私下点醒负责人，对方连夜整改，还欠你一个人情。';
  }
  var sum=applyDelta(d);
  log('🕵️ 暗访'+place.n+'（问题'+sevTxt+'）：'+txt+(sum?'（'+sum+'）':''),'gold');
  save();render();
  showResult('暗访结束','🕵️ '+place.n,txt,sum);
  checkFatal();
 });
});
}

// ---------- 深夜电话 ----------
var NIGHT_CALLS=[
 {id:'leader',who:'赵国梁',sub:'直属领导 · 移动电话',key:'leader',
  desc:'「睡了吗？明天省里调研的汇报材料，有个数据我越想越不对，你现在核一下，天亮前发我。」'},
 {id:'biz',who:'钱总',sub:'企业家 · 陌生号码',key:'rival',
  desc:'「领导，这么晚打扰您。项目审批卡在环保那关了，您看能不能打个招呼？事成之后必有重谢。」'},
 {id:'disc',who:'高铁军',sub:'纪委监委 · 座机',key:'discipline',
  desc:'「我是纪委高铁军。明天上午九点，请你到纪委谈话室，就有关问题说明情况。不要有思想负担，如实说。」'},
 {id:'family',who:'林小梅',sub:'配偶 · 移动电话',key:'spouse',
  desc:'「你爸半夜胸口疼，我已经叫了救护车，你赶紧来市医院！」'},
 {id:'tip',who:'未知号码',sub:'举报人线报',key:'elder',
  desc:'「领导，我实名举报：你们单位采购的设备价格虚高一倍，合同我都拍下来了。您管不管？」'},
 {id:'mate',who:'老同学大刘',sub:'大学同学',key:'rival',
  desc:'「老同学，我生意周转不开，能不能借我 20 万？下个月就还，咱俩这关系你还不放心？」'}
];
function nightCallById(id){
for(var i=0;i<NIGHT_CALLS.length;i++)if(NIGHT_CALLS[i].id===id)return NIGHT_CALLS[i];
return NIGHT_CALLS[0];
}
function showNightCall(){
ensureV7();
if(!S.nightPending)S.nightPending=pick(NIGHT_CALLS).id;
var c=nightCallById(S.nightPending);
showSheet('<div class="callbox">'+
 '<div style="font-size:13px;opacity:.7">🌙 深夜 '+ri(23,23)+':'+ri(10,59)+' · 来电</div>'+
 '<div style="margin-top:16px">'+avatarHTML(c.key,84)+'</div>'+
 '<div class="cname">'+esc(c.who)+'</div>'+
 '<div class="csub">'+esc(c.sub)+'</div>'+
 '<div class="callbtns">'+
 '<button id="callNo" style="background:#e02b20" title="挂断">📵</button>'+
 '<button id="callSec" style="background:#6B7686" title="秘书接">🧑‍💼</button>'+
 '<button id="callYes" style="background:#07c160" title="接听">📞</button>'+
 '</div>'+
 '<div style="display:flex;justify-content:space-around;font-size:12px;opacity:.8;margin-top:6px">'+
 '<span>挂断</span><span>秘书接</span><span>接听</span></div>'+
 '</div>');
$('callYes').addEventListener('click',function(){resolveNightCall(c,'answer');});
$('callNo').addEventListener('click',function(){resolveNightCall(c,'hangup');});
$('callSec').addEventListener('click',function(){resolveNightCall(c,'secretary');});
}
function resolveNightCall(c,how){
S.nightPending=null;S.nightN++;
var d={},txt='';
if(how==='secretary'&&!S.secretary){
 txt='你还没配秘书，电话响到自动挂断。';
 how='hangup';
}
if(how==='answer'){
 txt='你接起电话：'+c.desc+'<br>';
 if(c.id==='leader'){d={rL:4,exe:2,health:-2};txt+='你连夜核对数据，凌晨把修正版发过去。领导回了个「辛苦了」，这份担当他记住了。';}
 else if(c.id==='biz'){d={clean:2,net:-2};txt+='你明确拒绝打招呼：「按程序办，我帮你问进度，不帮你走后门。」钱总讪讪挂了电话。';}
 else if(c.id==='disc'){d={rJ:3,clean:1,health:-2};txt+='你一夜没睡好，把经手事项在脑子里过了一遍——问心无愧，明天如实说明。';}
 else if(c.id==='family'){d={happy:4,rS:4,health:-3,money:-2};txt+='你连夜赶到医院，父亲是心绞痛，虚惊一场。家人面前，官职什么都不是。';}
 else if(c.id==='tip'){d={loyal:4,clean:3,grit:2};txt+='你记下线索，第二天转交纪委并要求保护举报人。采购黑幕被揭开，你立了功。';}
 else{d={money:-3,happy:2,net:2};txt+='你借了 3 万应急（没敢多借），老同学千恩万谢。钱能不能回来，另说。';}
}else if(how==='secretary'){
 txt='秘书接了电话并妥善记录转达。<br>';
 if(c.id==='leader'){d={rL:1,exe:1};txt+='领导交代的事秘书连夜办了，你睡了个好觉。';}
 else if(c.id==='biz'){d={clean:2};txt+='秘书客气地挡了回去：「领导休息了，有事走正规渠道。」';}
 else if(c.id==='disc'){d={rJ:-2};txt+='纪委的电话让秘书接，多少有点不妥，对方语气冷了下来。';}
 else if(c.id==='family'){d={happy:-5,rS:-5};txt+='家人的急电被秘书转达时已经耽误了半小时，配偶非常生气。';}
 else if(c.id==='tip'){d={loyal:1};txt+='秘书记下线索转交，你后续跟进处理。';}
 else{d={net:-1};txt+='秘书说你休息了，老同学悻悻挂了电话。';}
}else{
 txt='你挂断了电话，翻身继续睡。<br>';
 if(c.id==='leader'){d={rL:-5,amb:-2};txt+='第二天领导淡淡地问：「昨晚电话怎么没接？」气氛微妙。';}
 else if(c.id==='biz'){d={clean:2,health:1};txt+='企业家的深夜电话，不接就是最好的拒绝。';}
 else if(c.id==='disc'){d={rJ:-4,health:-2};txt+='纪委的电话你敢挂？一夜辗转反侧，明天主动去说明吧。';}
 else if(c.id==='family'){d={happy:-8,rS:-6};txt+='早上才看到未接来电和短信，你心里咯噔一下——家人最需要你的时候，你不在。';}
 else if(c.id==='tip'){d={loyal:-3};txt+='举报人转头把材料发到了网上，舆情发酵，你被动了。';seedOpinion(true);}
 else{d={net:-2,happy:1};txt+='借钱的电话，不接也是一种回答。';}
}
var sum=applyDelta(d);
log('📞 深夜来电（'+c.who+'）：'+txt.replace(/<br>/g,' ')+(sum?'（'+sum+'）':''),how==='hangup'&&c.id!=='biz'?'bad':'good');
save();render();
showResult('深夜电话','📞 '+c.who,txt,sum);
checkFatal();
}

// ---------- v7 挂钩 ----------
var _ensureV6=ensureV6;
ensureV6=function(){_ensureV6();ensureV7();};
var _v5Monthly7=v5Monthly;
v5Monthly=function(){_v5Monthly7();v7Monthly();};
var _render7=render;
render=function(){_render7();v7RenderExtra();};
var _maybeEvent7=maybeEvent;
maybeEvent=function(p){
 if(S&&!S.over&&!busy&&S.nightPending&&Math.random()<0.85){
  setTimeout(function(){if(!busy&&!S.over&&S.nightPending)showNightCall();},400);
  return;
 }
 _maybeEvent7(p);
};
var _showInspection7=showInspection;
showInspection=function(){
 _showInspection7();
 try{
  ensureV7();
  var sheet=$('sheet');if(!sheet)return;
  var target=S.rank+1;
  var rows=S.rivals.slice().sort(function(a,b){return b.score-a.score;}).slice(0,3).map(function(r){
   var rr=rivalRank(r);
   var prob=clamp(Math.round(30+(r.score-mySeasonScore())/60+(rr-S.rank)*9),3,92);
   return '<div class="row"><span>👥 '+esc(r.name)+'（'+RANKS[rr]+'）冲击'+LEVELS[target]+'</span><b class="'+(prob>=50?'minus':'plus')+'">约 '+prob+'%</b></div>';
  }).join('');
  var div=document.createElement('div');
  div.innerHTML='<p style="margin-top:10px"><b>🏟️ 同台竞争对手考察概率对比</b>（岗位就这么多，谁上谁下看本事）</p><div class="factors">'+rows+'</div>';
  var opts=sheet.querySelector('.opts');
  if(opts)sheet.insertBefore(div,opts);else sheet.appendChild(div);
 }catch(e){}
};
var _choosePost7=choosePost;
choosePost=function(post,target,prob){
 _choosePost7(post,target,prob);
 ensureV7();
 if(target>=7&&!S.season7.firstViceDept){
  S.season7.firstViceDept=S.name;
  log('🏟️ 里程碑：你率先晋升副厅级，拿下本局「先上副厅」！','gold');
 }
 reportSeason(true);
};
var _endGame7=endGame;
endGame=function(cause,extra){
 var wasOver=S&&S.over;
 _endGame7(cause,extra);
 if(wasOver||!S)return;
 ensureV7();
 reportSeason(true);
 try{
  var sheet=$('sheet');if(!sheet)return;
  var opts=sheet.querySelector('.opts');if(!opts)return;
  var b1=document.createElement('button');
  b1.className='opt gold';b1.textContent='👨‍👧 子女接棒（二周目继承）';
  b1.addEventListener('click',showInherit);
  var b2=document.createElement('button');
  b2.className='opt';b2.textContent='🖼️ 生成仕途战报卡';
  b2.addEventListener('click',panelReport);
  opts.appendChild(b1);opts.appendChild(b2);
 }catch(e){}
};
var _tryShowAch7=tryShowAch;
tryShowAch=function(){
 _tryShowAch7();
 try{
  var ok=$('achOk');if(!ok||$('achReport'))return;
  var b=document.createElement('button');
  b.className='opt';b.id='achReport';b.textContent='🖼️ 生成战报卡晒一晒';
  b.addEventListener('click',panelReport);
  ok.parentNode.appendChild(b);
 }catch(e){}
};


// ===== v9: 自由对话/经济周期/城市竞争/人才/家庭/健康/述职竞聘/援藏/传记/搭档/挂机 =====
var WINDS9=['新能源','低空经济','数字经济','银发经济','文旅消费'];
function ensureV9(){
if(!S)return;
if(!S.v9)S.v9={};
var v=S.v9;
if(v.talkN==null)v.talkN=0;
if(!v.econ)v.econ={estate:ri(45,65),debtCyc:ri(40,60),wind:pick(WINDS9),windHeat:ri(50,80),windUntil:S.turn+ri(24,36),counterYear:0,counterMode:null,counterUntil:0};
if(!v.cities){v.cities={};CITYDATA.forEach(function(c){var base=clamp(Math.round(c.gdp/160),12,74);
 v.cities[c.name]={gdp:clamp(base+ri(-6,10),5,95),inv:clamp(base+ri(-10,10),5,95),biz:clamp(45+ri(-15,20),5,95),sat:clamp(55+ri(-15,15),5,95)};});}
if(v.cityYear==null)v.cityYear=0;
if(!v.talent)v.talent={records:[],promises:[],n:0};
if(!v.fam9)v.fam9={childAge:6+Math.floor((S.turn-1)/12),spouseStage:'在职奋斗',parentMode:'自理',nodesDone:{},pending:null,spouseNodeTurn:S.turn+ri(24,40)};
if(!v.health9)v.health9={sys:118+ri(0,10),dia:76+ri(0,6),lipid:Math.round((4.2+Math.random())*10)/10,uric:ri(320,420),nodule:0,sleep:20,exercise:30,drink:0,checkYear:0,checkPending:false,hospitalN:0};
if(!v.speech9)v.speech9={reportYear:0,grade:null,bonus:0,competeCool:0};
if(!v.aid)v.aid={active:null,done:0,pending:null,cool:0};
if(!v.partner)v.partner=null;
if(!v.idle)v.idle={lastSeen:Date.now(),dutyMonth:0,briefs:0};
if(v.bioN==null)v.bioN=0;
}
function v9Bar(label,val,color){
return '<div class="v9dim"><span>'+label+'</span><b>'+Math.round(val)+'</b></div><div class="v9bar"><div class="v9fill" style="width:'+clamp(val,0,100)+'%;background:'+(color||'#1d6fb8')+'"></div></div>';
}
function v9Spend(){if(S.over){toast('仕途已落幕');return false;}return spendAct();}

// ---------- 一、自由对话（本地规则引擎） ----------
var TALK_KEYS={
 sincere:['对不起','抱歉','我的责任','我检讨','是我没','我承认','反思','愧疚','辜负','没做好','认错','请您批评','虚心接受'],
 data:['数据','同比','增长','完成率','台账','清单','期限','节点','方案','措施','整改','落实','责任人','百分之','进度','预算','指标'],
 policy:['政策','规定','文件','上级','要求','原则','纪律','程序','依法','合规','制度','规矩','底线'],
 loyal:['组织','服从','坚决','保证','请放心','不负','使命','担当','听指挥','大局','忠诚','初心'],
 rapport:['老领导','看着我长大','家里','孩子','身体','多年','感情','照顾','惦记','常来看看','您辛苦'],
 tough:['必须','没商量','后果自负','别怪','一分不少','限期','不许','没得谈','照办'],
 evade:['不关我','不是我','没办法','都这样','历史遗留','上面没批','跟我没关系','爱咋咋','怪别人','推给','我不管','找别人去']};
var TALK_LABEL={sincere:'诚恳认错',data:'摆数据讲方案',policy:'讲政策守规矩',loyal:'表忠心顾大局',rapport:'套近乎拉感情',tough:'强硬施压',evade:'推诿甩锅'};
function scoreTalk(text,weights){
weights=weights||{sincere:2,data:2,policy:1,loyal:1,rapport:1,tough:-1,evade:-3};
var t=String(text||'').trim();
var dims={};
for(var k in TALK_KEYS){
 var hits=0;
 TALK_KEYS[k].forEach(function(w){var i=0;while(true){var j=t.indexOf(w,i);if(j<0)break;hits++;i=j+w.length;}});
 dims[k]=Math.min(10,hits*3+(hits>0?1:0));
}
var digits=(t.match(/\\d+/g)||[]).length;
if(digits)dims.data=Math.min(10,dims.data+Math.min(4,digits*2));
if(t.length>=40){dims.sincere=Math.min(10,dims.sincere+1);dims.data=Math.min(10,dims.data+1);}
var posW=0,acc=0;
for(var k2 in weights){if(weights[k2]>0)posW+=weights[k2];acc+=dims[k2]*weights[k2];}
var total=posW?Math.round(clamp(18+acc/posW*8.2,0,100)):0;
if(t.length===0)total=2;
else if(t.length<6)total=Math.min(total,22);
else if(t.length<12)total=Math.min(total,45);
var verdict=total>=78?'话说到了点子上，对方明显被打动':(total>=60?'态度诚恳、条理清楚，对方基本接受':(total>=42?'说得过去，但还差点火候':(total>=25?'敷衍或跑题，对方不太满意':'推诿/强硬/太敷衍，对方很不满意')));
return {dims:dims,total:total,verdict:verdict,len:t.length};
}
var TALK_SCENES=[
{id:'leader',i:'🚪',n:'跟领导谈心',who:'赵国梁（直属领导）',rounds:4,
 w:{sincere:2,loyal:2,data:1,policy:1,rapport:1,tough:-1,evade:-3},
 lines:['最近重点工作推进得怎么样？跟我说说真实情况，别报喜不报忧。','上次那件事处理得不太妥当，你自己怎么看？','组织上对你有期待，你下一步有什么打算？','好，今天谈得差不多了，最后你表个态吧。'],
 good:'领导点点头：「态度不错，继续保持。」',bad:'领导皱起眉头：「这话说得有点虚。」',
 win:{rL:8,amb:3,loyal:2},mid:{rL:3,loyal:1},lose:{rL:-6,amb:-2}},
{id:'petition',i:'📣',n:'信访群众谈判',who:'信访群众代表老周',rounds:4,
 w:{sincere:3,data:2,policy:1,rapport:1,tough:-2,evade:-3},
 lines:['我们跑了多少趟了！今天必须给个说法，不然我们就去省里！','你们说的政策我们不懂，就问一句：问题到底能不能解决？','上次答应的期限又过了，这次还算数吗？','那行，你把话说死：什么时候、谁负责、解决不了怎么办？'],
 good:'老周语气缓和下来：「冲你这个态度，我们再信一次。」',bad:'人群又激动起来：「又是套话！」',
 win:{loyal:7,exe:3},mid:{loyal:3},lose:{loyal:-6,amb:-2}},
{id:'business',i:'🏭',n:'招商谈判',who:'企业董事长陈总',rounds:4,
 w:{data:3,policy:2,rapport:2,sincere:1,tough:-1,evade:-2},
 lines:['邻市给的条件很优厚，你们这边有什么实在的？','土地、能耗、审批周期，这三样你能拍板吗？','我们最怕政策朝令夕改，你怎么保证？','好，如果合作，你亲自盯到什么程度？'],
 good:'陈总伸出手：「就冲你这份专业，这个项目我投了。」',bad:'陈总合上文件夹：「我再考虑考虑邻市吧。」',
 win:{exp:7,net:4,amb:2},mid:{exp:3,net:2},lose:{exp:1,amb:-3}},
{id:'org',i:'🧭',n:'组织谈话',who:'周文斌（组织部长）',rounds:3,
 w:{loyal:3,policy:2,sincere:2,data:1,tough:-1,evade:-3},
 lines:['组织上想听听你对近期工作的自我评价，实事求是。','群众对你有些反映，你怎么看待这些意见？','如果组织把更重的担子交给你，你有什么想法？'],
 good:'组织部长合上笔记本：「谈得坦诚，组织心里有数了。」',bad:'组织部长淡淡地说：「回去再好好反思。」',
 win:{rO:8,loyal:3,amb:2},mid:{rO:3,loyal:1},lose:{rO:-6,amb:-2}}];
var talkState=null;
function panelTalk9(){
ensureV9();
var cards=TALK_SCENES.map(function(sc,i){
 return '<button class="opt" data-talk="'+i+'">'+sc.i+' '+sc.n+'<small>对象：'+sc.who+' · '+sc.rounds+' 轮自由输入 · 耗 1 行动</small></button>';
}).join('');
showSheet('<div class="kicker">自由对话 · 本地话术判定</div><h2>💬 谈心谈判</h2>'+
 '<p>不选选项，自己打字说话。系统按<b>诚恳认错 / 摆数据 / 讲政策 / 表忠心 / 套近乎 / 强硬 / 推诿</b>七个维度给你的话术打分，对方有耐心值与态度条，'+
 '话术好坏与你的能力、魄力、忠诚共同决定结果。字数太少会被当成敷衍。已完成谈心谈判 <b>'+S.v9.talkN+'</b> 次。</p>'+
 '<div class="opts">'+cards+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-talk]'),function(b){
 b.addEventListener('click',function(){
  if(!v9Spend())return;
  var sc=TALK_SCENES[+b.getAttribute('data-talk')];
  talkState={sc:sc,round:0,patience:70,attitude:50,scores:[],log:[]};
  drawTalk9();
 });
});
}
function drawTalk9(){
var st=talkState,sc=st.sc;
var hist=st.log.map(function(m){return '<p style="margin:6px 0">'+m+'</p>';}).join('');
showSheet('<div class="kicker">自由对话 · 第 '+(st.round+1)+'/'+sc.rounds+' 轮</div><h2>'+sc.i+' '+sc.n+'</h2>'+
 v9Bar('对方耐心',st.patience,'#e08a1e')+v9Bar('对方态度',st.attitude,'#2e8b6e')+
 '<div class="delta"><b>'+esc(sc.who)+'：</b>「'+esc(sc.lines[st.round])+'」</div>'+hist+
 '<div class="field"><label>你的回应（自己打字，越具体越好）</label>'+
 '<textarea class="v9ta" id="talkInput" maxlength="300" placeholder="比如：这件事是我没盯紧，我检讨。整改方案已经列了清单，三个节点、责任人到人，下周向您汇报进度……"></textarea></div>'+
 '<div class="opts"><button class="opt primary" id="talkSend">说出口 →</button>'+
 '<button class="opt" id="talkQuit" style="text-align:center">提前结束对话</button></div>');
$('talkSend').addEventListener('click',function(){
 var txt=$('talkInput').value;
 var r=scoreTalk(txt,sc.w);
 var attrBonus=Math.round((S.st.cap+S.st.grit+S.st.loyal)/3-55)/5;
 var eff=clamp(r.total+attrBonus,0,100);
 st.scores.push(eff);
 st.patience=clamp(st.patience+(eff>=60?6:(eff>=42?-4:-14)),0,100);
 st.attitude=clamp(st.attitude+(eff-50)/2.2,0,100);
 st.log.push('<b>你：</b>'+esc(txt||'（沉默）')+'<br><small style="color:#6B7686">话术 '+r.total+' 分 · '+r.verdict+' · '+
  (eff>=55?sc.good:sc.bad)+'</small>');
 st.round++;
 if(st.patience<=8||st.round>=sc.rounds){finishTalk9();return;}
 drawTalk9();
});
$('talkQuit').addEventListener('click',function(){finishTalk9();});
}
function finishTalk9(){
var st=talkState,sc=st.sc;
var avg=st.scores.length?Math.round(st.scores.reduce(function(a,b){return a+b;},0)/st.scores.length):0;
var grade=avg>=68?'win':(avg>=45?'mid':'lose');
var d=Object.assign({},sc[grade]);
if(st.patience<=8&&grade==='win'){grade='mid';d=Object.assign({},sc.mid);}
var sum=applyDelta(d);
S.v9.talkN++;
var dimRows='';
if(st.scores.length){
 dimRows='<div class="delta"><b>话术判定透明账</b><br>各轮得分：'+st.scores.join(' / ')+'，平均 <b>'+avg+'</b> 分'+
 '（含能力/魄力/忠诚加成）。判定维度：诚恳认错、摆数据讲方案、讲政策守规矩、表忠心顾大局、套近乎拉感情为加分项，强硬施压、推诿甩锅为扣分项，敷衍短句封顶。</div>';
}
var txt=(grade==='win'?'谈成了！':(grade==='mid'?'谈得还算顺利。':'谈崩了。'))+'<br>'+esc(sc.who)+'的最终态度：'+Math.round(st.attitude)+'，耐心剩 '+Math.round(st.patience)+'。';
log('💬 自由对话「'+sc.n+'」平均话术 '+avg+' 分，'+(grade==='win'?'圆满成功':(grade==='mid'?'基本顺利':'不欢而散'))+(sum?'（'+sum+'）':''),grade==='lose'?'bad':'good');
talkState=null;
save();render();
showResult('自由对话结算',sc.i+' '+sc.n,txt+dimRows,sum);
checkFatal();
}

// ---------- 二、经济周期 ----------
function econPhase(){var e=S.v9.econ.estate;return e>=70?'繁荣':(e>=55?'平稳':(e>=40?'下行':'筑底'));}
function econArrow(v){return v>=65?'↗ 强劲':(v>=52?'→ 平稳':(v>=40?'↘ 走弱':'↓ 低迷'));}
function panelEcon9(){
ensureV9();var e=S.v9.econ;
var phase=econPhase();
var canCounter=e.counterYear!==curYear()&&!S.over;
showSheet('<div class="kicker">宏观经济 · 周期位置</div><h2>📈 经济周期</h2>'+
 '<p>当前处于<b>'+phase+'</b>阶段。房地产、地方债与产业风口三大周期共同影响财政收入、土地出让、项目收益与招商难度——顺周期时躺着都涨，逆周期时考验真功夫。</p>'+
 v9Bar('房地产景气（'+econArrow(e.estate)+'）',e.estate,e.estate>=55?'#2e8b6e':'#c0161d')+
 v9Bar('地方债压力（'+econArrow(100-e.debtCyc)+'）',e.debtCyc,e.debtCyc>=60?'#c0161d':'#e08a1e')+
 v9Bar('产业风口「'+e.wind+'」热度',e.windHeat,'#7a5fb0')+
 '<div class="delta"><b>周期传导</b><br>· 土地出让收入随房地产景气浮动（当前约 '+(Math.round((0.5+e.estate/70)*100))+'% 基准）<br>'+
 '· 税收随景气浮动（当前约 '+Math.round((0.85+e.estate/300)*100)+'% 基准）<br>'+
 '· 「'+e.wind+'」风口期：相关项目与人才引进成功率提升，风口预计持续到第 '+e.windUntil+' 回合<br>'+
 '· 债务压力高时项目拨款与融资更难'+(e.counterMode?'<br>· 当前逆周期调节：<b>'+(e.counterMode==='invest'?'托底投资':'勒紧裤腰带保民生')+'</b>（至第 '+e.counterUntil+' 回合）':'')+'</div>'+
 '<div class="opts">'+
 '<button class="opt" data-econ="invest" '+(canCounter?'':'disabled')+'>🏗️ 逆周期托底投资<small>债务率↑，项目加速、政绩↑，耗 1 行动，每年一次</small></button>'+
 '<button class="opt" data-econ="tighten" '+(canCounter?'':'disabled')+'>🧾 勒紧裤腰带保民生<small>债务率↓、廉洁↑，民生兜底但政绩放缓，耗 1 行动，每年一次</small></button>'+
 '</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-econ]'),function(b){
 b.addEventListener('click',function(){
  if(!v9Spend())return;
  ensureV5();
  var m=b.getAttribute('data-econ');
  e.counterYear=curYear();e.counterMode=m;e.counterUntil=S.turn+6;
  var sum,msg;
  if(m==='invest'){S.budget.debt=clamp(S.budget.debt+7,5,170);e.debtCyc=clamp(e.debtCyc+6,0,100);
   sum=applyDelta({exp:4,amb:3,loyal:2});msg='🏗️ 你拍板逆周期托底投资，重大项目全面提速，债务率随之攀升';}
  else{S.budget.debt=clamp(S.budget.debt-6,5,170);e.debtCyc=clamp(e.debtCyc-6,0,100);
   sum=applyDelta({clean:3,loyal:3,amb:-2});msg='🧾 你勒紧裤腰带过紧日子，压减一般性支出，保民生保工资保运转';}
  log(msg+(sum?'（'+sum+'）':''),'gold');history('经济'+phase+'期采取'+(m==='invest'?'托底投资':'紧缩保民生')+'的逆周期调节');
  hideSheet();afterChange();toast(msg);
 });
});
}
function econMonthly(){
var e=S.v9.econ;
e.estate=clamp(e.estate+(55-e.estate)*0.03+ri(-4,4),8,96);
e.debtCyc=clamp(e.debtCyc+(50-e.debtCyc)*0.02+ri(-3,3)+(S.budget&&S.budget.debt>90?1.2:0),5,97);
e.windHeat=clamp(e.windHeat+ri(-5,5),15,97);
if(S.turn>=e.windUntil){
 var old=e.wind;e.wind=pick(WINDS9.filter(function(w){return w!==old;}));e.windHeat=ri(62,88);e.windUntil=S.turn+ri(24,36);
 log('🧭 产业风口轮动：「'+old+'」热度退潮，「'+e.wind+'」成为新风口，提前布局者吃肉。','gold');
 pushWx('leader','产业导向更新：'+e.wind+'是未来两三年的主攻方向。');
}
if(e.counterMode&&S.turn>e.counterUntil){e.counterMode=null;log('📈 逆周期调节阶段结束，经济运行回归常态调度。');}
if(e.counterMode==='invest'&&S.projects)S.projects.forEach(function(p){if(p.stage==='build')p.progress=Math.min(100,p.progress+1.6);});
if(e.estate<32&&Math.random()<0.3)log('🏠 房地产持续下行，土地出让收入明显缩水，财政盘子紧巴巴。','bad');
if(e.estate>78&&Math.random()<0.3)log('🏠 楼市火热，土地拍卖频频溢价，财政收入水涨船高。','good');
}

// ---------- 三、城市竞争 ----------
var CITY_BOARDS=[['gdp','📊 GDP增速'],['inv','🏭 招商引资'],['biz','🧾 营商环境'],['sat','😊 群众满意度']];
function myCityName(){
ensureV9();
for(var i=0;i<CITYDATA.length;i++)if(S.city===CITYDATA[i].name)return S.city;
return '江州市';
}
function myCityMetrics(){
ensureV5();ensureV9();
var e=S.v9.econ,a=S.budget.alloc;
var pub=(S.opinion&&S.opinion.public!=null)?S.opinion.public:55;
return {
 gdp:clamp(Math.round(38+S.projDone.length*4+S.projects.length*3+a.zhaoshang*0.5+e.estate*0.22+S.st.exp*0.12),5,97),
 inv:clamp(Math.round(30+S.net*0.35+S.projDone.length*3+a.zhaoshang*0.7+e.windHeat*0.12),5,97),
 biz:clamp(Math.round(32+S.policies.length*7+S.st.clean*0.3+S.st.exe*0.18),5,97),
 sat:clamp(Math.round(28+S.st.loyal*0.32+pub*0.3+a.minsheng*0.45),5,97)};
}
function cityRankings(key){
ensureV9();
var mine=myCityName(),mm=myCityMetrics();
var rows=CITYDATA.map(function(c){
 var v=(c.name===mine)?mm[key]:(S.v9.cities[c.name]?S.v9.cities[c.name][key]:50);
 return {name:c.name,val:Math.round(v),me:c.name===mine};
}).sort(function(x,y){return y.val-x.val;});
rows.forEach(function(r,i){r.rank=i+1;});
return rows;
}
var cityBoardSel='gdp';
function panelCity9(){
ensureV9();
var tabs=CITY_BOARDS.map(function(b){return '<button class="chip'+(cityBoardSel===b[0]?' sel':'')+'" data-board="'+b[0]+'">'+b[1]+'</button>';}).join('');
var rows=cityRankings(cityBoardSel);
var me=rows.filter(function(r){return r.me;})[0];
var above=me.rank>1?rows[me.rank-2]:null;
var html=rows.map(function(r){
 return '<tr'+(r.me?' class="me"':'')+'><td>'+r.rank+'</td><td>'+r.name+(r.me?'（你的辖区）':'')+'</td><td>'+r.val+'</td></tr>';
}).join('');
showSheet('<div class="kicker">城市竞争 · 全省 12 地市</div><h2>🏙️ 城市竞争</h2>'+
 '<p>你的辖区 <b>'+myCityName()+'</b> 在「'+CITY_BOARDS.filter(function(b){return b[0]===cityBoardSel;})[0][1]+'」榜排第 <b>'+me.rank+'</b> 名（'+me.val+' 分）'+
 (above?'，距上一名 '+above.name+' 还差 '+(above.val-me.val)+' 分。':'，暂居榜首！')+
 '排名随你的政绩、项目、政策与经济周期浮动；年末综合排名靠前上新闻涨赏识，垫底被约谈。</p>'+
 '<div class="chips">'+tabs+'</div>'+
 '<table class="v9tbl"><tr><th>名次</th><th>地市</th><th>得分</th></tr>'+html+'</table>'+
 '<div class="opts"><button class="opt" id="cityGrab">🏭 抢一个重大企业项目<small>与邻市竞价，耗 1 行动；出价越高越容易抢到，过度承诺埋雷</small></button></div>'+
 panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-board]'),function(b){
 b.addEventListener('click',function(){cityBoardSel=b.getAttribute('data-board');panelCity9();});
});
$('cityGrab').addEventListener('click',function(){
 if(!v9Spend())return;
 var rival=pick(CITYDATA.filter(function(c){return c.name!==myCityName();}));
 var proj=pick(['新能源整车零部件基地','低空经济制造中心','数字经济产业园','生物医药中试平台','冷链物流枢纽','银发康养综合体']);
 showSheet('<div class="kicker">城市竞争 · 抢项目</div><h2>🏭 竞价「'+proj+'」</h2>'+
  '<p>'+rival.name+'也在抢这个项目，对方开出的条件不低。你出什么价？</p>'+
  '<div class="opts">'+
  '<button class="opt" data-grab="0">🤝 常规政策包<small>靠营商环境与诚意，成功率看综合实力</small></button>'+
  '<button class="opt" data-grab="1">💰 加码优惠（土地+税收返还）<small>成功率大涨，财政承压</small></button>'+
  '<button class="opt" data-grab="2">🔥 不计代价必须拿下<small>几乎必成，但过度承诺埋审计与债务雷</small></button>'+
  '</div>');
 Array.prototype.forEach.call(document.querySelectorAll('[data-grab]'),function(b){
  b.addEventListener('click',function(){
   var tier=+b.getAttribute('data-grab');
   var mm=myCityMetrics();
   var p=clamp(0.3+mm.inv/220+mm.biz/320+tier*0.24,0.08,0.97);
   var sum,msg;
   if(Math.random()<p){
    S.v9.cities[myCityName()].inv=clamp(S.v9.cities[myCityName()].inv+4+tier*2,5,97);
    if(tier===2){ensureV5();S.budget.debt=clamp(S.budget.debt+6,5,170);
     S.v9.talent.promises.push({what:'抢项目过度承诺（'+proj+'）',due:S.turn+ri(8,14),cost:6});}
    sum=applyDelta({exp:5+tier*2,amb:3,net:2,health:-2});
    msg='🏭 成功从'+rival.name+'手里抢下「'+proj+'」，签约仪式上了省台新闻';
    history('城市竞争中抢下'+proj);
   }else{
    sum=applyDelta({exp:1,amb:-3,health:-2});
    msg='🏭 「'+proj+'」最终落户'+rival.name+'，你白跑了几趟，回来复盘差距';
   }
   log(msg+(sum?'（'+sum+'）':''),msg.indexOf('成功')===2?'gold':'bad');
   hideSheet();afterChange();toast(msg);
  });
 });
});
}
function cityMonthly(){
var e=S.v9.econ;
CITYDATA.forEach(function(c){
 var m=S.v9.cities[c.name];if(!m)return;
 ['gdp','inv','biz','sat'].forEach(function(k){
  m[k]=clamp(m[k]+(55-m[k])*0.02+ri(-2,2)+(k==='gdp'?(e.estate-55)*0.02:0),5,97);
 });
});
if(curMonth()===12&&S.v9.cityYear!==curYear()){
 S.v9.cityYear=curYear();
 var total=0;CITY_BOARDS.forEach(function(b){total+=cityRankings(b[0]).filter(function(r){return r.me;})[0].rank;});
 var avgRank=total/4;
 if(avgRank<=3){var s1=applyDelta({amb:4,rL:4,exp:3});
  log('🏆 年末全省地市综合排名：'+myCityName()+'位列前三，省台专题报道，你在会上被点名表扬。'+(s1?'（'+s1+'）':''),'gold');
  history(myCityName()+'年末综合排名全省前三');}
 else if(avgRank>=10){var s2=applyDelta({amb:-4,rL:-4,health:-2});
  log('⚠️ 年末全省地市综合排名：'+myCityName()+'垫底，你被上级约谈，要求限期扭转局面。'+(s2?'（'+s2+'）':''),'bad');}
 else log('🏙️ 年末全省地市综合排名：'+myCityName()+'平均第 '+avgRank.toFixed(1)+' 名，中游徘徊，不进则退。');
}
}

// ---------- 四、人才争夺战 ----------
var TALENT_POOL=[
 {n:'院士领衔的新材料团队',kind:'人才',wind:'新能源',base:42},
 {n:'低空飞行器龙头企业总部',kind:'企业',wind:'低空经济',base:48},
 {n:'数字经济独角兽研发中心',kind:'企业',wind:'数字经济',base:46},
 {n:'银发健康产业研究院',kind:'人才',wind:'银发经济',base:38},
 {n:'文旅集团区域总部',kind:'企业',wind:'文旅消费',base:40},
 {n:'青年科学家创业团队（12人）',kind:'人才',wind:'数字经济',base:36}];
function panelTalent9(){
ensureV9();var t=S.v9.talent;
var start=S.turn%TALENT_POOL.length;
var targets=[0,1,2].map(function(i){return TALENT_POOL[(start+i)%TALENT_POOL.length];});
var cards=targets.map(function(x,i){
 var match=x.wind===S.v9.econ.wind;
 return '<button class="opt" data-talent="'+i+'">'+(x.kind==='人才'?'🧑‍🔬':'🏢')+' 引进「'+x.n+'」<small>产业方向：'+x.wind+(match?'（正值风口，成功率↑）':'')+' · 邻市也在竞价 · 耗 1 行动</small></button>';
}).join('');
var recs=t.records.slice(-5).reverse().map(function(r){return '<div class="row"><span>'+esc(r)+'</span></div>';}).join('');
var promises=t.promises.map(function(p){return '<div class="row"><span>⏳ '+esc(p.what)+'（第 '+p.due+' 回合前兑现）</span></div>';}).join('');
showSheet('<div class="kicker">人才争夺战</div><h2>🧑‍🔬 抢人才抢企业</h2>'+
 '<p>院士团队、龙头企业、青年人才都是各市争抢的香饽饽。出价分三档：安家费、政策包、土地优惠——价高者得，但过度承诺会在财政与审计上埋雷。已成功引进 <b>'+t.n+'</b> 个。</p>'+
 '<div class="opts">'+cards+'</div>'+
 (promises?'<div class="delta"><b>待兑现承诺</b>'+promises+'</div>':'')+
 (recs?'<div class="delta"><b>引进记录</b>'+recs+'</div>':'')+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-talent]'),function(b){
 b.addEventListener('click',function(){
  if(!v9Spend())return;
  var x=targets[+b.getAttribute('data-talent')];
  var rival=pick(CITYDATA.filter(function(c){return c.name!==myCityName();}));
  var rivalBid=x.base+ri(-6,14);
  showSheet('<div class="kicker">人才争夺 · 竞价</div><h2>🧑‍🔬 '+x.n+'</h2>'+
   '<p>'+rival.name+'已开出约 <b>'+rivalBid+'</b> 分的综合条件（安家费+政策包折算）。你的营商环境与风口契合度也会影响对方选择。你出哪一档？</p>'+
   '<div class="opts">'+
   '<button class="opt" data-bid="0">🏠 标准档：安家费+人才公寓<small>诚意为主，不埋雷</small></button>'+
   '<button class="opt" data-bid="1">🎁 加码档：安家费+政策包+科研启动金<small>竞争力大涨，财政承压</small></button>'+
   '<button class="opt" data-bid="2">🔥 顶格档：再加土地优惠+税收全返<small>几乎必成，过度承诺埋大雷</small></button>'+
   '</div>');
  Array.prototype.forEach.call(document.querySelectorAll('[data-bid]'),function(bb){
   bb.addEventListener('click',function(){
    var tier=+bb.getAttribute('data-bid');
    var mm=myCityMetrics();
    var myBid=x.base+tier*16+(mm.biz-50)*0.25+(x.wind===S.v9.econ.wind?10:0)+S.net*0.08;
    var p=clamp(0.5+(myBid-rivalBid)/55,0.06,0.97);
    var sum,msg;
    if(Math.random()<p){
     t.n++;t.records.push(curYear()+'年引进「'+x.n+'」（'+['标准档','加码档','顶格档'][tier]+'）');
     if(tier>=1){ensureV5();S.budget.debt=clamp(S.budget.debt+tier*3,5,170);}
     if(tier===2)t.promises.push({what:'引进'+x.n+'的顶格承诺',due:S.turn+ri(8,14),cost:8});
     sum=applyDelta({exp:5+tier*2,net:3,amb:3,cap:2});
     msg='🧑‍🔬 成功引进「'+x.n+'」，'+rival.name+'铩羽而归，本地产业版图再添一块';
     history('引进'+x.n);
    }else{
     sum=applyDelta({exp:1,amb:-3});
     msg='🧑‍🔬 「'+x.n+'」最终选择了'+rival.name+'，对方的条件与配套更打动人';
    }
    log(msg+(sum?'（'+sum+'）':''),msg.indexOf('成功')===3?'gold':'bad');
    hideSheet();afterChange();toast(msg);
   });
  });
 });
});
}
function talentMonthly(){
var t=S.v9.talent;
t.promises=t.promises.filter(function(p){
 if(S.turn>=p.due){
  ensureV5();S.budget.debt=clamp(S.budget.debt+p.cost,5,170);
  var d={exp:-2,amb:-2};
  if(S.st.clean<60)d.babi=3;
  var s=applyDelta(d);
  log('⏳ 当初「'+p.what+'」到了兑现期，财政硬着头皮买单，审计也盯上了这笔账。'+(s?'（'+s+'）':''),'bad');
  return false;
 }
 return true;
});
}

// ---------- 五、家庭剧情深化 ----------
var FAM_NODES={
 child12:{t:'🎒 孩子小升初',d:'孩子面临小升初择校，名校学位紧张，配偶希望你想想办法。',
  opts:[['📞 托关系进名校','孩子起点高，但埋把柄、伤家风',{child:7,happy:4,babi:6},'一个电话，孩子进了名校，配偶眉开眼笑——人情账又添一笔'],
        ['📚 靠成绩公平竞争','家风↑，孩子自己争气',{child:4,clean:2,happy:2},'孩子凭成绩考进不错的学校，全家都为他骄傲'],
        ['🏠 就近入学，快乐教育','幸福↑，学业随缘',{happy:5,child:1},'就近入学，每天接送方便，孩子笑容多了']]},
 child15:{t:'🌀 孩子叛逆期',d:'孩子进入叛逆期，成绩下滑、沉迷手机，和你说话不超过三句。',
  opts:[['👨‍👧 放下工作陪他一个月','耗精力，亲子关系修复',{child:6,happy:6,health:-2,amb:-1},'你陪他打球、谈心，孩子慢慢打开了心扉'],
        ['📏 严加管教，没收手机','短期见效，关系紧张',{child:2,happy:-5},'家里鸡飞狗跳，成绩稳住了，父子关系却降到冰点'],
        ['🎓 送去封闭式学校','花钱省心，感情疏远',{money:-8,child:4,happy:-4,rS:-3},'孩子去了寄宿学校，家里安静了，也空了']]},
 child18:{t:'🎓 孩子高考',d:'高考临近，全家进入一级战备，配偶请了长假陪读。',
  opts:[['🏠 请假陪考，全家总动员','幸福↑，工作放一放',{child:6,happy:6,amb:-1},'陪考的日子成了全家最珍贵的回忆，孩子发挥稳定'],
        ['💼 工作太忙，远程加油','政绩不耽误，家里有怨言',{exp:3,happy:-5,rS:-4,child:2},'孩子考得不错，只是照片里没有你']]},
 child22:{t:'🧳 孩子就业',d:'孩子大学毕业，就业季到了，体制内、企业还是创业，他想听听你的意见。',
  opts:[['🏛️ 鼓励考公考编','传承衣钵，家风↑',{child:6,happy:4},'孩子进了体制，逢人便说家教好'],
        ['🚀 支持他闯荡创业','风险与机遇并存',{child:5,happy:3,money:-5},'你给了启动资金和祝福，孩子干劲十足'],
        ['📞 安排进国企','稳妥，但埋把柄',{child:5,happy:5,babi:7},'一个招呼，孩子进了国企，家里皆大欢喜——账记下了']]},
 spouseUp:{t:'💼 配偶事业岔路口',d:'配偶迎来升职关键期，但需要异地交流两年；也有朋友邀她下海创业。',
  opts:[['🌟 支持她异地交流升职','事业↑，两地分居',{rS:4,happy:-3,money:3},'你支持配偶去拼事业，家里视频通话成了日常'],
        ['🏠 劝她留在本地顾家','幸福↑，她心有不甘',{happy:4,rS:-3},'配偶留了下来，偶尔望着窗外发呆'],
        ['🚀 支持她下海创业','收入↑，风险与把柄风险并存',{money:10,happy:3,babi:3},'配偶的公司开起来了，生意不错——只是总有人想借她的公司搭你的桥']]}};
function fam9Monthly(){
var f=S.v9.fam9;
if(curMonth()===1)f.childAge++;
var nodeKey='child'+f.childAge;
if(FAM_NODES[nodeKey]&&!f.nodesDone[nodeKey]&&!f.pending){
 f.pending=nodeKey;
 log(FAM_NODES[nodeKey].t+'：家里有重要节点等你抉择（家族面板处理）。','gold');
 pushWx('spouse','孩子的事，今晚回来商量一下。','family');
}
if(!f.pending&&S.turn>=f.spouseNodeTurn){
 f.pending='spouseUp';f.spouseNodeTurn=S.turn+ri(36,60);
 log('💼 配偶事业到了岔路口，需要全家一起商量（家族面板处理）。','gold');
}
if(f.parentMode==='同住'){S.happy=clamp(S.happy+0.4,0,100);if(S.family6)S.family6.parentsHealth=clamp(S.family6.parentsHealth+0.3,0,100);}
else if(f.parentMode==='养老院'){S.money=Math.round((S.money-0.35)*10)/10;if(S.family6)S.family6.parentsHealth=clamp(S.family6.parentsHealth+0.2,0,100);}
else if(f.parentMode==='请保姆'){S.money=Math.round((S.money-0.5)*10)/10;S.happy=clamp(S.happy+0.3,0,100);if(S.family6)S.family6.parentsHealth=clamp(S.family6.parentsHealth+0.45,0,100);}
// 工作投入与家庭此消彼长
var load=(S.projects?S.projects.length:0)+(S.budget&&S.budget.debt>100?1:0);
if(load>=3&&Math.random()<0.4){S.happy=clamp(S.happy-1.5,0,100);S.rel.rS=clamp(S.rel.rS-1,0,100);}
}
function fam9Append(){
ensureV9();var f=S.v9.fam9;
var sheet=$('sheet');if(!sheet)return;
var pend='';
if(f.pending&&FAM_NODES[f.pending]){
 var nd=FAM_NODES[f.pending];
 pend='<div class="delta" style="background:#fdf3d7"><b>'+nd.t+'</b><br>'+nd.d+'</div><div class="opts">'+
  nd.opts.map(function(o,i){return '<button class="opt" data-fam9node="'+i+'">'+o[0]+'<small>'+o[1]+'</small></button>';}).join('')+'</div>';
}
var html='<h3 style="margin:14px 0 4px">👨‍👩‍👧 家庭剧情线</h3>'+
 '<p style="font-size:13.5px">孩子 <b>'+f.childAge+'</b> 岁 · 配偶状态：<b>'+esc(f.spouseStage)+'</b> · 父母养老：<b>'+esc(f.parentMode)+'</b>'+
 (f.parentMode==='养老院'?'（每月约 0.35 万）':(f.parentMode==='请保姆'?'（每月约 0.5 万）':''))+
 '<br>工作越忙，家庭幸福越容易被透支；重要节点（小升初/叛逆期/高考/就业/配偶事业）会出现专属剧情。</p>'+pend+
 '<div class="opts">'+
 '<button class="opt" data-fam9="live">🏠 接父母同住<small>幸福↑ 父母健康↑，家里热闹也操心</small></button>'+
 '<button class="opt" data-fam9="nurse">🏥 送父母去优质养老院<small>每月费用，专业照护</small></button>'+
 '<button class="opt" data-fam9="nanny">🧹 请保姆居家照护<small>每月费用较高，父母健康与幸福兼顾</small></button>'+
 '<button class="opt" data-fam9="spouseFull">🌸 配偶转全职家庭<small>幸福↑↑，家庭收入↓，她需要被看见</small></button>'+
 '</div>';
sheet.insertAdjacentHTML('beforeend',html);
Array.prototype.forEach.call(document.querySelectorAll('[data-fam9node]'),function(b){
 b.addEventListener('click',function(){
  var nd=FAM_NODES[f.pending];if(!nd)return;
  var o=nd.opts[+b.getAttribute('data-fam9node')];
  f.nodesDone[f.pending]=true;f.pending=null;
  if(nd.t.indexOf('配偶')>=0)f.spouseStage=o[0].replace(/^[^ ]+ /,'');
  var sum=applyDelta(o[2]);
  log(nd.t+'：'+o[3]+(sum?'（'+sum+'）':''),'gold');
  history(nd.t+'：'+o[0].replace(/^[^ ]+ /,''));
  hideSheet();afterChange();toast(o[3]);
 });
});
Array.prototype.forEach.call(document.querySelectorAll('[data-fam9]'),function(b){
 b.addEventListener('click',function(){
  var m=b.getAttribute('data-fam9'),sum,msg;
  if(m==='live'){f.parentMode='同住';sum=applyDelta({happy:5,loyal:2,health:-1});msg='🏠 把父母接来同住，一家人整整齐齐';}
  else if(m==='nurse'){f.parentMode='养老院';sum=applyDelta({happy:1,money:-1});msg='🏥 父母住进优质养老院，有专业医护照看';}
  else if(m==='nanny'){f.parentMode='请保姆';sum=applyDelta({happy:4,money:-1.5});msg='🧹 请了住家保姆照护父母，你安心多了';}
  else{f.spouseStage='全职家庭';sum=applyDelta({happy:7,rS:6,money:-3});msg='🌸 配偶回归家庭，家里被打理得井井有条';}
  log(msg+(sum?'（'+sum+'）':''),'good');
  hideSheet();afterChange();toast(msg);
 });
});
}

// ---------- 六、健康系统深化 ----------
function health9Monthly(){
var h=S.v9.health9;
var dinner=(S.fatigue&&S.fatigue.dinner)||0;
h.drink=clamp(h.drink+dinner*2-1,0,100);
h.sleep=clamp(h.sleep+(S.happy<40?2:-1)+(load9()>=3?2:0),0,100);
h.sys=clamp(h.sys+(S.age>=45?0.25:0.08)+h.drink*0.012+h.sleep*0.01-h.exercise*0.012+ri(-1,1)*0.6,95,185);
h.dia=clamp(h.dia+(h.sys-120)*0.008+ri(-1,1)*0.4,55,120);
h.lipid=Math.round(clamp(h.lipid+h.drink*0.002-h.exercise*0.002+ri(-1,1)*0.05,3,8.5)*10)/10;
h.uric=clamp(h.uric+h.drink*0.7-h.exercise*0.5+ri(-6,6),240,640);
if(Math.random()<0.012+(S.age>=50?0.012:0))h.nodule=Math.min(3,h.nodule+1);
if(curMonth()===1&&h.checkYear!==curYear()&&S.turn>12){
 h.checkYear=curYear();h.checkPending=true;
 log('🩺 年度体检报告出来了，去「健康体检」面板看看指标。','gold');
}
var crisis=(h.sys>=165||h.uric>=560||S.st.health<=22);
if(crisis&&Math.random()<0.22){
 var s=applyDelta({health:-8,happy:-4});
 log('🚨 健康亮起红灯：血压/尿酸指标危险，医生严肃警告必须休养调整。'+(s?'（'+s+'）':''),'bad');
 pushWx('spouse','体检报告我看了，你必须重视身体！','family');
}
}
function load9(){return (S.projects?S.projects.length:0)+((S.fatigue&&S.fatigue.dinner)||0);}
function panelHealth9(){
ensureV9();var h=S.v9.health9;
function flag(v,lo,hi){return v>hi?' <b style="color:#c0161d">↑偏高</b>':(v<lo?' <b style="color:#b97a10">↓偏低</b>':' <span style="color:#2e8b6e">正常</span>');}
var noduleTxt=['未见结节','小结节，建议随访','结节增大，需复查','多发结节，密切监测'][h.nodule];
showSheet('<div class="kicker">健康系统 · 年度体检</div><h2>🩺 体检报告</h2>'+
 '<p>'+S.name+' · '+S.age+' 岁 · 健康值 <b>'+Math.round(S.st.health)+'</b>。指标随年龄、应酬、熬夜与运动真实演化，健康危机与仕途结局直接挂钩。</p>'+
 '<table class="v9tbl"><tr><th>项目</th><th>结果</th><th>参考</th></tr>'+
 '<tr><td>血压</td><td>'+Math.round(h.sys)+'/'+Math.round(h.dia)+' mmHg'+flag(h.sys,90,140)+'</td><td>90-140/60-90</td></tr>'+
 '<tr><td>总胆固醇</td><td>'+h.lipid+' mmol/L'+flag(h.lipid,3,5.2)+'</td><td>&lt;5.2</td></tr>'+
 '<tr><td>尿酸</td><td>'+Math.round(h.uric)+' μmol/L'+flag(h.uric,200,420)+'</td><td>200-420</td></tr>'+
 '<tr><td>肺部CT</td><td>'+noduleTxt+'</td><td>—</td></tr>'+
 '<tr><td>睡眠债 / 运动习惯 / 饮酒负荷</td><td>'+Math.round(h.sleep)+' / '+Math.round(h.exercise)+' / '+Math.round(h.drink)+'</td><td>越低/越高/越低越好</td></tr></table>'+
 (h.checkPending?'<div class="delta">📋 今年的体检报告待确认，看完点下方任意养生行动即视为已重视。</div>':'')+
 '<div class="opts">'+
 '<button class="opt" data-h9="run">🏃 坚持跑步健身<small>健康↑ 指标改善，耗 1 行动</small></button>'+
 '<button class="opt" data-h9="quit">🍵 戒酒应酬减负<small>健康↑ 人脉微降，耗 1 行动</small></button>'+
 '<button class="opt" data-h9="recheck">🔬 专项复查（1 万元）<small>结节与指标精准管理，耗 1 行动</small></button>'+
 '<button class="opt" data-h9="push">💼 带病坚持工作<small>政绩↑ 健康大伤，耗 1 行动</small></button>'+
 '<button class="opt" data-h9="hospital">🏥 住院治疗休养<small>本月行动清零，健康大涨；有人代理工作，派系趁机布局</small></button>'+
 '</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-h9]'),function(b){
 b.addEventListener('click',function(){
  var m=b.getAttribute('data-h9');
  if(m==='hospital'){
   if(S.over){toast('仕途已落幕');return;}
   S.acts=0;h.hospitalN++;h.checkPending=false;
   h.sys=clamp(h.sys-10,95,185);h.sleep=clamp(h.sleep-25,0,100);h.drink=clamp(h.drink-20,0,100);
   S.unity=clamp((S.unity||60)-4,0,100);
   if(S.faction){var fk=pick(['sec','gov','local','air']);S.faction.favor[fk]=clamp(S.faction.favor[fk]-3,0,100);}
   if(S.v9.partner)S.v9.partner.rel=clamp(S.v9.partner.rel-3,0,100);
   var s0=applyDelta({health:14,happy:3,amb:-2,money:-2});
   var msg0='🏥 你住院休养两周，指标明显好转；代理你工作的副手却悄悄把几个关键岗位换了人';
   log(msg0+(s0?'（'+s0+'）':''),'gold');history('住院休养，健康恢复');
   hideSheet();afterChange();toast(msg0);return;
  }
  if(!v9Spend())return;
  h.checkPending=false;
  var sum,msg;
  if(m==='run'){h.exercise=clamp(h.exercise+14,0,100);h.sys=clamp(h.sys-4,95,185);h.uric=clamp(h.uric-18,240,640);
   sum=applyDelta({health:7,happy:3});msg='🏃 晨跑成了习惯，腰围小了，精神头足了';}
  else if(m==='quit'){h.drink=clamp(h.drink-30,0,100);h.lipid=Math.round(clamp(h.lipid-0.4,3,8.5)*10)/10;
   sum=applyDelta({health:6,clean:2,net:-2});msg='🍵 你宣布戒酒，饭局改茶局，胃和肝都松了口气';}
  else if(m==='recheck'){if(h.nodule>0&&Math.random()<0.5)h.nodule--;
   h.sys=clamp(h.sys-3,95,185);sum=applyDelta({money:-1,health:4,happy:2});msg='🔬 专项复查完成，医生给了精准的调理方案';}
  else{h.sleep=clamp(h.sleep+16,0,100);h.sys=clamp(h.sys+5,95,185);
   sum=applyDelta({exp:5,exe:3,health:-9});msg='💼 你带病坚持把重点工作推完，领导看在眼里，身体却在抗议';}
  log(msg+(sum?'（'+sum+'）':''),m==='push'?'bad':'good');
  hideSheet();afterChange();toast(msg);
 });
});
}

// ---------- 七、述职答辩与竞聘演讲 ----------
function panelSpeech9(){
ensureV9();var sp=S.v9.speech9;
var canReport=sp.reportYear!==curYear()&&!S.over;
var target=S.rank+1;
var canCompete=!S.over&&S.rank<10&&S.turn>=sp.competeCool&&S.monthsInRank>=Math.floor((MINMONTHS[target]||24)*0.6)&&S.st.clean>=50;
showSheet('<div class="kicker">述职答辩 · 公开竞聘</div><h2>🎤 述职与竞聘</h2>'+
 '<p>年终述职评分影响考核等次与下一次组织考察概率；公开竞聘则是一条快车道——演讲构筑、现场拉票、票数实时跳动，赢了直接晋升'+(S.rank<10?LEVELS[target]:'')+'，输了损威信但涨经验。</p>'+
 (sp.grade?'<div class="delta">最近一次述职考核等次：<b>'+sp.grade+'</b>（考察概率修正 '+(sp.bonus>=0?'+':'')+sp.bonus+'%）</div>':'')+
 '<div class="opts">'+
 '<button class="opt" id="report9Btn" '+(canReport?'':'disabled')+'>📋 年终述职答辩<small>'+(canReport?'选稿子风格+评委三连问（含一题自由输入），耗 1 行动':'今年已述职，明年再来')+'</small></button>'+
 '<button class="opt" id="compete9Btn" '+(canCompete?'':'disabled')+'>🏆 公开竞聘'+(S.rank<10?LEVELS[target]:'')+'<small>'+
  (S.rank>=10?'已位列省长':(S.st.clean<50?'廉洁不足 50，竞聘资格审查不过':(S.turn<sp.competeCool?'竞聘冷却中，还需 '+(sp.competeCool-S.turn)+' 个月':'本级任职满六成即可竞聘，耗 1 行动')))+'</small></button>'+
 '</div>'+panelClose());
bindClose();
if(canReport)$('report9Btn').addEventListener('click',function(){if(v9Spend())reportStyle9();});
if(canCompete)$('compete9Btn').addEventListener('click',function(){if(v9Spend())competeBuild9();});
}
function reportStyle9(){
var styles=[['📊 数据型','用指标说话，适合能力强、政绩实的人','cap'],
 ['❤️ 情怀型','讲群众故事，适合忠诚高、口碑好的人','loyal'],
 ['🛠️ 务实型','讲问题与整改，适合执行力强的人','exe']];
showSheet('<div class="kicker">年终述职 · 第一步</div><h2>📋 选择述职稿风格</h2><div class="opts">'+
 styles.map(function(s,i){return '<button class="opt" data-style9="'+i+'">'+s[0]+'<small>'+s[1]+'</small></button>';}).join('')+'</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-style9]'),function(b){
 b.addEventListener('click',function(){
  var st=styles[+b.getAttribute('data-style9')];
  var styleScore=clamp(Math.round(S.st[st[2]]*0.7+avgAttr()*0.3),0,100);
  reportQ9({style:st[0],scores:[styleScore],q:0});
 });
});
}
var REPORT_QS=[
 {q:'评委问：你分管领域今年最大的短板是什么？',opts:[['直面问题，列出整改清单与时限',88],['强调客观困难，争取理解',55],['避重就轻，多讲成绩',30]]},
 {q:'评委问：群众对你们窗口服务的投诉，你怎么回应？',opts:[['当场承诺整改并公开监督电话',90],['表示已转交相关科室处理',50],['质疑投诉的真实性',22]]}];
function reportQ9(state){
if(state.q<REPORT_QS.length){
 var item=REPORT_QS[state.q];
 showSheet('<div class="kicker">年终述职 · 评委提问 '+(state.q+1)+'/3</div><h2>🎤 述职答辩</h2>'+
  '<p><b>'+item.q+'</b></p><div class="opts">'+
  item.opts.map(function(o,i){return '<button class="opt" data-rq9="'+i+'">'+o[0]+'</button>';}).join('')+'</div>');
 Array.prototype.forEach.call(document.querySelectorAll('[data-rq9]'),function(b){
  b.addEventListener('click',function(){
   state.scores.push(item.opts[+b.getAttribute('data-rq9')][1]);
   state.q++;reportQ9(state);
  });
 });
 return;
}
showSheet('<div class="kicker">年终述职 · 评委提问 3/3</div><h2>🎤 自由作答</h2>'+
 '<p><b>评委问：明年你打算为群众办哪几件实事？请自己打字回答，话术判定同自由对话。</b></p>'+
 '<div class="field"><textarea class="v9ta" id="reportFree" maxlength="300" placeholder="比如：明年办三件实事，一是老旧小区改造完成率达到百分之九十，二是……责任人、时间节点都列了清单"></textarea></div>'+
 '<div class="opts"><button class="opt primary" id="reportFreeBtn">作答完毕 →</button></div>');
$('reportFreeBtn').addEventListener('click',function(){
 var r=scoreTalk($('reportFree').value,{sincere:2,data:3,policy:1,loyal:2,rapport:1,tough:-1,evade:-3});
 state.scores.push(r.total);
 var avg=Math.round(state.scores.reduce(function(a,b){return a+b;},0)/state.scores.length);
 var sp=S.v9.speech9;
 sp.reportYear=curYear();
 sp.grade=avg>=80?'优秀':(avg>=62?'称职':(avg>=45?'基本称职':'不称职'));
 sp.bonus=avg>=80?6:(avg>=62?3:(avg>=45?0:-5));
 var sum=applyDelta(avg>=80?{amb:4,rL:5,exp:3}:(avg>=62?{amb:2,rL:2,exp:2}:(avg>=45?{exp:1}:{amb:-4,rL:-4})));
 var msg='📋 年终述职（'+state.style+'）综合评分 '+avg+'，考核等次「'+sp.grade+'」，下一次组织考察概率修正 '+(sp.bonus>=0?'+':'')+sp.bonus+'%';
 log(msg+(sum?'（'+sum+'）':''),avg>=62?'gold':'bad');
 history('年终述职考核等次：'+sp.grade);
 hideSheet();afterChange();toast(msg);
});
}
var COMPETE_SEGS=[
 {t:'开场白',opts:[['从基层干起，我懂群众的难处',70,'loyal'],['用一组数据介绍我的工作',72,'cap'],['感谢组织培养，我愿挑更重的担子',66,'amb']]},
 {t:'政绩陈述',opts:[['逐项晒出项目与民生实绩',74,'exp'],['讲一个群众送锦旗的故事',68,'loyal'],['坦承短板并给出整改方案',70,'exe']]},
 {t:'未来承诺',opts:[['立军令状：指标完不成我辞职',76,'grit'],['承诺清廉自守、公开接受监督',72,'clean'],['描绘辖区三年发展蓝图',70,'cap']]}];
function competeBuild9(){
var target=S.rank+1;
var state={seg:0,picks:[],score:0};
function drawSeg(){
 if(state.seg>=COMPETE_SEGS.length){competeLobby9(state,target);return;}
 var seg=COMPETE_SEGS[state.seg];
 showSheet('<div class="kicker">公开竞聘'+LEVELS[target]+' · 演讲构筑 '+(state.seg+1)+'/3</div><h2>🏆 '+seg.t+'</h2>'+
  '<p>三段演讲逐段构筑，选得与你的真实属性越契合，现场感染力越强。</p><div class="opts">'+
  seg.opts.map(function(o,i){return '<button class="opt" data-seg9="'+i+'">'+o[0]+'</button>';}).join('')+'</div>');
 Array.prototype.forEach.call(document.querySelectorAll('[data-seg9]'),function(b){
  b.addEventListener('click',function(){
   var o=seg.opts[+b.getAttribute('data-seg9')];
   state.picks.push(o[0]);
   state.score+=Math.round(o[1]*0.55+S.st[o[2]]*0.45);
   state.seg++;drawSeg();
  });
 });
}
drawSeg();
}
function competeLobby9(state,target){
showSheet('<div class="kicker">公开竞聘 · 现场拉票</div><h2>🤝 拉票环节</h2>'+
 '<p>演讲构筑完成（感染力约 '+Math.round(state.score/3)+'）。投票前，你如何争取评委与代表？</p><div class="opts">'+
 '<button class="opt" data-lobby9="0">🍵 逐个拜访，诚恳交流<small>稳扎稳打，人脉加成</small></button>'+
 '<button class="opt" data-lobby9="1">📣 公开承诺，接受监督<small>魄力加成，赢得口碑票</small></button>'+
 '<button class="opt" data-lobby9="2">🤫 私下许诺人事安排<small>票数大涨，但埋人情与把柄</small></button>'+
 '</div>');
Array.prototype.forEach.call(document.querySelectorAll('[data-lobby9]'),function(b){
 b.addEventListener('click',function(){
  var m=+b.getAttribute('data-lobby9');
  var lobbyBonus=[Math.round(S.net*0.18),Math.round(S.st.grit*0.16),26][m];
  if(m===2){S.debts=S.debts||[];S.debts.push({name:'竞聘支持者',what:'竞聘时许诺的人事安排',due:S.turn+ri(6,12)});}
  var speechAvg=state.score/3;
  var p=clamp(0.16+speechAvg/260+lobbyBonus/160+(S.v9.partner?(S.v9.partner.rel-50)/400:0)+factionPromoBonus()/200,0.06,0.93);
  var total=31,need=16;
  var yes=0,cast=0;
  showSheet('<div class="kicker">公开竞聘 · 现场投票</div><h2>🗳️ 票数实时跳动</h2>'+
   '<p>共 '+total+' 票，过半（'+need+' 票）即竞聘成功。你的演讲：「'+state.picks.join('；')+'」</p>'+
   '<div class="finalscore" id="voteBox">0 : 0</div><p style="text-align:center" id="voteHint">投票进行中……</p>',true);
  var timer=setInterval(function(){
   cast++;
   if(Math.random()<p)yes++;
   var vb=$('voteBox');if(!vb){clearInterval(timer);return;}
   vb.textContent=yes+' : '+(cast-yes);
   if(cast>=total){
    clearInterval(timer);
    competeResult9(yes,need,target,m);
   }
  },130);
 });
});
}
function competeResult9(yes,need,target,lobby){
var sp=S.v9.speech9;
if(yes>=need){
 S.rank=target;S.monthsInRank=0;
 S.unit='江州省'+(S.city||'江州市')+'（竞聘就任'+RANKS[target]+'）';
 sp.bonus=Math.max(sp.bonus,2);
 var sum=applyDelta({amb:6,exp:4,rO:4});
 var msg='🏆 公开竞聘以 '+yes+' 票胜出，你直接晋升'+RANKS[target]+'（'+LEVELS[target]+'），全场掌声雷动';
 log(msg+(sum?'（'+sum+'）':''),'gold');history('公开竞聘胜出，晋升'+RANKS[target]);
 if(typeof showNews==='function')setTimeout(function(){showNews(S.name+'竞聘胜出晋升'+RANKS[target],'公开竞聘 · 现场直击','在今日举行的公开竞聘中，'+S.name+'以 '+yes+' 票胜出，就任'+RANKS[target]+'。');},350);
 hideSheet();afterChange();toast(msg);
}else{
 sp.competeCool=S.turn+12;
 var d={amb:-4,exp:4,grit:2};
 if(lobby===2)d.babi=4;
 var sum2=applyDelta(d);
 var msg2='🏆 竞聘以 '+yes+' 票落败（需 '+need+' 票），威信受损，但这场演讲让你看清了差距，12 个月后可再战';
 log(msg2+(sum2?'（'+sum2+'）':''),'bad');
 hideSheet();afterChange();toast(msg2);
}
}

// ---------- 八、援藏援疆挂职 ----------
var AID_DESTS=[
 {id:'xz',n:'🏔️ 援藏（西藏阿里）',hard:3,desc:'海拔4500米，条件最艰苦，回来最受重用'},
 {id:'xj',n:'🏜️ 援疆（新疆和田）',hard:2,desc:'戈壁大漠，民族团结与产业援建并重'},
 {id:'db',n:'🌲 对口支援（东北老工业基地）',hard:1,desc:'产业转型攻坚，离家相对近些'}];
var AID_EVENTS=[
 {t:'高原反应与坚守',d:'你高原反应严重，夜里睡不着，组织上问你要不要提前返回休整。',
  opts:[['咬牙坚持，边吸氧边工作',{health:-6,loyal:5,grit:4},'你坚持了下来，当地干部群众都竖大拇指'],
        ['申请轮换休整两周',{health:5,loyal:-1},'休整后状态恢复，工作没落下']]},
 {t:'民族团结一家亲',d:'当地群众邀请你去家里做客，语言不通却热情似火。',
  opts:[['学几句当地话，结对认亲',{loyal:5,net:3,happy:3},'你多了几户「亲戚」，民族团结的故事上了报纸'],
        ['婉拒，怕违反纪律',{clean:2,loyal:1},'你守住了纪律，也少了些烟火气']]},
 {t:'产业援建项目',d:'援建资金到位，项目选址有分歧：建产业园见效快，修学校医院更惠民。',
  opts:[['优先学校医院等民生项目',{loyal:6,exp:3},'新学校落成那天，孩子们的笑脸是最好的政绩'],
        ['上马产业园，带动就业税收',{exp:6,amb:3},'产业园投产，几百名当地群众在家门口就业']]}];
function panelAid9(){
ensureV9();var a=S.v9.aid;
if(a.active){
 var left=a.active.until-S.turn;
 var pend='';
 if(a.pending!=null){
  var ev=AID_EVENTS[a.pending];
  pend='<div class="delta" style="background:#fdf3d7"><b>'+ev.t+'</b><br>'+ev.d+'</div><div class="opts">'+
   ev.opts.map(function(o,i){return '<button class="opt" data-aid9ev="'+i+'">'+o[0]+'</button>';}).join('')+'</div>';
 }
 showSheet('<div class="kicker">援藏援疆 · 挂职中</div><h2>'+a.active.name+'</h2>'+
  '<p>已挂职 '+(S.turn-a.active.start)+' 个月，还剩 <b>'+left+'</b> 个月。条件艰苦、与家人分离，但这段经历是仕途的硬通货：回来重点培养，考察概率大涨。</p>'+
  pend+'<div class="opts"><button class="opt" id="aidQuit">🧳 中途打退堂鼓，提前返回<small>健康与家庭恢复，但组织印象与晋升前景受损</small></button></div>'+panelClose());
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-aid9ev]'),function(b){
  b.addEventListener('click',function(){
   var ev2=AID_EVENTS[a.pending];a.pending=null;
   var o=ev2.opts[+b.getAttribute('data-aid9ev')];
   var sum=applyDelta(o[1]);
   log('🏔️ '+ev2.t+'：'+o[2]+(sum?'（'+sum+'）':''),'gold');
   hideSheet();afterChange();toast(o[2]);
  });
 });
 $('aidQuit').addEventListener('click',function(){
  a.active=null;a.pending=null;a.cool=S.turn+24;
  var sum=applyDelta({health:6,happy:5,rL:-7,rO:-6,amb:-5});
  var msg='🧳 你提前结束挂职返回，家人团聚了，但组织上对你的评价打了折扣';
  log(msg+(sum?'（'+sum+'）':''),'bad');history('援派挂职中途返回');
  hideSheet();afterChange();toast(msg);
 });
 return;
}
var canGo=!S.over&&S.turn>=a.cool&&S.st.health>=45;
showSheet('<div class="kicker">援藏援疆 · 对口支援</div><h2>🏔️ 报名援派挂职</h2>'+
 '<p>到艰苦地区挂职 1-3 年：健康消耗、家庭分离，但回来列入重点培养，组织考察概率大涨、派系好感提升。已完成援派 <b>'+a.done+'</b> 次。'+
 (S.st.health<45?'你的健康值不足 45，组织上不会放行，先养好身体。':'')+(S.turn<a.cool?'冷却中，还需 '+(a.cool-S.turn)+' 个月。':'')+'</p>'+
 '<div class="opts">'+AID_DESTS.map(function(d,i){
  return '<button class="opt" data-aid9="'+i+'" '+(canGo?'':'disabled')+'>'+d.n+'<small>'+d.desc+'</small></button>';
 }).join('')+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-aid9]'),function(b){
 b.addEventListener('click',function(){
  var d=AID_DESTS[+b.getAttribute('data-aid9')];
  showSheet('<div class="kicker">援派挂职 · 选择期限</div><h2>'+d.n+'</h2><div class="opts">'+
   [12,24,36].map(function(m){return '<button class="opt" data-aid9m="'+m+'">挂职 '+m+' 个月（'+(m/12)+' 年）<small>'+(m===36?'最受重用，回来考察概率加成最高':(m===24?'主流选择，历练与家庭兼顾':'短平快，历练有限'))+'</small></button>';}).join('')+'</div>');
  Array.prototype.forEach.call(document.querySelectorAll('[data-aid9m]'),function(bb){
   bb.addEventListener('click',function(){
    if(!v9Spend())return;
    var months=+bb.getAttribute('data-aid9m');
    a.active={id:d.id,name:d.n,hard:d.hard,start:S.turn,until:S.turn+months,months:months};
    var sum=applyDelta({loyal:4,grit:3,happy:-4,rS:-3});
    var msg=d.n+'启程：你告别家人，奔赴艰苦地区挂职 '+months+' 个月';
    log(msg+(sum?'（'+sum+'）':''),'gold');history('报名'+d.n.replace(/^[^ ]+ /,'')+'挂职'+months+'个月');
    pushWx('spouse','照顾好自己，家里有我。','family');
    hideSheet();afterChange();toast(msg);
   });
  });
 });
});
}
function aidMonthly(){
var a=S.v9.aid;
if(!a.active)return;
var d=a.active;
S.st.health=clamp(S.st.health-d.hard*0.55,0,100);
S.happy=clamp(S.happy-0.7,0,100);
S.rel.rS=clamp(S.rel.rS-0.4,0,100);
applyDelta({loyal:1,exp:1});
if(a.pending==null&&Math.random()<0.22){
 a.pending=ri(0,AID_EVENTS.length-1);
 log('🏔️ 挂职地有新情况：'+AID_EVENTS[a.pending].t+'（援藏援疆面板处理）。','gold');
}
if(S.turn>=d.until){
 a.active=null;a.pending=null;a.done++;
 var bonus=d.months>=36?10:(d.months>=24?8:5);
 S.v9.speech9.bonus=Math.max(S.v9.speech9.bonus,bonus);
 if(S.faction)for(var k in S.faction.favor)S.faction.favor[k]=clamp(S.faction.favor[k]+4,0,100);
 var sum=applyDelta({amb:5,exp:5,rL:5,rO:5,happy:6});
 var msg='🏔️ 援派挂职圆满结束，你载誉归来，列入重点培养名单，组织考察概率加成 +'+bonus+'%';
 log(msg+(sum?'（'+sum+'）':''),'gold');history('援派挂职圆满完成，列入重点培养');
 pushWx('leader','援派归来辛苦了，组织上对你有新的考虑。');
}
}

// ---------- 九、个人传记 ----------
function buildBioText(d){
var lines=[];
lines.push('《'+d.name+'仕途传记》');
lines.push('');
lines.push('【出身与入职】');
lines.push(d.name+'，'+d.originName+'出身，以'+d.entryName+'方式进入体制，天赋「'+d.talentName+'」'+
 (d.traits&&d.traits.length?'，词条：'+d.traits.join('、'):'')+'。仕途自江州省起步，一步一个脚印。');
lines.push('');
lines.push('【历任与大事】');
if(d.history&&d.history.length)d.history.forEach(function(h){lines.push(h.y+'年 · '+h.m);});
else lines.push('（暂无大事记）');
lines.push('');
lines.push('【政绩与项目】');
if(d.projects&&d.projects.length)lines.push('任内推动落地的重大项目：'+d.projects.join('、')+'。');
else lines.push('任内未留下标志性重大项目，更多是日常工作的积累。');
if(d.talentN)lines.push('引进人才与企业 '+d.talentN+' 个（批），为地方产业版图添砖加瓦。');
if(d.aidDone)lines.push('曾赴艰苦地区援派挂职 '+d.aidDone+' 次，载誉归来。');
lines.push('');
lines.push('【派系与班子】');
lines.push(d.factionName?('仕途沉浮中与「'+d.factionName+'」渊源最深，站队与取舍之间，自有得失。'):'始终保持相对中立，不依附任何派系，靠实绩说话。');
if(d.partnerName)lines.push('与搭档'+d.partnerName+'共事，关系'+(d.partnerRel>=65?'融洽默契':(d.partnerRel>=45?'大体和睦':'磕磕绊绊'))+'。');
lines.push('');
lines.push('【家庭】');
lines.push('家庭幸福 '+Math.round(d.happy)+'，子女成才 '+Math.round(d.child)+
 (d.childPath?'，子女走上'+({exam:'考公',biz:'经商',abroad:'出国深造'}[d.childPath]||d.childPath)+'之路':'')+
 '，家风值 '+Math.round(d.style)+'。');
lines.push('');
lines.push('【评价】');
lines.push('至'+d.age+'岁，'+d.name+'官至'+d.rankName+'（'+d.grade+'），任职于'+d.unit+'，个人资金 '+d.money+' 万元，廉洁度 '+Math.round(d.clean)+'。'+
 (d.ending?('最终结局：'+d.ending+'。'):'仕途仍在继续，传记未完待续。'));
lines.push('');
lines.push('——《青云之路》江州省仕途档案 · 纯属虚构');
return lines.join('\\n');
}
function bioSnapshot(){
ensureV9();ensureV6();
var facNames={sec:'书记派',gov:'省长派',local:'本地派',air:'空降派'};
return {name:S.name,originName:S.originName,entryName:S.entryName,talentName:S.talentName,
 traits:(S.traits||[]).map(function(id){var t=traitById(id);return t?t.n:id;}),
 history:S.history.slice(),projects:(S.projDone||[]).map(function(p){return p.name;}),
 talentN:S.v9.talent.n,aidDone:S.v9.aid.done,
 factionName:(S.faction&&S.faction.mine)?facNames[S.faction.mine]:null,
 partnerName:S.v9.partner?S.v9.partner.name:null,partnerRel:S.v9.partner?S.v9.partner.rel:50,
 happy:S.happy,child:S.child,childPath:S.family6?S.family6.childPath:null,
 style:S.family6?S.family6.style:60,age:S.age,rankName:RANKS[S.rank],grade:GRADES[S.rank],
 unit:S.unit,money:S.money,clean:S.st.clean,ending:S.over?endingOf(S.cause).t:null};
}
function panelBio9(){
ensureV9();S.v9.bioN++;
var txt=buildBioText(bioSnapshot());
showSheet('<div class="kicker">个人传记 · 取自真实历程</div><h2>📖 仕途传记</h2>'+
 '<p>内容全部取自你这局的真实历程数据——出身、历任年表、项目、派系、家庭，不编造未发生的事。退休或结局时生成的是完整版。</p>'+
 '<div class="v9book" id="bioBook">'+esc(txt)+'</div>'+
 '<div class="opts"><button class="opt primary" id="bioCopy">📋 复制传记文本</button>'+
 '<button class="opt" id="bioDown" style="text-align:center">⬇️ 下载传记 .txt</button></div>'+panelClose());
bindClose();
$('bioCopy').addEventListener('click',function(){
 function done(){toast('传记已复制，去分享吧');}
 if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done).catch(function(){fallbackCopy();});
 else fallbackCopy();
 function fallbackCopy(){
  var ta=document.createElement('textarea');ta.value=txt;document.body.appendChild(ta);
  ta.select();try{document.execCommand('copy');done();}catch(e){toast('复制失败，请长按文本手动复制');}
  document.body.removeChild(ta);
 }
});
$('bioDown').addEventListener('click',function(){
 try{
  var blob=new Blob([txt],{type:'text/plain;charset=utf-8'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download=S.name+'仕途传记.txt';document.body.appendChild(a);a.click();
  document.body.removeChild(a);toast('传记已下载');
 }catch(e){toast('下载失败，请用复制功能');}
});
}

// ---------- 十、双人搭档（异步影子搭档） ----------
var PARTNER_PERSONS=[
 {id:'strong',n:'强势型',d:'说一不二，坚持己见时容易顶牛，让步则换他力挺'},
 {id:'gentle',n:'温和型',d:'好商量，交换与让步都吃，怕伤和气'},
 {id:'practical',n:'务实型',d:'只认数据与结果，摆事实最管用'},
 {id:'smooth',n:'圆滑型',d:'见风使舵，关系好时力挺，关系差时背刺'}];
var PARTNER_ISSUES=['重大项目上马顺序之争','人事调整名单分歧','财政资金投向之争','迎检口径统一问题','招商优惠政策尺度','信访积案处置方案'];
function ensurePartner9(){
ensureV9();
if(!S.v9.partner&&S.rank>=4){
 var p=pick(PARTNER_PERSONS);
 S.v9.partner={name:rndName(),person:p.id,personName:p.n,rel:55,trust:50,negN:0,betrayN:0,supportN:0};
 log('🤝 组织为你配了搭档'+S.v9.partner.name+'（'+p.n+'），书记县长搭班子，重大事项需协商一致。','gold');
}
return S.v9.partner;
}
function panelPartner9(){
ensureV9();
var pt=ensurePartner9();
if(!pt){
 showSheet('<div class="kicker">双人搭档 · 异步影子搭档</div><h2>🤝 双人搭档</h2>'+
  '<p>晋升副处级（副局长）以上，组织会为你配一名搭档组班子——书记与县长搭班子，重大事项需协商一致，搭档可能力挺你，也可能背刺。</p>'+
  '<p style="color:#6B7686">说明：当前为异步影子搭档（系统模拟性格与剧情）；真人联机需要服务器账号体系，暂未开放。</p>'+panelClose());
 bindClose();return;
}
var person=PARTNER_PERSONS.filter(function(x){return x.id===pt.person;})[0];
showSheet('<div class="kicker">双人搭档 · 异步影子搭档</div><h2>🤝 搭档 '+esc(pt.name)+'</h2>'+
 '<p>性格：<b>'+pt.personName+'</b>——'+person.d+'。<br>搭档关系影响班子团结与常委会票数。真人联机需服务器账号体系，暂未开放；当前为影子搭档剧情线。</p>'+
 v9Bar('搭档关系',pt.rel,pt.rel>=55?'#2e8b6e':'#c0161d')+
 v9Bar('互信程度',pt.trust,'#1d6fb8')+
 '<p style="font-size:13px;color:#5c5340">已协商 '+pt.negN+' 次 · 力挺你 '+pt.supportN+' 次 · 背刺 '+pt.betrayN+' 次 · 班子团结度 '+Math.round(S.unity||60)+'</p>'+
 '<div class="opts"><button class="opt" id="partnerNeg">🗣️ 就重大事项与搭档协商<small>让步 / 坚持 / 交换，耗 1 行动</small></button>'+
 '<button class="opt" id="partnerDrink">🍵 与搭档交心长谈<small>关系↑ 互信↑，耗 1 行动</small></button></div>'+panelClose());
bindClose();
$('partnerDrink').addEventListener('click',function(){
 if(!v9Spend())return;
 pt.rel=clamp(pt.rel+ri(5,9),0,100);pt.trust=clamp(pt.trust+ri(4,8),0,100);
 S.unity=clamp((S.unity||60)+3,0,100);
 var sum=applyDelta({net:2,happy:2});
 var msg='🍵 你与搭档'+pt.name+'交心长谈，误会解开不少，搭班子更顺了';
 log(msg+(sum?'（'+sum+'）':''),'good');hideSheet();afterChange();toast(msg);
});
$('partnerNeg').addEventListener('click',function(){
 if(!v9Spend())return;
 var issue=pick(PARTNER_ISSUES);
 showSheet('<div class="kicker">搭档协商</div><h2>🗣️ '+issue+'</h2>'+
  '<p>搭档'+pt.name+'（'+pt.personName+'）态度鲜明，与你的想法不一致。重大事项需协商一致，你怎么处理？</p>'+
  '<div class="opts">'+
  '<button class="opt" data-neg9="yield">🤝 主动让步，顾全大局<small>关系↑，你的方案打折</small></button>'+
  '<button class="opt" data-neg9="insist">🔥 坚持己见，摆数据说服<small>看能力与魄力，赢了威信↑，输了顶牛</small></button>'+
  '<button class="opt" data-neg9="trade">🔄 交换支持，各取所需<small>这次他支持你，下次你支持他</small></button>'+
  '</div>');
 Array.prototype.forEach.call(document.querySelectorAll('[data-neg9]'),function(b){
  b.addEventListener('click',function(){
   var m=b.getAttribute('data-neg9');
   pt.negN++;
   var sum,msg,good=true;
   if(m==='yield'){
    pt.rel=clamp(pt.rel+(pt.person==='strong'?10:7),0,100);pt.trust=clamp(pt.trust+5,0,100);
    S.unity=clamp((S.unity||60)+4,0,100);
    sum=applyDelta({loyal:3,amb:-2,exp:2});
    msg='🤝 你主动让步，搭档'+pt.name+'投桃报李，班子一团和气，事情也推进了';
   }else if(m==='insist'){
    var p=clamp(0.32+S.st.cap/260+S.st.grit/320+(pt.person==='practical'?0.14:(pt.person==='strong'?-0.12:0)),0.08,0.92);
    if(Math.random()<p){
     pt.rel=clamp(pt.rel-2,0,100);pt.trust=clamp(pt.trust+4,0,100);
     S.unity=clamp((S.unity||60)+2,0,100);
     sum=applyDelta({amb:4,exp:4,grit:2});
     msg='🔥 你摆数据讲道理，搭档'+pt.name+'被说服，方案按你的来，威信立住了';
    }else{
     good=false;
     pt.rel=clamp(pt.rel-11,0,100);pt.trust=clamp(pt.trust-7,0,100);
     S.unity=clamp((S.unity||60)-6,0,100);
     sum=applyDelta({amb:-3,health:-2});
     msg='💥 你与搭档'+pt.name+'在会上顶了牛，事情搁置，班子团结受损';
    }
   }else{
    pt.rel=clamp(pt.rel+6,0,100);pt.trust=clamp(pt.trust+3,0,100);
    S.debts=S.debts||[];S.debts.push({name:pt.name,what:'搭档协商时欠下的人情',due:S.turn+ri(6,12)});
    sum=applyDelta({exp:4,amb:2});
    msg='🔄 你与搭档'+pt.name+'达成交换：这次他全力支持你，下次你投桃报李';
   }
   log(msg+(sum?'（'+sum+'）':''),good?'good':'bad');
   hideSheet();afterChange();toast(msg);
  });
 });
});
}
function partnerMonthly(){
var pt=S.v9.partner;
if(!pt){ensurePartner9();return;}
pt.rel=clamp(pt.rel+(S.unity>=65?0.5:-0.5)+ri(-1,1)*0.4,0,100);
if(pt.rel>=68&&Math.random()<0.14){
 pt.supportN++;
 var s1=applyDelta({amb:3,rL:3,exp:2});
 S.unity=clamp((S.unity||60)+3,0,100);
 log('🤝 关键时刻搭档'+pt.name+'公开力挺你，班子心齐气顺。'+(s1?'（'+s1+'）':''),'gold');
}else if(pt.rel<=38&&Math.random()<0.16){
 pt.betrayN++;
 var s2=applyDelta({amb:-4,rL:-3,health:-2});
 S.unity=clamp((S.unity||60)-5,0,100);
 log('🗡️ 搭档'+pt.name+'背着你向上面递了话，你的工作被动了，班子暗流涌动。'+(s2?'（'+s2+'）':''),'bad');
 pushWx('rival','听说你们班子最近不太团结啊？');
}
}

// ---------- 十一、挂机值班 ----------
function offlineCalc(hours){
var h=clamp(hours,0,24);
var exp=Math.min(5,Math.floor(h*0.25));
var net=Math.min(3,Math.floor(h*0.15));
var wx=Math.min(6,Math.floor(h*0.4));
var todos=[];
if(h>=1)todos.push('批阅积压文件 '+Math.min(18,Math.floor(h*1.5))+' 份');
if(h>=4)todos.push('处理群众来信来访登记 '+Math.floor(h/2)+' 件');
if(h>=8)todos.push('参加了 '+Math.floor(h/8)+' 场协调会（秘书代记要点）');
if(h>=16)todos.push('重点项目调度会材料已备好，等你拍板');
return {hours:Math.round(h*10)/10,exp:exp,net:net,wx:wx,todos:todos};
}
function applyOffline9(gapMs){
ensureV9();
var hours=gapMs/3600000;
var g=offlineCalc(hours);
var sum=applyDelta({exp:g.exp,net:g.net});
for(var i=0;i<g.wx;i++)pushWx(pick(['leader','rival','org']),pick(['文件已发到你邮箱，抽空看一下。','明天的会议材料准备好了。','重点工作进展已汇总，请阅。','有个情况需要向你汇报。']));
S.v9.idle.briefs++;
var lines=['你不在的这段时间（约 '+g.hours+' 小时，上限按 24 小时结算），单位照常运转：'];
g.todos.forEach(function(t){lines.push('· '+t);});
lines.push('· 工作群新增消息约 '+g.wx+' 条，记得查看微信');
if(sum)lines.push('· 仕途积累：'+sum);
log('⏰ 离线简报：离开约 '+g.hours+' 小时，单位运转有序'+(sum?'（'+sum+'）':''),'gold');
return lines.join('<br>');
}
function panelIdle9(){
ensureV9();var idle=S.v9.idle;
var canDuty=idle.dutyMonth!==S.turn&&!S.over;
showSheet('<div class="kicker">挂机值班 · 离线收益</div><h2>⏰ 值班与挂机</h2>'+
 '<p>关闭页面期间，单位照常运转：回来会收到「你不在的这段时间」简报，按真实离线时长结算（上限 24 小时），积累经验与人脉、工作群消息排队。已收到离线简报 <b>'+idle.briefs+'</b> 次。</p>'+
 '<div class="opts">'+
 '<button class="opt" data-duty9="duty" '+(canDuty?'':'disabled')+'>🌙 周末主动值班<small>领导赏识↑ 执行力↑，家庭幸福↓，每月一次，不耗行动</small></button>'+
 '<button class="opt" data-duty9="rest" '+(canDuty?'':'disabled')+'>🛋️ 正常休息充电<small>健康↑ 幸福↑，每月一次，不耗行动</small></button>'+
 '<button class="opt" data-duty9="family" '+(canDuty?'':'disabled')+'>👨‍👩‍👧 陪家人过周末<small>配偶感情↑ 幸福↑↑，每月一次，不耗行动</small></button>'+
 '</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-duty9]'),function(b){
 b.addEventListener('click',function(){
  idle.dutyMonth=S.turn;
  var m=b.getAttribute('data-duty9'),sum,msg;
  if(m==='duty'){sum=applyDelta({rL:4,exe:3,happy:-4,rS:-3,health:-2});msg='🌙 周末你主动值班处理突发事项，领导在群里点名表扬';}
  else if(m==='rest'){sum=applyDelta({health:6,happy:4});S.v9.health9.sleep=clamp(S.v9.health9.sleep-14,0,100);msg='🛋️ 你睡了个饱觉，满血复活';}
  else{sum=applyDelta({rS:6,happy:7,child:2});msg='👨‍👩‍👧 陪家人逛公园下馆子，笑声不断';}
  log(msg+(sum?'（'+sum+'）':''),'good');
  hideSheet();afterChange();toast(msg);
 });
});
}

// ---------- v9 月度总线与挂钩 ----------
function v9Monthly(){
if(!S||S.over)return;
ensureV9();
econMonthly();
cityMonthly();
talentMonthly();
fam9Monthly();
health9Monthly();
aidMonthly();
partnerMonthly();
}
function v9RenderExtra(){
if(!S)return;
ensureV9();
var mc=$('modeCard');if(!mc)return;
var lines=[];
if(S.v9.aid.active)lines.push('🏔️ 援派挂职中：'+S.v9.aid.active.name+'，还剩 '+(S.v9.aid.active.until-S.turn)+' 个月'+(S.v9.aid.pending!=null?'（有新情况待处理）':''));
if(S.v9.health9.checkPending)lines.push('🩺 年度体检报告待查看（健康体检面板）');
if(S.v9.fam9.pending&&FAM_NODES[S.v9.fam9.pending])lines.push('👨‍👩‍👧 家庭节点：'+FAM_NODES[S.v9.fam9.pending].t+'（家族面板抉择）');
if(S.v9.partner&&S.v9.partner.rel<=38)lines.push('🗡️ 与搭档'+esc(S.v9.partner.name)+'关系紧张，小心背刺（双人搭档面板）');
if(econPhase()==='筑底'||econPhase()==='下行')lines.push('📈 经济'+econPhase()+'期：房地产景气 '+Math.round(S.v9.econ.estate)+'，风口「'+S.v9.econ.wind+'」（经济周期面板）');
if(!lines.length)return;
if(mc.style.display==='none'){mc.style.display='block';mc.innerHTML='<h2>📌 当前要务</h2>';}
if(!document.getElementById('v9Lines')){
 var div=document.createElement('div');
 div.id='v9Lines';
 div.style.cssText='font-size:13.5px;line-height:2.1';
 div.innerHTML=lines.join('<br>');
 mc.appendChild(div);
}
}
var _ensureV7_9=ensureV7;
ensureV7=function(){_ensureV7_9();ensureV9();};
var _v5Monthly9=v5Monthly;
v5Monthly=function(){_v5Monthly9();v9Monthly();};
var _render9=render;
render=function(){_render9();v9RenderExtra();};
var _panelFamily9=panelFamily;
panelFamily=function(){_panelFamily9();fam9Append();};
var _budgetRevenue9=budgetRevenue;
budgetRevenue=function(){
 var rev=_budgetRevenue9();
 if(S&&S.v9&&S.v9.econ){
  var e=S.v9.econ;
  rev.tax=Math.round(rev.tax*(0.85+e.estate/300)*10)/10;
  rev.land=Math.round(rev.land*(0.5+e.estate/70)/1.28*10)/10;
  rev.total=Math.round((rev.tax+rev.land+rev.transfer+rev.special)*10)/10;
  rev.econPhase=econPhase();
 }
 return rev;
};
var _calcInspection9=calcInspection;
calcInspection=function(){
 var c=_calcInspection9();
 if(S&&S.v9){
  var b=S.v9.speech9?S.v9.speech9.bonus:0;
  if(b){c.factors.push(['述职考核/援派经历加成',b]);c.prob=Math.round(clamp(c.prob+b,3,92)*10)/10;}
  if(S.v9.partner){
   var pb=Math.round((S.v9.partner.rel-50)/12);
   if(pb){c.factors.push(['搭档关系',pb]);c.prob=Math.round(clamp(c.prob+pb,3,92)*10)/10;}
  }
 }
 return c;
};
var _memberStance9=memberStance;
memberStance=function(m,controversy){
 var v=_memberStance9(m,controversy);
 if(S&&S.v9&&S.v9.partner)v+=(S.v9.partner.rel-50)*0.05;
 return v;
};
var _endGame9=endGame;
endGame=function(cause,extra){
 var wasOver=S&&S.over;
 _endGame9(cause,extra);
 if(wasOver||!S)return;
 ensureV9();
 try{
  var sheet=$('sheet');if(!sheet)return;
  var opts=sheet.querySelector('.opts');if(!opts)return;
  var b=document.createElement('button');
  b.className='opt gold';b.textContent='📖 生成个人仕途传记';
  b.addEventListener('click',panelBio9);
  opts.appendChild(b);
 }catch(e){}
};
var _save9=save;
save=function(){
 if(S){ensureV9();S.v9.idle.lastSeen=Date.now();}
 _save9();
};
// 离线结算：页面关闭期间按真实时间结算（上限24小时）
setTimeout(function(){
 try{
  if(!S||S.over||busy)return;
  ensureV9();
  var gap=Date.now()-(S.v9.idle.lastSeen||Date.now());
  if(gap>=30*60*1000){
   var brief=applyOffline9(gap);
   save();render();
   showResult('离线简报','⏰ 你不在的这段时间',brief,'');
  }else{
   S.v9.idle.lastSeen=Date.now();save();
  }
 }catch(e){}
},700);
if(typeof setInterval==='function')setInterval(function(){
 try{if(S&&!S.over){ensureV9();S.v9.idle.lastSeen=Date.now();_save9();}}catch(e){}
},60000);
if(document.addEventListener)document.addEventListener('visibilitychange',function(){
 try{if(document.hidden&&S){ensureV9();S.v9.idle.lastSeen=Date.now();_save9();}}catch(e){}
});



// ===== v9.1 存档自愈与渲染容错（修复残缺存档导致整页空白）=====
function _num(v,def,lo,hi){
 var n=(typeof v==='number')?v:parseFloat(v);
 if(!isFinite(n))return def;
 if(lo!=null)n=Math.max(lo,n);
 if(hi!=null)n=Math.min(hi,n);
 return n;
}
function _str(v,def){return (typeof v==='string'&&v.trim())?v:def;}
function _obj(v){return (v&&typeof v==='object'&&!Array.isArray(v))?v:{};}
function _arr(v){return Array.isArray(v)?v:[];}
function _sanitizeDeep(root){
 var nodes=0;
 function walk(o,anc,depth){
  if(!o||typeof o!=='object'||depth>12||nodes>8000)return;
  if(anc.indexOf(o)>=0)return;
  anc.push(o);
  var keys;try{keys=Object.keys(o);}catch(e){anc.pop();return;}
  for(var i=0;i<keys.length;i++){
   nodes++;if(nodes>8000)break;
   var k=keys[i],v;
   try{v=o[k];}catch(e){try{o[k]=null;}catch(e2){}continue;}
   var tv=typeof v;
   if(tv==='function'||tv==='undefined'||tv==='symbol'||tv==='bigint'){
    try{delete o[k];}catch(e){try{o[k]=null;}catch(e2){}}
   }else if(v&&tv==='object'){
    if(anc.indexOf(v)>=0){try{o[k]=null;}catch(e){}}
    else walk(v,anc,depth+1);
   }
  }
  anc.pop();
 }
 try{walk(root,[],0);}catch(e){}
}
function healState(st){
 if(!st||typeof st!=='object'||Array.isArray(st))return null;
 _sanitizeDeep(st);
 var fixed=[];
 function fix(cond,label){if(cond)fixed.push(label);}
 // 身份与进度
 var name=_str(st.name,'');if(name==='—'||name==='-'||name==='undefined'||name==='null')name='';fix(!name,'姓名');st.name=name||'李青云';
 st.originName=_str(st.originName,'工薪家庭');
 st.entryName=_str(st.entryName,'省考');
 st.talent=_str(st.talent,'bigan');
 st.talentName=_str(st.talentName,'笔杆子');
 st.age=Math.round(_num(st.age,24,18,75));
 st.turn=Math.max(1,Math.round(_num(st.turn,1,1,1200)));
 st.rank=Math.round(_num(st.rank,0,0,RANKS.length-1));
 st.monthsInRank=Math.max(0,Math.round(_num(st.monthsInRank,0,0,600)));
 st.acts=Math.round(_num(st.acts,2,0,2));
 st.unit=_str(st.unit,'江州省江州市青溪区委办公室');
 st.city=_str(st.city,'江州市');
 st.routeName=_str(st.routeName,'党委机关');
 if(!st.route||typeof st.route!=='object'||Array.isArray(st.route)){st.route=(typeof ROUTES!=='undefined'&&ROUTES.organ)?ROUTES.organ:{};fixed.push('路线');}
 // 七维属性+健康
 var stDef={cap:45,exe:42,exp:30,grit:40,clean:80,loyal:55,amb:45,health:85};
 var hadSt=!!(st.st&&typeof st.st==='object');fix(!hadSt,'属性');
 st.st=_obj(st.st);
 for(var k in stDef)st.st[k]=Math.round(_num(st.st[k],stDef[k],0,100)*10)/10;
 // 资金/人脉/家庭
 var hadMoney=isFinite(parseFloat(st.money));fix(!hadMoney,'资金');
 st.money=Math.round(_num(st.money,8,-999,99999)*10)/10;
 st.net=Math.round(_num(st.net,35,0,100));
 st.babi=Math.round(_num(st.babi,0,0,100));
 st.child=Math.round(_num(st.child,10,0,100));
 st.happy=Math.round(_num(st.happy,65,0,100));
 st.degree=Math.max(0,Math.round(_num(st.degree,0,0,20)));
 st.unity=Math.round(_num(st.unity,60,0,100));
 st.coolUntil=Math.max(0,Math.round(_num(st.coolUntil,0,0,9999)));
 st.deferUntil=Math.max(0,Math.round(_num(st.deferUntil,0,0,9999)));
 st.wxBadge=Math.max(0,Math.round(_num(st.wxBadge,0,0,999)));
 st.finance=_str(st.finance,'none');
 st.lifeStyle=Math.round(_num(st.lifeStyle,1,0,5));
 st.house=Math.round(_num(st.house,0,0,5));
 st.gen=Math.max(1,Math.round(_num(st.gen,1,1,99)));
 // 人脉网络6人
 var relDef={rL:50,rO:45,rR:40,rS:70,rM:55,rJ:50};
 var hadRel=!!(st.rel&&typeof st.rel==='object');fix(!hadRel,'人脉网络');
 st.rel=_obj(st.rel);
 for(var r in relDef)st.rel[r]=Math.round(_num(st.rel[r],relDef[r],0,100));
 // 容器字段
 st.flags=_obj(st.flags);st.fatigue=_obj(st.fatigue);st.usedEv=_obj(st.usedEv);
 st.skelLast=_obj(st.skelLast);st.visits=_obj(st.visits);
 st.fp=_arr(st.fp);st.memory=_arr(st.memory);st.history=_arr(st.history);
 st.fpT=_arr(st.fpT);st.evHist=_arr(st.evHist).slice(-60);st.evSeen=_obj(st.evSeen);
 if(!st.evMonth||typeof st.evMonth!=='object'||Array.isArray(st.evMonth))st.evMonth=null;
 st.docs=_arr(st.docs);st.traits=_arr(st.traits);st.chronicle=_arr(st.chronicle);
 var hadLog=Array.isArray(st.log);fix(!hadLog,'工作动态');
 st.log=_arr(st.log).filter(function(l){return l&&typeof l==='object';})
   .map(function(l){return {t:_str(l.t,''),m:_str(l.m,''),c:_str(l.c,'')};});
 if(!st.log.length)st.log=[{t:curYearSafe(st)+'年'+curMonthSafe(st)+'月',m:'📋 档案已校验修复，仕途继续。',c:'gold'}];
 st.history=st.history.filter(function(h){return h&&typeof h==='object';});
 if(st.secretary===undefined)st.secretary=null;
 if(st.secCands===undefined)st.secCands=null;
 if(st.team===undefined)st.team=null;
 if(st.lastPay===undefined)st.lastPay=null;
 if(st.script===undefined)st.script=null;
 if(st.challenge===undefined)st.challenge=null;
 st.mode=_str(st.mode,'standard');
 st.over=!!st.over;
 if(st.cause===undefined)st.cause=null;
 // 派系嵌套
 if(st.faction&&typeof st.faction==='object'){
  st.faction.favor=_obj(st.faction.favor);st.faction.power=_obj(st.faction.power);
  ['sec','gov','local','air'].forEach(function(f){
   st.faction.favor[f]=Math.round(_num(st.faction.favor[f],50,0,100));
   st.faction.power[f]=Math.round(_num(st.faction.power[f],55,0,100));
  });
  if(st.faction.mine===undefined)st.faction.mine=null;
 }
 // 预算嵌套
 if(st.budget&&typeof st.budget==='object'){
  st.budget.alloc=_obj(st.budget.alloc);
  var allocDef={minsheng:30,jijian:25,zhaoshang:15,wewen:10,jiaoyu:12,zhaiwu:8};
  for(var a in allocDef)st.budget.alloc[a]=_num(st.budget.alloc[a],allocDef[a],0,100);
  st.budget.debt=_num(st.budget.debt,35,0,300);
  st.budget.landDep=_num(st.budget.landDep,40,0,100);
 }
 // 微信会话嵌套
 if(st.wxConvs&&typeof st.wxConvs==='object'){
  for(var cv in st.wxConvs){
   var box=_obj(st.wxConvs[cv]);box.msgs=_arr(box.msgs);
   box.unread=Math.max(0,Math.round(_num(box.unread,0,0,999)));
   st.wxConvs[cv]=box;
  }
 }
 // v9.2 全字段类型守卫：错类型一律重置，防 strict 模式对字符串/数组赋属性抛错
 ['faction','budget','wxConvs','v9','opinion','stats6','family6','secretary','script','challenge','lastPay','inspect6','patrol6','rescue','partner'].forEach(function(f){
  if(st[f]!=null&&(typeof st[f]!=='object'||Array.isArray(st[f]))){st[f]=null;fixed.push(f);}
 });
 ['projects','team','secCands','docs','traits','chronicle','fp','memory','history','log'].forEach(function(f){
  if(st[f]!=null&&!Array.isArray(st[f])){st[f]=[];fixed.push(f);}
 });
 if(st.v9){['econ','cities','talent','fam9','health9','speech9','aid','idle','partner'].forEach(function(f){
  if(st.v9[f]!=null&&(typeof st.v9[f]!=='object'||Array.isArray(st.v9[f])))st.v9[f]=null;
 });}
 if(st.faction){st.faction.favor=_obj(st.faction.favor);st.faction.power=_obj(st.faction.power);}
 if(st.budget){st.budget.alloc=_obj(st.budget.alloc);}
 st._healed=fixed;
 return st;
}
function curYearSafe(st){return 2026+Math.floor((Math.max(1,st.turn||1)-1)/12);}
function curMonthSafe(st){return ((Math.max(1,st.turn||1)-1)%12)+1;}
function healDex(){
 if(!DEX||typeof DEX!=='object'||Array.isArray(DEX))DEX={};
 DEX.ach=_obj(DEX.ach);DEX.endings=_obj(DEX.endings);DEX.events=_obj(DEX.events);
 DEX.posts=_arr(DEX.posts);DEX.scriptWins=_arr(DEX.scriptWins);DEX.challengeWins=_arr(DEX.challengeWins);
 DEX.talentPoints=Math.max(0,Math.round(_num(DEX.talentPoints,0,0,999)));
}
function ensureAllSafe(){
 healDex();
 if(!S)return;
 healState(S);
 try{ensureV4();}catch(e){}
 try{if(typeof ensureV5==='function')ensureV5();}catch(e){}
 try{ensureV6();}catch(e){}
 try{ensureV7();}catch(e){}
 try{ensureV9();}catch(e){}
 healState(S);
}
function repairSave(manual){
 if(!S){showStart();return;}
 var before=(S._healed||[]).slice();
 ensureAllSafe();
 var extra=(S._healed||[]).filter(function(x){return before.indexOf(x)<0;});
 save();render();
 var msg='存档校验完成：姓名、属性、人脉、行动与动态均已补齐，可正常游玩。';
 if(extra.length)msg='已修复残缺字段：'+extra.join('、')+'。'+msg;
 if(manual)showResult('存档修复','🛠️ 修复完成',msg,'');
 else toast('🛠️ 存档已自动修复，可继续游玩');
}
var _repairBtn=$('repairBtn');
if(_repairBtn)_repairBtn.addEventListener('click',function(){if(!busy)repairSave(true);});
// 各渲染层独立容错，单层出错不拖垮整页
['v6RenderExtra','v7RenderExtra','v9RenderExtra'].forEach(function(fnName){
 try{
  var orig=eval(fnName);
  if(typeof orig==='function'){
   var wrapped=(function(o){return function(){try{o();}catch(e){}};})(orig);
   if(fnName==='v6RenderExtra')v6RenderExtra=wrapped;
   if(fnName==='v7RenderExtra')v7RenderExtra=wrapped;
   if(fnName==='v9RenderExtra')v9RenderExtra=wrapped;
  }
 }catch(e){}
});
function fallbackState(partial){
 var keep={};
 try{
  if(partial&&typeof partial==='object'&&!Array.isArray(partial)){
   ['name','turn','rank','unit','city','money','age','monthsInRank','acts','originName','entryName','talentName','net','babi','happy','child'].forEach(function(k){
    try{if(partial[k]!=null)keep[k]=partial[k];}catch(e){}
   });
   try{if(partial.st&&typeof partial.st==='object'&&!Array.isArray(partial.st))keep.st=partial.st;}catch(e){}
   try{if(partial.rel&&typeof partial.rel==='object'&&!Array.isArray(partial.rel))keep.rel=partial.rel;}catch(e){}
  }
 }catch(e){}
 var st={name:'李青云',originName:'工薪家庭',entryName:'省考',talent:'bigan',talentName:'笔杆子',
  age:24,turn:1,acts:2,rank:0,monthsInRank:0,
  unit:'江州省江州市青溪区委办公室',city:'江州市',flags:{},
  route:(typeof ROUTES!=='undefined'&&ROUTES.organ)?ROUTES.organ:{},routeName:'党委机关',
  st:{cap:45,exe:42,exp:30,grit:40,clean:80,loyal:55,amb:45,health:85},
  net:35,money:8,babi:0,child:10,happy:65,degree:0,
  finance:'none',lifeStyle:1,house:0,coolUntil:0,deferUntil:0,
  rel:{rL:50,rO:45,rR:40,rS:70,rM:55,rJ:50},
  fatigue:{},usedEv:{},fp:[],skelLast:{},memory:[],log:[],history:[],over:false,cause:null,
  faction:null,secretary:null,secCands:null,team:null,unity:60,visits:{},wxBadge:0,lastPay:null,docs:[],
  mode:'standard',traits:[],script:null,challenge:null,gen:1};
 for(var k in keep){if(k!=='st'&&k!=='rel')st[k]=keep[k];}
 if(keep.st)for(var a in st.st){if(keep.st[a]!=null)st.st[a]=keep.st[a];}
 if(keep.rel)for(var r in st.rel){if(keep.rel[r]!=null)st.rel[r]=keep.rel[r];}
 healState(st);
 st.log=[{t:curYearSafe(st)+'年'+curMonthSafe(st)+'月',m:'🛠️ 存档异常已拦截，已恢复为可玩状态（保留姓名/回合/职务/资金等可读字段）。',c:'gold'}];
 return st;
}
function domLooksPlayable(){
 try{
  var nm=$('pName');var nameOk=nm&&nm.textContent&&String(nm.textContent).trim()&&String(nm.textContent).trim()!=='—';
  var statsHtml=($('stats')&&$('stats').innerHTML)||'';
  var statCount=(statsHtml.match(/class="stat/g)||[]).length;
  var actHtml=($('actions')&&$('actions').innerHTML)||'';
  var actCount=(actHtml.match(/data-act=/g)||[]).length;
  var relHtml=($('rels')&&$('rels').innerHTML)||'';
  var relCount=(relHtml.match(/relcard/g)||[]).length;
  return !!(nameOk&&statCount>=7&&actCount>=8&&relCount>=6);
 }catch(e){return false;}
}
var _renderSafe=render;
var _renderRetrying=false;
render=function(){
 try{_renderSafe();}
 catch(e){
  try{ensureAllSafe();_renderSafe();}
  catch(e2){
   try{
    $('pName').textContent=(S&&S.name)||'李青云';
    $('actions').innerHTML=ACTIONS.map(function(a,i){return '<button class="act" data-act="'+i+'"><div class="t">'+a.i+' '+a.n+'</div><div class="d">'+a.d+'</div></button>';}).join('');
    $('logbox').innerHTML='<div>界面渲染异常已拦截，点页面下方「🛠️ 修复存档」即可恢复。</div>';
   }catch(e3){}
  }
 }
 // 渲染后自检：关键 DOM 不达标则保底状态重渲染一次
 if(S&&!_renderRetrying&&!domLooksPlayable()){
  _renderRetrying=true;
  try{
   S=fallbackState(S);ensureAllSafe();save();_renderSafe();
   toast('🛠️ 档案异常已自动修复，可继续游玩');
  }catch(e){
   try{if(window.__qingyunShowErr)window.__qingyunShowErr(e&&e.message||e);}catch(e2){}
  }
  _renderRetrying=false;
 }
};


// ===== v11: 师徒传承 / 官场拍卖会 / 驻京办 / 跨省交流 / 荣誉称号墙 / 年度人物 =====
function ensureV11(){
if(!S)return null;
if(!S.v11||typeof S.v11!=='object'||Array.isArray(S.v11))S.v11={};
var v=S.v11;
if(!v.mentor||typeof v.mentor!=='object')v.mentor={master:null,masterPending:null,disciples:[],disciplePending:null,heritage:0,teachYear:0,teachLeft:2,graduated:0,incident:null};
if(!Array.isArray(v.mentor.disciples))v.mentor.disciples=[];
if(!v.auction||typeof v.auction!=='object')v.auction={session:null,wins:0,charityTotal:0,collection:[]};
if(!Array.isArray(v.auction.collection))v.auction.collection=[];
if(!v.beijing||typeof v.beijing!=='object')v.beijing={director:45,ministry:30,active:null,wins:0,trips:0};
if(!v.exchange||typeof v.exchange!=='object')v.exchange={active:null,done:0,offer:null,offerYear:0};
if(!v.titles||typeof v.titles!=='object')v.titles={worn:null};
if(!v.annual||typeof v.annual!=='object')v.annual={history:[],lastYear:0,pendingYear:0,wins:0,campaign:null};
if(!Array.isArray(v.annual.history))v.annual.history=[];
if(!v.counters||typeof v.counters!=='object')v.counters={};
try{if(!DEX.titles||typeof DEX.titles!=='object'||Array.isArray(DEX.titles))DEX.titles={};}catch(e){}
return v;
}
function v11Count(k){var v=ensureV11();v.counters[k]=(v.counters[k]||0)+1;return v.counters[k];}
function v11Spend(){if(!S||S.over){toast('仕途已落幕');return false;}return spendAct();}
function v11Bar(label,val,color){
return '<div class="v9dim"><span>'+label+'</span><b>'+Math.round(val)+'</b></div><div class="v9bar"><div class="v9fill" style="width:'+clamp(val,0,100)+'%;background:'+(color||'#a81e24')+'"></div></div>';
}

// ---------- 一、师徒传承 ----------
var MASTER_NPCS=[
{name:'马长青',title:'退休老领导 · 门生故吏遍江州',style:'稳扎稳打',bonus:'exp'},
{name:'江文澜',title:'省委书记 · 书记派领袖',style:'大局意识',bonus:'loyal'},
{name:'沈江河',title:'省长 · 政府口实权派',style:'抓经济有一套',bonus:'cap'},
{name:'周文斌',title:'组织部长 · 识人用人',style:'干部工作门清',bonus:'net'},
{name:'高铁军',title:'纪委干部 · 廉洁守门人',style:'守底线',bonus:'clean'}];
var DISCIPLE_NPCS=[
{name:'陈小舟',title:'新入职选调生',cap:52},{name:'刘一诺',title:'乡镇年轻干部',cap:48},
{name:'王浩然',title:'科室业务新兵',cap:57},{name:'张清扬',title:'驻村工作队员',cap:50},
{name:'李思远',title:'刚考进来的研究生',cap:61}];
function panelMentor11(){
var v=ensureV11();var m=v.mentor;
var html='<div class="kicker">师徒传承</div><h2>🎓 师门谱系</h2>';
html+='<p>传承值 <b>'+Math.round(m.heritage)+'</b> · 已出师弟子 <b>'+m.graduated+'</b> 人 · 本年可传授心得 <b>'+(m.teachYear===curYear()?m.teachLeft:2)+'</b> 次<br>'+
'拜师后每月经验有师父点拨；收徒后徒弟晋升你得声望。师父落马牵连审查，徒弟出事师父担责——师门是一荣俱荣、一损俱损。</p>';
html+='<div class="cityinfo"><b>师门谱系</b><br>师父：'+(m.master?esc(m.master.name)+'（'+esc(m.master.title)+'）':(m.masterPending?'拜师申请待确认：'+esc(m.masterPending.name)+'（下月回复）':'暂无'))+
'<br>本门弟子：'+esc(S.name)+'（你）'+(m.disciples.length?'':'<br>你的徒弟：暂无')+
m.disciples.map(function(d){return '<br>　└ 徒弟 '+esc(d.name)+'（'+esc(d.title)+' · 跟随 '+d.months+' 个月 · 能力 '+Math.round(d.cap)+'）';}).join('')+
(m.disciplePending?'<br>收徒邀请待确认：'+esc(m.disciplePending.name)+'（下月回复）':'')+'</div>';
if(m.incident){
 html+='<div class="card" style="margin-top:10px"><b>⚠️ 师门风波</b><p>'+esc(m.incident.text)+'</p><div class="opts">'+
 '<button class="opt" id="mIncFace">主动担责，配合调查<small>声望受损，但组织看担当</small></button>'+
 '<button class="opt" id="mIncCut">切割关系，撇清责任<small>保住自己，师门寒心</small></button></div></div>';
}
if(!m.master&&!m.masterPending){
 html+='<div class="field"><label>拜师（NPC 老干部）</label></div><div class="opts">'+
 MASTER_NPCS.map(function(x,i){return '<button class="opt" data-master="'+i+'">拜 '+x.name+' 为师<small>'+x.title+' · 风格：'+x.style+'</small></button>';}).join('')+'</div>'+
 '<div class="field"><label>拜账号好友为师（异步确认）</label>'+
 '<input id="mFriendMaster" placeholder="输入好友账号名"></div>'+
 '<div class="opts"><button class="opt" id="mFriendMasterGo">向好友递拜师帖</button></div>';
}
if(m.master){
 html+='<div class="opts"><button class="opt" id="mVisitMaster">登门请教（耗1行动）<small>听师父讲一堂仕途课</small></button>'+
 '<button class="opt" id="mLeaveMaster">出师独立门户<small>结束师徒关系，传承值结算声望</small></button></div>';
}
if(S.rank>=3&&m.disciples.length<3&&!m.disciplePending){
 html+='<div class="field"><label>收徒（NPC 新人）</label></div><div class="opts">'+
 DISCIPLE_NPCS.filter(function(x){return !m.disciples.some(function(d){return d.name===x.name;});}).slice(0,3).map(function(x){
  return '<button class="opt" data-disciple="'+esc(x.name)+'">收 '+x.name+' 为徒<small>'+x.title+' · 能力 '+x.cap+'</small></button>';}).join('')+'</div>'+
 '<div class="field"><label>收账号好友为徒（异步确认）</label>'+
 '<input id="mFriendDisc" placeholder="输入好友账号名"></div>'+
 '<div class="opts"><button class="opt" id="mFriendDiscGo">向好友发收徒帖</button></div>';
}else if(S.rank<3){
 html+='<p style="margin-top:8px">晋升副处级后才有资格收徒带新人。</p>';
}
if(m.disciples.length){
 html+='<div class="opts"><button class="opt primary" id="mTeach">传授词条心得（耗1行动）<small>把你的看家本领教给徒弟，师父涨声望</small></button></div>';
}
html+=panelClose();
showSheet(html);bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-master]'),function(btn){
 btn.addEventListener('click',function(){
  var x=MASTER_NPCS[+btn.getAttribute('data-master')];
  m.masterPending={name:x.name,title:x.title,style:x.style,bonus:x.bonus,account:false,turn:S.turn};
  log('🎓 你向'+x.name+'递了拜师帖，静候回音。');save();render();panelMentor11();
 });});
Array.prototype.forEach.call(document.querySelectorAll('[data-disciple]'),function(btn){
 btn.addEventListener('click',function(){
  var nm=btn.getAttribute('data-disciple');
  var x=DISCIPLE_NPCS.filter(function(d){return d.name===nm;})[0];
  m.disciplePending={name:x.name,title:x.title,cap:x.cap,account:false,turn:S.turn};
  log('🎓 你向'+x.name+'发了收徒帖，静候回音。');save();render();panelMentor11();
 });});
function friendApply(inputId,kind){
 var el=$(inputId);var name=el?el.value.trim():'';
 if(!name){toast('先输入好友账号名');return;}
 fetch('/api/friend/'+encodeURIComponent(name)).then(function(r){return r.json();}).then(function(d){
  if(!d.ok){toast(d.error||'没有找到这个账号');return;}
  if(kind==='master')m.masterPending={name:name,title:'账号好友 · '+(d.card.cardNo||''),style:'同道中人',bonus:'exp',account:true,turn:S.turn};
  else m.disciplePending={name:name,title:'账号好友 · '+(d.card.cardNo||''),cap:55,account:true,turn:S.turn};
  log('🎓 已向好友'+name+(kind==='master'?'递拜师帖':'发收徒帖')+'，异步确认中，下月回复。');
  save();render();panelMentor11();
 }).catch(function(){toast('网络异常，稍后再试');});
}
var fmg=$('mFriendMasterGo');if(fmg)fmg.addEventListener('click',function(){friendApply('mFriendMaster','master');});
var fdg=$('mFriendDiscGo');if(fdg)fdg.addEventListener('click',function(){friendApply('mFriendDisc','disciple');});
var vm=$('mVisitMaster');
if(vm)vm.addEventListener('click',function(){
 if(!v11Spend())return;
 var d={exp:ri(2,4)};d[m.master.bonus]=(d[m.master.bonus]||0)+ri(1,3);
 var sum=applyDelta(d);m.heritage=clamp(m.heritage+2,0,999);
 log('🎓 登门请教师父'+m.master.name+'，一席话胜读十年书。（'+sum+'）','good');
 hideSheet();afterChange();toast('🎓 请教完成：'+sum);
});
var lm=$('mLeaveMaster');
if(lm)lm.addEventListener('click',function(){
 var gain=Math.round(m.heritage/8);
 var sum=applyDelta({net:Math.min(8,2+gain),amb:2});
 log('🎓 出师仪式：你向师父'+m.master.name+'三鞠躬，独立门户。（'+sum+'）','gold');
 history('出师独立门户，师承'+m.master.name);
 m.master=null;save();render();panelMentor11();
});
var tc=$('mTeach');
if(tc)tc.addEventListener('click',function(){
 if(m.teachYear!==curYear()){m.teachYear=curYear();m.teachLeft=2;}
 if(m.teachLeft<=0){toast('今年传授心得次数已用完');return;}
 if(!v11Spend())return;
 m.teachLeft--;
 var trait=(S.traits&&S.traits.length)?pick(S.traits):null;
 m.disciples.forEach(function(d){d.cap=clamp(d.cap+ri(3,6),0,100);});
 m.heritage=clamp(m.heritage+4,0,999);
 var sum=applyDelta({net:2,loyal:1});
 log('🎓 你把'+(trait?'词条心得':'多年经验')+'倾囊相授，徒弟们茅塞顿开。（'+sum+'）','good');
 hideSheet();afterChange();toast('🎓 传授完成');
});
var incF=$('mIncFace'),incC=$('mIncCut');
if(incF)incF.addEventListener('click',function(){
 var sum=applyDelta({net:-2,loyal:3,clean:2});
 log('🎓 师门风波中你主动担责配合调查，组织看在眼里。（'+sum+'）','gold');
 m.incident=null;save();render();panelMentor11();
});
if(incC)incC.addEventListener('click',function(){
 var sum=applyDelta({net:-5,loyal:-3});
 m.heritage=clamp(m.heritage-10,0,999);
 log('🎓 你与师门切割撇清，保住了位置，寒了人心。（'+sum+'）','bad');
 m.incident=null;save();render();panelMentor11();
});
}
function mentorMonthly(){
var v=ensureV11();var m=v.mentor;
if(m.masterPending&&S.turn>m.masterPending.turn){
 if(Math.random()<0.82){
  m.master=m.masterPending;
  var sum=applyDelta({exp:2,net:3});
  log('🎓 '+m.master.name+'收下拜师帖，你正式入门。（'+sum+'）','gold');
  history('拜'+m.master.name+'为师');
 }else log('🎓 '+m.masterPending.name+'婉拒了拜师帖：缘分未到，再历练历练。','bad');
 m.masterPending=null;
}
if(m.disciplePending&&S.turn>m.disciplePending.turn){
 if(Math.random()<0.85){
  var d=m.disciplePending;d.months=0;d.rank=0;
  m.disciples.push(d);
  var sum2=applyDelta({net:2,amb:1});
  log('🎓 '+d.name+'拜入你的门下，你也当师父了。（'+sum2+'）','gold');
 }else log('🎓 '+m.disciplePending.name+'婉拒了收徒帖，已另投名师。','bad');
 m.disciplePending=null;
}
if(m.master){
 S.st.exp=clamp(S.st.exp+1,0,100);
 m.heritage=clamp(m.heritage+1,0,999);
 if(Math.random()<0.05&&!m.incident){
  if(S.babi>=55&&S.st.clean<60){
   m.incident={text:'师父'+m.master.name+'被巡视组约谈，你作为门生被要求说明情况。'};
   log('🎓 师父被约谈，你被牵连要求说明情况（师徒面板处理）。','bad');
  }else{
   log('🎓 师父'+m.master.name+'来电点拨：最近风声紧，守好底线。');
  }
 }
}
m.disciples.slice().forEach(function(d){
 d.months++;d.cap=clamp(d.cap+ri(0,2),0,100);
 if(d.months>=18&&Math.random()<0.3){
  m.disciples=m.disciples.filter(function(x){return x!==d;});
  m.graduated++;m.heritage=clamp(m.heritage+8,0,999);
  var sum3=applyDelta({net:4,amb:2});
  log('🎓 徒弟'+d.name+'晋升出师，师门添光，你也涨了声望。（'+sum3+'）','gold');
  history('徒弟'+d.name+'出师晋升');
 }else if(Math.random()<0.04&&!m.incident){
  m.incident={text:'徒弟'+d.name+'在项目中出了纰漏被问责，组织问你这个师父怎么带的人。'};
  log('🎓 徒弟'+d.name+'出事，你被要求担责说明（师徒面板处理）。','bad');
 }
});
}

// ---------- 二、官场拍卖会 ----------
var AUCTION_TYPES={
 charity:{n:'慈善拍卖',icon:'❤️',lots:[
  {n:'名家书法《江州春晓》',base:3},{n:'扶贫村孩子的手绘长卷',base:1},
  {n:'老干部捐赠的端砚',base:2},{n:'非遗大师亲手绣的屏风',base:4}]},
 vehicle:{n:'公务用车拍卖',icon:'🚗',lots:[
  {n:'退役公务用车（车况良好）',base:6},{n:'吉祥车牌号段竞拍资格',base:2},
  {n:'封存老酒一批（公务接待结余）',base:5},{n:'机关闲置办公楼租赁权',base:20}]},
 land:{n:'土地出让竞拍',icon:'🏗️',lots:[
  {n:'城东新区商住地块',base:300},{n:'开发区工业用地（带指标）',base:180},
  {n:'老城区棚改地块',base:240},{n:'文旅小镇冠名权',base:60}]}
};
var AUCTION_NPCS=[
{name:'江州城投集团',fac:'gov'},{name:'本地房企老板',fac:'local'},
{name:'外地投资商',fac:'air'},{name:'书记派企业家',fac:'sec'},{name:'收藏家协会会长',fac:'local'}];
function panelAuction11(){
var v=ensureV11();var a=v.auction;
if(a.session){drawAuction11();return;}
var html='<div class="kicker">官场拍卖会</div><h2>🔨 拍卖大厅</h2>'+
'<p>个人资金 <b>'+S.money+' 万元</b> · 累计慈善捐赠 <b>'+a.charityTotal+' 万元</b> · 收藏 <b>'+a.collection.length+'</b> 件'+
(a.collection.length?'<br>藏品：'+a.collection.map(function(c){return esc(c);}).join('、'):'')+'</p>'+
'<p>选一场拍卖进场。个人资金竞拍收藏涨声望；动用公款埋把柄；慈善拍卖捐款涨口碑。竞拍对手有派系背景，抢拍可能得罪人。</p><div class="opts">';
for(var k in AUCTION_TYPES){
 var t=AUCTION_TYPES[k];
 html+='<button class="opt" data-auction="'+k+'">'+t.icon+' '+t.n+'<small>拍品：'+t.lots.map(function(l){return l.n;}).join('、')+'</small></button>';
}
html+='</div>'+panelClose();
showSheet(html);bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-auction]'),function(btn){
 btn.addEventListener('click',function(){startAuction11(btn.getAttribute('data-auction'));});
});
}
function startAuction11(type){
var v=ensureV11();var t=AUCTION_TYPES[type];
var lot=pick(t.lots);var npc=pick(AUCTION_NPCS);
var step=Math.max(0.5,Math.round(lot.base*0.12*10)/10);
v.auction.session={type:type,lot:lot.n,price:lot.base,step:step,round:0,leader:'none',
 npc:npc.name,fac:npc.fac,npcMax:Math.round(lot.base*(1.3+Math.random()*1.1)*10)/10,
 pay:'personal',hammer:3,log:['拍卖师：'+lot.n+'，起拍价 '+lot.base+' 万元！']};
save();drawAuction11();
}
function drawAuction11(){
var v=ensureV11();var s=v.auction.session;
if(!s){panelAuction11();return;}
var t=AUCTION_TYPES[s.type];
var facName=(typeof FACTIONS!=='undefined'&&FACTIONS[s.fac])?FACTIONS[s.fac].n:s.fac;
var html='<div class="kicker">'+t.icon+' '+t.n+'</div><h2>🔨 '+esc(s.lot)+'</h2>'+
'<p>当前价 <b style="font-size:22px;color:#a81e24">'+s.price+' 万元</b> · 第 '+s.round+' 轮竞价<br>'+
'领先者：<b>'+(s.leader==='you'?'你':(s.leader==='npc'?esc(s.npc):'暂无出价'))+'</b> · 对手 '+esc(s.npc)+'（'+facName+'背景）<br>'+
'你的个人资金 '+S.money+' 万元 · 付款方式：<b>'+(s.pay==='personal'?'个人资金':'公款（埋把柄！）')+'</b></p>'+
'<div class="cityinfo">'+s.log.slice(-5).map(function(x){return esc(x);}).join('<br>')+'</div>'+
'<p style="margin-top:8px">'+(s.leader==='you'?('🔨 落槌倒计时：'+s.hammer+'（放弃加价则成交）'):'轮到你出价，或放弃离场。')+'</p>'+
'<div class="opts">'+
'<button class="opt primary" id="aucBid">举牌加价 +'+s.step+' 万（出到 '+Math.round((s.price+s.step)*10)/10+' 万）</button>'+
'<button class="opt" id="aucPay">切换付款方式：'+(s.pay==='personal'?'改用公款（危险）':'改回个人资金')+'</button>'+
'<button class="opt" id="aucQuit" style="text-align:center">'+(s.leader==='you'?'不再加价，等待落槌':'放弃竞拍，离场')+'</button></div>';
showSheet(html);
$('aucBid').addEventListener('click',function(){bidAuction11();});
$('aucPay').addEventListener('click',function(){
 s.pay=s.pay==='personal'?'public':'personal';
 if(s.pay==='public')toast('⚠️ 公款竞拍埋把柄，廉洁同步受损');
 save();drawAuction11();
});
$('aucQuit').addEventListener('click',function(){
 if(s.leader==='you'){finishAuction11(true);}
 else{
  log('🔨 你在'+t.n+'放弃竞拍，'+s.lot+'被'+s.npc+'以 '+s.price+' 万元拍走。');
  v.auction.session=null;save();hideSheet();render();toast('已离场');
 }
});
}
function bidAuction11(){
var v=ensureV11();var s=v.auction.session;
s.price=Math.round((s.price+s.step)*10)/10;s.round++;s.leader='you';s.hammer=3;
s.log.push('你举牌：'+s.price+' 万元！');
var npcWilling=s.price<s.npcMax&&Math.random()<0.82;
if(npcWilling){
 s.price=Math.round((s.price+s.step)*10)/10;s.round++;s.leader='npc';
 s.log.push(s.npc+'跟价：'+s.price+' 万元！');
}else{
 s.log.push(s.npc+'摇头放下号牌……');
 finishAuction11(true);return;
}
save();drawAuction11();
}
function finishAuction11(won){
var v=ensureV11();var s=v.auction.session;var t=AUCTION_TYPES[s.type];
v.auction.session=null;
if(!won){save();hideSheet();render();return;}
var price=s.price;var sum='';
if(s.pay==='public'){
 var babiGain=s.type==='land'?14:8;
 sum=applyDelta({babi:babiGain,net:3,amb:2});
 log('🔨 你动用公款以 '+price+' 万元拍下'+s.lot+'，账目留下了痕迹。（'+sum+'）','bad');
 history('公款竞拍'+s.lot);
}else{
 if(S.money<price){
  sum=applyDelta({money:-price,net:-3});
  log('🔨 你以 '+price+' 万元拍下'+s.lot+'，资金透支借了外债。（'+sum+'）','bad');
 }else{
  sum=applyDelta({money:-price});
 }
 if(s.type==='charity'){
  v.auction.charityTotal=Math.round((v.auction.charityTotal+price)*10)/10;
  var s2=applyDelta({loyal:3,net:3,clean:2});
  sum=(sum?sum+' · ':'')+s2;
  try{if(S.opinion)S.opinion.public=clamp(S.opinion.public+4,0,100);}catch(e){}
  log('❤️ 慈善拍卖：你捐赠 '+price+' 万元拍下'+s.lot+'，口碑大涨。（'+sum+'）','gold');
 }else{
  v.auction.collection.push(s.lot);
  var s3=applyDelta({net:3,amb:2});
  sum=(sum?sum+' · ':'')+s3;
  log('🔨 落槌成交！你以 '+price+' 万元拍下'+s.lot+'，收藏添新，声望上涨。（'+sum+'）','gold');
 }
}
v.auction.wins++;v11Count('auctionWin');
if(Math.random()<0.5&&S.faction&&S.faction.favor[s.fac]!=null){
 S.faction.favor[s.fac]=clamp(S.faction.favor[s.fac]-4,0,100);
 log('♟️ 抢拍得罪了'+s.npc+'背后的'+FACTIONS[s.fac].n+'，该派系好感 -4。','bad');
}
save();render();
showResult(t.n,'🔨 落槌成交','你以 <b>'+price+' 万元</b>拍下「'+esc(s.lot)+'」。'+(s.pay==='public'?'<br>⚠️ 公款竞拍，纪委的账本上多了一笔。':''),sum);
checkTitles11();
}

// ---------- 三、驻京办跑项目专线 ----------
var BEIJING_STAGES=['准备材料','拜访部委司局','饭局联络感情','等待批复','资金下达'];
var BEIJING_PROJECTS=['高标准农田建设专项资金','县域医疗补短板项目','老旧小区改造补助','新能源产业扶持资金','乡村振兴示范带批文','水利枢纽除险加固资金'];
function panelBeijing11(){
var v=ensureV11();var b=v.beijing;
var html='<div class="kicker">驻京办跑项目专线</div><h2>🏛️ 进京跑项目</h2>'+
'<svg viewBox="0 0 340 120" style="width:100%;border-radius:12px;background:linear-gradient(180deg,#dbe9f5,#f3ead2)">'+
'<rect x="18" y="34" width="74" height="62" rx="4" fill="#a81e24"/><text x="55" y="62" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold">驻京办</text>'+
'<rect x="132" y="16" width="84" height="80" rx="4" fill="#1d3a5f"/><text x="174" y="52" text-anchor="middle" fill="#f5d98b" font-size="12" font-weight="bold">部委大楼</text>'+
'<rect x="252" y="42" width="70" height="54" rx="4" fill="#b97a10"/><text x="287" y="68" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold">联络饭店</text>'+
'<path d="M92 66 L132 56 M216 60 L252 66" stroke="#6B7686" stroke-width="3" stroke-dasharray="6 5"/>'+
'<circle cx="'+(b.active?(55+b.active.stage*58):55)+'" cy="104" r="7" fill="#a81e24"/><text x="170" y="114" text-anchor="middle" font-size="10" fill="#5c5340">跑项目路线：驻京办 → 部委司局 → 联络饭店</text></svg>'+
v11Bar('驻京办主任关系',b.director,'#b97a10')+v11Bar('部委人脉值',b.ministry,'#1d6fb8')+
'<p>已跑成项目 <b>'+b.wins+'</b> 个 · 进京 <b>'+b.trips+'</b> 趟 · 本月行动剩 '+S.acts+' 次</p>';
if(b.active){
 var a=b.active;
 html+='<div class="cityinfo"><b>正在跑：'+esc(a.proj)+'</b><br>进度：'+BEIJING_STAGES.map(function(x,i){
  return (i<a.stage?'✅':(i===a.stage?'🔄':'⬜'))+' '+x;}).join(' → ')+
 '<br>批复把握约 <b>'+beijingChance11()+'%</b>（主任关系+部委人脉+能力）</div>'+
 '<div class="opts"><button class="opt primary" id="bjAdvance">推进：'+BEIJING_STAGES[a.stage]+'（耗1行动）</button>'+
 (a.stage===2?'<button class="opt" id="bjGift">饭局上备一份厚礼<small>把握大涨，把柄埋雷</small></button>':'')+
 '<button class="opt" id="bjAbort" style="text-align:center">打道回府，放弃这个项目</button></div>';
}else{
 html+='<p>选一个项目进京跑。跑成专项资金/批文涨政绩；跑部送礼埋把柄，与廉洁联动判定。</p><div class="opts">'+
 BEIJING_PROJECTS.map(function(p,i){return '<button class="opt" data-bj="'+i+'">跑「'+p+'」<small>全流程 5 步，每步耗 1 行动</small></button>';}).join('')+'</div>';
}
html+=panelClose();
showSheet(html);bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-bj]'),function(btn){
 btn.addEventListener('click',function(){
  b.active={proj:BEIJING_PROJECTS[+btn.getAttribute('data-bj')],stage:0,gift:false};
  b.trips++;log('🏛️ 你带队进京，跑「'+b.active.proj+'」。');
  save();render();panelBeijing11();
 });});
var adv=$('bjAdvance');
if(adv)adv.addEventListener('click',function(){advanceBeijing11(false);});
var gift=$('bjGift');
if(gift)gift.addEventListener('click',function(){advanceBeijing11(true);});
var ab=$('bjAbort');
if(ab)ab.addEventListener('click',function(){
 log('🏛️ 你放弃了「'+b.active.proj+'」，打道回府。','bad');
 b.active=null;save();render();panelBeijing11();
});
}
function beijingChance11(){
var b=ensureV11().beijing;
return Math.round(clamp(18+b.director*0.35+b.ministry*0.4+S.st.cap*0.25+(b.active&&b.active.gift?16:0),5,94));
}
function advanceBeijing11(gift){
var v=ensureV11();var b=v.beijing;var a=b.active;
if(!a)return;
if(!v11Spend())return;
if(gift){
 a.gift=true;
 var gs=applyDelta({babi:7,money:-2});
 log('🏛️ 饭局上厚礼送出，对方笑纳，批复把握大涨。（'+gs+'）','bad');
}
var stage=a.stage;
if(stage<3){
 a.stage++;
 b.director=clamp(b.director+ri(1,4),0,100);
 b.ministry=clamp(b.ministry+ri(1,3),0,100);
 var sum=applyDelta({exp:2,health:-1});
 log('🏛️ 跑项目推进到「'+BEIJING_STAGES[a.stage]+'」。（'+sum+'）');
 save();render();panelBeijing11();return;
}
if(stage===3){
 var ok=Math.random()*100<beijingChance11();
 if(ok){
  a.stage=4;
  log('🏛️ 部委批复下来了！就等资金下达。','gold');
  save();render();panelBeijing11();
 }else{
  b.active=null;
  var sum2=applyDelta({exp:3,amb:-2});
  log('🏛️ 「'+a.proj+'」批复没跑下来，材料被退回补充。（'+sum2+'）','bad');
  save();render();
  showResult('驻京办','📋 批复未果','跑了几趟，部委以「指标已满」为由退回材料。主任关系和部委人脉都攒下了，下次再战。',sum2);
 }
 return;
}
b.active=null;b.wins++;v11Count('beijingWin');
b.ministry=clamp(b.ministry+5,0,100);
var fund=ri(800,3000);
var sum3=applyDelta({exp:6,net:5,amb:3,loyal:2});
log('🏛️🎉 「'+a.proj+'」资金 '+fund+' 万元下达！政绩添上浓墨重彩一笔。（'+sum3+'）','gold');
history('跑成进京项目：'+a.proj);
save();render();
showResult('驻京办','🎉 资金下达','「'+esc(a.proj)+'」专项资金 <b>'+fund+' 万元</b>下达，地方财政松了一口气，你的政绩簿上又添一笔。',sum3);
checkTitles11();
}

// ---------- 四、跨省交流任职 ----------
var EXCHANGE_PROVS=[
{name:'澜江省',desc:'水网密布的鱼米之乡，民营经济活跃，干部作风务实',food:'口味清淡，爱吃河鲜',dialect:'吴侬软语，听着像唱歌'},
{name:'云岭省',desc:'高原山地省份，文旅资源富集，民族团结是头等大事',food:'无辣不欢，菌子火锅',dialect:'方言里带山歌腔'},
{name:'海岱省',desc:'沿海经济大省，营商环境卷出新高度',food:'海鲜配大葱，豪爽',dialect:'倒装句听得人一愣一愣'}];
function panelExchange11(){
var v=ensureV11();var ex=v.exchange;
var html='<div class="kicker">跨省交流任职</div><h2>🧳 交流干部</h2>'+
'<p>已完成交流 <b>'+ex.done+'</b> 次。交流政绩好，回来提拔加成；异地孤军奋战，派系支持弱、风险事件多。</p>';
if(ex.active){
 var a=ex.active;
 html+='<div class="cityinfo"><b>正在'+esc(a.prov)+'交流任职</b><br>'+esc(a.desc)+'<br>'+
 '任期还剩 <b>'+Math.max(0,a.until-S.turn)+'</b> 个月 · 交流政绩分 <b>'+Math.round(a.score)+'</b><br>'+
 '饮食适应：'+esc(a.food)+' · 方言：'+esc(a.dialect)+'</div>'+
 v11Bar('异地班子磨合',a.fit,'#2e8b6e')+
 '<div class="opts"><button class="opt" id="exWork">扎根调研，打开局面（耗1行动）<small>涨交流政绩与磨合度</small></button>'+
 '<button class="opt" id="exSocial">请班子成员吃饭联络（耗1行动）<small>磨合度大涨，伤健康</small></button></div>';
}else{
 html+='<p>组织有意派你跨省交流，你也可以主动申请。选省份与任期：</p><div class="opts">'+
 EXCHANGE_PROVS.map(function(p,i){
  return '<button class="opt" data-exprov="'+i+'">去'+p.name+'交流<small>'+p.desc+'</small></button>';}).join('')+'</div>'+
 '<div class="field"><label>任期</label><div class="chips" id="exYears">'+
 '<button class="chip sel" data-exy="12">1年</button><button class="chip" data-exy="24">2年</button><button class="chip" data-exy="36">3年</button></div></div>';
}
html+=panelClose();
showSheet(html);bindClose();
var years=12;
Array.prototype.forEach.call(document.querySelectorAll('[data-exy]'),function(btn){
 btn.addEventListener('click',function(){
  years=+btn.getAttribute('data-exy');
  Array.prototype.forEach.call(document.querySelectorAll('[data-exy]'),function(x){x.classList.remove('sel');});
  btn.classList.add('sel');
 });});
Array.prototype.forEach.call(document.querySelectorAll('[data-exprov]'),function(btn){
 btn.addEventListener('click',function(){
  var p=EXCHANGE_PROVS[+btn.getAttribute('data-exprov')];
  ex.active={prov:p.name,desc:p.desc,food:p.food,dialect:p.dialect,until:S.turn+years,
   score:30,fit:ri(35,55),origUnit:S.unit,origCity:S.city};
  S.unit=p.name+'交流任职（'+RANKS[S.rank]+'）';
  var sum=applyDelta({amb:3,loyal:2,happy:-3});
  log('🧳 你赴'+p.name+'交流任职，任期 '+(years/12)+' 年。异地为官，孤军奋战。（'+sum+'）','gold');
  history('赴'+p.name+'交流任职');
  save();render();panelExchange11();
 });});
var ew=$('exWork');
if(ew)ew.addEventListener('click',function(){
 if(!v11Spend())return;
 var a=ex.active;a.score=clamp(a.score+ri(4,8),0,100);a.fit=clamp(a.fit+ri(2,5),0,100);
 var sum=applyDelta({exp:3,cap:1,health:-1});
 log('🧳 你在'+a.prov+'下乡调研跑遍乡镇，局面打开了。（'+sum+'）','good');
 hideSheet();afterChange();
});
var es=$('exSocial');
if(es)es.addEventListener('click',function(){
 if(!v11Spend())return;
 var a=ex.active;a.fit=clamp(a.fit+ri(5,9),0,100);
 var sum=applyDelta({net:3,health:-3,money:-0.8});
 log('🧳 一顿饭吃下来，异地班子跟你熟络了。（'+sum+'）');
 hideSheet();afterChange();
});
}
function exchangeMonthly(){
var v=ensureV11();var ex=v.exchange;var a=ex.active;
if(!a)return;
a.score=clamp(a.score+(S.st.cap-50)*0.04+ri(-2,3),0,100);
a.fit=clamp(a.fit+ri(-1,3),0,100);
if(Math.random()<0.16){
 log('🧳 交流日常：'+pick([
  '方言闹了个笑话，会议室笑成一片，距离感反而没了。',
  '食堂的菜辣得你直冒汗，同事笑称你「入乡随俗」了。',
  '本地干部对你的新思路有保留，你决定先试点再推广。',
  '家里来电话，孩子问你什么时候回来，你沉默了几秒。',
  '你引进的江州经验在当地落地，班子成员开始服气。']));
}
if(Math.random()<0.05){
 var sum=applyDelta({net:-3,amb:-2});
 log('🧳 异地孤军奋战：一项人事安排没人替你说话，吃了个暗亏。（'+sum+'）','bad');
}
if(S.turn>=a.until){
 ex.active=null;ex.done++;v11Count('exchangeDone');
 var grade=a.score>=70?'优秀':(a.score>=50?'称职':'基本称职');
 var bonus=a.score>=70?6:(a.score>=50?3:0);
 try{ensureV9();S.v9.speech9.bonus=clamp((S.v9.speech9.bonus||0)+bonus,-10,15);}catch(e){}
 S.unit=a.origUnit;S.city=a.origCity;
 var sum2=applyDelta({exp:5,loyal:3,net:3});
 log('🧳 交流期满考核「'+grade+'」，你回到江州，组织考察加成 +'+bonus+'%。（'+sum2+'）','gold');
 history('跨省交流期满回江州，考核'+grade);
 save();
 if(!busy){
  showSheet('<div class="kicker">交流期满</div><h2>🧳 考核结果：'+grade+'</h2>'+
  '<p>你在'+esc(a.prov)+'的交流任职结束，政绩分 '+Math.round(a.score)+'。组织决定：</p>'+
  '<div class="opts"><button class="opt primary" id="exBack">回原省任职（考察加成 +'+bonus+'%）</button>'+
  '<button class="opt" id="exStay">申请留任'+esc(a.prov)+'<small>再交流 2 年，政绩继续累积</small></button>'+
  '<button class="opt" id="exAgain">再去另一个省交流<small>打开交流面板重新选择</small></button></div>');
  $('exBack').addEventListener('click',function(){hideSheet();render();});
  $('exStay').addEventListener('click',function(){
   a.until=S.turn+24;a.score=clamp(a.score-10,0,100);ex.active=a;
   S.unit=a.prov+'交流任职（'+RANKS[S.rank]+'）';
   log('🧳 你申请留任'+a.prov+'，组织批准再交流 2 年。');
   save();hideSheet();render();
  });
  $('exAgain').addEventListener('click',function(){panelExchange11();});
 }
 checkTitles11();
}
}

// ---------- 五、荣誉称号墙 ----------
var TITLES11=[
{id:'reform',i:'🚀',n:'改革先锋',d:'能力≥80 且建成2个项目',bonus:'cap',cond:function(){return S.st.cap>=80&&S.projDone&&S.projDone.length>=2;}},
{id:'cleanmodel',i:'🪷',n:'清廉模范',d:'廉洁≥92',bonus:'clean',cond:function(){return S.st.clean>=92;}},
{id:'invest',i:'🏭',n:'招商能手',d:'经验≥75 且人脉≥70',bonus:'net',cond:function(){return S.st.exp>=75&&S.net>=70;}},
{id:'petition',i:'📣',n:'信访标兵',d:'忠诚≥85 且网民口碑≥70',bonus:'loyal',cond:function(){return S.st.loyal>=85&&S.opinion&&S.opinion.public>=70;}},
{id:'poverty',i:'🌾',n:'扶贫功臣',d:'建成民生工程',bonus:'loyal',cond:function(){return !!(S.projDone&&S.projDone.some(function(p){return p.kind==='life';}));}},
{id:'culture',i:'🎨',n:'文艺干部',d:'能力≥70 且家庭幸福≥80',bonus:'happy',cond:function(){return S.st.cap>=70&&S.happy>=80;}},
{id:'sport',i:'🏃',n:'体育健将',d:'健康≥92',bonus:'health',cond:function(){return S.st.health>=92;}},
{id:'learner',i:'📚',n:'终身学习者',d:'取得3个学位',bonus:'cap',cond:function(){return (S.degree||0)>=3;}},
{id:'mentor',i:'🎓',n:'桃李满天下',d:'带出1名出师弟子',bonus:'net',cond:function(){return ensureV11().mentor.graduated>=1;}},
{id:'disciple',i:'🙏',n:'名师高徒',d:'拜师入门',bonus:'exp',cond:function(){return !!ensureV11().mentor.master;}},
{id:'charity',i:'❤️',n:'慈善之星',d:'慈善捐赠累计≥10万',bonus:'loyal',cond:function(){return ensureV11().auction.charityTotal>=10;}},
{id:'collector',i:'🏺',n:'收藏大家',d:'拍卖收藏≥3件',bonus:'amb',cond:function(){return ensureV11().auction.collection.length>=3;}},
{id:'beijing',i:'🏛️',n:'跑部能手',d:'跑成1个进京项目',bonus:'exp',cond:function(){return ensureV11().beijing.wins>=1;}},
{id:'beijing3',i:'🏛️',n:'部委常客',d:'跑成3个进京项目',bonus:'net',cond:function(){return ensureV11().beijing.wins>=3;}},
{id:'exchange',i:'🧳',n:'交流干部',d:'完成1次跨省交流',bonus:'cap',cond:function(){return ensureV11().exchange.done>=1;}},
{id:'annual',i:'🏆',n:'年度人物',d:'当选年度人物',bonus:'amb',cond:function(){return ensureV11().annual.wins>=1;}},
{id:'unity',i:'👥',n:'班子领头雁',d:'班子团结度≥85',bonus:'exe',cond:function(){return S.unity>=85;}},
{id:'faction',i:'♟️',n:'派系中坚',d:'本派系好感≥80',bonus:'net',cond:function(){return !!(S.faction&&S.faction.mine&&S.faction.favor[S.faction.mine]>=80);}},
{id:'rich',i:'💰',n:'理财高手',d:'个人资金≥150万',bonus:'money',cond:function(){return S.money>=150;}},
{id:'family',i:'🏠',n:'模范家庭',d:'家庭幸福≥90',bonus:'happy',cond:function(){return S.happy>=90;}},
{id:'child',i:'🎓',n:'教子有方',d:'子女成才≥85',bonus:'child',cond:function(){return S.child>=85;}},
{id:'grit',i:'🔥',n:'攻坚克难',d:'魄力≥85',bonus:'grit',cond:function(){return S.st.grit>=85;}},
{id:'loyal',i:'🚩',n:'忠诚卫士',d:'忠诚≥92',bonus:'loyal',cond:function(){return S.st.loyal>=92;}},
{id:'veteran',i:'🌲',n:'仕途常青树',d:'仕途满20年',bonus:'health',cond:function(){return S.turn>=240;}},
{id:'top',i:'👑',n:'封疆大吏',d:'晋升省长',bonus:'amb',cond:function(){return S.rank>=10;}},
{id:'public',i:'🌟',n:'群众贴心人',d:'网民口碑≥85',bonus:'loyal',cond:function(){return !!(S.opinion&&S.opinion.public>=85);}}
];
function titleById11(id){for(var i=0;i<TITLES11.length;i++)if(TITLES11[i].id===id)return TITLES11[i];return null;}
function checkTitles11(){
if(!S)return;
var v=ensureV11();
TITLES11.forEach(function(t){
 try{
  if(!DEX.titles[t.id]&&t.cond()){
   DEX.titles[t.id]=curYear()+'年'+curMonth()+'月';saveDex();
   log('🏅 荣誉称号解锁：「'+t.n+'」——'+t.d+'（称号墙可佩戴）','gold');
   toast('🏅 称号解锁：'+t.n);
  }
 }catch(e){}
});
}
function panelTitles11(){
var v=ensureV11();checkTitles11();
var got=Object.keys(DEX.titles).length;
var worn=v.titles.worn?titleById11(v.titles.worn):null;
var grid=TITLES11.map(function(t){
 var on=!!DEX.titles[t.id];var wearing=v.titles.worn===t.id;
 return '<div class="achcard'+(on?' on':'')+'"><div style="font-size:26px">'+(on?t.i:'🔒')+'</div>'+
 '<b>'+t.n+'</b>'+(wearing?' <span class="tag hot">佩戴中</span>':'')+
 '<div class="achdesc">'+t.d+'</div>'+
 (on?'<div class="achdate">'+DEX.titles[t.id]+' 获评</div>'+
 '<button class="chip" data-wear="'+t.id+'" style="margin-top:6px;padding:4px 14px;font-size:12px">'+(wearing?'摘下':'佩戴')+'</button>':'')+'</div>';
}).join('');
showSheet('<div class="kicker">荣誉称号墙</div><h2>🏅 荣誉墙 '+got+' / '+TITLES11.length+'</h2>'+
'<p>称号按真实历程解锁，跨存档保留。佩戴一个称号显示在档案与好友名片，组织考察 +1%，每月对应属性微涨。'+
(worn?'<br>当前佩戴：<b>'+worn.i+' '+worn.n+'</b>':'<br>当前未佩戴称号')+'</p>'+
'<div class="achgrid">'+grid+'</div>'+panelClose());
bindClose();
Array.prototype.forEach.call(document.querySelectorAll('[data-wear]'),function(btn){
 btn.addEventListener('click',function(){
  var id=btn.getAttribute('data-wear');
  v.titles.worn=(v.titles.worn===id)?null:id;
  log('🏅 '+(v.titles.worn?('佩戴称号「'+titleById11(id).n+'」'):'摘下称号')+'。');
  save();render();panelTitles11();
 });
});
}

// ---------- 六、年度人物评选 ----------
function annualCandidates11(){
var cands=[{name:S.name,tag:'你 · '+RANKS[S.rank],me:true,
 score:Math.round(avgAttr()*0.9+S.st.loyal*0.3+(S.opinion?S.opinion.public*0.25:12)+ri(0,14))}];
ensureV7();
(S.rivals||[]).slice(0,3).forEach(function(r){
 cands.push({name:r.name,tag:r.tag,score:Math.round(38+r.score/90+ri(0,18))});
});
if(S.team&&S.team.length){
 var tm=S.team[0];
 cands.push({name:tm.name,tag:tm.role,score:Math.round(40+tm.cap*0.45+ri(0,14))});
}else{
 cands.push({name:'赵国梁',tag:'直属领导',score:ri(62,86)});
}
return cands;
}
function panelAnnual11(){
var v=ensureV11();var an=v.annual;
var year=curYear();
var due=curMonth()===12&&an.lastYear<year;
var html='<div class="kicker">年度人物评选</div><h2>🏆 江州年度人物</h2>'+
'<p>每年12月评选：群众票40% + 专家票35% + 领导票25%。提名事迹取真实年度政绩。已当选 <b>'+an.wins+'</b> 次。</p>';
if(due||an.pendingYear===year){
 var cands=annualCandidates11();
 var deed=(S.history.filter(function(h){return h.y===year;}).slice(-1)[0]||{}).m||'扎实推进本职工作';
 html+='<div class="cityinfo"><b>'+year+'年度候选人</b><br>'+
 cands.map(function(c){return (c.me?'⭐ ':'· ')+esc(c.name)+'（'+esc(c.tag)+'）'+(c.me?'<br>提名事迹：'+esc(deed):'');}).join('<br>')+'</div>'+
 '<div class="opts"><button class="opt" id="anLow">低调参选<small>靠口碑自然发酵</small></button>'+
 '<button class="opt" id="anHype">造势拉票<small>票数大涨，有舆情风险</small></button></div>';
}else{
 html+='<p>今年的评选在12月举行'+(an.lastYear===year?'（今年已评选完毕）':'')+'。先把政绩干出来，年底见分晓。</p>';
}
if(an.history.length){
 html+='<div class="field"><label>历届年度人物</label><p style="font-size:13.5px;line-height:1.9">'+
 an.history.slice().reverse().map(function(h){
  return h.year+'年：<b>'+esc(h.winner)+'</b>'+(h.me?'（你）':'')+' · 得票 '+h.votes;
 }).join('<br>')+'</p></div>';
}
html+=panelClose();
showSheet(html);bindClose();
var low=$('anLow'),hype=$('anHype');
if(low)low.addEventListener('click',function(){runAnnual11(false);});
if(hype)hype.addEventListener('click',function(){runAnnual11(true);});
}
function runAnnual11(hype){
var v=ensureV11();var an=v.annual;var year=curYear();
an.lastYear=year;an.pendingYear=0;
var cands=annualCandidates11();
cands.forEach(function(c){
 c.mass=Math.round(c.score*(0.8+Math.random()*0.45));
 c.expert=Math.round(c.score*(0.85+Math.random()*0.35));
 c.leader=Math.round(c.score*(0.8+Math.random()*0.45)+(c.me&&S.rel?S.rel.rL*0.12:0));
 if(c.me&&hype){c.mass=Math.round(c.mass*1.35);}
 c.votes=Math.round(c.mass*0.4+c.expert*0.35+c.leader*0.25);
});
cands.sort(function(a,b){return b.votes-a.votes;});
var win=cands[0];
an.history.push({year:year,winner:win.name,me:!!win.me,votes:win.votes});
var board=cands.map(function(c,i){
 return (i+1)+'. '+esc(c.name)+(c.me?'（你）':'')+' · 群众票 '+c.mass+' / 专家票 '+c.expert+' / 领导票 '+c.leader+' → <b>'+c.votes+'</b>';
}).join('<br>');
var sum='';
if(win.me){
 an.wins++;v11Count('annualWin');
 sum=applyDelta({amb:5,net:6,loyal:3,rL:4});
 log('🏆 你当选'+year+'年度江州年度人物！（'+sum+'）','gold');
 history('当选'+year+'年度人物');
}else{
 sum=applyDelta({amb:1,net:2});
 log('🏆 '+year+'年度人物揭晓：'+win.name+'当选，你获得提名奖。（'+sum+'）');
}
if(hype&&Math.random()<0.4){
 try{if(S.opinion)S.opinion.heat=clamp(S.opinion.heat+16,0,100);}catch(e){}
 log('📣 造势拉票被网友质疑刷票，舆情升温。','bad');
}
save();render();
showSheet('<div class="kicker">年度人物评选</div><h2>'+(win.me?'🏆 当选年度人物！':'🏆 年度人物揭晓')+'</h2>'+
'<p>'+board+'</p>'+(sum?'<div class="delta">'+esc(sum)+'</div>':'')+
'<div class="opts"><button class="opt primary" id="anOk">知道了</button></div>');
$('anOk').addEventListener('click',function(){
 hideSheet();
 if(win.me)showNews(esc(S.name)+'当选'+year+'年度江州年度人物','江州新闻 · 年度人物',
  '在今日揭晓的年度人物评选中，'+esc(S.name)+'以群众票、专家票、领导票综合第一当选。');
});
checkTitles11();
}
function annualMonthly(){
var v=ensureV11();var an=v.annual;
if(curMonth()===12&&an.lastYear<curYear()&&an.pendingYear!==curYear()){
 an.pendingYear=curYear();
 log('🏆 年度人物评选开始提名（年度人物面板参选）。','gold');
}
}

// ---------- v11 月度总线与挂钩 ----------
function v11Monthly(){
if(!S||S.over)return;
ensureV11();
mentorMonthly();
exchangeMonthly();
annualMonthly();
var v=ensureV11();
if(v.titles.worn){
 var t=titleById11(v.titles.worn);
 if(t&&t.bonus&&S.st[t.bonus]!=null&&Math.random()<0.5)S.st[t.bonus]=clamp(S.st[t.bonus]+1,0,100);
}
checkTitles11();
}
function v11RenderExtra(){
if(!S)return;
var v=ensureV11();
try{
 var pm=$('pMeta');
 if(pm&&v.titles.worn){
  var t=titleById11(v.titles.worn);
  if(t&&pm.innerHTML.indexOf('佩戴称号')<0)pm.innerHTML+='<br>🏅 佩戴称号 <b>'+t.i+' '+t.n+'</b>';
 }
}catch(e){}
try{
 var mc=$('modeCard');if(!mc)return;
 var lines=[];
 if(v.mentor.incident)lines.push('🎓 师门风波待处理（师徒传承面板）');
 if(v.mentor.masterPending)lines.push('🎓 拜师帖待确认：'+esc(v.mentor.masterPending.name));
 if(v.beijing.active)lines.push('🏛️ 进京跑项目：'+esc(v.beijing.active.proj)+'（'+BEIJING_STAGES[v.beijing.active.stage]+'）');
 if(v.exchange.active)lines.push('🧳 跨省交流中：'+esc(v.exchange.active.prov)+'，还剩 '+Math.max(0,v.exchange.active.until-S.turn)+' 个月');
 if(v.annual.pendingYear===curYear())lines.push('🏆 年度人物评选进行中（年度人物面板参选）');
 if(!lines.length)return;
 if(mc.style.display==='none'){mc.style.display='block';mc.innerHTML='<h2>📌 当前要务</h2>';}
 var old=document.getElementById('v11Lines');
 if(old)old.remove();
 var div=document.createElement('div');
 div.id='v11Lines';
 div.style.cssText='font-size:13.5px;line-height:2.1';
 div.innerHTML=lines.join('<br>');
 mc.appendChild(div);
}catch(e){}
}
var _ensureAllSafe11=ensureAllSafe;
ensureAllSafe=function(){_ensureAllSafe11();try{ensureV11();}catch(e){}};
var _v5Monthly11=v5Monthly;
v5Monthly=function(){_v5Monthly11();try{v11Monthly();}catch(e){}};
var _render11=render;
render=function(){_render11();try{v11RenderExtra();}catch(e){}};
var _calcInspection11=calcInspection;
calcInspection=function(){
 var c=_calcInspection11();
 try{
  var v=ensureV11();
  if(v.titles.worn){c.factors.push(['荣誉称号佩戴',1]);c.prob=Math.round(clamp(c.prob+1,3,92)*10)/10;}
  if(v.exchange.active){c.factors.push(['异地交流派系支持弱',-3]);c.prob=Math.round(clamp(c.prob-3,3,92)*10)/10;}
  if(v.mentor.master){c.factors.push(['名师门生',2]);c.prob=Math.round(clamp(c.prob+2,3,92)*10)/10;}
 }catch(e){}
 return c;
};
var _doAction11=doAction;
doAction=function(act){
 var before=S?S.acts:0;
 _doAction11(act);
 try{
  if(S&&S.acts<before&&ensureV11().mentor.master){
   S.st.exp=clamp(S.st.exp+1,0,100);
  }
  checkTitles11();
 }catch(e){}
};
try{
 var _profileOf11=profileOf;
 profileOf=function(){
  var p=_profileOf11();
  try{
   var v=ensureV11();
   var t=v.titles.worn?titleById11(v.titles.worn):null;
   p.title=t?(t.i+' '+t.n):'';
   p.titles=Object.keys(DEX.titles||{}).length;
  }catch(e){}
  return p;
 };
}catch(e){}



// ===== v12 UI 全面大改：SVG图标 / 资源条 / 场景头图 / 五栏导航 / 标题屏 =====
var ICON12={
briefcase:'<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M3 13h18"/>',
map:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14"/><path d="M15 6v14"/>',
users:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M21 20c0-2.8-1.6-4.4-4-4.9"/>',
user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
home:'<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
chart:'<path d="M3 21h18"/><path d="M6 21v-7"/><path d="M11 21V5"/><path d="M16 21v-10"/><path d="M21 21V8"/>',
doc:'<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h5"/><path d="M10 16h5"/>',
scale:'<path d="M12 4v15"/><path d="M6 21h12"/><path d="M12 6H5"/><path d="M12 6h7"/><path d="M5 6l-2.5 6a3.6 3.6 0 0 0 5 0L5 6z"/><path d="M19 6l-2.5 6a3.6 3.6 0 0 0 5 0L19 6z"/>',
shield:'<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
flag:'<path d="M5 21V4"/><path d="M5 5c4-2 8 2 14 0v9c-6 2-10-2-14 0"/>',
medal:'<circle cx="12" cy="14" r="5"/><path d="M8.5 9.8 6 3h4l2 4 2-4h4l-2.5 6.8"/>',
trophy:'<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5H4a3 3 0 0 0 3.2 4"/><path d="M17 5h3a3 3 0 0 1-3.2 4"/><path d="M12 14v3"/><path d="M8.5 21h7"/><path d="M12 17l-1.5 4h3L12 17z"/>',
chat:'<path d="M4 5h16v11H9.5L4 20z"/><path d="M8 9.5h8"/><path d="M8 12.5h5"/>',
globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3 3.5 3 14.5 0 18"/><path d="M12 3c-3 3.5-3 14.5 0 18"/>',
bank:'<path d="M3 9.5 12 4l9 5.5"/><path d="M5 10v9"/><path d="M9.7 10v9"/><path d="M14.3 10v9"/><path d="M19 10v9"/><path d="M3 21h18"/><path d="M3 19h18"/>',
heart:'<path d="M12 20.5S4.7 16.2 3 11.4A5 5 0 0 1 12 7.6a5 5 0 0 1 9 3.8c-1.7 4.8-9 9.1-9 9.1z"/>',
book:'<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z"/><path d="M12 6v14"/>',
star:'<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
compass:'<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5z"/><circle cx="12" cy="12" r="1"/>',
building:'<rect x="6" y="3" width="12" height="18"/><path d="M9.5 7h2"/><path d="M13.5 7h2"/><path d="M9.5 11h2"/><path d="M13.5 11h2"/><path d="M10.5 21v-4h3v4"/>',
coins:'<circle cx="9" cy="9" r="6"/><path d="M14.5 5.2A6 6 0 1 1 9 15.5"/><path d="M9 6.5v5"/><path d="M7.2 8h3.6"/>',
calendar:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M8 15h3"/>',
gavel:'<path d="M13.5 5.5l5 5"/><path d="M10.5 2.8l7 7-2.8 2.8-7-7z"/><path d="M9.5 12.5 4 18"/><path d="M3 21h9"/>',
swap:'<path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="M17 12l4 4-4 4"/><path d="M21 16H7"/>',
award:'<circle cx="12" cy="10" r="6"/><path d="M8.6 15 7 21l5-3 5 3-1.6-6"/>',
crown:'<path d="M3.5 18 2.5 8.5 8 12l4-7.5L16 12l5.5-3.5-1 9.5z"/><path d="M3.5 21h17"/>',
target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
eye:'<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/>',
mountain:'<path d="M3 20 9 8l4 6 3-4.5L21 20z"/><path d="M9 8l1.6 2.4L9 12l-1.8-1.4z"/>',
pen:'<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
trend:'<path d="M3 17.5 9 11l4 4 7.5-8"/><path d="M15 6.5h5.5V12"/>',
city:'<path d="M4 21V9h6v12"/><path d="M10 21V4h7v17"/><path d="M17 21v-8h4v8"/><path d="M2.5 21h19"/><path d="M13 8h1.6"/><path d="M13 12h1.6"/>',
flask:'<path d="M10 3h4"/><path d="M11 3v6l-5 9.2A2 2 0 0 0 7.8 21h8.4a2 2 0 0 0 1.8-2.8L13 9V3"/><path d="M8.5 15h7"/>',
health:'<path d="M3 12h4l2.5-6.5L14 19l2.5-7H21"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
image:'<rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M3 17l5-4 4 3 4-4 5 5"/>',
hardhat:'<path d="M4.5 17.5a8 8 0 0 1 5.5-7.4V7h4v3.1a8 8 0 0 1 5.5 7.4z"/><path d="M2.5 20.5h19"/>',
scroll:'<path d="M7 4h10.5A2.5 2.5 0 0 1 20 6.5v11A2.5 2.5 0 0 1 17.5 20H7z"/><path d="M7 4a2.5 2.5 0 0 0 0 5h13"/><path d="M10 12h6"/><path d="M10 15.5h6"/>',
vote:'<path d="M4 12.5h16V21H4z"/><path d="M8 12.5V4h8v8.5"/><path d="M10.2 8.2l1.6 1.6 2.6-2.8"/>',
mega:'<path d="M3.5 10.5v3.5l3.5.8L18 20V4.5L7 9.7H3.5z"/><path d="M7 14.8V19a1.8 1.8 0 0 0 3.6 0v-3.2"/>',
search:'<circle cx="11" cy="11" r="7"/><path d="M16.3 16.3 21 21"/>',
cup:'<path d="M6 4h12l-1.4 7.6a4.7 4.7 0 0 1-9.2 0z"/><path d="M12 16.5V20"/><path d="M8 21h8"/>',
alert:'<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4.5"/><path d="M12 17.3h.01"/>',
play:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.5 9.5 15 12l-4.5 2.5z"/>',
cap:'<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.8c0 1.6 11 1.6 11 0v-4.8"/><path d="M21.5 9.5V16"/>',
layers:'<path d="M12 3.5 21 8l-9 4.5L3 8z"/><path d="M3.5 12.5 12 17l8.5-4.5"/><path d="M3.5 16.5 12 21l8.5-4.5"/>',
pawn:'<circle cx="12" cy="7" r="3.2"/><path d="M8 21c0-4.2 1.2-7 4-7s4 2.8 4 7z"/><path d="M5 21h14"/>',
door:'<path d="M14 4h5.5v16H14"/><path d="M14 12H4"/><path d="M7.5 8 4 12l3.5 4"/>',
wrench:'<path d="M14.5 6.5a4.2 4.2 0 0 1 5.6-4L17.5 5l1.5 2.5 2.8-.8a4.2 4.2 0 0 1-5.3 4.6L8 19.8a2 2 0 0 1-2.8-2.8l8.3-8.5a4.2 4.2 0 0 1 1-2z"/>',
refresh:'<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20.5 3.5v4h-4"/>',
sprout:'<path d="M12 21v-8"/><path d="M12 13c0-3.5-2.8-5.5-7-5.5 0 4.2 2.3 6.3 7 5.5z"/><path d="M12 10c0-3.2 2.5-5 6.5-5 0 3.8-2 5.8-6.5 5z"/>',
wheat:'<path d="M12 21V9"/><path d="M12 9C12 6 10.5 4 8 3c0 3 .8 5 4 6z"/><path d="M12 9c0-3 1.5-5 4-6 0 3-.8 5-4 6z"/><path d="M12 14c0-3-1.5-5-4-6 0 3 .8 5 4 6z"/><path d="M12 14c0-3 1.5-5 4-6 0 3-.8 5-4 6z"/>'
};
function icon12(name){
 return '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICON12[name]||ICON12.star)+'</svg>';
}
window.__icon12=icon12;
function stripEmoji12(s){
 s=String(s==null?'':s);var out='';
 for(var i=0;i<s.length;i++){
  var c=s.charCodeAt(i);
  if(c>=0xD800&&c<=0xDBFF){i++;continue;}
  if(c===0xFE0F||c===0x200D||c===0x20E3)continue;
  if(c>=0x2190&&c<=0x2BFF&&c!==0x2192&&c!==0x2191&&c!==0x2193)continue;
  out+=s.charAt(i);
 }
 return out.replace(/^\\s+/,'').replace(/\\s+$/,'');
}
function cleanNode12(el){
 if(!el)return;
 Array.prototype.forEach.call(el.childNodes,function(n){
  if(n.nodeType===3)n.textContent=stripEmoji12(n.textContent);
  else if(n.nodeType===1)cleanNode12(n);
 });
}
var NAV12=[
 {id:'career',n:'仕途',ic:'flag',title:'仕途之路',sub:'档案 · 晋升 · 荣誉',items:[
  ['scroll:profile','个人档案','doc'],['scroll:stats','八维属性','chart'],['scroll:promoBox','组织考察','trend'],
  ['panel:faction','派系站队','pawn'],['panel:team','班子秘书','users'],['panel:partner9','双人搭档','users'],
  ['panel:titles11','荣誉称号','award'],['panel:achieve','成就图鉴','medal'],['panel:annual11','年度人物','trophy'],
  ['panel:speech9','述职竞聘','mic'],['panel:bio9','个人传记','book'],['panel:report','仕途战报','image']]},
 {id:'work',n:'工作',ic:'briefcase',title:'政务工作',sub:'行动 · 项目 · 决策',items:[
  ['scroll:actions','本月行动','target'],['panel:daily10','每日任务','calendar'],['panel:projects','重大项目','hardhat'],
  ['panel:budget','财政预算','chart'],['panel:policies','政策出台','scroll'],['panel:committee','常委会','vote'],
  ['panel:money','资金运营','coins'],['panel:opinion','舆情媒体','mega'],['panel:patrol','巡视专项','search'],
  ['panel:econ9','经济周期','trend'],['panel:city9','城市竞争','city'],['panel:talent9','人才争夺','flask'],
  ['panel:talk9','自由对话','chat'],['panel:undercover','暗访微服','eye'],['panel:live','直播助农','play'],
  ['panel:auction11','官场拍卖','gavel'],['panel:meet14','会议室开会','vote'],['panel:idle9','值班挂机','clock'],['panel:oa','OA办公','doc'],
  ['panel:news','江州新闻','image']]},
 {id:'map',n:'地图',ic:'map',title:'江州大地',sub:'地图 · 寻访 · 交流',items:[
  ['panel:walk14','自由走动','compass'],['panel:bus14','中巴下乡','building'],['panel:map','3D地图','map'],['panel:visit','出发寻访','compass'],['panel:beijing11','驻京办','bank'],
  ['panel:exchange11','跨省交流','swap'],['panel:rescue','抢险调度','alert'],['panel:aid9','援藏援疆','mountain']]},
 {id:'social',n:'社交',ic:'users',title:'人情世故',sub:'微信 · 朋友圈 · 师徒',items:[
  ['panel:wechat','微信','chat'],['panel:moments10','官场朋友圈','globe'],['scroll:rels','人脉网络','users'],
  ['panel:mentor11','师徒传承','cap'],['panel:friend10','好友互访','user'],['panel:banquet','饭局座次','cup']]},
 {id:'mine',n:'我的',ic:'user',title:'我的仕途',sub:'账号 · 家族 · 生活',items:[
  ['panel:account','账号登录','user'],['panel:family','家族传承','heart'],['panel:life','生活起居','home'],
  ['panel:bank','银行工资','bank'],['panel:health9','健康体检','health'],['panel:board','排行榜','trophy'],
  ['panel:season','赛季竞争','layers'],['btn:reviveBtn','恢复仕途','refresh'],['btn:repairBtn','修复存档','wrench'],['btn:resignBtn','辞职下海','door'],
  ['btn:restartBtn','重新开始','refresh']]}
];
var DIRECT12={wechat:function(){panelWechat();},oa:function(){panelOA();},news:function(){panelNews();},
 bank:function(){panelBank();},family:function(){panelFamily();},life:function(){panelLife();},board:function(){panelBoard();}};
function openEntry12(code){
 hideSheet();
 var parts=code.split(':'),kind=parts[0],key=parts[1];
 setTimeout(function(){
  try{
   if(kind==='scroll'){
    var el=document.getElementById(key);
    if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'center'});
   }else if(kind==='btn'){
    var b=document.getElementById(key);if(b)b.click();
   }else if(kind==='panel'){
    if(key==='account'){panelAccount();return;}
    if(DIRECT12[key]){if(busy||!S)return;DIRECT12[key]();return;}
    var btn=document.querySelector('[data-panel="'+key+'"]');
    if(btn)btn.click();
   }
  }catch(e){if(window.__qingyunShowErr)window.__qingyunShowErr(e&&e.message||e);}
 },60);
}
function openGroup12(tab){
 var g=null;
 NAV12.forEach(function(x){if(x.id===tab)g=x;});
 if(!g)return;
 Array.prototype.forEach.call(document.querySelectorAll('.tabbar button'),function(b){
  b.className=b.getAttribute('data-tab')===tab?'on':'';
 });
 var html='<div class="grouphead"><button class="groupBack" id="groupBack" type="button" aria-label="返回主界面">‹</button><span class="gic">'+icon12(g.ic)+'</span><div>'+
  '<div class="kicker">'+g.sub+'</div><h2 style="margin:2px 0 0">'+g.title+'</h2></div></div>'+
  '<div class="entrygrid">'+g.items.map(function(it){
   var hl=(it[0]==='btn:reviveBtn'&&S&&S.over)?' style="background:#c0161d;color:#fff;font-weight:800"':'';
   return '<button class="entry" data-entry="'+it[0]+'"'+hl+'><span class="eic">'+icon12(it[2])+'</span><span class="elb">'+it[1]+'</span></button>';
  }).join('')+'</div>'+
  '<div class="opts"><button class="opt" id="groupClose" style="text-align:center">返回主界面</button></div>';
 showSheet(html);
 Array.prototype.forEach.call(document.querySelectorAll('[data-entry]'),function(b){
  b.addEventListener('click',function(){openEntry12(b.getAttribute('data-entry'));});
 });
 var gc=document.getElementById('groupClose');
 if(gc)gc.addEventListener('click',hideSheet);
 var gb=document.getElementById('groupBack');
 if(gb)gb.addEventListener('click',hideSheet);
}
Array.prototype.forEach.call(document.querySelectorAll('.tabbar button[data-tab]'),function(b){
 b.addEventListener('click',function(){
  if(!S){toast('先开始仕途，再使用导航');return;}
  openGroup12(b.getAttribute('data-tab'));
 });
});
var STAT_ICON12=['pen','briefcase','book','flag','sprout','shield','crown','health'];
var ACT_ICON12=['pen','building','wheat','doc','cup','door','home','cap','heart','flag'];
function sceneSeason12(){
 try{
  var m=curMonth(),top=document.getElementById('skyTop'),bot=document.getElementById('skyBot'),sun=document.getElementById('sceneSun');
  var conf={winter:['#a9c3d6','#e8eef2'],spring:['#8fc7e8','#e6f4e2'],summer:['#5fb2e8','#d8f0ff'],autumn:['#e8b878','#fdeeda']};
  var k=(m===12||m<=2)?'winter':(m<=5?'spring':(m<=8?'summer':'autumn'));
  if(top)top.setAttribute('stop-color',conf[k][0]);
  if(bot)bot.setAttribute('stop-color',conf[k][1]);
  if(sun)sun.setAttribute('cx',String(70+m*38));
 }catch(e){}
}
function decorate12(){
 try{
  if(!S)return;
  var ta=document.getElementById('topAvatar');
  if(ta)ta.innerHTML=avatarHTML('hero',42,S.name);
  var tn=document.getElementById('topName'),tr=document.getElementById('topRank');
  if(tn)tn.textContent=S.name||'—';
  if(tr)tr.textContent=(RANKS[S.rank]||'')+' · '+(GRADES[S.rank]||'');
  var rm=document.getElementById('resMoney'),rn=document.getElementById('resNet'),
      ra=document.getElementById('resActs'),rr=document.getElementById('resRisk');
  if(rm)rm.textContent=S.money;
  if(rn)rn.textContent=Math.round(S.net);
  if(ra)ra.textContent=S.acts+' 次';
  if(rr){var rk=riskLevel();rr.textContent=rk.label;}
  var ht=document.getElementById('heroTags');
  if(ht){
   var tags=[];
   try{var v=ensureV11();var t=v.titles.worn?titleById11(v.titles.worn):null;if(t)tags.push(stripEmoji12(t.n));}catch(e){}
   try{if(S.faction&&S.faction.mine&&FACTIONS[S.faction.mine])tags.push(FACTIONS[S.faction.mine].n);}catch(e){}
   if(S.routeName)tags.push(S.routeName);
   if(S.city)tags.push('任职 · '+S.city);
   ht.innerHTML=tags.map(function(x){return '<span>'+esc(x)+'</span>';}).join('');
  }
  Array.prototype.forEach.call(document.querySelectorAll('#stats .stat'),function(el,i){
   var row=el.querySelector('.row span');
   if(row&&!row.querySelector('svg'))row.innerHTML=icon12(STAT_ICON12[i]||'star')+'<span>'+stripEmoji12(row.textContent)+'</span>';
  });
  Array.prototype.forEach.call(document.querySelectorAll('#actions .act'),function(el){
   var i=+el.getAttribute('data-act');
   var t=el.querySelector('.t');
   if(t&&!el.querySelector('.aic')){
    var ic=document.createElement('span');ic.className='aic';ic.innerHTML=icon12(ACT_ICON12[i]||'briefcase');
    el.insertBefore(ic,el.firstChild);
    t.textContent=stripEmoji12(t.textContent);
   }
  });
  Array.prototype.forEach.call(document.querySelectorAll('#rels .relcard'),function(el){
   if(el.querySelector('.rtag'))return;
   var rn2=el.querySelector('.rn');if(!rn2)return;
   var m=rn2.textContent.match(/(\\d+)\\s*$/);var v=m?+m[1]:50;
   var tag=document.createElement('span');tag.className='rtag';
   tag.textContent=v>=70?'关系亲近':(v>=45?'关系平常':'关系疏远');
   el.lastChild.appendChild(tag);
  });
  ['promoBox','riskBox','acctBarText'].forEach(function(id){
   var el=document.getElementById(id);if(el)cleanNode12(el);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.card h2,.card button,.headbtns button,.profile button,.capsules button'),cleanNode12);
  var wb=document.getElementById('wxBadge');
  if(wb){var wn=S.wxBadge||0;wb.style.display=wn>0?'block':'none';wb.textContent=wn;}
  sceneSeason12();
 }catch(e){}
}
var _render12=render;
render=function(){_render12();decorate12();};
var _showSheet12=showSheet;
showSheet=function(html,navy){
 _showSheet12(html,navy);
 try{
  Array.prototype.forEach.call(document.querySelectorAll('#sheet h2,#sheet .kicker,#sheet .opt,#sheet .chip,#sheet .talent .tt,#sheet .post .pt'),cleanNode12);
 }catch(e){}
};
var _updateAcctBar12=updateAcctBar;
updateAcctBar=function(){_updateAcctBar12();var t=document.getElementById('acctBarText');if(t)cleanNode12(t);};
var _showStart12=showStart;
showStart=function(){
 var hasSave=false;
 try{hasSave=!!(localStorage.getItem('qingyun-save-v9')||localStorage.getItem('qingyun-save-v8')||localStorage.getItem('qingyun-save-v7'));}catch(e){}
 var scene='<svg class="tscene" viewBox="0 0 560 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">'+
  '<g fill="#5d7d99" opacity="0.55"><rect x="8" y="62" width="34" height="88"/><rect x="50" y="44" width="26" height="106"/><rect x="452" y="40" width="30" height="110"/><rect x="490" y="66" width="38" height="84"/><rect x="420" y="78" width="24" height="72"/><rect x="86" y="82" width="24" height="68"/></g>'+
  '<g><rect x="196" y="96" width="168" height="54" fill="#8f1d22"/><path d="M186 96 L280 62 L374 96 Z" fill="#6d1218"/>'+
  '<g fill="#f7e6b4"><rect x="214" y="104" width="10" height="42"/><rect x="240" y="104" width="10" height="42"/><rect x="266" y="104" width="10" height="42"/><rect x="292" y="104" width="10" height="42"/><rect x="318" y="104" width="10" height="42"/><rect x="340" y="104" width="10" height="42"/></g>'+
  '<rect x="278" y="18" width="3" height="48" fill="#5c4a2a"/><path d="M281 19 C296 14 308 20 322 16 L322 32 C308 36 296 30 281 35 Z" fill="#c0161d"/></g>'+
  '<rect x="0" y="146" width="560" height="4" fill="#a87f24"/></svg>';
 showSheet('<div class="titlescreen">'+scene+'<div class="sealstamp">青云<br>之路</div>'+
  '<div class="subtitle">现 代 仕 途 模 拟</div><div class="bigtitle">青云之路</div>'+
  '<div class="subtitle">江 州 省 · 二 零 二 六</div>'+
  '<div class="tsbtns">'+
  '<button class="opt primary" id="tsStart">开始仕途</button>'+
  (hasSave?'<button class="opt gold" id="tsContinue">继续进度</button>':'')+
  '<button class="opt" id="tsAccount">账号登录 / 激活</button></div>'+
  '<div class="tsnote">每月一回合 · 组织考察概率晋升 · 廉洁是底线<br>把柄攒多了，巡视组会找上门</div></div>');
 var bs=document.getElementById('tsStart');
 if(bs)bs.addEventListener('click',function(){_showStart12();});
 var bc=document.getElementById('tsContinue');
 if(bc)bc.addEventListener('click',function(){
  try{var s2=load();if(s2){S=s2;ensureAllSafe();}}catch(e){}
  hideSheet();render();toast('已恢复进度');
 });
 var ba=document.getElementById('tsAccount');
 if(ba)ba.addEventListener('click',function(){panelAccount();});
};
try{updateAcctBar();}catch(e){}


/* ===== v14 场景履职：自由走动大院 / 中巴下乡 / 会议室开会 =====
   参考第一人称履职的玩法概念，网页版用 2D 俯视 + 场景层实现。
   场景层独立全屏（自带✕/Esc），不嵌套 sheet，避免关闭体系互相打架；
   交谈/调研/会议的收益全部走 applyDelta/log/save，行动点走 spendAct。 */
function ensureV14(){
 if(!S)return null;
 if(!S.v14||typeof S.v14!=='object')S.v14={};
 var v=S.v14;
 if(v.meetTurn==null)v.meetTurn=0;
 if(v.meetN==null)v.meetN=0;
 if(v.busTrips==null)v.busTrips=0;
 if(v.walkTalks==null)v.walkTalks=0;
 if(v.clues==null)v.clues=0;
 if(!v.talked||typeof v.talked!=='object')v.talked={};
 return v;
}
var scene14Open=false,scene14Kind='',walk14=null,bus14=null,meet14=null;
function scene14El(){
 var el=document.getElementById('scene14');
 if(el)return el;
 el=document.createElement('div');el.id='scene14';el.className='scene14';
 el.innerHTML='<div class="sc14-head"><div class="sc14-ht"><div class="sc14-kicker" id="sc14Kicker"></div>'+
  '<div class="sc14-title" id="sc14Title"></div></div>'+
  '<button type="button" class="sc14-close" id="sc14Close" aria-label="关闭场景">✕</button></div>'+
  '<div class="sc14-body" id="sc14Body"></div>'+
  '<div class="sc14-dialog" id="sc14Dialog" style="display:none"><div class="sc14-dcard" id="sc14DCard"></div></div>';
 document.body.appendChild(el);
 document.getElementById('sc14Close').addEventListener('click',function(){closeScene14();});
 document.getElementById('sc14Dialog').addEventListener('click',function(e){
  if(e.target===this)hideSceneDialog14();
 });
 return el;
}
function openScene14(kind,kicker,title,bodyHTML){
 if(!S){toast('先开始仕途，再进入场景');return false;}
 ensureV14();
 var el=scene14El();
 scene14Kind=kind;scene14Open=true;busy=true;
 document.getElementById('sc14Kicker').textContent=kicker;
 document.getElementById('sc14Title').textContent=title;
 document.getElementById('sc14Body').innerHTML=bodyHTML;
 hideSceneDialog14();
 el.classList.add('show');
 el.scrollTop=0;
 return true;
}
function closeScene14(){
 if(walk14&&walk14.raf)cancelAnimationFrame(walk14.raf);
 if(bus14&&bus14.timer)clearInterval(bus14.timer);
 if(meet14&&meet14.timer)clearInterval(meet14.timer);
 walk14=null;bus14=null;meet14=null;
 scene14Open=false;scene14Kind='';
 var el=document.getElementById('scene14');
 if(el)el.classList.remove('show');
 busy=false;
 try{save();render();}catch(e){}
}
function sceneDialog14(html){
 var d=document.getElementById('sc14Dialog'),c=document.getElementById('sc14DCard');
 if(!d||!c)return;
 c.innerHTML='<button type="button" class="sc14-dclose" id="sc14DClose" aria-label="关闭">✕</button>'+html;
 d.style.display='flex';
 document.getElementById('sc14DClose').addEventListener('click',hideSceneDialog14);
}
function hideSceneDialog14(){
 var d=document.getElementById('sc14Dialog');
 if(d)d.style.display='none';
}
function sceneDialogOpen14(){
 var d=document.getElementById('sc14Dialog');
 return !!(d&&d.style.display!=='none');
}
document.addEventListener('keydown',function(e){
 if(!scene14Open)return;
 var k=e.key||'';
 if(k==='Escape'||e.keyCode===27){
  e.preventDefault();e.stopPropagation();
  if(sceneDialogOpen14())hideSceneDialog14();else closeScene14();
  return;
 }
 if(scene14Kind==='walk'&&walk14&&!sceneDialogOpen14()){
  var lk=k.toLowerCase();
  if(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d',' '].indexOf(lk)>=0){
   e.preventDefault();
   walk14.keys[lk]=true;walk14.tx=null;walk14.ty=null;
  }
 }
},true);
document.addEventListener('keyup',function(e){
 if(walk14&&e.key)walk14.keys[e.key.toLowerCase()]=false;
},true);
try{
 var tb14=document.getElementById('tabbar');
 if(tb14)tb14.addEventListener('click',function(e){
  if(!scene14Open)return;
  e.stopPropagation();e.preventDefault();
  toast('先关闭当前场景，再切换导航');
 },true);
}catch(e){}

/* ---------- 一、自由走动 · 机关大院 ---------- */
var YARD14={w:760,h:540};
var BUILD14=[
 {id:'gov',n:'政府大楼',x:268,y:36,w:224,h:104,c:'#7d161c',roof:'#5d0e13',door:{x:380,y:152,act:'office',label:'进入办公楼 · 本月工作安排'}},
 {id:'office2',n:'综合办公楼',x:52,y:70,w:140,h:84,c:'#14532d',roof:'#0b3520',door:{x:122,y:166,act:'office',label:'进入综合楼 · 本月工作安排'}},
 {id:'canteen',n:'机关食堂',x:566,y:70,w:140,h:84,c:'#8a5a18',roof:'#5f3d0e',door:{x:636,y:166,act:'canteen',label:'进食堂 · 生活起居'}},
 {id:'notice',n:'公告公示栏',x:330,y:238,w:100,h:16,c:'#0d3b30',roof:'#d9b45b',door:{x:380,y:272,act:'notice',label:'查看公告公示'}},
 {id:'parking',n:'停车场',x:520,y:330,w:196,h:128,c:'#233038',roof:'#233038',door:{x:618,y:322,act:'bus',label:'上中巴车 · 下乡调研'}},
 {id:'gate',n:'门卫室',x:52,y:438,w:84,h:56,c:'#37474f',roof:'#263238',door:{x:150,y:466,act:'gate',label:'和门卫聊聊'}}
];
var NPC14=[
 {key:'leader',rel:'rL',x:380,y:196,pts:[[380,196],[300,196],[460,196],[380,196]],sp:26},
 {key:'org',rel:'rO',x:180,y:210,pts:[[180,210],[180,320],[280,320],[280,210]],sp:22},
 {key:'rival',rel:'rR',x:560,y:220,pts:[[560,220],[470,270],[560,300],[640,240]],sp:30},
 {key:'discipline',rel:'rJ',x:250,y:400,pts:[[250,400],[420,400],[420,452],[250,452]],sp:20},
 {key:'citizen',rel:null,x:210,y:452,pts:[[210,452],[300,470],[210,486],[170,466]],sp:18,name:'办事群众老周',title:'来反映问题的群众',color:'#6d4c41'}
];
function collide14(x,y){
 var r=13;
 if(x<r+8||y<r+8||x>YARD14.w-r-8||y>YARD14.h-r-8)return true;
 for(var i=0;i<BUILD14.length;i++){
  var b=BUILD14[i];
  if(b.id==='parking')continue;
  if(x>b.x-r&&x<b.x+b.w+r&&y>b.y-r&&y<b.y+b.h+r)return true;
 }
 return false;
}
function panelWalk14(){
 if(!S||S.over){toast(S&&S.over?'仕途已落幕':'先开始仕途');return;}
 var m=curMonth();
 var season=(m===12||m<=2)?'冬日':(m<=5?'春日':(m<=8?'夏日':'秋日'));
 var html='<div class="sc14-hud"><span>'+esc(S.city||'江州市')+' · 机关大院</span>'+
  '<b>'+curYear()+'年'+m+'月 · '+season+'</b><span>行动剩 '+S.acts+' 次 · 走动不耗行动</span></div>'+
  '<div class="yardwrap" id="yardWrap"><canvas id="yardCv" width="720" height="460"></canvas>'+
  '<div class="joystick" id="joy14"><div class="joyknob" id="joyKnob"></div></div></div>'+
  '<div class="sc14-prompt"><button type="button" class="sc14-actbtn" id="walkPrompt" disabled>走近人物或建筑门口，这里会出现操作</button></div>'+
  '<p class="sc14-hint">虚拟摇杆 / 点击地面移动 / WASD·方向键。走近领导同事可交谈，走近门口可办事，停车场可上中巴下乡。</p>';
 if(!openScene14('walk','自由走动 · 沉浸履职','机关大院',html))return;
 walk14={x:380,y:500,tx:null,ty:null,keys:{},joy:{x:0,y:0},near:null,raf:0,last:0,face:1,step:0,
  npcs:NPC14.map(function(n){
   return {key:n.key,rel:n.rel,x:n.x,y:n.y,pts:n.pts,pi:1,sp:n.sp,pause:0,name:n.name,title:n.title,color:n.color};
  })};
 var cv=document.getElementById('yardCv');
 try{
  var img=new Image();img.src=IMG+'hero.jpg';
  img.onload=function(){if(walk14)walk14.img=img;};
 }catch(e){}
 cv.addEventListener('pointerdown',function(e){
  if(!walk14)return;
  var rect=cv.getBoundingClientRect();
  var cw=rect.width||720,ch=rect.height||460;
  var cam=camera14(cv);
  walk14.tx=cam.x+(e.clientX-rect.left)/cw*cv.width;
  walk14.ty=cam.y+(e.clientY-rect.top)/ch*cv.height;
 });
 var joy=document.getElementById('joy14'),knob=document.getElementById('joyKnob'),joyOn=false;
 function joyMove(e){
  if(!joyOn||!walk14)return;
  var r=joy.getBoundingClientRect();
  var dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2);
  var len=Math.sqrt(dx*dx+dy*dy)||1,max=Math.max(12,r.width/2-8);
  if(len>max){dx=dx/len*max;dy=dy/len*max;}
  walk14.joy.x=dx/max;walk14.joy.y=dy/max;walk14.tx=null;walk14.ty=null;
  knob.style.transform='translate('+dx+'px,'+dy+'px)';
 }
 joy.addEventListener('pointerdown',function(e){joyOn=true;try{joy.setPointerCapture(e.pointerId);}catch(err){}joyMove(e);});
 joy.addEventListener('pointermove',joyMove);
 function joyEnd(){joyOn=false;if(walk14){walk14.joy.x=0;walk14.joy.y=0;}knob.style.transform='';}
 joy.addEventListener('pointerup',joyEnd);joy.addEventListener('pointercancel',joyEnd);
 document.getElementById('walkPrompt').addEventListener('click',function(){
  if(walk14&&walk14.near)activateNear14(walk14.near);
 });
 drawYard14();
 var loop=function(ts){
  if(!scene14Open||scene14Kind!=='walk'||!walk14)return;
  var dt=walk14.last?Math.min(0.05,(ts-walk14.last)/1000):0.016;
  walk14.last=ts;
  stepWalk14(dt);
  drawYard14();
  walk14.raf=requestAnimationFrame(loop);
 };
 walk14.raf=requestAnimationFrame(loop);
}
function camera14(cv){
 var w=cv.width||720,h=cv.height||460;
 var px=walk14?walk14.x:YARD14.w/2,py=walk14?walk14.y:YARD14.h/2;
 return {x:clamp(px-w/2,0,Math.max(0,YARD14.w-w)),y:clamp(py-h/2,0,Math.max(0,YARD14.h-h)),w:w,h:h};
}
function stepWalk14(dt){
 if(!walk14)return;
 var dx=walk14.joy.x,dy=walk14.joy.y,k=walk14.keys;
 if(k['a']||k['arrowleft'])dx-=1;
 if(k['d']||k['arrowright'])dx+=1;
 if(k['w']||k['arrowup'])dy-=1;
 if(k['s']||k['arrowdown'])dy+=1;
 if((dx||dy)&&walk14.tx!=null){walk14.tx=null;walk14.ty=null;}
 if(!dx&&!dy&&walk14.tx!=null){
  var gx=walk14.tx-walk14.x,gy=walk14.ty-walk14.y,gl=Math.sqrt(gx*gx+gy*gy);
  if(gl<6){walk14.tx=null;walk14.ty=null;}
  else{dx=gx/gl;dy=gy/gl;}
 }
 var len=Math.sqrt(dx*dx+dy*dy);
 if(len>0.05){
  var sp=150*dt/Math.max(1,len);
  var nx=walk14.x+dx*sp,ny=walk14.y+dy*sp;
  if(!collide14(nx,walk14.y))walk14.x=nx;
  if(!collide14(walk14.x,ny))walk14.y=ny;
  if(dx)walk14.face=dx>0?1:-1;
  walk14.step+=dt*9;
 }
 walk14.npcs.forEach(function(n){
  if(n.pause>0){n.pause-=dt;return;}
  var t=n.pts[n.pi],vx=t[0]-n.x,vy=t[1]-n.y,vl=Math.sqrt(vx*vx+vy*vy);
  if(vl<5){n.pi=(n.pi+1)%n.pts.length;n.pause=1.2+Math.random()*2;return;}
  n.x+=vx/vl*n.sp*dt;n.y+=vy/vl*n.sp*dt;
 });
 updateNear14();
}
function updateNear14(){
 if(!walk14)return;
 var best=null,bd=1e9;
 walk14.npcs.forEach(function(n){
  var d=Math.sqrt((n.x-walk14.x)*(n.x-walk14.x)+(n.y-walk14.y)*(n.y-walk14.y));
  if(d<58&&d<bd){bd=d;best={type:'npc',npc:n,label:'交谈 · '+(n.key==='citizen'?n.name:PEOPLE[n.key].name)};}
 });
 BUILD14.forEach(function(b){
  var d=Math.sqrt((b.door.x-walk14.x)*(b.door.x-walk14.x)+(b.door.y-walk14.y)*(b.door.y-walk14.y));
  if(d<54&&d<bd){bd=d;best={type:'door',build:b,label:b.door.label};}
 });
 walk14.near=best;
 var btn=document.getElementById('walkPrompt');
 if(btn){
  if(best){btn.disabled=false;btn.textContent=best.label;}
  else{btn.disabled=true;btn.textContent='走近人物或建筑门口，这里会出现操作';}
 }
}
function activateNear14(near){
 if(near.type==='npc'){talkNpc14(near.npc);return;}
 var act=near.build.door.act;
 if(act==='office'){
  closeScene14();
  var el=document.getElementById('actions');
  if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'center'});
  toast('已到办公室，本月工作安排在下方');
 }else if(act==='canteen'){
  closeScene14();panelLife();
 }else if(act==='bus'){
  panelBus14();
 }else if(act==='notice'){
  var rk=riskLevel(),pe=promoEligible();
  sceneDialog14('<div class="kicker">公告公示栏</div><h3>机关公示</h3>'+
   '<p>廉政风险：<b>'+rk.label+'</b> · '+rk.hint+'<br>班子团结度：<b>'+Math.round(S.unity||60)+'</b>'+
   '<br>本月行动剩：<b>'+S.acts+'</b> 次<br>'+
   (pe?('晋升'+LEVELS[pe.target]+'：本级任职 '+S.monthsInRank+'/'+pe.needMonths+' 月 · 综合属性 '+
    Math.round(avgAttr())+'/'+pe.avgNeed+' · 经验 '+Math.round(S.st.exp)+'/'+pe.expNeed):'已位列省长')+
   '<br>下乡调研线索：<b>'+ensureV14().clues+'</b> 条 · 本月正式会议：'+
   (ensureV14().meetTurn===S.turn?'已召开':'尚未召开')+'</p>'+
   '<div class="opts"><button class="opt" id="noticeOk" style="text-align:center">知道了</button></div>');
  document.getElementById('noticeOk').addEventListener('click',hideSceneDialog14);
 }else if(act==='gate'){
  talkNpc14({key:'citizen',rel:null,name:'门卫老李',title:'机关门卫',color:'#37474f'});
 }
}
function talkNpc14(n){
 var v=ensureV14();
 var isCitizen=n.key==='citizen';
 var pp=isCitizen?null:PEOPLE[n.key];
 var name=isCitizen?n.name:pp.name,title=isCitizen?n.title:pp.title;
 var quote=isCitizen?pick(['领导，我家那片老小区的停车问题，反映好几回了。',
  '我就想问问，低保复审到底还要等多久？','你们要是能去村里看看，路灯坏了大半年了。']):pick(pp.quotes);
 var talkedKey=n.key+':'+name;
 var freeDone=v.talked[talkedKey]===S.turn;
 var head=isCitizen?('<span class="avwrap" style="width:52px;height:52px;background:'+n.color+
   ';font-size:22px">'+esc(name.charAt(0))+'</span>'):avatarHTML(n.key,52);
 sceneDialog14('<div class="kicker">大院交谈</div><div class="whorow">'+head+
  '<div><span class="wn">'+esc(name)+' · '+esc(title)+'</span>'+
  '<div class="wq">「'+esc(quote)+'」</div></div></div>'+
  (n.rel?'<p>当前好感 <b>'+Math.round(S.rel[n.rel])+'</b> · 本月行动剩 '+S.acts+' 次</p>':'<p>本月行动剩 '+S.acts+' 次</p>')+
  '<div class="opts">'+
  '<button class="opt" id="talkFree" '+(freeDone?'disabled':'')+'>'+
   (isCitizen?'认真倾听诉求':'寒暄几句')+'<small>'+(freeDone?'本月已聊过':'不耗行动，好感/口碑小涨')+'</small></button>'+
  '<button class="opt primary" id="talkDeep">深入交谈<small>耗 1 次行动，好感明显提升</small></button>'+
  '<button class="opt" id="talkBack" style="text-align:center">先忙别的</button></div>');
 document.getElementById('talkBack').addEventListener('click',hideSceneDialog14);
 document.getElementById('talkFree').addEventListener('click',function(){
  if(v.talked[talkedKey]===S.turn)return;
  v.talked[talkedKey]=S.turn;v.walkTalks++;
  var d=isCitizen?{loyal:1,net:1}:{};if(n.rel)d[n.rel]=ri(1,2);
  var sum=applyDelta(d);
  log('💬 大院里与'+name+'交谈'+(sum?'（'+sum+'）':''),'good');
  save();render();hideSceneDialog14();toast('与'+name+'聊了聊'+(sum?'：'+sum:''));
 });
 document.getElementById('talkDeep').addEventListener('click',function(){
  if(!spendAct())return;
  v.talked[talkedKey]=S.turn;v.walkTalks++;
  var d=isCitizen?{loyal:ri(3,5),exp:2,net:2}:{exp:1};if(n.rel)d[n.rel]=ri(4,7);
  if(n.key==='leader')d.amb=1;
  if(n.key==='discipline')d.clean=2;
  var sum=applyDelta(d);
  log('💬 与'+name+'深入交谈'+(sum?'（'+sum+'）':''),'good');
  save();render();hideSceneDialog14();toast('深入交谈完成'+(sum?'：'+sum:''));
  checkFatal();
 });
}
function drawYard14(){
 var cv=document.getElementById('yardCv');
 if(!cv||!walk14)return;
 var ctx=null;
 try{ctx=cv.getContext('2d');}catch(e){}
 if(!ctx)return;
 var cam=camera14(cv),m=curMonth();
 var night=(m===12||m<=2)?0.34:((m>=6&&m<=8)?0.05:0.16);
 ctx.save();ctx.translate(-cam.x,-cam.y);
 ctx.fillStyle=(m===12||m<=2)?'#31503f':((m>=9&&m<=11)?'#4a6b35':'#2e6b45');
 ctx.fillRect(0,0,YARD14.w,YARD14.h);
 ctx.fillStyle='rgba(255,255,255,0.05)';
 for(var gx=0;gx<YARD14.w;gx+=48)ctx.fillRect(gx,0,24,YARD14.h);
 /* 道路 */
 ctx.fillStyle='#3d454d';
 ctx.fillRect(0,168,YARD14.w,34);ctx.fillRect(348,140,64,YARD14.h-140);
 ctx.fillRect(0,470,YARD14.w,30);ctx.fillRect(120,168,30,332);
 ctx.strokeStyle='rgba(240,217,140,0.75)';ctx.lineWidth=2;ctx.setLineDash([12,10]);
 ctx.beginPath();ctx.moveTo(0,185);ctx.lineTo(YARD14.w,185);ctx.stroke();
 ctx.beginPath();ctx.moveTo(380,150);ctx.lineTo(380,YARD14.h);ctx.stroke();
 ctx.setLineDash([]);
 /* 花园与喷泉 */
 ctx.fillStyle='#1f5c3a';ctx.beginPath();ctx.ellipse(205,385,86,52,0,0,7);ctx.fill();
 ctx.beginPath();ctx.ellipse(560,255,70,38,0,0,7);ctx.fill();
 ctx.fillStyle='#7fc4d8';ctx.beginPath();ctx.ellipse(205,385,34,20,0,0,7);ctx.fill();
 ctx.strokeStyle='rgba(255,255,255,0.85)';ctx.lineWidth=2;
 var ph=(Date.now()/240)%1;
 for(var fi=0;fi<5;fi++){
  ctx.beginPath();ctx.moveTo(205,382);
  ctx.quadraticCurveTo(205+(fi-2)*16,348-ph*8,205+(fi-2)*26,382);ctx.stroke();
 }
 /* 树 */
 var trees=[[40,40],[240,52],[530,44],[724,196],[40,300],[300,300],[470,330],[90,410],[660,486],[300,492],[500,492]];
 trees.forEach(function(t){
  ctx.fillStyle='rgba(0,0,0,0.25)';ctx.beginPath();ctx.ellipse(t[0]+5,t[1]+8,17,7,0,0,7);ctx.fill();
  ctx.fillStyle='#5d4037';ctx.fillRect(t[0]-3,t[1],6,14);
  ctx.fillStyle=(m>=9&&m<=11)?'#b5762a':'#1e7a46';
  ctx.beginPath();ctx.arc(t[0],t[1]-8,17,0,7);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.16)';ctx.beginPath();ctx.arc(t[0]-6,t[1]-14,8,0,7);ctx.fill();
 });
 /* 建筑 */
 BUILD14.forEach(function(b){
  ctx.fillStyle='rgba(0,0,0,0.32)';ctx.fillRect(b.x+8,b.y+10,b.w,b.h);
  if(b.id==='parking'){
   ctx.fillStyle='#2b343b';ctx.fillRect(b.x,b.y,b.w,b.h);
   ctx.strokeStyle='rgba(255,255,255,0.55)';ctx.lineWidth=2;
   for(var pi=0;pi<4;pi++){ctx.strokeRect(b.x+12+pi*46,b.y+14,38,64);}
   /* 中巴车 */
   ctx.fillStyle='#e8e2d2';roundRect14(ctx,b.x+96,b.y+78,86,34,8);ctx.fill();
   ctx.fillStyle='#12805a';ctx.fillRect(b.x+96,b.y+96,86,8);
   ctx.fillStyle='#9fd4e8';for(var wi=0;wi<5;wi++)ctx.fillRect(b.x+104+wi*16,b.y+84,11,10);
   ctx.fillStyle='#111';ctx.beginPath();ctx.arc(b.x+116,b.y+114,8,0,7);ctx.arc(b.x+162,b.y+114,8,0,7);ctx.fill();
   ctx.fillStyle='#f0d98c';ctx.font='bold 12px sans-serif';ctx.textAlign='center';
   ctx.fillText('江A·68002',b.x+139,b.y+126);
  }else{
   ctx.fillStyle=b.c;ctx.fillRect(b.x,b.y,b.w,b.h);
   ctx.fillStyle=b.roof;
   ctx.beginPath();ctx.moveTo(b.x-8,b.y+14);ctx.lineTo(b.x+b.w/2,b.y-16);
   ctx.lineTo(b.x+b.w+8,b.y+14);ctx.lineTo(b.x+b.w,b.y+22);ctx.lineTo(b.x,b.y+22);ctx.closePath();ctx.fill();
   ctx.fillStyle='rgba(255,233,168,0.92)';
   var cols=Math.max(2,Math.floor(b.w/34)),rows=Math.max(1,Math.floor(b.h/34));
   for(var cx=0;cx<cols;cx++)for(var cy=0;cy<rows;cy++)
    ctx.fillRect(b.x+14+cx*34,b.y+30+cy*32,16,18);
   ctx.fillStyle='#2b1a10';ctx.fillRect(b.door.x-13,b.y+b.h-26,26,26);
  }
  ctx.fillStyle='rgba(4,26,20,0.82)';
  var tw=ctx.measureText(b.n).width+22;
  roundRect14(ctx,b.x+b.w/2-tw/2,b.y-34,tw,20,10);ctx.fill();
  ctx.strokeStyle='rgba(217,180,91,0.8)';ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle='#f0d98c';ctx.font='bold 12px sans-serif';ctx.textAlign='center';
  ctx.fillText(b.n,b.x+b.w/2,b.y-20);
  /* 门口光圈 */
  ctx.strokeStyle='rgba(240,217,140,'+(0.45+0.3*Math.sin(Date.now()/300))+')';ctx.lineWidth=2.5;
  ctx.beginPath();ctx.ellipse(b.door.x,b.door.y,20,9,0,0,7);ctx.stroke();
 });
 /* 政府大楼红旗 */
 ctx.strokeStyle='#d9b45b';ctx.lineWidth=3;
 ctx.beginPath();ctx.moveTo(380,20);ctx.lineTo(380,58);ctx.stroke();
 ctx.fillStyle='#c0161d';
 ctx.beginPath();ctx.moveTo(380,21);
 ctx.quadraticCurveTo(398,16+Math.sin(Date.now()/280)*3,416,21);
 ctx.lineTo(416,36);ctx.quadraticCurveTo(398,31,380,37);ctx.closePath();ctx.fill();
 /* 围墙 */
 ctx.strokeStyle='rgba(217,180,91,0.55)';ctx.lineWidth=4;ctx.strokeRect(4,4,YARD14.w-8,YARD14.h-8);
 /* NPC 与主角 */
 walk14.npcs.forEach(function(n){drawPerson14(ctx,n.x,n.y,n.key==='citizen'?n.color:PEOPLE[n.key].color,
  n.key==='citizen'?n.name:PEOPLE[n.key].name,false);});
 drawPerson14(ctx,walk14.x,walk14.y,'#12805a',S.name,true);
 if(walk14.tx!=null){
  ctx.strokeStyle='#f0d98c';ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(walk14.tx,walk14.ty,9+3*Math.sin(Date.now()/160),0,7);ctx.stroke();
 }
 ctx.restore();
 if(night>0){ctx.fillStyle='rgba(3,18,26,'+night+')';ctx.fillRect(0,0,cv.width,cv.height);}
}
function roundRect14(ctx,x,y,w,h,r){
 ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);
 ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);
 ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();
}
function drawPerson14(ctx,x,y,color,name,isHero){
 ctx.fillStyle='rgba(0,0,0,0.35)';ctx.beginPath();ctx.ellipse(x,y+16,13,5,0,0,7);ctx.fill();
 var bob=isHero?Math.abs(Math.sin(walk14.step))*2.4:Math.abs(Math.sin(Date.now()/260+x))*1.6;
 ctx.fillStyle=color;roundRect14(ctx,x-10,y-4-bob,20,22,7);ctx.fill();
 ctx.strokeStyle=isHero?'#f0d98c':'rgba(255,255,255,0.5)';ctx.lineWidth=isHero?2.4:1.2;ctx.stroke();
 ctx.save();ctx.beginPath();ctx.arc(x,y-14-bob,11,0,7);ctx.clip();
 if(isHero&&walk14.img)ctx.drawImage(walk14.img,x-11,y-25-bob,22,22);
 else{ctx.fillStyle='#f2c9a0';ctx.fillRect(x-11,y-25-bob,22,22);
  ctx.fillStyle='#26303a';ctx.beginPath();ctx.arc(x,y-20-bob,11,3.4,6.1);ctx.fill();}
 ctx.restore();
 ctx.strokeStyle=isHero?'#f0d98c':'rgba(255,255,255,0.75)';ctx.lineWidth=isHero?2.4:1.4;
 ctx.beginPath();ctx.arc(x,y-14-bob,11,0,7);ctx.stroke();
 ctx.font='bold 11px sans-serif';
 var tw=ctx.measureText(name).width+16;
 ctx.fillStyle=isHero?'rgba(18,128,90,0.92)':'rgba(4,26,20,0.85)';
 roundRect14(ctx,x-tw/2,y-46-bob,tw,17,8);ctx.fill();
 ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText(name,x,y-34-bob);
}

/* ---------- 二、坐中巴车下乡 ---------- */
function busDests14(){
 var city=(S.city||'江州市').replace('市','');
 return [
  {n:city+'市青溪镇',dist:18,theme:'老旧小区与背街小巷整治',kind:'town'},
  {n:city+'市临河乡',dist:34,theme:'高标准农田与灌溉渠系',kind:'farm'},
  {n:city+'市石桥镇',dist:47,theme:'乡镇企业与安全生产',kind:'biz'},
  {n:city+'市云山村',dist:62,theme:'乡村振兴与村集体经济',kind:'village'},
  {n:city+'市安澜街道',dist:9,theme:'社区治理与12345工单',kind:'street'}
 ];
}
function panelBus14(){
 if(!S||S.over){toast(S&&S.over?'仕途已落幕':'先开始仕途');return;}
 var v=ensureV14();
 var dests=busDests14();
 var cards=dests.map(function(d,i){
  return '<button class="opt" data-dest14="'+i+'">'+esc(d.n)+
   '<small>车程约 '+d.dist+' 公里 · 调研主题：'+esc(d.theme)+'</small></button>';
 }).join('');
 var html='<div class="sc14-hud"><span>机关车队 · 中巴车</span><b>江A·68002</b>'+
  '<span>已下乡 '+v.busTrips+' 次 · 线索 '+v.clues+' 条 · 行动剩 '+S.acts+' 次</span></div>'+
  busWindow14('停车场','整装待发',0)+
  '<p class="sc14-hint">选目的地乘车出发：途中会穿过城市、郊区、田野到乡镇，可能遇上路况、群众拦车反映问题。到达调研耗 1 次行动。</p>'+
  '<div class="opts">'+cards+'</div>'+
  '<div class="opts sc14-row"><button class="opt" id="busDriverTalk">和司机老王聊聊</button>'+
  '<button class="opt" id="busSecTalk">和'+(S.secretary?('秘书'+esc(S.secretary.name)):'随行同事')+'聊聊</button></div>';
 if(!openScene14('bus','乘车下乡 · 一线调研','坐中巴车下乡',html))return;
 bus14={stage:0,dest:null,timer:0,eventDone:false,arrived:false};
 Array.prototype.forEach.call(document.querySelectorAll('[data-dest14]'),function(b){
  b.addEventListener('click',function(){startBus14(dests[+b.getAttribute('data-dest14')]);});
 });
 document.getElementById('busDriverTalk').addEventListener('click',function(){busTalk14('driver');});
 document.getElementById('busSecTalk').addEventListener('click',function(){busTalk14('sec');});
}
function busWindow14(place,label,prog){
 return '<div class="buswin"><div class="bus-sky"></div>'+
  '<div class="bus-layer far"></div><div class="bus-layer near"></div>'+
  '<div class="bus-road"></div>'+
  '<div class="bus-place">'+esc(place)+'<small>'+esc(label)+'</small></div>'+
  '<div class="bus-plate">江A·68002</div>'+
  '<div class="bus-seats"><span></span><span></span><span></span><span></span></div>'+
  '<div class="bus-prog"><i style="width:'+prog+'%"></i></div></div>';
}
function busTalk14(who){
 var isDriver=who==='driver';
 var name=isDriver?'司机老王':(S.secretary?('秘书'+S.secretary.name):'随行同事小陈');
 var line=isDriver?pick(['这条路我跑了十几年，哪个村路口最堵，我闭着眼都知道。',
  '领导坐稳，前面修路，我绕小路，耽误不了几分钟。',
  '乡镇干部听说您要来，村口都准备好了——真问题还得自己走着看。'])
  :pick(['调研提纲和上次工单清单都带齐了，到地儿先看现场再座谈。',
  '镇里报的材料我核过，数字对得上，现场再验一遍。',
  '群众反映最集中的三件事，我列了单子，您过目。']);
 sceneDialog14('<div class="kicker">车内交谈</div><h3>'+esc(name)+'</h3><p>「'+esc(line)+'」</p>'+
  '<div class="opts"><button class="opt" id="busTalkOk" style="text-align:center">好，出发路上慢慢说</button></div>');
 document.getElementById('busTalkOk').addEventListener('click',hideSceneDialog14);
}
function startBus14(dest){
 if(S.acts<=0){toast('本月行动次数已用完，下月再下乡');return;}
 bus14={stage:0,dest:dest,timer:0,eventDone:false,arrived:false};
 drawBusRide14();
 bus14.timer=setInterval(function(){
  if(!scene14Open||scene14Kind!=='bus'||!bus14){clearInterval(bus14&&bus14.timer);return;}
  if(sceneDialogOpen14())return;
  bus14.stage++;
  if(bus14.stage===2&&!bus14.eventDone){bus14.eventDone=true;busEvent14();drawBusRide14();return;}
  if(bus14.stage>=4){clearInterval(bus14.timer);arriveBus14();return;}
  drawBusRide14();
 },1500);
}
function drawBusRide14(){
 var stages=[['城区','高楼与车流',12],['郊区','厂房与新村',38],['田野','稻田与渠系',64],['乡镇','集镇与村口',88]];
 var st=stages[Math.min(3,bus14.stage)];
 var html='<div class="sc14-hud"><span>目的地 '+esc(bus14.dest.n)+'</span><b>'+st[0]+'</b>'+
  '<span>'+esc(bus14.dest.theme)+'</span></div>'+busWindow14(st[0],st[1],st[2])+
  '<p class="sc14-hint">车窗外风景一路后退。暖米黄座椅、窗帘半拉，阅读灯亮着——基层的情况，到了现场才算数。</p>'+
  '<div class="opts sc14-row"><button class="opt" id="busDriverTalk2">和司机聊聊</button>'+
  '<button class="opt primary" id="busSkip">加快行程 · 到达乡镇</button></div>';
 document.getElementById('sc14Body').innerHTML=html;
 document.getElementById('busDriverTalk2').addEventListener('click',function(){busTalk14('driver');});
 document.getElementById('busSkip').addEventListener('click',function(){
  if(bus14.timer)clearInterval(bus14.timer);
  if(!bus14.eventDone){bus14.eventDone=true;busEvent14(true);return;}
  arriveBus14();
 });
}
function busEvent14(thenArrive){
 var ev=pick(['road','villager','driver']);
 var title,body,opts;
 if(ev==='road'){
  title='前方修路绕行';body='县道半幅施工，车队在村口堵了二十分钟。司机老王探出头：「绕小路能省时间，就是颠。」';
  opts=[['绕小路，抓紧时间',{health:-1,exp:1},'颠簸一路，但提前到了镇里。'],
        ['按原路等，顺便看施工现场',{exp:2,loyal:1},'下车看了看施工围挡和公示牌，记下了进度。']];
 }else if(ev==='villager'){
  title='群众拦车反映问题';body='一位老人站在路边招手，说村里自来水三天两头停，反映多次没回音。随行同事小声提醒：行程已经排满。';
  opts=[['停车倾听，记下线索',{loyal:3,exp:1},'老人把情况说透了，你当场交办镇里三天内回复。','clue'],
        ['让同事登记，回来再处理',{net:1},'登记了电话，老人将信将疑地让开了路。']];
 }else{
  title='司机透露消息';body='老王压低声音：「镇里那家企业，最近环保检查风声紧，老板到处找人说情。您心里有个数。」';
  opts=[['记下，调研时重点看',{exp:2,cap:1},'你把这条记进了调研提纲。','clue'],
        ['提醒老王别乱传话',{clean:2},'老王点头：「领导放心，我就跟您说。」']];
 }
 sceneDialog14('<div class="kicker">行车途中</div><h3>'+title+'</h3><p>'+body+'</p><div class="opts">'+
  opts.map(function(o,i){return '<button class="opt" data-busev="'+i+'">'+o[0]+'</button>';}).join('')+'</div>');
 Array.prototype.forEach.call(document.querySelectorAll('[data-busev]'),function(b){
  b.addEventListener('click',function(){
   var o=opts[+b.getAttribute('data-busev')];
   if(o[3]==='clue')ensureV14().clues++;
   var sum=applyDelta(o[1]);
   log('🚌 下乡途中：'+title+'，'+o[2]+(sum?'（'+sum+'）':''),'good');
   save();render();hideSceneDialog14();toast(o[2]);
   if(thenArrive)arriveBus14();
  });
 });
}
function arriveBus14(){
 if(!bus14||bus14.arrived)return;
 bus14.arrived=true;
 var d=bus14.dest;
 var html='<div class="sc14-hud"><span>已到达</span><b>'+esc(d.n)+'</b><span>'+esc(d.theme)+'</span></div>'+
  busWindow14(d.n,'乡镇干部在村口迎接',100)+
  '<div class="delta">镇党委书记带着班子在路口等候：「欢迎领导来调研，我们把现场和台账都准备好了。」'+
  '真情况在田间地头和农户家里——怎么调研，你定。本月行动剩 <b>'+S.acts+'</b> 次。</div>'+
  '<div class="opts">'+
  '<button class="opt" data-survey="meet">开座谈会听汇报<small>耗 1 行动：经验↑ 人脉↑，情况摸得全</small></button>'+
  '<button class="opt primary" data-survey="visit">走访农户看实情<small>耗 1 行动：忠诚↑↑ 经验↑，可能摸到线索</small></button>'+
  '<button class="opt" data-survey="proj">看项目现场督进度<small>耗 1 行动：执行力↑ 经验↑，项目质量受益</small></button>'+
  '<button class="opt" id="busReturn0" style="text-align:center">不调研了，乘车返回</button></div>';
 document.getElementById('sc14Body').innerHTML=html;
 document.getElementById('busReturn0').addEventListener('click',function(){busReturn14('空跑一趟，镇里干部面面相觑。');});
 Array.prototype.forEach.call(document.querySelectorAll('[data-survey]'),function(b){
  b.addEventListener('click',function(){doSurvey14(b.getAttribute('data-survey'));});
 });
}
function doSurvey14(kind){
 if(!spendAct())return;
 var v=ensureV14(),d=bus14.dest,sum,msg;
 v.busTrips++;
 if(kind==='meet'){
  sum=applyDelta({exp:ri(3,5),net:ri(2,3),cap:1});
  msg='在'+d.n+'开座谈会，各村情况逐个过了一遍，问题清单列了满满一页。';
 }else if(kind==='visit'){
  var clue=Math.random()<0.55;if(clue)v.clues++;
  sum=applyDelta({loyal:ri(3,5),exp:ri(2,4),health:-1});
  msg='走访了'+d.n+'十几户人家，灶台边听真话'+(clue?'，摸到一条基层线索，已记下':'')+'。';
 }else{
  sum=applyDelta({exe:ri(2,4),exp:ri(2,4),grit:1});
  if(S.projects&&S.projects.length){
   var p=pick(S.projects);p.quality=clamp((p.quality||70)+ri(2,5),0,100);
   msg='督导'+d.n+'项目现场，顺带把「'+p.name+'」的堵点也捋了一遍，质量把关更严了。';
  }else msg='看了'+d.n+'的项目现场，进度、质量、安全逐项核对，当场交办整改。';
 }
 log('🚌 下乡调研'+d.n+'：'+msg+(sum?'（'+sum+'）':''),'gold');
 history('乘中巴下乡调研'+d.n);
 save();render();
 busReturn14(msg+(sum?'（'+sum+'）':''));
}
function busReturn14(result){
 var html='<div class="sc14-hud"><span>返程</span><b>机关大院</b><span>调研线索 '+ensureV14().clues+' 条</span></div>'+
  busWindow14('返程','田野 → 郊区 → 城区',100)+
  '<div class="delta">'+esc(result)+'</div>'+
  '<div class="opts"><button class="opt primary" id="busDone">回到大院</button>'+
  (S.acts>0?'<button class="opt" id="busAgain">再去一处乡镇</button>':'')+'</div>';
 document.getElementById('sc14Body').innerHTML=html;
 document.getElementById('busDone').addEventListener('click',closeScene14);
 var ag=document.getElementById('busAgain');
 if(ag)ag.addEventListener('click',panelBus14);
}

/* ---------- 三、进会议室开会 ---------- */
function meetIssues14(){
 ensureV5();
 var issues=[];
 (S.projects||[]).forEach(function(p){
  issues.push({kind:'project',title:'重大项目推进：'+p.name,controversy:p.kind==='image'?12:6,
   desc:'总投资 '+p.invest+' 亿 · 阶段 '+( {fund:'融资',bid:'招投标',build:'建设中 '+Math.round(p.progress)+'%',accept:'待验收'}[p.stage]||p.stage )+
    ' · 质量 '+Math.round(p.quality)+(p.problem?' · 当前问题：'+p.problem:''),
   apply:function(pass){
    if(pass){p.quality=clamp(p.quality+4,0,100);if(p.stage==='build')p.progress=clamp(p.progress+6,0,100);
     return '会议决定加力推进「'+p.name+'」，要素保障优先，进度质量双盯。';}
    return '「'+p.name+'」推进方案被暂缓，要求补充论证后再议。';
   }});
 });
 POLICIES.forEach(function(p){
  if(S.policies.indexOf(p[2])<0&&issues.length<6){
   issues.push({kind:'policy',title:'出台政策：'+p[0],controversy:p[4]===S.wind.tag?-4:8,
    desc:'政策方向「'+p[4]+'」'+(p[4]===S.wind.tag?'，正契合上级导向风口':'')+' · 生效中政策 '+S.policies.length+'/3 项',
    apply:function(pass){
     if(pass&&S.policies.length<3){S.policies.push(p[2]);return '政策「'+p[0]+'」审议通过，出台实施。';}
     if(pass)return '政策「'+p[0]+'」原则通过，但生效政策已满 3 项，先废止一项再出台。';
     return '政策「'+p[0]+'」未获通过，搁置再议。';
    }});
  }
 });
 issues.push({kind:'budget',title:'财政预算安排：民生与化债平衡',controversy:S.budget.debt>90?14:7,
  desc:'债务率 '+Math.round(S.budget.debt)+'% · 民生保障占比 '+Math.round(S.budget.alloc.minsheng)+
   '% · 债务还本付息占比 '+Math.round(S.budget.alloc.zhaiwu)+'%',
  apply:function(pass){
   if(pass){S.budget.alloc.minsheng=clamp(S.budget.alloc.minsheng+2,5,60);
    S.budget.alloc.zhaiwu=clamp(S.budget.alloc.zhaiwu+2,2,40);
    S.budget.debt=clamp(S.budget.debt-3,5,170);
    return '预算安排通过：民生与化债双加码，债务率压降。';}
   return '预算安排未通过，财政部门回去重新测算。';
  }});
 issues.push({kind:'personnel',title:'人事调整方案',controversy:10,
  desc:'一批科级干部轮岗交流方案，涉及组织、纪检、宣传等岗位，民主推荐与考察材料齐备。',
  apply:function(pass){
   if(pass){var s=applyDelta({rO:3,net:2});return '人事方案通过，干部队伍进一步盘活。'+(s?'（'+s+'）':'');}
   return '人事方案暂缓，组织部门再听取各方意见。';
  }});
 return issues.slice(0,6);
}
function panelMeet14(){
 if(!S||S.over){toast(S&&S.over?'仕途已落幕':'先开始仕途');return;}
 ensureV5();genTeamIfNeeded();
 if(!S.committee||S.committee.rank!==S.rank){S.committee=genCommittee();S.committee.rank=S.rank;}
 var v=ensureV14(),com=S.committee;
 var host=S.rank>=3;
 var issues=meetIssues14();
 var done=v.meetTurn===S.turn;
 var cards=issues.map(function(it,i){
  return '<button class="opt" data-issue14="'+i+'" '+(done||S.acts<=0?'disabled':'')+'>'+esc(it.title)+
   '<small>'+esc(it.desc)+'</small></button>';
 }).join('');
 var html='<div class="sc14-hud"><span>'+esc(com.levelName)+'</span><b>'+(host?'你主持会议':'列席会议')+'</b>'+
  '<span>团结度 '+Math.round(S.unity)+' · 行动剩 '+S.acts+' 次</span></div>'+
  meetRoom14(null,'议题待定',-1,'')+
  '<p class="sc14-hint">'+(done?'本月正式会议已召开，下月再议。':
   (host?'你是主持人，从真实工作里选一个议题上会。正式会议每月限 1 次，耗 1 次行动。':
    '你目前列席会议，议题由主持人确定。正式会议每月限 1 次，耗 1 次行动。晋升副处级后可主持会议定议题。'))+'</p>'+
  '<div class="opts">'+cards+'</div>';
 if(!openScene14('meet','会议室 · 集体决策','进会议室开会',html))return;
 meet14={issues:issues,issue:null,stage:'pick',speechMul:0,stance:0,timer:0,yes:0};
 Array.prototype.forEach.call(document.querySelectorAll('[data-issue14]'),function(b){
  b.addEventListener('click',function(){
   var idx=host?+b.getAttribute('data-issue14'):0;
   startMeet14(issues[idx]);
  });
 });
}
function meetRoom14(issue,screenText,highlight,bubble){
 var com=S.committee;
 var members=com?com.members:[];
 var host=S.rank>=3;
 var seatPos=host?'主位 · 主持人':('列席席 · 距主位第 '+clamp(7-S.rank,1,7)+' 席');
 function seat(m,i,side){
  var hl=highlight===i?' hl':'';
  return '<div class="meet-seat'+hl+'" data-seat14="'+i+'">'+avatarName(m.name,m.color,40)+
   '<div class="meet-name">'+esc(m.name)+'</div><div class="meet-role">'+esc(m.role)+'</div>'+
   '<div class="meet-vote" id="meetVote'+i+'"></div></div>';
 }
 var left='',right='';
 members.forEach(function(m,i){if(i%2===0)left+=seat(m,i,'l');else right+=seat(m,i,'r');});
 return '<div class="meetroom"><div class="meet-screen"><div class="meet-screen-k">'+
  esc(com?com.levelName:'会议')+' · 会议议题</div><div class="meet-screen-t">'+esc(screenText)+'</div>'+
  (issue?'<div class="meet-screen-d">'+esc(issue.desc)+'</div>':'')+'</div>'+
  (bubble?'<div class="meet-bubble">'+bubble+'</div>':'')+
  '<div class="meet-head">'+avatarHTML('hero',46,S.name)+
  '<div><b>'+esc(S.name)+'</b><div class="meet-role">'+esc(RANKS[S.rank])+' · '+seatPos+'</div></div></div>'+
  '<div class="meet-tablewrap"><div class="meet-col">'+left+'</div>'+
  '<div class="meet-table"><span>长条会议桌 · 红毯</span></div>'+
  '<div class="meet-col">'+right+'</div></div></div>';
}
function startMeet14(issue){
 if(ensureV14().meetTurn===S.turn){toast('本月正式会议已召开');return;}
 if(!spendAct())return;
 ensureV14().meetTurn=S.turn;ensureV14().meetN++;
 S.committee.members.forEach(function(m){m.revealed=false;m.visited=false;});
 meet14={issues:meet14?meet14.issues:[],issue:issue,stage:'report',speechMul:0,stance:0,timer:0,yes:0};
 save();render();
 drawMeet14(-1,'议题已上会。先听取汇报，再表态、点名发言，最后表决。',
  '<button class="opt primary" id="meetReport">听取汇报</button>');
 document.getElementById('meetReport').addEventListener('click',function(){
  var i=ri(0,S.committee.members.length-1),m=S.committee.members[i];
  m.revealed=true;
  var st=memberStance(m,issue.controversy);
  var line=st>=58?'方案成熟，条件具备，我赞成尽快推进。':(st>=42?'方向没问题，但细节还要再核一核。':'我保留意见，风险论证还不充分。');
  drawMeet14(i,'<b>'+esc(m.name)+'（'+esc(m.role)+'）汇报：</b>「'+line+'」',
   '<button class="opt" data-stance14="support">表态支持<small>魄力与威信加成</small></button>'+
   '<button class="opt" data-stance14="reserve">表态保留 · 充分酝酿<small>团结度提升</small></button>'+
   '<button class="opt" data-stance14="oppose">表态反对<small>议题大概率搁置</small></button>');
  Array.prototype.forEach.call(document.querySelectorAll('[data-stance14]'),function(b){
   b.addEventListener('click',function(){meetStance14(b.getAttribute('data-stance14'));});
  });
 });
}
function drawMeet14(highlight,bubble,buttons){
 var html='<div class="sc14-hud"><span>'+esc(S.committee.levelName)+'</span><b>正式会议</b>'+
  '<span>团结度 '+Math.round(S.unity)+' · 行动剩 '+S.acts+' 次</span></div>'+
  meetRoom14(meet14.issue,meet14.issue.title,highlight,bubble)+
  '<div class="opts">'+buttons+'</div>';
 document.getElementById('sc14Body').innerHTML=html;
}
function meetStance14(stance){
 var mul=0,txt='';
 if(stance==='support'){mul=S.st.grit>=65?10:6;txt='你明确表态支持，会议室里气氛为之一振。';}
 else if(stance==='reserve'){mul=2;S.unity=clamp(S.unity+3,0,100);txt='你主张充分酝酿、把问题谈透，团结度提升。';}
 else{mul=-14;txt='你明确表态反对，议题推进明显遇阻。';}
 meet14.speechMul=mul;meet14.stance=stance;
 var chips=S.committee.members.map(function(m,i){
  return '<button class="chip" data-call14="'+i+'">点名 '+esc(m.name)+'</button>';
 }).join('');
 drawMeet14(-1,txt+'<br>接下来可以点名一位成员发言摸态度，或直接进入表决。',
  '<div class="chips">'+chips+'</div>'+
  '<button class="opt primary" id="meetVoteGo">进入表决（'+S.committee.members.length+' 票，过半通过）</button>');
 Array.prototype.forEach.call(document.querySelectorAll('[data-call14]'),function(b){
  b.addEventListener('click',function(){
   var i=+b.getAttribute('data-call14'),m=S.committee.members[i];
   m.revealed=true;
   var st=memberStance(m,meet14.issue.controversy)+meet14.speechMul;
   var line=st>=58?'我支持，抓紧落实。':(st>=42?'原则同意，细节再完善。':'我有保留，建议暂缓。');
   drawMeet14(i,'<b>'+esc(m.name)+'（'+esc(m.role)+' · '+FACTIONS[m.fac].n+'）发言：</b>「'+line+'」',
    '<button class="opt primary" id="meetVoteGo">进入表决（'+S.committee.members.length+' 票，过半通过）</button>');
   document.getElementById('meetVoteGo').addEventListener('click',meetVote14);
  });
 });
 document.getElementById('meetVoteGo').addEventListener('click',meetVote14);
}
function meetVote14(){
 var com=S.committee,issue=meet14.issue,idx=0,yes=0;
 drawMeet14(-1,'<b>表决进行中</b> · 赞成 <b id="meetYesCount">0</b> / '+com.members.length+' 票',
  '<button class="opt" disabled>逐票表决中…</button>');
 meet14.timer=setInterval(function(){
  if(!scene14Open||scene14Kind!=='meet'||!meet14){clearInterval(meet14&&meet14.timer);return;}
  if(idx>=com.members.length){
   clearInterval(meet14.timer);
   var pass=yes>com.members.length/2;
   setTimeout(function(){finishMeet14(pass,yes);},500);
   return;
  }
  var m=com.members[idx];
  var st=memberStance(m,issue.controversy)+meet14.speechMul;
  var yv=Math.random()*100<st;
  if(yv)yes++;
  meet14.yes=yes;
  var seat=document.querySelector('[data-seat14="'+idx+'"]');
  if(seat)seat.classList.add('hl');
  var vs=document.getElementById('meetVote'+idx);
  if(vs)vs.innerHTML=yv?'<b class="vote-yes">赞成</b>':'<b class="vote-no">反对</b>';
  var yc=document.getElementById('meetYesCount');
  if(yc)yc.textContent=yes;
  idx++;
 },380);
}
function finishMeet14(pass,yes){
 var com=S.committee,issue=meet14.issue;
 var result=issue.apply(pass);
 var s=pass?applyDelta({grit:2,amb:2,exp:2}):applyDelta({amb:-3,net:-2});
 S.unity=clamp(S.unity+(pass?2:-4),0,100);
 if(S.faction&&S.faction.mine)
  S.faction.favor[S.faction.mine]=clamp(S.faction.favor[S.faction.mine]+(pass?2:-2),0,100);
 log('🗳️ '+com.levelName+'正式会议表决「'+issue.title+'」'+yes+':'+(com.members.length-yes)+
  (pass?' 通过':' 未通过')+'。'+result+(s?'（'+s+'）':''),pass?'gold':'bad');
 history('召开正式会议审议'+issue.title+(pass?'并通过':'未通过'));
 pushWx('leader',issue.title+'会议表决结果：'+yes+'票赞成，'+(pass?'通过':'未通过')+'。');
 save();render();
 drawMeet14(-1,'<b>'+(pass?'决议通过':'决议未通过')+'</b> · 赞成 '+yes+' 票，反对 '+(com.members.length-yes)+
  ' 票<br>'+esc(result)+(s?'<br>（'+esc(s)+'）':''),
  '<button class="opt primary" id="meetDone">散会</button>');
 document.getElementById('meetDone').addEventListener('click',closeScene14);
 checkFatal();
}
/* 账号卡移出主角卡层叠区：移到主角卡之后，主界面卡片零重叠露边 */
try{
 var acct14=document.getElementById('acctBar'),prof14=document.getElementById('profile');
 if(acct14&&prof14&&prof14.parentNode)prof14.parentNode.insertBefore(acct14,prof14.nextSibling);
}catch(e){}
window.__qy16={version:'v20',events:function(){return EVENTS;},skeletons:function(){return SKELETONS;},
 genEvent:genEvent,chooseEvent:chooseEvent16,eventPool:eventPool,disciplineProb:disciplineProb,catOf:evCat16,
 state:function(){return S;}};
window.__qy14={version:'v20',openWalk:panelWalk14,openBus:panelBus14,openMeet:panelMeet14,
 close:closeScene14,step:stepWalk14,collide:collide14,
 walkState:function(){return walk14;},busState:function(){return bus14;},meetState:function(){return meet14;},
 sceneOpen:function(){return scene14Open;}};


/* ===== v17 部门/职级/三赛道/岗位介绍/领导轮换/bug修复 =====
   部门专属事件与行动、职级五段、公安/国企赛道、每岗专属介绍、
   领导班子随职位轮换、数值与流程 bug 修复。 */
function D17(){var o={},i;for(i=0;i<arguments.length;i+=2)o[arguments[i]]=arguments[i+1];return o;}
var SEG17N=['科员段','科级段','处级段','厅级段','省级段'];
function seg17(rank){rank=rank==null?(S?S.rank:0):rank;return rank<=0?0:(rank<=2?1:(rank<=6?2:(rank<=8?3:4)));}
var DEPT17=[
{key:'dangban',name:'党委办公室',match:['党委办公室','市委办公室','区委办公室','县委办公室','省委办公厅','党委办公厅'],kpi:'文稿质量与督查办结率',meet:['常委会筹备','督查通报审议','保密工作部署'],
 duty:'管党委日常运转：文稿起草、会议筹备、督查督办、保密机要，是党委的「中枢神经」',
 power:'手里是信息枢纽权——什么材料先到书记桌上、哪件批示先督办，你说了算',
 risk:'一字之差可能酿成政治事故，保密出问题直接追责到人',
 growth:'离决策层最近，政治素养和文字功底涨得最快，是秘书型干部的摇篮',
 fit:'适合文字功底扎实、嘴严心细、能熬夜赶稿的人',
 acts:[['起草书记讲话稿','能力↑↑ 领导好感↑，熬夜伤身',D17('cap',4,'rL',3,'health',-2),'讲话稿被书记圈了好几处「好」，你的名字被记住了。'],
       ['督查批示件落实','执行力↑ 经验↑，得罪拖拉单位',D17('exe',3,'exp',2,'net',-1),'三件批示件全部销号，拖拉的单位被通报。'],
       ['筹备常委会会议','魄力↑ 人脉↑，细节不能错',D17('grit',2,'net',2,'exe',2),'会议议程滴水不漏，常委们对你印象深刻。']],
 ev:[[0,'批示件登记','{person}送来一份书记批示件，要求{days}天内反馈办理情况，涉及{place}的{issue}。','逐项登记建台账盯办',D17('exe',3,'exp',2),'台账清清楚楚，反馈准时送到书记案头。','转给相关科室就不管了',D17('exe',-2,'rL',-3),'反馈迟了两天，办公室主任把你叫去谈话。'],
     [0,'机要文件流转','一份机要文件需要送{place}主要负责同志亲启，{person}催得很急。','专人专送签收留痕',D17('loyal',3,'clean',2),'流转全程留痕，保密检查零问题。','顺路捎带图省事',D17('babi',4,'clean',-3),'文件在车里放了半天，保密办通报批评。'],
     [1,'文稿把关争议','{place}报来的汇报材料数据前后矛盾，{person}说「就这么报吧」。','退回重核数据口径',D17('cap',3,'exe',2,'net',-1),'数据核准后汇报一次通过，领导很满意。','睁一只眼闭一只眼',D17('cap',-2,'babi',3),'汇报时被当场问住，场面一度尴尬。'],
     [1,'督查暗访','群众反映{place}窗口办事推诿，领导让你带队暗访核实。','不打招呼直奔现场',D17('grit',3,'loyal',3,'net',-2),'暗访拍到实情，整改通报随即下发。','提前打招呼走过场',D17('loyal',-3,'babi',3),'暗访变成明访，问题一个没查出来。'],
     [2,'重要会议筹备','全市重要会议下周召开，{amt}个单位参会，{person}对座次安排有不同意见。','逐人核对座次与议程',D17('exe',4,'net',2,'health',-2),'会议圆满成功，书记在总结时点了办公室的名。','按惯例排，出了错再改',D17('exe',-3,'rL',-2),'座次牌摆错两位领导，会前手忙脚乱。'],
     [2,'信息报送抢时效','{place}发生突发情况，{person}报来的信息要素不全，上级等着要。','边核实边报，滚动续报',D17('cap',3,'grit',2),'信息报送又快又准，获上级通报表扬。','等全部核实清楚再报',D17('exe',-3,'rL',-3),'迟报一小时，被上级办公室电话批评。'],
     [3,'党委议事协调','几个部门为{place}的{issue}互相推诿，会议开了两次没结果。','牵头开协调会定责任',D17('grit',4,'exe',3,'net',-2),'责任清单当场敲定，推诿扯皮画上句号。','发个纪要各表一枝',D17('exe',-2,'loyal',-2),'纪要发了，事情还是没人管。'],
     [4,'重大决策参谋','省委要研究{place}长远发展战略，{person}等你拿参谋意见。','组织专班深度调研',D17('cap',5,'exp',4,'health',-3),'调研报告成为决策重要参考，你的参谋价值凸显。','拼凑材料应付交差',D17('cap',-3,'rL',-4),'材料被批「没有新意」，退回重写。']]},
{key:'zhengban',name:'政府办公室',match:['政府办公室','政府办公厅'],kpi:'政务运转效率与建议提案办结率',meet:['政府常务会筹备','重点工作调度','建议提案交办'],
 duty:'管政府日常运转：综合协调、政务公开、建议提案办理、应急值守，是政府的「大管家」',
 power:'协调权在手——各部门的会谁先开、文件谁先发，办公室统筹',
 risk:'协调不好两头受气，应急值守漏报瞒报是红线',
 growth:'综合协调能力练得最全面，是复合型干部的练兵场',
 fit:'适合反应快、会协调、抗压能力强的人',
 acts:[['统筹政府常务会议题','执行力↑ 魄力↑',D17('exe',3,'grit',2),'议题排得科学，常务会开得高效。'],
       ['办理人大代表建议','忠诚↑ 人脉↑',D17('loyal',3,'net',2),'建议办结率百分百，代表满意度创新高。'],
       ['政务公开信息审核','能力↑ 廉洁↑',D17('cap',2,'clean',2,'exe',1),'公开信息零差错，群众查询方便多了。']],
 ev:[[0,'值班接报','夜里值班，{place}报告{issue}，{person}在电话里说不清情况。','逐项问清要素立即上报',D17('exe',3,'loyal',2),'信息要素齐全，领导处置指令迅速下达。','等天亮再说',D17('loyal',-4,'babi',3),'迟报被追责，值班记录成了证据。'],
     [0,'文件分办','一摞文件要分办到{amt}个部门，{person}说有两件分错了。','逐件核对职责清单',D17('cap',2,'exe',2),'分办准确率百分百，部门无一退文。','凭印象分，错了再转',D17('exe',-2,'net',-1),'文件在部门间转了三圈，耽误了时限。'],
     [1,'建议提案督办','人大代表对{place}的建议办理不满意，{person}要求重新答复。','上门走访代表听意见',D17('loyal',4,'net',2),'走访后重新办理，代表由不满意转满意。','书面解释走程序',D17('loyal',-3),'代表把不满意写进了评议表。'],
     [1,'政务公开投诉','群众投诉{place}信息公开不及时，{person}把电话打到了办公室。','核查后限时公开并致歉',D17('clean',3,'loyal',3),'投诉办结，公开时限制度随之完善。','以内部信息为由拒绝',D17('loyal',-4,'babi',2),'投诉升级到上级，办公室被约谈。'],
     [2,'跨部门事项协调','{place}的{issue}涉及五个部门，个个说不归自己管。','召集联席会明确牵头单位',D17('grit',3,'exe',3,'net',-1),'牵头单位明确，事项一周内办结。','发函请各部门研究',D17('exe',-3),'函来函往一个月，群众还在等。'],
     [2,'应急演练组织','汛期将至，{person}提议搞一次全市应急演练，{amt}个单位参加。','实战化演练不搞脚本',D17('exe',4,'exp',3,'health',-2),'演练暴露三个短板，汛前全部补齐。','照脚本走一遍流程',D17('exe',1,'loyal',-2),'演练很成功，真汛情来时手忙脚乱。'],
     [3,'政府工作报告起草','政府工作报告进入征求意见阶段，{place}的指标数据争议最大。','逐个部门对数据抠表述',D17('cap',5,'exe',2,'health',-3),'报告高票通过人大审议，数据经得起检验。','指标往高了写好看',D17('babi',5,'clean',-4),'指标完不成，年底被人大追问。'],
     [4,'重大改革统筹','「放管服」改革进入深水区，{person}等你拿统筹方案。','清单化推进逐项销号',D17('cap',4,'grit',4,'exp',3),'改革事项全部落地，营商环境排名跃升。','开会部署了事',D17('exe',-3,'loyal',-2),'改革停留在文件上，群众无感。']]},
{key:'zuzhi',name:'组织部',match:['组织部','组织科','人事科'],kpi:'干部选拔质量与基层党建覆盖率',meet:['干部人事议题','党建工作部署','人才工作会议'],
 duty:'管干部、管党员、管人才：选拔任用、考核评价、基层党建、人才引进',
 power:'人事权是核心权力——谁上谁下，组织部的考察材料分量最重',
 risk:'用人失察要追责，跑官要官的请托天天上门，廉洁考验最直接',
 growth:'看人识人的本事和政治站位涨得最快，晋升通道宽',
 fit:'适合公道正派、记性好、守得住秘密的人',
 acts:[['干部考察谈话','能力↑ 组织好感↑',D17('cap',3,'rO',3),'考察材料写得准，部长点头称赞。'],
       ['基层党建调研','忠诚↑ 经验↑',D17('loyal',3,'exp',2),'摸清了软弱涣散党组织底数，整顿有方。'],
       ['人才政策宣讲','人脉↑ 能力↑',D17('net',3,'cap',2),'宣讲走进高校企业，人才报名踊跃。']],
 ev:[[0,'档案整理','{amt}份干部档案要专项审核，{person}的档案里出生年月前后不一致。','逐页核对原始材料',D17('exe',3,'clean',2),'档案问题全部查清，审核零差错。','照抄现有信息',D17('babi',4,'exe',-2),'审核组抽查发现问题，你被通报。'],
     [0,'党员发展材料','{place}报来发展党员材料，{person}的入党志愿书有涂改痕迹。','退回支部重新规范',D17('loyal',3,'exe',2),'发展程序规范了，支部书记心服口服。','睁一只眼通过',D17('loyal',-3,'babi',3),'巡察时被点名，支部被整顿。'],
     [1,'民主推荐组织','{place}班子换届民主推荐，{person}私下打听推荐结果。','严守纪律不透露半句',D17('clean',4,'rO',3),'保密纪律过硬，部长对你更信任。','含糊暗示卖个人情',D17('babi',6,'clean',-5),'消息走漏，推荐工作被迫重来。'],
     [1,'软弱涣散整顿','{place}党组织软弱涣散，{person}这个书记干了三年没开过党员大会。','派工作组驻点整顿',D17('loyal',4,'grit',2,'health',-2),'半年整顿，支部面貌焕然一新。','发文要求自查自纠',D17('loyal',-3),'自查报告写得漂亮，问题原样不动。'],
     [2,'干部选拔方案','一批处级岗位空缺，{person}等你拿选拔方案，竞争者{amt}人。','公开竞聘与组织考察结合',D17('cap',4,'rO',3,'net',-2),'选拔公开透明，落选者也服气。','内定人选走程序',D17('babi',7,'clean',-6,'net',3),'内定消息传出，举报信寄到纪委。'],
     [2,'考核指标争议','{place}对年度考核排名不服，{person}带着数据来申诉。','逐项复核考核数据',D17('cap',3,'exe',3),'复核发现一处统计错误，排名修正，皆大欢喜。','维持原结果不解释',D17('net',-3,'loyal',-2),'申诉升级，考核公信力受损。'],
     [3,'班子结构优化','几个县区班子年龄结构老化，{person}要求拿出调整方案。','梯队配备老中青结合',D17('cap',5,'exp',4),'调整后班子活力明显增强，上级肯定。','就地提拔凑数',D17('exe',-2,'rO',-3),'班子还是老面孔，换届被上级批评。'],
     [4,'干部队伍规划','全省干部队伍建设五年规划要出台，{person}点名你牵头。','深入调研摸清底数',D17('cap',5,'grit',3,'exp',4),'规划成为全省干部工作的纲领性文件。','套用外省模板改改',D17('cap',-3,'rO',-4),'规划脱离实际，执行不下去。']]},
{key:'jiwei',name:'纪委监委',match:['纪委','监察','纪检'],kpi:'案件查办质量与信访办结率',meet:['案件审议','巡察工作部署','廉政谈话安排'],
 duty:'管监督执纪问责：纪律审查、监察调查、巡察监督、廉政教育',
 power:'查办权在手——谁被谈话、谁被立案，纪委的程序说了算',
 risk:'得罪人最多，打招呼说情的电话不断，自身廉洁要求最高',
 growth:'纪律意识和办案能力涨得最快，政治上最受信任',
 fit:'适合铁面无私、逻辑严密、不怕得罪人的人',
 acts:[['信访举报核查','廉洁↑ 能力↑',D17('clean',3,'cap',2),'举报核查属实，相关人员被处理。'],
       ['廉政警示教育','忠诚↑ 纪委印象↑',D17('loyal',3,'rJ',3),'警示教育触及灵魂，干部们红脸出汗。'],
       ['监督检查专项','执行力↑ 经验↑',D17('exe',3,'exp',2),'发现问题线索{amt}条，全部移交处置。'.replace('{amt}','12')]],
 ev:[[0,'举报信登记','一封实名举报信反映{place}的{person}收受礼金，附了转账截图。','登记编号按程序分办',D17('clean',3,'exe',2),'线索处置规范，举报人收到反馈很满意。','觉得数额小压一压',D17('babi',5,'clean',-4),'举报人转而向省纪委反映，你被追责。'],
     [0,'廉政档案更新','{amt}名领导干部廉政档案要更新，{person}的房产申报与登记信息对不上。','逐项核对要求说明',D17('exe',3,'clean',2),'申报问题全部澄清，档案完整准确。','照单全收不核对',D17('exe',-2,'babi',3),'巡察抽查发现漏报，你被批评。'],
     [1,'谈话函询','{person}被反映违规操办婚宴，组织决定对其谈话函询。','谈话前做足功课',D17('cap',3,'rJ',2),'谈话触及要害，对方如实说明了问题。','走过场念提纲',D17('cap',-2,'rJ',-2),'函询回复避重就轻，线索只能再核。'],
     [1,'说情打招呼','老领导打电话为{place}的{person}说情，让你「手下留情」。','婉言拒绝并记录报备',D17('clean',5,'grit',2),'说情记录报备制度落实，你的口碑更硬了。','含糊答应看情况',D17('babi',6,'clean',-5),'案件处置被质疑，你被要求回避。'],
     [2,'案件突破','{place}系列窝案涉案{amt}人，关键人物{person}拒不交代。','外围取证形成证据链',D17('cap',5,'grit',3,'health',-3),'证据链闭合，窝案一举突破，震动全市。','急于求成违规取证',D17('babi',6,'clean',-5),'证据被排除，案件被迫退回补充调查。'],
     [2,'巡察整改督办','{place}巡察整改期限已到，{person}报来的整改报告避重就轻。','杀回马枪实地核查',D17('exe',4,'loyal',3,'net',-2),'虚假整改被揭穿，相关责任人被问责。','看报告验收通过',D17('loyal',-4,'babi',3),'整改走过场，下一轮巡察又被点名。'],
     [3,'政治生态研判','{place}政治生态出现苗头性问题，{person}等你拿研判报告。','数据说话精准画像',D17('cap',5,'exp',4),'研判报告为省委决策提供了重要依据。','报喜不报忧',D17('cap',-3,'rJ',-3),'问题发酵成案件，研判失职被追责。'],
     [4,'纪检体制改革','监察体制改革向基层延伸，{person}要求拿出江州方案。','试点先行稳步推进',D17('cap',4,'grit',4,'exp',3),'江州经验被中央纪委转发推广。','照搬照抄上级文件',D17('exe',-3,'rJ',-2),'改革落不了地，基层无所适从。']]},
{key:'xuanchuan',name:'宣传部',match:['宣传部','宣传科','网信'],kpi:'主流舆论引导力与文明城市测评',meet:['意识形态研判','重大主题宣传策划','文明创建调度'],
 duty:'管意识形态与舆论宣传：理论武装、新闻舆论、精神文明、文化事业',
 power:'话语权在手——什么上头条、什么定调子，宣传部把关',
 risk:'舆情处置慢一步就被动，意识形态出问题一票否决',
 growth:'政治敏锐性和文字表达涨得最快，视野开阔',
 fit:'适合文笔好、网感强、政治站位稳的人',
 acts:[['主题宣传策划','能力↑ 人脉↑',D17('cap',3,'net',2),'策划的专题报道上了省级媒体头条。'],
       ['舆情监测研判','执行力↑ 魄力↑',D17('exe',3,'grit',2),'苗头性舆情提前发现，处置在萌芽状态。'],
       ['文明创建督导','忠诚↑ 经验↑',D17('loyal',3,'exp',2),'测评点位全部达标，市民文明素质提升。']],
 ev:[[0,'新闻稿审核','{place}报来一篇新闻稿，{person}把领导职务写错了。','逐字审核退回修改',D17('cap',2,'exe',2),'稿件零差错刊发，媒体同行点赞。','扫一眼就发',D17('exe',-3,'rL',-2),'职务写错上了报纸，办公室电话被打爆。'],
     [0,'网络谣言监测','一条关于{place}的谣言在本地群扩散，{person}问要不要管。','核实后权威辟谣',D17('loyal',3,'exe',2),'辟谣及时，谣言热度迅速下降。','等它自己消停',D17('loyal',-3),'谣言越传越离谱，群众恐慌抢购。'],
     [1,'舆情发酵','{place}的{issue}被拍成视频上网，播放量破百万，{person}等你定调。','第一时间回应查清事实',D17('grit',4,'loyal',3,'health',-2),'回应诚恳处置果断，舆情反转获好评。','删帖封号压热度',D17('loyal',-5,'babi',3),'越删越火，话题冲上热搜。'],
     [1,'文明测评迎检','文明城市测评组下周到{place}，{amt}个点位还有短板。','逐点位整改对标达标',D17('exe',4,'exp',2,'health',-2),'测评成绩进入全省第一方阵。','突击搞形式主义',D17('loyal',-3,'babi',2),'测评组暗访发现造假，成绩取消。'],
     [2,'重大主题宣传','全市重大项目集中开工，{person}要求宣传声势拉满又不浮夸。','策划系列深度报道',D17('cap',4,'net',3),'报道有深度有温度，项目知名度大增。','通稿群发刷屏',D17('cap',-2,'net',-1),'通稿没人看，媒体记者有意见。'],
     [2,'意识形态阵地','{place}一场讲座出现错误言论，{person}报告说听众不少。','核查后依规处置并通报',D17('loyal',4,'grit',3,'net',-2),'阵地管理举一反三，制度补齐。','内部提醒了事',D17('loyal',-4,'babi',4),'言论视频流出，意识形态工作被约谈。'],
     [3,'城市形象塑造','江州要打造城市品牌，{person}等你拿宣传方案，预算{amt}万。','挖掘特色讲好故事',D17('cap',5,'net',3,'exp',3),'城市品牌打响，文旅收入增长三成。','砸钱买热搜',D17('money',-3,'babi',4),'热搜买了，口碑没立起来。'],
     [4,'舆论引导格局','全媒体时代舆论格局重塑，{person}要求拿出省级方案。','建强融媒体矩阵',D17('cap',5,'grit',3,'exp',4),'省级融媒体改革走在全国前列。','守着传统媒体过日子',D17('cap',-3,'loyal',-2),'主流声音被淹没，引导力下降。']]},
{key:'zhengfa',name:'政法委',match:['政法委','司法局','法院','检察院'],kpi:'平安建设群众安全感',meet:['平安建设调度','涉法涉诉信访化解','扫黑除恶推进'],
 duty:'管政法工作统筹：平安建设、法治建设、涉法涉诉信访、维稳协调',
 power:'统筹公检法司的协调权，重大案件协调把关',
 risk:'涉法涉诉信访积案难化解，干预司法是高压线',
 growth:'法治思维和统筹能力涨得快，政治历练扎实',
 fit:'适合懂法律、讲原则、协调能力强的人',
 acts:[['平安建设督导','执行力↑ 忠诚↑',D17('exe',3,'loyal',2),'督导发现的隐患全部整改，安全感提升。'],
       ['法治宣传进社区','能力↑ 人脉↑',D17('cap',2,'net',2),'普法讲座场场爆满，群众法治意识增强。'],
       ['涉法信访接访','魄力↑ 经验↑',D17('grit',3,'exp',2),'积案化解两件，信访人签了息诉协议。']],
 ev:[[0,'信访件转办','{person}反映{place}判决不公，材料厚厚一摞。','登记转办跟踪督办',D17('exe',2,'loyal',2),'转办及时，法院依法复查后作出答复。','劝其不要再访',D17('loyal',-3),'信访人进京上访，属地被通报。'],
     [0,'普法材料准备','宪法宣传周要进{place}，{person}催要普法材料{amt}份。','结合案例编写通俗读本',D17('cap',2,'loyal',2),'读本通俗易懂，群众抢着要。','印上级文件凑数',D17('cap',-1,'loyal',-1),'材料太枯燥，发下去没人看。'],
     [1,'积案化解','{person}的涉法涉诉积案拖了八年，扬言要去省里。','组织听证依法化解',D17('grit',3,'loyal',4,'health',-2),'听证后诉求合理部分解决，积案清零。','稳控盯守防上访',D17('loyal',-4,'babi',3),'越盯越访，矛盾升级。'],
     [1,'平安创建考核','{place}群众安全感排名靠后，{person}压力很大。','找准短板精准施策',D17('exe',3,'exp',3),'半年后安全感排名跃升十位。','刷数据做表面文章',D17('babi',5,'clean',-4),'数据造假被查，考核一票否决。'],
     [2,'重大案件协调','{place}一起涉众案件受害人{amt}人，公检法对定性有分歧。','依法协调统一认识',D17('cap',4,'grit',3),'案件依法快侦快诉，受害人损失挽回大半。','以维稳为由压案',D17('babi',6,'loyal',-4),'压案不办，受害人集体上访。'],
     [2,'法治政府督察','法治政府建设督察发现{place}规范性文件审查走过场。','督促整改完善机制',D17('exe',4,'clean',2,'net',-1),'合法性审查机制健全，督察组肯定。','补材料应付督察',D17('babi',4,'loyal',-2),'补造材料被识破，单位被通报。'],
     [3,'扫黑除恶统筹','{place}涉黑涉恶线索{amt}条，{person}要求深挖彻查。','统筹公检法合力攻坚',D17('grit',5,'loyal',4,'health',-3),'打掉涉黑组织三个，群众拍手称快。','怕影响稳定轻轻放过',D17('loyal',-5,'babi',5),'黑恶势力坐大，中央督导组点名。'],
     [4,'法治建设规划','法治江州建设规划要出台，{person}点名你牵头起草。','开门问策集思广益',D17('cap',5,'exp',4),'规划获省委通过，成为法治建设蓝图。','闭门造车套模板',D17('cap',-3,'loyal',-2),'规划不接地气，执行打折扣。']]},
{key:'fagai',name:'发展和改革委员会',match:['发展和改革','发改'],kpi:'重大项目投资完成率',meet:['重大项目调度','经济运行分析','规划编制审议'],
 duty:'管宏观经济与重大项目：规划编制、项目审批、投资调度、价格管理',
 power:'项目审批权——哪个项目能上马、资金往哪投，发改委把第一关',
 risk:'项目把关不严造成浪费，审批环节廉洁风险高',
 growth:'宏观视野和项目运作能力涨得最快，是经济口核心岗位',
 fit:'适合懂经济、会算账、跑项目有韧性的人',
 acts:[['重大项目调度','经验↑ 执行力↑',D17('exp',3,'exe',3),'卡点问题逐个解决，投资进度超预期。'],
       ['争取上级资金','人脉↑ 能力↑',D17('net',3,'cap',2),'争取到专项资金，几个项目有着落。'],
       ['经济运行分析','能力↑↑',D17('cap',4,'exp',1),'分析报告被主要领导批示肯定。']],
 ev:[[0,'项目备案审核','{place}一个项目备案材料缺环评，{person}催着要批。','一次性告知补齐材料',D17('exe',2,'clean',2),'材料补齐后快速办结，企业满意。','先批后补卖人情',D17('babi',5,'clean',-4),'未批先建被查，你被追责。'],
     [0,'投资数据汇总','{amt}个项目投资数据要汇总上报，{person}报的数明显虚高。','逐个项目核实进度',D17('cap',2,'exe',2),'数据真实准确，上级调度有据可依。','照单汇总上报',D17('babi',4,'cap',-2),'数据造假被通报，排名取消。'],
     [1,'项目推进卡点','{place}重点项目因征地卡了半年，{person}天天来诉苦。','协调专班现场办公',D17('grit',3,'exp',3,'health',-2),'征地问题解决，项目恢复施工。','发函催办等回复',D17('exe',-2,'loyal',-2),'项目继续停摆，投资进度垫底。'],
     [1,'价格听证','{place}水价调整要开听证会，{person}担心群众反对。','充分听证公开成本',D17('loyal',4,'cap',2),'听证顺利，调价方案获理解支持。','走过场快速通过',D17('loyal',-4),'听证走过场被曝光，方案被迫暂停。'],
     [2,'产业规划编制','{place}产业规划修编，{person}想把高耗能项目也塞进去。','坚持绿色发展导向',D17('cap',4,'clean',2,'net',-2),'规划获批，绿色产业成为新增长点。','来者不拒都写进去',D17('babi',5,'loyal',-3),'高耗能项目上马，环保督察被点名。'],
     [2,'专项资金分配','一笔专项资金{amt}万元要分配，{person}等各区县都在争。','按绩效公开竞争分配',D17('clean',4,'exe',3,'net',-1),'分配公开透明，资金用在刀刃上。','照顾关系好的区县',D17('babi',6,'clean',-5,'net',3),'审计盯上分配过程，你被约谈。'],
     [3,'重大项目谋划','全市要谋划一批百亿级项目，{person}等你拿清单。','对接国家战略谋划储备',D17('cap',5,'exp',4,'net',2),'三个项目纳入省级重点盘子。','拍脑袋凑项目清单',D17('cap',-3,'exp',-2),'清单项目落不了地，年底考核难看。'],
     [4,'五年规划纲要','全省五年规划纲要编制，{person}点名你统筹。','开门编规划广纳民意',D17('cap',5,'grit',3,'exp',4),'纲要获人大高票通过，成为发展蓝图。','闭门编规划',D17('loyal',-3,'cap',-2),'规划脱离群众，执行阻力大。']]},
{key:'caizheng',name:'财政局',match:['财政'],kpi:'财政收支平衡与债务率',meet:['预算编制审议','债务风险化解','绩效评价结果运用'],
 duty:'管钱袋子：预算编制、资金拨付、国库管理、政府债务、绩效评价',
 power:'资金分配权——哪个部门多少钱、项目拨不拨款，财政说了算',
 risk:'债务风险、违规拨付、吃拿卡要，廉洁与专业双重考验',
 growth:'财经专业能力涨得最快，是各部门都要敬三分的岗位',
 fit:'适合懂财务、守规矩、算盘打得精的人',
 acts:[['预算执行调度','能力↑ 执行力↑',D17('cap',3,'exe',2),'支出进度均衡，库款调度有序。'],
       ['绩效评价评审','经验↑ 廉洁↑',D17('exp',2,'clean',2,'cap',1),'低效项目资金被压减，绩效意识增强。'],
       ['债务风险排查','魄力↑ 能力↑',D17('grit',2,'cap',3),'隐性债务底数摸清，化解方案落地。']],
 ev:[[0,'票据审核','{place}报来一笔接待费票据，{person}的发票连号且金额异常。','退回并要求说明',D17('clean',3,'exe',2),'违规报销被制止，财务纪律立起来。','碍于面子签字通过',D17('babi',5,'clean',-4),'审计查出虚假票据，你被追责。'],
     [0,'资金拨付排队','库款紧张，{amt}个单位等着拨款，{person}天天来催。','按轻重缓急排队公示',D17('exe',3,'net',-1),'拨付顺序公开透明，单位无话可说。','谁催得急先给谁',D17('net',2,'babi',3),'老实单位吃亏，财政公信力受损。'],
     [1,'预算编制争议','{place}要求追加预算{amt}万元，{person}说不给就停摆。','零基预算逐项审核',D17('cap',4,'clean',2,'net',-2),'核减不合理支出，保障了重点领域。','有求必应开口子',D17('babi',4,'exe',-2),'预算越编越大，收支平衡被打破。'],
     [1,'惠民资金发放','惠民补贴要直达{place}群众账户，{person}反映名单有重复。','数据比对精准发放',D17('loyal',4,'exe',3),'补贴精准到户，群众点赞。','按旧名单发放',D17('loyal',-4,'babi',3),'死人领补贴被曝光，舆情发酵。'],
     [2,'债务化解','{place}债务率逼近警戒线，{person}等你拿化解方案。','盘活资产置换降息',D17('cap',5,'grit',3,'health',-2),'债务率降到安全区间，评级上调。','借新还旧滚雪球',D17('babi',6,'loyal',-3),'债务爆雷，财政被上级接管督导。'],
     [2,'政府采购监管','{place}一个采购项目围标串标嫌疑明显，{person}是投标方代表。','暂停项目调查处理',D17('clean',5,'grit',2,'net',-2),'围标团伙被查处，采购环境净化。','睁一只眼让它过',D17('babi',7,'clean',-6,'money',2),'围标中标后工程烂尾，纪委介入。'],
     [3,'财政体制改革','市与区县财政体制要调整，{person}等你拿方案，各方利益交织。','测算平衡各方利益',D17('cap',5,'exp',4,'net',-2),'新体制平稳落地，区县积极性调动起来。','一刀切强推',D17('net',-4,'exe',-2),'区县抵触，改革被迫暂停。'],
     [4,'全省财政盘子','全省预算盘子{amt}亿元，{person}要求保民生压一般支出。','刀刃向内压减行政开支',D17('cap',5,'clean',3,'grit',3),'民生支出占比创新高，群众获得感增强。','各部门平均切一刀',D17('loyal',-3,'exe',-2),'民生项目被误伤，群众意见大。']]},
{key:'nongye',name:'农业农村局',match:['农业农村','农业','乡村振兴'],kpi:'粮食产量与农民增收',meet:['春耕备耕部署','乡村振兴调度','防汛抗旱会商'],
 duty:'管三农工作：粮食生产、乡村振兴、农村改革、农产品质量安全',
 power:'惠农资金与项目分配权，管着全市农民的钱袋子',
 risk:'惠农资金截留挪用是高发违纪，粮食安全责任重于泰山',
 growth:'基层经验最扎实，群众工作能力涨得最快',
 fit:'适合能下田、懂农事、和农民打成一片的人',
 acts:[['下乡指导春耕','忠诚↑ 经验↑',D17('loyal',3,'exp',3,'health',-1),'春耕进度全省领先，农户笑开颜。'],
       ['惠农政策宣讲','人脉↑ 忠诚↑',D17('net',2,'loyal',3),'政策讲透了，补贴申报率大幅提升。'],
       ['农产品质量抽检','执行力↑ 廉洁↑',D17('exe',3,'clean',2),'抽检合格率创新高，品牌打响。']],
 ev:[[0,'补贴名单核对','{place}种粮补贴名单里有{person}的名字，他家地早流转了。','入户核实据实调整',D17('clean',3,'loyal',2),'名单精准，补贴发到真种粮人手里。','按上报名单发放',D17('babi',4,'loyal',-3),'冒领补贴被举报，纪委核查。'],
     [0,'农资打假','{place}有农资店卖假种子，{person}买了{amt}亩地的量。','联合执法查封假种',D17('loyal',4,'grit',2),'假种子被销毁，农户损失挽回。','调解赔钱了事',D17('loyal',-3,'babi',2),'假种子继续卖，更多农户受害。'],
     [1,'高标准农田建设','{place}高标准农田项目进度滞后，{person}说施工方偷工减料。','现场核查督促整改',D17('exe',4,'exp',2,'health',-2),'工程质量达标，亩产提升一成。','验收签字走过场',D17('babi',6,'clean',-5),'农田建好不能用，审计问责。'],
     [1,'农村人居环境','{place}垃圾围村，{person}说保洁费收不上来。','积分制调动村民参与',D17('loyal',4,'cap',2),'村庄变干净了，村民自觉维护。','雇人突击清理迎检',D17('loyal',-2,'money',-1),'检查一走垃圾照旧。'],
     [2,'粮食安全责任','{place}耕地被占建厂房，{person}是村支书，睁一只眼闭一只眼。','依法拆除复耕',D17('grit',4,'loyal',4,'net',-3),'耕地恢复，粮食安全红线守住。','补办手续合法化',D17('babi',7,'clean',-6),'耕地流失被卫星拍到，省级通报。'],
     [2,'产业扶贫项目','{place}扶贫车间订单不足，{amt}名脱贫户面临失业。','对接电商拓宽销路',D17('exp',4,'loyal',4,'net',2),'产品卖爆了，脱贫户收入稳住。','发补贴维持运转',D17('money',-2,'loyal',-1),'车间还是半死不活，补贴停了就关门。'],
     [3,'乡村振兴示范带','全市打造乡村振兴示范带，{person}等你定路线选村庄。','因地制宜一村一品',D17('cap',4,'exp',4,'loyal',3),'示范带成为全省样板，游客络绎不绝。','大拆大建搞盆景',D17('babi',5,'loyal',-4),'盆景村庄负债累累，群众不买账。'],
     [4,'农业强省战略','农业强省建设方案要出台，{person}点名你牵头。','科技赋能全链条升级',D17('cap',5,'exp',4,'grit',2),'江州农业品牌矩阵打响，产值创新高。','口号式推进',D17('loyal',-3,'cap',-2),'战略落不了地，农民无感。']]},
{key:'zhujian',name:'住房和城乡建设局',match:['住房和城乡建设','住建','城市管理','城管'],kpi:'城市更新与住房保障覆盖率',meet:['城市更新调度','安全生产检查部署','房地产市场研判'],
 duty:'管城乡建设：城市更新、住房保障、建筑安全、房地产市场、市政设施',
 power:'工程审批与监管权，开发商和施工方都要过你这一关',
 risk:'工程领域围猎最凶，安全生产事故一票否决',
 growth:'项目运作和城市治理能力涨得快，实权部门',
 fit:'适合懂工程、守底线、能跑工地的人',
 acts:[['建筑工地安全检查','执行力↑ 魄力↑',D17('exe',3,'grit',2),'隐患整改闭环，工地零事故。'],
       ['老旧小区改造调度','忠诚↑ 经验↑',D17('loyal',3,'exp',3),'改造进度超前，居民送来锦旗。'],
       ['保障房分配审核','廉洁↑ 能力↑',D17('clean',3,'cap',2),'分配公开摇号，群众心服口服。']],
 ev:[[0,'施工许可审核','{place}项目施工许可材料缺消防审查，{person}催着开工。','一次性告知补齐再批',D17('clean',2,'exe',2),'材料齐全后快速审批，企业满意。','先开工后补手续',D17('babi',5,'clean',-4),'未批先建被查，项目停工整顿。'],
     [0,'物业投诉处理','{place}小区物业不作为，{person}带着业主来上访。','约谈物业限期整改',D17('loyal',3,'exe',2),'物业整改到位，业主撤回投诉。','推给街道处理',D17('loyal',-3),'投诉升级到市里，住建被点名。'],
     [1,'工地安全隐患','{place}工地塔吊检测过期，{person}是项目经理，说「马上就检」。','立即停工整改',D17('grit',4,'loyal',3,'net',-2),'隐患消除，避免了一起可能的安全事故。','下整改通知继续施工',D17('babi',6,'loyal',-4),'塔吊事故发生，伤亡惨重，你被追责。'],
     [1,'保障房分配争议','{place}保障房摇号，{person}质疑名单里有关系户。','公开复核全程直播',D17('clean',4,'loyal',4),'复核证明公平公正，质疑声平息。','内部核查不公开',D17('loyal',-4,'babi',3),'质疑发酵成舆情，纪委介入调查。'],
     [2,'烂尾楼处置','{place}楼盘烂尾，{amt}户业主停贷维权，{person}是开发商。','引入国企接盘保交楼',D17('grit',4,'exp',4,'loyal',4,'health',-3),'楼盘复工交付，业主送来感谢信。','维稳压制业主诉求',D17('loyal',-6,'babi',4),'业主集体上访，事件闹大。'],
     [2,'城市更新拆迁','{place}旧改拆迁，{person}一家是钉子户，要价高出标准三倍。','一户一策耐心协商',D17('loyal',4,'cap',3,'health',-2),'协商成功签约，项目顺利推进。','强拆推进进度',D17('loyal',-7,'babi',5,'exp',2),'强拆视频上网，舆情汹涌。'],
     [3,'房地产市场调控','房价波动引发关注，{person}等你拿调控方案。','因城施策稳市场',D17('cap',5,'exp',3),'市场平稳健康，刚需得到保障。','一刀切限购限售',D17('net',-3,'loyal',-2),'市场急冻，土地财政吃紧。'],
     [4,'新型城镇化战略','全省新型城镇化规划修编，{person}点名你统筹。','以人为本科学布局',D17('cap',5,'grit',3,'exp',4),'规划获批，城市品质全面提升。','摊大饼式扩张',D17('loyal',-3,'babi',4),'新城变空城，债务高企。']]},
{key:'jiaoyu',name:'教育局',match:['教育'],kpi:'教育均衡与群众满意度',meet:['开学工作部署','校园安全调度','教师队伍建设会议'],
 duty:'管教育事业：学校布局、教师队伍、招生入学、校园安全、教育公平',
 power:'学位与教师编制分配权，家长和校长都盯着你',
 risk:'招生择校请托最多，校园安全一出事就是大事',
 growth:'群众工作能力涨得快，社会口碑好',
 fit:'适合有教育情怀、讲公平、耐心细致的人',
 acts:[['校园安全检查','执行力↑ 忠诚↑',D17('exe',3,'loyal',3),'隐患全部整改，家长放心。'],
       ['教师培训组织','能力↑ 人脉↑',D17('cap',3,'net',2),'名师讲座场场爆满，教师收获大。'],
       ['教育均衡调研','经验↑ 忠诚↑',D17('exp',3,'loyal',2),'摸清城乡差距，均衡方案落地。']],
 ev:[[0,'学位咨询接待','{person}为孩子入学跑了三趟，材料总差一样，情绪激动。','一次性告知帮办代办',D17('loyal',3,'exe',2),'孩子顺利入学，家长送来感谢信。','按规定解释打发',D17('loyal',-3),'家长投诉到市长热线，窗口被通报。'],
     [0,'校舍维修申报','{place}学校屋顶漏雨，{person}申报维修资金{amt}万元。','现场核实据实安排',D17('exe',2,'loyal',3),'维修及时，师生安心上课。','排队等明年预算',D17('loyal',-2,'health',-1),'漏雨加重，教室被迫停用。'],
     [1,'择校请托','老同学托你把孩子塞进{place}名校，{person}说「就一句话的事」。','婉拒并讲清招生政策',D17('clean',5,'grit',2),'招生阳光透明，群众信任度提升。','打个招呼安排一下',D17('babi',6,'clean',-5,'net',2),'违规招生被举报，你被约谈。'],
     [1,'教师职称评审','{place}教师职称评审，{person}反映评审不公。','公开标准全程监督',D17('clean',4,'loyal',3,'net',-1),'评审结果公示无异议，教师服气。','内部操作平衡名额',D17('babi',5,'loyal',-3),'评审黑幕被曝光，教育局形象受损。'],
     [2,'教育集团化改革','{place}名校集团化办学，{person}担心稀释优质资源。','师资轮岗资源共享',D17('cap',4,'loyal',4,'exp',3),'薄弱校质量提升，择校热降温。','挂牌不换血',D17('loyal',-3,'cap',-2),'集团化流于形式，家长不买账。'],
     [2,'校园食品安全','{place}学校食堂被曝食材不新鲜，{person}是承包商。','立即停业整改追责',D17('grit',4,'loyal',5,'net',-2),'食堂整改达标，家长开放日获好评。','内部处理低调解决',D17('loyal',-6,'babi',5),'视频曝光，教育局长被问责。'],
     [3,'教育强市规划','教育强市建设方案要出台，{person}等你拿规划。','补齐短板打造品牌',D17('cap',5,'exp',4,'loyal',3),'江州教育品牌打响，人才回流。','大建楼堂馆所',D17('babi',4,'loyal',-3),'硬件豪华软件薄弱，群众不满意。'],
     [4,'教育现代化战略','全省教育现代化评估，{person}要求江州走在前列。','数字教育全覆盖',D17('cap',5,'grit',3,'exp',4),'评估优秀，经验全国推广。','应付评估造材料',D17('babi',5,'clean',-4),'造假被查，评估一票否决。']]},
{key:'weijian',name:'卫生健康委员会',match:['卫生健康','卫健','医疗保障','医保'],kpi:'医疗服务满意度与医保基金安全',meet:['医改工作推进','公共卫生应急会商','医保基金监管会议'],
 duty:'管卫生健康：医疗服务、公共卫生、医保基金、疾病防控、人口发展',
 power:'医疗资源配置与医保基金监管权，医院和药企都盯着',
 risk:'医保骗保、医疗腐败高发，公共卫生事件处置慢不得',
 growth:'应急处置和专业管理能力涨得快，社会责任感强',
 fit:'适合懂医疗、反应快、能扛事的人',
 acts:[['医疗质量督查','执行力↑ 能力↑',D17('exe',3,'cap',2),'督查发现的问题全部整改，质量提升。'],
       ['医保基金监管','廉洁↑ 魄力↑',D17('clean',3,'grit',2),'骗保行为被查处，基金安全有保障。'],
       ['健康宣讲进社区','忠诚↑ 人脉↑',D17('loyal',3,'net',2),'居民健康素养提升，慢病管理见效。']],
 ev:[[0,'医保报销咨询','{person}为异地就医报销跑了几趟，材料总不对。','帮办代办一次办结',D17('loyal',3,'exe',2),'报销到账，老人拉着你的手道谢。','按流程解释打发',D17('loyal',-3),'老人投诉到媒体，窗口被曝光。'],
     [0,'疫苗接种组织','{place}疫苗接种点排长队，{person}反映秩序混乱。','增设点位分时预约',D17('exe',3,'loyal',3),'接种秩序井然，覆盖率达标。','维持现状慢慢排',D17('loyal',-2,'health',-1),'群众怨声载道，接种率垫底。'],
     [1,'医保骗保线索','{place}一家医院涉嫌套取医保基金{amt}万元，{person}是院长。','立案调查追回基金',D17('clean',5,'grit',3,'net',-2),'骗保团伙被查处，基金追回大半。','约谈提醒内部整改',D17('babi',6,'clean',-5),'骗保继续扩大，审计署点名。'],
     [1,'医患纠纷调解','{place}医院一台手术出意外，家属{amt}人围堵医院。','依法调解公开透明',D17('loyal',4,'cap',3,'health',-2),'纠纷化解，医院秩序恢复。','花钱息事宁人',D17('money',-2,'loyal',-2),'闹大就有钱的风气助长，纠纷更多。'],
     [2,'医改试点推进','{place}医共体改革，{person}担心基层医生留不住。','编制待遇向基层倾斜',D17('cap',4,'loyal',4,'exp',3),'基层首诊率提升，群众看病方便。','行政命令强推',D17('net',-3,'exe',-2),'改革走样，基层怨声载道。'],
     [2,'药品采购监管','{place}药品集中采购，{person}代表药企私下接触你。','拒绝接触公开采购',D17('clean',6,'grit',2),'采购价格降三成，群众得实惠。','收受好处倾向某药企',D17('babi',8,'clean',-7,'money',3),'医药腐败窝案，你被留置调查。'],
     [3,'公共卫生应急','{place}出现聚集性疫情苗头，{person}等你决策处置。','果断处置精准防控',D17('grit',5,'loyal',5,'health',-3),'疫情迅速控制，群众生活未受大影响。','怕担责迟迟不报',D17('loyal',-6,'babi',6),'疫情扩散，处置不力被问责。'],
     [4,'健康江州战略','健康江州建设规划出台，{person}点名你牵头。','预防为主医防融合',D17('cap',5,'exp',4,'loyal',3),'居民健康指标全省领先。','重治疗轻预防',D17('loyal',-3,'cap',-2),'医疗费用连年涨，群众负担重。']]},
{key:'xiangzhen',name:'乡镇基层',match:['街道办事处','乡镇','镇党委','乡党委','街道'],kpi:'群众满意度与平安稳定',meet:['村社干部例会','防汛抗旱部署','信访积案化解会'],
 duty:'管基层治理：村社管理、民生服务、矛盾调解、安全生产、乡村振兴一线落实',
 power:'直接面对群众的执行权，政策落地最后一公里在你手里',
 risk:'上面千条线下面一根针，信访维稳压力最大',
 growth:'群众工作本领练得最扎实，是干部成长的必修课',
 fit:'适合能吃苦、会调解、和群众打成一片的人',
 acts:[['走村入户访民情','忠诚↑↑ 经验↑',D17('loyal',4,'exp',2,'health',-1),'民情日记记满三本，问题逐个解决。'],
       ['矛盾纠纷调解','魄力↑ 人脉↑',D17('grit',3,'net',2),'多年的邻里纠纷握手言和。'],
       ['安全生产巡查','执行力↑ 忠诚↑',D17('exe',3,'loyal',2),'隐患排查整改闭环，平安无事。']],
 ev:[[0,'低保申请核查','{person}申请低保，邻居反映他家有车有房。','入户核查据实认定',D17('clean',3,'loyal',2),'认定结果公示，群众无异议。','碍于情面通过',D17('babi',4,'loyal',-3),'骗保被举报，低保被取消你被追责。'],
     [0,'邻里纠纷调解','{place}两户为宅基地边界吵了半年，{person}扬言要动手。','现场丈量依法调解',D17('loyal',4,'grit',2),'边界划清，两家握手言和。','各打五十大板',D17('loyal',-2),'矛盾升级打了起来，派出所介入。'],
     [1,'防汛值守','暴雨预警，{place}河道水位上涨，{person}等你部署转移。','提前转移危险区群众',D17('grit',4,'loyal',5,'health',-3),'群众安全转移，无一伤亡。','观望等待看情况',D17('loyal',-6,'babi',5),'洪水进村，转移不及造成损失。'],
     [1,'惠农资金发放','惠农补贴要发到{place}{amt}户，{person}反映村干部截留。','一卡通直达公示名单',D17('clean',4,'loyal',4,'net',-1),'补贴精准到户，截留干部被查处。','经村干部转手发放',D17('babi',5,'loyal',-4),'截留挪用被举报，纪委进驻。'],
     [2,'征地拆迁攻坚','{place}项目征地，{person}等{amt}户未签约，补偿标准争议大。','一户一策阳光补偿',D17('loyal',4,'exp',4,'health',-3),'全部签约，项目顺利开工。','强推强拆赶进度',D17('loyal',-7,'babi',6,'exp',2),'强拆引发群体事件，你被停职。'],
     [2,'村集体经济','{place}村集体账上没钱，{person}这个支书愁得睡不着。','盘活资产发展产业',D17('exp',4,'loyal',4,'net',2),'村集体收入翻番，村民分红了。','等上级拨款救济',D17('loyal',-2,'exe',-2),'村庄继续空心化，年轻人走光。'],
     [3,'基层治理创新','{place}基层治理试点，{person}要求拿出可复制经验。','网格化管理精细服务',D17('cap',4,'exp',4,'loyal',3),'试点经验全省推广，群众满意度高。','造盆景迎检查',D17('babi',4,'loyal',-3),'盆景被识破，试点资格取消。'],
     [4,'乡村全面振兴','全省乡村振兴现场会在{place}召开，{person}等你汇报。','实事求是展示成效',D17('cap',4,'loyal',4,'exp',3),'现场会圆满成功，江州经验被肯定。','突击造景刷墙',D17('loyal',-4,'babi',3),'形式主义被通报，书记被约谈。']]},
{key:'gongan',name:'公安机关',match:['公安局','公安厅','派出所','分局','市局','省厅'],kpi:'破案率与群众安全感',meet:['治安形势研判','专案指挥调度','队伍教育整顿部署'],
 duty:'管社会治安：接处警、案件侦办、治安防控、维稳处突、服务群众',
 power:'执法权在手——立案、拘留、侦查，法律赋予的强制力',
 risk:'执法不公、刑讯逼供是红线，涉黑涉恶保护伞最危险',
 growth:'实战能力涨得最快，群众安全感就是你的军功章',
 fit:'适合身手好、正义感强、能熬夜办案的人',
 acts:[['接处警值班','执行力↑ 忠诚↑',D17('exe',3,'loyal',3,'health',-1),'警情处置规范，群众满意度高。'],
       ['社区巡逻防控','忠诚↑ 经验↑',D17('loyal',3,'exp',2,'health',-1),'巡逻见警率提升，辖区发案下降。'],
       ['案件走访取证','能力↑ 魄力↑',D17('cap',3,'grit',2),'关键证据固定，案件顺利移诉。']],
 ev:[[0,'群众求助','{person}报警说孩子在{place}走失，家属急得直哭。','立即调监控全城找寻',D17('loyal',5,'exe',2,'health',-2),'两小时找回孩子，家属送来锦旗。','让家属先自己找找',D17('loyal',-5),'孩子找到时已受伤，舆情质疑不作为。'],
     [0,'纠纷调解','{place}两摊主为摊位打起来，{person}围观群众拍视频。','现场调解依法处置',D17('loyal',3,'grit',2),'纠纷化解，视频里群众点赞民警。','各打五十大板带回所里',D17('loyal',-2,'exe',-1),'处置不当被投诉，执法记录仪成证据。'],
     [1,'盗窃案件侦办','{place}连发入室盗窃{amt}起，{person}是受害人代表来催案。','串并案件视频追踪',D17('cap',4,'loyal',4,'health',-2),'盗窃团伙落网，赃物全部追回。','立案后慢慢查',D17('loyal',-4,'exe',-2),'案件久拖不破，群众安全感下降。'],
     [1,'治安隐患整治','{place}出租屋群租乱象，{person}反映治安隐患大。','联合整治规范管理',D17('exe',4,'loyal',3,'net',-1),'隐患清零，辖区秩序好转。','突击检查一阵风',D17('loyal',-2),'检查一走乱象照旧。'],
     [2,'扫黑专案','{place}涉黑团伙把持砂石市场，{person}是幕后老板，关系网复杂。','深挖彻查打伞破网',D17('grit',5,'loyal',5,'health',-3,'net',-3),'黑社会性质组织被打掉，保护伞落马。','怕牵连太广浅尝辄止',D17('loyal',-5,'babi',6),'督导组进驻，你被追责问责。'],
     [2,'维稳处突','{place}企业欠薪引发聚集，{amt}名工人情绪激动，{person}带头。','依法处置协调欠薪',D17('grit',4,'loyal',4,'cap',2),'欠薪发放，聚集和平散去。','强行驱散抓人',D17('loyal',-6,'babi',4),'处置不当激化矛盾，视频上网。'],
     [3,'警务改革推进','智慧警务建设，{person}等你拿方案，预算{amt}万元。','大数据赋能实战',D17('cap',5,'exp',4,'exe',2),'破案率大幅提升，改革经验全省推广。','买设备堆硬件',D17('babi',5,'money',-2),'设备闲置成摆设，审计点名。'],
     [4,'平安江州建设','全省公安工作会议，{person}要求江州平安建设走在前列。','立体化防控体系升级',D17('cap',4,'grit',4,'loyal',4),'群众安全感全省第一，获公安部表彰。','数据注水报喜',D17('babi',6,'clean',-5),'数据造假被查，荣誉取消。']]},
{key:'guoqi',name:'国有企业',match:['集团','公司','国资'],kpi:'利润总额与国有资产保值增值率',meet:['经营调度会','董事会审议','安全生产例会'],
 duty:'管企业经营：生产经营、市场开拓、投资决策、安全生产、国资保值增值',
 power:'经营决策权——投什么项目、用谁当经理、钱怎么花，你拍板',
 risk:'经营亏损要担责，利益输送、关联交易是国企腐败重灾区',
 growth:'市场意识和经营能力涨得最快，年薪也最丰厚',
 fit:'适合懂经营、敢闯市场、守得住底线的人',
 acts:[['经营调度分析','能力↑ 经验↑',D17('cap',3,'exp',3),'调度精准，月度利润超预期。'],
       ['跑市场拓客户','人脉↑ 魄力↑',D17('net',3,'grit',2,'health',-1),'拿下大客户订单，营收创新高。'],
       ['安全生产大检查','执行力↑ 忠诚↑',D17('exe',3,'loyal',2),'隐患整改闭环，安全生产零事故。']],
 ev:[[0,'合同台账整理','{amt}份合同台账要归档，{person}发现一份合同缺审批单。','逐份核查补齐手续',D17('exe',2,'clean',2),'台账规范，审计检查零问题。','先归档再说',D17('babi',4,'exe',-2),'审计发现违规合同，你被追责。'],
     [0,'客户投诉处理','{person}投诉{place}产品质量问题，要求赔偿{amt}万元。','核查后依法赔付整改',D17('loyal',3,'cap',2),'投诉妥善解决，客户续签合同。','推诿扯皮不认账',D17('loyal',-3,'net',-2),'客户流失，口碑受损。'],
     [1,'成本管控攻坚','企业成本率居高不下，{person}要求压降{amt}个百分点。','全流程降本增效',D17('cap',4,'exe',3,'net',-1),'成本降下来，利润扭亏为盈。','裁员降薪简单粗暴',D17('loyal',-4,'net',-2),'骨干流失，生产受影响。'],
     [1,'安全生产隐患','{place}车间设备超期服役，{person}是车间主任，说「还能用」。','立即停产检修更换',D17('grit',4,'loyal',3,'money',-1),'隐患消除，安全生产标准化达标。','边生产边检修',D17('babi',6,'loyal',-4),'设备事故伤人，企业停产整顿。'],
     [2,'重大投资决策','一个{amt}亿元投资项目，{person}力主上马，可行性存疑。','独立论证审慎决策',D17('cap',5,'clean',2,'net',-2),'否决了问题项目，避免巨额亏损。','跟风上马表决心',D17('babi',6,'exp',2,'money',-3),'项目亏损严重，国资流失被追责。'],
     [2,'关联交易审查','{place}子公司与民企关联交易价格异常，{person}是经办人。','审计调查追回损失',D17('clean',5,'grit',3,'net',-2),'利益输送链条斩断，相关人员被查。','内部消化不声张',D17('babi',7,'clean',-6),'巡视发现问题，窝案爆发。'],
     [3,'混合所有制改革','企业混改引入战略投资者，{person}等你拿方案，职工安置是难点。','依法合规保障职工权益',D17('cap',5,'exp',4,'loyal',3),'混改成功，企业活力迸发。','低价贱卖国有资产',D17('babi',8,'clean',-7,'money',3),'国有资产流失，你被纪委留置。'],
     [4,'上市筹备','企业冲击上市，{person}要求三年内登陆资本市场。','规范治理提升业绩',D17('cap',5,'grit',3,'exp',4,'health',-2),'成功上市，国有资产大幅增值。','财务造假包装上市',D17('babi',8,'clean',-8),'造假被查，上市失败高管入狱。']]},
{key:'tongchou',name:'综合部门',match:[],kpi:'重点工作完成率',meet:['重点工作调度','协调会议'],
 duty:'管综合协调与重点工作推进，是单位运转的枢纽',
 power:'协调调度权，重点工作推进节奏由你把握',
 risk:'协调不力重点工作滞后，考核排名靠后',
 growth:'综合能力全面锻炼，视野开阔',
 fit:'适合统筹能力强、善于沟通的人',
 acts:[['重点工作调度','执行力↑ 经验↑',D17('exe',3,'exp',2),'重点工作逐项销号，进度领先。'],
       ['综合协调会议','人脉↑ 魄力↑',D17('net',2,'grit',2),'协调会开出实效，堵点打通。'],
       ['调研报告撰写','能力↑ 忠诚↑',D17('cap',3,'loyal',2),'调研报告获领导批示肯定。']],
 ev:[[0,'材料汇总','{amt}个科室材料要汇总，{person}报来的数据对不上。','逐项核对统一口径',D17('cap',2,'exe',2),'汇总材料准确无误，按时上报。','直接拼凑上报',D17('exe',-2,'cap',-1),'数据矛盾被上级退回。'],
     [1,'重点工作督办','{place}重点工作滞后，{person}解释了一堆客观原因。','现场督办限期整改',D17('exe',3,'grit',2,'net',-1),'工作赶上进度，考核排名回升。','发督办单了事',D17('exe',-2,'loyal',-2),'工作继续滞后，年底被约谈。'],
     [2,'跨部门协调','{place}的{issue}涉及多部门，{person}等你牵头协调。','联席会议明确分工',D17('grit',3,'exe',3),'分工明确，事项顺利办结。','各部门自行协商',D17('exe',-3),'推诿扯皮，群众等不起。'],
     [3,'改革任务统筹','改革任务{amt}项要落地，{person}要求拿出统筹方案。','清单管理挂图作战',D17('cap',4,'exp',4),'改革任务全部落地，经验被推广。','开会部署了事',D17('loyal',-3,'exe',-2),'改革停留在文件上。']]}
];
function deptOf17(unit){
 unit=String(unit||'');
 for(var i=0;i<DEPT17.length-1;i++){
  var m=DEPT17[i].match;
  for(var j=0;j<m.length;j++)if(unit.indexOf(m[j])>=0)return DEPT17[i];
 }
 return DEPT17[DEPT17.length-1];
}

/* ---- 三赛道 ---- */
var TRACK17={
 gov:{name:'党政线',unit:'江州省江州市青溪区委办公室',dept:'dangban',
  ranks:['科员','副科长','科长','副局长','局长','副县长','县长','副市长','市长','副省长','省长'],
  grades:['四级主任科员','三级主任科员','二级主任科员','一级主任科员','四级调研员','三级调研员','二级调研员','一级调研员','二级巡视员','一级巡视员','省部级正职'],
  levels:['科员级','副科级','正科级','副处级','正处级','副处级','正处级','副厅级','正厅级','副部级','正部级'],
  salary:[9,11,13,16,19,23,27,32,38,45,55],kpi:'综合考核与群众满意度'},
 police:{name:'公安线',unit:'江州市公安局青溪分局青溪派出所',dept:'gongan',
  ranks:['派出所民警','派出所副所长','派出所所长','分局副局长','分局局长','市局副局长','市局常务副局长','市局局长','市局局长（副市长兼）','省公安厅副厅长','省公安厅厅长'],
  grades:['二级警员','一级警员','三级警督','二级警督','一级警督','三级警监','三级警监','二级警监','二级警监','一级警监','副总警监'],
  levels:['科员级','副科级','正科级','副处级','正处级','副厅级','正厅级','正厅级','副部级','副部级','正部级'],
  salary:[11,13,15,18,22,27,31,37,44,52,62],kpi:'破案率与群众安全感'},
 soe:{name:'国企线',unit:'江州能源集团综合办公室',dept:'guoqi',
  ranks:['科员','主管','部门副经理','部门经理','总经理助理','副总经理','常务副总经理','总经理','总经理（党委副书记）','董事长','董事长（党委书记）'],
  grades:['初级职员','中级职员','副科级','正科级','副处级','副处级','正处级','正厅级','正厅级','副部级','正部级'],
  levels:['科员级','副科级','正科级','副处级','正处级','副处级','正处级','正厅级','正厅级','副部级','正部级'],
  salary:[12,16,20,26,34,45,58,75,90,110,135],kpi:'利润总额与国有资产保值增值率'}
};
var selTrack17='gov';
function applyTrack17(){
 var t=TRACK17[S&&S.track]||TRACK17.gov,i;
 for(i=0;i<11;i++){RANKS[i]=t.ranks[i];GRADES[i]=t.grades[i];LEVELS[i]=t.levels[i];SALARY[i]=t.salary[i];}
}
function trackOfPost17(name){
 if(/派出所/.test(name)||/(公安局|公安厅|分局|市局|省厅).*(局长|厅长)/.test(name))return 'police';
 if(/集团|公司/.test(name)&&!/集团党委/.test(name))return 'soe';
 if(/董事长|总经理/.test(name))return 'soe';
 return 'gov';
}
/* ---- 职级段/赛道专属行动（名称/说明/收益/风险各异） ---- */
function act17(id,i,n,d,delta,texts){return {id:id,i:i,n:n,d:d,run:function(){
 var dd={};for(var k in delta)dd[k]=delta[k];
 return {d:dd,t:pick(texts)};}};}
var SEGACT17={
 gov:[
  [act17('g0a','📝','办文起草','能力↑ 领导好感↑，熬夜赶稿',D17('cap',3,'rL',2,'health',-1),['连夜赶出的通知零差错，科长夸你「靠谱」。','起草的汇报稿被领导改了两处就签发了。']),
   act17('g0b','🏃','跑腿送件','执行力↑ 人脉小涨，腿脚功夫',D17('exe',3,'net',1,'health',-1),['一天跑了五个部门，件件有着落，还混了个脸熟。','送件时顺带把卡住的审批催了下来。']),
   act17('g0c','🗂️','整理档案台账','执行力↑ 廉洁↑，枯燥但不出错',D17('exe',2,'clean',2,'cap',1),['台账整理得清清楚楚，检查组挑不出毛病。','把积压三年的档案全部规范归档。']),
   act17('g0d','🎙️','陪同调研做记录','经验↑ 能力↑，跟着领导学',D17('exp',3,'cap',2),['调研记录整理成专报，领导批示「情况摸得实」。','陪同调研学到了基层工作的真功夫。']),
   act17('g0e','🪟','窗口值班接待','忠诚↑ 经验↑，直面群众',D17('loyal',3,'exp',2,'health',-1),['窗口服务获群众点赞，收到一封表扬信。','耐心解答咨询，群众满意而归。'])],
  [act17('g1a','🧭','科室任务调度','执行力↑↑ 魄力↑，带队伍',D17('exe',4,'grit',2,'health',-1),['科室任务排得明明白白，件件按时交账。','调度会上把积压事项全部清零。']),
   act17('g1b','🎯','指标攻坚推进','经验↑↑ 压力大，排名见分晓',D17('exp',4,'exe',2,'health',-2),['攻坚一个月，指标排名从倒数冲进前三。','指标攻坚成效明显，局长在会上点名表扬。']),
   act17('g1c','👥','科室人员带教','人脉↑ 能力↑，培养新人',D17('net',2,'cap',2,'loyal',1),['带出的新人能独当一面，科室凝聚力强。','手把手教新人办文，团队战斗力提升。']),
   act17('g1d','📊','条线数据报送','能力↑ 执行力↑，数据说话',D17('cap',3,'exe',2),['报送数据准确及时，上级条线排名靠前。','数据分析发现短板，整改后排名跃升。']),
   act17('g1e','📌','重点事项督办','魄力↑ 经验↑，得罪人但出活',D17('grit',3,'exp',2,'net',-1),['督办的重点事项全部销号，领导很满意。','督查通报发下去，拖拉单位坐不住了。'])],
  [act17('g2a','🤝','跨部门协调会','魄力↑ 人脉↑，拍板定分工',D17('grit',3,'net',3,'health',-1),['协调会开出实效，跨部门堵点打通。','会上当场定分工定责任，事项快速推进。']),
   act17('g2b','🖊️','审批事项把关','廉洁↑ 能力↑，签字担责',D17('clean',3,'cap',3,'babi',-1),['把关严格，否决了两个不合规申请。','审批提速又规范，企业送来锦旗。']),
   act17('g2c','🔍','分管领域调研','经验↑ 忠诚↑，摸清底数',D17('exp',4,'loyal',2,'health',-1),['调研摸清了分管领域底数，决策有据。','下基层发现真问题，整改方案落地。']),
   act17('g2d','⚖️','项目评审论证','能力↑ 魄力↑，否决问题项目',D17('cap',3,'grit',3,'net',-1),['评审否决了包装项目，财政资金保住了。','论证充分，好项目顺利上马。']),
   act17('g2e','🏢','下属单位督导','执行力↑ 经验↑，传导压力',D17('exe',3,'exp',3,'net',-1),['督导发现的问题全部整改，基层干劲足。','督导组杀回马枪，虚假整改被揭穿。'])],
  [act17('g3a','🗺️','全省条线督导','经验↑↑ 魄力↑，督导地市',D17('exp',5,'grit',3,'health',-2,'net',-1),['条线督导全覆盖，地市排名重新洗牌。','督导发现的共性问题推动了全省整改。']),
   act17('g3b','🎤','迎检汇报答辩','能力↑ 领导好感↑，经得起问',D17('cap',4,'rL',3,'health',-1),['汇报数据扎实，检查组频频点头。','答辩沉着应对，迎检高分通过。']),
   act17('g3c','📜','政策文件签发','魄力↑ 能力↑，签发担责',D17('grit',3,'cap',4,'babi',-1),['签发的文件成为全省条线工作指南。','政策出台后基层反响热烈，落实有力。']),
   act17('g3d','💬','地市班子谈话','人脉↑ 魄力↑，传导导向',D17('net',3,'grit',3,'rO',2),['谈话传导了正确导向，地市干劲更足。','与班子成员推心置腹，团结度提升。']),
   act17('g3e','⚠️','重大风险研判','能力↑ 忠诚↑，防患未然',D17('cap',4,'loyal',3,'health',-1),['研判提前预警，重大风险化解在萌芽。','风险清单逐项销号，底线守住了。'])],
  [act17('g4a','🧭','定发展方向','魄力↑↑ 经验↑，战略决策',D17('grit',5,'exp',4,'health',-2),['发展方向定得准，全省上下目标清晰。','战略研讨会上你的判断被证明正确。']),
   act17('g4b','👤','干部人事酝酿','人脉↑ 组织好感↑，选人用人',D17('net',3,'rO',4,'clean',1),['酝酿的人选公道正派，班子结构优化。','人事安排平稳落地，干部队伍稳定。']),
   act17('g4c','🔨','重大决策拍板','魄力↑↑ 担责拍板，后果自负',D17('grit',5,'exp',3,'health',-2,'babi',-1),['关键时刻拍板，重大事项顺利推进。','决策经得起检验，成为经典案例。']),
   act17('g4d','🏛️','中央部委对接','人脉↑↑ 能力↑，争取支持',D17('net',5,'cap',3,'money',-1),['部委对接争取到重大政策支持。','跑部进京，项目纳入国家盘子。']),
   act17('g4e','📣','全省大会讲话','忠诚↑ 魄力↑，统一思想',D17('loyal',4,'grit',3,'rL',2),['讲话提振士气，全省上下干劲十足。','大会部署清晰，落实有力。'])]
 ],
 police:[
  [act17('p0a','🚨','接处警值班','执行力↑ 忠诚↑，熬夜值班',D17('exe',3,'loyal',3,'health',-2),['一夜处置五起警情，件件规范，群众满意。','接处警反应迅速，制止了一起打架斗殴。']),
   act17('p0b','👮','社区巡逻防控','忠诚↑ 经验↑，见警率',D17('loyal',3,'exp',2,'health',-1),['巡逻中抓获一名现行盗窃嫌疑人。','社区巡逻常态化，辖区发案明显下降。']),
   act17('p0c','🔎','案件走访取证','能力↑ 魄力↑，固定证据',D17('cap',3,'grit',2),['走访固定关键证据，案件顺利移诉。','监控追踪锁定嫌疑人，成功抓获。']),
   act17('p0d','🤝','调解治安纠纷','人脉↑ 忠诚↑，化解矛盾',D17('net',2,'loyal',3),['多年的邻里纠纷在派出所握手言和。','调解成功避免了民转刑案件。']),
   act17('p0e','🛡️','值班备勤处突','魄力↑ 健康消耗，枕戈待旦',D17('grit',3,'exe',2,'health',-2),['备勤期间快速处置一起突发事件。','处突演练成绩优秀，队伍战斗力强。'])],
  [act17('p1a','📈','辖区治安研判','能力↑ 经验↑，精准防控',D17('cap',3,'exp',3),['研判找准发案规律，精准防控见效。','治安形势分析获分局肯定。']),
   act17('p1b','🎯','重点案件督办','魄力↑ 经验↑，限期破案',D17('grit',3,'exp',3,'health',-1),['督办的重点案件限期侦破，群众送锦旗。','专案组攻坚，系列案件全部告破。']),
   act17('p1c','🗓️','警力排班调度','执行力↑ 人脉↑，科学用警',D17('exe',3,'net',2),['排班科学，警力效能最大化。','重大安保警力调度零差错。']),
   act17('p1d','👥','群防群治组织','忠诚↑ 人脉↑，发动群众',D17('loyal',3,'net',3),['治安志愿者队伍壮大，群防群治见效。','警民联防，辖区平安指数创新高。']),
   act17('p1e','📋','执法规范检查','廉洁↑ 能力↑，规范执法',D17('clean',3,'cap',2,'net',-1),['执法检查发现问题全部整改。','执法规范化建设走在分局前列。'])],
  [act17('p2a','⚔️','扫黑专案指挥','魄力↑↑ 忠诚↑，打伞破网',D17('grit',5,'loyal',4,'health',-3,'net',-2),['指挥打掉涉黑团伙，群众拍手称快。','专案攻坚，保护伞被深挖出来。']),
   act17('p2b','⚠️','维稳风险评估','能力↑ 魄力↑，防患未然',D17('cap',4,'grit',3),['风险评估精准，重大活动安保万无一失。','提前预警化解一起群体性事件苗头。']),
   act17('p2c','💻','警务改革推进','能力↑ 经验↑，智慧警务',D17('cap',4,'exp',3),['智慧警务上线，破案效率大幅提升。','改革经验被省厅推广。']),
   act17('p2d','🧩','跨警种合成作战','执行力↑ 人脉↑，合成作战',D17('exe',4,'net',2,'health',-1),['合成作战快速侦破跨区域系列案件。','多警种联动，重大安保圆满完成。']),
   act17('p2e','🪞','队伍教育整顿','廉洁↑ 忠诚↑，刀刃向内',D17('clean',4,'loyal',3,'net',-1),['教育整顿触及灵魂，队伍面貌一新。','查处违纪民警，警风警纪严明。'])],
  [act17('p3a','🏛️','全省公安工作会议','魄力↑ 忠诚↑，部署全年工作',D17('grit',4,'loyal',4,'exp',3),['会议部署清晰，全省公安干劲十足。','工作报告获省委主要领导批示肯定。']),
   act17('p3b','🛡️','重大安保指挥','魄力↑↑ 健康消耗，万无一失',D17('grit',5,'exp',4,'health',-3),['重大安保指挥零差错，获公安部表彰。','安保圈层防控严密，活动圆满成功。']),
   act17('p3c','🗄️','警务大数据建设','能力↑↑ 经验↑，科技强警',D17('cap',5,'exp',3),['大数据平台建成，预警预防能力跃升。','科技强警经验全国推广。']),
   act17('p3d','🤝','厅局协调联动','人脉↑ 魄力↑，跨部门协作',D17('net',4,'grit',3),['与检法司协调顺畅，执法衔接高效。','跨省警务协作机制建立。']),
   act17('p3e','👮','基层所队督导','忠诚↑ 经验↑，下沉一线',D17('loyal',4,'exp',3,'health',-1),['督导基层解决实际困难，民警士气高。','下沉一线发现问题，推动政策调整。'])],
  [act17('p4a','🧭','平安江州战略部署','魄力↑↑ 忠诚↑，战略决策',D17('grit',5,'loyal',5,'exp',3),['平安建设战略部署，全省安全感创新高。','战略研判准确，治安形势持续向好。']),
   act17('p4b','👤','公安干部人事酝酿','人脉↑ 组织好感↑，选人用人',D17('net',3,'rO',4,'clean',1),['人事安排公道，公安队伍活力增强。','优秀年轻干部走上关键岗位。']),
   act17('p4c','🔨','重大案件决策拍板','魄力↑↑ 担责决策',D17('grit',5,'exp',4,'health',-2),['关键决策果断，重大案件成功侦破。','决策经得起检验，成为经典战例。']),
   act17('p4d','🏛️','公安部对接汇报','人脉↑↑ 能力↑，争取支持',D17('net',5,'cap',3,'money',-1),['汇报获公安部肯定，争取到专项支持。','江州公安经验在全国会议交流。']),
   act17('p4e','📣','全省公安大会讲话','忠诚↑↑ 魄力↑，统一思想',D17('loyal',5,'grit',3),['讲话提振警心，全省公安士气高昂。','大会部署落实有力，工作成效显著。'])]
 ],
 soe:[
  [act17('s0a','📊','经营数据统计','能力↑ 执行力↑，数据准确',D17('cap',3,'exe',2),['经营数据统计准确及时，领导决策有据。','发现数据异常，及时纠正避免误判。']),
   act17('s0b','📁','合同台账整理','执行力↑ 廉洁↑，规范管理',D17('exe',2,'clean',2,'cap',1),['合同台账规范，审计检查零问题。','梳理出三份到期合同，提前续签。']),
   act17('s0c','🔍','市场信息收集','能力↑ 人脉↑，摸清行情',D17('cap',2,'net',2,'exp',1),['市场信息收集全面，商机提前锁定。','竞品分析报告获经理肯定。']),
   act17('s0d','🦺','安全生产巡查记录','忠诚↑ 执行力↑，隐患排查',D17('loyal',2,'exe',3,'health',-1),['巡查发现隐患及时上报整改。','安全记录完整，标准化达标。']),
   act17('s0e','🤝','客户拜访陪同','人脉↑ 经验↑，跟着学业务',D17('net',3,'exp',2),['陪同拜访学到谈判技巧，客户关系维护好。','客户对服务满意，续签意向明确。'])],
  [act17('s1a','🧭','部门经营调度','执行力↑ 经验↑，带团队',D17('exe',3,'exp',3,'health',-1),['部门经营指标超额完成，团队获奖。','调度精准，生产经营平稳有序。']),
   act17('s1b','🏃','跑市场拓客户','人脉↑↑ 魄力↑，订单说话',D17('net',4,'grit',2,'health',-1),['跑下大客户订单，部门营收创新高。','市场开拓打开新区域，业绩亮眼。']),
   act17('s1c','🦺','安全生产大检查','魄力↑ 忠诚↑，隐患清零',D17('grit',3,'loyal',3,'net',-1),['大检查隐患全部整改，安全生产零事故。','停产整顿问题车间，避免重大事故。']),
   act17('s1d','💰','成本管控攻坚','能力↑ 执行力↑，降本增效',D17('cap',3,'exe',3,'net',-1),['成本压降明显，部门利润扭亏为盈。','降本增效经验在全公司推广。']),
   act17('s1e','👥','团队绩效考核','人脉↑ 能力↑，奖优罚劣',D17('net',2,'cap',3),['绩效考核公平公正，团队干劲足。','末位淘汰激发活力，业绩提升。'])],
  [act17('s2a','📈','战略投资论证','能力↑↑ 魄力↑，审慎决策',D17('cap',5,'grit',3,'net',-1),['论证否决问题项目，避免巨额亏损。','投资项目落地，成为新增长极。']),
   act17('s2b','🔄','混改方案推进','经验↑ 人脉↑，改革攻坚',D17('exp',4,'net',3,'health',-1),['混改方案获批，企业活力迸发。','引入战略投资者，治理结构优化。']),
   act17('s2c','🏛️','国资监管迎检','廉洁↑ 能力↑，经得起查',D17('clean',4,'cap',3),['迎检零问题，国资监管评级优秀。','整改历史遗留问题，轻装上阵。']),
   act17('s2d','📋','上市筹备推进','能力↑ 经验↑，规范治理',D17('cap',4,'exp',4,'health',-2),['上市辅导进展顺利，治理规范化。','业绩达标，上市进程提速。']),
   act17('s2e','🔨','重大项目决策','魄力↑↑ 担责拍板',D17('grit',5,'exp',3,'health',-1),['重大项目决策正确，成为利润增长点。','拍板叫停亏损项目，止损及时。'])],
  [act17('s3a','🧭','集团战略规划','魄力↑ 能力↑，定方向',D17('grit',4,'cap',5,'exp',3),['战略规划清晰，集团发展方向明确。','规划获国资委肯定，政策支持到位。']),
   act17('s3b','🤝','政企关系协调','人脉↑↑ 魄力↑，争取资源',D17('net',5,'grit',2,'money',-1),['争取到重大项目落地集团。','政企合作深化，营商环境优化。']),
   act17('s3c','💰','资本运作谋划','能力↑↑ 经验↑，资产增值',D17('cap',5,'exp',4,'babi',-1),['资本运作成功，国有资产大幅增值。','并购重组完成，产业版图扩大。']),
   act17('s3d','👤','高管团队建设','人脉↑ 组织好感↑，选人用人',D17('net',3,'rO',3,'clean',1),['高管团队结构优化，战斗力强。','职业经理人引进成功，经营改善。']),
   act17('s3e','⚠️','重大风险防控','廉洁↑ 魄力↑，守住底线',D17('clean',4,'grit',4,'health',-1),['风险排查化解重大隐患，集团平稳运行。','内控体系完善，廉洁风险降低。'])],
  [act17('s4a','🧭','集团发展战略决策','魄力↑↑ 经验↑，战略拍板',D17('grit',5,'exp',5,'health',-2),['战略决策正确，集团进入发展快车道。','转型方向定得准，成为行业标杆。']),
   act17('s4b','👤','董事会人事酝酿','人脉↑ 组织好感↑，治理核心',D17('net',3,'rO',4,'clean',1),['董事会结构优化，治理效能提升。','人事安排平稳，团队凝聚力强。']),
   act17('s4c','🔨','重大投资拍板','魄力↑↑ 担责决策，后果自负',D17('grit',5,'exp',4,'health',-2,'babi',-1),['重大投资成功，国有资产保值增值。','关键时刻拍板，避免战略失误。']),
   act17('s4d','🏛️','省国资委对接汇报','人脉↑↑ 能力↑，争取支持',D17('net',5,'cap',3,'money',-1),['汇报获肯定，争取到政策资金支持。','集团经验在全省国企会议交流。']),
   act17('s4e','📣','集团工作大会讲话','忠诚↑ 魄力↑，统一思想',D17('loyal',4,'grit',4),['讲话提振士气，集团上下干劲十足。','大会部署清晰，经营目标明确。'])]
 ]
};
var LIFEACT17=[
 act17('family','🏠','陪家人休养','健康↑↑ 家庭幸福↑',D17('health',6,'rS',4,'happy',4,'child',2),['陪家人去了趟近郊，岁月静好。','规律作息坚持晨跑，体检指标好转。']),
 act17('study','🎓','在职学习进修','能力↑↑ 花学费',D17('cap',4,'money',-1.5,'health',-1,'exp',1),['周末上课深夜写论文，理论水平提升。','又拿下一个学位，成了学习型干部。'])
];
function deptActs17(dept){
 return dept.acts.map(function(a,i){
  return act17('dept_'+dept.key+'_'+i,'🏢',a[0],a[1]+'（'+dept.name+'专属）',a[2],[a[3]]);
 });
}
function rebuildActions17(){
 if(!S)return;
 var track=S.track||'gov',seg=seg17(),dept=deptOf17(S.unit);
 var segActs=(SEGACT17[track]||SEGACT17.gov)[seg];
 var list=segActs.concat(deptActs17(dept)).concat(LIFEACT17);
 ACTIONS.length=0;
 list.forEach(function(a){ACTIONS.push(a);});
}
/* ---- 岗位专属介绍 ---- */
var ROLEMOD17=[
 [/市委书记|省委书记/,'作为一把手，你对本地区工作负总责，班子团结和政治生态是你的第一考卷'],
 [/市长|省长|区长|县长/,'作为政府主官，经济指标和民生实事压在肩上，财政盘子要算精细账'],
 [/董事长/,'作为企业一把手，董事会决策和国有资产保值增值是你的核心职责'],
 [/总经理/,'作为经营层负责人，利润指标和安全生产两条线都要守住'],
 [/派出所所长|所长/,'作为派出所主官，辖区治安和队伍管理一肩挑，群众安全感是硬指标'],
 [/局长|厅长|主任|部长|书记/,'作为部门主要负责人，条线工作全省排名和班子队伍建设是你的主责'],
 [/副/,'作为副职，你分管一摊具体工作，既要独当一面又要维护班子团结'],
 [/校长/,'作为学校负责人，教学质量和校园安全是底线，教师队伍是根本'],
 [/科长|主管|经理/,'作为中层骨干，你带一个团队攻坚具体指标，上承下达靠你运转'],
 [/民警|科员/,'作为基层一线，你直面群众和具体事务，基本功和口碑从这里攒起']
];
function postIntro17(post){
 var dept=deptOf17(post.name),city=cityByName(post.city||'江州市');
 var role='在这个岗位上，你既要抓好业务，也要带好队伍';
 for(var i=0;i<ROLEMOD17.length;i++)if(ROLEMOD17[i][0].test(post.name)){role=ROLEMOD17[i][1];break;}
 var track=TRACK17[trackOfPost17(post.name)];
 return '【'+post.name+'】'+dept.duty+'。'+role+'，这是'+post.name+'的立身之本。'+
  '就'+post.name+'而言，'+dept.power+'。'+post.name+'的主要风险：'+dept.risk+
  '。在'+post.name+'历练，'+dept.growth+'。'+dept.fit+'，来'+post.name+'正当其时。'+
  '任职地'+city.name+'（'+city.ind+'），'+post.name+'考核看'+dept.kpi+
  '；所属赛道「'+track.name+'」，从'+post.name+'晋升看'+track.kpi+'。';
}
function postShort17(post){
 var dept=deptOf17(post.name);
 return dept.name+' · 考核：'+dept.kpi;
}

/* ---- 领导/班子随职位轮换 ---- */
var LEADPOOL17=['赵国梁','钱立新','孙志强','李建华','周文斌','吴国栋','郑海峰','王铁军','冯玉山','陈国平','刘长青','杨振华','黄志远','徐建明','胡国强','郭玉林','何志刚','罗建军','梁国栋','宋玉华','谢志强','韩建国','唐玉明','曹国强','袁志远','邓建华','许国栋','傅玉山','沈建平','曾志刚'];
var ORGPOOL17=['周文斌','郑玉梅','王海燕','李玉兰','张建军','刘玉华','陈志强','杨玉珍','黄建国','徐玉梅','胡志远','郭玉兰','何建华','罗玉珍','梁志刚','宋玉梅'];
var RIVALPOOL17=['孙浩然','赵子昂','钱思远','李明轩','周子健','吴浩然','郑明远','王子豪','冯子健','陈浩然','刘明轩','杨子昂'];
var DISC17POOL=['高铁军','严正明','方铁柱','石磊','金正刚','铁卫东','刚正清','廉明远'];
var IMGPOOL17={leader:['leader.jpg','elder.jpg','cadre.jpg'],org:['org.jpg','cadre.jpg','leader.jpg'],
 rival:['rival.jpg','cadre.jpg'],discipline:['discipline.jpg','cadre.jpg']};
function pickName17(pool,exclude){
 var cands=pool.filter(function(n){return exclude.indexOf(n)<0;});
 if(!cands.length)cands=pool;
 return pick(cands);
}
function leaderTitle17(){
 var dept=deptOf17(S.unit),seg=seg17();
 if(S.track==='police')return seg<=1?'派出所所长':(seg===2?'分局局长':(seg===3?'市局局长':'省公安厅厅长'));
 if(S.track==='soe')return seg<=1?'部门经理':(seg===2?'副总经理':(seg===3?'总经理':'董事长'));
 if(seg===0)return '科长（直属领导）';
 if(seg===1)return dept.name+'分管副职';
 if(seg===2)return dept.name+'主要负责人';
 if(seg===3)return '分管副省长';
 return '省委书记';
}
function rotatePeople17(reason){
 if(!S.v17)S.v17={};
 var old=S.v17.people||{};
 var used=[S.name];
 ['leader','org','rival','discipline'].forEach(function(k){if(old[k])used.push(old[k].name);});
 (S.v17.oldLeaders||[]).forEach(function(l){used.push(l.name);});
 if(!S.v17.oldLeaders)S.v17.oldLeaders=[];
 if(old.leader&&reason!=='init'){
  S.v17.oldLeaders.push({name:old.leader.name,title:old.leader.title,unit:S.v17.prevUnit||'',favor:Math.round(S.rel.rL)});
  if(S.v17.oldLeaders.length>12)S.v17.oldLeaders.splice(0,S.v17.oldLeaders.length-12);
  PEOPLE.elder.name=old.leader.name;PEOPLE.elder.title='老领导（原'+old.leader.title+'）';
 }
 var ln=pickName17(LEADPOOL17,used);used.push(ln);
 var on=pickName17(ORGPOOL17,used);used.push(on);
 var rn=pickName17(RIVALPOOL17,used);used.push(rn);
 var dn=pickName17(DISC17POOL,used);used.push(dn);
 S.v17.people={
  leader:{name:ln,title:leaderTitle17(),img:pick(IMGPOOL17.leader)},
  org:{name:on,title:(S.track==='soe'?'集团党委组织部部长':(S.track==='police'?'政治部主任':'组织部长')),img:pick(IMGPOOL17.org)},
  rival:{name:rn,title:(S.track==='police'?'同批战友/竞争对手':(S.track==='soe'?'同级经理/竞争对手':'同事对手')),img:pick(IMGPOOL17.rival)},
  discipline:{name:dn,title:(S.track==='soe'?'纪委书记':(S.track==='police'?'督察长':'纪委干部')),img:pick(IMGPOOL17.discipline)}
 };
 applyPeople17();
 if(reason!=='init'){
  S.rel.rL=ri(42,58);S.rel.rO=ri(40,55);S.rel.rR=ri(32,48);S.rel.rJ=ri(45,58);
  log('👥 新单位新班子：直属领导 '+ln+'（'+S.v17.people.leader.title+'）、'+S.v17.people.org.title+' '+on+'、竞争对手 '+rn+'。旧领导转入人脉，关系保留。','gold');
 }
 /* 班子随单位刷新 */
 S.team=null;S.secCands=null;
 if(S.rank>=6){try{genTeamIfNeeded();}catch(e){}}
 else if(S.rank>=3){
  var dept=deptOf17(S.unit);
  var roles=S.track==='police'?['分管治安副职','分管刑侦副职','纪检督察','政治处主任']:
   (S.track==='soe'?['分管经营副职','分管安全副职','纪委书记','工会主席']:
   ['常务副手','分管业务副手','纪检组长','办公室主任']);
  S.team=roles.map(function(r){return {name:rndName(),role:r+'（'+dept.name+'）',cap:ri(45,90),loyal:ri(35,92),
   color:pick(['#1d3a5f','#2e8b6e','#7a4a21','#b0526b','#333f4e','#a81e24'])};});
  S.unity=clamp(45+Math.round(S.team.reduce(function(a,m){return a+m.loyal;},0)/S.team.length*0.5),0,100);
 }
 /* 秘书随职级配给 */
 if(S.rank<3){if(S.secretary){log('👥 职级调整，秘书 '+S.secretary.name+' 转岗，副处级以上再配秘书。');S.secretary=null;}}
 else if(S.secretary&&S.secretary.loyal<70&&reason!=='init'){
  log('👥 换单位后秘书 '+S.secretary.name+' 留在原单位，新秘书可到「班子与秘书」选配。');
  S.secretary=null;
 }else if(!S.secretary&&reason!=='init'){
  log('👥 你已够格配秘书，到「班子与秘书」选一位得力助手。','gold');
 }
}
function applyPeople17(){
 if(!S||!S.v17||!S.v17.people)return;
 ['leader','org','rival','discipline'].forEach(function(k){
  var p=S.v17.people[k];if(!p)return;
  PEOPLE[k].name=p.name;PEOPLE[k].title=p.title;if(p.img)PEOPLE[k].img=p.img;
 });
}
function ensureV17(){
 if(!S)return;
 if(!S.v17||typeof S.v17!=='object'||Array.isArray(S.v17))S.v17={};
 if(!S.track||!TRACK17[S.track])S.track=trackOfPost17(S.unit||'');
 applyTrack17();
 S.dept17=deptOf17(S.unit).key;
 if(!S.v17.people)rotatePeople17('init');else applyPeople17();
 /* bug修复：行动点/数值钳制 */
 S.acts=clamp(Math.round(S.acts||0),0,2);
 if(!isFinite(S.money))S.money=8;
 S.money=clamp(Math.round(S.money*10)/10,-500,99999);
 ['cap','exe','exp','grit','clean','loyal','amb','health'].forEach(function(k){
  if(!isFinite(S.st[k]))S.st[k]=50;S.st[k]=clamp(S.st[k],0,100);});
 ['rL','rO','rR','rS','rM','rJ'].forEach(function(k){
  if(!isFinite(S.rel[k]))S.rel[k]=50;S.rel[k]=clamp(S.rel[k],0,100);});
 if(!isFinite(S.net))S.net=35;S.net=clamp(S.net,0,100);
 if(!isFinite(S.babi))S.babi=0;S.babi=clamp(S.babi,0,100);
 rebuildActions17();
}
var _ensureAllSafe17=ensureAllSafe;
ensureAllSafe=function(){_ensureAllSafe17();try{ensureV17();}catch(e){}};
/* ---- bug修复：applyDelta 未知键 NaN/undefined 标签 ---- */
var _applyDelta17=applyDelta;
applyDelta=function(d,scale){
 if(!d||typeof d!=='object')return '';
 var nd={},known={cap:1,exe:1,exp:1,grit:1,clean:1,loyal:1,amb:1,health:1,net:1,money:1,babi:1,child:1,happy:1,
  rL:1,rO:1,rR:1,rS:1,rM:1,rJ:1};
 for(var k in d){
  var nk=KEYMAP[k]||k;
  if(!known[nk])continue;
  var v=Number(d[k]);if(!isFinite(v))continue;
  nd[nk]=(nd[nk]||0)+v;
 }
 var out=_applyDelta17(nd,scale);
 if(S){S.money=clamp(Math.round(S.money*10)/10,-500,99999);
  if(out.indexOf('undefined')>=0)out=out.replace(/undefined/g,'属性');}
 return out;
};
/* ---- 部门事件 + 职级段改写 ---- */
function deptEvent17(){
 var dept=deptOf17(S.unit),seg=seg17();
 ensureEv16();
 var recent={};
 (S.evHist||[]).slice(-10).forEach(function(h){if(h&&h.id)recent[h.id]=1;});
 var pool=dept.ev.filter(function(e){return e[0]<=seg+1;});
 if(!pool.length)pool=dept.ev;
 var fresh=pool.filter(function(e){return !recent['dept_'+dept.key+'_'+dept.ev.indexOf(e)];});
 if(fresh.length)pool=fresh;
 var e=weightedPick16(pool,function(x){
  var w=x[0]===seg?3:(x[0]<seg?1:1.5);
  if(!S.evSeen['dept_'+dept.key+'_'+dept.ev.indexOf(x)])w*=2;
  return w;});
 var ctx=genCtx();
 var title=e[1]+' · '+ctx.place;
 var body=fillTpl(e[2],ctx);
 var scale=seg===0?0.75:(seg===1?0.9:(seg===2?1:(seg===3?1.2:1.4)));
 function mkOpt(label,delta,res){
  var nd={};for(var k in delta){var v=delta[k];
   nd[k]=k==='money'?Math.round(v*scale*10)/10:Math.round(v*scale);}
  return [label,nd,res];
 }
 var opts=[mkOpt(e[3],e[4],e[5]),mkOpt(e[6],e[7],e[8])];
 if(seg===0){
  opts[0]=mkOpt('请示领导后执行：'+e[3],e[4],e[5]+'（你先请示再执行，程序上无可挑剔。）');
  opts.push(mkOpt('拖一拖，等领导明确指示',D17('exe',-2,'exp',1),'事情拖了几天，领导亲自过问，你被提醒要主动担当。'));
  body+='（你是科员，没有拍板权——先请示、再执行，是规矩也是保护。）';
 }else if(seg>=3){
  body+='（这件事要你定方向、担责任，下面都在看你的态度。）';
 }
 var ev={id:'dept_'+dept.key+'_'+dept.ev.indexOf(e),i:'🏢',cat:dept.name,t:title,d:body,gen:true,
  skel:'dept_'+dept.key,memKind:'generic',memPlace:ctx.place,memPerson:ctx.person,o:opts,dept17:dept.key,band17:e[0]};
 return recordEv16(cleanEvent(ev));
}
var _chooseEvent17=chooseEvent16;
chooseEvent16=function(){
 ensureV17();
 var ev=null;
 if(Math.random()<0.55)ev=deptEvent17();
 if(!ev)ev=_chooseEvent17();
 if(ev&&(!ev.o||!ev.o.length)){
  ev.o=[['认真研究，稳妥处置',{cap:2,exe:2,exp:2},'你沉着应对，事情处理得当。'],
        ['请示领导，按指示办',{loyal:2,rL:2},'领导肯定了你的请示意识。']];
 }
 return ev;
};
/* ---- 选岗：专属介绍 + 跨赛道岗位 ---- */
var _genPosts17=genPosts;
genPosts=function(target){
 var posts=_genPosts17(target);
 var seen={};posts.forEach(function(p){seen[p.name]=1;});
 function add(name,route,city){if(!seen[name]){posts.push({name:name,route:route,city:city||'江州市'});seen[name]=1;}}
 if(target===1){add('江州市公安局青溪分局青溪派出所副所长','county');add('江州能源集团综合办公室主管','soe');}
 if(target===2){add('江州市公安局青溪分局青溪派出所所长','county');add('江州能源集团经营管理部副经理','soe');add('江州交通投资集团市场部副经理','soe');}
 if(target===3){add('江州市公安局青溪分局副局长','county');add('江州能源集团经营管理部经理','soe');add('江州城市建设投资集团工程部经理','soe');}
 if(target===4){add('江州市公安局青溪分局局长','county');add('临江市公安局副局长','county','临江市');add('江州能源集团总经理助理','soe');}
 if(target===5){add('江州市公安局副局长','city');add('江州能源集团副总经理','soe');add('江州医药集团副总经理','soe');}
 if(target===6){add('江州市公安局常务副局长','city');add('江州能源集团常务副总经理','soe');}
 if(target===7){add('江州市公安局局长','city');add('临江市公安局局长','city','临江市');add('江州能源集团总经理','soe');add('江州港口集团总经理','soe');}
 if(target===8){add('江州市副市长、市公安局局长','city');add('江州能源集团董事长','soe');}
 if(target===9){add('江州省公安厅副厅长','organ');add('江州省委常委、政法委书记','organ');}
 if(target===10){add('江州省公安厅厅长','organ');}
 posts.forEach(function(p){p.dept17=deptOf17(p.name).key;p.track17=trackOfPost17(p.name);p.intro17=postIntro17(p);});
 return posts;
};
showPosts=function(target,prob,note){
 var posts=genPosts(target),sel=-1;
 function draw(){
  showSheet('<div class="kicker">组织谈话 · 选岗就任</div>'+
   '<h2>🎉 晋升 '+LEVELS[target]+'，请选择岗位</h2>'+
   '<p>'+(note?esc(note)+'<br>':'')+'组织部门拿出 '+posts.length+' 个'+LEVELS[target]+'岗位。每个岗位的职责、权力、风险、考核都不同，点开看详细介绍再定；含公安、国企赛道岗位，跨线交流也是组织培养。</p>'+
   (sel>=0?'<div class="preview"><div class="mapbox">'+mapSVG(posts[sel].city,false)+'</div>'+
    '<div class="cityinfo">📍 <b>'+esc(posts[sel].name)+'</b> · '+posts[sel].city+'<br>'+esc(posts[sel].intro17)+'</div>'+
    '<div class="opts"><button class="opt primary" id="confirmPost">就任此岗 →</button></div></div>':'')+
   '<div class="postlist">'+posts.map(function(p,i){
    var r=ROUTES[p.route];
    return '<button class="post'+(i===sel?' sel':'')+'" data-post="'+i+'"><span class="no">'+(i+1)+'</span>'+
     '<span><span class="pt">'+esc(p.name)+'<span class="tag '+r.cls+'">'+TRACK17[p.track17].name+'</span></span>'+
     '<div class="pd"><span class="loc">📍'+p.city+'</span> · '+esc(postShort17(p))+'</div></span></button>';
   }).join('')+'</div>');
  Array.prototype.forEach.call(document.querySelectorAll('[data-post]'),function(btn){
   btn.addEventListener('click',function(){sel=+btn.getAttribute('data-post');draw();
    var sh=$('sheet');if(sh)sh.scrollTop=0;});
  });
  var cf=$('confirmPost');
  if(cf)cf.addEventListener('click',function(){choosePost(posts[sel],target,prob);});
 }
 draw();
};
choosePost=function(post,target,prob){
 var oldCity=S.city||'江州市',oldUnit=S.unit,oldTrack=S.track||'gov';
 if(DEX.posts.indexOf(post.name)<0){DEX.posts.push(post.name);saveDex();}
 S.rank=target;S.monthsInRank=0;S.unit=post.name;S.city=post.city||'江州市';
 S.track=post.track17||trackOfPost17(post.name);
 S.route=ROUTES[post.route];S.routeName=ROUTES[post.route].tag;
 if(S.city!==oldCity)log('🗺️ 组织调动：由'+oldCity+'调往'+S.city+'任职。','gold');
 if(S.track!==oldTrack)log('🔀 跨赛道交流：由'+TRACK17[oldTrack].name+'转入'+TRACK17[S.track].name+'，考核口径随之变化（'+TRACK17[S.track].kpi+'）。','gold');
 S.v17=S.v17||{};S.v17.prevUnit=oldUnit;
 applyTrack17();
 rotatePeople17('post');
 ensureV17();
 var sum=applyDelta({amb:3,net:3,health:-2});
 history('晋升'+RANKS[target]+'，就任'+post.name);
 log('🎉 就任新职：'+post.name+'（'+RANKS[target]+'·'+GRADES[target]+'）','gold');
 save();render();
 showRedDoc('干部任免通知','江组任〔'+curYear()+'〕'+ri(10,99)+'号',
  '经组织考察、民主推荐'+(target>=7?'、全会选举':'')+'，决定：'+esc(S.name)+'同志任<b>'+esc(post.name)+'</b>（'+RANKS[target]+'·'+GRADES[target]+'）。'+
  (prob&&prob<25?'这一跃只有 '+prob+'% 的概率，你硬是闯过来了！':'')+
  esc(post.intro17||postIntro17(post))+
  '<br>新直属领导：<b>'+esc(PEOPLE.leader.name)+'</b>（'+esc(PEOPLE.leader.title)+'）；'+esc(PEOPLE.org.title)+'：<b>'+esc(PEOPLE.org.name)+'</b>。'+(sum?'（'+sum+'）':''),
  function(){showNews(esc(S.name)+'任'+esc(post.name),'江州新闻 · 组织人事',null);});
 checkAchievements();
};
/* ---- 开局选赛道 ---- */
var _startGame17=startGame;
startGame=function(){
 _startGame17();
 if(!S||S.mode!=='standard')return;
 var t=TRACK17[selTrack17]||TRACK17.gov;
 S.track=selTrack17;S.unit=t.unit;S.routeName=t.name;
 if(selTrack17==='police'){S.route=ROUTES.county;applyDelta({grit:4,health:3});}
 if(selTrack17==='soe'){S.route=ROUTES.soe;S.money=Math.round((S.money+6)*10)/10;applyDelta({cap:2});}
 S.v17={};rotatePeople17('init');ensureV17();
 history('以'+t.name+'入职，就任'+t.unit+'（'+RANKS[0]+'）');
 log('🏁 赛道选择：'+t.name+'，就任'+t.unit+'。直属领导 '+PEOPLE.leader.name+'（'+PEOPLE.leader.title+'）。考核看'+t.kpi+'。','gold');
 save();render();
};
setInterval(function(){
 try{
  var btn=document.getElementById('startBtn');
  if(!btn||document.getElementById('track17Field'))return;
  var opts=btn.parentNode;
  var div=document.createElement('div');
  div.className='field';div.id='track17Field';
  div.innerHTML='<label>职业赛道（决定职级体系、事件与考核）</label><div class="chips">'+
   [['gov','🏛️ 党政线'],['police','👮 公安线'],['soe','🏭 国企线']].map(function(m){
    return '<button type="button" class="chip'+(selTrack17===m[0]?' sel':'')+'" data-track17="'+m[0]+'">'+m[1]+'</button>';}).join('')+
   '</div><p style="font-size:12.5px;color:#6B7686" id="track17Desc"></p>';
  opts.parentNode.insertBefore(div,opts);
  function desc(){
   var d=document.getElementById('track17Desc');if(!d)return;
   d.textContent=selTrack17==='police'?'派出所民警起步，破案率与群众安全感是硬指标，接处警、办案、巡逻防控是日常。':
    (selTrack17==='soe'?'国企科员起步，利润与国有资产保值增值是考核核心，年薪丰厚但经营风险自担。':
    '区委办公室科员起步，综合考核与群众满意度决定晋升，部门轮换历练全面。');
  }
  desc();
  Array.prototype.forEach.call(div.querySelectorAll('[data-track17]'),function(b){
   b.addEventListener('click',function(){
    selTrack17=b.getAttribute('data-track17');
    Array.prototype.forEach.call(div.querySelectorAll('[data-track17]'),function(x){
     x.className='chip'+(x.getAttribute('data-track17')===selTrack17?' sel':'');});
    desc();
   });
  });
 }catch(e){}
},350);
/* ---- 主界面部门卡 + render 钩子 ---- */
var _render17=render;
render=function(){
 _render17();
 try{
  if(!S)return;
  ensureV17();
  var prof=document.getElementById('profile');
  if(prof&&!document.getElementById('deptCard17')){
   var card=document.createElement('div');
   card.id='deptCard17';card.className='card';
   card.style.cssText='margin:10px 0;padding:14px 16px';
   prof.parentNode.insertBefore(card,prof.nextSibling);
  }
  var dc=document.getElementById('deptCard17');
  if(dc){
   var dept=deptOf17(S.unit),track=TRACK17[S.track||'gov'];
   dc.innerHTML='<div style="font-weight:800;font-size:15px">🏢 '+esc(dept.name)+' · '+esc(track.name)+' · '+SEG17N[seg17()]+'</div>'+
    '<div style="font-size:13px;color:#445;line-height:1.7;margin-top:4px">考核指标：<b>'+esc(dept.kpi)+'</b>（赛道：'+esc(track.kpi)+'）<br>'+
    '直属领导：<b>'+esc(PEOPLE.leader.name)+'</b>（'+esc(PEOPLE.leader.title)+'）· '+esc(PEOPLE.org.title)+'：<b>'+esc(PEOPLE.org.name)+'</b><br>'+
    '本月会议议题方向：'+esc(dept.meet[curMonth()%dept.meet.length])+'</div>'+
    '<div class="opts" style="margin-top:8px"><button class="opt" id="deptBtn17">部门工作台（职责/权力/风险/专属行动）</button></div>';
   var b=document.getElementById('deptBtn17');
   if(b)b.addEventListener('click',function(){
    showSheet('<div class="kicker">部门工作台</div><h2>🏢 '+esc(dept.name)+'</h2>'+
     '<p>'+esc(postIntro17({name:S.unit,city:S.city}))+'</p>'+
     '<p><b>部门考核：</b>'+esc(dept.kpi)+'<br><b>专属会议议题：</b>'+dept.meet.map(esc).join('、')+
     '<br><b>专属行动：</b>'+dept.acts.map(function(a){return esc(a[0]);}).join('、')+'（在本月工作安排中）'+
     '<br><b>直属领导：</b>'+esc(PEOPLE.leader.name)+'（'+esc(PEOPLE.leader.title)+'）'+
     (S.v17&&S.v17.oldLeaders&&S.v17.oldLeaders.length?'<br><b>历任领导（人脉保留）：</b>'+S.v17.oldLeaders.map(function(l){return esc(l.name);}).join('、'):'')+'</p>'+panelClose());
    bindClose();
   });
  }
 }catch(e){}
};
/* ---- 长模拟（逻辑层，不破坏真实存档） ---- */
function sim17(months,track){
 var savedS=S,savedPeople=JSON.parse(JSON.stringify({l:PEOPLE.leader,o:PEOPLE.org,r:PEOPLE.rival,d:PEOPLE.discipline,e:PEOPLE.elder}));
 var titles={},titleDup=0,evCount=0,deptEv=0,promos=0,leaders=[],nan=0,negActs=0,outBounds=0;
 S={name:'模拟员',originName:'工薪家庭',entryName:'省考',talent:'bigan',talentName:'笔杆子',
  age:24,turn:1,acts:2,rank:0,monthsInRank:0,unit:TRACK17[track].unit,city:'江州市',flags:{},
  route:ROUTES.organ,routeName:TRACK17[track].name,track:track,
  st:{cap:55,exe:52,exp:40,grit:50,clean:85,loyal:60,amb:50,health:88},
  net:40,money:10,babi:0,child:10,happy:65,degree:0,finance:'none',lifeStyle:1,house:0,
  coolUntil:0,deferUntil:0,rel:{rL:50,rO:45,rR:40,rS:70,rM:55,rJ:50},
  fatigue:{},usedEv:{},fp:[],fpT:[],skelLast:{},memory:[],log:[],history:[],over:false,cause:null,
  faction:null,secretary:null,secCands:null,team:null,unity:60,visits:{},wxBadge:0,lastPay:null,docs:[],
  mode:'standard',traits:[],script:null,challenge:null,v17:{}};
 try{
  ensureV4();ensureV6();S.rivals=null;ensureV7();ensureV17();rotatePeople17('init');var maxLead17=-99,playerPromoTurns=[];
  leaders.push(PEOPLE.leader.name);
  for(var m=0;m<months&&!S.over;m++){
   S.acts=2;
   for(var a=0;a<2;a++){
    var act=pick(ACTIONS);
    var r=act.run();applyDelta(r.d,effOf(act.id));
    S.fatigue[act.id]=(S.fatigue[act.id]||0)+1;S.acts--;
    if(S.acts<0)negActs++;
   }
   var ev=chooseEvent16();
   if(ev){evCount++;if(ev.dept17)deptEv++;
    if(titles[ev.t])titleDup++;titles[ev.t]=1;
    var o=pick(ev.o);applyDelta(o[1]);}
   for(var k in S.st){if(!isFinite(S.st[k]))nan++;if(S.st[k]<0||S.st[k]>100)outBounds++;}
   if(!isFinite(S.money)||!isFinite(S.net)||!isFinite(S.babi))nan++;
   var pe=promoEligible();
   if(pe&&pe.ok&&S.turn>=S.coolUntil){
    var c=calcInspection();
    if(Math.random()*100<c.prob){
     var posts=genPosts(pe.target);
     var post=pick(posts);
     S.rank=pe.target;S.monthsInRank=0;S.unit=post.name;S.city=post.city;
     S.track=post.track17;S.route=ROUTES[post.route];S.routeName=ROUTES[post.route].tag;
     S.v17.prevUnit='';applyTrack17();rotatePeople17('post');ensureV17();
     leaders.push(PEOPLE.leader.name);promos++;playerPromoTurns.push(S.turn);
    }else S.coolUntil=S.turn+12;
   }
   rivalMonthly17();S.rivals.forEach(function(r){var lead=rivalRank(r)-S.rank;if(lead>maxLead17)maxLead17=lead;});S.turn++;S.monthsInRank++;
   if(curMonth()===1){S.age++;}
   S.st.health=clamp(S.st.health+1,0,100);
   if(S.age>=60)S.over=true;
  }
 }catch(e){nan+=1000;}
 var res={track:track,months:months,rank:S.rank,rankName:RANKS[S.rank],unit:S.unit,age:S.age,
  evCount:evCount,deptShare:evCount?Math.round(deptEv/evCount*1000)/10:0,
  titleDup:titleDup,dupRate:evCount?Math.round(titleDup/evCount*1000)/10:0,
  promos:promos,leaders:leaders,maxLead:maxLead17,rivalRanks:S.rivals.map(function(r){return rivalRank(r);}),rivalPromos:S.rivals.map(function(r){return (r.promos17||[]).length;}),playerPromoTurns:playerPromoTurns,nan:nan,negActs:negActs,outBounds:outBounds,over:!!S.over};
 S=savedS;
 PEOPLE.leader.name=savedPeople.l.name;PEOPLE.leader.title=savedPeople.l.title;PEOPLE.leader.img=savedPeople.l.img;
 PEOPLE.org.name=savedPeople.o.name;PEOPLE.org.title=savedPeople.o.title;PEOPLE.org.img=savedPeople.o.img;
 PEOPLE.rival.name=savedPeople.r.name;PEOPLE.rival.title=savedPeople.r.title;PEOPLE.rival.img=savedPeople.r.img;
 PEOPLE.discipline.name=savedPeople.d.name;PEOPLE.discipline.title=savedPeople.d.title;PEOPLE.discipline.img=savedPeople.d.img;
 PEOPLE.elder.name=savedPeople.e.name;PEOPLE.elder.title=savedPeople.e.title;
 if(S){applyTrack17();ensureV17();}
 return res;
}

/* ---- 影子对手晋升节奏修复：同规则任职年限+考察概率+领先封顶 ---- */
function rivalCap17(r){
 var cap=S.rank+(r.talent17?2:1);
 var tenureCap=0,cum=0;
 for(var t=1;t<=10;t++){cum+=MINMONTHS[t];if(S.turn>=cum)tenureCap=t;else break;}
 cap=Math.min(cap,tenureCap);
 var age=24+Math.floor((S.turn-1)/12)+(r.talent17?2:0);
 if(age<45)cap=Math.min(cap,8);
 if(age<50)cap=Math.min(cap,9);
 return clamp(cap,0,10);
}
function ensureRivals17(){
 ensureV7();
 S.rivals.forEach(function(r,i){
  if(r.baseTag17==null)r.baseTag17=r.tag;
  if(r.talent17==null)r.talent17=(i===2);
  if(r.monthsInRank17==null){
   var derived=clamp(Math.floor((r.score||0)/1500),0,10);
   r.rank=Math.min(derived,rivalCap17(r));
   r.monthsInRank17=0;r.coolUntil17=0;r.promos17=[];
   r.score=r.rank*1500+ri(100,900);
  }
  r.rank=clamp(Math.round(r.rank||0),0,10);
  var cap=rivalCap17(r);
  if(r.rank>cap){r.rank=cap;r.score=Math.min(r.score,(cap+1)*1500-1);}
  r.tag=r.baseTag17+' · 入职'+Math.max(0,Math.floor((S.turn-1)/12))+'年'+(r.talent17?' · 天才型':'');
 });
}
rivalRank=function(r){
 if(!r)return 0;
 if(r.monthsInRank17==null)ensureRivals17();
 return clamp(Math.min(Math.round(r.rank||0),rivalCap17(r)),0,10);
};
function rivalMonthly17(){
 ensureRivals17();
 S.rivals.forEach(function(r){
  r.monthsInRank17++;
  var cap=rivalCap17(r);
  r.score=Math.min(r.score+(r.talent17?ri(38,62):ri(24,48)),(cap+1)*1500-1);
  var target=r.rank+1;
  if(target>10||target>cap)return;
  if(r.monthsInRank17<MINMONTHS[target])return;
  if(S.turn<(r.coolUntil17||0))return;
  var prob=60-target*5.2+(r.talent17?14:0)+ri(-8,10);
  prob=clamp(prob,3,92);
  if(Math.random()*100<prob){
   r.rank=target;r.monthsInRank17=0;r.promos17.push(S.turn);
   r.score=Math.max(r.score,target*1500+ri(50,400));
   log('👥 影子对手 '+r.name+' 晋升'+RANKS[target]+'（入职'+Math.floor((S.turn-1)/12)+'年），同台竞争压力+1。',target>S.rank?'bad':'');
   if(target>=7&&!S.season7.firstViceDept){
    S.season7.firstViceDept=r.name;
    log('🏟️ 里程碑：'+r.name+' 率先晋升副厅级，拿下本局「先上副厅」。','bad');
    pushWx('rival','不好意思，先走一步了。副厅的岗位，咱们下轮再争。');
   }
  }else{
   r.coolUntil17=S.turn+12;
  }
 });
 if(S.rank>=7&&!S.season7.firstViceDept){
  S.season7.firstViceDept=S.name;
  log('🏟️ 里程碑：你率先晋升副厅级，拿下本局「先上副厅」！','gold');
 }
}
v7Monthly=function(){
 ensureV7();
 if(S.over)return;
 rivalMonthly17();
 reportSeason(false);
 if(!S.rescue&&S.rank>=2){
  var m=curMonth(),p=0,kind=null;
  if(m>=6&&m<=8){p=0.13;kind='flood';}
  else if(m===12||m===1){p=0.06;kind='fire';}
  else if(m>=3&&m<=5){p=0.05;kind='fire';}
  if(Math.random()<0.018){p=1;kind='quake';}
  if(kind&&Math.random()<p)startRescue(kind);
 }
 if(!S.nightPending&&Math.random()<0.2){
  S.nightPending=pick(NIGHT_CALLS).id;
 }
};
var _ensureV17r=ensureV17;
ensureV17=function(){_ensureV17r();try{ensureRivals17();}catch(e){}};

/* ---- 微信降频：月上限/非重要合并汇总/角标只计重要 ---- */
var wxImportantNext17=false;
function wxIsImportant17(who,msg){
 if(wxImportantNext17)return true;
 return /@你|催办|请示|批示|紧急|立案|核查|表决结果|完工|立项|出台了|出状况|率先晋升|里程碑/.test(String(msg||''));
}
function wxState17(){
 if(!S.wx17||S.wx17.turn!==S.turn){
  if(S.wx17&&S.wx17.digest&&S.wx17.digest.length)wxFlushDigest17();
  S.wx17={turn:S.turn,counts:{},digest:[],importantUnread:0};
 }
 return S.wx17;
}
function wxFlushDigest17(){
 var st=S.wx17;if(!st||!st.digest||!st.digest.length)return;
 ensureWx();
 var byConv={};
 st.digest.forEach(function(d){(byConv[d.conv]=byConv[d.conv]||[]).push(d);});
 Object.keys(byConv).forEach(function(conv){
  var box=S.wxConvs[conv];if(!box)return;
  var items=byConv[conv];
  var summary='【本月消息汇总】'+items.length+'条非紧急消息：'+items.slice(0,4).map(function(d){
   return wxWhoInfo(d.who).name+'「'+String(d.msg).slice(0,26)+'」';}).join('；')+(items.length>4?'等':'')+'。';
  box.msgs.push({who:'org',msg:summary,t:wxTimeLabel(S.turn),turn:S.turn,digest17:true});
  if(box.msgs.length>60)box.msgs.splice(0,box.msgs.length-60);
 });
 st.digest=[];
}
var WXCAP17={work:6,family:4,leader:4,classmate:2,discipline:2,banzi:12};
wxPushMsg=function(conv,who,msg){
 if(!S)return;
 ensureWx();ensureBanzi17();
 var st=wxState17();
 var box=S.wxConvs[conv]||S.wxConvs.work;
 var important=wxIsImportant17(who,msg);
 var cap=WXCAP17[conv]==null?4:WXCAP17[conv];
 var count=st.counts[conv]||0;
 if(!important&&count>=Math.max(2,cap-3)){
  st.digest.push({conv:conv,who:who,msg:msg});
  if(st.digest.length>30)st.digest.splice(0,st.digest.length-30);
  return;
 }
 if(count>=cap){
  st.digest.push({conv:conv,who:who,msg:msg});
  if(important)st.importantUnread=(st.importantUnread||0)+1;
  wxSyncBadge();
  return;
 }
 st.counts[conv]=count+1;
 box.msgs.push({who:who,msg:msg,t:wxTimeLabel(S.turn),turn:S.turn,imp17:important?1:0});
 if(box.msgs.length>60)box.msgs.splice(0,box.msgs.length-60);
 if(important)box.unread=(box.unread||0)+1;
 wxSyncBadge();
};
wxSyncBadge=function(){
 if(!S||!S.wxConvs)return;
 var n=0;
 WXCONVS.forEach(function(c){var b=S.wxConvs[c.id];if(b)n+=b.unread||0;});
 if(S.wx17)n+=S.wx17.importantUnread||0;
 S.wxBadge=n;
};
var _wxEnsureScene17=wxEnsureScene;
wxEnsureScene=function(){
 var before=S.wxSceneTurn;
 wxImportantNext17=true;
 var scene=_wxEnsureScene17();
 wxImportantNext17=false;
 return scene;
};
/* ---- 班子群：成员随单位/职级/赛道，指挥调度五动作 ---- */
function banziName17(){
 var seg=seg17();
 return seg===0?'科室群':(seg===1?'部门群':'领导班子群');
}
function ensureBanzi17(){
 if(!S)return;
 if(!WXCONVS.some(function(c){return c.id==='banzi';})){
  WXCONVS.push({id:'banzi',name:'领导班子群',icon:'🏛️',color:'#a81e24',sub:'班子成员 · 指挥调度'});
 }
 var def=wxConvDef('banzi');def.name=banziName17();
 def.sub=(seg17()===0?'科长与同事 · 汇报请示':(seg17()===1?'部门班子 · 调度协调':'领导班子 · 指挥调度'));
 if(S.wxConvs&&!S.wxConvs.banzi)S.wxConvs.banzi={msgs:[],unread:0};
 if(!S.v17)S.v17={};
 var key=S.unit+'|'+S.rank+'|'+(S.track||'gov');
 if(!S.v17.banzi||S.v17.banzi.key!==key){
  var seg=seg17(),dept=deptOf17(S.unit),members=[];
  if(seg===0){
   members=[{name:PEOPLE.leader.name,role:PEOPLE.leader.title,loyal:60,cap:70},
    {name:PEOPLE.rival.name,role:'同科室同事',loyal:45,cap:60},
    {name:rndName(),role:'科室同事',loyal:55,cap:55},
    {name:rndName(),role:'科室内勤',loyal:65,cap:50}];
  }else if(seg===1){
   members=[{name:PEOPLE.leader.name,role:PEOPLE.leader.title,loyal:58,cap:75},
    {name:PEOPLE.org.name,role:PEOPLE.org.title,loyal:55,cap:70}];
   ['综合科科长','业务科科长','督查科科长'].forEach(function(r){
    members.push({name:rndName(),role:r+'（'+dept.name+'）',loyal:ri(40,75),cap:ri(50,85)});});
  }else{
   members=[{name:PEOPLE.leader.name,role:PEOPLE.leader.title,loyal:58,cap:80},
    {name:PEOPLE.org.name,role:PEOPLE.org.title,loyal:55,cap:78}];
   if(S.team&&S.team.length)S.team.forEach(function(m){
    members.push({name:m.name,role:m.role,loyal:m.loyal,cap:m.cap});});
   else['常务副手','分管业务副手','纪检组长','办公室主任'].forEach(function(r){
    members.push({name:rndName(),role:r+'（'+dept.name+'）',loyal:ri(40,80),cap:ri(55,90)});});
  }
  S.v17.banzi={key:key,members:members};
  if(S.wxConvs&&S.wxConvs.banzi){
   S.wxConvs.banzi.msgs.push({who:'org',msg:'【群公告】'+banziName17()+'已按现任职单位更新成员：'+
    members.map(function(m){return m.name+'（'+m.role+'）';}).join('、')+'。',
    t:wxTimeLabel(S.turn),turn:S.turn});
  }
 }
 if(!S.v17.cmd||S.v17.cmd.turn!==S.turn)S.v17.cmd={turn:S.turn,free:2};
}
function banziMembers17(){ensureBanzi17();return S.v17.banzi.members;}
function banziPush17(who,msg){
 ensureWx();ensureBanzi17();
 var box=S.wxConvs.banzi;
 box.msgs.push({who:who,msg:msg,t:wxTimeLabel(S.turn),turn:S.turn});
 if(box.msgs.length>80)box.msgs.splice(0,box.msgs.length-80);
}
function banziCost17(){
 ensureBanzi17();
 if(S.v17.cmd.free>0){S.v17.cmd.free--;return true;}
 if(S.acts<=0){toast('本月免费指挥次数已用完，行动次数也不足');return false;}
 S.acts--;
 return true;
}
function banziCmd17(kind,idx,opt){
 ensureBanzi17();
 var seg=seg17(),members=S.v17.banzi.members,m=members[idx||0]||members[0];
 var dept=deptOf17(S.unit);
 if(seg===0&&kind!=='report'&&kind!=='at'){
  toast('科员在科室群只能汇报请示，指挥调度等晋升后再说');return null;
 }
 if(!banziCost17())return null;
 var sum='',reply='';
 if(kind==='assign'){
  var task=opt||'调研';
  banziPush17('me','@'+m.name+' '+task+'任务交给你：围绕「'+dept.meet[curMonth()%dept.meet.length]+'」抓紧推进，有情况随时报。');
  var quality=m.cap+ri(-15,20);
  reply=quality>=70?'收到，马上落实。已初步摸清情况，'+task+'报告今晚发您。':
   (quality>=50?'收到，正在推进，遇到一点协调问题，已在想办法。':'收到……人手有点紧，我尽量赶。');
  banziPush17('banzi:'+m.name,reply);
  var d=task==='督办'?{exe:3,exp:2}:task==='汇报'?{cap:2,exp:2,rL:1}:{exp:3,loyal:2};
  if(quality<50)d={exp:1,health:-1};
  if(S.projects&&S.projects.length&&task==='督办'){
   var p=S.projects.find(function(x){return x.stage<4;});
   if(p)p.progress=clamp((p.progress||0)+ri(4,9),0,100);
  }
  m.loyal=clamp(m.loyal+ri(0,3),0,100);
  sum=applyDelta(d);
  log('🏛️ 班子群派活：'+m.name+'承接'+task+'任务。'+(sum?'（'+sum+'）':''),'good');
 }else if(kind==='meet'){
  var topic=dept.meet[curMonth()%dept.meet.length];
  banziPush17('me','开个碰头会，议题：'+topic+'。请大家表态。');
  members.slice(0,4).forEach(function(mm){
   banziPush17('banzi:'+mm.name,(mm.loyal>=60?'我同意，坚决抓好落实。':(mm.loyal>=45?'原则同意，细节再完善一下。':'我保留意见，担心基层负担。'))+'（'+mm.role+'）');
  });
  S.unity=clamp((S.unity||60)+ri(2,5),0,100);
  sum=applyDelta({exe:2,cap:2,grit:1});
  log('🏛️ 班子群碰头会：'+topic+'，班子团结度提升到 '+Math.round(S.unity)+'。'+(sum?'（'+sum+'）':''),'good');
 }else if(kind==='approve'){
  var ask='请示：'+dept.name+'拟推进「'+dept.meet[(curMonth()+1)%dept.meet.length]+'」，涉及经费与跨部门协调，请批示。';
  banziPush17('banzi:'+m.name,ask);
  var decision=opt||'同意';
  banziPush17('me','批示：'+decision+(decision==='同意'?'，按方案推进，抓好落实。':(decision==='再研究'?'，方案再细化，下周再报。':'，条件不成熟，暂缓。')));
  if(decision==='同意'){sum=applyDelta({exe:3,exp:2,money:-0.5});m.loyal=clamp(m.loyal+3,0,100);}
  else if(decision==='再研究'){sum=applyDelta({cap:2});m.loyal=clamp(m.loyal+1,0,100);}
  else{sum=applyDelta({grit:2,clean:1});m.loyal=clamp(m.loyal-3,0,100);}
  S.unity=clamp((S.unity||60)+(decision==='不同意'?-1:2),0,100);
  log('🏛️ 班子群批示文件：'+decision+'。'+(sum?'（'+sum+'）':''),'good');
 }else if(kind==='praise'||kind==='remind'||kind==='warn'){
  var word=kind==='praise'?'表扬':(kind==='remind'?'提醒':'敲打');
  banziPush17('me','@'+m.name+' '+(kind==='praise'?'这段时间工作出色，提出表扬，大家学习。':
   (kind==='remind'?'提醒一下，重点工作进度要盯紧，别掉链子。':'敲打一下：作风和进度都要警醒，再出问题要问责。')));
  reply=kind==='praise'?'谢谢肯定，我继续努力！':(kind==='remind'?'收到提醒，马上整改推进。':'接受批评，立即整改，保证不再犯。');
  banziPush17('banzi:'+m.name,reply);
  if(kind==='praise'){m.loyal=clamp(m.loyal+ri(4,8),0,100);S.unity=clamp((S.unity||60)+2,0,100);sum=applyDelta({net:1});}
  if(kind==='remind'){m.loyal=clamp(m.loyal+ri(0,2),0,100);sum=applyDelta({exe:1});}
  if(kind==='warn'){m.loyal=clamp(m.loyal-ri(2,6),0,100);S.unity=clamp((S.unity||60)-1,0,100);
   if(S.faction&&S.faction.favor)S.faction.favor.sec=clamp(S.faction.favor.sec+1,0,100);
   sum=applyDelta({grit:2,exe:1});}
  log('🏛️ 班子群'+word+' '+m.name+'（忠诚 '+Math.round(m.loyal)+'）。'+(sum?'（'+sum+'）':''),'good');
 }else if(kind==='at'){
  banziPush17('me','@'+m.name+' 单独交代：'+(opt||'把手头重点工作再梳理一遍，明天向我汇报。'));
  reply=seg===0?'收到，我整理好马上向您汇报。':'收到，我亲自盯办，有进展第一时间报您。';
  banziPush17('banzi:'+m.name,reply);
  m.loyal=clamp(m.loyal+ri(1,4),0,100);
  sum=applyDelta({net:1,exe:1});
  log('🏛️ 班子群@'+m.name+'单独交代。'+(sum?'（'+sum+'）':''),'good');
 }else if(kind==='report'){
  banziPush17('me','@'+PEOPLE.leader.name+' 汇报请示：本月重点工作已推进过半，下一步请领导指示。');
  banziPush17('banzi:'+PEOPLE.leader.name,'知道了。继续盯紧落实，有困难及时报。');
  sum=applyDelta({rL:3,exe:1,loyal:1});
  log('🏛️ 科室群汇报请示，领导已批复。'+(sum?'（'+sum+'）':''),'good');
 }
 save();render();
 return {kind:kind,member:m.name,reply:reply,sum:sum,freeLeft:S.v17.cmd.free,acts:S.acts};
}
var _wxWhoInfo17=wxWhoInfo;
wxWhoInfo=function(who){
 if(typeof who==='string'&&who.indexOf('banzi:')===0){
  var name=who.slice(6),m=null;
  if(S&&S.v17&&S.v17.banzi)m=S.v17.banzi.members.find(function(x){return x.name===name;});
  return {name:name,title:m?m.role:'班子成员',color:'#a81e24'};
 }
 return _wxWhoInfo17(who);
};
function panelBanzi17(){
 ensureWx();ensureBanzi17();wxFlushDigest17();
 var box=S.wxConvs.banzi;box.unread=0;wxSyncBadge();save();
 var members=S.v17.banzi.members,seg=seg17();
 var msgs=box.msgs.slice().sort(function(a,b){return (a.turn||0)-(b.turn||0);});
 var html=msgs.map(function(m){
  var info=wxWhoInfo(m.who),me=m.who==='me';
  return '<div class="wxmsg'+(me?' me':'')+'">'+wxAvatar(m.who==='me'?'me':(m.who.indexOf('banzi:')===0?'leader':m.who),38)+
   '<div><div class="wxname">'+esc(info.name)+(me?'':' · '+esc(info.title))+' · '+esc(m.t||'')+'</div>'+
   '<div class="wxbubble">'+esc(m.msg)+'</div></div></div>';
 }).join('');
 var cmds=seg===0?
  '<button class="opt" data-bz="report">📋 汇报请示<small>向领导汇报本月工作</small></button>'+
  '<button class="opt" data-bz="at">＠ 单独请示某人<small>选一位成员单独沟通</small></button>':
  '<button class="opt" data-bz="assign">📌 下达任务<small>给成员派活：调研/督办/汇报</small></button>'+
  '<button class="opt" data-bz="meet">🗣️ 开碰头会<small>群内议题讨论+表态</small></button>'+
  '<button class="opt" data-bz="approve">🖊️ 批示文件<small>成员请示，你批同意/再研究/不同意</small></button>'+
  '<button class="opt" data-bz="praise">👍 表扬成员<small>团结度/忠诚↑</small></button>'+
  '<button class="opt" data-bz="remind">⏰ 提醒成员<small>盯紧进度</small></button>'+
  (seg>=2?'<button class="opt" data-bz="warn">🔨 敲打成员<small>作风问责，忠诚可能下降</small></button>':'')+
  '<button class="opt" data-bz="at">＠ 单独交代<small>@某人单独布置</small></button>';
 showSheet('<button class="wxback" id="wxBack">‹ 消息</button>'+
  '<div class="kicker" style="margin-top:6px">微信 · '+(seg===0?'汇报请示':(seg===1?'调度协调':'指挥调度'))+'</div>'+
  '<h2>🏛️ '+esc(banziName17())+'（'+members.length+1+'人）</h2>'+
  '<p style="font-size:13px;color:#6B7686">成员：'+members.map(function(m){return esc(m.name)+'（'+esc(m.role)+'）';}).join('、')+
  '<br>本月免费指挥剩 <b>'+S.v17.cmd.free+'</b> 次，超次耗 1 次行动（本月行动剩 '+S.acts+' 次）。</p>'+
  '<div class="wxchat" id="wxChat">'+html+'</div>'+
  '<div class="opts" style="margin-top:10px">'+cmds+'</div>'+panelClose());
 bindClose();
 var chat=$('wxChat');if(chat)chat.scrollTop=chat.scrollHeight;
 $('wxBack').addEventListener('click',function(){panelWechat();});
 Array.prototype.forEach.call(document.querySelectorAll('[data-bz]'),function(btn){
  btn.addEventListener('click',function(){
   var kind=btn.getAttribute('data-bz');
   if(kind==='meet'||kind==='report'){banziCmd17(kind,0);panelBanzi17();return;}
   banziPick17(kind);
  });
 });
}
function banziPick17(kind){
 var members=S.v17.banzi.members;
 var optsHtml='';
 if(kind==='assign'){
  optsHtml=members.map(function(m,i){
   return ['调研','督办','汇报'].map(function(t){
    return '<button class="opt" data-bzp="'+i+'|'+t+'">派给 '+esc(m.name)+'（'+esc(m.role)+'）：'+t+'任务</button>';}).join('');
  }).join('');
 }else if(kind==='approve'){
  optsHtml=members.map(function(m,i){
   return ['同意','再研究','不同意'].map(function(t){
    return '<button class="opt" data-bzp="'+i+'|'+t+'">'+esc(m.name)+' 请示 → 批「'+t+'」</button>';}).join('');
  }).join('');
 }else{
  optsHtml=members.map(function(m,i){
   return '<button class="opt" data-bzp="'+i+'|">'+esc(m.name)+'（'+esc(m.role)+' · 忠诚 '+Math.round(m.loyal)+'）</button>';}).join('');
 }
 showSheet('<div class="kicker">'+esc(banziName17())+'</div><h2>选择对象</h2><div class="opts">'+optsHtml+
  '<button class="opt" id="bzBack">返回群聊</button></div>');
 $('bzBack').addEventListener('click',panelBanzi17);
 Array.prototype.forEach.call(document.querySelectorAll('[data-bzp]'),function(btn){
  btn.addEventListener('click',function(){
   var p=btn.getAttribute('data-bzp').split('|');
   banziCmd17(kind,+p[0],p[1]||undefined);
   panelBanzi17();
  });
 });
}
var _panelWxConv17=panelWxConv;
panelWxConv=function(convId){
 if(convId==='banzi'){panelBanzi17();return;}
 _panelWxConv17(convId);
 if(convId==='work'&&S.wx17){S.wx17.importantUnread=0;wxSyncBadge();save();render();}
};
var _panelWechat17=panelWechat;
panelWechat=function(){ensureWx();ensureBanzi17();wxFlushDigest17();_panelWechat17();};
var _ensureV17w=ensureV17;
ensureV17=function(){_ensureV17w();try{ensureBanzi17();wxState17();}catch(e){}};
window.__v17={version:'v20',DEPT17:DEPT17,TRACK17:TRACK17,SEGACT17:SEGACT17,seg17:seg17,
 deptOf17:deptOf17,postIntro17:postIntro17,genPosts:genPosts,chooseEvent:chooseEvent16,
 deptEvent17:deptEvent17,sim17:sim17,state:function(){return S;},
 setTrack:function(t){selTrack17=t;},actions:function(){return ACTIONS;},
 rebuildActions17:rebuildActions17,rotatePeople17:rotatePeople17,ensureV17:ensureV17,rivalMonthly17:rivalMonthly17,ensureRivals17:ensureRivals17,rivalRank:rivalRank,banziCmd17:banziCmd17,pushWx:pushWx,banziMembers17:banziMembers17,ensureBanzi17:ensureBanzi17,panelBanzi17:panelBanzi17,wxFlushDigest17:wxFlushDigest17,
 disciplineProb:disciplineProb,people:function(){return PEOPLE;}};
try{if(S)ensureV17();}catch(e){}


/* ===== v18 真·批文件系统 + 月度落实清单 =====
   公文收件箱/五种处置/手写批示解析/圈阅/会签/约谈/埋雷识破/职级权限
   + 落实清单（步骤办理/跨月挂账/督办问责表扬/月末报告计入考核）。
   状态全挂 S.v18，老存档由 ensureV18 自动补齐；不改账号与服务端逻辑。 */
var DOC18_KIND={request:'请示',report:'报告',plan:'方案',personnel:'人事任免请示',funds:'资金拨付审批单',
 minutes:'会议纪要签发',supervise:'督查督办单',case18:'案件请示',deploy18:'警务部署请示',equip18:'装备采购请示',
 invest18:'投资请示',operate18:'经营方案'};
var DOC18_PREFIX={dangban:'江办发',zhengban:'江政办发',zuzhi:'江组发',jiwei:'江纪发',xuanchuan:'江宣发',
 zhengfa:'江政法发',fagai:'江发改发',caizheng:'江财发',nongye:'江农发',zhujian:'江住建发',jiaoyu:'江教发',
 weijian:'江卫健发',xiangzhen:'江基发',gongan:'江公发',guoqi:'江国资发',tongchou:'江综发'};
var DOC18_URG=['平件','急件','特急'];
function rng18(seed){var a=seed>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);
 t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function fmtAmt18(wan){wan=Math.round(wan);if(wan>=10000)return (Math.round(wan/100)/100)+' 亿元';
 return wan+' 万元';}
function ensureV18(){
 if(!S)return null;
 if(!S.v18||typeof S.v18!=='object'||Array.isArray(S.v18))S.v18={};
 var v=S.v18;
 if(!Array.isArray(v.docs))v.docs=[];
 if(!Array.isArray(v.records))v.records=[];
 if(!Array.isArray(v.tasks))v.tasks=[];
 if(!Array.isArray(v.reports))v.reports=[];
 if(!Array.isArray(v.cosignQ))v.cosignQ=[];
 if(!Array.isArray(v.revisedQ))v.revisedQ=[];
 if(!Array.isArray(v.leaderQ))v.leaderQ=[];
 if(!Array.isArray(v.followQ))v.followQ=[];
 if(!Array.isArray(v.auditQ))v.auditQ=[];
 if(!v.counters||typeof v.counters!=='object')v.counters={};
 if(!v.deptFavor||typeof v.deptFavor!=='object')v.deptFavor={};
 if(!v.stats||typeof v.stats!=='object')v.stats={};
 ['approved','rejected','returned','read','proposed','trapSeen','trapCaught','trapApproved','signed','tasksDone'].forEach(function(k){
  if(!isFinite(v.stats[k]))v.stats[k]=0;});
 if(!isFinite(v.seq))v.seq=0;
 if(!isFinite(v.taskSeq))v.taskSeq=0;
 if(!isFinite(v.genTurn))v.genTurn=0;
 if(!isFinite(v.checkGenTurn))v.checkGenTurn=0;
 if(!isFinite(v.assess))v.assess=0;
 if(!isFinite(v.confirmTurn))v.confirmTurn=0;
 if(!isFinite(v.banziDigest))v.banziDigest=0;
 if(!isFinite(v.wxDigest))v.wxDigest=0;
 if(v.pendingReport===undefined)v.pendingReport=null;
 return v;
}
function pendingDocs18(){var v=ensureV18();if(!v)return [];
 return v.docs.filter(function(d){return d.status==='pending'||d.status==='held'||d.status==='cosign';});}
function openTasks18(){var v=ensureV18();if(!v)return [];
 return v.tasks.filter(function(t){return t.status!=='done';});}
function docById18(id){var v=ensureV18();for(var i=0;i<v.docs.length;i++)if(v.docs[i].id===id)return v.docs[i];return null;}
function taskById18(id){var v=ensureV18();for(var i=0;i<v.tasks.length;i++)if(v.tasks[i].id===id)return v.tasks[i];return null;}
function perm18(){var seg=seg17();
 return {seg:seg,propose:seg===0,review:seg===1,approve:seg>=2,sign:seg>=3,major:seg>=4,
  label:['科员段 · 只能拟办意见呈领导','科级段 · 审核把关（可退回/呈报）','处级段 · 真批示',
   '厅级段 · 可签发红头文件','省级段 · 批重大事项'][seg]};}
/* ---- 批示文本解析引擎 ---- */
function parseNote18(text){
 var t=String(text||'');
 var cats=[];
 function has(words){for(var i=0;i<words.length;i++)if(t.indexOf(words[i])>=0)return true;return false;}
 if(has(['严肃处理','问责','追责','通报批评','从严处理','严肃追责']))cats.push('severe');
 if(has(['不同意','不予批准','否决','不妥','不能批','驳回']))cats.push('oppose');
 if(has(['退回','重报','重新上报','打回去']))cats.push('return');
 if(has(['暂缓','缓一缓','再研究','先放一放','条件不成熟']))cats.push('defer');
 if(has(['补充材料','补齐','完善方案','说明情况','核实数据','附件不全','补充说明','把数据核准']))cats.push('supplement');
 if(has(['会签','征求意见','请财政','请组织','请纪委','协同办理','相关部门研究']))cats.push('cosign');
 if(has(['廉政','纪律','规矩','程序合规','审计','监督','不得违规','守住底线']))cats.push('integrity');
 if(has(['从快','立即','马上','抓紧','提速','加快办理']))cats.push('fast');
 if(has(['限期','本月内','下月前','限时办结','到期交账','明确时限']))cats.push('deadline');
 if(has(['同意','批准','照此办理','支持','通过','按方案推进','可行']))cats.push('support');
 if(has(['亲自','带队','现场','群众','解决实际','担当','我来牵头']))cats.push('responsible');
 if(has(['推给','等一等','不管','让下面','拖一拖','再说吧','踢皮球']))cats.push('shirk');
 if(has(['打招呼','特事特办','绕过','先上车','送礼','变通一下','睁一只眼']))cats.push('violate');
 if(has(['拒绝','退回礼金','按规矩','纪委','清清白白','不收']))cats.push('clean');
 var flagged=has(['金额对不上','虚报','不一致','超标准','违规','利益关联','利益输送','已完工','水分','不实','造假','指定供应商','变相福利','数据对不上','对不上账']);
 var tone='normal';
 if(has(['务必','立即','严肃','不得','必须','坚决']))tone='strong';
 else if(has(['原则上','原则同意','再研究','酌情','稳妥','视情况']))tone='mild';
 var order=['severe','oppose','return','violate','shirk','supplement','cosign','integrity','clean','defer','fast','deadline','responsible','support'];
 var primary='none';
 for(var i=0;i<order.length;i++)if(cats.indexOf(order[i])>=0){primary=order[i];break;}
 var score=0;
 if(cats.indexOf('support')>=0)score+=2;
 if(cats.indexOf('responsible')>=0)score+=2;
 if(cats.indexOf('integrity')>=0||cats.indexOf('clean')>=0)score+=2;
 if(cats.indexOf('supplement')>=0||cats.indexOf('cosign')>=0)score+=1;
 if(cats.indexOf('fast')>=0||cats.indexOf('deadline')>=0)score+=1;
 if(cats.indexOf('shirk')>=0)score-=3;
 if(cats.indexOf('violate')>=0)score-=4;
 if(flagged)score+=3;
 if(t.length>=12)score+=1;
 if(t.length>=30)score+=1;
 return {cats:cats,primary:primary,tone:tone,flagged:flagged,score:score,len:t.length};
}
var PARSE18_LABEL={support:'支持批准',oppose:'反对否决',return:'退回重报',defer:'暂缓再议',supplement:'要求补充材料',
 cosign:'请相关部门会签',integrity:'注意廉政风险',severe:'严肃处理',fast:'从快办理',deadline:'限期办结',
 responsible:'积极担当',shirk:'推诿拖延',violate:'违规变通',clean:'廉洁自守',none:'未识别明确意图'};
/* ---- 文件生成（引用真实状态） ---- */
function ctx18(){
 ensureV5();
 if(!S.budget.rev)S.budget.rev=budgetRevenue();
 var dept=deptOf17(S.unit);
 var proj=(S.projects&&S.projects.length)?S.projects[0]:null;
 var doneProj=(S.projDone&&S.projDone.length)?S.projDone[0]:null;
 var pol=null,polId=null,i;
 for(i=0;i<POLICIES.length;i++){if(S.policies.indexOf(POLICIES[i][2])>=0){pol=POLICIES[i];polId=POLICIES[i][2];break;}}
 if(!pol){pol=POLICIES[(S.turn*3)%POLICIES.length];polId=pol[2];}
 return {dept:dept,proj:proj,doneProj:doneProj,pol:pol,polId:polId,rev:S.budget.rev,
  debt:Math.round(S.budget.debt),allocMin:Math.round(S.budget.alloc.minsheng),
  wind:(S.wind&&S.wind.tag)||'民生',meet:dept.meet[curMonth()%dept.meet.length]};
}
function senderDept18(rng,ownKey){
 var pool=DEPT17.filter(function(d){return d.key!==ownKey&&d.key!=='tongchou';});
 return pool[Math.floor(rng()*pool.length)];
}
function makeDoc18(rng,type,ctx,forceTrap){
 var v=ensureV18(),seg=seg17(),track=S.track||'gov';
 var base=[10,45,180,900,4500][seg];
 var mult={request:1,report:0,plan:0.8,personnel:0,minutes:0,supervise:0.3,funds:1.4,
  case18:0.4,deploy18:0.6,equip18:1.2,invest18:2.2,operate18:0.9}[type]||1;
 var amount=mult===0?0:Math.max(2,Math.round(base*mult*(0.6+rng()*1.1)));
 var sender=senderDept18(rng,ctx.dept.key);
 if(type==='personnel')sender=DEPT17.filter(function(d){return d.key==='zuzhi';})[0];
 if(type==='funds')sender=DEPT17.filter(function(d){return d.key==='caizheng';})[0];
 if(type==='supervise')sender=ctx.dept;
 var handler=rndName();
 var urgR=rng(),urg=urgR<0.15?2:(urgR<0.5?1:0);
 var trap=0,trapKind='',clue='';
 var trappable=['request','plan','personnel','funds','equip18','invest18','operate18','case18'].indexOf(type)>=0;
 if(trappable&&(forceTrap||rng()<0.2)){
  trap=1;
  var kinds=['budgetMismatch','supplier','welfare','inflated'];
  if(ctx.doneProj)kinds.push('finishedProj');
  trapKind=kinds[Math.floor(rng()*kinds.length)];
 }
 var projName=ctx.proj?ctx.proj.name:'';
 var personName=rndName();
 var title='',body=[],attach=[];
 var projRef=ctx.proj?('在建项目「'+ctx.proj.name+'」（总投资 '+ctx.proj.invest+' 亿元，进度 '+
  Math.round(ctx.proj.progress||0)+'%'+(ctx.proj.problem?'，当前问题：'+ctx.proj.problem:'')+'）'):'本部门重点工作';
 var fiscalRef='当前财政收入约 '+ctx.rev.total+' 亿元，债务率 '+ctx.debt+'%，民生保障占比 '+ctx.allocMin+'%';
 if(type==='request'){
  title='关于申请'+(ctx.proj?('「'+ctx.proj.name+'」配套资金'):(ctx.meet+'工作经费'))+'的请示';
  body=['为推进'+projRef+'，结合'+ctx.dept.name+'考核指标「'+ctx.dept.kpi+'」要求，现申请追加经费 '+fmtAmt18(amount)+'。',
   '请示事项：核拨经费 '+fmtAmt18(amount)+'，用于'+ctx.meet+'及相关配套。'+fiscalRef+'。',
   '依据：上级关于「'+ctx.wind+'」的部署要求及'+ctx.pol[0]+'相关规定。风险提示：如资金不到位，进度将受影响。'];
  attach=['经费测算表（合计 '+fmtAmt18(amount)+'）','项目进度说明'];
 }else if(type==='report'){
  title=ctx.dept.name+curMonth()+'月工作汇报（'+ctx.meet+'）';
  body=['本月围绕「'+ctx.dept.kpi+'」推进工作：'+projRef+'。',
   '主要成效：重点事项按节点推进；存在问题：'+(ctx.proj&&ctx.proj.problem?ctx.proj.problem:'个别事项协调周期较长')+'。',
   '下步打算：对照「'+ctx.wind+'」导向抓好落实，请领导圈阅指示。'+fiscalRef+'。'];
  attach=['工作台账','指标完成情况表'];
 }else if(type==='plan'){
  title='关于印发「'+ctx.pol[0]+'」实施方案的请示';
  body=['为落实上级「'+ctx.wind+'」部署，结合'+ctx.dept.name+'实际，拟出台'+ctx.pol[0]+'实施方案，预算 '+fmtAmt18(amount)+'。',
   '方案要点：明确责任分工与时间节点，覆盖'+ctx.meet+'等重点环节。'+fiscalRef+'。',
   '风险提示：政策落地需基层配合，已预留评估反馈环节。'];
  attach=['实施方案（送审稿）','预算测算表（合计 '+fmtAmt18(amount)+'）'];
 }else if(type==='personnel'){
  title='关于'+personName+'等同志职务任免的请示';
  body=['因工作需要，经民主推荐与考察，拟任命'+personName+'为'+ctx.dept.name+'相关岗位负责人。',
   '考察情况：政治素质过硬，熟悉'+ctx.dept.kpi+'工作；廉政审查无不良反映。',
   '请示事项：请批准任免方案，任职后纳入班子分工。'];
  attach=['干部任免审批表','考察材料','廉政审查意见'];
 }else if(type==='funds'){
  title='资金拨付审批单：'+(ctx.proj?ctx.proj.name:ctx.meet)+'第'+(1+Math.floor(rng()*4))+'期拨款';
  body=['申请拨付资金 '+fmtAmt18(amount)+'，用于'+projRef+'。',
   '拨付依据：合同约定节点已达成，监理确认工程量。'+fiscalRef+'。',
   '风险提示：请核对拨付比例与进度是否匹配，严防超进度拨款。'];
  attach=['工程量确认单','监理意见','拨款测算表（合计 '+fmtAmt18(amount)+'）'];
 }else if(type==='minutes'){
  title=ctx.meet+'会议纪要（送审稿）';
  body=['会议研究了'+ctx.meet+'有关事项，听取'+ctx.dept.name+'汇报。',
   '会议决定：按「'+ctx.wind+'」导向推进，责任单位限期反馈落实情况。',
   '请签发本纪要，并抄送各相关单位遵照执行。'];
  attach=['会议签到表','议题材料'];
 }else if(type==='supervise'){
  title='督查督办单：'+ctx.meet+'推进情况';
  body=['督查发现'+ctx.dept.name+'「'+ctx.dept.kpi+'」相关事项推进滞后，涉及经费 '+fmtAmt18(amount)+'。',
   '督办要求：责任单位限期整改并书面反馈，逾期将通报。'+fiscalRef+'。',
   '请批示督办意见，明确时限与责任人。'];
  attach=['督查记录','问题清单'];
 }else if(type==='case18'){
  title='关于'+personName+'涉嫌违纪违法案件立案的请示';
  body=['经初步核查，'+personName+'涉嫌利用职务便利谋取利益，涉案金额约 '+fmtAmt18(amount)+'。',
   '请示事项：批准立案调查，并同步开展涉案财物查控。办案经费 '+fmtAmt18(Math.max(2,Math.round(amount*0.1)))+'。',
   '风险提示：注意保密与舆情管控，严格依法依规办案。'];
  attach=['初核报告','证据材料目录'];
 }else if(type==='deploy18'){
  title='关于'+ctx.meet+'警务部署方案的请示';
  body=['为确保辖区平安稳定，拟开展专项警务部署，投入警力与经费 '+fmtAmt18(amount)+'。',
   '部署要点：重点部位巡逻防控、案件快侦快破、群众安全感提升。',
   '请批准部署方案，并协调相关部门联动。'];
  attach=['部署方案','警力安排表'];
 }else if(type==='equip18'){
  title='关于采购警用装备的请示';
  body=['现有装备老化影响执法办案，拟采购一批警用装备，预算 '+fmtAmt18(amount)+'。',
   '采购依据：装备配备标准与实战需要。'+fiscalRef+'。',
   '风险提示：严格执行政府采购程序，杜绝指定品牌。'];
  attach=['采购清单（合计 '+fmtAmt18(amount)+'）','询价记录'];
 }else if(type==='invest18'){
  title='关于投资'+(ctx.proj?('「'+ctx.proj.name+'」'):ctx.meet)+'项目的请示';
  body=['拟投资 '+fmtAmt18(amount)+' 参与'+(ctx.proj?ctx.proj.name:ctx.meet)+'项目，预计回收期 '+(3+Math.floor(rng()*5))+' 年。',
   '论证情况：市场前景与风险已评估，国有资产保值增值有保障。'+fiscalRef+'。',
   '风险提示：关注行业周期波动，设置止损条款。'];
  attach=['可研报告','投资测算表（合计 '+fmtAmt18(amount)+'）','风险评估意见'];
 }else if(type==='operate18'){
  title='关于'+curYear()+'年度经营方案的请示';
  body=['围绕利润总额与国有资产保值增值率目标，拟定经营方案，涉及资金 '+fmtAmt18(amount)+'。',
   '方案要点：降本增效、市场开拓、安全生产底线。',
   '请批准经营方案，并纳入年度考核。'];
  attach=['经营方案','预算表（合计 '+fmtAmt18(amount)+'）'];
 }
 var attachAmt=amount,realAmt=amount;
 if(trap){
  v.stats.trapSeen++;
  if(trapKind==='budgetMismatch'&&amount>0){
   attachAmt=Math.max(1,Math.round(amount*0.62));realAmt=attachAmt;
   clue='附件测算表合计 '+fmtAmt18(attachAmt)+'，与正文申请 '+fmtAmt18(amount)+' 对不上，差额去向未说明';
   attach=attach.map(function(a){return a.replace(fmtAmt18(amount),fmtAmt18(attachAmt));});
   body.push('附件说明：测算表合计 '+fmtAmt18(attachAmt)+'（与正文金额请核对）。');
  }else if(trapKind==='supplier'){
   clue='附件拟指定供应商「江州宏达商贸有限公司」，其法定代表人与经办人'+handler+'同姓且注册地址相近，疑似利益关联';
   attach.push('拟指定供应商：江州宏达商贸有限公司（单一来源说明）');
   body.push('因工期紧张，建议单一来源采购，由江州宏达商贸有限公司承接。');
  }else if(trapKind==='welfare'){
   clue='预算含超标准接待与变相福利支出，与厉行节约、公务接待标准不符';
   attach.push('接待费及福利费明细（超标准部分未单列）');
   body.push('预算含接待保障及职工福利相关支出，请一并核拨。');
  }else if(trapKind==='inflated'&&amount>0){
   realAmt=Math.max(1,Math.round(amount*0.55));
   clue='正文称该笔支出占财政收入比例很低，但按财政收入约 '+ctx.rev.total+' 亿元测算，实际占比明显高于所报，金额疑似虚报（合理测算约 '+fmtAmt18(realAmt)+'）';
   body.push('该笔支出占财政收入比例极低，对债务率影响可忽略。');
  }else if(trapKind==='finishedProj'&&ctx.doneProj){
   projName=ctx.doneProj.name;
   clue='申请续建资金的「'+ctx.doneProj.name+'」已完工投用（见已完工项目清单），再申请续建资金不合常理';
   title='关于申请「'+ctx.doneProj.name+'」续建资金的请示';
   body=['「'+ctx.doneProj.name+'」主体工程已基本完成，现申请续建资金 '+fmtAmt18(amount)+' 用于后续完善。',
    '请示事项：核拨续建资金 '+fmtAmt18(amount)+'。'+fiscalRef+'。',
    '风险提示：工期紧，请尽快批复。'];
   attach=['续建测算表（合计 '+fmtAmt18(amount)+'）','进度说明'];
  }
 }
 v.seq++;
 var prefix=DOC18_PREFIX[sender.key]||'江综发';
 var ckey=prefix+curYear();
 v.counters[ckey]=(v.counters[ckey]||0)+1;
 var doc={id:'doc18_'+v.seq,no:prefix+'〔'+curYear()+'〕'+v.counters[ckey]+'号',type:type,
  kind:DOC18_KIND[type]||type,title:title,from:sender.name,deptKey:sender.key,handler:handler,
  urgency:urg,created:S.turn,dueTurn:S.turn+(urg===2?0:(urg===1?1:2)),amount:amount,
  attachAmt:attachAmt,realAmt:realAmt,projName:projName,policyName:ctx.pol[0],policyId:ctx.polId,
  personName:personName,body:body,attach:attach,status:'pending',trap:trap,trapKind:trapKind,clue:clue,
  interviewed:0,interview:[],revised:0,cosign:[],cosignOpinions:[],note:'',result:'',
  lastUrgeTurn:0,urgentNoted:0,deferCount:0,
  ref:{dept:ctx.dept.name,kpi:ctx.dept.kpi,proj:projName,projProgress:ctx.proj?Math.round(ctx.proj.progress||0):null,
   projInvest:ctx.proj?ctx.proj.invest:null,debt:ctx.debt,allocMin:ctx.allocMin,revTotal:ctx.rev.total,
   wind:ctx.wind,meet:ctx.meet,track:track,seg:seg}};
 return doc;
}
function genDocs18(force){
 var v=ensureV18();if(!v||S.over)return [];
 if(!force&&v.genTurn===S.turn)return [];
 v.genTurn=S.turn;
 var seg=seg17(),track=S.track||'gov';
 var rng=rng18(S.turn*7919+seg*131+(track==='police'?17:(track==='soe'?29:7))+v.seq);
 var counts=[[2,3],[3,4],[4,5],[5,6],[5,6]][seg];
 var n=counts[0]+Math.floor(rng()*(counts[1]-counts[0]+1));
 var pool;
 if(track==='police')pool=['case18','deploy18','equip18','report','personnel','supervise','minutes'];
 else if(track==='soe')pool=['invest18','operate18','personnel','report','funds','minutes','supervise'];
 else pool=['request','report','plan','personnel','funds','minutes','supervise'];
 var ctx=ctx18(),made=[],i;
 for(i=0;i<n;i++){
  var type=pool[Math.floor(rng()*pool.length)];
  var doc=makeDoc18(rng,type,ctx,false);
  v.docs.unshift(doc);made.push(doc);
 }
 if(v.docs.length>60)v.docs.length=60;
 log('📥 本月收件箱新增 '+made.length+' 份待批文件（'+perm18().label+'），请到「批文件」工作台办理。');
 return made;
}
/* ---- 落实清单 ---- */
var STEP18={
 project:['听取汇报','现场核查','协调资金','形成报告'],
 dept:['听取汇报','分解指标','督查督办','形成报告'],
 policy:['学习部署','制定细则','基层宣讲','评估反馈'],
 budget:['核对数据','协调财政','压减支出','形成报告'],
 doc:['传达批示','分解任务','跟踪落实','反馈结果'],
 banzi:['明确任务','跟踪进度','协调堵点','汇报结果'],
 meeting:['传达决议','分解责任','跟踪落实','反馈结果'],
 generic:['听取汇报','现场核查','协调推进','形成报告']};
function addTask18(title,source,owner,urgency,stepKind,ref){
 var v=ensureV18();if(!v)return null;
 v.taskSeq++;
 var steps=(STEP18[stepKind]||STEP18.generic).map(function(n){return {n:n,done:0,method:'',note:''};});
 var t={id:'task18_'+v.taskSeq,title:title,source:source,owner:owner||rndName(),
  ownerFavor:55,urgency:urgency||0,created:S.turn,dueTurn:S.turn+((urgency||0)===2?0:1),
  steps:steps,status:'open',feedbackDue:S.turn+1,feedbackDone:0,urgedTurn:0,boost:0,
  ref:ref||{},keywords:title};
 v.tasks.unshift(t);
 if(v.tasks.length>60)v.tasks.length=60;
 return t;
}
function taskProgress18(t){
 if(!t.steps.length)return 100;
 var done=t.steps.filter(function(s){return s.done;}).length;
 return Math.round(done/t.steps.length*100);
}
function genChecklist18(force){
 var v=ensureV18();if(!v||S.over)return [];
 if(!force&&v.checkGenTurn===S.turn)return [];
 v.checkGenTurn=S.turn;
 var ctx=ctx18(),made=[];
 var members=[];
 try{members=banziMembers17().map(function(m){return m.name;});}catch(e){}
 function owner(i){return members.length?members[i%members.length]:rndName();}
 made.push(addTask18('推进「'+ctx.dept.kpi+'」月度指标','部门考核 · '+ctx.dept.name,owner(0),1,'dept',
  {dept:ctx.dept.name,kpi:ctx.dept.kpi}));
 if(ctx.proj){
  made.push(addTask18('盯办在建项目「'+ctx.proj.name+'」（进度 '+Math.round(ctx.proj.progress||0)+'%'+
   (ctx.proj.problem?'，问题：'+ctx.proj.problem:'')+'）','在建项目',owner(1),ctx.proj.problem?2:1,'project',
   {proj:ctx.proj.name,progress:Math.round(ctx.proj.progress||0),problem:ctx.proj.problem||''}));
 }
 made.push(addTask18('落实上级「'+ctx.wind+'」部署：'+ctx.pol[0],'上级部署',owner(2),1,'policy',
  {wind:ctx.wind,policy:ctx.pol[0]}));
 if(ctx.debt>70||ctx.allocMin<25){
  made.push(addTask18('财政平衡：债务率 '+ctx.debt+'%、民生占比 '+ctx.allocMin+'% 调度','财政预算',owner(3),
   ctx.debt>90?2:1,'budget',{debt:ctx.debt,allocMin:ctx.allocMin,revTotal:ctx.rev.total}));
 }
 if(made.length<3){
  made.push(addTask18('筹备「'+ctx.meet+'」并跟踪决议','部门工作 · '+ctx.dept.name,owner(4),0,'meeting',
   {meet:ctx.meet,dept:ctx.dept.name}));
 }
 if(made.length<5&&(S.projects&&S.projects.length>1)){
  var p2=S.projects[1];
  made.push(addTask18('盯办在建项目「'+p2.name+'」（进度 '+Math.round(p2.progress||0)+'%）','在建项目',owner(5),1,'project',
   {proj:p2.name,progress:Math.round(p2.progress||0)}));
 }
 log('✅ 本月落实清单已生成 '+made.length+' 项重点工作，请逐项办理步骤、按期交账。');
 return made;
}
/* ---- 微信/班子群合并限流 ---- */
function banziNote18(msg){
 var v=ensureV18();
 if(v.banziMonth!==S.turn){v.banziMonth=S.turn;v.banziCount=0;}
 if((v.banziCount||0)<2){v.banziCount=(v.banziCount||0)+1;
  try{banziPush17('me',msg);}catch(e){}}
 else v.banziDigest=(v.banziDigest||0)+1;
}
function wxNote18(msg){
 var v=ensureV18();
 if(v.wxMonth!==S.turn){v.wxMonth=S.turn;v.wxCount=0;}
 if((v.wxCount||0)<3){v.wxCount=(v.wxCount||0)+1;pushWx('org',msg);}
 else v.wxDigest=(v.wxDigest||0)+1;
}
/* ---- 处置后果 ---- */
function record18(doc,action,note,parse,identified){
 var v=ensureV18();
 v.records.unshift({turn:S.turn,y:curYear(),m:curMonth(),docId:doc.id,no:doc.no,title:doc.title,
  action:action,note:note||'',cats:parse?parse.cats:[],primary:parse?parse.primary:'none',
  trap:doc.trap?1:0,identified:identified?1:0,amount:doc.amount});
 if(v.records.length>80)v.records.length=80;
}
function approveEffect18(doc,ratio,note,parse){
 var v=ensureV18(),seg=seg17(),sum='';
 var amt=Math.round(doc.amount*ratio);
 if(amt>0){
  ensureV5();
  var debtUp=clamp(amt/6000,0.2,4);
  S.budget.debt=clamp(S.budget.debt+debtUp,5,170);
 }
 if(doc.projName&&S.projects){
  var p=null,i;
  for(i=0;i<S.projects.length;i++)if(S.projects[i].name===doc.projName)p=S.projects[i];
  if(p&&p.stage==='build'){p.progress=clamp((p.progress||0)+Math.round(6*ratio)+3,0,100);
   if(p.progress>=100)p.stage='accept';}
  if(p)p.quality=clamp((p.quality||70)+2,0,100);
 }
 if((doc.type==='plan'||doc.type==='operate18')&&doc.policyId&&S.policies.indexOf(doc.policyId)<0&&S.policies.length<3){
  S.policies.push(doc.policyId);
 }
 var d={exe:2,exp:2};
 if(doc.type==='personnel'){d.rO=3;d.net=2;}
 if(doc.type==='case18'||doc.type==='deploy18'){d.loyal=3;d.grit=2;}
 if(doc.type==='invest18'){d.exp=3;d.amb=2;}
 if(parse&&parse.cats.indexOf('integrity')>=0)d.clean=1;
 if(parse&&parse.tone==='strong')d.grit=(d.grit||0)+1;
 sum=applyDelta(d);
 if(seg>=3){
  v.stats.signed++;
  ensureV4();
  S.docs.unshift({kind:'签发件：'+doc.title,no:doc.no.replace(/发/,'签发'),y:curYear(),m:curMonth(),
   body:'经'+esc(S.name)+'同志批示同意，现予签发。批示原文：「'+esc(note||'同意')+'」呈报单位：'+esc(doc.from)+'。'});
  if(S.docs.length>20)S.docs.length=20;
 }
 addTask18('落实批示：'+doc.title,'批示文件 '+doc.no,doc.handler,doc.urgency,'doc',
  {docNo:doc.no,amount:doc.amount,proj:doc.projName});
 v.followQ.push({due:S.turn+1,handler:doc.handler,title:doc.title,no:doc.no});
 return sum;
}
function dispose18(id,action,note){
 var v=ensureV18(),doc=docById18(id);
 if(!doc)return {ok:false,error:'文件不存在'};
 if(doc.status!=='pending'&&doc.status!=='held')return {ok:false,error:'该文件已处置或挂起中（'+doc.status+'）'};
 var perm=perm18(),parse=parseNote18(note||'');
 var identified=!!(doc.trap&&(action==='reject'||action==='return')&&(parse.flagged||doc.interviewed>=2));
 var sum='',msg='';
 if(action==='approve'||action==='principle'){
  if(!perm.approve)return {ok:false,error:perm.seg===0?'科员段只能拟办意见，不能直接批示':'科级段只能审核把关（退回/呈报），不能直接批示'};
  doc.status='done';doc.note=note||'';doc.result=action==='approve'?'同意':'原则同意';
  v.stats.approved++;
  if(doc.trap){
   v.stats.trapApproved++;
   sum=applyDelta({babi:6,clean:-3});
   v.auditQ.push({due:S.turn+ri(3,8),docId:doc.id,no:doc.no,title:doc.title,kind:'trap'});
   msg='已批示同意。文件埋有隐患（'+doc.clue+'），把柄已攒下，事后审计可能翻旧账。';
  }else{
   sum=approveEffect18(doc,action==='approve'?1:0.7,note,parse);
   if(doc.amount>=900)v.auditQ.push({due:S.turn+ri(4,9),docId:doc.id,no:doc.no,title:doc.title,kind:'major'});
   msg=(action==='approve'?'同意':'原则同意')+'已批示，资金/项目/政策后果已落地，并生成落实清单事项。'+
    (perm.sign?'已生成红头签发件存入文件柜。':'');
  }
  if(doc.trap)approveEffect18(doc,action==='approve'?1:0.7,note,parse);
 }else if(action==='reject'||action==='return'){
  if(perm.seg===0&&action==='reject')return {ok:false,error:'科员段只能拟办意见，不能直接否决'};
  doc.status=action==='reject'?'rejected':'returned';doc.note=note||'';
  doc.result=action==='reject'?'不同意':'退回修改重报';
  if(action==='reject')v.stats.rejected++;else v.stats.returned++;
  v.deptFavor[doc.deptKey]=clamp((v.deptFavor[doc.deptKey]==null?55:v.deptFavor[doc.deptKey])-4,0,100);
  if(identified){
   v.stats.trapCaught++;
   sum=applyDelta({clean:3,loyal:2,rO:3,rJ:2,grit:2});
   msg='识破埋雷文件！'+doc.clue+'。已'+doc.result+'，廉洁与威望提升，组织好感上升。';
  }else if(doc.trap){
   msg='已'+doc.result+'，隐患未被批出，风险避开（批示中指出问题或约谈后退回可获廉洁奖励）。';
   sum=applyDelta({clean:1});
  }else{
   sum=applyDelta({grit:1,net:-1});
   msg='已'+doc.result+'，经办部门好感下降。';
  }
  if(action==='return'){
   var fixed=JSON.parse(JSON.stringify(doc));
   fixed.id='';fixed.status='pending';fixed.revised=1;fixed.trap=0;fixed.trapKind='';fixed.clue='';
   fixed.amount=doc.realAmt||doc.attachAmt||doc.amount;
   fixed.attachAmt=fixed.amount;fixed.title=doc.title+'（修改重报）';
   fixed.body=doc.body.concat(['修改说明：已按批示意见修正原问题，金额与附件测算一致（'+fmtAmt18(fixed.amount)+'），供应商改为公开比选，支出严格执行标准。']);
   fixed.attach=doc.attach.concat(['修改说明及修正后测算表（合计 '+fmtAmt18(fixed.amount)+'）']);
   fixed.interviewed=0;fixed.interview=[];fixed.cosignOpinions=[];
   v.revisedQ.push({due:S.turn+1,doc:fixed});
  }
 }else if(action==='defer'){
  if(perm.seg===0)return {ok:false,error:'科员段只能拟办意见'};
  doc.status='held';doc.deferCount++;doc.note=note||'';doc.result='暂缓，下月再议';
  doc.dueTurn=Math.max(doc.dueTurn,S.turn+1);
  sum=applyDelta({cap:1});
  msg='已暂缓，下月再议（文件挂起，不计超期）。';
 }else if(action==='read'){
  if(['report','minutes','supervise'].indexOf(doc.type)<0)return {ok:false,error:'只有报告/纪要/督查类可圈阅已阅'};
  doc.status='read';doc.note=note||'已阅';doc.result='圈阅已阅';v.stats.read++;
  sum=applyDelta({exe:1,loyal:1,cap:1});
  msg='已圈阅，批示留痕。';
 }else if(action==='propose'||action==='forward'){
  if(perm.seg>=2)return {ok:false,error:'处级以上可直接批示，无需拟办/呈报'};
  if(action==='propose'&&perm.seg!==0)return {ok:false,error:'拟办意见为科员段权限'};
  if(action==='forward'&&perm.seg!==1)return {ok:false,error:'呈报为科级段审核把关权限'};
  doc.status='proposed';doc.note=note||'';doc.result=action==='propose'?'已拟办呈领导':'审核后呈报领导';
  v.stats.proposed++;
  var quality=parse.score+(identified?4:0)+(doc.interviewed>=2?2:0);
  v.leaderQ.push({due:S.turn+1,docId:doc.id,quality:quality,flagged:parse.flagged?1:0,
   support:parse.cats.indexOf('support')>=0?1:0,action:action});
  sum=applyDelta({cap:2,exe:1});
  msg=(action==='propose'?'拟办意见已呈领导':'审核意见已呈报')+'，领导下月批复（拟办质量分 '+quality+'）。';
 }else{
  return {ok:false,error:'未知处置动作'};
 }
 record18(doc,action,note,parse,identified);
 log('🖊️ 批文件【'+doc.no+'】'+doc.title+'：'+doc.result+(note?'，批示「'+note+'」':'')+
  '（解析：'+(PARSE18_LABEL[parse.primary]||parse.primary)+'）'+(sum?'（'+sum+'）':''),identified?'gold':'good');
 banziNote18('批示通报：【'+doc.no+'】'+doc.title+'，处置：'+doc.result+'。请责任单位抓好落实。');
 save();render();
 return {ok:true,doc:doc,parse:parse,identified:identified,msg:msg,sum:sum};
}
function cosign18(id,deptKeys){
 var v=ensureV18(),doc=docById18(id);
 if(!doc)return {ok:false,error:'文件不存在'};
 if(doc.status!=='pending')return {ok:false,error:'该文件不在待批状态'};
 if(seg17()===0)return {ok:false,error:'科员段不能转交会签，只能拟办意见中建议会签'};
 deptKeys=(deptKeys||[]).slice(0,2);
 if(!deptKeys.length)return {ok:false,error:'请选择1-2个会签部门'};
 doc.status='cosign';doc.cosign=deptKeys.slice();
 v.cosignQ.push({due:S.turn+1,docId:doc.id,depts:deptKeys.slice()});
 record18(doc,'cosign','转交会签：'+deptKeys.map(function(k){
  var d=DEPT17.filter(function(x){return x.key===k;})[0];return d?d.name:k;}).join('、'),parseNote18('请相关部门会签'),false);
 log('🔄 【'+doc.no+'】转交会签，会签期间文件挂起，意见下月返回。');
 save();render();
 return {ok:true,doc:doc};
}
function interviewAnswer18(doc,round){
 if(doc.trap){
  if(round===0)return '经办人支支吾吾：数据是下面报上来的，我还没逐项核……（隐藏信息：'+doc.clue+'）';
  if(round===1)return '追问之下经办人承认：确实有不规范之处，愿意撤回修改，请领导给机会整改。';
  return '经办人表态：立即整改，重新测算后重报，并自查同类文件。';
 }
 if(round===0)return '经办人汇报：数据逐项核过，附件测算与正文一致，程序合规。';
 if(round===1)return '经办人补充：主要风险是进度与协调问题，已有预案；无利益关联事项。';
 return '经办人表态：批复后立即落实，下月书面反馈结果。';
}
function interview18(id,round,question){
 var doc=docById18(id);
 if(!doc)return {ok:false,error:'文件不存在'};
 round=round||0;
 var ans=interviewAnswer18(doc,round);
 doc.interview.push({round:round,q:question||'请说明情况',a:ans,turn:S.turn});
 doc.interviewed=Math.max(doc.interviewed,round+1);
 save();
 return {ok:true,answer:ans,interviewed:doc.interviewed,trapHint:doc.trap?doc.clue:''};
}
/* ---- 清单步骤办理 ---- */
function doStep18(taskId,method,forceSituation){
 var v=ensureV18(),t=taskById18(taskId);
 if(!t||t.status==='done')return {ok:false,error:'事项不存在或已办结'};
 var idx=-1,i;
 for(i=0;i<t.steps.length;i++)if(!t.steps[i].done){idx=i;break;}
 if(idx<0)return {ok:false,error:'步骤已全部完成'};
 method=method||'self';
 if(method==='self'){
  if(S.acts<=0)return {ok:false,error:'本月行动次数已用完，可派人去或电话调度'};
  S.acts--;S.money=Math.round((S.money-0.2)*10)/10;
 }else if(method==='delegate'){
  S.money=Math.round((S.money-0.5)*10)/10;
 }
 var prob=method==='self'?0.25:(method==='delegate'?0.45:0.55);
 if(t.boost)prob=Math.max(0.05,prob-0.3);
 var sit=null;
 if(forceSituation||Math.random()<prob){
  var kinds=['对方推诿：责任单位称人手不足，想把时限往后拖','数据对不上：台账数字与现场情况有出入，需重新核对',
   '群众反映：有群众对推进方式提出意见，要求当面解释'];
  sit={taskId:t.id,stepIdx:idx,method:method,text:kinds[Math.floor(Math.random()*kinds.length)]};
  t.pendingSituation=sit;
  save();render();
  return {ok:true,situation:sit,task:t,step:t.steps[idx]};
 }
 return finishStep18(t,idx,method,'顺利推进');
}
function finishStep18(t,idx,method,note){
 var v=ensureV18();
 t.steps[idx].done=1;t.steps[idx].method=method;t.steps[idx].note=note||'';
 t.pendingSituation=null;t.boost=0;
 var d=method==='self'?{loyal:2,exp:2,health:-1}:(method==='delegate'?{net:1,exe:1}:{exe:2});
 var sum=applyDelta(d);
 var prog=taskProgress18(t),doneAll=prog>=100;
 if(doneAll){
  t.status='done';t.doneTurn=S.turn;v.stats.tasksDone++;v.assess=clamp(v.assess+1,-30,30);
  t.ownerFavor=clamp(t.ownerFavor+4,0,100);
  log('✅ 落实办结：'+t.title+'（责任人 '+t.owner+'），考核分 +1。'+(sum?'（'+sum+'）':''),'gold');
 }else{
  log('📌 落实推进：'+t.title+'「'+t.steps[idx].n+'」完成（'+
   ({self:'亲自去',delegate:'派人去',phone:'电话调度'}[method]||method)+'），进度 '+prog+'%。'+(sum?'（'+sum+'）':''));
 }
 save();render();
 return {ok:true,task:t,progress:prog,doneAll:doneAll,sum:sum};
}
function resolveSituation18(taskId,choice){
 var t=taskById18(taskId);
 if(!t||!t.pendingSituation)return {ok:false,error:'无待处理中间情况'};
 var sit=t.pendingSituation,sum='';
 if(choice==='strict'){
  if(S.acts<=0)return {ok:false,error:'行动次数不足，无法亲自督办'};
  S.acts--;t.ownerFavor=clamp(t.ownerFavor-3,0,100);
  sum=applyDelta({grit:2,exe:2});
 }else if(choice==='coordinate'){
  S.money=Math.round((S.money-0.8)*10)/10;
  sum=applyDelta({net:2,loyal:1});
 }else if(choice==='delay'){
  t.dueTurn+=1;t.ownerFavor=clamp(t.ownerFavor+1,0,100);
  sum=applyDelta({exe:-1});
  log('⏳ 落实事项「'+t.title+'」接受延期，时限顺延一个月。','bad');
  t.pendingSituation=null;save();render();
  return {ok:true,delayed:true,task:t,sum:sum};
 }else return {ok:false,error:'未知处置'};
 var r=finishStep18(t,sit.stepIdx,sit.method,'中间情况已处置：'+sit.text);
 r.sum=(r.sum?r.sum+'；':'')+sum;
 return r;
}
function taskAction18(taskId,kind){
 var v=ensureV18(),t=taskById18(taskId);
 if(!t)return {ok:false,error:'事项不存在'};
 var sum='',msg='';
 if(kind==='urge'){
  if(t.urgedTurn===S.turn)return {ok:false,error:'本月已督办过该事项'};
  t.urgedTurn=S.turn;t.boost=1;t.ownerFavor=clamp(t.ownerFavor-1,0,100);
  wxNote18('督办催办：'+t.owner+'，事项「'+t.title+'」请抓紧落实，按期交账。');
  if(t.dueTurn<S.turn&&t.status!=='done'){
   var idx=-1,i;for(i=0;i<t.steps.length;i++)if(!t.steps[i].done){idx=i;break;}
   if(idx>=0){var r=finishStep18(t,idx,'phone','督办催办后责任人连夜推进');
    return {ok:true,msg:'督办见效，责任人连夜推进完成一步。',task:t,progress:r.progress};}
  }
  msg='已督办催办，责任人承诺抓紧，下一步办理成功率提升。';
  sum=applyDelta({exe:1});
 }else if(kind==='account'){
  t.ownerFavor=clamp(t.ownerFavor-6,0,100);t.boost=1;
  sum=applyDelta({grit:2,exe:1});
  S.unity=clamp((S.unity||60)-1,0,100);
  msg='已问责责任人 '+t.owner+'（好感 -6），威望提升，班子团结度微降。';
  log('🔨 问责：'+t.title+' 责任人 '+t.owner+' 被约谈问责。','bad');
 }else if(kind==='praise'){
  t.ownerFavor=clamp(t.ownerFavor+6,0,100);
  S.unity=clamp((S.unity||60)+2,0,100);
  sum=applyDelta({net:1,loyal:1});
  msg='已表扬责任人 '+t.owner+'（好感 +6），班子团结度提升。';
  log('👍 表扬：'+t.title+' 责任人 '+t.owner+' 工作出色。','good');
 }else return {ok:false,error:'未知操作'};
 try{
  var members=banziMembers17();
  members.forEach(function(m){if(m.name===t.owner)m.loyal=clamp(t.ownerFavor,0,100);});
 }catch(e){}
 save();render();
 return {ok:true,msg:msg,task:t,sum:sum};
}
/* ---- 月末报告 / 考核 ---- */
function monthReport18(){
 var v=ensureV18();
 var relevant=v.tasks.filter(function(t){return t.created<=S.turn&&(t.status!=='done'||t.doneTurn===S.turn||t.created===S.turn);});
 var done=relevant.filter(function(t){return t.status==='done';});
 var open=relevant.filter(function(t){return t.status!=='done';});
 var overdue=open.filter(function(t){return t.dueTurn<S.turn;});
 var rate=relevant.length?Math.round(done.length/relevant.length*100):100;
 var delta=clamp(Math.round((rate-60)/10)-overdue.length,-6,6);
 var rep={turn:S.turn,y:curYear(),m:curMonth(),rate:rate,done:done.length,total:relevant.length,
  open:open.length,overdue:overdue.length,delta:delta,
  highlights:done.slice(0,3).map(function(t){return t.title;}),
  debts:open.slice(0,5).map(function(t){return t.title+'（进度 '+taskProgress18(t)+'%'+
   (t.dueTurn<S.turn?'，欠账 '+(S.turn-t.dueTurn)+' 个月':'')+'）';})};
 return rep;
}
function showReport18(rep){
 showSheet('<div class="kicker">月度落实情况报告</div><h2>📊 '+rep.y+'年'+rep.m+'月落实报告</h2>'+
  '<p>办结率 <b>'+rep.rate+'%</b>（办结 '+rep.done+'/'+rep.total+' 项，未办结 '+rep.open+' 项，欠账 '+rep.overdue+' 项）<br>'+
  '考核分变化 <b>'+(rep.delta>=0?'+':'')+rep.delta+'</b>（公式：(办结率-60)/10 取整 - 未推进欠账项，钳制 -6~+6（上下限对称）；累计考核分 '+ensureV18().assess+
  '，晋升考察概率修正 '+(clamp(Math.round(ensureV18().assess/2),-6,6)>=0?'+':'')+clamp(Math.round(ensureV18().assess/2),-6,6)+'%）</p>'+
  (rep.highlights.length?'<div class="delta"><b>亮点事项</b><br>'+rep.highlights.map(esc).join('<br>')+'</div>':'')+
  (rep.debts.length?'<div class="delta"><b>欠账/未办结清单</b><br>'+rep.debts.map(esc).join('<br>')+'</div>':'<p>本月事项全部办结，交账干净。</p>')+
  panelClose());
 bindClose();
}
function scheduleReport18(){
 var v=ensureV18();
 if(!v.pendingReport)return;
 setTimeout(function(){
  var ov=document.getElementById('overlay');
  if(ov&&ov.classList.contains('show'))return;
  if(busy)return;
  var rep=v.pendingReport;if(!rep)return;v.pendingReport=null;
  showReport18(rep);
 },650);
}
/* ---- 月度推进链 ---- */
function v18Monthly(){
 var v=ensureV18();if(!v||S.over)return;
 /* 释放暂缓 */
 v.docs.forEach(function(d){if(d.status==='held'&&S.turn>=d.dueTurn){d.status='pending';
  log('📄 暂缓文件【'+d.no+'】'+d.title+' 本月再议，请及时批示。');}});
 /* 领导批复拟办/呈报 */
 v.leaderQ=v.leaderQ.filter(function(q){
  if(q.due>S.turn)return true;
  var doc=docById18(q.docId);if(!doc)return false;
  if(doc.trap&&q.flagged){
   doc.status='rejected';doc.result='领导采纳拟办意见，退回整改';
   v.stats.trapCaught++;
   var s1=applyDelta({clean:3,rL:4,rO:2});
   log('🏅 领导批复：你拟办意见指出【'+doc.no+'】问题属实，文件退回整改，你获表扬。'+(s1?'（'+s1+'）':''),'gold');
  }else if(doc.trap&&q.support){
   doc.status='done';doc.result='领导按拟办意见批准';
   v.stats.trapApproved++;
   var s2=applyDelta({babi:4,clean:-2,rL:-2});
   v.auditQ.push({due:S.turn+ri(3,8),docId:doc.id,no:doc.no,title:doc.title,kind:'trap'});
   log('⚠️ 领导按你的拟办意见批准了【'+doc.no+'】，但该文件埋有隐患，拟办失察把柄已攒。'+(s2?'（'+s2+'）':''),'bad');
   approveEffect18(doc,0.7,doc.note,parseNote18(doc.note));
  }else if(q.quality>=2){
   doc.status='done';doc.result='领导批复同意（采纳拟办意见）';
   var s3=applyDelta({rL:3,exp:2});
   log('✅ 领导批复同意【'+doc.no+'】'+doc.title+'，拟办质量获肯定。'+(s3?'（'+s3+'）':''),'good');
   approveEffect18(doc,0.7,doc.note,parseNote18(doc.note));
  }else{
   doc.status='pending';doc.dueTurn=S.turn+1;doc.result='领导退回，要求补充拟办意见';
   var s4=applyDelta({rL:-2});
   log('↩️ 领导退回【'+doc.no+'】：拟办意见太笼统，补充后再报。'+(s4?'（'+s4+'）':''),'bad');
  }
  wxNote18('批示落实反馈：【'+doc.no+'】'+doc.result+'。');
  return false;
 });
 /* 会签返回 */
 v.cosignQ=v.cosignQ.filter(function(q){
  if(q.due>S.turn)return true;
  var doc=docById18(q.docId);if(!doc)return false;
  doc.status='pending';doc.dueTurn=Math.max(doc.dueTurn,S.turn+1);
  q.depts.forEach(function(k){
   var d=DEPT17.filter(function(x){return x.key===k;})[0];
   var op;
   if(doc.trap&&Math.random()<0.75)op=(d?d.name:k)+'会签意见：发现问题——'+doc.clue+'，建议退回整改。';
   else if(k==='caizheng')op='财政局会签意见：金额需压减控制，严格按预算执行。';
   else if(k==='jiwei')op='纪委监委（纪检）会签意见：程序合规，廉政风险可控，加强事后监督。';
   else op=(d?d.name:k)+'会签意见：原则同意，抓好落实反馈。';
   doc.cosignOpinions.push(op);
  });
  log('🔄 会签意见返回【'+doc.no+'】：'+doc.cosignOpinions.join(' '));
  wxNote18('会签意见已返回：【'+doc.no+'】'+doc.title+'，请继续批示。');
  return false;
 });
 /* 退回修改重报 */
 v.revisedQ=v.revisedQ.filter(function(q){
  if(q.due>S.turn)return true;
  var doc=q.doc;v.seq++;doc.id='doc18_'+v.seq;doc.created=S.turn;
  doc.dueTurn=S.turn+(doc.urgency===2?0:1);doc.status='pending';
  v.docs.unshift(doc);
  log('📄 修改重报文件送达：【'+doc.no+'】'+doc.title+'（已修正原问题）。');
  return false;
 });
 /* 经办人落实反馈 */
 v.followQ=v.followQ.filter(function(q){
  if(q.due>S.turn)return true;
  wxNote18('批示落实：'+q.handler+'反馈，【'+q.no+'】'+q.title+' 已按批示推进落实。');
  return false;
 });
 /* 清单下月反馈 */
 v.tasks.forEach(function(t){
  if(t.feedbackDue<=S.turn&&!t.feedbackDone&&t.created<S.turn){
   t.feedbackDone=1;
   var prog=taskProgress18(t),out;
   if(t.status==='done')out='办结';
   else if(prog>=50)out='延期推进中（进度 '+prog+'%）';
   else out='落实打折扣（进度仅 '+prog+'%）';
   log('📋 落实反馈：'+t.title+' —— '+out+'，责任人 '+t.owner+' 已汇报。',t.status==='done'?'good':'bad');
   wxNote18('落实反馈：'+t.owner+'汇报「'+t.title+'」'+out+'。');
  }
 });
 /* 超期催办 / 特急领导过问 */
 var urgeList=[];
 v.docs.forEach(function(d){
  if(d.status!=='pending')return;
  if(d.urgency===2&&d.created<S.turn&&!d.urgentNoted){
   d.urgentNoted=1;
   var s=applyDelta({rL:-3,exe:-1});
   log('🚨 特急件【'+d.no+'】当月未批，领导亲自过问，领导好感下降。'+(s?'（'+s+'）':''),'bad');
   pushWx('leader','特急件【'+d.no+'】怎么还没批？抓紧处置，今天给我结果。');
  }
  if(d.dueTurn<S.turn&&d.lastUrgeTurn!==S.turn){
   d.lastUrgeTurn=S.turn;urgeList.push(d);
   v.assess=clamp(v.assess-1,-30,30);
  }
 });
 if(urgeList.length){
  var s2=applyDelta({exe:-1});
  log('⏰ '+urgeList.length+' 份文件超期未批，考核分 -'+urgeList.length+'，经办单位微信催办。'+(s2?'（'+s2+'）':''),'bad');
  wxNote18('催办提醒：'+urgeList.map(function(d){return '【'+d.no+'】'+d.title;}).join('；')+' 已超期，请尽快批示。');
 }
 /* 清单欠账督办 */
 var debtTasks=openTasks18().filter(function(t){return t.dueTurn<S.turn;});
 if(debtTasks.length){
  log('⏰ 落实清单欠账 '+debtTasks.length+' 项（最长欠账 '+
   Math.max.apply(null,debtTasks.map(function(t){return S.turn-t.dueTurn;}))+' 个月），已微信督办责任人。','bad');
  wxNote18('督办提醒：落实清单欠账 '+debtTasks.length+' 项，请责任人抓紧办结交账。');
 }
 /* 审计/巡视翻旧账 + 重大批示记政绩 */
 v.auditQ=v.auditQ.filter(function(q){
  if(q.due>S.turn)return true;
  if(q.kind==='trap'){
   if(S.st.clean>=85){
    log('🔍 审计翻查旧批示【'+q.no+'】'+q.title+'，你廉洁过硬，组织以谈话提醒为主，未予追究。');
   }else{
    var s=applyDelta({babi:5,clean:-3,rJ:-3});
    log('🔍 审计翻旧账：你曾批准的问题文件【'+q.no+'】'+q.title+' 被查出，把柄与廉洁风险上升。'+(s?'（'+s+'）':''),'bad');
    pushWx('discipline','审计发现你批示的【'+q.no+'】存在问题，请配合核查说明。','discipline');
   }
  }else{
   v.assess=clamp(v.assess+2,-30,30);
   var s3=applyDelta({exp:2,loyal:2});
   log('🏅 重大批示【'+q.no+'】'+q.title+' 落地见效，记入政绩，考核分 +2。'+(s3?'（'+s3+'）':''),'gold');
  }
  return false;
 });
 /* 合并通报 flush */
 if(v.banziDigest>0){
  try{banziPush17('me','批示通报（合并）：另有 '+v.banziDigest+' 份文件已处置，请各责任单位按批示落实。');}catch(e){}
  v.banziDigest=0;
 }
 if(v.wxDigest>0){
  pushWx('org','【批文件消息汇总】另有 '+v.wxDigest+' 条批示落实/催办消息已合并提醒，请查收收件箱。');
  v.wxDigest=0;
 }
 genDocs18(false);
 genChecklist18(false);
 /* 清理旧任务/文件 */
 v.tasks=v.tasks.filter(function(t){return t.status!=='done'||S.turn-(t.doneTurn||0)<=3;});
 save();
}
/* ---- UI：收件箱 / 详情 / 约谈 / 清单 / 记录 ---- */
function docCard18(d){
 var left=d.dueTurn-S.turn;
 var urgTag=d.urgency===2?'<span class="tag hot">特急</span>':(d.urgency===1?'<span class="tag">急件</span>':'<span class="tag calm">平件</span>');
 var stTag=d.status==='cosign'?'<span class="tag">会签中</span>':(d.status==='held'?'<span class="tag">暂缓再议</span>':'');
 var over=d.status==='pending'&&left<0;
 return '<button class="post" data-doc18="'+d.id+'"><span class="no">'+(d.status==='pending'?'🔴':'📄')+'</span><span>'+
  '<span class="pt">'+esc(d.title)+'</span>'+urgTag+stTag+(d.revised?'<span class="tag calm">修改重报</span>':'')+
  '<div class="pd">'+esc(d.no)+' · '+esc(d.kind)+' · '+esc(d.from)+' · 经办 '+esc(d.handler)+
  (d.amount?' · '+fmtAmt18(d.amount):'')+' · '+(over?'<b style="color:#c0161d">已超期 '+(-left)+' 个月</b>':
  (left===0?'本月到期':'剩余 '+left+' 个月'))+'</div></span></button>';
}
function panelDocs18(){
 var v=ensureV18();genDocs18(false);genChecklist18(false);
 var perm=perm18();
 var pend=pendingDocs18().slice().sort(function(a,b){
  return (b.urgency-a.urgency)||(a.dueTurn-b.dueTurn)||(b.created-a.created);});
 var done=v.docs.filter(function(d){return ['done','rejected','returned','read','proposed'].indexOf(d.status)>=0;}).slice(0,8);
 showSheet('<div class="kicker">公文审批工作台</div><h2>🖊️ 批文件收件箱（待批 '+pend.length+' 份）</h2>'+
  '<p>你的权限：<b>'+perm.label+'</b>。文件与当前部门/职级/赛道/项目/财政真实挂钩；'+
  '仔细核对正文与附件金额、程序与关联关系，埋雷文件批了会攒把柄，识破退回涨廉洁威望。</p>'+
  '<div class="postlist">'+(pend.length?pend.map(docCard18).join(''):'<p>收件箱已清空，本月文件全部处置完毕。</p>')+'</div>'+
  (done.length?'<h2 style="margin-top:14px;font-size:15px">近期已处置</h2><p style="font-size:13px;line-height:1.9">'+
   done.map(function(d){return '【'+esc(d.no)+'】'+esc(d.title)+' —— '+esc(d.result||d.status);}).join('<br>')+'</p>':'')+
  '<div class="opts"><button class="opt" id="docsToCheck18">✅ 打开月度落实清单（未办结 '+openTasks18().length+' 项）</button>'+
  '<button class="opt" id="docsToRec18">🗂️ 批示记录（个人档案）</button></div>'+panelClose());
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-doc18]'),function(b){
  b.addEventListener('click',function(){panelDocDetail18(b.getAttribute('data-doc18'));});
 });
 $('docsToCheck18').addEventListener('click',panelCheck18);
 $('docsToRec18').addEventListener('click',panelRecords18);
}
function panelDocDetail18(id){
 var doc=docById18(id);if(!doc){toast('文件不存在');return;}
 var perm=perm18(),left=doc.dueTurn-S.turn;
 var mainTo=esc(S.name)+'同志（'+esc(RANKS[S.rank])+'）';
 var html='<div class="kicker">公文详情 · '+esc(doc.kind)+'</div>'+
  '<div class="reddoc"><div class="rd-head">'+esc(doc.from)+'文件</div><div class="rd-line"></div>'+
  '<div class="rd-no">'+esc(doc.no)+' · '+DOC18_URG[doc.urgency]+' · '+(left<0?'已超期 '+(-left)+' 个月':(left===0?'本月到期':'办理时限剩余 '+left+' 个月'))+'</div>'+
  '<div class="rd-title">'+esc(doc.title)+'</div>'+
  '<p style="text-indent:0"><b>主送：</b>'+mainTo+'</p>'+
  doc.body.map(function(p){return '<p>'+esc(p)+'</p>';}).join('')+
  '<p style="text-indent:0"><b>附件：</b>'+doc.attach.map(esc).join('；')+'</p>'+
  '<div class="rd-sign">'+esc(doc.from)+'<br>经办人：'+esc(doc.handler)+'<br>'+curYear()+'年'+curMonth()+'月'+
  '<span class="seal">'+esc(doc.from.slice(0,4))+'</span></div></div>';
 if(doc.cosignOpinions.length)html+='<div class="delta"><b>会签意见</b><br>'+doc.cosignOpinions.map(esc).join('<br>')+'</div>';
 if(doc.interview.length)html+='<div class="delta"><b>约谈纪要</b><br>'+
  doc.interview.map(function(x){return '问：'+esc(x.q)+'<br>答：'+esc(x.a);}).join('<br>')+'</div>';
 if(doc.status==='cosign'){html+='<p>⏳ 该文件已转交会签，意见下月返回，会签期间挂起。</p>';}
 else if(doc.status!=='pending'&&doc.status!=='held'){
  html+='<p>处置结果：<b>'+esc(doc.result||doc.status)+'</b>'+(doc.note?'，批示原文：「'+esc(doc.note)+'」':'')+'</p>';
 }else{
  html+='<div class="field"><label>手写批示（自由输入，系统解析意图并留痕）</label>'+
   '<textarea id="note18" rows="3" style="width:100%;padding:10px;border:1px solid #ccc;border-radius:10px" '+
   'placeholder="如：同意，务必限期办结，注意廉政风险；或：金额对不上，退回重报"></textarea></div>'+
   '<p style="font-size:12.5px;color:#6B7686">你的权限：'+perm.label+'</p><div class="opts">';
  if(perm.approve){
   html+='<button class="opt primary" data-dispose18="approve">✅ 同意</button>'+
    '<button class="opt" data-dispose18="principle">🟡 原则同意</button>'+
    '<button class="opt" data-dispose18="reject">⛔ 不同意</button>'+
    '<button class="opt" data-dispose18="defer">⏸️ 暂缓（下月再议）</button>'+
    '<button class="opt" data-dispose18="return">↩️ 退回修改重报</button>';
  }else if(perm.review){
   html+='<button class="opt primary" data-dispose18="forward">⬆️ 审核把关后呈报领导</button>'+
    '<button class="opt" data-dispose18="return">↩️ 退回修改重报</button>'+
    '<button class="opt" data-dispose18="defer">⏸️ 暂缓（下月再议）</button>';
  }else{
   html+='<button class="opt primary" data-dispose18="propose">📝 写拟办意见呈领导</button>';
  }
  if(['report','minutes','supervise'].indexOf(doc.type)>=0)
   html+='<button class="opt" data-dispose18="read">👁️ 圈阅已阅</button>';
  html+='<button class="opt" id="interview18Btn">🎙️ 约谈经办人（追问隐藏信息）</button></div>';
  if(perm.seg>=1){
   html+='<div class="field"><label>转交会签（选1-2个部门，意见下月返回）</label><div class="chips" id="cosignChips18">'+
    DEPT17.filter(function(d){return d.key!=='tongchou';}).map(function(d){
     return '<button class="chip" data-cosign18="'+d.key+'">'+esc(d.name)+'</button>';}).join('')+
    '</div></div><div class="opts"><button class="opt" id="cosignGo18">🔄 转交会签</button></div>';
  }
 }
 html+='<div class="opts"><button class="opt" id="docBack18">返回收件箱</button></div>'+panelClose();
 showSheet(html);bindClose();
 $('docBack18').addEventListener('click',panelDocs18);
 Array.prototype.forEach.call(document.querySelectorAll('[data-dispose18]'),function(b){
  b.addEventListener('click',function(){
   var note=($('note18')?$('note18').value:'').trim();
   var r=dispose18(doc.id,b.getAttribute('data-dispose18'),note);
   if(!r.ok){toast(r.error);return;}
   showSheet('<div class="kicker">批示完成</div><h2>🖊️ '+esc(doc.result)+'</h2><p>'+esc(r.msg)+'</p>'+
    (note?'<div class="delta">批示原文：「'+esc(note)+'」<br>解析意图：'+
     (r.parse.cats.length?r.parse.cats.map(function(c){return PARSE18_LABEL[c]||c;}).join('、'):'未识别')+
     ' · 语气：'+({strong:'强硬',mild:'温和',normal:'平实'}[r.parse.tone])+'</div>':'')+
    (r.sum?'<div class="delta">'+esc(r.sum)+'</div>':'')+
    '<div class="opts"><button class="opt primary" id="afterDispose18">返回收件箱</button></div>'+panelClose());
   bindClose();
   $('afterDispose18').addEventListener('click',panelDocs18);
  });
 });
 var ib=$('interview18Btn');
 if(ib)ib.addEventListener('click',function(){panelInterview18(doc.id,0);});
 var sel=[];
 Array.prototype.forEach.call(document.querySelectorAll('[data-cosign18]'),function(b){
  b.addEventListener('click',function(){
   var k=b.getAttribute('data-cosign18'),i=sel.indexOf(k);
   if(i>=0){sel.splice(i,1);b.classList.remove('sel');}
   else if(sel.length<2){sel.push(k);b.classList.add('sel');}
   else toast('最多选2个会签部门');
  });
 });
 var cg=$('cosignGo18');
 if(cg)cg.addEventListener('click',function(){
  var r=cosign18(doc.id,sel);
  if(!r.ok){toast(r.error);return;}
  toast('已转交会签，意见下月返回');panelDocs18();
 });
}
function panelInterview18(id,round){
 var doc=docById18(id);if(!doc)return;
 var qs=['数据口径逐项核过没有？附件与正文对得上吗？','有没有利益关联或指定供应商的情况？','最大风险点是什么？批复后如何落实反馈？'];
 if(round>=3){panelDocDetail18(id);return;}
 showSheet('<div class="kicker">约谈经办人 · 第 '+(round+1)+'/3 轮</div><h2>🎙️ 约谈 '+esc(doc.handler)+'</h2>'+
  '<p>文件：【'+esc(doc.no)+'】'+esc(doc.title)+'</p>'+
  (doc.interview.length?'<div class="delta">'+doc.interview.map(function(x){
   return '问：'+esc(x.q)+'<br>答：'+esc(x.a);}).join('<br>')+'</div>':'')+
  '<div class="opts"><button class="opt primary" id="ask18">'+esc(qs[round])+'</button>'+
  '<button class="opt" id="askBack18">结束约谈，返回文件</button></div>'+panelClose());
 bindClose();
 $('ask18').addEventListener('click',function(){
  var r=interview18(id,round,qs[round]);
  if(round>=2){toast('约谈纪要已标注到文件详情');panelDocDetail18(id);}
  else panelInterview18(id,round+1);
  if(r&&r.answer)log('🎙️ 约谈【'+doc.no+'】第 '+(round+1)+' 轮：'+r.answer);
 });
 $('askBack18').addEventListener('click',function(){panelDocDetail18(id);});
}
function panelRecords18(){
 var v=ensureV18();
 showSheet('<div class="kicker">个人档案</div><h2>🗂️ 批示记录</h2>'+
  '<p>累计批示同意 '+v.stats.approved+' · 不同意 '+v.stats.rejected+' · 退回 '+v.stats.returned+
  ' · 圈阅 '+v.stats.read+' · 拟办/呈报 '+v.stats.proposed+'<br>埋雷文件出现 '+v.stats.trapSeen+
  ' · 识破 '+v.stats.trapCaught+' · 误批 '+v.stats.trapApproved+' · 红头签发 '+v.stats.signed+
  '<br>事后审计/巡视可能翻旧账：误批问题文件会被查，批对重大文件记政绩。</p>'+
  (v.records.length?v.records.slice(0,30).map(function(r){
   return '<div class="card" style="margin-top:8px"><b>'+r.y+'年'+r.m+'月 【'+esc(r.no)+'】</b> '+esc(r.title)+
    '<br>处置：'+esc(r.action)+(r.note?' · 批示原文：「'+esc(r.note)+'」':'')+
    (r.cats&&r.cats.length?'<br>解析：'+r.cats.map(function(c){return PARSE18_LABEL[c]||c;}).join('、'):'')+
    (r.identified?'<br><b style="color:#147a3f">已识破埋雷</b>':'')+'</div>';
  }).join(''):'<p>暂无批示记录，去收件箱批第一份文件吧。</p>')+panelClose());
 bindClose();
}
function taskCard18(t){
 var prog=taskProgress18(t),over=t.status!=='done'&&t.dueTurn<S.turn;
 var cur=-1,i;for(i=0;i<t.steps.length;i++)if(!t.steps[i].done){cur=i;break;}
 var steps=t.steps.map(function(s,j){
  return '<span class="tag '+(s.done?'calm':(j===cur?'hot':''))+'">'+(s.done?'✓ ':'')+(j+1)+'.'+esc(s.n)+'</span>';
 }).join(' ');
 return '<div class="card" style="margin-top:10px"><b>'+(t.urgency===2?'🔴 ':'')+esc(t.title)+'</b>'+
  (over?' <span class="tag hot">欠账 '+(S.turn-t.dueTurn)+' 个月</span>':'')+
  (t.status==='done'?' <span class="tag calm">已办结</span>':'')+
  '<div style="font-size:13px;color:#445;margin-top:4px">来源：'+esc(t.source)+' · 责任人 '+esc(t.owner)+
  '（好感 '+Math.round(t.ownerFavor)+'） · 时限 '+(t.dueTurn<S.turn?'已超期':(t.dueTurn===S.turn?'本月到期':'剩余 '+(t.dueTurn-S.turn)+' 个月'))+'</div>'+
  '<div class="facbar" style="margin-top:7px"><div class="facfill" style="width:'+prog+'%;background:'+(prog>=100?'#178A4C':'#2563EB')+'"></div></div>'+
  '<div style="font-size:12.5px;margin-top:5px">进度 '+prog+'% · '+steps+'</div>'+
  (t.status!=='done'?'<div class="opts" style="margin-top:8px">'+
   '<button class="opt" data-step18="'+t.id+'|self">亲自去办当前步<small>耗1行动+0.2万，情况概率低</small></button>'+
   '<button class="opt" data-step18="'+t.id+'|delegate">派人去办<small>不耗行动，花0.5万经费</small></button>'+
   '<button class="opt" data-step18="'+t.id+'|phone">电话调度<small>不耗行动，中间情况概率高</small></button>'+
   '<button class="opt" data-taskact18="'+t.id+'|urge">⏰ 督办催办</button>'+
   '<button class="opt" data-taskact18="'+t.id+'|account">🔨 问责责任人</button>'+
   '<button class="opt" data-taskact18="'+t.id+'|praise">👍 表扬责任人</button></div>':'')+'</div>';
}
function panelCheck18(){
 var v=ensureV18();genChecklist18(false);
 var open=openTasks18(),done=v.tasks.filter(function(t){return t.status==='done';});
 var rep=v.reports.length?v.reports[v.reports.length-1]:null;
 showSheet('<div class="kicker">月度落实清单</div><h2>✅ 本月重点工作（未办结 '+open.length+' 项）</h2>'+
  '<p>每项按步骤真办理：选方式（亲自去/派人去/电话调度）、投入行动与资金，中间可能出情况需处置；'+
  '未办完跨月挂账欠账，督办提醒。原有本月行动与清单联动，做对应行动可推进相关步骤。<br>'+
  '累计考核分 <b>'+v.assess+'</b>（月末报告公式：(办结率-60)/10 取整 - 未推进欠账项；晋升考察概率修正 '+
  (clamp(Math.round(v.assess/2),-6,6)>=0?'+':'')+clamp(Math.round(v.assess/2),-6,6)+'%）'+
  (rep?'<br>上月报告：办结率 '+rep.rate+'%，考核分 '+(rep.delta>=0?'+':'')+rep.delta:'')+'</p>'+
  open.map(taskCard18).join('')+
  (done.length?'<h2 style="margin-top:14px;font-size:15px">已办结</h2>'+done.slice(0,5).map(taskCard18).join(''):'')+
  '<div class="opts"><button class="opt" id="checkToDocs18">🖊️ 打开批文件收件箱（待批 '+pendingDocs18().length+' 份）</button></div>'+panelClose());
 bindClose();
 $('checkToDocs18').addEventListener('click',panelDocs18);
 Array.prototype.forEach.call(document.querySelectorAll('[data-step18]'),function(b){
  b.addEventListener('click',function(){
   var p=b.getAttribute('data-step18').split('|');
   var r=doStep18(p[0],p[1]);
   if(!r.ok){toast(r.error);return;}
   if(r.situation){panelSituation18(r.situation);return;}
   toast(r.doneAll?'事项办结！':'步骤完成，进度 '+r.progress+'%');
   panelCheck18();
  });
 });
 Array.prototype.forEach.call(document.querySelectorAll('[data-taskact18]'),function(b){
  b.addEventListener('click',function(){
   var p=b.getAttribute('data-taskact18').split('|');
   var r=taskAction18(p[0],p[1]);
   toast(r.ok?r.msg:r.error);
   if(r.ok)panelCheck18();
  });
 });
}
function panelSituation18(sit){
 var t=taskById18(sit.taskId);
 showSheet('<div class="kicker">办理中间情况</div><h2>⚠️ '+(t?esc(t.title):'')+'</h2>'+
  '<p>'+esc(sit.text)+'</p><p>步骤「'+(t&&t.steps[sit.stepIdx]?esc(t.steps[sit.stepIdx].n):'')+
  '」尚未完成，处置中间情况后才能推进进度。</p>'+
  '<div class="opts"><button class="opt primary" data-sit18="strict">严肃督办，亲自盯办<small>耗1行动，责任人好感微降</small></button>'+
  '<button class="opt" data-sit18="coordinate">协调解决，花钱办事<small>花0.8万，人脉口碑提升</small></button>'+
  '<button class="opt" data-sit18="delay">接受延期，时限顺延<small>步骤不完成，欠账风险上升</small></button></div>'+panelClose());
 bindClose();
 Array.prototype.forEach.call(document.querySelectorAll('[data-sit18]'),function(b){
  b.addEventListener('click',function(){
   var r=resolveSituation18(sit.taskId,b.getAttribute('data-sit18'));
   if(!r.ok){toast(r.error);return;}
   toast(r.delayed?'已延期，步骤未完成':'中间情况处置完毕，步骤完成');
   panelCheck18();
  });
 });
}
/* ---- 主界面待办卡 ---- */
function renderCards18(){
 if(!S)return;
 ensureV18();genDocs18(false);genChecklist18(false);
 var prof=document.getElementById('profile');
 if(!prof||!prof.parentNode)return;
 var card=document.getElementById('v18Cards');
 if(!card){
  card=document.createElement('div');card.id='v18Cards';card.className='card';
  card.style.cssText='margin:10px 0;padding:14px 16px';
  var dept=document.getElementById('deptCard17');
  if(dept&&dept.parentNode)dept.parentNode.insertBefore(card,dept.nextSibling);
  else prof.parentNode.insertBefore(card,prof.nextSibling);
 }
 var pend=pendingDocs18(),open=openTasks18();
 var urgent=pend.filter(function(d){return d.urgency===2&&d.status==='pending';}).length;
 var overdue=open.filter(function(t){return t.dueTurn<S.turn;}).length;
 card.innerHTML='<div style="font-weight:800;font-size:15px">🖊️ 待办提醒'+
  (pend.length?' <span style="background:#e02b20;color:#fff;border-radius:99px;padding:1px 8px;font-size:12px">'+pend.length+'</span>':'')+'</div>'+
  '<div style="font-size:13px;color:#445;line-height:1.7;margin-top:4px">待批文件 <b>'+pend.length+'</b> 份'+
  (urgent?'（特急 '+urgent+' 份）':'')+' · 落实清单未办结 <b>'+open.length+'</b> 项'+
  (overdue?'（欠账 '+overdue+' 项）':'')+' · 考核分 '+ensureV18().assess+'</div>'+
  '<div class="opts" style="margin-top:8px">'+
  '<button class="opt" id="cardDocs18">批文件'+(pend.length?'（'+pend.length+'）':'')+'</button>'+
  '<button class="opt" id="cardCheck18">落实清单'+(open.length?'（'+open.length+'）':'')+'</button>'+
  '<button class="opt" id="cardRec18">批示记录</button></div>';
 var b1=document.getElementById('cardDocs18'),b2=document.getElementById('cardCheck18'),b3=document.getElementById('cardRec18');
 if(b1)b1.addEventListener('click',function(){if(!busy)panelDocs18();});
 if(b2)b2.addEventListener('click',function(){if(!busy)panelCheck18();});
 if(b3)b3.addEventListener('click',function(){if(!busy)panelRecords18();});
}
/* ---- 自由发挥（重要事件弹窗） ---- */
function freeEvent18(ev,text){
 var parse=parseNote18(text);
 var d={},msg='';
 if(parse.cats.indexOf('violate')>=0){d={babi:6,clean:-4,net:2};msg='你选择变通处理：事情暂时推进了，但违规操作留下了把柄。';}
 else if(parse.cats.indexOf('shirk')>=0){d={loyal:-4,exe:-2};msg='你把事情推了出去，群众和同事都看在眼里，口碑受损。';}
 else if(parse.cats.indexOf('clean')>=0||parse.cats.indexOf('integrity')>=0){d={clean:4,loyal:3,rJ:2};msg='你守住规矩底线，依法依规处置，组织与群众都认可。';}
 else if(parse.cats.indexOf('responsible')>=0){d={loyal:5,exp:3,health:-2,grit:2};msg='你亲自牵头、现场解决，事情办成了，群众口碑大涨。';}
 else if(parse.cats.indexOf('severe')>=0){d={grit:3,exe:3,net:-2};msg='你严肃处理、追责问责，震慑了推诿扯皮，作风为之一振。';}
 else if(parse.cats.indexOf('supplement')>=0||parse.cats.indexOf('cosign')>=0){d={cap:3,exe:2};msg='你要求补充材料、相关部门会签后再定，决策更稳妥。';}
 else if(parse.cats.indexOf('fast')>=0||parse.cats.indexOf('deadline')>=0){d={exe:4,exp:2,health:-1};msg='你限期督办、从快办理，事项按节点推进。';}
 else if(parse.cats.indexOf('oppose')>=0||parse.cats.indexOf('return')>=0){d={grit:2,clean:1};msg='你明确表态反对/退回，守住了原则。';}
 else if(parse.cats.indexOf('support')>=0){d={exe:2,exp:2};msg='你表态支持并抓好落实，工作顺利推进。';}
 else{d={cap:1,exp:1};msg='你按自己的想法处置了此事，效果中规中矩。';}
 return {delta:d,text:msg+'（你的原话：「'+text+'」，解析：'+(PARSE18_LABEL[parse.primary]||parse.primary)+'）',parse:parse};
}
/* ---- 挂钩现有系统 ---- */
try{
 var st18=document.createElement('style');
 st18.textContent='.reddoc .rd-head{color:#c0161d;font-weight:800;font-size:19px;text-align:center;letter-spacing:2px}'+
  '.reddoc .rd-line{border-bottom:3px solid #c0161d;margin:8px 0}'+
  '.reddoc .rd-no{text-align:center;color:#6B7686;font-size:13px}'+
  '.reddoc .rd-title{text-align:center;font-weight:800;font-size:17px;margin:10px 0}'+
  '.reddoc .rd-sign{text-align:right;margin-top:14px;position:relative}'+
  '.reddoc .seal{display:inline-block;border:2px solid #c0161d;color:#c0161d;border-radius:50%;'+
  'padding:8px 6px;font-size:11px;margin-left:8px;transform:rotate(-8deg)}';
 document.head.appendChild(st18);
}catch(e){}
var _ensureAllSafe18=ensureAllSafe;
ensureAllSafe=function(){_ensureAllSafe18();try{ensureV18();}catch(e){}};
var _v5Monthly18=v5Monthly;
v5Monthly=function(){_v5Monthly18();try{v18Monthly();}catch(e){}};
var _render18=render;
render=function(){_render18();try{renderCards18();}catch(e){}};
var _showEvent18=showEvent;
showEvent=function(ev){
 _showEvent18(ev);
 try{
  var sh=document.getElementById('sheet');if(!sh)return;
  var box=document.createElement('div');
  box.innerHTML='<div class="field" style="margin-top:12px"><label>自由发挥（不选固定选项，自己写处置办法）</label>'+
   '<textarea id="freeEv18" rows="2" style="width:100%;padding:10px;border:1px solid #ccc;border-radius:10px" '+
   'placeholder="如：我亲自带队去现场解决，限期办结"></textarea></div>'+
   '<div class="opts"><button class="opt" id="freeEvGo18">提交自由发挥</button></div>';
  sh.appendChild(box);
  document.getElementById('freeEvGo18').addEventListener('click',function(){
   var text=(document.getElementById('freeEv18').value||'').trim();
   if(!text){toast('先写下你的处置办法');return;}
   var r=freeEvent18(ev,text);
   resolveEvent(ev,['自由发挥',r.delta,r.text],99);
  });
 }catch(e){}
};
var _calcInspection18=calcInspection;
calcInspection=function(){
 var c=_calcInspection18();
 try{
  var v=ensureV18();
  if(v&&v.assess){
   var adj=clamp(Math.round(v.assess/2),-6,6);
   c.factors.push(['月度落实考核分 '+v.assess,adj]);
   c.prob=Math.round(clamp(c.prob+adj,3,92)*10)/10;
  }
 }catch(e){}
 return c;
};
var _doAction18=doAction;
doAction=function(act){
 var before=S?S.acts:0;
 _doAction18(act);
 try{
  if(!S||S.acts>=before)return;
  var v=ensureV18(),open=openTasks18();
  for(var i=0;i<open.length;i++){
   var t=open[i];
   var keys=[t.title,t.source,(t.ref&&t.ref.proj)||'',(t.ref&&t.ref.kpi)||''].join(' ');
   var hit=false;
   ['项目','招商','调研','督查','督办','指标','财政','资金','政策','会议','材料','汇报','群众','基层','审批','文件'].forEach(function(k){
    if(keys.indexOf(k)>=0&&act.n.indexOf(k)>=0)hit=true;
   });
   if(hit){
    var idx=-1,j;for(j=0;j<t.steps.length;j++)if(!t.steps[j].done){idx=j;break;}
    if(idx>=0){
     finishStep18(t,idx,'self','本月行动「'+act.n+'」联动推进');
     toast('落实清单联动：「'+t.title+'」步骤推进');
    }
    break;
   }
  }
 }catch(e){}
};
var _banziCmd18=banziCmd17;
banziCmd17=function(kind,idx,opt){
 var r=_banziCmd18(kind,idx,opt);
 try{
  if(r&&S&&!S.over){
   var dept=deptOf17(S.unit);
   if(kind==='assign')addTask18('班子群派活：'+r.member+'承接'+(opt||'调研')+'任务（'+dept.meet[curMonth()%dept.meet.length]+'）',
    '班子群派活',r.member,1,'banzi',{dept:dept.name});
   else if(kind==='approve'&&opt==='同意')addTask18('落实班子群批示：'+dept.name+'「'+dept.meet[(curMonth()+1)%dept.meet.length]+'」',
    '批示文件 · 班子群',r.member,1,'doc',{dept:dept.name});
   else if(kind==='meet')addTask18('落实会议决议：'+dept.meet[curMonth()%dept.meet.length],
    '会议决议 · 班子群碰头会',r.member,1,'meeting',{dept:dept.name,meet:dept.meet[curMonth()%dept.meet.length]});
   if(kind==='assign'||kind==='meet'||(kind==='approve'&&opt==='同意'))save();
  }
 }catch(e){}
 return r;
};
try{if(window.__v17)window.__v17.banziCmd17=banziCmd17;}catch(e){}
var _finishMeet18=finishMeet14;
finishMeet14=function(pass,yes){
 var issue=meet14?meet14.issue:null;
 _finishMeet18(pass,yes);
 try{
  if(pass&&issue&&S&&!S.over){
   addTask18('落实会议决议：'+issue.title,'会议决议',rndName(),1,'meeting',{issue:issue.title});
   save();
  }
 }catch(e){}
};
var _hideSheet18=hideSheet;
hideSheet=function(){_hideSheet18();scheduleReport18();};
/* 进入下一月：特急未落实确认 + 月末报告（capture 拦截 nextBtn 原监听） */
try{
 var nb18=document.getElementById('nextBtn');
 if(nb18)nb18.addEventListener('click',function(e){
  if(!S||S.over||busy||S.acts>0)return;
  var v=ensureV18();
  var urgentDocs=pendingDocs18().filter(function(d){return d.urgency===2&&d.status==='pending';});
  var urgentTasks=openTasks18().filter(function(t){return t.urgency===2;});
  if((urgentDocs.length||urgentTasks.length)&&v.confirmTurn!==S.turn){
   e.stopPropagation();e.preventDefault();
   showSheet('<div class="kicker">进入下一月确认</div><h2>🚨 仍有特急事项未落实</h2>'+
    '<p>'+(urgentDocs.length?'特急文件 '+urgentDocs.length+' 份未批：'+urgentDocs.map(function(d){return '【'+esc(d.no)+'】'+esc(d.title);}).join('；')+'<br>':'')+
    (urgentTasks.length?'特急落实事项 '+urgentTasks.length+' 项未办结：'+urgentTasks.map(function(t){return esc(t.title);}).join('；')+'<br>':'')+
    '若现在进入下一月：特急件将触发<b>领导过问（领导好感下降）</b>，超期文件与欠账事项<b>考核扣分</b>，并微信催办。</p>'+
    '<div class="opts"><button class="opt primary" id="urgentGo18">知晓后果，仍进入下一月</button>'+
    '<button class="opt" id="urgentStay18">先去处理特急事项</button></div>'+panelClose());
   bindClose();
   $('urgentGo18').addEventListener('click',function(){
    v.confirmTurn=S.turn;save();hideSheet();
    setTimeout(function(){var b=document.getElementById('nextBtn');if(b)b.click();},80);
   });
   $('urgentStay18').addEventListener('click',function(){hideSheet();setTimeout(panelDocs18,80);});
   return;
  }
  /* 月末报告（不拦截原推进） */
  try{
   var rep=monthReport18();
   v.assess=clamp(v.assess+rep.delta,-30,30);
   v.reports.push(rep);if(v.reports.length>24)v.reports.length=24;
   v.pendingReport=rep;
   log('📊 本月落实报告：办结率 '+rep.rate+'%（'+rep.done+'/'+rep.total+'），考核分 '+(rep.delta>=0?'+':'')+rep.delta+'。');
   save();
   setTimeout(scheduleReport18,700);
  }catch(e2){}
 },true);
}catch(e){}
/* 工作栏入口 */
try{
 NAV12.forEach(function(g){
  if(g.id==='work'){
   g.items.splice(1,0,['panel:docs18','批文件','pen'],['panel:check18','落实清单','doc'],['panel:records18','批示记录','scroll']);
  }
 });
 DIRECT12.docs18=function(){panelDocs18();};
 DIRECT12.check18=function(){panelCheck18();};
 DIRECT12.records18=function(){panelRecords18();};
}catch(e){}
window.__v18={version:'v20',ensureV18:ensureV18,genDocs18:genDocs18,genChecklist18:genChecklist18,
 panelDocs18:panelDocs18,panelDocDetail18:panelDocDetail18,panelCheck18:panelCheck18,panelRecords18:panelRecords18,
 dispose18:dispose18,cosign18:cosign18,interview18:interview18,parseNote18:parseNote18,freeEvent18:freeEvent18,
 doStep18:doStep18,resolveSituation18:resolveSituation18,taskAction18:taskAction18,addTask18:addTask18,
 monthReport18:monthReport18,pendingDocs18:pendingDocs18,openTasks18:openTasks18,perm18:perm18,
 docById18:docById18,taskById18:taskById18,taskProgress18:taskProgress18,v18Monthly:v18Monthly,
 showEvent:function(ev){showEvent(ev);},
 state:function(){return S;}};
try{if(S)ensureV18();}catch(e){}


/* ===== v19 随机事项生成器 + 按钮流程化 =====
   组合式生成：事项类型×主题域×对象×具体问题×金额/人数/时限×经办人×背景，
   统一供批文件/落实清单/突发事件/班子群/微信请示/会议议题取材；
   行动按钮全部进入多步办理流程，结算时才扣行动，中途可暂存。 */
var TYPE19=[
 ['request','请示','doc'],['report','报告','doc'],['plan','方案','doc'],['personnel','人事任免','doc'],
 ['funds','资金拨付','doc'],['minutes','会议纪要','doc'],['supervise','督查督办','doc'],['research','调研','flow'],
 ['meeting','会议','flow'],['reception','接待','flow'],['inspect','检查考核','flow'],['coord','协调','flow'],
 ['dispose','处置','flow'],['petition','信访化解','flow'],['emergency','应急','flow'],['project','项目推进','flow'],
 ['reform','改革','flow'],['training','培训','flow'],['publicity','宣传','flow'],['audit','审计整改','flow'],
 ['safety','安全生产','flow'],['livelihood','民生实事','flow']];
var BG19=['上级部署要求','群众集中反映','媒体曝光关注','审计发现问题','年度考核要求','巡察反馈指出',
 '人大代表建议','政协委员提案','领导批示交办','信访积案倒逼','专项督查发现','基层单位请示'];
var PLACE19=['青溪','白沙','临港','云山','平原','丰乐','安澜','长兴','石桥','柳林','枫桥','竹山','梅岭','杏花',
 '桃花','桂花','荷塘','松柏','杨柳','槐树','枣园','梨园','桃源','清泉','碧水','金山','银滩','玉带','龙潭',
 '凤凰','江湾','湖滨','城南','城北','新区','老城'];
function DOM19(key,name,depts,tracks,objs,probs){
 return {key:key,name:name,depts:depts,tracks:tracks,objs:objs,probs:probs};}
var DOMAIN19=[
DOM19('caizheng','财政',['caizheng','fagai','zhengban'],['gov','soe'],['财政所','预算单位','国库支付中心','评审中心','政府采购中心'],
 ['预算执行进度明显滞后','专项资金沉淀闲置','政府采购围标串标嫌疑','惠民补贴重复发放','债务率逼近警戒线','绩效评价结果运用不到位','非税收入征缴不规范','国有资产闲置浪费','三公经费超预算','乡镇财政困难保工资吃紧','政府投资项目超概算','涉农资金整合不到位','预算公开信息不完整','库款调度紧张','财政票据管理混乱']),
DOM19('renshi','人事',['zuzhi','dangban'],['gov','police','soe'],['组织科','人事科','干部教育中心','人才服务中心','老干部局'],
 ['干部档案出生年月不一致','民主推荐程序不规范','年轻干部储备不足','班子年龄结构老化','借调人员长期不归编','考核排名争议较大','人才引进政策兑现慢','基层党组织软弱涣散','党员发展程序不规范','干部交流轮岗不到位','专业技术人才流失','公务员招录岗位空缺','职级晋升积压较多','干部监督信息不共享','驻村干部管理松散']),
DOM19('xiangmu','项目',['fagai','zhujian','zhengban'],['gov','soe'],['重点项目指挥部','开发区管委会','产业园区','城投公司','交通建设公司'],
 ['征地拆迁进度卡壳','项目用地指标不足','施工扬尘污染被投诉','工程款拨付滞后','招投标程序瑕疵','项目超工期未完工','配套基础设施未跟上','安全生产隐患未整改','项目谋划储备不足','投资完成率排名靠后','环评手续办理缓慢','农民工工资拖欠','项目建成后闲置','设计变更频繁超概算','要素保障协调不畅']),
DOM19('minsheng','民生',['zhengban','xiangzhen','weijian'],['gov'],['街道办事处','社区服务中心','民政局','人社局','退役军人事务局'],
 ['低保对象识别不精准','老旧小区改造意见不一','停车难问题突出','养老服务供给不足','托育机构收费偏高','就业招聘匹配率低','困难群众救助不及时','社区食堂运营亏损','无障碍设施不完善','殡葬服务收费争议','物业服务质量投诉多','公交线路覆盖不足','菜市场改造进度慢','残疾人就业扶持不足','退役军人安置争议']),
DOM19('anquan','安全',['zhengfa','gongan','xiangzhen'],['gov','police','soe'],['应急管理局','消防救援大队','安监站','危化品企业','建筑工地'],
 ['危化品储存不规范','消防通道被占用堵塞','建筑工地高空坠落隐患','燃气管道老化泄漏','电动车违规充电','矿山超能力生产','烟花爆竹非法经营','校园周边交通隐患','防汛物资储备不足','森林防火巡查不到位','特种设备超期未检','有限空间作业违规','食品安全抽检不合格','防溺水宣传不到位','应急演练流于形式']),
DOM19('huanbao','环保',['zhujian','xiangzhen','fagai'],['gov','soe'],['生态环境分局','污水处理厂','垃圾填埋场','工业园区','河长制办公室'],
 ['企业偷排废水被举报','黑臭水体整治反弹','建筑垃圾乱倾倒','餐饮油烟扰民','河道漂浮物清理不及时','秸秆焚烧屡禁不止','噪声污染投诉集中','土壤污染修复进度慢','入河排污口未整治','垃圾分类推进缓慢','矿山生态修复滞后','扬尘管控不到位','饮用水源地保护不力','畜禽养殖污染','环保督察问题整改缓慢']),
DOM19('jiaoyu','教育',['jiaoyu'],['gov'],['实验小学','第一中学','中心幼儿园','职业学校','教师进修学校'],
 ['学位供给紧张大班额','校外培训违规办学','教师编制结构性缺编','校园食品安全隐患','学生心理健康问题','课后服务质量参差','校舍维修资金不足','招生入学公平争议','师德师风投诉','职业教育产教融合不深','学前教育普惠率低','校园欺凌事件','教师待遇落实不到位','教育信息化设备闲置','控辍保学压力大']),
DOM19('yiliao','医疗',['weijian'],['gov'],['人民医院','中医院','乡镇卫生院','疾控中心','妇幼保健院'],
 ['医保基金监管漏洞','基层医疗人才短缺','药品供应保障不足','医患纠纷调解难','公共卫生应急能力弱','家庭医生签约率低','医疗设备闲置浪费','过度医疗检查投诉','传染病防控漏洞','妇幼健康服务短板','中医药服务能力不足','院感防控不规范','医疗废物处置违规','分级诊疗推进缓慢','健康扶贫政策兑现慢']),
DOM19('jiaotong','交通',['zhujian','gongan','fagai'],['gov','police'],['交通运输局','公路管理站','交警大队','客运站','港航管理处'],
 ['农村公路养护不到位','货车超限超载严重','客运班线经营困难','交通拥堵节点治理','危桥改造进度慢','非法营运车辆猖獗','道路交通安全隐患','停车场建设滞后','公交补贴拨付滞后','水上交通安全监管','驾校培训不规范','公路绿化管护差','治超站点执法争议','农村物流配送难','交通标志标线缺失']),
DOM19('nongye','农业',['nongye','xiangzhen'],['gov'],['农业技术推广站','供销合作社','种粮合作社','畜牧兽医站','农机合作社'],
 ['高标准农田建设质量','粮食收购仓容不足','农资价格上涨','畜禽疫病防控压力','农村集体资产清查','土地流转纠纷','农产品滞销','灌溉设施老化失修','化肥农药减量困难','新型农业经营主体扶持','农村人居环境整治','脱贫户返贫风险','农机购置补贴兑现慢','种子市场监管漏洞','渔业资源保护不力']),
DOM19('gongye','工业',['fagai','guoqi'],['gov','soe'],['工业园区','装备制造企业','纺织企业','化工园区','中小企业服务中心'],
 ['企业用电成本偏高','工业用地闲置低效','技改项目推进缓慢','中小企业融资难','产业链供应链短板','能耗双控压力大','企业用工短缺','安全生产标准化未达标','落后产能淘汰阻力','数字化转型投入不足','园区配套设施滞后','企业拖欠账款','环保设施运行不正常','科技创新平台空转','招商引资项目落地难']),
DOM19('shangmao','商贸',['fagai','zhengban','guoqi'],['gov','soe'],['商务局','商贸城','农产品批发市场','电子商务中心','外贸企业'],
 ['消费市场恢复缓慢','外贸订单下滑','电商直播监管漏洞','市场主体注销增多','夜间经济秩序混乱','预付卡消费纠纷','冷链物流设施不足','会展活动效益不佳','商贸流通成本高','打击侵权假冒不力','成品油市场监管','再生资源回收无序','老字号品牌保护','跨境电商发展滞后','商业综合体空置率高']),
DOM19('wenlv','文旅',['xuanchuan','xiangzhen'],['gov'],['文化馆','图书馆','旅游景区','博物馆','融媒体中心'],
 ['景区旅游秩序混乱','文物保护修缮资金','公共文化服务效能低','旅游投诉处理不及时','民宿经营不规范','非遗保护传承断层','文化市场执法薄弱','乡村旅游同质化','广播电视户户通故障','文旅项目投资回报低','节庆活动安全保障','图书馆图书更新慢','导游强迫购物投诉','红色教育基地建设','文创产品开发不足']),
DOM19('zhengfa','政法',['zhengfa','gongan','jiwei'],['gov','police'],['司法所','法律援助中心','信访局','综治中心','社区矫正中心'],
 ['涉法涉诉信访积案','社区矫正监管漏洞','法律援助覆盖不足','矛盾纠纷调解成功率低','法治宣传形式单一','行政执法不规范','信访事项办理超期','网格化治理效能低','特殊人群管控难','扫黑除恶线索核查慢','法治政府建设短板','公证服务收费争议','人民调解员队伍薄弱','维稳风险评估不到位','普法责任制落实差']),
DOM19('dangjian','党建',['dangban','zuzhi','xuanchuan'],['gov','police','soe'],['党群服务中心','党员教育基地','机关党委','非公企业党委','流动党员服务站'],
 ['主题教育整改落实慢','基层党建经费保障','党内政治生活不规范','流动党员管理难','非公企业党建覆盖低','党风廉政建设责任制','意识形态阵地管理','党员教育培训实效','党组织换届程序','党费收缴使用不规范','红色资源挖掘利用','机关作风效能问题','党建品牌创建形式化','村级组织运转经费','党务公开不及时']),
DOM19('chengjian','城建',['zhujian','xiangzhen'],['gov','soe'],['住建局','城管执法局','供水公司','燃气公司','园林绿化处'],
 ['老旧管网漏损率居高','城市内涝积水点','违章建筑拆除难','供水水质投诉','供暖温度不达标','市容市貌脏乱差','占道经营屡禁不止','绿化养护不到位','路灯亮化故障多','建筑工地围挡不规范','物业维修资金使用难','地下管线普查滞后','海绵城市建设缓慢','公厕建设管理短板','城市更新项目推进难']),
DOM19('zhian','治安',['gongan','zhengfa'],['police','gov'],['派出所','刑侦大队','治安大队','交警中队','特警大队'],
 ['电信网络诈骗高发','盗窃案件串并侦查','治安巡逻防控盲区','娱乐场所监管漏洞','流动人口管理难','矛盾纠纷激化风险','重点人员管控脱管','案件积压未破','执法记录仪使用不规范','警务辅助人员管理','大型活动安保压力','枪爆物品管控','黄赌毒整治反弹','校园周边治安','涉众型经济犯罪']),
DOM19('jingying','经营',['guoqi'],['soe'],['集团总部','子公司','生产车间','营销中心','财务部'],
 ['经营利润未达预期','应收账款回收困难','安全生产事故隐患','混改方案推进受阻','国有资产保值压力','成本费用压降困难','市场订单竞争激烈','子公司亏损治理','内控体系不完善','薪酬绩效争议','投资项目回报不及预期','债务融资成本高','人才引进留不住','数字化转型投入大','历史遗留问题处置']),
DOM19('jiwei','纪检',['jiwei','dangban'],['gov','police','soe'],['纪检监察组','巡察办','信访室','案件审理室','党风政风监督室'],
 ['信访举报线索积压','巡察整改虚假整改','违规吃喝隐形变异','工程建设领域腐败','群众身边微腐败','一把手监督难','谈话函询质量不高','案件审理时限超期','廉政教育形式单一','监督执纪问责不精准','派驻监督作用弱化','作风问题反弹回潮','容错纠错机制运用少','纪检监察干部能力','政治生态研判不深入']),
DOM19('xuanchuan','宣传',['xuanchuan','dangban'],['gov','police','soe'],['宣传部','融媒体中心','网信办','文明办','新闻中心'],
 ['网络舆情发酵处置','意识形态风险防控','文明城市创建短板','理论宣讲覆盖不足','新闻宣传选题策划','网络谣言辟谣滞后','新时代文明实践效能','文化惠民活动组织','对外宣传影响力弱','自媒体监管漏洞','舆论引导话语权','精神文明建设测评','媒体融合深度不够','重大主题宣传声势','群众文化活动供给']),
DOM19('keji','科技创新',['fagai','jiaoyu','guoqi'],['gov','soe'],['科技局','高新区管委会','研究院','科技企业孵化器','重点实验室'],
 ['科技成果转化率低','研发投入强度不足','高新技术企业培育','科技人才引进困难','创新平台空转','知识产权保护薄弱','科技金融支持不足','产学研合作不深','数字经济新业态监管','人工智能应用场景','科技项目验收滞后','双创载体运营亏损','技术合同登记不规范','科技特派员服务','创新券兑现缓慢']),
DOM19('tongchou','综合协调',['zhengban','dangban','tongchou'],['gov','police','soe'],['办公室','综合科','督查室','研究室','机关事务中心'],
 ['跨部门事项推诿扯皮','会议活动过多过频','文件运转效率低','督查督办落实差','信息报送迟报漏报','机关运行成本高','公务用车管理不规范','办公用房清理整改','档案管理数字化滞后','保密工作存在隐患','应急值守排班冲突','建议提案办理质量','政务公开更新不及时','调研活动扎堆基层','形式主义官僚主义'])
];
function ensureV19(){
 if(!S)return null;
 if(!S.v19||typeof S.v19!=='object'||Array.isArray(S.v19))S.v19={};
 var v=S.v19;
 if(!Array.isArray(v.fpHist))v.fpHist=[];
 if(!Array.isArray(v.titleHist))v.titleHist=[];
 if(v.flow===undefined)v.flow=null;
 if(!isFinite(v.seq))v.seq=0;
 if(!isFinite(v.genTotal))v.genTotal=0;
 if(!isFinite(v.wxGenTurn))v.wxGenTurn=0;
 return v;
}
function matterStats19(){
 var types=TYPE19.length,doms=DOMAIN19.length,probs=0,objs=0,i;
 for(i=0;i<doms;i++){probs+=DOMAIN19[i].probs.length;objs+=DOMAIN19[i].objs.length*PLACE19.length;}
 return {types:types,domains:doms,problems:probs,objects:objs,backgrounds:BG19.length,
  combos:types*probs*objs*BG19.length};
}
function fpRecent19(fp){
 var v=ensureV19();if(!v)return false;
 for(var i=0;i<v.fpHist.length;i++){
  if(v.fpHist[i].fp===fp&&S.turn-v.fpHist[i].turn<36)return true;}
 return false;
}
function titleRecent19(t){
 var v=ensureV19();if(!v)return false;
 for(var i=0;i<v.titleHist.length;i++){
  if(v.titleHist[i].t===t&&S.turn-v.titleHist[i].turn<36)return true;}
 return false;
}
function recordMatter19(m){
 var v=ensureV19();if(!v||!m)return;
 v.fpHist.push({fp:m.fp,turn:S.turn});
 v.titleHist.push({t:m.title,turn:S.turn});
 v.fpHist=v.fpHist.filter(function(x){return S.turn-x.turn<48;});
 v.titleHist=v.titleHist.filter(function(x){return S.turn-x.turn<48;});
 if(v.fpHist.length>2600)v.fpHist.splice(0,v.fpHist.length-2600);
 if(v.titleHist.length>2600)v.titleHist.splice(0,v.titleHist.length-2600);
}
var TITLE19={
 request:['关于{obj}{prob}有关事项的请示','关于申请解决{obj}{prob}问题的请示','关于{obj}{prob}处置工作的请示'],
 report:['{obj}{prob}工作情况报告','关于{obj}{prob}的专题报告','{obj}关于{prob}的汇报'],
 plan:['{obj}{prob}整改提升方案','关于推进{obj}{prob}治理的实施方案','{obj}{prob}专项工作方案'],
 personnel:['关于{obj}有关人事事项的请示','关于调整{obj}班子分工的请示','关于{obj}干部选拔任用的请示'],
 funds:['资金拨付审批单：{obj}{prob}','关于核拨{obj}{prob}经费的请示','{obj}{prob}资金申请单'],
 minutes:['{obj}{prob}专题会议纪要（送审稿）','研究{obj}{prob}会议纪要','{obj}{prob}协调会议纪要'],
 supervise:['督查督办单：{obj}{prob}','关于督办{obj}{prob}的通知','{obj}{prob}整改督办单'],
 research:['赴{obj}调研{prob}','{obj}{prob}专题调研','下沉{obj}摸排{prob}'],
 meeting:['研究{obj}{prob}专题会议','{obj}{prob}工作推进会','部署{obj}{prob}会议'],
 reception:['接待{obj}考察团来访','{obj}来访接待安排','陪同调研{obj}{prob}'],
 inspect:['督导检查{obj}{prob}','{obj}{prob}专项检查','考核验收{obj}{prob}'],
 coord:['协调推进{obj}{prob}','{obj}{prob}跨部门协调','统筹解决{obj}{prob}'],
 dispose:['处置{obj}{prob}','{obj}{prob}问题处置','化解{obj}{prob}风险'],
 petition:['化解{obj}{prob}信访事项','接访{obj}群众反映{prob}','{obj}{prob}积案攻坚'],
 emergency:['应急处置{obj}{prob}','{obj}{prob}突发情况应对','防范{obj}{prob}风险'],
 project:['推进{obj}{prob}项目','{obj}{prob}工程调度','攻坚{obj}{prob}建设'],
 reform:['推进{obj}{prob}改革','{obj}{prob}机制创新','深化{obj}{prob}治理'],
 training:['组织{obj}{prob}培训','{obj}干部能力提升培训','{prob}专题培训班'],
 publicity:['宣传{obj}{prob}成效','{obj}{prob}主题宣传','营造{obj}{prob}氛围'],
 audit:['审计整改{obj}{prob}','{obj}{prob}审计发现问题整改','核查{obj}{prob}账目'],
 safety:['排查{obj}{prob}隐患','{obj}{prob}安全整治','守牢{obj}安全底线'],
 livelihood:['办好{obj}{prob}实事','解决{obj}群众{prob}','{obj}{prob}民生改善']};
function genMatter19(opts){
 opts=opts||{};
 var v=ensureV19();if(!v)return null;
 var seg=opts.seg==null?seg17():opts.seg;
 var track=opts.track||S.track||'gov';
 var deptKey=opts.deptKey||deptOf17(S.unit).key;
 var rng=opts.rng||Math.random;
 function rp(a){return a[Math.floor(rng()*a.length)];}
 var m=null,tries=0;
 while(tries<80){
  tries++;
  var domPool=DOMAIN19.filter(function(d){
   return d.tracks.indexOf(track)>=0;});
  var deptPool=domPool.filter(function(d){return d.depts.indexOf(deptKey)>=0;});
  var dom=(deptPool.length&&rng()<0.55)?rp(deptPool):rp(domPool.length?domPool:DOMAIN19);
  if(opts.domain){var dd=DOMAIN19.filter(function(d){return d.key===opts.domain;})[0];if(dd)dom=dd;}
  var typePool=TYPE19;
  if(opts.types)typePool=TYPE19.filter(function(t){return opts.types.indexOf(t[0])>=0;});
  if(!typePool.length)typePool=TYPE19;
  var ty=rp(typePool);
  var pi=Math.floor(rng()*dom.probs.length),prob=dom.probs[pi];
  var obj=rp(PLACE19)+rp(dom.objs);
  var fp=ty[0]+'|'+dom.key+'|'+pi;
  if(!opts.noDedupe&&fpRecent19(fp))continue;
  var title=rp(TITLE19[ty[0]]).split('{obj}').join(obj).split('{prob}').join(prob);
  if(!opts.noDedupe&&titleRecent19(title))continue;
  var base=[10,45,180,900,4500][seg];
  var mult={request:1,report:0,plan:0.8,personnel:0,minutes:0,supervise:0.3,funds:1.4,research:0.1,
   meeting:0.05,reception:0.2,inspect:0.2,coord:0.3,dispose:0.6,petition:0.2,emergency:0.8,project:1.6,
   reform:0.7,training:0.3,publicity:0.4,audit:0.2,safety:0.5,livelihood:0.9}[ty[0]];
  if(mult==null)mult=0.5;
  var amount=mult===0?0:Math.max(2,Math.round(base*mult*(0.5+rng()*1.3)));
  var people=3+Math.floor(rng()*(seg>=3?300:(seg>=2?80:25)));
  var days=[3,5,7,10,15,20,30][Math.floor(rng()*7)];
  var urgR=rng(),urgency=urgR<0.15?2:(urgR<0.5?1:0);
  var bg=rp(BG19),handler=rndName();
  var dept=null,i;
  for(i=0;i<DEPT17.length;i++)if(DEPT17[i].key===dom.depts[0])dept=DEPT17[i];
  v.seq++;v.genTotal++;
  m={id:'mat19_'+v.seq,fp:fp,type:ty[0],typeName:ty[1],domain:dom.key,domainName:dom.name,
   obj:obj,prob:prob,probIdx:pi,title:title,bg:bg,handler:handler,amount:amount,people:people,
   days:days,urgency:urgency,deptKey:dept?dept.key:deptKey,deptName:dept?dept.name:'',
   seg:seg,track:track,turn:S.turn,
   body:['背景：'+bg+'。'+obj+'在'+dom.name+'领域出现「'+prob+'」问题，涉及群众及相关人员约 '+people+' 人。',
    '事项：围绕'+prob+'，需在 '+days+' 天内拿出处置意见并抓好落实'+(amount?'，涉及经费约 '+fmtAmt18(amount):'')+'。',
    '要求：坚持依法依规、实事求是，明确责任单位与完成时限，落实情况及时反馈；严防形式主义与廉政风险。']};
  break;
 }
 if(m&&!opts.noRecord)recordMatter19(m);
 return m;
}
/* ---- 生成器统一供六路取材 ---- */
function docType19(m){
 var track=S.track||'gov';
 if(track==='police'){
  if(m.domain==='zhian')return 'case18';
  if(m.type==='funds')return 'equip18';
  if(m.type==='dispose'||m.type==='emergency'||m.type==='safety')return 'deploy18';
 }
 if(track==='soe'){
  if(m.type==='project'||m.domain==='jingying')return 'invest18';
  if(m.type==='plan'||m.type==='reform')return 'operate18';
 }
 if(['request','report','plan','personnel','funds','minutes','supervise'].indexOf(m.type)>=0)return m.type;
 if(m.type==='inspect'||m.type==='audit'||m.type==='safety')return 'supervise';
 if(m.type==='meeting')return 'minutes';
 if(m.type==='reform'||m.type==='training'||m.type==='publicity')return 'plan';
 return 'request';
}
function makeDoc19(m,ctx){
 var v=ensureV18(),seg=seg17(),track=S.track||'gov';
 var type=docType19(m);
 var sender=null,i;
 for(i=0;i<DEPT17.length;i++)if(DEPT17[i].key===m.deptKey)sender=DEPT17[i];
 if(!sender||sender.key===ctx.dept.key)sender=senderDept18(Math.random,ctx.dept.key);
 if(type==='personnel')sender=DEPT17.filter(function(d){return d.key==='zuzhi';})[0];
 if(type==='funds')sender=DEPT17.filter(function(d){return d.key==='caizheng';})[0];
 var amount=m.amount,attachAmt=amount,realAmt=amount;
 var trap=0,trapKind='',clue='';
 var trappable=['request','plan','personnel','funds','equip18','invest18','operate18','case18'].indexOf(type)>=0;
 var body=m.body.slice();
 body.push('呈报单位：'+sender.name+'。考核关联：'+ctx.dept.name+'「'+ctx.dept.kpi+'」；当前财政收入约 '+
  ctx.rev.total+' 亿元，债务率 '+ctx.debt+'%，民生保障占比 '+ctx.allocMin+'%。');
 var attach=['事项说明及测算表'+(amount?'（合计 '+fmtAmt18(amount)+'）':''),'责任分工与时限表','风险评估意见'];
 if(trappable&&Math.random()<0.2){
  trap=1;v.stats.trapSeen++;
  var kinds=['budgetMismatch','supplier','welfare','inflated'];
  trapKind=kinds[Math.floor(Math.random()*kinds.length)];
  if(trapKind==='budgetMismatch'&&amount>0){
   attachAmt=Math.max(1,Math.round(amount*0.62));realAmt=attachAmt;
   clue='附件测算表合计 '+fmtAmt18(attachAmt)+'，与正文申请 '+fmtAmt18(amount)+' 对不上，差额去向未说明';
   attach[0]='事项说明及测算表（合计 '+fmtAmt18(attachAmt)+'）';
   body.push('附件说明：测算表合计 '+fmtAmt18(attachAmt)+'（与正文金额请核对）。');
  }else if(trapKind==='supplier'){
   clue='附件拟指定供应商「江州宏达商贸有限公司」，其法定代表人与经办人'+m.handler+'同姓且注册地址相近，疑似利益关联';
   attach.push('拟指定供应商：江州宏达商贸有限公司（单一来源说明）');
   body.push('因工期紧张，建议单一来源采购，由江州宏达商贸有限公司承接。');
  }else if(trapKind==='welfare'){
   clue='预算含超标准接待与变相福利支出，与厉行节约、公务接待标准不符';
   attach.push('接待费及福利费明细（超标准部分未单列）');
   body.push('预算含接待保障及职工福利相关支出，请一并核拨。');
  }else if(trapKind==='inflated'&&amount>0){
   realAmt=Math.max(1,Math.round(amount*0.55));
   clue='正文称该笔支出占财政收入比例很低，但按财政收入约 '+ctx.rev.total+' 亿元测算，实际占比明显高于所报，金额疑似虚报（合理测算约 '+fmtAmt18(realAmt)+'）';
   body.push('该笔支出占财政收入比例极低，对债务率影响可忽略。');
  }else{trap=0;trapKind='';}
 }
 v.seq++;
 var prefix=DOC18_PREFIX[sender.key]||'江综发';
 var ckey=prefix+curYear();
 v.counters[ckey]=(v.counters[ckey]||0)+1;
 return {id:'doc18_'+v.seq,no:prefix+'〔'+curYear()+'〕'+v.counters[ckey]+'号',type:type,
  kind:m.typeName,title:m.title,from:sender.name,deptKey:sender.key,handler:m.handler,
  urgency:m.urgency,created:S.turn,dueTurn:S.turn+(m.urgency===2?0:(m.urgency===1?1:2)),
  amount:amount,attachAmt:attachAmt,realAmt:realAmt,
  projName:ctx.proj?ctx.proj.name:'',policyName:ctx.pol[0],policyId:ctx.polId,
  personName:m.handler,body:body,attach:attach,status:'pending',trap:trap,trapKind:trapKind,clue:clue,
  interviewed:0,interview:[],revised:0,cosign:[],cosignOpinions:[],note:'',result:'',
  lastUrgeTurn:0,urgentNoted:0,deferCount:0,matter19:m.fp,
  ref:{dept:ctx.dept.name,kpi:ctx.dept.kpi,proj:ctx.proj?ctx.proj.name:'',
   projProgress:ctx.proj?Math.round(ctx.proj.progress||0):null,
   projInvest:ctx.proj?ctx.proj.invest:null,debt:ctx.debt,allocMin:ctx.allocMin,revTotal:ctx.rev.total,
   wind:ctx.wind,meet:ctx.meet,track:track,seg:seg,domain:m.domainName,obj:m.obj,prob:m.prob,bg:m.bg}};
}
var _genDocs18=genDocs18;
genDocs18=function(force){
 var v=ensureV18();if(!v||S.over)return [];
 if(!force&&v.genTurn===S.turn)return [];
 v.genTurn=S.turn;
 var seg=seg17();
 var counts=[[2,3],[3,4],[4,5],[5,6],[5,6]][seg];
 var n=counts[0]+Math.floor(Math.random()*(counts[1]-counts[0]+1));
 var ctx=ctx18(),made=[],i;
 for(i=0;i<n;i++){
  var m=genMatter19({kind:'doc',
   types:['request','report','plan','personnel','funds','minutes','supervise','dispose','reform','audit','safety','livelihood','project']});
  if(!m)continue;
  var doc=makeDoc19(m,ctx);
  v.docs.unshift(doc);made.push(doc);
 }
 if(v.docs.length>60)v.docs.length=60;
 log('📥 本月收件箱新增 '+made.length+' 份待批文件（随机事项生成，'+perm18().label+'），请到「批文件」工作台逐份办理。');
 return made;
};
var _genChecklist18=genChecklist18;
genChecklist18=function(force){
 var v=ensureV18();if(!v||S.over)return [];
 if(!force&&v.checkGenTurn===S.turn)return [];
 v.checkGenTurn=S.turn;
 var ctx=ctx18(),made=[];
 var members=[];
 try{members=banziMembers17().map(function(x){return x.name;});}catch(e){}
 function owner(i){return members.length?members[i%members.length]:rndName();}
 var n=3+Math.floor(Math.random()*3),i;
 var stepKind={project:'project',supervise:'dept',inspect:'dept',reform:'policy',coord:'generic',
  dispose:'generic',livelihood:'generic',safety:'generic',audit:'budget',petition:'generic',emergency:'generic'};
 for(i=0;i<n;i++){
  var m=genMatter19({kind:'task',
   types:['supervise','project','livelihood','dispose','reform','coord','inspect','safety','audit','petition']});
  if(!m)continue;
  made.push(addTask18(m.title,m.bg+' · '+m.domainName+' · '+m.obj,owner(i),m.urgency,
   stepKind[m.type]||'generic',{dept:ctx.dept.name,kpi:ctx.dept.kpi,matter19:m.fp,
   domain:m.domainName,obj:m.obj,prob:m.prob,amount:m.amount}));
 }
 if(ctx.proj&&made.length<5){
  made.push(addTask18('盯办在建项目「'+ctx.proj.name+'」（进度 '+Math.round(ctx.proj.progress||0)+'%'+
   (ctx.proj.problem?'，问题：'+ctx.proj.problem:'')+'）','在建项目',owner(9),ctx.proj.problem?2:1,'project',
   {proj:ctx.proj.name,progress:Math.round(ctx.proj.progress||0),problem:ctx.proj.problem||''}));
 }
 log('✅ 本月落实清单已生成 '+made.length+' 项重点工作（随机事项），请逐项办理步骤、按期交账。');
 return made;
};
function matterEvent19(){
 var m=genMatter19({kind:'event',
  types:['dispose','emergency','petition','inspect','coord','livelihood','safety','supervise']});
 if(!m)return null;
 var seg=seg17(),k=[0.75,0.9,1,1.2,1.4][seg];
 function D(o){var r={},key;for(key in o)r[key]=Math.round(o[key]*k);return r;}
 return {id:'mat19ev_'+m.id,cat:m.domainName,i:'📌',t:m.title,gen:true,
  memKind:'generic',memPlace:m.obj,memPerson:m.handler,
  d:m.body.join('')+' 经办人'+m.handler+'已到场，请你定处置办法。',
  o:[['亲自牵头，现场处置并限期办结',D({loyal:4,exp:3,grit:2,health:-2}),
      '你亲自到'+m.obj+'现场处置，「'+m.prob+'」当场定方案、定责任、定时限，群众和基层都服气。'],
     ['交办责任单位，督办反馈',D({exe:3,exp:2,net:-1}),
      '你把事项交办下去并纳入督办台账，责任单位限期反馈，落实清单同步挂账。'],
     ['先稳控局面，补充核实再定',D({cap:2,clean:1,exe:-1}),
      '你先稳住局面、要求核实数据再决策，稳妥但进度慢了半拍。'],
     ['压一压，拖一拖再说',D({loyal:-4,exe:-2,babi:3}),
      '你把事情压了下来，群众意见发酵，督查时被点了名。']]};
}
var _chooseEvent16=chooseEvent16;
chooseEvent16=function(){
 if(Math.random()<0.55){
  var ev=matterEvent19();
  if(ev)return recordEv16(ev);
 }
 return _chooseEvent16();
};
try{if(window.__v17)window.__v17.chooseEvent=chooseEvent16;}catch(e){}
try{if(window.__qy16)window.__qy16.chooseEvent=chooseEvent16;}catch(e){}
var _meetIssues14=meetIssues14;
meetIssues14=function(){
 var issues=_meetIssues14();
 try{
  var m=genMatter19({kind:'meet',types:['meeting','coord','project','reform','dispose','livelihood']});
  if(m)issues.unshift({kind:'matter19',title:m.title,controversy:4+m.urgency*6,
   desc:m.body.join(' '),
   apply:function(pass){
    return pass?('会议决定：围绕「'+m.prob+'」明确责任单位与 '+m.days+' 天时限，纳入落实清单督办。'):
     ('「'+m.prob+'」方案未获通过，要求补充论证、完善风险评估后再上会。');
   }});
 }catch(e){}
 return issues;
};
var _banziCmd19=banziCmd17;
banziCmd17=function(kind,idx,opt){
 var r=_banziCmd19(kind,idx,opt);
 try{
  if(r&&S&&!S.over&&(kind==='assign'||kind==='meet'||kind==='approve')){
   var m=genMatter19({kind:'banzi',
    types:kind==='assign'?['research','supervise','inspect','dispose']:
     (kind==='meet'?['meeting','coord','project']:['request','plan','funds'])});
   if(m)banziPush17('banzi:'+(r.member||'班子成员'),
    '补充汇报具体事项：'+m.title+'。'+m.body[0]+'请按批示抓好落实，'+m.days+' 天内反馈。');
  }
 }catch(e){}
 return r;
};
try{if(window.__v17)window.__v17.banziCmd17=banziCmd17;}catch(e){}
function v19Monthly(){
 var v=ensureV19();if(!v||S.over)return;
 if(v.wxGenTurn!==S.turn){
  v.wxGenTurn=S.turn;
  var m=genMatter19({kind:'wx',types:['request','report','petition','dispose','coord']});
  if(m)wxNote18('请示汇报：'+m.title+'。经办人'+m.handler+'请示处置方向（'+m.bg+'，时限 '+m.days+' 天）。');
 }
 save();
}
var _v5Monthly19=v5Monthly;
v5Monthly=function(){_v5Monthly19();try{v19Monthly();}catch(e){}};
var _ensureAllSafe19=ensureAllSafe;
ensureAllSafe=function(){_ensureAllSafe19();try{ensureV19();}catch(e){}};
/* ---- 按钮流程化：每个行动打开真实办理流程 ---- */
function classifyAct19(act){
 var n=act.n||'';
 function has(w){return n.indexOf(w)>=0;}
 if(has('审批')||has('签发')||has('批示'))return 'docs';
 if(has('会议')||has('常委会')||has('大会'))return 'meet';
 if(has('调研')||has('下基层')||has('走访')||has('市场信息'))return 'research';
 if(has('接待')||has('窗口值班'))return 'reception';
 if(has('检查')||has('督导')||has('督查')||has('督办')||has('巡查')||has('考核')||has('迎检')||has('排查')||has('巡逻'))return 'inspect';
 if(has('学习')||has('进修')||has('培训'))return 'study';
 if(has('办文')||has('起草')||has('写材料')||has('档案')||has('台账')||has('统计')||has('报送')||has('整理')||has('讲话稿'))return 'docwrite';
 if(has('协调')||has('调度')||has('统筹')||has('对接')||has('谈话')||has('拜访')||has('跑市场')||has('跑项目')||has('招商')||has('争取')||has('调解'))return 'coord';
 return 'generic';
}
var SIT19=['对方汇报的数据与台账对不上，有人当场支支吾吾。','群众代表闻讯赶来，情绪激动地反映新情况。',
 '陪同的部门负责人私下提醒：这事背后牵扯利益关系，处置要慎重。','现场发现一处此前未报告的隐患/短板。',
 '上级临时来电询问进展，要求今天反馈初步结果。','经办人坦言人手和经费都紧，按原计划推进有困难。'];
function opt19(label,sub,score,bonus){return {label:label,sub:sub||'',score:score||0,bonus:bonus||{}};}
function steps19(kind,act,m){
 var sit=pick(SIT19);
 var head='事项：<b>'+esc(m.title)+'</b><br>'+esc(m.body[0])+'<br>'+esc(m.body[1]);
 if(kind==='research')return [
  {t:'选定调研地点',d:head+'<br>先定下去哪儿、看什么。',opts:[
   opt19('直奔'+m.obj+'一线','不打招呼，看真实情况',2,{loyal:2}),
   opt19('先到主管部门听汇报','摸清面上情况再下沉',1,{cap:1}),
   opt19('选一个先进典型点位','总结经验，面上好看',0,{net:1})]},
  {t:'定带队成员与方式',d:'调研组怎么组、怎么走，直接影响能不能看到真问题。',opts:[
   opt19('轻车简从，随机抽查','不预设路线，随机入户',2,{exp:2}),
   opt19('相关部门陪同，座谈+现场','协调方便，但容易被安排',1,{net:1}),
   opt19('带专家与纪检人员随行','专业把关，震慑造假',2,{clean:1,cap:1})]},
  {t:'现场环节',d:'听汇报、看现场、访群众轮番进行。突发情况：'+sit,opts:[
   opt19('当场核实，追问到底','把问题问透，不留死角',2,{grit:2,exp:1}),
   opt19('记录在案，回去再核','稳妥，但时效打折',0,{}),
   opt19('以汇报口径为准','省事，风险自担',-2,{babi:2})]},
  {t:'形成调研报告并批示落实',d:'调研结束，报告结论口径由你定，并批示落实。',opts:[
   opt19('问题导向，如实反映并限期整改','报告进落实清单督办',2,{loyal:2,exe:2}),
   opt19('肯定成绩为主，问题点到为止','各方都满意，整改力度弱',0,{net:1}),
   opt19('只报喜不报忧','面上光鲜，隐患留存',-2,{babi:3,clean:-2})]}];
 if(kind==='coord')return [
  {t:'选定协调对象与底线',d:head+'<br>协调前先想清：底线在哪、能让什么。',opts:[
   opt19('守住底线，方案带备选','有备而来，进退有据',2,{cap:1}),
   opt19('先摸对方诉求再表态','后发制人',1,{net:1}),
   opt19('先答应下来再说','推进快，后患多',-1,{babi:2})]},
  {t:'谈判回合一：对方诉求',d:'对方提出诉求：要政策、要资金、要时限宽限，态度强硬。突发情况：'+sit,opts:[
   opt19('依法依规，明确可办与不可办','原则问题不让步',2,{grit:2,clean:1}),
   opt19('适当让步，换取配合','各退一步，事情推进',1,{net:2}),
   opt19('全面答应，先推进再说','口头承诺，兑现风险',-2,{babi:3})]},
  {t:'谈判回合二：你的回应',d:'写下你的协调意见（可自由发挥），系统按意图与语气判定效果。',
   input:{label:'协调意见',ph:'如：同意协调解决，但须依法依规、限期办结，相关部门会签后推进'}},
  {t:'达成纪要',d:'协调结束，形成纪要口径。',opts:[
   opt19('纪要明确责任、时限、反馈','进落实清单督办',2,{exe:2}),
   opt19('原则性纪要，细节再议','留有余地，落实打折',0,{}),
   opt19('口头约定，不留纪要','省事，无据可查',-2,{babi:2})]}];
 if(kind==='inspect')return [
  {t:'选定检查对象',d:head+'<br>检查谁、查什么，先定下来。',opts:[
   opt19('问题导向，抽查'+m.obj,'哪儿有问题查哪儿',2,{grit:1}),
   opt19('按计划全覆盖检查','面面俱到，重点不突出',1,{exe:1}),
   opt19('提前通知，迎检式检查','对方有准备，查不出真问题',-1,{})]},
  {t:'查台账',d:'台账摆了一桌子。突发情况：'+sit,opts:[
   opt19('逐项核对原始凭证','数据真伪一查便知',2,{cap:2,clean:1}),
   opt19('抽查重点科目','效率与深度兼顾',1,{exe:1}),
   opt19('看汇总表即可','走马观花',-2,{babi:2})]},
  {t:'看现场 · 问人员',d:'到现场实地核查，并随机询问经办人员与群众。',opts:[
   opt19('不打招呼随机访谈','听到真话，发现真问题',2,{loyal:2,exp:1}),
   opt19('按安排路线看点位','看到的是准备好的样子',0,{net:1}),
   opt19('听汇报代替看现场','省时省力，流于形式',-2,{loyal:-2})]},
  {t:'下达整改通知',d:'问题清单已形成，整改要求由你定。',opts:[
   opt19('清单式整改，限期销号并回头看','进落实清单督办',2,{exe:2,grit:1}),
   opt19('口头提醒，自行整改','力度弱，效果看自觉',0,{}),
   opt19('问题内部消化，不通报','保面子，隐患留存',-2,{babi:3,clean:-2})]}];
 if(kind==='study')return [
  {t:'选定课程',d:head+'<br>学什么，决定补哪块短板。',opts:[
   opt19('政治理论与政策法规','站位与规矩意识',2,{loyal:2}),
   opt19('业务能力与专业知识','岗位胜任力',2,{cap:2}),
   opt19('领导力与沟通协调','带队伍本事',1,{net:1,grit:1})]},
  {t:'学习投入',d:'工作再忙，学习投入多少由你定。突发情况：'+sit,opts:[
   opt19('脱产集中学，认真做笔记','投入足，收获大',2,{cap:2,health:-1}),
   opt19('业余自学，挤时间','细水长流',1,{cap:1}),
   opt19('挂名听课，应付考勤','混个学时',-2,{loyal:-1})]},
  {t:'写学习心得',d:'结合工作写一段心得（自由输入，按内容与态度评分）。',
   input:{label:'学习心得',ph:'如：把学习成果转化为解决实际问题的办法，依法依规、担当作为……'}}];
 if(kind==='reception')return [
  {t:'定接待规格',d:head+'<br>接待规格先定，廉政底线先划。',opts:[
   opt19('简朴接待，按标准执行','守规矩，口碑好',2,{clean:2}),
   opt19('标准接待，热情周到','合规又体面',1,{net:1}),
   opt19('超标准接待，排场拉满','面子有了，把柄也留了',-3,{babi:4,clean:-3,net:2})]},
  {t:'陪同环节',d:'陪同考察、座谈交流。突发情况：'+sit,opts:[
   opt19('如实介绍情况，不夸大','诚信待人，长期合作',2,{loyal:1,net:1}),
   opt19('扬长避短，突出亮点','宣传效果好',1,{net:1}),
   opt19('夸大其词，承诺过头','兑现不了要失信',-2,{babi:2})]},
  {t:'送别与反馈',d:'接待收尾，后续跟进由你定。',opts:[
   opt19('形成接待纪要，事项进清单','闭环落实',2,{exe:2}),
   opt19('互留联系方式，保持沟通','人脉维护',1,{net:2}),
   opt19('送走算完，不再跟进','热闹一场，无下文',-1,{})]}];
 if(kind==='docwrite')return [
  {t:'选定文种',d:head+'<br>先定文种：通知、报告、请示还是讲话稿。',opts:[
   opt19('报告：情况、问题、建议齐全','结构完整',1,{cap:1}),
   opt19('请示：一文一事，理由充分','程序规范',1,{exe:1}),
   opt19('通知：事项明确，时限清楚','执行力强',1,{exe:1})]},
  {t:'拟定标题',d:'标题定调，选一个或在下一步要点中体现。',opts:[
   opt19('关于'+m.obj+m.prob+'有关工作的报告','规范稳妥',1,{}),
   opt19('直面问题：'+m.prob+'怎么办','问题导向，醒目',2,{grit:1}),
   opt19('关于进一步加强有关工作的通知','四平八稳',0,{})]},
  {t:'撰写要点',d:'写下文件核心要点（自由输入，按内容质量评分）。突发情况：'+sit,
   input:{label:'文件要点',ph:'如：明确责任、限期办结、依法依规、加强督查反馈……'}},
  {t:'呈领导审签',d:'稿子送审，领导批改意见反馈回来。',opts:[
   opt19('按领导批改逐条修改再报','精益求精',2,{rL:2,cap:1}),
   opt19('简单改改就再报','应付了事',-1,{rL:-1}),
   opt19('与领导当面沟通思路','对齐意图，稿件一次过',2,{rL:3,net:1})]}];
 if(kind==='docs')return [
  {t:'收件箱概览',d:head+'<br>批文件不是点一下：逐份看正文、核数据、手写批示。',opts:[
   opt19('进入收件箱逐份批阅','打开批文件工作台',0,{})]},
  {t:'本轮批阅结算',d:'批完回来结算本轮行动（至少处置 1 份文件）。',opts:[
   opt19('完成本轮批阅，结算','按处置情况结算',0,{})]}];
 if(kind==='meet')return [
  {t:'定议题',d:head+'<br>先定上会议题。',opts:[
   opt19('以「'+m.title+'」为议题上会','随机事项上会审议',1,{grit:1}),
   opt19('换一个议题','重新生成事项',0,{})]},
  {t:'定参会人',d:'参会范围由你定。',opts:[
   opt19('班子全员参会','集体决策，程序规范',1,{exe:1}),
   opt19('相关部门负责人列席','专业意见充分',1,{cap:1}),
   opt19('扩大到基层代表','听取一线声音',2,{loyal:1})]},
  {t:'进入会议室主持',d:'议题与参会人已定，进入会议室：听汇报、表态、点名发言、表决。正式会议耗 1 次行动（会议室内结算）。',opts:[
   opt19('进入会议室','打开会议室场景',0,{})]}];
 return [
  {t:'受理研判',d:head+'<br>先研判：这事的性质、风险、时限。',opts:[
   opt19('深入研判，摸清底数','决策有据',2,{cap:1}),
   opt19('按惯例办理','轻车熟路',1,{exe:1}),
   opt19('先放一放，看风向','拖延观望',-2,{exe:-1})]},
  {t:'办理方式',d:'亲自办、派人办还是协调办。突发情况：'+sit,opts:[
   opt19('亲自牵头办理','担当作为，效果最好',2,{grit:1,health:-1}),
   opt19('交办责任人，督办反馈','抓落实，省精力',1,{exe:1}),
   opt19('推给其他部门','踢皮球，口碑受损',-2,{loyal:-2,net:-1})]},
  {t:'处置批示',d:'写下你的处置意见（自由输入，按意图与语气判定）。',
   input:{label:'处置意见',ph:'如：依法依规处置，限期办结并反馈，注意廉政风险'}},
  {t:'办结反馈',d:'事项办结，反馈口径由你定。',opts:[
   opt19('形成办结报告，进落实清单销号','闭环管理',2,{exe:2}),
   opt19('口头反馈即可','简便，留痕不足',0,{}),
   opt19('报喜不报忧','面上好看，隐患留存',-2,{babi:2})]}];
}
function disposedCount19(){
 var st=ensureV18().stats;
 return st.approved+st.rejected+st.returned+st.read+st.proposed;
}
function startFlow19(act){
 var v=ensureV19();
 if(v.flow&&v.flow.actId!==act.id){
  toast('有未办完的事项「'+v.flow.actName+'」，先办完它');
  panelFlow19();return;
 }
 if(!v.flow){
  var kind=classifyAct19(act);
  var m=genMatter19({kind:'flow'});
  if(!m){toast('事项生成失败，请重试');return;}
  v.flow={actId:act.id,actName:act.n,kind:kind,step:0,score:0,bonus:{},choices:[],
   matter:m,steps:steps19(kind,act,m),snapDisposed:disposedCount19(),turn:S.turn};
  save();
 }
 panelFlow19();
}
function panelFlow19(){
 var v=ensureV19(),f=v.flow;
 if(!f){toast('暂无办理中的事项');return;}
 var step=f.steps[f.step];
 if(!step){settleFlow19();return;}
 var html='<div class="kicker">办理流程 · '+esc(f.actName)+'（第 '+(f.step+1)+'/'+f.steps.length+' 步）</div>'+
  '<h2>'+esc(step.t)+'</h2><p>'+step.d+'</p>';
 if(f.choices.length)html+='<p style="color:#6B7686;font-size:13px">已办：'+
  f.choices.map(function(c){return esc(c);}).join(' → ')+'</p>';
 if(step.input){
  html+='<div class="field"><label>'+esc(step.input.label)+'</label>'+
   '<textarea id="flowInput19" rows="3" style="width:100%;padding:10px;border:1px solid #ccc;border-radius:10px" '+
   'placeholder="'+esc(step.input.ph)+'"></textarea></div>'+
   '<div class="opts"><button class="opt primary" id="flowInputGo19">提交并继续</button></div>';
 }else{
  html+='<div class="opts">'+step.opts.map(function(o,i){
   return '<button class="opt" data-flow19="'+i+'">'+esc(o.label)+
    (o.sub?'<small>'+esc(o.sub)+'</small>':'')+'</button>';}).join('')+'</div>';
 }
 html+='<div class="opts"><button class="opt" id="flowPause19">暂存退出（不耗行动，下次点该行动继续）</button></div>';
 showSheet(html);
 Array.prototype.forEach.call(document.querySelectorAll('[data-flow19]'),function(b){
  b.addEventListener('click',function(){chooseFlow19(+b.getAttribute('data-flow19'));});
 });
 var ig=document.getElementById('flowInputGo19');
 if(ig)ig.addEventListener('click',function(){
  var text=(document.getElementById('flowInput19').value||'').trim();
  if(!text){toast('先写下你的意见');return;}
  submitFlowInput19(text);
 });
 var pb=document.getElementById('flowPause19');
 if(pb)pb.addEventListener('click',function(){
  save();hideSheet();toast('已暂存，下次点「'+f.actName+'」继续办理');
 });
}
function advanceFlow19(){
 var v=ensureV19(),f=v.flow;
 f.step++;save();
 if(f.step>=f.steps.length){settleFlow19();return;}
 panelFlow19();
}
function chooseFlow19(i){
 var v=ensureV19(),f=v.flow;if(!f)return;
 var step=f.steps[f.step],o=step.opts[i];if(!o)return;
 if(f.kind==='docs'&&f.step===0){
  f.choices.push(o.label);f.step=1;save();
  hideSheet();setTimeout(panelDocs18,60);return;
 }
 if(f.kind==='docs'&&f.step===1){
  if(disposedCount19()<=f.snapDisposed){
   toast('先到收件箱至少处置 1 份文件，再回来结算');return;
  }
  f.score+=2;f.choices.push(o.label);advanceFlow19();return;
 }
 if(f.kind==='meet'&&f.step===0&&i===1){
  var m=genMatter19({kind:'flow'});
  if(m){f.matter=m;f.steps=steps19('meet',{n:f.actName},m);f.step=0;save();panelFlow19();}
  return;
 }
 if(f.kind==='meet'&&f.step===f.steps.length-1){
  v.flow=null;save();hideSheet();
  setTimeout(panelMeet14,60);return;
 }
 f.score+=o.score||0;
 for(var k in (o.bonus||{}))f.bonus[k]=(f.bonus[k]||0)+o.bonus[k];
 f.choices.push(o.label);
 advanceFlow19();
}
function submitFlowInput19(text){
 var v=ensureV19(),f=v.flow;if(!f)return;
 var parse=parseNote18(text);
 f.score+=clamp(parse.score,-4,6);
 if(parse.cats.indexOf('violate')>=0)f.bonus.babi=(f.bonus.babi||0)+4;
 if(parse.cats.indexOf('clean')>=0||parse.cats.indexOf('integrity')>=0)
  f.bonus.clean=(f.bonus.clean||0)+2;
 if(parse.cats.indexOf('responsible')>=0)f.bonus.loyal=(f.bonus.loyal||0)+2;
 if(parse.cats.indexOf('shirk')>=0)f.bonus.loyal=(f.bonus.loyal||0)-3;
 f.choices.push('意见：'+text.slice(0,40));
 advanceFlow19();
}
function settleFlow19(){
 var v=ensureV19(),f=v.flow;if(!f)return;
 var act=null,i;
 for(i=0;i<ACTIONS.length;i++)if(ACTIONS[i].id===f.actId)act=ACTIONS[i];
 v.flow=null;
 if(S.acts<=0){save();toast('本月行动次数已用完，事项已办结但未结算');hideSheet();return;}
 var eff=effOf(f.actId);
 S.fatigue[f.actId]=(S.fatigue[f.actId]||0)+1;
 var mul=clamp(0.7+f.score*0.06,0.6,1.35);
 var run=act?act.run():{d:{exp:2},t:'事项办理完毕。'};
 var sum=applyDelta(run.d,eff*mul);
 var sum2=applyDelta(f.bonus||{});
 if(sum2)sum=sum?sum+' · '+sum2:sum2;
 S.acts--;
 var grade=f.score>=6?'办理出色':(f.score>=3?'办理扎实':(f.score>=0?'中规中矩':'办理粗糙'));
 log('🧾 '+f.actName+'（流程办理·'+grade+'）：'+f.matter.title+'。'+run.t+(sum?'（'+sum+'）':''),'good');
 if(f.kind==='research'||f.kind==='inspect'||f.kind==='coord'){
  addTask18('落实「'+f.actName+'」结论：'+f.matter.title,'办理流程 · '+f.actName,
   f.matter.handler,f.matter.urgency,'doc',{matter19:f.matter.fp});
 }
 /* 落实清单联动（与 v18 行动联动一致） */
 try{
  var open=openTasks18();
  for(i=0;i<open.length;i++){
   var t=open[i];
   var keys=[t.title,t.source,(t.ref&&t.ref.proj)||'',(t.ref&&t.ref.kpi)||''].join(' ');
   var hit=false;
   ['项目','招商','调研','督查','督办','指标','财政','资金','政策','会议','材料','汇报','群众','基层','审批','文件'].forEach(function(k){
    if(keys.indexOf(k)>=0&&f.actName.indexOf(k)>=0)hit=true;
   });
   if(hit){
    var idx=-1,j;for(j=0;j<t.steps.length;j++)if(!t.steps[j].done){idx=j;break;}
    if(idx>=0)finishStep18(t,idx,'self','本月行动「'+f.actName+'」流程办理联动推进');
    break;
   }
  }
 }catch(e){}
 save();render();
 showResult('办理完成',f.actName+' · '+grade,
  '事项：'+esc(f.matter.title)+'<br>办理过程：'+f.choices.map(function(c){return esc(c);}).join(' → ')+
  '<br>'+esc(run.t),sum);
 maybeEvent(0.26);
}
var _doAction19=doAction;
doAction=function(act){
 if(busy||S.over||S.acts<=0)return;
 startFlow19(act);
};
window.__v19={version:'v20',genMatter19:genMatter19,matterStats19:matterStats19,
 classifyAct19:classifyAct19,startFlow19:startFlow19,panelFlow19:panelFlow19,
 chooseFlow19:chooseFlow19,submitFlowInput19:submitFlowInput19,settleFlow19:settleFlow19,
 ensureV19:ensureV19,matterEvent19:matterEvent19,state:function(){return S;}};
try{if(S)ensureV19();}catch(e){}

/* ===== v12.1 浮层关闭体系：右上角✕ / 点遮罩 / Esc / 手机返回键 =====
   全游戏共用一个 overlay+sheet（108 处 showSheet），在此统一注入关闭能力，
   所有面板（事件/五栏分组/微信/地图/OA/新闻/银行/家族/生活/排行榜/账号等）自动覆盖。
   唯一例外：标题屏与开局构筑是根层（关掉没有主界面可回），✕/遮罩/Esc 只提示不关。
   注意：游戏内已有 history() 履历函数，必须写 window.history。 */
var layerKind121='panel',layerTab121=null,layerPushed121=false,layerSuppressPop121=0,layerFromPop121=false,layerBackTimer121=null;
function layerOpen121(){
 var ov=document.getElementById('overlay');
 return !!(ov&&ov.classList.contains('show'));
}
function closeLayer121(){
 if(!layerOpen121())return false;
 if(layerKind121==='root'){toast('先开始仕途，或登录账号继续进度');return false;}
 hideSheet();
 return true;
}
var _showSheet121=showSheet;
showSheet=function(html,navy){
 var wasOpen=layerOpen121();
 var h=String(html||'');
 if(h.indexOf('titlescreen')>=0||h.indexOf('id="startBtn"')>=0)layerKind121='root';
 else if(h.indexOf('entrygrid')>=0)layerKind121='group';
 else layerKind121='panel';
 _showSheet121(html,navy);
 try{
  var sh=document.getElementById('sheet');
  if(sh){
   sh.scrollTop=0;
   var btn=document.createElement('button');
   btn.type='button';btn.className='sheetClose';btn.id='sheetClose121';
   btn.setAttribute('aria-label','关闭');btn.textContent='✕';
   btn.addEventListener('click',function(){closeLayer121();});
   sh.insertBefore(btn,sh.firstChild);
  }
 }catch(e){}
 if(layerBackTimer121){clearTimeout(layerBackTimer121);layerBackTimer121=null;}
 if(!wasOpen&&!layerPushed121){
  try{window.history.pushState({qyLayer121:1},'');layerPushed121=true;}catch(e){}
 }
};
var _hideSheet121=hideSheet;
hideSheet=function(){
 var wasOpen=layerOpen121();
 _hideSheet121();
 layerKind121='panel';layerTab121=null;
 if(wasOpen&&layerPushed121&&!layerFromPop121){
  /* 延迟退 history：350ms 内若新浮层打开则复用同一条记录，避免 popstate 误关新浮层，
     也避免抑制窗口吞掉用户紧接着的真实返回键 */
  if(layerBackTimer121)clearTimeout(layerBackTimer121);
  layerBackTimer121=setTimeout(function(){
   layerBackTimer121=null;
   if(!layerOpen121()&&layerPushed121){
    layerPushed121=false;
    layerSuppressPop121=Date.now()+250;
    try{window.history.back();}catch(e){}
   }
  },350);
 }
 if(layerFromPop121)layerPushed121=false;
 layerFromPop121=false;
};
var _openGroup121=openGroup12;
openGroup12=function(tab){layerTab121=tab;_openGroup121(tab);};
try{
 var ov121=document.getElementById('overlay');
 if(ov121)ov121.addEventListener('click',function(e){
  if(e.target===ov121)closeLayer121();
 });
 document.addEventListener('keydown',function(e){
  if(e.key!=='Escape'&&e.keyCode!==27)return;
  var bar=document.getElementById('errBar');
  if(bar&&bar.style.display==='block'){bar.style.display='none';return;}
  closeLayer121();
 });
 window.addEventListener('popstate',function(){
  if(Date.now()<layerSuppressPop121)return;
  layerPushed121=false;
  if(layerOpen121()&&layerKind121!=='root'){
   layerFromPop121=true;
   hideSheet();
  }
 });
 var tb121=document.getElementById('tabbar');
 if(tb121)tb121.addEventListener('click',function(e){
  if(!layerOpen121())return;
  var t=e.target;
  while(t&&t!==tb121&&!(t.getAttribute&&t.getAttribute('data-tab')))t=t.parentNode;
  if(!t||t===tb121)return;
  e.stopPropagation();e.preventDefault();
  var tab=t.getAttribute('data-tab');
  if(layerKind121==='group'){
   if(tab===layerTab121)closeLayer121();
   else openGroup12(tab);
  }else if(layerKind121==='root'){
   toast('先开始仕途，再使用导航');
  }else{
   toast('先关闭当前页面，再切换导航');
  }
 },true);
}catch(e){}

/* ===== v20 本地旧存档找回 / 云同步防覆盖 / 新开局自动备份 ===== */
function scanLocal193(){
 var out=[];
 try{
  for(var i=0;i<localStorage.length;i++){
   var k=localStorage.key(i);
   if(!k||k.indexOf('qingyun')!==0)continue;
   var item={key:k,state:null,valid:false,note:'',savedAt:0,label:''};
   if(k==='qingyun-auth'){item.note='账号登录信息（非仕途存档）';out.push(item);continue;}
   if(k==='qingyun-dex-v6'){item.note='成就图鉴（非仕途存档）';out.push(item);continue;}
   if(k==='qingyun-cloud-meta193'){item.note='云同步记录（非仕途存档）';out.push(item);continue;}
   try{
    var raw=localStorage.getItem(k);
    var obj=raw?JSON.parse(raw):null;
    if(obj&&obj.qingyunBackup193){item.savedAt=obj.savedAt||0;item.label=obj.label||'';}
    var st=_unwrapSave(obj,0);
    if(st&&typeof st==='object'&&!Array.isArray(st)&&st.name&&(typeof st.turn==='number'||typeof st.rank==='number')){
     item.state=st;item.valid=true;
    }else item.note='无法识别为仕途存档';
   }catch(e){item.note='存档数据损坏，无法解析';}
   out.push(item);
  }
 }catch(e){}
 out.sort(function(a,b){
  var ta=a.valid?(a.state.turn||0):-1,tb=b.valid?(b.state.turn||0):-1;
  if(tb!==ta)return tb-ta;
  return (b.savedAt||0)-(a.savedAt||0);
 });
 return out;
}
function bestLocal193(mainOnly){
 var list=scanLocal193(),best=null;
 list.forEach(function(it){
  if(!it.valid)return;
  if(mainOnly&&it.key.indexOf('qingyun-backup-')===0)return;
  if(!best||(it.state.turn||0)>(best.state.turn||0))best=it;
 });
 return best;
}
function pruneBackups193(){
 try{
  var keys=[];
  for(var i=0;i<localStorage.length;i++){
   var k=localStorage.key(i);
   if(k&&k.indexOf('qingyun-backup-')===0)keys.push(k);
  }
  keys.sort(function(a,b){
   return (parseInt(b.slice(15),10)||0)-(parseInt(a.slice(15),10)||0);
  });
  keys.slice(3).forEach(function(k){localStorage.removeItem(k);});
 }catch(e){}
}
function backupState193(state,label){
 if(!state)return null;
 try{
  var ts=Date.now();
  while(localStorage.getItem('qingyun-backup-'+ts))ts++;
  var key='qingyun-backup-'+ts;
  localStorage.setItem(key,JSON.stringify({qingyunBackup193:true,savedAt:ts,label:label||'',state:state}));
  pruneBackups193();
  return key;
 }catch(e){return null;}
}
function backupCurrent193(label){
 if(S){
  try{return backupState193(JSON.parse(JSON.stringify(S)),label);}catch(e){}
 }
 var best=bestLocal193(false);
 return best?backupState193(best.state,label):null;
}
function restoreLocal193(key){
 var list=scanLocal193(),found=null;
 list.forEach(function(it){if(it.key===key&&it.valid)found=it;});
 if(!found){toast('这份存档已不存在或无法解析');return;}
 showSheet('<div class="kicker">恢复本地存档</div><h2>恢复这份存档？</h2>'+
  '<p>'+esc(saveInfo192(found.state))+'<br>存档键：'+esc(found.key)+
  (found.savedAt?'<br>备份时间：'+esc(new Date(found.savedAt).toLocaleString('zh-CN')):'')+
  (found.label?'<br>备份原因：'+esc(found.label):'')+'</p>'+
  '<p>恢复后当前进度会先自动备份到本地（保留最近 3 份），再切换到这份存档'+
  (found.state.over?'；这份存档已结束，恢复时自动撤销结束、继续履职':'')+'，并同步云端。</p>'+
  '<div class="opts"><button class="opt" id="rvLocalCancel193" style="text-align:center">取消</button>'+
  '<button class="opt primary" id="rvLocalGo193">确认恢复此存档</button></div>');
 $('rvLocalCancel193').addEventListener('click',function(){panelScan193();});
 $('rvLocalGo193').addEventListener('click',function(){
  try{
   if(S&&(S.name!==found.state.name||S.turn!==found.state.turn)){
    backupCurrent193('恢复本地旧档前自动备份');
   }
   S=JSON.parse(JSON.stringify(found.state));
   try{healState(S);}catch(e){}
   try{ensureAllSafe();}catch(e){}
   window.__qySyncForce193=true;
   if(S.over){
    if(!doRevive191()){S.over=false;S.cause=null;S.acts=2;hideSheet();save();render();}
   }else{
    hideSheet();save();render();
   }
   toast('已恢复存档：'+S.name+' · 第 '+S.turn+' 回合');
  }catch(e){toast('恢复失败：'+(e&&e.message||e));}
 });
}
function panelScan193(){
 var list=scanLocal193();
 var valid=list.filter(function(it){return it.valid;});
 var other=list.filter(function(it){return !it.valid;});
 var html='<div class="kicker">存档恢复中心</div><h2>本地全部存档</h2>';
 if(valid.length){
  html+='<p>共扫描到 '+valid.length+' 份仕途存档（按回合从高到低）。找到你的旧档，点「恢复此存档」即可找回。</p>';
  valid.forEach(function(it){
   html+='<div class="delta"><b>'+esc(it.state.name)+'</b> · 第 '+(it.state.turn||'?')+' 回合 · '+
    esc((typeof it.state.rank==='number'&&RANKS[it.state.rank])?RANKS[it.state.rank]:'未知职级')+
    ' · '+(it.state.over?'<span style="color:#c0161d;font-weight:800">已结束（恢复时自动撤销）</span>':'进行中')+
    '<br><span style="font-size:12px;opacity:.75">键名：'+esc(it.key)+
    (it.savedAt?' · 备份于 '+esc(new Date(it.savedAt).toLocaleString('zh-CN')):'')+
    (it.label?' · '+esc(it.label):'')+'</span>'+
    '<div class="opts" style="margin-top:8px"><button class="opt primary" data-restore193="'+esc(it.key)+'">恢复此存档</button></div></div>';
  });
 }else{
  html+='<p>本地没有扫描到可恢复的仕途存档。若旧档在另一台设备或另一个浏览器里，需要在那台设备上打开本页扫描。</p>';
 }
 if(other.length){
  html+='<div class="delta"><b>其他本地数据（非仕途存档）</b><br>'+
   other.map(function(it){return esc(it.key)+'：'+esc(it.note);}).join('<br>')+'</div>';
 }
 html+='<div class="opts"><button class="opt" id="rvScanBack193" style="text-align:center">返回存档恢复中心</button></div>';
 showSheet(html);
 Array.prototype.forEach.call(document.querySelectorAll('[data-restore193]'),function(b){
  b.addEventListener('click',function(){restoreLocal193(b.getAttribute('data-restore193'));});
 });
 $('rvScanBack193').addEventListener('click',function(){panelRevive192();});
}
function cloudMeta193(){
 try{return JSON.parse(localStorage.getItem('qingyun-cloud-meta193')||'null');}catch(e){return null;}
}
function setCloudMeta193(st){
 if(!st)return;
 try{localStorage.setItem('qingyun-cloud-meta193',JSON.stringify({name:st.name||'',turn:st.turn||0,at:Date.now()}));}catch(e){}
}
var _syncSuppress193='';
var _syncTimer193=null;
window.__qyCloudSync=function(){
 var a=authInfo();if(!a||!a.token||!S)return;
 var meta=cloudMeta193();
 var conflict=meta&&((meta.name&&S.name&&meta.name!==S.name)||((meta.turn||0)>(S.turn||0)+5));
 if(conflict&&!window.__qySyncForce193){
  var sig=S.name+'|'+S.turn;
  if(_syncSuppress193===sig)return;
  showSheet('<div class="kicker">云同步防覆盖</div><h2>云端存档与本机不一致</h2>'+
   '<p>云端记录：<b>'+esc(meta.name||'未知')+'</b> · 第 '+(meta.turn||'?')+' 回合<br>'+
   '本机当前：<b>'+esc(S.name)+'</b> · 第 '+S.turn+' 回合</p>'+
   '<p>为防止高回合存档被静默覆盖，已暂停自动上传。请选择保留哪一份；被覆盖的一份会先自动备份到本地。</p>'+
   '<div class="opts"><button class="opt primary" id="qyConflictPull193">拉取云端对比后选择</button>'+
   '<button class="opt" id="qyConflictPush193">确认上传本机（覆盖云端）</button>'+
   '<button class="opt" id="qyConflictLater193" style="text-align:center">暂不上传，先玩本机</button></div>');
  $('qyConflictPull193').addEventListener('click',function(){afterLoginChoice();});
  $('qyConflictPush193').addEventListener('click',function(){
   window.__qySyncForce193=true;hideSheet();window.__qyCloudSync();
  });
  $('qyConflictLater193').addEventListener('click',function(){
   _syncSuppress193=sig;hideSheet();toast('已暂停云同步，本机进度保留');
  });
  return;
 }
 window.__qySyncForce193=false;
 clearTimeout(_syncTimer193);
 _syncTimer193=setTimeout(function(){
  if(!S)return;
  var snapName=S.name,snapTurn=S.turn;
  apiFetch('/api/save',{method:'PUT',body:JSON.stringify({state:S,profile:profileOf()})}).then(function(r){
   if(r.data&&r.data.ok){
    setCloudMeta193({name:snapName,turn:snapTurn});
    var a2=authInfo();
    if(a2){a2.syncAt=new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});setAuth(a2);}
   }
  }).catch(function(){});
 },1500);
};
afterLoginChoice=function(){
 apiFetch('/api/save').then(function(r){
  var cloud=r.data&&r.data.save;
  if(cloud)setCloudMeta193(cloud);
  if(cloud&&S){
   var diff=(cloud.name&&S.name&&cloud.name!==S.name)||Math.abs((cloud.turn||0)-(S.turn||0))>5;
   showSheet('<div class="kicker">云存档'+(diff?' · 防覆盖确认':'')+'</div><h2>选择要保留的进度</h2>'+
    '<p>云端进度：<b>'+esc(saveInfo192(cloud))+'</b><br>本机进度：<b>'+esc(saveInfo192(S))+'</b></p>'+
    (diff?'<p style="color:#c0161d;font-weight:800">两份存档姓名或回合差距明显，请确认保留哪一份。被覆盖的一份会先自动备份到本地（恢复中心可找回）。</p>'
         :'<p>选一个为准，另一个会被覆盖（覆盖前自动备份到本地）。</p>')+
    '<div class="opts"><button class="opt" id="qyUseCloud">下载云端进度（覆盖本机）</button>'+
    '<button class="opt primary" id="qyUseLocal">上传本机进度（覆盖云端）</button>'+
    '<button class="opt" id="qyKeepBoth193" style="text-align:center">先不选，继续玩本机</button></div>');
   $('qyUseCloud').addEventListener('click',function(){
    backupCurrent193('下载云端存档前本机备份');
    applyCloudSave(cloud);setCloudMeta193(cloud);toast('已恢复云端进度');
   });
   $('qyUseLocal').addEventListener('click',function(){
    backupState193(cloud,'上传本机存档前云端备份');
    window.__qySyncForce193=true;hideSheet();window.__qyCloudSync();toast('本机进度已绑定账号');
   });
   $('qyKeepBoth193').addEventListener('click',function(){
    _syncSuppress193=S.name+'|'+S.turn;hideSheet();toast('未做覆盖，继续本机进度');
   });
  }else if(cloud){
   applyCloudSave(cloud);toast('已恢复云端进度');
  }else{
   window.__qySyncForce193=true;window.__qyCloudSync();toast('本机进度已上传云端');
  }
 }).catch(function(){toast('云存档拉取失败，稍后再试');});
};
var _startGame193=startGame;
var _newGameOk193='';
startGame=function(){
 try{
  if(typeof selTraits!=='undefined'&&selTraits.length!==3){_startGame193();return;}
  var cand=bestLocal193(true);
  if(S&&(!cand||(S.turn||0)>(cand.state.turn||0))){
   cand={key:'当前进度',state:S};
  }
  if(cand&&cand.state&&(cand.state.turn||0)>=6){
   var sig=cand.state.name+'|'+cand.state.turn;
   if(_newGameOk193!==sig){
    _newGameOk193=sig;
    backupState193(JSON.parse(JSON.stringify(cand.state)),'新开局覆盖前自动备份');
    var btn=$('startBtn');
    if(btn&&!$('newGameWarn193')){
     var warn=document.createElement('div');
     warn.id='newGameWarn193';
     warn.style.cssText='background:#fff1f1;border:1px solid #c0161d;color:#8f1218;border-radius:12px;padding:12px 14px;margin:10px 0;font-size:13.5px;line-height:1.7';
     warn.innerHTML='<b>注意：已有高回合存档将被覆盖</b><br>'+esc(saveInfo192(cand.state))+
      '<br>旧档已自动备份到本地（「我的-恢复仕途-扫描本地全部存档」可找回，保留最近 3 份）。确认开新局，请再点一次下方按钮。';
     btn.parentNode.insertBefore(warn,btn);
     btn.textContent='已备份旧档，确认开新局 →';
    }
    toast('已有高回合存档，旧档已备份，再点一次确认开新局');
    return;
   }
  }
 }catch(e){}
 _newGameOk193='';
 _startGame193();
};
window.__v193={version:'v20',scanLocal:scanLocal193,panelScan:panelScan193,restoreLocal:restoreLocal193,
 backupState:backupState193,backupCurrent:backupCurrent193,bestLocal:bestLocal193,cloudMeta:cloudMeta193};

/* ===== v20 平衡与体验大修 =====
   属性边际递减 / 经济底线与借贷 / 组织好感打通 / 清单合并上限与批量办理 /
   去模板化 / 弹窗队列与 toast 限流 / 职级权限 / 批示规则统一 / 埋雷惩罚挂钩金额。
   全部以包装层接入，保留既有系统、账号、存档兼容与浅色 UI；状态挂 S.v20，老存档自动补齐。 */
function ensureV20(){
 if(!S)return null;
 if(!S.v20||typeof S.v20!=='object'||Array.isArray(S.v20))S.v20={};
 var v=S.v20;
 if(v.loan===undefined)v.loan=null;
 if(!isFinite(v.loanCoolUntil))v.loanCoolUntil=0;
 if(!isFinite(v.warnTurn))v.warnTurn=0;
 if(!isFinite(v.debtEvents))v.debtEvents=0;
 if(!isFinite(v.merged))v.merged=0;
 if(!isFinite(v.batch))v.batch=0;
 if(!isFinite(v.abandoned))v.abandoned=0;
 if(!isFinite(v.assessTurn))v.assessTurn=0;
 if(!isFinite(v.assessStart))v.assessStart=0;
 if(!isFinite(v.orgTaskTurn))v.orgTaskTurn=0;
 if(!isFinite(v.orgTaskGain))v.orgTaskGain=0;
 if(!isFinite(v.reportOrgTurn))v.reportOrgTurn=0;
 if(!v.gain||typeof v.gain!=='object')v.gain={turn:0};
 return v;
}
function salaryM20(){return (SALARY[S?S.rank:0]||9)/12;}
function round1_20(x){return Math.round(x*10)/10;}
function cost20(kind){
 var m=salaryM20();
 if(kind==='self')return Math.max(0.1,round1_20(m*0.05));
 if(kind==='delegate')return Math.max(0.1,round1_20(m*0.12));
 if(kind==='coordinate')return Math.max(0.1,round1_20(m*0.18));
 return Math.max(0.1,round1_20(m*0.3));
}
function probRound20(x){
 if(x<=0)return 0;
 var f=Math.floor(x);
 return f+(Math.random()<(x-f)?1:0);
}
function diminish20(key,v){
 if(key==='clean'){return v<85?0.5:(v<90?0.25:(v<95?0.1:0.04));}
 if(key==='health'){return v<70?1:(v<85?0.7:(v<92?0.4:0.15));}
 if(key==='net'||key==='happy'||key==='child'||(key.length===2&&key.charAt(0)==='r')){
  return 0.6*(v<60?1:(v<75?0.55:(v<85?0.32:(v<92?0.16:0.06))));
 }
 var f=v<50?1:(v<60?0.6:(v<70?0.34:(v<78?0.14:(v<85?0.07:(v<90?0.03:(v<95?0.01:0.004))))));
 return (key==='exp'?0.38:0.3)*f;
}
function curVal20(key){
 if(key==='net')return S.net;
 if(key==='happy')return S.happy;
 if(key==='child')return S.child;
 if(key.length===2&&key.charAt(0)==='r')return S.rel[key];
 return S.st[key];
}
function orgUp20(n){
 if(!S||!S.rel)return 0;
 var before=S.rel.rO;
 S.rel.rO=clamp(S.rel.rO+n,0,100);
 return Math.round(S.rel.rO-before);
}
function guardAssess20(){
 try{
  var v=ensureV20(),v18=ensureV18();
  if(!v||!v18)return;
  if(v.assessTurn!==S.turn){v.assessTurn=S.turn;v.assessStart=v18.assess;return;}
  var lo=v.assessStart-6,hi=v.assessStart+6;
  if(v18.assess>hi)v18.assess=hi;
  if(v18.assess<lo)v18.assess=lo;
  v18.assess=clamp(v18.assess,-30,30);
 }catch(e){}
}
function guardMoney20(fromMonthly){
 if(!S)return;
 var v=ensureV20();
 var floored=false;
 if(S.money<-20){S.money=-20;floored=true;}
 S.money=round1_20(S.money);
 if(S.money<=-15&&!v.loan&&S.turn>=v.loanCoolUntil&&!S.over){
  v.loan={amt:8,left:8,monthly:0.8,start:S.turn};
  v.loanCoolUntil=S.turn+12;
  v.debtEvents++;
  S.money=round1_20(Math.min(0,S.money+8));
  if(S.lifeStyle>0)S.lifeStyle=0;
  S.happy=clamp(S.happy-4,0,100);
  log('🏦 个人资金触及警戒线，已办理银行授信/亲友周转 8 万元应急（分 10 期偿还，每月约 0.8 万元），生活方式降级为节俭。资金底线 -20 万元，不再无底透支。','bad');
  toast('资金警戒：已周转借贷 8 万元，生活降级');
 }else if(S.money<0&&v.warnTurn!==S.turn){
  v.warnTurn=S.turn;
  if(S.money<=-10&&S.lifeStyle>0){S.lifeStyle=0;log('⚠️ 个人资金 '+S.money+' 万元，生活方式已降级为节俭，先止血再谈排场。','bad');}
  else log('⚠️ 个人资金为负（'+S.money+' 万元），请控制协调与应酬开支，底线 -20 万元。','bad');
 }
 if(floored&&S.money<=-20){
  if(S.lifeStyle>0)S.lifeStyle=0;
  S.happy=clamp(S.happy-2,0,100);
 }
}
/* ---- 1/2/10: applyDelta 成长递减 + 花费缩放 + 资金底线 ---- */
var _applyDelta20=applyDelta;
applyDelta=function(d,scale){
 if(!S||!d)return _applyDelta20(d,scale);
 scale=scale==null?1:scale;
 var v=ensureV20();
 var born=v.born||S.turn>1;
 var nd={},k;
 for(k in d)nd[k]=d[k];
 if(born){
  for(k in nd){
   var val=nd[k];
   if(typeof val!=='number'||!isFinite(val))continue;
   if(k==='money'&&val<0){
    var mf=clamp(0.45+(S.rank||0)*0.07,0.45,1.3);
    nd[k]=-Math.max(0.1,round1_20(Math.abs(val)*mf));
    continue;
   }
   if(val>0&&k!=='money'&&k!=='babi'){
    var known=['cap','exe','exp','grit','clean','loyal','amb','health','net','happy','child','rL','rO','rR','rS','rM','rJ'];
    if(known.indexOf(k)<0)continue;
    var cur=curVal20(k);
    if(typeof cur!=='number')continue;
    var raw=val*scale;
    var g=probRound20(raw*diminish20(k,cur));
    if(v.gain.turn!==S.turn)v.gain={turn:S.turn};
    var capGain=(['cap','exe','exp','grit','loyal','amb'].indexOf(k)>=0)?2:3;
    var used=v.gain[k]||0;
    if(used+g>capGain)g=Math.max(0,capGain-used);
    v.gain[k]=used+g;
    var denom=Math.max(0.05,scale)*Math.max(0.2,talentMul(k))*Math.max(0.2,routeMul(k));
    nd[k]=g/denom;
   }
  }
 }
 var moneyBefore=S.money;
 var sum=_applyDelta20(nd,scale);
 if(S.money<-20){
  S.money=-20;
  if(sum)sum=sum+'（资金触底 -20万，超出部分不再透支）';
 }
 guardMoney20(false);
 return sum;
};
/* ---- 6: toast 限流合并 ---- */
var _toast20=toast;
var toastState20={lastAt:0,lastMsg:'',count:0,pending:'',timer:null,shown:0,merged:0};
toast=function(msg){
 msg=String(msg||'');
 var now=Date.now(),st=toastState20;
 if(msg===st.lastMsg&&now-st.lastAt<3500){
  st.count++;st.merged++;
  _toast20(msg+'（×'+(st.count+1)+'，已合并）');
  st.lastAt=now;return;
 }
 if(now-st.lastAt<900){
  st.pending=msg;st.merged++;
  if(!st.timer){
   st.timer=setTimeout(function(){
    st.timer=null;
    if(st.pending){var p=st.pending;st.pending='';st.lastAt=0;toast(p);}
   },950);
  }
  return;
 }
 st.lastMsg=msg;st.lastAt=now;st.count=0;st.shown++;
 _toast20(msg);
};
/* ---- 6: 弹窗队列（异步中断排队，流程内点击替换不排队） ---- */
var queue20=[],currentKind20='panel',bypassQueue20=false,lastSheetClick20=0;
try{
 document.addEventListener('click',function(e){
  var t=e.target,sh=document.getElementById('sheet');
  if((sh&&t&&sh.contains&&sh.contains(t))||(t&&t.id==='nextBtn'))lastSheetClick20=Date.now();
 },true);
}catch(e){}
function overlayOpen20(){
 var ov=document.getElementById('overlay');
 return !!(ov&&ov.classList.contains('show'));
}
function queueBadge20(){
 try{
  var sh=document.getElementById('sheet');if(!sh)return;
  var b=document.getElementById('queueBadge20');
  if(!queue20.length){if(b)b.parentNode.removeChild(b);return;}
  if(!b){
   b=document.createElement('div');b.id='queueBadge20';
   b.style.cssText='background:#fff7e6;border:1px solid #d9a441;color:#7a5410;border-radius:10px;padding:8px 12px;margin:0 0 10px;font-size:13px;font-weight:700';
   sh.insertBefore(b,sh.firstChild);
  }
  b.textContent='⏳ 另有 '+queue20.length+' 条待处理（'+queue20.map(function(q){return q.label;}).join('、')+'），关闭当前后依次弹出。';
 }catch(e){}
}
function enqueue20(label,fn){
 if(queue20.length>=5){queue20.shift();}
 queue20.push({label:label,fn:fn});
 queueBadge20();
 toast('已排队：'+label+'（队列 '+queue20.length+' 条）');
 return queue20.length;
}
function maybeQueue20(label,fn){
 if(bypassQueue20||!overlayOpen20())return false;
 if(Date.now()-lastSheetClick20<=150)return false;
 enqueue20(label,fn);
 return true;
}
var _showSheet20=showSheet;
showSheet=function(html,navy){
 var h=String(html||'');
 if(h.indexOf('titlescreen')>=0||h.indexOf('id="startBtn"')>=0)currentKind20='root';
 else if(h.indexOf('突发事件')>=0||h.indexOf('纪委监委')>=0||h.indexOf('组织考察')>=0||
  h.indexOf('公示期')>=0||h.indexOf('月度落实情况报告')>=0||h.indexOf('id="okBtn"')>=0||
  h.indexOf('深夜')>=0&&h.indexOf('来电')>=0)currentKind20='interrupt';
 else currentKind20='panel';
 _showSheet20(html,navy);
 queueBadge20();
};
var _hideSheet20=hideSheet;
hideSheet=function(){
 _hideSheet20();
 currentKind20='panel';
 if(queue20.length){
  setTimeout(function(){
   if(overlayOpen20()||!queue20.length)return;
   var q=queue20.shift();
   bypassQueue20=true;
   try{q.fn();}catch(e){}
   bypassQueue20=false;
   queueBadge20();
  },90);
 }
};
var _showResult20=showResult;
showResult=function(kicker,title,body,sum,cb){
 var args=[kicker,title,body,sum,cb];
 if(maybeQueue20(String(title||kicker||'结果').slice(0,12),function(){_showResult20.apply(null,args);}))return;
 _showResult20.apply(null,args);
};
var _fireEvent20=fireEvent;
fireEvent=function(){
 if(maybeQueue20('突发事件',function(){_fireEvent20();}))return;
 _fireEvent20();
};
var _showReport18_20=showReport18;
showReport18=function(rep){
 if(maybeQueue20('月度落实报告',function(){_showReport18_20(rep);}))return;
 _showReport18_20(rep);
};
var _showDiscipline20=showDiscipline;
showDiscipline=function(title,desc,extra){
 var dp=null;
 try{dp=disciplineProb(extra);}catch(e){}
 if(dp&&dp.fall===0&&dp.warn===0){
  var s0=applyDelta({clean:1,rJ:2});
  log('✅ '+title+'：核查未查实问题，组织澄清正名，程序简化办结。'+(s0?'（'+s0+'）':''),'good');
  save();render();
  _showResult20('核查结果','✅ 未查实 · 澄清正名','举报反映的问题经核查不属实，落马与处分概率均为 0，组织已澄清正名，不再走完整核查流程。',s0);
  return;
 }
 if(maybeQueue20('纪委核查',function(){showDiscipline(title,desc,extra);}))return;
 _showDiscipline20(title,desc,extra);
};
var _showInspection20=showInspection;
showInspection=function(){
 if(maybeQueue20('组织考察',function(){_showInspection20();}))return;
 _showInspection20();
};
var _showNightCall20=showNightCall;
showNightCall=function(){
 if(maybeQueue20('深夜来电',function(){_showNightCall20();}))return;
 _showNightCall20();
};
var _showPublicity20=showPublicity;
showPublicity=function(target,prob,cb){
 if(maybeQueue20('任前公示',function(){_showPublicity20(target,prob,cb);}))return;
 _showPublicity20(target,prob,cb);
};
/* ---- 10: 纪律概率与把柄/金额挂钩，廉洁>=85 免落马可通报批评 ---- */
var _disciplineProb20=disciplineProb;
disciplineProb=function(extra,amount){
 var dp=_disciplineProb20(extra);
 var amt=(typeof amount==='number'&&amount>0)?amount:0;
 var logAmt=amt>0?Math.log(amt+1)/Math.LN10:0;
 if(S&&S.st.clean>=85){
  dp.fall=0;
  dp.warn=Math.round(clamp(8+S.babi*0.25+logAmt*4,0,45)*10)/10;
 }else if(S&&amt>0){
  if(dp.fall>0)dp.fall=Math.round(clamp(dp.fall+logAmt*3,0,92)*10)/10;
  dp.warn=Math.round(clamp(dp.warn+logAmt*2,0,85)*10)/10;
 }
 return dp;
};
function auditProb20(amount){
 var logAmt=amount>0?Math.log(amount+1)/Math.LN10:0;
 if(S.st.clean>=85)return {fall:0,criticize:clamp(10+S.babi*0.3+logAmt*4,0,45)};
 return {fall:clamp(25+S.babi*0.5+logAmt*8-(S.st.clean-50)*0.4,5,95),criticize:0};
}
function trapBabi20(amount){
 var logAmt=amount>0?Math.log(amount+1)/Math.LN10:0;
 return clamp(Math.round(3+logAmt*3),4,18);
}
/* ---- 4: 清单合并同类 + 每月新增上限 6 ---- */
function createdThisMonth20(){
 var v=ensureV18();
 return v.tasks.filter(function(t){return t.created===S.turn;});
}
function mergeTask20(target,title,source,urgency){
 if(!target.mergedTitles20)target.mergedTitles20=[];
 target.mergedTitles20.push(title);
 target.urgency=Math.max(target.urgency||0,urgency||0);
 if(target.mergedTitles20.length===1){
  target.title='综合督办：'+target.title.replace('综合督办：','');
 }
 ensureV20().merged++;
 log('🧩 清单合并同类：「'+title+'」已并入「'+target.title+'」（同类合并 '+target.mergedTitles20.length+' 项），避免积压刷屏。');
 save();
 return target;
}
var _addTask18_20=addTask18;
addTask18=function(title,source,owner,urgency,stepKind,ref){
 var v=ensureV18();if(!v)return null;
 var created=createdThisMonth20();
 var open=openTasks18();
 var i,cand=null;
 for(i=0;i<open.length;i++){
  var t=open[i];
  if(t.created!==S.turn)continue;
  var sameKind=t.ref&&t.ref.stepKind20===stepKind;
  var sameProj=ref&&ref.proj&&t.ref&&t.ref.proj===ref.proj;
  if(sameProj||(sameKind&&(stepKind==='doc'||stepKind==='banzi'||stepKind==='meeting'))){cand=t;break;}
 }
 if(cand&&(stepKind==='doc'||created.length>=4))return mergeTask20(cand,title,source,urgency);
 if(created.length>=6||(created.length>=5&&(urgency||0)<2)){
  var target=null;
  for(i=0;i<open.length;i++)if(open[i].created===S.turn){target=open[i];break;}
  if(!target&&open.length)target=open[0];
  if(target)return mergeTask20(target,title,source,urgency);
 }
 var nt=_addTask18_20(title,source,owner,urgency,stepKind,ref);
 if(nt){
  nt.dueTurn=(nt.dueTurn||S.turn+1)+2;
  nt.feedbackDue=(nt.feedbackDue||S.turn+1)+1;
  if(!nt.ref)nt.ref={};
  nt.ref.stepKind20=stepKind;
 }
 return nt;
};
function counts20(){
 var v=ensureV18();
 var open=openTasks18();
 return {
  open:open.length,
  overdue:open.filter(function(t){return t.dueTurn<S.turn;}).length,
  created:createdThisMonth20().length,
  doneMonth:v.tasks.filter(function(t){return t.status==='done'&&t.doneTurn===S.turn;}).length,
  pendingDocs:pendingDocs18().length
 };
}
function batchTasks20(){
 var open=openTasks18().slice();
 if(!open.length){toast('落实清单已清空，无需批量办理');return {ok:true,done:0};}
 var advanced=0,finished=0,spent=0;
 for(var round20=0;round20<2;round20++)open.forEach(function(t){
  var cur=taskById18(t.id);
  if(!cur||cur.status==='done')return;
  var before=S.money;
  var r=doStep18(cur.id,'phone');
  spent+=Math.max(0,before-S.money);
  if(r&&r.ok&&r.situation){
   var r2=resolveSituation18(cur.id,'coordinate');
   if(r2&&r2.ok){advanced++;if(r2.doneAll)finished++;}
  }else if(r&&r.ok){advanced++;if(r.doneAll)finished++;}
 });
 ensureV20().batch++;
 save();render();
 toast('批量办理完成：推进 '+advanced+' 项，办结 '+finished+' 项');
 log('🧺 批量办理落实清单：推进 '+advanced+' 项、办结 '+finished+' 项（电话调度+协调处置中间情况，协调花费按职级缩放）。','good');
 panelCheck18();
 return {ok:true,advanced:advanced,finished:finished};
}
function abandonTask20(id){
 var t=taskById18(id);
 if(!t||t.status==='done')return {ok:false,error:'事项不存在或已办结'};
 t.status='done';t.doneTurn=S.turn;t.abandoned20=1;t.pendingSituation=null;
 var v18=ensureV18();v18.assess=clamp(v18.assess-1,-30,30);guardAssess20();
 ensureV20().abandoned++;
 var sum=applyDelta({exe:-1});
 log('🗑️ 放弃此事：「'+t.title+'」已放弃（考核分 -1'+(sum?'，'+sum:'')+'），已完成步骤保留在记录中。','bad');
 save();render();
 return {ok:true,task:t};
}
/* ---- 3/4/5: 步骤办理成本缩放 + 中间情况文案扩充 + 组织好感 ---- */
var SIT_POOL20={
 push:['对方推诿：责任单位称人手不足，想把时限往后拖','对方推诿：分管负责人出差，底下人不敢拍板','对方推诿：称上级口径未明，要等文件再动','对方推诿：把皮球踢给另一个部门，两边都不认领','对方推诿：说经费没到位，巧妇难为无米之炊','对方推诿：提出一堆前置条件，件件都要你协调','对方推诿：表面答应，转头就把事项排到下月','对方推诿：责任人请假，交接的人一问三不知'],
 data:['数据对不上：台账数字与现场情况有出入，需重新核对','数据对不上：两个部门报的口径差了三成','数据对不上：附件合计与正文金额对不上账','数据对不上：进度百分比与工程量明显不匹配','数据对不上：名单里有重复人头，疑似凑数','数据对不上：上月数据被原样复制到本月','数据对不上：抽查样本与报表结论完全相反','数据对不上：关键指标缺原始凭证支撑'],
 people:['群众反映：有群众对推进方式提出意见，要求当面解释','群众反映：施工扰民，居民群里已经炸锅','群众反映：补偿标准不一，几户人家堵门讨说法','群众反映：承诺的时限过了，群众质疑政府信用','群众反映：老人不会用手机办手续，要求上门服务','群众反映：商户担心封路影响生意，集体来访','群众反映：家长对学区划分有意见，联名反映','群众反映：网友拍了现场视频，评论区要求回应']
};
var _doStep18_20=doStep18;
doStep18=function(taskId,method,forceSituation){
 var before=S?S.money:0;
 var r=_doStep18_20(taskId,method,forceSituation);
 if(r&&r.ok&&S){
  var charged=round1_20(before-S.money);
  var want=cost20(method==='self'?'self':(method==='delegate'?'delegate':'phone'));
  if(method==='phone')want=0;
  if(charged!==want)S.money=round1_20(S.money+charged-want);
  guardMoney20(false);
  if(r.situation){
   var txt=r.situation.text||'';
   var pool=txt.indexOf('推诿')>=0?SIT_POOL20.push:(txt.indexOf('数据')>=0?SIT_POOL20.data:SIT_POOL20.people);
   r.situation.text=pick(pool);
   var t=taskById18(taskId);
   if(t&&t.pendingSituation)t.pendingSituation.text=r.situation.text;
   save();
  }
 }
 return r;
};
var _finishStep18_20=finishStep18;
finishStep18=function(t,idx,method,note){
 var assessBefore20=0;
 try{assessBefore20=ensureV18().assess;}catch(e){}
 var r=_finishStep18_20(t,idx,method,note);
 try{
  if(r&&r.doneAll){
   var vv=ensureV20();
   if(vv.finishAssessTurn!==S.turn){vv.finishAssessTurn=S.turn;vv.finishAssessGain=0;}
   if(vv.finishAssessGain>=2){
    ensureV18().assess=assessBefore20;
   }else vv.finishAssessGain++;
  }
 }catch(e){}
 try{
  if(t)t.lastWorkTurn20=S.turn;
  if(r&&r.doneAll&&!t.abandoned20){
   var v=ensureV20();
   if(v.orgTaskTurn!==S.turn){v.orgTaskTurn=S.turn;v.orgTaskGain=0;}
   if(v.orgTaskGain<1){
    v.orgTaskGain++;
    var og=orgUp20(1);
    if(og)log('🏅 落实办结获组织肯定（组织部长好感 +'+og+'，本月清单办结组织好感上限 +1）。','good');
   }
  }
  guardAssess20();
 }catch(e){}
 return r;
};
var _resolveSituation18_20=resolveSituation18;
resolveSituation18=function(taskId,choice){
 var t=taskById18(taskId);
 var doneBefore=t?t.steps.filter(function(s){return s.done;}).length:0;
 var before=S?S.money:0;
 var r=_resolveSituation18_20(taskId,choice);
 if(r&&r.ok&&S){
  if(choice==='coordinate'){
   var charged=round1_20(before-S.money);
   var want=cost20('coordinate');
   if(charged!==want)S.money=round1_20(S.money+charged-want);
   guardMoney20(false);
  }
  if(choice==='delay'&&t){
   log('⏳ 接受延期：已完成 '+doneBefore+'/'+t.steps.length+' 步全部保留（进度 '+taskProgress18(t)+'%），时限顺延一个月，不清零重来。');
   save();
  }
 }
 return r;
};
/* ---- 1/3/4: 月度报告考核对称 + 勤奋豁免 + 考核优秀涨组织好感 ---- */
var _monthReport18_20=monthReport18;
monthReport18=function(){
 var rep=_monthReport18_20();
 try{
  var v=ensureV18();
  var cohort=v.tasks.filter(function(t){
   return t.created===S.turn||t.dueTurn===S.turn||t.doneTurn===S.turn;
  });
  if(cohort.length){
   var doneC=cohort.filter(function(t){return t.status==='done';});
   rep.total=cohort.length;rep.done=doneC.length;rep.open=cohort.length-doneC.length;
   rep.rate=Math.round(doneC.length/cohort.length*100);
   rep.highlights=doneC.slice(0,3).map(function(t){return t.title;});
  }
  var open=v.tasks.filter(function(t){return t.created<=S.turn&&t.status!=='done';});
  var overdueEff=open.filter(function(t){
   return t.dueTurn<S.turn&&t.lastWorkTurn20!==S.turn&&taskProgress18(t)<50;
  }).length;
  rep.overdueEff20=overdueEff;
  rep.delta=clamp(Math.round((rep.rate-60)/10)-overdueEff,-6,6);
  var vv=ensureV20();
  if(rep.rate>=85&&rep.delta>=3&&vv.reportOrgTurn!==S.turn){
   vv.reportOrgTurn=S.turn;
   var og2=orgUp20(1);
   if(og2)log('🏅 月度考核优秀（办结率 '+rep.rate+'%），组织好感上升（组织部长好感 +'+og2+'）。','gold');
  }
 }catch(e){}
 return rep;
};
/* ---- 3/8/10: 批文件处置规则 ---- */
function sanitizeRevised20(doc,oldAmount){
 if(!doc)return doc;
 var amt=doc.amount;
 doc.attachAmt=amt;doc.realAmt=amt;doc.trap=0;doc.trapKind='';doc.clue='';
 var oldFmt=oldAmount?fmtAmt18(oldAmount):'';
 var newFmt=fmtAmt18(amt);
 function fixLine(s){
  s=String(s||'');
  if(oldFmt&&oldFmt!==newFmt)s=s.split(oldFmt).join(newFmt);
  return s;
 }
 doc.body=(doc.body||[]).filter(function(p){
  return p.indexOf('单一来源')<0&&p.indexOf('超标准')<0&&p.indexOf('接待保障及职工福利')<0&&
   p.indexOf('占财政收入比例极低')<0&&p.indexOf('附件说明：测算表合计')<0;
 }).map(fixLine);
 doc.attach=(doc.attach||[]).filter(function(a){
  return a.indexOf('拟指定供应商')<0&&a.indexOf('超标准')<0&&a.indexOf('接待费及福利费')<0;
 }).map(fixLine);
 var hasFix=doc.body.some(function(p){return p.indexOf('修改说明')>=0;});
 if(!hasFix)doc.body.push('修改说明：已按批示意见修正原问题，金额与附件测算一致（'+newFmt+'），供应商改为公开比选，支出严格执行标准。');
 else doc.body=doc.body.map(function(p){
  if(p.indexOf('修改说明')>=0)return '修改说明：已按批示意见修正原问题，金额与附件测算一致（'+newFmt+'），供应商改为公开比选，支出严格执行标准。';
  return p;
 });
 var hasAttachFix=doc.attach.some(function(a){return a.indexOf('修正后测算表')>=0;});
 if(!hasAttachFix)doc.attach.push('修改说明及修正后测算表（合计 '+newFmt+'）');
 else doc.attach=doc.attach.map(function(a){
  if(a.indexOf('修正后测算表')>=0)return '修改说明及修正后测算表（合计 '+newFmt+'）';
  return a;
 });
 return doc;
}
var _dispose18_20=dispose18;
dispose18=function(id,action,note){
 var doc=docById18(id);
 if(!doc)return {ok:false,error:'文件不存在'};
 var noteText=String(note||'').trim();
 if(action!=='read'&&!noteText){
  return {ok:false,error:'批示意见不能为空：请先填写意见，或点上方快捷批示填入后再提交'};
 }
 if(action==='defer'&&(doc.deferCount||0)>=2){
  return {ok:false,error:'同一文件最多暂缓 2 次，请作出同意/退回等实质处置'};
 }
 var babiBefore=S.babi,amount=doc.amount||0,wasTrap=!!doc.trap;
 var r=_dispose18_20(id,action,note);
 if(r&&r.ok){
  try{
   if((action==='approve'||action==='principle')&&wasTrap){
    var target=trapBabi20(amount);
    if(S.talent==='qinglian')target=Math.ceil(target/2);
    S.babi=clamp(babiBefore+target,0,100);
    var v=ensureV18();
    v.auditQ.forEach(function(q){if(q.docId===id&&q.kind==='trap')q.amount20=amount;});
    log('⚠️ 误批埋雷文件：涉案金额 '+fmtAmt18(amount)+'，把柄 +'+target+'（与金额挂钩），审计概率随把柄与金额上升。','bad');
   }
   if(action==='return'||action==='reject'){
    if(r.identified){
     var og3=orgUp20(1);
     if(og3)log('🏅 退回埋雷文件获组织肯定（组织部长好感 +'+og3+'）。','gold');
    }else if(wasTrap){
     var og4=orgUp20(1);
     if(og4)log('🛡️ 退回问题文件避开风险，组织好感微升（组织部长好感 +'+og4+'）。');
    }
    var v2=ensureV18();
    if(v2.revisedQ.length){
     var last=v2.revisedQ[v2.revisedQ.length-1];
     if(last&&last.doc)sanitizeRevised20(last.doc,amount);
    }
   }
   guardAssess20();guardMoney20(false);save();render();
  }catch(e){}
 }
 return r;
};
/* ---- 10: 审计翻旧账概率化 ---- */
var _v18Monthly20=v18Monthly;
v18Monthly=function(){
 try{
  var v=ensureV18();
  if(v&&S&&!S.over){
   v.auditQ=v.auditQ.filter(function(q){
    if(q.due>S.turn||q.kind!=='trap')return true;
    var amt=q.amount20||0;
    var ap=auditProb20(amt);
    if(S.st.clean>=85){
     if(Math.random()*100<ap.criticize){
      var s=applyDelta({rO:-2,amb:-2});
      v.assess=clamp(v.assess-2,-30,30);
      log('🔍 审计翻查旧批示【'+q.no+'】：你廉洁过硬免于落马，但程序瑕疵被通报批评，考核分 -2。'+(s?'（'+s+'）':''),'bad');
     }else{
      log('🔍 审计翻查旧批示【'+q.no+'】：你廉洁过硬，谈话提醒后未予追究。');
     }
     return false;
    }
    if(Math.random()*100>=ap.fall){
     log('🔍 审计抽查旧批示【'+q.no+'】未深挖（查处概率约 '+Math.round(ap.fall)+'%，与把柄/金额相关），暂时侥幸过关。');
     return false;
    }
    q.auditHit20=1;
    return true;
   });
  }
 }catch(e){}
 _v18Monthly20();
 guardAssess20();guardMoney20(false);
};
/* ---- 2: 配偶来电扣费合理化 ---- */
var _resolveNightCall20=resolveNightCall;
resolveNightCall=function(c,how){
 var before=S?S.money:0;
 _resolveNightCall20(c,how);
 try{
  if(c&&c.id==='family'&&how==='answer'&&S){
   var charged=round1_20(before-S.money);
   var want=Math.min(0.8,Math.max(0.3,round1_20(salaryM20()*0.8)));
   if(charged>want){
    S.money=round1_20(S.money+charged-want);
    log('🏥 家人急诊实际自付约 '+want+' 万元（医保报销后），不再一笔扣掉数月工资。');
    save();render();
   }
  }
  guardMoney20(false);
 }catch(e){}
};
/* ---- 5: 生活行动专属流程 + 放弃此事 ---- */
var _classifyAct19_20=classifyAct19;
classifyAct19=function(act){
 var n=(act&&act.n)||'';
 if(act&&act.id==='family')return 'life';
 if(n.indexOf('陪家人')>=0||n.indexOf('休养')>=0||n.indexOf('探亲')>=0||n.indexOf('体检')>=0||n.indexOf('健身')>=0)return 'life';
 return _classifyAct19_20(act);
};
var _steps19_20=steps19;
steps19=function(kind,act,m){
 if(kind!=='life')return _steps19_20(kind,act,m);
 var sits=['孩子临时想去看一场电影，配偶笑着说听你的。','父母打来视频电话，念叨着让你注意身体。',
  '配偶提起一件家里的小事，语气里有点委屈。','邻居送来一袋自家种的菜，顺口聊起社区新鲜事。',
  '手机里工作群消息不断，配偶默默把你的手机扣在桌上。','孩子拿着作业来问一道题，眼巴巴等你讲。',
  '天气预报说明天降温，配偶提醒你添衣。','老朋友约周末小聚，配偶问你要不要去。'];
 var sit=pick(sits);
 return [
  {t:'定休养安排',d:'这不是工作事项，不用汇报、不用批示。先定下来：这半天怎么陪家人、怎么休养。',opts:[
   opt19('陪家人近郊走走','放下手机，专心陪伴',2,{happy:3,rS:2,health:2}),
   opt19('在家做一顿饭','烟火气最治愈',2,{happy:3,child:1,rS:2}),
   opt19('规律作息，晨跑+早睡','把身体调回来',2,{health:4,happy:1}),
   opt19('躺平刷手机','休息了，又好像没休息',0,{health:1})]},
  {t:'陪伴环节',d:'小插曲：'+sit,opts:[
   opt19('认真回应，陪到底','家人要的其实是你在场',2,{rS:3,happy:2,child:1}),
   opt19('简单应付两句','心不在焉，家人看得出来',0,{happy:-1}),
   opt19('又打开工作群处理公务','休养打了折扣',-1,{exe:1,happy:-2,rS:-1})]},
  {t:'收尾：给家人一个交代',d:'休养结束前，把下次陪伴的时间也约好。',opts:[
   opt19('约好下个休息日','说到做到，幸福感拉满',2,{happy:2,rS:2}),
   opt19('给父母打个长电话','报平安，也听听唠叨',1,{happy:2,loyal:1}),
   opt19('默默回去加班','家人叹了口气',-1,{happy:-2,health:-1})]}
 ];
};
var _panelFlow19_20=panelFlow19;
panelFlow19=function(){
 _panelFlow19_20();
 try{
  var sh=document.getElementById('sheet');if(!sh)return;
  if(document.getElementById('flowAbandon20'))return;
  var v=ensureV19();if(!v||!v.flow)return;
  var box=document.createElement('div');box.className='opts';
  box.innerHTML='<button class="opt" id="flowAbandon20">🗑️ 放弃此事<small>小惩罚：执行力 -1，不耗行动，已办步骤不结算</small></button>';
  sh.appendChild(box);
  document.getElementById('flowAbandon20').addEventListener('click',function(){
   var f=ensureV19().flow;
   ensureV19().flow=null;
   ensureV20().abandoned++;
   var sum=applyDelta({exe:-1});
   log('🗑️ 放弃未办完事项「'+(f?f.actName:'')+'」（'+(sum||'执行力 -1')+'），不再被未办流程卡住。','bad');
   save();hideSheet();render();toast('已放弃此事，可改做其他行动');
  });
 }catch(e){}
};
/* ---- 5: 标题句式与中间情况扩充 ---- */
try{
 var extraTitles20=['关于{obj}{prob}的专题请示','{obj}关于{prob}有关情况的报告','关于加强{obj}{prob}工作的通知',
  '{obj}{prob}专项整治工作方案','关于{obj}{prob}整改落实情况的通报','{obj}{prob}问题清单及整改台账',
  '关于协调解决{obj}{prob}的函','{obj}关于{prob}的督查专报'];
 for(var tk20 in TITLE19){
  extraTitles20.forEach(function(t){if(TITLE19[tk20].indexOf(t)<0)TITLE19[tk20].push(t);});
 }
 var extraSit20=['财务提醒：本笔支出需走政府采购程序，不能直接指定。','纪检提醒：相关人员与经办人存在亲属关系，需回避。',
  '基层反馈：政策口径在乡镇执行时变了样。','专家意见：方案技术路线可行，但造价偏高。',
  '媒体关注：本地自媒体正在打听此事进展。','信访预警：同类诉求本月已出现第三起。',
  '上级督查：督查组明天可能到现场核查。','审计提示：去年同类项目刚被审计指出问题。',
  '群众代表：希望公示整改进展，接受监督。','部门会商：两个部门对责任划分仍有分歧。',
  '现场情况：原定点位施工，临时改道影响进度。','舆情苗头：短视频评论区出现质疑声音。',
  '资金情况：上级专项资金尚未下达，需垫付调度。','人员情况：关键经办人刚轮岗，交接不完整。',
  '法规提醒：新规下月施行，旧办法需同步调整。','安全提醒：现场发现一处临时用电隐患。',
  '信访回访：上次承诺的事项群众还在等结果。','考核提醒：该指标已连续两月排名靠后。'];
 extraSit20.forEach(function(t){if(SIT19.indexOf(t)<0)SIT19.push(t);});
}catch(e){}
/* ---- 7: 年度预算等重大决策职级权限 ---- */
var _panelBudget20=panelBudget;
panelBudget=function(){
 _panelBudget20();
 try{
  var seg=seg17(),sh=document.getElementById('sheet');if(!sh)return;
  var note=document.createElement('div');
  note.style.cssText='background:#eef4ff;border:1px solid #9db8e8;color:#1d3a5f;border-radius:10px;padding:10px 12px;margin:10px 0;font-size:13px;line-height:1.7';
  if(seg===0){
   note.innerHTML='<b>职级权限：科员段只能提建议。</b>年度预算分配、卖地增收、年中预算调整等重大决策由处级以上拍板，你可提交建议呈领导。';
   sh.insertBefore(note,sh.children[2]||null);
   Array.prototype.forEach.call(sh.querySelectorAll('[data-binc],[data-bdec]'),function(b){b.disabled=true;b.style.opacity='.45';});
   ['budgetSell','budgetAdjust'].forEach(function(id){var b=document.getElementById(id);if(b){b.disabled=true;b.style.opacity='.45';}});
   var box=document.createElement('div');box.className='opts';
   box.innerHTML='<button class="opt primary" id="budgetSuggest20">📝 提交预算建议呈领导<small>科员权限：提建议，不直接决策</small></button>';
   sh.appendChild(box);
   document.getElementById('budgetSuggest20').addEventListener('click',function(){
    var s=applyDelta({cap:1,rL:1});
    log('📝 你提交了年度预算建议（民生优先、压减一般性支出），呈领导审定。'+(s?'（'+s+'）':''),'good');
    save();hideSheet();render();toast('预算建议已呈领导');
   });
  }else if(seg===1){
   note.innerHTML='<b>职级权限：科级段审核把关。</b>可调整分配建议稿；卖地增收、年中预算调整等重大决策需处级以上拍板。';
   sh.insertBefore(note,sh.children[2]||null);
   ['budgetSell','budgetAdjust'].forEach(function(id){var b=document.getElementById(id);if(b){b.disabled=true;b.style.opacity='.45';}});
  }else{
   note.innerHTML='<b>职级权限：'+perm18().label+'。</b>可决策年度预算分配与重大调整，决策后果计入债务与考核。';
   sh.insertBefore(note,sh.children[2]||null);
  }
 }catch(e){}
};
/* ---- 8/9: 批文件详情快捷批示 + 规则标注 + 375px 布局 ---- */
var _panelDocDetail18_20=panelDocDetail18;
panelDocDetail18=function(id){
 _panelDocDetail18_20(id);
 try{
  var sh=document.getElementById('sheet');if(!sh)return;
  var ta=document.getElementById('note18');
  if(ta&&!document.getElementById('noteChips20')){
   var chips=[['同意，照此办理，限期办结并反馈','同意'],['原则同意，完善方案后推进，注意廉政风险','原则同意'],
    ['金额与附件对不上，退回重报并说明情况','退回重报'],['暂缓，下月再议，先补充材料核实数据','暂缓'],
    ['已阅，请抓好落实并及时反馈','圈阅已阅'],['请财政、纪委相关部门会签后推进','请会签']];
   var box=document.createElement('div');
   box.id='noteChips20';box.className='chips';box.style.margin='8px 0';
   box.innerHTML=chips.map(function(c,i){
    return '<button type="button" class="chip" data-notechip20="'+i+'">'+c[1]+'</button>';
   }).join('');
   ta.parentNode.insertBefore(box,ta);
   var rule=document.createElement('p');
   rule.style.cssText='font-size:12.5px;color:#6B7686;line-height:1.7';
   rule.innerHTML='批示规则：<b>意见不能为空</b>（点快捷批示可填入）；<b>暂缓</b>下月再议、不计超期、同文件最多 2 次；<b>圈阅</b>仅报告/纪要/督查类，圈阅即办结留痕、不生成落实项；退回重报的修正版金额与附件一致。';
   ta.parentNode.appendChild(rule);
   Array.prototype.forEach.call(box.querySelectorAll('[data-notechip20]'),function(b){
    b.addEventListener('click',function(){
     ta.value=chips[+b.getAttribute('data-notechip20')][0];
     Array.prototype.forEach.call(box.querySelectorAll('.chip'),function(x){x.classList.remove('sel');});
     b.classList.add('sel');
     ta.style.borderColor='#2563EB';ta.style.boxShadow='0 0 0 3px rgba(37,99,235,.18)';
     Array.prototype.forEach.call(sh.querySelectorAll('[data-dispose18]'),function(x){
      x.style.outline='2px solid rgba(37,99,235,.55)';x.style.outlineOffset='1px';
     });
     toast('批示已填入，点下方处置按钮提交');
    });
   });
   ta.addEventListener('input',function(){
    var has=ta.value.trim().length>0;
    Array.prototype.forEach.call(sh.querySelectorAll('[data-dispose18]'),function(x){
     x.style.outline=has?'2px solid rgba(37,99,235,.55)':'';
    });
   });
   if(!sh._noteGuard20){
    sh._noteGuard20=true;
    sh.addEventListener('click',function(e){
     var ta2=document.getElementById('note18');if(!ta2)return;
     var t=e.target;
     while(t&&t!==sh&&!(t.getAttribute&&t.getAttribute('data-dispose18')))t=t.parentNode;
     if(!t||t===sh)return;
     if(t.getAttribute('data-dispose18')==='read')return;
     if(!ta2.value.trim()){
      e.stopPropagation();e.preventDefault();
      ta2.style.borderColor='#c0161d';ta2.style.boxShadow='0 0 0 3px rgba(192,22,29,.18)';
      ta2.focus();
      toast('批示意见不能为空：先填写或点快捷批示填入');
     }
    },true);
   }
  }
  Array.prototype.forEach.call(sh.querySelectorAll('[data-dispose18]'),function(b){
   var a=b.getAttribute('data-dispose18');
   if(a==='defer'&&b.textContent.indexOf('最多2次')<0)b.innerHTML=b.innerHTML+'<small>下月再议 · 不计超期 · 最多2次</small>';
   if(a==='read'&&b.textContent.indexOf('办结留痕')<0)b.innerHTML=b.innerHTML+'<small>仅报告/纪要/督查 · 办结留痕</small>';
  });
 }catch(e){}
};
/* ---- 4/9: 落实清单批量入口 + 放弃 + 口径统一 ---- */
var _taskCard18_20=taskCard18;
taskCard18=function(t){
 var html=_taskCard18_20(t);
 html=html.split('耗1行动+0.2万').join('耗1行动+'+cost20('self')+'万');
 html=html.split('花0.5万经费').join('花'+cost20('delegate')+'万经费（按职级缩放）');
 if(t&&t.status!=='done'){
  var btn20='<button class="opt" data-abandon20="'+t.id+'">🗑️ 放弃此事<small>考核分 -1，已完成步骤保留记录</small></button>';
  var cut20=html.lastIndexOf('</div></div>');
  if(cut20>=0)html=html.slice(0,cut20)+btn20+'</div></div>';
  else html=html+btn20;
 }
 if(t&&t.mergedTitles20&&t.mergedTitles20.length){
  html=html.replace('进度 ','合并同类 '+t.mergedTitles20.length+' 项 · 进度 ');
 }
 return html;
};
var _panelCheck18_20=panelCheck18;
panelCheck18=function(){
 _panelCheck18_20();
 try{
  var sh=document.getElementById('sheet');if(!sh)return;
  var c=counts20();
  var info=document.createElement('div');
  info.style.cssText='background:#eef4ff;border:1px solid #9db8e8;color:#1d3a5f;border-radius:10px;padding:10px 12px;margin:10px 0;font-size:13px;line-height:1.7';
  info.innerHTML='<b>清单口径（全游戏统一）：</b>未办结 '+c.open+' 项（含欠账 '+c.overdue+' 项）· 本月新增 '+c.created+'/上限 6 项（超出自动合并综合督办）· 本月办结 '+c.doneMonth+' 项 · 待批文件 '+c.pendingDocs+' 份。超期惩罚只罚未推进且进度&lt;50% 的欠账，勤奋推进不误伤。';
  var h2=sh.querySelector('h2');
  if(h2&&h2.nextSibling)sh.insertBefore(info,h2.nextSibling);else sh.insertBefore(info,sh.firstChild);
  var box=document.createElement('div');box.className='opts';
  box.innerHTML='<button class="opt primary" id="batchCheck20">🧺 批量办理全部未办结（电话调度）<small>逐项推进当前步，中间情况自动协调处置</small></button>';
  sh.appendChild(box);
  document.getElementById('batchCheck20').addEventListener('click',function(){batchTasks20();});
  Array.prototype.forEach.call(sh.querySelectorAll('[data-abandon20]'),function(b){
   b.addEventListener('click',function(){
    var r=abandonTask20(b.getAttribute('data-abandon20'));
    toast(r.ok?'已放弃此事':'放弃失败');
    if(r.ok)panelCheck18();
   });
  });
 }catch(e){}
};
var _panelSituation18_20=panelSituation18;
panelSituation18=function(sit){
 _panelSituation18_20(sit);
 try{
  var sh=document.getElementById('sheet');if(!sh)return;
  Array.prototype.forEach.call(sh.querySelectorAll('[data-sit18]'),function(b){
   if(b.getAttribute('data-sit18')==='coordinate')b.innerHTML=b.innerHTML.split('花0.8万').join('花'+cost20('coordinate')+'万（按职级缩放）');
   if(b.getAttribute('data-sit18')==='delay'&&b.textContent.indexOf('保留已完成')<0)b.innerHTML=b.innerHTML+'<small>保留已完成步骤，时限顺延</small>';
  });
  var box=document.createElement('div');box.className='opts';
  box.innerHTML='<button class="opt" id="sitAbandon20">🗑️ 放弃此事<small>考核分 -1，已完成步骤保留记录</small></button>';
  sh.appendChild(box);
  document.getElementById('sitAbandon20').addEventListener('click',function(){
   var r=abandonTask20(sit.taskId);
   toast(r.ok?'已放弃此事':'放弃失败');
   panelCheck18();
  });
 }catch(e){}
};
/* ---- 9: 社交未读上限与重要提醒 ---- */
var _wxPushMsg20=wxPushMsg;
wxPushMsg=function(conv,who,msg){
 _wxPushMsg20(conv,who,msg);
 try{
  if(!S||!S.wxConvs)return;
  var box=S.wxConvs[conv]||S.wxConvs.work;
  if(box){
   if((box.unread||0)>20)box.unread=20;
   var important=who==='discipline'||who==='leader'||
    String(msg).indexOf('特急')>=0||String(msg).indexOf('审计')>=0||
    String(msg).indexOf('纪委')>=0||String(msg).indexOf('催办')>=0;
   if(important){
    box.important20=(box.important20||0)+1;
    toast('🔔 重要提醒：'+String(msg).slice(0,36));
   }
  }
  wxSyncBadge();
  if((S.wxBadge||0)>99)S.wxBadge=99;
 }catch(e){}
};
/* ---- 9: 影子对手竞争透明 ---- */
var _panelSeason20=panelSeason;
panelSeason=function(){
 _panelSeason20();
 try{
  ensureV7();
  var sh=document.getElementById('sheet');if(!sh)return;
  var my=mySeasonScore();
  var rows=S.rivals.slice().sort(function(a,b){return b.score-a.score;}).map(function(r){
   var rr=rivalRank(r);
   var nextAt=(rr+1)*1500;
   return '<div class="seasonrow"><span>'+esc(r.name)+' <small style="color:#6B7686">'+esc(r.tag)+'</small></span>'+
    '<span>'+RANKS[rr]+' · '+Math.round(r.score)+' 分 · 月均约 +'+Math.round(r.pace)+' 分 · 距下一级 '+
    Math.max(0,Math.round(nextAt-r.score))+' 分 · 与你差 '+(Math.round(r.score-my)>=0?'+':'')+Math.round(r.score-my)+' 分</span></div>';
  }).join('');
  var box=document.createElement('div');
  box.innerHTML='<h3 style="margin:14px 0 4px">🔍 竞争透明面板</h3>'+
   '<p style="font-size:13px;line-height:1.7;color:#445">规则明示：影子对手每月按各自 pace 推进（约 55-115 分/月，带随机波动），每满 1500 分晋升一级；你的评分由职级、综合属性、资金、家庭与把柄共同决定。差距与下一级门槛如下，不搞暗箱。</p>'+rows;
  sh.appendChild(box);
 }catch(e){}
};
/* ---- 9: 舆情入口醒目 + 主界面口径 + 未读上限显示 ---- */
var _render20=render;
render=function(){
 _render20();
 try{
  if(!S)return;
  ensureV20();guardMoney20(false);
  var wb=document.getElementById('wxBadge');
  if(wb&&(S.wxBadge||0)>99)wb.textContent='99+';
  var card=document.getElementById('v18Cards');
  if(card&&!document.getElementById('countsLine20')){
   var c=counts20();
   var line=document.createElement('div');
   line.id='countsLine20';
   line.style.cssText='font-size:12.5px;color:#445;line-height:1.7;margin-top:6px';
   line.textContent='清单口径：未办结 '+c.open+' 项（含欠账 '+c.overdue+'）· 本月新增 '+c.created+'/6 · 本月办结 '+c.doneMonth+' 项';
   card.appendChild(line);
  }else if(card){
   var c2=counts20(),line2=document.getElementById('countsLine20');
   if(line2)line2.textContent='清单口径：未办结 '+c2.open+' 项（含欠账 '+c2.overdue+'）· 本月新增 '+c2.created+'/6 · 本月办结 '+c2.doneMonth+' 项';
  }
  var prof=document.getElementById('profile');
  var banner=document.getElementById('opinionBanner20');
  var hot=S.opinion&&(S.opinion.active||(S.opinion.heat||0)>=60);
  if(hot&&prof&&prof.parentNode){
   if(!banner){
    banner=document.createElement('button');
    banner.id='opinionBanner20';banner.type='button';
    banner.style.cssText='display:block;width:100%;text-align:left;background:#fdecec;border:1.5px solid #e02b20;color:#8f1218;border-radius:14px;padding:12px 14px;margin:10px 0;font-weight:800;font-size:14px;cursor:pointer';
    prof.parentNode.insertBefore(banner,prof.nextSibling);
    banner.addEventListener('click',function(){if(!busy)panelOpinion();});
   }
   banner.textContent='📣 舆情处置入口：'+(S.opinion.active?('进行中「'+S.opinion.active.topic+'」热度 '+Math.round(S.opinion.active.heat)):'舆情热度 '+Math.round(S.opinion.heat))+'，点此立即处置 →';
   banner.style.display='block';
  }else if(banner){
   banner.style.display='none';
  }
 }catch(e){}
};
/* ---- 2/9: 月度推进借贷偿还 / 生活降级 / 重开清理 ---- */
var _nextTurn20=nextTurn;
nextTurn=function(){
 if(!S||S.over||busy||S.acts>0)return _nextTurn20();
 var v=ensureV20();
 var assessBefore20=0;
 try{assessBefore20=ensureV18().assess;}catch(e){}
 if(S.money<=-10&&S.lifeStyle>0)S.lifeStyle=0;
 else if(S.money<0&&S.lifeStyle>1)S.lifeStyle=1;
 _nextTurn20();
 try{
  var v18w=ensureV18();
  if(v18w.assess>0)v18w.assess=Math.max(0,v18w.assess-1);
  else if(v18w.assess<0)v18w.assess=Math.min(0,v18w.assess+1);
  v18w.assess=clamp(v18w.assess,assessBefore20-6,assessBefore20+6);
  v18w.assess=clamp(v18w.assess,-30,30);
 }catch(e){}
 try{
  if(v.loan&&S&&!S.over){
   var pay=Math.min(v.loan.monthly,v.loan.left);
   v.loan.left=round1_20(v.loan.left-pay);
   S.money=round1_20(S.money-pay);
   log('🏦 周转借贷偿还 '+pay+' 万元，剩余 '+v.loan.left+' 万元。');
   if(v.loan.left<=0){v.loan=null;log('✅ 周转借贷已还清，资金警戒解除。','good');}
  }
  guardMoney20(true);guardAssess20();
  var vv=ensureV20();vv.assessTurn=S.turn;
  try{vv.assessStart=ensureV18().assess;}catch(e){}
  save();render();
 }catch(e){}
};
var _startGame20=startGame;
startGame=function(){
 queue20=[];toastState20.pending='';toastState20.lastMsg='';
 var before=S;
 _startGame20();
 try{
  if(S&&S!==before){
   ensureV20().born=true;
   var mc=document.getElementById('modeCard');
   if(mc){mc.innerHTML='';mc.style.display='none';}
   var banner=document.getElementById('opinionBanner20');
   if(banner)banner.style.display='none';
   var err=document.getElementById('errBar');
   if(err)err.style.display='none';
   save();render();
  }
 }catch(e){}
};
var _showStart20=showStart;
showStart=function(){
 queue20=[];
 _showStart20();
};
var _chooseFlow19_20=chooseFlow19;
chooseFlow19=function(i){
 try{
  var v=ensureV19(),f=v&&v.flow;
  if(f&&f.kind==='docs'&&f.step===1&&pendingDocs18().filter(function(x){return x.status==='pending';}).length===0){
   f.score+=2;f.choices.push('收件箱已清空，本轮批阅结算');
   advanceFlow19();return;
  }
 }catch(e){}
 _chooseFlow19_20(i);
};
/* ---- 平衡说明入口（入口不丢，新增可达） ---- */
function panelBalance20(){
 var c=S?counts20():{open:0,overdue:0,created:0,doneMonth:0,pendingDocs:0};
 showSheet('<div class="kicker">v20 平衡与体验</div><h2>⚖️ 平衡规则说明</h2>'+
  '<p style="line-height:1.9"><b>成长：</b>属性边际递减，90+ 极难上涨；考核分月变化上下限对称 ±6。<br>'+
  '<b>经济：</b>个人资金底线 -20 万元，触及 -15 万元触发周转借贷与生活降级；协调花费按职级与工资量级缩放（当前亲自办 '+cost20('self')+' 万 / 派人 '+cost20('delegate')+' 万 / 协调 '+cost20('coordinate')+' 万）。<br>'+
  '<b>组织好感：</b>退回埋雷、落实办结、考核优秀均涨组织好感。<br>'+
  '<b>清单：</b>同类合并、每月新增上限 6 项、超出并入综合督办；清单页可批量办理。当前未办结 '+c.open+' 项，本月新增 '+c.created+'/6。<br>'+
  '<b>批示：</b>意见不能为空，快捷批示填入后高亮提交；暂缓最多 2 次，圈阅仅报告/纪要/督查。<br>'+
  '<b>权限：</b>年度预算等重大决策按职级过滤，科员只能提建议。<br>'+
  '<b>埋雷：</b>误批把柄与金额挂钩，审计概率与把柄/金额相关；廉洁≥85 免落马，但可通报批评。</p>'+
  '<div class="opts"><button class="opt" id="balDocs20">🖊️ 去批文件</button>'+
  '<button class="opt" id="balCheck20">✅ 去落实清单（批量办理）</button></div>'+panelClose());
 bindClose();
 var b1=document.getElementById('balDocs20');if(b1)b1.addEventListener('click',panelDocs18);
 var b2=document.getElementById('balCheck20');if(b2)b2.addEventListener('click',panelCheck18);
}
try{
 NAV12.forEach(function(g){
  if(g.id==='work')g.items.push(['panel:balance20','平衡规则','chart']);
 });
 DIRECT12.balance20=function(){panelBalance20();};
}catch(e){}
/* ---- 6: 375px 布局 / 印章不压正文 / 底部按钮不重叠 ---- */
try{
 var st20=document.createElement('style');
 st20.textContent=
  '.reddoc .rd-sign .seal,.reddoc .seal{position:static !important;display:inline-flex;align-items:center;justify-content:center;width:64px;height:64px;margin:8px 0 0 8px;vertical-align:middle}'+
  '.reddoc .rd-sign{padding-right:0;overflow:visible}'+
  '.sheet .opts{clear:both}'+
  '.sheetClose{margin:0 0 8px 8px}'+
  '@media (max-width:480px){.sheet{padding:16px 14px calc(28px + env(safe-area-inset-bottom));max-width:100vw}'+
  '.sheet .opts{gap:8px;margin-top:12px}.sheet .opt{min-height:48px;padding:13px 14px;font-size:14.5px}'+
  '.reddoc{padding:18px 14px 14px}.reddoc p{font-size:14px;line-height:1.85}'+
  '.chips{gap:6px}.chip{padding:8px 12px;font-size:13px}}';
 document.head.appendChild(st20);
}catch(e){}
try{
 if(window.__v18){
  window.__v18.dispose18=dispose18;window.__v18.addTask18=addTask18;
  window.__v18.doStep18=doStep18;window.__v18.resolveSituation18=resolveSituation18;
  window.__v18.panelDocDetail18=panelDocDetail18;window.__v18.panelCheck18=panelCheck18;
  window.__v18.panelDocs18=panelDocs18;window.__v18.genDocs18=genDocs18;
  window.__v18.genChecklist18=genChecklist18;window.__v18.monthReport18=monthReport18;
  window.__v18.v18Monthly=v18Monthly;window.__v18.taskCard18=taskCard18;
 }
 if(window.__v19){
  window.__v19.classifyAct19=classifyAct19;window.__v19.startFlow19=startFlow19;
  window.__v19.panelFlow19=panelFlow19;window.__v19.chooseFlow19=chooseFlow19;
 }
}catch(e){}
window.__v20={version:'v20',ensureV20:ensureV20,diminish:diminish20,cost:cost20,salaryM:salaryM20,
 counts:counts20,batchTasks:batchTasks20,abandonTask:abandonTask20,panelBalance:panelBalance20,
 disciplineProb:disciplineProb,auditProb:auditProb20,trapBabi:trapBabi20,
 queue:function(){return queue20;},enqueue:enqueue20,toastState:function(){return toastState20;},
 sitPool:SIT_POOL20,state:function(){return S;},
 titleCounts:function(){var o={};for(var k in TITLE19)o[k]=TITLE19[k].length;return o;},
 sit19Count:function(){return SIT19.length;}};
try{if(S){ensureV20();guardMoney20(false);}}catch(e){}

(function boot(){
 try{S=load();}catch(e){S=null;}
 try{healDex();}catch(e){try{DEX={ach:{},endings:{},events:{},posts:[],scriptWins:[],challengeWins:[],talentPoints:0};}catch(e2){}}
 try{
  if(S){
   var _wasBroken=false;
   try{_wasBroken=!S.name||S.name==='—'||!S.st||typeof S.st!=='object'||Array.isArray(S.st)||!S.rel||typeof S.rel!=='object'||Array.isArray(S.rel)||!Array.isArray(S.log);}catch(e){_wasBroken=true;}
   ensureAllSafe();
   render(); // render 内含自检，空白会自动保底重渲染
   if(_wasBroken){try{save();}catch(e){}toast('🛠️ 检测到残缺存档，已自动修复，可继续游玩');}
   else if(!S.over)toast('已恢复进度：第 '+S.turn+' 回合 · '+RANKS[S.rank]);
  }else{
   try{showStart();}
   catch(e){
    S=fallbackState(null);ensureAllSafe();render();
    toast('🛠️ 开局异常已拦截，已进入可玩状态');
   }
  }
 }catch(e){
  try{
   S=fallbackState(S);ensureAllSafe();save();render();
   toast('🛠️ 存档异常已拦截，已恢复可玩状态');
  }catch(e2){
   try{if(window.__qingyunShowErr)window.__qingyunShowErr(e2&&e2.message||e2);}catch(e3){}
   try{showStart();}catch(e4){
    try{S=fallbackState(null);render();}catch(e5){}
   }
  }
 }
})();
})();
/* ===== v13 深色沉浸：夜景背景 / HUD快捷 / 侧栏 / 胶囊标签 ===== */
(function(){
 try{
  var bg=document.createElement('div');bg.className='nightbg';bg.setAttribute('aria-hidden','true');
  var stars='',lights='',i,x,y;
  for(i=0;i<46;i++){x=(i*137)%900;y=(i*53)%150;
   stars+='<circle class="'+(i%2?'tw':'tw2')+'" cx="'+x+'" cy="'+y+'" r="'+(i%3?1.1:1.7)+'" fill="#f5eeda"/>';}
  for(i=0;i<70;i++){x=20+((i*89)%860);y=238+((i*37)%86);
   lights+='<rect class="'+(i%3?'tw2':'tw')+'" x="'+x+'" y="'+y+'" width="3.4" height="4.6" fill="#ffd678"/>';}
  bg.innerHTML='<svg viewBox="0 0 900 360" preserveAspectRatio="xMidYMax slice">'+stars+
   '<circle cx="792" cy="52" r="21" fill="#f5ecd2" opacity="0.92"/><circle cx="803" cy="45" r="18" fill="#06231b"/>'+
   '<path d="M0 252 L90 214 L180 244 L300 206 L430 242 L560 212 L700 244 L810 220 L900 246 L900 360 L0 360 Z" fill="#0a2e26" opacity="0.75"/>'+
   '<g fill="#07231b"><rect x="30" y="196" width="42" height="130"/><rect x="86" y="168" width="34" height="158"/>'+
   '<rect x="132" y="212" width="48" height="114"/><rect x="640" y="182" width="38" height="144"/>'+
   '<rect x="692" y="214" width="50" height="112"/><rect x="756" y="192" width="34" height="134"/><rect x="804" y="222" width="44" height="104"/></g>'+lights+
   '<g><rect x="356" y="246" width="188" height="80" fill="#0d3b30"/><path d="M342 246 L450 202 L558 246 Z" fill="#07231b"/>'+
   '<rect x="366" y="240" width="168" height="7" fill="#d9b45b"/>'+
   '<g fill="#f0d98c" opacity="0.9"><rect x="376" y="256" width="11" height="64"/><rect x="404" y="256" width="11" height="64"/>'+
   '<rect x="432" y="256" width="11" height="64"/><rect x="460" y="256" width="11" height="64"/>'+
   '<rect x="488" y="256" width="11" height="64"/><rect x="516" y="256" width="11" height="64"/></g>'+
   '<rect x="448.5" y="146" width="3" height="60" fill="#d9b45b"/>'+
   '<path d="M451.5 147 C468 142 482 149 497 145 L497 162 C482 166 468 159 451.5 164 Z" fill="#c0161d"/></g>'+
   '<g stroke="#d9b45b" stroke-width="2.4" fill="none" opacity="0.65"><path d="M0 326 Q450 288 900 326"/>'+
   '<path d="M120 318 V344 M300 308 V344 M450 304 V344 M600 308 V344 M780 318 V344"/></g>'+
   '<rect x="0" y="326" width="900" height="34" fill="#03120e" opacity="0.88"/>'+
   '<g fill="#ffd678" opacity="0.35"><rect x="96" y="334" width="26" height="2.4"/><rect x="420" y="340" width="40" height="2.4"/>'+
   '<rect x="700" y="333" width="30" height="2.4"/><rect x="250" y="347" width="20" height="2.2"/><rect x="560" y="348" width="24" height="2.2"/></g></svg>';
  document.body.insertBefore(bg,document.body.firstChild);
  function panelBtn(key){return document.querySelector('[data-panel="'+key+'"]');}
  function goPanel(key){var b=panelBtn(key);if(b)b.click();}
  /* HUD 右上纵排快捷 */
  var topbar=document.querySelector('.topbar');
  if(topbar){
   var hq=document.createElement('div');hq.className='hudquick';
   hq.innerHTML='<button type="button" class="main" id="hqWork">公务<span class="hbdg" id="hqBadge" style="display:none">0</span></button>'+
    '<button type="button" id="hqDaily">日程</button><button type="button" id="hqMap">地图</button>';
   topbar.appendChild(hq);
   document.getElementById('hqWork').addEventListener('click',function(){
    var t=document.querySelector('.tabbar button[data-tab="work"]');if(t)t.click();});
   document.getElementById('hqDaily').addEventListener('click',function(){goPanel('daily10');});
   document.getElementById('hqMap').addEventListener('click',function(){goPanel('map');});
   var syncBadge=function(){
    var src=document.getElementById('wxBadge'),dst=document.getElementById('hqBadge');
    if(!src||!dst)return;
    var n=parseInt(src.textContent,10)||0;
    dst.textContent=n;dst.style.display=n>0?'':'none';
   };
   syncBadge();setInterval(syncBadge,1500);
  }
  /* 主角卡两侧纵排快捷 */
  var profile=document.getElementById('profile');
  if(profile){
   var L=document.createElement('div');L.className='sidebtns l';
   L.innerHTML='<button type="button" data-side="bio9"><span class="sic">'+window.__icon12('doc')+'</span>档案</button><button type="button" data-side="titles11"><span class="sic">'+window.__icon12('medal')+'</span>称号</button>'+
    '<button type="button" data-side="achieve"><span class="sic">'+window.__icon12('trophy')+'</span>成就</button>';
   var R=document.createElement('div');R.className='sidebtns r';
   R.innerHTML='<button type="button" data-side="team"><span class="sic">'+window.__icon12('users')+'</span>班子</button><button type="button" data-side="faction"><span class="sic">'+window.__icon12('flag')+'</span>派系</button>'+
    '<button type="button" data-side="report"><span class="sic">'+window.__icon12('chart')+'</span>战报</button>';
   profile.appendChild(L);profile.appendChild(R);
   Array.prototype.forEach.call(profile.querySelectorAll('[data-side]'),function(b){
    b.addEventListener('click',function(){goPanel(b.getAttribute('data-side'));});
   });
  }
  /* 胶囊标签：属性 / 人脉 / 班子 / 履历 */
  var statsEl=document.getElementById('stats'),relsEl=document.getElementById('rels');
  var statsCard=statsEl?statsEl.parentNode:null,relsCard=relsEl?relsEl.parentNode:null;
  if(profile&&statsCard&&relsCard){
   var tabs=document.createElement('div');tabs.className='capsuletabs';tabs.id='capsuleTabs13';
   tabs.innerHTML='<button type="button" class="on" data-ct="stats">属性</button>'+
    '<button type="button" data-ct="rels">人脉</button>'+
    '<button type="button" data-ct="team">班子</button>'+
    '<button type="button" data-ct="bio">履历</button>';
   profile.parentNode.insertBefore(tabs,profile.nextSibling);
   var setTab=function(k){
    Array.prototype.forEach.call(tabs.querySelectorAll('[data-ct]'),function(b){
     b.className=b.getAttribute('data-ct')===k?'on':'';});
    statsCard.style.display=k==='stats'?'':'none';
    relsCard.style.display=k==='rels'?'':'none';
   };
   setTab('stats');
   Array.prototype.forEach.call(tabs.querySelectorAll('[data-ct]'),function(b){
    b.addEventListener('click',function(){
     var k=b.getAttribute('data-ct');
     if(k==='team'){goPanel('team');return;}
     if(k==='bio'){goPanel('bio9');return;}
     setTab(k);
    });
   });
  }
 }catch(e){if(window.__qingyunShowErr)window.__qingyunShowErr(e&&e.message||e);}
})();
</script>
</body>
</html>`;

app.listen(port, () => {
 console.log('qingyun modern career sim v20 listening on port ' + port);
});
