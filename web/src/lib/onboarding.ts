// Onboarding: nobody enters Adawise without a savings goal (or circle) that has money in it.
// Worked out from the user's goals: a goal with a balance, or one that was completed, means they're in.
// An unfunded goal or circle (its first deposit failed or was abandoned) is offered to finish, not redone.
// People who were invited to support someone can skip for this session.
import { auth, fromMoney, list } from './api'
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
const SKIP_KEY = 'adawise.onboardingSkipped'
const uid = () => auth.user()?.user_id ?? ''

function readDone(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}') as Record<string, true>
  } catch {
    return {}
  }
}

export const onboarding = {
  /** Has a funded goal or circle (remembered per user once seen) */
  isDone: () => !!readDone()[uid()],
  /** Already onboarded (remembered per user), or skipped as an invited supporter this session */
  passed(): boolean {
    const id = uid()
    if (!id) return false
    if (readDone()[id]) return true
    try {
      return sessionStorage.getItem(SKIP_KEY) === id
    } catch {
      return false
    }
  },
  markDone() {
    const id = uid()
    if (!id) return
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify({ ...readDone(), [id]: true }))
    } catch {
      /* storage unavailable: checked again next time */
    }
  },
  /** Invited supporters only: in for this session; asked again next time */
  skip() {
    try {
      sessionStorage.setItem(SKIP_KEY, uid())
    } catch {
      /* storage unavailable */
    }
  },
}

type InviteRow = { owner_first_name?: string }

export async function checkOnboarding(): Promise<OnboardingCheck> {
  if (onboarding.passed()) return { status: 'done' }
  const goals = await list<ApiGoal>('/goals/')
  const live = goals.filter((g) => g.status !== 'closed')
  if (live.some((g) => fromMoney(g.balance) > 0 || g.status === 'completed')) {
    onboarding.markDone()
    return { status: 'done' }
  }
  const empty = live
    .filter((g) => g.status === 'active')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  // Invited to support someone (pending invite or already accepted): they may skip
  const [invites, partnering] = await Promise.all([
    list<InviteRow>('/partner-invites/', {}, 1).catch(() => []),
    list<InviteRow>('/partnering/', {}, 1).catch(() => []),
  ])
  const supporting = [...invites, ...partnering].find((r) => r.owner_first_name)?.owner_first_name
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
