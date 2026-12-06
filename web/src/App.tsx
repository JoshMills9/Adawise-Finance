import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Splash } from './screens/Splash'
import { Onboarding } from './screens/Onboarding'
import { Welcome } from './screens/Welcome'
import { IdentityCheck } from './screens/IdentityCheck'
import { Otp } from './screens/Otp'
import { Home } from './screens/Home'
import { Save } from './screens/Save'
import { Adawise } from './screens/Adawise'
import { NewGoal } from './screens/NewGoal'
import { GoalDetail } from './screens/GoalDetail'
import { NewCircle } from './screens/NewCircle'
import { CircleDetail } from './screens/CircleDetail'
import { RequestDetail, RequestsList } from './screens/Requests'
import { Notifications } from './screens/Notifications'
import { ContributionsList, SupportingList } from './screens/Lists'
import { CirclesTab, GoalsTab, ProfileTab, isAdaTab } from './screens/AdaTabs'
import { Badges } from './screens/Badges'
import { Support } from './screens/Support'
import { Manual } from './screens/Manual'
import { EmergencyPocket } from './screens/EmergencyPocket'
import { Credit } from './screens/Credit'
import { SHOW_EMERGENCY, SHOW_SAVE_ME_LOAN } from './lib/demoData'
import { EmergencyWithdraw } from './screens/Emergency'
import { AdawiseLogin, AdawiseTerms, AdawiseWelcome } from './screens/AdawiseIntro'
import { auth, UNAUTHORIZED_EVENT } from './lib/api'
import { session } from './lib/session'
import { connectionManager } from './realtime'
import { DevIndicator } from './realtime/DevIndicator'
import { BuildStamp, ViewportProbe } from './components/viewportProbe'
import { OnboardingGate } from './components/onboardingGate'
import { StartSaving } from './screens/StartSaving'

/** Adawise screens need the terms accepted, an Adawise session and a funded goal (or circle) */
function Ada({ children }: { children: ReactNode }) {
  if (!session.hasAcceptedAdawiseTerms()) return <Navigate to="/adawise/welcome" replace />
  if (!auth.isSignedIn()) return <Navigate to="/adawise/login" replace />
  return <OnboardingGate>{children}</OnboardingGate>
}

export function App() {
  const location = useLocation()
  const navigate = useNavigate()

  // Start the realtime connection manager once for the whole app
  useEffect(() => {
    connectionManager.start()
    return () => connectionManager.stop()
  }, [])

  // The backend rejected the token: sign in to Adawise again
  useEffect(() => {
    const onExpired = () => navigate('/adawise/login', { replace: true })
    window.addEventListener(UNAUTHORIZED_EVENT, onExpired)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onExpired)
  }, [navigate])

  return (
    // Phone-width column: full screen on mobile, centred "device" on desktop
    <div id="app-shell" className="app-shell fixed inset-y-0 left-1/2 w-full max-w-[430px] -translate-x-1/2 overflow-hidden bg-white shadow-[0_0_40px_rgba(0,0,0,0.12)]">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          // Switching between Adawise tabs swaps in place; everything else slides
          key={isAdaTab(location.pathname) ? 'adawise-tabs' : location.pathname}
          data-scroll-root
          className="absolute inset-0 overflow-y-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          <Routes location={location}>
            <Route path="/" element={<Splash />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/welcome" element={<Welcome />} />
            <Route path="/verify" element={<IdentityCheck />} />
            <Route path="/otp" element={<Otp />} />
            <Route path="/home" element={<Home />} />
            <Route path="/save" element={<Save />} />
            <Route path="/adawise/welcome" element={<AdawiseWelcome />} />
            <Route path="/adawise/terms" element={<AdawiseTerms />} />
            <Route path="/adawise/login" element={<AdawiseLogin />} />
            <Route path="/adawise" element={<Ada><Adawise /></Ada>} />
            <Route path="/adawise/start" element={<Ada><StartSaving /></Ada>} />
            <Route path="/adawise/new-goal" element={<Ada><NewGoal /></Ada>} />
            <Route path="/adawise/goal/:id" element={<Ada><GoalDetail /></Ada>} />
            <Route path="/adawise/goal/:id/emergency" element={SHOW_EMERGENCY ? <Ada><EmergencyWithdraw /></Ada> : <Navigate to="/adawise" replace />} />
            <Route path="/adawise/new-circle" element={<Ada><NewCircle /></Ada>} />
            <Route path="/adawise/circle/:id" element={<Ada><CircleDetail /></Ada>} />
            <Route path="/adawise/requests" element={<Ada><RequestsList /></Ada>} />
            <Route path="/adawise/requests/:id" element={<Ada><RequestDetail /></Ada>} />
            <Route path="/adawise/notifications" element={<Ada><Notifications /></Ada>} />
            <Route path="/adawise/goals" element={<Ada><GoalsTab /></Ada>} />
            <Route path="/adawise/circles" element={<Ada><CirclesTab /></Ada>} />
            <Route path="/adawise/profile" element={<Ada><ProfileTab /></Ada>} />
            <Route path="/adawise/badges" element={<Ada><Badges /></Ada>} />
            <Route path="/adawise/support" element={<Ada><Support /></Ada>} />
            <Route path="/adawise/manual" element={<Ada><Manual /></Ada>} />
            <Route path="/adawise/pocket" element={SHOW_EMERGENCY ? <Ada><EmergencyPocket /></Ada> : <Navigate to="/adawise" replace />} />
            <Route path="/adawise/loan" element={SHOW_SAVE_ME_LOAN ? <Ada><Credit /></Ada> : <Navigate to="/adawise" replace />} />
            <Route path="/adawise/contributions" element={<Ada><ContributionsList /></Ada>} />
            <Route path="/adawise/supporting" element={<Ada><SupportingList /></Ada>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </motion.div>
      </AnimatePresence>
      {import.meta.env.DEV && <DevIndicator />}
      {/* Temporary iOS viewport diagnostics — remove once chat-shell keyboard
          behaviour is confirmed. BuildStamp's overlay shows only in dev or with
          ?build=1 (always exposes the stamp via console/window/meta); ViewportProbe
          is inert unless the URL carries ?vvdebug=1. */}
      <BuildStamp />
      <ViewportProbe />
    </div>
  )
}
