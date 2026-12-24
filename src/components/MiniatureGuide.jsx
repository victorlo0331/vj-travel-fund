// 粉色微縮 3D 導覽框：當天站點排在粉色玩具底板上，點行程卡片時鏡頭依序一站一站跳過去，停下後可左右拖曳旋轉
// 只在需要時繪製（跳躍、拖曳、慣性期間），靜止時不耗電；捲出畫面時暫停，卸載時釋放所有 WebGL 資源
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box3,
  CanvasTexture,
  CatmullRomCurve3,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Shape,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { boardBounds, easeOut, layoutStations, railPairs, railRoute, stationsKey, transitionMs } from '../lib/miniature.js'
import { pendingModels, resolveModel, stationPlaceholders } from '../lib/modelRegistry.js'
import { openStage } from '../lib/stage.js'
import { buildPlaceholder, createKit, footprintOf, hasOwnBase, prepareModel, puck } from '../lib/placeholders.js'
import { RIPPLE_TIME, rbox } from '../lib/modelParts.js'
import { loadModel } from '../lib/modelLoader.js'
import { isPageMoving, onPageMotion } from '../lib/pageMotion.js'
import { loopMotion, startPlane } from '../lib/motions.js'
import { buildScenery, sceneryLayout, seedOf } from '../lib/scenery.js'
import { RAIL_GAP, RAIL_SHIFT, RIDE_MS, buildRailway, railPlans } from '../lib/railway.js'
import { portOf } from '../lib/stationPorts.js'
import { buildBranchTrains } from '../lib/branchTrains.js'
import { buildMainTrain, buildStationTrain } from '../lib/mainTrains.js'
import { trainStyleOf } from '../lib/trainStyles.js'
import { applyGlow, daylightAt, fireworksAt, skyIcon, stationClocks } from '../lib/daylight.js'
import ZoomControls from './ZoomControls.jsx'
import './miniature.css'


const AZIMUTH = 0 // 預設水平角度（弧度）：0 為正對場景正面（使用者指定）
const ELEVATION = 0.6 // 預設俯角
const DRAG_PX = 5 // 拖曳超過 5px 才算旋轉
const PRELOAD = 8 // 其他天的模型最多先準備幾種（手機記憶體有限）
const AMBIENT_FRAME_MS = 33 // 只有一直動的小動畫時約 30fps
const RETURN_AFTER_MS = 2000 // 放開後停多久慢慢轉回正面
const FOCUS_HEIGHT = 0.9
// 鏡頭一律以車站（底座 2.3）為準（使用者指定）：每個場景底座前緣到鏡頭的距離與高度都和車站相同
const REF_SIZE = 2.3
// 縮放：鏡頭距離為預設的 0.55～1.6 倍（數字越小越近），按鈕每次 1.8 倍
const MIN_ZOOM = 0.55
const MAX_ZOOM = 1.6
const ZOOM_STEP = 1.8
const clampZoom = (value) => Math.min(Math.max(value, MIN_ZOOM), MAX_ZOOM)

// ---------- .glb 讀取：同一個網址在這次開啟網頁期間只讀一次，失敗就記住不再嘗試 ----------
const glbCache = new Map()
const glbFailed = new Set()
let loaderPromise = null
const getLoader = () =>
  (loaderPromise ??= Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')]).then(
    ([{ GLTFLoader }, { MeshoptDecoder }]) => {
      const loader = new GLTFLoader()
      loader.setMeshoptDecoder(MeshoptDecoder)
      return loader
    },
  ))

function loadGlb(url) {
  if (glbFailed.has(url)) return Promise.reject(new Error('failed before'))
  if (!glbCache.has(url))
    glbCache.set(
      url,
      getLoader()
        .then((loader) => loader.loadAsync(url))
        .then((gltf) => gltf.scene)
        .catch((cause) => {
          glbFailed.add(url)
          glbCache.delete(url)
          console.warn('[微縮導覽] 模型讀取失敗，保留占位模型：', url, cause)
          throw cause
        }),
    )
  return glbCache.get(url)
}

// 讀進來的模型大小不一：自動縮放到占地 2.2、高 3.4 以內，置中並放在底板上，再套用設定表的微調（tune）
function fitModel(model, entry) {
  model.position.set(0, 0, 0)
  model.rotation.set(0, entry.rotateY ?? 0, 0)
  model.scale.setScalar(1)
  const box = new Box3().setFromObject(model)
  const size = box.getSize(new Vector3())
  const scale = Math.min(2.2 / Math.max(size.x, size.z, 1e-3), 3.4 / Math.max(size.y, 1e-3)) * (entry.scale ?? 1)
  model.scale.setScalar(scale)
  box.setFromObject(model)
  const center = box.getCenter(new Vector3())
  model.position.set(-center.x, -box.min.y + (entry.lift ?? 0), -center.z)
}

function roundedRect(x, y, width, height, radius) {
  const shape = new Shape()
  shape.moveTo(x + radius, y)
  shape.lineTo(x + width - radius, y)
  shape.quadraticCurveTo(x + width, y, x + width, y + radius)
  shape.lineTo(x + width, y + height - radius)
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  shape.lineTo(x + radius, y + height)
  shape.quadraticCurveTo(x, y + height, x, y + height - radius)
  shape.lineTo(x, y + radius)
  shape.quadraticCurveTo(x, y, x + radius, y)
  return shape
}

// 柔邊圓形接觸陰影：補在主光陰影底下，讓模型「坐」在底座上
function shadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(170, 70, 110, 0.16)')
  gradient.addColorStop(0.6, 'rgba(170, 70, 110, 0.06)')
  gradient.addColorStop(1, 'rgba(150, 60, 90, 0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

// 舞台：renderer、畫布與環境貼圖（stage.js），每次掛載只建立一次，換天數時沿用（只重建場景）；WebGL 無法使用時回傳 null
function createStage(host, onFail) {
  const base = openStage(host, onFail)
  if (!base) return null
  // 共用材質與烘焙好的模型：換天數時直接沿用，不必重新合併幾何、編譯材質（換天才不會頓一下）
  const kit = createKit()
  const shown = new Set() // 已經畫過的模型：顯示卡裡都準備好了，換天時可以直接擺上去
  return {
    ...base,
    kit,
    shown,
    dispose() {
      kit.dispose()
      base.dispose()
    },
  }
}

// 建立一天的場景（沿用舞台）；回傳 { goTo, zoomIn, zoomOut, resetView, dispose }
function createMiniature(stage, host, stations, { start, clocks, reduced, onLabel, onArrive, onPlaced, onTap, onDrag }) {
  const { renderer, canvas, environment } = stage
  const scene = new Scene()
  const camera = new PerspectiveCamera(32, 1, 0.1, 200)
  scene.environment = environment
  scene.environmentIntensity = 0.45
  // 半球光（粉白天空、玫瑰地面反光）＋暖白主光（投影）＋粉紫邊緣光（從鏡頭對面打亮輪廓）
  const hemi = new HemisphereLight('#FFF6FA', '#F4C2D2', 0.6)
  scene.add(hemi)
  const key = new DirectionalLight('#FFF1E2', 2.3)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 0.5, far: 34 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.025
  key.shadow.radius = 4 // 柔化陰影邊緣
  const rim = new DirectionalLight('#DDB6FF', 1.25)
  const keyTarget = new Object3D()
  const rimTarget = new Object3D()
  key.target = keyTarget
  rim.target = rimTarget
  scene.add(key, rim, keyTarget, rimTarget)

  // 這一天自己的幾何（底板、小路、風景的擺放…）由 own 收集，換天時釋放；材質與模型來自舞台的共用 kit
  const shared = stage.kit
  const local = []
  const kit = { ...shared, own: (resource) => (local.push(resource), resource) }
  // 相鄰兩座車站之間有鐵路：兩站多拉開約一個微縮場景的距離，像真的坐了一段城際列車
  const entries = stations.map(resolveModel)
  const pairs = railPairs(entries.map(({ key }) => key))
  // 同兩站來回（例如 Day 2 上海站→蘇州站、Day 3 蘇州站→上海站）：鐵路依站名產生，回程整段左右鏡像、車站造型跟著站名走，看起來是同一條鐵路
  const routes = pairs.map((index) => railRoute(stations[index].name, stations[index + 1].name))
  const flipped = new Set(pairs.filter((_, n) => routes[n].flip))
  const shifts = {}
  // 往後方挪的一律是同一座車站：去程挪抵達站，回程挪出發站
  pairs.forEach((index) => {
    const at = flipped.has(index) ? index : index + 1
    shifts[at] = (shifts[at] ?? 0) + RAIL_SHIFT
  })
  // 相連的車站依選定的款式，沒選過時小火車站與現代火車站交錯（modelRegistry.js 的 stationPlaceholders）
  const placeholders = stationPlaceholders(stations)
  // 兩款車站第一股道在底座上的位置不同：整座車站前後挪一點，讓第一股道對齊
  for (const index of new Set(pairs.flatMap((at) => [at, at + 1]))) shifts[index] = (shifts[index] ?? 0) - portOf(placeholders[index]).z
  // 每站畫面上的底座邊長：場景依武康大樓的比例放大後底座跟著變大，站距、底板、光圈與風景留白都依此調整
  const sizes = placeholders.map(footprintOf)
  const points = layoutStations(stations.length, Object.fromEntries(pairs.map((index) => [index, RAIL_GAP])), shifts, sizes)
  // 鐵路的彎道、分岔與地面支線的位置依兩站的站名產生（同兩站每次都一樣）
  const plans = railPlans(points, pairs, routes, placeholders)

  // 底板：奶油色頂面、粉色厚邊的圓角厚板
  const bounds = boardBounds(points)
  const width = bounds.maxX - bounds.minX
  const depth = bounds.maxZ - bounds.minZ
  const boardGeometry = kit.own(
    new ExtrudeGeometry(roundedRect(bounds.minX, -bounds.maxZ, width, depth, 1.2), {
      depth: 0.3,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.12,
      bevelSegments: 3,
      curveSegments: 8,
    }),
  )
  boardGeometry.rotateX(-Math.PI / 2)
  boardGeometry.translate(0, -0.42, 0)
  const board = new Mesh(boardGeometry, [kit.material('boardTop'), kit.material('boardSide')])
  board.receiveShadow = true
  scene.add(board)

  // 站與站之間的小路（有鐵路相連的兩站之間由鐵路代替，小路在那裡斷開）
  const roads = [[]]
  points.forEach((point, index) => {
    roads[roads.length - 1].push(point)
    if (pairs.includes(index)) roads.push([])
  })
  for (const road of roads) {
    if (road.length < 2) continue
    const curve = new CatmullRomCurve3(road.map(({ x, z }) => new Vector3(x, 0.02, z)))
    const path = new Mesh(kit.own(new TubeGeometry(curve, (road.length - 1) * 20, 0.17, 8, false)), kit.material('path'))
    path.scale.y = 0.3
    path.receiveShadow = true
    scene.add(path)
  }

  // 底板風景：柔和小丘、虛線小徑、小樹、小石、路燈與浮雲，避開每一站（scenery.js）
  const scenery = buildScenery(kit, sceneryLayout(points, bounds, seedOf(stations.map(({ id }) => id).join('|')), plans.flatMap(({ samples }) => samples)))
  scene.add(scenery.group)

  // 每站：微圓角底座（奶油色＋粉色內圈）、接觸陰影、模型。模型在背景組裝（modelLoader.js），還沒好的站先放一塊空底座，好了再擺上去（place）
  const PAD_TOP = 0.15
  const padGeometry = kit.own(puck(1.25, 0.14, 0.06))
  const inlayGeometry = kit.own(puck(1.02, 0.02, 0.01))
  const shadowMap = kit.own(shadowTexture())
  const shadowMaterial = kit.own(new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false }))
  const shadowGeometry = kit.own(new PlaneGeometry(2.8, 2.8))
  shadowGeometry.rotateX(-Math.PI / 2)
  let disposed = false
  const timers = new Set()
  const later = (fn, ms) => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      fn()
    }, ms)
    timers.add(timer)
    return timer
  }
  const cancel = (timer) => {
    clearTimeout(timer)
    timers.delete(timer)
  }

  const slots = stations.map((station, index) => {
    const { x, z } = points[index]
    const pad = new Mesh(padGeometry, kit.material('creamDeep'))
    pad.position.set(x, 0, z)
    pad.receiveShadow = true
    pad.castShadow = true
    const inlay = new Mesh(inlayGeometry, kit.material('pinkSoft'))
    inlay.position.set(x, 0.135, z)
    inlay.receiveShadow = true
    const shadow = new Mesh(shadowGeometry, shadowMaterial)
    shadow.position.set(x, PAD_TOP + 0.005, z)
    const holder = new Group()
    holder.position.set(x, PAD_TOP, z)
    holder.userData.index = index
    const entry = entries[index]
    const model = new Group()
    // 微縮場景自帶厚底座：收起站點的圓形底座，模型直接放在底板上
    if (hasOwnBase(placeholders[index])) {
      const slab = new Mesh(kit.own(rbox(sizes[index], 0.2, sizes[index], 0.08)), kit.material('cream'))
      slab.position.y = 0.1
      slab.receiveShadow = true
      model.add(slab)
      pad.visible = false
      inlay.visible = false
      holder.position.y = 0
      shadow.position.y = 0.005
      shadow.scale.setScalar((1.35 * sizes[index]) / 2.3)
    }
    holder.add(model)
    scene.add(pad, inlay, shadow, holder)
    const slot = { holder, model, trains: [], placed: false }
    const settled = new Promise((resolve) => (slot.settle = resolve))
    const { url } = entry
    if (url)
      Promise.all([loadGlb(url), settled])
        .then(([source]) => {
          if (disposed) return
          const next = source.clone(true)
          next.traverse((node) => {
            if (node.isMesh) node.castShadow = node.receiveShadow = true
          })
          fitModel(next, entry.tune)
          const final = next.scale.x
          next.scale.setScalar(0.001)
          holder.add(next)
          const old = slot.model
          slot.model = next
          animate(420, (p) => {
            next.scale.setScalar(Math.max(final * easeOut(p), 0.001))
            old.scale.setScalar(Math.max(1 - p * 2, 0.001))
            if (p >= 0.5) old.visible = false
          }, () => holder.remove(old))
        })
        .catch(() => {})
    return slot
  })

  // 相鄰兩座車站之間的高架鐵軌，以及在兩站之間行駛的小火車（railway.js）
  // 有鐵軌相連的車站不播自己的列車進出站動畫（會開出底座、看起來像出軌），只在切到相鄰車站時由小火車開過去
  const linked = new Set(pairs.flatMap((index) => [index, index + 1]))
  const railway = buildRailway(kit, plans)
  scene.add(railway.group)
  // 車站場景裡停在某一股道的列車
  const applyTrains = ({ model, trains }) =>
    model.userData.motions?.forEach(({ motion, node }) => {
      if (motion.type === 'train' && trains[motion.track] !== undefined) node.visible = trains[motion.track]
    })
  const showTrain = (index, track, shown) => {
    slots[index].trains[track] = shown // 記下來：模型可能還在組裝，擺上去時再套用
    applyTrains(slots[index])
  }
  // 一段相連的鐵路（連續相連的車站）每條股道最多只有一列火車：第一股道是主線列車（mainTrains.js，款式依車站卡片的 trainStyle）：一開始停在目前看的那一站（不在這段時為第一站）、切換車站時沿鐵軌開過去，
  // 第二股道的列車只留在沒有連外支線的那一端車站，其他車站的同股道列車都藏起來，到站時不會憑空多出第二列
  const lineOf = new Map()
  pairs.forEach((index) => {
    const line = lineOf.get(index) ?? { first: index, last: index + 1, at: index, head: 1 }
    line.last = index + 1
    lineOf.set(index, line)
    lineOf.set(index + 1, line)
  })
  // 連外支線：每班換一款車頭，一直有列車進站、停靠、再開走（branchTrains.js）；同一座車站有兩條支線時共用第二股道、輪流發車
  const servicesAt = new Map()
  for (const { service } of plans) servicesAt.set(service.station, [...(servicesAt.get(service.station) ?? []), service])
  const styleOf = (line) => stations.slice(line.first, line.last + 1).map(trainStyleOf).find(Boolean)
  const branchTrains = [...servicesAt].map(([index, services]) => ({ index, ...buildBranchTrains(kit, services, styleOf(lineOf.get(index))) }))
  for (const trains of branchTrains) scene.add(trains.group)
  lineOf.forEach((line, index) => {
    showTrain(index, 0, false)
    // 最後一站有連外支線（回程）時，改停在第一站
    showTrain(index, 1, !servicesAt.has(index) && index === (servicesAt.has(line.last) ? line.first : line.last))
  })

  // 停在 line.at 的月台正中間；head 為車頭在哪一端（1 為往後面的站）
  const park = (line) => {
    const last = line.at === line.last
    const route = railway.routes.get(last ? line.at - 1 : line.at)
    line.train.place(route, route.stops[last ? 1 : 0], line.head)
  }
  const lines = [...new Set(lineOf.values())]
  for (const line of lines) {
    // 打開時（或換了款式後）停在目前看的那一站，才看得到列車
    if (start > line.first && start <= line.last) line.at = start
    line.train = buildMainTrain(kit, styleOf(line))
    scene.add(line.train.group)
    park(line)
  }
  // 車站還沒擺上去時先收起列車，才不會浮在空底座上
  const showTrains = () => {
    for (const line of lines) line.train.group.visible ||= slots[line.at].placed
    for (const trains of branchTrains) trains.group.visible = slots[trains.index].placed
  }
  for (const { group } of [...lines.map(({ train }) => train), ...branchTrains]) group.visible = false
  // 單獨一座車站指定了列車款式：收起場景原本的列車，換成選的那一款（小火車站在第一股道，現代火車站在靠廣場的第二股道）
  const stationTrains = stations.flatMap((station, index) => {
    const style = trainStyleOf(station)
    if (!style || linked.has(index) || entries[index].key !== 'cat_transit' || !hasOwnBase(placeholders[index])) return []
    const port = portOf(placeholders[index])
    const modern = placeholders[index] === 'cat_transit_modern'
    showTrain(index, 0, false)
    showTrain(index, 1, false)
    const train = buildStationTrain(kit, style, { z: port.z + (modern ? port.gap : 0), y: port.height, dir: modern ? -1 : 1, edge: sizes[index] / 2 - 0.038 })
    slots[index].holder.add(train.group)
    return [train]
  })

  // 目前站點的玫瑰金光圈
  const ringGeometry = kit.own(new TorusGeometry(1.36, 0.055, 10, 64))
  ringGeometry.rotateX(Math.PI / 2)
  const ring = new Mesh(ringGeometry, kit.material('ring'))
  scene.add(ring)

  // ---------- 日夜天色（daylight.js）：依目前站點的時間決定太陽、光色、背景天空與開燈 ----------
  // 窗戶、玻璃與路燈是共用材質，夜裡加上暖黃自發光（換天時由新場景重新設定）
  const frameElement = host.parentElement
  let sun = daylightAt(clocks[start])
  let clock = clocks[start]
  function applySky(minutes) {
    sun = daylightAt(minutes)
    hemi.color.set(sun.hemiSky)
    hemi.groundColor.set(sun.hemiGround)
    hemi.intensity = sun.hemiIntensity
    key.color.set(sun.key)
    key.intensity = sun.keyIntensity
    rim.color.set(sun.rim)
    rim.intensity = sun.rimIntensity
    scene.environmentIntensity = sun.env
    applyGlow(shared, sun.glow)
    // 減少動態效果時不放煙火
    const dark = reduced ? 0 : fireworksAt(sun.glow)
    for (const { model } of slots) model.userData.fireworks?.setStrength(dark)
    if (frameElement) frameElement.style.background = `linear-gradient(160deg, ${sun.skyTop} 0%, ${sun.skyBottom} 100%)`
  }
  applySky(clock)

  // ---------- 鏡頭 ----------
  // 焦點高度固定，並依底座大小沿前後方向挪：底座前緣永遠落在和車站一樣的位置，鏡頭距離也和車站相同
  const anchor = (index) => new Vector3(points[index].x, FOCUS_HEIGHT, points[index].z + (sizes[index] - REF_SIZE) / 2)
  const ringAt = (index) => new Vector3(points[index].x, 0.1, points[index].z)
  // 自帶方形底座的微縮場景光圈放大一點，繞在底座外圍
  // 底座比武康大樓大的場景，光圈跟著底座等比放大
  const ringScale = (index) => (hasOwnBase(placeholders[index]) ? (1.3 * sizes[index]) / 2.3 : 1)
  const focus = anchor(start)
  ring.position.copy(ringAt(start))
  ring.scale.setScalar(ringScale(start))
  let azimuth = AZIMUTH
  let elevation = ELEVATION
  let radius = 9
  let boost = 0 // 遠距離轉場途中稍微拉遠，看得到起訖兩站
  let zoom = 1 // 使用者的縮放（換站時保留，⟲ 才重設）

  function placeCamera() {
    const r = radius * zoom + boost
    camera.position.set(
      focus.x + r * Math.cos(elevation) * Math.sin(azimuth),
      focus.y + r * Math.sin(elevation),
      focus.z + r * Math.cos(elevation) * Math.cos(azimuth),
    )
    camera.lookAt(focus)
    // 主光跟著目前站點（陰影範圍集中、解析度夠），邊緣光永遠從鏡頭對面打過來
    keyTarget.position.set(focus.x, 0, focus.z)
    // 太陽：清晨從畫面左邊低低升起、中午在正上方、傍晚落到右邊；永遠稍微偏向鏡頭這一側，模型正面才看得到光
    const across = Math.PI * sun.sunAcross
    const lift = (sun.lightElevation * Math.PI) / 180
    const side = -Math.cos(across)
    const sx = Math.cos(AZIMUTH) * side + Math.sin(AZIMUTH) * 0.55
    const sz = -Math.sin(AZIMUTH) * side + Math.cos(AZIMUTH) * 0.55
    const flat = Math.hypot(sx, sz) || 1
    key.position.set(focus.x + (sx / flat) * Math.cos(lift) * 11, Math.max(Math.sin(lift) * 11, 0.8), focus.z + (sz / flat) * Math.cos(lift) * 11)
    const behind = focus.clone().sub(camera.position).setY(0).normalize()
    rimTarget.position.copy(keyTarget.position)
    rim.position.set(focus.x + behind.x * 8, 4.5, focus.z + behind.z * 8)
    // 浮雲只留在目前站點後方，靠鏡頭那一側的淡出
    scenery.update(camera.position, focus)
  }

  // ---------- 按需求繪製 ----------
  const tasks = new Set()
  let frameId = 0
  let visible = true
  let velocity = 0
  let compiled = false // 底板、鐵路與列車的材質先在背景編譯好才開始畫，第一幀不會頓住
  function kick() {
    if (!frameId && !disposed && compiled) frameId = requestAnimationFrame(frame)
  }
  function animate(duration, step, done) {
    const task = { start: performance.now(), duration, step, done }
    tasks.add(task)
    kick()
    return task
  }
  // 一直動的小動畫：每個模型的動作各自依自己的長度循環（motions.js 的 applyMotion，loop 模式等速），
  // 飛機輪流降落 → 停好 → 起飛 → 空檔；有鐵軌相連的車站不播車站自己的列車（由小火車代替）
  const ambientOn = () => !reduced && (branchTrains.length > 0 || stationTrains.length > 0 || slots.some(({ model }) => model.userData.motions?.length))
  let lastRender = 0
  function ambient(now) {
    RIPPLE_TIME.value = (now / 1000) % 10000
    for (const trains of [...branchTrains, ...stationTrains]) trains.update(now)
    for (const { train } of lines) train.update(now)
    slots.forEach(({ model }, index) => {
      model.userData.fireworks?.update(now)
      for (const { node, motion } of model.userData.motions ?? []) {
        if (motion.type === 'train' && linked.has(index)) continue
        loopMotion(node, motion, now)
      }
    })
  }
  function frame(now) {
    frameId = 0
    // 分頁左右滑動時停在目前的畫面，停下後由 onPageMotion 接著動
    if (isPageMoving()) return
    const live = visible && !document.hidden && ambientOn()
    if (live) ambient(now)
    for (const task of [...tasks]) {
      const progress = Math.min(Math.max((now - task.start) / task.duration, 0), 1)
      task.step(progress)
      if (progress >= 1) {
        tasks.delete(task)
        task.done?.()
      }
    }
    if (velocity) {
      azimuth += velocity
      velocity *= 0.92
      if (Math.abs(velocity) < 0.0005) velocity = 0
    }
    placeCamera()
    // 只有一直動的小動畫時降到約 30fps，省電；轉場、拖曳時照常每幀繪製
    const busy = tasks.size || velocity
    if (visible && (busy || !live || now - lastRender >= AMBIENT_FRAME_MS)) {
      renderer.render(scene, camera)
      lastRender = now
    }
    if (busy || live) kick()
  }

  // ---------- 直接轉場（單段平滑移動到目標站，不經過中間站） ----------
  let moveTask = null
  let current = start

  function bounce(index) {
    const { holder } = slots[index]
    // 停在這一站的主線列車跟著車站一起彈
    const line = lineOf.get(index)
    const train = line?.at === index ? line.train.body : null
    animate(280, (p) => {
      const scale = 1 + Math.sin(Math.PI * p) * 0.08
      holder.scale.setScalar(scale)
      train?.scale.setScalar(scale)
      train?.position.copy(holder.position).multiplyScalar(1 - scale)
    })
  }

  // 小火車行駛結束（到站或被下一次點擊打斷）：收起行駛中的列車，兩站的列車回到月台
  let endRide = null
  function goTo(target) {
    if (target < 0 || target >= slots.length) return
    // 取消還沒完成的舊轉場，從「現在畫面上的位置」接著走，連點不會卡住或倒退
    if (moveTask) tasks.delete(moveTask)
    moveTask = null
    endRide?.()
    // 相鄰兩座車站之間有鐵軌：坐小火車過去（列車從出發站月台開出、沿鐵軌開到下一站停好，鏡頭跟著走）
    const origin = current
    const pair = target === origin + 1 ? origin : target === origin - 1 ? target : -1
    const route = !reduced && railway.routes.get(pair)
    // 點下去的當下，選中狀態與站名徽章就對應目標站
    current = target
    if (route) {
      ride(route, origin, target)
      return
    }
    onArrive(target)
    onLabel(target)
    const to = anchor(target)
    const ringTo = ringAt(target)
    const distance = focus.distanceTo(to)
    const clockFrom = clock
    const clockTo = clocks[target]
    if (reduced || distance < 0.01) {
      clock = clockTo
      applySky(clock)
      focus.copy(to)
      ring.position.copy(ringTo)
      ring.scale.setScalar(ringScale(target))
      boost = 0
      kick()
      return
    }
    const from = focus.clone()
    const ringFrom = ring.position.clone()
    const scaleFrom = ring.scale.x
    const scaleTo = ringScale(target)
    const boostFrom = boost
    // 鏡頭與焦點綁在一起（鏡頭位置由焦點＋角度＋距離算出），焦點插值時鏡頭同步移動
    const lift = Math.min(distance * 0.12, 1.4)
    moveTask = animate(
      transitionMs(distance),
      (p) => {
        const e = easeOut(p)
        focus.lerpVectors(from, to, e)
        ring.position.lerpVectors(ringFrom, ringTo, e)
        // 天色跟著鏡頭一起過渡到下一站的時間
        if (clockFrom !== clockTo) applySky((clock = clockFrom + (clockTo - clockFrom) * e))
        ring.scale.setScalar(scaleFrom + (scaleTo - scaleFrom) * e)
        boost = boostFrom * (1 - e) + Math.sin(Math.PI * p) * lift
      },
      () => {
        moveTask = null
        boost = 0
        bounce(target)
      },
    )
  }

  function ride(route, origin, target) {
    onArrive(target)
    onLabel(target)
    const reverse = target < origin
    // 這段鐵路唯一的一列火車從出發站開出，到站（或被打斷）時停到抵達站；單車頭的列車換方向時，起步前車頭先換到前面
    const line = lineOf.get(origin)
    const { train } = line
    train.group.visible = true
    const headFrom = line.head
    const headTo = reverse ? 0 : 1
    const [stopA, stopB] = reverse ? [...route.stops].reverse() : route.stops
    train.body.scale.setScalar(1)
    train.body.position.set(0, 0, 0)
    train.place(route, stopA, headFrom)
    endRide = () => {
      endRide = null
      line.at = target
      line.head = headTo
      park(line)
    }
    const from = focus.clone()
    const to = anchor(target)
    const ringFrom = ring.position.clone()
    const ringTo = ringAt(target)
    const scaleFrom = ring.scale.x
    const scaleTo = ringScale(target)
    const boostFrom = boost
    const clockFrom = clock
    const clockTo = clocks[target]
    moveTask = animate(
      RIDE_MS,
      (p) => {
        // 慢慢起步、中途加速、進站前減速停好；鏡頭與光圈跟著列車走
        const e = (1 - Math.cos(Math.PI * p)) / 2
        const middle = stopA + (stopB - stopA) * e
        train.place(route, middle, headFrom + (headTo - headFrom) * Math.min(p / 0.14, 1))
        // 離開月台後才冒煙，煙不會穿過車站的天橋與屋頂
        if (Math.min(Math.abs(middle - stopA), Math.abs(middle - stopB)) > 1.3) train.puff(performance.now(), route, middle, reverse ? -1 : 1)
        focus.lerpVectors(from, to, e)
        ring.position.lerpVectors(ringFrom, ringTo, e)
        ring.scale.setScalar(scaleFrom + (scaleTo - scaleFrom) * e)
        if (clockFrom !== clockTo) applySky((clock = clockFrom + (clockTo - clockFrom) * e))
        boost = boostFrom * (1 - e) + Math.sin(Math.PI * p) * 1.2
      },
      () => {
        moveTask = null
        boost = 0
        endRide?.()
        bounce(target)
      },
    )
  }

  // ---------- 拖曳旋轉（左右繞著目前站點轉；滑鼠可再上下微調俯角） ----------
  let drag = null
  let returnTimer = 0
  let returnTask = null
  const raycaster = new Raycaster()

  function stopReturn() {
    cancel(returnTimer)
    if (returnTask) tasks.delete(returnTask)
    returnTask = null
  }
  function scheduleReturn() {
    stopReturn()
    returnTimer = later(() => {
      const fromAzimuth = azimuth
      const fromElevation = elevation
      // 走最近的方向轉回正面
      let diff = (AZIMUTH - azimuth) % (Math.PI * 2)
      if (diff > Math.PI) diff -= Math.PI * 2
      if (diff < -Math.PI) diff += Math.PI * 2
      returnTask = animate(900, (p) => {
        const e = easeOut(p)
        azimuth = fromAzimuth + diff * e
        elevation = fromElevation + (ELEVATION - fromElevation) * e
      }, () => (returnTask = null))
    }, RETURN_AFTER_MS)
  }

  // ---------- 縮放（按鈕、滾輪、雙指） ----------
  let zoomTask = null
  function setZoom(value) {
    zoom = clampZoom(value)
    kick()
  }
  function animateZoom(to, duration = 400) {
    if (zoomTask) tasks.delete(zoomTask)
    const from = zoom
    const target = clampZoom(to)
    zoomTask = animate(duration, (p) => setZoom(from + (target - from) * easeOut(p)), () => (zoomTask = null))
  }
  const stopZoom = () => {
    if (zoomTask) tasks.delete(zoomTask)
    zoomTask = null
  }
  // ⟲：縮放、水平角度與俯角一起回到預設
  function resetView() {
    stopReturn()
    stopZoom()
    velocity = 0
    const fromAzimuth = azimuth
    const fromElevation = elevation
    const fromZoom = zoom
    let diff = (AZIMUTH - azimuth) % (Math.PI * 2)
    if (diff > Math.PI) diff -= Math.PI * 2
    if (diff < -Math.PI) diff += Math.PI * 2
    zoomTask = animate(500, (p) => {
      const e = easeOut(p)
      azimuth = fromAzimuth + diff * e
      elevation = fromElevation + (ELEVATION - fromElevation) * e
      setZoom(p >= 1 ? 1 : fromZoom + (1 - fromZoom) * e)
    }, () => (zoomTask = null))
  }

  // 游標在框內滾動滾輪時縮放 3D、不捲動外層頁面；觸控板雙指捏合（ctrlKey）的位移很小，提高靈敏度
  function onWheel(event) {
    event.preventDefault()
    event.stopPropagation()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1
    const delta = Math.max(-120, Math.min(120, event.deltaY * unit))
    stopZoom()
    setZoom(zoom * Math.exp(delta * (event.ctrlKey ? 0.01 : 0.0015)))
    onDrag()
  }

  // 雙指：兩指距離的比例就是縮放倍率；兩指一起移動不旋轉
  const touches = new Map()
  let pinch = null
  const spread = () => {
    const [a, b] = [...touches.values()]
    return Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1)
  }
  function capture(id) {
    try {
      canvas.setPointerCapture(id)
    } catch {
      // 指標已經結束時不需要捕捉
    }
  }

  function onPointerDown(event) {
    event.stopPropagation()
    if (event.button > 0) return
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
    stopReturn()
    velocity = 0
    if (touches.size === 2) {
      // 第二根手指放下：改成縮放，取消拖曳與輕點
      stopZoom()
      pinch = { distance: spread(), zoom }
      for (const id of touches.keys()) capture(id)
      drag = null
      onDrag()
      return
    }
    if (touches.size > 2 || pinch) return
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, at: performance.now(), moved: false, mouse: event.pointerType === 'mouse' }
  }
  function onPointerMove(event) {
    if (touches.has(event.pointerId)) touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinch) {
      if (touches.size >= 2) setZoom(pinch.zoom * (pinch.distance / spread()))
      return
    }
    if (!drag || event.pointerId !== drag.id) return
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= DRAG_PX) return
      drag.moved = true
      capture(event.pointerId)
      onDrag()
    }
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    drag.x = event.clientX
    drag.y = event.clientY
    drag.at = performance.now()
    const turn = -dx * 0.009
    azimuth += turn
    velocity = 0
    drag.velocity = (drag.velocity ?? 0) * 0.5 + turn * 0.5
    // 上下拖曳調整俯角：滑鼠與手指都可以
    elevation = Math.min(Math.max(elevation + dy * (drag.mouse ? 0.005 : 0.007), 0.25), 1.05)
    kick()
  }
  function onPointerUp(event) {
    touches.delete(event.pointerId)
    if (pinch) {
      // 手指全部放開才結束縮放，剩下的那根手指不會變成拖曳或輕點
      if (touches.size === 0) {
        pinch = null
        scheduleReturn()
      }
      return
    }
    if (!drag || event.pointerId !== drag.id) return
    const ended = drag
    drag = null
    if (!ended.moved) {
      // 輕點模型：跳到那一站
      const rect = canvas.getBoundingClientRect()
      const pointer = new Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const hit = raycaster.intersectObjects(slots.map(({ holder }) => holder), true)[0]
      let node = hit?.object
      while (node && node.userData.index === undefined) node = node.parent
      // 點目前這一站：輕輕彈一下（小動畫本來就一直在動）；點其他站：跳過去
      if (node) {
        if (node.userData.index === current) bounce(current)
        else onTap(node.userData.index)
      }
      return
    }
    // 放開後的慣性；停太久才放開就不滑
    velocity = performance.now() - ended.at < 80 ? (ended.velocity ?? 0) : 0
    kick()
    scheduleReturn()
  }
  function onPointerCancel(event) {
    touches.delete(event.pointerId)
    if (pinch && touches.size === 0) pinch = null
      if (drag && event.pointerId === drag.id) {
      if (drag.moved) scheduleReturn()
      drag = null
    }
  }
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerCancel)
  // React 的 onWheel 是被動監聽，preventDefault 無效，改用非被動的原生監聽
  canvas.addEventListener('wheel', onWheel, { passive: false })
  // iPhone 保險：就算 touch-action 沒生效，也擋下框內的觸控捲動，旋轉時整頁不會跟著動
  function onTouchMove(event) {
    if (event.cancelable) event.preventDefault()
  }
  canvas.addEventListener('touchmove', onTouchMove, { passive: false })

  // ---------- 尺寸與可見度 ----------
  const resize = new ResizeObserver(() => {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    radius = camera.aspect < 1 ? 10.4 : camera.aspect < 1.6 ? 8.9 : 8
    camera.updateProjectionMatrix()
    kick()
  })
  resize.observe(host)
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) kick()
  })
  seen.observe(host)
  // 切回分頁時接著動（切走時瀏覽器本來就會暫停 requestAnimationFrame）
  const onVisibility = () => document.hidden || kick()
  document.addEventListener('visibilitychange', onVisibility)
  const offMotion = onPageMotion((moving) => moving || kick())

  // ---------- 擺上模型 ----------
  function place(index, animated) {
    const slot = slots[index]
    const model = buildPlaceholder(shared, placeholders[index])
    // 機場的飛機：入境的起點機場播降落，其他機場站（回程）播起飛
    // 入境的停機位一開始是空的（飛機還在天上），播放時從進場一路滑進停機位，不會先停在那裡再瞬移到天上
    for (const { node, motion } of model.userData.motions) if (motion.type === 'plane') startPlane(node, motion, stations[index].kind === 'airport' ? 'arrive' : 'depart')
    slot.holder.remove(slot.model)
    slot.holder.add(model)
    slot.model = model
    slot.placed = true
    stage.shown.add(placeholders[index])
    applyTrains(slot)
    showTrains()
    model.userData.fireworks?.setStrength(reduced ? 0 : fireworksAt(sun.glow))
    // 用到新的材質時補上目前天色的發光
    applyGlow(shared, sun.glow)
    if (animated && !reduced) {
      // 從底座輕輕長出來
      const { y } = model.scale
      animate(360, (p) => (model.scale.y = y * (0.02 + 0.98 * easeOut(p))))
    }
    slot.settle()
    onPlaced(index)
    kick()
  }
  // 一次只擺一站，中間讓畫面先喘口氣：從目前看的這一站開始，再往前後的站
  const breathe = () => new Promise((resolve) => later(resolve, isPageMoving() ? 200 : 30))
  async function fill() {
    for (;;) {
      const left = slots.flatMap(({ placed, failed }, index) => (placed || failed ? [] : [index]))
      if (!left.length || disposed) return
      const index = left.reduce((best, at) => (Math.abs(at - current) < Math.abs(best - current) ? at : best))
      try {
        await prepareModel(shared, placeholders[index], true)
        if (disposed) return
        // 材質先在背景編譯好，擺上去的那一幀才不會頓住
        const sample = buildPlaceholder(shared, placeholders[index])
        await renderer.compileAsync(sample, camera, scene)
        while (!disposed && isPageMoving()) await breathe()
        if (disposed) return
        place(index, true)
      } catch (cause) {
        console.error('[微縮導覽] 模型組裝失敗：', placeholders[index], cause)
        slots[index].failed = true
        onPlaced(index)
      }
      await breathe()
    }
  }
  // 畫過的模型（換天、換款式時）直接擺好，不閃空底座
  slots.forEach((_, index) => stage.shown.has(placeholders[index]) && place(index, false))
  const start3d = () => {
    compiled = true
    kick()
  }
  placeCamera()
  renderer.compileAsync(scene, camera).then(start3d, start3d)
  const filled = fill()

  onLabel(start)
  kick()

  return {
    goTo,
    filled,
    zoomIn: () => (stopReturn(), animateZoom(zoom / ZOOM_STEP)),
    zoomOut: () => (stopReturn(), animateZoom(zoom * ZOOM_STEP)),
    resetView,
    dispose() {
      disposed = true
      cancelAnimationFrame(frameId)
      timers.forEach(clearTimeout)
      resize.disconnect()
      seen.disconnect()
      offMotion()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('touchmove', onTouchMove)
      key.dispose()
      rim.dispose()
      local.forEach((resource) => resource.dispose())
      scene.traverse((node) => node.userData.owned?.forEach((resource) => resource.dispose())) // 淡入淡出時複製的材質
    },
  }
}

// WebGL 無法使用時的 2D 站點列
function StationChips({ stations, current, onActive, scrollRef }) {
  return (
    <div ref={scrollRef} data-no-swipe className="miniature-chips flex gap-1.5 overflow-x-auto px-3 pb-3 pt-6">
      {stations.map((station) => {
        const active = station.index === current
        return (
          <button
            key={station.id}
            type="button"
            data-index={station.index}
            title={station.name}
            aria-current={active ? 'step' : undefined}
            onClick={() => onActive(station.id)}
            className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs shadow-card transition-colors ${
              active ? 'border-rose-deep bg-rose-deep text-white' : 'border-white/80 bg-white/80 text-ink-soft hover:bg-white'
            }`}
          >
            <span className="font-semibold">{station.index === 0 && station.origin ? '起' : station.end ? '終' : station.index}</span>
            <span className="max-w-24 truncate">{station.name}</span>
          </button>
        )
      })}
      <span className="w-1 shrink-0" aria-hidden="true" />
    </div>
  )
}

const formatClock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.round(minutes % 60)).padStart(2, '0')}`

// resetKey（行程頁傳入天數）改變時，直接對齊該天的第 0 站；畫布沿用不重建
// nearby：這趟旅程其他天的站點（離這天近的排前面），這一天擺好後先在背景組裝，換天時不用等
// follow：是否跟隨現在時間自動選站；now：現在幾點（分鐘）；onFollow：按「🕒 回到現在」恢復跟隨
export default function MiniatureGuide({ stations, nearby = [], activeId, onActive, resetKey, follow = false, now = null, onFollow }) {
  const hostRef = useRef(null)
  const chipsRef = useRef(null)
  const sceneRef = useRef(null)
  const currentRef = useRef(0)
  const resetRef = useRef(resetKey)
  const latest = useRef({ stations, nearby, onActive, resetKey })
  const [stage, setStage] = useState(null)
  const [ready, setReady] = useState(false) // 導覽框真的出現在畫面上、分頁也停好了，才建立 3D
  const [label, setLabel] = useState(null) // 站名徽章顯示的站
  const [failed, setFailed] = useState(false)
  const [placed, setPlaced] = useState(() => new Set()) // 模型已經擺上去的站
  const [dragged, setDragged] = useState(false)
  const key = stationsKey(stations)
  const models = useMemo(() => stations.map(resolveModel), [key])
  const clocks = useMemo(() => stationClocks(stations.map(({ time }) => time)), [key])
  const clocksRef = useRef(clocks)
  clocksRef.current = clocks
  const found = stations.findIndex(({ id }) => id === activeId)
  const target = found < 0 ? 0 : found

  const targetRef = useRef(target)
  useEffect(() => {
    latest.current = { stations, nearby, onActive, resetKey }
    targetRef.current = target
  })

  // 旅行頁會先在背景準備好；3D 等到看得見而且沒有在左右滑動時才建立，不會卡住滑動
  useEffect(() => {
    const host = hostRef.current
    if (ready || failed || !host) return
    let seen = false
    const check = () => seen && !isPageMoving() && setReady(true)
    const observer = new IntersectionObserver((entries) => {
      seen = entries.at(-1).isIntersecting
      check()
    })
    observer.observe(host)
    const offMotion = onPageMotion(check)
    return () => {
      observer.disconnect()
      offMotion()
    }
  }, [ready, failed])

  // 舞台：每次掛載只建立一次
  useEffect(() => {
    const host = hostRef.current
    if (!ready || failed || !host) return
    const created = createStage(host, () => setFailed(true))
    if (!created) {
      setFailed(true)
      return
    }
    setStage(created)
    return () => {
      created.dispose()
      setStage(null)
    }
  }, [ready, failed])

  // 開發時在 console 列出每站命中的層級與模型，方便確認設定表
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const pending = pendingModels()
    if (pending.length) {
      console.info(`[微縮導覽] 待替換 .glb 清單（${pending.length} 個，目前用幾何占位模型）：`)
      console.table(pending)
    }
    console.table(models.map((model, index) => ({ 站: index, 名稱: stations[index]?.name, 層級: model.layer, 模型: model.key, 類別: model.category, glb: model.url || '（占位）' })))
  }, [models])

  useEffect(() => {
    const host = hostRef.current
    if (failed || !stage || !host || latest.current.stations.length === 0) return
    // 換了天數：從新的一天的起點開始
    if (resetRef.current !== latest.current.resetKey) {
      resetRef.current = latest.current.resetKey
      currentRef.current = 0
    }
    const count = latest.current.stations.length
    const start = Math.min(currentRef.current, count - 1)
    // 等天數按鈕的選中狀態先畫上去，下一幀再重建場景，按下去的回饋不會被卡住
    let scene = null
    const frame = requestAnimationFrame(() => {
      const done = new Set()
      setPlaced(done)
      scene = createMiniature(stage, host, latest.current.stations, {
        start,
        clocks: clocksRef.current,
        reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
        onLabel: (index) => setLabel(index),
        onArrive: (index) => (currentRef.current = index),
        onPlaced: (index) => setPlaced(new Set(done.add(index))),
        onTap: (index) => {
          const station = latest.current.stations[index]
          if (station) latest.current.onActive(station.id)
        },
        onDrag: () => setDragged(true),
      })
      sceneRef.current = scene
      scene.goTo(targetRef.current)
      const own = scene
      own.filled.then(() => {
        // 這一天都擺好了：接著在背景組裝前後幾天會用到的模型
        if (sceneRef.current !== own) return
        const keys = new Set(latest.current.nearby.flatMap(stationPlaceholders))
        for (const key of [...keys].slice(0, PRELOAD)) loadModel(key).catch(() => {})
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      scene?.dispose()
      sceneRef.current = null
    }
  }, [key, failed, stage])

  useEffect(() => {
    sceneRef.current?.goTo(target)
  }, [target, key, failed, stage])

  // 站點列只捲動自己，讓目前的站保持在畫面中
  const shownIndex = failed ? target : (label ?? target)
  useEffect(() => {
    const row = chipsRef.current
    const chip = row?.querySelector(`[data-index="${shownIndex}"]`)
    if (!row || !chip) return
    row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2, behavior: 'smooth' })
  }, [shownIndex])

  if (stations.length === 0) return null
  const station = label !== null && stations[label]

  return (
    <div className="miniature-frame relative isolate min-w-0 overflow-hidden rounded-3xl border border-white/80 shadow-card">
      {failed ? (
        <p className="px-4 pb-1 pt-5 text-center text-xs text-ink-soft">這台裝置無法顯示 3D 微縮場景，改用站點列表 🧸</p>
      ) : (
        <div ref={hostRef} data-no-swipe className="h-72 w-full touch-none select-none sm:h-96" />
      )}

      {!failed && station && (
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-4">
          <div key={label} className="miniature-label flex max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-sm shadow-card">
            <span className="shrink-0 rounded-full bg-rose-deep px-1.5 text-[11px] font-semibold text-white">
              {label === 0 && station.origin ? '起點' : station.end ? '今晚住宿' : `第 ${label} 站`}
            </span>
            <span aria-hidden="true">{models[label]?.icon ?? '📍'}</span>
            <span className="truncate font-semibold text-rose-deeper">{station.name}</span>
            {clocks[label] !== null && (
              <span className="shrink-0 text-xs text-ink-soft tabular-nums" title={station.time ? '抵達時間' : '依前後行程推算的時間'}>
                {skyIcon(clocks[label])} {station.time ? '' : '約 '}
                {formatClock(clocks[label])}
              </span>
            )}
          </div>
        </div>
      )}

      {!failed && station && !placed.has(label) && (
        <p role="status" className="pointer-events-none absolute inset-x-0 top-1/2 text-center text-xs text-ink-soft">
          <span className="rounded-full bg-white/80 px-3 py-1.5 shadow-soft">🧸 模型擺放中…</span>
        </p>
      )}

      {onFollow && now !== null && (
        <div className={`${failed ? 'flex justify-center pb-1' : 'absolute left-3 top-14'}`}>
          {follow ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2 py-0.5 text-[11px] text-ink-soft tabular-nums shadow-soft" title="依現在時間自動切換站點">
              🕒 跟隨現在 {formatClock(now)}
            </span>
          ) : (
            <button type="button" onClick={onFollow} className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-rose-deep shadow-soft transition active:scale-95">
              🕒 回到現在 {formatClock(now)}
            </button>
          )}
        </div>
      )}

      {!failed && !dragged && (
        <p className="pointer-events-none absolute right-3 top-14 rounded-full bg-white/70 px-2 py-0.5 text-[11px] text-ink-soft">↔ 拖曳旋轉・雙指縮放</p>
      )}

      <div className={failed ? '' : 'absolute inset-x-0 bottom-0'}>
        <StationChips stations={stations} current={shownIndex} onActive={onActive} scrollRef={chipsRef} />
      </div>

      {!failed && (
        <ZoomControls
          className="right-3 bottom-14"
          controls={[
            ['放大', '＋', () => sceneRef.current?.zoomIn()],
            ['縮小', '－', () => sceneRef.current?.zoomOut()],
            ['重設視角', '⟲', () => sceneRef.current?.resetView()],
          ]}
        />
      )}
    </div>
  )
}
