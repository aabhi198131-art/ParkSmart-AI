import clsx from 'clsx'

export default function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={clsx('flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 64 64" className="size-9 shrink-0" aria-hidden>
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#10b981" />
            <stop offset="1" stopColor="#0ea5e9" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="#0b1630" />
        <path d="M22 46V18h12a9 9 0 0 1 0 18h-6" fill="none" stroke="url(#lg)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="44" cy="44" r="4" fill="#22d3ee" />
      </svg>
      <span className={clsx('text-lg font-extrabold tracking-tight', light ? 'text-white' : 'text-slate-900 dark:text-white')}>
        ParkSmart<span className="text-emerald-500"> AI</span>
      </span>
    </span>
  )
}
