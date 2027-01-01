// 共用：照片解碼（含 EXIF 轉正）、依「哪些照片同一頁」排版、預覽、PDF 與 Word 輸出。
import { readBytes, loadPdfLib, loadFflate } from './common.js';

export const SIZES = { a4: [595.28, 841.89], letter: [612, 792] };
export const FONT = 'system-ui, "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", sans-serif';

export function loadImg(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

export function jpegOrientation(b) {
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

function jpegSofSize(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = 2;
  while (o + 9 < b.length) {
    if (b[o] !== 0xff) return null;
    const mk = b[o + 1];
    if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd9)) { o += 2; continue; }
    const len = dv.getUint16(o + 2);
    if (mk >= 0xc0 && mk <= 0xc3) return { w: dv.getUint16(o + 7), h: dv.getUint16(o + 5) };
    if (mk === 0xda) return null;
    o += 2 + len;
  }
  return null;
}

function applyOrientation(ctx, orient, w, h) {
  switch (orient) {
    case 2: ctx.translate(w, 0); ctx.scale(-1, 1); break;
    case 3: ctx.translate(w, h); ctx.rotate(Math.PI); break;
    case 4: ctx.translate(0, h); ctx.scale(1, -1); break;
    case 5: ctx.rotate(0.5 * Math.PI); ctx.scale(1, -1); break;
    case 6: ctx.rotate(0.5 * Math.PI); ctx.translate(0, -h); break;
    case 7: ctx.rotate(0.5 * Math.PI); ctx.translate(w, -h); ctx.scale(-1, 1); break;
    case 8: ctx.rotate(-0.5 * Math.PI); ctx.translate(-w, 0); break;
    default: break;
  }
}

export async function decodePhoto(rec) {
  const bytes = await readBytes(rec.file);
  rec.bytes = bytes;
  const orient = jpegOrientation(bytes);
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(rec.file, { imageOrientation: 'from-image' });
      return { src: bmp, w: bmp.width, h: bmp.height, orientApplied: true, orient: 1 };
    } catch { /* fall through */ }
  }
  const im = await loadImg(rec.url);
  const sof = jpegSofSize(bytes);
  let orientApplied = true, useOrient = 1;
  let w = im.naturalWidth, h = im.naturalHeight;
  if (sof && orient >= 5 && orient <= 8 && im.naturalWidth === sof.w && im.naturalHeight === sof.h) {
    orientApplied = false; useOrient = orient;
    w = im.naturalHeight; h = im.naturalWidth;
  }
  return { src: im, w, h, orientApplied, orient: useOrient, rawW: im.naturalWidth, rawH: im.naturalHeight };
}

export function fitBox(iw, ih, bw, bh) {
  const s = Math.min(bw / Math.max(iw, 1), bh / Math.max(ih, 1));
  const dw = iw * s, dh = ih * s;
  return { dw, dh, ox: (bw - dw) / 2, oy: (bh - dh) / 2 };
}

export function normRot(rec) {
  return ((((rec && rec.rot) || 0) % 360) + 360) % 360;
}

export function displaySize(rec) {
  const rot = normRot(rec);
  return (rot === 90 || rot === 270) ? { w: rec.h, h: rec.w } : { w: rec.w, h: rec.h };
}

export function photoWeight(rec) {
  const n = +(rec && rec.weight) || 2;
  return n === 1 || n === 3 ? n : 2;
}

export function printedCaption(rec, opt) {
  const typed = String((rec && rec.caption) || '').trim();
  if (typed) return typed;
  if (opt && opt.showFilename && rec && rec.file) return String(rec.file.name || '').replace(/\.[^.]+$/, '');
  return '';
}

function drawUpright(ctx, rec, x, y, w, h) {
  const src = rec.src;
  const orient = rec.orient || 1;
  if (orient === 1 || rec.orientApplied) {
    ctx.drawImage(src, x, y, w, h);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  applyOrientation(ctx, orient, w, h);
  const dw = orient >= 5 ? h : w;
  const dh = orient >= 5 ? w : h;
  ctx.drawImage(src, 0, 0, rec.rawW, rec.rawH, 0, 0, dw, dh);
  ctx.restore();
}

export function paintPhoto(ctx, rec, x, y, w, h) {
  const shown = displaySize(rec);
  const fit = fitBox(shown.w, shown.h, w, h);
  const rot = normRot(rec);
  ctx.save();
  ctx.translate(x + fit.ox + fit.dw / 2, y + fit.oy + fit.dh / 2);
  ctx.rotate(rot * Math.PI / 180);
  const dw = (rot === 90 || rot === 270) ? fit.dh : fit.dw;
  const dh = (rot === 90 || rot === 270) ? fit.dw : fit.dh;
  drawUpright(ctx, rec, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

export function paintThumb(canvas, rec, box = 64) {
  const shown = displaySize(rec);
  const scale = Math.min(box / Math.max(shown.w, 1), box / Math.max(shown.h, 1), 1);
  const cssW = Math.max(1, Math.round(shown.w * scale));
  const cssH = Math.max(1, Math.round(shown.h * scale));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#eef1f7';
  ctx.fillRect(0, 0, cssW, cssH);
  if (rec.src) paintPhoto(ctx, rec, 0, 0, cssW, cssH);
}

export function gridOf(n, landscape) {
  n = Math.max(1, n | 0);
  if (n === 1) return { cols: 1, rows: 1 };
  if (n === 2) return landscape ? { cols: 2, rows: 1 } : { cols: 1, rows: 2 };
  if (n === 3) return landscape ? { cols: 3, rows: 1 } : { cols: 1, rows: 3 };
  if (n === 4) return { cols: 2, rows: 2 };
  if (n <= 6) return landscape ? { cols: 3, rows: 2 } : { cols: 2, rows: 3 };
  if (n <= 9) return landscape ? { cols: 3, rows: 3 } : { cols: 3, rows: 3 };
  const cols = landscape ? Math.ceil(Math.sqrt(n * 1.35)) : Math.ceil(Math.sqrt(n));
  return { cols, rows: Math.ceil(n / cols) };
}

export function pageSize(opt, photos) {
  let [pw, ph] = SIZES[opt.size] || SIZES.a4;
  let landscape = opt.orient === 'landscape';
  if (opt.orient === 'auto') {
    const land = photos.filter((p) => { const s = displaySize(p); return s.w > s.h; }).length;
    landscape = land > photos.length / 2;
  }
  if (landscape) [pw, ph] = [ph, pw];
  return { pw, ph, landscape };
}

function sliceLayout(photos, box, gap) {
  if (!photos.length) return [];
  if (photos.length === 1) return [{ rec: photos[0], x: box.x, y: box.y, w: box.w, h: box.h }];
  const total = photos.reduce((s, p) => s + photoWeight(p), 0);
  let acc = 0, best = 1, bestDiff = Infinity;
  for (let i = 1; i < photos.length; i++) {
    acc += photoWeight(photos[i - 1]);
    const diff = Math.abs(acc - (total - acc));
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  const left = photos.slice(0, best), right = photos.slice(best);
  const lw = left.reduce((s, p) => s + photoWeight(p), 0);
  const ratio = lw / total;
  const minSide = 20;
  if (box.w >= box.h) {
    const split = Math.max(minSide, Math.min(box.w - minSide, box.w * ratio));
    const leftW = Math.max(8, split - gap / 2);
    return [
      ...sliceLayout(left, { x: box.x, y: box.y, w: leftW, h: box.h }, gap),
      ...sliceLayout(right, { x: box.x + leftW + gap, y: box.y, w: Math.max(8, box.w - leftW - gap), h: box.h }, gap),
    ];
  }
  const split = Math.max(minSide, Math.min(box.h - minSide, box.h * ratio));
  const topH = Math.max(8, split - gap / 2);
  return [
    ...sliceLayout(left, { x: box.x, y: box.y, w: box.w, h: topH }, gap),
    ...sliceLayout(right, { x: box.x, y: box.y + topH + gap, w: box.w, h: Math.max(8, box.h - topH - gap) }, gap),
  ];
}

export function layoutOnePage(photos, opt, first) {
  const { pw, ph, landscape } = pageSize(opt, photos);
  const gap = 8;
  const titleH = first && opt.title ? 28 : 0;
  const capH = 16;
  const top = opt.margin + titleH;
  const raw = sliceLayout(photos, {
    x: opt.margin, y: top, w: pw - opt.margin * 2, h: ph - top - opt.margin,
  }, gap);
  const cells = raw.map((cell) => {
    const cap = printedCaption(cell.rec, opt);
    const hasCap = !!cap;
    const imgH = Math.max(12, cell.h - (hasCap ? capH : 0));
    return { rec: cell.rec, x: cell.x, yTop: cell.y, cellW: cell.w, cellH: cell.h, imgH, hasCap, capH, cap };
  });
  return { first, titleH, cells, cols: 1, rows: cells.length, pw, ph, landscape };
}

export function layoutGroups(groups, opt) {
  return groups.filter((g) => g.length).map((photos, i) => layoutOnePage(photos, opt, i === 0));
}

export function autoFill(ids, n) {
  const groups = [];
  const size = Math.max(1, n | 0);
  for (let i = 0; i < ids.length; i += size) groups.push(ids.slice(i, i + size));
  return groups;
}

export async function rasterPhoto(rec, maxSide, quality) {
  const shown = displaySize(rec);
  let w = shown.w, h = shown.h;
  const scale = Math.min(1, maxSide / Math.max(w, h, 1));
  w = Math.max(1, Math.round(w * scale));
  h = Math.max(1, Math.round(h * scale));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  paintPhoto(ctx, rec, 0, 0, w, h);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
}

export function maxSideFor(opt, pages) {
  const q = opt.q ?? 0.8;
  const dpi = q >= 0.86 ? 170 : q >= 0.78 ? 150 : 120;
  let maxCell = 200;
  for (const p of pages) for (const c of p.cells) maxCell = Math.max(maxCell, c.cellW, c.imgH);
  return Math.min(2200, Math.max(640, Math.round(maxCell * dpi / 72)));
}

export function textPng(text, pt, color, maxWpt) {
  const S = 3, cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  const font = `${Math.round(pt * S)}px ${FONT}`;
  ctx.font = font;
  const maxPx = Math.max(8, maxWpt * S);
  let t = text;
  if (ctx.measureText(t).width > maxPx) {
    while (t.length && ctx.measureText(t + '…').width > maxPx) t = t.slice(0, -1);
    t += '…';
  }
  const w = Math.ceil(ctx.measureText(t).width) + 4 * S;
  cv.width = Math.max(1, w); cv.height = Math.ceil(pt * 1.45 * S);
  ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'middle';
  ctx.fillText(t, 2 * S, cv.height / 2);
  return new Promise((r) => cv.toBlob((b) => b.arrayBuffer().then((a) => r({ png: new Uint8Array(a), w: cv.width / S, h: cv.height / S })), 'image/png'));
}

export function drawPreviewPage(cv, page, opt) {
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, page.pw, page.ph);
  ctx.strokeStyle = '#d5dbe8'; ctx.strokeRect(0.5, 0.5, page.pw - 1, page.ph - 1);
  if (page.first && opt.title) {
    ctx.fillStyle = '#1d2433'; ctx.font = `700 16px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.fillText(opt.title, opt.margin, opt.margin + 12, page.pw - opt.margin * 2);
  }
  for (const cell of page.cells) {
    ctx.fillStyle = '#f4f6fb';
    ctx.fillRect(cell.x, cell.yTop, cell.cellW, cell.imgH);
    paintPhoto(ctx, cell.rec, cell.x, cell.yTop, cell.cellW, cell.imgH);
    if (cell.hasCap) {
      ctx.fillStyle = '#384152'; ctx.font = `11px ${FONT}`; ctx.textBaseline = 'top';
      ctx.fillText(cell.cap || printedCaption(cell.rec, opt), cell.x, cell.yTop + cell.imgH + 3, cell.cellW);
    }
  }
}

export async function renderPreview(preview, pages, opt, gen, getGen) {
  preview.innerHTML = '';
  if (!pages.length) return;
  const cssW = Math.min(preview.clientWidth || 360, 520);
  for (let i = 0; i < pages.length; i++) {
    if (getGen && getGen() !== gen) return;
    const pg = pages[i];
    const scale = cssW / pg.pw;
    const cv = document.createElement('canvas');
    cv.width = Math.round(pg.pw * scale * 2); cv.height = Math.round(pg.ph * scale * 2);
    cv.style.width = Math.round(pg.pw * scale) + 'px';
    cv.style.height = 'auto';
    cv.setAttribute('aria-label', `第 ${i + 1} 頁預覽`);
    const ctx = cv.getContext('2d');
    ctx.scale(scale * 2, scale * 2);
    drawPreviewPage(cv, pg, opt);
    const wrap = document.createElement('figure');
    wrap.className = 'docpage';
    const cap = document.createElement('figcaption');
    cap.textContent = `第 ${i + 1} 頁 · ${pg.cells.length} 張`;
    wrap.appendChild(cv); wrap.appendChild(cap);
    preview.appendChild(wrap);
  }
}

function xmlEsc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function emu(pt) { return Math.round(pt * 12700); }
function twip(pt) { return Math.round(pt * 20); }

function drawingXml(relId, cx, cy, docId, xEmu, yEmu) {
  return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + docId}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
<wp:simplePos x="0" y="0"/>
<wp:positionH relativeFrom="page"><wp:posOffset>${xEmu}</wp:posOffset></wp:positionH>
<wp:positionV relativeFrom="page"><wp:posOffset>${yEmu}</wp:posOffset></wp:positionV>
<wp:extent cx="${cx}" cy="${cy}"/>
<wp:effectExtent l="0" t="0" r="0" b="0"/>
<wp:wrapNone/>
<wp:docPr id="${docId}" name="照片 ${docId}"/>
<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
<pic:nvPicPr><pic:cNvPr id="${docId}" name="image${docId}.jpg"/><pic:cNvPicPr/></pic:nvPicPr>
<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
</pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
}

function framePara(text, x, y, w, h, { bold = false, size = 18, color = '384152' } = {}) {
  return `<w:p><w:pPr><w:framePr w:w="${twip(w)}" w:h="${twip(h)}" w:x="${twip(x)}" w:y="${twip(y)}" w:hAnchor="page" w:vAnchor="page" w:wrap="notBeside"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:color w:val="${color}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r></w:p>`;
}

export async function prepareRasters(photos, opt, pages, onProgress) {
  const maxSide = maxSideFor(opt, pages);
  const rasters = new Map();
  for (let i = 0; i < photos.length; i++) {
    if (onProgress) onProgress(i + 1, photos.length);
    rasters.set(photos[i].id, await rasterPhoto(photos[i], maxSide, opt.q ?? 0.8));
  }
  return rasters;
}

export async function buildPdf(pages, rasters, opt) {
  const { PDFDocument } = await loadPdfLib();
  const out = await PDFDocument.create();
  for (const pg of pages) {
    const page = out.addPage([pg.pw, pg.ph]);
    if (pg.first && opt.title) {
      const lab = await textPng(opt.title, 16, '#1d2433', pg.pw - opt.margin * 2);
      const img = await out.embedPng(lab.png);
      page.drawImage(img, { x: opt.margin, y: pg.ph - opt.margin - lab.h, width: lab.w, height: lab.h });
    }
    for (const cell of pg.cells) {
      const rast = rasters.get(cell.rec.id);
      const jpg = await out.embedJpg(rast.bytes);
      const fit = fitBox(rast.w, rast.h, cell.cellW, cell.imgH);
      const x = cell.x + fit.ox;
      const y = pg.ph - cell.yTop - cell.imgH + fit.oy;
      page.drawImage(jpg, { x, y, width: fit.dw, height: fit.dh });
      const cap = cell.cap || printedCaption(cell.rec, opt);
      if (cap) {
        const lab = await textPng(cap, 10, '#384152', cell.cellW);
        const cimg = await out.embedPng(lab.png);
        page.drawImage(cimg, { x: cell.x, y: pg.ph - cell.yTop - cell.imgH - lab.h - 1, width: Math.min(lab.w, cell.cellW), height: lab.h });
      }
    }
  }
  return out.save();
}

export async function buildDocx(pages, rasters, opt) {
  const { zipSync, strToU8 } = await loadFflate();
  const rels = [];
  const media = {};
  let body = '';
  let docId = 1;
  const sect = (pg) => {
    const landscape = pg.landscape;
    return `<w:sectPr>
<w:pgSz w:w="${twip(pg.pw)}" w:h="${twip(pg.ph)}"${landscape ? ' w:orient="landscape"' : ''}/>
<w:pgMar w:top="${twip(opt.margin)}" w:right="${twip(opt.margin)}" w:bottom="${twip(opt.margin)}" w:left="${twip(opt.margin)}" w:header="0" w:footer="0" w:gutter="0"/>
</w:sectPr>`;
  };
  pages.forEach((pg, pi) => {
    if (pg.first && opt.title) {
      body += framePara(opt.title, opt.margin, opt.margin, pg.pw - opt.margin * 2, 24, { bold: true, size: 32, color: '1d2433' });
    }
    let drawings = '';
    for (const cell of pg.cells) {
      const rast = rasters.get(cell.rec.id);
      const relId = `rIdImg${cell.rec.id}`;
      if (!media[`word/media/image${cell.rec.id}.jpg`]) {
        media[`word/media/image${cell.rec.id}.jpg`] = rast.bytes;
        rels.push(`<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${cell.rec.id}.jpg"/>`);
      }
      const fit = fitBox(rast.w, rast.h, cell.cellW, cell.imgH);
      drawings += drawingXml(relId, emu(fit.dw), emu(fit.dh), docId++, emu(cell.x + fit.ox), emu(cell.yTop + fit.oy));
      const cap = cell.cap || printedCaption(cell.rec, opt);
      if (cap) body += framePara(cap, cell.x, cell.yTop + cell.imgH + 1, cell.cellW, cell.capH);
    }
    body += `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>${drawings}</w:p>`;
    if (pi < pages.length - 1) body += `<w:p><w:pPr>${sect(pg)}</w:pPr></w:p>`;
  });
  const last = pages[pages.length - 1];
  body += sect(last);

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
<w:body>${body}</w:body></w:document>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="jpg" ContentType="image/jpeg"/>
<Default Extension="jpeg" ContentType="image/jpeg"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;
  const relsRoot = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
${rels.join('\n')}
</Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft JhengHei" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
</w:styles>`;
  const now = new Date().toISOString();
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${xmlEsc(opt.title || '照片文件')}</dc:title>
<dc:creator>Waiting Studio 本機 PDF</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>
</cp:coreProperties>`;
  const app = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Waiting Studio 本機 PDF</Application></Properties>`;
  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(relsRoot),
    'word/document.xml': strToU8(documentXml),
    'word/_rels/document.xml.rels': strToU8(docRels),
    'word/styles.xml': strToU8(styles),
    'docProps/core.xml': strToU8(core),
    'docProps/app.xml': strToU8(app),
    ...media,
  }, { level: 6 });
}

export function flattenGroups(groups, byId) {
  return groups.map((ids) => ids.map((id) => byId.get(id)).filter(Boolean));
}
