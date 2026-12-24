// 微縮導覽的列車款式：車站卡片可以指定主線列車的款式，沒選過時為自動（小火車站與相連的鐵路跑區間列車，單獨一座現代火車站停高速列車）
// 選擇存在行程卡片的 trainStyle；同一天前後相連的車站是同一列車，會一起換（ItineraryPlanner 的 pickTrainStyle）
// 造型在 trains.js（區間、高速）與 branchTrains.js（蒸汽、柴油、電力），組裝在 mainTrains.js
export const TRAIN_STYLES = {
  local: { label: '區間' },
  express: { label: '高速' },
  steam: { label: '蒸汽' },
  diesel: { label: '柴油' },
  electric: { label: '電力' },
}
export const trainStyleOf = (place) => (TRAIN_STYLES[place?.trainStyle] ? place.trainStyle : undefined)

// 某座車站所在的一段相連車站（stations 為當天的微縮導覽站點，isStation 判斷是不是車站）：回傳這段每一站的 id
export function linkedStations(stations, id, isStation) {
  const at = stations.findIndex((station) => station.id === id)
  if (at < 0 || !isStation(stations[at])) return [id]
  let [from, to] = [at, at]
  while (from > 0 && isStation(stations[from - 1])) from -= 1
  while (to < stations.length - 1 && isStation(stations[to + 1])) to += 1
  return stations.slice(from, to + 1).map((station) => station.id)
}
