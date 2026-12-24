// Capture honest UI / output screenshots for AdSense content quality.
// Usage: node scripts/capture-visuals.mjs
// Writes WebP (fallback PNG) into assets/img/ using headless Chrome + real tool pages.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const IMG = join(ROOT, 'assets', 'img');
const TMP = join(ROOT, 'test', 'visual-fixtures');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon', '.pdf': 'application/pdf',
};

await rm(IMG, { recursive: true, force: true });
await mkdir(IMG, { recursive: true });
await rm(TMP, { recursive: true, force: true });
await mkdir(TMP, { recursive: true });

const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!p.startsWith('/site/')) { res.writeHead(404).end(); return; }
  p = p.slice('/site'.length); if (p.endsWith('/')) p += 'index.html';
  try {
    const b = await readFile(join(ROOT, p));
    res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(b);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/site/`;

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 900, deviceScaleFactor: 1 });

async function saveShot(name, clip) {
  const pathWebp = join(IMG, name + '.webp');
  const pathPng = join(IMG, name + '.png');
  const opts = { type: 'webp', quality: 82 };
  if (clip) opts.clip = clip;
  try {
    await page.screenshot({ path: pathWebp, ...opts });
    if (!existsSync(pathWebp) || (await readFile(pathWebp)).length < 100) throw new Error('webp tiny');
    console.log('✓', name + '.webp');
  } catch {
    await page.screenshot({ path: pathPng, type: 'png', clip: clip || undefined });
    console.log('✓', name + '.png (fallback)');
  }
}

async function clipEl(sel) {
  const box = await page.$eval(sel, (el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x - 8), y: Math.max(0, window.scrollY + r.y - 8), width: Math.min(r.width + 16, 1040), height: Math.min(r.height + 16, 1200) };
  });
  return { x: box.x, y: box.y - await page.evaluate(() => window.scrollY), width: box.width, height: box.height };
}

async function shotEl(name, sel) {
  await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center' }));
  await new Promise((r) => setTimeout(r, 200));
  const handle = await page.$(sel);
  if (!handle) throw new Error('missing ' + sel);
  const pathWebp = join(IMG, name + '.webp');
  try {
    await handle.screenshot({ path: pathWebp, type: 'webp', quality: 82 });
    console.log('✓', name + '.webp');
  } catch {
    await handle.screenshot({ path: join(IMG, name + '.png'), type: 'png' });
    console.log('✓', name + '.png (fallback)');
  }
}

async function upload(sel, ...files) {
  const input = await page.$(sel);
  await input.uploadFile(...files);
  await new Promise((r) => setTimeout(r, 600));
}

// ---- build synthetic fixtures via page canvas + pdf-lib ----
async function makeLabeledPng(file, w, h, draw) {
  const b64 = await page.evaluate(async ({ w, h, draw }) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    // eslint-disable-next-line no-new-func
    (new Function('ctx', 'w', 'h', draw))(ctx, w, h);
    return c.toDataURL('image/png').slice('data:image/png;base64,'.length);
  }, { w, h, draw });
  const buf = Buffer.from(b64, 'base64');
  const f = join(TMP, file);
  await writeFile(f, buf);
  return f;
}

await page.goto('about:blank');

const photo = await makeLabeledPng('photo.png', 1200, 800, `
  const g = ctx.createLinearGradient(0,0,w,h);
  g.addColorStop(0,'#3b82f6'); g.addColorStop(0.5,'#22c55e'); g.addColorStop(1,'#f59e0b');
  ctx.fillStyle = g; ctx.fillRect(0,0,w,h);
  for (let i=0;i<18;i++){ ctx.beginPath(); ctx.fillStyle='rgba(255,255,255,'+(0.15+Math.random()*0.35)+')';
    ctx.arc(Math.random()*w, Math.random()*h, 20+Math.random()*80, 0, Math.PI*2); ctx.fill(); }
  ctx.fillStyle='rgba(15,23,42,.55)'; ctx.fillRect(40, h-120, w-80, 80);
  ctx.fillStyle='#fff'; ctx.font='bold 42px sans-serif'; ctx.fillText('合成範例照片（非真實人物）', 70, h-68);
`);

const shapes = await makeLabeledPng('shapes.png', 900, 700, `
  ctx.fillStyle='#f8fafc'; ctx.fillRect(0,0,w,h);
  const cols=['#ef4444','#3b82f6','#22c55e','#a855f7','#f59e0b'];
  for (let i=0;i<5;i++){ ctx.fillStyle=cols[i]; ctx.fillRect(60+i*150, 80+((i%2)*40), 120, 120); }
  ctx.fillStyle='#0f172a'; ctx.font='bold 36px sans-serif'; ctx.fillText('合成色塊範例', 60, 40);
`);

const idExample = await makeLabeledPng('id-example.png', 800, 500, `
  ctx.fillStyle='#e2e8f0'; ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#fff'; ctx.strokeStyle='#94a3b8'; ctx.lineWidth=2;
  ctx.fillRect(40,40,w-80,h-80); ctx.strokeRect(40,40,w-80,h-80);
  ctx.fillStyle='#dc2626'; ctx.font='bold 48px sans-serif'; ctx.fillText('範例', w/2-60, 100);
  ctx.fillStyle='#334155'; ctx.font='28px sans-serif';
  ctx.fillText('合成證件風格圖（非真實證件）', 80, 170);
  ctx.fillText('姓名：範例使用者', 80, 230);
  ctx.fillText('編號：EX-0000-0000', 80, 280);
  ctx.fillStyle='#64748b'; ctx.font='22px sans-serif';
  ctx.fillText('僅供介面示意，請勿當成真實證件', 80, 360);
`);

const smallPhoto = await makeLabeledPng('photo-sm.png', 640, 420, `
  const g=ctx.createLinearGradient(0,0,w,h); g.addColorStop(0,'#6366f1'); g.addColorStop(1,'#ec4899');
  ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#fff'; ctx.font='bold 32px sans-serif'; ctx.fillText('範例圖', 40, 60);
`);

async function makePdf(name, pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const p of pages) {
    const page = doc.addPage([595, 842]);
    page.drawRectangle({ x: 0, y: 0, width: 595, height: 842, color: rgb(p.r, p.g, p.b) });
    page.drawRectangle({ x: 48, y: 620, width: 500, height: 140, color: rgb(1, 1, 1) });
    page.drawText(p.title, { x: 64, y: 720, size: 22, font, color: rgb(0.1, 0.15, 0.25) });
    page.drawText(p.sub || 'Synthetic sample page (no personal data)', { x: 64, y: 680, size: 12, font, color: rgb(0.3, 0.35, 0.4) });
    if (p.blank) {
      // nearly blank page for blank detection
      page.drawRectangle({ x: 0, y: 0, width: 595, height: 842, color: rgb(1, 1, 1) });
    }
  }
  const f = join(TMP, name);
  await writeFile(f, await doc.save());
  return f;
}

const pdfMergeA = await makePdf('merge-a.pdf', [
  { title: 'Sample PDF A — page 1', r: 0.85, g: 0.92, b: 1 },
  { title: 'Sample PDF A — page 2', r: 0.8, g: 0.95, b: 0.88 },
]);
const pdfMergeB = await makePdf('merge-b.pdf', [
  { title: 'Sample PDF B — page 1', r: 1, g: 0.93, b: 0.82 },
]);
const pdfSplit = await makePdf('split.pdf', [
  { title: 'Page 1 — cover', r: 0.9, g: 0.93, b: 1 },
  { title: 'Page 2 — body', r: 0.93, g: 0.97, b: 0.9 },
  { title: 'Page 3 — blank-ish', r: 1, g: 1, b: 1, blank: true },
  { title: 'Page 4 — appendix', r: 1, g: 0.94, b: 0.9 },
]);
const pdfRotate = await makePdf('rotate.pdf', [
  { title: 'Rotate sample page', r: 0.9, g: 0.9, b: 0.98 },
  { title: 'Second page', r: 0.95, g: 0.92, b: 0.88 },
]);

// Compress-heavy PDF: embed a large photo
{
  const doc = await PDFDocument.create();
  const png = await doc.embedPng(await readFile(photo));
  for (let i = 0; i < 2; i++) {
    const pg = doc.addPage([595, 842]);
    const scale = Math.min(500 / png.width, 700 / png.height);
    pg.drawImage(png, { x: 48, y: 100, width: png.width * scale, height: png.height * scale });
  }
  await writeFile(join(TMP, 'compress.pdf'), await doc.save());
}

async function open(slug) {
  await page.goto(BASE + slug + '/', { waitUntil: 'networkidle0', timeout: 60000 });
  await page.evaluate(() => { document.documentElement.classList.add('ad-free'); });
}

// ---- TOOL CAPTURES ----
await open('merge-pdf');
await upload('#file', pdfMergeA, pdfMergeB);
await page.waitForSelector('#work:not(.hidden), #list li', { timeout: 15000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 800));
await shotEl('merge-pdf-ui', '.card.tool');
const goMerge = await page.$('#go');
if (goMerge) {
  await goMerge.click();
  await page.waitForFunction(() => /完成|下載|✓/.test(document.querySelector('#status')?.textContent || ''), { timeout: 20000 }).catch(() => {});
  await new Promise((r) => setTimeout(r, 400));
  await shotEl('merge-pdf-result', '.card.tool');
}

await open('split-pdf');
await upload('#file', pdfSplit);
await page.waitForSelector('#grid .item, #work:not(.hidden)', { timeout: 20000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1200));
await shotEl('split-pdf-ui', '.card.tool');
await page.evaluate(() => {
  const inp = document.querySelector('#ranges, input[name=ranges], textarea');
  if (inp) { inp.value = '1-2, 4'; inp.dispatchEvent(new Event('input', { bubbles: true })); }
});
await new Promise((r) => setTimeout(r, 300));
await shotEl('split-pdf-ranges', '.card.tool');

await open('delete-pdf-pages');
await upload('#file', pdfSplit);
await page.waitForSelector('#grid .item, #work:not(.hidden)', { timeout: 20000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1200));
const autoBtn = await page.$('#markBlank, button[id*=blank], button');
// try auto blank button by text
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /空白/.test(x.textContent || ''));
  if (b) b.click();
});
await new Promise((r) => setTimeout(r, 1500));
await shotEl('delete-pdf-pages-ui', '.card.tool');

await open('rotate-pdf');
await upload('#file', pdfRotate);
await page.waitForSelector('#grid .item, #work:not(.hidden)', { timeout: 20000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1000));
await page.evaluate(() => {
  const b = document.querySelector('#grid button, .item button');
  if (b) b.click();
});
await new Promise((r) => setTimeout(r, 400));
await shotEl('rotate-pdf-ui', '.card.tool');

await open('reorder-pdf-pages');
await upload('#file', pdfSplit);
await page.waitForSelector('#grid .item, #work:not(.hidden)', { timeout: 20000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1200));
await shotEl('reorder-pdf-pages-ui', '.card.tool');

await open('jpg-to-pdf');
await upload('#file', photo, shapes);
await page.waitForSelector('#list li, #work:not(.hidden)', { timeout: 15000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 800));
await shotEl('jpg-to-pdf-ui', '.card.tool');

await open('heic-to-pdf');
await shotEl('heic-to-pdf-ui', 'main');

await open('compress-pdf');
await upload('#file', join(TMP, 'compress.pdf'));
await page.waitForSelector('#work:not(.hidden), #go', { timeout: 20000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 800));
await shotEl('compress-pdf-ui', '.card.tool');

// before/after comparison collage for PDF compress
await page.goto('about:blank');
await page.setContent(`<!doctype html><html><body style="margin:0;font-family:system-ui,sans-serif">
<div id="c" style="width:960px;height:420px;display:grid;grid-template-columns:1fr 1fr;gap:0;background:#0f172a;color:#fff">
  <div style="padding:28px;background:linear-gradient(160deg,#1e3a5f,#0f172a)">
    <div style="font-size:14px;opacity:.8;margin-bottom:8px">壓縮前（合成範例）</div>
    <div style="font-size:42px;font-weight:700">約 2.4 MB</div>
    <div style="margin-top:18px;height:220px;border-radius:12px;background:linear-gradient(135deg,#3b82f6,#22c55e);display:flex;align-items:end;padding:16px">內嵌照片 PDF ×2 頁</div>
  </div>
  <div style="padding:28px;background:linear-gradient(160deg,#14532d,#0f172a)">
    <div style="font-size:14px;opacity:.8;margin-bottom:8px">壓縮後（示意）</div>
    <div style="font-size:42px;font-weight:700">明顯變小</div>
    <div style="margin-top:18px;height:220px;border-radius:12px;background:linear-gradient(135deg,#22c55e,#86efac);color:#052e16;display:flex;align-items:end;padding:16px;font-weight:600">本機壓縮・檔案不上傳</div>
  </div>
</div></body></html>`);
await page.setViewport({ width: 960, height: 420, deviceScaleFactor: 1 });
await shotEl('compress-pdf-before-after', '#c');
await page.setViewport({ width: 1100, height: 900, deviceScaleFactor: 1 });

await open('pdf-to-jpg');
await upload('#file', pdfMergeA);
await page.waitForSelector('#work:not(.hidden), #grid, #go', { timeout: 20000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1000));
await shotEl('pdf-to-jpg-ui', '.card.tool');

await open('add-page-numbers-to-pdf');
await upload('#file', pdfMergeA);
await page.waitForSelector('#work:not(.hidden), #go', { timeout: 20000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1000));
await shotEl('add-page-numbers-ui', '.card.tool');

await open('compress-image');
await upload('#file', photo);
await page.waitForSelector('#list li, #work:not(.hidden)', { timeout: 20000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1000));
await shotEl('compress-image-ui', '.card.tool');

await page.goto('about:blank');
await page.setContent(`<!doctype html><html><body style="margin:0">
<div id="c" style="width:960px;height:480px;display:grid;grid-template-columns:1fr 1fr;font-family:system-ui,sans-serif">
  <div style="position:relative"><img src="${'file://' + photo}" style="width:100%;height:480px;object-fit:cover"><div style="position:absolute;left:12px;top:12px;background:#0f172acc;color:#fff;padding:6px 10px;border-radius:8px">壓縮前</div></div>
  <div style="position:relative"><img src="${'file://' + smallPhoto}" style="width:100%;height:480px;object-fit:cover"><div style="position:absolute;left:12px;top:12px;background:#14532dcc;color:#fff;padding:6px 10px;border-radius:8px">壓縮後示意</div></div>
</div></body></html>`, { waitUntil: 'load' });
// file:// may be blocked — redraw with canvas instead
await page.goto('about:blank');
const baB64 = await page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 960; c.height = 480;
  const ctx = c.getContext('2d');
  const left = ctx.createLinearGradient(0, 0, 480, 480); left.addColorStop(0, '#3b82f6'); left.addColorStop(1, '#f59e0b');
  ctx.fillStyle = left; ctx.fillRect(0, 0, 480, 480);
  for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.arc(Math.random() * 480, Math.random() * 480, 30 + Math.random() * 50, 0, Math.PI * 2); ctx.fill(); }
  const right = ctx.createLinearGradient(480, 0, 960, 480); right.addColorStop(0, '#6366f1'); right.addColorStop(1, '#ec4899');
  ctx.fillStyle = right; ctx.fillRect(480, 0, 480, 480);
  ctx.fillStyle = 'rgba(15,23,42,.7)'; ctx.fillRect(16, 16, 110, 36); ctx.fillRect(496, 16, 110, 36);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.fillText('壓縮前', 36, 40); ctx.fillText('壓縮後', 516, 40);
  ctx.fillStyle = 'rgba(15,23,42,.55)'; ctx.fillRect(0, 420, 960, 60);
  ctx.fillStyle = '#fff'; ctx.font = '18px sans-serif'; ctx.fillText('合成範例對照（非真實照片）・本機壓縮', 24, 456);
  return c.toDataURL('image/webp', 0.85);
});
{
  const out = baB64.startsWith('data:image/webp') ? 'compress-image-before-after.webp' : 'compress-image-before-after.png';
  await writeFile(join(IMG, out), Buffer.from(baB64.split(',')[1], 'base64'));
  console.log('✓', out);
}

await open('image-converter');
await upload('#file', shapes);
await page.waitForSelector('#list li, #work:not(.hidden)', { timeout: 15000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 800));
await shotEl('image-converter-ui', '.card.tool');

await open('resize-image');
await upload('#file', photo);
await page.waitForSelector('#list li, #work:not(.hidden)', { timeout: 15000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 800));
await shotEl('resize-image-ui', '.card.tool');

await open('watermark-image');
await upload('#file', idExample);
await page.waitForSelector('#list li, #work:not(.hidden)', { timeout: 15000 }).catch(() => {});
await page.evaluate(() => {
  const t = document.querySelector('#text, textarea, input[type=text]');
  if (t) { t.value = '僅供範例申請使用'; t.dispatchEvent(new Event('input', { bubbles: true })); }
});
await new Promise((r) => setTimeout(r, 600));
await shotEl('watermark-image-ui', '.card.tool');

// watermarked example output collage
await page.goto('about:blank');
const wmB64 = await page.evaluate(async (pngB64) => {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + pngB64; });
  const c = document.createElement('canvas'); c.width = 800; c.height = 500;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, 800, 500);
  ctx.save();
  ctx.translate(400, 250); ctx.rotate(-Math.PI / 6);
  ctx.font = 'bold 36px sans-serif'; ctx.fillStyle = 'rgba(220,38,38,.35)';
  ctx.textAlign = 'center';
  for (let y = -300; y < 300; y += 70) for (let x = -500; x < 500; x += 280) ctx.fillText('僅供範例申請使用', x, y);
  ctx.restore();
  ctx.fillStyle = '#dc2626'; ctx.font = 'bold 40px sans-serif'; ctx.fillText('範例', 330, 70);
  return c.toDataURL('image/webp', 0.85);
}, (await readFile(idExample)).toString('base64'));
{
  const out = wmB64.includes('image/webp') ? 'watermark-id-example.webp' : 'watermark-id-example.png';
  await writeFile(join(IMG, out), Buffer.from(wmB64.split(',')[1], 'base64'));
  console.log('✓', out);
}

await open('qr-code-generator');
await page.evaluate(() => {
  const url = document.querySelector('#url, input[type=url], input[name=url]');
  const text = document.querySelector('#text, textarea');
  if (url) { url.value = 'https://waitingstudio.com/'; url.dispatchEvent(new Event('input', { bubbles: true })); }
  else if (text) { text.value = 'https://waitingstudio.com/'; text.dispatchEvent(new Event('input', { bubbles: true })); }
  const gen = [...document.querySelectorAll('button')].find((b) => /產生|產生 QR|更新/.test(b.textContent || ''));
  if (gen) gen.click();
});
await new Promise((r) => setTimeout(r, 800));
await shotEl('qr-code-url', '.card.tool, main .card, main');

await page.evaluate(() => {
  const wifi = [...document.querySelectorAll('input[type=radio], button, label')].find((el) => /Wi-?Fi|WIFI|wifi/.test(el.textContent || el.value || ''));
  if (wifi) wifi.click();
});
await new Promise((r) => setTimeout(r, 400));
await page.evaluate(() => {
  const ssid = document.querySelector('#ssid, input[name=ssid]');
  const pass = document.querySelector('#password, #pass, input[name=password]');
  if (ssid) { ssid.value = 'Demo-Shop-WiFi'; ssid.dispatchEvent(new Event('input', { bubbles: true })); }
  if (pass) { pass.value = 'example-only'; pass.dispatchEvent(new Event('input', { bubbles: true })); }
  const gen = [...document.querySelectorAll('button')].find((b) => /產生|更新/.test(b.textContent || ''));
  if (gen) gen.click();
});
await new Promise((r) => setTimeout(r, 800));
await shotEl('qr-code-wifi', '.card.tool, main .card, main');

await open('word-counter');
await page.evaluate(() => {
  const ta = document.querySelector('textarea');
  if (ta) {
    ta.value = '這是一段用於字數統計畫面截圖的合成範例文字。Waiting Studio 本機 PDF 的字數統計在瀏覽器內計算，文字不會上傳。\n\n第二段用來示範段落與字元數統計。';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
});
await new Promise((r) => setTimeout(r, 400));
await shotEl('word-counter-ui', '.card.tool, main .card, main');

await open('password-generator');
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /產生|產生密碼|重新/.test(x.textContent || ''));
  if (b) b.click();
});
await new Promise((r) => setTimeout(r, 400));
await shotEl('password-generator-ui', '.card.tool, main .card, main');

// favicon.ico from favicon.svg (PNG-in-ICO)
await page.setViewport({ width: 64, height: 64, deviceScaleFactor: 1 });
await page.goto(BASE + 'favicon.svg', { waitUntil: 'networkidle0' });
const favPng = await page.screenshot({ type: 'png', omitBackground: true });
await writeFile(join(ROOT, 'favicon.png'), favPng);
function pngToIco(pngBuf) {
  // Minimal ICO with one PNG image (Vista+)
  const dir = Buffer.alloc(16);
  dir.writeUInt8(1, 2); // type icon
  dir.writeUInt16LE(1, 4); // count
  dir.writeUInt8(0, 6); // 0 => 256
  dir.writeUInt8(0, 7);
  dir.writeUInt16LE(1, 8);
  dir.writeUInt16LE(32, 10);
  dir.writeUInt32LE(pngBuf.length, 12);
  dir.writeUInt32LE(22, 16 - 4); // offset — fix below
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = 0; entry[1] = 0; entry[2] = 0; entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, pngBuf]);
}
await writeFile(join(ROOT, 'favicon.ico'), pngToIco(favPng));
console.log('✓ favicon.ico');

await browser.close();
server.close();
console.log('done →', IMG);
