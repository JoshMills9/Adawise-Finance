// Top-right settings menu used on the goal and circle detail screens:
// a gear in the header opens a grouped panel of settings, with a destructive action at the bottom.
import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronRight } from './icons'
import type { Icon } from './ada'

/** Gear button for DetailHeader's `right` slot; turns a quarter-turn while the menu is open */
export function SettingsGear({ open, onToggle, label = 'Settings' }: { open: boolean; onToggle: () => void; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={onToggle}
      className="grid size-11 place-items-center active:opacity-60"
    >
      <motion.svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{ rotate: open ? 90 : 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </motion.svg>
    </button>
  )
}

/** The panel itself; render it at the screen's root (a `relative` container) */
export function SettingsMenu({ open, onClose, title, subtitle, children }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.button
          key="menu-backdrop"
          type="button"
          aria-label="Close menu"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="absolute inset-0 z-40 cursor-default bg-black/20"
        />
      )}
      {open && (
        <motion.div
          key="menu-panel"
          role="menu"
          initial={{ opacity: 0, scale: 0.85, y: -12 }}
          animate={{ opacity: 1, scale: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 28 } }}
          exit={{ opacity: 0, scale: 0.9, y: -8, transition: { duration: 0.18, ease: 'easeIn' } }}
          style={{ transformOrigin: 'top right' }}
          className="font-ada absolute right-3 top-[calc(env(safe-area-inset-top)+50px)] z-50 max-h-[calc(100%-env(safe-area-inset-top)-70px)] w-[min(340px,calc(100%-24px))] overflow-y-auto rounded-[22px] bg-white p-2 shadow-[0_16px_40px_rgba(8,20,30,0.22)]"
        >
          <div className="px-3 pb-2 pt-2">
            <p className="text-[16px] font-bold text-ada-dark">{title}</p>
            {subtitle && <p className="truncate text-[12.5px] text-muted">{subtitle}</p>}
          </div>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-2">
      <p className="px-3 pb-[6px] text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted">{label}</p>
      <div className="divide-y divide-[#e6ecee] overflow-hidden rounded-[16px] bg-[#f4f7f8]">{children}</div>
    </div>
  )
}

const tile = 'grid size-[32px] shrink-0 place-items-center rounded-[10px] bg-white'

export function MenuToggle({ icon: I, title, desc, on, onChange, disabled }: { icon: Icon; title: string; desc: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex w-full items-center gap-3 px-3 py-[11px] text-left active:bg-[#eef2f3] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={`${tile} transition-colors ${on ? 'text-ada' : 'text-muted'}`}>
        <I size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold text-ink">{title}</span>
        <span className="block text-[12px] leading-snug text-muted">{desc}</span>
      </span>
      <span className={`relative h-[24px] w-[40px] shrink-0 rounded-full transition-colors ${on ? 'bg-ada' : 'bg-[#c5d0d1]'}`}>
        <span className={`absolute top-[3px] size-[18px] rounded-full bg-white shadow transition-all ${on ? 'left-[19px]' : 'left-[3px]'}`} />
      </span>
    </button>
  )
}

/** A row that opens something else (a sheet or screen) */
export function MenuLink({ icon: I, title, desc, onClick, children }: { icon: Icon; title: string; desc?: string; onClick: () => void; children?: ReactNode }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="flex w-full items-center gap-3 px-3 py-[11px] text-left active:bg-[#eef2f3]">
      <span className={`${tile} text-ada`}>
        <I size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold text-ink">{title}</span>
        {desc && <span className="block truncate text-[12px] leading-snug text-muted">{desc}</span>}
        {children}
      </span>
      <ChevronRight size={16} className="shrink-0 text-dot" />
    </button>
  )
}

/** Destructive action, set apart at the bottom of the menu */
export function MenuDanger({ icon: I = TrashIcon, label, onClick }: { icon?: Icon; label: string; onClick: () => void }) {
  return (
    <div className="mt-4 overflow-hidden rounded-[16px] bg-[#fdf3f3]">
      <button type="button" role="menuitem" onClick={onClick} className="flex w-full items-center gap-3 px-3 py-[11px] text-left active:bg-[#fbe6e6]">
        <span className={`${tile} text-[#c23a3a]`}>
          <I size={18} />
        </span>
        <span className="text-[14.5px] font-semibold text-[#c23a3a]">{label}</span>
      </button>
    </div>
  )
}

export function TrashIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" />
    </svg>
  )
}

export function LeaveIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10" />
    </svg>
  )
}

export function PencilIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" />
    </svg>
  )
}
