import './style.css';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import Sortable from 'sortablejs';
import { store } from './store.js';
import { CURRENCIES, fmtMoney, settle, moneyFieldHTML, fillMoneyField, readMoneyField } from './money.js';
import {
  initDevice, isMobile, esc, toast, copyText, demoBanner, geocode,
  tripDays, dayLabel, nightLabel, tripDateSummary, dayColor, parseDate, addDays, toISO, daysBetween,
  googleMapsUrl, parseMapLink, isUrl,
} from './common.js';

const app = document.getElementById('app');
const tripId = new URLSearchParams(location.search).get('id');

const state = {
  trip: null,
  items: [],
  lodgings: [],
  expenses: [],
  view: 'board', // board | map | stay | dates（後兩個只在手機版用到）
  mapFilter: 'all',
  dragging: false,
  pendingRender: false,
  loaded: { trip: false, items: false, lodgings: false, expenses: false },
};

demoBanner();
initDevice(() => {
  if (!isMobile() && ['stay', 'dates', 'money'].includes(state.view)) state.view = 'board';
  applyView();
  renderAll();
});

if (!tripId) {
  app.innerHTML = `<div class="center-msg"><h1>找不到行程</h1><p class="muted">網址缺少行程代碼。</p></div>`;
} else {
  start();
}

// ============================================================
// 外框
// ============================================================
function start() {
  app.innerHTML = `
    <header class="topbar trip-top">
      <input id="tripName" class="trip-name" placeholder="行程名稱" aria-label="行程名稱" />
      <button id="dateChip" class="date-chip" title="設定日期"></button>
      <div class="spacer"></div>
      <div class="seg view-toggle desktop-only" role="tablist">
        <button data-view="board">📋 看板</button>
        <button data-view="map">🗺️ 地圖</button>
      </div>
      <button id="share" class="btn primary small">🔗 分享</button>
    </header>

    <div class="trip-layout">
      <aside class="sidebar">
        <section class="panel desktop-only" id="poolPanel" style="--c:${dayColor(-1)}">
          <div class="panel-head">
            <h3>📍 景點清單</h3>
            <button class="btn small primary" id="addPool">＋ 新增景點</button>
          </div>
          <p class="hint">想去的地方先加在這裡，再拖到右邊的某一天。</p>
          <div class="col-list pool-list" id="poolList" data-day="-1"></div>
        </section>

        <section class="panel" id="datePanel">
          <h3>📅 日期</h3>
          <div class="seg date-mode">
            <button data-mode="fixed">已確定</button>
            <button data-mode="tbd">待定</button>
          </div>
          <div class="fixed-only">
            <label>出發日<input type="date" id="startDate" /></label>
            <label>回程日<input type="date" id="endDate" /></label>
          </div>
          <div class="tbd-only">
            <label>先排幾天<input type="number" id="numDays" min="1" max="60" inputmode="numeric" /></label>
            <p class="hint">日期確定後再切到「已確定」，已排好的行程會自動對上日期。</p>
          </div>
          <p class="date-summary muted"></p>
        </section>

        <section class="panel" id="lodgePanel">
          <div class="panel-head">
            <h3>🏨 住宿</h3>
            <button class="btn small" id="addLodge">＋ 新增</button>
          </div>
          <div id="lodgeList"></div>
        </section>

        <section class="panel" id="moneyPanel">
          <div class="panel-head">
            <h3>💰 花費與分帳</h3>
            <select id="currency" class="currency-select" aria-label="幣別"></select>
          </div>
          <div>
            <div class="sub-title">一起去的人</div>
            <div class="member-list" id="memberList"></div>
            <form class="member-add" id="memberAdd">
              <input name="m" placeholder="輸入名字" autocomplete="off" />
              <button class="btn small">＋ 加入</button>
            </form>
          </div>
          <div id="moneySummary"></div>
          <div>
            <div class="sub-title">🚆 交通費</div>
            <p class="hint">點一段交通就能填交通方式和費用（也可以在看板上點交通旁邊的「＄」）。</p>
            <div id="legList"></div>
          </div>
          <div>
            <div class="panel-head"><div class="sub-title">其他花費</div><button class="btn small" id="addExpense">＋ 新增</button></div>
            <p class="hint">餐費、網卡、保險這類不屬於景點的錢記在這裡。</p>
            <div id="expenseList"></div>
          </div>
          <div id="settleBox"></div>
        </section>
      </aside>

      <main class="content">
        <nav class="day-jump mobile-only" id="dayJump"></nav>
        <div id="board" class="board"></div>
        <div id="mapWrap" class="map-wrap">
          <div class="map-filter" id="mapFilter"></div>
          <div id="map"></div>
        </div>
      </main>
    </div>

    <button class="fab mobile-only" id="fab" aria-label="新增">＋</button>
    <a class="admin-link" href="./index.html">⚙️ 前往後台</a>

    <nav class="tabbar mobile-only">
      <button data-view="board"><span>📋</span>看板</button>
      <button data-view="map"><span>🗺️</span>地圖</button>
      <button data-view="stay"><span>🏨</span>住宿</button>
      <button data-view="dates"><span>📅</span>日期</button>
      <button data-view="money"><span>💰</span>花費</button>
    </nav>

    ${itemDialogHTML()}
    ${lodgeDialogHTML()}
  `;

  bindShell();
  applyView();

  store.watchTrip(tripId, (t) => {
    state.trip = t;
    state.loaded.trip = true;
    if (!t) {
      app.innerHTML = `<div class="center-msg"><h1>找不到這個行程</h1><p class="muted">它可能已經被刪除了。</p></div>`;
      return;
    }
    renderAll();
  });
  store.watchCollection(tripId, 'items', (list) => {
    state.items = list;
    state.loaded.items = true;
    renderAll();
  });
  store.watchCollection(tripId, 'lodgings', (list) => {
    state.lodgings = list;
    state.loaded.lodgings = true;
    renderAll();
  });
  store.watchCollection(tripId, 'expenses', (list) => {
    state.expenses = list;
    state.loaded.expenses = true;
    renderAll();
  });
}

function bindShell() {
  const $ = (s) => app.querySelector(s);

  $('#tripName').addEventListener('change', (e) => {
    const name = e.target.value.trim();
    if (name) store.updateTrip(tripId, { name });
  });
  $('#tripName').addEventListener('keydown', (e) => e.key === 'Enter' && e.target.blur());

  $('#share').onclick = async () => {
    await copyText(location.href);
    toast('已複製網址，拿到網址的人都能一起編輯');
  };

  $('#dateChip').onclick = () => {
    if (isMobile()) setView('dates');
    else $('#datePanel').scrollIntoView({ behavior: 'smooth' });
  };

  app.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));

  // 日期設定
  app.querySelectorAll('.date-mode button').forEach(
    (b) =>
      (b.onclick = () => {
        const t = state.trip;
        const mode = b.dataset.mode;
        if (mode === t.dateMode) return;
        const n = tripDays(t);
        if (mode === 'fixed') {
          const start = t.startDate || toISO(new Date());
          store.updateTrip(tripId, {
            dateMode: 'fixed',
            startDate: start,
            endDate: toISO(addDays(parseDate(start), n - 1)),
          });
        } else {
          store.updateTrip(tripId, { dateMode: 'tbd', numDays: n });
        }
      }),
  );
  $('#startDate').addEventListener('change', (e) => {
    const t = state.trip;
    const start = e.target.value;
    if (!start) return;
    // 改出發日時保留原本天數
    const end = toISO(addDays(parseDate(start), tripDays(t) - 1));
    store.updateTrip(tripId, { startDate: start, endDate: end });
  });
  $('#endDate').addEventListener('change', (e) => {
    const t = state.trip;
    let end = e.target.value;
    if (!end) return;
    if (t.startDate && daysBetween(t.startDate, end) < 0) {
      toast('回程日不能早於出發日');
      e.target.value = t.endDate;
      return;
    }
    store.updateTrip(tripId, { endDate: end, numDays: daysBetween(t.startDate, end) + 1 });
  });
  $('#numDays').addEventListener('change', (e) => {
    const n = Math.min(60, Math.max(1, Number(e.target.value) || 1));
    store.updateTrip(tripId, { numDays: n });
  });

  $('#addLodge').onclick = () => openLodgeDialog();
  $('#addPool').onclick = () => openItemDialog(null, -1);
  $('#poolList').addEventListener('click', (e) => {
    if (e.target.closest('a, input, select')) return;
    const card = e.target.closest('.item-card');
    if (card) openItemDialog(state.items.find((i) => i.id === card.dataset.id));
  });
  $('#lodgeList').addEventListener('click', (e) => {
    if (e.target.closest('a, input, select')) return;
    const card = e.target.closest('[data-lodge]');
    if (card) openLodgeDialog(state.lodgings.find((l) => l.id === card.dataset.lodge));
  });

  $('#fab').onclick = () => {
    if (state.view === 'stay') openLodgeDialog();
    else openItemDialog(null, visibleDay());
  };

  // 看板：點卡片編輯、點新增
  $('#board').addEventListener('click', (e) => {
    const lc = e.target.closest('.leg-cost, .leg-detail');
    if (lc) return openLegDialog(lc.dataset);
    if (e.target.closest('a, input, select')) return;
    const add = e.target.closest('.add-item');
    if (add) return openItemDialog(null, Number(add.dataset.day));
    const card = e.target.closest('.item-card');
    if (card) openItemDialog(state.items.find((i) => i.id === card.dataset.id));
  });

  $('#dayJump').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-day]');
    if (!b) return;
    const col = app.querySelector(`.col[data-day="${b.dataset.day}"]`);
    col?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  });

  $('#mapFilter').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-filter]');
    if (!b) return;
    state.mapFilter = b.dataset.filter === 'all' ? 'all' : Number(b.dataset.filter);
    renderMap(true);
  });

  // 卡片右邊的時間直接修改
  const saveTime = (input) => {
    input.value = normTime(input.value, input.dataset.prev ?? '');
    const id = input.closest('.item-card')?.dataset.id;
    const it = state.items.find((i) => i.id === id);
    if (!it || (it.time || '') === input.value) return;
    it.time = input.value;
    store.update(tripId, 'items', id, { time: input.value });
  };
  // 看板上的交通方式
  app.addEventListener('change', (e) => {
    const sel = e.target.closest?.('.leg-select');
    if (!sel) return;
    sel.parentElement.classList.toggle('set', !!sel.value);
    if (sel.dataset.item) {
      const it = state.items.find((i) => i.id === sel.dataset.item);
      if (it) it.transport = sel.value;
      store.update(tripId, 'items', sel.dataset.item, { transport: sel.value });
    } else if (sel.dataset.trip) {
      state.trip[sel.dataset.trip] = sel.value;
      store.updateTrip(tripId, { [sel.dataset.trip]: sel.value });
    } else if (sel.dataset.stayDay != null) {
      const toStay = { ...(state.trip.toStay || {}), [sel.dataset.stayDay]: sel.value };
      state.trip.toStay = toStay;
      store.updateTrip(tripId, { toStay });
    }
  });

  // 24 小時制輸入：只收數字，打兩位數自動補冒號
  document.addEventListener('focusin', (e) => {
    if (e.target.matches?.('.time24')) e.target.dataset.prev = e.target.value;
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches?.('.time24')) return;
    const digits = el.value.replace(/\D/g, '').slice(0, 4);
    el.value = digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
  });
  app.addEventListener('keydown', (e) => {
    if (e.target.matches?.('.item-time-input') && e.key === 'Enter') e.target.blur();
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches?.('.time24:not(.item-time-input)')) e.target.value = normTime(e.target.value, e.target.dataset.prev ?? '');
  });
  app.addEventListener('focusout', (e) => {
    if (!e.target.matches?.('.item-time-input')) return;
    saveTime(e.target);
    setTimeout(() => {
      if (state.pendingRender && !editingTime()) {
        state.pendingRender = false;
        renderBoard();
      }
    }, 0);
  });

  bindItemDialog();
  bindLodgeDialog();
  bindMoney();
}

function setView(v) {
  state.view = v;
  applyView();
}

function applyView() {
  document.body.dataset.view = state.view;
  app.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  if (state.view === 'map') {
    ensureMap();
    setTimeout(() => {
      map?.invalidateSize();
      renderMap(!mapFittedOnce);
    }, 30);
  }
}

/** 手機版目前畫面上看到的是哪一天（新增活動時預設放那天） */
function visibleDay() {
  const board = app.querySelector('#board');
  if (!board) return 0;
  const cols = [...board.querySelectorAll('.col')];
  const left = board.getBoundingClientRect().left;
  let best = cols[0];
  for (const c of cols) {
    if (Math.abs(c.getBoundingClientRect().left - left) < Math.abs(best.getBoundingClientRect().left - left)) best = c;
  }
  return best ? Number(best.dataset.day) : 0;
}

// ============================================================
// 交通方式
// ============================================================
const TRANSPORTS = [
  ['walk', '🚶', '步行'],
  ['car', '🚗', '開車'],
  ['taxi', '🚕', '計程車'],
  ['scooter', '🛵', '機車'],
  ['bike', '🚲', '腳踏車'],
  ['bus', '🚌', '公車'],
  ['metro', '🚇', '捷運／地鐵'],
  ['train', '🚆', '火車'],
  ['hsr', '🚄', '高鐵／新幹線'],
  ['boat', '⛴️', '船'],
  ['plane', '✈️', '飛機'],
];
const transportOf = (k) => TRANSPORTS.find((t) => t[0] === k);

function transportOptions(selected, emptyLabel) {
  return (
    `<option value="">${emptyLabel}</option>` +
    TRANSPORTS.map(([k, e, n]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${e} ${n}</option>`).join('')
  );
}

/** 看板上兩個點之間的交通方式 */
/** 交通段的細節文字：台北車站 08:10 → 台南車站 09:30 */
function legDetail(leg) {
  if (!leg || !(leg.from || leg.to || leg.depart || leg.arrive)) return '';
  const side = (place, time) => [place, time].filter(Boolean).join(' ');
  return `${side(leg.from, leg.depart) || '？'} → ${side(leg.to, leg.arrive) || '？'}`;
}

function legHTML(mode, attr, leg, label = '') {
  const cost = leg?.cost > 0;
  const detail = legDetail(leg);
  const def = `data-def="${esc(label)}"`;
  return `<div class="leg ${mode ? 'set' : ''}"><select class="leg-select" ${attr} aria-label="交通方式">${transportOptions(mode, '＋ 交通方式')}</select><button type="button" class="leg-cost ${cost ? 'set' : ''}" ${attr} ${def} title="時間、地點、費用">${cost ? esc(fmtMoney(leg.cost, state.trip.currency)) : '＄ 🕒'}</button>${detail ? `<button type="button" class="leg-detail" ${attr} ${def}>${esc(detail)}</button>` : ''}</div>`;
}

// ============================================================
// 資料整理
// ============================================================
function normDay(item, n) {
  const d = Number(item.day);
  return Number.isInteger(d) && d >= 0 && d < n ? d : -1;
}

function itemsByDay() {
  const n = tripDays(state.trip);
  const map = new Map();
  for (let d = -1; d < n; d++) map.set(d, []);
  for (const it of state.items) map.get(normDay(it, n)).push(it);
  for (const list of map.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.time || '').localeCompare(String(b.time || '')));
  }
  return map;
}

function lodgingsForNight(d) {
  return state.lodgings.filter((l) => d >= Number(l.checkIn ?? 0) && d < Number(l.checkOut ?? 1));
}

function nextOrder(day) {
  const list = itemsByDay().get(day) || [];
  return list.length ? Math.max(...list.map((i) => i.order ?? 0)) + 1 : 0;
}

// ============================================================
// 畫面
// ============================================================
function renderAll() {
  if (!state.trip || !state.loaded.items || !state.loaded.lodgings || !state.loaded.expenses) return;
  renderHeader();
  renderDates();
  renderLodges();
  renderMoney();
  if (state.dragging || editingTime()) state.pendingRender = true;
  else renderBoard();
  if (map) renderMap(false);
}

/** 把輸入整理成 HH:MM（24 小時制）；格式不對就還原 */
function normTime(v, fallback = '') {
  const d = String(v || '').replace(/\D/g, '');
  if (!d) return '';
  let h, m;
  if (d.length <= 2) [h, m] = [d, '0'];
  else if (d.length === 3) [h, m] = [d.slice(0, 1), d.slice(1)];
  else [h, m] = [d.slice(0, 2), d.slice(2, 4)];
  h = Number(h);
  m = Number(m);
  if (h > 23 || m > 59) {
    toast('時間格式不對，請輸入 00:00 到 23:59');
    return fallback;
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const editingTime = () => document.activeElement?.classList?.contains('item-time-input');

function renderHeader() {
  const t = state.trip;
  const nameEl = app.querySelector('#tripName');
  if (document.activeElement !== nameEl) nameEl.value = t.name || '';
  document.title = `${t.name || '行程'}・旅遊規劃`;
  app.querySelector('#dateChip').textContent = '📅 ' + tripDateSummary(t);
}

function renderDates() {
  const t = state.trip;
  const panel = app.querySelector('#datePanel');
  const fixed = t.dateMode === 'fixed';
  panel.classList.toggle('mode-fixed', fixed);
  panel.classList.toggle('mode-tbd', !fixed);
  panel.querySelectorAll('.date-mode button').forEach((b) =>
    b.classList.toggle('active', b.dataset.mode === (fixed ? 'fixed' : 'tbd')),
  );
  const setVal = (sel, v) => {
    const el = panel.querySelector(sel);
    if (document.activeElement !== el) el.value = v ?? '';
  };
  setVal('#startDate', t.startDate);
  setVal('#endDate', t.endDate);
  panel.querySelector('#endDate').min = t.startDate || '';
  setVal('#numDays', tripDays(t));
  panel.querySelector('.date-summary').textContent = tripDateSummary(t);
}

function renderLodges() {
  const t = state.trip;
  const n = tripDays(t);
  const list = [...state.lodgings].sort((a, b) => (a.checkIn ?? 0) - (b.checkIn ?? 0));
  const el = app.querySelector('#lodgeList');
  if (!list.length) {
    el.innerHTML = '<p class="muted empty">還沒有住宿，按「新增」加入飯店或民宿。</p>';
    return;
  }
  el.innerHTML = list
    .map((l) => {
      const ci = Number(l.checkIn ?? 0);
      const co = Number(l.checkOut ?? ci + 1);
      const nights = co - ci;
      const out = co >= n ? `第 ${co + 1} 天` : nightLabel(t, co);
      return `
      <div class="lodge-card" data-lodge="${esc(l.id)}">
        <div class="lodge-name">🏠 ${esc(l.name || '未命名住宿')}</div>
        <div class="lodge-dates">${esc(nightLabel(t, ci))} 入住 → ${esc(t.dateMode === 'fixed' ? nightLabel(t, co) : out)} 退房・${nights} 晚</div>
        ${locLine(l, 'lodge-addr muted')}
        ${l.lat == null && !l.mapUrl ? '<div class="lodge-addr warn">尚未設定地點</div>' : ''}
        ${l.cost > 0 ? `<div class="item-cost">💰 ${esc(fmtMoney(l.cost, t.currency))}${l.paidBy ? `・${esc(l.paidBy)} 付` : ''}</div>` : ''}
      </div>`;
    })
    .join('');
}

function shortAddr(a) {
  const s = String(a || '');
  return s.length > 38 ? s.slice(0, 38) + '…' : s;
}

let sortables = [];

function renderBoard() {
  const t = state.trip;
  const n = tripDays(t);
  const groups = itemsByDay();
  const board = app.querySelector('#board');
  const scrollLeft = board.scrollLeft;
  const dayTotals = costSummary().perDay;

  const cols = [];
  for (let d = 0; d < n; d++) cols.push(d);
  if (isMobile()) cols.push(-1); // 電腦版的「待安排」放在左邊的景點清單

  board.innerHTML = cols
    .map((d) => {
      const items = groups.get(d);
      const { title, sub } = d < 0 ? { title: '📦 待安排', sub: '還沒決定哪天' } : dayLabel(t, d);
      const stays = d >= 0 ? lodgingsForNight(d) : [];
      return `
      <section class="col ${d < 0 ? 'pool' : ''}" data-day="${d}" style="--c:${dayColor(d)}">
        <header class="col-head">
          <div class="col-title">${esc(title)}${sub ? `<span class="col-sub">${esc(sub)}</span>` : ''}</div>
          ${d >= 0 && (stays.length || d < n - 1) ? `<div class="col-stay">${stays.length ? stays.map((s) => '🏠 ' + esc(s.name || '住宿')).join('<br>') : '<span class="muted">🌙 尚未安排住宿</span>'}</div>` : ''}
          <div class="col-count">${items.length} 個活動${d >= 0 && dayTotals[d] > 0 ? `<span class="col-cost">💰 ${esc(fmtMoney(dayTotals[d], t.currency))}</span>` : ''}</div>
        </header>
        <div class="col-list" data-day="${d}">
          ${d < 0 ? items.map(cardHTML).join('') : dayListHTML(d, items, n)}
        </div>
        <button class="add-item" data-day="${d}">＋ 新增活動</button>
      </section>`;
    })
    .join('');
  board.scrollLeft = scrollLeft;

  const pool = groups.get(-1);
  app.querySelector('#poolList').innerHTML = pool.length
    ? pool.map(cardHTML).join('')
    : '<p class="muted empty pool-empty">還沒有景點</p>';

  // 手機版跳到某天的按鈕
  app.querySelector('#dayJump').innerHTML = cols
    .map((d) => `<button data-day="${d}" style="--c:${dayColor(d)}">${d < 0 ? '待安排' : `D${d + 1}`}</button>`)
    .join('');

  setupSortable();
}

/** 地點那一行：名稱 + 可點的 Google 地圖連結 */
function locLine(p, cls) {
  const url = googleMapsUrl(p);
  const name = p.address && !isUrl(p.address) ? shortAddr(p.address) : '';
  if (!url && !name) return '';
  return `<div class="${cls}">📍 ${esc(name)}${url ? ` <a class="gmap" href="${esc(url)}" target="_blank" rel="noopener">Google 地圖 ↗</a>` : ''}</div>`;
}

/** 某天的卡片，中間夾交通方式：前一晚住宿 → 景點… → 當晚住宿 */
/**
 * 某天由上到下的順序：標記（出發點/住宿）、交通、景點卡片
 * 看板和花費面板的交通清單共用這個邏輯
 */
function daySequence(d, items, n) {
  const t = state.trip;
  const fromStays = d > 0 ? lodgingsForNight(d - 1) : [];
  const toStays = lodgingsForNight(d);
  const stayName = (list) => list.map((l) => l.name || '住宿').join('、');
  const seq = [];
  let prev = '';
  if (d === 0) {
    seq.push({ type: 'marker', cls: 'trip-end', text: '🏁 行程開始' });
    prev = '出發地';
    const next = items[0]?.title || (toStays.length ? stayName(toStays) : '第一站');
    seq.push({ type: 'leg', mode: t.startTransport || '', attr: 'data-trip="startTransport"', ds: { trip: 'startTransport' }, money: t.legCosts?.start, label: `出發 → ${next}` });
  } else if (fromStays.length && items.length) {
    seq.push({ type: 'marker', cls: '', text: `🏠 ${stayName(fromStays)} 出發` });
    prev = stayName(fromStays);
  }
  items.forEach((it, i) => {
    if (i > 0 || prev) {
      if (!(d === 0 && i === 0)) {
        seq.push({ type: 'leg', mode: it.transport || '', attr: `data-item="${esc(it.id)}"`, ds: { item: it.id }, money: it.leg, label: `${prev} → ${it.title || '景點'}` });
      }
    }
    seq.push({ type: 'card', it });
    prev = it.title || '景點';
  });
  if (toStays.length && items.length) {
    seq.push({ type: 'leg', mode: t.toStay?.[d] || '', attr: `data-stay-day="${d}"`, ds: { stayDay: String(d) }, money: t.legCosts?.[`stay-${d}`], label: `${prev} → ${stayName(toStays)}` });
    seq.push({ type: 'marker', cls: '', text: `🏠 ${stayName(toStays)}` });
  } else if (d === 0 && toStays.length) {
    seq.push({ type: 'marker', cls: '', text: `🏠 ${stayName(toStays)}` });
  }
  if (!(toStays.length) && d === n - 1) {
    seq.push({ type: 'leg', mode: t.endTransport || '', attr: 'data-trip="endTransport"', ds: { trip: 'endTransport' }, money: t.legCosts?.end, label: `${prev || (fromStays.length ? stayName(fromStays) : '最後一站')} → 回家` });
    seq.push({ type: 'marker', cls: 'trip-end', text: '🏁 行程結束・回家' });
  }
  return seq;
}

function dayListHTML(d, items, n) {
  return daySequence(d, items, n)
    .map((x) =>
      x.type === 'card'
        ? cardHTML(x.it)
        : x.type === 'leg'
          ? legHTML(x.mode, x.attr, x.money, x.label)
          : `<div class="stay-end ${x.cls}">${esc(x.text)}</div>`,
    )
    .join('');
}

function cardHTML(it) {
  return `
    <div class="item-card" data-id="${esc(it.id)}">
      <div class="item-top">
        <span class="item-title">${esc(it.title || '未命名')}</span>
        <input class="item-time-input time24" type="text" inputmode="numeric" maxlength="5" autocomplete="off" value="${esc(it.time || '')}" aria-label="時間（24 小時制）" />
      </div>
      ${locLine(it, 'item-addr') || '<div class="item-addr warn">尚未設定地點</div>'}
      ${it.cost > 0 ? `<div class="item-cost">💰 ${esc(fmtMoney(it.cost, state.trip.currency))}${it.paidBy ? `・${esc(it.paidBy)} 付` : ''}</div>` : ''}
      ${it.note ? `<div class="item-note">${esc(it.note)}</div>` : ''}
    </div>`;
}

function setupSortable() {
  sortables.forEach((s) => s.destroy());
  sortables = [];
  if (isMobile()) return; // 拖曳只在電腦版
  sortables = [...app.querySelectorAll('.col-list')].map((el) =>
    Sortable.create(el, {
      group: 'items',
      draggable: '.item-card',
      animation: 160,
      filter: 'a, input, select, .pool-empty',
      preventOnFilter: false,
      ghostClass: 'drag-ghost',
      chosenClass: 'drag-chosen',
      dragClass: 'drag-active',
      forceFallback: true,
      fallbackOnBody: true,
      scroll: true,
      bubbleScroll: true,
      scrollSensitivity: 90,
      scrollSpeed: 14,
      onStart: () => {
        state.dragging = true;
        document.body.classList.add('is-dragging');
      },
      onEnd: (evt) => {
        state.dragging = false;
        document.body.classList.remove('is-dragging');
        const id = evt.item.dataset.id;
        const day = Number(evt.to.dataset.day);
        const siblings = [...evt.to.children].filter((el) => el.classList.contains('item-card'));
        const idx = siblings.indexOf(evt.item);
        const orderOf = (el) => state.items.find((i) => i.id === el?.dataset.id)?.order ?? 0;
        const prev = siblings[idx - 1];
        const next = siblings[idx + 1];
        let order;
        if (prev && next) order = (orderOf(prev) + orderOf(next)) / 2;
        else if (prev) order = orderOf(prev) + 1;
        else if (next) order = orderOf(next) - 1;
        else order = 0;
        const it = state.items.find((i) => i.id === id);
        if (it && (normDay(it, tripDays(state.trip)) !== day || it.order !== order)) {
          it.day = day; // 先更新本地，避免畫面跳回去
          it.order = order;
          store.update(tripId, 'items', id, { day, order });
        }
        state.pendingRender = false;
        renderBoard();
        if (map) renderMap(false);
      },
    }),
  );
}

// ============================================================
// 地圖
// ============================================================
let map = null;
let mapLayer = null;
let mapFittedOnce = false;

function ensureMap() {
  if (map) return;
  map = L.map(app.querySelector('#map'), { zoomControl: true }).setView([23.7, 121], 7);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者',
  }).addTo(map);
  mapLayer = L.layerGroup().addTo(map);
  app.querySelector('#map').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-item],[data-edit-lodge]');
    if (!b) return;
    if (b.dataset.editItem) openItemDialog(state.items.find((i) => i.id === b.dataset.editItem));
    else openLodgeDialog(state.lodgings.find((l) => l.id === b.dataset.editLodge));
  });
}

function renderMap(fit) {
  if (!map || !state.trip) return;
  const t = state.trip;
  const n = tripDays(t);
  const groups = itemsByDay();
  const f = state.mapFilter;
  if (f !== 'all' && f >= n) state.mapFilter = 'all';

  // 篩選按鈕
  const noLoc = state.items.filter((i) => i.lat == null).length;
  const chips = [`<button data-filter="all" class="${state.mapFilter === 'all' ? 'active' : ''}">全部</button>`];
  for (let d = 0; d < n; d++) {
    chips.push(
      `<button data-filter="${d}" style="--c:${dayColor(d)}" class="${state.mapFilter === d ? 'active' : ''}"><i></i>第${d + 1}天</button>`,
    );
  }
  app.querySelector('#mapFilter').innerHTML =
    chips.join('') + (noLoc ? `<span class="muted no-loc">${noLoc} 個活動沒有座標，地圖上不顯示</span>` : '');

  mapLayer.clearLayers();
  const bounds = [];
  const days = state.mapFilter === 'all' ? [...groups.keys()] : [state.mapFilter];

  for (const d of days) {
    const pts = (groups.get(d) || []).filter((i) => i.lat != null && i.lng != null);
    const color = dayColor(d);
    if (d >= 0) drawRoute(d, pts, color);
    pts.forEach((p, i) => {
      const label = d < 0 ? '?' : String(i + 1);
      const icon = L.divIcon({
        className: 'pin-wrap',
        html: `<div class="pin" style="--c:${color}"><span>${label}</span></div>`,
        iconSize: [30, 38],
        iconAnchor: [15, 36],
        popupAnchor: [0, -32],
      });
      const dl = d < 0 ? '待安排' : `${dayLabel(t, d).title} ${dayLabel(t, d).sub}`;
      L.marker([p.lat, p.lng], { icon })
        .bindPopup(
          `<div class="popup"><div class="popup-day" style="color:${color}">${esc(dl)}${p.time ? '・' + esc(p.time) : ''}</div>
           <b>${esc(p.title || '未命名')}</b>
           ${p.note ? `<p>${esc(p.note)}</p>` : ''}
           ${locLine(p, 'popup-loc')}
           <button class="btn small" data-edit-item="${esc(p.id)}">編輯</button></div>`,
        )
        .addTo(mapLayer);
      bounds.push([p.lat, p.lng]);
    });
  }

  for (const l of state.lodgings) {
    if (l.lat == null) continue;
    const ci = Number(l.checkIn ?? 0);
    const co = Number(l.checkOut ?? ci + 1);
    // 只看某一天時，顯示前一晚和當晚的住宿
    const f2 = state.mapFilter;
    if (f2 !== 'all' && !((f2 >= ci && f2 < co) || (f2 - 1 >= ci && f2 - 1 < co))) continue;
    const icon = L.divIcon({ className: 'pin-wrap', html: '<div class="pin lodge"><span>🏠</span></div>', iconSize: [34, 40], iconAnchor: [17, 38], popupAnchor: [0, -34] });
    L.marker([l.lat, l.lng], { icon, zIndexOffset: 500 })
      .bindPopup(
        `<div class="popup"><div class="popup-day">住宿・${esc(nightLabel(t, ci))} 起 ${co - ci} 晚</div>
         <b>${esc(l.name || '住宿')}</b>
         ${l.note ? `<p>${esc(l.note)}</p>` : ''}
         ${locLine(l, 'popup-loc')}
         <button class="btn small" data-edit-lodge="${esc(l.id)}">編輯</button></div>`,
      )
      .addTo(mapLayer);
    bounds.push([l.lat, l.lng]);
  }

  if (fit && bounds.length && state.view === 'map') {
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    mapFittedOnce = true;
  }
}

/** 當晚住宿（有座標的第一筆） */
function stayPoint(night) {
  if (night < 0) return null;
  return lodgingsForNight(night).find((l) => l.lat != null && l.lng != null) || null;
}

/** 某一天的路線：前一晚住宿 → 景點依序 → 當晚住宿，每段中間畫箭頭 */
function drawRoute(d, pts, color) {
  const route = [];
  const from = stayPoint(d - 1);
  const to = stayPoint(d);
  if (from) route.push({ ll: [from.lat, from.lng], mode: '' });
  pts.forEach((p) => route.push({ ll: [p.lat, p.lng], mode: p.transport || '' }));
  if (to && pts.length) route.push({ ll: [to.lat, to.lng], mode: state.trip.toStay?.[d] || '' });
  // 去掉連續重複的點
  const path = route.filter((pt, i) => i === 0 || pt.ll[0] !== route[i - 1].ll[0] || pt.ll[1] !== route[i - 1].ll[1]);
  if (path.length < 2) return;
  L.polyline(path.map((p) => p.ll), { color, weight: 4, opacity: 0.75 }).addTo(mapLayer);
  for (let i = 0; i < path.length - 1; i++) {
    const p1 = path[i].ll;
    const p2 = path[i + 1].ll;
    const a = map.project(L.latLng(p1), 10);
    const b = map.project(L.latLng(p2), 10);
    const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    // 放在 45% 的位置，來回同一段路時兩個箭頭才不會疊在一起
    const t = 0.45;
    const mid = L.latLng(p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t);
    const tr = transportOf(path[i + 1].mode);
    const icon = L.divIcon({
      className: 'arrow-wrap',
      html: `<svg class="route-arrow" viewBox="0 0 20 20" style="transform:rotate(${deg}deg)"><path d="M4 3 L17 10 L4 17 L7 10 Z" fill="${color}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>${tr ? `<span class="leg-badge" style="--c:${color}" title="${tr[2]}">${tr[1]}</span>` : ''}`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });
    L.marker(mid, { icon, interactive: false, keyboard: false }).addTo(mapLayer);
  }
}

// ============================================================
// 地點搜尋欄（活動與住宿共用）
// ============================================================
function locationFieldHTML(prefix) {
  return `
    <div class="loc-field" id="${prefix}Loc">
      <label>地點</label>
      <div class="loc-search">
        <input class="loc-q" placeholder="輸入地名搜尋，或貼上 Google 地圖網址" />
        <button type="button" class="btn small loc-go">搜尋</button>
      </div>
      <ul class="loc-results"></ul>
      <div class="loc-current"></div>
    </div>`;
}

function makeLocationField(root) {
  let value = null; // {address, lat, lng, mapUrl}
  const q = root.querySelector('.loc-q');
  const results = root.querySelector('.loc-results');
  const current = root.querySelector('.loc-current');

  const show = () => {
    root.classList.remove('invalid');
    if (!value) {
      current.innerHTML = '<span class="muted">尚未設定地點（可以先儲存，之後再補）</span>';
      return;
    }
    const name = value.address || (value.lat != null ? `${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}` : 'Google 地圖連結');
    const url = googleMapsUrl(value);
    current.innerHTML = `
      <div class="loc-picked">
        <span class="loc-name">📍 ${esc(name)}</span>
        ${url ? `<a class="gmap" href="${esc(url)}" target="_blank" rel="noopener">在 Google 地圖開啟 ↗</a>` : ''}
        <button type="button" class="link loc-clear">清除</button>
      </div>
      ${value.lat == null ? '<div class="warn small-text">這個連結找不到座標，地圖上不會顯示標記。可以改貼瀏覽器網址列上的完整網址。</div>' : ''}`;
  };

  const showResults = (list, mapUrl) => {
    results.innerHTML = list
      .map((r, i) => `<li><button type="button" data-i="${i}">${esc(r.name)}</button></li>`)
      .join('');
    results.onclick = (e) => {
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      const r = list[Number(b.dataset.i)];
      value = { address: r.name, lat: r.lat, lng: r.lng, mapUrl: mapUrl || '' };
      results.innerHTML = '';
      q.value = '';
      show();
    };
  };

  /** 處理輸入框的文字。auto=true 時（按儲存）直接採用第一個結果 */
  const resolve = async (auto = false) => {
    const text = q.value.trim();
    if (!text) return;
    const link = parseMapLink(text);
    if (link) {
      if (link.lat != null) {
        value = { address: link.name, lat: link.lat, lng: link.lng, mapUrl: link.url };
      } else if (link.name) {
        // 網址裡只有地名：用地名找座標，找不到就只存連結
        let list = [];
        try {
          list = await geocode(link.name);
        } catch {}
        if (list[0]) value = { address: link.name, lat: list[0].lat, lng: list[0].lng, mapUrl: link.url };
        else value = { address: link.name, lat: null, lng: null, mapUrl: link.url };
      } else {
        value = { address: '', lat: null, lng: null, mapUrl: link.url };
      }
      q.value = '';
      results.innerHTML = '';
      show();
      return;
    }
    results.innerHTML = '<li class="muted">搜尋中…</li>';
    let list;
    try {
      list = await geocode(text);
    } catch {
      results.innerHTML = '<li class="muted">搜尋失敗，請稍後再試</li>';
      return;
    }
    if (!list.length) {
      results.innerHTML = '<li class="muted">找不到這個地點，試試更完整的地址，或直接貼 Google 地圖網址</li>';
      return;
    }
    if (auto || list.length === 1) {
      const r = list[0];
      value = { address: r.name.startsWith('座標') ? '' : r.name, lat: r.lat, lng: r.lng, mapUrl: '' };
      q.value = '';
      results.innerHTML = '';
      show();
    } else {
      showResults(list);
    }
  };

  root.querySelector('.loc-go').onclick = () => resolve(false);
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      resolve(false);
    }
  });
  // 貼上 Google 地圖網址時自動處理
  q.addEventListener('paste', () => setTimeout(() => isUrl(q.value) && resolve(false), 0));
  current.addEventListener('click', (e) => {
    if (e.target.closest('.loc-clear')) {
      value = null;
      show();
    }
  });

  return {
    set(v) {
      value =
        v && (v.lat != null || v.mapUrl)
          ? { address: isUrl(v.address) ? '' : v.address || '', lat: v.lat ?? null, lng: v.lng ?? null, mapUrl: v.mapUrl || '' }
          : null;
      q.value = '';
      results.innerHTML = '';
      show();
    },
    /** 儲存前呼叫：把輸入框裡還沒按搜尋的文字也處理掉，回傳地點或 null */
    async finalize() {
      if (q.value.trim()) await resolve(true);
      return value;
    },
  };
}

// ============================================================
// 活動對話框
// ============================================================
function itemDialogHTML() {
  return `
  <dialog id="itemDlg" class="dlg">
    <form method="dialog" class="dlg-form">
      <h2 class="dlg-title">活動</h2>
      <label>名稱<input name="title" required placeholder="例如：淺草寺" /></label>
      <div class="row">
        <label>哪一天<select name="day"></select></label>
        <label>時間（24 小時制）<input name="time" class="time24" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="例如 14:30" /></label>
      </div>
      <label>交通方式（怎麼到這裡）<select name="transport"></select></label>
      ${locationFieldHTML('item')}
      ${moneyFieldHTML('花費（門票、餐費…）')}
      <label>備註<textarea name="note" rows="3" placeholder="門票、交通方式、注意事項…"></textarea></label>
      <div class="dlg-actions">
        <button type="button" class="btn danger ghost" data-act="delete">刪除</button>
        <div class="spacer"></div>
        <button type="button" class="btn ghost" data-act="cancel">取消</button>
        <button type="submit" class="btn primary" value="save">儲存</button>
      </div>
    </form>
  </dialog>`;
}

let itemLoc;
let editingItem = null;

function bindItemDialog() {
  const dlg = app.querySelector('#itemDlg');
  itemLoc = makeLocationField(dlg.querySelector('#itemLoc'));
  const form = dlg.querySelector('form');
  dlg.querySelector('[data-act="cancel"]').onclick = () => dlg.close();
  dlg.querySelector('[data-act="delete"]').onclick = async () => {
    if (editingItem && confirm(`刪除「${editingItem.title || '這個活動'}」？`)) {
      await store.remove(tripId, 'items', editingItem.id);
      dlg.close();
      toast('已刪除');
    }
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    if (!String(fd.get('title')).trim()) return;
    const loc = await itemLoc.finalize();
    const day = Number(fd.get('day'));
    const data = {
      title: String(fd.get('title')).trim(),
      time: normTime(fd.get('time'), editingItem?.time || ''),
      transport: String(fd.get('transport') || ''),
      note: String(fd.get('note') || '').trim(),
      ...readMoneyField(form, members()),
      day,
      address: loc?.address || '',
      lat: loc?.lat ?? null,
      lng: loc?.lng ?? null,
      mapUrl: loc?.mapUrl || '',
    };
    if (!data.title) return;
    dlg.close();
    if (editingItem) {
      const n = tripDays(state.trip);
      if (normDay(editingItem, n) !== day) data.order = nextOrder(day);
      await store.update(tripId, 'items', editingItem.id, data);
    } else {
      await store.add(tripId, 'items', { ...data, order: nextOrder(day), createdAt: Date.now() });
    }
  });
}

function dayOptions(selected) {
  const t = state.trip;
  const n = tripDays(t);
  let html = '';
  for (let d = 0; d < n; d++) {
    const { title, sub } = dayLabel(t, d);
    html += `<option value="${d}" ${d === selected ? 'selected' : ''}>${title}${sub ? ' ' + sub : ''}</option>`;
  }
  html += `<option value="-1" ${selected === -1 ? 'selected' : ''}>待安排</option>`;
  return html;
}

function openItemDialog(item, defaultDay = 0) {
  if (!state.trip) return;
  editingItem = item || null;
  const dlg = app.querySelector('#itemDlg');
  const form = dlg.querySelector('form');
  form.reset();
  dlg.querySelector('.dlg-title').textContent = item ? '編輯活動' : '新增活動';
  dlg.querySelector('[data-act="delete"]').hidden = !item;
  const day = item ? normDay(item, tripDays(state.trip)) : defaultDay;
  form.day.innerHTML = dayOptions(day);
  form.title.value = item?.title || '';
  form.time.value = item?.time || '';
  form.transport.innerHTML = transportOptions(item?.transport || '', '未設定');
  form.note.value = item?.note || '';
  fillMoneyField(form, item, members());
  itemLoc.set(item);
  dlg.showModal();
  if (!item && !isMobile()) form.title.focus();
}

// ============================================================
// 住宿對話框
// ============================================================
function lodgeDialogHTML() {
  return `
  <dialog id="lodgeDlg" class="dlg">
    <form method="dialog" class="dlg-form">
      <h2 class="dlg-title">住宿</h2>
      <label>名稱<input name="name" required placeholder="例如：新宿華盛頓飯店" /></label>
      <div class="row">
        <label>入住<select name="checkIn"></select></label>
        <label>退房<select name="checkOut"></select></label>
      </div>
      ${locationFieldHTML('lodge')}
      ${moneyFieldHTML('住宿總價')}
      <label>備註<textarea name="note" rows="3" placeholder="訂房代號、入住時間、聯絡電話…"></textarea></label>
      <div class="dlg-actions">
        <button type="button" class="btn danger ghost" data-act="delete">刪除</button>
        <div class="spacer"></div>
        <button type="button" class="btn ghost" data-act="cancel">取消</button>
        <button type="submit" class="btn primary">儲存</button>
      </div>
    </form>
  </dialog>`;
}

let lodgeLoc;
let editingLodge = null;

function bindLodgeDialog() {
  const dlg = app.querySelector('#lodgeDlg');
  lodgeLoc = makeLocationField(dlg.querySelector('#lodgeLoc'));
  const form = dlg.querySelector('form');
  dlg.querySelector('[data-act="cancel"]').onclick = () => dlg.close();
  dlg.querySelector('[data-act="delete"]').onclick = async () => {
    if (editingLodge && confirm(`刪除住宿「${editingLodge.name || ''}」？`)) {
      await store.remove(tripId, 'lodgings', editingLodge.id);
      dlg.close();
      toast('已刪除');
    }
  };
  form.checkIn.addEventListener('change', () => {
    const ci = Number(form.checkIn.value);
    if (Number(form.checkOut.value) <= ci) form.checkOut.value = String(ci + 1);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    if (!String(fd.get('name')).trim()) return;
    const loc = await lodgeLoc.finalize();
    const checkIn = Number(fd.get('checkIn'));
    let checkOut = Number(fd.get('checkOut'));
    if (checkOut <= checkIn) checkOut = checkIn + 1;
    const data = {
      name: String(fd.get('name')).trim(),
      note: String(fd.get('note') || '').trim(),
      ...readMoneyField(form, members()),
      checkIn,
      checkOut,
      address: loc?.address || '',
      lat: loc?.lat ?? null,
      lng: loc?.lng ?? null,
      mapUrl: loc?.mapUrl || '',
    };
    if (!data.name) return;
    dlg.close();
    if (editingLodge) await store.update(tripId, 'lodgings', editingLodge.id, data);
    else await store.add(tripId, 'lodgings', { ...data, createdAt: Date.now() });
  });
}

function openLodgeDialog(lodge) {
  if (!state.trip) return;
  editingLodge = lodge || null;
  const t = state.trip;
  const n = tripDays(t);
  const dlg = app.querySelector('#lodgeDlg');
  const form = dlg.querySelector('form');
  form.reset();
  dlg.querySelector('.dlg-title').textContent = lodge ? '編輯住宿' : '新增住宿';
  dlg.querySelector('[data-act="delete"]').hidden = !lodge;

  // 預設接在最後一筆住宿之後
  const lastOut = state.lodgings.reduce((m, l) => Math.max(m, Number(l.checkOut ?? 0)), 0);
  const ci = lodge ? Number(lodge.checkIn ?? 0) : Math.min(lastOut, n - 1);
  const co = lodge ? Number(lodge.checkOut ?? ci + 1) : Math.max(ci + 1, n - 1);
  let inOpts = '';
  for (let d = 0; d < n; d++) inOpts += `<option value="${d}">${nightLabel(t, d)}</option>`;
  let outOpts = '';
  for (let d = 1; d <= n; d++) outOpts += `<option value="${d}">${nightLabel(t, d)}</option>`;
  form.checkIn.innerHTML = inOpts;
  form.checkOut.innerHTML = outOpts;
  form.checkIn.value = String(Math.min(ci, n - 1));
  form.checkOut.value = String(Math.min(Math.max(co, ci + 1), n));
  form.name.value = lodge?.name || '';
  form.note.value = lodge?.note || '';
  fillMoneyField(form, lodge, members());
  lodgeLoc.set(lodge);
  dlg.showModal();
  if (!lodge && !isMobile()) form.name.focus();
}

// ============================================================
// 花費與分帳
// ============================================================
const members = () => (Array.isArray(state.trip?.members) ? state.trip.members : []);

/** 列出所有花費（用來算總額和分帳） */
function allEntries() {
  const t = state.trip;
  const n = tripDays(t);
  const out = [];
  const push = (e, title, kind, day) => {
    if (e && e.cost > 0) out.push({ title, kind, day, cost: Number(e.cost), paidBy: e.paidBy || '', split: e.split || null });
  };
  for (const it of state.items) {
    const day = normDay(it, n);
    push(it, it.title || '景點', 'spot', day);
    const tr = transportOf(it.transport);
    push(it.leg, `${tr ? tr[1] + ' ' : ''}到 ${it.title || '景點'}`, 'transport', day);
  }
  for (const l of state.lodgings) push(l, `🏠 ${l.name || '住宿'}`, 'stay', null);
  const lc = t.legCosts || {};
  push(lc.start, '🏁 出發交通', 'transport', 0);
  push(lc.end, '🏁 回家交通', 'transport', n - 1);
  for (let d = 0; d < n; d++) push(lc[`stay-${d}`], `第 ${d + 1} 天回住宿`, 'transport', d);
  for (const x of state.expenses) push(x, x.title || '其他花費', 'other', Number.isInteger(x.day) && x.day < n ? x.day : -1);
  return out;
}

function costSummary() {
  const t = state.trip;
  const n = tripDays(t);
  const perDay = Array(n).fill(0);
  const byKind = { spot: 0, transport: 0, stay: 0, other: 0 };
  let total = 0;
  for (const e of allEntries()) {
    total += e.cost;
    byKind[e.kind] += e.cost;
    if (e.day >= 0 && e.day < n) perDay[e.day] += e.cost;
  }
  // 住宿依晚數平均分到每天
  for (const l of state.lodgings) {
    if (!(l.cost > 0)) continue;
    const ci = Number(l.checkIn ?? 0);
    const co = Math.max(ci + 1, Number(l.checkOut ?? ci + 1));
    const per = l.cost / (co - ci);
    for (let d = ci; d < co; d++) if (d < n) perDay[d] += per;
  }
  return { total, perDay, byKind };
}

function renderMoney() {
  const t = state.trip;
  const cur = t.currency || 'TWD';
  const m = members();
  const panel = app.querySelector('#moneyPanel');
  const curSel = panel.querySelector('#currency');
  if (document.activeElement !== curSel) {
    curSel.innerHTML = CURRENCIES.map(([k, sym, name]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${name} ${sym.trim()}</option>`).join('');
  }
  panel.querySelector('#memberList').innerHTML = m.length
    ? m.map((name) => `<span class="member">${esc(name)}<button type="button" data-remove="${esc(name)}" aria-label="移除">×</button></span>`).join('')
    : '<span class="muted hint">還沒有成員，加入一起去的人才能分帳。</span>';

  const { total, perDay, byKind } = costSummary();
  const f = (v) => esc(fmtMoney(v, cur));
  const n = tripDays(t);
  let days = '';
  for (let d = 0; d < n; d++) {
    const { title, sub } = dayLabel(t, d);
    days += `<div class="money-row"><span><i style="background:${dayColor(d)}"></i>${title}${sub ? ' ' + sub : ''}</span><b>${f(perDay[d])}</b></div>`;
  }
  panel.querySelector('#moneySummary').innerHTML = `
    <div class="money-total"><span>整趟總花費</span><strong>${f(total)}</strong>${m.length ? `<small>平均每人 ${f(total / m.length)}</small>` : ''}</div>
    <div class="money-kinds">
      <div><span>🎟️ 景點</span><b>${f(byKind.spot)}</b></div>
      <div><span>🚆 交通</span><b>${f(byKind.transport)}</b></div>
      <div><span>🏨 住宿</span><b>${f(byKind.stay)}</b></div>
      <div><span>🧾 其他</span><b>${f(byKind.other)}</b></div>
    </div>
    <details class="money-days"><summary>每天小計</summary>${days}</details>`;

  // 交通清單
  const groups = itemsByDay();
  let legRows = '';
  for (let d = 0; d < n; d++) {
    const legs = daySequence(d, groups.get(d), n).filter((x) => x.type === 'leg');
    legs.forEach((x) => {
      const tr = transportOf(x.mode);
      const ds = Object.entries(x.ds).map(([k, v]) => `data-${k === 'stayDay' ? 'stay-day' : k}="${esc(v)}"`).join(' ');
      legRows += `<div class="expense leg-row" ${ds} data-def="${esc(x.label)}"><div><div class="exp-title">${tr ? tr[1] + ' ' + tr[2] : '<span class="muted">未選交通方式</span>'}</div>
        <div class="muted exp-sub">第 ${d + 1} 天・${esc(legDetail(x.money) || x.label)}${x.money?.paidBy ? `・${esc(x.money.paidBy)} 付` : ''}</div></div>
        <b>${x.money?.cost > 0 ? f(x.money.cost) : '<span class="muted">＋ 填費用</span>'}</b></div>`;
    });
  }
  panel.querySelector('#legList').innerHTML = legRows || '<p class="muted hint">先在看板加入景點，交通段就會出現在這裡。</p>';

  const exps = [...state.expenses].sort((a, b) => (a.day ?? -1) - (b.day ?? -1) || (a.createdAt || 0) - (b.createdAt || 0));
  panel.querySelector('#expenseList').innerHTML = exps.length
    ? exps
        .map(
          (x) => `<div class="expense" data-exp="${esc(x.id)}"><div><div class="exp-title">${esc(x.title || '其他花費')}</div>
            <div class="muted exp-sub">${Number.isInteger(x.day) && x.day >= 0 ? `第 ${x.day + 1} 天・` : ''}${x.paidBy ? esc(x.paidBy) + ' 付' : '還沒填誰付'}</div></div>
            <b>${f(x.cost || 0)}</b></div>`,
        )
        .join('')
    : '';

  const { rows, transfers, unpaid } = settle(allEntries(), m);
  panel.querySelector('#settleBox').innerHTML = m.length
    ? `<div class="sub-title">分帳結果</div>
      <table class="settle-table"><thead><tr><th></th><th>先付</th><th>應分攤</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${f(r.paid)}</td><td>${f(r.share)}</td></tr>`).join('')}
      </tbody></table>
      <div class="transfers">${
        transfers.length
          ? transfers.map((x) => `<div class="transfer"><b>${esc(x.from)}</b> → <b>${esc(x.to)}</b><span>${f(x.amount)}</span></div>`).join('')
          : '<div class="muted hint">目前不用互相給錢。</div>'
      }</div>
      ${unpaid ? `<p class="warn hint">有 ${unpaid} 筆花費還沒填誰付，沒算進分帳。</p>` : ''}`
    : '';
}

function bindMoney() {
  const panel = app.querySelector('#moneyPanel');
  panel.querySelector('#currency').addEventListener('change', (e) => store.updateTrip(tripId, { currency: e.target.value }));
  panel.querySelector('#memberAdd').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = e.target.m.value.trim();
    if (!name) return;
    if (members().includes(name)) return toast('已經有這個人了');
    e.target.reset();
    store.updateTrip(tripId, { members: [...members(), name] });
  });
  panel.querySelector('#memberList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remove]');
    if (b && confirm(`把「${b.dataset.remove}」移出成員？已記錄的花費不會刪除。`)) {
      store.updateTrip(tripId, { members: members().filter((n) => n !== b.dataset.remove) });
    }
  });
  panel.querySelector('#addExpense').onclick = () => openExpenseDialog();
  panel.querySelector('#legList').addEventListener('click', (e) => {
    const row = e.target.closest('.leg-row');
    if (row) openLegDialog(row.dataset);
  });
  panel.querySelector('#expenseList').addEventListener('click', (e) => {
    const row = e.target.closest('[data-exp]');
    if (row) openExpenseDialog(state.expenses.find((x) => x.id === row.dataset.exp));
  });

  document.body.insertAdjacentHTML('beforeend', `
    <dialog id="expDlg" class="dlg"><form method="dialog" class="dlg-form">
      <h2 class="dlg-title">其他花費</h2>
      <label>項目<input name="title" required placeholder="例如：晚餐、網卡、保險" /></label>
      <label>哪一天<select name="day"></select></label>
      ${moneyFieldHTML('金額')}
      <div class="dlg-actions">
        <button type="button" class="btn danger ghost" data-act="delete">刪除</button>
        <div class="spacer"></div>
        <button type="button" class="btn ghost" data-act="cancel">取消</button>
        <button type="submit" class="btn primary">儲存</button>
      </div>
    </form></dialog>
    <dialog id="legDlg" class="dlg"><form method="dialog" class="dlg-form">
      <h2 class="dlg-title">交通</h2>
      <label>交通方式<select name="mode"></select></label>
      <div class="row">
        <label>從哪裡<input name="from" autocomplete="off" /></label>
        <label>到哪裡<input name="to" autocomplete="off" /></label>
      </div>
      <div class="row">
        <label>出發時間<input name="depart" class="time24" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="例如 08:10" /></label>
        <label>抵達時間<input name="arrive" class="time24" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="例如 09:30" /></label>
      </div>
      ${moneyFieldHTML('交通費')}
      <div class="dlg-actions">
        <div class="spacer"></div>
        <button type="button" class="btn ghost" data-act="cancel">取消</button>
        <button type="submit" class="btn primary">儲存</button>
      </div>
    </form></dialog>`);

  const exp = document.getElementById('expDlg');
  const ef = exp.querySelector('form');
  exp.querySelector('[data-act="cancel"]').onclick = () => exp.close();
  exp.querySelector('[data-act="delete"]').onclick = async () => {
    if (editingExp && confirm(`刪除「${editingExp.title || '這筆花費'}」？`)) {
      await store.remove(tripId, 'expenses', editingExp.id);
      exp.close();
    }
  };
  ef.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = ef.title.value.trim();
    if (!title) return;
    const data = { title, day: Number(ef.day.value), ...readMoneyField(ef, members()) };
    exp.close();
    if (editingExp) await store.update(tripId, 'expenses', editingExp.id, data);
    else await store.add(tripId, 'expenses', { ...data, createdAt: Date.now() });
  });

  const leg = document.getElementById('legDlg');
  const lf = leg.querySelector('form');
  leg.querySelector('[data-act="cancel"]').onclick = () => leg.close();
  lf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const money = {
      ...readMoneyField(lf, members()),
      from: lf.from.value.trim(),
      to: lf.to.value.trim(),
      depart: normTime(lf.depart.value, editingLeg.prev?.depart || ''),
      arrive: normTime(lf.arrive.value, editingLeg.prev?.arrive || ''),
    };
    const mode = lf.mode.value;
    const target = editingLeg;
    leg.close();
    if (target.item) {
      await store.update(tripId, 'items', target.item, { transport: mode, leg: money });
    } else {
      const key = target.trip === 'startTransport' ? 'start' : target.trip === 'endTransport' ? 'end' : `stay-${target.stayDay}`;
      const patch = { legCosts: { ...(state.trip.legCosts || {}), [key]: money } };
      if (target.trip) patch[target.trip] = mode;
      else patch.toStay = { ...(state.trip.toStay || {}), [target.stayDay]: mode };
      await store.updateTrip(tripId, patch);
    }
  });
}

let editingExp = null;
let editingLeg = null;

function openExpenseDialog(x) {
  editingExp = x || null;
  const dlg = document.getElementById('expDlg');
  const form = dlg.querySelector('form');
  form.reset();
  dlg.querySelector('.dlg-title').textContent = x ? '編輯花費' : '新增花費';
  dlg.querySelector('[data-act="delete"]').hidden = !x;
  form.title.value = x?.title || '';
  const t = state.trip;
  const n = tripDays(t);
  const sel = Number.isInteger(x?.day) ? x.day : -1;
  let opts = `<option value="-1">不分天</option>`;
  for (let d = 0; d < n; d++) {
    const { title, sub } = dayLabel(t, d);
    opts += `<option value="${d}" ${d === sel ? 'selected' : ''}>${title}${sub ? ' ' + sub : ''}</option>`;
  }
  form.day.innerHTML = opts;
  fillMoneyField(form, x, members());
  dlg.showModal();
}

function openLegDialog(ds) {
  const t = state.trip;
  editingLeg = { item: ds.item, trip: ds.trip, stayDay: ds.stayDay };
  let mode = '';
  let money = null;
  if (ds.item) {
    const it = state.items.find((i) => i.id === ds.item);
    mode = it?.transport || '';
    money = it?.leg;
  } else if (ds.trip) {
    mode = t[ds.trip] || '';
    money = t.legCosts?.[ds.trip === 'startTransport' ? 'start' : 'end'];
  } else {
    mode = t.toStay?.[ds.stayDay] || '';
    money = t.legCosts?.[`stay-${ds.stayDay}`];
  }
  const dlg = document.getElementById('legDlg');
  const form = dlg.querySelector('form');
  form.reset();
  form.mode.innerHTML = transportOptions(mode, '未設定');
  editingLeg.prev = money || null;
  const [defFrom = '', defTo = ''] = String(ds.def || '').split(' → ');
  form.from.value = money?.from ?? '';
  form.to.value = money?.to ?? '';
  // 沒填過就先帶入前後的地點，可以直接改
  if (!money?.from && defFrom && defFrom !== '出發') form.from.value = defFrom;
  if (!money?.to && defTo && defTo !== '回家') form.to.value = defTo;
  form.from.placeholder = defFrom || '例如 台北車站';
  form.to.placeholder = defTo || '例如 台南車站';
  form.depart.value = money?.depart || '';
  form.arrive.value = money?.arrive || '';
  fillMoneyField(form, money, members());
  dlg.showModal();
}
