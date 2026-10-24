import type { AnalyzedFrame } from '../types'

/** Index of the analyzed frame nearest to `timeMs` (frames are sorted by time). */
export function nearestFrameIndex(frames: AnalyzedFrame[], timeMs: number): number {
  if (frames.length === 0) return -1
  let lo = 0
  let hi = frames.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (frames[mid].timeMs < timeMs) lo = mid + 1
    else hi = mid
  }
  if (lo > 0 && Math.abs(frames[lo - 1].timeMs - timeMs) <= Math.abs(frames[lo].timeMs - timeMs)) return lo - 1
  return lo
}
