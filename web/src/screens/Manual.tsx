// User manual: how Adawise works, reached from Profile. Collapsible sections (accordion),
// first one open. Content lives in lib/manual.ts; this screen only renders it.
import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { ADA_DARK, DetailHeader, card, goBack } from '../components/ada'
import { ChevronRight, LockIcon } from '../components/icons'
import { BulbIcon } from '../components/goalIcons'
import { useThemeColor } from '../lib/useThemeColor'
import { MANUAL, type ManualBlock, type ManualSection, type SectionLink } from '../lib/manual'

export function Manual() {
  useThemeColor(ADA_DARK)
  const navigate = useNavigate()
  // First section open; the rest collapsed. Deep-links add to this set.
  const [open, setOpen] = useState<Set<string>>(() => new Set(MANUAL[0] ? [MANUAL[0].id] : []))
  const refs = useRef<Record<string, HTMLDivElement | null>>({})

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // A link inside the manual opens the target section and brings it into view
  const openSection = (id: string) => {
    setOpen((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))
    setTimeout(() => refs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  return (
    <div className="font-ada relative flex h-full flex-col bg-[#f4f6f7]">
      <main className="min-h-0 flex-1 overflow-y-auto pb-[calc(40px+env(safe-area-inset-bottom))]">
        <DetailHeader title="User manual" onBack={() => goBack(navigate, '/adawise/profile')}>
          <div className="flex flex-col items-center px-6 pb-9 pt-1 text-center">
            <span className="grid size-[64px] place-items-center rounded-full bg-white/10 ring-1 ring-white/20">
              <BookIcon size={34} />
            </span>
            <p className="mt-3 text-[20px] font-bold leading-tight">How Adawise works</p>
            <p className="mt-2 text-[14px] text-white/75">Tap a topic to open it.</p>
          </div>
        </DetailHeader>

        <div className="mx-4 mt-5 flex flex-col gap-3">
          {MANUAL.map((section) => (
            <Accordion
              key={section.id}
              section={section}
              isOpen={open.has(section.id)}
              onToggle={() => toggle(section.id)}
              onLink={openSection}
              innerRef={(el) => {
                refs.current[section.id] = el
              }}
            />
          ))}
        </div>
      </main>
    </div>
  )
}

function Accordion({
  section,
  isOpen,
  onToggle,
  onLink,
  innerRef,
}: {
  section: ManualSection
  isOpen: boolean
  onToggle: () => void
  onLink: (id: string) => void
  innerRef: (el: HTMLDivElement | null) => void
}) {
  const panelId = `manual-panel-${section.id}`
  const headerId = `manual-header-${section.id}`
  return (
    // scroll-mt clears the curved detail header when a deep-link scrolls here
    <div ref={innerRef} className={`${card} scroll-mt-4 overflow-hidden`}>
      <h2>
        <button
          type="button"
          id={headerId}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-[#f7f9f9]"
        >
          <span className="text-[16px] font-bold text-ada-dark">{section.title}</span>
          <span className={`shrink-0 text-dot transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`}>
            <ChevronRight size={18} />
          </span>
        </button>
      </h2>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={panelId}
            role="region"
            aria-labelledby={headerId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-3 border-t border-[#eef0f1] px-4 pb-5 pt-4">
              {section.blocks.map((block, i) => (
                <Block key={i} block={block} onLink={onLink} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Block({ block, onLink }: { block: ManualBlock; onLink: (id: string) => void }) {
  switch (block.kind) {
    case 'p':
      return (
        <p className="text-[14.5px] leading-relaxed text-ink">
          {block.text}
          {block.link && <SectionLinkButton link={block.link} onLink={onLink} />}
        </p>
      )
    case 'subhead':
      return <h3 className="mt-1 text-[15px] font-bold text-ada-dark">{block.text}</h3>
    case 'list':
      return (
        <ul className="flex flex-col gap-2">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-2 text-[14.5px] leading-snug text-ink">
              <span className="mt-[8px] size-[6px] shrink-0 rounded-full bg-ada" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )
    case 'steps':
      return (
        <ol className="flex flex-col gap-3">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-3 text-[14.5px] leading-snug text-ink">
              <span className="grid size-[24px] shrink-0 place-items-center rounded-full bg-[#eef0f1] text-[12.5px] font-bold text-ada-dark">{i + 1}</span>
              <span className="pt-[2px]">{item}</span>
            </li>
          ))}
        </ol>
      )
    case 'note':
      return (
        <p className="flex gap-2 rounded-[14px] bg-ada-soft px-4 py-3 text-[13px] leading-relaxed text-ada-dark">
          <BulbIcon size={18} className="mt-[1px] shrink-0 text-ada" />
          <span>{block.text}</span>
        </p>
      )
    case 'warning':
      return (
        <div className="rounded-[14px] bg-[#fff4d6] px-4 py-3 text-[#8a6300]">
          <p className="flex gap-2 text-[13.5px] font-semibold leading-relaxed">
            <LockIcon size={18} className="mt-[1px] shrink-0" />
            <span>{block.text}</span>
          </p>
          {block.link && (
            <div className="mt-1 pl-[26px]">
              <SectionLinkButton link={block.link} onLink={onLink} tone="amber" />
            </div>
          )}
        </div>
      )
    case 'glossary':
      return (
        <dl className="divide-y divide-[#eef0f1] overflow-hidden rounded-[12px] bg-[#f7f9f9]">
          {block.items.map((item) => (
            <div key={item.term} className="px-3 py-[10px]">
              <dt className="text-[14px] font-bold text-ada-dark">{item.term}</dt>
              <dd className="mt-[2px] text-[13.5px] leading-snug text-muted">{item.def}</dd>
            </div>
          ))}
        </dl>
      )
  }
}

function SectionLinkButton({ link, onLink, tone }: { link: SectionLink; onLink: (id: string) => void; tone?: 'amber' }) {
  return (
    <button
      type="button"
      onClick={() => onLink(link.to)}
      className={`text-left text-[13.5px] font-semibold underline underline-offset-[3px] active:opacity-60 ${
        tone === 'amber' ? 'text-[#8a6300]' : 'ml-1 text-ada'
      }`}
    >
      {link.label}
    </button>
  )
}

/** Open-book glyph, drawn to match the app's thin-stroke icons */
function BookIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 6c-1.8-1.3-4-2-6.5-2-.8 0-1.5.6-1.5 1.4v11.2c0 .8.7 1.4 1.5 1.4 2.5 0 4.7.7 6.5 2 1.8-1.3 4-2 6.5-2 .8 0 1.5-.6 1.5-1.4V5.4C20 4.6 19.3 4 18.5 4 16 4 13.8 4.7 12 6z" />
      <path d="M12 6v14" />
    </svg>
  )
}
