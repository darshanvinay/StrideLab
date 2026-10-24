export interface Point2D {
  x: number
  y: number
}

/**
 * Converts a normalized landmark to pixel space. Angles must be measured in
 * pixels: normalized x and y are scaled by different dimensions (width vs
 * height), so measuring in normalized units would distort every angle on
 * non-square video.
 */
export function toPixels(p: Point2D, width: number, height: number): Point2D {
  return { x: p.x * width, y: p.y * height }
}

export function midpoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/**
 * Interior angle ABC in degrees (0–180) at vertex B, from the 2D vectors B→A and B→C.
 * Returns null when either segment is degenerate (zero length).
 */
export function angleAt(a: Point2D, b: Point2D, c: Point2D): number | null {
  const v1x = a.x - b.x
  const v1y = a.y - b.y
  const v2x = c.x - b.x
  const v2y = c.y - b.y
  const len1 = Math.hypot(v1x, v1y)
  const len2 = Math.hypot(v2x, v2y)
  if (len1 < 1e-6 || len2 < 1e-6) return null
  const cos = (v1x * v2x + v1y * v2y) / (len1 * len2)
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}

/**
 * Signed angle in degrees between the segment from→to and the upward vertical
 * of the image. 0 = upright; positive = top leans toward image right;
 * negative = toward image left. Image y grows downward, hence the negation.
 */
export function angleFromVertical(from: Point2D, to: Point2D): number | null {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.hypot(dx, dy) < 1e-6) return null
  return (Math.atan2(dx, -dy) * 180) / Math.PI
}
