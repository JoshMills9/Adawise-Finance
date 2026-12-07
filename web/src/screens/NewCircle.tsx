import { useMemo, useRef, useState } from 'react'
import { onboarding } from '../lib/onboarding'
import { AnimatePresence, motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import {
  ADA_DARK,
  Avatar,
  Check,
  Chip,
  BackPath,
  EditLink,
  Field,
  IconButton,
  Note,
  PaymentSheet,
  PeriodChips,
  PrimaryButton,
  ReviewRow,
  Segmented,
  StepBar,
  StepTitle,
  SuccessScreen,
  ToggleRow,
  card,
  goBack,
} from '../components/ada'
import { ChatFlow, DiscardSheet } from '../components/chat'
import { buildCircleChat, type CircleDraft } from '../components/circleChat'
import { MAX_CIRCLE_INVITES, MIN_CIRCLE_INVITES, ghs, type Circle } from '../lib/demoData'
import { FREQUENCIES, addMonths, amountOf, cleanAmount, contribution, firstName, initials, localPhone, longDate, perLabel, toE164 } from '../lib/format'
import { useContacts } from '../lib/goalStore'
import { contributeToCircle, createCircle } from '../lib/adawise'
import { auth } from '../lib/api'
import { useThemeColor } from '../lib/useThemeColor'
import { Glyph } from '../components/goalIcons'
import { AddContact, EditContactSheet } from '../components/contacts'

const STEPS = ['Circle', 'Goal', 'Members', 'Review'] as const

const IDEAS = [
  { icon: 'home', name: 'Hostel fund' },
  { icon: 'travel', name: 'Group trip' },
  { icon: 'school', name: 'School fees' },
  { icon: 'party', name: 'Celebration' },
  { icon: 'business', name: 'Business' },
  { icon: 'gift', name: 'Christmas' },
]

type Draft = CircleDraft

export function NewCircle() {
  useThemeColor(ADA_DARK)
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [paying, setPaying] = useState(false)
  const [created, setCreated] = useState<Circle | null>(null)
  const [d, setD] = useState<Draft>({ icon: 'group', name: '', target: '', months: 6, frequency: 'weekly', members: [], showAmounts: false, deposit: '' })
  const [paid, setPaid] = useState(false)
  const set = (p: Partial<Draft>) => {
    setD((prev) => ({ ...prev, ...p }))
  }
  // Chat is the default way to create a circle; the step form stays available via "Use form"
  const [mode, setMode] = useState<'chat' | 'form'>('chat')
  const chatSteps = useMemo(() => buildCircleChat({ onPay: () => setPaying(true), userName: firstName(auth.user()?.name ?? '') }), [])

  const target = amountOf(d.target)
  const deposit = amountOf(d.deposit)
  const perPeriod = useMemo(() => contribution(target, d.months, d.frequency), [target, d.months, d.frequency])
  // A first saving is required: at least something, and no more than the target
  const valid = [d.name.trim().length >= 2, target >= 10, d.members.length >= MIN_CIRCLE_INVITES, deposit > 0 && deposit <= target][step]

  const go = (to: number) => {
    setDir(to > step ? 1 : -1)
    setStep(to)
    // Reaching review: suggest one period's saving as the first saving
    if (to === STEPS.length - 1 && !amountOf(d.deposit)) set({ deposit: String(Math.min(perPeriod, target)) })
  }
  const exit = () => goBack(navigate)
  const [confirmExit, setConfirmExit] = useState(false)
  const dirty = () => d.name.trim().length > 0 || amountOf(d.target) > 0 || d.members.length > 0
  const tryExit = () => (dirty() ? setConfirmExit(true) : exit())

  const contacts = useContacts()
  const isMember = (phone: string) => d.members.some((m) => toE164(m.phone) === toE164(phone))
  const membersFull = d.members.length >= MAX_CIRCLE_INVITES
  const [editingMember, setEditingMember] = useState<{ name: string; phone: string } | null>(null)
  // Set once the circle exists on the server, so a retried first saving doesn't create it twice
  const saved = useRef<Circle | null>(null)

  const createOnServer = async (): Promise<Circle> => {
    if (saved.current) return saved.current
    saved.current = await createCircle({
      name: d.name.trim(),
      icon: d.icon,
      target,
      months: d.months,
      frequency: d.frequency,
      members: d.members,
      showAmounts: d.showAmounts,
    })
    return saved.current
  }

  if (created) {
    return (
      <SuccessScreen
        title="Your circle is ready!"
        subtitle={created.name}
        rows={[
          `Invites sent to ${d.members.map((m) => firstName(m.name)).join(', ')}`,
          `Everyone saves towards their own ${ghs(target, 0)}`,
          ...(paid ? [`Your first ${ghs(deposit)} is saved`] : deposit > 0 ? ['Your first saving didn’t go through. You can add it from the circle'] : []),
        ]}
        action="Open circle"
        onAction={() => navigate(`/adawise/circle/${created.id}`, { replace: true })}
      />
    )
  }

  const paySheet = (
    <PaymentSheet
      setupPin={!onboarding.isDone()}
      open={paying}
      amount={deposit}
      goalName={d.name.trim()}
      run={async (amt) => {
        const c = await createOnServer()
        await contributeToCircle(c, amt)
        onboarding.markDone()
      }}
      onCancel={() => {
        setPaying(false)
        // The circle already exists (and invites went out): don't leave a form that would silently ignore edits
        if (saved.current) setCreated(saved.current)
      }}
      onApproved={() => {
        setPaying(false)
        setPaid(true)
        if (saved.current) setCreated(saved.current)
      }}
    />
  )

  const discardSheet = (
    <DiscardSheet
      open={confirmExit}
      title="Leave circle setup?"
      text="Your circle hasn't been saved yet. If you leave, you'll lose the details you've entered."
      onKeep={() => setConfirmExit(false)}
      onDiscard={exit}
    />
  )

  if (mode === 'chat') {
    return (
      <>
        <ChatFlow title="New circle" onExit={tryExit} onUseForm={() => setMode('form')} steps={chatSteps} d={d} set={set} />
        {paySheet}
        {discardSheet}
      </>
    )
  }

  return (
    <div className="font-ada relative flex h-full flex-col bg-[#f4f6f7]">
      <header className="ada-card-gradient shrink-0 pt-[env(safe-area-inset-top)] text-white">
        <div className="flex h-[60px] items-center justify-between px-2">
          <IconButton label="Back" onClick={() => (step === 0 ? tryExit() : go(step - 1))}>
            <BackPath />
          </IconButton>
          <h1 className="text-[17px] font-semibold">New circle</h1>
          <button type="button" onClick={() => setMode('chat')} className="h-11 rounded-full px-3 text-[14px] font-semibold text-white/90 active:opacity-60">
            Chat
          </button>
        </div>
        <StepBar steps={STEPS} step={step} />
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 28 * dir }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -28 * dir }}
            transition={{ duration: 0.18 }}
            className="px-4 pb-6 pt-5"
          >
            {step === 0 && (
              <>
                <StepTitle title="Name your circle" subtitle="A WiseCircle is a group of people saving together, each towards their own goal." />
                <div className="mt-5 flex flex-wrap gap-2">
                  {IDEAS.map((i) => (
                    <Chip key={i.name} selected={d.name === i.name} onClick={() => set({ name: i.name, icon: i.icon })}>
                      <Glyph name={i.icon} size={17} className="mr-1 inline-block align-[-3px]" />
                      {i.name}
                    </Chip>
                  ))}
                </div>
                <div className="mt-5">
                  <Field
                    label="Circle name"
                    placeholder="e.g. Hostel fund"
                    maxLength={30}
                    value={d.name}
                    onChange={(e) => set({ name: e.target.value })}
                    prefix={<Glyph name={d.icon} size={22} className="text-ada" />}
                  />
                </div>
                <Note>Everyone owns their own savings. Members can see each other's progress, which keeps the whole group motivated.</Note>
              </>
            )}

            {step === 1 && (
              <>
                <StepTitle title="Set the goal" subtitle="Each member saves towards this amount on their own." />
                <div className="mt-5">
                  <Field
                    label="Target per member"
                    placeholder="0.00"
                    inputMode="decimal"
                    prefix="GHS"
                    value={d.target}
                    onChange={(e) => set({ target: cleanAmount(e.target.value) })}
                    hint="Minimum GHS 10"
                  />
                </div>
                <p className="mt-6 text-[14px] font-semibold text-ada-dark">Reach it in</p>
                <PeriodChips value={d.months} onChange={(m) => set({ months: m })} />
                <p className="mt-6 text-[14px] font-semibold text-ada-dark">How often will members save?</p>
                <Segmented value={d.frequency} options={FREQUENCIES.map((f) => ({ id: f.id, label: f.label }))} onChange={(f) => set({ frequency: f })} />
                {target >= 10 && (
                  <div className="ada-card-gradient mt-5 rounded-[18px] p-5 text-white">
                    <p className="text-[13px] text-white/70">Each member saves</p>
                    <p className="mt-1 text-[30px] font-bold leading-tight">
                      {ghs(perPeriod, 0)}
                      <span className="text-[16px] font-medium text-white/70"> / {perLabel(d.frequency)}</span>
                    </p>
                    <p className="mt-1 text-[13px] text-white/70">Circle ends {longDate(addMonths(d.months))}</p>
                  </div>
                )}
              </>
            )}

            {step === 2 && (
              <>
                <StepTitle title="Invite members" subtitle={`Add the people you'll save with: ${MIN_CIRCLE_INVITES} or ${MAX_CIRCLE_INVITES} people besides you.`} />
                <div className="mt-6 flex items-center justify-between">
                  <p className="text-[14px] font-semibold text-ada-dark">{contacts.length ? 'Your contacts' : 'Add a member'}</p>
                  <span className="rounded-full bg-[#e6ebec] px-2 py-[2px] text-[12px] font-semibold text-muted">{d.members.length} of {MAX_CIRCLE_INVITES}</span>
                </div>
                {contacts.length > 0 && (
                  <div className={`${card} mt-2 divide-y divide-[#eef0f1] overflow-hidden`}>
                    {contacts.map((c) => {
                      const on = isMember(c.phone)
                      const full = membersFull && !on
                      return (
                        <button
                          key={c.phone}
                          type="button"
                          disabled={full}
                          onClick={() => set({ members: on ? d.members.filter((m) => toE164(m.phone) !== c.phone) : [...d.members, c] })}
                          className={`flex w-full items-center gap-3 px-4 py-3 text-left ${full ? 'opacity-40' : ''}`}
                        >
                          <Avatar initials={initials(c.name)} size={38} />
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
                {!membersFull && (
                  <AddContact
                    key={contacts.length === 0 ? 'first' : 'more'}
                    defaultOpen={contacts.length === 0}
                    taken={d.members.map((m) => m.phone)}
                    action="Add member"
                    fromPhone
                    onAdd={(c) => !isMember(c.phone) && set({ members: [...d.members, c] })}
                  />
                )}
                {d.members.length > 0 && (
                  <>
                    <p className="mt-6 text-[14px] font-semibold text-ada-dark">{d.members.length === 1 ? 'Your member' : 'Your members'}</p>
                    <div className={`${card} mt-2 divide-y divide-[#eef0f1] overflow-hidden`}>
                      {d.members.map((m) => (
                        <div key={m.phone} className="flex items-center gap-3 px-4 py-3">
                          <Avatar initials={initials(m.name)} size={36} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-semibold text-ink">{m.name}</span>
                            <span className="block text-[12.5px] text-muted">{localPhone(m.phone)}</span>
                          </span>
                          <button type="button" onClick={() => setEditingMember(m)} className="h-8 rounded-full px-3 text-[13px] font-semibold text-ada active:bg-ada-soft">
                            Edit
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${m.name}`}
                            onClick={() => set({ members: d.members.filter((x) => toE164(x.phone) !== toE164(m.phone)) })}
                            className="grid size-8 place-items-center rounded-full text-muted active:bg-[#eef2f4]"
                          >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                              <path d="M6 6l12 12M18 6 6 18" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <EditContactSheet
                  person={editingMember}
                  taken={d.members.map((m) => m.phone)}
                  title="Edit member"
                  onSave={(u) =>
                    editingMember && set({ members: d.members.map((x) => (toE164(x.phone) === toE164(editingMember.phone) ? u : x)) })
                  }
                  onClose={() => setEditingMember(null)}
                />
                <div className={`${card} mt-4`}>
                  <ToggleRow
                    title="Show amounts to members"
                    desc={d.showAmounts ? 'Members see how much each person has saved' : 'Members only see each other’s % progress'}
                    on={d.showAmounts}
                    onChange={(v) => set({ showAmounts: v })}
                  />
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <StepTitle title="Review your circle" subtitle="Check the details, then make your first saving." />
                <div className={`${card} mt-5`}>
                  <div className="flex items-center gap-3 border-b border-[#eef0f1] p-4">
                    <span className="grid size-[46px] place-items-center rounded-[14px] bg-ada-soft text-ada">
            <Glyph name={d.icon} size={24} />
          </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[18px] font-bold text-ada-dark">{d.name.trim()}</p>
                      <p className="text-[14px] text-muted">{d.members.length + 1} members incl. you</p>
                    </div>
                    <EditLink onClick={() => go(0)} />
                  </div>
                  <ReviewRow label="Target" value={`${ghs(target, 0)} each`} onEdit={() => go(1)} />
                  <ReviewRow label="Plan" value={`${ghs(perPeriod, 0)} / ${perLabel(d.frequency)} for ${d.months} months`} />
                  <ReviewRow label="Ends" value={longDate(addMonths(d.months))} />
                  <ReviewRow label="Members" value={d.members.map((m) => firstName(m.name)).join(', ')} onEdit={() => go(2)} />
                  <ReviewRow label="Privacy" value={d.showAmounts ? 'Amounts visible' : '% progress only'} last />
                </div>

                <p className="mt-6 text-[14px] font-semibold text-ada-dark">Your first saving</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...new Set([perPeriod, 50, 100])]
                    .filter((n) => n <= target)
                    .map((n) => (
                      <Chip key={n} selected={deposit === n} onClick={() => set({ deposit: String(n) })}>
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
                    error={deposit > target}
                    hint={deposit > target ? "Can't be more than the target" : 'Needed to create the circle'}
                  />
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="shrink-0 border-t border-[#e6ebec] bg-white px-4 pwa-pb pb-[max(24px,env(safe-area-inset-bottom))] pt-3">
        <PrimaryButton
          disabled={!valid}
          onClick={() => {
            if (step < STEPS.length - 1) go(step + 1)
            else setPaying(true)
          }}
        >
          {step === STEPS.length - 1
            ? deposit > 0
              ? `Create circle & pay ${ghs(deposit)}`
              : 'Add a first saving'
            : step === 2 && d.members.length < MIN_CIRCLE_INVITES
              ? `Add ${MIN_CIRCLE_INVITES - d.members.length} more`
              : 'Continue'}
        </PrimaryButton>
      </div>

      {paySheet}
      {discardSheet}
    </div>
  )
}
