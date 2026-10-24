/**
 * BlazePose landmark indices used by MediaPipe Pose Landmarker (33 points).
 * https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
 */
export const LANDMARK = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const

export type Side = 'left' | 'right' | 'center'

/** Body (non-face) connections drawn on the overlay. Face points are omitted to reduce clutter. */
export const SKELETON_CONNECTIONS: ReadonlyArray<readonly [number, number, Side]> = [
  [LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER, 'center'],
  [LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP, 'center'],
  [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_HIP, 'left'],
  [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_HIP, 'right'],
  [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_ELBOW, 'left'],
  [LANDMARK.LEFT_ELBOW, LANDMARK.LEFT_WRIST, 'left'],
  [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_ELBOW, 'right'],
  [LANDMARK.RIGHT_ELBOW, LANDMARK.RIGHT_WRIST, 'right'],
  [LANDMARK.LEFT_HIP, LANDMARK.LEFT_KNEE, 'left'],
  [LANDMARK.LEFT_KNEE, LANDMARK.LEFT_ANKLE, 'left'],
  [LANDMARK.LEFT_ANKLE, LANDMARK.LEFT_HEEL, 'left'],
  [LANDMARK.LEFT_HEEL, LANDMARK.LEFT_FOOT_INDEX, 'left'],
  [LANDMARK.LEFT_ANKLE, LANDMARK.LEFT_FOOT_INDEX, 'left'],
  [LANDMARK.RIGHT_HIP, LANDMARK.RIGHT_KNEE, 'right'],
  [LANDMARK.RIGHT_KNEE, LANDMARK.RIGHT_ANKLE, 'right'],
  [LANDMARK.RIGHT_ANKLE, LANDMARK.RIGHT_HEEL, 'right'],
  [LANDMARK.RIGHT_HEEL, LANDMARK.RIGHT_FOOT_INDEX, 'right'],
  [LANDMARK.RIGHT_ANKLE, LANDMARK.RIGHT_FOOT_INDEX, 'right'],
]

/** Landmarks drawn as joints on the overlay, with their body side. */
export const SKELETON_JOINTS: ReadonlyArray<readonly [number, Side]> = [
  [LANDMARK.NOSE, 'center'],
  [LANDMARK.LEFT_SHOULDER, 'left'],
  [LANDMARK.RIGHT_SHOULDER, 'right'],
  [LANDMARK.LEFT_ELBOW, 'left'],
  [LANDMARK.RIGHT_ELBOW, 'right'],
  [LANDMARK.LEFT_WRIST, 'left'],
  [LANDMARK.RIGHT_WRIST, 'right'],
  [LANDMARK.LEFT_HIP, 'left'],
  [LANDMARK.RIGHT_HIP, 'right'],
  [LANDMARK.LEFT_KNEE, 'left'],
  [LANDMARK.RIGHT_KNEE, 'right'],
  [LANDMARK.LEFT_ANKLE, 'left'],
  [LANDMARK.RIGHT_ANKLE, 'right'],
  [LANDMARK.LEFT_HEEL, 'left'],
  [LANDMARK.RIGHT_HEEL, 'right'],
  [LANDMARK.LEFT_FOOT_INDEX, 'left'],
  [LANDMARK.RIGHT_FOOT_INDEX, 'right'],
]

/** Key landmarks listed in the confidence panel. */
export const CONFIDENCE_LANDMARKS: ReadonlyArray<{ label: string; left: number; right: number }> = [
  { label: 'Shoulder', left: LANDMARK.LEFT_SHOULDER, right: LANDMARK.RIGHT_SHOULDER },
  { label: 'Elbow', left: LANDMARK.LEFT_ELBOW, right: LANDMARK.RIGHT_ELBOW },
  { label: 'Wrist', left: LANDMARK.LEFT_WRIST, right: LANDMARK.RIGHT_WRIST },
  { label: 'Hip', left: LANDMARK.LEFT_HIP, right: LANDMARK.RIGHT_HIP },
  { label: 'Knee', left: LANDMARK.LEFT_KNEE, right: LANDMARK.RIGHT_KNEE },
  { label: 'Ankle', left: LANDMARK.LEFT_ANKLE, right: LANDMARK.RIGHT_ANKLE },
]

export const SIDE_COLORS: Record<Side, string> = {
  left: '#3987e5',
  right: '#d95926',
  center: '#c6f432',
}
