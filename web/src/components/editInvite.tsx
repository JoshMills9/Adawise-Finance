// Changing someone's name, number (and for a goal partner, role and relationship) while their invite is still waiting.
// Only what changed is sent. A new number gets a fresh SMS link, so the old link stops working.
import { useEffect, useState } from 'react'
import { Chip, Field, HeartIcon, Option, PrimaryButton, Sheet } from './ada'
import { RELATIONSHIPS, type Relationship } from '../lib/demoData'
import { isPhone, toE164 } from '../lib/format'
import { errorText, type InvitePatch } from '../lib/adawise'
import { toField } from './contacts'

type Role = 'saver' | 'supporter'

/** Optional "how do you know them?" chips for a goal partner; tap the chosen one again to clear it */
export function RelationshipPicker({ value, onChange, name }: { value?: Relationship; onChange: (r: Relationship | undefined) => void; name?: string }) {
  return (
    <div className="mt-4">
      <p className="text-[14px] font-semibold text-ada-dark">
        How do you know {name || 'them'}? <span className="font-normal text-muted">(optional)</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {(Object.keys(RELATIONSHIPS) as Relationship[]).map((r) => (
          <Chip key={r} selected={value === r} onClick={() => onChange(value === r ? undefined : r)}>
            {RELATIONSHIPS[r]}
          </Chip>
        ))}
      </div>
    </div>
  )
}

export function EditInviteSheet({
  open,
  title,
  initialName,
  initialPhone = '',
  initialRole,
  initialRelationship,
  onSave,
  onClose,
  onToast,
  lockPhone = false,
  subtitle = 'Only works until they answer.',
  doneText = 'Invite updated',
}: {
  open: boolean
  title: string
  /** Accepted partners: their number is their account, so only the name and relationship change */
  lockPhone?: boolean
  subtitle?: string
  doneText?: string
  initialName: string
  /** Leave empty when the API doesn't tell us the number (then a blank field means "keep it") */
  initialPhone?: string
  /** Pass for goal partners to let the role and relationship change too */
  initialRole?: Role
  initialRelationship?: Relationship
  onSave: (patch: InvitePatch & { role?: Role; relationship?: Relationship | '' }) => Promise<void>
  onClose: () => void
  onToast: (m: string) => void
}) {
  const startPhone = initialPhone ? toField(initialPhone) : ''
  const [name, setName] = useState(initialName)
  const [phone, setPhone] = useState(startPhone)
  const [role, setRole] = useState<Role | undefined>(initialRole)
  const [relationship, setRelationship] = useState<Relationship | undefined>(initialRelationship)
  const [busy, setBusy] = useState(false)

  // Start from what the invite has now each time the sheet opens
  useEffect(() => {
    if (!open) return
    setName(initialName)
    setPhone(startPhone)
    setRole(initialRole)
    setRelationship(initialRelationship)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const phoneChanged = phone.trim() !== startPhone && phone.trim() !== ''
  const badPhone = phoneChanged && !isPhone(phone)
  const nameChanged = name.trim() !== initialName
  const roleChanged = !!initialRole && role !== initialRole
  const relationshipChanged = !!initialRole && relationship !== initialRelationship
  const ok = name.trim().length > 0 && !badPhone && (nameChanged || phoneChanged || roleChanged || relationshipChanged) && !busy

  const save = async () => {
    if (!ok) return
    setBusy(true)
    try {
      await onSave({
        ...(nameChanged && { name: name.trim() }),
        ...(phoneChanged && { phone: toE164(phone) }),
        ...(roleChanged && { role }),
        ...(relationshipChanged && { relationship: relationship ?? '' }),
      })
      onToast(doneText)
      onClose()
    } catch (e) {
      onToast(errorText(e)) // e.g. it was already answered, the number is taken, or the daily invite limit
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} label={title}>
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">{title}</h2>
      <p className="mt-1 text-[14px] text-muted">{subtitle}</p>
      <div className="mt-4 flex flex-col gap-3">
        <Field label="Name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} />
        {!lockPhone && <Field
          label="MoMo number"
          placeholder={initialPhone ? '24 000 0000' : 'Leave blank to keep their number'}
          inputMode="tel"
          prefix="+233"
          value={phone}
          error={badPhone}
          hint={badPhone ? 'Use a Ghana mobile number' : phoneChanged ? 'A new number gets a fresh invite by SMS' : undefined}
          onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, '').slice(0, 12))}
        />}
      </div>
      {/* "Save with me" is gone (it never gave them a goal); an older invite can be switched to a supporter */}
      {initialRole === 'saver' && (
        <div className="mt-4 flex flex-col gap-3">
          <Option selected={role === 'supporter'} onClick={() => setRole('supporter')} icon={HeartIcon} title="Make them a supporter" desc="They follow your progress, encourage you and can help through Save Me. To save together, start a WiseCircle." />
        </div>
      )}
      {initialRole && <RelationshipPicker value={relationship} onChange={setRelationship} name={name.trim().split(/\s+/)[0]} />}
      <div className="mt-5">
        <PrimaryButton disabled={!ok} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save changes'}
        </PrimaryButton>
      </div>
    </Sheet>
  )
}
