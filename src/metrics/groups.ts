import type { MeasurementId } from '../types'

export type MetricGroupId = 'knee' | 'hip' | 'elbow' | 'torso'

export interface MetricGroup {
  id: MetricGroupId
  label: string
  /** Series plotted/listed for the group: [left, right] for paired joints, a single series for torso. */
  series: MeasurementId[]
}

export const METRIC_GROUPS: MetricGroup[] = [
  { id: 'knee', label: 'Knee angle', series: ['leftKnee', 'rightKnee'] },
  { id: 'hip', label: 'Hip angle', series: ['leftHip', 'rightHip'] },
  { id: 'elbow', label: 'Elbow angle', series: ['leftElbow', 'rightElbow'] },
  { id: 'torso', label: 'Torso lean', series: ['torso'] },
]

/** Groups whose measurements are all enabled for the given event. */
export function groupsForEvent(measurements: readonly MeasurementId[]): MetricGroup[] {
  return METRIC_GROUPS.filter((g) => g.series.every((id) => measurements.includes(id)))
}
