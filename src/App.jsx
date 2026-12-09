import { BlockedScreen, LoadingScreen, LoginScreen, SessionErrorScreen } from './components/AuthScreens.jsx'
import Dashboard from './components/Dashboard.jsx'
import { useSession } from './lib/useSession.js'
import { signOut } from './services/auth.js'

export default function App() {
  const { session, retry } = useSession()

  switch (session.status) {
    case 'loading':
      return <LoadingScreen />
    case 'signedOut':
      return <LoginScreen />
    case 'blocked':
      return <BlockedScreen email={session.email} cause={session.cause} />
    case 'error':
      return <SessionErrorScreen cause={session.cause} onRetry={retry} />
    default:
      return <Dashboard role={session.role} onSignOut={signOut} />
  }
}
