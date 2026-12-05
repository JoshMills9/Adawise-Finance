// Keeps Adawise closed until the user has a goal (or circle) with money in it; see lib/onboarding.
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Processing } from './ada'
import { checkOnboarding, onboarding } from '../lib/onboarding'

// Screens that are part of getting started (a circle opens on its own page once created)
const OPEN = [/^\/adawise\/start$/, /^\/adawise\/new-circle$/, /^\/adawise\/circle\//]

export function OnboardingGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const open = OPEN.some((r) => r.test(pathname)) || onboarding.passed()
  // The backend's `onboarded` flag (from sign-in or GET /me) decides with no request at all
  const known = onboarding.server() === false
  const [state, setState] = useState<'checking' | 'ok' | 'needed'>(open ? 'ok' : known ? 'needed' : 'checking')

  useEffect(() => {
    if (open) return setState('ok')
    if (onboarding.server() === false) return setState('needed')
    let live = true
    setState('checking')
    checkOnboarding().then(
      (c) => live && setState(c.status === 'done' ? 'ok' : 'needed'),
      () => live && setState('ok'), // can't tell (offline, server trouble): don't lock anyone out
    )
    return () => {
      live = false
    }
  }, [open, pathname])

  if (state === 'needed') return <Navigate to="/adawise/start" replace />
  if (state === 'checking') {
    return (
      <div className="font-ada flex h-full items-center justify-center bg-[#f4f6f7]">
        <Processing title="Opening Adawise…" subtitle="Getting the latest from Adawise" />
      </div>
    )
  }
  return children
}
