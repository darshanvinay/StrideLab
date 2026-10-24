import type { PoseLandmark } from '../types'
import { landmarkLevel } from '../metrics/reliability'
import { SIDE_COLORS, SKELETON_CONNECTIONS, SKELETON_JOINTS } from './landmarks'

export interface ContentRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The rectangle the video image actually occupies inside its element when
 * rendered with `object-fit: contain` (letterboxed / pillarboxed).
 */
export function containRect(boxWidth: number, boxHeight: number, videoWidth: number, videoHeight: number): ContentRect {
  if (!videoWidth || !videoHeight || !boxWidth || !boxHeight) return { x: 0, y: 0, width: boxWidth, height: boxHeight }
  const scale = Math.min(boxWidth / videoWidth, boxHeight / videoHeight)
  const width = videoWidth * scale
  const height = videoHeight * scale
  return { x: (boxWidth - width) / 2, y: (boxHeight - height) / 2, width, height }
}

export interface DrawOptions {
  /** Device pixel ratio the canvas backing store is scaled by. */
  dpr: number
  /** Optionally emphasize these landmark indices (e.g. the joints of a selected measurement). */
  highlight?: ReadonlySet<number>
}

/**
 * Draws a pose skeleton onto a canvas whose CSS size matches the video element.
 * Connections are skipped when either endpoint is unreliable; low-confidence
 * joints are drawn hollow so they are distinguishable from reliable ones.
 */
export function drawPose(
  ctx: CanvasRenderingContext2D,
  landmarks: PoseLandmark[] | null,
  rect: ContentRect,
  { dpr, highlight }: DrawOptions,
) {
  const { canvas } = ctx
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (!landmarks) return

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.save()
  // Landmarks can be extrapolated slightly past the frame edge; never draw into the letterbox bars.
  ctx.beginPath()
  ctx.rect(rect.x, rect.y, rect.width, rect.height)
  ctx.clip()
  const px = (lm: PoseLandmark) => rect.x + lm.x * rect.width
  const py = (lm: PoseLandmark) => rect.y + lm.y * rect.height
  // Scale stroke widths gently with the rendered size so they read on both phone and desktop.
  const unit = Math.max(1, Math.min(2.2, rect.height / 420))

  ctx.lineCap = 'round'
  for (const [a, b, side] of SKELETON_CONNECTIONS) {
    const la = landmarks[a]
    const lb = landmarks[b]
    if (!la || !lb) continue
    const levelA = landmarkLevel(la)
    const levelB = landmarkLevel(lb)
    if (levelA === 'unavailable' || levelB === 'unavailable') continue
    const lowConfidence = levelA === 'low' || levelB === 'low'
    ctx.strokeStyle = SIDE_COLORS[side]
    ctx.globalAlpha = lowConfidence ? 0.4 : 0.95
    ctx.lineWidth = 3 * unit
    ctx.setLineDash(lowConfidence ? [4 * unit, 4 * unit] : [])
    ctx.beginPath()
    ctx.moveTo(px(la), py(la))
    ctx.lineTo(px(lb), py(lb))
    ctx.stroke()
  }
  ctx.setLineDash([])

  for (const [index, side] of SKELETON_JOINTS) {
    const lm = landmarks[index]
    if (!lm) continue
    const level = landmarkLevel(lm)
    if (level === 'unavailable') continue
    const isHighlighted = highlight?.has(index) ?? false
    const radius = (isHighlighted ? 6 : 4) * unit
    ctx.globalAlpha = level === 'low' ? 0.6 : 1
    ctx.beginPath()
    ctx.arc(px(lm), py(lm), radius, 0, Math.PI * 2)
    // 2px dark ring keeps joints legible over bright footage.
    ctx.lineWidth = 2 * unit
    ctx.strokeStyle = '#0a0b0d'
    ctx.stroke()
    if (level === 'low') {
      ctx.lineWidth = 1.5 * unit
      ctx.strokeStyle = SIDE_COLORS[side]
      ctx.stroke()
    } else {
      ctx.fillStyle = isHighlighted ? '#ffffff' : SIDE_COLORS[side]
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  ctx.restore()
}
