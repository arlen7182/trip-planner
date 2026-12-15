import { isDemo } from './store.js';

// ---- 裝置偵測：手機與電腦用不同版面 ----
export function detectDevice() {
  const ua = navigator.userAgent || '';
  const mobileUA = /Android|iPhone|iPod|Mobile|Windows Phone|webOS|BlackBerry/i.test(ua);
  const tablet = /iPad/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  const narrow = window.innerWidth < 760;
  const mobile = narrow || (mobileUA && !tablet);
  document.body.classList.toggle('is-mobile', mobile);
  document.body.classList.toggle('is-desktop', !mobile);
  return mobile;
}

export function initDevice(onChange) {
  let last = detectDevice();
  window.addEventListener('resize', () => {
    const now = detectDevice();
    if (now !== last) {
      last = now;
      onChange?.(now);
    }
  });
  return last;
}

export const isMobile = () => document.body.classList.contains('is-mobile');

// ---- 日期 ----
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

export function parseDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function fmtDate(date, withYear = false) {
  const md = `${date.getMonth() + 1}/${date.getDate()}`;
  return `${withYear ? date.getFullYear() + '/' : ''}${md}（${WEEK[date.getDay()]}）`;
}

export function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

export function toISO(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** 行程總天數 */
export function tripDays(trip) {
  if (trip?.dateMode === 'fixed' && trip.startDate && trip.endDate) {
    return Math.max(1, daysBetween(trip.startDate, trip.endDate) + 1);
  }
  return Math.max(1, Number(trip?.numDays) || 1);
}

/** 第 i 天的標題與副標 */
export function dayLabel(trip, i) {
  const title = `第 ${i + 1} 天`;
  if (trip?.dateMode === 'fixed' && trip.startDate) {
    return { title, sub: fmtDate(addDays(parseDate(trip.startDate), i)) };
  }
  return { title, sub: '' };
}

/** 晚上 i（第 i 天入住）的文字 */
export function nightLabel(trip, i) {
  if (trip?.dateMode === 'fixed' && trip.startDate) {
    return fmtDate(addDays(parseDate(trip.startDate), i));
  }
  return `第 ${i + 1} 天`;
}

export function tripDateSummary(trip) {
  if (trip?.dateMode === 'fixed' && trip.startDate && trip.endDate) {
    const s = parseDate(trip.startDate);
    const e = parseDate(trip.endDate);
    return `${fmtDate(s, true)} – ${fmtDate(e)}・${tripDays(trip)} 天`;
  }
  return `日期待定・${tripDays(trip)} 天`;
}

// ---- 顏色：每天一個顏色 ----
export const DAY_COLORS = [
  '#e4572e', '#2e86ab', '#3bb273', '#f2a541', '#8e5bd6',
  '#d64391', '#17a2b8', '#7a8b1f', '#c0392b', '#34495e',
];
export const dayColor = (i) => (i < 0 ? '#8a8f98' : DAY_COLORS[i % DAY_COLORS.length]);

// ---- 地點搜尋（OpenStreetMap Nominatim） ----
export function parseCoords(text) {
  const m =
    text.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/) ||
    text.match(/@(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)/) ||
    text.match(/[?&](?:q|ll|query|destination)=(-?\d{1,3}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i) ||
    text.match(/^\s*(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export const isUrl = (t) => /^https?:\/\//i.test(String(t || '').trim());

/** 從 Google 地圖網址取出地點名稱與座標 */
export function parseMapLink(text) {
  const url = String(text || '').trim();
  if (!isUrl(url)) return null;
  let name = '';
  const m = url.match(/\/maps\/place\/([^/@?]+)/) || url.match(/[?&]q=([^&]+)/);
  if (m) {
    try {
      name = decodeURIComponent(m[1].replace(/\+/g, ' ')).trim();
    } catch {
      name = '';
    }
    if (parseCoords(name)) name = '';
  }
  return { url, name, ...(parseCoords(url) || {}) };
}

/** 給任何活動／住宿產生「在 Google 地圖開啟」的網址 */
export function googleMapsUrl(p) {
  if (!p) return '';
  if (p.mapUrl) return p.mapUrl;
  if (p.lat != null && p.lng != null) return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  if (p.address) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}`;
  return '';
}

export async function geocode(q) {
  const coords = parseCoords(q);
  if (coords) return [{ name: `座標 ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`, ...coords }];
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=zh-TW&q=${encodeURIComponent(q)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('搜尋失敗');
  const data = await res.json();
  return data.map((r) => ({ name: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }));
}

// ---- 小工具 ----
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

export function demoBanner() {
  if (!isDemo) return;
  const b = document.createElement('div');
  b.className = 'demo-banner';
  b.textContent = '本機示範模式：尚未設定 Firebase，資料只存在這台瀏覽器，朋友看不到。';
  document.body.prepend(b);
}

export function tripUrl(id) {
  return new URL(`trip.html?id=${encodeURIComponent(id)}`, location.href).href;
}
