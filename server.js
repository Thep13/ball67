const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const BASE_URL = 'https://ball67.com';
const UA = 'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

// ---------------- Extractors ----------------
function cleanText(t) {
  return (t || '').replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

function findM3u8(text) {
  if (!text) return '';
  const s = cleanText(text);
  const pats = [
    /(https?:\/\/[a-z0-9.-]*cdncloudbot\.com\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?)/i,
    /(https?:\/\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?)/i,
    /"file"\s*:\s*"(https?:[^"]+)"/i,
    /"source"\s*:\s*"(https?:[^"]+)"/i,
    /(https?:\/\/[^\s"'<>]+\.mp4(?:\?[^\s"'<>]*)?)/i
  ];
  for (const p of pats) {
    const m = s.match(p);
    if (m && m[1]) return m[1];
  }
  return '';
}

function findChannelsFromHtml(html) {
  const $ = cheerio.load(html);
  const channels = [];
  const seen = new Set();
  $('a[href^="/channels/"]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const slug = href.replace(/^\/channels\//, '').replace(/\/$/, '');
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    const imgTag = $(el).find('img').first();
    let logo = imgTag.attr('src') || '';
    if (logo.startsWith('/')) logo = BASE_URL + logo;
    if (logo.startsWith('//')) logo = 'https:' + logo;
    try { logo = new URL(logo).toString(); } catch(_) {}
    const name = $(el).find('div.uppercase').text().trim() || imgTag.attr('alt') || slug;
    const groupTitle = $(el).closest('.space-y-3').find('h2').first().text().trim();
    channels.push({ slug, name, cat: groupTitle || '', logo });
  });
  return channels;
}

// ---------------- Web UI: หน้าแรก (iframe + extract) ----------------
app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<title>Ball67 → Wiseplay</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%;background:#0a0d11;color:#eee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;overflow:hidden}
  #topbar{position:fixed;top:0;left:0;right:0;height:44px;background:#f97316;color:#fff;padding:0 14px;display:flex;align-items:center;justify-content:space-between;z-index:9999;font-size:13px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,.5)}
  #topbar .title{display:flex;align-items:center;gap:8px}
  #topbar .btns{display:flex;gap:6px}
  #topbar button, #topbar a{background:rgba(0,0,0,.3);color:#fff;border:0;padding:8px 12px;border-radius:6px;cursor:pointer;font-weight:700;font-size:13px;text-decoration:none}
  #topbar button:active{transform:scale(.96)}
  iframe{width:100%;height:100%;border:0;display:block;position:absolute;top:44px;left:0;right:0;bottom:0}
  #frameWrap{position:fixed;top:44px;left:0;right:0;bottom:0;overflow:auto;background:#fff}
  #frameWrap iframe{position:static;height:100vh}
</style>
</head>
<body>
<div id="topbar">
  <div class="title">⚽ Ball67 → Wiseplay</div>
  <div class="btns">
    <a href="/extract" target="_blank">🔗 Extract m3u8</a>
    <button onclick="reload()">🔄 รีเฟรช</button>
  </div>
</div>
<div id="frameWrap">
  <iframe id="frame" src="${BASE_URL}/channels" allowfullscreen referrerpolicy="no-referrer"></iframe>
</div>
<script>
function reload(){ document.getElementById('frame').src = '${BASE_URL}/channels?t=' + Date.now(); }
</script>
</body>
</html>`);
});

// ---------------- Web UI: Extract Tool ----------------
app.get('/extract', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>🔍 Extract m3u8 → Wiseplay</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#0a0d11;color:#eee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:16px;line-height:1.5}
  h1{font-size:20px;margin-bottom:12px}
  .card{background:#161b22;border-radius:12px;padding:16px;margin-bottom:14px}
  .card h2{font-size:15px;color:#f97316;margin-bottom:10px}
  .card p{font-size:12px;color:#aaa;margin-bottom:10px}
  input,textarea{width:100%;padding:10px;border-radius:8px;border:2px solid #333;background:#1a1a1f;color:#fff;font-size:14px;font-family:monospace}
  input:focus,textarea:focus{outline:none;border-color:#f97316}
  textarea{min-height:140px;resize:vertical}
  button{padding:12px 18px;border:0;border-radius:8px;background:#f97316;color:#fff;font-weight:700;cursor:pointer;font-size:14px;margin-top:10px}
  button:active{transform:scale(.98)}
  button.wiseplay{background:#10b981}
  button.copy{background:#8b5cf6}
  button.ghost{background:#2a2a33;width:100%}
  #result{margin-top:12px;padding:14px;background:#0f1a14;border:1px solid #10b981;border-radius:8px;display:none;word-break:break-all}
  #result .url{font-size:12px;color:#86efac;font-family:monospace;margin:8px 0}
  .btn-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
  .tip{font-size:11px;color:#777;margin-top:8px;line-height:1.6}
</style>
</head>
<body>
<h1>🔍 Extract m3u8 → Wiseplay</h1>

<div class="card">
  <h2>1. วาง HTML ที่คัดลอกจาก Ball67</h2>
  <p>เปิดหน้า <b>ball67.com/channels/...</b> ในเบราว์เซอร์ → View Source (ดูซอร์สโค้ด) → เลือกทั้งหมด → คัดลอก → วางด้านล่าง</p>
  <input id="slug" placeholder="ตั้งชื่อช่อง เช่น truesports7 (ไม่บังคับ)" />
  <textarea id="html" placeholder="วาง HTML ที่คัดลอกมา..."></textarea>
  <button onclick="extract()">🔍 ดึง m3u8</button>
  <div class="tip">
    💡 <b>วิธี View Source บนมือถือ:</b><br>
    • Chrome Android: เปิด <code>view-source:https://ball67.com/channels/truesports7</code> ใน address bar<br>
    • หรือใช้ Extension "View Source"<br>
    • หรือใช้ Kiwi Browser (มี DevTools)
  </div>
</div>

<div class="card" id="result">
  <h2>✅ พบ m3u8</h2>
  <div class="url" id="m3u8Url"></div>
  <div class="btn-row">
    <button class="wiseplay" onclick="openWiseplay()">📺 เปิด Wiseplay</button>
    <button class="copy" onclick="copyUrl()">📋 Copy m3u8</button>
  </div>
</div>

<script>
let foundUrl = '';
async function extract(){
  const html = document.getElementById('html').value;
  if(!html){ alert('วาง HTML ก่อน'); return; }
  const r = await fetch('/api/extract', {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({html})
  });
  const data = await r.json();
  if(data.url){
    foundUrl = data.url;
    document.getElementById('m3u8Url').textContent = data.url;
    document.getElementById('result').style.display = 'block';
    document.getElementById('result').scrollIntoView({behavior:'smooth'});
  } else {
    alert('ไม่พบ m3u8 ใน HTML — ลองตรวจว่าคัดลอกมาครบไหม');
  }
}
function copyUrl(){
  navigator.clipboard.writeText(foundUrl).then(()=>alert('📋 คัดลอกแล้ว! เปิด Wiseplay → เพิ่ม URL → วาง'));
}
function openWiseplay(){
  const isHttps = foundUrl.startsWith('https');
  const hostPath = foundUrl.replace(/^https?:\\/\\//, '');
  const intentUrl = 'intent://' + hostPath + '#Intent;scheme=' + (isHttps ? 'https' : 'http') + ';package=com.wiseplay.tv;end';
  navigator.clipboard.writeText(foundUrl).catch(()=>{});
  window.location.href = intentUrl;
  setTimeout(()=>alert('ถ้า Wiseplay ไม่เปิด: URL ถูกคัดลอกแล้ว → เปิด Wiseplay → เพิ่ม URL → วาง'), 1000);
}
</script>
</body>
</html>`);
});

// ---------------- API: Extract ----------------
app.post('/api/extract', (req, res) => {
  try {
    const html = req.body.html || '';
    const url = findM3u8(html);
    res.json({ url, ok: !!url });
  } catch (e) {
    res.json({ url: '', error: e.message });
  }
});

// ---------------- API: Try direct fetch (fallback) ----------------
app.get('/api/stream/:slug', async (req, res) => {
  try {
    const { slug } = req.params;
    const pageUrl = `${BASE_URL}/channels/${slug}`;
    const r = await axios.get(pageUrl, {
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8',
        'Referer': BASE_URL + '/'
      },
      timeout: 15000,
      validateStatus: () => true
    });
    const html = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
    const url = findM3u8(html);
    res.json({ url, html_len: html.length, ok: !!url, error: url ? undefined : 'ไม่พบ m3u8 (อาจติด Cloudflare)' });
  } catch (e) {
    res.json({ url: '', error: e.message });
  }
});

// ---------------- API: Parse channels from pasted HTML ----------------
app.post('/api/channels', (req, res) => {
  try {
    const html = req.body.html || '';
    const channels = findChannelsFromHtml(html);
    res.json({ channels, count: channels.length });
  } catch (e) {
    res.json({ channels: [], error: e.message });
  }
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`Ball67 → Wiseplay running on http://localhost:${PORT}`));
