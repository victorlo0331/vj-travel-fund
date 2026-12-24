// 背景執行緒：收到模型 key 就組裝，完成後把陣列移交給主畫面（modelLoader.js）
import { bakeModel, buffersOf } from './modelBaking.js'

self.onmessage = ({ data: key }) => {
  try {
    const model = bakeModel(key)
    self.postMessage({ key, model }, buffersOf(model))
  } catch (cause) {
    self.postMessage({ key, error: String(cause?.stack ?? cause) })
  }
}
