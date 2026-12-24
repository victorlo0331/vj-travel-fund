// 車站微縮場景的鐵路接口：第一股道與第二股道的位置、鐵軌盡頭、軌面高度與列車停靠的位置
// 車站場景（dioramas.js）照這些數字鋪鐵軌，railway.js 照這些數字把兩座車站接起來，兩邊一定對得上
import { PLINTH_TOP } from './modelParts.js'

// z：第一股道；gap：兩股道間距；end：鐵軌從 −end 到 end；y：軌面離底座頂面的高度；stop：列車中心停在哪裡（月台正中間，整列和月台差不多長）
export const STATION_PORTS = {
  small: { z: -0.16, gap: 0.34, end: 1.15, y: 0.016, stop: 0 },
  modern: { z: -0.8, gap: 0.6, end: 1.25, y: 0.186, stop: 0 },
}
const PORT_OF = { cat_transit: STATION_PORTS.small, cat_transit_modern: STATION_PORTS.modern }
// 依模型 key 取得接口；height 為軌面離底板的高度
export const portOf = (key) => {
  const port = PORT_OF[key] ?? STATION_PORTS.small
  return { ...port, height: PLINTH_TOP + port.y }
}
