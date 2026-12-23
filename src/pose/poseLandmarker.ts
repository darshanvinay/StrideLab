import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'

const BASE = import.meta.env.BASE_URL
/** WASM runtime copied from node_modules by scripts/setup-mediapipe.mjs. */
const WASM_PATH = `${BASE}mediapipe/wasm`
/** Self-hosted model first; Google's model CDN as a fallback. Neither receives any video data. */
const MODEL_URLS = [
  `${BASE}mediapipe/models/pose_landmarker_full.task`,
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
]

/** People detected per frame; the athlete is then picked out by `trackAthlete.ts`. */
const MAX_PEOPLE = 4

export type Delegate = 'GPU' | 'CPU'

export interface LoadedLandmarker {
  landmarker: PoseLandmarker
  delegate: Delegate
}

let modelBytesPromise: Promise<Uint8Array> | null = null

async function fetchModelBytes(): Promise<Uint8Array> {
  const errors: string[] = []
  for (const url of MODEL_URLS) {
    try {
      const res = await fetch(url)
      // The dev server answers unknown paths with index.html, so check the content type too.
      const type = res.headers.get('content-type') ?? ''
      if (!res.ok || type.includes('text/html')) {
        errors.push(`${url}: HTTP ${res.status}`)
        continue
      }
      return new Uint8Array(await res.arrayBuffer())
    } catch (err) {
      errors.push(`${url}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  throw new Error(`Could not download the pose model.\n${errors.join('\n')}`)
}

async function create(delegate: Delegate): Promise<LoadedLandmarker> {
  modelBytesPromise ??= fetchModelBytes().catch((err) => {
    modelBytesPromise = null // allow retry
    throw err
  })
  const [fileset, modelAssetBuffer] = await Promise.all([
    FilesetResolver.forVisionTasks(WASM_PATH),
    modelBytesPromise,
  ])
  const landmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer, delegate },
    runningMode: 'IMAGE',
    numPoses: MAX_PEOPLE,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    outputSegmentationMasks: false,
  })

  return { landmarker, delegate }
}

/**
 * Creates a Pose Landmarker for one analysis run; the caller must `close()` it.
 *
 * IMAGE mode treats every frame on its own. VIDEO mode smooths landmarks over
 * time, which makes them trail behind sprinting limbs by several frames, and it
 * carries the tracked person over into the next clip.
 *
 * Tries the GPU delegate first and falls back to CPU if WebGL initialization fails.
 */
export async function createPoseLandmarker(preferred: Delegate = 'GPU'): Promise<LoadedLandmarker> {
  const order: Delegate[] = preferred === 'GPU' ? ['GPU', 'CPU'] : ['CPU']
  let lastError: unknown
  for (const delegate of order) {
    try {
      return await create(delegate)
    } catch (err) {
      lastError = err
      console.warn(`[StrideLab] Pose Landmarker failed to initialize with ${delegate} delegate`, err)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to initialize the pose model.')
}
