import { LifebuoyIcon } from './icons'
import { Progress } from './ada'
import { ghs } from '../lib/demoData'
import { usePocket } from '../lib/emergency'

export function EmergencyPocketCard({
  onClick,
  money = ghs,
}: {
  onClick: () => void
  money?: (n: number) => string
}) {
  const pocket = usePocket()
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-[16px] bg-white px-4 py-[14px] text-left shadow-[0_2px_12px_rgba(0,0,0,0.06)] active:bg-[#f7f9f9]"
    >
      <span className="flex items-center gap-3">
        <span className="text-ada-dark">
          <LifebuoyIcon size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ada-dark">Emergency pocket</span>
          <span className="block text-[12.5px] text-muted">
            {pocket.full ? 'At your limit. Payments now go 100% to your goals' : 'Fills from your safety slices'}
          </span>
        </span>
        <span className="shrink-0 text-[14.5px] font-bold text-ink">
          {money(pocket.balance)} <span className="text-[12px] font-medium text-muted">/ {ghs(pocket.cap, 0)}</span>
        </span>
      </span>
      <Progress value={(pocket.balance / pocket.cap) * 100} className="mt-3" />
    </button>
  )
}
