import { refresh } from '../lib/sync'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useToast } from '../components/ui'
import { ChevronRight, EyeIcon, PlusIcon, UsersIcon } from '../components/icons'
import { LeaveIcon, MenuDanger, MenuGroup, MenuLink, MenuToggle, PencilIcon, SettingsGear, SettingsMenu } from '../components/settingsMenu'
import { ACTIVITY_LIMIT, ADA_DARK, Avatar, Check, ConfirmSheet, DetailHeader, EmptyState, Field, MoneySheet, PrimaryButton, Processing, Progress, Ring, SectionTitle, Sheet, ShowAllToggle, Tag, card, goBack } from '../components/ada'
import { MAX_CIRCLE_MEMBERS, circleProgress, ghs, memberPct, shortDate, type Circle } from '../lib/demoData'
import { addMonths, contribution, firstName, initials, localPhone, longDate, perLabel } from '../lib/format'
import { circleStore, useCircle, useContacts } from '../lib/goalStore'
import type { CircleMember } from '../lib/demoData'
import { ApiError } from '../lib/api'
import { cancelCircleInvite, contributeToCircle, withdrawFromCircle, editCircleInvite, errorText, inviteToCircle, leaveCircle, resendCircleInvite, updateCircle } from '../lib/adawise'
import { useThemeColor } from '../lib/useThemeColor'
import { Glyph, TrophyIcon } from '../components/goalIcons'
import { Celebration, CelebrationButton } from '../components/celebration'
import { AddContact } from '../components/contacts'
import { EditInviteSheet } from '../components/editInvite'

export function CircleDetail() {
  useThemeColor(ADA_DARK)
  const { id } = useParams()
  const circle = useCircle(id)
  const navigate = useNavigate()
  const [toast, toastNode] = useToast()
  const [adding, setAdding] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [showAllActivity, setShowAllActivity] = useState(false)
  const [loading, setLoading] = useState(true)
  const [leaving, setLeaving] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [pending, setPending] = useState<CircleMember | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const back = () => goBack(navigate)

  // Fresh members and progress from the API every time the circle opens
  useEffect(() => {
    if (!id) return
    let live = true
    setLoading(true)
    refresh('circle', { circleId: id })
      .catch((e) => {
        if (live && !(e instanceof ApiError && e.status === 404)) toast(errorText(e))
      })
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (!circle && loading) {
    return (
      <div className="font-ada flex h-full flex-col items-center justify-center bg-[#f4f6f7]">
        <Processing title="Loading your circle…" subtitle="Getting the latest from Adawise" />
        {toastNode}
      </div>
    )
  }

  if (!circle) {
    return (
      <div className="font-ada flex h-full flex-col items-center justify-center gap-4 bg-[#f4f6f7] px-8 text-center">
        <p className="text-[18px] font-bold text-ada-dark">This circle doesn't exist anymore</p>
        <div className="w-full max-w-[240px]">
          <PrimaryButton onClick={back}>Back to Adawise</PrimaryButton>
        </div>
      </div>
    )
  }

  const group = circleProgress(circle)
  const active = circle.members.filter((m) => m.status === 'active')
  const invited = circle.members.filter((m) => m.status === 'invited')
  const me = circle.members.find((m) => m.you)
  // Once your share (or the whole circle) is complete the API takes no more deposits
  const done = !!circle.completed || (!!me && memberPct(circle, me) >= 100)
  const canWithdraw = !!me && me.saved > 0 && !!circle.myWithdraw?.allowed
  const per = perLabel(circle.frequency)
  const perPeriod = contribution(circle.targetPerMember, circle.months, circle.frequency)
  const ends = addMonths(circle.months, circle.createdAt)
  const ranked = [...active].sort((a, b) => b.saved - a.saved)
  // The owner changes the circle's settings; anyone else can leave (the API has no way for the owner to end or hand over a circle yet)
  const hasMenu = circle.isOwner === true || circle.isOwner === false
  const showValue = (saved: number, you?: boolean) => (circle.showAmounts || you ? ghs(saved, 0) : `${Math.min(100, Math.round((saved / circle.targetPerMember) * 100))}%`)

  return (
    <div className="font-ada relative flex h-full flex-col bg-[#f4f6f7]">
      <main className="min-h-0 flex-1 overflow-y-auto pb-[calc(40px+env(safe-area-inset-bottom))]">
        <DetailHeader
          title="WiseCircle"
          onBack={back}
          right={hasMenu ? <SettingsGear open={menuOpen} onToggle={() => setMenuOpen((v) => !v)} label="Circle settings" /> : undefined}
        >
          <div className="flex flex-col items-center px-6 pb-[64px] pt-1 text-center">
            <p className="flex items-center gap-2 text-[20px] font-bold">
              <Glyph name={circle.icon} size={22} /> {circle.name}
            </p>
            <p className="mt-1 text-[13px] text-white/70">
              {active.length} member{active.length === 1 ? '' : 's'}
              {invited.length ? ` · ${invited.length} invited` : ''} · ends {longDate(ends)}
            </p>
            {done ? (
            <Celebration
              eyebrow={circle.completed ? 'Circle complete' : 'Target reached'}
              title={circle.completed ? `${circle.name} did it!` : 'You hit your target!'}
              subtitle={
                circle.completed
                  ? `${active.length} ${active.length === 1 ? 'person' : 'people'} saved together and every share is in. That's real teamwork.`
                  : `Your ${ghs(circle.targetPerMember, 0)} is saved. The circle is at ${group}%, so cheer the others on.`
              }
              facts={[
                { label: circle.completed ? 'Each saved' : 'You saved', value: ghs(circle.completed ? circle.targetPerMember : (me?.saved ?? circle.targetPerMember), 0) },
                { label: 'Members', value: String(active.length) },
                { label: 'Group', value: `${group}%` },
              ]}
            >
              {circle.completed && <CelebrationButton onClick={() => navigate('/adawise/new-circle')}>Start a new circle</CelebrationButton>}
            </Celebration>
            ) : (
              <>
              <div className="mt-5">
                <Ring value={group}>
                  <div>
                    <p className="text-[34px] font-bold leading-none">{group}%</p>
                    <p className="mt-1 text-[12.5px] text-white/70">group progress</p>
                  </div>
                </Ring>
              </div>
              <div className="mt-4 flex -space-x-[6px]">
                {circle.members.slice(0, 6).map((m) => (
                  <Avatar key={m.name} initials={m.initials} size={32} ring dark={m.you} />
                ))}
              </div>
              </>
            )}
          </div>
        </DetailHeader>

        <div className="px-4">
          {/* Your part */}
          {me && (
            <div className={`${card} relative -mt-[44px] p-4`}>
              <div className="flex items-center justify-between">
                <p className="text-[13px] text-muted">Your savings</p>
                <Tag tone="teal">{memberPct(circle, me)}%</Tag>
              </div>
              <p className="mt-1 text-[24px] font-bold text-ada-dark">
                {ghs(me.saved)} <span className="whitespace-nowrap text-[14px] font-medium text-muted narrow:block">of {ghs(circle.targetPerMember, 0)}</span>
              </p>
              <Progress value={memberPct(circle, me)} />
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 text-[13px] text-muted">
                  <span className="whitespace-nowrap">Plan: {ghs(perPeriod, 0)} / {per}</span>
                </p>
                {canWithdraw && (
                  <button
                    type="button"
                    onClick={() => setWithdrawing(true)}
                    className="ml-auto flex h-[38px] shrink-0 items-center whitespace-nowrap rounded-full border border-ada px-4 narrow:px-3 text-[14px] font-semibold text-ada active:bg-ada-soft"
                  >
                    Withdraw
                  </button>
                )}
                <button
                  type="button"
                  disabled={done}
                  onClick={() => setAdding(true)}
                  className="flex h-[38px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-ada px-4 narrow:px-3 text-[14px] font-semibold text-white active:brightness-110 disabled:bg-[#c5d0d1] disabled:active:brightness-100"
                >
                  <PlusIcon size={16} /> Add money
                </button>
              </div>
            </div>
          )}

          {/* Members */}
          <SectionTitle
            title="Members"
            action={<span className="text-[13px] text-muted">{circle.showAmounts ? 'Amounts visible' : '% progress only'}</span>}
          />
          <div className={`${card} divide-y divide-[#eef0f1]`}>
            {ranked.map((m, i) => {
              const pct = memberPct(circle, m)
              const behind = !m.you && pct < group
              return (
                <div key={m.name} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-[16px] text-center text-[13px] font-bold text-muted">{i + 1}</span>
                    <Avatar initials={m.initials} size={36} dark={m.you} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-ink">
                        {m.you ? 'You' : m.name}
                        {i === 0 && pct > 0 && <TrophyIcon size={15} className="ml-1 inline-block align-[-2px] text-ada" />}
                      </p>
                      <Progress value={pct} className="mt-[6px]" />
                    </div>
                    <div className="w-[74px] shrink-0 text-right">
                      <p className="text-[14px] font-bold text-ink">{showValue(m.saved, m.you)}</p>
                      {behind && (
                        <button
                          type="button"
                          onClick={() => {
                            circleStore.log(circle.id, `You nudged ${m.name}`)
                            toast(`Nudge sent to ${m.name}`)
                          }}
                          className="text-[12.5px] font-semibold text-ada"
                        >
                          Nudge
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
            {invited.map((m) => {
              const manage = circle.isOwner && !!m.id
              return (
                <button
                  key={m.id ?? m.name}
                  type="button"
                  disabled={!manage}
                  onClick={() => setPending(m)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left disabled:cursor-default"
                >
                  <span className="w-[16px]" />
                  <Avatar initials={m.initials} size={36} />
                  <p className="min-w-0 flex-1 text-[15px] font-semibold text-muted">{m.name}</p>
                  {/* They join from the SMS link or their own Adawise app; the circle refreshes when it reopens */}
                  <Tag tone="amber">Invited</Tag>
                  {manage && <ChevronRight size={16} className="shrink-0 text-dot" />}
                </button>
              )
            })}
            {circle.members.length < MAX_CIRCLE_MEMBERS && (
              <button type="button" onClick={() => setInviting(true)} className="w-full px-4 py-3 text-left text-[14px] font-semibold text-ada">
                + Invite more people
              </button>
            )}
          </div>

          {/* How it works */}
          <SectionTitle title="Circle rules" />
          <div className={`${card} p-4`}>
            <ul className="flex flex-col gap-2 text-[14px] leading-snug text-ink">
              <Rule>
                Everyone saves towards their own <b>{ghs(circle.targetPerMember, 0)}</b> by {longDate(ends)}.
              </Rule>
              <Rule>
                Suggested plan: <b>{ghs(perPeriod, 0)}</b> every {per}.
              </Rule>
              <Rule>Each person owns their savings. No one can touch anyone else's money.</Rule>
              <Rule>{circle.showAmounts ? 'Members can see how much each person has saved.' : 'Members only see each other’s % progress, not amounts.'}</Rule>
            </ul>
          </div>

          {/* Activity */}
          <SectionTitle title="Activity" />
          <div className={`${card} overflow-hidden`}>
            <div className="divide-y divide-[#eef0f1]">
              {(showAllActivity ? circle.activity : circle.activity.slice(0, ACTIVITY_LIMIT)).map((a) => (
                <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="size-[8px] shrink-0 rounded-full bg-ink" />
                  <p className="min-w-0 flex-1 text-[14px] text-ink">{a.text}</p>
                  <span className="shrink-0 text-[12.5px] text-muted">{shortDate(a.date)}</span>
                </div>
              ))}
              {circle.activity.length === 0 && (
                <EmptyState compact icon={<UsersIcon size={24} />} title="Quiet so far" text="Savings and new members in this circle will show up here." />
              )}
            </div>
            <ShowAllToggle count={circle.activity.length} open={showAllActivity} onToggle={() => setShowAllActivity((v) => !v)} />
          </div>

        </div>
      </main>

      {/* ---- settings menu (top right) ---- */}
      <SettingsMenu open={menuOpen} onClose={() => setMenuOpen(false)} title="Circle settings" subtitle={circle.name}>
        {/* Only the owner can change these (the API refuses anyone else) */}
        {circle.isOwner && (
          <MenuGroup label="Circle">
            <MenuLink
              icon={PencilIcon}
              title="Circle name"
              desc={circle.name}
              onClick={() => {
                setMenuOpen(false)
                setRenaming(true)
              }}
            />
            <MenuToggle
              icon={EyeIcon}
              title="Show amounts to members"
              desc={circle.showAmounts ? 'Members see how much each person saved' : 'Members only see % progress'}
              on={circle.showAmounts}
              onChange={(v) =>
                void updateCircle(circle.id, { showAmounts: v })
                  .then(() => toast(v ? 'Members can now see amounts' : 'Members now only see % progress'))
                  .catch((e) => toast(errorText(e)))
              }
            />
          </MenuGroup>
        )}
        {circle.isOwner === false && (
          <MenuDanger
            icon={LeaveIcon}
            label="Leave circle"
            onClick={() => {
              setMenuOpen(false)
              setLeaving(true)
            }}
          />
        )}
      </SettingsMenu>

      <MoneySheet
        open={adding}
        mode="deposit"
        title="Add to your circle savings"
        to={circle.name}
        suggestions={[...new Set([perPeriod, 50, 100])]}
        max={me ? Math.max(0, Math.round((circle.targetPerMember - me.saved) * 100) / 100) : undefined}
        run={(amt) => contributeToCircle(circle, amt)}
        onClose={() => setAdding(false)}
        onDone={(amt) => {
          setAdding(false)
          toast(`${ghs(amt)} added to ${circle.name}`)
        }}
      />
      <MoneySheet
        open={withdrawing}
        mode="withdraw"
        title="Withdraw from your circle savings"
        to={circle.name}
        max={me?.saved}
        run={(amt) => withdrawFromCircle(circle, amt)}
        onClose={() => setWithdrawing(false)}
        onDone={(amt) => {
          setWithdrawing(false)
          toast(`${ghs(amt)} sent to your MoMo wallet`)
        }}
      />
      <ConfirmSheet
        open={leaving}
        title={`Leave ${circle.name}?`}
        text={`Your savings stay yours${me && me.saved > 0 ? ` (${ghs(me.saved)})` : ''}: they move into a personal goal called ${circle.name}. You'll stop seeing the others' progress, and you'd need a new invite to come back.`}
        confirmLabel="Leave circle"
        busyTitle="Leaving the circle…"
        run={() => leaveCircle(circle.id)}
        onClose={() => setLeaving(false)}
        onDone={() => navigate('/adawise/circles', { replace: true })}
      />
      <InviteSheet open={inviting} circle={circle} onClose={() => setInviting(false)} onToast={toast} />
      <PendingSheet circle={circle} member={pending} onClose={() => setPending(null)} onToast={toast} />
      <RenameSheet open={renaming} circle={circle} onClose={() => setRenaming(false)} onToast={toast} />
      {toastNode}
    </div>
  )
}

function Rule({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="mt-[7px] size-[6px] shrink-0 rounded-full bg-ada" />
      <span>{children}</span>
    </li>
  )
}

function InviteSheet({ open, circle, onClose, onToast }: { open: boolean; circle: Circle; onClose: () => void; onToast: (m: string) => void }) {
  // Picked by phone number (two contacts can share a name)
  const [picked, setPicked] = useState<string[]>([])
  const contacts = useContacts()
  const taken = new Set(circle.members.map((m) => m.name))
  const options = contacts.filter((c) => !taken.has(firstName(c.name)))
  const room = MAX_CIRCLE_MEMBERS - circle.members.length
  const close = () => {
    onClose()
    setTimeout(() => setPicked([]), 300)
  }
  const [busy, setBusy] = useState(false)
  const send = async () => {
    const people = contacts.filter((c) => picked.includes(c.phone))
    setBusy(true)
    try {
      await inviteToCircle(circle.id, people)
      const names = people.map((p) => firstName(p.name)).join(', ')
      onToast(`Invites sent to ${names}`)
      close()
    } catch (e) {
      onToast(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet open={open} onClose={close} label="Invite people">
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">Invite people</h2>
      <p className="mt-1 text-[14px] text-muted">
        {room} spot{room === 1 ? '' : 's'} left in {circle.name}
      </p>
      {options.length > 0 && (
      <div className={`${card} mt-4 divide-y divide-[#eef0f1]`}>
        {options.map((c) => {
          const on = picked.includes(c.phone)
          const full = !on && picked.length >= room
          return (
            <button
              key={c.phone}
              type="button"
              disabled={full}
              onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.phone) : [...p, c.phone]))}
              className={`flex w-full items-center gap-3 px-4 py-3 text-left ${full ? 'opacity-40' : ''}`}
            >
              <Avatar initials={initials(c.name)} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">{c.name}</span>
                <span className="block text-[12.5px] text-muted">{localPhone(c.phone)}</span>
              </span>
              <Check on={on} />
            </button>
          )
        })}
      </div>
      )}
      {contacts.length > 0 && options.length === 0 && <p className="mt-4 text-center text-[14px] text-muted">All your saved contacts are already in this circle.</p>}
      <AddContact
        key={open && options.length === 0 ? 'first' : 'more'}
        defaultOpen={options.length === 0}
        disabled={picked.length >= room}
        taken={picked}
        action="Add"
        fromPhone
        onAdd={(c) => setPicked((p) => (p.includes(c.phone) ? p : [...p, c.phone]))}
      />
      <div className="mt-5">
        <PrimaryButton disabled={!picked.length || busy} onClick={() => void send()}>
          {busy ? 'Sending invites…' : picked.length ? `Invite ${picked.length}` : 'Choose people'}
        </PrimaryButton>
      </div>
    </Sheet>
  )
}

function RenameSheet({ open, circle, onClose, onToast }: { open: boolean; circle: Circle; onClose: () => void; onToast: (m: string) => void }) {
  const [name, setName] = useState(circle.name)
  const [busy, setBusy] = useState(false)
  // Start from the current name each time the sheet opens
  useEffect(() => {
    if (open) setName(circle.name)
  }, [open, circle.name])
  const trimmed = name.trim()
  const ok = trimmed.length >= 2 && trimmed !== circle.name && !busy
  const save = async () => {
    if (!ok) return
    setBusy(true)
    try {
      await updateCircle(circle.id, { name: trimmed })
      onToast('Circle renamed')
      onClose()
    } catch (e) {
      onToast(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet open={open} onClose={onClose} label="Rename circle">
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">Rename circle</h2>
      <p className="mt-1 text-[14px] text-muted">Everyone in the circle sees the new name.</p>
      <div className="mt-4">
        <Field label="Circle name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} />
      </div>
      <div className="mt-5">
        <PrimaryButton disabled={!ok} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save name'}
        </PrimaryButton>
      </div>
    </Sheet>
  )
}

/** Owner: what to do with someone who hasn't joined yet */
function PendingSheet({ circle, member, onClose, onToast }: { circle: Circle; member: CircleMember | null; onClose: () => void; onToast: (m: string) => void }) {
  const [busy, setBusy] = useState<null | 'resend' | 'cancel'>(null)
  const [editing, setEditing] = useState(false)
  // Keep the name while the sheet slides away
  const [last, setLast] = useState<CircleMember | null>(null)
  useEffect(() => {
    if (member) setLast(member)
    else setEditing(false)
  }, [member])
  const m = member ?? last
  const run = async (kind: 'resend' | 'cancel') => {
    if (!member?.id) return
    setBusy(kind)
    try {
      if (kind === 'resend') {
        await resendCircleInvite(circle.id, member.id)
        onToast(`Invite sent again to ${member.name}`)
      } else {
        await cancelCircleInvite(circle.id, member.id)
        onToast(`Invite to ${member.name} cancelled`)
      }
      onClose()
    } catch (e) {
      onToast(errorText(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      <Sheet open={member !== null && !editing} onClose={() => !busy && onClose()} label="Pending invite">
        <h2 className="mt-4 text-[20px] font-bold text-ada-dark">{m?.name}</h2>
        <p className="mt-1 text-[14px] text-muted">Hasn't joined {circle.name} yet. They get an SMS with a link to join.</p>
        <div className="mt-5 flex flex-col gap-2">
          <PrimaryButton disabled={!!busy} onClick={() => void run('resend')}>
            {busy === 'resend' ? 'Sending…' : 'Send the invite again'}
          </PrimaryButton>
          <button type="button" disabled={!!busy} onClick={() => setEditing(true)} className="h-[46px] w-full rounded-full text-[15px] font-semibold text-ada disabled:opacity-60">
            Edit name or number
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => void run('cancel')}
            className="h-[46px] w-full rounded-full text-[15px] font-semibold text-[#c23a3a] disabled:opacity-60"
          >
            {busy === 'cancel' ? 'Cancelling…' : 'Cancel invite'}
          </button>
        </div>
      </Sheet>
      <EditInviteSheet
        open={member !== null && editing}
        title="Edit invite"
        initialName={m?.name ?? ''}
        initialPhone={m?.phone}
        onSave={async (patch) => {
          await editCircleInvite(circle.id, m!.id!, patch)
          onClose()
        }}
        onClose={() => setEditing(false)}
        onToast={onToast}
      />
    </>
  )
}
