// 微縮導覽的車站款式：車站卡片可以指定小火車站或現代火車站，沒選過時自動搭配（相連的車站兩款交錯，modelRegistry.js 的 stationPlaceholders）
// 選擇存在行程卡片的 stationStyle；同名的車站在整趟旅程共用同一款（去程、回程看到的才是同一座）
export const STATION_STYLES = {
  small: { label: '小火車站', placeholder: 'cat_transit' },
  modern: { label: '現代火車站', placeholder: 'cat_transit_modern' },
}
const nameOf = (item) => item?.name?.trim() ?? ''
export const isSameStation = (a, b) => a.kind !== 'stay' && b.kind !== 'stay' && Boolean(nameOf(a)) && nameOf(a) === nameOf(b)

// 這座車站指定的款式；沒有指定時回傳 undefined（自動）。後來才加入的同名車站沿用已經選好的款式
export function stationStyleOf(items, place) {
  const style = place.stationStyle ?? items.find((item) => item.stationStyle && isSameStation(item, place))?.stationStyle
  return STATION_STYLES[style] ? style : undefined
}
