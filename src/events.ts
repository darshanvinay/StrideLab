import type { MeasurementId, SportEventId } from './types'

export interface SportEvent {
  id: SportEventId
  name: string
  description: string
  /** Measurements shown in the insights panel for this event, in display order. */
  measurements: MeasurementId[]
  /** Tips shown on the upload screen to help users record a usable clip. */
  filmingTips: string[]
}

/**
 * Supported events. To add an event (e.g. triple jump), extend `SportEventId`
 * in types.ts and add an entry here with the measurements relevant to it.
 */
export const SPORT_EVENTS: SportEvent[] = [
  {
    id: '100m',
    name: '100m Sprint',
    description: 'Max-velocity and acceleration mechanics from a side-on clip.',
    measurements: ['leftKnee', 'rightKnee', 'leftHip', 'rightHip', 'leftElbow', 'rightElbow', 'torso'],
    filmingTips: [
      'Film side-on (perpendicular to the lane) for the most meaningful 2D angles.',
      'Keep the full body in frame — head to feet.',
      'Use a steady camera and good lighting; avoid heavy motion blur.',
      'Short clips (2–10 s) of one athlete work best.',
    ],
  },
]

export function getSportEvent(id: SportEventId): SportEvent {
  const event = SPORT_EVENTS.find((e) => e.id === id)
  if (!event) throw new Error(`Unknown event: ${id}`)
  return event
}
