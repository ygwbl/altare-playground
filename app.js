const express = require('express');
const app = express();
const port = process.env.PORT || 3000;
function beijingTime(date){return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date);}
app.get('/',(req,res)=>{res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>松屿 · sxltx 的小服务器</title><style>
*{box-sizing:border-box;margin:0;padding:0}html,body{height:100%;overflow:hidden}
body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC","Segoe UI",sans-serif;color:#fff;background:#0b1026;-webkit-font-smoothing:antialiased;touch-action:none}
#scene{position:fixed;inset:0;width:100%;height:100%;display:block;cursor:pointer}
.glass{background:linear-gradient(145deg,rgba(255,255,255,.20),rgba(255,255,255,.08));border:1px solid rgba(255,255,255,.35);box-shadow:0 18px 50px rgba(20,30,70,.28),inset 0 1px 0 rgba(255,255,255,.45);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);border-radius:22px}
#title{position:fixed;left:20px;top:20px;padding:16px 20px;z-index:5;pointer-events:none;max-width:min(420px,calc(100vw - 40px))}
#title h1{font-size:clamp(24px,4vw,38px);letter-spacing:.04em;text-shadow:0 3px 18px rgba(0,0,0,.25);font-weight:800}
#title p{margin-top:5px;font-size:13px;opacity:.88;letter-spacing:.06em}
.pill{display:inline-flex;align-items:center;gap:7px;margin-top:11px;padding:5px 12px;border-radius:999px;background:rgba(10,40,35,.28);border:1px solid rgba(255,255,255,.35);font-size:12px}
.dot{width:8px;height:8px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 0 rgba(74,222,128,.7);animation:pulse 2s infinite}
@keyframes pulse{70%{box-shadow:0 0 0 9px rgba(74,222,128,0)}100%{box-shadow:0 0 0 0 rgba(74,222,128,0)}}
#clockBox{position:fixed;right:20px;top:20px;padding:14px 18px;z-index:5;text-align:right;pointer-events:none}
#clock{font-size:clamp(24px,3.4vw,36px);font-weight:750;font-variant-numeric:tabular-nums;letter-spacing:.03em}
#date{font-size:12px;opacity:.85;margin-top:3px;letter-spacing:.08em}
#bottom{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:14px;padding:12px 14px 12px 20px;border-radius:999px;max-width:calc(100vw - 24px)}
#hint{font-size:13px;line-height:1.45;opacity:.95;white-space:nowrap}
#hint b{font-size:14px}
#moveBtn{border:0;cursor:pointer;color:#17351f;font:inherit;font-weight:800;font-size:16px;padding:13px 24px;border-radius:999px;background:linear-gradient(135deg,#fef3c7,#86efac);box-shadow:0 10px 26px rgba(34,197,94,.38),inset 0 1px 0 #fff;transition:transform .25s cubic-bezier(.22,1,.36,1),box-shadow .25s;white-space:nowrap}
#moveBtn:hover{transform:translateY(-3px) scale(1.03);box-shadow:0 16px 34px rgba(34,197,94,.45)}
#moveBtn:active{transform:scale(.96)}
#stats{font-size:13px;white-space:nowrap;line-height:1.5}
#barWrap{width:118px;height:8px;border-radius:99px;background:rgba(255,255,255,.28);overflow:hidden;margin-top:4px}
#bar{height:100%;width:0%;border-radius:99px;background:linear-gradient(90deg,#fde68a,#4ade80);transition:width .6s cubic-bezier(.22,1,.36,1)}
#links{position:fixed;right:20px;bottom:22px;z-index:5;padding:11px 15px;font-size:12.5px;line-height:1.9;border-radius:18px}
#links a{color:#fff;text-decoration:none;font-weight:650}#links a:hover{text-decoration:underline;text-underline-offset:3px}
#toast{position:fixed;left:50%;top:112px;transform:translate(-50%,-16px);z-index:9;padding:12px 22px;border-radius:999px;font-weight:700;font-size:15px;opacity:0;pointer-events:none;transition:all .45s cubic-bezier(.22,1,.36,1);white-space:nowrap;max-width:94vw}
#toast.show{opacity:1;transform:translate(-50%,0)}
#exercise{position:fixed;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(8,18,38,.34);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px)}
#exercise.show{display:flex}
#exCard{width:min(430px,92vw);padding:34px 34px 28px;text-align:center;border-radius:32px;animation:pop .5s cubic-bezier(.22,1.4,.36,1)}
@keyframes pop{from{transform:scale(.82) translateY(30px);opacity:0}}
#ringWrap{position:relative;width:150px;height:150px;margin:4px auto 14px}
#ringWrap svg{transform:rotate(-90deg)}
#ringBg{fill:none;stroke:rgba(255,255,255,.28);stroke-width:10}
#ring{fill:none;stroke:url(#grad);stroke-width:10;stroke-linecap:round;stroke-dasharray:339.3;stroke-dashoffset:339.3}
#exEmoji{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:58px;animation:bob 1.6s ease-in-out infinite}
@keyframes bob{50%{transform:translateY(-8px) rotate(-3deg)}}
#exTitle{font-size:30px;font-weight:850;letter-spacing:.05em}
#exDesc{margin-top:9px;font-size:15px;line-height:1.7;opacity:.92;min-height:50px}
#exCount{margin-top:8px;font-size:13px;opacity:.8;font-variant-numeric:tabular-nums}
#exCancel{margin-top:18px;border:1px solid rgba(255,255,255,.5);background:rgba(255,255,255,.14);color:#fff;font:inherit;font-size:14px;padding:9px 22px;border-radius:999px;cursor:pointer}
@media(max-width:900px){#links{display:none}#hint{display:none}#bottom{gap:10px;padding:10px 12px 10px 16px}#barWrap{width:76px}#title{left:12px;top:12px;padding:12px 15px}#clockBox{right:12px;top:12px;padding:10px 13px}#title p{display:none}}
</style></head><body>
<canvas id="scene"></canvas>
<header id="title" class="glass"><h1>🌲 松屿</h1><p>sxltx 的小服务器 · 一座漂浮在云海上的微缩小岛</p><span class="pill"><span class="dot"></span><span id="status">正在连接小岛…</span></span></header>
<div id="clockBox" class="glass"><div id="clock">--:--:--</div><div id="date">北京时间</div></div>
<div id="toast" class="glass"></div>
<nav id="bottom" class="glass"><div id="hint"><b>点岛面种松树</b><br>松果掉落后点它收集 · 拖动转视角 · 滚轮缩放</div><button id="moveBtn">🧘 动一动 · 30 秒</button><div id="stats"><div>🌰 松果 <b id="cones">0</b>　⭐ 小岛 Lv.<b id="level">1</b></div><div id="barWrap"><div id="bar"></div></div><div id="next" style="font-size:11px;opacity:.85"></div></div></nav>
<aside id="links" class="glass"><a href="https://sxltx-app.go.altare.global" target="_blank" rel="noopener">松屿微动落地页 ↗</a><br><a href="https://blog.hlat.xyz" target="_blank" rel="noopener">纸境工坊博客 ↗</a><br>微信搜索「松屿微动」免费跟练</aside>
<div id="exercise"><div id="exCard" class="glass"><div id="ringWrap"><svg width="150" height="150"><defs><linearGradient id="grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde68a"/><stop offset="1" stop-color="#4ade80"/></linearGradient></defs><circle id="ringBg" cx="75" cy="75" r="54"/><circle id="ring" cx="75" cy="75" r="54"/></svg><div id="exEmoji">🧘</div></div><div id="exTitle">准备好了吗</div><div id="exDesc"></div><div id="exCount"></div><button id="exCancel">先不做了</button></div></div>
<script>
var cv=document.getElementById('scene'),ctx=cv.getContext('2d'),W=0,H=0,DPR=1;
function resize(){DPR=Math.min(window.devicePixelRatio||1,2);W=window.innerWidth;H=window.innerHeight;cv.width=W*DPR;cv.height=H*DPR;ctx.setTransform(DPR,0,0,DPR,0,0);}
window.addEventListener('resize',resize);resize();
var TH=[0,8,20,40,70],UNLOCK=['','瀑布小溪','温馨小屋','守望灯塔','云端彩虹'];
var save={cones:0,total:0,trees:null};try{var s=JSON.parse(localStorage.getItem('songyu')||'null');if(s)save=s;}catch(e){}
var cones=save.cones||0,total=save.total||0;
function levelOf(){var l=1;for(var i=0;i<TH.length;i++)if(total>=TH[i])l=i+1;return l;}
var level=levelOf();
var trees=save.trees&&save.trees.length?save.trees:[[-.55,-.25,1],[-.3,-.55,1.15],[.05,-.62,1.3],[.42,-.45,1.1],[.62,-.08,.95],[-.68,.18,.9],[.25,.28,.8]].map(function(a){return{x:a[0],y:a[1],s:a[2],born:-9999,seed:Math.random()*10};});
function persist(){try{localStorage.setItem('songyu',JSON.stringify({cones:cones,total:total,trees:trees.slice(0,60)}));}catch(e){}}
var drops=[],parts=[],fires=[],floats=[],clouds=[],stars=[];
for(var i=0;i<26;i++)clouds.push({x:Math.random(),y:Math.random()*.85,s:.5+Math.random()*1.5,v:.004+Math.random()*.012,layer:i%3});
for(var i=0;i<170;i++)stars.push({x:Math.random(),y:Math.random()*.75,r:.6+Math.random()*1.7,p:Math.random()*7});
for(var i=0;i<46;i++)parts.push({x:Math.random(),y:Math.random(),s:1+Math.random()*3,v:.008+Math.random()*.02,p:Math.random()*7});
var mouse={x:.5,y:.5},par={x:0,y:0},tilt={x:0,y:0},tiltT={x:0,y:0},zoom=1,zoomT=1,lastSpawn=0;
function bjHour(){try{return parseInt(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hour12:false}).format(new Date()),10)%24;}catch(e){return new Date().getHours();}}
function palette(h){if(h>=5&&h<8)return{sky:['#2b3a67','#e88ca0','#ffd9a0'],cloud:'rgba(255,220,215,',night:.25,label:'清晨'};if(h>=8&&h<17)return{sky:['#3a9bdc','#8fd3f4','#e8fbff'],cloud:'rgba(255,255,255,',night:0,label:'白天'};if(h>=17&&h<20)return{sky:['#35356e','#c65d7b','#ffb26b'],cloud:'rgba(255,205,190,',night:.35,label:'黄昏'};return{sky:['#050816','#12224d','#27406e'],cloud:'rgba(170,190,235,',night:1,label:'夜晚'};}
function geom(t){var base=Math.min(W,H)*(W<640?.40:.34)*(0.84+level*.085)*zoom;return{cx:W/2+par.x*22+tilt.x*36,cy:H*.53+Math.sin(t*.0007)*9+par.y*12,rx:base,ry:base*(.30+tilt.y*.05)};}
function ease(x){return 1-Math.pow(1-x,3);}
function back(x){var c=1.70158;return 1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2);}
function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function cloud(x,y,s,a,col){ctx.fillStyle=col+a+')';ctx.beginPath();var b=[[0,0,52,30],[-42,7,38,22],[42,7,42,24],[-16,-13,36,24],[20,-11,34,22]];for(var i=0;i<b.length;i++){ctx.moveTo(x+(b[i][0]+b[i][2])*s,y+b[i][1]*s);ctx.ellipse(x+b[i][0]*s,y+b[i][1]*s,b[i][2]*s,b[i][3]*s,0,0,7);}ctx.fill();}
function drawTree(x,y,s,t,seed,night){var sway=Math.sin(t*.0012+seed)*.035;s*=zoom;ctx.save();ctx.translate(x,y);ctx.rotate(sway);ctx.fillStyle='rgba(30,60,35,.25)';ctx.beginPath();ctx.ellipse(4*s,2*s,20*s,6*s,0,0,7);ctx.fill();ctx.fillStyle='#7a4a2b';rr(-3.5*s,-24*s,7*s,25*s,3*s);ctx.fill();var cols=night>.6?['#14532d','#166534','#15803d']:['#1d7a4f','#23965f','#35b873'];for(var i=0;i<3;i++){var w=(34-i*8)*s,yy=(-20-i*24)*s,hh=42*s;ctx.fillStyle=cols[i];ctx.beginPath();ctx.moveTo(0,yy-hh);ctx.quadraticCurveTo(w*.55,yy-hh*.45,w,yy);ctx.quadraticCurveTo(0,yy+9*s,-w,yy);ctx.quadraticCurveTo(-w*.55,yy-hh*.45,0,yy-hh);ctx.fill();}ctx.fillStyle='rgba(255,240,180,'+(0.25+night*.6)+')';for(var i=0;i<4;i++){ctx.beginPath();ctx.arc(Math.sin(seed+i*2.4)*15*s,(-38-i*15)*s,2.2*s,0,7);ctx.fill();}ctx.restore();}
function drawCone(x,y,s,glow){ctx.save();ctx.translate(x,y);ctx.scale(s,s);if(glow){var g=ctx.createRadialGradient(0,0,2,0,0,30);g.addColorStop(0,'rgba(253,224,71,.75)');g.addColorStop(1,'rgba(253,224,71,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,30,0,7);ctx.fill();}ctx.fillStyle='#8a5527';ctx.beginPath();ctx.ellipse(0,0,10,13,0,0,7);ctx.fill();ctx.strokeStyle='rgba(70,38,12,.65)';ctx.lineWidth=1.6;for(var i=-2;i<3;i++){ctx.beginPath();ctx.arc(0,i*5,8-Math.abs(i)*1.4,.15*Math.PI,.85*Math.PI);ctx.stroke();}ctx.fillStyle='#5b8c3e';ctx.beginPath();ctx.ellipse(3,-14,6,3,-.6,0,7);ctx.fill();ctx.restore();}
function burst(x,y){var cols=['#fde68a','#86efac','#f9a8d4','#93c5fd','#fca5a5'];for(var i=0;i<70;i++){var a=Math.random()*Math.PI*2,v=1.5+Math.random()*4.5;fires.push({x:x,y:y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-1.4,life:1,c:cols[i%cols.length]});}}
function toast(msg){var el=document.getElementById('toast');el.textContent=msg;el.classList.add('show');clearTimeout(el._t);el._t=setTimeout(function(){el.classList.remove('show');},2800);}
function hud(){document.getElementById('cones').textContent=cones;document.getElementById('level').textContent=level;var nx=document.getElementById('next'),bar=document.getElementById('bar');if(level>=5){bar.style.width='100%';nx.textContent='已是满级 · 云端彩虹岛 🌈';}else{var a=TH[level-1],b=TH[level];bar.style.width=Math.min(100,(total-a)/(b-a)*100)+'%';nx.textContent='再收集 '+(b-total)+' 颗松果解锁「'+UNLOCK[level]+'」';}}
function addCones(n,x,y){var old=level;cones+=n;total+=n;level=levelOf();if(x!==undefined)floats.push({x:x,y:y,txt:'+'+n+' 🌰',life:1});if(level>old){toast('🎉 小岛升到 Lv.'+level+'，解锁「'+UNLOCK[level-1]+'」！');var g=geom(performance.now());burst(g.cx,g.cy-g.ry*1.4);burst(g.cx-g.rx*.5,g.cy-g.ry);burst(g.cx+g.rx*.5,g.cy-g.ry);}hud();persist();}
function draw(t,dt){
 var h=bjHour(),pal=palette(h),night=pal.night;
 par.x+=((mouse.x-.5)-par.x)*.045;par.y+=((mouse.y-.5)-par.y)*.045;tilt.x+=(tiltT.x-tilt.x)*.06;tilt.y+=(tiltT.y-tilt.y)*.06;zoom+=(zoomT-zoom)*.08;
 var sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,pal.sky[0]);sky.addColorStop(.55,pal.sky[1]);sky.addColorStop(1,pal.sky[2]);ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
 if(night>.05)for(var i=0;i<stars.length;i++){var st=stars[i];ctx.fillStyle='rgba(255,255,255,'+(night*(.35+.65*Math.abs(Math.sin(t*.001+st.p))))+')';ctx.beginPath();ctx.arc(st.x*W+par.x*-8,st.y*H,st.r,0,7);ctx.fill();}
 var sx=W*.82+par.x*-14,sy=H*.17+par.y*-10;
 if(night>.6){ctx.fillStyle='#f8f3d8';ctx.shadowColor='rgba(248,243,216,.9)';ctx.shadowBlur=42;ctx.beginPath();ctx.arc(sx,sy,34,0,7);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle=pal.sky[0];ctx.beginPath();ctx.arc(sx+15,sy-9,30,0,7);ctx.fill();}
 else{var sg=ctx.createRadialGradient(sx,sy,8,sx,sy,110);sg.addColorStop(0,'rgba(255,246,190,.95)');sg.addColorStop(.35,'rgba(255,214,120,.55)');sg.addColorStop(1,'rgba(255,214,120,0)');ctx.fillStyle=sg;ctx.beginPath();ctx.arc(sx,sy,110,0,7);ctx.fill();ctx.fillStyle='#fff3b0';ctx.beginPath();ctx.arc(sx,sy,34,0,7);ctx.fill();}
 for(var i=0;i<clouds.length;i++){var c=clouds[i];c.x+=c.v*dt*.001;if(c.x>1.25)c.x=-.25;var depth=[.35,.65,1][c.layer];cloud(c.x*W+par.x*-34*depth,c.y*H+par.y*-16*depth,c.s*(.65+depth*.5)*Math.min(W,1100)/1100,(.28+depth*.4)*(1-night*.45),pal.cloud);}
 var g=geom(t);
 if(level>=5){var rb=['#f87171','#fb923c','#facc15','#4ade80','#38bdf8','#a78bfa'];ctx.lineWidth=13*zoom;for(var i=0;i<rb.length;i++){ctx.strokeStyle=rb[i]+'aa';ctx.beginPath();ctx.arc(g.cx,g.cy+g.ry*.4,g.rx*(1.18-i*.055),Math.PI*1.06,Math.PI*1.94);ctx.stroke();}}
 ctx.fillStyle='rgba(20,30,70,.20)';ctx.beginPath();ctx.ellipse(g.cx,g.cy+g.ry*3.4,g.rx*.78,g.ry*.42,0,0,7);ctx.fill();
 var rock=ctx.createLinearGradient(0,g.cy,0,g.cy+g.ry*3.1);rock.addColorStop(0,night>.6?'#4a4038':'#8a6a52');rock.addColorStop(.55,night>.6?'#332c33':'#6b4f3e');rock.addColorStop(1,night>.6?'#1d1a26':'#46352f');
 ctx.fillStyle=rock;ctx.beginPath();ctx.moveTo(g.cx-g.rx,g.cy);ctx.quadraticCurveTo(g.cx-g.rx*.72,g.cy+g.ry*1.5,g.cx-g.rx*.16,g.cy+g.ry*2.75);ctx.quadraticCurveTo(g.cx,g.cy+g.ry*3.15,g.cx+g.rx*.2,g.cy+g.ry*2.6);ctx.quadraticCurveTo(g.cx+g.rx*.75,g.cy+g.ry*1.4,g.cx+g.rx,g.cy);ctx.closePath();ctx.fill();
 ctx.strokeStyle='rgba(255,255,255,.13)';ctx.lineWidth=3;for(var i=1;i<4;i++){ctx.beginPath();ctx.moveTo(g.cx-g.rx*(1-i*.2),g.cy+g.ry*i*.62);ctx.quadraticCurveTo(g.cx,g.cy+g.ry*(i*.62+.34),g.cx+g.rx*(1-i*.2),g.cy+g.ry*i*.62);ctx.stroke();}
 if(level>=2){var wx=g.cx+g.rx*.58,wy=g.cy+g.ry*.42;var wg=ctx.createLinearGradient(wx,wy,wx,wy+g.ry*2.5);wg.addColorStop(0,'rgba(186,240,255,.95)');wg.addColorStop(1,'rgba(125,211,252,0)');ctx.fillStyle=wg;rr(wx-13*zoom,wy,26*zoom,g.ry*2.45,13*zoom);ctx.fill();ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=2.4;ctx.setLineDash([12,16]);ctx.lineDashOffset=-t*.09;for(var i=-1;i<2;i++){ctx.beginPath();ctx.moveTo(wx+i*8*zoom,wy+6);ctx.lineTo(wx+i*8*zoom,wy+g.ry*2.3);ctx.stroke();}ctx.setLineDash([]);cloud(wx,wy+g.ry*2.5,.55*zoom,.75,pal.cloud);}
 var grass=ctx.createRadialGradient(g.cx-g.rx*.3,g.cy-g.ry*.7,g.rx*.1,g.cx,g.cy,g.rx*1.15);grass.addColorStop(0,night>.6?'#2f7d4f':'#8ee08a');grass.addColorStop(.6,night>.6?'#1f5c3a':'#4cb96a');grass.addColorStop(1,night>.6?'#143d28':'#2c8a4e');
 ctx.fillStyle=grass;ctx.beginPath();ctx.ellipse(g.cx,g.cy,g.rx,g.ry,tilt.x*.025,0,7);ctx.fill();
 ctx.fillStyle='rgba(255,255,255,.16)';ctx.beginPath();ctx.ellipse(g.cx-g.rx*.18,g.cy-g.ry*.3,g.rx*.62,g.ry*.52,tilt.x*.025,0,7);ctx.fill();
 ctx.strokeStyle='rgba(255,238,190,.75)';ctx.lineWidth=9*zoom;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(g.cx-g.rx*.12,g.cy+g.ry*.72);ctx.quadraticCurveTo(g.cx+g.rx*.05,g.cy+g.ry*.25,g.cx-g.rx*.08,g.cy-g.ry*.28);ctx.stroke();
 ctx.fillStyle='rgba(125,211,252,.85)';ctx.beginPath();ctx.ellipse(g.cx+g.rx*.46,g.cy+g.ry*.38,g.rx*.20,g.ry*.30,-.25,0,7);ctx.fill();
 var sorted=trees.slice().sort(function(a,b){return a.y-b.y;});
 for(var i=0;i<sorted.length;i++){var tr=sorted[i];if(tr.y>-.12)continue;var age=Math.min(1,(t-tr.born)/1600),sc=tr.s*(.72+tr.y*.35)*Math.max(.01,back(age));drawTree(g.cx+tr.x*g.rx,g.cy+tr.y*g.ry,sc,t,tr.seed,night);}
 if(level>=3){var hx=g.cx-g.rx*.34,hy=g.cy+g.ry*.08,hs=zoom;ctx.fillStyle='rgba(40,30,20,.22)';ctx.beginPath();ctx.ellipse(hx+8*hs,hy+4*hs,58*hs,13*hs,0,0,7);ctx.fill();ctx.fillStyle=night>.6?'#d8c3a5':'#fff1d6';rr(hx-46*hs,hy-58*hs,92*hs,60*hs,9*hs);ctx.fill();ctx.fillStyle='#b5523c';ctx.beginPath();ctx.moveTo(hx-58*hs,hy-54*hs);ctx.lineTo(hx,hy-102*hs);ctx.lineTo(hx+58*hs,hy-54*hs);ctx.closePath();ctx.fill();ctx.fillStyle='#7a4a2b';rr(hx-11*hs,hy-38*hs,22*hs,40*hs,9*hs);ctx.fill();ctx.fillStyle=night>.35?'#ffd76a':'#bfe8ff';rr(hx-36*hs,hy-42*hs,17*hs,17*hs,4*hs);ctx.fill();rr(hx+20*hs,hy-42*hs,17*hs,17*hs,4*hs);ctx.fill();if(night>.35){ctx.fillStyle='rgba(255,215,106,.22)';ctx.beginPath();ctx.arc(hx,hy-34*hs,52*hs,0,7);ctx.fill();}ctx.fillStyle='rgba(255,255,255,.75)';for(var i=0;i<3;i++){ctx.beginPath();ctx.arc(hx+34*hs+Math.sin(t*.001+i)*5*hs,hy-(92+i*17)*hs-(t*.012+i*13)%34*hs,(6+i*3)*hs,0,7);ctx.fill();}}
 if(level>=4){var lx=g.cx+g.rx*.72,ly=g.cy-g.ry*.08,ls=zoom;if(night>.25){var ba=t*.00045;var bg=ctx.createLinearGradient(lx,ly-118*ls,lx+Math.cos(ba)*330*ls,ly-118*ls+Math.sin(ba)*90*ls);bg.addColorStop(0,'rgba(255,240,170,.55)');bg.addColorStop(1,'rgba(255,240,170,0)');ctx.fillStyle=bg;ctx.beginPath();ctx.moveTo(lx,ly-118*ls);ctx.lineTo(lx+Math.cos(ba)*340*ls,ly-118*ls+Math.sin(ba)*100*ls-34*ls);ctx.lineTo(lx+Math.cos(ba)*340*ls,ly-118*ls+Math.sin(ba)*100*ls+34*ls);ctx.closePath();ctx.fill();}for(var i=0;i<4;i++){ctx.fillStyle=i%2?'#e4574d':'#fff7e8';var ww=(34-i*4)*ls;ctx.fillRect(lx-ww/2,ly-(i+1)*27*ls,ww,27*ls);}ctx.fillStyle='#334155';ctx.beginPath();ctx.moveTo(lx-21*ls,ly-108*ls);ctx.lineTo(lx,ly-140*ls);ctx.lineTo(lx+21*ls,ly-108*ls);ctx.closePath();ctx.fill();ctx.fillStyle='#ffe27a';ctx.shadowColor='#ffe27a';ctx.shadowBlur=24;ctx.beginPath();ctx.arc(lx,ly-114*ls,8*ls,0,7);ctx.fill();ctx.shadowBlur=0;}
 for(var i=0;i<sorted.length;i++){var tr=sorted[i];if(tr.y<=-.12)continue;var age=Math.min(1,(t-tr.born)/1600),sc=tr.s*(.72+tr.y*.35)*Math.max(.01,back(age));drawTree(g.cx+tr.x*g.rx,g.cy+tr.y*g.ry,sc,t,tr.seed,night);}
 if(t-lastSpawn>3400&&drops.length<12&&trees.length){lastSpawn=t;var mature=trees.filter(function(tr){return t-tr.born>1600;});if(mature.length){var tr=mature[Math.floor(Math.random()*mature.length)];var px=g.cx+tr.x*g.rx,py=g.cy+tr.y*g.ry-78*tr.s*zoom;drops.push({x:px,y:py,gy:g.cy+tr.y*g.ry+16*zoom,vy:0,born:t,landed:false});}}
 for(var i=drops.length-1;i>=0;i--){var d=drops[i];if(!d.landed){d.vy+=dt*.0016;d.y+=d.vy*dt*.06;if(d.y>=d.gy){d.y=d.gy;if(d.vy>2.2)d.vy*=-.38;else d.landed=true;}}if(t-d.born>30000){drops.splice(i,1);continue;}var blink=t-d.born>24000?(Math.sin(t*.02)>0?1:.3):1;ctx.globalAlpha=blink;drawCone(d.x,d.y+Math.sin(t*.004+i)*2,zoom*(1+Math.sin(t*.005+i)*.07),d.landed);ctx.globalAlpha=1;}
 for(var i=0;i<parts.length;i++){var p=parts[i];p.y-=p.v*dt*.001;p.x+=Math.sin(t*.001+p.p)*.00035;if(p.y<-.03){p.y=1.03;p.x=Math.random();}if(night>.55){ctx.fillStyle='rgba(190,242,100,'+(.35+.6*Math.abs(Math.sin(t*.003+p.p)))+')';ctx.shadowColor='#bef264';ctx.shadowBlur=12;ctx.beginPath();ctx.arc(p.x*W,p.y*H,p.s,0,7);ctx.fill();ctx.shadowBlur=0;}else{ctx.save();ctx.translate(p.x*W,p.y*H);ctx.rotate(t*.001+p.p);ctx.fillStyle='rgba(255,183,213,.75)';ctx.beginPath();ctx.ellipse(0,0,p.s*2.1,p.s*1.15,0,0,7);ctx.fill();ctx.restore();}}
 for(var i=fires.length-1;i>=0;i--){var f=fires[i];f.x+=f.vx;f.y+=f.vy;f.vy+=.045;f.vx*=.985;f.life-=.011;if(f.life<=0){fires.splice(i,1);continue;}ctx.globalAlpha=f.life;ctx.fillStyle=f.c;ctx.shadowColor=f.c;ctx.shadowBlur=14;ctx.beginPath();ctx.arc(f.x,f.y,3.2,0,7);ctx.fill();}ctx.globalAlpha=1;ctx.shadowBlur=0;
 ctx.font='800 20px sans-serif';ctx.textAlign='center';for(var i=floats.length-1;i>=0;i--){var f=floats[i];f.y-=dt*.055;f.life-=dt*.00075;if(f.life<=0){floats.splice(i,1);continue;}ctx.globalAlpha=f.life;ctx.fillStyle='#fff7cc';ctx.shadowColor='rgba(0,0,0,.4)';ctx.shadowBlur=8;ctx.fillText(f.txt,f.x,f.y);}ctx.globalAlpha=1;ctx.shadowBlur=0;
 cloud(W*.12+par.x*-58,H*.88,.95,.5*(1-night*.4),pal.cloud);cloud(W*.9+par.x*-58,H*.92,1.1,.45*(1-night*.4),pal.cloud);
}
var lastT=performance.now();
function loop(t){var dt=Math.min(50,t-lastT);lastT=t;draw(t,dt);exerciseTick(t);requestAnimationFrame(loop);}
requestAnimationFrame(loop);hud();
var pointers={},downAt=null,dragged=false,pinchD=0;
cv.addEventListener('pointerdown',function(e){pointers[e.pointerId]={x:e.clientX,y:e.clientY};downAt={x:e.clientX,y:e.clientY,t:performance.now()};dragged=false;if(Object.keys(pointers).length===2){var p=Object.values(pointers);pinchD=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}cv.setPointerCapture(e.pointerId);});
cv.addEventListener('pointermove',function(e){mouse.x=e.clientX/W;mouse.y=e.clientY/H;if(pointers[e.pointerId]){var prev=pointers[e.pointerId];pointers[e.pointerId]={x:e.clientX,y:e.clientY};if(Object.keys(pointers).length===2){var p=Object.values(pointers),d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);if(pinchD)zoomT=Math.max(.68,Math.min(1.65,zoomT*d/pinchD));pinchD=d;dragged=true;}else if(downAt&&Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y)>8){dragged=true;tiltT.x=Math.max(-1,Math.min(1,tiltT.x+(e.clientX-prev.x)*.006));tiltT.y=Math.max(-1,Math.min(1,tiltT.y+(e.clientY-prev.y)*.006));}}});
function pointerUp(e){delete pointers[e.pointerId];if(dragged||!downAt)return;var x=e.clientX,y=e.clientY,t=performance.now(),g=geom(t);
 for(var i=drops.length-1;i>=0;i--){if(Math.hypot(x-drops[i].x,y-drops[i].y)<42){var d=drops.splice(i,1)[0];addCones(1,d.x,d.y-24);burst(d.x,d.y);return;}}
 var nx=(x-g.cx)/g.rx,ny=(y-g.cy)/g.ry;
 if(nx*nx+ny*ny<.88){if(trees.length>=60){toast('🌲 岛上已经郁郁葱葱啦');return;}trees.push({x:nx,y:ny,s:.75+Math.random()*.5,born:t,seed:Math.random()*10});persist();floats.push({x:x,y:y-18,txt:'🌱 种下一棵松树',life:1});}
 else{burst(x,y);}}
cv.addEventListener('pointerup',pointerUp);cv.addEventListener('pointercancel',function(e){delete pointers[e.pointerId];});
cv.addEventListener('wheel',function(e){e.preventDefault();zoomT=Math.max(.68,Math.min(1.65,zoomT*(e.deltaY<0?1.09:.92)));},{passive:false});
var MOVES=[['🙆','转一转颈','慢慢把头转向左边，再转向右边，肩膀放松别耸起来。'],['🤷','沉一沉肩','双肩用力向上耸起停两秒，再一下子放下来，重复几次。'],['🌀','扭一扭腰','坐直，身体轻轻向左扭转，再向右扭转，呼吸保持均匀。'],['🌬️','深呼吸','鼻子慢慢吸气四秒，停一停，再缓缓把气吐干净。']];
var exStart=0,exOn=false;
document.getElementById('moveBtn').addEventListener('click',function(){exOn=true;exStart=performance.now();document.getElementById('exercise').classList.add('show');});
document.getElementById('exCancel').addEventListener('click',function(){exOn=false;document.getElementById('exercise').classList.remove('show');toast('没关系，想动的时候再来 🌿');});
function exerciseTick(t){if(!exOn)return;var el=(t-exStart)/1000,idx=Math.min(3,Math.floor(el/7.5)),m=MOVES[idx];document.getElementById('exEmoji').textContent=m[0];document.getElementById('exTitle').textContent=m[1];document.getElementById('exDesc').textContent=m[2];document.getElementById('exCount').textContent='第 '+(idx+1)+' / 4 个动作 · 还剩 '+Math.max(0,Math.ceil(30-el))+' 秒 · 完成奖励 10 颗松果';document.getElementById('ring').style.strokeDashoffset=339.3*(1-Math.min(1,el/30));if(el>=30){exOn=false;document.getElementById('exercise').classList.remove('show');var g=geom(t);addCones(10,g.cx,g.cy-g.ry*1.5);for(var i=0;i<5;i++)(function(i){setTimeout(function(){burst(g.cx+(Math.random()-.5)*g.rx*1.7,g.cy-g.ry*(1.2+Math.random()));},i*260);})(i);toast('🎆 动完啦！奖励 10 颗松果，肩颈松快些了吗？');}}
function tickClock(){var now=new Date();document.getElementById('clock').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now);document.getElementById('date').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'}).format(now)+' · '+palette(bjHour()).label;}
tickClock();setInterval(tickClock,1000);
fetch('/api/health').then(function(r){return r.json();}).then(function(d){document.getElementById('status').textContent=d.ok?'运行中 · 云端小岛在线':'小岛状态异常';}).catch(function(){document.getElementById('status').textContent='运行中 · 达拉斯';});
setTimeout(function(){toast('👋 点一点岛面，种下你的第一棵松树吧');},900);
</script></body></html>`);});
app.get('/api/health',(req,res)=>{res.json({ok:true,uptime:process.uptime(),time:new Date().toISOString()});});
app.get('/api/time',(req,res)=>{const now=new Date();res.json({beijing:beijingTime(now),utc:now.toISOString()});});
app.listen(port,()=>{console.log('sxltx-container listening on port '+port);});
