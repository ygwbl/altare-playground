const express = require('express');
const app = express();
const port = process.env.PORT || 3000;
function beijingTime(date){return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date);}
app.get('/',(req,res)=>{res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>青云仕途 · 现代篇 | sxltx 的小服务器</title><style>
*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%;overflow:hidden}
body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC","Segoe UI",sans-serif;color:#f4f8ff;background:linear-gradient(180deg,#0a1e42,#123a6e);-webkit-font-smoothing:antialiased;touch-action:none}
#scene{position:fixed;inset:0;display:block;cursor:grab}#scene:active{cursor:grabbing}
.glass{background:linear-gradient(150deg,rgba(13,38,76,.72),rgba(10,24,52,.58));border:1px solid rgba(160,200,255,.38);box-shadow:0 18px 50px rgba(2,10,30,.45),inset 0 1px 0 rgba(255,255,255,.22);backdrop-filter:blur(16px) saturate(1.35);-webkit-backdrop-filter:blur(16px) saturate(1.35);border-radius:20px}
#title{position:fixed;left:18px;top:18px;z-index:5;padding:15px 19px 14px;pointer-events:none;max-width:calc(100vw - 36px)}
#title h1{font-size:clamp(28px,4.4vw,44px);letter-spacing:.1em;font-weight:850;display:flex;align-items:center;gap:12px;text-shadow:0 3px 18px rgba(0,0,0,.45)}
.redbar{width:9px;height:42px;border-radius:5px;background:linear-gradient(180deg,#e8483f,#b81f1a);box-shadow:0 6px 16px rgba(200,40,35,.55)}
#title p{margin-top:5px;font-size:12.5px;letter-spacing:.16em;opacity:.9}
#rankBadge{display:inline-flex;margin-top:11px;padding:7px 15px;border-radius:999px;background:linear-gradient(120deg,rgba(200,40,35,.85),rgba(150,25,22,.85));border:1px solid rgba(255,210,200,.55);font-size:14.5px;font-weight:800;letter-spacing:.06em;box-shadow:0 8px 22px rgba(180,30,28,.4)}
#clockBox{position:fixed;right:18px;top:18px;z-index:5;padding:12px 17px;text-align:right;pointer-events:none}
#clock{font-size:clamp(22px,3vw,32px);font-weight:800;font-variant-numeric:tabular-nums}
#date{font-size:12px;opacity:.88;margin-top:2px;letter-spacing:.08em}
#era{margin-top:6px;font-size:14px;color:#ffd98a;font-weight:800;letter-spacing:.14em}
#stats{position:fixed;left:18px;top:212px;z-index:5;padding:15px 17px;width:228px}
#stats h3{font-size:14px;letter-spacing:.34em;color:#ffd98a;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center}
#reset{font-size:11px;letter-spacing:0;color:#eaf2ff;background:rgba(255,255,255,.12);border:1px solid rgba(200,220,255,.45);border-radius:99px;padding:3px 10px;cursor:pointer;font-family:inherit}
.stat{display:grid;grid-template-columns:40px 1fr 42px;align-items:center;gap:8px;font-size:13px;margin:8px 0}
.track{height:8px;border-radius:99px;background:rgba(255,255,255,.16);overflow:hidden}
.fill{height:100%;border-radius:99px;transition:width .7s cubic-bezier(.22,1,.36,1)}
#goal{margin-top:11px;font-size:12px;line-height:1.65;opacity:.94;border-top:1px solid rgba(255,217,138,.32);padding-top:9px}
#bottom{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:6;display:flex;gap:10px;padding:11px;border-radius:999px;max-width:calc(100vw - 20px)}
.act{border:1px solid rgba(180,210,255,.5);cursor:pointer;color:#f4f8ff;font:inherit;font-weight:800;font-size:15px;letter-spacing:.04em;padding:12px 20px;border-radius:999px;background:linear-gradient(150deg,rgba(30,90,170,.9),rgba(16,52,110,.9));box-shadow:0 10px 24px rgba(4,20,55,.45),inset 0 1px 0 rgba(255,255,255,.35);transition:transform .25s cubic-bezier(.22,1,.36,1);white-space:nowrap}
.act:hover{transform:translateY(-3px)}.act:active{transform:scale(.95)}
.act.red{background:linear-gradient(150deg,#e8483f,#b81f1a);border-color:rgba(255,205,195,.6)}
#links{position:fixed;right:18px;bottom:20px;z-index:5;padding:10px 14px;font-size:12px;line-height:1.85;border-radius:16px}
#links a{color:#dbeaff;text-decoration:none;font-weight:650}#links a:hover{text-decoration:underline;text-underline-offset:3px}
#hint{position:fixed;right:18px;top:150px;z-index:4;padding:9px 14px;font-size:12px;border-radius:999px;pointer-events:none;letter-spacing:.04em}
#tip{position:fixed;z-index:7;pointer-events:none;padding:7px 14px;border-radius:999px;font-size:13px;font-weight:750;background:rgba(8,24,52,.85);border:1px solid rgba(255,217,138,.65);opacity:0;transition:opacity .18s;transform:translate(-50%,-140%)}
#toast{position:fixed;left:50%;top:104px;transform:translate(-50%,-14px);z-index:9;padding:11px 22px;border-radius:999px;font-weight:750;font-size:15px;opacity:0;pointer-events:none;transition:all .45s cubic-bezier(.22,1,.36,1);white-space:nowrap;max-width:94vw;overflow:hidden;text-overflow:ellipsis}
#toast.show{opacity:1;transform:translate(-50%,0)}
#modal{position:fixed;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(4,14,36,.45);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);padding:16px}
#modal.show{display:flex}
#card{width:min(540px,94vw);max-height:88vh;overflow:auto;padding:34px 36px 28px;color:#16283f;background:linear-gradient(170deg,#ffffff,#eef4fc);border-radius:26px;box-shadow:0 34px 84px rgba(0,8,30,.55);position:relative;animation:pop .5s cubic-bezier(.22,1.35,.36,1)}
#card:before{content:"";position:absolute;left:0;top:0;bottom:0;width:9px;background:linear-gradient(180deg,#e8483f,#b81f1a)}
@keyframes pop{from{transform:scale(.85) translateY(36px);opacity:0}}
#cardTag{display:inline-block;background:#123a6e;color:#dbeaff;font-size:12px;letter-spacing:.3em;padding:5px 13px 5px 16px;border-radius:999px;font-weight:750}
#cardTitle{font-size:29px;letter-spacing:.05em;margin:14px 0 10px;color:#0d2a52}
#cardText{font-size:15.5px;line-height:1.9;color:#33475e}
#choices{margin-top:23px;display:grid;gap:11px}
.choice{text-align:left;cursor:pointer;font:inherit;font-size:15px;font-weight:750;color:#173a63;padding:15px 18px;border-radius:15px;border:1.5px solid rgba(30,90,170,.35);background:#fff;box-shadow:0 6px 16px rgba(20,60,120,.09);transition:all .25s cubic-bezier(.22,1,.36,1)}
.choice:hover{background:linear-gradient(120deg,#1e5aaa,#123a6e);color:#fff;transform:translateX(6px)}
#fallback{position:fixed;inset:0;z-index:3;display:none;align-items:center;justify-content:center;text-align:center;padding:24px;font-size:17px;line-height:2}
@media(max-width:1120px){#links,#hint{display:none}}
@media(max-width:760px){#stats{top:auto;bottom:92px;left:10px;width:186px;padding:11px 13px}.stat{font-size:12px;margin:5px 0}#goal{display:none}#title{left:10px;top:10px;padding:10px 13px}#title p{display:none}.redbar{height:30px}#clockBox{right:10px;top:10px;padding:9px 12px}#date{display:none}.act{font-size:13px;padding:10px 12px}#bottom{gap:7px;padding:8px;bottom:12px}#card{padding:28px 22px 22px}}
</style></head><body>
<canvas id="scene"></canvas>
<div id="fallback"><div>🏙️ 3D 城市加载失败（CDN 不可达）<br>请检查网络后刷新；下方按钮的仕途玩法仍可继续。</div></div>
<header id="title" class="glass"><h1><span class="redbar"></span>青云仕途<span style="font-size:.45em;letter-spacing:.2em;opacity:.9">现代篇</span></h1><p>从基层科员到省领导 · sxltx 的小服务器</p><span id="rankBadge">🏛️ 基层科员</span></header>
<div id="clockBox" class="glass"><div id="clock">--:--:--</div><div id="date">北京时间</div><div id="era">2026 年 · 春</div></div>
<div id="hint" class="glass">🖱️ 拖动旋转 · 滚轮缩放 · 点击建筑办事</div>
<aside id="stats" class="glass"><h3>干部档案<button id="reset">重置</button></h3>
<div class="stat"><span>政绩</span><div class="track"><div class="fill" id="f-m" style="background:linear-gradient(90deg,#ffd98a,#e8483f)"></div></div><b id="v-m">0</b></div>
<div class="stat"><span>民意</span><div class="track"><div class="fill" id="f-p" style="background:linear-gradient(90deg,#7fe0a8,#1e9e6a)"></div></div><b id="v-p">0</b></div>
<div class="stat"><span>清廉</span><div class="track"><div class="fill" id="f-c" style="background:linear-gradient(90deg,#a8d8ff,#2e7fd9)"></div></div><b id="v-c">0</b></div>
<div class="stat"><span>健康</span><div class="track"><div class="fill" id="f-h" style="background:linear-gradient(90deg,#ffb3c2,#e8483f)"></div></div><b id="v-h">0</b></div>
<div class="stat"><span>人脉</span><div class="track"><div class="fill" id="f-n" style="background:linear-gradient(90deg,#d3b8ff,#7b4fd0)"></div></div><b id="v-n">0</b></div>
<div class="stat"><span>财政</span><div class="track"><div class="fill" id="f-s" style="background:linear-gradient(90deg,#ffe9a8,#e0a51e)"></div></div><b id="v-s">0</b></div>
<div id="goal"></div></aside>
<nav id="bottom" class="glass"><button class="act" id="btnGov">📋 处理政务</button><button class="act" id="btnBiz">🏭 招商经营</button><button class="act" id="btnQuiz">📚 组织答题</button><button class="act red" id="btnUp">⬆️ 考核晋升</button></nav>
<aside id="links" class="glass"><a href="https://sxltx-app.go.altare.global" target="_blank" rel="noopener">松屿微动落地页 ↗</a><br><a href="https://blog.hlat.xyz" target="_blank" rel="noopener">纸境工坊博客 ↗</a><br>微信搜索「松屿微动」免费跟练</aside>
<div id="tip"></div><div id="toast" class="glass"></div>
<div id="modal"><div id="card"><span id="cardTag">政务</span><h2 id="cardTitle"></h2><p id="cardText"></p><div id="choices"></div></div></div>
<script>
var RANKS=['基层科员','副科长','科长','副处长','处长','副局长','局长','副市长','市长','省领导'];
var OFFICE=['大开间工位','小隔间','独立办公室','带沙发的办公室','套间办公室','局领导办公室','整层办公区','市领导办公室','市长办公室','省领导办公室'];
var S={rank:0,m:0,p:56,c:84,h:82,n:30,s:300,park:1,shop:1,school:0,hospital:0,metro:0,year:2026,season:0};
try{var sv=JSON.parse(localStorage.getItem('qingyun3d')||'null');if(sv&&typeof sv.rank==='number')S=sv;}catch(e){}
function persist(){try{localStorage.setItem('qingyun3d',JSON.stringify(S));}catch(e){}}
function need(){return (S.rank+1)*40;}
var SEASONS=['春','夏','秋','冬'];
var EVENTS=[
['信访维稳','老旧厂区职工集体上访，诉求写了满满三页纸，信访局电话都被打爆了。',[['亲自接访，逐条落实',{m:14,p:12,h:-4},'群众代表握着你的手说：这回是真办事。'],['让保安先把人劝回去',{m:2,p:-11,c:-2},'人是散了，短视频先火了。']]],
['招商引资','一家新能源龙头企业考察选址，隔壁市开出了更优惠的土地政策。',[['带队上门谈配套与服务',{m:16,s:120,n:8,h:-4},'项目签约落地，奠基仪式上了省台新闻。'],['等企业自己找上门',{m:1,s:10},'企业去了隔壁市，你在朋友圈点了个赞。']]],
['修路建桥','跨江大桥方案论证会上，专家们为桥型吵成一团，工期却一天天逼近。',[['拍板最优方案，挂图作战',{m:17,p:9,s:-90,h:-3},'大桥合龙那天，两岸百姓自发来庆祝。'],['再研究研究，暂缓决策',{m:-2,p:-6},'研究了半年，桥墩还没影。']]],
['环保督查','中央环保督察组进驻，有人举报工业园夜间偷排，数据却「一切正常」。',[['连夜暗访，依法关停整改',{m:16,c:9,p:10,n:-4},'督察组反馈会上点名表扬了整改力度。'],['提前打招呼，应付检查',{c:-15,m:3,p:-6},'检查过关了，可河水还是那个颜色。']]],
['舆情应对','一段「窗口办事难」的视频冲上热搜，评论区已经盖了十万楼。',[['公开致歉，限期整改并直播回访',{m:13,p:13,n:4},'舆情反转，网友夸「这才是担当」。'],['删帖控评，冷处理',{p:-13,c:-5,m:1},'帖子删了，截图满天飞。']]],
['巡视组进驻','省委巡视组进驻一个月，谈话名单里有你分管领域的几位干部。',[['主动汇报问题，配合整改',{c:12,m:11,n:5},'巡视反馈：班子政治生态明显好转。'],['私下打听谈话内容',{c:-14,n:-6,m:2},'打听的人被记了一笔，你也睡不安稳。']]],
['扶贫攻坚','结对帮扶的贫困村还差最后几户脱贫，村支书愁得直挠头。',[['驻村一周，逐户想办法',{m:16,p:13,h:-6},'最后几户靠电商卖山货脱了贫，还上了央视。'],['报表上先「脱贫」再说',{m:4,c:-12,p:-5},'数字脱贫了，督查组一眼看穿。']]],
['安全生产','化工厂储罐区发现隐患，企业负责人拍胸脯说「绝对没问题」。',[['责令停产整改，专家复核',{m:14,p:8,c:6,s:-30},'隐患消除，半年后邻市事故更显你的果断。'],['睁一只眼闭一只眼',{s:50,c:-13,p:-4},'企业送来锦旗，你看着心虚。']]],
['老旧小区改造','八十年代的老小区要加装电梯，低层住户坚决反对，协调会开了八次。',[['逐户走访，补偿方案谈到心坎里',{m:14,p:14,h:-4},'电梯装好了，老人们送来感谢信。'],['强行施工，维稳兜底',{m:5,p:-12},'电梯装上了，横幅也挂上了。']]],
['数字政府建设','政务 App 被群众吐槽「闪退、难用、像迷宫」，信息中心说预算不够。',[['拨款重构，群众参与测试',{m:13,p:11,s:-60},'新版上线好评如潮，「最多跑一次」成真。'],['换个皮肤，继续凑合',{p:-7,m:2},'皮肤换了，闪退照旧。']]],
['人才引进','高校毕业生留本地率连年下降，年轻人说「机会太少、房价太高」。',[['出台人才公寓与创业补贴',{m:14,n:9,s:-70,p:6},'当年留本地率逆势上涨，媒体争相报道。'],['发几篇宣传稿造势',{m:3,p:-3},'稿子发了，人还是走了。']]],
['防汛抗旱','气象台发布暴雨红色预警，江水水位逼近警戒线，防汛指挥部灯火通明。',[['坐镇指挥，提前转移群众',{m:18,p:14,h:-8},'洪峰过境零伤亡，你在堤坝上的照片刷屏了。'],['电话遥控，早点休息',{m:3,p:-8,h:4},'险情处置慢了半拍，被上级通报。']]]];
var QUIZ=[
['我国的根本政治制度是？',['人民代表大会制度','多党合作制度','民族区域自治制度'],0],
['新发展理念不包括以下哪一项？',['创新','协调','高速增长'],2],
['「绿水青山就是金山银山」强调的是？',['生态文明建设','旅游开发','矿产开发'],0],
['我国现行宪法是哪一年颁布的？',['1954年','1982年','2004年'],1],
['公务员晋升应当坚持的原则是？',['论资排辈','德才兼备、以德为先','唯学历论'],1],
['下列哪项属于政府的基本职能？',['公共服务','企业经营','股票发行'],0],
['逻辑题：所有A都是B，有些B是C，则？',['所有A都是C','有些A可能是C','没有A是C'],1],
['数列 2,6,12,20,30 的下一个数是？',['40','42','44'],1],
['我国的最高国家权力机关是？',['国务院','全国人民代表大会','最高人民法院'],1],
['「最多跑一次」改革主要提升的是？',['政务服务效率','税收额度','土地价格'],0],
['长江流经我国多少个省级行政区？',['9个','11个','13个'],1],
['下列哪项是我国的国家安全观？',['总体国家安全观','绝对安全观','军事安全观'],0]];
var AMBIENT=[['🎉 重大项目落地签约，财政增收！',{s:90,m:6}],['📺 央视专题报道了本地的治理经验。',{m:9,p:6,n:5}],['🌧️ 暴雨导致部分路段积水，抢险支出增加。',{s:-45,p:-3}],['🏆 上级调研组对工作给予肯定。',{m:8,n:6}],['🏥 医保报销比例上调，群众拍手称快。',{p:8,s:-35}],['🚄 高铁新站开通，城市热度飙升！',{m:10,s:60,p:5}]];
var floats=[];
function clamp(){['p','c','h','n'].forEach(function(k){S[k]=Math.max(0,Math.min(100,Math.round(S[k])));});S.s=Math.max(0,Math.round(S.s));S.m=Math.max(0,Math.round(S.m));}
var NAMES={m:'政绩',p:'民意',c:'清廉',h:'健康',n:'人脉',s:'财政'};
function effText(e){var out=[];for(var k in e)out.push(NAMES[k]+(e[k]>0?'+':'')+e[k]);return out.join(' · ');}
function toast(msg){var el=document.getElementById('toast');el.textContent=msg;el.classList.add('show');clearTimeout(el._t);el._t=setTimeout(function(){el.classList.remove('show');},3400);}
function apply(e){for(var k in e)S[k]+=e[k];clamp();hud();persist();toast(effText(e));
 if(S.h<=0){S.h=45;setTimeout(function(){toast('🤒 积劳成疾住院休养，健康恢复了些');hud();persist();},600);}
 if(S.c<=15)setTimeout(function(){toast('⚠️ 清廉告急，纪委的目光已经投过来了');},600);}
function hud(){document.getElementById('rankBadge').textContent='🏛️ '+RANKS[S.rank]+' · '+OFFICE[S.rank];
 var vals={m:S.m,p:S.p,c:S.c,h:S.h,n:S.n,s:S.s};for(var k in vals)document.getElementById('v-'+k).textContent=vals[k];
 document.getElementById('f-m').style.width=Math.min(100,S.m/Math.max(1,need())*100)+'%';
 document.getElementById('f-p').style.width=S.p+'%';document.getElementById('f-c').style.width=S.c+'%';document.getElementById('f-h').style.width=S.h+'%';document.getElementById('f-n').style.width=S.n+'%';
 document.getElementById('f-s').style.width=Math.min(100,S.s/12)+'%';
 document.getElementById('era').textContent=S.year+' 年 · '+SEASONS[S.season];
 document.getElementById('goal').innerHTML=S.rank>=9?'👑 已是省领导，主政一方！继续造福百姓吧。':'晋升「'+RANKS[S.rank+1]+'」需：政绩 '+need()+'（现 '+S.m+'）<br>且民意≥45、清廉≥35，通过组织考核答题。';
 if(window.__cityRefresh)window.__cityRefresh();}
function showCard(tag,title,text,choices){document.getElementById('cardTag').textContent=tag;document.getElementById('cardTitle').textContent=title;document.getElementById('cardText').textContent=text;var box=document.getElementById('choices');box.innerHTML='';choices.forEach(function(ch){var b=document.createElement('button');b.className='choice';b.textContent=ch.label;b.onclick=function(){document.getElementById('modal').classList.remove('show');ch.fn();};box.appendChild(b);});document.getElementById('modal').classList.add('show');}
var lastEvent=-1;
function govEvent(){var i;do{i=Math.floor(Math.random()*EVENTS.length);}while(i===lastEvent);lastEvent=i;var ev=EVENTS[i];
 showCard('政 务',ev[0],ev[1],ev[2].map(function(c){return{label:c[0]+'　（'+effText(c[1])+'）',fn:function(){apply(c[1]);setTimeout(function(){toast(c[2]);},900);}};}));}
function bizCard(){showCard('经 营','产业园 Lv.'+S.park+' · 商业街 Lv.'+S.shop,'辖区经济是政绩的底气。招商引资扩税源，升级商业街聚人气，都是实打实的财政收入。',[
 {label:'🏭 招商引资（财政 +'+(40+S.park*25)+'）',fn:function(){apply({s:40+S.park*25,m:5,n:3});burst3D(46,26,14);}},
 {label:'🧾 商业街收税（财政 +'+(25+S.shop*18)+'）',fn:function(){apply({s:25+S.shop*18,p:-1});burst3D(-46,20,10);}},
 {label:'⬆️ 升级产业园（财政 -'+(120*S.park)+'）',fn:function(){var c=120*S.park;if(S.s<c){toast('💸 财政不足，先招商收税攒预算');return;}S.s-=c;S.park++;apply({m:10});toast('🏭 产业园升至 Lv.'+S.park);burst3D(46,30,14);}},
 {label:'🛍️ 升级商业街（财政 -'+(90*S.shop)+'）',fn:function(){var c=90*S.shop;if(S.s<c){toast('💸 财政不足，先招商收税攒预算');return;}S.s-=c;S.shop++;apply({p:6,m:6});toast('🛍️ 商业街升至 Lv.'+S.shop);burst3D(-46,24,10);}}]);}
function civicCard(){showCard('民 生','民生工程建设','学校、医院、地铁——老百姓最有获得感的工程，也是考核里最硬的指标。',[
 {label:S.school?'🎓 学校已建成（扩建 财政 -150）':'🎓 建学校（财政 -180）',fn:function(){var c=S.school?150:180;if(S.s<c){toast('💸 财政不足');return;}S.s-=c;S.school=1;apply({p:12,m:12});burst3D(-46,26,-30);}},
 {label:S.hospital?'🏥 医院已建成（扩建 财政 -170）':'🏥 建医院（财政 -200）',fn:function(){var c=S.hospital?170:200;if(S.s<c){toast('💸 财政不足');return;}S.s-=c;S.hospital=1;apply({p:12,m:11,h:5});burst3D(46,26,-30);}},
 {label:S.metro?'🚇 地铁已开通（延伸 财政 -220）':'🚇 修地铁（财政 -260）',fn:function(){var c=S.metro?220:260;if(S.s<c){toast('💸 财政不足');return;}S.s-=c;S.metro=1;apply({p:14,m:16});burst3D(18,20,30);}}]);}
function quiz(exam){var q=QUIZ[Math.floor(Math.random()*QUIZ.length)];
 showCard(exam?'组织考核':'组织答题',exam?'晋升考核谈话':'干部理论测试',q[0],q[1].map(function(opt,i){return{label:'ABC'[i]+'. '+opt,fn:function(){
  if(i===q[2]){if(exam)promote();else{apply({m:13,n:4});burst3D(0,34,-34);}}
  else{apply({h:-3});setTimeout(function(){toast('😅 答错了，正确答案是「'+q[1][q[2]]+'」');},900);}}};}));}
function promote(){S.rank++;clamp();hud();persist();toast('🎉 组织任命：荣升'+RANKS[S.rank]+'！办公室升级：'+OFFICE[S.rank]);celebrate();}
function tryPromote(){if(S.rank>=9){toast('👑 已是省领导，主政一方');return;}
 if(S.m<need()){toast('📋 政绩还差 '+(need()-S.m)+'，多处理政务、经营辖区吧');return;}
 if(S.p<45){toast('❤️ 民意不足 45，群众基础还要夯实');return;}
 if(S.c<35){toast('🪞 清廉不足 35，组织考核过不了');return;}
 quiz(true);}
document.getElementById('btnGov').onclick=govEvent;
document.getElementById('btnBiz').onclick=bizCard;
document.getElementById('btnQuiz').onclick=function(){quiz(false);};
document.getElementById('btnUp').onclick=tryPromote;
document.getElementById('reset').onclick=function(){showCard('档 案','重置仕途','确定要清空档案、从基层科员重新开始吗？',[{label:'🔄 确定重置',fn:function(){S={rank:0,m:0,p:56,c:84,h:82,n:30,s:300,park:1,shop:1,school:0,hospital:0,metro:0,year:2026,season:0};hud();persist();toast('🌱 新人报到，基层科员，请多指教');}},{label:'🏛️ 继续奋斗',fn:function(){}}]);};
function bjHour(){try{return parseInt(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hour12:false}).format(new Date()),10)%24;}catch(e){return new Date().getHours();}}
function tickClock(){var now=new Date();document.getElementById('clock').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now);document.getElementById('date').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'}).format(now)+' · 北京时间';}
tickClock();setInterval(tickClock,1000);hud();
setTimeout(function(){toast('🏛️ 新人报到！点政府大楼处理政务，点产业园招商，攒政绩升职吧');},900);
var lastSeason=Date.now(),lastAmbient=Date.now();
setInterval(function(){var now=Date.now();
 if(now-lastSeason>7500){lastSeason=now;S.season++;if(S.season>3){S.season=0;S.year++;var budget=80+S.rank*30+S.park*20;apply({s:budget,h:-2});setTimeout(function(){toast('🎊 '+S.year+' 年到，上级下达财政预算 +'+budget);},900);}hud();persist();}
 if(now-lastAmbient>55000&&!document.getElementById('modal').classList.contains('show')){lastAmbient=now;var a=AMBIENT[Math.floor(Math.random()*AMBIENT.length)];apply(a[1]);setTimeout(function(){toast(a[0]);},900);}},1000);
/* ===== 3D 城市 ===== */
var burst3D=function(){},celebrate=function(){};
function loadThree(cb){var urls=['https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.min.js','https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js','https://unpkg.com/three@0.149.0/build/three.min.js'];var i=0;
 function next(){if(window.THREE){cb(true);return;}if(i>=urls.length){cb(false);return;}var sc=document.createElement('script');sc.src=urls[i++];sc.onload=next;sc.onerror=next;document.head.appendChild(sc);}next();}
loadThree(function(ok){if(!ok){document.getElementById('fallback').style.display='flex';return;}initCity();});
function initCity(){
 var canvas=document.getElementById('scene');
 var renderer=new THREE.WebGLRenderer({canvas:canvas,antialias:true});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.setSize(innerWidth,innerHeight);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 if(renderer.outputEncoding!==undefined)renderer.outputEncoding=THREE.sRGBEncoding;
 var scene=new THREE.Scene();scene.fog=new THREE.Fog(0xa8c6e8,190,420);
 var camera=new THREE.PerspectiveCamera(50,innerWidth/innerHeight,.1,900);
 var hemi=new THREE.HemisphereLight(0xcfe6ff,0x5a6b52,.95);scene.add(hemi);
 var sun=new THREE.DirectionalLight(0xfff2d8,1.55);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 sun.shadow.camera.left=-120;sun.shadow.camera.right=120;sun.shadow.camera.top=120;sun.shadow.camera.bottom=-120;sun.shadow.camera.far=420;sun.shadow.bias=-.0004;scene.add(sun);scene.add(sun.target);
 var amb=new THREE.AmbientLight(0xffffff,.22);scene.add(amb);
 function facadeTex(base,win,lit){var c=document.createElement('canvas');c.width=128;c.height=256;var g=c.getContext('2d');g.fillStyle=base;g.fillRect(0,0,128,256);
  for(var y=10;y<244;y+=17)for(var x=9;x<116;x+=17){g.fillStyle=Math.random()<lit?'#ffd98a':win;g.globalAlpha=.75+Math.random()*.25;g.fillRect(x,y,11,12);}
  g.globalAlpha=1;var t=new THREE.CanvasTexture(c);return t;}
 var windowMats=[];
 function towerMat(base,win){var tex=facadeTex(base,win,.5);var m=new THREE.MeshStandardMaterial({map:tex,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:0,roughness:.35,metalness:.25});windowMats.push(m);return m;}
 var glassMats=[towerMat('#33506e','#9fc8e8'),towerMat('#27435e','#8fb8d8'),towerMat('#46586a','#b8d4e8'),towerMat('#5a4a42','#d8c8a8'),towerMat('#3c5a52','#a8d8c8')];
 var clickables=[],unlockTowers=[],lampMats=[],signMats=[];
 function box(w,h,d,mat,x,y,z,parent){var ms=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);ms.position.set(x,y,z);ms.castShadow=true;ms.receiveShadow=true;(parent||scene).add(ms);return ms;}
 function std(color,rough,metal){return new THREE.MeshStandardMaterial({color:color,roughness:rough===undefined?.8:rough,metalness:metal||0});}
 var ground=new THREE.Mesh(new THREE.PlaneGeometry(340,340),std(0x6f9e5f,.95));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
 var plaza=new THREE.Mesh(new THREE.CircleGeometry(24,40),std(0xcfc4ae,.9));plaza.rotation.x=-Math.PI/2;plaza.position.set(0,.06,-14);plaza.receiveShadow=true;scene.add(plaza);
 var roadMat=std(0x333a44,.95),lineMat=new THREE.MeshBasicMaterial({color:0xf5f0dc});
 function road(w,d,x,z){var r=new THREE.Mesh(new THREE.PlaneGeometry(w,d),roadMat);r.rotation.x=-Math.PI/2;r.position.set(x,.05,z);r.receiveShadow=true;scene.add(r);
  var horiz=w>d,len=horiz?w:d;for(var i=-len/2+4;i<len/2-2;i+=7){var dash=new THREE.Mesh(new THREE.PlaneGeometry(horiz?3.4:.45,horiz?.45:3.4),lineMat);dash.rotation.x=-Math.PI/2;dash.position.set(horiz?x+i:x,.09,horiz?z:z+i);scene.add(dash);}}
 road(240,11,0,24);road(240,11,0,-52);road(11,200,-26,-6);road(11,200,28,-6);road(11,90,62,24);road(11,90,-62,24);
 function clickable(group,action,label){group.traverse(function(o){if(o.isMesh){o.userData.action=action;o.userData.label=label;clickables.push(o);}});}
 /* 政府大楼 */
 var gov=new THREE.Group();gov.position.set(0,0,-38);scene.add(gov);
 var govMat=std(0xf2ead8,.65);box(46,3,20,std(0xb8ab90,.9),0,1.5,0,gov);
 box(40,17,15,govMat,0,11.5,0,gov);box(44,2.2,18,std(0x8e2f28,.6),0,21,0,gov);box(20,6,12,govMat,0,25,0,gov);box(23,1.8,14,std(0x8e2f28,.6),0,28.8,0,gov);
 for(var i=0;i<8;i++){var col=new THREE.Mesh(new THREE.CylinderGeometry(.75,.75,15,10),std(0xffffff,.5));col.position.set(-17.5+i*5,10.5,8.6);col.castShadow=true;gov.add(col);}
 var govWin=towerMat('#e8e0cc','#5a7a9e');box(38,13,.5,govWin,0,11,7.8,gov);
 for(var i=0;i<4;i++)box(30-i*4,.8,3.4,std(0xcabfa4,.9),0,.4+i*.8,11.5-i*1.2,gov);
 var pole=new THREE.Mesh(new THREE.CylinderGeometry(.16,.2,34,8),std(0xd8dee6,.35,.7));pole.position.set(0,17,16);pole.castShadow=true;scene.add(pole);
 var fc=document.createElement('canvas');fc.width=128;fc.height=86;var fg=fc.getContext('2d');fg.fillStyle='#de2910';fg.fillRect(0,0,128,86);fg.fillStyle='#ffde00';
 function star(cx,cy,r){fg.beginPath();for(var i=0;i<10;i++){var a=-Math.PI/2+i*Math.PI/5,rr2=i%2?r*.42:r;fg[i?'lineTo':'moveTo'](cx+Math.cos(a)*rr2,cy+Math.sin(a)*rr2);}fg.closePath();fg.fill();}
 star(26,24,13);star(48,12,5);star(56,24,5);star(56,38,5);star(48,49,5);
 var flagGeo=new THREE.PlaneGeometry(8.4,5.6,18,9);var flagBase=flagGeo.attributes.position.array.slice();
 var flag=new THREE.Mesh(flagGeo,new THREE.MeshStandardMaterial({map:new THREE.CanvasTexture(fc),side:THREE.DoubleSide,roughness:.7}));flag.position.set(4.35,31.2,16);flag.castShadow=true;scene.add(flag);
 clickable(gov,'gov','🏛️ 政府大楼 · 处理政务');
 /* 写字楼群 */
 var towerSpots=[[-84,-66,52],[-58,-70,66],[-34,-72,44],[38,-72,58],[64,-68,72],[88,-62,48],[-90,-34,40],[92,-30,56],[-92,34,44],[94,38,50],[-84,58,62],[86,62,58],[-48,64,40],[52,68,46],[-14,-84,78],[16,-86,88],[0,78,54],[-38,80,44],[38,82,48]];
 towerSpots.forEach(function(sp,i){var h=sp[2],w=15+(i%3)*3.5;var t=box(w,h,w*.85,glassMats[i%glassMats.length],sp[0],h/2,sp[1]);box(w*.5,3,w*.45,std(0x3a4656,.8),sp[0],h+1.5,sp[1]);
  if(i>=8){t.userData.fullH=h;unlockTowers.push(t);}});
 /* 住宅楼 */
 [[-46,-16],[52,-18],[-46,44],[54,46]].forEach(function(sp,i){for(var j=0;j<3;j++){var h=22+j*5;box(11,h,11,glassMats[(i+j+2)%glassMats.length],sp[0]+(j-1)*14,h/2,sp[1]+(j%2)*6);}});
 /* 商业街 */
 var shopG=new THREE.Group();shopG.position.set(-46,0,10);scene.add(shopG);
 var shopCols=[0xe8483f,0xf2a03d,0x2e9e8f,0x3b7fd9,0x9b59c9];
 for(var i=0;i<5;i++){var bx=-22+i*11;box(10,8+(i%3)*2.4,11,std(0xf0e6d2,.8),bx,4+(i%3)*1.2,0,shopG);
  var signMat=new THREE.MeshStandardMaterial({color:shopCols[i],emissive:shopCols[i],emissiveIntensity:.25,roughness:.5});signMats.push(signMat);box(9.4,2,.5,signMat,bx,8.6+(i%3)*2.4,5.8,shopG);
  var awn=box(9.6,.35,3.4,std(shopCols[i],.7),bx,4.6,6.8,shopG);awn.rotation.x=.32;}
 clickable(shopG,'biz','🛍️ 商业街 · 经营收税');
 /* 产业园 */
 var parkG=new THREE.Group();parkG.position.set(48,0,10);scene.add(parkG);
 for(var i=0;i<4;i++){var px=-18+(i%2)*24,pz=-8+Math.floor(i/2)*17;box(20,9,14,std(0xb9c9d6,.55,.3),px,4.5,pz,parkG);var rf=box(21,1.2,15,std(0x3b6ea5,.6,.2),px,9.6,pz,parkG);rf.rotation.z=.06;}
 var chim=new THREE.Mesh(new THREE.CylinderGeometry(1.6,2.1,30,12),std(0xc8ccd2,.7));chim.position.set(16,15,-10);chim.castShadow=true;parkG.add(chim);
 box(2.2,3,2.2,std(0xe8483f,.6),16,31,-10,parkG);
 clickable(parkG,'biz','🏭 产业园 · 招商引资');
 /* 学校与医院 */
 var schoolG=new THREE.Group();schoolG.position.set(-46,0,-34);scene.add(schoolG);
 box(30,13,14,std(0xf6e3c2,.8),0,6.5,0,schoolG);var sroof=box(33,2,17,std(0xc0392b,.65),0,14,0,schoolG);
 box(24,9,.5,towerMat('#f0dcb8','#6a8aae'),0,6.5,7.2,schoolG);
 var track=new THREE.Mesh(new THREE.CircleGeometry(11,32),std(0xb85c4a,.95));track.rotation.x=-Math.PI/2;track.position.set(0,.07,17);track.receiveShadow=true;schoolG.add(track);
 clickable(schoolG,'civic','🎓 学校 · 民生建设');
 var hospG=new THREE.Group();hospG.position.set(48,0,-34);scene.add(hospG);
 box(28,19,15,std(0xffffff,.6),0,9.5,0,hospG);box(24,15,.5,towerMat('#eef4f8','#7aa8c8'),0,9,7.8,hospG);
 box(2.2,7,.7,std(0xe02a20,.5),0,22.5,0,hospG);box(7,2.2,.7,std(0xe02a20,.5),0,22.5,0,hospG);box(30,1.6,17,std(0x9fc6d8,.7),0,19.8,0,hospG);
 clickable(hospG,'civic','🏥 医院 · 民生建设');
 /* 地铁站 */
 var metroG=new THREE.Group();metroG.position.set(18,0,34);scene.add(metroG);
 box(16,4.5,9,std(0xdfe8f2,.5,.3),0,2.25,0,metroG);box(17.5,1,10.5,std(0x1e6fd9,.5),0,5,0,metroG);
 var mSignMat=new THREE.MeshStandardMaterial({color:0x1e6fd9,emissive:0x1e6fd9,emissiveIntensity:.4});signMats.push(mSignMat);box(4,4,.6,mSignMat,0,8.6,0,metroG);
 clickable(metroG,'civic','🚇 地铁站 · 民生建设');
 /* 喷泉 */
 var basin=new THREE.Mesh(new THREE.CylinderGeometry(7,7.6,1.4,28),std(0xb9c4cc,.6));basin.position.set(0,.7,-14);basin.castShadow=true;scene.add(basin);
 var water=new THREE.Mesh(new THREE.CircleGeometry(6.6,28),new THREE.MeshStandardMaterial({color:0x3fa8d8,roughness:.15,metalness:.1,transparent:true,opacity:.88}));water.rotation.x=-Math.PI/2;water.position.set(0,1.45,-14);scene.add(water);
 var fGeo=new THREE.BufferGeometry();var fN=260,fPos=new Float32Array(fN*3),fVel=[];
 for(var i=0;i<fN;i++){fPos[i*3]=0;fPos[i*3+1]=2;fPos[i*3+2]=-14;fVel.push([(Math.random()-.5)*3.4,6.5+Math.random()*3.4,(Math.random()-.5)*3.4]);}
 fGeo.setAttribute('position',new THREE.BufferAttribute(fPos,3));
 var fountain=new THREE.Points(fGeo,new THREE.PointsMaterial({color:0xbfe8ff,size:.42,transparent:true,opacity:.85}));scene.add(fountain);
 /* 树木与路灯 */
 var trunkMat=std(0x6b4a2e,.95),leafMats=[std(0x2e7d4f,.9),std(0x3f9e5f,.9),std(0x27704a,.9)];
 function tree(x,z,s){var tr=new THREE.Mesh(new THREE.CylinderGeometry(.28*s,.4*s,3.2*s,7),trunkMat);tr.position.set(x,1.6*s,z);tr.castShadow=true;scene.add(tr);
  for(var i=0;i<3;i++){var lf=new THREE.Mesh(new THREE.SphereGeometry((2.5-i*.55)*s,10,8),leafMats[i%3]);lf.position.set(x+(i-1)*.9*s,(4.6+i*1.5)*s,z);lf.castShadow=true;scene.add(lf);}}
 var treeSpots=[];for(var x=-100;x<=100;x+=13){treeSpots.push([x+((x*7)%5),17]);treeSpots.push([x+((x*3)%5),31]);treeSpots.push([x,-45]);}
 for(var z=-70;z<=70;z+=15){treeSpots.push([-33,z]);treeSpots.push([35,z]);}
 treeSpots.forEach(function(sp,i){if(Math.abs(sp[0])<26&&sp[1]>-46&&sp[1]<2)return;tree(sp[0],sp[1],.85+(i%4)*.14);});
 var lampLights=[];
 function lamp(x,z){var p=new THREE.Mesh(new THREE.CylinderGeometry(.14,.18,7.5,7),std(0x3a4656,.6,.5));p.position.set(x,3.75,z);scene.add(p);
  var lm=new THREE.MeshStandardMaterial({color:0xfff2cc,emissive:0xffd98a,emissiveIntensity:0});lampMats.push(lm);
  var bulb=new THREE.Mesh(new THREE.SphereGeometry(.55,10,8),lm);bulb.position.set(x,7.7,z);scene.add(bulb);}
 for(var x=-84;x<=84;x+=21){lamp(x,18.6);lamp(x,29.4);lamp(x,-46.6);}
 for(var z=-64;z<=64;z+=21){lamp(-31.4,z);lamp(33.4,z);}
 [[0,-14],[-46,10],[48,10],[0,24]].forEach(function(sp){var pl=new THREE.PointLight(0xffd98a,0,55);pl.position.set(sp[0],11,sp[1]);scene.add(pl);lampLights.push(pl);});
 /* 汽车 */
 var cars=[];var carCols=[0xe8483f,0xf2f2f2,0x2e2e38,0x3b7fd9,0xf2a03d,0x9aa8b8];
 function car(lane,dir,horiz,off){var g=new THREE.Group();var c=carCols[cars.length%carCols.length];
  box(4.6,1.15,2,std(c,.35,.55),0,.85,0,g);box(2.5,1,1.85,std(0x1c2a3a,.2,.6),-.15,1.85,0,g);
  [[-1.6,-1],[1.6,-1],[-1.6,1],[1.6,1]].forEach(function(w){var wh=new THREE.Mesh(new THREE.CylinderGeometry(.46,.46,.35,12),std(0x14181e,.9));wh.rotation.x=Math.PI/2;wh.position.set(w[0],.46,w[1]);g.add(wh);});
  var hl=new THREE.MeshStandardMaterial({color:0xfff6cc,emissive:0xffe9a8,emissiveIntensity:.4});lampMats.push(hl);
  box(.25,.4,1.5,hl,2.36,.85,0,g);
  var beam=new THREE.Mesh(new THREE.ConeGeometry(1.7,9,14,1,true),new THREE.MeshBasicMaterial({color:0xffe9a8,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
  beam.rotation.z=Math.PI/2;beam.position.set(6.8,.8,0);g.add(beam);g.userData.beam=beam;
  if(!horiz)g.rotation.y=Math.PI/2;if(dir<0)g.rotation.y+=Math.PI;
  g.position.set(horiz?off:lane,0,horiz?lane:off);scene.add(g);
  cars.push({g:g,dir:dir,horiz:horiz,speed:13+Math.random()*9});}
 for(var i=0;i<7;i++)car(21.4,1,true,-100+i*30);for(var i=0;i<7;i++)car(26.6,-1,true,100-i*30);
 for(var i=0;i<5;i++)car(-28.6,1,false,-70+i*32);for(var i=0;i<5;i++)car(25.4,-1,false,70-i*32);
 for(var i=0;i<4;i++)car(-49.4,1,true,-80+i*48);
 /* 烟花 */
 var bursts=[];
 burst3D=function(x,y,z){var n=130,pos=new Float32Array(n*3),vel=[];var cols=[0xffd98a,0xe8483f,0x7fc8ff,0x9fe8b0,0xffb3d9];
  for(var i=0;i<n;i++){pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=z;var a=Math.random()*Math.PI*2,b=Math.acos(2*Math.random()-1),v=9+Math.random()*11;
   vel.push([Math.sin(b)*Math.cos(a)*v,Math.cos(b)*v,Math.sin(b)*Math.sin(a)*v]);}
  var geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  var pts=new THREE.Points(geo,new THREE.PointsMaterial({color:cols[Math.floor(Math.random()*cols.length)],size:.85,transparent:true,opacity:1}));
  scene.add(pts);bursts.push({pts:pts,vel:vel,life:1});};
 var celebrateUntil=0;
 celebrate=function(){celebrateUntil=performance.now()+4200;for(var i=0;i<7;i++)(function(i){setTimeout(function(){burst3D((Math.random()-.5)*110,42+Math.random()*30,-30+Math.random()*50);},i*420);})(i);};
 /* 昼夜 */
 var nightF=0;
 function applyDayNight(){var h=bjHour(),target=(h>=19||h<6)?1:(h>=17||h<8)?.45:0;nightF+=(target-nightF)*.04;
  var daySky=new THREE.Color(0x9fcdf2),duskSky=new THREE.Color(0xf2b183),nightSky=new THREE.Color(0x0a1836);
  var sky=target===.45?duskSky:daySky.clone().lerp(nightSky,nightF);scene.background=sky;scene.fog.color.copy(sky);
  sun.intensity=1.55*(1-nightF*.88);sun.color.setHSL(.1, .75, .72-nightF*.1);
  var ang=(h-6)/12*Math.PI;sun.position.set(Math.cos(ang)*150,Math.max(26,Math.sin(ang)*150),70);
  hemi.intensity=.95-nightF*.55;amb.intensity=.22+nightF*.1;
  windowMats.forEach(function(m){m.emissiveIntensity=nightF*.95;});
  lampMats.forEach(function(m){m.emissiveIntensity=nightF*2.2;});
  signMats.forEach(function(m){m.emissiveIntensity=.25+nightF*1.5;});
  lampLights.forEach(function(l){l.intensity=nightF*1.15;});
  cars.forEach(function(c){c.g.userData.beam.material.opacity=nightF*.16;});}
 /* 城市随职级扩张 */
 window.__cityRefresh=function(){unlockTowers.forEach(function(t,i){var on=S.rank>=Math.floor(i/1.4);t.visible=on;});
  schoolG.visible=!!S.school||S.rank>=1;hospG.visible=!!S.hospital||S.rank>=2;metroG.visible=!!S.metro||S.rank>=3;};
 window.__cityRefresh();
 /* 相机轨道控制 */
 var theta=.62,phi=1.02,radius=185,radiusT=104,introStart=performance.now(),userMoved=false;
 var pointers={},downAt=null,dragged=false,pinchD=0;
 canvas.addEventListener('pointerdown',function(e){pointers[e.pointerId]={x:e.clientX,y:e.clientY};downAt={x:e.clientX,y:e.clientY};dragged=false;userMoved=true;
  if(Object.keys(pointers).length===2){var p=Object.values(pointers);pinchD=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener('pointermove',function(e){hover(e);
  if(!pointers[e.pointerId])return;var prev=pointers[e.pointerId];pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  if(Object.keys(pointers).length===2){var p=Object.values(pointers),d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);if(pinchD)radiusT=Math.max(48,Math.min(210,radiusT*pinchD/d));pinchD=d;dragged=true;}
  else if(downAt&&Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y)>7){dragged=true;theta-=(e.clientX-prev.x)*.0052;phi=Math.max(.38,Math.min(1.38,phi-(e.clientY-prev.y)*.004));}});
 canvas.addEventListener('pointerup',function(e){delete pointers[e.pointerId];if(!dragged)pick(e);});
 canvas.addEventListener('pointercancel',function(e){delete pointers[e.pointerId];});
 canvas.addEventListener('wheel',function(e){e.preventDefault();userMoved=true;radiusT=Math.max(48,Math.min(210,radiusT*(e.deltaY<0?.9:1.11)));},{passive:false});
 var ray=new THREE.Raycaster(),mouseV=new THREE.Vector2(),tip=document.getElementById('tip'),hoverObj=null;
 function castAt(e){mouseV.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);ray.setFromCamera(mouseV,camera);
  var hits=ray.intersectObjects(clickables.filter(function(o){var p=o;while(p){if(!p.visible)return false;p=p.parent;}return true;}));return hits.length?hits[0].object:null;}
 function hover(e){if(e.pointerType==='touch')return;var o=castAt(e);hoverObj=o;
  if(o){tip.textContent=o.userData.label;tip.style.left=e.clientX+'px';tip.style.top=e.clientY+'px';tip.style.opacity=1;canvas.style.cursor='pointer';}
  else{tip.style.opacity=0;canvas.style.cursor='grab';}}
 var hlBox=null;
 function pick(e){var o=castAt(e);if(!o)return;
  if(hlBox)scene.remove(hlBox);hlBox=new THREE.BoxHelper(o,0xffd98a);scene.add(hlBox);
  setTimeout(function(){if(hlBox){scene.remove(hlBox);hlBox=null;}},1600);
  var a=o.userData.action;if(a==='gov')govEvent();else if(a==='biz')bizCard();else civicCard();}
 window.addEventListener('resize',function(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
 var clock=new THREE.Clock();
 function animate(){requestAnimationFrame(animate);var dt=Math.min(.05,clock.getDelta()),t=clock.elapsedTime;
  var now=performance.now();
  if(!userMoved&&now-introStart<3400){var k=(now-introStart)/3400;radius=185-(185-104)*(1-Math.pow(1-k,3));theta=.95-.33*k;}
  else radius+=(radiusT-radius)*.07;
  if(now<celebrateUntil)theta+=dt*.32;
  camera.position.set(Math.sin(phi)*Math.sin(theta)*radius,Math.cos(phi)*radius+7,Math.sin(phi)*Math.cos(theta)*radius);
  camera.lookAt(0,9,-8);
  var fp=flagGeo.attributes.position;for(var i=0;i<fp.count;i++){var bx=flagBase[i*3],by=flagBase[i*3+1];fp.setZ(i,Math.sin(bx*1.15-t*6.2)*.34*(bx/8.4+.5)+Math.sin(by*1.6-t*4.4)*.1);}fp.needsUpdate=true;flagGeo.computeVertexNormals();
  cars.forEach(function(c){var p=c.g.position;if(c.horiz){p.x+=c.dir*c.speed*dt;if(p.x>118)p.x=-118;if(p.x<-118)p.x=118;}else{p.z+=c.dir*c.speed*dt;if(p.z>96)p.z=-96;if(p.z<-96)p.z=96;}});
  var pos=fGeo.attributes.position;for(var i=0;i<fN;i++){var vx=fVel[i];pos.array[i*3]+=vx[0]*dt;pos.array[i*3+1]+=vx[1]*dt;pos.array[i*3+2]+=vx[2]*dt;vx[1]-=13*dt;
   if(pos.array[i*3+1]<1.5){pos.array[i*3]=0;pos.array[i*3+1]=2.2;pos.array[i*3+2]=-14;fVel[i]=[(Math.random()-.5)*3.4,6.5+Math.random()*3.4,(Math.random()-.5)*3.4];}}
  pos.needsUpdate=true;
  for(var i=bursts.length-1;i>=0;i--){var b=bursts[i],bp=b.pts.geometry.attributes.position;b.life-=dt*.42;
   for(var j=0;j<b.vel.length;j++){bp.array[j*3]+=b.vel[j][0]*dt;bp.array[j*3+1]+=b.vel[j][1]*dt;bp.array[j*3+2]+=b.vel[j][2]*dt;b.vel[j][1]-=7*dt;b.vel[j][0]*=.985;b.vel[j][2]*=.985;}
   bp.needsUpdate=true;b.pts.material.opacity=Math.max(0,b.life);
   if(b.life<=0){scene.remove(b.pts);bursts.splice(i,1);}}
  applyDayNight();
  renderer.render(scene,camera);}
 animate();
}
</script></body></html>`);});
app.get('/api/health',(req,res)=>{res.json({ok:true,uptime:process.uptime(),time:new Date().toISOString()});});
app.get('/api/time',(req,res)=>{const now=new Date();res.json({beijing:beijingTime(now),utc:now.toISOString()});});
app.listen(port,()=>{console.log('sxltx-container listening on port '+port);});
