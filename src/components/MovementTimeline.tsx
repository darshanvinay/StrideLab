import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { MEASUREMENT_DEFS } from '../metrics/measurements'
import type { MetricGroup, MetricGroupId } from '../metrics/groups'
import { nearestFrameIndex } from '../lib/frames'
import { SIDE_COLORS } from '../pose/landmarks'
import type { AnalyzedFrame, FrameMeasurements, Measurement, MeasurementId } from '../types'
import { Panel } from './ui'

interface MovementTimelineProps {
  frames: AnalyzedFrame[]
  measurements: FrameMeasurements[]
  durationMs: number
  groups: MetricGroup[]
  selectedGroup: MetricGroupId
  onSelectGroup: (id: MetricGroupId) => void
  currentIndex: number
  onSeekToFrame: (index: number) => void
}

const HEIGHT = 200
const STRIP_H = 6
const M = { top: 12, right: 52, bottom: 24 + STRIP_H + 8, left: 36 }

function seriesColor(id: MeasurementId) {
  return SIDE_COLORS[MEASUREMENT_DEFS[id].side]
}

function seriesName(id: MeasurementId) {
  const side = MEASUREMENT_DEFS[id].side
  return side === 'left' ? 'Left' : side === 'right' ? 'Right' : 'Torso'
}

function formatValue(m: Measurement) {
  if (m.value === null) return 'Unavailable'
  return `${m.value.toFixed(0)}°${m.level === 'low' ? ' (low conf.)' : ''}`
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** Time ticks spaced at least ~44px apart so labels never collide on narrow screens. */
function timeTicks(durationS: number, plotWidth: number) {
  const pxPerSecond = plotWidth / Math.max(durationS, 1e-6)
  const step = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => s * pxPerSecond >= 44) ?? 120
  const ticks: number[] = []
  for (let t = 0; t <= durationS + 1e-9; t += step) ticks.push(t)
  return ticks
}

export function MovementTimeline({
  frames,
  measurements,
  durationMs,
  groups,
  selectedGroup,
  onSelectGroup,
  currentIndex,
  onSeekToFrame,
}: MovementTimelineProps) {
  const group = groups.find((g) => g.id === selectedGroup) ?? groups[0]
  const [containerRef, width] = useElementWidth<HTMLDivElement>()
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [showTable, setShowTable] = useState(false)

  const isTorso = group.id === 'torso'
  const yMax = useMemo(() => {
    if (!isTorso) return 180
    const max = Math.max(0, ...measurements.map((m) => m.torso.value ?? 0))
    return Math.max(45, Math.ceil(max / 15) * 15)
  }, [isTorso, measurements])
  const yTicks = useMemo(() => {
    const step = isTorso ? 15 : 45
    const ticks: number[] = []
    for (let v = 0; v <= yMax; v += step) ticks.push(v)
    return ticks
  }, [isTorso, yMax])

  const plotW = Math.max(0, width - M.left - M.right)
  const plotH = HEIGHT - M.top - M.bottom
  const x = (timeMs: number) => M.left + (durationMs > 0 ? (timeMs / durationMs) * plotW : 0)
  const y = (v: number) => M.top + plotH - (v / yMax) * plotH

  // One path for reliable segments and one for segments touching a low-confidence point; gaps where unavailable.
  const paths = useMemo(() => {
    if (plotW <= 0) return []
    return group.series.map((id) => {
      let reliable = ''
      let low = ''
      let last: { x: number; y: number; v: number } | null = null
      for (let i = 0; i < frames.length; i++) {
        const m = measurements[i][id]
        if (m.value === null) {
          last = null
          continue
        }
        const px = M.left + (frames[i].timeMs / durationMs) * plotW
        const py = M.top + plotH - (m.value / yMax) * plotH
        if (last) {
          const isLow = m.level === 'low' || measurements[i - 1][id].level === 'low'
          const seg = `M${last.x.toFixed(1)},${last.y.toFixed(1)}L${px.toFixed(1)},${py.toFixed(1)}`
          if (isLow) low += seg
          else reliable += seg
        }
        last = { x: px, y: py, v: m.value }
      }
      // Last available point, for the direct label at the right edge.
      let lastValue: number | null = null
      for (let i = frames.length - 1; i >= 0 && lastValue === null; i--) lastValue = measurements[i][id].value
      return { id, reliable, low, lastValue }
    })
  }, [group, frames, measurements, durationMs, plotW, plotH, yMax])

  // Direct labels at the right edge, nudged apart if they would collide.
  const labels = useMemo(() => {
    const items = paths
      .filter((p) => p.lastValue !== null)
      .map((p) => ({ id: p.id, y: M.top + plotH - ((p.lastValue as number) / yMax) * plotH }))
      .sort((a, b) => a.y - b.y)
    for (let i = 1; i < items.length; i++) {
      if (items[i].y - items[i - 1].y < 14) items[i].y = items[i - 1].y + 14
    }
    return items
  }, [paths, plotH, yMax])

  const indexAtPointer = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const t = ((px - M.left) / Math.max(1, plotW)) * durationMs
    return nearestFrameIndex(frames, Math.min(durationMs, Math.max(0, t)))
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      e.stopPropagation()
      const next = Math.min(frames.length - 1, Math.max(0, currentIndex + (e.key === 'ArrowLeft' ? -1 : 1)))
      onSeekToFrame(next)
    }
  }

  const activeIndex = hoverIndex ?? currentIndex
  const tooltipFrame = hoverIndex !== null ? frames[hoverIndex] : null
  const durationS = durationMs / 1000

  return (
    <Panel
      title="Movement timeline"
      action={
        <button
          type="button"
          onClick={() => setShowTable((s) => !s)}
          aria-pressed={showTable}
          className="rounded-md px-2 py-1 text-xs text-ink-400 hover:bg-ink-800 hover:text-ink-100"
        >
          {showTable ? 'Show chart' : 'Show table'}
        </button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap rounded-lg border border-ink-700 p-0.5" role="tablist" aria-label="Measurement">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={g.id === group.id}
              onClick={() => onSelectGroup(g.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                g.id === group.id ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-100'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-300">
          {group.series.map((id) => (
            <span key={id} className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full" style={{ background: seriesColor(id) }} />
              {seriesName(id)}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 text-ink-400">
            <svg width="16" height="4" aria-hidden="true">
              <line x1="0" y1="2" x2="16" y2="2" stroke="#8a8f98" strokeWidth="2" strokeDasharray="3 3" />
            </svg>
            Low confidence
          </span>
        </div>
      </div>

      <div ref={containerRef} className="relative">
        {showTable ? (
          <div className="max-h-72 overflow-auto rounded-lg border border-ink-700">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-800 text-left text-xs text-ink-400">
                <tr>
                  <th className="px-3 py-2 font-normal">Time (s)</th>
                  {group.series.map((id) => (
                    <th key={id} className="px-3 py-2 font-normal">
                      {MEASUREMENT_DEFS[id].label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="font-mono text-xs tabular-nums">
                {frames.map((f, i) => (
                  <tr
                    key={f.timeMs}
                    onClick={() => onSeekToFrame(i)}
                    className={`cursor-pointer border-t border-ink-700/60 ${i === currentIndex ? 'bg-lime-accent/10 text-ink-100' : 'text-ink-300 hover:bg-ink-800'}`}
                  >
                    <td className="px-3 py-1.5">{(f.timeMs / 1000).toFixed(3)}</td>
                    {group.series.map((id) => (
                      <td key={id} className={`px-3 py-1.5 ${measurements[i][id].value === null ? 'text-ink-600' : ''}`}>
                        {f.landmarks ? formatValue(measurements[i][id]) : 'No person'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            {width > 0 && (
              <svg
                width={width}
                height={HEIGHT}
                role="img"
                aria-label={`${group.label} over time. Click to jump to a frame; use arrow keys to step.`}
                tabIndex={0}
                onKeyDown={onKeyDown}
                onPointerMove={(e) => setHoverIndex(indexAtPointer(e))}
                onPointerLeave={() => setHoverIndex(null)}
                onClick={(e) => onSeekToFrame(indexAtPointer(e))}
                className="block cursor-crosshair touch-none select-none focus-visible:outline-2 focus-visible:outline-lime-accent"
              >
                {/* Grid + y axis */}
                {yTicks.map((v) => (
                  <g key={v}>
                    <line x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)} stroke="#24272c" strokeWidth={1} />
                    <text x={M.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-ink-400 font-mono text-[10px]">
                      {v}°
                    </text>
                  </g>
                ))}
                {/* X axis ticks */}
                {timeTicks(durationS, plotW).map((t) => (
                  <text key={t} x={x(t * 1000)} y={HEIGHT - 4} textAnchor="middle" className="fill-ink-400 font-mono text-[10px]">
                    {Number(t.toFixed(2))}s
                  </text>
                ))}

                {/* Series */}
                {paths.map((p) => (
                  <g key={p.id}>
                    <path d={p.low} fill="none" stroke={seriesColor(p.id)} strokeWidth={2} strokeDasharray="3 3" strokeOpacity={0.55} />
                    <path d={p.reliable} fill="none" stroke={seriesColor(p.id)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  </g>
                ))}
                {labels.map((l) => (
                  <text key={l.id} x={M.left + plotW + 8} y={l.y} dy="0.32em" className="fill-ink-300 text-[11px]">
                    {seriesName(l.id)}
                  </text>
                ))}

                {/* Pose detection strip */}
                {frames.map((f, i) => {
                  const x0 = x(f.timeMs)
                  const x1 = i + 1 < frames.length ? x(frames[i + 1].timeMs) : M.left + plotW
                  return (
                    <rect
                      key={f.timeMs}
                      x={x0}
                      y={M.top + plotH + 6}
                      width={Math.max(0.5, x1 - x0)}
                      height={STRIP_H}
                      fill={f.landmarks ? '#33373e' : '#f59e0b'}
                      fillOpacity={f.landmarks ? 1 : 0.6}
                    />
                  )
                })}

                {/* Current/hover cursor */}
                {activeIndex >= 0 && frames[activeIndex] && (
                  <g pointerEvents="none">
                    <line
                      x1={x(frames[activeIndex].timeMs)}
                      x2={x(frames[activeIndex].timeMs)}
                      y1={M.top}
                      y2={M.top + plotH + 6 + STRIP_H}
                      stroke={hoverIndex !== null ? '#8a8f98' : '#eceef1'}
                      strokeWidth={hoverIndex !== null ? 1 : 1.5}
                    />
                    {group.series.map((id) => {
                      const v = measurements[activeIndex][id].value
                      if (v === null) return null
                      return (
                        <circle
                          key={id}
                          cx={x(frames[activeIndex].timeMs)}
                          cy={y(v)}
                          r={4}
                          fill={seriesColor(id)}
                          stroke="#131518"
                          strokeWidth={2}
                        />
                      )
                    })}
                  </g>
                )}
              </svg>
            )}

            {tooltipFrame && hoverIndex !== null && (
              <div
                className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-lg border border-ink-600 bg-ink-900/95 px-3 py-2 text-xs shadow-xl"
                style={{
                  left: Math.min(Math.max(0, x(tooltipFrame.timeMs) + 12), Math.max(0, width - 160)),
                }}
              >
                <div className="mb-1 font-mono text-ink-400">{(tooltipFrame.timeMs / 1000).toFixed(2)} s</div>
                {tooltipFrame.landmarks ? (
                  group.series.map((id) => (
                    <div key={id} className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 text-ink-300">
                        <span className="h-2 w-2 rounded-full" style={{ background: seriesColor(id) }} />
                        {seriesName(id)}
                      </span>
                      <span className="font-mono text-ink-100">{formatValue(measurements[hoverIndex][id])}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-amber-300">No person detected</div>
                )}
              </div>
            )}
            <p className="mt-2 text-xs text-ink-400">
              Click the chart to jump to a frame. The strip under the chart shows pose detection per sampled frame
              <span className="mx-1 inline-block h-2 w-3 rounded-sm bg-ink-600 align-middle" />
              detected
              <span className="mx-1 inline-block h-2 w-3 rounded-sm bg-amber-500/60 align-middle" />
              no person.
            </p>
          </>
        )}
      </div>
    </Panel>
  )
}
