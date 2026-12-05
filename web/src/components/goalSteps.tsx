// Shared step components for the goal-creation flow (NewGoal and StartSaving).
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { PartnerGuideLink } from './partnerGuide'
import { RelationshipPicker } from './editInvite'
import { ClockIcon, DropletIcon, LockIcon } from './icons'
import { GOAL_TYPE_LABEL, MAX_PARTNERS, SHOW_EMERGENCY, ghs, type Relationship, type Goal, type GoalType } from '../lib/demoData'
import { EMERGENCY, sliceTradeOff, usePocket, useSliceChoices } from '../lib/emergency'
import { PocketCapPicker } from './pocket'
import {
  type Icon,
  Check,
  Chip,
  DEMO_WALLET,
  EditLink,
  Field,
  Note,
  Option,
  PeriodChips,
  PrimaryButton,
  ReviewRow,
  StepTitle,
  SuccessRow,
  ToggleRow,
} from './ada'
import { FREQUENCIES, addMonths, amountOf, cleanAmount, firstName, initials, localPhone, longDate, toE164 } from '../lib/format'
import { AddContact, EditContactSheet, SaveTogetherLink } from './contacts'
import { useContacts } from '../lib/goalStore'
import { Glyph } from './goalIcons'

/* ---------- types ---------- */

export type Role = 'saver' | 'supporter'
export type DraftPartner = { name: string; phone: string; role: Role | null; relationship?: Relationship }
export type Draft = {
  icon: string
  name: string
  target: string
  type: GoalType | null
  months: number
  frequency: (typeof FREQUENCIES)[number]['id']
  autoSave: boolean
  reminders: boolean
  earnsInterest: boolean
  /** Safety slice in percent (0 = off) */
  slice: number
  /** The user's pocket limit (shared; null = keep current) */
  pocketCap: number | null
  partners: DraftPartner[]
  deposit: string
}

export function createDraftDefault(interestFree?: boolean): Draft {
  return {
    icon: 'target',
    name: '',
    target: '',
    type: null,
    months: 6,
    frequency: 'weekly',
    autoSave: true,
    reminders: true,
    earnsInterest: !interestFree,
    slice: SHOW_EMERGENCY ? EMERGENCY.defaultSlice : 0,
    pocketCap: null,
    partners: [],
    deposit: '',
  }
}

/* ---------- constants ---------- */

export const SUGGESTIONS = [
  { icon: 'laptop', name: 'Laptop' },
  { icon: 'home', name: 'Rent' },
  { icon: 'school', name: 'School fees' },
  { icon: 'business', name: 'Business' },
  { icon: 'travel', name: 'Travel' },
]

export const TYPES: { id: GoalType; icon: Icon; title: string; desc: string; rule: string }[] = [
  {
    id: 'flexible',
    icon: DropletIcon,
    title: 'Flexible',
    desc: 'Save at your own pace without locking your money away.',
    rule: 'Withdraw anytime',
  },
  {
    id: 'goal-locked',
    icon: LockIcon,
    title: 'Goal-locked',
    desc: 'Stay committed. Your money stays locked until you hit your target.',
    rule: 'Unlocks when you reach your target',
  },
  {
    id: 'time-locked',
    icon: ClockIcon,
    title: 'Time-locked',
    desc: 'Lock your savings for a set period. Keep adding money any time.',
    rule: 'Unlocks when the period ends',
  },
]

/* ---------- step components ---------- */

export function StepGoal({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  return (
    <>
      <StepTitle title="What are you saving for?" subtitle="Give your goal a name and a target amount." />

      <div className="mt-5 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <Chip key={s.name} selected={d.name === s.name} onClick={() => set({ name: s.name, icon: s.icon })}>
            <Glyph name={s.icon} size={17} className="mr-1 inline-block align-[-3px]" />
            {s.name}
          </Chip>
        ))}
      </div>

      <div className="mt-5 flex flex-col gap-4">
        <Field
          label="Goal name"
          placeholder="e.g. New laptop"
          maxLength={30}
          value={d.name}
          onChange={(e) => set({ name: e.target.value })}
          prefix={<Glyph name={d.icon} size={22} className="text-ada" />}
        />
        <Field
          label="Target amount"
          placeholder="0.00"
          inputMode="decimal"
          value={d.target}
          onChange={(e) => set({ target: cleanAmount(e.target.value) })}
          prefix="GHS"
          hint="Minimum GHS 10"
        />
      </div>
    </>
  )
}

export function StepType({
  d,
  set,
  target,
  onPickInterest,
}: {
  d: Draft
  set: (p: Partial<Draft>) => void
  target: number
  onPickInterest: () => void
}) {
  return (
    <>
      <StepTitle title="How do you want to save?" subtitle="Choose how strict your goal should be. You can't change this later." />
      <div className="mt-5 flex flex-col gap-3">
        {TYPES.map((t) => (
          <Option
            key={t.id}
            selected={d.type === t.id}
            onClick={() => set({ type: t.id })}
            icon={t.icon}
            title={t.title}
            desc={t.desc}
            meta={t.id === 'goal-locked' && target > 0 ? `Unlocks at ${ghs(target, 0)}` : t.rule}
          />
        ))}
      </div>

      <AnimatePresence>
        {d.type === 'time-locked' && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <p className="mt-6 text-[14px] font-semibold text-ada-dark">Lock my savings for</p>
            <PeriodChips value={d.months} onChange={(m) => set({ months: m })} />
            <p className="mt-2 text-[13px] text-muted">Unlocks on {longDate(addMonths(d.months))}</p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-6 rounded-[16px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
        <ToggleRow
          title="Earn milestone interest"
          desc={d.earnsInterest ? 'Paid upfront at 3, 6, 9 and 12 months' : 'Interest-free: milestones still count, with no interest'}
          on={d.earnsInterest}
          onChange={(v) => {
            onPickInterest()
            set({ earnsInterest: v })
          }}
        />
      </div>
      <Note>
        {d.earnsInterest
          ? 'Savings you keep for 3, 6, 9 or 12 months reach a milestone and can earn interest, paid upfront.'
          : "Savings you keep for 3, 6, 9 or 12 months still reach each milestone. You can't turn interest on for this goal later."}
      </Note>
    </>
  )
}

export function StepPlan({
  d,
  set,
  perPeriod,
  per,
  target,
}: {
  d: Draft
  set: (p: Partial<Draft>) => void
  perPeriod: number
  per: string
  target: number
}) {
  const lockedPeriod = d.type === 'time-locked'
  return (
    <>
      <StepTitle title="Set your saving plan" subtitle="We'll work out how much to put aside so you reach your goal on time." />

      <p className="mt-6 text-[14px] font-semibold text-ada-dark">Reach my goal in</p>
      <PeriodChips value={d.months} onChange={(m) => set({ months: m })} disabled={lockedPeriod} />
      {lockedPeriod && <p className="mt-2 text-[13px] text-muted">Matches your lock period</p>}

      <p className="mt-6 text-[14px] font-semibold text-ada-dark">How often will you save?</p>
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-full bg-[#e6ebec] p-1">
        {FREQUENCIES.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => set({ frequency: f.id })}
            className={`h-[38px] rounded-full text-[14px] font-semibold transition ${
              d.frequency === f.id ? 'bg-white text-ada-dark shadow-[0_1px_4px_rgba(0,0,0,0.12)]' : 'text-muted'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="ada-card-gradient mt-5 rounded-[18px] p-5 text-white">
        <p className="text-[13px] text-white/70">You'll save</p>
        <p className="mt-1 text-[30px] font-bold leading-tight">
          {ghs(perPeriod, 0)}
          <span className="text-[16px] font-medium text-white/70"> / {per}</span>
        </p>
        <p className="mt-1 text-[13px] text-white/70">
          for {d.months} months · done by {longDate(addMonths(d.months))}
        </p>
      </div>

      <div className="mt-4 divide-y divide-[#eef0f1] rounded-[16px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
        <ToggleRow
          title="Auto-save from MoMo"
          desc={`Move ${ghs(perPeriod, 0)} every ${per} from your wallet`}
          on={d.autoSave}
          onChange={(v) => set({ autoSave: v })}
        />
        <ToggleRow title="Reminders" desc="Get a nudge before each saving day" on={d.reminders} onChange={(v) => set({ reminders: v })} />
      </div>
      {SHOW_EMERGENCY && <SafetySlice d={d} set={set} perPeriod={perPeriod} per={per} target={target} />}
    </>
  )
}

function SafetySlice({
  d,
  set,
  perPeriod,
  per,
  target,
}: {
  d: Draft
  set: (p: Partial<Draft>) => void
  perPeriod: number
  per: string
  target: number
}) {
  const pocket = usePocket()
  const choices = useSliceChoices()
  const cap = d.pocketCap ?? pocket.cap
  const full = pocket.balance >= cap
  const [editCap, setEditCap] = useState(false)
  const on = d.slice > 0
  const pct = on ? d.slice : EMERGENCY.defaultSlice
  const t = sliceTradeOff({ target, perPeriod, months: d.months, frequency: d.frequency, pct, pocketNow: pocket.balance, cap })
  const slicePer = Math.round(perPeriod * pct) / 100

  const tradeOff = full
    ? `Your pocket is already at your ${ghs(cap, 0)} limit, so all of every payment goes to this goal for now.`
    : d.type === 'time-locked'
      ? t.shortAtEnd > 0
        ? `Putting ${pct}% in your emergency pocket, you'll have about ${ghs(t.shortAtEnd, 0)} less in this goal when it unlocks on ${longDate(addMonths(d.months))}.`
        : `Putting ${pct}% in your emergency pocket won't change what you have when this goal unlocks.`
      : t.extraPeriods > 0
        ? `Putting ${pct}% in your emergency pocket, you reach your goal on ${longDate(t.sliceDate)} instead of ${longDate(t.baseDate)}.`
        : `Putting ${pct}% in your emergency pocket won't change when you reach your goal.`

  return (
    <div className="mt-4 rounded-[16px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
      <ToggleRow
        title="Emergency pocket (recommended)"
        desc={`Put ${pct}% of each payment, about ${ghs(slicePer)} a ${per}, into your emergency pocket`}
        on={on}
        onChange={(v) => set({ slice: v ? EMERGENCY.defaultSlice : 0 })}
      />
      {on && (
        <div className="border-t border-[#eef0f1] px-4 pb-4 pt-3">
          <div className="flex gap-2">
            {choices.map((n) => (
              <Chip key={n} selected={d.slice === n} onClick={() => set({ slice: n })}>
                {n}%
              </Chip>
            ))}
          </div>
          <p className="mt-3 text-[13.5px] leading-relaxed text-ink">{target > 0 ? tradeOff : 'Set a target to see what this changes.'}</p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            One payment, one schedule. Your pocket is shared by all your goals and you can use it any time life happens.
          </p>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#eef0f1] pt-3">
            <span>
              <span className="block text-[14px] font-semibold text-ada-dark">Pocket limit: {ghs(cap, 0)}</span>
              <span className="block text-[12.5px] text-muted">Once it's full, 100% goes to your goals</span>
            </span>
            <button type="button" onClick={() => setEditCap((e) => !e)} className="text-[14px] font-semibold text-ada active:opacity-60">
              {editCap ? 'Done' : 'Change'}
            </button>
          </div>
          {editCap && (
            <div className="mt-3">
              <PocketCapPicker value={cap} onChange={(n) => set({ pocketCap: n })} balance={pocket.balance} />
              <p className="mt-2 text-[12.5px] text-muted">This is one limit for your whole pocket, so it applies to all your goals.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function StepPartner({ d, set, onGuide }: { d: Draft; set: (p: Partial<Draft>) => void; onGuide: () => void }) {
  const contacts = useContacts()
  const roleRef = useRef<HTMLDivElement>(null)
  const list = d.partners
  const full = list.length >= MAX_PARTNERS

  const prevCount = useRef(list.length)
  useEffect(() => {
    if (list.length > prevCount.current) {
      requestAnimationFrame(() => {
        const el = roleRef.current
        const box = el?.closest('.overflow-y-auto')
        if (!el || !box) return
        const top = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 12
        box.scrollTo({ top, behavior: 'smooth' })
      })
    }
    prevCount.current = list.length
  }, [list.length])

  const has = (phone: string) => list.some((p) => toE164(p.phone) === toE164(phone))
  const add = (c: { name: string; phone: string }) => !full && !has(c.phone) && set({ partners: [...list, { ...c, role: 'supporter' }] })
  const remove = (phone: string) => set({ partners: list.filter((p) => toE164(p.phone) !== toE164(phone)) })
  const toggle = (c: { name: string; phone: string }) => (has(c.phone) ? remove(c.phone) : add(c))
  const [editing, setEditing] = useState<DraftPartner | null>(null)
  const saveEdit = (u: { name: string; phone: string }) =>
    editing && set({ partners: list.map((x) => (toE164(x.phone) === toE164(editing.phone) ? { ...x, name: u.name, phone: u.phone } : x)) })

  return (
    <>
      <StepTitle
        title="Add accountability partners"
        subtitle={`Add up to ${MAX_PARTNERS} people you trust to keep you on track. Optional, but you're more likely to succeed.`}
      />
      <PartnerGuideLink onClick={onGuide} />

      <div className="mt-6 flex items-center justify-between">
        <p className="text-[14px] font-semibold text-ada-dark">{contacts.length ? 'Your contacts' : 'Add a partner'}</p>
        <span className={`rounded-full px-2 py-[2px] text-[12px] font-semibold ${full ? 'bg-ada text-white' : 'bg-[#e6ebec] text-muted'}`}>
          {list.length} of {MAX_PARTNERS} added
        </span>
      </div>
      {contacts.length > 0 && (
        <div className="mt-2 divide-y divide-[#eef0f1] overflow-hidden rounded-[16px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
          {contacts.map((c) => {
            const on = has(c.phone)
            const blocked = full && !on
            return (
              <button
                key={c.phone}
                type="button"
                aria-pressed={on}
                disabled={blocked}
                onClick={() => toggle(c)}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${blocked ? 'opacity-40' : ''}`}
              >
                <span className="grid size-[38px] shrink-0 place-items-center rounded-full bg-ada-soft text-[13px] font-bold text-ada-dark">{initials(c.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">{c.name}</span>
                  <span className="block text-[13px] text-muted">{localPhone(c.phone)}</span>
                </span>
                <Check on={on} />
              </button>
            )
          })}
        </div>
      )}
      {!full && <AddContact key={contacts.length === 0 ? 'first' : 'more'} defaultOpen={contacts.length === 0} taken={list.map((p) => p.phone)} action="Add partner" fromPhone onAdd={add} />}
      {full && <p className="mt-2 text-[12.5px] text-muted">You've added the maximum of {MAX_PARTNERS} partners. Remove one to choose someone else.</p>}

      {list.length > 0 && (
        <div ref={roleRef}>
          <p className="mt-6 text-[14px] font-semibold text-ada-dark">{list.length === 1 ? 'Your partner' : 'Your partners'}</p>
          <div className="mt-2 flex flex-col gap-3">
            <AnimatePresence initial={false}>
              {list.map((p) => (
                <motion.div
                  key={p.phone}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  className="rounded-[16px] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.05)]"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid size-[36px] shrink-0 place-items-center rounded-full bg-ada-soft text-[12.5px] font-bold text-ada-dark">{initials(p.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-ink">{p.name}</span>
                      <span className="block text-[12.5px] text-muted">{localPhone(p.phone)}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditing(p)}
                      className="h-8 rounded-full px-3 text-[13px] font-semibold text-ada active:bg-ada-soft"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => remove(p.phone)}
                      className="grid size-8 place-items-center rounded-full text-muted active:bg-[#eef2f4]"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                        <path d="M6 6l12 12M18 6 6 18" />
                      </svg>
                    </button>
                  </div>

                  <p className="mt-2 text-[12.5px] leading-snug text-muted">
                    {firstName(p.name)} gets your progress updates, cheers you on and can help through Save Me.
                  </p>
                  <RelationshipPicker
                    value={p.relationship}
                    name={firstName(p.name)}
                    onChange={(r) => set({ partners: list.map((x) => (x.phone === p.phone ? { ...x, relationship: r } : x)) })}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}

      <EditContactSheet person={editing} taken={list.map((x) => x.phone)} title="Edit partner" onSave={saveEdit} onClose={() => setEditing(null)} />
      <SaveTogetherLink />
    </>
  )
}

export function StepReview({
  d,
  set,
  target,
  perPeriod,
  per,
  goTo,
}: {
  d: Draft
  set: (p: Partial<Draft>) => void
  target: number
  perPeriod: number
  per: string
  goTo: (s: number) => void
}) {
  const unlock =
    d.type === 'flexible' ? 'Anytime' : d.type === 'goal-locked' ? `When you reach ${ghs(target, 0)}` : longDate(addMonths(d.months))
  const quick = [...new Set([perPeriod, 50, 100])].filter((n) => n <= target)

  return (
    <>
      <StepTitle title="Review your goal" subtitle="Check the details, then make your first deposit to start the goal." />

      <div className="mt-5 rounded-[18px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
        <div className="flex items-center gap-3 border-b border-[#eef0f1] p-4">
          <span className="grid size-[46px] place-items-center rounded-[14px] bg-ada-soft text-ada">
            <Glyph name={d.icon} size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[18px] font-bold text-ada-dark">{d.name.trim()}</p>
            <p className="text-[14px] text-muted">Target {ghs(target)}</p>
          </div>
          <EditLink onClick={() => goTo(0)} />
        </div>
        <ReviewRow label="Type" value={GOAL_TYPE_LABEL[d.type!]} onEdit={() => goTo(1)} />
        <ReviewRow label="Unlocks" value={unlock} />
        <ReviewRow label="Plan" value={`${ghs(perPeriod, 0)} / ${per} for ${d.months} months`} onEdit={() => goTo(2)} />
        <ReviewRow label="Auto-save" value={d.autoSave ? 'On' : 'Off'} />
        {SHOW_EMERGENCY && <ReviewRow label="Emergency pocket" value={d.slice ? `${d.slice}% of each payment${d.pocketCap !== null ? `, limit ${ghs(d.pocketCap, 0)}` : ''}` : 'Off'} onEdit={() => goTo(2)} />}
        <ReviewRow label="Interest" value={d.earnsInterest ? 'Earns milestone interest' : 'Interest-free'} onEdit={() => goTo(1)} />
        <ReviewRow
          label={d.partners.length > 1 ? 'Partners' : 'Partner'}
          value={d.partners.length ? d.partners.map((p) => firstName(p.name)).join(', ') : 'None'}
          onEdit={() => goTo(3)}
          last
        />
      </div>

      <p className="mt-6 text-[14px] font-semibold text-ada-dark">First deposit</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {quick.map((n) => (
          <Chip key={n} selected={amountOf(d.deposit) === n} onClick={() => set({ deposit: String(n) })}>
            {ghs(n, 0)}
          </Chip>
        ))}
      </div>
      <div className="mt-3">
        <Field
          label="Or enter an amount"
          placeholder="0.00"
          inputMode="decimal"
          prefix="GHS"
          value={d.deposit}
          onChange={(e) => set({ deposit: cleanAmount(e.target.value) })}
          hint={amountOf(d.deposit) > target ? "Can't be more than your target" : `From MoMo wallet ${DEMO_WALLET}`}
          error={amountOf(d.deposit) > target}
        />
      </div>
    </>
  )
}

/* ---------- success screen ---------- */

export function GoalSuccess({ goal, deposit, onDone }: { goal: Goal; deposit: number; onDone: () => void }) {
  return (
    <div className="font-ada ada-card-gradient flex h-full flex-col text-white">
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <motion.span
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 16 }}
          className="grid size-[96px] place-items-center rounded-full bg-ada shadow-[0_0_0_12px_rgba(20,179,159,0.18)]"
        >
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.25, duration: 0.4 }} />
          </svg>
        </motion.span>

        <h1 className="mt-8 text-[26px] font-bold">Your goal is set!</h1>
        <p className="mt-2 text-[16px] text-white/80">
          {goal.name} · {GOAL_TYPE_LABEL[goal.type]}
        </p>

        <div className="mt-8 w-full divide-y divide-white/10 rounded-[18px] bg-white/8 text-left ring-1 ring-white/10">
          {deposit > 0 && <SuccessRow text={`First deposit of ${ghs(deposit)} received`} />}
          <SuccessRow text={`Next saving: ${ghs(goal.plan!.amount, 0)} on ${new Date(goal.nextContribution!.due + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`} />
          {goal.partners?.map((p) => (
            <SuccessRow key={p.name} text={`Invite sent to ${p.name} to cheer you on`} />
          ))}
        </div>
      </div>

      <div className="pwa-pb px-5 pb-[max(24px,env(safe-area-inset-bottom))]">
        <PrimaryButton onClick={onDone}>Go to my goals</PrimaryButton>
      </div>
    </div>
  )
}
