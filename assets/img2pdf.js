import { $, setupDrop, readBytes, fmtSize, makeSortable, loadPdfLib, busy, downloadBlob, setStatus, toast, baseName } from './common.js';
import * as C from './common.js';
import { decodePhoto, layoutGroups, flattenGroups, renderPreview, prepareRasters, buildPdf, rasterPhoto, paintThumb, displaySize, normRot } from './photolayout.js';
import { createGroupState, autoFillGroups, syncGroups, renderPageCards, bindPageCards } from './pagegroups.js';

C.preload(C.loadPdfLib);

const zone = $('#drop'), input = $('#file'), list = $('#list'), work = $('#work'), status = $('#status'), go = $('#go');
const cards = $('#pageCards'), preview = $('#preview'), groupBox = $('#groupPages'), groupPanel = $('#groupPanel');
let imgs = []; let seq = 0; let previewTimer = 0; let previewGen = 0;
const state = createGroupState();
state.fillN = 1;

const isImg = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp|gif|bmp)$/i.test(f.name);
const isHeic = (f) => /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);
const grouping = () => !!(groupBox && groupBox.checked);

setupDrop(zone, input, add, isImg);
const heicNote = document.getElementById('heicNote');
if (heicNote && !/^((?!chrome|crios|fxios|edg|android).)*safari/i.test(navigator.userAgent)) heicNote.classList.remove('hidden');
setupDrop($('#more'), $('#file2'), add, isImg);

function loadImg(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

function byId() { return new Map(imgs.map((r) => [r.id, r])); }
function usableGroups() { return flattenGroups(state.groups, byId()).map((g) => g.filter((r) => !r.bad && r.src)).filter((g) => g.length); }
function showFilename() { return !!$('#showFilename')?.checked; }

async function ensureDecoded(rec) {
  if (rec.bad || rec.src) return;
  try { Object.assign(rec, await decodePhoto(rec)); }
  catch {
    rec.bad = true;
    rec.badMsg = isHeic(rec.file) ? '此瀏覽器無法讀取 HEIC，請改用 Safari，或先轉成 JPG' : '無法讀取此圖片';
  }
}

function listItem(rec) {
  const li = document.createElement('li'); li.dataset.id = rec.id;
  li.innerHTML = `<span class="handle" title="拖曳排序" aria-hidden="true">⠿</span><div class="thumb"></div>
    <div class="meta"><div class="name"></div><div class="sub">${fmtSize(rec.file.size)}</div></div>
    <div class="ord"><button class="btn sm iconbtn" data-act="rotL" aria-label="向左轉">↺</button><button class="btn sm iconbtn" data-act="rotR" aria-label="向右轉">↻</button><button class="btn sm" data-act="up" aria-label="上移">▲</button><button class="btn sm" data-act="down" aria-label="下移">▼</button><button class="btn sm danger" data-act="rm" aria-label="移除">✕</button></div>`;
  li.querySelector('.name').textContent = rec.file.name;
  return li;
}

async function paintListThumb(rec, li) {
  const box = li.querySelector('.thumb');
  box.innerHTML = '';
  if (rec.src && normRot(rec)) {
    const cv = document.createElement('canvas');
    paintThumb(cv, rec, 56);
    box.appendChild(cv);
    const shown = displaySize(rec);
    li.querySelector('.sub').textContent = `${fmtSize(rec.file.size)} · ${shown.w}×${shown.h}`;
    return;
  }
  const im = await loadImg(rec.url);
  box.appendChild(im);
  li.querySelector('.sub').textContent = `${fmtSize(rec.file.size)} · ${im.naturalWidth}×${im.naturalHeight}`;
}

async function fillThumb(rec, li) {
  try {
    await paintListThumb(rec, li);
  } catch {
    rec.bad = true;
    li.querySelector('.sub').textContent = isHeic(rec.file)
      ? '此瀏覽器無法讀取 HEIC，請改用 Safari，或先轉成 JPG'
      : '無法讀取此圖片';
    li.querySelector('.sub').style.color = 'var(--danger)';
  }
}

async function add(fs) {
  for (const file of fs) {
    const rec = { id: ++seq, file, url: URL.createObjectURL(file), rot: 0, weight: 2, caption: '' };
    imgs.push(rec);
    if (!grouping()) {
      const li = listItem(rec);
      list.appendChild(li);
      await fillThumb(rec, li);
    } else {
      await ensureDecoded(rec);
    }
  }
  if (grouping()) syncGroups(state, imgs);
  refresh();
}

list.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const li = b.closest('li');
  const rec = imgs.find((x) => x.id === +li.dataset.id);
  if (b.dataset.act === 'rotL' || b.dataset.act === 'rotR') {
    if (!rec || rec.bad) return;
    await ensureDecoded(rec);
    if (rec.bad) { li.querySelector('.sub').textContent = rec.badMsg; li.querySelector('.sub').style.color = 'var(--danger)'; refresh(); return; }
    rec.rot = (normRot(rec) + (b.dataset.act === 'rotR' ? 90 : 270)) % 360;
    await paintListThumb(rec, li);
    refresh();
    return;
  }
  if (b.dataset.act === 'up' && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
  if (b.dataset.act === 'down' && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
  if (b.dataset.act === 'rm') { URL.revokeObjectURL(rec.url); if (rec.src && rec.src.close) rec.src.close(); imgs = imgs.filter((x) => x !== rec); li.remove(); }
  sync(); refresh();
});
makeSortable(list, { item: 'li', handle: '.handle', axis: 'y', onChange: sync });
function sync() { const ids = Array.from(list.children).map((l) => +l.dataset.id); imgs.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); }

if (cards) {
  bindPageCards(cards, state, {
    getPhoto: (id) => imgs.find((x) => x.id === id),
    onChange: () => refresh(),
    onRemove: (id) => {
      const r = imgs.find((x) => x.id === id); if (!r) return;
      URL.revokeObjectURL(r.url);
      if (r.src && r.src.close) r.src.close();
      imgs = imgs.filter((x) => x !== r);
      syncGroups(state, imgs);
      refresh();
    },
  });
}

function applyOrderFromGroups() {
  const ids = state.groups.flat();
  imgs.sort((a, b) => {
    const ia = ids.indexOf(a.id), ib = ids.indexOf(b.id);
    if (ia < 0 && ib < 0) return 0;
    if (ia < 0) return 1;
    if (ib < 0) return -1;
    return ia - ib;
  });
}

async function rebuildList() {
  list.innerHTML = '';
  for (const rec of imgs) {
    const li = listItem(rec);
    list.appendChild(li);
    if (rec.bad) {
      li.querySelector('.sub').textContent = rec.badMsg || (isHeic(rec.file)
        ? '此瀏覽器無法讀取 HEIC，請改用 Safari，或先轉成 JPG'
        : '無法讀取此圖片');
      li.querySelector('.sub').style.color = 'var(--danger)';
    } else await fillThumb(rec, li);
  }
}

function groupSettings() {
  let size = $('#size').value;
  if (size === 'fit') size = 'a4';
  return { size, orient: $('#orient').value, margin: +$('#margin').value, title: '', q: 0.86, showFilename: showFilename() };
}

function refresh() {
  work.classList.toggle('hidden', !imgs.length); zone.classList.toggle('hidden', !!imgs.length);
  const on = grouping();
  if (list) list.classList.toggle('hidden', on);
  if (groupPanel) groupPanel.classList.toggle('hidden', !on);
  const fitHint = $('#fitHint');
  if (fitHint) fitHint.classList.toggle('hidden', !(on && $('#size').value === 'fit'));
  if (on) {
    const n = usableGroups().flat().length, skip = imgs.filter((r) => r.bad).length;
    $('#summary').textContent = `${imgs.length} 張圖片 · ${state.groups.length} 頁` + (skip ? `（${skip} 張無法讀取）` : '');
    go.disabled = !n;
    if (cards) renderPageCards(cards, state, imgs, { captions: true, showFilename: showFilename(), onChange: () => schedulePreview() });
    schedulePreview();
  } else {
    $('#summary').textContent = `${imgs.length} 張圖片`;
    go.disabled = !imgs.some((r) => !r.bad);
    if (preview) preview.innerHTML = '';
    const meta = $('#previewMeta'); if (meta) meta.textContent = '';
  }
}

$('#clear').addEventListener('click', () => {
  imgs.forEach((r) => { URL.revokeObjectURL(r.url); if (r.src && r.src.close) r.src.close(); });
  imgs = []; list.innerHTML = ''; state.groups = []; state.dirty = false;
  if (cards) cards.innerHTML = '';
  if (preview) preview.innerHTML = '';
  refresh();
});

if (groupBox) {
  groupBox.addEventListener('change', async () => {
    if (grouping()) {
      sync();
      for (const rec of imgs) await ensureDecoded(rec);
      autoFillGroups(state, imgs, 1);
    } else {
      applyOrderFromGroups();
      await rebuildList();
    }
    refresh();
  });
}
for (const btn of document.querySelectorAll('[data-fill]')) {
  btn.addEventListener('click', () => { if (!grouping()) return; autoFillGroups(state, imgs, +btn.dataset.fill); refresh(); });
}
for (const id of ['size', 'orient', 'margin']) {
  const el = $(`#${id}`); if (!el) continue;
  el.addEventListener('input', () => { if (grouping()) { refresh(); } });
  el.addEventListener('change', () => { if (grouping()) { refresh(); } });
}
$('#showFilename')?.addEventListener('change', () => { if (grouping()) refresh(); });

function schedulePreview() {
  if (!grouping() || !preview) return;
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => { drawPreview().catch(() => {}); }, 80);
}

async function drawPreview() {
  const gen = ++previewGen;
  const groups = usableGroups();
  if (!groups.length) { preview.innerHTML = ''; $('#previewMeta').textContent = ''; return; }
  const opt = groupSettings();
  const pages = layoutGroups(groups, opt);
  const counts = groups.map((g) => g.length).join('、');
  $('#previewMeta').textContent = `預覽 ${pages.length} 頁（每頁張數：${counts}）`;
  await renderPreview(preview, pages, opt, gen, () => previewGen);
}

// JPEG EXIF orientation (1 = normal). Returns 1 if not found.
function jpegOrientation(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = 2;
  while (o + 4 < b.length) {
    if (b[o] !== 0xff) return 1;
    const mk = b[o + 1], len = dv.getUint16(o + 2);
    if (mk === 0xe1 && dv.getUint32(o + 4) === 0x45786966) {
      const t = o + 10, le = dv.getUint16(t) === 0x4949;
      const ifd = t + dv.getUint32(t + 4, le), n = dv.getUint16(ifd, le);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (dv.getUint16(e, le) === 0x0112) return dv.getUint16(e + 8, le);
      }
      return 1;
    }
    if (mk === 0xda) return 1;
    o += 2 + len;
  }
  return 1;
}

// Re-encode through a canvas (applies EXIF orientation; decodes WebP/GIF/HEIC where supported).
async function viaCanvas(rec, png) {
  const im = await loadImg(rec.url);
  let w = im.naturalWidth, h = im.naturalHeight;
  const max = 16e6; if (w * h > max) { const s = Math.sqrt(max / (w * h)); w = Math.floor(w * s); h = Math.floor(h * s); }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(im, 0, 0, w, h);
  const blob = await new Promise((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.92));
  return { bytes: await readBytes(blob), png };
}

async function embed(out, rec) {
  if (normRot(rec)) {
    await ensureDecoded(rec);
    if (rec.bad || !rec.src) throw new Error(rec.badMsg || '無法讀取此圖片');
    const rast = await rasterPhoto(rec, 2200, 0.92);
    return await out.embedJpg(rast.bytes);
  }
  const b = await readBytes(rec.file);
  const isJpg = b[0] === 0xff && b[1] === 0xd8;
  const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  try {
    if (isJpg && jpegOrientation(b) === 1) return await out.embedJpg(b);
    if (isPng) return await out.embedPng(b);
  } catch { /* fall through to canvas */ }
  const r = await viaCanvas(rec, !isJpg && !isHeic(rec.file));
  return r.png ? out.embedPng(r.bytes) : out.embedJpg(r.bytes);
}

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] };

go.addEventListener('click', () => busy(go, '轉換中…', async () => {
  try {
    if (grouping()) {
      const photos = usableGroups().flat();
      if (!photos.length) throw new Error('沒有可轉換的圖片。');
      const opt = groupSettings();
      const pages = layoutGroups(usableGroups(), opt);
      const rasters = await prepareRasters(photos, opt, pages, (i, n) => setStatus(status, `正在處理照片 ${i} / ${n}…`));
      const bytes = await buildPdf(pages, rasters, opt);
      const first = photos[0];
      downloadBlob(bytes, `${photos.length > 1 ? baseName(first.file.name) + '_等' + photos.length + '張' : baseName(first.file.name)}.pdf`);
      const skipped = imgs.filter((x) => x.bad).length;
      setStatus(status, `✓ 完成！共 ${pages.length} 頁、${photos.length} 張（${fmtSize(bytes.length)}），已開始下載。${skipped ? `已略過 ${skipped} 張無法讀取的圖片。` : ''}`, 'ok');
      return;
    }
    sync();
    const { PDFDocument } = await loadPdfLib();
    const out = await PDFDocument.create();
    const size = $('#size').value, orient = $('#orient').value, margin = +$('#margin').value;
    let n = 0;
    for (const rec of imgs) {
      if (rec.bad) continue;
      const img = await embed(out, rec);
      const iw = img.width * 0.75, ih = img.height * 0.75; // px -> pt at 96 dpi
      let pw, ph;
      if (size === 'fit') {
        const s = Math.min(1, 14000 / Math.max(iw, ih));
        pw = iw * s + margin * 2; ph = ih * s + margin * 2;
      } else {
        [pw, ph] = SIZES[size];
        const land = orient === 'landscape' || (orient === 'auto' && iw > ih);
        if (land) [pw, ph] = [ph, pw];
      }
      const aw = pw - margin * 2, ah = ph - margin * 2;
      const s = Math.min(aw / iw, ah / ih);
      const dw = iw * s, dh = ih * s;
      const page = out.addPage([pw, ph]);
      page.drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
      n++;
    }
    if (!n) throw new Error('沒有可轉換的圖片。');
    const bytes = await out.save();
    const first = imgs.find((r) => !r.bad);
    downloadBlob(bytes, `${n > 1 ? baseName(first.file.name) + '_等' + n + '張' : baseName(first.file.name)}.pdf`);
    const skipped = imgs.length - n;
    setStatus(status, `✓ 完成！共 ${n} 頁（${fmtSize(bytes.length)}），已開始下載。${skipped ? `已略過 ${skipped} 張無法讀取的圖片。` : ''}`, 'ok');
  } catch (e) { setStatus(status, e.message || '轉換失敗', 'err'); toast(e.message || '轉換失敗', true); }
}));
