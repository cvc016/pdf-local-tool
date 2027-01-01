// End-to-end test in headless Chrome: drives the real UI and validates output PDFs.
// Usage: npm test                (serves the repo locally)
//        BASE_URL=https://.../  npm test   (tests a deployed site)
import { createServer } from 'node:http';
import { readFile, mkdir, rm, readdir, writeFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import { unzipSync } from 'fflate';
import { posts } from '../scripts/blog.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'test', 'out');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let BASE = process.env.BASE_URL;
let server;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon' };
if (!BASE) {
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p.startsWith('/pdf-local-tool/')) { res.writeHead(404).end(); return; }
    p = p.slice('/pdf-local-tool'.length); if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(join(ROOT, p)); res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(b); }
    catch { res.writeHead(404).end('not found'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  BASE = `http://127.0.0.1:${server.address().port}/pdf-local-tool/`;
}
const host = new URL(BASE).host;

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };

// ---- fixtures: page widths encode identity (a1=201, a2=202, a3=203, b1=301, b2=302)
await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
async function mkPdf(name, widths) {
  const d = await PDFDocument.create();
  widths.forEach((w) => d.addPage([w, 400]));
  const f = join(OUT, name); await writeFile(f, await d.save()); return f;
}
const A = await mkPdf('a.pdf', [201, 202, 203]);
const B = await mkPdf('b.pdf', [301, 302]);
// c.pdf: content, blank, content (widths 401, 402, 403)
const C = await (async () => {
  const d = await PDFDocument.create();
  [401, 402, 403].forEach((w, i) => { const p = d.addPage([w, 400]); if (i !== 1) p.drawRectangle({ x: 40, y: 40, width: 200, height: 300 }); });
  const f = join(OUT, 'c.pdf'); await writeFile(f, await d.save()); return f;
})();

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 900 });
const external = [], errors = [];
const ADS_ON = /google-adsense-account/.test(await (await fetch(new URL('./', BASE))).text());
const GOOGLE_AD = /(^|\.)(googlesyndication\.com|doubleclick\.net|google\.com|googleadservices\.com|gstatic\.com|googletagservices\.com|adtrafficquality\.google|google\.com\.tw)$/;
const isGoogleAd = (u) => ADS_ON && GOOGLE_AD.test(new URL(u).hostname);
page.on('request', (r) => { const u = new URL(r.url()); if (!['blob:', 'data:'].includes(u.protocol) && u.host !== host && !isGoogleAd(r.url())) external.push(r.url()); });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('response', (r) => { if (r.status() >= 400 && !/favicon\.ico$/.test(r.url())) { if (!isGoogleAd(r.url())) errors.push(`HTTP ${r.status()} ${r.url()}`); }; });
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
const cdp = await page.createCDPSession();

let dl = 0; const dlog = [];
cdp.on('Browser.downloadWillBegin', (e) => dlog.push('begin ' + e.suggestedFilename)); cdp.on('Browser.downloadProgress', (e) => { if (e.state !== 'inProgress') dlog.push(e.state); });
page.on('console', (m) => dlog.push('console ' + m.text()));
async function download(trigger) {
  const dir = join(OUT, 'dl' + ++dl); await mkdir(dir, { recursive: true });
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true });
  await trigger();
  for (let i = 0; i < 100; i++) {
    const fs = (await readdir(dir)).filter((f) => !f.endsWith('.crdownload'));
    if (fs.length) { await new Promise((r) => setTimeout(r, 200)); return { name: fs[0], bytes: await readFile(join(dir, fs[0])) }; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('download timed out: ' + dlog.slice(-6).join(' ; ') + ' :: ' + await page.evaluate(() => document.querySelector('#status')?.textContent + ' | ' + document.querySelector('#results')?.textContent));
}
const widths = (d) => d.getPages().map((p) => Math.round(p.getWidth()));
async function open(slug) {
  const r = await page.goto(BASE + slug, { waitUntil: 'networkidle0' });
  ok(r.status() === 200, `GET ${slug || '/'} → ${r.status()}`);
}

try {
  // Landing + SEO basics
  await open('');
  ok((await page.$$('h1')).length === 1 && (await page.title()).includes('PDF'), 'landing: one h1 + title');
  for (const s of ['merge-pdf/', 'split-pdf/', 'delete-pdf-pages/', 'rotate-pdf/', 'reorder-pdf-pages/', 'jpg-to-pdf/', 'heic-to-pdf/', 'photos-to-document/', 'compress-pdf/', 'pdf-to-jpg/', 'compress-image/', 'image-converter/', 'resize-image/', 'watermark-image/', 'add-page-numbers-to-pdf/', 'qr-code-generator/', 'word-counter/', 'password-generator/', 'blog/strong-password-guide/', 'blog/qr-code-never-expire/', 'blog/wifi-qr-code-for-shop/', 'privacy/', 'about/', 'contact/', 'terms/', 'remove-ads/', 'sitemap.xml', 'robots.txt', 'THIRD_PARTY_LICENSES.txt']) {
    const r = await page.goto(BASE + s); ok(r.status() === 200, `GET ${s} → ${r.status()}`);
  }

  // ---- BLOG: index + each post (structure, JSON-LD, tool link, no ad slot, length, wording)
  await open('blog/');
  ok((await page.$$('h1')).length === 1 && (await page.$$('.ad-slot')).length === 0, 'blog index: one h1, no ad slot');
  for (const b of posts) {
    await open(`blog/${b.slug}/`);
    const info = await page.evaluate((tool) => {
      const art = document.querySelector('article');
      const text = art ? art.innerText : '';
      const ld = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).flatMap((s) => JSON.parse(s.textContent));
      return { h1: document.querySelectorAll('h1').length, ads: document.querySelectorAll('.ad-slot').length,
        types: ld.map((x) => x['@type']), cjk: (text.match(/[\u4e00-\u9fff]/g) || []).length,
        toolLink: !!document.querySelector(`article a[href="../../${tool}/"]`), html: document.documentElement.outerHTML,
        brokenLinks: Array.from(document.querySelectorAll('a[href^="../"]')).map((a) => a.href) };
    }, b.tool);
    ok(info.h1 === 1 && info.ads === 0, `blog ${b.slug}: one h1, no ad slot`);
    ok(['Article', 'HowTo', 'FAQPage', 'BreadcrumbList'].every((t) => info.types.includes(t)), `blog ${b.slug}: JSON-LD ${info.types}`);
    ok(info.toolLink, `blog ${b.slug}: links to tool ${b.tool}`);
    // 800: substance over padding (AdSense thin-content fix 2026-11)
    ok(info.cjk >= 800, `blog ${b.slug}: ${info.cjk} 字 (>= 800)`);
    ok(!/文檔|在線|最快|已服務/.test(info.html), `blog ${b.slug}: Taiwan wording, no unverified claims`);
    for (const u of [...new Set(info.brokenLinks)].filter((u) => !/\.txt$/.test(u))) {
      const st = await page.evaluate(async (x) => (await fetch(x)).status, u);
      if (st !== 200) ok(false, `blog ${b.slug}: link ${u} → ${st}`);
    }
  }
  const sm = await (await page.goto(BASE + 'sitemap.xml')).text();
  ok(posts.every((b) => sm.includes(`blog/${b.slug}/`)) && sm.includes('/blog/<'), 'sitemap: blog index + posts listed');

  // ---- MERGE: add a, b; move b to top with ▲ ... then download
  await open('merge-pdf/');
  ok(await page.$eval('.tool', (t) => !t.querySelector('.ad-slot')) && (await page.$$('.ad-slot')).length <= 1, 'ads: at most one banner slot (none until an ad unit exists), not inside the tool card');
  await (await page.$('#file')).uploadFile(A, B);
  await page.waitForFunction(() => document.querySelectorAll('#list li .thumb canvas').length === 2);
  ok(await page.$eval('#summary', (e) => e.textContent.includes('共 5 頁')), 'merge: shows 2 files / 5 pages');
  await page.click('#list li:nth-child(2) [data-act=up]');
  let r = await download(() => page.click('#go'));
  let d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 5, `merge: output has 5 pages (${d.getPageCount()})`);
  ok(widths(d).join() === '301,302,201,202,203', `merge: order after ▲ is b,a (${widths(d)})`);
  // mouse drag reorder: drag first item below second
  const h = await page.$$('#list li');
  const b1 = await h[0].boundingBox(), b2 = await h[1].boundingBox();
  await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2); await page.mouse.down();
  await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height * 0.8, { steps: 10 }); await page.mouse.up();
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(widths(d).join() === '201,202,203,301,302', `merge: drag reorder works (${widths(d)})`);

  // ---- SPLIT
  await open('split-pdf/');
  await (await page.$('#file')).uploadFile(A);
  await page.waitForSelector('#grid .pg canvas');
  await page.type('#ranges', '1-2, 3');
  r = await download(() => page.click('#go'));
  let z = unzipSync(new Uint8Array(r.bytes));
  let names = Object.keys(z);
  ok(r.name.endsWith('.zip') && names.length === 2, `split ranges: zip with 2 PDFs (${names})`);
  const counts = await Promise.all(names.map(async (n) => widths(await PDFDocument.load(z[n])).join('|')));
  ok(counts.join(' ; ') === '201|202 ; 203', `split ranges: contents ${counts.join(' ; ')}`);
  await page.click('input[name=mode][value=each]');
  r = await download(() => page.click('#go'));
  z = unzipSync(new Uint8Array(r.bytes)); names = Object.keys(z);
  const pcs = await Promise.all(names.map(async (n) => (await PDFDocument.load(z[n])).getPageCount()));
  ok(names.length === 3 && pcs.every((c) => c === 1), `split each page: 3 single-page PDFs (${names.length})`);
  await page.click('input[name=mode][value=ranges]');
  await page.$eval('#ranges', (e) => (e.value = '3, 1'));
  await page.click('#single');
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(r.name.endsWith('.pdf') && widths(d).join() === '203,201', `split extract "3, 1" single file → ${widths(d)}`);

  // ---- ORGANIZE: delete p2, rotate p3 right, drag p3 to front
  await open('reorder-pdf-pages/');
  await (await page.$('#file')).uploadFile(A);
  await page.waitForFunction(() => document.querySelectorAll('#grid .pg canvas').length === 3);
  await page.click('#grid .pg:nth-child(2) [data-act=del]');
  await page.click('#grid .pg:nth-child(3) [data-act=r]');
  const g = await page.$$('#grid .pg');
  const g3 = await (await g[2].$('.box')).boundingBox(), g1 = await (await g[0].$('.box')).boundingBox();
  await page.mouse.move(g3.x + g3.width / 2, g3.y + g3.height / 2); await page.mouse.down();
  await page.mouse.move(g1.x + 5, g1.y + g1.height / 2, { steps: 12 }); await page.mouse.up();
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 2, `organize: delete → 2 pages (${d.getPageCount()})`);
  ok(widths(d).join() === '203,201', `organize: drag reorder → ${widths(d)}`);
  ok(d.getPage(0).getRotation().angle === 90 && d.getPage(1).getRotation().angle === 0, `organize: rotation [${d.getPages().map((p) => p.getRotation().angle)}]`);

  // ---- DELETE: auto-detect blank page
  await open('delete-pdf-pages/');
  await (await page.$('#file')).uploadFile(C);
  await page.waitForFunction(() => document.querySelectorAll('#grid .pg canvas').length === 3);
  await page.click('#blank');
  await page.waitForFunction(() => document.querySelectorAll('#grid .pg.del').length > 0);
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(widths(d).join() === '401,403', `delete: blank page removed → ${widths(d)}`);

  // ---- ROTATE: rotate all right
  await open('rotate-pdf/');
  await (await page.$('#file')).uploadFile(A);
  await page.waitForSelector('#grid .pg');
  await page.click('#rotAllR');
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 3 && d.getPages().every((p) => p.getRotation().angle === 90), `rotate all: 3 pages at 90° (${d.getPages().map((p) => p.getRotation().angle)})`);

  // ---- IMAGE → PDF (fixtures rendered by Chrome itself)
  await page.setContent('<div style="width:300px;height:200px;background:linear-gradient(red,blue)"></div>');
  const png = join(OUT, 'img.png'), jpg = join(OUT, 'img.jpg');
  await page.screenshot({ path: png, clip: { x: 0, y: 0, width: 300, height: 200 } });
  await page.screenshot({ path: jpg, type: 'jpeg', clip: { x: 0, y: 0, width: 200, height: 300 } });
  await open('jpg-to-pdf/');
  await (await page.$('#file')).uploadFile(png, jpg);
  await page.waitForFunction(() => document.querySelectorAll('#list li .thumb img').length === 2 && !document.querySelector('#go').disabled);
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 2, `image→pdf: 2 pages (${d.getPageCount()})`);
  const sz = d.getPages().map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`);
  ok(sz.join() === '842x595,595x842', `image→pdf: A4 auto orientation (${sz})`);

  // rotate a portrait photo 90° → auto page becomes landscape
  await open('jpg-to-pdf/');
  await (await page.$('#file')).uploadFile(jpg);
  await page.waitForFunction(() => document.querySelectorAll('#list li .thumb img').length === 1 && !document.querySelector('#go').disabled);
  await page.click('#list li:nth-child(1) [data-act=rotR]');
  await page.waitForFunction(() => document.querySelector('#list li .thumb canvas'));
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  const rotSz = d.getPages().map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`);
  ok(d.getPageCount() === 1 && rotSz.join() === '842x595', `image→pdf: rotate 90° flips auto page (${rotSz})`);

  // ---- JPG → PDF grouping: choose which photos share a page
  await open('jpg-to-pdf/');
  await (await page.$('#file')).uploadFile(png, jpg);
  await page.waitForFunction(() => document.querySelectorAll('#list li .thumb img').length === 2 && !document.querySelector('#go').disabled);
  await page.click('#groupPages');
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagecard').length === 2 && document.querySelectorAll('#preview canvas').length === 2);
  await page.click('#pageCards .pagecard[data-page="1"] [data-page-act="mergePrev"]');
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagecard').length === 1 && document.querySelectorAll('#preview canvas').length === 1);
  ok(await page.$eval('#previewMeta', (e) => /預覽 1 頁/.test(e.textContent) && /每頁張數：2/.test(e.textContent)), 'jpg-to-pdf: grouping preview is 1 page with 2 photos');
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 1, `jpg-to-pdf: grouped PDF 1 page (${d.getPageCount()})`);
  ok(await page.evaluate(() => document.body.innerText.includes('自訂哪些照片放同一頁') && !document.body.innerText.includes('這個工具是每張圖片一頁')), 'jpg-to-pdf FAQ describes custom grouping');

  // ---- PHOTOS → DOCUMENT: multi-up layout, PDF + Word
  const shotA = join(OUT, 'shot-a.jpg'), shotB = join(OUT, 'shot-b.png'), shotC = join(OUT, 'shot-c.jpg'), shotD = join(OUT, 'shot-d.jpg'), shotE = join(OUT, 'shot-e.jpg');
  await page.setViewport({ width: 800, height: 600 });
  await page.setContent('<div style="width:640px;height:420px;background:linear-gradient(135deg,#f97316,#2563eb)"></div>');
  await page.screenshot({ path: shotA, type: 'jpeg', clip: { x: 0, y: 0, width: 640, height: 420 } });
  await page.setContent('<div style="width:400px;height:520px;background:linear-gradient(#16a34a,#facc15)"></div>');
  await page.screenshot({ path: shotB, clip: { x: 0, y: 0, width: 400, height: 520 } });
  await page.setContent('<div style="width:500px;height:360px;background:#7c3aed"></div>');
  await page.screenshot({ path: shotC, type: 'jpeg', clip: { x: 0, y: 0, width: 500, height: 360 } });
  await page.setContent('<div style="width:480px;height:480px;background:#0ea5e9"></div>');
  await page.screenshot({ path: shotD, type: 'jpeg', clip: { x: 0, y: 0, width: 480, height: 480 } });
  await page.setContent('<div style="width:520px;height:300px;background:#ef4444"></div>');
  await page.screenshot({ path: shotE, type: 'jpeg', clip: { x: 0, y: 0, width: 520, height: 300 } });
  await page.setViewport({ width: 1200, height: 900 });
  await open('photos-to-document/');
  ok((await page.title()).includes('照片整理成 PDF'), 'photodoc: title');
  await (await page.$('#file')).uploadFile(shotA, shotB, shotC, shotD, shotE);
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagephotos li .thumb canvas').length === 5 && !document.querySelector('#goPdf').disabled);
  ok(!(await page.$eval('#showFilename', (e) => e.checked)), 'photodoc: filename toggle starts off');
  await page.waitForFunction(() => document.querySelectorAll('#preview canvas').length === 2);
  ok(await page.$eval('#previewMeta', (e) => /預覽 2 頁/.test(e.textContent) && /每頁張數：4、1/.test(e.textContent)), 'photodoc: live preview 2 pages at 4-up');
  await page.$eval('#docTitle', (e) => { e.value = '十二月報帳收據'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#pageCards .pagephotos li:nth-child(1) .cap', (e) => { e.value = '計程車資 2026/12/03'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('[data-fill="2"]');
  await page.waitForFunction(() => /每頁張數：2、2、1/.test(document.querySelector('#previewMeta').textContent) && document.querySelectorAll('#preview canvas').length === 3);
  ok(true, 'photodoc: 2-up preview updates to 3 pages');
  await page.click('[data-fill="1"]');
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagecard').length === 5 && /每頁張數：1、1、1、1、1/.test(document.querySelector('#previewMeta').textContent));
  await page.click('#pageCards .pagecard[data-page="1"] [data-page-act="mergePrev"]');
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagecard').length === 4 && /每頁張數：2、1、1、1/.test(document.querySelector('#previewMeta').textContent));
  await page.click('#pageCards .pagecard[data-page="3"] [data-page-act="mergePrev"]');
  await page.waitForFunction(() => document.querySelectorAll('#preview canvas').length === 3 && /每頁張數：2、1、2/.test(document.querySelector('#previewMeta').textContent));
  ok(true, 'photodoc: custom grouping 2+1+2');
  r = await download(() => page.click('#goPdf'));
  d = await PDFDocument.load(r.bytes);
  ok(r.name.endsWith('.pdf') && d.getPageCount() === 3, `photodoc: PDF 3 pages (${d.getPageCount()} ${r.name})`);
  ok(d.getPages().every((p) => Math.round(p.getWidth()) === 595 && Math.round(p.getHeight()) === 842), 'photodoc: A4 portrait pages');
  const xo2 = d.getPages().map((p) => { const x = p.node.Resources()?.lookup(PDFName.of('XObject')); return x ? x.keys().length : 0; });
  ok(xo2[0] >= 3, `photodoc: first page has photos + title/captions as images (${xo2})`);
  r = await download(() => page.click('#goDocx'));
  ok(r.name.endsWith('.docx') && r.bytes[0] === 0x50 && r.bytes[1] === 0x4b, `photodoc: docx zip magic (${r.name})`);
  const dz = unzipSync(new Uint8Array(r.bytes)), dn = Object.keys(dz);
  const docXml = Buffer.from(dz['word/document.xml'] || []).toString('utf8');
  const ctypes = Buffer.from(dz['[Content_Types].xml'] || []).toString('utf8');
  ok(dn.includes('[Content_Types].xml') && dn.includes('word/document.xml') && dn.includes('_rels/.rels') && dn.some((n) => n.startsWith('word/media/')), `photodoc: docx parts ${dn.filter((n) => !n.startsWith('word/media/')).join(',')}`);
  ok(/wordprocessingml.document.main/.test(ctypes) && /十二月報帳收據/.test(docXml) && /計程車資 2026\/12\/03/.test(docXml) && /<w:drawing>/.test(docXml) && /a:blip/.test(docXml), 'photodoc: docx has title, editable caption, embedded drawings');
  ok(!/shot-a|shot-b|shot-c|shot-d|shot-e/.test(docXml), 'photodoc: default docx does not print filenames');

  // hidden filenames in PDF: captions are raster images, so compare XObject counts
  const xoHidden = xo2.reduce((s, n) => s + n, 0);
  await page.click('#showFilename');
  await page.waitForFunction(() => document.querySelector('#showFilename').checked);
  r = await download(() => page.click('#goPdf'));
  d = await PDFDocument.load(r.bytes);
  const xoShown = d.getPages().map((p) => { const x = p.node.Resources()?.lookup(PDFName.of('XObject')); return x ? x.keys().length : 0; }).reduce((s, n) => s + n, 0);
  ok(xoShown > xoHidden, `photodoc: showing filenames adds caption images (${xoHidden} → ${xoShown})`);
  r = await download(() => page.click('#goDocx'));
  const shownXml = Buffer.from(unzipSync(new Uint8Array(r.bytes))['word/document.xml'] || []).toString('utf8');
  ok(/shot-b/.test(shownXml) && /計程車資 2026\/12\/03/.test(shownXml) && !/shot-a/.test(shownXml), 'photodoc: toggle prints empty-caption filenames, keeps typed caption');
  await page.click('#showFilename');

  // rotate one photo: thumbnail aspect swaps, PDF still builds
  const thumbBefore = await page.$eval('#pageCards .pagephotos li:nth-child(1) .thumb canvas', (c) => ({ w: c.width, h: c.height }));
  await page.click('#pageCards .pagecard[data-page="0"] .pagephotos li:nth-child(1) [data-ph="rotR"]');
  await page.waitForFunction((prev) => {
    const c = document.querySelector('#pageCards .pagephotos li:nth-child(1) .thumb canvas');
    return c && (c.width > c.height) !== (prev.w > prev.h);
  }, {}, thumbBefore);
  ok(true, 'photodoc: rotate updates thumbnail orientation');
  r = await download(() => page.click('#goPdf'));
  d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 3, `photodoc: PDF after rotate still 3 pages (${d.getPageCount()})`);
  r = await download(() => page.click('#goDocx'));
  const rotDoc = unzipSync(new Uint8Array(r.bytes));
  ok(Object.keys(rotDoc).some((n) => n.startsWith('word/media/')), 'photodoc: docx after rotate still embeds photos');

  // size weights: first photo large, second small on the same page
  await page.click('#pageCards .pagecard[data-page="0"] .pagephotos li:nth-child(1) [data-ph="weight"][data-weight="3"]');
  await page.click('#pageCards .pagecard[data-page="0"] .pagephotos li:nth-child(2) [data-ph="weight"][data-weight="1"]');
  await page.waitForFunction(() => document.querySelector('#pageCards .pagephotos li:nth-child(1) [data-weight="3"]').classList.contains('on'));
  r = await download(() => page.click('#goDocx'));
  const wtXml = Buffer.from(unzipSync(new Uint8Array(r.bytes))['word/document.xml'] || []).toString('utf8');
  const extents = [...wtXml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/g)].map((m) => (+m[1]) * (+m[2]));
  ok(extents.length >= 2 && extents[0] > extents[1] * 1.15, `photodoc: large photo takes more area than small (${extents.slice(0, 2).join(' vs ')})`);
  r = await download(() => page.click('#goPdf'));
  d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 3, `photodoc: PDF after size weights still 3 pages (${d.getPageCount()})`);

  // jpg-to-pdf grouping: rotate, weights, hidden filenames
  await open('jpg-to-pdf/');
  await (await page.$('#file')).uploadFile(shotA, shotB);
  await page.waitForFunction(() => document.querySelectorAll('#list li').length === 2 && !document.querySelector('#go').disabled);
  await page.click('#groupPages');
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagecard').length === 2 && document.querySelectorAll('#preview canvas').length === 2);
  await page.click('#pageCards .pagecard[data-page="1"] [data-page-act="mergePrev"]');
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagecard').length === 1);
  ok(!(await page.$eval('#showFilename', (e) => e.checked)), 'jpg-to-pdf: filename toggle starts off');
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  const jpgHidden = d.getPages().map((p) => { const x = p.node.Resources()?.lookup(PDFName.of('XObject')); return x ? x.keys().length : 0; })[0];
  ok(jpgHidden === 2, `jpg-to-pdf: grouped PDF hides filenames (${jpgHidden} images)`);
  await page.click('#showFilename');
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  const jpgShown = d.getPages().map((p) => { const x = p.node.Resources()?.lookup(PDFName.of('XObject')); return x ? x.keys().length : 0; })[0];
  ok(jpgShown > jpgHidden, `jpg-to-pdf: showing filenames adds caption images (${jpgHidden} → ${jpgShown})`);
  await page.click('#showFilename');
  await page.click('#pageCards .pagephotos li:nth-child(1) [data-ph="rotR"]');
  await page.click('#pageCards .pagephotos li:nth-child(1) [data-ph="weight"][data-weight="3"]');
  await page.click('#pageCards .pagephotos li:nth-child(2) [data-ph="weight"][data-weight="1"]');
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 1, `jpg-to-pdf: grouped PDF after rotate/weight (${d.getPageCount()} page)`);

  await open('jpg-to-pdf/');
  ok(await page.evaluate(() => document.body.innerText.includes('照片整理成 PDF') && !!document.querySelector('a[href="../photos-to-document/"]')), 'jpg-to-pdf FAQ links to photos-to-document');
  const sm2 = await page.evaluate(async (u) => (await fetch(u)).text(), BASE + 'sitemap.xml');
  ok(sm2.includes('/photos-to-document/'), 'sitemap: photos-to-document listed');

  // ---- PDF COMPRESS: image-heavy PDF gets smaller, page sizes kept
  const E = await (async () => {
    await page.setContent('<canvas id=c width=600 height=400></canvas>');
    await page.evaluate(() => { const x = document.getElementById('c').getContext('2d'), d = x.createImageData(600, 400); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 255; x.putImageData(d, 0, 0); });
    const noise = join(OUT, 'noise.png'); await page.screenshot({ path: noise, clip: { x: 8, y: 8, width: 600, height: 400 } });
    const dd = await PDFDocument.create(); const im = await dd.embedPng(await readFile(noise));
    for (let i = 0; i < 3; i++) dd.addPage([100 + i, 67]).drawImage(im, { x: 0, y: 0, width: 100 + i, height: 67 });
    const f = join(OUT, 'e.pdf'); await writeFile(f, await dd.save()); return f;
  })();
  await open('compress-pdf/');
  await (await page.$('#file')).uploadFile(E);
  await page.waitForSelector('#work:not(.hidden)');
  await page.click('input[name=level][value=max]');
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  ok(d.getPageCount() === 3 && widths(d).join() === '100,101,102', `compress: 3 pages, sizes kept (${widths(d)})`);
  ok(r.bytes.length < (await readFile(E)).length && /_已壓縮\.pdf$/.test(r.name), `compress: smaller (${r.bytes.length} < ${(await readFile(E)).length}) ${r.name}`);
  // vector-only PDF: no auto download, warns
  await page.click('#reset');
  await (await page.$('#file')).uploadFile(A);
  await page.waitForSelector('#work:not(.hidden)');
  await page.click('#go');
  await page.waitForFunction(() => /原檔/.test(document.querySelector('#status').textContent) || /完成/.test(document.querySelector('#status').textContent));
  ok(await page.$eval('#results', (e) => e.children.length === 1), 'compress: result row shown for text PDF');

  // ---- PDF → JPG: single page → jpg, all pages → zip
  await open('pdf-to-jpg/');
  await (await page.$('#file')).uploadFile(A);
  await page.waitForSelector('#work:not(.hidden)');
  await page.type('#ranges', '2');
  r = await download(() => page.click('#go'));
  ok(/第2頁\.jpg$/.test(r.name) && r.bytes[0] === 0xff && r.bytes[1] === 0xd8, `pdf→jpg: single page JPG (${r.name})`);
  await page.$eval('#ranges', (e) => (e.value = ''));
  r = await download(() => page.click('#go'));
  ok(/\.zip$/.test(r.name) && r.bytes[0] === 0x50 && r.bytes[1] === 0x4b && (r.bytes.toString('latin1').match(/\.jpg/g) || []).length >= 3, `pdf→jpg: ZIP with 3 JPGs (${r.name})`);

  // ---- IMAGE COMPRESS: presets, format, max side, live sizes, zip
  const magic = (b) => b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b[0] === 0x89 && b[1] === 0x50 ? 'png' : b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? 'webp' : b[0] === 0x50 && b[1] === 0x4b ? 'zip' : '?';
  const big = join(OUT, 'big.png'), alpha = join(OUT, 'alpha.png');
  await page.setViewport({ width: 1600, height: 1200 });
  await page.setContent('<canvas id=c width=1600 height=1200></canvas>');
  await page.evaluate(() => { const x = document.getElementById('c').getContext('2d'); for (let i = 0; i < 4000; i++) { x.fillStyle = `hsl(${i % 360},70%,${30 + i % 40}%)`; x.beginPath(); x.arc(Math.random() * 1600, Math.random() * 1200, 5 + Math.random() * 40, 0, 7); x.fill(); } });
  await page.screenshot({ path: big, clip: { x: 0, y: 0, width: 1600, height: 1200 } });
  await page.setViewport({ width: 1200, height: 900 });
  const b64 = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0)'; x.fillRect(0, 0, 64, 64); x.fillStyle = 'red'; x.fillRect(16, 16, 32, 32); return c.toDataURL('image/png').split(',')[1]; });
  await writeFile(alpha, Buffer.from(b64, 'base64'));
  const bigSize = (await readFile(big)).length;
  await open('compress-image/');
  await (await page.$('#file')).uploadFile(big);
  await page.waitForFunction(() => /節省|增加/.test(document.querySelector('#list .res')?.textContent || ''));
  await page.click('input[name=level][value=strong]');
  ok(await page.$eval('#quality', (e) => e.value) === '55', 'image compress: 強烈 preset → quality 55');
  await page.select('#fmt', 'jpg'); await page.select('#maxw', '800');
  await page.waitForFunction(() => /JPG .*800×600/.test(document.querySelector('#list .res').textContent));
  r = await download(() => page.click('#go'));
  ok(/_壓縮\.jpg$/.test(r.name) && magic(r.bytes) === 'jpg' && r.bytes.length < bigSize / 5, `image compress: JPG magic, ${bigSize} → ${r.bytes.length} B (${r.name})`);
  await page.select('#fmt', 'keep');
  await page.waitForFunction(() => /PNG/.test(document.querySelector('#list .res').textContent) && /合計/.test(document.querySelector('#status').textContent) && !document.querySelector('#go').disabled);
  await new Promise((r) => setTimeout(r, 300));
  r = await download(() => page.click('#go'));
  ok(magic(r.bytes) === 'png' && r.bytes.length < bigSize, `image compress: keep format → PNG, smaller (${r.bytes.length})`);
  await (await page.$('#file2')).uploadFile(jpg, alpha);
  await page.select('#fmt', 'webp');
  await page.waitForFunction(() => [...document.querySelectorAll('#list .res')].filter((e) => /WEBP|保留原檔/.test(e.textContent)).length === 3);
  r = await download(() => page.click('#go'));
  let zz = unzipSync(new Uint8Array(r.bytes)), zn = Object.keys(zz);
  // Tiny 64×64 alpha.png is smaller than any WebP re-encode → original kept (never deliver a bigger file).
  ok(magic(r.bytes) === 'zip' && zn.length === 3 && zn.every((n) => n === 'alpha.png' ? magic(Buffer.from(zz[n])) === 'png' : n.endsWith('.webp') && magic(Buffer.from(zz[n])) === 'webp'), `image compress: ZIP of WebP + kept original (${zn})`);
  // Default 自動 at 原尺寸: PNG stays PNG (palette quantization + OxiPNG via WASM) and really shrinks.
  await page.click('#clear'); await page.select('#fmt', 'auto'); await page.select('#maxw', '0');
  await (await page.$('#file')).uploadFile(big);
  await page.waitForFunction(() => /PNG|保留原檔/.test(document.querySelector('#list .res')?.textContent || ''));
  r = await download(() => page.click('#go'));
  ok(magic(r.bytes) === 'png' && r.bytes.length < bigSize * 0.6, `image compress: auto @ original size → PNG much smaller (${bigSize} → ${r.bytes.length})`);

  // ---- IMAGE COMPRESS: 指定檔案大小 (target size → best quality, dimensions & format never changed)
  const FX = join(ROOT, 'test', 'fixtures');
  const sizeRows = [];
  await open('compress-image/');
  const pick = (sel) => page.$eval(sel, (e) => { e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await pick('input[name=mode][value=size]');
  ok(await page.$eval('#qualityBox', (e) => e.classList.contains('hidden')) && await page.$eval('#sizeBox', (e) => !e.classList.contains('hidden')), 'size mode: shows target box, hides quality');
  await page.select('#fmt', 'auto'); await page.select('#maxw', '0');
  for (const [file, kind, dims] of [['phone.jpg', 'jpg', '4032×2688'], ['screenshot.png', 'png', '2880×1800'], ['transparent.png', 'png', '1200×1200']]) {
    const src = join(FX, file), srcSize = (await readFile(src)).length;
    await page.click('#clear').catch(() => {});
    await (await page.$('#file')).uploadFile(src);
    for (const [label, bytes] of [['100 KB', 100000], ['500 KB', 500000], ['1 MB', 1000000]]) {
      const t0 = Date.now();
      if (bytes === 100000) { await page.$eval('#tcustom', (e) => { e.value = '100'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await page.select('#tunit', 'KB'); }
      else await pick(`input[name=target][value="${bytes}"]`);
      await page.waitForFunction((l) => { const t = document.querySelector('#list .res')?.textContent || ''; return t.includes(`目標 ${l}`) && !document.querySelector('#go').disabled && /合計|保留|高於/.test(document.querySelector('#status').textContent); }, { timeout: 180000 }, label);
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      const res = await page.$eval('#list .res', (e) => e.textContent);
      r = await download(() => page.click('#go'));
      const over = /仍高於目標/.test(res), kept = /保留原檔/.test(res);
      const fits = r.bytes.length <= bytes;
      const setting = (res.match(/品質 \d+|\d+ 色|無損/) || ['原檔'])[0];
      ok(magic(r.bytes) === kind && (fits ? !over : over) && (kept || res.includes(dims)) && r.bytes.length <= srcSize,
        `size mode ${file} → ${label}: ${r.bytes.length} B, ${setting}, ${fits ? 'fits' : 'over (hint shown)'}${kept ? ', original kept' : ''}, ${secs}s`);
      if (bytes >= srcSize) ok(kept && /原檔已低於目標/.test(res), `size mode ${file} → ${label}: already under target → original kept`);
      sizeRows.push([file, label, r.bytes.length, setting, kept ? '原尺寸（原檔）' : dims, fits, secs, res]);
    }
  }
  // Explicit format is respected (no auto switch): screenshot as WebP @ 100 KB
  await page.click('#clear'); await (await page.$('#file')).uploadFile(join(FX, 'screenshot.png'));
  await page.select('#fmt', 'webp');
  await page.$eval('#tcustom', (e) => { e.value = '100'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => /WEBP .*目標 100 KB/.test(document.querySelector('#list .res')?.textContent || ''), { timeout: 180000 });
  r = await download(() => page.click('#go'));
  ok(magic(r.bytes) === 'webp' && r.bytes.length <= 100000, `size mode: screenshot → WebP @ 100 KB (${r.bytes.length} B)`);
  // Unreachable target: 1 KB on a photo → smallest result + clear hint, dimensions unchanged
  await page.click('#clear'); await (await page.$('#file')).uploadFile(join(FX, 'phone.jpg'));
  await page.select('#fmt', 'auto'); await page.select('#maxw', '1280');
  await page.$eval('#tcustom', (e) => { e.value = '1'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => /目標 1 KB/.test(document.querySelector('#list .res')?.textContent || ''), { timeout: 180000 });
  const hint = await page.$eval('#list .res', (e) => e.textContent);
  ok(/已用最低品質（品質 10）壓到 .*仍高於目標 1 KB/.test(hint) && /1280×853/.test(hint) && /最長邊/.test(hint), `size mode: unreachable target → hint (${hint})`);
  console.log('SIZE_TABLE ' + JSON.stringify(sizeRows));
  await page.select('#maxw', '1920');

  // ---- IMAGE CONVERTER: png→jpg (white bg), →webp, →png, zip
  await open('image-converter/');
  await (await page.$('#file')).uploadFile(alpha, jpg);
  await page.select('#fmt', 'jpg');
  ok(await page.$eval('#bgWrap', (e) => !e.classList.contains('hidden')), 'converter: bg colour shown for JPG');
  await page.waitForFunction(() => [...document.querySelectorAll('#list .res')].filter((e) => /JPG/.test(e.textContent)).length === 2);
  r = await download(() => page.click('#go'));
  zz = unzipSync(new Uint8Array(r.bytes)); zn = Object.keys(zz);
  ok(zn.length === 2 && zn.every((n) => n.endsWith('.jpg') && magic(Buffer.from(zz[n])) === 'jpg'), `converter: ZIP of 2 JPG (${zn})`);
  const px = await page.evaluate(async (u8) => { const bm = await createImageBitmap(new Blob([new Uint8Array(u8)])); const c = new OffscreenCanvas(bm.width, bm.height); const x = c.getContext('2d'); x.drawImage(bm, 0, 0); return [...x.getImageData(2, 2, 1, 1).data]; }, [...zz[zn.find((n) => n.startsWith('alpha'))]]);
  ok(px[0] > 245 && px[1] > 245 && px[2] > 245, `converter: transparent → white bg (${px})`);
  await page.click('#list li:nth-child(2) [data-act=rm]');
  for (const f of ['webp', 'png']) {
    await page.select('#fmt', f);
    await page.waitForFunction((f) => document.querySelector('#list .res').textContent.includes(f.toUpperCase()), {}, f);
    r = await download(() => page.click('#go'));
    ok(r.name === `alpha.${f}` && magic(r.bytes) === f, `converter: png → ${f} magic ok (${r.name})`);
  }

  // ---- WORD COUNTER / PASSWORD / GROUPS
  await open('');
  ok((await page.$$eval('.tgroup .ghead', (e) => e.map((x) => x.textContent))).length === 4, 'home: 4 tool groups');
  await open('word-counter/');
  await page.type('#text', 'Hello world 世界你好！ 2026\n\n第二段');
  await page.waitForFunction(() => document.querySelector('#stats [data-k=words]')?.textContent === '10');
  const wc = await page.$$eval('#stats b[data-k]', (e) => Object.fromEntries(e.map((x) => [x.dataset.k, x.textContent])));
  ok(wc.words === '10' && wc.cjk === '7' && wc.en === '2' && wc.num === '1' && wc.paras === '2', `wordcount: ${JSON.stringify(wc)}`);
  await open('password-generator/');
  await page.$eval('#len', (e) => { e.value = 24; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('#pwList code.pw')?.textContent.length === 24);
  const pws = await page.$$eval('#pwList code.pw', (e) => e.map((x) => x.textContent));
  ok(pws.length === 5 && pws.every((p) => p.length === 24 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p)) && new Set(pws).size === 5, `password: 5×24 all sets (${pws[0]})`);
  await page.click('#symbols');
  await page.waitForFunction(() => [...document.querySelectorAll('#pwList code.pw')].every((x) => /^[A-Za-z0-9]+$/.test(x.textContent)));
  ok(true, 'password: symbols off');

  // ---- RESIZE / ROTATE
  const dims = (u8) => page.evaluate(async (a) => { const bm = await createImageBitmap(new Blob([new Uint8Array(a)])); return [bm.width, bm.height]; }, [...u8]);
  await open('resize-image/');
  await (await page.$('#file')).uploadFile(big);
  await page.select('#maxSide', '800'); await page.select('#rot', '90'); await page.select('#fmt', 'jpg');
  await page.waitForFunction(() => /JPG .*600×800/.test(document.querySelector('#list .res')?.textContent || ''));
  r = await download(() => page.click('#go'));
  let dm = await dims(r.bytes);
  ok(magic(r.bytes) === 'jpg' && dm.join() === '600,800' && /_調整\.jpg$/.test(r.name), `resize: 1600×1200 → max 800 + rot 90 = ${dm} (${r.name})`);
  await page.select('#rot', '0'); await page.select('#mode', 'exact'); await page.type('#w', '300'); await page.select('#fmt', 'keep');
  await page.waitForFunction(() => /PNG .*300×225/.test(document.querySelector('#list .res').textContent));
  r = await download(() => page.click('#go'));
  dm = await dims(r.bytes);
  ok(magic(r.bytes) === 'png' && dm.join() === '300,225', `resize: width 300 keeps ratio → ${dm}`);

  // ---- WATERMARK (Chinese text)
  await open('watermark-image/');
  await (await page.$('#file')).uploadFile(big, jpg);
  await page.$eval('#wmText', (e) => { e.value = '僅供測試申請使用\n2026/11/03'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#wmColor', (e) => { e.value = '#ff0000'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => [...document.querySelectorAll('#list .res')].filter((e) => e.textContent).length === 2);
  r = await download(() => page.click('#go'));
  zz = unzipSync(new Uint8Array(r.bytes)); zn = Object.keys(zz);
  ok(zn.length === 2 && zn.every((n) => /_浮水印\.(png|jpg)$/.test(n)), `watermark: ZIP of 2 (${zn})`);
  const diff = await page.evaluate(async (a, b) => {
    const px = async (u) => { const bm = await createImageBitmap(new Blob([new Uint8Array(u)])); const c = new OffscreenCanvas(bm.width, bm.height); const x = c.getContext('2d'); x.drawImage(bm, 0, 0); return x.getImageData(0, 0, bm.width, bm.height).data; };
    const A = await px(a), B = await px(b); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) > 40) n++; return n / (A.length / 4);
  }, [...await readFile(big)], [...zz[zn.find((n) => n.startsWith('big'))]]);
  ok(diff > 0.01 && diff < 0.6, `watermark: ${(diff * 100).toFixed(1)}% pixels changed (tiled text)`);

  // ---- PDF PAGE NUMBERS
  const RP = await (async () => { const d = await PDFDocument.create(); for (let i = 0; i < 4; i++) d.addPage([300, 400]); d.getPage(2).setRotation(degrees(90)); const f = join(OUT, 'pn.pdf'); await writeFile(f, await d.save()); return f; })();
  await open('add-page-numbers-to-pdf/');
  await (await page.$('#file')).uploadFile(RP);
  await page.waitForFunction(() => !document.querySelector('#go').disabled);
  await page.select('#style', 'zhN'); await page.click('#skipFirst');
  r = await download(() => page.click('#go'));
  d = await PDFDocument.load(r.bytes);
  const xo = d.getPages().map((p) => { const x = p.node.Resources()?.lookup(PDFName.of('XObject')); return x ? x.keys().length : 0; });
  ok(r.name === 'pn_頁碼.pdf' && d.getPageCount() === 4 && xo.join() === '0,1,1,1', `page numbers: 4 pages, cover skipped, images per page ${xo}`);
  await page.waitForFunction(() => /3 頁加入頁碼/.test(document.querySelector('#status').textContent));
  ok(true, 'page numbers: status reports 3 pages numbered');

  // mobile layout of the new/changed image tools
  await page.setViewport({ width: 375, height: 740, isMobile: true, hasTouch: true });
  for (const s of ['', 'image-converter/', 'compress-image/', 'resize-image/', 'watermark-image/', 'word-counter/', 'password-generator/']) {
    await open(s); const fi = await page.$('#file');
    if (fi) { await fi.uploadFile(big, alpha);
    await page.waitForFunction(() => document.querySelectorAll('#list .res').length === 2 && [...document.querySelectorAll('#list .res')].every((e) => e.textContent)); }
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `mobile ${s}: no horizontal overflow`);
    await page.screenshot({ path: join(OUT, (s.replace('/', '') || 'home') + '-mobile.png'), fullPage: false });
  }
  await page.setViewport({ width: 1200, height: 900 });

  // ---- QR CODE: url → PNG + SVG; wifi payload; logo
  await open('qr-code-generator/');
  await page.type('#qUrl', 'waitingstudio.com/測試');
  await page.waitForFunction(() => document.querySelector('#qrPreview svg'));
  ok((await page.$eval('#qrText', (e) => e.textContent)) === 'https://waitingstudio.com/測試', 'qr: url payload with https');
  r = await download(() => page.click('#dlPng'));
  ok(/\.png$/.test(r.name) && r.bytes[0] === 0x89 && r.bytes[1] === 0x50, `qr: PNG download (${r.name})`);
  r = await download(() => page.click('#dlSvg'));
  ok(/\.svg$/.test(r.name) && /^<svg[\s\S]*<path/.test(r.bytes.toString()), `qr: SVG download (${r.name})`);
  await page.click('input[name=qtype][value=wifi]');
  await page.type('#wSsid', 'My;Net'); await page.type('#wPass', 'p@ss');
  await page.waitForFunction(() => document.querySelector('#qrText').textContent.startsWith('WIFI:'));
  ok((await page.$eval('#qrText', (e) => e.textContent)) === 'WIFI:T:WPA;S:My\\;Net;P:p@ss;;', 'qr: wifi payload escaped');
  await (await page.$('#logo')).uploadFile(png);
  await page.waitForFunction(() => document.querySelector('#qrPreview svg image'));
  ok(true, 'qr: logo embedded');

  // mobile viewport renders without horizontal overflow
  await page.setViewport({ width: 375, height: 740, isMobile: true, hasTouch: true });
  await open('rotate-pdf/');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'mobile: no horizontal overflow');

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await open('photos-to-document/');
  await (await page.$('#file')).uploadFile(shotA, shotB, shotC, shotD);
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagephotos li').length === 4 && document.querySelectorAll('#preview canvas').length >= 1);
  const mobileBox = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth <= innerWidth + 1;
    const items = [...document.querySelectorAll('#pageCards .pagephotos li')].map((li) => {
      const cap = li.querySelector('.cap').getBoundingClientRect();
      const acts = li.querySelector('.phacts').getBoundingClientRect();
      const overlap = !(cap.bottom <= acts.top + 1 || acts.bottom <= cap.top + 1 || cap.right <= acts.left + 1 || acts.right <= cap.left + 1);
      const btns = [...li.querySelectorAll('.phacts > button, .phacts .sizepick')].map((b) => b.getBoundingClientRect());
      let btnClash = false;
      for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
        const a = btns[i], b = btns[j];
        if (!(a.bottom <= b.top + 1 || b.bottom <= a.top + 1 || a.right <= b.left + 1 || b.right <= a.left + 1)) btnClash = true;
      }
      const menuHidden = li.querySelector('.phmenu')?.hidden !== false;
      return { overlap, btnClash, menuHidden, capW: cap.width, liW: li.getBoundingClientRect().width, actH: acts.height };
    });
    const btns = [...document.querySelectorAll('#goPdf, #goDocx')].map((b) => b.getBoundingClientRect());
    const btnOverlap = btns.length === 2 && !(btns[0].bottom <= btns[1].top + 1 || btns[1].bottom <= btns[0].top + 1 || btns[0].right <= btns[1].left + 1 || btns[1].right <= btns[0].left + 1);
    return { overflow, items, btnOverlap, preview: document.querySelectorAll('#preview canvas').length, cards: document.querySelectorAll('#pageCards .pagecard').length };
  });
  ok(mobileBox.overflow, 'photodoc mobile 390: no horizontal overflow');
  ok(mobileBox.items.every((x) => !x.overlap && !x.btnClash && x.menuHidden && x.capW > 120), `photodoc mobile 390: caption/buttons do not overlap (${JSON.stringify(mobileBox.items)})`);
  ok(!mobileBox.btnOverlap, 'photodoc mobile 390: PDF/Word buttons do not overlap');
  ok(mobileBox.preview >= 1, 'photodoc mobile 390: preview visible');
  ok(mobileBox.cards >= 1, 'photodoc mobile 390: page cards visible');

  await open('jpg-to-pdf/');
  await (await page.$('#file')).uploadFile(shotA, shotB, shotC);
  await page.waitForFunction(() => document.querySelectorAll('#list li').length === 3 && !document.querySelector('#go').disabled);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'jpg-to-pdf mobile 390: list with rotate buttons no overflow');
  await page.click('#groupPages');
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagecard').length === 3 && document.querySelectorAll('#preview canvas').length === 3);
  await page.click('#pageCards .pagecard[data-page="1"] [data-page-act="mergePrev"]');
  await page.waitForFunction(() => document.querySelectorAll('#pageCards .pagecard').length === 2 && document.querySelectorAll('#preview canvas').length === 2);
  const jpgMobile = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth <= innerWidth + 1,
    cards: document.querySelectorAll('#pageCards .pagecard').length,
    preview: document.querySelectorAll('#preview canvas').length,
  }));
  ok(jpgMobile.overflow, 'jpg-to-pdf mobile 390: grouping UI no horizontal overflow');
  ok(jpgMobile.cards === 2 && jpgMobile.preview === 2, `jpg-to-pdf mobile 390: grouped preview (${JSON.stringify(jpgMobile)})`);

  ok(external.length === 0, `no external network requests (${external.length}) ${external.slice(0, 3).join(' ')}`);
  ok(errors.length === 0, `no console/page errors ${errors.slice(0, 3).join(' | ')}`);
} catch (e) {
  console.error(e); failures++;
} finally {
  await browser.close(); server?.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
