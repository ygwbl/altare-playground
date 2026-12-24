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
body{font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;background:#eef1f6;color:#1c2733;min-height:100vh}
.wrap{max-width:520px;margin:0 auto;padding:0 12px 28px}
.topbar{background:linear-gradient(135deg,#8f1d22,#c0272d 55%,#a31e24);color:#fff;margin:0 -12px;padding:16px 18px 14px;box-shadow:0 4px 14px rgba(140,20,25,.35)}
.topbar h1{font-size:26px;letter-spacing:4px;font-weight:800}
.topbar .sub{font-size:12px;opacity:.88;margin-top:3px;letter-spacing:1px}
.profile{background:#fff;border-radius:14px;margin-top:-8px;padding:14px 16px;box-shadow:0 6px 18px rgba(20,40,80,.12);position:relative;border-top:4px solid #1d4e89}
.profile .name{font-size:20px;font-weight:800}
.profile .rank{display:inline-block;background:#1d4e89;color:#fff;font-size:13px;font-weight:700;border-radius:6px;padding:2px 9px;margin-left:8px;vertical-align:2px}
.profile .meta{font-size:13px;color:#5b6b7c;margin-top:5px;line-height:1.6}
.profile .meta b{color:#c0272d}
.card{background:#fff;border-radius:14px;padding:14px 16px;margin-top:12px;box-shadow:0 4px 14px rgba(20,40,80,.08)}
.card h2{font-size:15px;color:#1d4e89;letter-spacing:2px;margin-bottom:10px;border-left:4px solid #c0272d;padding-left:8px}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:9px 16px}
.stat{font-size:13px}
.stat .row{display:flex;justify-content:space-between;margin-bottom:3px}
.stat .bar{height:8px;background:#e6ebf2;border-radius:99px;overflow:hidden}
.stat .fill{height:100%;border-radius:99px;background:linear-gradient(90deg,#1d4e89,#3a7bd5);transition:width .5s}
.stat.warn .fill{background:linear-gradient(90deg,#c0272d,#e05252)}
.moneyline{display:flex;gap:10px;margin-top:12px}
.moneyline .box{flex:1;background:#f4f7fb;border-radius:10px;padding:9px 6px;text-align:center}
.moneyline .k{font-size:11px;color:#71839a}
.moneyline .v{font-size:19px;font-weight:800;color:#1d4e89}
.moneyline .v.red{color:#c0272d}
.rels{display:flex;flex-wrap:wrap;gap:7px}
.rel{font-size:12.5px;background:#f4f7fb;border:1px solid #dbe4ef;border-radius:99px;padding:5px 11px}
.rel b{color:#1d4e89}
.rel .up{color:#1a9e54}.rel .dn{color:#c0272d}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.act{border:1.5px solid #dbe4ef;background:#fbfcfe;border-radius:12px;padding:12px 10px;text-align:left;cursor:pointer;font-family:inherit;transition:transform .05s,border-color .15s}
.act:active{transform:scale(.97)}
.act:disabled{opacity:.45;cursor:default}
.act .t{font-size:15.5px;font-weight:700;color:#16324f}
.act .d{font-size:11.5px;color:#71839a;margin-top:3px;line-height:1.45}
.act .eff{font-size:11px;color:#c07a1a;margin-top:4px}
.nextbtn{width:100%;margin-top:14px;border:none;cursor:pointer;font-family:inherit;background:linear-gradient(135deg,#c0272d,#e03a3a);color:#fff;font-size:17px;font-weight:800;letter-spacing:2px;border-radius:12px;padding:15px 0;box-shadow:0 5px 0 #8f1d22}
.nextbtn:active{transform:translateY(3px);box-shadow:0 2px 0 #8f1d22}
.nextbtn:disabled{background:#b9c4d2;box-shadow:0 5px 0 #93a3b6;cursor:default}
.logbox{max-height:190px;overflow-y:auto;font-size:13px;line-height:1.75;color:#3c4c5e}
.logbox .lt{color:#93a3b6;font-size:11.5px;margin-right:6px}
.logbox .good{color:#147a3f}.logbox .bad{color:#c0272d}.logbox .gold{color:#b97a10;font-weight:700}
.headbtns{display:flex;gap:8px;margin-top:12px}
.headbtns button{flex:1;border:1.5px solid #dbe4ef;background:#fff;border-radius:10px;padding:10px 0;font-family:inherit;font-size:13.5px;font-weight:700;color:#40536a;cursor:pointer}
.overlay{position:fixed;inset:0;background:rgba(12,22,38,.62);display:none;align-items:flex-end;justify-content:center;z-index:50}
.overlay.show{display:flex}
.sheet{background:#fff;width:100%;max-width:520px;max-height:92vh;overflow-y:auto;border-radius:20px 20px 0 0;padding:22px 20px 26px;animation:up .28s ease}
@keyframes up{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
.sheet .kicker{font-size:12px;color:#c0272d;font-weight:800;letter-spacing:3px}
.sheet h2{font-size:21px;margin:5px 0 9px;color:#16324f;line-height:1.4}
.sheet p{font-size:14.5px;line-height:1.75;color:#3c4c5e}
.sheet .delta{margin-top:11px;background:#f4f7fb;border-radius:10px;padding:10px 13px;font-size:13.5px;line-height:1.8}
.opts{margin-top:16px;display:flex;flex-direction:column;gap:10px}
.opt{border:1.5px solid #1d4e89;background:#f2f7fd;color:#16324f;border-radius:12px;padding:14px;font-family:inherit;font-size:15px;font-weight:700;text-align:left;cursor:pointer;line-height:1.5}
.opt:active{background:#dcebfb}
.opt small{display:block;font-weight:400;font-size:12px;color:#71839a;margin-top:2px}
.opt.primary{background:#c0272d;border-color:#c0272d;color:#fff;text-align:center}
.opt.primary small{color:rgba(255,255,255,.85)}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 4px}
.chip{border:1.5px solid #dbe4ef;background:#fbfcfe;border-radius:99px;padding:9px 15px;font-family:inherit;font-size:14px;font-weight:700;color:#40536a;cursor:pointer}
.chip.sel{background:#1d4e89;border-color:#1d4e89;color:#fff}
.field{margin-top:14px}
.field label{font-size:13px;font-weight:800;color:#1d4e89;letter-spacing:1px}
.field input{width:100%;margin-top:7px;padding:12px 13px;border:1.5px solid #dbe4ef;border-radius:11px;font-size:16px;font-family:inherit;outline:none}
.field input:focus{border-color:#1d4e89}
.talent{border:1.5px solid #ecd9ae;background:#fffaf0;border-radius:12px;padding:12px 14px;margin-top:9px;cursor:pointer;text-align:left;width:100%;font-family:inherit}
.talent.sel{border-color:#c0272d;background:#fdf1f1}
.talent .tt{font-size:15.5px;font-weight:800;color:#8a5a10}
.talent .td{font-size:12.5px;color:#71839a;margin-top:2px;line-height:1.5}
.toast{position:fixed;left:50%;top:16%;transform:translateX(-50%) translateY(-8px);background:rgba(18,32,52,.93);color:#fff;font-size:14px;font-weight:700;border-radius:99px;padding:10px 20px;z-index:80;opacity:0;pointer-events:none;transition:all .25s;max-width:90vw;text-align:center;line-height:1.5}
.toast.show{opacity:1;transform:translateX(-50%)}
.board{list-style:none}
.board li{display:flex;justify-content:space-between;padding:6px 2px;font-size:14px;border-bottom:1px dashed #e0e8f2}
.board li:last-child{border-bottom:none}
.board .empty{color:#93a3b6;justify-content:center;font-size:13px}
.timeline{font-size:13.5px;line-height:1.9;color:#3c4c5e}
.timeline b{color:#1d4e89}
.finalscore{text-align:center;font-size:40px;font-weight:900;color:#c0272d;margin:8px 0 2px}
.foot{text-align:center;font-size:11.5px;color:#93a3b6;margin-top:16px;line-height:1.7}
</style>
</head>
<body>
<div class="wrap">
  <div class="topbar">
    <h1>青云之路</h1>
    <div class="sub">现代仕途模拟 · 从科员到省长 · sxltx 的小服务器</div>
  </div>
  <div class="profile">
    <span class="name" id="pName">—</span><span class="rank" id="pRank">科员</span>
    <div class="meta" id="pMeta">—</div>
  </div>
  <div class="card">
    <h2>个人档案</h2>
    <div class="stats" id="stats"></div>
    <div class="moneyline">
      <div class="box"><div class="k">💰 存款（万元）</div><div class="v" id="mMoney">0</div></div>
      <div class="box"><div class="k">👨‍👩‍👧 子女成才</div><div class="v" id="mChild">0</div></div>
      <div class="box"><div class="k">🎯 本季行动</div><div class="v" id="mActs">2 次</div></div>
    </div>
  </div>
  <div class="card">
    <h2>人际关系</h2>
    <div class="rels" id="rels"></div>
  </div>
  <div class="card">
    <h2>本季工作安排</h2>
    <div class="actions" id="actions"></div>
    <button class="nextbtn" id="nextBtn">进入下一季</button>
  </div>
  <div class="card">
    <h2>工作动态</h2>
    <div class="logbox" id="logbox"></div>
  </div>
  <div class="card">
    <h2>🏆 仕途排行榜</h2>
    <ol class="board" id="boardList"><li class="empty">加载中…</li></ol>
  </div>
  <div class="headbtns">
    <button id="resignBtn">辞职下海</button>
    <button id="restartBtn">重新开始</button>
  </div>
  <div class="foot">纯属虚构游戏 · 每 3 年考核晋升 · 60 岁退休<br>清廉是底线，把柄攒多了巡视组会找上门</div>
</div>
<div class="overlay" id="overlay"><div class="sheet" id="sheet"></div></div>
<div class="toast" id="toast"></div>
<script>
(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var RANKS=['科员','副科长','科长','副局长','局长','副县长','县长','副市长','市长','副省长','省长'];
var SALARY=[9,11,13,16,19,23,27,32,38,45,55];
var SEASONS=['春','夏','秋','冬'];
var STATS=[
 ['biz','📝 业务能力'],['ach','🏅 政绩'],['net','🤝 人脉'],['rep','❤️ 群众口碑'],
 ['clean','🪷 清廉'],['health','💪 健康'],['favor','⭐ 领导赏识']
];
var LABEL={biz:'业务',ach:'政绩',net:'人脉',rep:'口碑',clean:'清廉',health:'健康',favor:'赏识',
 money:'存款',babi:'把柄',child:'子女成才',
 rL:'领导好感',rO:'组织部长好感',rR:'对手关系',rS:'配偶感情',rM:'老领导好感',rJ:'纪委印象'};
var RELDEF=[['rL','直属领导'],['rO','组织部长'],['rR','同事对手'],['rS','配偶'],['rM','老领导'],['rJ','纪委干部']];
var ORIGINS=[
 {id:'nc',n:'农村家庭',d:'口碑+8 清廉+5 存款2万',delta:{rep:8,clean:5},money:2},
 {id:'gx',n:'工薪家庭',d:'业务+5 存款8万',delta:{biz:5},money:8},
 {id:'gb',n:'干部家庭',d:'人脉+12 赏识+8 存款15万',delta:{net:12,favor:8,clean:-3},money:15},
 {id:'sj',n:'经商家庭',d:'存款35万 人脉+6',delta:{net:6,biz:3,clean:-5},money:35}
];
var ENTRIES=[
 {id:'gk',n:'国考',d:'业务+5，起点扎实',delta:{biz:5},age:24},
 {id:'sk',n:'省考',d:'口碑+5，熟悉本地',delta:{rep:5},age:24},
 {id:'xd',n:'选调生',d:'赏识+8 人脉+5，23岁入职',delta:{favor:8,net:5},age:23},
 {id:'rc',n:'人才引进',d:'业务+12 存款+10，27岁入职',delta:{biz:12},money:10,age:27}
];
var TALENTS=[
 {id:'bigan',n:'✒️ 笔杆子',d:'业务成长翻倍，材料写得领导直点头'},
 {id:'jiu',n:'🍶 酒量好',d:'饭局应酬不伤身，人脉涨得更快'},
 {id:'bamian',n:'🌀 八面玲珑',d:'人脉与赏识成长 +60%'},
 {id:'gugan',n:'🔧 业务骨干',d:'政绩成长 +60%'},
 {id:'beijing',n:'🏛️ 背景深厚',d:'考核评分 +8，领导更赏识你'},
 {id:'qinglian',n:'🪷 清廉自守',d:'把柄累积减半，清廉不易下滑'},
 {id:'licai',n:'📈 理财高手',d:'炒股理财胜率与收益大增'},
 {id:'tiyu',n:'🏃 身体倍棒',d:'健康衰减减半，休养效果翻倍'}
];
var S=null,busy=false;
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function ri(a,b){return a+Math.floor(Math.random()*(b-a+1));}
function pick(arr){return arr[Math.floor(Math.random()*arr.length)];}
function esc(s){return String(s).replace(/[<>&"]/g,'');}
function toast(msg){var t=$('toast');t.textContent=msg;t.classList.add('show');
 clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('show');},2400);}
function talentMul(key){
 if(!S)return 1;var t=S.talent;
 if(t==='bigan'&&key==='biz')return 2;
 if(t==='bamian'&&(key==='net'||key==='favor'))return 1.6;
 if(t==='gugan'&&key==='ach')return 1.6;
 if(t==='qinglian'&&key==='babi')return 0.5;
 return 1;
}
function applyDelta(d,scale){
 scale=scale==null?1:scale;var parts=[];
 for(var k in d){
  var v=d[k];
  if(v>0&&k!=='money'&&k!=='babi')v=Math.round(v*scale*talentMul(k));
  if(k==='babi'&&v>0)v=Math.round(v*talentMul('babi'));
  if(v===0)continue;
  if(k==='money'){S.money=Math.round((S.money+v)*10)/10;}
  else if(k==='babi'){S.babi=clamp(S.babi+v,0,100);}
  else if(k==='child'){S.child=clamp(S.child+v,0,100);}
  else if(k.charAt(0)==='r'&&k.length===2){S.rel[k]=clamp(S.rel[k]+v,0,100);}
  else{S.st[k]=clamp(S.st[k]+v,0,100);}
  if(k!=='babi')parts.push(LABEL[k]+(v>0?' +':' ')+v+(k==='money'?'万':''));
 }
 return parts.join(' · ');
}
function log(msg,cls){
 S.log.unshift({t:S.year+'年'+SEASONS[S.season],m:msg,c:cls||''});
 if(S.log.length>60)S.log.length=60;
}
function history(msg){S.history.push({y:S.year,m:msg});}
function save(){try{localStorage.setItem('qingyun-save-v1',JSON.stringify(S));}catch(e){}}
function load(){try{var s=localStorage.getItem('qingyun-save-v1');return s?JSON.parse(s):null;}catch(e){return null;}}

var ACTIONS=[
 {id:'material',i:'📝',n:'写材料搞业务',d:'业务↑ 政绩↑，领导看在眼里',
  run:function(){return{d:{biz:ri(3,6),ach:ri(2,4),favor:ri(1,3)},
   t:pick(['连夜赶出一份高质量汇报材料，领导批示「写得不错」。','把积压的业务台账全部理清，科室效率大涨。','牵头做了一套业务流程优化，被当作典型推广。'])};}},
 {id:'project',i:'🏭',n:'跑项目招商',d:'政绩大涨或白跑，拼人脉',
  run:function(){var p=0.45+S.st.net/250+S.st.biz/400;
   if(Math.random()<p)return{d:{ach:ri(6,11),favor:ri(2,5),health:-3,net:2},
    t:pick(['成功引进一个亿元项目，签约仪式上了本地新闻。','跑了三趟外地，终于把企业负责人请来考察并落地。','争取到一笔专项资金，几个民生项目有着落了。'])};
   return{d:{ach:1,health:-3,money:-0.5},t:pick(['项目谈崩了，企业选择了邻市，白跑一季。','招商会开了三天，意向很多，落地的没有。'])};}},
 {id:'grass',i:'🌾',n:'下基层调研',d:'口碑↑ 政绩↑，有点累',
  run:function(){return{d:{rep:ri(3,6),ach:ri(2,5),health:-2,biz:1},
   t:pick(['在村里蹲点一周，解决了饮水难题，村民送来锦旗。','走访了十几个社区，把群众诉求列成清单逐项销号。','田间地头听民声，调研报告被主要领导圈阅。'])};}},
 {id:'inspect',i:'📋',n:'接待检查考核',d:'赏识↑ 政绩↑，花点经费',
  run:function(){return{d:{favor:ri(3,6),ach:ri(2,4),money:-1,health:-2},
   t:pick(['上级检查组对工作很满意，座谈会上点名表扬。','考核台账准备得滴水不漏，顺利过关。','陪检查组跑了一天点位，腿都细了，好在结果不错。'])};}},
 {id:'dinner',i:'🍻',n:'饭局应酬',d:'人脉↑↑ 伤健康，偶有把柄',
  run:function(){var d={net:ri(4,7),favor:ri(0,2),health:S.talent==='jiu'?0:-4,money:-0.8};
   if(Math.random()<0.3)d.babi=ri(2,5);
   return{d:d,t:pick(['几场饭局下来，认识了不少关键部门的人。','酒桌上把一个卡了半年的审批聊通了。','推杯换盏间，消息灵通了许多，就是胃有点抗议。'])};}},
 {id:'leader',i:'🚪',n:'拜访领导',d:'赏识↑↑，花钱且留把柄风险',
  run:function(){var d={favor:ri(4,7),rL:ri(3,6),money:-2};
   if(Math.random()<0.45)d.babi=ri(3,7);
   return{d:d,t:pick(['去领导家坐了坐，汇报了思想和工作，领导很受用。','逢年过节的「心意」送到了，领导记住了你。','单独汇报了一次重点工作，领导当场拍板支持。'])};}},
 {id:'family',i:'🏠',n:'陪家人休养',d:'健康↑↑ 配偶感情↑ 子女成才↑',
  run:function(){var h=S.talent==='tiyu'?ri(10,14):ri(6,10);
   return{d:{health:h,rS:ri(4,7),child:ri(2,5)},
    t:pick(['陪家人去了趟近郊，辅导孩子功课，岁月静好。','规律作息、坚持晨跑，体检指标好转。','给父母打了长电话，又陪配偶逛了菜市场。'])};}},
 {id:'stock',i:'📈',n:'炒股理财',d:'存款涨跌看运气，别上头',
  run:function(){var base=Math.max(3,Math.abs(S.money)*0.25);
   var p=S.talent==='licai'?0.68:0.48;
   if(Math.random()<p){var g=Math.round(base*(0.4+Math.random())*(S.talent==='licai'?1.6:1)*10)/10;
    return{d:{money:g},t:pick(['低吸了一只基金，年末分红到账。','跟上了一波行情，见好就收。','定投的指数基金涨了，心情不错。'])};}
   var l=-Math.round(base*(0.3+Math.random()*0.8)*10)/10;
   return{d:{money:l,health:-2},t:pick(['追高被套，绿油油一片，只能装死。','听消息买的股票暴雷，割肉离场。','行情震荡，理财收益还不够手续费。'])};}},
 {id:'study',i:'🎓',n:'考在职研究生',d:'业务↑↑ 花学费，文凭是敲门砖',
  run:function(){S.degree=(S.degree||0)+1;
   return{d:{biz:ri(5,8),money:-3,health:-2,favor:1},
    t:S.degree>=3?'又拿下一个学位，成了单位里的「学霸型干部」。':'周末上课、深夜写论文，业务理论水平明显提升。'};}},
 {id:'people',i:'❤️',n:'帮群众办事',d:'口碑↑↑ 清廉↑，政绩小涨',
  run:function(){return{d:{rep:ri(4,7),clean:ri(1,3),ach:ri(1,3)},
   t:pick(['帮老人办好了拖了两年的低保，老人拉着你的手不放。','协调解决了小区停车难，居民群里一片点赞。','窗口服务被群众拍视频表扬，意外小火了一把。'])};}}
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
 toast(act.i+' '+act.n+(sum?'：'+sum:''));
 afterChange();
 maybeEvent(0.34);
}
function render(){
 if(!S)return;
 $('pName').textContent=S.name;
 $('pRank').textContent=RANKS[S.rank];
 $('pMeta').innerHTML=esc(S.originName)+' · '+esc(S.entryName)+'入职 · 天赋「'+esc(S.talentName)+'」<br>'+
  (2025+S.year)+' 年'+SEASONS[S.season]+'季 · 入职第 <b>'+S.year+'</b> 年 · <b>'+S.age+'</b> 岁 · '+
  '下次考核：'+(3-((S.year-1)%3))+' 年后';
 var sh='';
 STATS.forEach(function(st){
  var v=S.st[st[0]];
  sh+='<div class="stat'+(v<30?' warn':'')+'"><div class="row"><span>'+st[1]+'</span><b>'+Math.round(v)+'</b></div>'+
   '<div class="bar"><div class="fill" style="width:'+clamp(v,0,100)+'%"></div></div></div>';
 });
 $('stats').innerHTML=sh;
 $('mMoney').textContent=S.money;
 $('mMoney').className='v'+(S.money<0?' red':'');
 $('mChild').textContent=Math.round(S.child);
 $('mActs').textContent=S.acts+' 次';
 $('rels').innerHTML=RELDEF.map(function(r){
  var v=Math.round(S.rel[r[0]]);
  var cls=v>=65?'up':(v<35?'dn':'');
  return '<span class="rel">'+r[1]+' <b class="'+cls+'">'+v+'</b></span>';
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
 else if(S.acts>0){nb.disabled=true;nb.textContent='本季还可行动 '+S.acts+' 次';}
 else{nb.disabled=busy;nb.textContent=S.season===3?'年终结算 · 进入下一年':'进入下一季 →';}
 $('logbox').innerHTML=S.log.map(function(l){
  return '<div><span class="lt">'+l.t+'</span><span class="'+l.c+'">'+esc(l.m)+'</span></div>';
 }).join('')||'<div>暂无动态</div>';
}
function afterChange(){save();render();checkFatal();}
function showSheet(html){$('sheet').innerHTML=html;$('overlay').classList.add('show');busy=true;render();}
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
 ['买远郊小户型过渡',{money:-15,rS:3,child:3},'通勤远了点，总算有了自己的窝。']]}
];

function eventPool(){
 return EVENTS.filter(function(ev){
  var last=S.usedEv[ev.id];
  if(last!=null&&S.year-last<3)return false;
  if(ev.need){for(var k in ev.need){
   var v=k==='babi'?S.babi:(k==='money'?S.money:S.st[k]);
   if(v<ev.need[k])return false;}}
  return true;
 });
}
function maybeEvent(p){
 if(S.over||busy)return;
 var boost=S.babi>=40?0.12:0;
 if(Math.random()<p+boost)setTimeout(function(){fireEvent();},350);
}
function fireEvent(){
 if(S.over||busy)return;
 var pool=eventPool();
 if(!pool.length){S.usedEv={};pool=eventPool();}
 if(!pool.length)return;
 var ev=pick(pool);
 S.usedEv[ev.id]=S.year;
 showSheet('<div class="kicker">突发事件 · '+SEASONS[S.season]+'季</div>'+
  '<h2>'+ev.i+' '+ev.t+'</h2><p>'+ev.d+'</p>'+
  '<div class="opts">'+ev.o.map(function(o,i){
   return '<button class="opt" data-ev="'+i+'">'+o[0]+'</button>';}).join('')+'</div>');
 Array.prototype.forEach.call(document.querySelectorAll('[data-ev]'),function(btn){
  btn.addEventListener('click',function(){
   var o=ev.o[+btn.getAttribute('data-ev')];
   resolveEvent(ev,o);
  });
 });
}
function resolveEvent(ev,o){
 var sum=applyDelta(o[1]);
 log(ev.i+' '+ev.t+'：'+o[2]+(sum?'（'+sum+'）':''),'gold');
 if(S.babi>=55&&Math.random()<0.25)history(ev.t);
 var risk=o[3];
 save();render();
 if(risk&&Math.random()<risk.p){
  if(risk.fatal){endGame('fall',risk.ft);return;}
  var fs=applyDelta(risk.fd||{});
  log('⚠️ '+risk.ft+(fs?'（'+fs+'）':''),'bad');
  save();render();
  showResult('事与愿违',ev.i+' '+ev.t,o[2]+'<br><br>'+risk.ft,sum+(fs?'；'+fs:''));
  return;
 }
 showResult('事件结果',ev.i+' '+ev.t,o[2],sum);
 checkFatal();
}
function nextSeason(){
 if(busy||S.over||S.acts>0)return;
 for(var k in S.fatigue)S.fatigue[k]=Math.max(0,S.fatigue[k]-1);
 if(S.season<3){
  S.season++;S.acts=2;
  log('—— 进入'+SEASONS[S.season]+'季 ——');
  afterChange();maybeEvent(0.5);
 }else{
  yearEnd();
 }
}
function yearEnd(){
 var salary=SALARY[S.rank];
 var bonus=Math.round(S.st.ach/12);
 var living=6+S.rank;
 var spouseIncome=ri(4,8);
 var net=salary+bonus+spouseIncome-living;
 S.money=Math.round((S.money+net)*10)/10;
 var decay=S.age>=50?3:(S.age>=40?2:1);
 if(S.talent==='tiyu')decay=Math.ceil(decay/2);
 var spouseBonus=S.rel.rS>=65?2:0;
 S.st.health=clamp(S.st.health-decay+spouseBonus,0,100);
 if(S.money<0){S.st.health=clamp(S.st.health-4,0,100);S.st.favor=clamp(S.st.favor-3,0,100);}
 S.child=clamp(S.child+ri(0,2),0,100);
 S.age++;S.year++;S.season=0;S.acts=2;
 for(var k in S.fatigue)S.fatigue[k]=0;
 var msg='年终结算：工资'+salary+'万 + 绩效'+bonus+'万 + 配偶收入'+spouseIncome+'万 - 生活开支'+living+'万，存款净增 '+net+' 万。';
 log('🧧 '+msg,'gold');
 save();render();
 if(checkFatal())return;
 if((S.year-1)%3===0&&S.year>1){
  assessment(msg);
 }else{
  showResult('年终结算','🧧 第 '+(S.year-1)+' 年收官',msg+'<br>新的一年，'+S.age+' 岁的你继续在'+RANKS[S.rank]+'岗位上奋斗。','存款 '+S.money+' 万 · 健康 '+Math.round(S.st.health));
 }
}
function assessment(yearMsg){
 var score=S.st.ach*0.35+S.st.rep*0.2+S.st.favor*0.3+S.st.biz*0.15
  +(S.rel.rO-50)*0.12+(S.rel.rL-50)*0.08+(S.talent==='beijing'?8:0);
 score=Math.round(score*10)/10;
 var thr=52+S.rank*2.4;
 var title,body,sum='';
 var achNeed=38+S.rank*3;
 if(S.rank>=RANKS.length-1){
  title='考核优秀 · 主政一方';
  body='你已位列省长，考核组对你的工作给予高度评价。';
  sum=applyDelta({favor:4,rep:3});
 }else if(score>=thr&&S.st.ach>=achNeed){
  S.rank++;
  title='🎉 提拔晋升 · '+RANKS[S.rank];
  body='三年考核综合评分 <b>'+score+'</b>（晋升线 '+Math.round(thr)+'），组织决定提拔你为<b>'+RANKS[S.rank]+'</b>！公示期平安度过，新岗位新挑战。';
  sum=applyDelta({favor:3,net:3,health:-2});
  history('晋升'+RANKS[S.rank]);
  log('🎉 考核晋升为'+RANKS[S.rank]+'！','gold');
 }else if(score>=thr-14){
  title='考核称职 · 留任';
  body='综合评分 <b>'+score+'</b>（晋升线 '+Math.round(thr)+'），'+
   (score>=thr?'政绩积累还差一口气（需政绩≥'+achNeed+'），':'离晋升还差一点火候，')+
   '组织决定让你在'+RANKS[S.rank]+'岗位上继续锻炼。';
  sum=applyDelta({favor:1});
  log('📋 三年考核：留任'+RANKS[S.rank]+'（评分'+score+'）');
 }else if(score>=thr-28){
  title='考核靠后 · 被边缘化';
  body='综合评分只有 <b>'+score+'</b>，领导对你的工作不太满意，一些重要工作开始绕开你。';
  sum=applyDelta({favor:-8,rep:-3,net:-3});
  log('📋 三年考核靠后，被边缘化（评分'+score+'）','bad');
 }else{
  if(S.rank>0){S.rank--;title='考核不合格 · 降职为'+RANKS[S.rank];}
  else title='考核不合格 · 诫勉谈话';
  body='综合评分 <b>'+score+'</b>，远低于要求。组织对你作出处理决定，仕途亮起红灯。';
  sum=applyDelta({favor:-10,rep:-5,health:-3});
  history('考核降职');
  log('📋 三年考核不合格，受到处理（评分'+score+'）','bad');
 }
 save();render();
 showResult('三年考核',title,yearMsg+'<br><br>'+body,sum,function(){
  if(S.age>=60)endGame('retire');
 });
}
function checkFatal(){
 if(S.over)return true;
 if(S.babi>=100){endGame('fall','把柄累积到了临界点，纪委立案调查，证据链完整，你被双开并移送司法。');return true;}
 if(S.st.health<=0){endGame('sick','长期透支身体，你倒在了工作岗位上，不得不病退离岗。');return true;}
 if(S.age>=60&&S.season===0){endGame('retire');return true;}
 return false;
}
function finalScore(){
 var s=S.rank*1200+Math.round(S.st.ach*8+S.st.rep*6+S.st.biz*5+S.st.clean*5+S.st.net*4+S.st.favor*4)
  +Math.round(Math.max(0,S.money)*3)+Math.round(S.child*6)+(S.degree||0)*150;
 return Math.max(0,s);
}
function endingOf(cause){
 if(cause==='fall')return{i:'⛓️',t:'落马被查',d:'从意气风发到阶下囚，只隔着一次次「下不为例」。清廉底线一旦失守，把柄就会变成催命符。'};
 if(cause==='sick')return{i:'🏥',t:'病退离岗',d:'身体是革命的本钱，你却把本钱花光了。组织安排你病退，仕途提前画上句号。'};
 if(cause==='resign'){
  if(S.money>=80||S.st.net>=70)return{i:'💼',t:'辞职下海 · 商海弄潮',d:'你脱下制服投身商海，凭借多年积累的人脉与眼光，生意做得风生水起。'};
  return{i:'🧳',t:'辞职下海 · 从头再来',d:'你离开体制去闯荡，前景未卜，但至少活得自在。'};
 }
 if(S.rank>=10)return{i:'👑',t:'主政一方 · 省长',d:'从科员到省长，你走完了绝大多数人想都不敢想的路。主政一方的岁月里，百姓记住了你的名字。'};
 if(S.rank>=8&&S.st.clean>=75)return{i:'🪷',t:'清廉公仆 · 一方青天',d:'位高而不忘本，两袖清风。退休那天，群众自发送你到车站。'};
 if(S.rank>=7)return{i:'🏛️',t:'封疆大吏 · 功成身退',d:'你主政一方多年，政绩斐然，平安落地，晚年含饴弄孙。'};
 if(S.rank>=5&&S.st.rep>=75)return{i:'❤️',t:'百姓口碑 · 县太爷',d:'官不大，口碑却响当当。你修的路、办的事，老百姓都记在心里。'};
 if(S.rank>=4)return{i:'📈',t:'仕途稳健 · 中层骨干',d:'没有大起大落，你是单位里不可或缺的中坚力量，平安退休。'};
 if(S.st.clean>=85)return{i:'🍵',t:'清流一生 · 问心无愧',d:'官没当大，但一辈子干干净净。退休金不高，觉睡得香。'};
 if(S.money>=100)return{i:'💰',t:'闷声发财 · 富足晚年',d:'仕途平平，理财有道。退休后你环游世界，朋友圈全是风景。'};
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
 var tl=S.history.map(function(h){return '<div><b>第'+h.y+'年</b> · '+esc(h.m)+'</div>';}).join('');
 showSheet('<div class="kicker">仕途结局</div>'+
  '<h2>'+e.i+' '+e.t+'</h2><p>'+(extra?esc(extra)+'<br>':'')+e.d+'</p>'+
  '<div class="finalscore">'+fs+' 分</div>'+
  '<p style="text-align:center">最终职务：'+RANKS[S.rank]+' · '+S.age+' 岁 · 存款 '+S.money+' 万 · 子女成才 '+Math.round(S.child)+'</p>'+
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
   .then(function(d){if(d.scores)renderBoard(d.scores);toast('已上榜！');})
   .catch(function(){})
   .then(function(){hideSheet();showStart();});
 });
}
function loadBoard(){
 fetch('/api/scores').then(function(r){return r.json();}).then(function(d){renderBoard(d.scores||[]);})
 .catch(function(){$('boardList').innerHTML='<li class="empty">排行榜暂时连不上</li>';});
}
function renderBoard(list){
 if(!list.length){$('boardList').innerHTML='<li class="empty">还没有人上榜，来当第一个 🏛️</li>';return;}
 var medals=['🥇','🥈','🥉'];
 $('boardList').innerHTML=list.map(function(s,i){
  return '<li><span>'+(medals[i]||(i+1)+'.')+' '+esc(s.name)+'</span><b>'+s.score+' 分</b></li>';
 }).join('');
}
var selOrigin=0,selEntry=0,selTalent=0,talentChoices=[];
function showStart(){
 talentChoices=[];
 var idx=TALENTS.map(function(_,i){return i;});
 for(var i=0;i<3;i++){talentChoices.push(idx.splice(Math.floor(Math.random()*idx.length),1)[0]);}
 selTalent=0;
 showSheet('<div class="kicker">新的人生</div><h2>🏛️ 青云之路</h2>'+
  '<p>从科员起步，每年四季、每季两次行动。政绩、人脉、口碑、清廉互相牵制；每 3 年考核晋升，60 岁退休。把柄攒多了，巡视组会找上门——你能走到哪一步？</p>'+
  '<div class="field"><label>你的姓名</label><input id="inName" maxlength="8" placeholder="如：李青云"></div>'+
  '<div class="field"><label>家庭出身</label><div class="chips" id="originChips">'+
   ORIGINS.map(function(o,i){return '<button class="chip'+(i===selOrigin?' sel':'')+'" data-o="'+i+'" title="'+o.d+'">'+o.n+'</button>';}).join('')+
  '</div><p id="originDesc" style="font-size:12.5px;color:#71839a">'+ORIGINS[selOrigin].d+'</p></div>'+
  '<div class="field"><label>入职方式</label><div class="chips" id="entryChips">'+
   ENTRIES.map(function(o,i){return '<button class="chip'+(i===selEntry?' sel':'')+'" data-e="'+i+'">'+o.n+'</button>';}).join('')+
  '</div><p id="entryDesc" style="font-size:12.5px;color:#71839a">'+ENTRIES[selEntry].d+'</p></div>'+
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
  age:entry.age,year:1,season:0,acts:2,rank:0,
  st:{biz:45,ach:30,net:35,rep:50,clean:80,health:85,favor:40},
  money:origin.money+(entry.money||0),babi:0,child:10,degree:0,
  rel:{rL:50,rO:45,rR:40,rS:70,rM:55,rJ:50},
  fatigue:{},usedEv:{},log:[],history:[],over:false,cause:null};
 applyDelta(origin.delta);applyDelta(entry.delta);
 if(talent.id==='beijing')S.st.favor=clamp(S.st.favor+6,0,100);
 history('以'+entry.n+'方式入职，成为一名科员');
 log('🎉 '+name+' 通过'+entry.n+'进入体制，成为一名科员。天赋：'+talent.n,'gold');
 hideSheet();save();render();
 toast('仕途开始！每季可行动 2 次');
}
$('nextBtn').addEventListener('click',nextSeason);
$('restartBtn').addEventListener('click',function(){
 if(busy)return;
 showSheet('<div class="kicker">确认</div><h2>重新开始？</h2><p>当前仕途进度将被清除，从科员重新来过。</p>'+
  '<div class="opts"><button class="opt primary" id="cfRestart">确认重开</button>'+
  '<button class="opt" id="cfCancel" style="text-align:center">继续当前仕途</button></div>');
 $('cfRestart').addEventListener('click',function(){localStorage.removeItem('qingyun-save-v1');showStart();});
 $('cfCancel').addEventListener('click',hideSheet);
});
$('resignBtn').addEventListener('click',function(){
 if(busy||!S||S.over)return;
 showSheet('<div class="kicker">人生抉择</div><h2>辞职下海？</h2><p>离开体制，仕途就此结束。存款和人脉越厚，下海越有底气。</p>'+
  '<div class="opts"><button class="opt primary" id="cfResign">下定决心，辞职</button>'+
  '<button class="opt" id="cfStay" style="text-align:center">再想想，继续干</button></div>');
 $('cfResign').addEventListener('click',function(){hideSheet();endGame('resign');});
 $('cfStay').addEventListener('click',hideSheet);
});
S=load();
loadBoard();
if(S&&!S.over){render();toast('已恢复上次进度：第 '+S.year+' 年 · '+RANKS[S.rank]);}
else if(S&&S.over){render();}
else{showStart();}
})();
</script>
</body>
</html>`;

app.listen(port, () => {
  console.log('qingyun modern career sim listening on port ' + port);
});
