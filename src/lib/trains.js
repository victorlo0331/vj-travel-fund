// 主線列車的車廂：車站微縮場景（dioramas.js）與兩站之間行駛的列車（mainTrains.js）共用同一組造型，列車開走、到站時外觀才會一致
// 每節寬 0.15、車頂離軌面約 0.145，原點在軌面、車廂中心；T 只需要有 fine()。車廂以長 0.5 設計，畫的時候沿車長乘上 STRETCH
// 使用者指定列車要和月台一樣長：每列四節，主線列車全長約 2.25（小火車站月台 2.29），高速列車約 2.42（現代火車站月台 2.5）
import { BoxGeometry } from 'three'
import { ball, cyl, loft, rbox } from './modelParts.js'

const STRETCH = 1.085 // 區間列車每節拉長的倍率
const EXPRESS_STRETCH = 1.12
export const CARS = [-1.5, -0.5, 0.5, 1.5] // 四節車離列車中心幾個車距
export const CAR_GAP = 0.52 * STRETCH // 相鄰兩節中心的距離
export const EXPRESS_GAP = 0.52 * EXPRESS_STRETCH
// 第幾節是車頭：最後一節朝 +x、第一節朝 −x，中間為 0
export const noseOf = (slot) => (Math.abs(slot) > 1 ? Math.sign(slot) : 0)
// 沿車長（x）拉長零件與位置；先轉好方向再拉長，車頭朝哪一邊都一樣
const stretched = (T, k) => ({
  fine: (geometry, token, [x, y, z], [rx, ry, rz] = [0, 0, 0]) =>
    T.fine(geometry.rotateX(rx).rotateY(ry).rotateZ(rz).scale(k, 1, 1), token, [x * k, y, z]),
})
const box = (w, h, d) => new BoxGeometry(w, h, d)
const HALF_W = 0.075

// 轉向架：前後各兩對車輪與側架，中間是車底設備箱
function bogies(T) {
  for (const x of [-0.16, 0.16]) {
    for (const dx of [-0.032, 0.032]) for (const s of [-1, 1]) T.fine(cyl(0.016, 0.016, 0.012, 12).rotateX(Math.PI / 2), 'stationDark', [x + dx, 0.018, s * 0.045])
    T.fine(box(0.1, 0.012, 0.11), 'tile', [x, 0.024, 0])
  }
  T.fine(box(0.15, 0.018, 0.1), 'tile', [0, 0.027, 0])
}

// 區間列車：奶油色車身、玫瑰色車裙與車門、灰色車頂與冷氣機；nose 為 1／−1 時那一端是駕駛室，0 為中間車廂
export function localCar(T, nose = 0) {
  const add = stretched(T, STRETCH).fine
  bogies({ fine: (geometry, token, position) => add(geometry, token, position) })
  const [a, d] = [nose < 0 ? -0.243 : -0.25, nose > 0 ? 0.243 : 0.25]
  add(loft([[a, HALF_W, 0.03, 0.134], [d, HALF_W, 0.03, 0.134]], 9), 'pearl', [0, 0, 0])
  add(loft([[a - 0.001, HALF_W + 0.0012, 0.028, 0.063], [d + 0.001, HALF_W + 0.0012, 0.028, 0.063]], 9), 'trainRose', [0, 0, 0])
  add(loft([[a - 0.002, HALF_W - 0.002, 0.118, 0.143], [d + 0.002, HALF_W - 0.002, 0.118, 0.143]], 3.2), 'trainRoof', [0, 0, 0])
  for (const cx of [-0.11, 0.11]) {
    add(rbox(0.1, 0.011, 0.07, 0.004), 'silver', [cx, 0.146, 0])
    for (const dx of [-0.024, 0.024]) add(cyl(0.017, 0.017, 0.002, 12), 'stationSteel', [cx + dx, 0.152, 0])
  }
  // 車窗與車門
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i += 1) {
      const wx = -0.2 + i * 0.05
      if (i === 2 || i === 6) {
        add(box(0.036, 0.078, 0.004), 'trainRoseDeep', [wx, 0.074, s * HALF_W])
        for (const dx of [-0.009, 0.009]) add(box(0.012, 0.034, 0.0055), 'trainGlass', [wx + dx, 0.09, s * HALF_W])
      } else add(rbox(0.037, 0.034, 0.004, 0.0016), 'trainGlass', [wx, 0.09, s * HALF_W])
    }
    add(box(d - a, 0.003, 0.003), 'trainRoseDeep', [(a + d) / 2, 0.069, s * HALF_W])
  }
  for (const end of [-1, 1]) {
    if (end === nose) {
      // 駕駛室正面：三片擋風玻璃、玫瑰色面板、頭燈與排障器
      add(rbox(0.012, 0.102, 0.14, 0.005), 'pearl', [end * 0.247, 0.082, 0])
      for (const z of [-0.045, 0, 0.045]) add(rbox(0.004, 0.038, 0.038, 0.0015), 'trainGlass', [end * 0.2535, 0.1, z])
      add(box(0.004, 0.03, 0.136), 'trainRose', [end * 0.2535, 0.054, 0])
      for (const z of [-0.05, 0.05]) add(ball(0.0075, 8, 6), 'lamp', [end * 0.2555, 0.06, z])
      add(box(0.014, 0.014, 0.11), 'stationDark', [end * 0.244, 0.03, 0])
    } else add(box(0.03, 0.076, 0.07), 'tile', [end * 0.25, 0.082, 0])
  }
}

// 高速列車：流線長車鼻、珍珠白車身、玫瑰色車頂與腰線；end 為 1／−1 時那一端是車頭
export function expressCar(T, end = 0, stretch = EXPRESS_STRETCH) {
  const S = stretched(T, stretch)
  const flip = end < 0 ? Math.PI : 0
  const c = end < 0 ? -1 : 1
  const add = (geometry, token, [a, b, d]) => S.fine(geometry, token, [a * c, b, d * c], [0, flip, 0])
  bogies({ fine: (geometry, token, [a, b, d]) => add(geometry, token, [a - (end ? 0.02 : 0), b, d]) })
  if (!end) {
    add(loft([[-0.25, HALF_W, 0.022, 0.143], [0.25, HALF_W, 0.022, 0.143]], 3.6), 'pearl', [0, 0, 0])
    add(loft([[-0.25, 0.058, 0.13, 0.1455], [0.25, 0.058, 0.13, 0.1455]], 2.6), 'trainRose', [0, 0, 0])
    add(box(0.5, 0.009, 0.1525), 'trainRose', [0, 0.056, 0])
    for (const s of [-1, 1]) add(box(0.032, 0.07, 0.07), 'tile', [s * 0.258, 0.08, 0])
  } else {
    const shell = [[-0.25, 0.075, 0.022, 0.143], [-0.03, 0.075, 0.022, 0.143], [0.04, 0.0745, 0.022, 0.139], [0.1, 0.072, 0.022, 0.127], [0.155, 0.066, 0.022, 0.108], [0.205, 0.056, 0.022, 0.087], [0.25, 0.042, 0.023, 0.067], [0.283, 0.026, 0.025, 0.052], [0.3, 0.01, 0.029, 0.041]]
    add(loft(shell, 3.4), 'pearl', [0, 0, 0])
    add(loft([[-0.25, 0.058, 0.13, 0.1455], [0.0, 0.058, 0.13, 0.1455], [0.05, 0.05, 0.126, 0.1395]], 2.6), 'trainRose', [0, 0, 0])
    add(loft(shell.slice(0, 8).map(([a, w]) => [a, w + 0.0016, 0.047, 0.058]), 8), 'trainRose', [0, 0, 0])
    add(loft(shell.slice(4).map(([a, w, low]) => [a, w + 0.001, low - 0.001, 0.036]), 4), 'trainRoof', [0, 0, 0])
    // 擋風玻璃貼著車鼻的斜面
    add(loft([[0.062, 0.036, 0.12, 0.1375], [0.1, 0.047, 0.108, 0.1295], [0.15, 0.045, 0.09, 0.1125], [0.182, 0.026, 0.084, 0.099]], 2.6), 'autoGlass', [0, 0, 0])
    for (const s of [-1, 1]) add(ball(0.0065, 8, 6), 'lamp', [0.252, 0.056, s * 0.034])
  }
  // 黑色窗帶分成一格格車窗，靠端部是車門
  const windows = end ? 6 : 10
  for (let i = 0; i < windows; i += 1) add(rbox(0.031, 0.028, 0.1535, 0.002), 'trainGlass', [(end ? -0.158 : -0.171) + i * 0.038, 0.09, 0])
  for (const dx of end ? [-0.218] : [-0.218, 0.218]) {
    add(box(0.028, 0.078, 0.1525), 'trainRoof', [dx, 0.078, 0])
    add(box(0.013, 0.026, 0.1535), 'trainGlass', [dx, 0.092, 0])
  }
}
