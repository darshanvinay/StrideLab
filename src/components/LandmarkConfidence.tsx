import { CONFIDENCE_LANDMARKS } from '../pose/landmarks'
import { landmarkConfidence, levelFor, MIN_VISIBILITY, RELIABLE_VISIBILITY } from '../metrics/reliability'
import type { PoseLandmark } from '../types'
import { Panel } from './ui'

function Bar({ value, side }: { value: number; side: 'left' | 'right' }) {
  const level = levelFor(value)
  const pct = Math.round(value * 100)
  return (
    <div className="flex items-center gap-2" title={`${side === 'left' ? 'Left' : 'Right'}: ${pct}% visibility (${level})`}>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700">
        <div
          className={`h-full rounded-full ${side === 'left' ? 'bg-side-left' : 'bg-side-right'} ${level === 'reliable' ? '' : 'opacity-40'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={`w-9 text-right font-mono text-xs tabular-nums ${level === 'unavailable' ? 'text-ink-600' : level === 'low' ? 'text-amber-300' : 'text-ink-300'}`}>
        {pct}%
      </span>
    </div>
  )
}

export function LandmarkConfidence({ landmarks }: { landmarks: PoseLandmark[] | null }) {
  return (
    <Panel title="Landmark confidence">
      {landmarks ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-400">
              <th className="pb-2 font-normal">Joint</th>
              <th className="pb-2 pl-3 font-normal">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-side-left" /> Left
                </span>
              </th>
              <th className="pb-2 pl-3 font-normal">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-side-right" /> Right
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {CONFIDENCE_LANDMARKS.map((row) => (
              <tr key={row.label}>
                <td className="py-1 pr-2 text-ink-300">{row.label}</td>
                <td className="w-[40%] py-1 pl-3">
                  <Bar value={landmarkConfidence(landmarks[row.left])} side="left" />
                </td>
                <td className="w-[40%] py-1 pl-3">
                  <Bar value={landmarkConfidence(landmarks[row.right])} side="right" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-ink-400">No landmarks detected in this frame.</p>
      )}
      <p className="mt-3 text-xs leading-relaxed text-ink-400">
        MediaPipe visibility score per landmark. ≥{Math.round(RELIABLE_VISIBILITY * 100)}% is treated as reliable; {Math.round(MIN_VISIBILITY * 100)}–
        {Math.round(RELIABLE_VISIBILITY * 100)}% as low confidence; below that the landmark is not used. Occluded far-side limbs typically score low in
        side-on footage.
      </p>
    </Panel>
  )
}
