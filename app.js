const express = require('express');
const app = express();
const port = process.env.PORT || 3000;
app.use(express.json({ limit: '10kb' }));

function beijingTime(date) {
 return new Intl.DateTimeFormat('zh-CN', {
   timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
   hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
 }).format(date);
}

const scores = [];
app.get('/api/scores', (req, res) => { res.json({ scores: scores.slice(0, 10) }); });
app.post('/api/score', (req, res) => {
 let name = String((req.body && req.body.name) || '无名玩家').replace(/[<>&"']/g, '').trim().slice(0, 12) || '无名玩家';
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
app.get('/api/health', (req, res) => {
 res.json({ ok: true, uptime: process.uptime(), time: new Date().toISOString() });
});
app.get('/api/time', (req, res) => {
 const now = new Date();
 res.json({ time: now.toISOString(), beijing: beijingTime(now), timestamp: now.getTime() });
});
app.get('/', (req, res) => { res.type('html').send(PAGE); });

const PAGE = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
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
.moneyline .k{font-size:11px;color:#8a7a55}
.moneyline .v{font-size:18px;font-weight:800;color:#1d3a5f}
.moneyline .v.red{color:#a81e24}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.act{border:1.5px solid #e3d5ae;background:#fffef9;border-radius:12px;padding:12px 10px;text-align:left;cursor:pointer;font-family:inherit;transition:transform .05s}
.act:active{transform:scale(.97)}
.act:disabled{opacity:.45;cursor:default}
.act .t{font-size:15.5px;font-weight:700;color:#24344a}
.act .d{font-size:11.5px;color:#8a7a55;margin-top:3px;line-height:1.45}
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
.sheet.navy p{color:#d7e0ec}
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
.factors .plus{color:#7ee2a0}.factors .minus{color:#ff9d9d}
.factors .row{display:flex;justify-content:space-between;border-bottom:1px dashed rgba(255,255,255,.18)}
.opts{margin-top:16px;display:flex;flex-direction:column;gap:10px}
.opt{border:1.5px solid #1d3a5f;background:#f2f6fb;color:#24344a;border-radius:12px;padding:14px;font-family:inherit;font-size:15px;font-weight:700;text-align:left;cursor:pointer;line-height:1.5}
.opt:active{background:#dcebfb}
.opt small{display:block;font-weight:400;font-size:12px;color:#8a7a55;margin-top:2px}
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
.post .pd{font-size:11.5px;color:#8a7a55;margin-top:2px;line-height:1.5}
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
.talent .td{font-size:12.5px;color:#8a7a55;margin-top:2px;line-height:1.5}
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
.relcard .rt{font-size:11px;color:#8a7a55;line-height:1.3}
.relcard .rbar{height:5px;background:#ece5d3;border-radius:99px;overflow:hidden;margin-top:4px;width:86px}
.relcard .rfill{height:100%;background:linear-gradient(90deg,#b97a10,#e3c266)}
.whorow{display:flex;gap:11px;align-items:center;background:#f7f1df;border-radius:12px;padding:9px 12px;margin:10px 0}
.whorow .wq{font-size:13px;color:#5c5340;line-height:1.55;font-style:italic}
.whorow .wn{font-size:13px;font-weight:800;color:#1d3a5f;font-style:normal}
.sheet.navy .whorow{background:rgba(255,255,255,.1)}
.sheet.navy .whorow .wq{color:#d7e0ec}.sheet.navy .whorow .wn{color:#f5d98b}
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
</style>
</head>
<body>
<div class="wrap">
 <div class="topbar">
   <h1>青云之路<span class="turn" id="turnInfo">第 1 回合 · 2026年1月</span></h1>
   <div class="unit" id="unitInfo">江州省江州市青溪区委办公室</div>
   <div class="capsules">
     <button data-panel="map">🗺️ 地图</button>
     <button data-panel="board">🏆 排行榜</button>
     <button data-panel="money">💰 资金运营</button>
     <button data-panel="life">🏠 生活起居</button>
     <button data-panel="family">👨‍👩‍👧 家族</button>
   </div>
 </div>
 <div class="profile">
   <div class="phead"><span id="heroAvatar"></span><div>
   <span class="name" id="pName">—</span><span class="rank" id="pRank">科员</span><span class="grade" id="pGrade">四级主任科员</span>
   <div class="meta" id="pMeta">—</div></div></div>
   <div class="promo" id="promoBox"></div>
 </div>
 <div class="card">
   <h2>个人档案</h2>
   <div class="stats" id="stats"></div>
   <div class="moneyline">
     <div class="box"><div class="k">💰 个人资金（万元）</div><div class="v" id="mMoney">0</div></div>
     <div class="box"><div class="k">🤝 综合人脉</div><div class="v" id="mNet">0</div></div>
     <div class="box"><div class="k">🎯 本月行动</div><div class="v" id="mActs">2 次</div></div>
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
   <button id="resignBtn">辞职下海</button>
   <button id="restartBtn">重新开始</button>
 </div>
 <div class="foot">纯属虚构 · 江州省为虚构省份<br>廉洁是底线，把柄攒多了巡视组会找上门</div>
</div>
<div class="overlay" id="overlay"><div class="sheet" id="sheet"></div></div>
<div class="toast" id="toast"></div>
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
['cap','🧠 能力'],['exe','⚙️ 执行力'],['exp','📚 经验'],['grit','🔥 魄力'],
['clean','🪷 廉洁'],['loyal','🚩 忠诚'],['amb','👑 野心'],['health','💪 健康']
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
var pp=PEOPLE[key];var nm=key==='hero'?(heroName||(S?S.name:'我')):pp.name;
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
function save(){try{localStorage.setItem('qingyun-save-v3',JSON.stringify(S));}catch(e){}}
function load(){try{var s=localStorage.getItem('qingyun-save-v3');return s?JSON.parse(s):null;}catch(e){return null;}}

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
function effOf(id){var f=S.fatigue[id]||0;return 1/(1+0.4*f);}
function doAction(act){
if(busy||S.over||S.acts<=0)return;
var eff=effOf(act.id);
S.fatigue[act.id]=(S.fatigue[act.id]||0)+1;
var r=act.run();
var sum=applyDelta(r.d,eff);
S.acts--;
log(act.i+' '+act.n+'：'+r.t+(sum?'（'+sum+'）':''),'good');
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
$('turnInfo').textContent='第 '+S.turn+' 回合 · '+curYear()+'年'+curMonth()+'月';
$('unitInfo').textContent=S.unit;
$('heroAvatar').innerHTML=avatarHTML('hero',58,S.name);
$('pName').textContent=S.name;
$('pRank').textContent=RANKS[S.rank]+'（'+LEVELS[S.rank]+'）';
$('pGrade').textContent=GRADES[S.rank];
$('pMeta').innerHTML=esc(S.originName)+' · '+esc(S.entryName)+'入职 · 天赋「'+esc(S.talentName)+'」<br>'+
 '<b>'+S.age+'</b> 岁 · 本级任职 <b>'+S.monthsInRank+'</b> 个月 · 任职地 <b>'+esc(S.city||'江州市')+'</b><br>家庭幸福 <b>'+Math.round(S.happy)+'</b> · 子女成才 <b>'+Math.round(S.child)+'</b>';
var pe=promoEligible(),pb=$('promoBox');
if(S.over){pb.innerHTML='🏁 仕途已落幕';}
else if(!pe){pb.innerHTML='👑 已位列省长，主政一方，守好晚节。';}
else{
 var cool=S.turn<S.coolUntil;
 pb.innerHTML='🎯 晋升'+LEVELS[pe.target]+'条件：本级任职 '+S.monthsInRank+'/'+pe.needMonths+' 月 · 综合属性 '+
  Math.round(avgAttr())+'/'+pe.avgNeed+' · 经验 '+Math.round(S.st.exp)+'/'+pe.expNeed+' · 廉洁≥35'+
  (cool?'<br>⏳ 考察未通过冷却中，还需 '+(S.coolUntil-S.turn)+' 个月可再次申请。':'')+
  (pe.ok&&!cool?'<button id="applyPromo">满足条件 · 申请组织考察</button>':'');
 var ab=$('applyPromo');
 if(ab)ab.addEventListener('click',function(){if(!busy)showInspection();});
}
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
$('rels').innerHTML=RELDEF.map(function(r){
 var v=Math.round(S.rel[r[0]]);var pp=PEOPLE[RELKEY[r[0]]];
 return '<div class="relcard">'+avatarHTML(RELKEY[r[0]],42)+'<div><div class="rn">'+pp.name+' · '+v+'</div>'+
  '<div class="rt">'+pp.title+'</div><div class="rbar"><div class="rfill" style="width:'+clamp(v,0,100)+'%"></div></div></div></div>';
}).join('');
$('actions').innerHTML=ACTIONS.map(function(a,i){
 var eff=Math.round(effOf(a.id)*100);
 return '<button class="act" data-act="'+i+'" '+(S.acts<=0||busy||S.over?'disabled':'')+'>'+
  '<div class="t">'+a.i+' '+a.n+'</div><div class="d">'+a.d+'</div>'+
  (eff<100?'<div class="eff">连做疲劳，效果 '+eff+'%</div>':'')+'</button>';
}).join('');
Array.prototype.forEach.call(document.querySelectorAll('[data-act]'),function(btn){
 btn.addEventListener('click',function(){doAction(ACTIONS[+btn.getAttribute('data-act')]);});
});
var nb=$('nextBtn');
if(S.over){nb.disabled=true;nb.textContent='仕途已落幕';}
else if(S.acts>0){nb.disabled=true;nb.textContent='本月还可行动 '+S.acts+' 次';}
else{nb.disabled=busy;nb.textContent='进入下一月 →';}
$('logbox').innerHTML=S.log.map(function(l){
 return '<div><span class="lt">'+l.t+'</span><span class="'+l.c+'">'+esc(l.m)+'</span></div>';
}).join('')||'<div>暂无动态</div>';
}
function afterChange(){save();render();checkFatal();}
function showSheet(html,navy){
var sh=$('sheet');sh.innerHTML=html;sh.className='sheet'+(navy?' navy':'');
$('overlay').classList.add('show');busy=true;render();
}
function hideSheet(){$('overlay').classList.remove('show');busy=false;render();}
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
['领导包案，限期办结',{cap:4,loyal:5},'积案化解，信访人息诉罢访。']]}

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
var boost=(S.babi>=40?0.1:0);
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
function fillTpl(tpl,ctx){
return tpl.replace(/\{(\w+)\}/g,function(m,k){return ctx[k]!=null?ctx[k]:m;});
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
var ISSUES=['征地补偿不到位','噪音扰民','路灯长期不亮','排水不畅积水','停车位不足','物业服务差','拆迁安置慢','工资被拖欠','水质浑浊','道路破损','违建占道','油烟扰民','供暖不热','电梯故障','垃圾清运不及时','农田灌溉缺水','校车不安全','看病排队久','养老金发放慢','土地流转纠纷'];
var WORKS=['安全生产','乡村振兴','营商环境','基层治理','生态环保','民生保障','项目建设','招商引资','信访维稳','党建工作','文明创建','河长制','耕地保护','医保扩面','就业创业'];
var PROJS=['新能源','智能制造','现代农业','文旅融合','生物医药','电子信息','农产品加工','冷链物流','康养小镇','数字经济'];
function seasonName(){return SEASONS[curMonth()]||'日常工作';}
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
function genEvent(){
if(!S.flags)S.flags={};if(!S.fp)S.fp=[];if(!S.skelLast)S.skelLast={};if(!S.memory)S.memory=[];
var ev=null,tries=0;
while(tries<10){
 tries++;
 if(S.memory.length&&Math.random()<0.18){ev=genFollowUp();if(ev)break;}
 var pool=SKELETONS.filter(function(sk){
  var last=S.skelLast[sk.id];return last==null||S.turn-last>=6;});
 if(!pool.length)pool=SKELETONS;
 var sk=pick(pool),ctx=genCtx();
 var sevR=Math.random(),sev=sevR<0.35?0.7:(sevR<0.8?1:1.5);
 var sevName=sev<1?'（小事一桩）':(sev>1?'（情况紧急）':'');
 var title=fillTpl(pick(sk.t),ctx),body=fillTpl(pick(sk.d),ctx)+sevName;
 var fp=title+'|'+ctx.place+'|'+ctx.person+'|'+ctx.amt;
 if(S.fp.indexOf(fp)>=0)continue;
if(!S.fpT)S.fpT=[];if(S.fpT.indexOf(title)>=0)continue;S.fpT.push(title);if(S.fpT.length>500)S.fpT.splice(0,S.fpT.length-500);
 S.fp.push(fp);if(S.fp.length>500)S.fp.splice(0,S.fp.length-500);
 S.skelLast[sk.id]=S.turn;
 ev={id:'gen'+S.turn+'_'+ri(1000,9999),skel:sk.id,i:sk.i,t:title,d:body,gen:true,memKind:sk.mem||'generic',
  memPlace:ctx.place,memPerson:ctx.person,
  o:sk.opts?[]:sk.o.map(function(o){
   var twist=Math.random()<0.22;
   var delta=jitterDelta(o.base,sev);
   var txt=o.txt;
   if(twist){
    if(Math.random()<0.5){txt+=' 没想到还带来了意外之喜，群众自发宣传你的好。';delta.loyal=(delta.loyal||0)+2;}
    else{txt+=' 只是过程一波三折，你累得够呛。';delta.health=(delta.health||0)-2;}
   }
   return [o.t,delta,txt];
  })};
 break;
}
return ev;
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
if(!S.fpT)S.fpT=[];if(S.fpT.indexOf(tpl.t)>=0)return null;
S.fpT.push(tpl.t);S.memory.splice(mi,1);
return {id:'genfu'+S.turn+'_'+ri(1000,9999),i:'🔁',t:tpl.t,d:tpl.d,gen:true,memKind:'generic',
 memPlace:m.place,memPerson:m.person,
 o:tpl.o.map(function(o){return [o[0],jitterDelta(o[1],1),o[2]];})};
}
//GEN-END

function fireEvent(){
if(S.over||busy)return;
if(Math.random()<0.55){var gev=genEvent();if(gev){showEvent(gev);return;}}
var pool=eventPool();
if(!pool.length){S.usedEv={};pool=eventPool();}
if(!pool.length)return;
var ev=pick(pool);
S.usedEv[ev.id]=S.turn;
showEvent(ev);
}
function showEvent(ev){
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
 if(risk.fatal){endGame('fall',risk.ft);return;}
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
  if(c.target>=7)showElection(c);
  else showPosts(c.target,c.prob);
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
  if(target<=4)add('江州市'+d+(isQu?'副区长':'副县长'),'county');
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
var sum=applyDelta({amb:3,net:3,health:-2});
history('晋升'+RANKS[target]+'，就任'+post.name);
log('🎉 就任新职：'+post.name+'（'+RANKS[target]+'·'+GRADES[target]+'）','gold');
save();render();
showResult('任职宣布','🎉 '+RANKS[target]+' · '+GRADES[target],
 '组织宣布：'+esc(S.name)+'同志任<b>'+esc(post.name)+'</b>。'+
 (prob&&prob<25?'<br>这一跃只有 '+prob+'% 的概率，你硬是闯过来了——机会得握在自己手中！':'')+
 '<br>任职地：<b>'+esc(S.city)+'</b> · 新岗位路线「'+S.routeName+'」：'+S.route.desc+'。',sum);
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
if(S.babi>=100){endGame('fall','把柄累积到了临界点，纪委立案调查，证据链完整，你被双开并移送司法。');return true;}
if(S.st.health<=0){endGame('sick','长期透支身体，你倒在了工作岗位上，不得不病退离岗。');return true;}
if(S.age>=60){endGame('retire');return true;}
return false;
}
function finalScore(){
var s=S.rank*1500+Math.round(avgAttr()*18)
 +Math.round(Math.max(0,S.money)*3)+Math.round(S.child*6)+Math.round(S.happy*4)
 +(S.degree||0)*100-Math.round(S.babi*8);
return Math.max(0,s);
}
function endingOf(cause){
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
 '<div class="opts"><button class="opt primary" id="submitScore">上榜并再来一局</button>'+
 '<button class="opt" id="againBtn" style="text-align:center">直接再来一局</button></div>');
$('againBtn').addEventListener('click',function(){hideSheet();showStart();});
$('submitScore').addEventListener('click',function(){
 var name=$('rankName').value.trim()||S.name;
 fetch('/api/score',{method:'POST',headers:{'Content-Type':'application/json'},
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
 '</div><p id="originDesc" style="font-size:12.5px;color:#8a7a55">'+ORIGINS[selOrigin].d+'</p></div>'+
 '<div class="field"><label>入职方式</label><div class="chips" id="entryChips">'+
  ENTRIES.map(function(o,i){return '<button class="chip'+(i===selEntry?' sel':'')+'" data-e="'+i+'">'+o.n+'</button>';}).join('')+
 '</div><p id="entryDesc" style="font-size:12.5px;color:#8a7a55">'+ENTRIES[selEntry].d+'</p></div>'+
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
 fatigue:{},usedEv:{},fp:[],skelLast:{},memory:[],log:[],history:[],over:false,cause:null};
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
 if(busy||!S)return;
 var p=btn.getAttribute('data-panel');
 if(p==='board')panelBoard();
 else if(p==='map')panelMap();
 else if(S.over)toast('仕途已落幕');
 else if(p==='money')panelMoney();
 else if(p==='life')panelLife();
 else if(p==='family')panelFamily();
});
});
$('restartBtn').addEventListener('click',function(){
if(busy)return;
showSheet('<div class="kicker">确认</div><h2>重新开始？</h2><p>当前仕途进度将被清除，从科员重新来过。</p>'+
 '<div class="opts"><button class="opt primary" id="cfRestart">确认重开</button>'+
 '<button class="opt" id="cfCancel" style="text-align:center">继续当前仕途</button></div>');
$('cfRestart').addEventListener('click',function(){localStorage.removeItem('qingyun-save-v3');showStart();});
$('cfCancel').addEventListener('click',hideSheet);
});
$('resignBtn').addEventListener('click',function(){
if(busy||!S||S.over)return;
showSheet('<div class="kicker">人生抉择</div><h2>辞职下海？</h2><p>离开体制，仕途就此结束。个人资金和人脉越厚，下海越有底气。</p>'+
 '<div class="opts"><button class="opt primary" id="cfResign">下定决心，辞职</button>'+
 '<button class="opt" id="cfStay" style="text-align:center">再想想，继续干</button></div>');
$('cfResign').addEventListener('click',function(){hideSheet();endGame('resign');});
$('cfStay').addEventListener('click',hideSheet);
});
S=load();
if(S&&!S.over){render();toast('已恢复进度：第 '+S.turn+' 回合 · '+RANKS[S.rank]);}
else if(S&&S.over){render();}
else{showStart();}
})();
</script>
</body>
</html>`;

app.listen(port, () => {
 console.log('qingyun modern career sim v2 listening on port ' + port);
});
