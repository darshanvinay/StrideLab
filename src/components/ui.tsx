import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function Panel({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-ink-700 bg-ink-850 ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-ink-700 px-4 py-3 sm:px-5">
          {title && <h2 className="text-sm font-semibold tracking-tight text-ink-100">{title}</h2>}
          {action}
        </header>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  )
}

type Variant = 'primary' | 'secondary' | 'ghost'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-violet-950/30 hover:brightness-110 disabled:bg-none disabled:bg-ink-700 disabled:text-ink-400',
  secondary: 'border border-ink-600 bg-ink-800 text-ink-100 hover:border-ink-400 disabled:text-ink-400',
  ghost: 'text-ink-300 hover:bg-ink-800 hover:text-ink-100 disabled:text-ink-600',
}

export function Button({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-accent disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  )
}

export function StepLabel({ step, children }: { step: number; children: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-ink-400">
      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-ink-800 font-mono text-[11px] text-lime-accent">{step}</span>
      {children}
    </div>
  )
}
