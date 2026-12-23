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
  const now = beijingTime(new Date());
  res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>sxltx 的小服务器</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; background: radial-gradient(circle at top, #1e293b 0, #0f172a 55%, #020617 100%); color: #e2e8f0; display: flex; align-items: center; justify-content: center; padding: 32px 16px; }
  main { width: 100%; max-width: 760px; }
  h1 { font-size: 40px; margin: 0 0 8px; }
  .sub { color: #94a3b8; margin: 0 0 28px; }
  .status { background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); border-radius: 16px; padding: 20px 24px; margin-bottom: 24px; line-height: 2; }
  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #4ade80; margin-right: 8px; box-shadow: 0 0 10px #4ade80; }
  .clock { font-size: 24px; font-weight: 600; color: #f8fafc; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px; }
  a.card, .card { display: block; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); border-radius: 16px; padding: 20px; color: inherit; text-decoration: none; transition: transform .15s ease, border-color .15s ease; }
  a.card:hover { transform: translateY(-3px); border-color: #38bdf8; }
  .card h2 { font-size: 18px; margin: 0 0 8px; }
  .card p { margin: 0; color: #94a3b8; font-size: 14px; line-height: 1.6; word-break: break-all; }
  footer { text-align: center; color: #64748b; font-size: 13px; margin-top: 32px; }
</style>
</head>
<body>
<main>
  <h1>sxltx 的小服务器</h1>
  <p class="sub">一台跑在云端的小机器，安安静静地工作着。</p>
  <section class="status">
    <div><span class="dot"></span>服务器状态：运行中</div>
    <div>部署地区：达拉斯（Dallas）</div>
    <div>运行环境：Node.js + Express</div>
    <div>当前北京时间：<span class="clock" id="clock">${now}</span></div>
  </section>
  <section class="cards">
    <a class="card" href="https://sxltx-app.go.altare.global">
      <h2>松屿微动落地页</h2>
      <p>https://sxltx-app.go.altare.global</p>
    </a>
    <a class="card" href="https://blog.hlat.xyz">
      <h2>博客</h2>
      <p>https://blog.hlat.xyz</p>
    </a>
    <div class="card">
      <h2>小程序「松屿微动」</h2>
      <p>微信搜索「松屿微动」，免费跟练。</p>
    </div>
  </section>
  <footer>Powered by Altare Always Free</footer>
</main>
<script>
  function tick() {
    var el = document.getElementById('clock');
    el.textContent = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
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

app.listen(port, '0.0.0.0', () => {
  console.log('altare-playground listening on port ' + port);
});
