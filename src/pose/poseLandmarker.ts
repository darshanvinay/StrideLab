import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'

const BASE = import.meta.env.BASE_URL
/** WASM runtime copied from node_modules by scripts/setup-mediapipe.mjs. */
const WASM_PATH = `${BASE}mediapipe/wasm`
/** Self-hosted model first; Google's model CDN as a fallback. Neither receives any video data. */
const MODEL_URLS = [
  `${BASE}mediapipe/models/pose_landmarker_full.task`,
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
]

export type Delegate = 'GPU' | 'CPU'

export interface LoadedLandmarker {
  landmarker: PoseLandmarker
  delegate: Delegate
  /**
   * Returns a timestamp for `detectForVideo`. VIDEO mode requires strictly
   * increasing timestamps for the lifetime of the landmarker, including across
   * separate analysis runs, so this is decoupled from the clip's own time.
   */
  nextTimestamp: (videoTimeMs: number) => number
  /** Marks the start of a new clip so its timestamps continue after the previous run. */
  beginClip: () => void
}

let modelBytesPromise: Promise<Uint8Array> | null = null
const instances = new Map<Delegate, Promise<LoadedLandmarker>>()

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
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputSegmentationMasks: false,
  })

  let last = 0
  let clipOffset = 0
  return {
    landmarker,
    delegate,
    beginClip: () => {
      clipOffset = last + 1000
    },
    nextTimestamp: (videoTimeMs) => {
      last = Math.max(last + 1, Math.round(clipOffset + videoTimeMs))
      return last
    },
  }
}

/**
 * Returns a shared Pose Landmarker in VIDEO mode, creating it on first use.
 * Tries the GPU delegate first and falls back to CPU if WebGL initialization fails.
 */
export async function getPoseLandmarker(preferred: Delegate = 'GPU'): Promise<LoadedLandmarker> {
  const order: Delegate[] = preferred === 'GPU' ? ['GPU', 'CPU'] : ['CPU']
  let lastError: unknown
  for (const delegate of order) {
    let promise = instances.get(delegate)
    if (!promise) {
      promise = create(delegate)
      instances.set(delegate, promise)
    }
    try {
      return await promise
    } catch (err) {
      instances.delete(delegate)
      lastError = err
      console.warn(`[StrideLab] Pose Landmarker failed to initialize with ${delegate} delegate`, err)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to initialize the pose model.')
}

/** Discards a landmarker instance (e.g. after a GPU runtime failure) so the next call recreates it. */
export function discardPoseLandmarker(delegate: Delegate) {
  const promise = instances.get(delegate)
  instances.delete(delegate)
  promise?.then((l) => l.landmarker.close()).catch(() => {})
}
