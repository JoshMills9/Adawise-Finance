// The goal-creation flow as a conversation. Fills the same `Draft` as the step form, so a
// screen can offer either and switch between them without losing progress. Shared by NewGoal
// and the onboarding wizard.
import { useState } from 'react'
import {
  AdaCard,
  AmountReplySheet,
  PeopleSheet,
  Reply,
  Replies,
  Say,
  type ChatApi,
  type ChatStep,
} from './chat'
import { Option, ReviewRow } from './ada'
import { Glyph } from './goalIcons'
import { SUGGESTIONS, TYPES, type Draft } from './goalSteps'
import { GOAL_TYPE_LABEL, MAX_PARTNERS, SHOW_EMERGENCY, ghs } from '../lib/demoData'
import { EMERGENCY, sliceTradeOff, usePocket, useSliceChoices } from '../lib/emergency'
import { FREQUENCIES, addMonths, amountOf, cleanAmount, contribution, firstName, longDate, perLabel } from '../lib/format'
import type { Contact } from '../lib/goalStore'

/** Parse a typed amount, returning 0 when it isn't a usable number. */
export const typedAmount = (t: string) => amountOf(cleanAmount(t))

/** Interpret a typed yes/no-ish answer. */
export const yesNo = (t: string): boolean | null => {
  const s = t.trim().toLowerCase()
  if (/^(y|yes|yeah|yep|sure|ok|okay|please|on|do)/.test(s)) return true
  if (/^(n|no|nope|nah|off|skip|don)/.test(s)) return false
  return null
}

/** First whole number in the text, within a sensible month range. */
export const parseMonths = (t: string): number | null => {
  const m = t.match(/\d+/)
  if (!m) return null
  const n = parseInt(m[0], 10)
  return n > 0 && n <= 120 ? n : null
}

/** Match a typed frequency to one of the saving frequencies. */
export const matchFrequency = (t: string): Draft['frequency'] | null => {
  const s = t.trim().toLowerCase()
  if (!s) return null
  return FREQUENCIES.find((f) => f.id.startsWith(s) || f.label.toLowerCase().startsWith(s) || f.per.startsWith(s))?.id ?? null
}

/** Match a typed goal type. */
export const matchType = (t: string): Draft['type'] => {
  const s = t.trim().toLowerCase()
  if (s.includes('time')) return 'time-locked'
  if (s.includes('flex')) return 'flexible'
  if (s.includes('goal') || s.includes('lock')) return 'goal-locked'
  return null
}

const GOAL_TARGETS = [500, 1000, 2000, 5000]
const LOCK_PERIODS = [3, 6, 9, 12]
/** Minimum first deposit / first saving to start a goal or circle. */
export const MIN_DEPOSIT = 10

export const nameGlyph = (d: Draft) => (
  <span className="inline-flex items-center gap-[6px]">
    I'm saving for <Glyph name={d.icon} size={16} className="inline-block align-[-2px]" />
    {d.name}
  </span>
)

/* ---------- reply controls that need their own sheet state ---------- */

export function NameReplies({ api }: { api: ChatApi<Draft> }) {
  return (
    <Replies>
      {SUGGESTIONS.slice(0, 3).map((s) => (
        <Reply key={s.name} onClick={() => api.commit({ name: s.name, icon: s.icon })} ariaLabel={s.name === 'School fees' ? 'School fees' : undefined} className="max-[430px]:px-3">
          <Glyph name={s.icon} size={16} className="mr-1 inline-block align-[-2px]" />
          {s.name === 'School fees' ? (
            <>
              <span className="max-[380px]:hidden">School fees</span>
              <span className="hidden max-[380px]:inline">Sch. fees</span>
            </>
          ) : (
            s.name
          )}
        </Reply>
      ))}
    </Replies>
  )
}

export function TargetReplies({ api }: { api: ChatApi<Draft> }) {
  return (
    <Replies>
      {GOAL_TARGETS.slice(0, 3).map((n) => (
        <Reply key={n} onClick={() => api.commit({ target: String(n) })}>
          {ghs(n, 0)}
        </Reply>
      ))}
    </Replies>
  )
}

/** Goal type (how strict the lock is), asked as an ordinary Ada bubble whose option cards are
 *  tappable right in the thread. Once answered the cards stay, with the choice highlighted. */
export function TypeAsk({ api, active }: { api: ChatApi<Draft>; active: boolean }) {
  const target = amountOf(api.d.target)
  return (
    <div className="rounded-[18px] rounded-bl-[6px] bg-white p-3 text-[15px] leading-snug text-ink shadow-[0_2px_10px_rgba(0,0,0,0.05)]">
      <p className="px-1 pb-3 pt-[2px]">How strict should this goal be? You can't change this later.</p>
      <div className="flex flex-col gap-2">
        {TYPES.map((t) => (
          <Option
            key={t.id}
            selected={api.d.type === t.id}
            compact
            disabled={!active && api.d.type !== t.id}
            onClick={() => {
              if (active) api.commit({ type: t.id })
            }}
            icon={t.icon}
            title={t.title}
            desc={t.desc}
            meta={t.id === 'goal-locked' && target > 0 ? `Unlocks at ${ghs(target, 0)}` : t.rule}
          />
        ))}
      </div>
    </div>
  )
}

/** Dock replies for the type step. The cards in the bubble do the picking, so this is empty on
 *  the way forward; when the user taps their past answer to change it, quick chips appear here. */
export function TypeReplies({ api }: { api: ChatApi<Draft> }) {
  if (!api.d.type) return null
  return (
    <Replies center>
      {TYPES.map((t) => (
        <Reply key={t.id} selected={api.d.type === t.id} onClick={() => api.commit({ type: t.id })}>
          {GOAL_TYPE_LABEL[t.id]}
        </Reply>
      ))}
    </Replies>
  )
}

export function EmergencyReplies({ api }: { api: ChatApi<Draft> }) {
  const choices = useSliceChoices()
  return (
    <div className="flex flex-col gap-2">
      <Replies>
        {choices.map((n) => (
          <Reply key={n} selected={api.d.slice === n} onClick={() => api.set({ slice: n })}>
            {n === EMERGENCY.defaultSlice && (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="#f4b740" aria-label="recommended" className="-ml-[2px]">
                <path d="M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7L12 2z" />
              </svg>
            )}
            {n}%
          </Reply>
        ))}
        <Reply selected={api.d.slice === 0} onClick={() => api.set({ slice: 0 })}>No pocket</Reply>
      </Replies>
      <button
        type="button"
        onClick={() => api.commit()}
        className="h-[48px] w-full rounded-full border-2 border-ada text-[15px] font-semibold text-ada transition active:bg-ada-soft"
      >
        Continue
      </button>
    </div>
  )
}

/** Frequency chips that only *preview* the choice (update the draft without advancing); a
 * Continue button confirms. Lets the user compare "you'll save X / week vs / month" first. */
export function FrequencyReplies<D extends { frequency: Draft['frequency'] }>({ api }: { api: ChatApi<D> }) {
  return (
    <div className="flex flex-col gap-2">
      <Replies>
        {FREQUENCIES.map((f) => (
          <Reply key={f.id} selected={api.d.frequency === f.id} onClick={() => api.set({ frequency: f.id } as Partial<D>)}>
            {f.label}
          </Reply>
        ))}
      </Replies>
      <button
        type="button"
        onClick={() => api.commit()}
        className="h-[48px] w-full rounded-full border-2 border-ada text-[15px] font-semibold text-ada transition active:bg-ada-soft"
      >
        Continue
      </button>
    </div>
  )
}

/** The gradient "you'll save X / period … done by {date}" preview card. `doneBy` overrides the
 * finish date (used by the emergency step, where the safety slice pushes the goal later). */
export function PlanPreview({ d, doneBy }: { d: Draft; doneBy?: Date }) {
  const perPeriod = contribution(amountOf(d.target), d.months, d.frequency)
  return (
    <AdaCard>
      <div className="ada-card-gradient p-5 text-white">
        <p className="text-[13px] text-white/70">You'll save</p>
        <p className="mt-1 text-[30px] font-bold leading-tight">
          {ghs(perPeriod, 0)}
          <span className="text-[16px] font-medium text-white/70"> / {perLabel(d.frequency)}</span>
        </p>
        <p className="mt-1 text-[13px] text-white/70">
          for {d.months} months · done by {longDate(doneBy ?? addMonths(d.months))}
        </p>
      </div>
    </AdaCard>
  )
}

/** Shows the goal's finish date adjusted for the chosen safety slice (moves later as % rises). */
export function EmergencyPreview({ d }: { d: Draft }) {
  const pocket = usePocket()
  const perPeriod = contribution(amountOf(d.target), d.months, d.frequency)
  const t = sliceTradeOff({ target: amountOf(d.target), perPeriod, months: d.months, frequency: d.frequency, pct: d.slice, pocketNow: pocket.balance, cap: d.pocketCap ?? pocket.cap })
  const done = d.slice > 0 ? t.sliceDate : addMonths(d.months)
  return (
    <AdaCard>
      <div className="ada-card-gradient p-5 text-white">
        <p className="text-[13px] text-white/70">You'll reach your goal by</p>
        <p className="mt-1 text-[30px] font-bold leading-tight">{longDate(done)}</p>
        <p className="mt-1 text-[13px] text-white/70">
          {d.slice > 0 ? `${d.slice}% set aside · ` : ''}saving {ghs(perPeriod, 0)} / {perLabel(d.frequency)}
        </p>
      </div>
    </AdaCard>
  )
}

export function PartnerReplies({ api }: { api: ChatApi<Draft> }) {
  const [sheet, setSheet] = useState(false)
  const selected: Contact[] = api.d.partners.map((p) => ({ name: p.name, phone: p.phone }))
  return (
    <>
      <div className="flex flex-wrap justify-center gap-2">
        <Reply onClick={() => setSheet(true)}>Add partners</Reply>
        <Reply onClick={() => api.commit({ partners: [] })}>Skip for now</Reply>
      </div>
      <PeopleSheet
        open={sheet}
        title="Add partners"
        subtitle={`Up to ${MAX_PARTNERS} people you trust to cheer you on.`}
        action="Done"
        max={MAX_PARTNERS}
        selected={selected}
        onClose={() => setSheet(false)}
        onDone={(people) => api.commit({ partners: people.map((p) => ({ name: p.name, phone: p.phone, role: 'supporter' })) })}
      />
    </>
  )
}

export function DepositReplies({ api, onPay, label = 'Create goal' }: { api: ChatApi<Draft>; onPay: () => void; label?: string }) {
  const [sheet, setSheet] = useState(false)
  const target = amountOf(api.d.target)
  const perPeriod = contribution(target, api.d.months, api.d.frequency)
  const deposit = amountOf(api.d.deposit)
  const quick = [...new Set([perPeriod, 50, 100])].filter((n) => n >= MIN_DEPOSIT && n <= target)
  const ok = deposit >= MIN_DEPOSIT && deposit <= target
  return (
    <>
      <Replies>
        {quick.map((n) => (
          <Reply key={n} selected={deposit === n} onClick={() => api.set({ deposit: String(n) })}>
            {ghs(n, 0)}
          </Reply>
        ))}
        <Reply selected={deposit > 0 && !quick.includes(deposit)} onClick={() => setSheet(true)}>
          Enter amount →
        </Reply>
      </Replies>
      <div className="mt-3">
        <button
          type="button"
          disabled={!ok}
          onClick={onPay}
          className="h-[54px] w-full rounded-full bg-ada text-[16px] font-semibold text-white transition active:brightness-110 disabled:bg-[#c5d0d1]"
        >
          {deposit > 0 ? `${label} & pay ${ghs(deposit)}` : `Pick a first deposit (min ${ghs(MIN_DEPOSIT, 0)})`}
        </button>
      </div>
      <AmountReplySheet
        open={sheet}
        title="First deposit"
        min={MIN_DEPOSIT}
        max={target}
        hint={`Minimum ${ghs(MIN_DEPOSIT, 0)}, from your MoMo wallet`}
        onClose={() => setSheet(false)}
        onSubmit={(n) => api.set({ deposit: String(n) })}
      />
    </>
  )
}

/* ---------- review card ---------- */

export function ReviewCard({ d }: { d: Draft }) {
  const target = amountOf(d.target)
  const perPeriod = contribution(target, d.months, d.frequency)
  const unlock = d.type === 'flexible' ? 'Anytime' : d.type === 'goal-locked' ? `When you reach ${ghs(target, 0)}` : longDate(addMonths(d.months))
  return (
    <AdaCard>
      <div className="flex items-center gap-3 border-b border-[#eef0f1] p-4">
        <span className="grid size-[46px] place-items-center rounded-[14px] bg-ada-soft text-ada">
          <Glyph name={d.icon} size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[18px] font-bold text-ada-dark">{d.name.trim()}</p>
          <p className="text-[14px] text-muted">Target {ghs(target)}</p>
        </div>
      </div>
      <ReviewRow label="Type" value={GOAL_TYPE_LABEL[d.type!]} />
      <ReviewRow label="Unlocks" value={unlock} />
      <ReviewRow label="Plan" value={`${ghs(perPeriod, 0)} / ${perLabel(d.frequency)} for ${d.months} months`} />
      {SHOW_EMERGENCY && <ReviewRow label="Pocket" value={d.slice ? `${d.slice}% of each payment` : 'Off'} />}
      <ReviewRow label={d.partners.length > 1 ? 'Partners' : 'Partner'} value={d.partners.length ? d.partners.map((p) => firstName(p.name)).join(', ') : 'None'} last />
    </AdaCard>
  )
}

/* ---------- the script ---------- */

export function buildGoalChat({ onPay, skipName, userName }: { onPay: () => void; skipName?: boolean; userName?: string }): ChatStep<Draft>[] {
  const steps: ChatStep<Draft>[] = [
    {
      id: 'name',
      when: () => !skipName,
      ask: () => <Say>Hi{userName ? ` ${userName}` : ''} 👋 Let's set up your goal. What are you saving for?</Say>,
      echo: (d) => nameGlyph(d),
      replies: (api) => <NameReplies api={api} />,
      onText: (t, api) => api.commit({ name: t.slice(0, 30), icon: 'target' }),
      placeholder: 'Type a goal name',
    },
    {
      id: 'target',
      ask: (d) => <Say>Nice{d.name ? `, ${d.name}` : ''}! How much do you want to save in total?</Say>,
      echo: (d) => `My target is ${ghs(amountOf(d.target))}`,
      replies: (api) => <TargetReplies api={api} />,
      onText: (t, api) => {
        const n = typedAmount(t)
        if (n >= 10) api.commit({ target: String(n) })
      },
      placeholder: 'Enter an amount in GHS',
      inputMode: 'decimal',
    },
    {
      id: 'type',
      ask: (_d, api, active) => <TypeAsk api={api} active={active} />,
      echo: (d) => `I'll use a ${GOAL_TYPE_LABEL[d.type!].toLowerCase()} goal`,
      replies: (api) => <TypeReplies api={api} />,
      hideInput: true,
    },
    {
      id: 'lockPeriod',
      when: (d) => d.type === 'time-locked',
      ask: () => <Say>Lock your savings for how long?</Say>,
      echo: (d) => `Lock it for ${d.months} months`,
      replies: (api) => (
        <Replies center>
          {LOCK_PERIODS.map((m) => (
            <Reply key={m} ariaLabel={`${m} months`} selected={api.d.months === m} onClick={() => api.commit({ months: m })}>
              {m} mo
            </Reply>
          ))}
        </Replies>
      ),
      hideInput: true,
    },
    {
      id: 'period',
      when: (d) => d.type !== 'time-locked',
      ask: () => <Say>When do you want to reach it?</Say>,
      echo: (d) => `I want to reach it in ${d.months} months`,
      replies: (api) => (
        <Replies center>
          {LOCK_PERIODS.map((m) => (
            <Reply key={m} ariaLabel={`${m} months`} selected={api.d.months === m} onClick={() => api.commit({ months: m })}>
              {m} mo
            </Reply>
          ))}
        </Replies>
      ),
      hideInput: true,
    },
    {
      id: 'frequency',
      ask: (d) => (
        <div className="flex flex-col gap-2">
          <Say>How often will you save? Tap to compare, then continue.</Say>
          <PlanPreview d={d} />
        </div>
      ),
      echo: (d) => `I'll save ${FREQUENCIES.find((f) => f.id === d.frequency)!.label.toLowerCase()}`,
      replies: (api) => <FrequencyReplies api={api} />,
      hideInput: true,
    },
    {
      id: 'emergency',
      when: () => SHOW_EMERGENCY,
      ask: (d) => (
        <div className="flex flex-col gap-2">
          <Say>Want to put a slice of each payment into an emergency pocket you can use any time life happens?</Say>
          <EmergencyPreview d={d} />
        </div>
      ),
      echo: (d) => (d.slice ? `Put ${d.slice}% into my emergency pocket` : 'No emergency pocket for me'),
      replies: (api) => <EmergencyReplies api={api} />,
      hideInput: true,
    },
    {
      id: 'partners',
      ask: () => <Say>Add accountability partners to cheer you on? Optional, but you're more likely to succeed.</Say>,
      echo: (d) => (d.partners.length ? `I'm saving with ${d.partners.map((p) => firstName(p.name)).join(', ')}` : 'Just me for now'),
      replies: (api) => <PartnerReplies api={api} />,
      hideInput: true,
    },
    {
      id: 'review',
      fullBleed: true,
      ask: (d) => (
        <div className="flex flex-col gap-2">
          <Say>Here's your goal. Make your first deposit to start it.</Say>
          <ReviewCard d={d} />
        </div>
      ),
      replies: (api) => <DepositReplies api={api} onPay={onPay} />,
      hideInput: true,
    },
  ]
  return steps
}
