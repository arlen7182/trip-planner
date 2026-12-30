// 資料存取層：有 Firebase 設定就用 Firestore（多人即時同步），
// 沒有就用 localStorage 的本機示範模式（同一台電腦的分頁之間會同步）。
import { firebaseConfig } from './firebase-config.js';

export const isDemo = !firebaseConfig;

function makeFirebaseStore() {
  let fsPromise;
  const fs = () =>
    (fsPromise ??= Promise.all([import('firebase/app'), import('firebase/firestore')]).then(
      ([appMod, f]) => {
        const app = appMod.initializeApp(firebaseConfig);
        return { f, db: f.getFirestore(app) };
      },
    ));

  const sub = (start) => {
    let unsub = null;
    let cancelled = false;
    fs().then((ctx) => {
      if (!cancelled) unsub = start(ctx);
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  };

  const toList = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  return {
    listTrips(cb) {
      return sub(({ f, db }) =>
        f.onSnapshot(f.query(f.collection(db, 'trips'), f.orderBy('createdAt', 'desc')), (s) =>
          cb(toList(s)),
        ),
      );
    },
    async createTrip(data) {
      const { f, db } = await fs();
      const ref = await f.addDoc(f.collection(db, 'trips'), { ...data, createdAt: Date.now() });
      return ref.id;
    },
    async updateTrip(id, patch) {
      const { f, db } = await fs();
      await f.updateDoc(f.doc(db, 'trips', id), patch);
    },
    async deleteTrip(id) {
      const { f, db } = await fs();
      const batch = f.writeBatch(db);
      for (const coll of ['items', 'lodgings', 'expenses']) {
        const snap = await f.getDocs(f.collection(db, 'trips', id, coll));
        snap.docs.forEach((d) => batch.delete(d.ref));
      }
      batch.delete(f.doc(db, 'trips', id));
      await batch.commit();
    },
    watchTrip(id, cb) {
      return sub(({ f, db }) =>
        f.onSnapshot(f.doc(db, 'trips', id), (d) => cb(d.exists() ? { id: d.id, ...d.data() } : null)),
      );
    },
    watchCollection(tripId, coll, cb) {
      return sub(({ f, db }) =>
        f.onSnapshot(f.collection(db, 'trips', tripId, coll), (s) => cb(toList(s))),
      );
    },
    async add(tripId, coll, data) {
      const { f, db } = await fs();
      const ref = await f.addDoc(f.collection(db, 'trips', tripId, coll), data);
      return ref.id;
    },
    async update(tripId, coll, id, patch) {
      const { f, db } = await fs();
      await f.updateDoc(f.doc(db, 'trips', tripId, coll, id), patch);
    },
    async remove(tripId, coll, id) {
      const { f, db } = await fs();
      await f.deleteDoc(f.doc(db, 'trips', tripId, coll, id));
    },
  };
}

function makeLocalStore() {
  const KEY = 'trip-planner-demo';
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"trips":{}}');
  const listeners = new Set();
  const save = (data) => {
    localStorage.setItem(KEY, JSON.stringify(data));
    listeners.forEach((fn) => fn());
  };
  window.addEventListener('storage', (e) => e.key === KEY && listeners.forEach((fn) => fn()));
  const watch = (compute, cb) => {
    const fn = () => cb(compute(load()));
    listeners.add(fn);
    queueMicrotask(fn);
    return () => listeners.delete(fn);
  };
  const newId = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  const meta = (t) => {
    const { items, lodgings, expenses, ...rest } = t;
    return rest;
  };

  return {
    listTrips(cb) {
      return watch(
        (d) => Object.values(d.trips).map(meta).sort((a, b) => b.createdAt - a.createdAt),
        cb,
      );
    },
    async createTrip(data) {
      const d = load();
      const id = newId();
      d.trips[id] = { ...data, id, createdAt: Date.now(), items: {}, lodgings: {}, expenses: {} };
      save(d);
      return id;
    },
    async updateTrip(id, patch) {
      const d = load();
      Object.assign(d.trips[id], patch);
      save(d);
    },
    async deleteTrip(id) {
      const d = load();
      delete d.trips[id];
      save(d);
    },
    watchTrip(id, cb) {
      return watch((d) => (d.trips[id] ? meta(d.trips[id]) : null), cb);
    },
    watchCollection(tripId, coll, cb) {
      return watch((d) => Object.values(d.trips[tripId]?.[coll] || {}), cb);
    },
    async add(tripId, coll, data) {
      const d = load();
      const id = newId();
      (d.trips[tripId][coll] ||= {})[id] = { ...data, id };
      save(d);
      return id;
    },
    async update(tripId, coll, id, patch) {
      const d = load();
      Object.assign(d.trips[tripId][coll][id], patch);
      save(d);
    },
    async remove(tripId, coll, id) {
      const d = load();
      delete d.trips[tripId][coll][id];
      save(d);
    },
  };
}

export const store = isDemo ? makeLocalStore() : makeFirebaseStore();
