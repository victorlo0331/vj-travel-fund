import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
} from "firebase/firestore";
import { db } from "../firebase.js";
import { MAX_STOPS } from "../lib/itinerary.js";

// tripItineraries/{goalId} = { items: [{ id, kind, name, note?, city?, lat?, lng? }], mode?, engine? }
// 修改時用 transaction 讀取最新內容再寫入，兩人同時編輯也不會互相覆蓋。
const itinerariesRef = collection(db, "tripItineraries");

export function subscribeItinerary(goalId, onData, onError) {
  return onSnapshot(
    doc(itinerariesRef, goalId),
    (snapshot) => {
      const data = snapshot.data() ?? {};
      onData({
        items: data.items ?? [],
        mode: data.mode ?? null,
        engine: data.engine ?? null,
      });
    },
    onError,
  );
}

// 只存有填的欄位
const cleanStop = ({ id, kind, name, note, city, lat, lng }) => ({
  id,
  kind,
  name,
  ...(note && { note }),
  ...(city && { city }),
  ...(Number.isFinite(lat) && Number.isFinite(lng) && { lat, lng }),
});

function change(goalId, update) {
  const ref = doc(itinerariesRef, goalId);
  return runTransaction(db, async (transaction) => {
    const saved = (await transaction.get(ref)).data() ?? {};
    const next = {
      items: saved.items ?? [],
      ...(saved.mode && { mode: saved.mode }),
      ...(saved.engine && { engine: saved.engine }),
      ...update(saved),
    };
    if (!next.mode) delete next.mode;
    if (!next.engine) delete next.engine;
    next.items = next.items.map(cleanStop);
    transaction.set(ref, next);
  });
}

// 一次加入多站，依輸入順序排在最後；超過上限的部分不加入，回傳實際加入的數量
export async function addStops(goalId, stops) {
  let added = 0;
  await change(goalId, (saved) => {
    const items = saved.items ?? [];
    const room = MAX_STOPS - items.length;
    if (room <= 0)
      throw Object.assign(new Error("行程已滿"), {
        userMessage: `行程最多 ${MAX_STOPS} 站，先刪掉一些再新增吧。`,
      });
    added = Math.min(room, stops.length);
    return { items: [...items, ...stops.slice(0, room)] };
  });
  return added;
}

// 修改類別、名稱、備註或城市；名稱或城市改了就清掉舊的經緯度，重新定位
export const updateStop = (goalId, stopId, changes) =>
  change(goalId, (saved) => ({
    items: (saved.items ?? []).map((item) => {
      if (item.id !== stopId) return item;
      const next = { ...item, ...changes };
      if (next.name !== item.name || (next.city ?? "") !== (item.city ?? "")) {
        delete next.lat;
        delete next.lng;
      }
      return next;
    }),
  }));

export const removeStop = (goalId, stopId) =>
  change(goalId, (saved) => ({
    items: (saved.items ?? []).filter(({ id }) => id !== stopId),
  }));

// 依新的 id 順序排列，對方剛新增的排在最後
export const reorderStops = (goalId, ids) =>
  change(goalId, (saved) => {
    const position = ({ id }) =>
      ids.includes(id) ? ids.indexOf(id) : ids.length;
    return {
      items: [...(saved.items ?? [])].sort((a, b) => position(a) - position(b)),
    };
  });

// 定位完成後記下經緯度；名稱已被改掉或站點已刪除時不寫入
export const saveStopPoint = (goalId, stop, point) =>
  change(goalId, (saved) => ({
    items: (saved.items ?? []).map((item) =>
      item.id === stop.id && item.name === stop.name
        ? { ...item, ...point }
        : item,
    ),
  }));

export const setTravelMode = (goalId, mode) => change(goalId, () => ({ mode }));

// engine 為 null 時恢復依國家自動判斷
export const setMapEngine = (goalId, engine) =>
  change(goalId, () => ({ engine }));
