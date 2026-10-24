import type { AnalysisSummary } from '../analysis/types'
import { InfoIcon } from './icons'

function PredictionCard({ label, units }: { label: string; units: string }) {
  return (
    <article className="rounded-2xl border border-white/8 bg-gradient-to-br from-indigo-500/[.07] to-fuchsia-500/[.025] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-[.12em] text-ink-400">{label}</p>
        <span className="rounded-full border border-white/8 px-2 py-0.5 font-mono text-[10px] text-ink-400">{units}</span>
      </div>
      <p className="mt-5 text-base font-semibold text-ink-100">Insufficient calibrated data</p>
      <p className="mt-2 text-xs leading-5 text-ink-400">A known distance and supported camera geometry are required before StrideLab can calculate this responsibly.</p>
    </article>
  )
}

export function PerformanceSnapshot({ summary }: { summary: AnalysisSummary }) {
  return (
    <section className="rounded-2xl border border-ink-700 bg-ink-850">
      <header className="flex items-center justify-between gap-3 border-b border-ink-700 px-4 py-3 sm:px-5">
        <div><h2 className="text-sm font-semibold text-ink-100">Performance snapshot</h2><p className="mt-0.5 text-xs text-ink-400">Calibration-aware estimates</p></div>
        <span className="rounded-full bg-violet-400/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide text-violet-200">Preview</span>
      </header>
      <div className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          <PredictionCard label="Predicted 100m" units="seconds" />
          <PredictionCard label="Predicted top speed" units="m/s · km/h" />
        </div>
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/6 bg-white/[.025] px-3 py-2.5 text-xs leading-5 text-ink-400">
          <InfoIcon width={14} className="mt-0.5 shrink-0 text-violet-300" />
          <span>{summary.clip.analyzedFrames} frames analyzed at {summary.clip.sampleFps} fps. These describe movement, but cannot establish real-world distance or speed.</span>
        </div>
      </div>
    </section>
  )
}
