// 代替 re2js（見 vite.config.js）：Firestore 只有 Pipeline 查詢的 like、regexMatch 等文字比對會用到。
// 之後若要用這類查詢，拿掉 vite.config.js 的 alias 即可。
export const RE2JS = {
  compile() {
    throw new Error('沒有打包 re2js，無法使用 Pipeline 的文字比對')
  },
}
