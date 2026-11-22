// Emergency protection: a safety slice of each contribution fills one emergency pocket per user,
// and each goal allows one emergency withdrawal after a 24-hour cooling-off.
//
// - The pocket lives on the server (GET/PATCH /emergency, POST /emergency/withdraw). The server
//   moves each goal's safety slice (goal.safety_slice_percent) into it after every contribution.
// - The goal part of an emergency withdrawal has no endpoint yet (the server enforces lock rules),
//   so declarations and the cooling-off are kept on this device and the goal's money doesn't move.
import { auth } from './api'
import type { Frequency, Goal } from './demoData'
import { createStore, usePocketState } from './goalStore'

export const EMERGENCY = {
  /** Until GET /emergency loads */
  defaultCap: 500,
  capOptions: [500, 1000, 1500, 2000] as const,
  /** Product minimum for the picker (the API allows GHS 10 to 10,000) */
  minCap: 500,
  maxCap: 10_000,
  /** Until GET /emergency loads */
  slices: [5, 10, 15, 20],
  defaultSlice: 10,
  coolingHours: 24,
}

export type Emergency = {
  goalId: string
  /** From the goal (on top of what the pocket covered) */
  amount: number
  fromPocket: number
  declaredAt: number
  readyAt: number
  status: 'cooling' | 'released' | 'cancelled'
  tellPartners: boolean
  /** Optional plan to rebuild what was taken: extra per period, for N periods */
  topUp?: { extra: number; periods: number }
}

type State = {
  /** One emergency per goal, ever (cancelled ones don't count) */
  emergencies: Record<string, Emergency>
}
const EMPTY: State = { emergencies: {} }

const store = createStore<Record<string, State>>('adawise.emergency', {}, (raw) => {
  // Older demo data also held the pocket, limit and slices on the device; only emergencies are kept now
  const out: Record<string, State> = {}
  for (const [k, v] of Object.entries((raw ?? {}) as Record<string, Partial<State>>)) out[k] = { emergencies: v?.emergencies ?? {} }
  return out
})
const owner = () => auth.user()?.user_id ?? 'guest'
const mine = () => store.get()[owner()] ?? EMPTY
const save = (patch: Partial<State>) => store.set({ ...store.get(), [owner()]: { ...mine(), ...patch } })

/* ---------- reads ---------- */

export const useEmergencyState = () => store.useValue()[owner()] ?? EMPTY

/** The pocket as the server reports it; `cap` is the user's limit (the API's buffer) */
export function usePocket() {
  const p = usePocketState()
  const balance = p?.balance ?? 0
  const cap = p?.buffer || EMERGENCY.defaultCap
  const room = p ? p.room : Math.max(0, cap - balance)
  return { balance, cap, room, full: room <= 0, defaultSlice: p?.defaultSlice ?? EMERGENCY.defaultSlice }
}

/** Slice percents a goal can pick (without 0, which is the switch being off) */
export function useSliceChoices() {
  const p = usePocketState()
  const choices = p?.sliceChoices.filter((n) => n > 0)
  return choices?.length ? choices : EMERGENCY.slices
}

export const sliceOf = (goal: Goal) => goal.slicePercent ?? 0

/** How much of a contribution the server will send to the pocket (none once it's full) */
export function splitContribution(pct: number, amount: number, room: number) {
  const toPocket = Math.round(Math.max(0, Math.min((amount * pct) / 100, room)) * 100) / 100
  return { toPocket, toGoal: Math.round((amount - toPocket) * 100) / 100 }
}

/* ---------- writes (emergency declarations, on this device) ---------- */

export function declareEmergency(e: Omit<Emergency, 'declaredAt' | 'readyAt' | 'status'>) {
  const now = Date.now()
  const em: Emergency = { ...e, declaredAt: now, readyAt: now + EMERGENCY.coolingHours * 3_600_000, status: 'cooling' }
  save({ emergencies: { ...mine().emergencies, [e.goalId]: em } })
  return em
}

const patchEmergency = (goalId: string, patch: Partial<Emergency>) => {
  const em = mine().emergencies[goalId]
  if (em) save({ emergencies: { ...mine().emergencies, [goalId]: { ...em, ...patch } } })
}

/** Demo only: jump to the end of the cooling-off */
export const skipCoolingOff = (goalId: string) => patchEmergency(goalId, { readyAt: Date.now() })
export const cancelEmergency = (goalId: string) => patchEmergency(goalId, { status: 'cancelled' })
/** Demo only: the goal part isn't paid out (the API keeps locked goals locked) */
export const releaseEmergency = async (goalId: string) => {
  await new Promise((r) => setTimeout(r, 1500))
  patchEmergency(goalId, { status: 'released' })
}

export const resetEmergency = () => store.reset()

/* ---------- plan maths ---------- */

const periodsIn = (months: number, f: Frequency) => (f === 'daily' ? months * 30 : f === 'weekly' ? Math.round((months * 52) / 12) : months)

export function addPeriods(n: number, f: Frequency, from = new Date()) {
  const d = new Date(from)
  if (f === 'daily') d.setDate(d.getDate() + n)
  else if (f === 'weekly') d.setDate(d.getDate() + 7 * n)
  else d.setMonth(d.getMonth() + n)
  return d
}

/**
 * What a safety slice costs this goal. Cautious: assumes only this goal fills the pocket
 * (other goals filling it too would make the delay shorter).
 */
export function sliceTradeOff({ target, perPeriod, months, frequency, pct, pocketNow, cap }: { target: number; perPeriod: number; months: number; frequency: Frequency; pct: number; pocketNow: number; cap: number }) {
  const planned = periodsIn(months, frequency)
  let pocket = pocketNow
  let saved = 0
  let n = 0
  let atPlannedEnd = 0
  while (saved < target && n < planned * 4) {
    n++
    const slice = Math.max(0, Math.min((perPeriod * pct) / 100, cap - pocket))
    pocket += slice
    saved += perPeriod - slice
    if (n === planned) atPlannedEnd = saved
  }
  const base = Math.ceil(target / perPeriod)
  return {
    baseDate: addPeriods(base, frequency),
    sliceDate: addPeriods(n, frequency),
    extraPeriods: Math.max(0, n - base),
    /** Into the pocket over the plan (for the "your pocket gets …" line) */
    toPocket: Math.max(0, pocket - pocketNow),
    /** Time-locked goals unlock on their date regardless: how short they'd be then */
    shortAtEnd: Math.max(0, Math.round(target - (n <= planned ? target : atPlannedEnd))),
  }
}
