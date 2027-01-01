// 頁面卡片編輯器：指定哪些照片放在同一頁。手機以按鈕操作，不必精準拖曳。
import { paintThumb, photoWeight, normRot } from './photolayout.js';

export function createGroupState() {
  return { groups: [], fillN: 4, dirty: false };
}

export function idsOf(photos) {
  return photos.filter((p) => !p.bad && p.src).map((p) => p.id);
}

export function syncGroups(state, photos, { resetFill } = {}) {
  const live = new Set(idsOf(photos));
  state.groups = state.groups.map((g) => g.filter((id) => live.has(id))).filter((g) => g.length);
  const placed = new Set(state.groups.flat());
  const missing = idsOf(photos).filter((id) => !placed.has(id));
  if (resetFill || !state.groups.length) {
    state.groups = [];
    const n = Math.max(1, state.fillN | 0);
    const all = idsOf(photos);
    for (let i = 0; i < all.length; i += n) state.groups.push(all.slice(i, i + n));
    state.dirty = false;
    return;
  }
  for (const id of missing) state.groups.push([id]);
}

export function autoFillGroups(state, photos, n) {
  state.fillN = Math.max(1, n | 0);
  state.groups = [];
  syncGroups(state, photos, { resetFill: true });
}

function findPos(state, id) {
  for (let p = 0; p < state.groups.length; p++) {
    const i = state.groups[p].indexOf(id);
    if (i >= 0) return { p, i };
  }
  return null;
}

export function movePhoto(state, id, dir) {
  const pos = findPos(state, id); if (!pos) return;
  const g = state.groups[pos.p];
  if (dir === 'left' && pos.i > 0) { [g[pos.i - 1], g[pos.i]] = [g[pos.i], g[pos.i - 1]]; state.dirty = true; return; }
  if (dir === 'right' && pos.i < g.length - 1) { [g[pos.i + 1], g[pos.i]] = [g[pos.i], g[pos.i + 1]]; state.dirty = true; return; }
  if (dir === 'prev') {
    if (pos.p === 0) return;
    g.splice(pos.i, 1);
    state.groups[pos.p - 1].push(id);
    state.groups = state.groups.filter((x) => x.length);
    state.dirty = true;
    return;
  }
  if (dir === 'next') {
    g.splice(pos.i, 1);
    if (pos.p >= state.groups.length - 1) state.groups.push([id]);
    else state.groups[pos.p + 1].unshift(id);
    state.groups = state.groups.filter((x) => x.length);
    state.dirty = true;
  }
}

export function splitAt(state, id) {
  const pos = findPos(state, id); if (!pos) return;
  if (pos.i === 0) return;
  const g = state.groups[pos.p];
  const rest = g.splice(pos.i);
  state.groups.splice(pos.p + 1, 0, rest);
  state.dirty = true;
}

export function mergeWithPrev(state, pageIndex) {
  if (pageIndex <= 0 || pageIndex >= state.groups.length) return;
  state.groups[pageIndex - 1] = state.groups[pageIndex - 1].concat(state.groups[pageIndex]);
  state.groups.splice(pageIndex, 1);
  state.dirty = true;
}

export function mergeWithNext(state, pageIndex) {
  if (pageIndex < 0 || pageIndex >= state.groups.length - 1) return;
  mergeWithPrev(state, pageIndex + 1);
}

export function renderPageCards(root, state, photos, { captions = true, showFilename = false, onChange } = {}) {
  const byId = new Map(photos.map((p) => [p.id, p]));
  root.innerHTML = '';
  state.groups.forEach((ids, pi) => {
    const card = document.createElement('section');
    card.className = 'pagecard';
    card.dataset.page = String(pi);
    card.innerHTML = `<header class="pagecard-h">
        <strong>第 ${pi + 1} 頁</strong>
        <span class="hint">${ids.length} 張</span>
        <span class="pagecard-acts">
          <button type="button" class="btn sm" data-page-act="mergePrev" ${pi === 0 ? 'disabled' : ''}>併入上一頁</button>
          <button type="button" class="btn sm" data-page-act="mergeNext" ${pi === state.groups.length - 1 ? 'disabled' : ''}>併入下一頁</button>
        </span>
      </header>
      <ul class="pagephotos"></ul>`;
    const ul = card.querySelector('.pagephotos');
    ids.forEach((id, ii) => {
      const rec = byId.get(id); if (!rec) return;
      if (rec.weight == null) rec.weight = 2;
      if (rec.rot == null) rec.rot = 0;
      const li = document.createElement('li');
      li.dataset.id = String(id);
      const lastPage = pi === state.groups.length - 1;
      const w = photoWeight(rec);
      li.innerHTML = `<div class="thumb"></div>
        <div class="meta"><div class="name"></div>
          ${captions ? `<label class="caplab">圖說 <input class="cap" type="text" maxlength="80" autocomplete="off" placeholder="${showFilename ? '未填則用檔名' : '選填'}"></label>` : ''}
        </div>
        <div class="phacts">
          <button type="button" class="btn sm iconbtn" data-ph="rotL" aria-label="向左轉">↺</button>
          <button type="button" class="btn sm iconbtn" data-ph="rotR" aria-label="向右轉">↻</button>
          <span class="sizepick" role="group" aria-label="這張在本頁的大小">
            <button type="button" class="btn sm${w === 1 ? ' on' : ''}" data-ph="weight" data-weight="1" aria-pressed="${w === 1}">小</button>
            <button type="button" class="btn sm${w === 2 ? ' on' : ''}" data-ph="weight" data-weight="2" aria-pressed="${w === 2}">中</button>
            <button type="button" class="btn sm${w === 3 ? ' on' : ''}" data-ph="weight" data-weight="3" aria-pressed="${w === 3}">大</button>
          </span>
          <button type="button" class="btn sm iconbtn" data-ph="more" aria-label="更多操作" aria-expanded="false" aria-haspopup="true">⋯</button>
          <button type="button" class="btn sm iconbtn danger" data-ph="rm" aria-label="移除">✕</button>
          <div class="phmenu" hidden>
            <button type="button" class="btn sm" data-ph="left" ${ii === 0 ? 'disabled' : ''}>本頁往前</button>
            <button type="button" class="btn sm" data-ph="right" ${ii === ids.length - 1 ? 'disabled' : ''}>本頁往後</button>
            <button type="button" class="btn sm" data-ph="prev" ${pi === 0 ? 'disabled' : ''}>移到上一頁</button>
            <button type="button" class="btn sm" data-ph="next" ${lastPage && ids.length === 1 ? 'disabled' : ''}>移到下一頁</button>
            <button type="button" class="btn sm" data-ph="split" ${ii === 0 ? 'disabled' : ''}>從這張起新頁</button>
          </div>
        </div>`;
      li.querySelector('.name').textContent = rec.file.name;
      if (rec.src) {
        const cv = document.createElement('canvas');
        paintThumb(cv, rec, 48);
        li.querySelector('.thumb').appendChild(cv);
      } else if (rec.url) {
        const im = document.createElement('img');
        im.src = rec.url; im.alt = '';
        li.querySelector('.thumb').appendChild(im);
      }
      if (captions) {
        const cap = li.querySelector('.cap');
        cap.value = rec.caption || '';
        cap.addEventListener('input', () => { rec.caption = cap.value; rec.capTouched = true; onChange && onChange({ previewOnly: true }); });
      }
      ul.appendChild(li);
    });
    root.appendChild(card);
  });
}

function closeMenus(root) {
  root.querySelectorAll('.phmenu').forEach((m) => { m.hidden = true; m.classList.remove('open'); });
  root.querySelectorAll('[data-ph="more"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

export function bindPageCards(root, state, handlers) {
  root.addEventListener('click', (e) => {
    const pb = e.target.closest('button[data-page-act]');
    if (pb) {
      const card = pb.closest('.pagecard');
      const pi = +card.dataset.page;
      if (pb.dataset.pageAct === 'mergePrev') mergeWithPrev(state, pi);
      if (pb.dataset.pageAct === 'mergeNext') mergeWithNext(state, pi);
      handlers.onChange && handlers.onChange();
      return;
    }
    const b = e.target.closest('button[data-ph]');
    if (!b) { closeMenus(root); return; }
    const li = b.closest('li'); const id = +li.dataset.id;
    const act = b.dataset.ph;
    if (act === 'more') {
      const menu = li.querySelector('.phmenu');
      const open = menu.hidden;
      closeMenus(root);
      if (open) {
        menu.hidden = false;
        menu.classList.add('open');
        b.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    const rec = handlers.getPhoto && handlers.getPhoto(id);
    if (act === 'rm') { handlers.onRemove && handlers.onRemove(id); return; }
    if (act === 'rotL' || act === 'rotR') {
      if (rec) rec.rot = (normRot(rec) + (act === 'rotR' ? 90 : 270)) % 360;
      handlers.onChange && handlers.onChange();
      return;
    }
    if (act === 'weight') {
      if (rec) rec.weight = +b.dataset.weight;
      handlers.onChange && handlers.onChange();
      return;
    }
    if (act === 'split') splitAt(state, id);
    else movePhoto(state, id, act);
    handlers.onChange && handlers.onChange();
  });
}
