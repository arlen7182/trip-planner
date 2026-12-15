import './style.css';
import { store } from './store.js';
import { initDevice, esc, toast, copyText, demoBanner, tripUrl, tripDateSummary } from './common.js';

const ADMIN_NAME = 'arlen7182';
const LOGIN_KEY = 'trip-planner-admin';
const app = document.getElementById('app');

initDevice();
demoBanner();

let unsub = null;

function render() {
  unsub?.();
  unsub = null;
  if (localStorage.getItem(LOGIN_KEY) !== ADMIN_NAME) renderLogin();
  else renderDashboard();
}

function renderLogin() {
  app.innerHTML = `
    <div class="login-wrap">
      <form class="login-card" id="login">
        <div class="login-logo">🧳</div>
        <h1>旅遊規劃後台</h1>
        <label>登入者
          <input name="user" autocomplete="username" placeholder="輸入登入者名稱" autofocus />
        </label>
        <button class="btn primary" type="submit">登入</button>
        <p class="error" hidden>登入者名稱不正確</p>
      </form>
    </div>`;
  app.querySelector('#login').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = e.target.user.value.trim();
    if (v === ADMIN_NAME) {
      localStorage.setItem(LOGIN_KEY, v);
      render();
    } else {
      app.querySelector('.error').hidden = false;
    }
  });
}

function renderDashboard() {
  app.innerHTML = `
    <header class="topbar">
      <div class="brand">🧳 我的行程</div>
      <div class="spacer"></div>
      <span class="muted who">${esc(ADMIN_NAME)}</span>
      <button class="btn ghost" id="logout">登出</button>
    </header>
    <main class="admin-main">
      <form class="new-trip card" id="newTrip">
        <input name="name" placeholder="新行程名稱，例如：東京五日遊" required />
        <button class="btn primary" type="submit">＋ 建立行程</button>
      </form>
      <div id="list" class="trip-list"><p class="muted">載入中…</p></div>
    </main>`;

  app.querySelector('#logout').onclick = () => {
    localStorage.removeItem(LOGIN_KEY);
    render();
  };

  app.querySelector('#newTrip').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = e.target.name.value.trim();
    if (!name) return;
    e.target.reset();
    const id = await store.createTrip({ name, dateMode: 'tbd', numDays: 3, startDate: '', endDate: '' });
    toast('行程已建立');
    location.href = tripUrl(id);
  });

  const list = app.querySelector('#list');
  unsub = store.listTrips((trips) => {
    if (!trips.length) {
      list.innerHTML = '<p class="muted empty">還沒有行程，從上面建立第一個吧！</p>';
      return;
    }
    list.innerHTML = trips
      .map(
        (t) => `
        <article class="card trip-card" data-id="${esc(t.id)}">
          <a class="trip-card-main" href="${esc(tripUrl(t.id))}">
            <h2>${esc(t.name || '未命名行程')}</h2>
            <p class="muted">${esc(tripDateSummary(t))}</p>
          </a>
          <div class="trip-card-actions">
            <button class="btn small" data-act="copy">複製分享網址</button>
            <button class="btn small ghost" data-act="rename">重新命名</button>
            <button class="btn small danger" data-act="delete">刪除</button>
          </div>
        </article>`,
      )
      .join('');
  });

  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const card = btn.closest('.trip-card');
    const id = card.dataset.id;
    const name = card.querySelector('h2').textContent;
    if (btn.dataset.act === 'copy') {
      await copyText(tripUrl(id));
      toast('已複製網址，貼給朋友就能一起編輯');
    } else if (btn.dataset.act === 'rename') {
      const n = prompt('新的行程名稱', name);
      if (n && n.trim()) await store.updateTrip(id, { name: n.trim() });
    } else if (btn.dataset.act === 'delete') {
      if (confirm(`確定要刪除「${name}」嗎？裡面的活動和住宿都會一起刪除，無法復原。`)) {
        await store.deleteTrip(id);
        toast('已刪除');
      }
    }
  });
}

render();
