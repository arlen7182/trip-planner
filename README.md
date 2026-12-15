# 旅遊規劃網站

和朋友一起即時編輯的旅遊行程規劃工具。

- **後台**（`index.html`）：輸入登入者 `arlen7182` 進入，可建立、重新命名、刪除行程，複製每個行程的分享網址。
- **行程頁**（`trip.html?id=…`）：拿到網址的人不用登入就能一起編輯，所有人的修改會即時同步。
  - 日期可設定出發／回程日，或先選「待定」只填天數。
  - 住宿：名稱、入住／退房日、地點、備註，會顯示在每天看板的頂端與地圖上。
  - **看板**：每天一欄、橫向排開，活動可以拖曳換順序或移到別天；還沒決定的放「待安排」。
  - **地圖**（OpenStreetMap）：每天不同顏色、依順序編號並用虛線連起來，可以只看某一天。
  - 自動偵測電腦或手機，手機版有底部分頁列、一天一頁的看板與全螢幕地圖。

## 技術

- Vite 打包的純前端網站，透過 GitHub Actions 自動部署到 GitHub Pages（推到 `main` 就會更新）。
- 資料存在 Firebase Firestore（設定在 `src/firebase-config.js`）。
- 地圖：Leaflet + OpenStreetMap；地點搜尋：Nominatim，也可以直接貼 Google 地圖網址或「緯度,經度」。
- 拖曳：SortableJS。

## 本機開發

```bash
npm install
npm run dev
```

把 `src/firebase-config.js` 改成 `null` 會進入本機示範模式（資料只存在瀏覽器）。

## Firestore 規則

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}
```
