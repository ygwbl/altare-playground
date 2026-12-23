const express = require('express');

const app = express();
const port = process.env.PORT || 3000;

function beijingTime(date) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(date);
}

app.get('/', (req, res) => {
  res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>sxltx 的小服务器</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { color-scheme: dark; }
  body {
    min-height: 100vh;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
    color: #e6eaf2;
    background-color: #05070d;
    background-image:
      radial-gradient(ellipse 60% 45% at 50% -10%, rgba(99, 102, 241, .22), transparent 70%),
      radial-gradient(ellipse 45% 35% at 85% 15%, rgba(56, 189, 248, .12), transparent 70%),
      radial-gradient(ellipse 50% 40% at 10% 90%, rgba(167, 139, 250, .10), transparent 70%),
      linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px);
    background-size: auto, auto, auto, 72px 72px, 72px 72px;
    display: flex; align-items: center; justify-content: center;
    padding: 56px 24px 40px;
    -webkit-font-smoothing: antialiased;
  }
  main { width: 100%; max-width: 920px; }
  .pill {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 6px 14px 6px 11px; border-radius: 999px;
    background: rgba(255,255,255,.05);
    border: 1px solid rgba(255,255,255,.10);
    backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    font-size: 13px; color: #a8b0c2; letter-spacing: .02em;
  }
  .dot { position: relative; width: 8px; height: 8px; border-radius: 50%; background: #34d399; }
  .dot::after {
    content: ""; position: absolute; inset: -4px; border-radius: 50%;
    border: 1px solid rgba(52, 211, 153, .55);
    animation: pulse 2.2s ease-out infinite;
  }
  @keyframes pulse { 0% { transform: scale(.5); opacity: 1; } 100% { transform: scale(1.25); opacity: 0; } }
  h1 {
    margin-top: 28px;
    font-size: clamp(42px, 7vw, 68px);
    font-weight: 700; letter-spacing: -0.02em; line-height: 1.12;
    background: linear-gradient(180deg, #ffffff 30%, #9aa6bd 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .sub { margin-top: 16px; font-size: 16px; line-height: 1.7; color: #8b94a9; max-width: 560px; }
  .clock-card {
    margin-top: 44px; padding: 30px 34px;
    border-radius: 20px;
    background: linear-gradient(160deg, rgba(255,255,255,.07), rgba(255,255,255,.025));
    border: 1px solid rgba(255,255,255,.10);
    backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    box-shadow: 0 24px 60px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08);
    display: flex; align-items: baseline; justify-content: space-between; gap: 20px; flex-wrap: wrap;
  }
  .clock-label { font-size: 12px; letter-spacing: .28em; color: #6e7890; text-transform: uppercase; }
  .clock {
    margin-top: 8px;
    font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
    font-size: clamp(40px, 6.5vw, 60px); font-weight: 600; letter-spacing: .01em;
    font-variant-numeric: tabular-nums; color: #f4f6fb; line-height: 1;
  }
  .date { font-size: 14px; color: #8b94a9; text-align: right; line-height: 1.8; }
  .date .tz { color: #5d677c; font-size: 12px; letter-spacing: .12em; }
  .cards { margin-top: 20px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
  .card {
    display: block; text-decoration: none; color: inherit;
    padding: 26px 26px 24px; border-radius: 18px;
    background: linear-gradient(160deg, rgba(255,255,255,.06), rgba(255,255,255,.02));
    border: 1px solid rgba(255,255,255,.09);
    backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    box-shadow: 0 18px 44px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.06);
    transition: transform .35s cubic-bezier(.22,1,.36,1), border-color .35s ease, background .35s ease;
  }
  a.card:hover { transform: translateY(-5px); border-color: rgba(165, 180, 252, .45); background: linear-gradient(160deg, rgba(255,255,255,.09), rgba(255,255,255,.03)); }
  .card-top { display: flex; align-items: center; justify-content: space-between; }
  .card-tag { font-size: 11px; letter-spacing: .24em; color: #6e7890; text-transform: uppercase; }
  .arrow { color: #a5b4fc; font-size: 16px; transition: transform .35s cubic-bezier(.22,1,.36,1); }
  a.card:hover .arrow { transform: translate(3px, -3px); }
  .card h2 { margin-top: 16px; font-size: 19px; font-weight: 600; letter-spacing: .01em; color: #eef1f8; }
  .card p { margin-top: 9px; font-size: 13.5px; line-height: 1.7; color: #8b94a9; }
  footer { margin-top: 48px; text-align: center; font-size: 12.5px; letter-spacing: .06em; color: #525c70; }
  @media (max-width: 720px) {
    body { padding: 40px 18px 32px; align-items: flex-start; }
    .cards { grid-template-columns: 1fr; }
    .clock-card { padding: 24px 22px; }
    .date { text-align: left; }
  }
</style>
</head>
<body>
<main>
  <span class="pill"><span class="dot"></span>运行中 · 达拉斯</span>
  <h1>sxltx 的小服务器</h1>
  <p class="sub">一台跑在云端的小机器，安安静静地工作着。这里是它的门牌，也是几个小作品的入口。</p>

  <section class="clock-card">
    <div>
      <div class="clock-label">Beijing Time</div>
      <div class="clock" id="clock">--:--:--</div>
    </div>
    <div class="date">
      <div id="date">—</div>
      <div class="tz">Asia / Shanghai · UTC+8</div>
    </div>
  </section>

  <section class="cards">
    <a class="card" href="https://sxltx-app.go.altare.global">
      <div class="card-top"><span class="card-tag">Landing</span><span class="arrow">↗</span></div>
      <h2>松屿微动</h2>
      <p>落地页 · sxltx-app.go.altare.global</p>
    </a>
    <a class="card" href="https://blog.hlat.xyz">
      <div class="card-top"><span class="card-tag">Blog</span><span class="arrow">↗</span></div>
      <h2>纸境工坊</h2>
      <p>博客 · blog.hlat.xyz</p>
    </a>
    <div class="card">
      <div class="card-top"><span class="card-tag">Mini Program</span><span class="arrow">⌕</span></div>
      <h2>小程序</h2>
      <p>在微信里搜索「松屿微动」即可找到。</p>
    </div>
  </section>

  <footer>Powered by Altare Always Free</footer>
</main>
<script>
  function tick() {
    var now = new Date();
    var time = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).format(now);
    var date = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
    }).format(now);
    document.getElementById('clock').textContent = time;
    document.getElementById('date').textContent = date;
  }
  tick();
  setInterval(tick, 1000);
</script>
</body>
</html>`);
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime(), time: new Date().toISOString() });
});

app.get('/api/time', (req, res) => {
  const now = new Date();
  res.json({ beijing: beijingTime(now), utc: now.toISOString() });
});

app.listen(port, () => {
  console.log('sxltx-container listening on port ' + port);
});
