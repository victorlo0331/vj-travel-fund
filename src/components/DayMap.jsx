import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './dayMap.css'
import { RIDE_TYPES } from '../lib/rides.js'
import { TRAVEL_MODES, dayRouteUrl, estimateLeg, formatDuration, isSamePlace, navigateUrl } from '../lib/itinerary.js'
import { curve, pathKm, routeLegs } from '../lib/routes.js'
import { isShortMapLink, parseCoords } from '../lib/address.js'

// 當日路線地圖（Leaflet＋Esri 淺灰底圖暖化成奶油色調，免金鑰）。
// stops：依順序的已定位站點 [{ id, label, name, lat, lng, stay?, air?, at?, address?, time?, duration? }]：
// 去程機場（air: 'out'）、住宿（stay：'start' 前一晚住宿、'end' 當晚住宿、'both' 同一家）、各站、回程機場（air: 'back'）。
// 路線：起點（Day 1 為抵達機場或當晚住宿，其他天為前一晚的住宿）→ 各站 → 終點（最後一天為回程機場，其他天回當晚住宿）；
// 道路折線來自 OSRM（src/lib/routes.js），住宿往返畫淡色虛線。
// unlocated：還沒定位的地點 [{ id, name, status }]，可在地圖左上角重新搜尋或修改名稱。

// 路線樣式：同一種線條在整張地圖只代表一種意思
//   move：景點之間的移動（沿真實道路）— 玫瑰紅實線
//   transfer：往返住宿或機場 — 琥珀色虛線（機場段仍標交通時間）
//   sketch：約略示意（跨城或查不到道路，畫成弧線）— 玫瑰紅點線
const LINE_STYLES = {
  move: { color: '#b14660', weight: 4, opacity: 0.92, dash: null, label: '景點移動' },
  transfer: { color: '#d08a4e', weight: 3, opacity: 0.9, dash: '7 7', label: '住宿／機場往返' },
  sketch: { color: '#b14660', weight: 3, opacity: 0.75, dash: '1 7', label: '約略示意', hint: '跨城或查不到道路時的約略路線' },
}
const LEGEND_ORDER = ['move', 'transfer', 'sketch']
const legKind = (from, to, sketch) => (from.stay || to.stay || from.air || to.air ? 'transfer' : sketch ? 'sketch' : 'move')

// 左下角圖例：只列出這天地圖上有出現的線條（預設展開）。點一下收合成只剩線條樣本，再點一下展開
const LegendControl = L.Control.extend({
  onAdd() {
    const container = L.DomUtil.create('button', 'vj-legend')
    container.type = 'button'
    L.DomEvent.disableClickPropagation(container)
    L.DomEvent.disableScrollPropagation(container)
    this._container = container
    this._mini = false
    container.addEventListener('click', () => {
      this._mini = !this._mini
      this.render()
    })
    container.hidden = true
    return container
  },
  update(kinds) {
    this._kinds = kinds
    this.render()
  },
  render() {
    const container = this._container
    const kinds = this._kinds ?? []
    if (!container) return
    container.classList.toggle('vj-legend--mini', this._mini)
    container.setAttribute('aria-expanded', String(!this._mini))
    container.setAttribute('aria-label', `路線圖例：${kinds.map((kind) => LINE_STYLES[kind].label).join('、')}（點一下${this._mini ? '展開' : '收合'}）`)
    container.replaceChildren(
      ...kinds.map((kind) => {
        const style = LINE_STYLES[kind]
        const row = element('span', 'vj-legend__row')
        if (style.hint) row.title = style.hint
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        svg.setAttribute('viewBox', '0 0 24 6')
        svg.setAttribute('aria-hidden', 'true')
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
        for (const [key, value] of Object.entries({
          x1: 2,
          y1: 3,
          x2: 22,
          y2: 3,
          stroke: style.color,
          'stroke-width': Math.min(style.weight, 3.5),
          'stroke-linecap': 'round',
        }))
          line.setAttribute(key, value)
        if (style.dash) line.setAttribute('stroke-dasharray', kind === 'sketch' ? '0.5 5' : '4.5 4')
        svg.append(line)
        row.append(svg, element('span', 'vj-legend__text', style.label))
        return row
      }),
    )
    container.hidden = kinds.length === 0
  },
})

// 標記上的字：住宿 🏨、機場 ✈️、其他為順序編號（只允許數字，避免 HTML 注入）
const badgeOf = (stop) => (stop.stay ? '🏨' : stop.air ? '✈️' : String(Number(stop.label) || ''))
const kindText = (stop) => (stop.stay === 'start' ? '昨晚住宿 · 今早出發' : stop.stay ? '今晚住宿' : stop.air === 'out' ? '✈️ 抵達機場' : stop.air === 'back' ? '✈️ 回程機場' : '')

const pinIcon = (stop, active) =>
  L.divIcon({
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16],
    html: `<span class="vj-pin${stop.stay ? ' vj-pin--stay' : ''}${stop.air ? ' vj-pin--air' : ''}${active ? ' vj-pin--active' : ''}">${badgeOf(stop)}</span>`,
  })

const element = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

// 氣泡內容用 DOM 組成（地點名稱是使用者輸入的文字，不能當 HTML）
function popupContent(stop, engine, mode) {
  const root = element('div')
  const head = element('div', 'vj-pop__head')
  head.append(element('span', 'vj-pop__num', badgeOf(stop)), element('span', 'vj-pop__name', stop.name))
  const meta =
    kindText(stop) ||
    [stop.time && `🕒 ${stop.time} 抵達`, stop.duration && `⌛ 停留 ${formatDuration(stop.duration)}`].filter(Boolean).join(' · ') ||
    '還沒設定時間'
  const where = stop.at && !stop.air ? `🏨 位置同 ${stop.at}` : stop.address ? `📍 ${stop.address}` : ''
  const nav = element('a', 'vj-pop__nav', '導航至此 ↗')
  nav.href = navigateUrl(engine, stop, mode)
  nav.target = '_blank'
  nav.rel = 'noreferrer'
  root.append(head, element('p', 'vj-pop__meta', meta), ...(where ? [element('p', 'vj-pop__meta', where)] : []), nav)
  return root
}

// 折線中點與那裡的前進方向（螢幕角度，Mercator 等角，縮放不影響）
function middleOf(map, path) {
  const points = path.map((latlng) => map.project(latlng, 10))
  const lengths = points.slice(1).map((point, index) => point.distanceTo(points[index]))
  let half = lengths.reduce((sum, length) => sum + length, 0) / 2
  for (const [index, length] of lengths.entries()) {
    if (half <= length || index === lengths.length - 1) {
      const a = points[index]
      const b = points[index + 1]
      const ratio = length ? Math.min(1, half / length) : 0
      const point = L.point(a.x + (b.x - a.x) * ratio, a.y + (b.y - a.y) * ratio)
      return {
        latlng: map.unproject(point, 10),
        angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      }
    }
    half -= length
  }
  return null
}

const legLabel = (angle, text) =>
  L.divIcon({
    className: '',
    iconSize: [0, 0],
    html: `<span class="vj-leg"><span class="vj-leg__arrow" style="transform:rotate(${Math.round(angle)}deg)">➜</span>${text}</span>`,
  })

const shortMinutes = (minutes) => (minutes < 60 ? `${minutes}分` : `${Math.floor(minutes / 60)}時${minutes % 60 ? `${minutes % 60}分` : ''}`)

function UnlocatedBadge({ items, onRetry, onRename, onAddress }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [shortLink, setShortLink] = useState(false)
  const missing = items.filter((item) => item.status !== 'loading').length
  return (
    <div className={`absolute top-2 left-2 z-[1001] ${open ? 'right-2' : 'max-w-[calc(100%-7.5rem)]'}`}>
      <button
        type="button"
        aria-expanded={open}
        className="rounded-full border border-white/90 bg-white/90 px-2.5 py-1 text-left text-[11px] font-medium text-amber-deep shadow-card backdrop-blur-md"
        onClick={() => setOpen((value) => !value)}
      >
        {missing ? `⚠️ ${items.length} 個地點未定位（點此修正）` : `📍 ${items.length} 個地點定位中…`}
      </button>
      {open && (
        <ul className="mt-1.5 max-h-52 space-y-1.5 overflow-y-auto rounded-2xl border border-white/90 bg-white/95 p-2 shadow-lift backdrop-blur-md">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl bg-blush-50/80 p-2 text-xs">
              {editing?.id === item.id ? (
                <form
                  className="space-y-1"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const value = event.currentTarget.elements.value.value.trim()
                    if (editing.field === 'address' && isShortMapLink(value) && !parseCoords(value)) {
                      setShortLink(true)
                      return
                    }
                    if (value) (editing.field === 'address' ? onAddress : onRename)(item.id, value)
                    setShortLink(false)
                    setEditing(null)
                  }}
                >
                  <p className="font-medium break-words text-ink">{editing.field === 'address' ? `📮 ${item.name} 的詳細地址` : '✏️ 修改名稱'}</p>
                  <div className="flex min-w-0 gap-1.5">
                    <input
                      name="value"
                      className="field min-h-8 w-full min-w-0 flex-1 text-xs"
                      defaultValue={editing.field === 'address' ? (item.address ?? '') : item.name}
                      placeholder={editing.field === 'address' ? '地址、經緯度或地圖分享網址' : ''}
                      maxLength={editing.field === 'address' ? 500 : 40}
                      autoFocus
                      aria-label={editing.field === 'address' ? '詳細地址' : '地點名稱'}
                    />
                    <button type="submit" className="btn btn-primary min-h-8 shrink-0 px-2 text-xs">
                      {editing.field === 'address' ? '定位' : '儲存'}
                    </button>
                  </div>
                  {editing.field === 'address' && (
                    <p className="text-[11px] leading-snug text-ink-soft">
                      例如：上海市徐匯區淮海中路1850號。鄉下的村莊地址常常查不到：在 Google 地圖長按那個位置，複製上方的座標（31.2365, 121.4128）貼上最準 🎯 高德地圖的分享網址也可以。
                    </p>
                  )}
                  {editing.field === 'address' && shortLink && (
                    <p className="text-[11px] leading-snug text-expense">這種短網址裡沒有座標，請改貼 Google 地圖長按複製的座標。</p>
                  )}
                </form>
              ) : (
                <>
                  <p className="font-medium break-words text-ink">{item.name}</p>
                  {item.address && <p className="text-[11px] break-words text-ink-soft">📮 {item.address}</p>}
                  <p className="text-[11px] text-ink-soft">
                    {item.status === 'loading' ? '定位中…' : '找不到位置，可以填詳細地址、重新搜尋或改成地圖上的正式名稱'}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="rounded-full bg-linear-to-r from-rose-deep to-blush-300 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-white"
                      onClick={() => {
                        setShortLink(false)
                        setEditing({ id: item.id, field: 'address' })
                      }}
                    >
                      📮 輸入詳細地址定位
                    </button>
                    <button
                      type="button"
                      className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-rose-deep ring-1 ring-blush-200 disabled:opacity-50"
                      disabled={item.status === 'loading'}
                      onClick={() => onRetry(item.id)}
                    >
                      🔍 重新搜尋
                    </button>
                    <button
                      type="button"
                      className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-rose-deep ring-1 ring-blush-200"
                      onClick={() => setEditing({ id: item.id, field: 'name' })}
                    >
                      ✏️ 修改名稱
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function DayMap({ stops, activeId, onActive, engine, mode, unlocated = [], onRetry, onRename, onAddress }) {
  const frameRef = useRef(null)
  const rowRef = useRef(null)
  // 滑鼠拖曳捲動小卡列：移動超過 5px 才算拖曳，放開時不觸發點擊
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef({ moved: false })
  function startDrag(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const row = rowRef.current
    const state = dragRef.current
    state.x = event.clientX
    state.left = row.scrollLeft
    state.moved = false
    const move = (moveEvent) => {
      const dx = moveEvent.clientX - state.x
      if (!state.moved && Math.abs(dx) <= 5) return
      if (!state.moved) {
        state.moved = true
        setDragging(true)
      }
      row.scrollLeft = state.left - dx
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      setDragging(false)
      // 點擊事件在 pointerup 之後才發生，下一輪再清掉拖曳標記
      setTimeout(() => (state.moved = false), 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  // 游標在小卡列上滾動滾輪時改成左右捲動；捲到盡頭就把滾輪還給頁面
  useEffect(() => {
    const row = rowRef.current
    if (!row) return undefined
    const wheel = (event) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      const max = row.scrollWidth - row.clientWidth
      if (max <= 0) return
      const next = Math.min(max, Math.max(0, row.scrollLeft + event.deltaY))
      if (next === row.scrollLeft) return
      event.preventDefault()
      row.scrollLeft = next
    }
    row.addEventListener('wheel', wheel, { passive: false })
    return () => row.removeEventListener('wheel', wheel)
  }, [])
  const mapRef = useRef(null)
  const legendRef = useRef(null)
  const routeLayerRef = useRef(null)
  const markerLayerRef = useRef(null)
  const markersRef = useRef({})
  const fittedRef = useRef('')
  const pathsRef = useRef([])
  const roadFittedRef = useRef('')
  const [roads, setRoads] = useState(null)

  // 住宿的 stay：'start' 前一晚住宿（早上出發）、'end' 當晚住宿（晚上回去）、'both' 同一家
  const places = useMemo(() => stops.filter((stop) => !stop.stay && !stop.air), [stops])
  const start = stops.find((stop) => stop.air === 'out') ?? stops.find((stop) => stop.stay === 'start' || stop.stay === 'both') ?? null
  const finish = stops.find((stop) => stop.air === 'back') ?? stops.find((stop) => stop.stay === 'end' || stop.stay === 'both') ?? null
  // 依序經過的點：前一晚住宿 → 各站 → 當晚住宿
  const sequence = useMemo(() => {
    const list = [start, ...places, finish].filter(Boolean)
    // 去掉連續重複的點（例如沒有景點時，住宿 → 住宿）
    return list.filter((stop, index) => index === 0 || stop !== list[index - 1])
  }, [start, places, finish])
  const routeKey = sequence.map((stop) => `${stop.lat},${stop.lng}`).join(';')

  useEffect(() => {
    const map = L.map(frameRef.current, {
      zoomControl: false,
      attributionControl: true,
      // 滑鼠滾輪（游標在地圖上才縮放地圖，移出即恢復捲動頁面）、雙指縮放、拖曳與雙擊放大都交給地圖
      scrollWheelZoom: true,
      wheelPxPerZoomLevel: 90,
      touchZoom: true,
      dragging: true,
      doubleClickZoom: true,
      boxZoom: false,
      // 以 1/4 級縮放，全覽時路線能貼合畫面
      zoomSnap: 0.25,
      zoomDelta: 0.5,
    })
    L.control.zoom({ position: 'bottomleft' }).addTo(map)
    // 圖例加在縮放按鈕之後：Leaflet 的下方角落會把後加的控制項放在上面，所以圖例在縮放按鈕正上方
    legendRef.current = new LegendControl({ position: 'bottomleft' }).addTo(map)
    map.attributionControl.setPrefix(false)
    // Esri 淺灰底圖（免金鑰；CARTO 底圖已改為需要金鑰），用 .vj-tiles 濾鏡暖化成奶油色調，再疊上地名
    const attribution =
      '© <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · <a href="https://project-osrm.org" target="_blank" rel="noreferrer">OSRM</a>'
    const esri = (name, options) =>
      L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${name}/MapServer/tile/{z}/{y}/{x}`, {
        maxNativeZoom: 16,
        maxZoom: 19,
        ...options,
      })
    esri('World_Light_Gray_Base', { className: 'vj-tiles', attribution }).addTo(map)
    esri('World_Light_Gray_Reference', { className: 'vj-tile-labels' }).addTo(map)
    map.setView([25, 121], 3)
    mapRef.current = map
    routeLayerRef.current = L.layerGroup().addTo(map)
    markerLayerRef.current = L.layerGroup().addTo(map)
    // 容器展開動畫結束後重新計算尺寸
    const timer = setTimeout(() => map.invalidateSize(), 250)
    // 容器尺寸改變（例如切到「行前任務」再切回來，期間地圖被隱藏）時也重新計算
    const resize = new ResizeObserver(() => frameRef.current?.clientWidth && map.invalidateSize())
    resize.observe(frameRef.current)
    return () => {
      clearTimeout(timer)
      resize.disconnect()
      map.remove()
    }
  }, [])

  // 道路折線：先畫弧線，OSRM 回來後換成真實道路
  useEffect(() => {
    let cancelled = false
    setRoads(null)
    if (sequence.length > 1) routeLegs(sequence).then((legs) => !cancelled && setRoads({ key: routeKey, legs }))
    return () => {
      cancelled = true
    }
    // routeKey 已涵蓋 sequence 的座標
  }, [routeKey])

  useEffect(() => {
    const map = mapRef.current
    const layer = routeLayerRef.current
    layer.clearLayers()
    const legs = roads?.key === routeKey ? roads.legs : sequence.slice(1).map((to, index) => ({ path: curve(sequence[index], to) }))
    pathsRef.current = legs.map((leg) => leg.path)
    const loaded = roads?.key === routeKey
    const kinds = new Set()
    legs.forEach(({ path, road }, index) => {
      const from = sequence[index]
      const to = sequence[index + 1]
      // 同一地點（例如住宿與「飯店寄放行李」）不畫線、不算時間
      if (isSamePlace(from, to)) return
      const kind = legKind(from, to, loaded && road === false)
      kinds.add(kind)
      const style = LINE_STYLES[kind]
      // 白色底線讓線條在底圖上更清楚
      L.polyline(path, { color: '#ffffff', weight: style.weight + 4, opacity: kind === 'move' ? 0.9 : 0.6, lineCap: 'round', lineJoin: 'round' }).addTo(layer)
      L.polyline(path, { color: style.color, weight: style.weight, opacity: style.opacity, dashArray: style.dash, lineCap: 'round', lineJoin: 'round' }).addTo(
        layer,
      )
      // 往返住宿不標時間；景點之間、機場段與示意段標上方向與交通時間
      if (from.stay || to.stay) return
      const middle = middleOf(map, path)
      const estimate = estimateLeg(from, to, mode, loaded && road ? pathKm(path) : undefined)
      if (middle)
        L.marker(middle.latlng, {
          icon: legLabel(middle.angle, estimate ? `${estimate.ride ? RIDE_TYPES[estimate.ride.type].icon : TRAVEL_MODES[mode].icon} ${shortMinutes(estimate.minutes)}` : ''),
          interactive: false,
          keyboard: false,
        }).addTo(layer)
    })
    legendRef.current?.update(LEGEND_ORDER.filter((kind) => kinds.has(kind)))
    // 道路第一次畫好時再全覽一次，讓整條路線入鏡
    if (roads?.key === routeKey && roadFittedRef.current !== routeKey) {
      roadFittedRef.current = routeKey
      fitAll()
    }
    // fitAll 只讀取 ref 與 stops
  }, [roads, routeKey, sequence, mode])

  // 標記與氣泡
  useEffect(() => {
    const layer = markerLayerRef.current
    layer.clearLayers()
    markersRef.current = {}
    for (const stop of stops) {
      const marker = L.marker([stop.lat, stop.lng], {
        icon: pinIcon(stop, false),
        title: stop.name,
        keyboard: true,
        zIndexOffset: stop.stay ? 0 : 100,
      })
      marker.bindPopup(() => popupContent(stop, engine, mode), {
        className: 'vj-popup',
        closeButton: false,
        autoPanPaddingTopLeft: [24, 72],
        autoPanPaddingBottomRight: [24, 24],
      })
      marker.on('click', () => onActive?.(stop.id))
      marker.addTo(layer)
      markersRef.current[stop.id] = marker
    }
  }, [stops, engine, mode, onActive])

  function fitAll() {
    if (!stops.length) return
    const bounds = L.latLngBounds(stops.map((stop) => [stop.lat, stop.lng]))
    for (const path of pathsRef.current) for (const point of path) bounds.extend(point)
    // 上方留給工具列與未定位提示
    mapRef.current.fitBounds(bounds, { paddingTopLeft: [36, 64], paddingBottomRight: [36, 52], maxZoom: 15 })
  }

  // 站點組合改變時才重新全覽，避免點標記時畫面跳動
  useEffect(() => {
    const key = stops.map((stop) => `${stop.id}:${stop.lat},${stop.lng}`).join('|')
    if (stops.length && key !== fittedRef.current) {
      fittedRef.current = key
      fitAll()
    }
  })

  useEffect(() => {
    for (const stop of stops) markersRef.current[stop.id]?.setIcon(pinIcon(stop, stop.id === activeId))
    const marker = markersRef.current[activeId]
    if (!marker) return
    if (!mapRef.current.getBounds().pad(-0.1).contains(marker.getLatLng())) mapRef.current.panTo(marker.getLatLng(), { animate: true })
    // 卡片列捲到選中的那張（只捲動卡片列本身）
    const row = rowRef.current
    const card = row?.querySelector(`[data-stop="${CSS.escape(activeId)}"]`)
    if (row && card)
      row.scrollTo({
        left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2,
        behavior: 'smooth',
      })
  }, [activeId, stops])

  function focus(stop) {
    const map = mapRef.current
    const marker = markersRef.current[stop.id]
    if (!marker) return
    onActive?.(stop.id)
    // 讓標記停在畫面偏下的位置，上方留空間給氣泡
    const zoom = Math.max(map.getZoom(), 15)
    const target = map.unproject(map.project(marker.getLatLng(), zoom).subtract([0, map.getSize().y * 0.22]), zoom)
    map.flyTo(target, zoom, { duration: 0.8 })
    map.once('moveend', () => marker.openPopup())
  }

  return (
    <div className="space-y-2">
      {/* isolate：Leaflet 的圖層 z-index 很高，關在自己的堆疊裡，才不會蓋過懸浮導覽列與彈窗 */}
      <div data-no-swipe className="relative isolate h-72 w-full overflow-hidden rounded-2xl border border-white/80 shadow-card sm:h-96">
        {/* touch-none：手指在地圖上的拖曳與雙指縮放全部交給地圖，不讓頁面捲動或整頁縮放搶走 */}
        <div ref={frameRef} className="vj-map h-full w-full touch-none overscroll-contain" />
        <div className="absolute top-2 right-2 z-[1000] flex flex-col items-end gap-1.5">
          <button
            type="button"
            className="rounded-full border border-white/90 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-rose-deeper shadow-card backdrop-blur-md hover:bg-white"
            aria-label="全覽當日路線"
            onClick={fitAll}
          >
            🎯 <span className="sm:hidden">全覽</span>
            <span className="hidden sm:inline">全覽當日路線</span>
          </button>
          {stops.length > 0 && (
            <a
              href={dayRouteUrl(engine, sequence.length > 1 ? sequence : stops, mode)}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-white/90 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-rose-deeper shadow-card backdrop-blur-md hover:bg-white"
              aria-label="用外部地圖開啟整日路線"
            >
              🗺️ <span className="sm:hidden">外部地圖</span>
              <span className="hidden sm:inline">外部地圖開啟整日路線</span>
            </a>
          )}
        </div>
        {unlocated.length > 0 && <UnlocatedBadge items={unlocated} onRetry={onRetry} onRename={onRename} onAddress={onAddress} />}
      </div>

      {/* 已定位站點的橫向小卡列：點一下地圖飛到那裡並打開氣泡 */}
      {/* 滑鼠可以按住左右拖曳、滾輪也會轉成左右捲動；手指維持原生滑動。尾端留白讓最後一張卡片完整滑進畫面 */}
      <div
        ref={rowRef}
        data-no-swipe
        className={`relative flex w-full max-w-full gap-2 -mx-1 -my-2 overflow-x-auto overscroll-x-contain px-2 py-3 pr-6 [scrollbar-width:none] ${
          dragging ? 'cursor-grabbing select-none' : 'cursor-grab'
        }`}
        aria-label="當日地點"
        onPointerDown={startDrag}
        onClickCapture={(event) => {
          // 拖曳放開時不觸發卡片的點擊
          if (!dragRef.current.moved) return
          event.preventDefault()
          event.stopPropagation()
          dragRef.current.moved = false
        }}
        onDragStart={(event) => event.preventDefault()}
      >
        {stops.map((stop) => {
          const active = stop.id === activeId
          return (
            <button
              key={stop.id}
              type="button"
              data-stop={stop.id}
              aria-pressed={active}
              className={`flex min-h-12 w-40 shrink-0 items-center gap-2 rounded-2xl border px-2.5 py-1.5 text-left transition-all duration-300 ${
                active ? 'border-rose-deep/40 bg-white shadow-lift' : 'border-white/80 bg-white/70 shadow-card hover:bg-white'
              }`}
              onClick={() => focus(stop)}
            >
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                  stop.stay || stop.air ? 'bg-linear-to-br from-gold-light to-rose-deeper' : 'bg-linear-to-br from-rose-deep to-blush-300'
                }`}
              >
                {badgeOf(stop)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-ink">{stop.name}</span>
                <span className="block text-[11px] text-ink-soft tabular-nums">{kindText(stop) || (stop.time ? `${stop.time} 抵達` : '還沒設定時間')}</span>
              </span>
            </button>
          )
        })}
        <span aria-hidden="true" className="w-4 shrink-0" />
      </div>
    </div>
  )
}
