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
  NeutralToneMapping,
  Object3D,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Shape,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TextureLoader,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { boardBounds, easeOut, layoutStations, stationsKey, transitionMs } from '../lib/miniature.js'
import { pendingModels, resolveModel } from '../lib/modelRegistry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildPlaceholder, createKit, puck } from '../lib/placeholders.js'
import ZoomControls from './ZoomControls.jsx'
import './miniature.css'


const AZIMUTH = 0.42 // 預設水平角度（弧度）
const ELEVATION = 0.6 // 預設俯角
const DRAG_PX = 5 // 拖曳超過 5px 才算旋轉
const RETURN_AFTER_MS = 2000 // 放開後停多久慢慢轉回正面
const FOCUS_HEIGHT = 0.9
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

// ---------- 去背插畫（.webp／.png）：等角微縮插畫以立牌呈現，同一張圖這次開啟網頁期間只讀一次 ----------
const imageCache = new Map()
const imageFailed = new Set()
function loadImage(url) {
  if (imageFailed.has(url)) return Promise.reject(new Error('failed before'))
  if (!imageCache.has(url))
    imageCache.set(
      url,
      new TextureLoader().loadAsync(url).then(
        (texture) => {
          texture.colorSpace = SRGBColorSpace
          texture.anisotropy = 4
          return texture
        },
        (cause) => {
          imageFailed.add(url)
          imageCache.delete(url)
          console.warn('[微縮導覽] 插畫讀取失敗，保留占位模型：', url, cause)
          throw cause
        },
      ),
    )
  return imageCache.get(url)
}

// 插畫自帶圓角底座，寬度略小於站距；錨點放在圖中底座的中心附近，讓底座坐在站點上
// 立牌永遠面向鏡頭，下半部會落到底板「下面」：不做深度測試，改由透明物件的遠近排序決定前後
const CARD_WIDTH = 2.75
const CARD_ANCHOR_Y = 0.34
function imageCard(kit, texture) {
  // 不受光照與色調映射影響，保留插畫原本的粉色
  const material = kit.own(new SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.04, depthTest: false, depthWrite: false, toneMapped: false }))
  const card = new Sprite(material)
  const { width, height } = texture.image
  card.scale.set(CARD_WIDTH, (CARD_WIDTH * height) / width, 1)
  card.center.set(0.5, CARD_ANCHOR_Y)
  card.position.y = 0.02
  return card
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

// 舞台：renderer、畫布與環境貼圖，每次掛載只建立一次，換天數時沿用（只重建場景）；WebGL 無法使用時回傳 null
function createStage(host, onFail) {
  let renderer
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
  } catch (cause) {
    console.warn('[微縮導覽] 這台裝置無法使用 WebGL：', cause)
    return null
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0x000000, 0)
  // 中性色調映射：保留粉色的飽和度，不像 ACES 會把粉色洗灰
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  // 柔和陰影：只在需要時繪製，所以每幀多一次陰影渲染也不會常駐耗電
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const canvas = renderer.domElement
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.touchAction = 'pan-y'
  host.appendChild(canvas)
  // 環境貼圖（柔光攝影棚）：給釉面、玻璃與玫瑰金反光，整體提亮、不再偏灰
  const pmrem = new PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  const environment = pmrem.fromScene(studio, 0.04).texture
  studio.traverse((node) => node.geometry?.dispose?.())
  pmrem.dispose()
  function onContextLost(event) {
    event.preventDefault()
    onFail()
  }
  canvas.addEventListener('webglcontextlost', onContextLost)
  return {
    renderer,
    canvas,
    environment,
    dispose() {
      canvas.removeEventListener('webglcontextlost', onContextLost)
      environment.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}

// 建立一天的場景（沿用舞台）；回傳 { goTo, zoomIn, zoomOut, resetView, dispose }
function createMiniature(stage, host, stations, { start, reduced, onLabel, onArrive, onTap, onDrag }) {
  const { renderer, canvas, environment } = stage
  canvas.style.touchAction = 'pan-y'
  const scene = new Scene()
  const camera = new PerspectiveCamera(32, 1, 0.1, 200)
  scene.environment = environment
  scene.environmentIntensity = 0.45
  // 半球光（粉白天空、玫瑰地面反光）＋暖白主光（投影）＋粉紫邊緣光（從鏡頭對面打亮輪廓）
  scene.add(new HemisphereLight('#FFF6FA', '#F4C2D2', 0.85))
  const key = new DirectionalLight('#FFF1E2', 2.3)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 30 })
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

  const kit = createKit()
  const points = layoutStations(stations.length)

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

  // 站與站之間的小路
  if (points.length > 1) {
    const curve = new CatmullRomCurve3(points.map(({ x, z }) => new Vector3(x, 0.02, z)))
    const path = new Mesh(kit.own(new TubeGeometry(curve, (points.length - 1) * 20, 0.17, 8, false)), kit.material('path'))
    path.scale.y = 0.3
    path.receiveShadow = true
    scene.add(path)
  }

  // 底板邊緣的小樹叢點綴（站與站之間、小路兩側交錯）
  const bushGeometry = kit.own(new SphereGeometry(0.2, 14, 10))
  points.forEach(({ x, z }, index) => {
    const side = index % 2 ? 1 : -1
    for (const [dx, dz, size, token] of [[1.45, 2.05, 1, 'leaf'], [1.7, 1.85, 0.65, 'pinkSoft']]) {
      const leaf = new Mesh(bushGeometry, kit.material(token))
      leaf.position.set(x + dx, 0.12 * size, z + side * dz)
      leaf.scale.set(size, size * 0.8, size)
      leaf.castShadow = true
      scene.add(leaf)
    }
  })

  // 每站：微圓角底座（奶油色＋粉色內圈）、接觸陰影、模型（先放占位模型，有 .glb 就背景讀取後替換）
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
    const entry = resolveModel(station)
    const model = buildPlaceholder(kit, entry.placeholder)
    holder.add(model)
    scene.add(pad, inlay, shadow, holder)
    const slot = { holder, model }
    // 彈出替換占位模型：新模型從小放大、舊模型縮小消失
    const swap = (next, onSwap) => {
      const final = next.scale.clone()
      next.scale.setScalar(0.001)
      holder.add(next)
      const old = slot.model
      slot.model = next
      onSwap?.()
      animate(420, (p) => {
        const grow = Math.max(easeOut(p), 0.001)
        next.scale.set(final.x * grow, final.y * grow, final.z * grow)
        old.scale.setScalar(Math.max(1 - p * 2, 0.001))
        if (p >= 0.5) old.visible = false
      }, () => holder.remove(old))
    }
    // 插畫自帶底座，換上後收起場景的底座與內圈，只留接觸陰影與光圈
    const useImage = () =>
      entry.image &&
      loadImage(entry.image)
        .then((texture) => {
          if (disposed) return
          swap(imageCard(kit, texture), () => {
            pad.visible = false
            inlay.visible = false
          })
        })
        .catch(() => {})
    const { url } = entry
    if (url)
      loadGlb(url)
        .then((source) => {
          if (disposed) return
          const next = source.clone(true)
          next.traverse((node) => {
            if (node.isMesh) node.castShadow = node.receiveShadow = true
          })
          fitModel(next, entry.tune)
          swap(next)
        })
        .catch(useImage)
    else useImage()
    return slot
  })

  // 目前站點的玫瑰金光圈
  const ringGeometry = kit.own(new TorusGeometry(1.36, 0.055, 10, 64))
  ringGeometry.rotateX(Math.PI / 2)
  const ring = new Mesh(ringGeometry, kit.material('ring'))
  scene.add(ring)

  // ---------- 鏡頭 ----------
  const anchor = (index) => new Vector3(points[index].x, FOCUS_HEIGHT, points[index].z)
  const ringAt = (index) => new Vector3(points[index].x, 0.1, points[index].z)
  const focus = anchor(start)
  ring.position.copy(ringAt(start))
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
    key.position.set(focus.x + 4.5, 9, focus.z + 5.5)
    const behind = focus.clone().sub(camera.position).setY(0).normalize()
    rimTarget.position.copy(keyTarget.position)
    rim.position.set(focus.x + behind.x * 8, 4.5, focus.z + behind.z * 8)
  }

  // ---------- 按需求繪製 ----------
  const tasks = new Set()
  let frameId = 0
  let visible = true
  let velocity = 0
  function kick() {
    if (!frameId && !disposed) frameId = requestAnimationFrame(frame)
  }
  function animate(duration, step, done) {
    const task = { start: performance.now(), duration, step, done }
    tasks.add(task)
    kick()
    return task
  }
  function frame(now) {
    frameId = 0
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
    if (visible) renderer.render(scene, camera)
    if (tasks.size || velocity) kick()
  }

  // ---------- 直接轉場（單段平滑移動到目標站，不經過中間站） ----------
  let moveTask = null

  function bounce(index) {
    const { holder } = slots[index]
    animate(280, (p) => holder.scale.setScalar(1 + Math.sin(Math.PI * p) * 0.08))
  }

  function goTo(target) {
    if (target < 0 || target >= slots.length) return
    // 取消還沒完成的舊轉場，從「現在畫面上的位置」接著走，連點不會卡住或倒退
    if (moveTask) tasks.delete(moveTask)
    moveTask = null
    // 點下去的當下，選中狀態與站名徽章就對應目標站
    onArrive(target)
    onLabel(target)
    const to = anchor(target)
    const ringTo = ringAt(target)
    const distance = focus.distanceTo(to)
    if (reduced || distance < 0.01) {
      focus.copy(to)
      ring.position.copy(ringTo)
      boost = 0
      kick()
      return
    }
    const from = focus.clone()
    const ringFrom = ring.position.clone()
    const boostFrom = boost
    // 鏡頭與焦點綁在一起（鏡頭位置由焦點＋角度＋距離算出），焦點插值時鏡頭同步移動
    const lift = Math.min(distance * 0.12, 1.4)
    moveTask = animate(
      transitionMs(distance),
      (p) => {
        const e = easeOut(p)
        focus.lerpVectors(from, to, e)
        ring.position.lerpVectors(ringFrom, ringTo, e)
        boost = boostFrom * (1 - e) + Math.sin(Math.PI * p) * lift
      },
      () => {
        moveTask = null
        boost = 0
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
  // 預設比例時上下滑動交給頁面捲動；放大或縮小後手指操作全部交給 3D（否則雙指與拖曳會被瀏覽器搶走）
  function setZoom(value) {
    zoom = clampZoom(value)
    canvas.style.touchAction = Math.abs(zoom - 1) < 0.001 ? 'pan-y' : 'none'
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
    if (drag.mouse) elevation = Math.min(Math.max(elevation + dy * 0.005, 0.25), 1.05)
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
      if (node) onTap(node.userData.index)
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
    // 手指改成上下捲動頁面時瀏覽器會取消指標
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

  // ---------- 尺寸與可見度 ----------
  const resize = new ResizeObserver(() => {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    radius = camera.aspect < 1 ? 11.5 : camera.aspect < 1.6 ? 9.8 : 8.8
    camera.updateProjectionMatrix()
    kick()
  })
  resize.observe(host)
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) kick()
  })
  seen.observe(host)

  onLabel(start)
  kick()

  return {
    goTo,
    zoomIn: () => (stopReturn(), animateZoom(zoom / ZOOM_STEP)),
    zoomOut: () => (stopReturn(), animateZoom(zoom * ZOOM_STEP)),
    resetView,
    dispose() {
      disposed = true
      cancelAnimationFrame(frameId)
      timers.forEach(clearTimeout)
      resize.disconnect()
      seen.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('wheel', onWheel)
      key.dispose()
      rim.dispose()
      kit.dispose()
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
            <span className="font-semibold">{station.index === 0 && station.origin ? '起' : station.index}</span>
            <span className="max-w-24 truncate">{station.name}</span>
          </button>
        )
      })}
      <span className="w-1 shrink-0" aria-hidden="true" />
    </div>
  )
}

// resetKey（行程頁傳入天數）改變時，直接對齊該天的第 0 站；畫布沿用不重建
export default function MiniatureGuide({ stations, activeId, onActive, resetKey }) {
  const hostRef = useRef(null)
  const chipsRef = useRef(null)
  const sceneRef = useRef(null)
  const currentRef = useRef(0)
  const resetRef = useRef(resetKey)
  const latest = useRef({ stations, onActive, resetKey })
  const [stage, setStage] = useState(null)
  const [label, setLabel] = useState(null) // 站名徽章顯示的站
  const [failed, setFailed] = useState(false)
  const [dragged, setDragged] = useState(false)
  const key = stationsKey(stations)
  const models = useMemo(() => stations.map(resolveModel), [key])
  const found = stations.findIndex(({ id }) => id === activeId)
  const target = found < 0 ? 0 : found

  useEffect(() => {
    latest.current = { stations, onActive, resetKey }
  })

  // 舞台：每次掛載只建立一次
  useEffect(() => {
    const host = hostRef.current
    if (failed || !host) return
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
  }, [failed])

  // 開發時在 console 列出每站命中的層級與模型，方便確認設定表
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const pending = pendingModels()
    if (pending.length) {
      console.info(`[微縮導覽] 待替換 .glb 清單（${pending.length} 個，目前用幾何占位模型）：`)
      console.table(pending)
    }
    console.table(models.map((model, index) => ({ 站: index, 名稱: stations[index]?.name, 層級: model.layer, 模型: model.key, 類別: model.category, glb: model.url || (model.image ? `（插畫）${model.image}` : '（占位）') })))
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
    const scene = createMiniature(stage, host, latest.current.stations, {
      start,
      reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
      onLabel: (index) => setLabel(index),
      onArrive: (index) => (currentRef.current = index),
      onTap: (index) => {
        const station = latest.current.stations[index]
        if (station) latest.current.onActive(station.id)
      },
      onDrag: () => setDragged(true),
    })
    sceneRef.current = scene
    return () => {
      scene.dispose()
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
        <div ref={hostRef} data-no-swipe className="h-72 w-full touch-pan-y select-none sm:h-96" />
      )}

      {!failed && station && (
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-4">
          <div key={label} className="miniature-label flex max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-sm shadow-card">
            <span className="shrink-0 rounded-full bg-rose-deep px-1.5 text-[11px] font-semibold text-white">
              {label === 0 && station.origin ? '起點' : `第 ${label} 站`}
            </span>
            <span aria-hidden="true">{models[label]?.icon ?? '📍'}</span>
            <span className="truncate font-semibold text-rose-deeper">{station.name}</span>
          </div>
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
