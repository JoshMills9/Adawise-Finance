// Onboarding: nobody enters Adawise without a savings goal or circle.
// The backend says so directly: `onboarded` on the session response and GET /me (true once the user
// owns or has joined a goal or circle; pending invites and partner roles don't count).
// Older backends don't send it: then it's worked out from the user's goals as before (a goal with a
// balance, or a completed one), and an unfunded goal is offered to finish rather than redone.
// People who were invited to support someone can skip for this session.
import { api, auth, fromMoney, list } from './api'
import type { ApiGoal } from './adawise'

/** Smallest first deposit (the habit matters more than the amount) */
export const MIN_FIRST_DEPOSIT = 5

export type UnfundedGoal = { id: string; name: string; icon: string; target: number; perPeriod: number; /** Your goal in a circle (never closed for a fresh start) */ inCircle: boolean }

export type OnboardingCheck =
  | { status: 'done' }
  | {
      status: 'needed'
      /** The newest personal goal that never got its first deposit */
      resume?: UnfundedGoal
      /** First name of someone they were invited to support (they may skip) */
      supporting?: string
    }

const DONE_KEY = 'adawise.onboarded'
const SERVER_KEY = 'adawise.onboardedServer'
const SKIP_KEY = 'adawise.onboardingSkipped'
const uid = () => auth.user()?.user_id ?? ''

function readDone(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}') as Record<string, true>
  } catch {
    return {}
  }
}

/** The backend's `onboarded` flag per user; undefined when the backend never sent one */
function readServer(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(SERVER_KEY) ?? '{}') as Record<string, boolean>
  } catch {
    return {}
  }
}

export const onboarding = {
  /** The backend's answer for this user, when it has given one */
  server: (): boolean | undefined => readServer()[uid()],
  /** Has a goal or circle (the backend's flag when known, else remembered per user once seen) */
  isDone: () => onboarding.server() ?? !!readDone()[uid()],
  /** Already onboarded, or skipped as an invited supporter this session */
  passed(): boolean {
    const id = uid()
    if (!id) return false
    if (onboarding.isDone()) return true
    try {
      return sessionStorage.getItem(SKIP_KEY) === id
    } catch {
      return false
    }
  },
  markDone() {
    const id = uid()
    if (!id) return
    forgetCheck()
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify({ ...readDone(), [id]: true }))
      // Once the backend has spoken for this user, keep its flag in step (no refetch needed)
      if (readServer()[id] !== undefined) localStorage.setItem(SERVER_KEY, JSON.stringify({ ...readServer(), [id]: true }))
    } catch {
      /* storage unavailable: checked again next time */
    }
  },
  /** A goal or circle was just created: the backend now counts the user as onboarded (only matters once it sends the flag) */
  markCreated() {
    const id = uid()
    forgetCheck()
    if (!id || readServer()[id] === undefined) return
    try {
      localStorage.setItem(SERVER_KEY, JSON.stringify({ ...readServer(), [id]: true }))
    } catch {
      /* storage unavailable */
    }
  },
  /** Records `onboarded` from the session response or GET /me; a missing field (older backend) changes nothing */
  setFromServer(value: unknown) {
    const id = uid()
    if (!id || typeof value !== 'boolean') return
    // Learning it for the first time is part of a running check; only a change of answer makes a shared one stale
    const prev = readServer()[id]
    if (prev !== undefined && prev !== value) forgetCheck()
    try {
      localStorage.setItem(SERVER_KEY, JSON.stringify({ ...readServer(), [id]: value }))
    } catch {
      /* storage unavailable: falls back to the old check */
    }
  },
  /** Invited supporters only: in for this session; asked again next time */
  skip() {
    forgetCheck()
    try {
      sessionStorage.setItem(SKIP_KEY, uid())
    } catch {
      /* storage unavailable */
    }
  },
}

type InviteRow = { owner_first_name?: string }

/** Invited to support someone (pending invite or already accepted): they may skip */
async function supportingName() {
  const [invites, partnering] = await Promise.all([
    list<InviteRow>('/partner-invites/', {}, 1).catch(() => []),
    list<InviteRow>('/partnering/', {}, 1).catch(() => []),
  ])
  return [...invites, ...partnering].find((r) => r.owner_first_name)?.owner_first_name
}

// The gate and the setup screen (and React's dev double-run) ask at the same moment: share one answer
let shared: { uid: string; at: number; result: Promise<OnboardingCheck> } | null = null
const SHARE_MS = 15_000

export function checkOnboarding(): Promise<OnboardingCheck> {
  const id = uid()
  if (shared && shared.uid === id && Date.now() - shared.at < SHARE_MS) return shared.result
  const result = runCheck()
  shared = { uid: id, at: Date.now(), result }
  result.catch(() => {
    if (shared?.result === result) shared = null
  })
  return result
}

/** Forget a shared answer once something changed it (a goal created, the flag updated, a skip) */
function forgetCheck() {
  shared = null
}

async function runCheck(): Promise<OnboardingCheck> {
  if (onboarding.passed()) return { status: 'done' }
  // Signed in before the backend sent `onboarded` (or the app was reopened): ask GET /me once
  if (onboarding.server() === undefined) {
    const me = await api.get<{ onboarded?: boolean }>('/me').catch(() => null)
    onboarding.setFromServer(me?.onboarded)
  }
  // The backend's flag decides; no goals/circles lookup. (It counts any goal, so there's nothing to resume.)
  if (onboarding.server() === true) return { status: 'done' }
  if (onboarding.server() === false) return { status: 'needed', supporting: await supportingName() }
  // Older backend without the flag: work it out from the goals as before
  const goals = await list<ApiGoal>('/goals/')
  const live = goals.filter((g) => g.status !== 'closed')
  if (live.some((g) => fromMoney(g.balance) > 0 || g.status === 'completed')) {
    onboarding.markDone()
    return { status: 'done' }
  }
  const empty = live
    .filter((g) => g.status === 'active')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const supporting = await supportingName()
  return {
    status: 'needed',
    supporting,
    resume: empty && {
      id: empty.id,
      name: empty.name,
      icon: empty.icon,
      target: fromMoney(empty.target),
      perPeriod: fromMoney(empty.schedule?.amount_per_period),
      inCircle: !!empty.circle_id,
    },
  }
}
