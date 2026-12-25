const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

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

// ---------------- Web UI ----------------
app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<title>Ball67 → Wiseplay</title>
<style>
  *{box-sizing:border-box}
  html,body{margin:0;padding:0}
  body{background:#0a0d11;color:#eee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:14px;line-height:1.5}
  h1{font-size:20px;margin:6px 0 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .card{background:#161b22;border-radius:10px;padding:14px;margin-bottom:14px}
  .card h2{font-size:15px;margin:0 0 10px;color:#f97316}
  .card p{font-size:12px;color:#aaa;margin:0 0 8px}
  input,textarea{width:100%;padding:10px;border-radius:8px;border:2px solid #333;background:#1a1a1f;color:#fff;font-size:14px;font-family:inherit}
  input:focus,textarea:focus{outline:none;border-color:#f97316}
  textarea{min-height:100px;resize:vertical}
  button{padding:12px 18px;border-radius:8px;border:0;background:#f97316;color:#fff;font-weight:700;cursor:pointer;font-size:14px;margin-top:8px}
  button:active{transform:scale(.98)}
  button.wiseplay{background:#10b981}
  button.copy{background:#8b5cf6}
  button.ghost{background:#2a2a33}
  #result{margin-top:12px;padding:12px;border-radius:8px;background:#0f1a14;border:1px solid #10b981;display:none;word-break:break-all}
  #result a{color:#10b981}
  #result .url{font-size:12px;color:#86efac;font-family:monospace;margin-top:6px}
  .btn-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
  .tip{font-size:11px;color:#777;margin-top:8px}
</style>
</head>
<body>
<h1>⚽ Ball67 → Wiseplay</h1>

<div class="card">
  <h2>1. ดึง HTML จาก Ball67 (ทำในเบราว์เซอร์)</h2>
  <p>เปิดหน้าเว็บ Ball67 ในเบราว์เซอร์ของคุณ → View Source → คัดลอก HTML ทั้งหน้า → วางด้านล่าง</p>
  <input id="slug" placeholder="เช่น truesports7 (ตั้งชื่อเล่น)" />
  <textarea id="html" placeholder="วาง HTML ที่คัดลอกจาก ball67.com/channels/..."></textarea>
  <button onclick="extract()">🔍 ดึง m3u8</button>
  <div class="tip">💡 บนมือถือ: ใช้ Chrome → เมนู ⋮ → "ดูซอร์สโค้ดของหน้าเว็บ" → เลือกทั้งหมด → คัดลอก</div>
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

async function extract() {
  const html = document.getElementById('html').value;
  if (!html) { alert('วาง HTML ก่อน'); return; }
  const res = await fetch('/api/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html })
  });
  const data = await res.json();
  if (data.url) {
    foundUrl = data.url;
    document.getElementById('m3u8Url').textContent = data.url;
    document.getElementById('result').style.display = 'block';
    document.getElementById('result').scrollIntoView({ behavior: 'smooth' });
  } else {
    alert('ไม่พบ m3u8 ใน HTML ที่วาง — ลองตรวจว่าคัดลอกมาครบไหม');
  }
}

function copyUrl() {
  navigator.clipboard.writeText(foundUrl).then(() => alert('คัดลอกแล้ว! เปิด Wiseplay → เพิ่ม URL'));
}

function openWiseplay() {
  const isHttps = foundUrl.startsWith('https');
  const hostPath = foundUrl.replace(/^https?:\/\//, '');
  const intentUrl = 'intent://' + hostPath + '#Intent;scheme=' + (isHttps ? 'https' : 'http') + ';package=com.wiseplay.tv;end';
  navigator.clipboard.writeText(foundUrl).catch(() => {});
  window.location.href = intentUrl;
  setTimeout(() => {
    alert('ถ้า Wiseplay ไม่เปิดอัตโนมัติ: URL ถูกคัดลอกแล้ว → เปิด Wiseplay → เพิ่ม URL → วาง');
  }, 1000);
}
</script>
</body>
</html>`);
});

// ---------------- API: Extract ----------------
app.post('/api/extract', async (req, res) => {
  try {
    const { html } = req.body;
    const url = findM3u8(html);
    res.json({ url, ok: !!url });
  } catch (e) {
    res.json({ url: '', error: e.message });
  }
});

// ---------------- API: Fallback fetch (ถ้าอยากลองดึงเอง) ----------------
app.get('/api/fetch', async (req, res) => {
  try {
    const slug = req.query.slug;
    if (!slug) return res.json({ error: 'missing slug' });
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
    res.json({ url, html_len: html.length, ok: !!url });
  } catch (e) {
    res.json({ url: '', error: e.message });
  }
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`Ball67 → Wiseplay running on http://localhost:${PORT}`));
