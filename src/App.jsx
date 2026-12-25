import { BlockedScreen, LoadingScreen, LoginScreen, SessionErrorScreen } from './components/AuthScreens.jsx'
import Dashboard from './components/Dashboard.jsx'
import RoleScreen from './components/RoleScreen.jsx'
import UpdateBanner from './components/UpdateBanner.jsx'
import { useSplashEnd } from './lib/splash.js'
import { useSession } from './lib/useSession.js'

function Screen() {
  const { session, refresh } = useSession()

  switch (session.status) {
    case 'loading':
      return <LoadingScreen />
    case 'signedOut':
      return <LoginScreen />
    case 'blocked':
      return <BlockedScreen email={session.user.email} cause={session.cause} />
    case 'error':
      return <SessionErrorScreen cause={session.cause} onRetry={refresh} />
    case 'needsRole':
      return <RoleScreen user={session.user} onDone={refresh} />
    default:
      return <Dashboard user={session.user} role={session.role} />
  }
}

export default function App() {
  useSplashEnd()
  return (
    <>
      <Screen />
      <UpdateBanner />
    </>
  )
}
