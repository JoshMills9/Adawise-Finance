// First run: nobody enters Adawise without a goal and a first deposit.
// Three short steps (what for → plan → first deposit) with sensible defaults; everything else
// (partners, interest, the pocket limit) can be changed later from the goal.
// An unfunded goal from an earlier try is finished, not created again. Saving with friends goes
// to the WiseCircle flow, which takes its own first saving.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { ADA_DARK, Chip, Field, IconButton, PaymentSheet, PeriodChips, PrimaryButton, Processing, StepBar, StepTitle, SuccessScreen, ToggleRow } from '../components/ada'
import { Glyph } from '../components/goalIcons'
import { closeGoal, contributeToGoal, createGoal, invitePartner } from '../lib/adawise'
import { EMERGENCY, useSliceChoices } from '../lib/emergency'
import { GOAL_TYPE_LABEL, SHOW_EMERGENCY, ghs, type Frequency, type GoalType } from '../lib/demoData'
import { FREQUENCIES, addMonths, amountOf, cleanAmount, contribution, iso, longDate, todayIso } from '../lib/format'
import { prefsStore } from '../lib/goalStore'
import { MIN_FIRST_DEPOSIT, checkOnboarding, onboarding, type OnboardingCheck, type UnfundedGoal } from '../lib/onboarding'
import { useThemeColor } from '../lib/useThemeColor'
import { StepPartner, createDraftDefault, type Draft, type DraftPartner } from '../components/goalSteps'
import { PartnerGuideSheet } from '../components/partnerGuide'

const MIN_TARGET = 10
const STEPS = ['Goal', 'Plan', 'Partner', 'Deposit'] as const

type Preset = { key: string; label: string; name: string; icon: string; target: number; type: GoalType }
const PRESETS: Preset[] = [
  { key: 'school', label: 'School fees', name: 'School fees', icon: 'school', target: 0, type: 'time-locked' },
  { key: 'hostel', label: 'Hostel', name: 'Hostel', icon: 'home', target: 0, type: 'time-locked' },
  { key: 'gadget', label: 'Phone or laptop', name: 'New laptop', icon: 'laptop', target: 0, type: 'goal-locked' },
  { key: 'business', label: 'Business', name: 'Business', icon: 'business', target: 0, type: 'goal-locked' },
  { key: 'rent', label: 'Rent', name: 'Rent', icon: 'home', target: 0, type: 'goal-locked' },
  { key: 'other', label: 'Other', name: '', icon: 'target', target: 0, type: 'flexible' },
]

const TYPE_RULE: Record<GoalType, string> = {
  flexible: 'Withdraw any time',
  'goal-locked': 'Locked until you reach your target',
  'time-locked': 'Locked until the end of your plan',
}

/** Deposit suggestions: one period's saving and a few round amounts, within the target */
const quickAmounts = (perPeriod: number, target: number) =>
  [...new Set([perPeriod, 10, 20, 50])].filter((n) => n >= MIN_FIRST_DEPOSIT && (!target || n <= target)).sort((a, b) => a - b).slice(0, 4)

export function StartSaving() {
  useThemeColor(ADA_DARK)
  const navigate = useNavigate()
  const [check, setCheck] = useState<Extract<OnboardingCheck, { status: 'needed' }> | null>(null)
  const [fresh, setFresh] = useState(false)

  useEffect(() => {
    let live = true
    checkOnboarding().then(
      (c) => {
        if (!live) return
        if (c.status === 'done') navigate('/adawise', { replace: true })
        else setCheck(c)
      },
      () => live && setCheck({ status: 'needed' }), // can't tell: offer a new goal
    )
    return () => {
      live = false
    }
  }, [navigate])

  // Not now: back to the MoMo app (Adawise stays closed until there's a goal)
  const leave = () => navigate('/home', { replace: true })
  const enter = () => navigate('/adawise', { replace: true })

  if (!check) {
    return (
      <div className="font-ada flex h-full items-center justify-center bg-[#f4f6f7]">
        <Processing title="Getting things ready…" subtitle="Setting up your Adawise" />
      </div>
    )
  }
  if (check.resume && !fresh) return <Resume goal={check.resume} onLeave={leave} onFresh={() => setFresh(true)} onDone={enter} />
  return (
    <Wizard
      replacing={check.resume && !check.resume.inCircle ? check.resume.id : undefined}
      supporting={check.supporting}
      onLeave={leave}
      onCircle={() => navigate('/adawise/new-circle')}
      onSkip={() => {
        onboarding.skip()
        enter()
      }}
      onDone={enter}
    />
  )
}

/* ---------- the three steps ---------- */

function Wizard({
  replacing,
  supporting,
  onLeave,
  onCircle,
  onSkip,
  onDone,
}: {
  /** An unfunded goal from an earlier try, closed once the new one is paid for */
  replacing?: string
  supporting?: string
  onLeave: () => void
  onCircle: () => void
  onSkip: () => void
  onDone: () => void
}) {
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [preset, setPreset] = useState<Preset | null>(null)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('target')
  const [target, setTarget] = useState('')
  const [type, setType] = useState<GoalType>('flexible')
  const [changingType, setChangingType] = useState(false)
  const [months, setMonths] = useState(6)
  const [frequency, setFrequency] = useState<Frequency>('weekly')
  const [slice, setSlice] = useState(SHOW_EMERGENCY ? EMERGENCY.defaultSlice : 0)
  const [deposit, setDeposit] = useState('')
  const [partners, setPartners] = useState<DraftPartner[]>([])
  const [guide, setGuide] = useState(false)
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState<{ name: string; amount: number } | null>(null)
  // Set once the goal exists on the server, so a retried deposit doesn't create it twice
  const created = useRef<string | null>(null)
  const sliceChoices = useSliceChoices()

  const targetAmt = amountOf(target)
  const depositAmt = amountOf(deposit)
  const perPeriod = useMemo(() => contribution(targetAmt, months, frequency), [targetAmt, months, frequency])
  const per = FREQUENCIES.find((f) => f.id === frequency)!.per

  const go = (to: number) => {
    setDir(to > step ? 1 : -1)
    setStep(to)
    // Reaching the deposit: suggest one period's saving
    if (to === 3 && !depositAmt) setDeposit(String(Math.max(MIN_FIRST_DEPOSIT, Math.min(perPeriod, targetAmt))))
  }
  const back = () => (step === 0 ? onLeave() : go(step - 1))

  const pick = (p: Preset) => {
    setPreset(p)
    setName(p.name)
    setIcon(p.icon)
    setTarget(p.target ? String(p.target) : '')
    setType(p.type)
    setChangingType(false)
    setDeposit('')
    go(1)
  }

  const valid = [
    preset !== null,
    name.trim().length >= 2 && targetAmt >= MIN_TARGET,
    true, // partner step is optional
    depositAmt >= MIN_FIRST_DEPOSIT && depositAmt <= targetAmt,
  ][step]

  const pay = async (amt: number) => {
    if (!created.current) {
      const g = await createGoal({
        name: name.trim(),
        icon,
        type,
        target: targetAmt,
        endDate: type === 'time-locked' ? iso(addMonths(months)) : undefined,
        earnsInterest: !(prefsStore.get()?.interestFree ?? false),
        slicePercent: slice,
        plan: { frequency, months, amount: perPeriod, autoSave: true, reminders: true, startDate: todayIso() },
      })
      created.current = g.id
      if (partners.length) {
        await Promise.allSettled(partners.map((p) => invitePartner(g.id, p, p.role ?? 'supporter', p.relationship)))
      }
    }
    await contributeToGoal(created.current, amt)
    onboarding.markDone()
    // The earlier unfunded goal has no money in it; tidy it away (not a problem if it fails)
    if (replacing) void closeGoal(replacing).catch(() => undefined)
  }

  if (done) {
    return (
      <SuccessScreen
        title={`Your ${done.name} goal has started`}
        subtitle={`${ghs(done.amount)} saved. You're on your way.`}
        rows={[
          `Next: ${ghs(perPeriod, 0)} every ${per}, saved automatically`,
          type === 'flexible' ? 'You can withdraw any time' : `${TYPE_RULE[type]}${type === 'time-locked' ? ` (${longDate(addMonths(months))})` : ''}`,
          'Add a partner or more goals any time',
        ]}
        action="Go to Adawise"
        onAction={onDone}
      />
    )
  }

  return (
    <div className="font-ada relative flex h-full flex-col bg-[#f4f6f7]">
      <header className="ada-card-gradient shrink-0 pt-[env(safe-area-inset-top)] text-white">
        <div className="flex h-[60px] items-center justify-between px-2">
          <IconButton label={step === 0 ? 'Close' : 'Back'} onClick={back}>
            {step === 0 ? <path d="M5 5l14 14M19 5 5 19" /> : <path d="M15 4 7 12l8 8" />}
          </IconButton>
          <h1 className="text-[17px] font-semibold">Start saving</h1>
          <span className="size-11" />
        </div>
        <StepBar steps={STEPS} step={step} />
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            initial={{ opacity: 0, x: 28 * dir }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -28 * dir }}
            transition={{ duration: 0.18 }}
            className="px-4 pb-6 pt-5"
          >
            {step === 0 && (
              <>
                <StepTitle title="What are you saving for?" subtitle="Adawise works best with a goal. Set yours up in under a minute." />
                <div className="mt-5 grid grid-cols-2 gap-3">
                  {PRESETS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => pick(p)}
                      className={`flex flex-col items-start gap-3 rounded-[16px] bg-white p-4 text-left shadow-[0_2px_12px_rgba(0,0,0,0.05)] ring-2 transition active:scale-[0.98] ${
                        preset?.key === p.key ? 'ring-ada' : 'ring-transparent'
                      }`}
                    >
                      <span className="grid size-[44px] place-items-center rounded-[14px] bg-ada-soft text-ada">
                        <Glyph name={p.icon} size={24} />
                      </span>
                      <span className="text-[15px] font-semibold leading-tight text-ada-dark">{p.label}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onCircle}
                  className="mt-4 flex w-full items-center gap-3 rounded-[16px] border border-dashed border-[#c5d0d1] px-4 py-3 text-left active:bg-white"
                >
                  <span className="grid size-[36px] place-items-center rounded-full bg-white text-ada">
                    <Glyph name="group" size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ada-dark">Save with friends instead</span>
                    <span className="block text-[12.5px] text-muted">Start a WiseCircle and save towards the same target</span>
                  </span>
                </button>
                {supporting && (
                  <button type="button" onClick={onSkip} className="mt-4 h-[44px] w-full text-[14.5px] font-semibold text-muted active:opacity-60">
                    Not now, I'm here to support {supporting}
                  </button>
                )}
              </>
            )}

            {step === 1 && (
              <>
                <StepTitle title="How much, and how often?" subtitle="We'll work out how much to put aside so you reach your goal on time." />
                <div className="mt-5 flex flex-col gap-4">
                  <Field
                    label="Goal name"
                    placeholder="e.g. New phone"
                    maxLength={30}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    prefix={<Glyph name={icon} size={22} className="text-ada" />}
                  />
                  <Field
                    label="Target amount"
                    placeholder="0.00"
                    inputMode="decimal"
                    prefix="GHS"
                    value={target}
                    onChange={(e) => setTarget(cleanAmount(e.target.value))}
                    hint={`Minimum ${ghs(MIN_TARGET, 0)}`}
                  />
                </div>

                <p className="mt-6 text-[14px] font-semibold text-ada-dark">Reach it in</p>
                <PeriodChips value={months} onChange={setMonths} />

                <p className="mt-5 text-[14px] font-semibold text-ada-dark">Save</p>
                <div className="mt-2 grid grid-cols-3 gap-1 rounded-full bg-[#e6ebec] p-1">
                  {FREQUENCIES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFrequency(f.id)}
                      className={`h-[38px] rounded-full text-[14px] font-semibold transition ${frequency === f.id ? 'bg-white text-ada-dark shadow-[0_1px_4px_rgba(0,0,0,0.12)]' : 'text-muted'}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="ada-card-gradient mt-5 rounded-[18px] p-5 text-white">
                  <p className="text-[13px] text-white/70">You'll save</p>
                  <p className="mt-1 text-[30px] font-bold leading-tight">
                    {ghs(targetAmt >= MIN_TARGET ? perPeriod : 0, 0)}
                    <span className="text-[16px] font-medium text-white/70"> / {per}</span>
                  </p>
                  <p className="mt-1 text-[13px] text-white/70">
                    for {months} months · done by {longDate(addMonths(months))}
                  </p>
                </div>

                {/* Lock type: a sensible default from the tile; changeable, but not a decision anyone has to make */}
                <div className="mt-4 rounded-[16px] bg-white px-4 py-3 shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold text-ada-dark">{GOAL_TYPE_LABEL[type]}</span>
                      <span className="block text-[12.5px] text-muted">{TYPE_RULE[type]}</span>
                    </span>
                    <button type="button" onClick={() => setChangingType((v) => !v)} className="shrink-0 text-[14px] font-semibold text-ada active:opacity-60">
                      {changingType ? 'Done' : 'Change'}
                    </button>
                  </div>
                  {changingType && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(Object.keys(TYPE_RULE) as GoalType[]).map((t) => (
                        <Chip key={t} selected={type === t} onClick={() => setType(t)}>
                          {GOAL_TYPE_LABEL[t]}
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>

                {SHOW_EMERGENCY && (
                  <div className="mt-3 rounded-[16px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
                    <ToggleRow
                      title="Emergency pocket (recommended)"
                      desc={`${slice > 0 ? slice : EMERGENCY.defaultSlice}% of each payment goes to a pocket you can use any time life happens`}
                      on={slice > 0}
                      onChange={(v) => setSlice(v ? EMERGENCY.defaultSlice : 0)}
                    />
                    {slice > 0 && (
                      <div className="border-t border-[#eef0f1] px-4 pb-4 pt-3">
                        <div className={`grid gap-1 rounded-full bg-[#e6ebec] p-1`} style={{ gridTemplateColumns: `repeat(${sliceChoices.length}, minmax(0, 1fr))` }}>
                          {sliceChoices.map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setSlice(n)}
                              className={`h-[38px] rounded-full text-[14px] font-semibold transition ${slice === n ? 'bg-white text-ada-dark shadow-[0_1px_4px_rgba(0,0,0,0.12)]' : 'text-muted'}`}
                            >
                              {n}%
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {step === 2 && (
              <StepPartner
                d={{ ...createDraftDefault(), partners } as Draft}
                set={(p) => { if (p.partners !== undefined) setPartners(p.partners) }}
                onGuide={() => setGuide(true)}
              />
            )}

            {step === 3 && (
              <DepositStep
                title="Start with your first deposit"
                subtitle={`Your ${name.trim()} goal starts once your first saving is in. Any amount from ${ghs(MIN_FIRST_DEPOSIT, 0)}.`}
                icon={icon}
                name={name.trim()}
                line={`${ghs(perPeriod, 0)} / ${per} · target ${ghs(targetAmt, 0)}`}
                quick={quickAmounts(perPeriod, targetAmt)}
                value={deposit}
                onChange={setDeposit}
                max={targetAmt}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {step > 0 && (
        <div className="shrink-0 border-t border-[#e6ebec] bg-white px-4 pwa-pb pb-[max(24px,env(safe-area-inset-bottom))] pt-3">
          <PrimaryButton disabled={!valid} onClick={() => (step < 3 ? go(step + 1) : setPaying(true))}>
            {step < 3 ? 'Continue' : `Start my goal · Pay ${ghs(depositAmt)}`}
          </PrimaryButton>
          {step === 2 && (
            <button
              type="button"
              onClick={() => { setPartners([]); go(3) }}
              className="mt-1 h-[44px] w-full text-[15px] font-semibold text-ada active:opacity-60"
            >
              Skip for now
            </button>
          )}
        </div>
      )}

      <PaymentSheet
        open={paying}
        amount={depositAmt}
        goalName={name.trim()}
        run={pay}
        onCancel={() => setPaying(false)}
        onApproved={() => {
          setPaying(false)
          setDone({ name: name.trim(), amount: depositAmt })
        }}
      />
      <PartnerGuideSheet open={guide} onClose={() => setGuide(false)} />
    </div>
  )
}

/* ---------- finishing a goal whose first deposit didn't go through ---------- */

function Resume({ goal, onLeave, onFresh, onDone }: { goal: UnfundedGoal; onLeave: () => void; onFresh: () => void; onDone: () => void }) {
  const [deposit, setDeposit] = useState(String(Math.max(MIN_FIRST_DEPOSIT, Math.min(goal.perPeriod || 20, goal.target || Infinity))))
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState(0)
  const amt = amountOf(deposit)
  const ok = amt >= MIN_FIRST_DEPOSIT && (!goal.target || amt <= goal.target)

  if (done) {
    return (
      <SuccessScreen
        title={`Your ${goal.name} goal has started`}
        subtitle={`${ghs(done)} saved. You're on your way.`}
        rows={[goal.perPeriod ? `Next: ${ghs(goal.perPeriod, 0)} on your saving plan` : 'Keep adding to it any time', 'Add a partner or more goals any time']}
        action="Go to Adawise"
        onAction={onDone}
      />
    )
  }

  return (
    <div className="font-ada relative flex h-full flex-col bg-[#f4f6f7]">
      <header className="ada-card-gradient shrink-0 pt-[env(safe-area-inset-top)] text-white">
        <div className="flex h-[60px] items-center justify-between px-2">
          <IconButton label="Close" onClick={onLeave}>
            <path d="M5 5l14 14M19 5 5 19" />
          </IconButton>
          <h1 className="text-[17px] font-semibold">Start saving</h1>
          <span className="size-11" />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-5">
        <DepositStep
          title={`Finish starting your ${goal.name} goal`}
          subtitle="Your goal is saved. Make your first deposit and it's live."
          icon={goal.icon}
          name={goal.name}
          line={goal.target ? `Target ${ghs(goal.target, 0)}` : 'Flexible savings'}
          quick={quickAmounts(goal.perPeriod, goal.target)}
          value={deposit}
          onChange={setDeposit}
          max={goal.target}
        />
        <button type="button" onClick={onFresh} className="mt-4 h-[44px] w-full text-[14.5px] font-semibold text-ada active:opacity-60">
          Start a different goal instead
        </button>
      </div>
      <div className="shrink-0 border-t border-[#e6ebec] bg-white px-4 pwa-pb pb-[max(24px,env(safe-area-inset-bottom))] pt-3">
        <PrimaryButton disabled={!ok} onClick={() => setPaying(true)}>
          Pay {ghs(amt)} and start
        </PrimaryButton>
      </div>
      <PaymentSheet
        open={paying}
        amount={amt}
        goalName={goal.name}
        run={async (a) => {
          await contributeToGoal(goal.id, a)
          onboarding.markDone()
        }}
        onCancel={() => setPaying(false)}
        onApproved={() => {
          setPaying(false)
          setDone(amt)
        }}
      />
    </div>
  )
}

function DepositStep({
  title,
  subtitle,
  icon,
  name,
  line,
  quick,
  value,
  onChange,
  max,
}: {
  title: string
  subtitle: string
  icon: string
  name: string
  line: string
  quick: number[]
  value: string
  onChange: (v: string) => void
  max: number
}) {
  const amt = amountOf(value)
  const tooMuch = max > 0 && amt > max
  const tooLittle = value !== '' && amt < MIN_FIRST_DEPOSIT
  return (
    <>
      <StepTitle title={title} subtitle={subtitle} />
      <div className="mt-5 flex items-center gap-3 rounded-[16px] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
        <span className="grid size-[46px] place-items-center rounded-[14px] bg-ada-soft text-ada">
          <Glyph name={icon} size={24} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[17px] font-bold text-ada-dark">{name}</span>
          <span className="block text-[13px] text-muted">{line}</span>
        </span>
      </div>
      <p className="mt-6 text-[14px] font-semibold text-ada-dark">First deposit</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {quick.map((n) => (
          <Chip key={n} selected={amt === n} onClick={() => onChange(String(n))}>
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
          value={value}
          onChange={(e) => onChange(cleanAmount(e.target.value))}
          error={tooMuch || tooLittle}
          hint={tooMuch ? "Can't be more than your target" : tooLittle ? `At least ${ghs(MIN_FIRST_DEPOSIT, 0)}` : "You'll approve it on MoMo with your PIN"}
        />
      </div>
    </>
  )
}
