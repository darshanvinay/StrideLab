// Copies the MediaPipe WASM runtime out of node_modules and downloads the pose
// model so the app can serve both from its own origin (no CDN at runtime).
// Runs automatically before `npm run dev` and `npm run build`.
import { copyFile, mkdir, readdir, stat, writeFile, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const wasmSrc = join(root, 'node_modules/@mediapipe/tasks-vision/wasm')
const wasmDest = join(root, 'public/mediapipe/wasm')
const modelDest = join(root, 'public/mediapipe/models/pose_landmarker_full.task')
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task'

async function exists(path) {
  try {
    return (await stat(path)).size > 0
  } catch {
    return false
  }
}

await mkdir(wasmDest, { recursive: true })
for (const file of await readdir(wasmSrc)) {
  await copyFile(join(wasmSrc, file), join(wasmDest, file))
}
console.log('[setup-mediapipe] WASM runtime copied to public/mediapipe/wasm')

if (await exists(modelDest)) {
  console.log('[setup-mediapipe] Pose model already present')
} else {
  await mkdir(dirname(modelDest), { recursive: true })
  try {
    console.log('[setup-mediapipe] Downloading pose model (~9 MB)…')
    const res = await fetch(MODEL_URL)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const tmp = `${modelDest}.part`
    await writeFile(tmp, Buffer.from(await res.arrayBuffer()))
    await rename(tmp, modelDest)
    console.log('[setup-mediapipe] Pose model saved to public/mediapipe/models')
  } catch (err) {
    // Not fatal: the app falls back to fetching the model from Google's CDN.
    console.warn(`[setup-mediapipe] Could not download pose model (${err.message}). The app will fetch it at runtime instead.`)
  }
}
