const express = require('express');
const app = express();
const port = process.env.PORT || 3000;
function beijingTime(date){return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date);}
app.get('/',(req,res)=>{res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>青云仕途 · 精细化城市与策略治理 | sxltx 的小服务器</title><style>
*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%;overflow:hidden}
body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif;color:#f4f8ff;background:linear-gradient(180deg,#0a1e42,#123a6e);touch-action:none}
#scene{position:fixed;inset:0;display:block;cursor:grab}#scene:active{cursor:grabbing}
.glass{background:linear-gradient(150deg,rgba(13,38,76,.76),rgba(10,24,52,.62));border:1px solid rgba(160,200,255,.38);box-shadow:0 18px 50px rgba(2,10,30,.45),inset 0 1px 0 rgba(255,255,255,.22);backdrop-filter:blur(16px) saturate(1.35);border-radius:20px}
#title{position:fixed;left:16px;top:16px;z-index:5;padding:13px 17px;pointer-events:none;max-width:calc(100vw - 32px)}
#title h1{font-size:clamp(26px,4vw,40px);letter-spacing:.1em;font-weight:850;display:flex;align-items:center;gap:11px;text-shadow:0 3px 18px rgba(0,0,0,.45)}
.redbar{width:9px;height:38px;border-radius:5px;background:linear-gradient(180deg,#e8483f,#b81f1a)}
#title p{margin-top:3px;font-size:12px;letter-spacing:.12em;opacity:.9}
#rankBadge{display:inline-flex;margin-top:9px;padding:7px 14px;border-radius:999px;background:linear-gradient(120deg,rgba(200,40,35,.9),rgba(150,25,22,.9));border:1px solid rgba(255,210,200,.55);font-size:13px;font-weight:800}
#clockBox{position:fixed;right:16px;top:16px;z-index:5;padding:11px 16px;text-align:right}
#clock{font-size:clamp(20px,3vw,30px);font-weight:800;font-variant-numeric:tabular-nums}#date{font-size:12px;opacity:.88}#era{margin-top:5px;font-size:14px;color:#ffd98a;font-weight:800}
#dayNight{margin-top:7px;cursor:pointer;font:inherit;font-size:12px;font-weight:750;color:#eaf2ff;background:rgba(255,255,255,.14);border:1px solid rgba(200,220,255,.5);border-radius:99px;padding:4px 12px}
#stats{position:fixed;left:16px;top:198px;z-index:5;padding:13px 15px;width:252px}
#stats h3{font-size:13px;letter-spacing:.28em;color:#ffd98a;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center}
#reset{font-size:11px;color:#eaf2ff;background:rgba(255,255,255,.12);border:1px solid rgba(200,220,255,.45);border-radius:99px;padding:3px 10px;cursor:pointer;font-family:inherit}
.stat{display:grid;grid-template-columns:54px 1fr 40px;align-items:center;gap:7px;font-size:12.5px;margin:6px 0}
.track{height:7.5px;border-radius:99px;background:rgba(255,255,255,.16);overflow:hidden}.fill{height:100%;border-radius:99px;transition:width .7s}
#goal{margin-top:9px;font-size:11.5px;line-height:1.65;border-top:1px solid rgba(255,217,138,.32);padding-top:8px}
#bottom{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:6;display:flex;gap:7px;padding:9px;border-radius:999px;max-width:calc(100vw - 12px);overflow-x:auto;scrollbar-width:none}
.act{border:1px solid rgba(180,210,255,.5);cursor:pointer;color:#f4f8ff;font:inherit;font-weight:800;font-size:13.5px;padding:10px 14px;border-radius:999px;background:linear-gradient(150deg,rgba(30,90,170,.94),rgba(16,52,110,.94));white-space:nowrap;transition:transform .2s}
.act:hover{transform:translateY(-3px)}.act.red{background:linear-gradient(150deg,#e8483f,#b81f1a)}
#links{position:fixed;right:16px;bottom:16px;z-index:5;padding:9px 13px;font-size:12px;line-height:1.8;border-radius:16px}#links a{color:#dbeaff;text-decoration:none;font-weight:650}
#hint{position:fixed;right:16px;top:158px;z-index:4;padding:7px 12px;font-size:12px;border-radius:999px;pointer-events:none}
#tip{position:fixed;z-index:7;pointer-events:none;padding:7px 14px;border-radius:999px;font-size:13px;font-weight:750;background:rgba(8,24,52,.9);border:1px solid rgba(255,217,138,.65);opacity:0;transform:translate(-50%,-140%)}
#toast{position:fixed;left:50%;top:96px;transform:translate(-50%,-14px);z-index:9;padding:11px 22px;border-radius:999px;font-weight:750;font-size:14px;opacity:0;pointer-events:none;transition:all .45s;max-width:94vw;text-align:center}
#toast.show{opacity:1;transform:translate(-50%,0)}
#modal{position:fixed;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(4,14,36,.46);backdrop-filter:blur(7px);padding:14px}#modal.show{display:flex}
#card{width:min(640px,95vw);max-height:91vh;overflow:auto;padding:30px 33px 24px;color:#16283f;background:linear-gradient(170deg,#fff,#eef4fc);border-radius:26px;position:relative;animation:pop .45s cubic-bezier(.22,1.3,.36,1)}
#card:before{content:"";position:absolute;left:0;top:0;bottom:0;width:9px;background:linear-gradient(180deg,#e8483f,#b81f1a)}
@keyframes pop{from{transform:scale(.88) translateY(30px);opacity:0}}
#cardTag{display:inline-block;background:#123a6e;color:#dbeaff;font-size:12px;letter-spacing:.26em;padding:5px 13px;border-radius:999px;font-weight:750}
#cardTitle{font-size:26px;margin:12px 0 8px;color:#0d2a52}#cardText{font-size:15px;line-height:1.85;color:#33475e}#cardBody{font-size:13.5px;line-height:1.75;color:#33475e}
#choices{margin-top:19px;display:grid;gap:9px}.choice{text-align:left;cursor:pointer;font:inherit;font-size:14.5px;font-weight:750;color:#173a63;padding:13px 16px;border-radius:15px;border:1.5px solid rgba(30,90,170,.35);background:#fff}
.choice:hover{background:linear-gradient(120deg,#1e5aaa,#123a6e);color:#fff}
.sysrow{display:grid;grid-template-columns:106px 1fr 38px;gap:8px;align-items:center;margin:5px 0;font-size:13px}
.systrack{height:8px;border-radius:99px;background:#dde7f2;overflow:hidden}.sysfill{height:100%;border-radius:99px}
.panelh{font-weight:850;color:#0d2a52;margin:15px 0 6px;font-size:15px}
.budrow{display:grid;grid-template-columns:64px 1fr 52px;gap:9px;align-items:center;margin:9px 0;font-size:13.5px;font-weight:700}
.budrow input{width:100%;accent-color:#c81e1e}
.proj{border:1.5px solid #d7e4f2;border-radius:14px;padding:11px 13px;margin:9px 0;background:#fff}
.curve{display:flex;align-items:flex-end;gap:4px;height:74px;margin:8px 0}.curve i{flex:1;background:linear-gradient(180deg,#e8483f,#f2a03d);border-radius:4px 4px 0 0;min-height:3px}
.reddoc{text-align:center;border:2px solid #c81e1e;border-radius:8px;padding:21px 17px;background:#fffaf2}.reddoc .rh{color:#c81e1e;font-size:24px;font-weight:900;letter-spacing:.34em;border-bottom:3px double #c81e1e;padding-bottom:11px;margin-bottom:13px}
.seal{display:inline-block;margin-top:13px;color:#c81e1e;border:2.5px solid #c81e1e;border-radius:6px;padding:7px 12px;font-weight:900;letter-spacing:.24em;transform:rotate(-4deg)}
#fallback{position:fixed;inset:0;z-index:3;display:none;align-items:center;justify-content:center;text-align:center;padding:24px;font-size:17px;line-height:2}
@media(max-width:1180px){#links,#hint{display:none}}
@media(max-width:760px){#stats{top:auto;bottom:78px;left:9px;width:202px;padding:9px 11px}#goal{display:none}#title{left:9px;top:9px;padding:8px 11px}#title p{display:none}#clockBox{right:9px;top:9px;padding:7px 10px}#date{display:none}.act{font-size:12px;padding:8px 10px}#card{padding:24px 19px 18px}}
</style></head><body>
<canvas id="scene"></canvas>
<div id="fallback"><div>3D 城市加载失败（CDN 不可达），请刷新；下方策略玩法仍可继续。</div></div>
<header id="title" class="glass"><h1><span class="redbar"></span>青云仕途<span style="font-size:.4em;letter-spacing:.16em">精细城市 · 策略治理</span></h1><p>项目 / 预算 / 人事 / 常委会 / 舆情 · sxltx 的小服务器</p><span id="rankBadge">科员 · 一级科员</span></header>
<div id="clockBox" class="glass"><div id="clock">--:--:--</div><div id="date">北京时间</div><div id="era">2026 年 · 一季度</div><button id="dayNight">切换昼夜观景</button></div>
<div id="hint" class="glass">拖动旋转 · 滚轮缩放 · 点击建筑飞近聚焦 · 双击回全景</div>
<aside id="stats" class="glass"><h3>干部档案<button id="reset">重置</button></h3><div id="statRows"></div><div id="goal"></div></aside>
<nav id="bottom" class="glass"><button class="act" id="btnGov">处理政务</button><button class="act" id="btnProj">重点项目</button><button class="act" id="btnBud">财政预算</button><button class="act" id="btnHR">人事任免</button><button class="act" id="btnCom">常委会</button><button class="act" id="btnOp">舆情研判</button><button class="act" id="btnSys">关系图谱</button><button class="act red" id="btnUp">双轨晋升</button></nav>
<aside id="links" class="glass"><a href="https://sxltx-app.go.altare.global" target="_blank" rel="noopener">松屿微动落地页</a><br><a href="https://blog.hlat.xyz" target="_blank" rel="noopener">纸境工坊博客</a><br>微信搜索「松屿微动」免费跟练</aside>
<div id="tip"></div><div id="toast" class="glass"></div>
<div id="modal"><div id="card"><span id="cardTag">政务</span><h2 id="cardTitle"></h2><p id="cardText"></p><div id="cardBody"></div><div id="choices"></div></div></div>
<script>
</script><script>window.addEventListener('error',function(e){var c=document.getElementById('clock');if(c)c.textContent='ERR '+(e.message||'unknown')+' L'+(e.lineno||'?');});</script><script>var DUTY=[['办事员','科室办事员','科室','科室'],['科员','科室科员','科室','科室'],['乡科级副职','副镇长 / 县局副局长','乡镇','乡镇（正科级）'],['乡科级正职','乡镇党委书记 / 县局局长','乡镇','乡镇（正科级）'],['县处级副职','副县长 / 市局副局长','县直部门','县/区（正处级）'],['县处级正职','县委书记 / 市局局长','县','县/区（正处级）'],['厅局级副职','副市长 / 省厅副厅长','市直部门','地级市（正厅级）'],['厅局级正职','市委书记 / 省厅厅长','地级市','地级市（正厅级）'],['省部级副职','副省长 / 部委副部长','省直部门','省（正部级）'],['省部级正职','省委书记 / 部长','省','省（正部级）']];
var GRADE=['二级科员','一级科员','四级主任科员','三级主任科员','二级主任科员','一级主任科员','四级调研员','三级调研员','二级调研员','一级调研员','二级巡视员','一级巡视员'];
var GRADE_YEARS=[2,2,2,2,2,2,2,2,3,4,4],GRADE_QUOTA=['—','—','60%','50%','40%','30%','25%','20%','15%','12%','8%','5%'];
var DUTY_YEARS=[2,2,2,3,2,3,2,3,3],AGE_LINE={3:45,4:50,5:55,6:58,7:60,8:62,9:65};
var PHASES=['一季度 · 部署与预算','二季度 · 推进项目','三季度 · 迎接检查','四季度 · 年终考核'];
var DIFF={easy:{name:'简单',disc:.6,fiscal:1.35,rival:.6,heat:.7},normal:{name:'普通',disc:1,fiscal:1,rival:1,heat:1},hard:{name:'困难',disc:1.45,fiscal:.72,rival:1.5,heat:1.35},hell:{name:'地狱',disc:2,fiscal:.48,rival:2.2,heat:1.8}};
function fresh(diff){return{diff:diff||'normal',duty:1,grade:1,m:0,p:56,c:84,h:82,n:32,s:340,party:58,gov:58,npc:56,cppcc:55,disc:18,org:58,boss:56,biz:54,media:24,cadre:60,pet:22,corrupt:0,park:1,shop:1,school:0,hospital:0,metro:0,year:2026,q:0,tenureDQ:6,tenureGQ:6,age:26,excellent:0,lastGrade:'称职',over:0,deficit:0,budgetYear:0,alloc:[22,24,16,14,12,12],projects:[],pending:[],ach:[],history:[],posts:{},opinion:{heat:18,curve:[8,12,18],topic:'窗口服务',responded:1},committee:[{name:'周书记',role:'党委书记',rel:52,stance:0},{name:'吴县长',role:'政府主要领导',rel:55,stance:1},{name:'郑副书记',role:'分管党群',rel:50,stance:0},{name:'刘纪委书记',role:'纪委书记',rel:48,stance:-1},{name:'陈组织部长',role:'组织部长',rel:54,stance:0},{name:'赵宣传部长',role:'宣传部长',rel:51,stance:0},{name:'孙常务',role:'常务副职',rel:53,stance:1}],rivals:[{name:'李建国',duty:1,grade:2,m:14},{name:'王秀英',duty:1,grade:1,m:6},{name:'张明远',duty:2,grade:2,m:22}]};}
var S=fresh(),hadSave=false;
try{var sv=JSON.parse(localStorage.getItem('qingyunV3')||localStorage.getItem('qingyunDual')||'null');if(sv&&typeof sv.duty==='number'){S=Object.assign(fresh(sv.diff),sv);hadSave=true;}}catch(e){}
function persist(){try{localStorage.setItem('qingyunV3',JSON.stringify(S));}catch(e){}}
function D(){return DIFF[S.diff]||DIFF.normal;}
function need(){return (S.duty+1)*46;}
function aq(){return (S.year-2026)*4+S.q;}
function logHist(t){S.history.unshift(S.year+'年'+PHASES[S.q].slice(0,3)+'：'+t);S.history=S.history.slice(0,40);}
var NAMES={m:'政绩',p:'群众满意',c:'清廉',h:'健康',n:'人脉',s:'财政',party:'党委支持',gov:'政府执行',npc:'人大监督',cppcc:'政协协商',disc:'纪委关注',org:'组织评价',boss:'上级满意',biz:'营商环境',media:'舆情热度',cadre:'干部士气',pet:'信访量'};
var BAD={disc:1,media:1,pet:1};
function clamp(){['p','c','h','n','party','gov','npc','cppcc','disc','org','boss','biz','media','cadre','pet'].forEach(function(k){S[k]=Math.max(0,Math.min(100,Math.round(S[k])));});S.s=Math.round(S.s);S.m=Math.max(0,Math.round(S.m));}
function effText(e){var o=[];for(var k in e)o.push(NAMES[k]+(e[k]>0?'+':'')+Math.round(e[k]));return o.join(' · ');}
function toast(msg){var el=document.getElementById('toast');el.textContent=msg;el.classList.add('show');clearTimeout(el._t);el._t=setTimeout(function(){el.classList.remove('show');},4200);}
function apply(e,silent){for(var k in e){var v=e[k];if(k==='disc'&&v>0)v*=D().disc;if(k==='s'&&v<0)v/=Math.max(.4,D().fiscal);if(k==='media'&&v>0)v*=D().heat;S[k]+=v;if(k==='c'&&v<0)S.corrupt+=(-v);}clamp();hud();persist();if(!silent)toast(effText(e));checkFate();}
function delayEff(quarters,title,eff,note){S.pending.push({due:aq()+quarters,title:title,eff:eff,note:note});persist();}
function unlock(id,name){if(S.ach.indexOf(id)>=0)return;S.ach.push(id);logHist('解锁成就「'+name+'」');toast('成就解锁：'+name);persist();}
function checkAch(){if(S.m>=100)unlock('m100','初露锋芒');if(S.c>=92)unlock('clean','清风两袖');if(S.duty>=5)unlock('county','主政一方');if(S.duty>=7)unlock('city','封疆在望');if(S.projects.some(function(p){return p.done;}))unlock('proj','重点项目竣工');if(S.s>=900)unlock('rich','财政充盈');if(S.p>=85)unlock('people','民心所向');if(S.excellent>=3)unlock('exc','三连优秀');}
var EVENTS=[
['信访维稳','老旧厂区职工集体上访，诉求三页纸。媒体已在门口架起机器。',[['亲自接访，逐条落实',{m:13,p:12,pet:-14,party:5,media:-8,h:-4},'群众代表说：这回是真办事。'],['让保安劝返，压下舆情',{p:-11,pet:12,media:14,c:-2,party:-4},'人散了，短视频先火了。']]],
['招商引资','新能源龙头考察选址，隔壁市土地政策更优惠。企业看重营商环境与政府信用。',[['带队谈配套，承诺全程代办',{m:15,s:110,biz:11,boss:6,gov:5,h:-4},'项目签约落地。'],['土地低价出让抢项目',{s:160,m:9,p:-7,disc:11,npc:-6,c:-4},'项目来了，纪委目光也来了。',{q:4,t:'土地出让审计',e:{disc:14,npc:-8,s:-70},n:'换届审计翻出当年低价出让土地，责令整改补缴。'}]]],
['污染企业','化工企业愿投产纳税，但排放指标擦边。先要政绩，还是守住绿水青山？',[['引进但上最严环保设施',{m:10,s:70,biz:5,p:2,s2:0},'投产后排放在线监测公开。'],['先引进再说，环保后补',{m:18,s:150,biz:8,p:-5},'产值上去了，河水颜色变了。',{q:4,t:'中央环保督查',e:{m:-16,p:-12,disc:13,s:-110,media:12},n:'环保督查点名：引进污染企业先政绩后治理，关停整改。'}],['婉拒污染项目',{c:6,p:7,m:4,biz:-4},'短期政绩少了，群众记在心里。',{q:6,t:'绿色口碑兑现',e:{m:14,biz:9,boss:7},n:'绿色产业园吸引新能源企业，口碑开始兑现。'}]]],
['大拆大建','新区连片拆迁政绩快，但补偿谈判难、财政压力大，人大代表已有意见。',[['依法征收，补偿足额',{m:13,p:5,s:-130,npc:6,pet:-5},'拆得慢些，却没人上访。'],['强力推进，限期清零',{m:19,p:-14,pet:16,media:12,disc:8,s:-70},'新区起来了，信访也起来了。',{q:3,t:'拆迁信访积案',e:{pet:15,media:11,p:-9},n:'当年强拆的信访积案在换届前集中爆发。'}]]],
['环保督查','中央环保督察进驻，有人举报工业园夜间偷排。',[['连夜暗访，依法关停整改',{m:15,c:8,p:10,biz:-6,s:-45,party:5},'督察点名表扬整改力度。'],['提前打招呼应付检查',{c:-14,disc:15,media:8,m:3},'检查过关，河水还是那个颜色。']]],
['巡视巡察','巡视组进驻，谈话名单里有你分管领域干部。',[['主动汇报，配合整改',{c:11,m:10,org:8,disc:-9},'巡视反馈：政治生态好转。'],['私下打听谈话内容',{c:-13,disc:14,org:-8,n:-5},'打听的人被记了一笔。']]],
['预算审查','人大审议预算，代表对形象工程支出追问很细。',[['逐项说明，压减三公',{npc:12,c:7,s:35,m:7},'预算高票通过。'],['含糊其辞，蒙混过关',{npc:-12,disc:8,media:6,m:2},'质询函随后就到了。']]],
['安全生产','化工厂储罐区发现隐患，负责人拍胸脯说没问题。',[['责令停产整改',{m:13,p:8,c:5,s:-40,biz:-4,gov:5},'隐患消除。'],['睁一只眼闭一只眼',{s:55,c:-12,disc:11,p:-4},'锦旗送来了，看着心虚。',{q:2,t:'化工厂泄漏',e:{p:-15,media:17,disc:12,s:-90},n:'当年放过的隐患酿成泄漏事故，追责到人。'}]]],
['上级调研','上级领导下周调研，点名看产业园与乡村振兴示范点。',[['实事求是，亮点短板都汇报',{boss:11,org:6,m:9,h:-4},'领导说：不遮掩，是干实事的。'],['打造盆景，安排群众演员',{boss:5,m:6,c:-8,media:9,p:-5},'调研顺利，群众在网上说了实话。']]],
['反腐倡廉','纪委转来线索：分管副职收受企业礼金。',[['支持纪委查办',{c:13,disc:-11,party:7,n:-8,cadre:-5,m:9},'风气为之一振。'],['内部批评，压下线索',{n:7,c:-13,disc:16,party:-5},'纪委本子上记下了。',{q:5,t:'压案线索被翻出',e:{disc:18,c:-10,org:-8},n:'换届考察时，当年压下的线索被重新核查。'}]]],
['债务风险','平台公司债务到期，银行催收，财政局长脸色发白。',[['压减非刚性支出，公开化债',{npc:9,c:6,s:-60,m:8,boss:5},'债务率降下来了。'],['借新还旧，表外融资',{s:140,m:6,disc:9,npc:-7},'窟窿暂时盖住了。',{q:4,t:'隐性债务问责',e:{s:-190,disc:15,boss:-11,npc:-10},n:'审计查出隐性债务，终身问责启动。'}]]],
['教育双减','校外培训转入地下，家长焦虑，教师负担加重。',[['课后服务提质，严查地下培训',{p:11,m:11,s:-55,cppcc:6},'家长群安静了许多。'],['一刀切关停所有机构',{p:-6,pet:9,media:8,m:5},'培训转入居民楼，更难监管。']]]]];
var QUIZ=[['我国的根本政治制度是？',['人民代表大会制度','多党合作制度','民族区域自治制度'],0],['县处级正职对应的职级约为？',['四级调研员','二级调研员','一级巡视员'],1],['一级调研员晋升二级巡视员需任职满几年？',['2年','3年','4年'],2],['三重一大事项必须经什么决策？',['一把手拍板','集体讨论决定','办公室主任决定'],1],['公务员年度考核等次不包括？',['优秀','称职','及格'],2],['数列 2,6,12,20,30 的下一个数是？',['40','42','44'],1],['我国最高国家权力机关是？',['国务院','全国人民代表大会','最高人民法院'],1],['乡镇的机构规格是？',['正科级','正处级','正厅级'],0],['人大对政府预算行使什么权？',['审查批准权','经营权','司法权'],0],['干部选拔任用的根本原则是？',['论资排辈','党管干部','唯票数论'],1]];
var BURST=[['自然类','洪水来袭','江水暴涨，低洼村庄告急，红色预警连发。','flood',{m:16,p:13,s:-90,party:6,boss:7,h:-6},{p:-13,pet:17,media:15,boss:-9}],['自然类','突发疫情','发热门诊排起长队，谣言在朋友圈疯传。','crowd',{m:15,p:10,s:-85,gov:7,media:-7},{p:-13,media:18,pet:12,boss:-9}],['安全类','工厂爆炸','工业园化工厂爆炸起火，家属聚集厂门口。','fire',{m:15,p:9,s:-80,c:5,media:-6},{p:-14,media:19,disc:10,boss:-11}],['安全类','食品安全事件','网红餐厅被曝后厨脏乱，家长群炸了锅。','crowd',{m:12,p:11,c:6,biz:-4},{p:-11,media:16,disc:7}],['经济类','企业跑路欠薪','服装厂老板跑路，三百工人被欠薪，横幅拉到政府门口。','crowd',{m:14,p:12,s:-70,pet:-12},{p:-13,pet:19,media:15,boss:-8}],['经济类','房地产烂尾','楼盘停工两年，业主集体维权，各方互相推诿。','crowd',{m:14,p:11,s:-95,npc:5,pet:-10},{p:-14,pet:18,media:14,disc:6}],['舆情类','短视频曝光','窗口推诿群众视频冲上热搜，官媒约稿。','crowd',{m:12,p:12,media:-14,gov:6},{p:-12,media:18,party:-6}],['政治类','亲属经商被举报','有人举报你亲属在本地接工程，纪委转来核查函。','none',{c:13,disc:-12,party:6,n:-7},{c:-15,disc:18,media:10}],['民生类','学位紧张','学位缺口上千，家长连夜排队。','crowd',{m:13,p:12,s:-80,cppcc:6},{p:-12,pet:15,media:11}],['民生类','停水停电','老城区管网爆裂，独居老人爬不了楼。','crowd',{m:12,p:12,s:-50,gov:6},{p:-12,pet:14,media:12}],['人情类','饭局邀约','老同学组局，开发商席间递上购物卡。','none',{c:7,n:3,disc:-4},{n:8,c:-13,disc:12,s:25}],['人情类','老乡求助','老乡想让你打招呼安排孩子进事业单位。','none',{c:8,n:2,org:3},{n:7,c:-12,disc:13,cadre:-6}]];
function ending(title,text){if(S.over)return;S.over=1;logHist('结局：'+title);persist();showCard('结 局',title,text,[{label:'重新开始仕途（选难度）',fn:chooseDifficulty},{label:'干部履历回顾',fn:careerReview},{label:'留下来看看这座城市',fn:function(){}}]);}
function checkFate(){if(S.over)return;if(S.disc>=100||S.c<=0){ending('落马','纪委监委立案审查调查。通报写道：理想信念丧失，纪法底线失守。');return;}if(S.age>=60)ending(S.duty>=7?'封疆大吏，荣退':'平稳退休','到龄退休。欢送会上老同事说起这些年的事，你端着茶杯笑了笑——这一程，无愧于心。');}
var STATUI=[['m','政绩','#ffd98a,#e8483f'],['p','群众满意','#7fe0a8,#1e9e6a'],['c','清廉','#a8d8ff,#2e7fd9'],['boss','上级满意','#d3b8ff,#7b4fd0'],['disc','纪委关注','#ffb3c2,#c81e1e'],['s','财政(万)','#ffe9a8,#e0a51e'],['h','健康','#ffc4a3,#e86a3f'],['n','人脉','#b8e6ff,#3f7fd0']];
function hud(){var d=DUTY[S.duty];document.getElementById('rankBadge').textContent='职务 '+d[0]+'（'+d[1]+'）· 职级 '+GRADE[S.grade]+' · '+D().name+'难度';
 document.getElementById('statRows').innerHTML=STATUI.map(function(u){var v=S[u[0]],w=u[0]==='m'?Math.min(100,v/Math.max(1,need())*100):u[0]==='s'?Math.max(0,Math.min(100,v/12)):v;return '<div class="stat"><span>'+u[1]+'</span><div class="track"><div class="fill" style="width:'+w+'%;background:linear-gradient(90deg,'+u[2]+')"></div></div><b>'+v+'</b></div>';}).join('');
 document.getElementById('era').textContent=S.year+' 年 · '+PHASES[S.q];
 var act=S.projects.filter(function(p){return !p.done&&!p.failed;}).length;
 document.getElementById('goal').innerHTML='年龄 '+S.age+' · 机构 '+d[3]+' · 优秀 '+S.excellent+' 次 · 成就 '+S.ach.length+'<br>在建项目 '+act+' 个 · 待兑现伏笔 '+S.pending.length+' 条 · 舆情热度 '+Math.round(S.opinion.heat)+(S.deficit?'<br>财政赤字 '+S.deficit+' 万，人大与审计盯着':'')+'<br>'+(S.duty<9?'职务→'+DUTY[S.duty+1][0]+' 政绩需 '+need()+'（现 '+S.m+'）':'职务已至省部级正职')+'<br>'+(S.grade<11?'职级→'+GRADE[S.grade+1]+' 任职需满 '+GRADE_YEARS[S.grade]+' 年':'职级已至一级巡视员');
 checkAch();if(window.__cityRefresh)window.__cityRefresh();}
function showCard(tag,title,text,choices,bodyHtml){document.getElementById('cardTag').textContent=tag;document.getElementById('cardTitle').textContent=title;document.getElementById('cardText').textContent=text||'';document.getElementById('cardBody').innerHTML=bodyHtml||'';var box=document.getElementById('choices');box.innerHTML='';choices.forEach(function(ch){var b=document.createElement('button');b.className='choice';b.textContent=ch.label;b.onclick=function(){document.getElementById('modal').classList.remove('show');ch.fn();};box.appendChild(b);});document.getElementById('modal').classList.add('show');}
function modalOpen(){return document.getElementById('modal').classList.contains('show');}
var lastEvent=-1;
function govEvent(){var i;do{i=Math.floor(Math.random()*EVENTS.length);}while(i===lastEvent);lastEvent=i;var ev=EVENTS[i];
 showCard('政 务 · '+PHASES[S.q],ev[0],ev[1],ev[2].map(function(c){return{label:c[0]+'（'+effText(c[1])+'）',fn:function(){var e=Object.assign({},c[1]);delete e.s2;apply(e);logHist(ev[0]+'：'+c[0]);if(c[3]){delayEff(c[3].q,c[3].t,c[3].e,c[3].n);setTimeout(function(){toast('伏笔埋下：后果将在 '+Math.ceil(c[3].q/4)+' 年左右兑现');},1000);}else setTimeout(function(){toast(c[2]);},950);}};}));}
function chooseDifficulty(){showCard('开 局','选择难度','难度影响纪委严厉程度、财政松紧、竞争者速度与舆情扩散。地狱模式：一步错，步步错。',Object.keys(DIFF).map(function(k){return{label:DIFF[k].name+'模式（纪委×'+DIFF[k].disc+' 财政×'+DIFF[k].fiscal+' 竞争者×'+DIFF[k].rival+'）',fn:function(){S=fresh(k);hud();persist();logHist('以'+DIFF[k].name+'难度开启仕途');toast('新人报到，科员 · 一级科员 · '+DIFF[k].name+'模式');setTimeout(budgetCard,700);}};}));}
function careerReview(){var achNames={m100:'初露锋芒',clean:'清风两袖',county:'主政一方',city:'封疆在望',proj:'重点项目竣工',rich:'财政充盈',people:'民心所向',exc:'三连优秀'};
 var html='<div class="panelh">干部履历</div>职务 '+DUTY[S.duty][0]+'（'+DUTY[S.duty][1]+'）· 职级 '+GRADE[S.grade]+' · 年龄 '+S.age+' · 考核优秀 '+S.excellent+' 次<br>'+(S.history.length?S.history.join('<br>'):'暂无记录')+'<div class="panelh">成就系统（'+S.ach.length+'/8）</div>'+Object.keys(achNames).map(function(k){return (S.ach.indexOf(k)>=0?'★ ':'☆ ')+achNames[k];}).join('　');
 showCard('履 历','干部履历回顾','',[{label:'返回',fn:function(){}}],html);}
var PROJ_DEFS=[{id:'metro',name:'地铁一号线',budget:720,quarters:8,risk:26,desc:'缓解拥堵、拉动沿线地价，工期长、资金链最脆弱。',doneEff:{m:34,p:16,biz:12},key:'metro'},{id:'park',name:'产业园扩区',budget:520,quarters:6,risk:20,desc:'招商载体，税收回报高，环保与征地风险并存。',doneEff:{m:28,s:220,biz:14},key:'parkUp'},{id:'school',name:'名校分校',budget:340,quarters:5,risk:12,desc:'学位与学区房双升，家长满意度立竿见影。',doneEff:{m:24,p:15,cppcc:8},key:'school'},{id:'hospital',name:'三甲医院新院区',budget:430,quarters:6,risk:16,desc:'看病难缓解，设备采购是廉政高风险环节。',doneEff:{m:26,p:15,h:6,cppcc:7},key:'hospital'},{id:'renew',name:'棚户区改造',budget:600,quarters:7,risk:30,desc:'群众盼望多年，补偿谈判与信访风险最高。',doneEff:{m:30,p:18,pet:-16},key:'renew'}];
function projectCard(){var html=S.projects.length?S.projects.map(function(p){var st=p.done?'已竣工':p.failed?'已烂尾':p.stall>0?'停工 '+p.stall+' 季（资金链断裂）':'推进中';return '<div class="proj"><b>'+p.name+'</b> · '+st+'<br>进度 '+Math.round(p.prog)+'% · 总预算 '+p.budget+' 万 · 每季拨付 '+p.perQ+' 万 · 风险 '+p.risk+'<div class="systrack"><div class="sysfill" style="width:'+Math.min(100,p.prog)+'%;background:'+(p.failed?'#999':p.stall?'#e8483f':'#1e9e6a')+'"></div></div></div>';}).join(''):'<p>暂无在建项目。多个项目同时推进会挤占财政，资金链断裂将停工烂尾、追责问责。</p>';
 var choices=PROJ_DEFS.filter(function(d){return !S.projects.some(function(p){return p.id===d.id&&!p.failed;});}).map(function(d){return{label:'立项：'+d.name+'（预算 '+d.budget+' 万 / '+d.quarters+' 季 / 风险 '+d.risk+'）'+d.desc,fn:function(){if(S.s<d.budget/d.quarters){toast('财政连首期拨付都不够，人大不会批');return;}S.projects.push({id:d.id,name:d.name,budget:d.budget,perQ:Math.round(d.budget/d.quarters),prog:0,risk:d.risk,stall:0,done:0,failed:0,key:d.key,doneEff:d.doneEff});logHist('重点项目立项：'+d.name);apply({m:4,party:3},true);toast(d.name+' 立项，每季自动拨付推进');projectCard();}};});
 S.projects.filter(function(p){return !p.done&&!p.failed;}).forEach(function(p){choices.push({label:'追加拨付「'+p.name+'」100 万抢工期（进度+12% 风险-4）',fn:function(){if(S.s<100){toast('财政不足 100 万');return;}S.s-=100;p.prog=Math.min(100,p.prog+12);p.risk=Math.max(0,p.risk-4);p.stall=0;hud();persist();toast(p.name+' 抢工期中');projectCard();}});});
 choices.push({label:'返回',fn:function(){}});
 showCard('重点项目','项目管理系统','同时推进多个项目：每季自动扣拨付款推进进度；财政不足则停工，连续停工 2 季烂尾并追责。风险事件会随机造成超支与延期。',choices,html);}
function tickProjects(){S.projects.forEach(function(p){if(p.done||p.failed)return;
 if(S.s>=p.perQ){S.s-=p.perQ;p.stall=0;var gain=100/(p.budget/p.perQ)+(Math.random()*6-2);var hr=S.posts['住建局长'];if(hr)gain*=0.75+hr.ab/160;p.prog+=gain;
  if(Math.random()<p.risk/260){var over=Math.round(p.perQ*.45);S.s-=over;p.prog-=4;toast('项目风险：'+p.name+' 遭遇地质/征地问题，超支 '+over+' 万');logHist(p.name+' 超支 '+over+' 万');}
 }else{p.stall++;toast('资金链断裂：'+p.name+' 本季无钱拨付，停工！');apply({media:5,pet:5,p:-3},true);
  if(p.stall>=2){p.failed=1;logHist(p.name+' 烂尾');apply({m:-20,p:-13,media:14,disc:9,boss:-10},true);setTimeout(function(){toast('烂尾追责：'+p.name+' 停工烂尾，上级约谈');},600);}}
 if(p.prog>=100&&!p.done){p.done=1;p.prog=100;logHist(p.name+' 竣工');if(p.key==='metro')S.metro=1;if(p.key==='school')S.school=1;if(p.key==='hospital')S.hospital=1;if(p.key==='parkUp')S.park++;apply(p.doneEff,true);celebrate();setTimeout(function(){toast('竣工通车/投用：'+p.name+'，群众点赞');},500);}});}
var BUD_CATS=['民生','基建','教育','医疗','维稳','招商'];
function revenue(){return Math.round((150+S.park*55+S.shop*38+S.duty*70)*D().fiscal);}
function budgetCard(){var rev=revenue();var html='<p>本年可分配财政收入约 <b>'+rev+' 万</b>（税收+转移支付）。拖动滑杆分配百分比，合计超过 100% 即赤字预算：人大质询、审计关注、债务累积；某项过低则对应系统恶化。</p>'+BUD_CATS.map(function(c,i){return '<div class="budrow"><span>'+c+'</span><input type="range" min="0" max="45" value="'+S.alloc[i]+'" id="bud'+i+'" oninput="this.nextElementSibling.textContent=this.value+\'%\'"><b id="budv'+i+'">'+S.alloc[i]+'%</b></div>';}).join('')+'<p>参考：民生保满意、基建保项目、教育/医疗保长远、维稳压信访舆情、招商保税源。没有全都要，只有取舍。</p>';
 showCard('财政预算',S.year+' 年度预算分配','',[{label:'提交人大审议并执行',fn:function(){var a=BUD_CATS.map(function(c,i){return parseInt(document.getElementById('bud'+i).value,10)||0;});var sum=a.reduce(function(x,y){return x+y;},0);S.alloc=a;S.budgetYear=S.year;
  var eff={p:(a[0]-18)*.55,pet:-(a[4]-10)*.8,media:-(a[4]-10)*.5,biz:(a[5]-10)*.6,m:(a[1]-20)*.35+(a[2]-14)*.3+(a[3]-12)*.3,cppcc:(a[2]+a[3]-26)*.35,gov:(a[1]-18)*.3};
  if(sum>100){var over=Math.round(rev*(sum-100)/100);S.deficit+=over;S.s-=over;eff.npc=-11;eff.disc=8;logHist('赤字预算超支 '+over+' 万');setTimeout(function(){toast('赤字预算：超支 '+over+' 万，人大质询、审计进驻');},700);}
  else{S.s+=Math.round(rev*(100-sum)/100*.55);eff.npc=7;if(S.deficit>0){var pay=Math.min(S.deficit,Math.round(rev*.12));S.deficit-=pay;S.s-=pay;}}
  if(a[0]<10)eff.p-=9;if(a[4]<6){eff.pet=13;eff.media=9;}if(a[5]<6)eff.biz-=9;if(a[2]<8)eff.cppcc-=7;
  logHist('预算分配 民生'+a[0]+'/基建'+a[1]+'/教育'+a[2]+'/医疗'+a[3]+'/维稳'+a[4]+'/招商'+a[5]);apply(eff);}},{label:'按上年比例执行',fn:function(){S.budgetYear=S.year;apply({npc:3,m:3});}}],html);}
var POSTS=['财政局长','住建局长','教育局长','乡镇党委书记'];
var CANDS=[{name:'王强',ab:88,integ:42,faction:'经济派',note:'搞钱一把好手，与企业走得近'},{name:'李洁',ab:72,integ:93,faction:'清流派',note:'铁面无私，推进速度偏慢'},{name:'赵鹏',ab:80,integ:68,faction:'本地派',note:'人脉广，群众基础好'},{name:'刘敏',ab:84,integ:81,faction:'学院派',note:'专业扎实，不太会来事'},{name:'孙磊',ab:63,integ:55,faction:'关系户',note:'老领导的亲戚，能力平平'},{name:'周婷',ab:90,integ:77,faction:'实干派',note:'雷厉风行，得罪人不少'},{name:'吴刚',ab:70,integ:88,faction:'稳重派',note:'程序意识强，守成有余'},{name:'郑爽',ab:78,integ:35,faction:'投机派',note:'口才极佳，账目总有猫腻'}];
function hrCard(){var html='<div class="panelh">现任班子下属</div>'+POSTS.map(function(p){var o=S.posts[p];return p+'：'+(o?'<b>'+o.name+'</b> 能力 '+o.ab+' 清廉 '+o.integ+' '+o.faction:'<b>空缺</b>');}).join('<br>')+'<p>用人不当：清廉低的下属可能出事牵连你；派系失衡会激化班子矛盾。财政局长影响收入、住建局长影响项目进度。</p>';
 var choices=POSTS.map(function(p){return{label:'任免：'+p,fn:function(){appointCard(p);}};});choices.push({label:'返回',fn:function(){}});
 showCard('人事任免','干部任免','',choices,html);}
function appointCard(post){var pool=CANDS.slice().sort(function(){return Math.random()-.5;}).slice(0,3);
 showCard('人事任免','任命'+post,'组织部呈报三名候选人（能力 / 清廉 / 派系）。任命将影响对应系统与常委会关系。',pool.map(function(c){return{label:c.name+'（能力 '+c.ab+' 清廉 '+c.integ+' '+c.faction+'）'+c.note,fn:function(){S.posts[post]=c;logHist('任命'+post+'：'+c.name);
  var eff={cadre:c.ab>78?5:-3,org:c.integ>75?5:-2};if(c.faction==='关系户'||c.faction==='投机派'){eff.disc=6;eff.c=-3;}if(c.ab>=85)eff.m=6;apply(eff);
  S.committee.forEach(function(m){if(m.role.indexOf('组织')>=0)m.rel+=c.integ>70?4:-4;});
  if(c.integ<45)delayEff(3,c.name+' 出事牵连',{disc:14,c:-7,media:10,org:-7},'你提拔的'+post+c.name+'被查，组织追问：用人失察。');
  setTimeout(hrCard,650);}};}).concat([{label:'暂缓任命',fn:hrCard}]));}
function tickPosts(){var f=S.posts['财政局长'];if(f)S.s+=Math.round((f.ab-65)*.55);POSTS.forEach(function(p){var o=S.posts[p];if(o&&o.integ<50&&Math.random()<.1){apply({disc:7,media:6,c:-3},true);toast('下属出事苗头：'+p+o.name+'被举报，纪委在核查');}});}
var TOPICS=[{name:'重大项目上马',desc:'投资 600 万上马新项目，政绩与债务并存。',pass:{m:20,s:-160,biz:8},fail:{m:-4,boss:-4}},{name:'干部人事方案',desc:'一批干部调整方案，涉及多方利益。',pass:{cadre:9,org:7,m:8},fail:{cadre:-6,party:-4}},{name:'严查作风问题',desc:'开展作风整顿，查处吃拿卡要。',pass:{c:11,disc:-9,p:8,cadre:-5},fail:{disc:6,c:-4}},{name:'民生实事清单',desc:'十件民生实事，财政承压但民心可期。',pass:{p:15,m:13,s:-110,cppcc:7},fail:{p:-6,pet:6}}];
var curTopic=null;
function committeeCard(topic){curTopic=topic||TOPICS[Math.floor(Math.random()*TOPICS.length)];
 var votes=S.committee.filter(function(m){return m.stance>0||(m.stance===0&&m.rel>=58);}).length;
 var html='<p>议题：<b>'+curTopic.name+'</b> — '+curTopic.desc+'</p><p>当前预计赞成票 <b>'+votes+' / 7</b>（需 4 票通过）。立场随关系变化：会前沟通可争取中间派，但要耗人脉与健康。</p>'+S.committee.map(function(m){var v=m.stance>0?'赞成':m.stance<0?'反对':(m.rel>=58?'倾向赞成':'摇摆');return '<div class="sysrow"><span>'+m.name+'</span><span>'+m.role+' · 关系 '+Math.round(m.rel)+'</span><b>'+v+'</b></div>';}).join('');
 var choices=S.committee.filter(function(m){return !(m.stance>0||(m.stance===0&&m.rel>=58));}).map(function(m){return{label:'会前沟通 '+m.name+'（'+m.role+'，人脉-3 健康-2，关系+9）',fn:function(){if(S.n<3){toast('人脉不足');return;}apply({n:-3,h:-2},true);m.rel=Math.min(100,m.rel+9);if(m.rel>=66&&m.stance<0)m.stance=0;persist();committeeCard(curTopic);}};});
 choices.push({label:'提请常委会表决（现 '+votes+' 票）',fn:function(){var v=S.committee.filter(function(m){return m.stance>0||(m.stance===0&&m.rel>=58);}).length;var pass=v>=4;logHist('常委会「'+curTopic.name+'」'+(pass?'通过':'未通过')+'（'+v+'/7）');
  S.committee.forEach(function(m){m.stance=Math.random()<.35?0:m.stance;m.rel=Math.max(20,Math.min(96,m.rel+(pass?2:-3)+(Math.random()*6-3)));});
  apply(pass?curTopic.pass:curTopic.fail);setTimeout(function(){toast(pass?'常委会通过：'+curTopic.name+'（'+v+'/7）':'议题被否：'+curTopic.name+'（'+v+'/7），一把手权威受损');},800);}});
 choices.push({label:'撤回议题，另行酝酿',fn:function(){apply({party:-2},true);}});
 showCard('常委会','班子博弈 · 集体决策','',choices,html);}
function opinionCard(){var o=S.opinion;var html='<p>话题：<b>'+o.topic+'</b> · 当前热度 <b>'+Math.round(o.heat)+'</b></p><div class="curve">'+o.curve.slice(-14).map(function(v){return '<i style="height:'+Math.max(4,v)+'%" title="'+Math.round(v)+'"></i>';}).join('')+'</div><p>热度按扩散曲线演化：早期回应可截断扩散，拖延则指数发酵、官媒下场后被动。回应质量取决于宣传部长与你的清廉口碑。</p>';
 showCard('舆情研判','舆情传播模拟','',[
 {label:'第一时间公开回应、公布处置（热度大降，群众+）',fn:function(){o.heat*=0.38;o.responded=1;o.curve.push(o.heat);apply({p:9,media:-12,m:8,gov:4});logHist('舆情及时回应：'+o.topic);}},
 {label:'等调查清楚再回应（热度继续扩散一季）',fn:function(){o.responded=0;apply({media:6,p:-3});toast('舆情继续扩散，下季热度将冲高');}},
 {label:'冷处理，删帖控评（短期压制，长期反噬）',fn:function(){o.heat*=0.7;o.responded=0;apply({media:4,p:-8,c:-4});delayEff(2,'删帖反噬',{media:16,p:-10,party:-5},'被删的帖子截图在换届前重新流传。');}},
 {label:'返回',fn:function(){}}],html);}
function tickOpinion(){var o=S.opinion;var growth=o.responded?0.72:1+0.55*D().heat*(1-o.heat/130);o.heat=Math.max(3,Math.min(100,o.heat*growth+(o.responded?0:4)));o.curve.push(Math.round(o.heat));o.curve=o.curve.slice(-20);S.media=Math.round((S.media+o.heat)/2);
 if(o.heat>72&&!o.responded){apply({p:-8,party:-6,boss:-6,pet:8},true);toast('舆情失控：官媒评论员文章点名，宣传部连夜开会');o.topic=['窗口作风','项目烂尾','干部作风','民生诉求'][Math.floor(Math.random()*4)];}
 if(Math.random()<.3){o.topic=['老旧小区改造','学位分配','交通拥堵','食品安全','干部公示'][Math.floor(Math.random()*5)];o.heat=Math.min(100,o.heat+14+Math.random()*16);o.responded=0;setTimeout(function(){toast('新舆情发酵：「'+o.topic+'」热度升至 '+Math.round(o.heat)+'，去舆情研判处置');},900);}}
function sysBar(k){var v=S[k],col=BAD[k]?(v>65?'#e8483f':v>40?'#f2a03d':'#1e9e6a'):(v>65?'#1e9e6a':v>40?'#f2a03d':'#e8483f');return '<div class="sysrow"><span>'+NAMES[k]+'</span><div class="systrack"><div class="sysfill" style="width:'+v+'%;background:'+col+'"></div></div><b>'+v+'</b></div>';}
function sysPanel(){var board=S.rivals.map(function(r){return{name:r.name,duty:r.duty,grade:r.grade,m:r.m};}).concat([{name:'你',duty:S.duty,grade:S.grade,m:S.m,you:1}]).sort(function(a,b){return b.duty-a.duty||b.grade-a.grade||b.m-a.m;});
 var html='<div class="panelh">职务职级档案</div>职务 <b>'+DUTY[S.duty][0]+'</b>（任职 '+(S.tenureDQ/4).toFixed(1)+' 年）· 职级 <b>'+GRADE[S.grade]+'</b>（任职 '+(S.tenureGQ/4).toFixed(1)+' 年）· '+D().name+'难度'
 +'<div class="panelh">四套班子</div>'+['party','gov','npc','cppcc'].map(sysBar).join('')+'<div class="panelh">监督与组织</div>'+['disc','org','boss','cadre'].map(sysBar).join('')+'<div class="panelh">社会面</div>'+['p','biz','media','pet'].map(sysBar).join('')
 +'<div class="panelh">财政</div>余额 '+S.s+' 万 · 年收入约 '+revenue()+' 万 · 赤字债务 '+S.deficit+' 万 · 预算分配 '+BUD_CATS.map(function(c,i){return c+S.alloc[i]+'%';}).join(' ')
 +'<div class="panelh">同级竞争者</div>'+board.map(function(r,i){return (i+1)+'. '+(r.you?'<b>你</b>':r.name)+' 职务 '+DUTY[r.duty][0]+' 职级 '+GRADE[r.grade]+' 政绩 '+r.m;}).join('<br>')
 +'<div class="panelh">待兑现伏笔</div>'+(S.pending.length?S.pending.map(function(p){return '· '+p.title+'（约 '+(p.due-aq())+' 季后兑现）';}).join('<br>'):'无')
 +'<div class="panelh">下属</div>'+POSTS.map(function(p){var o=S.posts[p];return p+'：'+(o?o.name+' 能力'+o.ab+' 清廉'+o.integ:'空缺');}).join('；');
 showCard('关系图谱','互相相应 · 互相牵制','',[{label:'向主要领导汇报（上级+7 组织+3 健康-3）',fn:function(){apply({boss:7,org:3,h:-3});}},{label:'民主测评（组织+5 士气+4 群众+3）',fn:function(){apply({org:5,cadre:4,p:3});}},{label:'干部履历与成就回顾',fn:careerReview},{label:'辞职下海（结局）',fn:function(){ending('辞职下海','你递交了辞呈。多年后企业上市敲钟，你站在台上，想起当年那间办公室。');}},{label:'返回',fn:function(){}}],html);}
function quizDuty(){var q=QUIZ[Math.floor(Math.random()*QUIZ.length)];showCard('组织考察','任前考察谈话',q[0],q[1].map(function(opt,i){return{label:'ABC'[i]+'. '+opt,fn:function(){if(i===q[2])promoteDuty();else{apply({org:-5,h:-3});setTimeout(function(){toast('考察未过，正确答案「'+q[1][q[2]]+'」，暂缓任用');},900);}}};}));}
function promoteDuty(){S.duty++;S.tenureDQ=0;logHist('职务晋升：'+DUTY[S.duty][0]);clamp();hud();persist();celebrate();var d=DUTY[S.duty];
 var doc='<div class="reddoc"><div class="rh">任 命 书</div>经民主推荐、组织考察、讨论决定并任前公示无异议，<br>兹任命你为 <b>'+d[1]+'</b>（'+d[0]+'），主政'+d[2]+'。<br>机构规格：'+d[3]+'。望恪尽职守，清正廉洁。<br><span class="seal">组织部印</span></div>';
 showCard('红头文件','职务任命','',[{label:'接受任命，赴任履职',fn:function(){toast('荣升 '+d[0]+' · '+d[1]);if(S.duty>=9)setTimeout(function(){ending('封疆大吏','从科员到省部级正职，一路如履薄冰又问心无愧。国家级，只存在于传说。');},1500);}}],doc);}
function dutyRoute(){if(S.duty>=9){toast('已至省部级正职');return;}var miss=[];
 if(S.tenureDQ<DUTY_YEARS[S.duty]*4)miss.push('任职年限差 '+((DUTY_YEARS[S.duty]*4-S.tenureDQ)/4).toFixed(1)+' 年');
 if(S.m<need())miss.push('政绩差 '+(need()-S.m));if(S.org<60)miss.push('组织评价需≥60（现'+S.org+'）');if(S.boss<55)miss.push('上级满意需≥55');
 if(S.disc>=70)miss.push('纪委关注过高');if(S.p<45)miss.push('群众满意需≥45');if(S.c<35)miss.push('清廉需≥35');
 var line=AGE_LINE[S.duty+1];if(line&&S.age>line)miss.push('年龄过红线（'+line+'岁），建议职级线');
 var rivalAhead=S.rivals.some(function(r){return r.duty>S.duty;});if(rivalAhead&&Math.random()<.3*D().rival)miss.push('竞争者抢先占据岗位职数，本季暂缓');
 if(miss.length){toast('提任条件未满足：'+miss.join('；'));return;}
 showCard('职务晋升','提任'+DUTY[S.duty+1][0],'程序：民主推荐 → 组织考察 → 讨论决定 → 任前公示。',[{label:'进入民主推荐与组织考察',fn:quizDuty},{label:'再沉淀沉淀',fn:function(){}}]);}
function gradeRoute(){if(S.grade>=11){toast('职级已至一级巡视员');return;}var miss=[];
 if(S.tenureGQ<GRADE_YEARS[S.grade]*4)miss.push('任职年限差 '+((GRADE_YEARS[S.grade]*4-S.tenureGQ)/4).toFixed(1)+' 年');
 if(S.lastGrade==='不称职'||S.lastGrade==='基本称职')miss.push('考核需称职以上');if(S.disc>=75)miss.push('纪委关注过高');
 if(miss.length){toast('职级晋升未满足：'+miss.join('；'));return;}
 var ahead=S.rivals.filter(function(r){return r.grade>S.grade||(r.grade===S.grade&&r.m>S.m);}).length;
 var prob=.6+S.org/260-ahead*.09*D().rival+(S.excellent>0?.08:0);
 if(Math.random()>prob){toast('本年度'+GRADE[S.grade+1]+'职数已满（比例'+GRADE_QUOTA[S.grade+1]+'），明年再报');return;}
 S.grade++;S.tenureGQ=0;logHist('职级晋升：'+GRADE[S.grade]);var raise=18+S.grade*7;apply({s:raise,h:3,cadre:2},true);burst3D(0,40,-36);
 showCard('职级晋升','待遇提升通知','晋升为'+GRADE[S.grade]+'，职级工资提升（财政补贴 +'+raise+' 万），不增加领导职数、无新增实权。',[{label:'接受晋升',fn:function(){toast('职级晋升：'+GRADE[S.grade]);}}]);}
function tryPromote(){if(S.over){toast('仕途已落幕');return;}
 showCard('双轨并行','选择晋升路线','职务线拼搏升官、有权有责；职级线按年限+考核+职数晋升、待遇涨无实权。',[{label:'职务晋升 → '+(S.duty<9?DUTY[S.duty+1][0]:'已封顶'),fn:dutyRoute},{label:'职级晋升 → '+(S.grade<11?GRADE[S.grade+1]:'已封顶'),fn:gradeRoute},{label:'返回',fn:function(){}}],'<div class="panelh">当前双轨</div>职务 <b>'+DUTY[S.duty][0]+'</b> 任职 '+(S.tenureDQ/4).toFixed(1)+' 年 · 职级 <b>'+GRADE[S.grade]+'</b> 任职 '+(S.tenureGQ/4).toFixed(1)+' 年 · 年龄 '+S.age);}
function burstEvent(){var ev=BURST[Math.floor(Math.random()*BURST.length)];showFx(ev[3]);
 showCard('突发 · '+ev[0],ev[1],ev[2]+'（处置窗口有限，拖延将升级并推高舆情热度）',[
 {label:'果断处置，靠前指挥（'+effText(ev[4])+'）',fn:function(){apply(ev[4]);S.opinion.heat*=0.5;S.opinion.responded=1;logHist('突发处置：'+ev[1]);setTimeout(function(){toast('处置得当，社会面稳定');},900);}},
 {label:'常规处理，按流程走（政绩+5 群众+3）',fn:function(){apply({m:5,p:3,media:4});S.opinion.heat=Math.min(100,S.opinion.heat+16);S.opinion.responded=0;}},
 {label:'拖延观望（'+effText(ev[5])+'）',fn:function(){apply(ev[5]);S.opinion.heat=Math.min(100,S.opinion.heat+30);S.opinion.responded=0;S.opinion.topic=ev[1];delayEff(2,ev[1]+'问责',{org:-9,boss:-8,disc:8},'拖延处置被上级督查问责。');}}]);}
function annual(){var score=S.m*.28+S.p*.22+S.org*.2+S.boss*.18-S.disc*.28-S.pet*.15+8-(S.deficit>150?10:0);
 var grade=score>68?'优秀':score>50?'称职':score>34?'基本称职':'不称职';S.lastGrade=grade;
 if(grade==='优秀'){S.excellent++;apply({org:6,boss:5},true);}else if(grade==='称职')apply({org:2},true);else if(grade==='基本称职')apply({org:-6,boss:-4},true);else apply({org:-13,boss:-9,party:-6},true);
 var rev=revenue(),spend=Math.round(rev*S.alloc.reduce(function(a,b){return a+b;},0)/100)+S.pet+30;var net=rev-spend;S.s+=net;
 if(S.s<0){S.deficit+=-S.s;S.s=0;apply({npc:-10,disc:7,media:6},true);}
 S.rivals.forEach(function(r){r.m+=Math.round((14+Math.random()*28)*D().rival);if(r.grade<11&&Math.random()<.4*D().rival)r.grade++;if(r.duty<9&&r.m>=(r.duty+1)*46&&Math.random()<.45*D().rival)r.duty++;});
 if(S.c<45||S.corrupt>55)apply({disc:11},true);
 if(S.disc>=78&&!S.over)toast('纪委监委已开展谈话提醒！');
 S.age++;logHist('年度考核：'+grade);clamp();hud();persist();
 toast(S.year+' 年度考核：'+grade+' · 财政净额 '+(net>=0?'+':'')+net+' 万 · 竞争者也在进步');checkFate();}
function quarterTick(){S.q++;S.tenureDQ++;S.tenureGQ++;
 tickProjects();tickPosts();tickOpinion();
 var due=S.pending.filter(function(p){return p.due<=aq();});S.pending=S.pending.filter(function(p){return p.due>aq();});
 due.forEach(function(p,i){setTimeout(function(){if(S.over)return;apply(p.eff,true);logHist('伏笔兑现：'+p.title);showCard('伏笔回收',p.title,p.note,[{label:'接受后果，整改落实',fn:function(){toast(effText(p.eff));}}]);},900+i*600);});
 if(S.q>3){S.q=0;annual();S.year++;if(!modalOpen()&&S.budgetYear<S.year)setTimeout(budgetCard,1600);}
 else toast('进入'+PHASES[S.q]+(S.q===0&&S.budgetYear<S.year?'，记得分配本年预算':''));
 hud();persist();}
document.getElementById('btnGov').onclick=govEvent;
document.getElementById('btnProj').onclick=projectCard;
document.getElementById('btnBud').onclick=budgetCard;
document.getElementById('btnHR').onclick=hrCard;
document.getElementById('btnCom').onclick=function(){committeeCard();};
document.getElementById('btnOp').onclick=opinionCard;
document.getElementById('btnSys').onclick=sysPanel;
document.getElementById('btnUp').onclick=tryPromote;
document.getElementById('reset').onclick=function(){showCard('档案','重置仕途','清空档案重新开始？',[{label:'确定重置并选难度',fn:chooseDifficulty},{label:'干部履历回顾',fn:careerReview},{label:'继续奋斗',fn:function(){}}]);};
var hourOffset=0;
function bjHour(){try{return (parseInt(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hour12:false}).format(new Date()),10)+hourOffset)%24;}catch(e){return (new Date().getHours()+hourOffset)%24;}}
document.getElementById('dayNight').onclick=function(){hourOffset=(hourOffset+6)%24;toast('观景时间切换：约 '+bjHour()+' 时（昼夜光影/夜灯/霓虹随之变化）');};
function tickClock(){var now=new Date();document.getElementById('clock').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now);document.getElementById('date').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'}).format(now)+' · 北京时间';}
tickClock();setInterval(tickClock,1000);hud();
if(!hadSave)setTimeout(chooseDifficulty,1100);else setTimeout(function(){toast('欢迎回来：'+DUTY[S.duty][0]+' · '+GRADE[S.grade]+'，项目与伏笔都在等你');},1100);
var lastQ=Date.now(),lastBurst=Date.now();
setInterval(function(){var now=Date.now();if(modalOpen()){lastQ=now;return;}
 if(now-lastQ>24000){lastQ=now;quarterTick();}
 if(now-lastBurst>55000){lastBurst=now;burstEvent();}},1000);
var burst3D=function(){},celebrate=function(){},showFx=function(){};
function loadThree(cb){var urls=['https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.min.js','https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js','https://unpkg.com/three@0.149.0/build/three.min.js'];var i=0;function next(){if(window.THREE){cb(true);return;}if(i>=urls.length){cb(false);return;}var sc=document.createElement('script');sc.src=urls[i++];sc.onload=next;sc.onerror=next;document.head.appendChild(sc);}next();}
loadThree(function(ok){if(!ok){document.getElementById('fallback').style.display='flex';return;}try{initCity();}catch(e){document.getElementById('fallback').style.display='flex';}});
function initCity(){
var canvas=document.getElementById('scene');
var renderer=new THREE.WebGLRenderer({canvas:canvas,antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
if(THREE.ACESFilmicToneMapping!==undefined){renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;}
if(renderer.outputEncoding!==undefined&&THREE.sRGBEncoding!==undefined)renderer.outputEncoding=THREE.sRGBEncoding;
if(renderer.outputColorSpace!==undefined&&THREE.SRGBColorSpace!==undefined)renderer.outputColorSpace=THREE.SRGBColorSpace;
var scene=new THREE.Scene();scene.fog=new THREE.Fog(0xa8c6e8,190,470);
var camera=new THREE.PerspectiveCamera(50,innerWidth/innerHeight,.1,1000);
var hemi=new THREE.HemisphereLight(0xcfe6ff,0x5a6b52,.95);scene.add(hemi);
var sun=new THREE.DirectionalLight(0xfff2d8,1.6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-135;sun.shadow.camera.right=135;sun.shadow.camera.top=135;sun.shadow.camera.bottom=-135;sun.shadow.camera.far=480;sun.shadow.bias=-.00035;scene.add(sun);scene.add(sun.target);
var amb=new THREE.AmbientLight(0xffffff,.22);scene.add(amb);
var moon=new THREE.DirectionalLight(0x8fb8ff,0);moon.position.set(-80,120,-60);scene.add(moon);
function cnv(w,h){var c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function glassTex(base,win,litRatio){var c=cnv(256,512),g=c.getContext('2d');var gr=g.createLinearGradient(0,0,256,512);gr.addColorStop(0,base);gr.addColorStop(.5,win);gr.addColorStop(1,base);g.fillStyle=gr;g.fillRect(0,0,256,512);
 for(var y=8;y<500;y+=22)for(var x=8;x<244;x+=22){var lit=Math.random()<litRatio;g.fillStyle=lit?'#ffd98a':'rgba(190,225,250,'+(0.35+Math.random()*.5)+')';g.fillRect(x,y,16,15);g.fillStyle='rgba(255,255,255,.35)';g.fillRect(x,y,16,3);}
 g.strokeStyle='rgba(20,35,55,.55)';g.lineWidth=2;for(var x2=0;x2<=256;x2+=22){g.beginPath();g.moveTo(x2,0);g.lineTo(x2,512);g.stroke();}for(var y2=0;y2<=512;y2+=22){g.beginPath();g.moveTo(0,y2);g.lineTo(256,y2);g.stroke();}
 g.fillStyle='rgba(255,255,255,.13)';g.beginPath();g.moveTo(30,512);g.lineTo(150,0);g.lineTo(210,0);g.lineTo(90,512);g.fill();
 var t=new THREE.CanvasTexture(c);return t;}
function homeTex(base){var c=cnv(256,512),g=c.getContext('2d');g.fillStyle=base;g.fillRect(0,0,256,512);
 for(var y=10;y<492;y+=34)for(var x=12;x<232;x+=40){g.fillStyle=Math.random()<.42?'#ffd98a':'#7fa8c8';g.fillRect(x,y,24,20);g.strokeStyle='rgba(90,70,50,.7)';g.strokeRect(x,y,24,20);
  g.fillStyle='rgba(120,110,100,.9)';g.fillRect(x-4,y+22,32,5);for(var b=0;b<6;b++)g.fillRect(x-3+b*6,y+14,2,9);
  if(Math.random()<.5){g.fillStyle='#d8dde2';g.fillRect(x+26,y+8,11,9);g.strokeStyle='#8a929c';g.strokeRect(x+26,y+8,11,9);}}
 return new THREE.CanvasTexture(c);}
function brickTex(){var c=cnv(256,256),g=c.getContext('2d');g.fillStyle='#9a5a48';g.fillRect(0,0,256,256);
 for(var y=0;y<256;y+=16)for(var x=-32;x<256;x+=42){g.fillStyle='rgb('+(140+Math.random()*45|0)+','+(72+Math.random()*22|0)+','+(55+Math.random()*18|0)+')';g.fillRect(x+(y%32?21:0)+2,y+2,38,12);}
 var t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;}
function roofTex(col){var c=cnv(256,256),g=c.getContext('2d');g.fillStyle=col;g.fillRect(0,0,256,256);
 for(var y=0;y<256;y+=18){g.fillStyle='rgba(0,0,0,.28)';g.fillRect(0,y+14,256,4);for(var x=0;x<256;x+=22){g.strokeStyle='rgba(0,0,0,.35)';g.beginPath();g.arc(x+11,y+16,11,Math.PI,0);g.stroke();}}
 var t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(3,2);return t;}
function plazaTex(){var c=cnv(512,512),g=c.getContext('2d');g.fillStyle='#cfc4ae';g.fillRect(0,0,512,512);
 for(var r=246;r>20;r-=34){g.strokeStyle=r%68<34?'#a8946e':'#e6dcc4';g.lineWidth=15;g.beginPath();g.arc(256,256,r,0,7);g.stroke();}
 g.strokeStyle='rgba(140,120,85,.6)';g.lineWidth=3;for(var i=0;i<24;i++){var a=i*Math.PI/12;g.beginPath();g.moveTo(256+Math.cos(a)*30,256+Math.sin(a)*30);g.lineTo(256+Math.cos(a)*250,256+Math.sin(a)*250);g.stroke();}
 g.fillStyle='#b81f1a';g.beginPath();g.arc(256,256,26,0,7);g.fill();g.fillStyle='#ffd98a';g.font='bold 30px sans-serif';g.textAlign='center';g.fillText('政',256,267);
 return new THREE.CanvasTexture(c);}
function signTex(text,bg,fg){var c=cnv(512,128),g=c.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,512,128);g.strokeStyle=fg;g.lineWidth=6;g.strokeRect(8,8,496,112);
 g.fillStyle=fg;g.font='bold '+(text.length>6?52:66)+'px "Microsoft YaHei",sans-serif';g.textAlign='center';g.textBaseline='middle';g.shadowColor=fg;g.shadowBlur=18;g.fillText(text,256,68);return new THREE.CanvasTexture(c);}
function glowTex(){var c=cnv(128,128),g=c.getContext('2d');var gr=g.createRadialGradient(64,64,2,64,64,62);gr.addColorStop(0,'rgba(255,230,160,1)');gr.addColorStop(.35,'rgba(255,200,110,.45)');gr.addColorStop(1,'rgba(255,200,110,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);return new THREE.CanvasTexture(c);}
var GLOW=glowTex(),windowMats=[],signMats=[],lampMats=[],glowSprites=[];
function facadeMat(tex,rough,metal){var m=new THREE.MeshStandardMaterial({map:tex,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:0,roughness:rough===undefined?.38:rough,metalness:metal===undefined?.28:metal});windowMats.push(m);return m;}
var glassMats=[facadeMat(glassTex('#2c4a68','#5f93bd',.4)),facadeMat(glassTex('#223c58','#4d7fa8',.34)),facadeMat(glassTex('#3d5266','#7ba7c4',.46)),facadeMat(glassTex('#2e5a52','#5f9e8f',.38)),facadeMat(glassTex('#4a3f5e','#7d6fa8',.42))];
var homeMats=[facadeMat(homeTex('#e3d3b8'),.85,.02),facadeMat(homeTex('#d8c8b0'),.85,.02),facadeMat(homeTex('#c9d4dc'),.8,.05),facadeMat(new THREE.CanvasTexture((function(){var c=cnv(256,512),g=c.getContext('2d');g.drawImage(brickTex().image,0,0,256,512);for(var y=14;y<492;y+=38)for(var x=16;x<232;x+=44){g.fillStyle=Math.random()<.4?'#ffd98a':'#86aec9';g.fillRect(x,y,26,24);}return c;})()),.9,0)];
function std(color,rough,metal){return new THREE.MeshStandardMaterial({color:color,roughness:rough===undefined?.8:rough,metalness:metal||0});}
function box(w,h,d,mat,x,y,z,parent){var ms=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);ms.position.set(x,y,z);ms.castShadow=true;ms.receiveShadow=true;(parent||scene).add(ms);return ms;}
function cyl(rt,rb,h,mat,x,y,z,parent,seg){var ms=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg||12),mat);ms.position.set(x,y,z);ms.castShadow=true;ms.receiveShadow=true;(parent||scene).add(ms);return ms;}
function sign(text,w,h,bg,fg,x,y,z,parent,ry){var m=new THREE.MeshStandardMaterial({map:signTex(text,bg,fg),emissive:0xffffff,emissiveMap:signTex(text,bg,fg),emissiveIntensity:.18,roughness:.5});signMats.push(m);var ms=new THREE.Mesh(new THREE.BoxGeometry(w,h,.45),m);ms.position.set(x,y,z);if(ry)ms.rotation.y=ry;ms.castShadow=true;(parent||scene).add(ms);return ms;}
var clickables=[],unlockTowers=[];
function clickable(group,action,label,focus){group.traverse(function(o){if(o.isMesh){o.userData.action=action;o.userData.label=label;o.userData.focus=focus;clickables.push(o);}});}
var ground=new THREE.Mesh(new THREE.PlaneGeometry(380,380),std(0x6f9e5f,.96));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
var plaza=new THREE.Mesh(new THREE.CircleGeometry(27,44),new THREE.MeshStandardMaterial({map:plazaTex(),roughness:.88}));plaza.rotation.x=-Math.PI/2;plaza.position.set(0,.07,-13);plaza.receiveShadow=true;scene.add(plaza);
var roadMat=std(0x313842,.96),lineMat=new THREE.MeshBasicMaterial({color:0xf5f0dc}),walkMat=std(0xb9b2a2,.95);
function road(w,d,x,z){var horiz=w>d;var sw=new THREE.Mesh(new THREE.PlaneGeometry(horiz?w+3:w+3.4,horiz?d+3.4:d+3),walkMat);sw.rotation.x=-Math.PI/2;sw.position.set(x,.04,z);sw.receiveShadow=true;scene.add(sw);
 var r=new THREE.Mesh(new THREE.PlaneGeometry(w,d),roadMat);r.rotation.x=-Math.PI/2;r.position.set(x,.06,z);r.receiveShadow=true;scene.add(r);
 var len=horiz?w:d;for(var i=-len/2+4;i<len/2-2;i+=7){var dash=new THREE.Mesh(new THREE.PlaneGeometry(horiz?3.4:.45,horiz?.45:3.4),lineMat);dash.rotation.x=-Math.PI/2;dash.position.set(horiz?x+i:x,.1,horiz?z:z+i);scene.add(dash);}}
road(260,11,0,24);road(260,11,0,-54);road(11,220,-27,-8);road(11,220,29,-8);road(11,100,66,22);road(11,100,-66,22);road(150,9,0,58);
function zebra(x,z,horiz){for(var i=-4;i<=4;i++){var s=new THREE.Mesh(new THREE.PlaneGeometry(horiz?1.1:4.6,horiz?4.6:1.1),lineMat);s.rotation.x=-Math.PI/2;s.position.set(horiz?x+i*1.7:x,.11,horiz?z:z+i*1.7);scene.add(s);}}
zebra(-27,24,1);zebra(29,24,1);zebra(0,58,1);zebra(-66,24,1);zebra(66,24,1);
var riverTexC=cnv(256,256);(function(){var g=riverTexC.getContext('2d');g.fillStyle='#2e7fb8';g.fillRect(0,0,256,256);for(var i=0;i<90;i++){g.strokeStyle='rgba(200,235,255,'+(.15+Math.random()*.4)+')';g.lineWidth=2;var y=Math.random()*256;g.beginPath();g.moveTo(Math.random()*180,y);g.lineTo(60+Math.random()*196,y+Math.random()*6-3);g.stroke();}})();
var riverTex=new THREE.CanvasTexture(riverTexC);riverTex.wrapS=riverTex.wrapT=THREE.RepeatWrapping;riverTex.repeat.set(8,1.4);
var riverMat=new THREE.MeshStandardMaterial({map:riverTex,color:0x9fd4f2,roughness:.12,metalness:.55,transparent:true,opacity:.94,emissive:0x1a4a6e,emissiveIntensity:.25});
var river=new THREE.Mesh(new THREE.PlaneGeometry(380,17),riverMat);river.rotation.x=-Math.PI/2;river.position.set(0,.16,78);scene.add(river);
[-1,1].forEach(function(s){box(380,1.1,1.6,std(0x9a9282,.9),0,.55,78+s*9.2);for(var x=-180;x<=180;x+=12)cyl(.09,.09,1.7,std(0x4a5562,.5,.6),x,1.5,78+s*9.2,scene,6);box(380,.16,.16,std(0x6a7684,.4,.7),0,2.3,78+s*9.2);});
var streaks=[];for(var i=0;i<26;i++){var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,color:0xbfe4ff,transparent:true,opacity:.14,depthWrite:false}));sp.scale.set(9+Math.random()*10,1.6,1);sp.position.set(-170+Math.random()*340,.5,72+Math.random()*12);scene.add(sp);streaks.push(sp);}
function bridge(x){var g=new THREE.Group();g.position.set(x,0,78);scene.add(g);
 for(var i=0;i<13;i++){var t=i/12,a=Math.PI*t;var seg=box(10.5,.9,3.4,std(0xcabfa8,.85),0,1.2+Math.sin(a)*4.6,-15+t*30,g);seg.rotation.x=Math.cos(a)*.42;}
 [-5,5].forEach(function(sx){for(var i=0;i<=12;i++){var t=i/12;cyl(.12,.12,1.9,std(0x8e2f28,.55,.3),sx,2.4+Math.sin(Math.PI*t)*4.6,-15+t*30,g,7);}
  for(var i=0;i<12;i++){var t1=i/12,t2=(i+1)/12;var rail=box(.22,.22,3.1,std(0xb83a30,.5,.3),sx,3.4+(Math.sin(Math.PI*t1)+Math.sin(Math.PI*t2))/2*4.6,-15+(t1+t2)/2*30,g);rail.rotation.x=Math.atan2((Math.sin(Math.PI*t2)-Math.sin(Math.PI*t1))*4.6,2.5);}});
 [-4.4,4.4].forEach(function(sx){[-10,0,10].forEach(function(z){cyl(.13,.17,5.6,std(0x3a4656,.55,.6),sx,6.4,z,g,7);var lm=new THREE.MeshStandardMaterial({color:0xfff2cc,emissive:0xffd98a,emissiveIntensity:0});lampMats.push(lm);var b=new THREE.Mesh(new THREE.SphereGeometry(.5,10,8),lm);b.position.set(sx,9.4,z);g.add(b);
  var gs=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,transparent:true,opacity:0,depthWrite:false}));gs.scale.set(6,6,1);gs.position.set(sx,9.4,z);g.add(gs);glowSprites.push(gs);});});
 var arch=new THREE.Mesh(new THREE.TorusGeometry(10.5,.75,9,26,Math.PI),std(0xb8a888,.8));arch.position.set(0,.4,0);arch.rotation.y=Math.PI/2;arch.castShadow=true;g.add(arch);}
bridge(-27);bridge(29);
function rooftop(x,y,z,w,d,parent,seed){var g=new THREE.Group();g.position.set(x,y,z);(parent||scene).add(g);
 for(var i=0;i<3+(seed%3);i++){box(2.2,1.3,1.7,std(0xc8ccd2,.65,.35),-w/3+i*2.9,.65,-d/4+(i%2)*2.4,g);var fan=cyl(.62,.62,.18,std(0x6a7684,.5,.6),-w/3+i*2.9,1.4,-d/4+(i%2)*2.4,g,14);}
 cyl(1.7,1.7,2.6,std(0xaeb8c2,.55,.5),w/3.2,1.3,d/4,g,16);cyl(.08,.12,7,std(0x8a929c,.4,.7),-w/2.6,3.5,d/3,g,6);
 var bl=new THREE.MeshStandardMaterial({color:0xff4030,emissive:0xff2010,emissiveIntensity:.4});lampMats.push(bl);var bb=new THREE.Mesh(new THREE.SphereGeometry(.34,8,8),bl);bb.position.set(-w/2.6,7.1,d/3);g.add(bb);return g;}
function tower(x,z,h,w,mat,seed,signText){var g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
 box(w+7,4.6,w*.85+7,std(0xd8cfbc,.85),0,2.3,0,g);
 for(var i=0;i<5;i++)cyl(.42,.42,4.6,std(0xf4ecd8,.55),-w/2+i*w/4,2.3,w*.85/2+3.2,g,9);
 var can=box(w+5,.4,4.6,std(0x8e2f28,.55,.25),0,4.9,w*.85/2+4.4,g);can.rotation.x=.1;
 for(var s=0;s<3;s++)box(w*.7-s*2,.42,1.7,std(0xcabfa4,.9),0,.21+s*.42,w*.85/2+4.6-s*1.1,g);
 var body=box(w,h,w*.85,mat,0,h/2+4.6,0,g);
 box(w+1.2,1.1,w*.85+1.2,std(0x3a4656,.75),0,h+5.1,0,g);
 rooftop(0,h+5.6,0,w,w*.85,g,seed);
 if(signText)sign(signText,Math.min(w+3,17),2.7,'#141e38','#ffd98a',0,h+1.6,w*.85/2+.35,g);
 return g;}
var towerSpots=[[-92,-72,54],[-62,-76,68],[-38,-78,46],[42,-78,60],[70,-74,74],[96,-68,50],[-98,-36,42],[100,-32,58],[-100,38,46],[102,42,52],[-90,42,64],[92,44,60],[-48,-88,42],[56,-90,48],[-16,-94,80],[18,-96,90],[0,-104,58],[-44,100,44],[48,102,50],[-110,-4,66],[112,2,72]];
var towerSigns=['云端大厦','金融中心','科技大厦','国际贸易中心','创新大厦','商务中心'];
towerSpots.forEach(function(sp,i){var g=tower(sp[0],sp[1],sp[2],15+(i%3)*3.5,glassMats[i%glassMats.length],i,i%3===0?towerSigns[i%towerSigns.length]:null);
 if(i>=6)unlockTowers.push({g:g,need:Math.floor((i-6)/1.7)});});
var homeSpots=[[-48,-18],[56,-20],[-48,42],[58,44],[-84,-52],[86,-54],[-14,42],[14,-70]];
homeSpots.forEach(function(sp,i){for(var j=0;j<3;j++){var h=20+j*5+(i%3)*2;var g=new THREE.Group();g.position.set(sp[0]+(j-1)*14.5,0,sp[1]+(j%2)*7);scene.add(g);
 box(12,h,11,homeMats[(i+j)%homeMats.length],0,h/2,0,g);
 var roof=new THREE.Mesh(new THREE.ConeGeometry(9.6,4.2,4),new THREE.MeshStandardMaterial({map:roofTex(i%2?'#8e3a30':'#4a5a6a'),roughness:.85}));roof.position.y=h+2.1;roof.rotation.y=Math.PI/4;roof.scale.set(1,1,.92);roof.castShadow=true;g.add(roof);
 rooftop(2,h+.2,0,9,8,g,i+j);box(4.6,.35,3,std(0x7a4a3a,.7),0,3.1,6.6,g);box(2.2,3.2,.4,std(0x4a3428,.8),0,1.6,5.7,g);}});
function lion(x,z,ry){var g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;scene.add(g);var stone=std(0xb9b0a0,.92);
 box(2.6,1.5,3.6,stone,0,.75,0,g);var body=new THREE.Mesh(new THREE.SphereGeometry(1.45,12,10),stone);body.scale.set(1,1.05,1.35);body.position.set(0,2.7,-.2);body.castShadow=true;g.add(body);
 var mane=new THREE.Mesh(new THREE.SphereGeometry(1.25,12,10),std(0xa89c88,.95));mane.position.set(0,4.1,.95);mane.castShadow=true;g.add(mane);
 var head=new THREE.Mesh(new THREE.SphereGeometry(.82,12,10),stone);head.position.set(0,4.15,1.55);head.castShadow=true;g.add(head);
 [-.55,.55].forEach(function(sx){cyl(.34,.4,2.1,stone,sx,2.4,1.15,g,9);var ear=new THREE.Mesh(new THREE.SphereGeometry(.3,8,8),stone);ear.position.set(sx,4.95,1.35);g.add(ear);});
 var ball=new THREE.Mesh(new THREE.SphereGeometry(.55,11,9),std(0xcabfa4,.85));ball.position.set(.85,1.95,1.7);g.add(ball);}
var gov=new THREE.Group();gov.position.set(0,0,-40);scene.add(gov);
box(50,3,22,std(0xb8ab90,.9),0,1.5,0,gov);box(42,17,16,std(0xf2ead8,.62),0,11.5,0,gov);
var govRoof=new THREE.Mesh(new THREE.ConeGeometry(31,6.5,4),new THREE.MeshStandardMaterial({map:roofTex('#8e2f28'),roughness:.8}));govRoof.position.y=23.2;govRoof.rotation.y=Math.PI/4;govRoof.scale.set(1.08,1,.62);govRoof.castShadow=true;gov.add(govRoof);
box(22,6,12,std(0xf2ead8,.62),0,25.5,0,gov);var govRoof2=new THREE.Mesh(new THREE.ConeGeometry(17,4.6,4),new THREE.MeshStandardMaterial({map:roofTex('#7e2822'),roughness:.8}));govRoof2.position.y=30.8;govRoof2.rotation.y=Math.PI/4;govRoof2.scale.set(1,1,.66);govRoof2.castShadow=true;gov.add(govRoof2);
for(var i=0;i<9;i++){cyl(.82,.92,15,std(0xffffff,.48),-19+i*4.75,10.5,9.4,gov,13);box(2,1,2,std(0xe8dcc2,.7),-19+i*4.75,18.4,9.4,gov);box(2,1,2,std(0xe8dcc2,.7),-19+i*4.75,2.9,9.4,gov);}
box(44,1.7,3.4,std(0xe8dcc2,.7),0,19.2,9.4,gov);
box(39,13.5,.5,facadeMat(glassTex('#e8e0cc','#6a8aae',.3),.6,.1),0,11,8.25,gov);
sign('人民政府',17,3.1,'#8e1f1a','#ffd98a',0,21.6,8.4,gov);
for(var s=0;s<5;s++)box(34-s*3.4,.75,3.2,std(0xcabfa4,.9),0,.38+s*.75,13.6-s*1.25,gov);
[-25,25].forEach(function(sx){box(9,11,14,std(0xece2cc,.7),sx,5.5,0,gov);var r=new THREE.Mesh(new THREE.ConeGeometry(7.6,3.6,4),new THREE.MeshStandardMaterial({map:roofTex('#8e2f28'),roughness:.85}));r.position.set(sx,12.8,0);r.rotation.y=Math.PI/4;r.scale.set(1,1,1.3);r.castShadow=true;gov.add(r);});
lion(-11,-24,.18);lion(11,-24,-.18);
var pole=cyl(.16,.22,36,std(0xd8dee6,.32,.75),0,18,-19,scene,9);cyl(1.6,2,.9,std(0xb8ab90,.9),0,.45,-19,scene,18);
var fc=cnv(160,106),fg=fc.getContext('2d');fg.fillStyle='#de2910';fg.fillRect(0,0,160,106);fg.fillStyle='#ffde00';
function star(cx,cy,r){fg.beginPath();for(var i=0;i<10;i++){var a=-Math.PI/2+i*Math.PI/5,rr=i%2?r*.42:r;if(i)fg.lineTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr);else fg.moveTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr);}fg.closePath();fg.fill();}
star(33,30,16);star(60,15,6);star(70,30,6);star(70,47,6);star(60,61,6);
var flagGeo=new THREE.PlaneGeometry(9.4,6.2,20,10),flagBase=flagGeo.attributes.position.array.slice();
var flag=new THREE.Mesh(flagGeo,new THREE.MeshStandardMaterial({map:new THREE.CanvasTexture(fc),side:THREE.DoubleSide,roughness:.65}));flag.position.set(4.85,32.6,-19);flag.castShadow=true;scene.add(flag);
clickable(gov,'gov','政府大楼 · 处理政务',{x:0,y:14,z:-40,r:62});
var shopG=new THREE.Group();shopG.position.set(-47,0,9);scene.add(shopG);
var shops=[['兰州拉面','#c81e1e'],['蜜雪茶饮','#e86a9e'],['新华书店','#1e5aaa'],['老百姓大药房','#1e9e6a'],['川香火锅','#e86a1e'],['便利蜂超市','#f2b01e']];
shops.forEach(function(sh,i){var bx=-27.5+i*11,h=8.5+(i%3)*2.6;box(10,h,11,i%2?homeMats[3]:std(0xf0e6d2,.82),bx,h/2,0,shopG);
 sign(sh[0],9.6,2.1,sh[1],'#ffffff',bx,h-1.4,5.75,shopG);
 var awn=box(9.7,.32,3.6,std(new THREE.Color(sh[1]).getHex(),.7),bx,4.4,6.9,shopG);awn.rotation.x=.3;
 box(8.6,3.6,.35,facadeMat(glassTex('#3a5a74','#9fc8e8',.55),.25,.4),bx,2.1,5.62,shopG);
 rooftop(bx,h+.1,0,8,8,shopG,i+2);});
clickable(shopG,'proj','商业街 · 重点项目与经营',{x:-47,y:7,z:9,r:58});
var parkInd=new THREE.Group();parkInd.position.set(49,0,9);scene.add(parkInd);
for(var i=0;i<4;i++){var px=-18+(i%2)*25,pz=-9+Math.floor(i/2)*18;box(21,9.5,15,std(0xb9c9d6,.5,.35),px,4.75,pz,parkInd);
 var rf=box(22,1.1,16,std(0x3b6ea5,.55,.25),px,10,pz,parkInd);rf.rotation.z=.05;
 box(19,6.5,.4,facadeMat(glassTex('#5a7a94','#b8d8ee',.35),.35,.35),px,4.6,pz+7.7,parkInd);rooftop(px,10.6,pz,16,11,parkInd,i);}
sign('高新产业园',16,2.8,'#123a6e','#7fe0ff',0,13.5,12,parkInd);
var chim=cyl(1.6,2.2,32,std(0xc8ccd2,.65),17,16,-11,parkInd,14);box(3.4,2.6,3.4,std(0xe8483f,.6),17,32.8,-11,parkInd);
clickable(parkInd,'proj','产业园 · 重点项目',{x:49,y:8,z:9,r:60});
var schoolG=new THREE.Group();schoolG.position.set(-47,0,-36);scene.add(schoolG);
box(31,13,14,std(0xf6e3c2,.8),0,6.5,0,schoolG);var sr=new THREE.Mesh(new THREE.ConeGeometry(21,5,4),new THREE.MeshStandardMaterial({map:roofTex('#c0392b'),roughness:.85}));sr.position.y=15.5;sr.rotation.y=Math.PI/4;sr.scale.set(1.05,1,.6);sr.castShadow=true;schoolG.add(sr);
box(25,9.5,.5,homeMats[0],0,6.5,7.25,schoolG);sign('实验学校',13,2.6,'#8e1f1a','#ffd98a',0,14.2,7.4,schoolG);
var track=new THREE.Mesh(new THREE.CircleGeometry(11.5,34),std(0xb85c4a,.95));track.rotation.x=-Math.PI/2;track.position.set(0,.08,18);track.receiveShadow=true;schoolG.add(track);
var field=new THREE.Mesh(new THREE.CircleGeometry(7.6,30),std(0x3f9e5f,.95));field.rotation.x=-Math.PI/2;field.position.set(0,.1,18);schoolG.add(field);
clickable(schoolG,'proj','学校 · 民生项目',{x:-47,y:8,z:-36,r:56});
var hospG=new THREE.Group();hospG.position.set(49,0,-36);scene.add(hospG);
box(29,20,15,std(0xffffff,.58),0,10,0,hospG);box(25,16,.5,facadeMat(glassTex('#dfeaf2','#7aa8c8',.42),.4,.2),0,9.5,7.75,hospG);
box(31,1.7,17,std(0x9fc6d8,.7),0,20.8,0,hospG);rooftop(0,21.6,0,22,11,hospG,4);
box(2.3,7.4,.8,std(0xe02a20,.45),0,25.4,4,hospG);box(7.4,2.3,.8,std(0xe02a20,.45),0,25.4,4,hospG);
sign('人民医院',13,2.6,'#ffffff','#c81e1e',0,18.6,7.9,hospG);
var ambCar=new THREE.Group();ambCar.position.set(-12,0,13);hospG.add(ambCar);box(6.4,2.7,2.7,std(0xffffff,.4,.2),0,1.8,0,ambCar);box(2.4,.8,.3,std(0xe02a20,.5),0,2.2,1.45,ambCar);box(.8,2.4,.3,std(0xe02a20,.5),0,2.2,1.45,ambCar);
clickable(hospG,'proj','医院 · 民生项目',{x:49,y:10,z:-36,r:58});
var metroG=new THREE.Group();metroG.position.set(17,0,38);scene.add(metroG);
box(15,1,9,std(0x8a929c,.8),0,.5,0,metroG);for(var i=0;i<6;i++)box(9,.5,1.5,std(0xb9c4cc,.85),0,.3+i*.32,4.6-i*1.35,metroG);
[-5.4,5.4].forEach(function(sx){box(.5,5.4,10,std(0x9fc6d8,.35,.4),sx,2.7,0,metroG);cyl(.18,.18,6.4,std(0x6a7684,.4,.7),sx,3.2,4.6,metroG,8);});
var mRoof=box(13,.55,11.5,std(0x1e6fd9,.45,.3),0,5.9,0,metroG);mRoof.rotation.x=.07;
sign('地铁 · 人民广场站',12.5,2.3,'#1e6fd9','#ffffff',0,7.6,2,metroG);
cyl(.16,.16,7,std(0x4a5562,.5,.6),8,3.5,4,metroG,8);sign('M 地铁',4.4,3.4,'#1e6fd9','#ffffff',8,8.6,4,metroG);
clickable(metroG,'proj','地铁站出入口 · 重点项目',{x:17,y:5,z:38,r:46});
var parkG=new THREE.Group();parkG.position.set(-47,0,-78);scene.add(parkG);
var lawn=new THREE.Mesh(new THREE.CircleGeometry(25,36),std(0x4d9455,.95));lawn.rotation.x=-Math.PI/2;lawn.position.y=.05;lawn.receiveShadow=true;parkG.add(lawn);
var lake=new THREE.Mesh(new THREE.CircleGeometry(12.5,36),new THREE.MeshStandardMaterial({color:0x3fa8d8,roughness:.08,metalness:.65,transparent:true,opacity:.92,emissive:0x14425e,emissiveIntensity:.3}));lake.rotation.x=-Math.PI/2;lake.position.set(-5,.22,2);parkG.add(lake);
var lakeGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,color:0xffe9b8,transparent:true,opacity:.2,depthWrite:false}));lakeGlow.scale.set(19,5,1);lakeGlow.position.set(-5,1,2);parkG.add(lakeGlow);streaks.push(lakeGlow);
for(var i=0;i<7;i++){var a=i/7*Math.PI*2;var path=box(2.2,.14,19,std(0xd8cdb2,.95),Math.cos(a)*9,.12,Math.sin(a)*9,parkG);path.rotation.y=-a+Math.PI/2;}
var pav=new THREE.Group();pav.position.set(12,0,-7);parkG.add(pav);cyl(5.6,6,.8,std(0xcabfa4,.9),0,.4,0,pav,8);
for(var i=0;i<6;i++){var a2=i/6*Math.PI*2;cyl(.3,.34,5.4,std(0x8e2f28,.6),Math.cos(a2)*4.4,3.5,Math.sin(a2)*4.4,pav,9);}
var pavRoof=new THREE.Mesh(new THREE.ConeGeometry(7.6,3.8,6),new THREE.MeshStandardMaterial({map:roofTex('#2e6e5e'),roughness:.85}));pavRoof.position.y=8.2;pavRoof.castShadow=true;pav.add(pavRoof);
var pavRoof2=new THREE.Mesh(new THREE.ConeGeometry(4.2,2.8,6),new THREE.MeshStandardMaterial({map:roofTex('#2e6e5e'),roughness:.85}));pavRoof2.position.y=11.2;pavRoof2.castShadow=true;pav.add(pavRoof2);
sign('湖心亭',5,1.7,'#5a3a28','#ffd98a',0,5.6,4.9,pav);
clickable(parkG,'op','人民公园 · 舆情与民心',{x:-47,y:6,z:-78,r:58});
var basin=cyl(7.2,7.9,1.4,std(0xb9c4cc,.55),0,.7,-13,scene,30);
var water=new THREE.Mesh(new THREE.CircleGeometry(6.8,30),new THREE.MeshStandardMaterial({color:0x3fa8d8,roughness:.1,metalness:.6,transparent:true,opacity:.9,emissive:0x14425e,emissiveIntensity:.3}));water.rotation.x=-Math.PI/2;water.position.set(0,1.45,-13);scene.add(water);
cyl(.5,.8,2.6,std(0x9aa8b4,.6),0,2.4,-13,scene,12);
var fGeo=new THREE.BufferGeometry(),fN=260,fPos=new Float32Array(fN*3),fVel=[];
for(var i=0;i<fN;i++){fPos[i*3]=0;fPos[i*3+1]=3.4;fPos[i*3+2]=-13;fVel.push([(Math.random()-.5)*3.8,7+Math.random()*3.6,(Math.random()-.5)*3.8]);}
fGeo.setAttribute('position',new THREE.BufferAttribute(fPos,3));
scene.add(new THREE.Points(fGeo,new THREE.PointsMaterial({color:0xbfe8ff,size:.44,transparent:true,opacity:.88})));
var trunkMat=std(0x6b4a2e,.95),leafMats=[std(0x2e7d4f,.9),std(0x3f9e5f,.9),std(0x27704a,.9),std(0x6aa84f,.9)];
function tree(x,z,s,parent){var g=new THREE.Group();g.position.set(x,0,z);(parent||scene).add(g);
 cyl(.26*s,.42*s,3.4*s,trunkMat,0,1.7*s,0,g,8);
 [[0,5,0,2.7],[-1.2,4.1,.5,1.9],[1.2,4.3,-.4,2],[0,6.7,0,1.8]].forEach(function(l,i){var lf=new THREE.Mesh(new THREE.SphereGeometry(l[3]*s,11,9),leafMats[i%4]);lf.position.set(l[0]*s,l[1]*s,l[2]*s);lf.castShadow=true;g.add(lf);});
 cyl(1.15*s,1.3*s,.4,walkMat,0,.2,0,g,14);}
var treeSpots=[];for(var x=-112;x<=112;x+=13){treeSpots.push([x+((x*7)%5),16.6]);treeSpots.push([x+((x*3)%5),31.4]);treeSpots.push([x,-46.4]);treeSpots.push([x,50.6]);}
for(var z=-80;z<=64;z+=15){treeSpots.push([-34.4,z]);treeSpots.push([36.4,z]);}
treeSpots.forEach(function(sp,i){if(Math.abs(sp[0])<29&&sp[1]>-46&&sp[1]<3)return;if(Math.abs(sp[0]+47)<26&&sp[1]<-58)return;tree(sp[0],sp[1],.82+(i%4)*.15);});
for(var i=0;i<14;i++){var a=i/14*Math.PI*2;tree(-47+Math.cos(a)*21,-78+Math.sin(a)*21,.95+(i%3)*.18);}
function flowerBed(x,z,w){box(w,.55,2.2,std(0x7a5a42,.95),x,.28,z);var cols=[0xe8483f,0xf2d13d,0xe86a9e,0xffffff,0x9b59c9];
 for(var i=0;i<w*2.2;i++){var f=new THREE.Mesh(new THREE.SphereGeometry(.3,7,6),std(cols[i%5],.8));f.position.set(x-w/2+Math.random()*w,.72,z+(Math.random()-.5)*1.5);scene.add(f);
  var lf=new THREE.Mesh(new THREE.SphereGeometry(.38,7,6),leafMats[i%4]);lf.position.set(f.position.x,.5,f.position.z);scene.add(lf);}}
flowerBed(-16,13,15);flowerBed(16,13,15);flowerBed(-16,-2,12);flowerBed(16,-2,12);flowerBed(-47,19.5,18);flowerBed(49,19.5,18);flowerBed(0,51,20);
var lampLights=[];
function lamp(x,z){cyl(.13,.18,7.6,std(0x3a4656,.55,.55),x,3.8,z,scene,8);box(2.4,.18,.18,std(0x3a4656,.55,.55),x,7.55,z);
 [-1,1].forEach(function(s){var lm=new THREE.MeshStandardMaterial({color:0xfff2cc,emissive:0xffd98a,emissiveIntensity:0});lampMats.push(lm);
  var bulb=new THREE.Mesh(new THREE.SphereGeometry(.52,11,9),lm);bulb.position.set(x+s*1.15,7.35,z);scene.add(bulb);
  var gs=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,transparent:true,opacity:0,depthWrite:false}));gs.scale.set(7.5,7.5,1);gs.position.set(x+s*1.15,7.35,z);scene.add(gs);glowSprites.push(gs);});}
for(var x=-99;x<=99;x+=22){lamp(x,17.8);lamp(x,30.2);lamp(x,-47.8);lamp(x,51.8);}
for(var z=-77;z<=55;z+=22){lamp(-33.2,z);lamp(35.2,z);}
[[0,-13],[-47,9],[49,9],[0,24],[-47,-78],[17,38]].forEach(function(sp){var pl=new THREE.PointLight(0xffd98a,0,62);pl.position.set(sp[0],12,sp[1]);scene.add(pl);lampLights.push(pl);});
var traffic=[];
function trafficLight(x,z,ry){var g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;scene.add(g);
 cyl(.15,.19,7.2,std(0x2e3642,.55,.55),0,3.6,0,g,8);box(4.6,.2,.2,std(0x2e3642,.55,.55),2.2,7,0,g);
 var housing=box(.85,2.5,.7,std(0x1c222c,.6),4.2,5.9,0,g);var mats=[];
 [0xff3020,0xffb020,0x2ee66a].forEach(function(col,i){var m=new THREE.MeshStandardMaterial({color:0x222222,emissive:col,emissiveIntensity:0});var bulb=new THREE.Mesh(new THREE.CircleGeometry(.3,14),m);bulb.position.set(4.2,6.7-i*.8,.38);g.add(bulb);mats.push(m);});
 traffic.push(mats);}
trafficLight(-33,17.5,0);trafficLight(35,30.5,Math.PI);trafficLight(-72,17.5,0);trafficLight(72,30.5,Math.PI);trafficLight(-6,51.5,0);
function busStop(x,z,ry){var g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;scene.add(g);
 box(9,.35,3,std(0x9fc6d8,.4,.35),0,3.6,0,g);[-4,4].forEach(function(sx){cyl(.12,.12,3.6,std(0x6a7684,.45,.65),sx,1.8,-1.2,g,8);});
 box(8.6,2.2,.16,new THREE.MeshStandardMaterial({color:0xbfe4f8,transparent:true,opacity:.42,roughness:.15,metalness:.3}),0,1.9,-1.25,g);
 box(7.6,.28,1.1,std(0x8a6a4a,.85),0,1.05,-.7,g);sign('公交站',4.6,1.5,'#1e7a4a','#ffffff',0,4.7,0,g);
 cyl(.1,.1,4.6,std(0x6a7684,.45,.65),5.4,2.3,0,g,8);sign('1路 5路',2.6,2,'#ffffff','#1e5aaa',5.4,5.2,0,g);}
busStop(-14,16.8,0);busStop(52,31.2,Math.PI);busStop(-80,31.2,Math.PI);busStop(88,16.8,0);
var cars=[],carCols=[0xe8483f,0xf2f2f2,0x2e2e38,0x3b7fd9,0xf2a03d,0x9aa8b8,0x2e9e8f];
function makeCar(color,taxi){var g=new THREE.Group();
 box(4.7,1.12,2.05,std(color,.3,.6),0,.86,0,g);box(4.85,.42,2.12,std(color,.35,.55),0,.48,0,g);
 box(2.55,1.02,1.88,std(0x16242f,.16,.65),-.18,1.86,0,g);box(2.7,.22,1.95,std(color,.35,.55),-.18,2.44,0,g);
 box(.5,.34,1.7,std(0x11161e,.7),2.32,.62,0,g);box(.5,.34,1.7,std(0x11161e,.7),-2.32,.62,0,g);
 var wheels=[];[[-1.62,-1.02],[1.62,-1.02],[-1.62,1.02],[1.62,1.02]].forEach(function(w){var wh=new THREE.Mesh(new THREE.CylinderGeometry(.47,.47,.36,15),std(0x12161c,.92));wh.rotation.x=Math.PI/2;wh.position.set(w[0],.47,w[1]);wh.castShadow=true;g.add(wh);
  var hub=new THREE.Mesh(new THREE.CylinderGeometry(.22,.22,.4,10),std(0xc8ccd2,.35,.75));hub.rotation.x=Math.PI/2;hub.position.copy(wh.position);g.add(hub);wheels.push(wh);wheels.push(hub);});
 var hl=new THREE.MeshStandardMaterial({color:0xfff6cc,emissive:0xffe9a8,emissiveIntensity:.35});lampMats.push(hl);
 [-.62,.62].forEach(function(s){box(.22,.34,.52,hl,2.42,.92,s,g);});
 var tl=new THREE.MeshStandardMaterial({color:0xaa1408,emissive:0xff2010,emissiveIntensity:.55});lampMats.push(tl);
 [-.62,.62].forEach(function(s){box(.2,.3,.56,tl,-2.42,.95,s,g);});
 if(taxi){box(1.5,.5,.8,std(0xfff2cc,.5),-.18,2.85,0,g);sign('出租车',1.5,.48,'#f2b01e','#222222',-.18,2.85,.45,g);}
 var beam=new THREE.Mesh(new THREE.ConeGeometry(1.8,9.5,14,1,true),new THREE.MeshBasicMaterial({color:0xffe9a8,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
 beam.rotation.z=Math.PI/2;beam.position.set(7,.8,0);g.add(beam);g.userData.beam=beam;g.userData.wheels=wheels;return g;}
function addCar(lane,dir,horiz,off){var g=makeCar(carCols[cars.length%carCols.length],cars.length%5===2);
 if(!horiz)g.rotation.y=Math.PI/2;if(dir<0)g.rotation.y+=Math.PI;
 g.position.set(horiz?off:lane,0,horiz?lane:off);scene.add(g);cars.push({g:g,dir:dir,horiz:horiz,speed:12+Math.random()*9});}
for(var i=0;i<7;i++)addCar(21.3,1,true,-112+i*32);for(var i=0;i<7;i++)addCar(26.7,-1,true,112-i*32);
for(var i=0;i<5;i++)addCar(-29.7,1,false,-84+i*36);for(var i=0;i<5;i++)addCar(26.3,-1,false,84-i*36);
for(var i=0;i<4;i++)addCar(-51.3,1,true,-90+i*55);for(var i=0;i<3;i++)addCar(55.8,1,true,-70+i*64);
[[-58,15.2,0],[-38,15.2,0],[38,32.8,Math.PI],[62,32.8,Math.PI],[-88,15.2,0],[84,32.8,Math.PI],[-20,49.4,0],[24,49.4,0]].forEach(function(sp,i){var g=makeCar(carCols[(i+2)%carCols.length],i===3);g.position.set(sp[0],0,sp[1]);g.rotation.y=sp[2];scene.add(g);});
var clouds=[];
for(var i=0;i<15;i++){var cg=new THREE.Group();var cm=new THREE.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.82,roughness:1});
 for(var j=0;j<5;j++){var puff=new THREE.Mesh(new THREE.SphereGeometry(4.5+Math.random()*5,10,8),cm);puff.scale.y=.42;puff.position.set(j*5.5-11,Math.random()*1.6,Math.random()*4-2);cg.add(puff);}
 cg.position.set(-190+Math.random()*380,88+Math.random()*42,-170+Math.random()*300);scene.add(cg);clouds.push({g:cg,sp:.9+Math.random()*1.4});}
var birds=[];
for(var i=0;i<9;i++){var bg=new THREE.Group();var bm=std(0x2e3a4a,.8);
 [-1,1].forEach(function(s){var wing=box(1.9,.09,.55,bm,s*1,0,0,bg);wing.rotation.z=s*.35;bg.userData['w'+(s<0?'L':'R')]=wing;});
 bg.position.set(-120+i*16,58+(i%3)*5,-90+i*9);scene.add(bg);birds.push({g:bg,ph:i*.8,sp:5.5+(i%3)});}
var bursts=[];
burst3D=function(x,y,z){var n=140,pos=new Float32Array(n*3),vel=[],cols=[0xffd98a,0xe8483f,0x7fc8ff,0x9fe8b0,0xffb3d9];
 for(var i=0;i<n;i++){pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=z;var a=Math.random()*Math.PI*2,b=Math.acos(2*Math.random()-1),v=9+Math.random()*12;vel.push([Math.sin(b)*Math.cos(a)*v,Math.cos(b)*v,Math.sin(b)*Math.sin(a)*v]);}
 var geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
 var pts=new THREE.Points(geo,new THREE.PointsMaterial({color:cols[Math.floor(Math.random()*cols.length)],size:.9,transparent:true,opacity:1}));
 scene.add(pts);bursts.push({pts:pts,vel:vel,life:1});};
var celebrateUntil=0;
celebrate=function(){celebrateUntil=performance.now()+4600;for(var i=0;i<8;i++)(function(i){setTimeout(function(){burst3D((Math.random()-.5)*125,46+Math.random()*32,-34+Math.random()*58);},i*430);})(i);};
var fxFlood=new THREE.Mesh(new THREE.PlaneGeometry(340,340),new THREE.MeshStandardMaterial({color:0x2e7fd9,transparent:true,opacity:.5,roughness:.14,metalness:.4}));
fxFlood.rotation.x=-Math.PI/2;fxFlood.position.y=.45;fxFlood.visible=false;scene.add(fxFlood);
var crowdGeo=new THREE.BufferGeometry(),crowdPos=new Float32Array(260*3);
for(var i=0;i<260;i++){crowdPos[i*3]=(Math.random()-.5)*38;crowdPos[i*3+1]=1.7+Math.random()*1.5;crowdPos[i*3+2]=-4+(Math.random()-.5)*17;}
crowdGeo.setAttribute('position',new THREE.BufferAttribute(crowdPos,3));
var fxCrowd=new THREE.Points(crowdGeo,new THREE.PointsMaterial({color:0xffd98a,size:1.2}));fxCrowd.visible=false;scene.add(fxCrowd);
var fxTruck=new THREE.Group();box(9.5,3.7,3.5,std(0xe02a20,.38,.2),0,2.5,0,fxTruck);box(3.1,2.9,3.3,std(0xffffff,.4),6,2.1,0,fxTruck);
var truckLight=new THREE.MeshStandardMaterial({color:0x3b7fd9,emissive:0x3b7fd9,emissiveIntensity:2.4});lampMats.push(truckLight);box(1.5,.75,1.5,truckLight,6,4,0,fxTruck);
fxTruck.position.set(-80,0,21.3);fxTruck.visible=false;scene.add(fxTruck);
showFx=function(kind){fxFlood.visible=kind==='flood';fxCrowd.visible=kind==='crowd';fxTruck.visible=kind==='fire'||kind==='flood';
 clearTimeout(showFx._t);showFx._t=setTimeout(function(){fxFlood.visible=fxCrowd.visible=fxTruck.visible=false;},26000);};
window.__cityRefresh=function(){unlockTowers.forEach(function(u){u.g.visible=S.duty>=u.need;});
 schoolG.visible=!!S.school||S.duty>=2;hospG.visible=!!S.hospital||S.duty>=3;metroG.visible=!!S.metro||S.duty>=4;};
window.__cityRefresh();
var nightF=0;
function applyDayNight(t){var h=bjHour(),target=(h>=19||h<6)?1:(h>=17||h<8)?.48:0;nightF+=(target-nightF)*.035;
 var day=new THREE.Color(0x9fcdf2),dusk=new THREE.Color(0xf2b183),night=new THREE.Color(0x08142e);
 var sky=nightF<.5?day.clone().lerp(dusk,nightF*2):dusk.clone().lerp(night,(nightF-.5)*2);
 scene.background=sky;scene.fog.color.copy(sky);
 var ang=(h-6)/12*Math.PI;sun.position.set(Math.cos(ang)*165,Math.max(24,Math.sin(ang)*165),78);
 sun.intensity=1.65*(1-nightF*.9);sun.color.setHSL(.1,.55,.72-nightF*.2);
 hemi.intensity=.95-nightF*.58;amb.intensity=.22+nightF*.12;moon.intensity=nightF*.5;
 windowMats.forEach(function(m){m.emissiveIntensity=nightF*1.02;});
 lampMats.forEach(function(m){m.emissiveIntensity=.3+nightF*2.3;});
 signMats.forEach(function(m){m.emissiveIntensity=.18+nightF*1.65;});
 glowSprites.forEach(function(s){s.material.opacity=nightF*.62;});
 lampLights.forEach(function(l){l.intensity=nightF*1.25;});
 cars.forEach(function(c){c.g.userData.beam.material.opacity=nightF*.15;});
 riverMat.emissiveIntensity=.22+nightF*.55;streaks.forEach(function(s,i){s.material.opacity=.1+nightF*.34+Math.sin(t*2+i)*.045;});
 clouds.forEach(function(c){c.g.children.forEach(function(p){p.material.opacity=.82-nightF*.45;});});}
var theta=.98,phi=1.0,radius=205,radiusT=112,introStart=performance.now(),userMoved=false;
var camTarget=new THREE.Vector3(0,9,-8),camTargetGoal=camTarget.clone();
var pointers={},downAt=null,dragged=false,pinchD=0;
canvas.addEventListener('pointerdown',function(e){pointers[e.pointerId]={x:e.clientX,y:e.clientY};downAt={x:e.clientX,y:e.clientY};dragged=false;userMoved=true;
 if(Object.keys(pointers).length===2){var p=Object.values(pointers);pinchD=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}try{canvas.setPointerCapture(e.pointerId);}catch(err){}});
canvas.addEventListener('pointermove',function(e){hover(e);if(!pointers[e.pointerId])return;var prev=pointers[e.pointerId];pointers[e.pointerId]={x:e.clientX,y:e.clientY};
 if(Object.keys(pointers).length===2){var p=Object.values(pointers),d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);if(pinchD)radiusT=Math.max(42,Math.min(230,radiusT*pinchD/d));pinchD=d;dragged=true;}
 else if(downAt&&Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y)>7){dragged=true;theta-=(e.clientX-prev.x)*.0052;phi=Math.max(.34,Math.min(1.4,phi-(e.clientY-prev.y)*.004));}});
canvas.addEventListener('pointerup',function(e){delete pointers[e.pointerId];if(!dragged)pick(e);});
canvas.addEventListener('pointercancel',function(e){delete pointers[e.pointerId];});
canvas.addEventListener('dblclick',function(){camTargetGoal.set(0,9,-8);radiusT=112;toast('回到城市全景');});
canvas.addEventListener('wheel',function(e){e.preventDefault();userMoved=true;radiusT=Math.max(42,Math.min(230,radiusT*(e.deltaY<0?.9:1.11)));},{passive:false});
var ray=new THREE.Raycaster(),mouseV=new THREE.Vector2(),tip=document.getElementById('tip');
function castAt(e){mouseV.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);ray.setFromCamera(mouseV,camera);
 var hits=ray.intersectObjects(clickables.filter(function(o){var p=o;while(p){if(!p.visible)return false;p=p.parent;}return true;}));return hits.length?hits[0].object:null;}
function hover(e){if(e.pointerType==='touch')return;var o=castAt(e);
 if(o){tip.textContent=o.userData.label;tip.style.left=e.clientX+'px';tip.style.top=e.clientY+'px';tip.style.opacity=1;canvas.style.cursor='pointer';}
 else{tip.style.opacity=0;canvas.style.cursor='grab';}}
function pick(e){var o=castAt(e);if(!o)return;var f=o.userData.focus;
 if(f){camTargetGoal.set(f.x,f.y,f.z);radiusT=f.r;userMoved=true;}
 var a=o.userData.action;setTimeout(function(){if(a==='gov')govEvent();else if(a==='proj')projectCard();else if(a==='op')opinionCard();},420);}
window.addEventListener('resize',function(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
var clock=new THREE.Clock();
function animate(){requestAnimationFrame(animate);var dt=Math.min(.05,clock.getDelta()),t=clock.elapsedTime,now=performance.now();
 if(!userMoved&&now-introStart<4200){var k=(now-introStart)/4200,e=1-Math.pow(1-k,3);radius=205-(205-112)*e;theta=.98-.36*e;phi=1.0-.06*e;}
 else radius+=(radiusT-radius)*.055;
 if(now<celebrateUntil)theta+=dt*.3;
 camTarget.lerp(camTargetGoal,.045);
 camera.position.set(camTarget.x+Math.sin(phi)*Math.sin(theta)*radius,camTarget.y+Math.cos(phi)*radius,camTarget.z+Math.sin(phi)*Math.cos(theta)*radius);
 camera.lookAt(camTarget);
 var fp=flagGeo.attributes.position;for(var i=0;i<fp.count;i++){var bx=flagBase[i*3],by=flagBase[i*3+1];fp.setZ(i,Math.sin(bx*1.15-t*6.4)*.36*(bx/9.4+.5)+Math.sin(by*1.6-t*4.5)*.1);}fp.needsUpdate=true;flagGeo.computeVertexNormals();
 riverTex.offset.x=(t*.028)%1;riverTex.offset.y=Math.sin(t*.4)*.02;
 cars.forEach(function(c){var p=c.g.position;if(c.horiz){p.x+=c.dir*c.speed*dt;if(p.x>128)p.x=-128;if(p.x<-128)p.x=128;}else{p.z+=c.dir*c.speed*dt;if(p.z>104)p.z=-104;if(p.z<-104)p.z=104;}
  c.g.userData.wheels.forEach(function(w){w.rotation.y+=c.speed*dt*1.9;});});
 var phase=Math.floor(t/4)%3;traffic.forEach(function(mats){mats.forEach(function(m,i){m.emissiveIntensity=i===phase?2.6:.06;});});
 clouds.forEach(function(c){c.g.position.x+=c.sp*dt;if(c.g.position.x>215)c.g.position.x=-215;});
 birds.forEach(function(b){b.g.position.x+=b.sp*dt;b.g.position.y+=Math.sin(t*2.2+b.ph)*dt*1.6;if(b.g.position.x>150)b.g.position.x=-150;
  var flap=Math.sin(t*9+b.ph)*.55;b.g.userData.wL.rotation.z=-.35-flap;b.g.userData.wR.rotation.z=.35+flap;});
 var pos=fGeo.attributes.position;for(var i=0;i<fN;i++){var v=fVel[i];pos.array[i*3]+=v[0]*dt;pos.array[i*3+1]+=v[1]*dt;pos.array[i*3+2]+=v[2]*dt;v[1]-=13*dt;
  if(pos.array[i*3+1]<1.5){pos.array[i*3]=0;pos.array[i*3+1]=3.6;pos.array[i*3+2]=-13;fVel[i]=[(Math.random()-.5)*3.8,7+Math.random()*3.6,(Math.random()-.5)*3.8];}}
 pos.needsUpdate=true;
 for(var i=bursts.length-1;i>=0;i--){var b=bursts[i],bp=b.pts.geometry.attributes.position;b.life-=dt*.42;
  for(var j=0;j<b.vel.length;j++){bp.array[j*3]+=b.vel[j][0]*dt;bp.array[j*3+1]+=b.vel[j][1]*dt;bp.array[j*3+2]+=b.vel[j][2]*dt;b.vel[j][1]-=7*dt;b.vel[j][0]*=.985;b.vel[j][2]*=.985;}
  bp.needsUpdate=true;b.pts.material.opacity=Math.max(0,b.life);if(b.life<=0){scene.remove(b.pts);bursts.splice(i,1);}}
 if(fxFlood.visible)fxFlood.position.y=.45+Math.sin(t*1.4)*.2;
 if(fxCrowd.visible)fxCrowd.position.y=Math.abs(Math.sin(t*5))*.35;
 if(fxTruck.visible){fxTruck.position.x+=dt*26;if(fxTruck.position.x>95)fxTruck.position.x=-95;}
 applyDayNight(t);renderer.render(scene,camera);}
window.__scene=scene;animate();
}
</script></body></html>`);});
app.get('/api/health',(req,res)=>{res.json({ok:true,uptime:process.uptime(),time:new Date().toISOString()});});
app.get('/api/time',(req,res)=>{const now=new Date();res.json({beijing:beijingTime(now),utc:now.toISOString()});});
app.listen(port,()=>{console.log('sxltx-container listening on port '+port);});
