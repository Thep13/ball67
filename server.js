const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const BASE_URL = 'https://ball67.com';

// ---------------- Extractors ----------------
function findM3u8(text) {
  if (!text) return '';
  const s = (text || '').replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/\\"/g, '"');
  const pats = [
    /(https?:\/\/[a-z0-9.-]*cdncloudbot\.com\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?)/i,
    /(https?:\/\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?)/i,
    /"file"\s*:\s*"(https?:[^"]+)"/i,
    /"source"\s*:\s*"(https?:[^"]+)"/i
  ];
  for (const p of pats) {
    const m = s.match(p);
    if (m && m[1]) return m[1];
  }
  return '';
}

// ---------------- Web UI: หน้าแรก (iframe + tool links) ----------------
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
  #topbar{position:fixed;top:0;left:0;right:0;height:44px;background:#f97316;color:#fff;padding:0 14px;display:flex;align-items:center;justify-content:space-between;z-index:9999;font-size:13px;font-weight:700}
  #topbar .btns{display:flex;gap:6px}
  #topbar a{background:rgba(0,0,0,.3);color:#fff;padding:8px 12px;border-radius:6px;text-decoration:none;font-weight:700;font-size:13px}
  #frameWrap{position:fixed;top:44px;left:0;right:0;bottom:0;overflow:auto;background:#fff}
  iframe{width:100%;height:100%;border:0;display:block;background:#fff}
</style>
</head>
<body>
<div id="topbar">
  <div>⚽ Ball67 → Wiseplay</div>
  <div class="btns">
    <a href="/clean" target="_blank">✂️ Clean</a>
    <a href="/extract" target="_blank">🔗 Extract</a>
  </div>
</div>
<div id="frameWrap">
  <iframe src="${BASE_URL}/channels" referrerpolicy="no-referrer"></iframe>
</div>
</body>
</html>`);
});

// ---------------- Web UI: Clean (วาง HTML → ตัด ads → แสดงใน srcdoc) ----------------
app.get('/clean', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<title>✂️ Clean Ball67</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#0a0d11;color:#eee;font-family:sans-serif;padding:14px}
  h1{font-size:18px;margin-bottom:10px}
  textarea{width:100%;min-height:120px;background:#1a1a1f;color:#fff;border:2px solid #333;border-radius:8px;padding:10px;font-family:monospace;font-size:12px}
  button{padding:12px 18px;border:0;border-radius:8px;background:#f97316;color:#fff;font-weight:700;cursor:pointer;margin-top:8px;font-size:14px}
  iframe{width:100%;height:600px;border:0;border-radius:8px;margin-top:12px;background:#fff}
  .tip{font-size:11px;color:#777;margin-top:8px;line-height:1.6}
</style>
</head>
<body>
<h1>✂️ Clean Ball67 (วาง HTML → ตัด ads)</h1>
<textarea id="html" placeholder="วาง HTML จาก Ball67 (View Source)"></textarea>
<button onclick="clean()">✂️ Clean &amp; Show</button>
<div class="tip">💡 View Source: เปิด <code>view-source:https://ball67.com/channels</code> → คัดลอก → วาง</div>
<iframe id="frame"></iframe>
<script>
async function clean(){
  const html = document.getElementById('html').value;
  if(!html){ alert('วาง HTML ก่อน'); return; }
  const r = await fetch('/api/clean', {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({html})
  });
  const data = await r.json();
  if(data.html){
    document.getElementById('frame').srcdoc = data.html;
  } else alert('Error: ' + (data.error||''));
}
</script>
</body>
</html>`);
});

// ---------------- API: Clean HTML (ตัด ads/banner/footer/header) ----------------
app.post('/api/clean', (req, res) => {
  try {
    const html = req.body.html || '';
    const $ = cheerio.load(html);

    // ตัด ads, banner, footer, header ออก
    $('header').remove();
    $('footer').remove();
    $('.banner-side').remove();
    $('.banner-left').remove();
    $('.banner-right').remove();
    $('.banner-bottom').remove();
    $('.ad-slot').remove();
    $('.adsok').remove();
    $('script').each((_, el) => {
      const src = $(el).attr('src') || '';
      const t = $(el).html() || '';
      if (src.includes('histats') || src.includes('googletagmanager') || src.includes('adsok') || t.includes('ads') || t.includes('banner')) {
        $(el).remove();
      }
    });
    $('[id*="banner"]').remove();
    $('[class*="banner"]').remove();
    $('a[href*="debet"], a[href*="world88"], a[href*="x-venus"], a[href*="มั่นคง88"]').remove();

    // ปรับ CSS ให้เนื้อหาเต็มจอ
    $('body').css({ 'padding-top': '0', 'padding-bottom': '0' });

    const cleaned = $.html();
    res.json({ html: cleaned, original_len: html.length, cleaned_len: cleaned.length });
  } catch (e) {
    res.json({ html: '', error: e.message });
  }
});

// ---------------- Web UI: Extract m3u8 ----------------
app.get('/extract', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>🔍 Extract m3u8 → Wiseplay</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#0a0d11;color:#eee;font-family:sans-serif;padding:16px;line-height:1.5}
  h1{font-size:20px;margin-bottom:12px}
  .card{background:#161b22;border-radius:12px;padding:16px;margin-bottom:14px}
  .card h2{font-size:15px;color:#f97316;margin-bottom:10px}
  .card p{font-size:12px;color:#aaa;margin-bottom:10px}
  textarea{width:100%;min-height:140px;background:#1a1a1f;color:#fff;border:2px solid #333;border-radius:8px;padding:10px;font-family:monospace;font-size:12px}
  button{padding:12px 18px;border:0;border-radius:8px;background:#f97316;color:#fff;font-weight:700;cursor:pointer;font-size:14px;margin-top:10px}
  button.wiseplay{background:#10b981}
  button.copy{background:#8b5cf6}
  #result{margin-top:12px;padding:14px;background:#0f1a14;border:1px solid #10b981;border-radius:8px;display:none;word-break:break-all}
  #result .url{font-size:12px;color:#86efac;font-family:monospace;margin:8px 0}
  .btn-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
</style>
</head>
<body>
<h1>🔍 Extract m3u8 → Wiseplay</h1>
<div class="card">
  <h2>วาง HTML จาก Ball67</h2>
  <textarea id="html" placeholder="วาง HTML ที่คัดลอกจาก ball67.com/channels/..."></textarea>
  <button onclick="extract()">🔍 ดึง m3u8</button>
</div>
<div class="card" id="result">
  <h2>✅ พบ m3u8</h2>
  <div class="url" id="m3u8Url"></div>
  <div class="btn-row">
    <button class="wiseplay" onclick="openWiseplay()">📺 เปิด Wiseplay</button>
    <button class="copy" onclick="copyUrl()">📋 Copy</button>
  </div>
</div>
<script>
let foundUrl = '';
async function extract(){
  const html = document.getElementById('html').value;
  const r = await fetch('/api/extract', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({html})});
  const data = await r.json();
  if(data.url){
    foundUrl = data.url;
    document.getElementById('m3u8Url').textContent = data.url;
    document.getElementById('result').style.display='block';
  } else alert('ไม่พบ m3u8');
}
function copyUrl(){ navigator.clipboard.writeText(foundUrl).then(()=>alert('Copy แล้ว!')); }
function openWiseplay(){
  const isHttps = foundUrl.startsWith('https');
  const hostPath = foundUrl.replace(/^https?:\\/\\//, '');
  const intentUrl = 'intent://' + hostPath + '#Intent;scheme=' + (isHttps ? 'https' : 'http') + ';package=com.wiseplay.tv;end';
  navigator.clipboard.writeText(foundUrl).catch(()=>{});
  window.location.href = intentUrl;
}
</script>
</body>
</html>`);
});

app.post('/api/extract', (req, res) => {
  try {
    const html = req.body.html || '';
    const url = findM3u8(html);
    res.json({ url, ok: !!url });
  } catch (e) {
    res.json({ url: '', error: e.message });
  }
});

// ---------------- API: Direct stream (fallback) ----------------
app.get('/api/stream/:slug', async (req, res) => {
  try {
    const { slug } = req.params;
    const pageUrl = `${BASE_URL}/channels/${slug}`;
    const r = await axios.get(pageUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'text/html', 'Referer': BASE_URL },
      timeout: 15000,
      validateStatus: () => true
    });
    const html = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
    const url = findM3u8(html);
    res.json({ url, html_len: html.length, ok: !!url, error: url ? undefined : 'ไม่พบ m3u8' });
  } catch (e) {
    res.json({ url: '', error: e.message });
  }
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`Ball67 Clean running on http://localhost:${PORT}`));
