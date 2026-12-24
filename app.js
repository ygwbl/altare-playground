const express = require('express');
const app = express();
const port = process.env.PORT || 3000;

function beijingTime(date) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
  }).format(date);
}

app.get('/', (req, res) => {
  res.type('html').send('<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>sxltx 的小服务器</title></head><body><h1>sxltx 的小服务器</h1><p>服务器运行中</p></body></html>');
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime(), time: new Date().toISOString() });
});

app.get('/api/time', (req, res) => {
  const now = new Date();
  res.json({ time: now.toISOString(), beijing: beijingTime(now), timestamp: now.getTime() });
});

app.listen(port, () => {
  console.log('sxltx server listening on port ' + port);
});
