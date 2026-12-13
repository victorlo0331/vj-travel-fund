import { initializeApp } from 'firebase/app'
import { ReCaptchaEnterpriseProvider, initializeAppCheck, onTokenChanged } from 'firebase/app-check'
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

// App Check：Firebase AI Logic 開啟了強制驗證，網頁需以 reCAPTCHA Enterprise 取得 App Check 權杖才能呼叫 Gemini。
// 這是公開的 reCAPTCHA 網站金鑰（不是密鑰），對應 Firebase Console → App Check 登記的網頁應用程式。
const RECAPTCHA_ENTERPRISE_SITE_KEY = '6Ldht0YuAAAAAHUwGboJaKUdfH58Xp2BkTE-2Ao2'
export const appCheck =
  typeof window !== 'undefined'
    ? initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_ENTERPRISE_SITE_KEY), isTokenAutoRefreshEnabled: true })
    : null

// 第一次取得 App Check 權杖失敗時的真正原因。之後 SDK 只會回報 appCheck/throttled（重新整理頁面才會重試），所以先記下來方便排查。
export const appCheckFailure = { error: null }
if (appCheck) {
  onTokenChanged(
    appCheck,
    () => {
      appCheckFailure.error = null
    },
    (error) => {
      appCheckFailure.error ??= error
      console.error('[App Check] 取得權杖失敗（第一次）：', error?.code, error?.message, error?.customData ?? '')
    },
  )
}

export const auth = getAuth(app)
auth.languageCode = 'zh-TW'
export const db = getFirestore(app)
// Firestore REST 位址，只用於關閉視窗時送出離線狀態
export const documentsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`
