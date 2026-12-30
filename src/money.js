// 算錢與分帳
import { esc } from './common.js';

export const CURRENCIES = [
  ['TWD', 'NT$', '新台幣'],
  ['JPY', '¥', '日圓'],
  ['KRW', '₩', '韓元'],
  ['USD', 'US$', '美元'],
  ['EUR', '€', '歐元'],
  ['HKD', 'HK$', '港幣'],
  ['CNY', 'RMB ', '人民幣'],
  ['THB', '฿', '泰銖'],
  ['GBP', '£', '英鎊'],
];

export function fmtMoney(v, currency = 'TWD') {
  const sym = (CURRENCIES.find((c) => c[0] === currency) || CURRENCIES[0])[1];
  const n = Number(v) || 0;
  const r = Math.round(n * 100) / 100;
  const str = Number.isInteger(r) ? r.toLocaleString('en-US') : r.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? '-' : ''}${sym}${str.replace('-', '')}`;
}

export const parseMoney = (v) => {
  const n = Number(String(v ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** 這筆錢分給誰：沒指定就是全部成員 */
export function splitOf(entry, members) {
  const list = Array.isArray(entry.split) && entry.split.length ? entry.split : members;
  return list.length ? list : entry.paidBy ? [entry.paidBy] : [];
}

/**
 * 結算：回傳每個人付了多少、該分攤多少，以及「誰要給誰多少」的最少轉帳清單
 */
export function settle(entries, members) {
  const people = new Map();
  const get = (name) => {
    if (!people.has(name)) people.set(name, { name, paid: 0, share: 0 });
    return people.get(name);
  };
  members.forEach(get);
  let unpaid = 0;
  for (const e of entries) {
    if (!(e.cost > 0)) continue;
    if (!e.paidBy) {
      unpaid++;
      continue;
    }
    const who = splitOf(e, members);
    get(e.paidBy).paid += e.cost;
    who.forEach((n) => (get(n).share += e.cost / who.length));
  }
  const rows = [...people.values()].map((p) => ({ ...p, balance: p.paid - p.share }));
  const creditors = rows.filter((r) => r.balance > 0.005).map((r) => ({ ...r })).sort((a, b) => b.balance - a.balance);
  const debtors = rows.filter((r) => r.balance < -0.005).map((r) => ({ ...r, balance: -r.balance })).sort((a, b) => b.balance - a.balance);
  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].balance, creditors[j].balance);
    transfers.push({ from: debtors[i].name, to: creditors[j].name, amount: amt });
    debtors[i].balance -= amt;
    creditors[j].balance -= amt;
    if (debtors[i].balance < 0.005) i++;
    if (creditors[j].balance < 0.005) j++;
  }
  return { rows, transfers, unpaid };
}

/** 對話框裡的「花費 / 誰付的 / 分給誰」欄位 */
export function moneyFieldHTML(label = '花費') {
  return `
    <div class="money-field">
      <div class="row">
        <label>${label}<input name="cost" inputmode="decimal" autocomplete="off" placeholder="0" /></label>
        <label>誰付的<select name="paidBy"></select></label>
      </div>
      <div class="split-box">
        <div class="split-head"><span>分給誰</span><button type="button" class="link split-all">全選</button></div>
        <div class="split-list"></div>
      </div>
    </div>`;
}

export function fillMoneyField(form, entry, members) {
  const box = form.querySelector('.money-field');
  form.cost.value = entry?.cost ? String(entry.cost) : '';
  const names = [...members];
  if (entry?.paidBy && !names.includes(entry.paidBy)) names.push(entry.paidBy);
  form.paidBy.innerHTML =
    `<option value="">未填</option>` +
    names.map((n) => `<option ${n === entry?.paidBy ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const split = Array.isArray(entry?.split) && entry.split.length ? entry.split : null;
  const list = box.querySelector('.split-list');
  list.innerHTML = members.length
    ? members
        .map(
          (n) =>
            `<label class="chip-check"><input type="checkbox" name="split" value="${esc(n)}" ${!split || split.includes(n) ? 'checked' : ''} />${esc(n)}</label>`,
        )
        .join('')
    : '<span class="muted hint">先在「💰 花費」加入一起去的人，就能分帳。</span>';
  box.querySelector('.split-all').onclick = () =>
    list.querySelectorAll('input').forEach((c) => (c.checked = true));
}

export function readMoneyField(form, members) {
  const checked = [...form.querySelectorAll('.split-list input:checked')].map((c) => c.value);
  return {
    cost: parseMoney(form.cost.value),
    paidBy: form.paidBy.value || '',
    // 全部勾選就存 null，之後加新成員也會自動算進去
    split: !members.length || checked.length === members.length ? null : checked,
  };
}
