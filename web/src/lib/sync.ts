// What to fetch, and when. One place for:
//  - how long each kind of data stays fresh (screens show cached data at once and refetch only when stale)
//  - sharing in-flight refreshes (two callers asking for the same thing get one request)
//  - which data each user action and each realtime event changes (refresh only that, never everything)
// The fetchers themselves live in adawise.ts and register here, so this file has no imports from it.

export type Resource =
  | 'goals' // GET /goals/ (the list: home, Goals tab, totals)
  | 'wallet' // GET /wallet/ + /wallet/transactions/ + /home/
  | 'circles' // GET /circles/ + each /circles/{id}/ (Circles tab cards)
  | 'circleInvites' // GET /circle-invites/
  | 'notices' // GET /notifications/
  | 'saveme' // GET /saveme/status/
  | 'badges' // GET /badges/
  | 'profile' // GET /profile/
  | 'me' // GET /me (preferences, onboarded)
  | 'pocket' // GET /emergency/
  | 'supporting' // GET /partnering/
  | 'goalDetail' // one goal + its activity + milestones (goal screen on open)
  | 'goal' // one goal + its activity (after money moves on it)
  | 'goalInfo' // one goal only (partners changed)
  | 'circle' // one circle + its feed + your goal in it (circle screen, after money moves)
  | 'circleInfo' // one circle + your goal in it, no feed (members/invites changed)

export type Ids = { goalId?: string; circleId?: string }

const SECOND = 1_000
const MINUTE = 60 * SECOND

/** How long fetched data counts as fresh. Navigating between tabs never refetches inside these windows. */
export const MAX_AGE: Record<Resource, number> = {
  wallet: 30 * SECOND,
  goals: 30 * SECOND,
  notices: 30 * SECOND,
  goalDetail: 30 * SECOND,
  goal: 30 * SECOND,
  goalInfo: 30 * SECOND,
  circle: 30 * SECOND,
  circleInfo: 30 * SECOND,
  circles: MINUTE,
  circleInvites: MINUTE,
  pocket: 5 * MINUTE,
  saveme: 5 * MINUTE,
  badges: 10 * MINUTE,
  profile: 10 * MINUTE,
  me: 10 * MINUTE,
  supporting: 10 * MINUTE,
}

/** A fuller fetch also counts as a fresh lighter one (the goal screen's load covers the goal's info) */
const COVERS: Partial<Record<Resource, Resource[]>> = {
  goalDetail: ['goal', 'goalInfo'],
  goal: ['goalInfo'],
  circle: ['circleInfo'],
}

/**
 * Which data each user action changes. After the action succeeds, exactly these are refetched.
 * `pocketIfSlice`: the emergency pocket, only when the goal sends it a safety slice.
 */
export const AFFECTS = {
  'goal.contribution': ['goal', 'wallet', 'pocketIfSlice'],
  'goal.withdrawal': ['goal', 'wallet'],
  'circle.contribution': ['circle', 'wallet', 'pocketIfSlice'],
  'circle.withdrawal': ['circle', 'wallet'],
  'available.withdrawal': ['goals', 'wallet', 'circlesTouched'],
  'pocket.withdrawal': ['pocket', 'wallet'],
  'wallet.deposit': ['wallet'],
  'wallet.withdrawal': ['wallet'],
  'goal.partners': ['goalInfo'], // invite, edit, resend, remove a partner
  'circle.members': ['circleInfo'], // invite, edit, cancel a circle invite
  'circle.leave': ['goals'], // your savings move into a personal goal
  'circle.accept': [], // the accept response is the circle; its goal stays under the circle
  'circle.create': [], // the create response is the circle
  'goal.create': [], // the create response is the goal
  'goal.close': [], // only an empty goal closes, so no balances change
} as const satisfies Record<string, readonly (Resource | 'pocketIfSlice' | 'circlesTouched')[]>

export type Action = keyof typeof AFFECTS

/**
 * Which data each realtime event changes (other people or the server acted).
 * Payment events arrive right after the action's own refresh, so they only refetch what's older than EVENT_GRACE.
 */
export const EVENT_AFFECTS: Record<string, readonly (Resource | 'pocketIfSlice')[]> = {
  'payment.settled': ['wallet', 'goal', 'pocketIfSlice'], // or 'circle' when the payment was for a circle
  'payment.failed': ['wallet'],
  'notification.new': [], // the event carries the notice and the unread count
  'saveme.requested': ['saveme'],
  'saveme.approved': ['saveme'], // the money follows as payment.settled
  'saveme.declined': ['saveme'],
  'saveme.closed': ['saveme'],
  'partner.invite.accepted': ['goalInfo'],
  'partner.invite.declined': ['goalInfo'],
  'circle.member.joined': ['circleInfo'],
  'circle.contribution': ['circle'],
}

/** Payment events skip a refetch when the same data was refreshed this recently (the action already did it) */
export const EVENT_GRACE = 10 * SECOND

/** On (re)connecting the socket: events may have been missed, so refetch what the main screens show */
export const ON_CONNECT: Resource[] = ['wallet', 'goals', 'notices']

/* ---------- freshness + in-flight sharing ---------- */

type Fetcher = (ids: Ids) => Promise<void>
let fetchers: Partial<Record<Resource, Fetcher>> = {}

/** adawise.ts hands over its fetchers once at load */
export function registerFetchers(f: Partial<Record<Resource, Fetcher>>) {
  fetchers = { ...fetchers, ...f }
}

const keyOf = (r: Resource, ids: Ids = {}) => `${r}:${ids.goalId ?? ''}:${ids.circleId ?? ''}`
const fetchedAt = new Map<string, number>()
const inFlight = new Map<string, Promise<void>>()

/** Record fresh data that arrived another way (e.g. a mutation's response body) */
export function markFresh(r: Resource, ids: Ids = {}) {
  const now = Date.now()
  fetchedAt.set(keyOf(r, ids), now)
  for (const c of COVERS[r] ?? []) fetchedAt.set(keyOf(c, ids), now)
}

/** Forget freshness (sign-out, or data known to be out of date) */
export function invalidate(r?: Resource, ids?: Ids) {
  if (!r) return fetchedAt.clear()
  fetchedAt.delete(keyOf(r, ids))
}

const ageOf = (r: Resource, ids: Ids) => Date.now() - (fetchedAt.get(keyOf(r, ids)) ?? 0)

/**
 * Fetch one resource. `maxAge`: skip when it was fetched more recently than this (default: its MAX_AGE).
 * Pass `maxAge: 0` to always fetch. Identical calls already running share one request.
 */
export function refresh(r: Resource, ids: Ids = {}, { maxAge = MAX_AGE[r] }: { maxAge?: number } = {}): Promise<void> {
  const key = keyOf(r, ids)
  const running = inFlight.get(key)
  if (running) return running
  if (maxAge > 0 && ageOf(r, ids) < maxAge) return Promise.resolve()
  const fetcher = fetchers[r]
  if (!fetcher) return Promise.resolve()
  const p = fetcher(ids)
    .then(() => markFresh(r, ids))
    .finally(() => inFlight.delete(key))
  inFlight.set(key, p)
  return p
}

/** For screens on mount: refresh whatever is stale, in parallel; never throws (cached data stays on screen) */
export function ensure(list: Resource[], ids: Ids = {}): Promise<void> {
  return Promise.allSettled(list.map((r) => refresh(r, ids))).then(() => undefined)
}

/** Same as ensure, but reports the first failure (for screens that show an error when nothing is cached) */
export async function ensureOrThrow(list: Resource[], ids: Ids = {}): Promise<void> {
  const results = await Promise.allSettled(list.map((r) => refresh(r, ids)))
  const failed = results.find((x) => x.status === 'rejected')
  if (failed) throw failed.reason
}

/* ---------- after actions and events ---------- */

type Extra = { slice?: boolean; circlesTouched?: string[] }

function expand(items: readonly string[], ids: Ids, extra: Extra): { r: Resource; ids: Ids }[] {
  const out: { r: Resource; ids: Ids }[] = []
  for (const item of items) {
    if (item === 'pocketIfSlice') {
      if (extra.slice) out.push({ r: 'pocket', ids: {} })
    } else if (item === 'circlesTouched') {
      for (const circleId of extra.circlesTouched ?? []) out.push({ r: 'circle', ids: { circleId } })
    } else {
      const r = item as Resource
      // Per-item resources take their id; lists don't
      const own = r.startsWith('goal') && r !== 'goals' ? { goalId: ids.goalId } : r.startsWith('circle') && r !== 'circles' && r !== 'circleInvites' ? { circleId: ids.circleId } : {}
      if (Object.values(own).some((v) => !v) && Object.keys(own).length) continue // no id: nothing to refresh
      out.push({ r, ids: own })
    }
  }
  return out
}

/** After a successful action: refetch exactly the data it changed, in parallel */
export async function refreshAfter(action: Action, ids: Ids = {}, extra: Extra = {}): Promise<void> {
  const jobs = expand(AFFECTS[action], ids, extra)
  await Promise.all(jobs.map((j) => refresh(j.r, j.ids, { maxAge: 0 })))
}

/** After a realtime event: refetch what it changed, skipping anything refreshed in the last EVENT_GRACE */
export function refreshForEvent(type: string, ids: Ids = {}, extra: Extra = {}): Promise<void> {
  const items = EVENT_AFFECTS[type] ?? []
  // A payment for a circle refreshes the circle, not the member's hidden goal
  const mapped = ids.circleId ? items.map((i) => (i === 'goal' ? 'circle' : i)) : items
  const jobs = expand(mapped, ids, extra)
  // Payment events follow the user's own action, which already refreshed; anything else is news
  const maxAge = type.startsWith('payment.') ? EVENT_GRACE : 0
  return Promise.allSettled(jobs.map((j) => refresh(j.r, j.ids, { maxAge }))).then(() => undefined)
}
