// 微縮模型的背景組裝佇列：一次組裝一種，微縮導覽與收藏櫃共用
// 組裝一種要零點幾秒到幾秒，放在主執行緒會卡住整個畫面，所以交給背景執行緒（modelWorker.js）；不支援時才退回主執行緒
const KEEP = 16 // 最多留著幾種組裝好的模型，再多就丟掉最久沒用的（手機記憶體有限）
const ready = new Map() // key → 組裝好的模型（最近用過的排在最後）
const waiting = new Map() // key → { promise, resolve, reject }
let queue = []
let busy = null
let worker = null
let broken = false

function finish(key, model, error) {
  const job = waiting.get(key)
  waiting.delete(key)
  busy = null
  if (model) {
    ready.set(key, model)
    if (ready.size > KEEP) ready.delete(ready.keys().next().value)
    job?.resolve(model)
  } else job?.reject(error)
  next()
}

async function bakeHere(key) {
  try {
    const { bakeModel } = await import('./modelBaking.js')
    finish(key, bakeModel(key))
  } catch (cause) {
    finish(key, null, cause)
  }
}

function openWorker() {
  try {
    const opened = new Worker(new URL('./modelWorker.js', import.meta.url), { type: 'module' })
    opened.onmessage = ({ data }) => finish(data.key, data.model, data.error && new Error(data.error))
    // 背景執行緒開不起來：這次和之後都改在主執行緒組裝
    opened.onerror = (event) => {
      console.warn('[微縮模型] 背景組裝無法使用，改在主畫面組裝：', event.message)
      broken = true
      worker = null
      opened.terminate()
      if (busy) bakeHere(busy)
    }
    return opened
  } catch (cause) {
    console.warn('[微縮模型] 背景組裝無法使用，改在主畫面組裝：', cause)
    broken = true
    return null
  }
}

function next() {
  if (busy || !queue.length) return
  busy = queue.shift()
  if (!broken) worker ??= openWorker()
  if (worker) worker.postMessage(busy)
  else bakeHere(busy)
}

// urgent：畫面正在等的模型排到最前面，預先準備的排在後面
export function loadModel(key, urgent = false) {
  if (ready.has(key)) {
    const model = ready.get(key)
    ready.delete(key)
    ready.set(key, model)
    return Promise.resolve(model)
  }
  if (!waiting.has(key)) {
    const job = {}
    job.promise = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }))
    waiting.set(key, job)
    queue.push(key)
  }
  if (urgent && queue.includes(key)) queue = [key, ...queue.filter((other) => other !== key)]
  next()
  return waiting.get(key).promise
}
