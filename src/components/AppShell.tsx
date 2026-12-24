import { VIDEO_PRIVACY_NOTE } from '../ai/privacy'
import type { ReactNode } from 'react'
import { CheckIcon, LogoMark, ShieldIcon } from './icons'

export type WorkflowStep = 'setup' | 'analyzing' | 'review'

const STEPS: { id: WorkflowStep; label: string; hint: string }[] = [
  { id: 'setup', label: 'Event & video', hint: 'Choose event, upload clip' },
  { id: 'analyzing', label: 'Pose analysis', hint: 'Runs on this device' },
  { id: 'review', label: 'Review', hint: 'Skeleton & measurements' },
]

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-tight">
        Stride<span className="text-lime-accent">Lab</span>
      </span>
    </div>
  )
}

export function AppShell({ step, children }: { step: WorkflowStep; children: ReactNode }) {
  const activeIndex = STEPS.findIndex((s) => s.id === step)
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-ink-700 bg-ink-900 px-5 py-6 lg:flex">
        <Logo />
        <nav aria-label="Workflow" className="mt-10">
          <p className="mb-3 text-[11px] font-medium uppercase tracking-wider text-ink-400">Workflow</p>
          <ol className="space-y-1">
            {STEPS.map((s, i) => {
              const done = i < activeIndex
              const active = i === activeIndex
              return (
                <li
                  key={s.id}
                  aria-current={active ? 'step' : undefined}
                  className={`flex items-start gap-3 rounded-lg px-2.5 py-2 ${active ? 'bg-ink-800' : ''}`}
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] ${
                      done ? 'bg-lime-accent/15 text-lime-accent' : active ? 'bg-lime-accent text-ink-950' : 'bg-ink-800 text-ink-400'
                    }`}
                  >
                    {done ? <CheckIcon width={12} height={12} strokeWidth={3} /> : i + 1}
                  </span>
                  <span>
                    <span className={`block text-sm ${active ? 'font-medium text-ink-100' : 'text-ink-300'}`}>{s.label}</span>
                    <span className="block text-xs text-ink-400">{s.hint}</span>
                  </span>
                </li>
              )
            })}
          </ol>
        </nav>
        <div className="mt-auto rounded-xl border border-ink-700 bg-ink-850 p-3.5 text-xs leading-relaxed text-ink-400">
          <div className="mb-1.5 flex items-center gap-1.5 font-medium text-ink-300">
            <ShieldIcon width={14} height={14} className="text-lime-accent" /> Private by design
          </div>
          Videos are processed in your browser. {VIDEO_PRIVACY_NOTE}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-ink-700 bg-ink-900/95 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <span className="rounded-full border border-ink-700 px-2.5 py-1 text-xs text-ink-300">
          {activeIndex + 1}/{STEPS.length} · {STEPS[activeIndex]?.label}
        </span>
      </header>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</main>
    </div>
  )
}
