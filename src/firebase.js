import { initializeApp } from 'firebase/app'
import { ReCaptchaEnterpriseProvider, ReCaptchaV3Provider, initializeAppCheck } from 'firebase/app-check'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

// 這些是可公開的網頁設定，不是密鑰；資料由 firestore.rules 保護。
const firebaseConfig = {
  apiKey: 'AIzaSyBVJCnhPf3h84linI2nrOokZTyVbur1Brs',
  authDomain: 'vj-travel-fund.firebaseapp.com',
  projectId: 'vj-travel-fund',
  storageBucket: 'vj-travel-fund.firebasestorage.app',
  messagingSenderId: '550534673141',
  appId: '1:550534673141:web:512331ee7c98eceb1d4bbc',
  measurementId: 'G-N9V3JJVPR2',
}

export const app = initializeApp(firebaseConfig)

// App Check：Firebase AI Logic 開啟強制驗證時必須設定。填入 Firebase Console → App Check 登記的 reCAPTCHA 網站金鑰
// （公開的網站金鑰，不是密鑰），provider 為 'enterprise'（reCAPTCHA Enterprise）或 'v3'（reCAPTCHA v3）。
// 金鑰留空時不啟用，AI 智慧規劃會改用智慧整理。
const APP_CHECK = { provider: 'enterprise', siteKey: '' }
export const appCheckEnabled = Boolean(APP_CHECK.siteKey) && typeof window !== 'undefined'
if (appCheckEnabled) {
  const Provider = APP_CHECK.provider === 'v3' ? ReCaptchaV3Provider : ReCaptchaEnterpriseProvider
  initializeAppCheck(app, { provider: new Provider(APP_CHECK.siteKey), isTokenAutoRefreshEnabled: true })
}

export const auth = getAuth(app)
auth.languageCode = 'zh-TW'
export const db = getFirestore(app)
// Firestore REST 位址，只用於關閉視窗時送出離線狀態
export const documentsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`
