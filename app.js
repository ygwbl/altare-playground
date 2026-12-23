const express = require('express');
const app = express();
const port = process.env.PORT || 3000;
function beijingTime(date){return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date);}
app.get('/',(req,res)=>{res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>青云仕途 · 职务职级并行 | sxltx 的小服务器</title><style>
*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%;overflow:hidden}
body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC","Segoe UI",sans-serif;color:#f4f8ff;background:linear-gradient(180deg,#0a1e42,#123a6e);-webkit-font-smoothing:antialiased;touch-action:none}
#scene{position:fixed;inset:0;display:block;cursor:grab}#scene:active{cursor:grabbing}
.glass{background:linear-gradient(150deg,rgba(13,38,76,.74),rgba(10,24,52,.6));border:1px solid rgba(160,200,255,.38);box-shadow:0 18px 50px rgba(2,10,30,.45),inset 0 1px 0 rgba(255,255,255,.22);backdrop-filter:blur(16px) saturate(1.35);-webkit-backdrop-filter:blur(16px) saturate(1.35);border-radius:20px}
#title{position:fixed;left:18px;top:18px;z-index:5;padding:14px 18px;pointer-events:none;max-width:calc(100vw - 36px)}
#title h1{font-size:clamp(27px,4.2vw,42px);letter-spacing:.1em;font-weight:850;display:flex;align-items:center;gap:12px;text-shadow:0 3px 18px rgba(0,0,0,.45)}
.redbar{width:9px;height:40px;border-radius:5px;background:linear-gradient(180deg,#e8483f,#b81f1a);box-shadow:0 6px 16px rgba(200,40,35,.55)}
#title p{margin-top:4px;font-size:12px;letter-spacing:.13em;opacity:.9}
#rankBadge{display:inline-flex;margin-top:10px;padding:7px 15px;border-radius:999px;background:linear-gradient(120deg,rgba(200,40,35,.88),rgba(150,25,22,.88));border:1px solid rgba(255,210,200,.55);font-size:13.5px;font-weight:800;letter-spacing:.03em;box-shadow:0 8px 22px rgba(180,30,28,.4)}
#clockBox{position:fixed;right:18px;top:18px;z-index:5;padding:12px 17px;text-align:right;pointer-events:none}
#clock{font-size:clamp(21px,3vw,31px);font-weight:800;font-variant-numeric:tabular-nums}
#date{font-size:12px;opacity:.88;margin-top:2px}
#era{margin-top:6px;font-size:14px;color:#ffd98a;font-weight:800;letter-spacing:.1em}
#stats{position:fixed;left:18px;top:204px;z-index:5;padding:14px 16px;width:248px}
#stats h3{font-size:13.5px;letter-spacing:.3em;color:#ffd98a;margin-bottom:9px;display:flex;justify-content:space-between;align-items:center}
#reset{font-size:11px;letter-spacing:0;color:#eaf2ff;background:rgba(255,255,255,.12);border:1px solid rgba(200,220,255,.45);border-radius:99px;padding:3px 10px;cursor:pointer;font-family:inherit}
.stat{display:grid;grid-template-columns:52px 1fr 40px;align-items:center;gap:7px;font-size:12.5px;margin:6.5px 0}
.track{height:7.5px;border-radius:99px;background:rgba(255,255,255,.16);overflow:hidden}
.fill{height:100%;border-radius:99px;transition:width .7s cubic-bezier(.22,1,.36,1)}
#goal{margin-top:10px;font-size:11.5px;line-height:1.65;opacity:.95;border-top:1px solid rgba(255,217,138,.32);padding-top:8px}
#bottom{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:6;display:flex;gap:9px;padding:10px;border-radius:999px;max-width:calc(100vw - 16px)}
.act{border:1px solid rgba(180,210,255,.5);cursor:pointer;color:#f4f8ff;font:inherit;font-weight:800;font-size:14.5px;padding:11px 18px;border-radius:999px;background:linear-gradient(150deg,rgba(30,90,170,.92),rgba(16,52,110,.92));box-shadow:0 10px 24px rgba(4,20,55,.45),inset 0 1px 0 rgba(255,255,255,.35);transition:transform .25s cubic-bezier(.22,1,.36,1);white-space:nowrap}
.act:hover{transform:translateY(-3px)}.act:active{transform:scale(.95)}
.act.red{background:linear-gradient(150deg,#e8483f,#b81f1a);border-color:rgba(255,205,195,.6)}
#links{position:fixed;right:18px;bottom:20px;z-index:5;padding:10px 14px;font-size:12px;line-height:1.85;border-radius:16px}
#links a{color:#dbeaff;text-decoration:none;font-weight:650}#links a:hover{text-decoration:underline;text-underline-offset:3px}
#hint{position:fixed;right:18px;top:148px;z-index:4;padding:8px 13px;font-size:12px;border-radius:999px;pointer-events:none}
#tip{position:fixed;z-index:7;pointer-events:none;padding:7px 14px;border-radius:999px;font-size:13px;font-weight:750;background:rgba(8,24,52,.88);border:1px solid rgba(255,217,138,.65);opacity:0;transition:opacity .18s;transform:translate(-50%,-140%)}
#toast{position:fixed;left:50%;top:100px;transform:translate(-50%,-14px);z-index:9;padding:11px 22px;border-radius:999px;font-weight:750;font-size:14.5px;opacity:0;pointer-events:none;transition:all .45s cubic-bezier(.22,1,.36,1);white-space:nowrap;max-width:94vw;overflow:hidden;text-overflow:ellipsis}
#toast.show{opacity:1;transform:translate(-50%,0)}
#modal{position:fixed;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(4,14,36,.46);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);padding:14px}
#modal.show{display:flex}
#card{width:min(600px,95vw);max-height:90vh;overflow:auto;padding:32px 34px 26px;color:#16283f;background:linear-gradient(170deg,#ffffff,#eef4fc);border-radius:26px;box-shadow:0 34px 84px rgba(0,8,30,.55);position:relative;animation:pop .5s cubic-bezier(.22,1.35,.36,1)}
#card:before{content:"";position:absolute;left:0;top:0;bottom:0;width:9px;background:linear-gradient(180deg,#e8483f,#b81f1a)}
@keyframes pop{from{transform:scale(.86) translateY(34px);opacity:0}}
#cardTag{display:inline-block;background:#123a6e;color:#dbeaff;font-size:12px;letter-spacing:.28em;padding:5px 13px 5px 16px;border-radius:999px;font-weight:750}
#cardTitle{font-size:27px;letter-spacing:.04em;margin:13px 0 9px;color:#0d2a52}
#cardText{font-size:15px;line-height:1.85;color:#33475e}
#cardBody{font-size:13.5px;line-height:1.75;color:#33475e}
#choices{margin-top:21px;display:grid;gap:10px}
.choice{text-align:left;cursor:pointer;font:inherit;font-size:14.5px;font-weight:750;color:#173a63;padding:14px 17px;border-radius:15px;border:1.5px solid rgba(30,90,170,.35);background:#fff;box-shadow:0 6px 16px rgba(20,60,120,.09);transition:all .25s cubic-bezier(.22,1,.36,1)}
.choice:hover{background:linear-gradient(120deg,#1e5aaa,#123a6e);color:#fff;transform:translateX(6px)}
.sysrow{display:grid;grid-template-columns:104px 1fr 36px;gap:8px;align-items:center;margin:5px 0;font-size:13px}
.systrack{height:8px;border-radius:99px;background:#dde7f2;overflow:hidden}.sysfill{height:100%;border-radius:99px}
.panelh{font-weight:850;color:#0d2a52;margin:16px 0 7px;font-size:15px;letter-spacing:.08em}
.reddoc{text-align:center;border:2px solid #c81e1e;border-radius:8px;padding:22px 18px;background:#fffaf2}
.reddoc .rh{color:#c81e1e;font-size:25px;font-weight:900;letter-spacing:.35em;border-bottom:3px double #c81e1e;padding-bottom:12px;margin-bottom:14px}
.seal{display:inline-block;margin-top:14px;color:#c81e1e;border:2.5px solid #c81e1e;border-radius:6px;padding:7px 12px;font-weight:900;letter-spacing:.25em;transform:rotate(-4deg)}
#fallback{position:fixed;inset:0;z-index:3;display:none;align-items:center;justify-content:center;text-align:center;padding:24px;font-size:17px;line-height:2}
@media(max-width:1140px){#links,#hint{display:none}}
@media(max-width:760px){#stats{top:auto;bottom:88px;left:10px;width:204px;padding:10px 12px}.stat{font-size:11.5px;margin:4.5px 0;grid-template-columns:46px 1fr 34px}#goal{display:none}#title{left:10px;top:10px;padding:9px 12px}#title p{display:none}.redbar{height:28px}#clockBox{right:10px;top:10px;padding:8px 11px}#date{display:none}.act{font-size:12.5px;padding:9px 11px}#bottom{gap:6px;padding:7px;bottom:11px}#card{padding:26px 20px 20px}}
</style></head><body>
<canvas id="scene"></canvas>
<div id="fallback"><div>🏙️ 3D 城市加载失败（CDN 不可达）<br>请检查网络后刷新；下方按钮的体制模拟玩法仍可继续。</div></div>
<header id="title" class="glass"><h1><span class="redbar"></span>青云仕途<span style="font-size:.42em;letter-spacing:.18em;opacity:.9">职务职级并行</span></h1><p>双轨并行 · 四套班子互相牵制 · sxltx 的小服务器</p><span id="rankBadge">🏛️ 科员 · 一级科员</span></header>
<div id="clockBox" class="glass"><div id="clock">--:--:--</div><div id="date">北京时间</div><div id="era">2026 年 · 一季度</div></div>
<div id="hint" class="glass">🖱️ 拖动旋转 · 滚轮缩放 · 点击建筑办事</div>
<aside id="stats" class="glass"><h3>干部档案<button id="reset">重置</button></h3><div id="statRows"></div><div id="goal"></div></aside>
<nav id="bottom" class="glass"><button class="act" id="btnGov">📋 处理政务</button><button class="act" id="btnBiz">🏭 经营辖区</button><button class="act" id="btnSys">🕸️ 关系图谱</button><button class="act red" id="btnUp">⬆️ 双轨晋升</button></nav>
<aside id="links" class="glass"><a href="https://sxltx-app.go.altare.global" target="_blank" rel="noopener">松屿微动落地页 ↗</a><br><a href="https://blog.hlat.xyz" target="_blank" rel="noopener">纸境工坊博客 ↗</a><br>微信搜索「松屿微动」免费跟练</aside>
<div id="tip"></div><div id="toast" class="glass"></div>
<div id="modal"><div id="card"><span id="cardTag">政务</span><h2 id="cardTitle"></h2><p id="cardText"></p><div id="cardBody"></div><div id="choices"></div></div></div>
<script>
/* 领导职务层次（封顶省部级正职，国家级为传说结局） */
var DUTY=[['办事员','科室办事员','科室','科室'],['科员','科室科员','科室','科室'],['乡科级副职','副镇长 / 县局副局长','乡镇','乡镇（正科级）'],['乡科级正职','乡镇党委书记 / 县局局长','乡镇','乡镇（正科级）'],['县处级副职','副县长 / 市局副局长','县直部门','县/区（正处级）'],['县处级正职','县委书记 / 市局局长','县','县/区（正处级）'],['厅局级副职','副市长 / 省厅副厅长','市直部门','地级市（正厅级）'],['厅局级正职','市委书记 / 省厅厅长','地级市','地级市（正厅级）'],['省部级副职','副省长 / 部委副部长','省直部门','省（正部级）'],['省部级正职','省委书记 / 部长','省','省（正部级）']];
/* 综合管理类职级序列 12 级 + 晋升下一级所需年限 */
var GRADE=['二级科员','一级科员','四级主任科员','三级主任科员','二级主任科员','一级主任科员','四级调研员','三级调研员','二级调研员','一级调研员','二级巡视员','一级巡视员'];
var GRADE_YEARS=[2,2,2,2,2,2,2,2,3,4,4];
var GRADE_QUOTA=['—','—','60%','50%','40%','30%','25%','20%','15%','12%','8%','5%'];
var DUTY_YEARS=[2,2,2,3,2,3,2,3,3];
var AGE_LINE={3:45,4:50,5:55,6:58,7:60,8:62,9:65};
var PHASES=['一季度 · 部署工作','二季度 · 推进项目','三季度 · 迎接检查','四季度 · 年终考核'];
function fresh(){return{duty:1,grade:1,m:0,p:56,c:84,h:82,n:32,s:320,party:58,gov:58,npc:56,cppcc:55,disc:18,org:58,boss:56,biz:54,media:24,cadre:60,pet:22,corrupt:0,park:1,shop:1,school:0,hospital:0,metro:0,year:2026,q:0,tenureDQ:6,tenureGQ:6,age:26,excellent:0,lastGrade:'称职',over:0,rivals:[{name:'李建国',duty:1,grade:2,m:14},{name:'王秀英',duty:1,grade:1,m:6},{name:'张明远',duty:2,grade:2,m:22}]};}
var S=fresh();
try{var sv=JSON.parse(localStorage.getItem('qingyunDual')||'null');if(sv&&typeof sv.duty==='number'&&sv.rivals)S=sv;}catch(e){}
function persist(){try{localStorage.setItem('qingyunDual',JSON.stringify(S));}catch(e){}}
function need(){return (S.duty+1)*42;}
var NAMES={m:'政绩',p:'群众满意',c:'清廉',h:'健康',n:'人脉',s:'财政',party:'党委支持',gov:'政府执行',npc:'人大监督',cppcc:'政协协商',disc:'纪委关注',org:'组织评价',boss:'上级满意',biz:'营商环境',media:'舆情热度',cadre:'干部士气',pet:'信访量'};
var BAD={disc:1,media:1,pet:1};
var EVENTS=[
['信访维稳','老旧厂区职工集体上访，诉求三页纸。党委要求稳住，媒体已经在门口架起了机器。',[['亲自接访，逐条落实',{m:13,p:12,pet:-14,party:5,media:-8,h:-4},'群众代表说：这回是真办事。'],['让保安劝返，压下舆情',{p:-11,pet:12,media:14,c:-2,party:-4},'人散了，短视频先火了。']]],
['招商引资','新能源龙头考察选址，隔壁市土地政策更优惠。企业看重的是营商环境与政府信用。',[['带队谈配套，承诺全程代办',{m:15,s:110,biz:11,boss:6,gov:5,h:-4},'项目签约落地，上了省台新闻。'],['土地低价出让抢项目',{s:150,m:9,p:-7,disc:11,npc:-6,c:-4},'项目来了，纪委的目光也来了。']]],
['大拆大建','新区规划要连片拆迁，政绩来得快，但补偿谈判难、财政压力大，人大代表已有意见。',[['依法征收，补偿足额到位',{m:13,p:5,s:-130,npc:6,pet:-5},'拆得慢些，却没人上访。'],['强力推进，限期清零',{m:19,p:-14,pet:16,media:12,disc:8,s:-70},'新区起来了，信访量也起来了。']]],
['环保督查','中央环保督察进驻，有人举报工业园夜间偷排。企业是纳税大户，动它伤财政。',[['连夜暗访，依法关停整改',{m:15,c:8,p:10,biz:-6,s:-45,party:5},'督察反馈点名表扬整改力度。'],['提前打招呼应付检查',{c:-14,disc:15,media:8,m:3},'检查过关，河水还是那个颜色。']]],
['舆情应对','「窗口办事难」视频冲上热搜，宣传部建议冷处理，群众却在等一个说法。',[['公开致歉，直播整改回访',{m:12,p:13,media:-13,cadre:4,gov:6},'舆情反转，网友夸有担当。'],['删帖控评，追查拍摄者',{p:-13,media:16,c:-5,party:-5},'帖子删了，截图满天飞。']]],
['巡视巡察','巡视组进驻，谈话名单里有你分管领域的干部。组织部提醒：如实汇报。',[['主动汇报问题，配合整改',{c:11,m:10,org:8,disc:-9,cadre:-3},'巡视反馈：政治生态明显好转。'],['私下打听谈话内容',{c:-13,disc:14,org:-8,n:-5},'打听的人被记了一笔。']]],
['干部人事','一个科长岗位空缺：党委力推的老同志资历深，政府这边更看好年轻业务骨干。',[['按程序民主推荐、组织考察',{party:6,org:9,cadre:8,m:6,n:-3},'程序走得正，谁也说不出闲话。'],['私下定调，照顾关系户',{n:9,c:-11,cadre:-11,disc:9,org:-6},'人情还了，干部队伍寒了心。']]],
['预算审查','人大常委会审议预算，代表们对三公经费和形象工程支出追问得很细。',[['逐项说明，压减三公',{npc:12,c:7,s:35,m:7,cadre:-3},'预算高票通过，代表们点头称是。'],['含糊其辞，蒙混过关',{npc:-12,disc:8,media:6,m:2},'质询函随后就到了。']]],
['政协提案','政协委员联名提案：老旧小区加装电梯。政协主席亲自督办，群众盼了多年。',[['列入民生实事，财政补贴',{cppcc:12,p:13,m:12,s:-75,pet:-6},'电梯装好，老人们送来感谢信。'],['回复「积极研究」拖一拖',{cppcc:-10,p:-7,m:1},'提案办复率被通报批评。']]],
['安全生产','化工厂储罐区发现隐患，企业是纳税大户，负责人拍胸脯说绝对没问题。',[['责令停产整改，专家复核',{m:13,p:8,c:5,s:-40,biz:-4,gov:5},'隐患消除，半年后更显果断。'],['睁一只眼闭一只眼',{s:55,c:-12,disc:11,p:-4},'锦旗送来了，看着心虚。']]],
['上级调研','上级领导下周调研，点名要看产业园和乡村振兴示范点。迎检路线还没定。',[['实事求是，亮点短板都汇报',{boss:11,org:6,m:9,h:-4,cadre:3},'领导说：不遮掩，是干实事的。'],['打造盆景，安排好群众演员',{boss:5,m:6,c:-8,media:9,p:-5},'调研很顺利，群众在网上说了实话。']]],
['反腐倡廉','纪委转来线索：分管副职收受企业礼金。动他伤人脉与干部士气，不动则清廉受损。',[['支持纪委查办，公开通报',{c:13,disc:-11,party:7,n:-8,cadre:-5,m:9},'风气为之一振，干部们私下服气。'],['内部批评，压下线索',{n:7,c:-13,disc:16,party:-5},'线索压下了，纪委的本子上记下了。']]]];
var QUIZ=[
['我国的根本政治制度是？',['人民代表大会制度','多党合作制度','民族区域自治制度'],0],
['县处级正职对应的职级约为？',['四级调研员','二级调研员','一级巡视员'],1],
['一级调研员晋升二级巡视员需任职满几年？',['2年','3年','4年'],2],
['「三重一大」事项必须经什么决策？',['一把手拍板','集体讨论决定','办公室主任决定'],1],
['公务员年度考核等次不包括？',['优秀','称职','及格'],2],
['纪委监委合署办公体现的是？',['党内监督与国家监察统一','机构精简','财政节约'],0],
['数列 2,6,12,20,30 的下一个数是？',['40','42','44'],1],
['逻辑题：所有A都是B，有些B是C，则？',['所有A都是C','有些A可能是C','没有A是C'],1],
['我国最高国家权力机关是？',['国务院','全国人民代表大会','最高人民法院'],1],
['乡镇的机构规格是？',['正科级','正处级','正厅级'],0],
['人大对政府预算行使的是什么权？',['审查批准权','经营权','司法权'],0],
['干部选拔任用的根本原则是？',['论资排辈','党管干部','唯票数论'],1]];
var AMBIENT=[['🎉 重大项目落地签约，财政增收！',{s:85,m:6,biz:5}],['📺 央视报道本地治理经验。',{m:8,p:6,media:-5,boss:5}],['🌧️ 暴雨积水，抢险支出增加。',{s:-45,p:-3,pet:4}],['🏆 上级调研组给予肯定。',{m:7,boss:8,org:5}],['📢 自媒体曝光窗口作风问题。',{media:13,p:-5,gov:-4}],['🏥 医保报销比例上调。',{p:8,s:-35,cppcc:4}]];
function clamp(){['p','c','h','n','party','gov','npc','cppcc','disc','org','boss','biz','media','cadre','pet'].forEach(function(k){S[k]=Math.max(0,Math.min(100,Math.round(S[k])));});S.s=Math.max(0,Math.round(S.s));S.m=Math.max(0,Math.round(S.m));}
function effText(e){var out=[];for(var k in e)out.push(NAMES[k]+(e[k]>0?'+':'')+e[k]);return out.join(' · ');}
function toast(msg){var el=document.getElementById('toast');el.textContent=msg;el.classList.add('show');clearTimeout(el._t);el._t=setTimeout(function(){el.classList.remove('show');},3800);}
function apply(e,silent){for(var k in e){S[k]+=e[k];if(k==='c'&&e[k]<0)S.corrupt+=(-e[k]);}clamp();hud();persist();if(!silent)toast(effText(e));checkFate();}
function ending(title,text){if(S.over)return;S.over=1;persist();showCard('结 局',title,text,[{label:'🔄 重新开始仕途',fn:function(){S=fresh();hud();persist();toast('🌱 新人报到，科员 · 一级科员');}},{label:'👀 留下来看看这座城市',fn:function(){}}]);}
function checkFate(){if(S.over)return;
 if(S.disc>=100||S.c<=0){ending('落马','纪委监委立案审查调查。通报写道：理想信念丧失，纪法底线失守。曾经的办公室，如今贴上了封条。');return;}
 if(S.age>=60){ending(S.duty>=7?'封疆大吏，荣退':'平稳退休','到龄退休。欢送会上，老同事们说起这些年的事，你端着茶杯笑了笑——这一程，无愧于心。');}}
var STATUI=[['m','政绩','#ffd98a,#e8483f'],['p','群众满意','#7fe0a8,#1e9e6a'],['c','清廉','#a8d8ff,#2e7fd9'],['boss','上级满意','#d3b8ff,#7b4fd0'],['disc','纪委关注','#ffb3c2,#c81e1e'],['s','财政','#ffe9a8,#e0a51e'],['h','健康','#ffc4a3,#e86a3f'],['n','人脉','#b8e6ff,#3f7fd0']];
function hud(){var d=DUTY[S.duty];document.getElementById('rankBadge').textContent='🏛️ 职务 '+d[0]+'（'+d[1]+'）· 职级 '+GRADE[S.grade]+' · 主政'+d[2];
 document.getElementById('statRows').innerHTML=STATUI.map(function(u){var v=S[u[0]],w=u[0]==='m'?Math.min(100,v/Math.max(1,need())*100):u[0]==='s'?Math.min(100,v/12):v;
  return '<div class="stat"><span>'+u[1]+'</span><div class="track"><div class="fill" style="width:'+w+'%;background:linear-gradient(90deg,'+u[2]+')"></div></div><b>'+v+'</b></div>';}).join('');
 document.getElementById('era').textContent=S.year+' 年 · '+PHASES[S.q];
 var nextD=S.duty<9?'职务→'+DUTY[S.duty+1][0]+'：任职满'+DUTY_YEARS[S.duty]+'年（现'+(S.tenureDQ/4).toFixed(1)+'）· 政绩'+need()+'（现'+S.m+'）':'职务已至省部级正职（国家级为传说结局）';
 var nextG=S.grade<11?'职级→'+GRADE[S.grade+1]+'：任职满'+GRADE_YEARS[S.grade]+'年（现'+(S.tenureGQ/4).toFixed(1)+'）· 职数比例'+GRADE_QUOTA[S.grade+1]:'职级已至一级巡视员';
 document.getElementById('goal').innerHTML='年龄 '+S.age+' · 机构规格 '+d[3]+' · 考核优秀 '+S.excellent+' 次<br>'+nextD+'<br>'+nextG;
 if(window.__cityRefresh)window.__cityRefresh();}
function showCard(tag,title,text,choices,bodyHtml){document.getElementById('cardTag').textContent=tag;document.getElementById('cardTitle').textContent=title;document.getElementById('cardText').textContent=text||'';document.getElementById('cardBody').innerHTML=bodyHtml||'';var box=document.getElementById('choices');box.innerHTML='';choices.forEach(function(ch){var b=document.createElement('button');b.className='choice';b.textContent=ch.label;b.onclick=function(){document.getElementById('modal').classList.remove('show');ch.fn();};box.appendChild(b);});document.getElementById('modal').classList.add('show');}
var lastEvent=-1;
function govEvent(){var i;do{i=Math.floor(Math.random()*EVENTS.length);}while(i===lastEvent);lastEvent=i;var ev=EVENTS[i];
 showCard('政 务 · '+PHASES[S.q],ev[0],ev[1],ev[2].map(function(c){return{label:c[0]+'　（'+effText(c[1])+'）',fn:function(){apply(c[1]);setTimeout(function(){toast(c[2]);},950);}};}));}
function fiscal(){var tax=30+S.park*28+S.shop*20,transfer=70+S.duty*45;var spend=80+S.park*14+S.pet+22;return{tax:tax,transfer:transfer,spend:spend,net:tax+transfer-spend};}
function bizCard(){showCard('经 营','经营辖区 · 产业园Lv.'+S.park+' 商业街Lv.'+S.shop,'财政是治理的底气，但每一笔收入都有代价：税收靠营商环境，土地出让来钱快却惹纪委与群众关注。',[
 {label:'🏭 招商引资（财政+'+(45+S.park*26)+' 政绩+5 营商+4）',fn:function(){apply({s:45+S.park*26,m:5,biz:4,n:3});burst3D(48,26,12);}},
 {label:'🧾 商业街收税（财政+'+(28+S.shop*19)+' 群众-1）',fn:function(){apply({s:28+S.shop*19,p:-1});burst3D(-46,20,10);}},
 {label:'🏗️ 土地出让（财政+170 群众-6 纪委关注+9 人大-4）',fn:function(){apply({s:170,p:-6,disc:9,npc:-4,pet:5});burst3D(30,24,34);}},
 {label:'⬆️ 升级产业园（财政-'+(130*S.park)+'）',fn:function(){var c=130*S.park;if(S.s<c){toast('💸 财政不足，人大不会批这个预算');return;}S.s-=c;S.park++;apply({m:10,biz:5});toast('🏭 产业园升至 Lv.'+S.park);burst3D(48,30,12);}},
 {label:'🛍️ 升级商业街（财政-'+(95*S.shop)+'）',fn:function(){var c=95*S.shop;if(S.s<c){toast('💸 财政不足');return;}S.s-=c;S.shop++;apply({p:6,m:6,biz:4});toast('🛍️ 商业街升至 Lv.'+S.shop);burst3D(-46,24,10);}}]);}
function civicCard(){showCard('民 生','民生工程建设','学校、医院、地铁是群众获得感最强的工程，也是人大代表、政协委员盯得最紧的账。',[
 {label:(S.school?'🎓 扩建学校':'🎓 建学校')+'（财政-'+(S.school?150:180)+'）',fn:function(){var c=S.school?150:180;if(S.s<c){toast('💸 财政不足');return;}S.s-=c;S.school=1;apply({p:12,m:12,cppcc:5,pet:-5});burst3D(-46,26,-34);}},
 {label:(S.hospital?'🏥 扩建医院':'🏥 建医院')+'（财政-'+(S.hospital?170:200)+'）',fn:function(){var c=S.hospital?170:200;if(S.s<c){toast('💸 财政不足');return;}S.s-=c;S.hospital=1;apply({p:12,m:11,h:5,cppcc:4});burst3D(48,26,-34);}},
 {label:(S.metro?'🚇 地铁延伸':'🚇 修地铁')+'（财政-'+(S.metro?220:260)+'）',fn:function(){var c=S.metro?220:260;if(S.s<c){toast('💸 财政不足');return;}S.s-=c;S.metro=1;apply({p:14,m:16,biz:6,disc:4});burst3D(18,20,34);}}]);}
function sysBar(k){var v=S[k],col=BAD[k]?(v>65?'#e8483f':v>40?'#f2a03d':'#1e9e6a'):(v>65?'#1e9e6a':v>40?'#f2a03d':'#e8483f');
 return '<div class="sysrow"><span>'+NAMES[k]+'</span><div class="systrack"><div class="sysfill" style="width:'+v+'%;background:'+col+'"></div></div><b>'+v+'</b></div>';}
function sysPanel(){var f=fiscal();var board=S.rivals.map(function(r){return{name:r.name,duty:r.duty,grade:r.grade,m:r.m,you:false};}).concat([{name:'你',duty:S.duty,grade:S.grade,m:S.m,you:true}]).sort(function(a,b){return b.duty-a.duty||b.grade-a.grade||b.m-a.m;});
 var html='<div class="panelh">职务职级档案</div>职务：<b>'+DUTY[S.duty][0]+'</b>（'+DUTY[S.duty][1]+'，任职 '+(S.tenureDQ/4).toFixed(1)+' 年）<br>职级：<b>'+GRADE[S.grade]+'</b>（任职 '+(S.tenureGQ/4).toFixed(1)+' 年）· 机构规格：'+DUTY[S.duty][3]+'<br>对应关系：乡科级副职≈四级主任科员 · 乡科级正职≈二级主任科员 · 县处级副职≈四级调研员 · 县处级正职≈二级调研员 · 厅局级副职≈二级巡视员 · 厅局级正职≈一级巡视员'
 +'<div class="panelh">四套班子</div>'+['party','gov','npc','cppcc'].map(sysBar).join('')
 +'<div class="panelh">监督与组织</div>'+['disc','org','boss','cadre'].map(sysBar).join('')
 +'<div class="panelh">社会面</div>'+['p','biz','media','pet'].map(sysBar).join('')
 +'<div class="panelh">财政收支（年度测算）</div>税收 '+f.tax+' + 转移支付 '+f.transfer+' − 支出（民生/基建/维稳/三公）'+f.spend+' = <b>'+(f.net>=0?'+':'')+f.net+'</b>'+(f.net<0?'　⚠️ 赤字将招致人大质询与审计':'')
 +'<div class="panelh">同级竞争者（抢职数/岗位）</div>'+board.map(function(r,i){return (i+1)+'. '+(r.you?'<b>你</b>':r.name)+' — 职务 '+DUTY[r.duty][0]+' · 职级 '+GRADE[r.grade]+' · 政绩 '+r.m;}).join('<br>')
 +'<div class="panelh">考核</div>年龄 '+S.age+' · 年度考核优秀 '+S.excellent+' 次 · 上年考核：'+S.lastGrade;
 showCard('关 系 图 谱','互相相应 · 互相牵制','',[
 {label:'📨 向主要领导汇报工作（上级+7 组织+3 健康-3）',fn:function(){apply({boss:7,org:3,h:-3});}},
 {label:'🗳️ 召开民主测评（组织+5 干部士气+4 群众+3）',fn:function(){apply({org:5,cadre:4,p:3});}},
 {label:'📚 干部理论学习（清廉+5 组织+3 纪委关注-3）',fn:function(){apply({c:5,org:3,h:-2,disc:-3});}},
 {label:'🌊 辞职下海（结局）',fn:function(){ending('辞职下海','你递交了辞呈。多年后企业上市敲钟，你站在台上，想起当年那间办公室，笑了笑。');}},
 {label:'↩️ 返回',fn:function(){}}],html);}
function quizDuty(){var q=QUIZ[Math.floor(Math.random()*QUIZ.length)];
 showCard('组织考察','任前考察谈话',q[0],q[1].map(function(opt,i){return{label:'ABC'[i]+'. '+opt,fn:function(){
  if(i===q[2])promoteDuty();
  else{apply({org:-5,h:-3});setTimeout(function(){toast('😅 考察答题未过，正确答案是「'+q[1][q[2]]+'」，组织决定暂缓任用');},950);}}};}));}
function promoteDuty(){S.duty++;S.tenureDQ=0;clamp();hud();persist();celebrate();
 var d=DUTY[S.duty];
 var doc='<div class="reddoc"><div class="rh">任 命 书</div>经民主推荐、组织考察、讨论决定并任前公示无异议，<br>兹任命你为 <b>'+d[1]+'</b>（'+d[0]+'），主政'+d[2]+'。<br>机构规格：'+d[3]+'。望恪尽职守，清正廉洁。<br><span class="seal">组织部印</span></div>';
 showCard('红 头 文 件','职务任命','',[{label:'🏛️ 接受任命，赴任履职',fn:function(){toast('🎉 荣升'+d[0]+' · '+d[1]);
   if(S.duty>=9)setTimeout(function(){ending('封疆大吏','从科员到省部级正职，一路如履薄冰又问心无愧。国家级，只存在于传说之中。');},1400);}}],doc);}
function dutyRoute(){if(S.duty>=9){toast('👑 已至省部级正职，国家级是传说结局');return;}
 var miss=[];if(S.tenureDQ<DUTY_YEARS[S.duty]*4)miss.push('任职年限还差 '+((DUTY_YEARS[S.duty]*4-S.tenureDQ)/4).toFixed(1)+' 年');
 if(S.m<need())miss.push('政绩还差 '+(need()-S.m));if(S.org<60)miss.push('组织评价需≥60（现'+S.org+'）');
 if(S.boss<55)miss.push('上级满意需≥55（现'+S.boss+'）');if(S.disc>=70)miss.push('纪委关注过高（'+S.disc+'）');
 if(S.p<45)miss.push('群众满意需≥45');if(S.c<35)miss.push('清廉需≥35');
 var line=AGE_LINE[S.duty+1];if(line&&S.age>line)miss.push('年龄已过'+DUTY[S.duty+1][0]+'红线（'+line+'岁），建议走职级线');
 if(miss.length){toast('📋 提任条件未满足：'+miss.join('；'));return;}
 showCard('职务晋升','提任'+DUTY[S.duty+1][0],'程序：民主推荐 → 组织考察 → 讨论决定 → 任前公示。职务晋升有权有责，辖区与机构规格随之升级，但纪委与舆情的目光也会更紧。',[
 {label:'🗳️ 进入民主推荐与组织考察',fn:quizDuty},{label:'↩️ 再沉淀沉淀',fn:function(){}}]);}
function gradeRoute(){if(S.grade>=11){toast('🏅 职级已至一级巡视员，待遇封顶');return;}
 var miss=[];if(S.tenureGQ<GRADE_YEARS[S.grade]*4)miss.push('任职年限还差 '+((GRADE_YEARS[S.grade]*4-S.tenureGQ)/4).toFixed(1)+' 年（'+GRADE[S.grade]+'晋升需满'+GRADE_YEARS[S.grade]+'年）');
 if(S.lastGrade==='不称职'||S.lastGrade==='基本称职')miss.push('年度考核需称职以上（上年：'+S.lastGrade+'）');
 if(S.disc>=75)miss.push('纪委关注过高，暂缓晋升');
 if(miss.length){toast('📋 职级晋升条件未满足：'+miss.join('；'));return;}
 var ahead=S.rivals.filter(function(r){return r.grade>S.grade||(r.grade===S.grade&&r.m>S.m);}).length;
 var prob=.62+S.org/250-ahead*.09+(S.excellent>0?.08:0);
 if(Math.random()>prob){apply({org:2},true);toast('📋 本年度'+GRADE[S.grade+1]+'职数已满（比例'+GRADE_QUOTA[S.grade+1]+'），同僚竞争激烈，明年再报');return;}
 S.grade++;S.tenureGQ=0;var raise=18+S.grade*7;apply({s:raise,h:3,cadre:2},true);hud();persist();burst3D(0,38,-38);
 showCard('职级晋升','待遇提升通知','经组织审核，你晋升为'+GRADE[S.grade]+'。职级升了，工资待遇与职级工资档次相应提升（财政补贴 +'+raise+'），但不增加领导职数、无新增实权——岁月静好，继续沉淀。',[{label:'🏅 接受晋升（躺平也是一种智慧）',fn:function(){toast('🏅 职级晋升：'+GRADE[S.grade]);}}]);}
function tryPromote(){if(S.over){toast('仕途已落幕，可在结局卡片重新开始');return;}
 var body='<div class="panelh">当前双轨</div>职务：<b>'+DUTY[S.duty][0]+'</b>（'+DUTY[S.duty][1]+'，任职 '+(S.tenureDQ/4).toFixed(1)+' 年）<br>职级：<b>'+GRADE[S.grade]+'</b>（任职 '+(S.tenureGQ/4).toFixed(1)+' 年）· 年龄 '+S.age+' · 考核优秀 '+S.excellent+' 次<br>职务线：拼搏升官，有权有责，辖区扩张（科室→乡镇→县→地级市→省）。<br>职级线：按年限+考核+职数晋升，待遇涨、无实权，适合躺平沉淀。';
 showCard('双轨并行','选择晋升路线','',[
 {label:'🏛️ 职务晋升 → '+(S.duty<9?DUTY[S.duty+1][0]:'已封顶'),fn:dutyRoute},
 {label:'🏅 职级晋升 → '+(S.grade<11?GRADE[S.grade+1]:'已封顶'),fn:gradeRoute},
 {label:'↩️ 返回',fn:function(){}}],body);}
document.getElementById('btnGov').onclick=govEvent;
document.getElementById('btnBiz').onclick=bizCard;
document.getElementById('btnSys').onclick=sysPanel;
document.getElementById('btnUp').onclick=tryPromote;
document.getElementById('reset').onclick=function(){showCard('档 案','重置仕途','确定清空档案、从科员重新开始吗？',[{label:'🔄 确定重置',fn:function(){S=fresh();hud();persist();toast('🌱 新人报到，科员 · 一级科员');}},{label:'🏛️ 继续奋斗',fn:function(){}}]);};
function bjHour(){try{return parseInt(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hour12:false}).format(new Date()),10)%24;}catch(e){return new Date().getHours();}}
function tickClock(){var now=new Date();document.getElementById('clock').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now);document.getElementById('date').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'}).format(now)+' · 北京时间';}
tickClock();setInterval(tickClock,1000);hud();
setTimeout(function(){toast('🏛️ 新人报到！职务与职级双轨并行：点政府大楼处理政务，平衡各方关系，一步步晋升吧');},900);
function annual(){var score=S.m*.3+S.p*.22+S.org*.2+S.boss*.18-S.disc*.25-S.pet*.15+10;
 var grade=score>66?'优秀':score>48?'称职':score>32?'基本称职':'不称职';S.lastGrade=grade;
 if(grade==='优秀'){S.excellent++;apply({org:6,boss:5},true);}else if(grade==='称职')apply({org:2},true);
 else if(grade==='基本称职')apply({org:-6,boss:-4},true);else apply({org:-13,boss:-9,party:-6},true);
 var f=fiscal();S.s+=f.net;var deficit=S.s<0;S.s=Math.max(0,S.s);
 if(deficit)apply({npc:-11,disc:7,media:6},true);
 S.rivals.forEach(function(r){r.m+=16+Math.floor(Math.random()*30);if(r.grade<11&&Math.random()<.4)r.grade++;if(r.duty<9&&r.m>=(r.duty+1)*42&&Math.random()<.45)r.duty++;});
 if(S.c<45||S.corrupt>55)apply({disc:12},true);
 if(S.disc>=78&&!S.over)toast('⚠️ 纪委监委已对你开展谈话提醒，清廉与作风必须整改！');
 S.age++;clamp();hud();persist();
 toast('📊 '+S.year+' 年度考核：'+grade+' · 财政结余 '+(f.net>=0?'+':'')+f.net+(deficit?'（赤字！人大质询）':'')+' · 同僚们也在进步');checkFate();}
var lastQ=Date.now(),lastAmbient=Date.now();
setInterval(function(){var now=Date.now();
 if(now-lastQ>8000){lastQ=now;S.q++;S.tenureDQ++;S.tenureGQ++;
  if(S.q>3){S.q=0;annual();S.year++;}else toast('🗓️ 进入'+PHASES[S.q]);
  hud();persist();}
 if(now-lastAmbient>52000&&!document.getElementById('modal').classList.contains('show')){lastAmbient=now;var a=AMBIENT[Math.floor(Math.random()*AMBIENT.length)];apply(a[1],true);toast(a[0]);}},1000);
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
 var scene=new THREE.Scene();scene.fog=new THREE.Fog(0xa8c6e8,200,440);
 var camera=new THREE.PerspectiveCamera(50,innerWidth/innerHeight,.1,900);
 var hemi=new THREE.HemisphereLight(0xcfe6ff,0x5a6b52,.95);scene.add(hemi);
 var sun=new THREE.DirectionalLight(0xfff2d8,1.55);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 sun.shadow.camera.left=-125;sun.shadow.camera.right=125;sun.shadow.camera.top=125;sun.shadow.camera.bottom=-125;sun.shadow.camera.far=440;sun.shadow.bias=-.0004;scene.add(sun);scene.add(sun.target);
 var amb=new THREE.AmbientLight(0xffffff,.22);scene.add(amb);
 function facadeTex(base,win,lit){var c=document.createElement('canvas');c.width=128;c.height=256;var g=c.getContext('2d');g.fillStyle=base;g.fillRect(0,0,128,256);
  for(var y=10;y<244;y+=17)for(var x=9;x<116;x+=17){g.fillStyle=Math.random()<lit?'#ffd98a':win;g.globalAlpha=.75+Math.random()*.25;g.fillRect(x,y,11,12);}
  g.globalAlpha=1;return new THREE.CanvasTexture(c);}
 var windowMats=[];
 function towerMat(base,win){var tex=facadeTex(base,win,.5);var m=new THREE.MeshStandardMaterial({map:tex,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:0,roughness:.35,metalness:.25});windowMats.push(m);return m;}
 var glassMats=[towerMat('#33506e','#9fc8e8'),towerMat('#27435e','#8fb8d8'),towerMat('#46586a','#b8d4e8'),towerMat('#5a4a42','#d8c8a8'),towerMat('#3c5a52','#a8d8c8')];
 var clickables=[],unlockTowers=[],lampMats=[],signMats=[];
 function box(w,h,d,mat,x,y,z,parent){var ms=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);ms.position.set(x,y,z);ms.castShadow=true;ms.receiveShadow=true;(parent||scene).add(ms);return ms;}
 function std(color,rough,metal){return new THREE.MeshStandardMaterial({color:color,roughness:rough===undefined?.8:rough,metalness:metal||0});}
 var ground=new THREE.Mesh(new THREE.PlaneGeometry(360,360),std(0x6f9e5f,.95));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
 var plaza=new THREE.Mesh(new THREE.CircleGeometry(24,40),std(0xcfc4ae,.9));plaza.rotation.x=-Math.PI/2;plaza.position.set(0,.06,-14);plaza.receiveShadow=true;scene.add(plaza);
 var roadMat=std(0x333a44,.95),lineMat=new THREE.MeshBasicMaterial({color:0xf5f0dc});
 function road(w,d,x,z){var r=new THREE.Mesh(new THREE.PlaneGeometry(w,d),roadMat);r.rotation.x=-Math.PI/2;r.position.set(x,.05,z);r.receiveShadow=true;scene.add(r);
  var horiz=w>d,len=horiz?w:d;for(var i=-len/2+4;i<len/2-2;i+=7){var dash=new THREE.Mesh(new THREE.PlaneGeometry(horiz?3.4:.45,horiz?.45:3.4),lineMat);dash.rotation.x=-Math.PI/2;dash.position.set(horiz?x+i:x,.09,horiz?z:z+i);scene.add(dash);}}
 road(250,11,0,24);road(250,11,0,-52);road(11,210,-26,-6);road(11,210,28,-6);road(11,95,64,24);road(11,95,-64,24);
 function clickable(group,action,label){group.traverse(function(o){if(o.isMesh){o.userData.action=action;o.userData.label=label;clickables.push(o);}});}
 var gov=new THREE.Group();gov.position.set(0,0,-38);scene.add(gov);
 var govMat=std(0xf2ead8,.65);box(46,3,20,std(0xb8ab90,.9),0,1.5,0,gov);
 box(40,17,15,govMat,0,11.5,0,gov);box(44,2.2,18,std(0x8e2f28,.6),0,21,0,gov);box(20,6,12,govMat,0,25,0,gov);box(23,1.8,14,std(0x8e2f28,.6),0,28.8,0,gov);
 for(var i=0;i<8;i++){var col=new THREE.Mesh(new THREE.CylinderGeometry(.75,.75,15,10),std(0xffffff,.5));col.position.set(-17.5+i*5,10.5,8.6);col.castShadow=true;gov.add(col);}
 box(38,13,.5,towerMat('#e8e0cc','#5a7a9e'),0,11,7.8,gov);
 for(var i=0;i<4;i++)box(30-i*4,.8,3.4,std(0xcabfa4,.9),0,.4+i*.8,11.5-i*1.2,gov);
 var pole=new THREE.Mesh(new THREE.CylinderGeometry(.16,.2,34,8),std(0xd8dee6,.35,.7));pole.position.set(0,17,16);pole.castShadow=true;scene.add(pole);
 var fc=document.createElement('canvas');fc.width=128;fc.height=86;var fg=fc.getContext('2d');fg.fillStyle='#de2910';fg.fillRect(0,0,128,86);fg.fillStyle='#ffde00';
 function star(cx,cy,r){fg.beginPath();for(var i=0;i<10;i++){var a=-Math.PI/2+i*Math.PI/5,rr2=i%2?r*.42:r;fg[i?'lineTo':'moveTo'](cx+Math.cos(a)*rr2,cy+Math.sin(a)*rr2);}fg.closePath();fg.fill();}
 star(26,24,13);star(48,12,5);star(56,24,5);star(56,38,5);star(48,49,5);
 var flagGeo=new THREE.PlaneGeometry(8.4,5.6,18,9);var flagBase=flagGeo.attributes.position.array.slice();
 var flag=new THREE.Mesh(flagGeo,new THREE.MeshStandardMaterial({map:new THREE.CanvasTexture(fc),side:THREE.DoubleSide,roughness:.7}));flag.position.set(4.35,31.2,16);flag.castShadow=true;scene.add(flag);
 clickable(gov,'gov','🏛️ 政府大楼 · 处理政务');
 var towerSpots=[[-86,-66,52],[-60,-70,66],[-36,-72,44],[40,-72,58],[66,-68,72],[90,-62,48],[-92,-34,40],[94,-30,56],[-94,34,44],[96,38,50],[-86,58,62],[88,62,58],[-48,64,40],[54,68,46],[-14,-86,78],[16,-88,88],[0,80,54],[-38,82,44],[38,84,48],[-104,-6,64],[106,4,70]];
 towerSpots.forEach(function(sp,i){var h=sp[2],w=15+(i%3)*3.5;var t=box(w,h,w*.85,glassMats[i%glassMats.length],sp[0],h/2,sp[1]);var cap=box(w*.5,3,w*.45,std(0x3a4656,.8),sp[0],h+1.5,sp[1]);
  if(i>=6){unlockTowers.push({t:t,cap:cap,need:Math.floor((i-6)/1.7)});}});
 [[-46,-16],[54,-18],[-46,44],[56,46]].forEach(function(sp,i){for(var j=0;j<3;j++){var h=22+j*5;box(11,h,11,glassMats[(i+j+2)%glassMats.length],sp[0]+(j-1)*14,h/2,sp[1]+(j%2)*6);}});
 var shopG=new THREE.Group();shopG.position.set(-46,0,10);scene.add(shopG);
 var shopCols=[0xe8483f,0xf2a03d,0x2e9e8f,0x3b7fd9,0x9b59c9];
 for(var i=0;i<5;i++){var bx=-22+i*11;box(10,8+(i%3)*2.4,11,std(0xf0e6d2,.8),bx,4+(i%3)*1.2,0,shopG);
  var signMat=new THREE.MeshStandardMaterial({color:shopCols[i],emissive:shopCols[i],emissiveIntensity:.25,roughness:.5});signMats.push(signMat);box(9.4,2,.5,signMat,bx,8.6+(i%3)*2.4,5.8,shopG);
  var awn=box(9.6,.35,3.4,std(shopCols[i],.7),bx,4.6,6.8,shopG);awn.rotation.x=.32;}
 clickable(shopG,'biz','🛍️ 商业街 · 经营辖区');
 var parkG=new THREE.Group();parkG.position.set(48,0,10);scene.add(parkG);
 for(var i=0;i<4;i++){var px=-18+(i%2)*24,pz=-8+Math.floor(i/2)*17;box(20,9,14,std(0xb9c9d6,.55,.3),px,4.5,pz,parkG);var rf=box(21,1.2,15,std(0x3b6ea5,.6,.2),px,9.6,pz,parkG);rf.rotation.z=.06;}
 var chim=new THREE.Mesh(new THREE.CylinderGeometry(1.6,2.1,30,12),std(0xc8ccd2,.7));chim.position.set(16,15,-10);chim.castShadow=true;parkG.add(chim);
 box(2.2,3,2.2,std(0xe8483f,.6),16,31,-10,parkG);
 clickable(parkG,'biz','🏭 产业园 · 招商引资');
 var schoolG=new THREE.Group();schoolG.position.set(-46,0,-34);scene.add(schoolG);
 box(30,13,14,std(0xf6e3c2,.8),0,6.5,0,schoolG);box(33,2,17,std(0xc0392b,.65),0,14,0,schoolG);
 box(24,9,.5,towerMat('#f0dcb8','#6a8aae'),0,6.5,7.2,schoolG);
 var track=new THREE.Mesh(new THREE.CircleGeometry(11,32),std(0xb85c4a,.95));track.rotation.x=-Math.PI/2;track.position.set(0,.07,17);track.receiveShadow=true;schoolG.add(track);
 clickable(schoolG,'civic','🎓 学校 · 民生建设');
 var hospG=new THREE.Group();hospG.position.set(48,0,-34);scene.add(hospG);
 box(28,19,15,std(0xffffff,.6),0,9.5,0,hospG);box(24,15,.5,towerMat('#eef4f8','#7aa8c8'),0,9,7.8,hospG);
 box(2.2,7,.7,std(0xe02a20,.5),0,22.5,0,hospG);box(7,2.2,.7,std(0xe02a20,.5),0,22.5,0,hospG);box(30,1.6,17,std(0x9fc6d8,.7),0,19.8,0,hospG);
 clickable(hospG,'civic','🏥 医院 · 民生建设');
 var metroG=new THREE.Group();metroG.position.set(18,0,34);scene.add(metroG);
 box(16,4.5,9,std(0xdfe8f2,.5,.3),0,2.25,0,metroG);box(17.5,1,10.5,std(0x1e6fd9,.5),0,5,0,metroG);
 var mSignMat=new THREE.MeshStandardMaterial({color:0x1e6fd9,emissive:0x1e6fd9,emissiveIntensity:.4});signMats.push(mSignMat);box(4,4,.6,mSignMat,0,8.6,0,metroG);
 clickable(metroG,'civic','🚇 地铁站 · 民生建设');
 var basin=new THREE.Mesh(new THREE.CylinderGeometry(7,7.6,1.4,28),std(0xb9c4cc,.6));basin.position.set(0,.7,-14);basin.castShadow=true;scene.add(basin);
 var water=new THREE.Mesh(new THREE.CircleGeometry(6.6,28),new THREE.MeshStandardMaterial({color:0x3fa8d8,roughness:.15,metalness:.1,transparent:true,opacity:.88}));water.rotation.x=-Math.PI/2;water.position.set(0,1.45,-14);scene.add(water);
 var fGeo=new THREE.BufferGeometry();var fN=240,fPos=new Float32Array(fN*3),fVel=[];
 for(var i=0;i<fN;i++){fPos[i*3]=0;fPos[i*3+1]=2;fPos[i*3+2]=-14;fVel.push([(Math.random()-.5)*3.4,6.5+Math.random()*3.4,(Math.random()-.5)*3.4]);}
 fGeo.setAttribute('position',new THREE.BufferAttribute(fPos,3));
 scene.add(new THREE.Points(fGeo,new THREE.PointsMaterial({color:0xbfe8ff,size:.42,transparent:true,opacity:.85})));
 var trunkMat=std(0x6b4a2e,.95),leafMats=[std(0x2e7d4f,.9),std(0x3f9e5f,.9),std(0x27704a,.9)];
 function tree(x,z,s){var tr=new THREE.Mesh(new THREE.CylinderGeometry(.28*s,.4*s,3.2*s,7),trunkMat);tr.position.set(x,1.6*s,z);tr.castShadow=true;scene.add(tr);
  for(var i=0;i<3;i++){var lf=new THREE.Mesh(new THREE.SphereGeometry((2.5-i*.55)*s,10,8),leafMats[i%3]);lf.position.set(x+(i-1)*.9*s,(4.6+i*1.5)*s,z);lf.castShadow=true;scene.add(lf);}}
 var treeSpots=[];for(var x=-104;x<=104;x+=14){treeSpots.push([x+((x*7)%5),17]);treeSpots.push([x+((x*3)%5),31]);treeSpots.push([x,-45]);}
 for(var z=-72;z<=72;z+=16){treeSpots.push([-33,z]);treeSpots.push([35,z]);}
 treeSpots.forEach(function(sp,i){if(Math.abs(sp[0])<26&&sp[1]>-46&&sp[1]<2)return;tree(sp[0],sp[1],.85+(i%4)*.14);});
 var lampLights=[];
 function lamp(x,z){var p=new THREE.Mesh(new THREE.CylinderGeometry(.14,.18,7.5,7),std(0x3a4656,.6,.5));p.position.set(x,3.75,z);scene.add(p);
  var lm=new THREE.MeshStandardMaterial({color:0xfff2cc,emissive:0xffd98a,emissiveIntensity:0});lampMats.push(lm);
  var bulb=new THREE.Mesh(new THREE.SphereGeometry(.55,10,8),lm);bulb.position.set(x,7.7,z);scene.add(bulb);}
 for(var x=-88;x<=88;x+=22){lamp(x,18.6);lamp(x,29.4);lamp(x,-46.6);}
 for(var z=-66;z<=66;z+=22){lamp(-31.4,z);lamp(33.4,z);}
 [[0,-14],[-46,10],[48,10],[0,24]].forEach(function(sp){var pl=new THREE.PointLight(0xffd98a,0,58);pl.position.set(sp[0],11,sp[1]);scene.add(pl);lampLights.push(pl);});
 var cars=[];var carCols=[0xe8483f,0xf2f2f2,0x2e2e38,0x3b7fd9,0xf2a03d,0x9aa8b8];
 function car(lane,dir,horiz,off){var g=new THREE.Group();var c=carCols[cars.length%carCols.length];
  box(4.6,1.15,2,std(c,.35,.55),0,.85,0,g);box(2.5,1,1.85,std(0x1c2a3a,.2,.6),-.15,1.85,0,g);
  [[-1.6,-1],[1.6,-1],[-1.6,1],[1.6,1]].forEach(function(w){var wh=new THREE.Mesh(new THREE.CylinderGeometry(.46,.46,.35,12),std(0x14181e,.9));wh.rotation.x=Math.PI/2;wh.position.set(w[0],.46,w[1]);g.add(wh);});
  var hl=new THREE.MeshStandardMaterial({color:0xfff6cc,emissive:0xffe9a8,emissiveIntensity:.4});lampMats.push(hl);box(.25,.4,1.5,hl,2.36,.85,0,g);
  var beam=new THREE.Mesh(new THREE.ConeGeometry(1.7,9,14,1,true),new THREE.MeshBasicMaterial({color:0xffe9a8,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
  beam.rotation.z=Math.PI/2;beam.position.set(6.8,.8,0);g.add(beam);g.userData.beam=beam;
  if(!horiz)g.rotation.y=Math.PI/2;if(dir<0)g.rotation.y+=Math.PI;
  g.position.set(horiz?off:lane,0,horiz?lane:off);scene.add(g);cars.push({g:g,dir:dir,horiz:horiz,speed:13+Math.random()*9});}
 for(var i=0;i<7;i++)car(21.4,1,true,-104+i*31);for(var i=0;i<7;i++)car(26.6,-1,true,104-i*31);
 for(var i=0;i<5;i++)car(-28.6,1,false,-72+i*33);for(var i=0;i<5;i++)car(25.4,-1,false,72-i*33);
 for(var i=0;i<4;i++)car(-49.4,1,true,-84+i*50);
 var bursts=[];
 burst3D=function(x,y,z){var n=130,pos=new Float32Array(n*3),vel=[];var cols=[0xffd98a,0xe8483f,0x7fc8ff,0x9fe8b0,0xffb3d9];
  for(var i=0;i<n;i++){pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=z;var a=Math.random()*Math.PI*2,b=Math.acos(2*Math.random()-1),v=9+Math.random()*11;
   vel.push([Math.sin(b)*Math.cos(a)*v,Math.cos(b)*v,Math.sin(b)*Math.sin(a)*v]);}
  var geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  var pts=new THREE.Points(geo,new THREE.PointsMaterial({color:cols[Math.floor(Math.random()*cols.length)],size:.85,transparent:true,opacity:1}));
  scene.add(pts);bursts.push({pts:pts,vel:vel,life:1});};
 var celebrateUntil=0;
 celebrate=function(){celebrateUntil=performance.now()+4200;for(var i=0;i<7;i++)(function(i){setTimeout(function(){burst3D((Math.random()-.5)*115,44+Math.random()*30,-30+Math.random()*52);},i*420);})(i);};
 var nightF=0;
 function applyDayNight(){var h=bjHour(),target=(h>=19||h<6)?1:(h>=17||h<8)?.45:0;nightF+=(target-nightF)*.04;
  var daySky=new THREE.Color(0x9fcdf2),duskSky=new THREE.Color(0xf2b183),nightSky=new THREE.Color(0x0a1836);
  var sky=target===.45?duskSky:daySky.clone().lerp(nightSky,nightF);scene.background=sky;scene.fog.color.copy(sky);
  sun.intensity=1.55*(1-nightF*.88);var ang=(h-6)/12*Math.PI;sun.position.set(Math.cos(ang)*155,Math.max(26,Math.sin(ang)*155),72);
  hemi.intensity=.95-nightF*.55;amb.intensity=.22+nightF*.1;
  windowMats.forEach(function(m){m.emissiveIntensity=nightF*.95;});
  lampMats.forEach(function(m){m.emissiveIntensity=nightF*2.2;});
  signMats.forEach(function(m){m.emissiveIntensity=.25+nightF*1.5;});
  lampLights.forEach(function(l){l.intensity=nightF*1.15;});
  cars.forEach(function(c){c.g.userData.beam.material.opacity=nightF*.16;});}
 window.__cityRefresh=function(){unlockTowers.forEach(function(u){var on=S.duty>=u.need;u.t.visible=on;u.cap.visible=on;});
  schoolG.visible=!!S.school||S.duty>=2;hospG.visible=!!S.hospital||S.duty>=3;metroG.visible=!!S.metro||S.duty>=5;};
 window.__cityRefresh();
 var theta=.62,phi=1.02,radius=190,radiusT=106,introStart=performance.now(),userMoved=false;
 var pointers={},downAt=null,dragged=false,pinchD=0;
 canvas.addEventListener('pointerdown',function(e){pointers[e.pointerId]={x:e.clientX,y:e.clientY};downAt={x:e.clientX,y:e.clientY};dragged=false;userMoved=true;
  if(Object.keys(pointers).length===2){var p=Object.values(pointers);pinchD=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener('pointermove',function(e){hover(e);if(!pointers[e.pointerId])return;var prev=pointers[e.pointerId];pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  if(Object.keys(pointers).length===2){var p=Object.values(pointers),d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);if(pinchD)radiusT=Math.max(48,Math.min(215,radiusT*pinchD/d));pinchD=d;dragged=true;}
  else if(downAt&&Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y)>7){dragged=true;theta-=(e.clientX-prev.x)*.0052;phi=Math.max(.38,Math.min(1.38,phi-(e.clientY-prev.y)*.004));}});
 canvas.addEventListener('pointerup',function(e){delete pointers[e.pointerId];if(!dragged)pick(e);});
 canvas.addEventListener('pointercancel',function(e){delete pointers[e.pointerId];});
 canvas.addEventListener('wheel',function(e){e.preventDefault();userMoved=true;radiusT=Math.max(48,Math.min(215,radiusT*(e.deltaY<0?.9:1.11)));},{passive:false});
 var ray=new THREE.Raycaster(),mouseV=new THREE.Vector2(),tip=document.getElementById('tip');
 function castAt(e){mouseV.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);ray.setFromCamera(mouseV,camera);
  var hits=ray.intersectObjects(clickables.filter(function(o){var p=o;while(p){if(!p.visible)return false;p=p.parent;}return true;}));return hits.length?hits[0].object:null;}
 function hover(e){if(e.pointerType==='touch')return;var o=castAt(e);
  if(o){tip.textContent=o.userData.label;tip.style.left=e.clientX+'px';tip.style.top=e.clientY+'px';tip.style.opacity=1;canvas.style.cursor='pointer';}
  else{tip.style.opacity=0;canvas.style.cursor='grab';}}
 var hlBox=null;
 function pick(e){var o=castAt(e);if(!o)return;if(hlBox)scene.remove(hlBox);hlBox=new THREE.BoxHelper(o,0xffd98a);scene.add(hlBox);
  setTimeout(function(){if(hlBox){scene.remove(hlBox);hlBox=null;}},1600);
  var a=o.userData.action;if(a==='gov')govEvent();else if(a==='biz')bizCard();else civicCard();}
 window.addEventListener('resize',function(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
 var clock=new THREE.Clock();
 function animate(){requestAnimationFrame(animate);var dt=Math.min(.05,clock.getDelta()),t=clock.elapsedTime,now=performance.now();
  if(!userMoved&&now-introStart<3400){var k=(now-introStart)/3400;radius=190-(190-106)*(1-Math.pow(1-k,3));theta=.95-.33*k;}
  else radius+=(radiusT-radius)*.07;
  if(now<celebrateUntil)theta+=dt*.32;
  camera.position.set(Math.sin(phi)*Math.sin(theta)*radius,Math.cos(phi)*radius+7,Math.sin(phi)*Math.cos(theta)*radius);
  camera.lookAt(0,9,-8);
  var fp=flagGeo.attributes.position;for(var i=0;i<fp.count;i++){var bx=flagBase[i*3],by=flagBase[i*3+1];fp.setZ(i,Math.sin(bx*1.15-t*6.2)*.34*(bx/8.4+.5)+Math.sin(by*1.6-t*4.4)*.1);}fp.needsUpdate=true;flagGeo.computeVertexNormals();
  cars.forEach(function(c){var p=c.g.position;if(c.horiz){p.x+=c.dir*c.speed*dt;if(p.x>122)p.x=-122;if(p.x<-122)p.x=122;}else{p.z+=c.dir*c.speed*dt;if(p.z>98)p.z=-98;if(p.z<-98)p.z=98;}});
  var pos=fGeo.attributes.position;for(var i=0;i<fN;i++){var vx=fVel[i];pos.array[i*3]+=vx[0]*dt;pos.array[i*3+1]+=vx[1]*dt;pos.array[i*3+2]+=vx[2]*dt;vx[1]-=13*dt;
   if(pos.array[i*3+1]<1.5){pos.array[i*3]=0;pos.array[i*3+1]=2.2;pos.array[i*3+2]=-14;fVel[i]=[(Math.random()-.5)*3.4,6.5+Math.random()*3.4,(Math.random()-.5)*3.4];}}
  pos.needsUpdate=true;
  for(var i=bursts.length-1;i>=0;i--){var b=bursts[i],bp=b.pts.geometry.attributes.position;b.life-=dt*.42;
   for(var j=0;j<b.vel.length;j++){bp.array[j*3]+=b.vel[j][0]*dt;bp.array[j*3+1]+=b.vel[j][1]*dt;bp.array[j*3+2]+=b.vel[j][2]*dt;b.vel[j][1]-=7*dt;b.vel[j][0]*=.985;b.vel[j][2]*=.985;}
   bp.needsUpdate=true;b.pts.material.opacity=Math.max(0,b.life);if(b.life<=0){scene.remove(b.pts);bursts.splice(i,1);}}
  applyDayNight();renderer.render(scene,camera);}
 window.__scene=scene;animate();
}
</script><script> /* ===== 真实社会模拟层 ===== */ var SOC={groups:{'农民':58,'工人':55,'商贩':56,'教师':57,'医生':56,'外卖骑手':52,'退休老人':60},city:{'人口吸引力':52,'产业兴衰':55,'房价压力':48,'就业率':57,'治安':62,'环境质量':56},crisis:0}; try{var ss=JSON.parse(localStorage.getItem('qingyunSoc')||'null');if(ss&&ss.groups)SOC=ss;}catch(e){} function socSave(){try{localStorage.setItem('qingyunSoc',JSON.stringify(SOC));}catch(e){}} function socApply(d){if(!d)return;for(var k in d){if(SOC.groups[k]!==undefined)SOC.groups[k]=Math.max(0,Math.min(100,SOC.groups[k]+d[k]));if(SOC.city[k]!==undefined)SOC.city[k]=Math.max(0,Math.min(100,SOC.city[k]+d[k]));}socSave();prosperity();} function prosperity(){var v=SOC.city['产业兴衰'],cv=document.getElementById('scene');cv.style.filter='brightness('+(0.82+v/260)+') saturate('+(0.75+v/170)+')';} var BURST=[ ['自然类','洪水来袭','江水暴涨，低洼村庄告急，气象台连发红色预警，群众在堤坝上望着你。','flood',{m:16,p:13,s:-90,party:6,boss:7,h:-6},{'农民':12,'退休老人':8,'环境质量':-6,'治安':3},{p:-13,pet:17,media:15,boss:-9,s:-50}], ['自然类','持续干旱','两个月没下透雨，农田龟裂，自来水开始限时供应，农民堵在水利局门口。','none',{m:13,p:10,s:-65,biz:-3},{'农民':13,'商贩':4,'环境质量':-4},{p:-11,pet:14,media:9,boss:-6}], ['自然类','台风登陆','台风裹挟暴雨逼近，工地塔吊摇晃，学校要不要停课，群众等一个明确通知。','flood',{m:14,p:11,s:-55,gov:6},{'教师':9,'外卖骑手':7,'治安':4},{p:-12,media:14,pet:10,boss:-8}], ['自然类','突发疫情','发热门诊排起长队，谣言在朋友圈疯传，医生护士已经连轴转了三天。','crowd',{m:15,p:10,s:-85,gov:7,media:-7},{'医生':12,'退休老人':9,'就业率':-4},{p:-13,media:18,pet:12,boss:-9}], ['安全类','工厂爆炸','工业园化工厂爆炸起火，消防车呼啸而过，家属聚集在厂门口，记者已到现场。','fire',{m:15,p:9,s:-80,c:5,media:-6},{'工人':11,'治安':5,'环境质量':-8},{p:-14,media:19,disc:10,boss:-11}], ['安全类','重大交通事故','国道连环追尾，伤者送往医院，网传事故与道路隐患有关。','fire',{m:12,p:9,s:-45,gov:5},{'医生':7,'治安':6},{p:-10,media:14,pet:9}], ['安全类','食品安全事件','网红餐厅被曝后厨脏乱，学生家长群炸了锅，市场监管局电话被打爆。','crowd',{m:12,p:11,c:6,biz:-4},{'商贩':-3,'教师':8,'退休老人':7},{p:-11,media:16,disc:7}], ['安全类','校园事件','校园欺凌视频流出，家长聚集校门口讨说法，教育局长满头大汗。','crowd',{m:12,p:10,media:-8,gov:5},{'教师':10,'治安':4},{p:-12,media:17,pet:13}], ['经济类','企业跑路欠薪','服装厂老板连夜跑路，三百工人被欠薪，横幅已经拉到了政府门口。','crowd',{m:14,p:12,s:-70,pet:-12,biz:3},{'工人':14,'就业率':-3,'治安':4},{p:-13,pet:19,media:15,boss:-8}], ['经济类','房地产烂尾','楼盘停工两年，业主集体维权，银行、开发商、住建局互相推诿。','crowd',{m:14,p:11,s:-95,npc:5,pet:-10},{'工人':6,'房价压力':-6,'治安':3},{p:-14,pet:18,media:14,disc:6}], ['经济类','招商项目黄了','谈了半年的大项目被邻市截胡，班子会上气氛凝重，上级打电话来问。','none',{m:9,boss:4,n:6,s:-25,biz:5},{'产业兴衰':3,'人口吸引力':2},{m:-4,boss:-9,biz:-7,'产业兴衰':-6}], ['经济类','财政吃紧','税收不及预期，工资与民生支出却一分不能少，财政局长把报表推到你面前。','none',{m:10,npc:8,c:6,s:45,cadre:-4},{'产业兴衰':2},{s:-70,npc:-9,disc:7,cadre:-7}], ['舆情类','短视频曝光','一段窗口推诿群众的视频冲上热搜，官媒评论员已经约稿。','crowd',{m:12,p:12,media:-14,gov:6,cadre:-3},{'退休老人':8,'商贩':6},{p:-12,media:18,party:-6}], ['舆情类','谣言传播','「自来水有毒」的谣言疯传，超市矿泉水被抢空，恐慌在蔓延。','crowd',{m:11,p:10,media:-12,gov:6},{'退休老人':9,'治安':5},{p:-11,media:16,pet:10}], ['政治类','巡视组进驻','巡视组进驻谈话，老领导的秘书私下传话，班子成员各怀心思。','none',{c:11,m:10,org:8,disc:-10,cadre:-4},{'治安':2},{c:-12,disc:16,org:-8,n:-5}], ['政治类','亲属经商被举报','有人举报你亲属在本地经商接工程，纪委转来核查函。','none',{c:13,disc:-12,party:6,n:-7,h:-3},{'治安':2},{c:-15,disc:18,media:10}], ['政治类','班子内斗','副职们在项目分工上公开顶牛，会议记录流传到网上，干部队伍人心浮动。','none',{party:8,cadre:9,m:9,n:-3},{'治安':3},{cadre:-12,party:-7,media:9,m:-3}], ['民生类','学位紧张','新学期学位缺口上千，家长连夜排队，教师编制也捉襟见肘。','crowd',{m:13,p:12,s:-80,cppcc:6},{'教师':11,'人口吸引力':5},{p:-12,pet:15,media:11}], ['民生类','看病难','三甲医院一号难求，黄牛猖獗，医生超负荷，患者怨声载道。','crowd',{m:13,p:12,s:-75,cppcc:5},{'医生':11,'退休老人':10},{p:-11,pet:13,media:10}], ['民生类','停水停电','老城区管网爆裂停水停电，独居老人爬不了楼，社区电话被打爆。','crowd',{m:12,p:12,s:-50,gov:6},{'退休老人':12,'外卖骑手':5},{p:-12,pet:14,media:12}]]; var RENQING=[ ['饭局邀约','老同学组局，席间有本地开发商，酒过三巡对方递上购物卡。',[['婉拒购物卡，叙旧不谈事',{c:7,n:3,disc:-4},'同学说你还是老样子，开发商悻悻收回了卡。'],['收下购物卡，答应关照',{n:8,c:-13,disc:12,s:25},'卡很薄，夜里想起来却很沉。']]], ['老乡求助','老乡找上门，想让你打招呼安排孩子进事业单位。',[['按规矩考试，帮着辅导备考',{c:8,n:2,org:3},'老乡起初失落，孩子考上后专程来道谢。'],['打个招呼，违规进人',{n:7,c:-12,disc:13,cadre:-6},'人进去了，举报信也寄出去了。']]], ['领导秘书传话','老领导秘书来电，暗示某项目「多关照」，语气意味深长。',[['公事公办，程序内支持',{c:8,boss:-3,org:4,disc:-4},'秘书沉默片刻，说了句「明白了」。'],['心领神会，特事特办',{boss:7,n:8,c:-11,disc:11},'项目批得飞快，纪委的目光也跟上了。']]], ['亲属婚宴','亲属大办婚宴，商人老板们闻风送来厚礼，礼单厚厚一本。',[['只收亲友小额礼金，退还商人厚礼',{c:9,disc:-6,n:-3},'婚宴热闹依旧，心里踏实。'],['来者不拒，照单全收',{n:9,c:-14,disc:15,s:40},'礼金进了账，风险也进了账。']]], ['同学聚会','同学聚会上，有人成了企业家，有人还是普通职工，酒桌上话里有话。',[['一视同仁，聊聊家乡发展',{n:6,p:3,biz:3},'企业家同学当场表态回乡投资。'],['只跟有钱有势的同学热络',{n:5,c:-5,cadre:-3},'老同学们看在眼里，记在心里。']]]]; var fx={}; function initFx(){if(fx.ready||!window.__scene||!window.THREE)return;fx.ready=1;var sc=window.__scene,T=window.THREE;  fx.flood=new T.Mesh(new T.PlaneGeometry(300,300),new T.MeshStandardMaterial({color:0x2e7fd9,transparent:true,opacity:.55,roughness:.15}));fx.flood.rotation.x=-Math.PI/2;fx.flood.position.y=.4;fx.flood.visible=false;sc.add(fx.flood);  var n=220,pos=new Float32Array(n*3);for(var i=0;i<n;i++){pos[i*3]=(Math.random()-.5)*34;pos[i*3+1]=1.6+Math.random()*1.4;pos[i*3+2]=-2+(Math.random()-.5)*16;}  var g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));  fx.crowd=new T.Points(g,new T.PointsMaterial({color:0xffd98a,size:1.15}));fx.crowd.visible=false;sc.add(fx.crowd);  fx.truck=new T.Group();var body=new T.Mesh(new T.BoxGeometry(9,3.6,3.4),new T.MeshStandardMaterial({color:0xe02a20,roughness:.4}));body.position.y=2.4;fx.truck.add(body);  var cab=new T.Mesh(new T.BoxGeometry(3,2.8,3.2),new T.MeshStandardMaterial({color:0xffffff,roughness:.4}));cab.position.set(5.8,2,0);fx.truck.add(cab);  var light=new T.Mesh(new T.BoxGeometry(1.4,.7,1.4),new T.MeshStandardMaterial({color:0x3b7fd9,emissive:0x3b7fd9,emissiveIntensity:2}));light.position.set(5.8,3.9,0);fx.truck.add(light);  fx.truck.position.set(-70,0,21);fx.truck.visible=false;sc.add(fx.truck);  (function anim(){requestAnimationFrame(anim);var t=performance.now()*.001;   if(fx.flood.visible)fx.flood.position.y=.4+Math.sin(t*1.4)*.22+SOC.crisis*.35;   if(fx.crowd.visible)fx.crowd.position.y=Math.abs(Math.sin(t*5))*.35;   if(fx.truck.visible){fx.truck.position.x+=.55;if(fx.truck.position.x>85)fx.truck.position.x=-85;}})();} function showFx(kind,ms){initFx();if(!fx.ready)return;  fx.flood.visible=kind==='flood';fx.crowd.visible=kind==='crowd';fx.truck.visible=kind==='fire'||kind==='flood';  clearTimeout(fx._t);fx._t=setTimeout(function(){fx.flood.visible=fx.crowd.visible=fx.truck.visible=false;},ms||26000);} function burstEvent(idx,stage){var ev=BURST[idx];stage=stage||0;showFx(ev[3]);  var stageTxt=stage===0?'':stage===1?'【事态升级】拖延之后，舆情发酵、群众聚集，上级已经打电话过问。':'【上级问责】事态失控，督查组进驻，再处置不当将面临处分。';  showCard('突 发 · '+ev[0]+(stage?' · 升级'+stage:''),ev[1],stageTxt+ev[2]+'（处置窗口有限，拖延将连锁升级）',[  {label:'🚨 果断处置，靠前指挥　（'+effText(ev[4])+'）',fn:function(){apply(ev[4]);socApply(ev[5]);    if(SOC.crisis>0){SOC.crisis=0;socSave();apply({boss:6,org:5,media:-8},true);setTimeout(function(){toast('✅ 转危为机：事态平息，上级肯定了处置');},950);}    else setTimeout(function(){toast('✅ 突发事件处置得当，社会面保持稳定');},950);}},  {label:'📋 常规处理，按流程走　（政绩+5 群众+3）',fn:function(){apply({m:5,p:3,media:3});socApply({'治安':1});    if(stage>0&&Math.random()<.5){SOC.crisis=stage;socSave();setTimeout(function(){burstEvent(idx,stage+1);},22000);toast('⏳ 常规处理压不住事态，恐怕还要升级');}    else{SOC.crisis=0;socSave();}}},  {label:'⏳ 拖延观望，先看看风向',fn:function(){SOC.crisis=stage+1;socSave();apply(ev[6]);    if(SOC.crisis>=3){apply({org:-12,boss:-11,disc:10,party:-7},true);setTimeout(function(){toast('⚠️ 上级问责：给予诫勉谈话，组织评价与上级满意大跌');},950);SOC.crisis=0;socSave();}    else{toast('🔥 事态正在发酵升级，处置窗口在收窄…');setTimeout(function(){if(!S.over)burstEvent(idx,SOC.crisis);},22000);}}}]);} function renqingEvent(){var ev=RENQING[Math.floor(Math.random()*RENQING.length)];  showCard('人 情 社 会',ev[0],ev[1],ev[2].map(function(c){return{label:c[0]+'　（'+effText(c[1])+'）',fn:function(){apply(c[1]);setTimeout(function(){toast(c[2]);},950);}};}));} var origSys=sysPanel; sysPanel=function(){origSys();var el=document.getElementById('cardBody');  function rows(obj,bad){return Object.keys(obj).map(function(k){var v=Math.round(obj[k]);var col=bad&&bad[k]?(v>65?'#e8483f':v>40?'#f2a03d':'#1e9e6a'):(v>65?'#1e9e6a':v>40?'#f2a03d':'#e8483f');   return '<div class="sysrow"><span>'+k+'</span><div class="systrack"><div class="sysfill" style="width:'+v+'%;background:'+col+'"></div></div><b>'+v+'</b></div>';}).join('');}  el.innerHTML+='<div class="panelh">社会主体满意度</div>'+rows(SOC.groups)  +'<div class="panelh">城市生态指标</div>'+rows(SOC.city,{'房价压力':1})  +'<div class="panelh">班子成员</div>常务副职（稳重、重程序）· 分管经济副职（进取、与企业走得近）· 纪委书记（铁面、盯作风）· 组织部长（看考核与口碑）· 宣传部长（盯舆情热搜）'  +(SOC.crisis?'<div class="panelh">⚠️ 正在发酵的突发事态：升级 '+SOC.crisis+' 级</div>':'');}; var origHud=hud; hud=function(){origHud();var g=document.getElementById('goal');if(g)g.innerHTML+='<br>社会面：就业 '+Math.round(SOC.city['就业率'])+' · 治安 '+Math.round(SOC.city['治安'])+' · 环境 '+Math.round(SOC.city['环境质量'])+(SOC.crisis?' · 🔥事态升级'+SOC.crisis:'');}; hud();prosperity(); setInterval(function(){var targets={'人口吸引力':(S.biz+S.p)/2,'产业兴衰':S.biz,'就业率':(S.biz+S.gov)/2,'治安':70-S.pet*.4-S.media*.2,'环境质量':62-S.park*3+(S.c-60)*.1,'房价压力':35+S.biz*.45};  for(var k in targets)SOC.city[k]+= (Math.max(5,Math.min(96,targets[k]))-SOC.city[k])*.12;  for(var gname in SOC.groups)SOC.groups[gname]+=(S.p-SOC.groups[gname])*.06+(Math.random()-.5)*1.6;  socSave();prosperity();  if(SOC.city['产业兴衰']<32&&Math.random()<.3)toast('🏚️ 产业萧条，商业街有店铺关门，年轻人开始外流');  if(SOC.city['产业兴衰']>74&&Math.random()<.3)toast('🌃 城市繁荣，夜晚灯火通明，外地人才纷纷落户');},9000); setInterval(function(){if(S.over||document.getElementById('modal').classList.contains('show'))return;  var low=Object.keys(SOC.groups).filter(function(k){return SOC.groups[k]<36;});  if(low.length&&Math.random()<.6){toast('📢 '+low[0]+'群体满意度低迷，诉求正在积聚');apply({pet:6,media:5},true);}  if(Math.random()<.72)burstEvent(Math.floor(Math.random()*BURST.length),0);else renqingEvent();},42000); setTimeout(function(){if(!S.over)toast('🌆 这是一个真实的社会：突发事件、人情往来、群体诉求都会找上门');},5200); </script></body></html>`);});
app.get('/api/health',(req,res)=>{res.json({ok:true,uptime:process.uptime(),time:new Date().toISOString()});});
app.get('/api/time',(req,res)=>{const now=new Date();res.json({beijing:beijingTime(now),utc:now.toISOString()});});
app.listen(port,()=>{console.log('sxltx-container listening on port '+port);});
