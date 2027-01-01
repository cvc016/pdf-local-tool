// 頁面卡片編輯器：指定哪些照片放在同一頁。手機以按鈕操作，不必精準拖曳。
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

export function renderPageCards(root, state, photos, { captions = true, onChange }) {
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
      const li = document.createElement('li');
      li.dataset.id = String(id);
      const lastPage = pi === state.groups.length - 1;
      li.innerHTML = `<div class="thumb"></div>
        <div class="meta"><div class="name"></div>
          ${captions ? '<label class="caplab">圖說 <input class="cap" type="text" maxlength="80" autocomplete="off"></label>' : ''}
        </div>
        <div class="phacts">
          <button type="button" class="btn sm" data-ph="left" aria-label="在本頁往前" ${ii === 0 ? 'disabled' : ''}>←</button>
          <button type="button" class="btn sm" data-ph="right" aria-label="在本頁往後" ${ii === ids.length - 1 ? 'disabled' : ''}>→</button>
          <button type="button" class="btn sm" data-ph="prev" ${pi === 0 ? 'disabled' : ''}>上一頁</button>
          <button type="button" class="btn sm" data-ph="next" ${lastPage && ids.length === 1 ? 'disabled' : ''}>下一頁</button>
          <button type="button" class="btn sm" data-ph="split" ${ii === 0 ? 'disabled' : ''}>從這張起新頁</button>
          <button type="button" class="btn sm danger" data-ph="rm" aria-label="移除">✕</button>
        </div>`;
      li.querySelector('.name').textContent = rec.file.name;
      if (rec.url) {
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
    const b = e.target.closest('button[data-ph]'); if (!b) return;
    const li = b.closest('li'); const id = +li.dataset.id;
    const act = b.dataset.ph;
    if (act === 'rm') { handlers.onRemove && handlers.onRemove(id); return; }
    if (act === 'split') splitAt(state, id);
    else movePhoto(state, id, act);
    handlers.onChange && handlers.onChange();
  });
}
