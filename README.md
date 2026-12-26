# StrideLab

In-browser sprint video analysis. Upload a short clip, run MediaPipe Pose Landmarker on it locally, and review a skeleton overlay with estimated 2D joint angles frame by frame. Fixed rules compare a block start with published sprint data and pick one thing to work on, with a cue and a drill. Videos are processed in the browser and are sent to Google Gemini only when the athlete agrees and asks for an AI explanation.

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173
```

`npm run dev` and `npm run build` first run `scripts/setup-mediapipe.mjs`. It copies the MediaPipe WASM runtime into `public/mediapipe/wasm` and downloads the pose model (~9 MB) into `public/mediapipe/models`, so both are served from the app's own origin. If the model download fails, the app fetches it from Google's model CDN at runtime instead.

Other scripts: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run preview`.

## How it works

1. **Analysis** (`src/pose/processVideo.ts`): a hidden `<video>` is seeked to every source frame, up to 60 per second and capped at 600 frames per clip. `src/pose/trackAthlete.ts` picks the athlete and follows them, and each frame is cropped around them before it goes to the Pose Landmarker in IMAGE mode (VIDEO mode smooths over time and lags behind sprinting limbs). Every result is stored with the exact timestamp of its frame.
2. **Overlay** (`src/components/PoseOverlay.tsx`, `src/pose/drawPose.ts`): a canvas sits on top of the video. A `requestAnimationFrame` / `requestVideoFrameCallback` loop draws the analyzed frame nearest to the current media time, outside React. Landmarks are mapped into the video's `object-fit: contain` rect, so alignment holds at any size or aspect ratio.
3. **Measurements** (`src/metrics/`): angles are computed in pixel space from landmark coordinates.

| Measurement | Landmarks | Definition |
|---|---|---|
| Knee | hip, knee, ankle | Interior angle at the knee (180° = straight) |
| Hip | shoulder, hip, knee | Interior angle at the hip (180° = thigh in line with torso) |
| Elbow | shoulder, elbow, wrist | Interior angle at the elbow |
| Torso lean | shoulders + hips | Hip-midpoint→shoulder-midpoint line vs image vertical. Falls back to one side if the other is occluded |

Each measurement's confidence is the lowest MediaPipe visibility (capped by presence) among its landmarks: ≥ 0.65 is reliable, 0.40–0.65 is shown as **Low confidence**, and below that it is **Unavailable**.

## AI coach report

After analysis, StrideLab can explain its supported measurements with Gemini. Video is sent to Google only after the athlete checks the consent box and presses the button. Each follow-up question sends it again. The API key stays on the server. If Gemini is unavailable, the deterministic measurements and observations remain visible. Local [Ollama](https://ollama.com) with Qwen3 remains optional.

### Gemini setup (default)

1. Create a Gemini API key in Google AI Studio.
2. Copy `.env.example` to `.env.local` and set `GEMINI_API_KEY` there. Do not use a `VITE_` prefix on the key.
3. Run `npm run dev`. If it was already running, stop it and start it again so it reads the new key. After analyzing a clip, approve sending that clip to Gemini in the coaching panel.

The default [`gemini-3.5-flash-lite` model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) supports video and is listed on [Google's free tier](https://ai.google.dev/gemini-api/docs/pricing), subject to your project's eligibility and rate limits. Change `VITE_GEMINI_MODEL` to another video-capable model if needed. The server route is available at `/api/coach` in Vite development/preview and as `api/coach.ts` on a compatible Node serverless deployment. Configure `GEMINI_API_KEY` and `VITE_GEMINI_MODEL` on the deployment host. The server prints the token count of each request, which is what Google bills on a paid tier. AI uploads are capped at 12 MB, independently of the 50 MB local analysis limit.

### Local Ollama setup

Set `VITE_AI_PROVIDER=ollama` in `.env.local`, then:

1. **Install Ollama** from https://ollama.com/download (macOS, Windows, Linux). On Linux you can also run `curl -fsSL https://ollama.com/install.sh | sh`.
2. **Download the model** (one-time, ≈2.5 GB):
   ```bash
   ollama pull qwen3:4b
   ```
3. **Start the Ollama service.** Open the Ollama app (it runs in the menu bar or system tray), or run:
   ```bash
   ollama serve
   ```
   Check it's up with `curl http://127.0.0.1:11434/api/version`.
4. **Run StrideLab** with `npm run dev` and analyze a clip.

The first report takes longer (roughly 10–60 s) while Ollama loads the model into memory. If Ollama isn't running or the model hasn't been pulled, the panel says so and shows the commands to fix it.

### Configuration

All settings are optional. Copy `.env.example` to `.env.local` and restart the dev server.

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | unset | Server-only API key; without it, the deterministic report still works |
| `VITE_GEMINI_MODEL` | `gemini-3.5-flash-lite` | Video-capable Gemini model ID |
| `VITE_AI_MODEL` | `qwen3:4b` | Ollama model tag, e.g. `qwen3:8b` for better quality on a stronger machine |
| `VITE_AI_PROVIDER` | `gemini` | `ollama` uses the local model; `none` disables AI explanations |
| `VITE_AI_BASE_URL` | `/ollama` | API base URL as seen by the browser |
| `STRIDELAB_OLLAMA_URL` | `http://127.0.0.1:11434` | Where the dev/preview server forwards `/ollama` |

Sampling settings (temperature, context size, output limit) live in `src/ai/config.ts`.

### How the coaching report works

The report has three layers. Only the last one uses AI.

1. **Measured** (`src/metrics/`, `src/coaching/signals.ts`): joint angles, signed torso lean, horizontal foot separation and limb speed relative to the hip, all computed from MediaPipe landmarks.
2. **Rule-based analysis** (`src/coaching/`, deterministic, unit-tested):
   - *Segmentation:* finds the stationary start and the first movement (sustained limb motion), then each step. A step is marked at its widest foot split, from the distance between the feet (so left/right mix-ups do not matter), using a physical minimum and maximum step duration, and a rhythm-consistency check that rejects erratic sequences caused by missed steps or left/right leg swaps.
   - *Observations:* start position, first movement, torso progression step by step, left/right step timing, and left/right knee angles **at the same point of the step**. Each observation records what was measured, the time interval, why it might matter, confidence, limitations, whether an interpretation is justified, and what extra evidence would be needed.
   - *Camera angle:* `src/metrics/cameraAngle.ts` estimates how far the camera is from side-on around each moment. Torso angles are corrected up to 35°; beyond that they are not used.
   - *Coaching plan:* `startPlan.ts` compares the "set" position and first steps with published values and picks one entry from `library.ts` (fix, likely cause, cue, drill, next check, sources). If nothing differs clearly, it gives a practice session instead of an invented fault. The entries have not been reviewed by a qualified coach yet, and the reference values describe elite male finalists.
   - *Acceleration:* `accelerationPlan.ts` checks the later steps for a torso that comes up too soon, all at once, or not at all, and for step rate. Rules that depend on the step number need a visible start and an unbroken step count. Step rate does not depend on the camera angle, so it also works for oblique clips.
   - *Noise thresholds:* a difference must exceed typical 2D pose error (for example, 10° between left and right knee, consistent across neighbouring steps). Whole-clip medians and ranges are never used as findings.
3. **AI explanation** (`src/ai/`, optional): the model explains the coaching plan in plain words: what to do, how to do the drill, and how to tell whether it helped. It may not replace the plan. Without a plan it explains the measurements. The chat also receives the measurements. Gemini gets the consented clip as well; Ollama never does. `factCheck.ts` compares every number and unit with the cited evidence, and removes claims about things StrideLab does not measure, performance promises, ideal values, scores, and drills that are not in the coaching plan. Only the unsupported sentences are removed. The model then gets one chance to correct its answer, without the clip being sent again, and the page lists what was still removed. It checks wording, so it can miss a false statement without a number.

### Deployment

The Gemini route needs a Node runtime and `GEMINI_API_KEY`; static-only hosting cannot serve it. The included `api/coach.ts` is for Node serverless deployments. The key is never shipped in the frontend bundle. The route enforces a 17 MB JSON body limit, a 12 MB decoded-video limit, same-origin browser requests, and a basic per-instance request limit. The host must also permit request bodies of this size. For example, [Vercel Functions currently limit request bodies to 4.5 MB](https://vercel.com/docs/functions/limitations), so clips larger than about 3 MB need a different upload path or a host with a larger request limit. Production deployments should add host-level authentication and distributed rate limiting before exposing an application-owned key to a large audience.

To use Ollama in production, build with `VITE_AI_PROVIDER=ollama` and point `VITE_AI_BASE_URL` to your own protected server. That origin is added to the CSP automatically.

## Privacy

`index.html` limits browser connections to the app origin and MediaPipe model CDN. Gemini video requests go through the same-origin server route. StrideLab does not persist uploaded footage, but Google processes the video when the athlete consents. Google says free-tier inputs may be used to improve its products; check the terms for your chosen tier and obtain appropriate permission before sending another person's footage. Local Ollama keeps video on the device. The CSP also blocks MediaPipe usage telemetry sent to `odml.pa.googleapis.com`.

## Limitations

- All angles are 2D projections onto the camera plane. They are only meaningful for roughly side-on footage and are not lab-grade biomechanics.
- Measurements exist only at analyzed frames. During playback the overlay shows the nearest one, without interpolation.
- Up to four people are detected and the one crouching or running is followed. In busy scenes this can still pick someone other than the athlete.
- Far-side limbs in side-on footage are often occluded, so those measurements are frequently low confidence or unavailable.
- The coaching library covers block starts and acceleration. Top speed gets measurements but no plan yet. Gemini is asked to look at 24 frames per second, the most it accepts, and fewer in clips over 20 seconds. That is still less than the up to 60 StrideLab measures, so a very short moment can fall between frames.
- Anthropic Claude and image-frame extraction have not been added yet.
- Codec support depends on the browser (for example, HEVC `.mov` from iPhones won't decode in most desktop Chrome builds).
