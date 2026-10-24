import { MEASUREMENT_DEFS } from '../metrics/measurements'
import type { MetricGroup, MetricGroupId } from '../metrics/groups'
import type { FrameMeasurements, Measurement } from '../types'
import { AlertIcon, InfoIcon } from './icons'
import { Panel } from './ui'

interface MetricsPanelProps {
  groups: MetricGroup[]
  measurements: FrameMeasurements
  hasPose: boolean
  timeMs: number
  selectedGroup: MetricGroupId
  onSelectGroup: (id: MetricGroupId) => void
}

const SIDE_DOT: Record<string, string> = {
  left: 'bg-side-left',
  right: 'bg-side-right',
  center: 'bg-lime-accent',
}

function ConfidenceTag({ m }: { m: Measurement }) {
  if (m.level === 'reliable') return null
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
        m.level === 'low' ? 'bg-amber-400/10 text-amber-300' : 'bg-ink-700 text-ink-400'
      }`}
    >
      {m.level === 'low' && <AlertIcon width={10} height={10} />}
      {m.level === 'low' ? 'Low confidence' : 'Unavailable'}
    </span>
  )
}

function MeasurementValue({ m }: { m: Measurement }) {
  const def = MEASUREMENT_DEFS[m.id]
  const sideLabel = def.side === 'center' ? 'Torso' : def.side === 'left' ? 'Left' : 'Right'
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-ink-400">
        <span className={`h-2 w-2 rounded-full ${SIDE_DOT[def.side]}`} aria-hidden="true" />
        {sideLabel}
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {m.value !== null ? (
          <span className={`font-mono text-2xl font-semibold tabular-nums ${m.level === 'low' ? 'text-ink-300' : 'text-ink-100'}`}>
            {m.value.toFixed(0)}°
          </span>
        ) : (
          <span className="text-sm font-medium text-ink-400">Unavailable</span>
        )}
        {m.value !== null && <ConfidenceTag m={m} />}
      </div>
      {m.detail && m.value !== null && <p className="mt-0.5 text-xs text-ink-400">{m.detail}</p>}
    </div>
  )
}

export function MetricsPanel({ groups, measurements, hasPose, timeMs, selectedGroup, onSelectGroup }: MetricsPanelProps) {
  return (
    <Panel
      title="Movement measurements"
      action={<span className="font-mono text-xs tabular-nums text-ink-400">t = {(timeMs / 1000).toFixed(2)} s</span>}
    >
      {!hasPose && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2.5 text-sm text-amber-200">
          <AlertIcon className="mt-0.5 shrink-0" width={16} height={16} />
          No person was detected in this frame, so no measurements are available.
        </div>
      )}
      <ul className="space-y-2.5">
        {groups.map((group) => {
          const selected = group.id === selectedGroup
          const definition = MEASUREMENT_DEFS[group.series[0]].definition
          return (
            <li key={group.id}>
              <button
                type="button"
                onClick={() => onSelectGroup(group.id)}
                aria-pressed={selected}
                className={`w-full rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-accent ${
                  selected ? 'border-lime-accent/50 bg-ink-800' : 'border-ink-700 hover:border-ink-600'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink-100">{group.label}</span>
                  <span title={definition} className="text-ink-400">
                    <InfoIcon width={14} height={14} />
                    {!selected && <span className="sr-only">{definition}</span>}
                  </span>
                </div>
                <div className={`grid gap-3 ${group.series.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {group.series.map((id) => (
                    <MeasurementValue key={id} m={measurements[id]} />
                  ))}
                </div>
                {selected && <p className="mt-2.5 border-t border-ink-700 pt-2.5 text-xs leading-relaxed text-ink-400">{definition}</p>}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-ink-400">
        Angles are 2D estimates projected onto the camera plane. They are most meaningful for side-on footage and are not laboratory-grade
        biomechanics measurements.
      </p>
    </Panel>
  )
}
