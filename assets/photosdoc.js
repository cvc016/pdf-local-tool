// 多張照片排成一份文件：可指定哪些照片同一頁，下載 PDF 或 Word。全程本機處理。
import { $, setupDrop, fmtSize, busy, downloadBlob, setStatus, toast, baseName } from './common.js';
import * as C from './common.js';
import { decodePhoto, layoutGroups, flattenGroups, renderPreview, prepareRasters, buildPdf, buildDocx } from './photolayout.js';
import { createGroupState, syncGroups, autoFillGroups, renderPageCards, bindPageCards } from './pagegroups.js';

C.preload(C.loadPdfLib, C.loadFflate);

const zone = $('#drop'), input = $('#file'), work = $('#work'), status = $('#status');
const goPdf = $('#goPdf'), goDocx = $('#goDocx'), preview = $('#preview'), cards = $('#pageCards');
let imgs = []; let seq = 0; let previewTimer = 0; let previewGen = 0;
const state = createGroupState();
state.fillN = 4;

const isImg = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp|gif|bmp)$/i.test(f.name);
const isHeic = (f) => /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);

setupDrop(zone, input, add, isImg);
setupDrop($('#more'), $('#file2'), add, isImg);
const heicNote = document.getElementById('heicNote');
if (heicNote && !/^((?!chrome|crios|fxios|edg|android).)*safari/i.test(navigator.userAgent)) heicNote.classList.remove('hidden');

function defaultCaption(name) {
  return $('#capDefault').value === 'filename' ? baseName(name) : '';
}
function byId() { return new Map(imgs.map((r) => [r.id, r])); }
function usableGroups() { return flattenGroups(state.groups, byId()).map((g) => g.filter((r) => !r.bad && r.src)).filter((g) => g.length); }
function usable() { return usableGroups().flat(); }

async function add(fs) {
  for (const file of fs) {
    const rec = { id: ++seq, file, url: URL.createObjectURL(file), caption: defaultCaption(file.name), capTouched: false };
    imgs.push(rec);
    try {
      const decoded = await decodePhoto(rec);
      Object.assign(rec, decoded);
    } catch {
      rec.bad = true;
      rec.badMsg = isHeic(file) ? '此瀏覽器無法讀取 HEIC，請改用 Safari，或先轉成 JPG' : '無法讀取此圖片';
    }
  }
  syncGroups(state, imgs, { resetFill: !state.dirty });
  refresh();
}

bindPageCards(cards, state, {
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

function settings() {
  return {
    size: $('#size').value,
    orient: $('#orient').value,
    margin: +$('#margin').value,
    title: $('#docTitle').value.trim(),
    q: +$('#quality').value,
  };
}

function refresh() {
  work.classList.toggle('hidden', !imgs.length); zone.classList.toggle('hidden', !!imgs.length);
  const n = usable().length, skip = imgs.filter((r) => r.bad).length;
  $('#summary').textContent = `${imgs.length} 張照片 · ${state.groups.length} 頁` + (skip ? `（${skip} 張無法讀取）` : '');
  goPdf.disabled = !n; goDocx.disabled = !n;
  renderPageCards(cards, state, imgs, { captions: true, onChange: () => schedulePreview() });
  const bad = imgs.filter((r) => r.bad);
  if (bad.length) {
    const p = document.createElement('p');
    p.className = 'notice';
    p.textContent = bad.map((r) => `${r.file.name}：${r.badMsg}`).join('；');
    cards.prepend(p);
  }
  schedulePreview();
}

$('#clear').addEventListener('click', () => {
  imgs.forEach((r) => { URL.revokeObjectURL(r.url); if (r.src && r.src.close) r.src.close(); });
  imgs = []; state.groups = []; state.dirty = false; cards.innerHTML = ''; preview.innerHTML = ''; refresh();
});
$('#capDefault').addEventListener('change', () => {
  for (const rec of imgs) {
    if (rec.capTouched) continue;
    rec.caption = defaultCaption(rec.file.name);
  }
  refresh();
});
for (const btn of document.querySelectorAll('[data-fill]')) {
  btn.addEventListener('click', () => { autoFillGroups(state, imgs, +btn.dataset.fill); refresh(); });
}
for (const id of ['size', 'orient', 'margin', 'docTitle', 'quality']) {
  $(`#${id}`).addEventListener('input', schedulePreview);
  $(`#${id}`).addEventListener('change', schedulePreview);
}

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => { drawPreview().catch(() => {}); }, 80);
}

async function drawPreview() {
  const gen = ++previewGen;
  const groups = usableGroups();
  if (!groups.length) { preview.innerHTML = ''; $('#previewMeta').textContent = ''; return; }
  const opt = settings();
  const pages = layoutGroups(groups, opt);
  const counts = groups.map((g) => g.length).join('、');
  $('#previewMeta').textContent = `預覽 ${pages.length} 頁（每頁張數：${counts}） · ${opt.size === 'a4' ? 'A4' : 'Letter'}`;
  await renderPreview(preview, pages, opt, gen, () => previewGen);
}

function outName(photos, ext) {
  const first = photos[0];
  const base = photos.length > 1 ? `${baseName(first.file.name)}_等${photos.length}張` : baseName(first.file.name);
  return `${base}_照片文件.${ext}`;
}

async function exportDoc(kind) {
  const photos = usable();
  if (!photos.length) throw new Error('沒有可使用的照片。');
  const opt = settings();
  const pages = layoutGroups(usableGroups(), opt);
  const rasters = await prepareRasters(photos, opt, pages, (i, n) => setStatus(status, `正在處理照片 ${i} / ${n}…`));
  if (kind === 'pdf') {
    const bytes = await buildPdf(pages, rasters, opt);
    downloadBlob(bytes, outName(photos, 'pdf'));
    return { pages: pages.length, photos: photos.length, bytes };
  }
  const bytes = await buildDocx(pages, rasters, opt);
  downloadBlob(bytes, outName(photos, 'docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  return { pages: pages.length, photos: photos.length, bytes };
}

goPdf.addEventListener('click', () => busy(goPdf, '產生 PDF…', async () => {
  try {
    const r = await exportDoc('pdf');
    const skipped = imgs.filter((x) => x.bad).length;
    setStatus(status, `✓ PDF 完成！共 ${r.pages} 頁、${r.photos} 張照片（${fmtSize(r.bytes.length)}），已開始下載。${skipped ? `已略過 ${skipped} 張無法讀取的圖片。` : ''}`, 'ok');
  } catch (e) { setStatus(status, e.message || '產生 PDF 失敗', 'err'); toast(e.message || '產生 PDF 失敗', true); }
}));

goDocx.addEventListener('click', () => busy(goDocx, '產生 Word…', async () => {
  try {
    const r = await exportDoc('docx');
    const skipped = imgs.filter((x) => x.bad).length;
    setStatus(status, `✓ Word 完成！共 ${r.pages} 頁、${r.photos} 張照片（${fmtSize(r.bytes.length)}），已開始下載。圖說是可編輯的文字。${skipped ? `已略過 ${skipped} 張無法讀取的圖片。` : ''}`, 'ok');
  } catch (e) { setStatus(status, e.message || '產生 Word 失敗', 'err'); toast(e.message || '產生 Word 失敗', true); }
}));
