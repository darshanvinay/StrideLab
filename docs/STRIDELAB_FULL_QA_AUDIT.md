# StrideLab full QA audit

Audit date: 23 December 2026. Commit audited: `fe91d07` (`main`). Nothing in the application was changed.

## 1. Executive summary

StrideLab looks polished and is unusually careful about what a phone video can and cannot prove. The analysis underneath does not yet earn that trust. With two real block-start clips it produced confident, wrong statements about where the start was, which foot was forward and how many steps were taken. In one ordinary sequence it analyzed the wrong person.

The five problems that matter most:

1. **The second clip in a session can be corrupted by the first.** Uploading Clip A and then Clip B without refreshing made StrideLab track the starter standing beside the blocks, not the sprinter. The report described "a fairly upright standing position" for an athlete crouched in blocks. (SL-01)
2. **Neither sampling mode gets the start and the steps right.** Clip A at the default setting finds the start but misses four of the first 13 steps, while stating "9 steps were identified". At the Detailed setting it finds all 13 steps, but says "No stationary start is visible" and withdraws its only coaching conclusion. (SL-02, SL-03)
3. **The start analysis is wrong for block starts.** The real "set" position is thrown away as a tracking failure, rising into "set" is reported as the first movement, and Clip B's front foot is wrong under a "High confidence" badge. (SL-04, SL-05, SL-06)
4. **The privacy copy is untrue in the default setup.** The Home page and How it works say the AI is local and never sees the video. The default provider is Google Gemini, and it receives the whole clip. (SL-13)
5. **The AI safety check does not do what the interface says.** It accepted an invented top speed, stride length and injury claim, and rejected StrideLab's own recording advice. (SL-11, SL-12)

An athlete also gets very little to act on: neither report contained a technique cue or drill, and results disappear on refresh. The one drill the chat offered was built on the wrong front foot.

**Recommendation:** fix the measurement foundation (P0) before adding coaching features. Better AI wording on top of the current measurements would make wrong findings more persuasive.

### What was and was not tested

| Area | Status |
|---|---|
| Browser UI journey, both clips, both sampling modes | Tested in Chromium 159 with Playwright, on the Vite dev server |
| Upload errors, navigation, refresh, playback, keyboard | Tested in the browser |
| Mobile | Tested with iPhone 13 emulation in Chromium. Not tested on a real phone or in Safari |
| Measurement accuracy | Checked against frames extracted from the clips, with the exported landmarks drawn on top. Reference times were read by eye from stills about 67 ms apart. There is no motion-capture reference |
| AI report and chat | Tested in the browser on both clips with the supported local option, Ollama with `qwen3:4b`: one report and four questions per clip |
| Gemini | **Not tested live.** No `GEMINI_API_KEY` was configured and no Gemini calls were made. Interface states were exercised with a stubbed `/api/coach`, and server behavior with a blocked upstream |
| Processing speed | Measured on a 4-core machine with software graphics, so the times are not representative of a normal laptop or phone |
| Deployment | Production build succeeds. No hosted deployment was tested |

## 2. Overall product quality assessment

| Area | Verdict | Why |
|---|---|---|
| Visual design | Good | Clear hierarchy, consistent style, strong call to action |
| Upload and processing | Good | Drag and drop, clip preview, frame counter, cancel and useful errors all work |
| Playback and overlay | Good | Frame stepping, slow motion, chart seeking and the skeleton stay in sync |
| Pose tracking | Fair | Mostly follows Clip A. Unreliable in Clip B when the athlete is small, blurred or moving away |
| Start and step analysis | Poor | Contradictory or wrong on both clips |
| Honesty about uncertainty | Mixed | Excellent wording, but the confidence labels do not reflect actual error |
| Coaching value | Poor | No technique action for either clip |
| Session handling | Poor | Nothing is saved, and one clip can affect the next |

**Would an athlete come back?** The overlay with frame stepping is useful today. The written findings are not yet: they are long, hedged, and wrong in ways an athlete who knows blocks would notice.

### Architecture as found

- **Frontend:** React 19, Vite 8 and Tailwind 4. A small hand-written router serves `/`, `/how-it-works` and `/analyze`.
- **Computer vision:** MediaPipe Pose Landmarker (full model) runs in the browser. There is no OpenCV and no server-side video processing.
- **Analysis:** deterministic TypeScript in `src/metrics` and `src/coaching`.
- **AI:** one server route, `/api/coach`, forwards to Gemini. Ollama is an optional local alternative.
- **Storage:** none. There is no database, account or saved history, so "database persistence" could not be audited.

Data flow: file → hidden `<video>` seeks to each sample → landmarks → angles → movement signals → onset and steps → observations → optional AI explanation → validator → report.

## 3. Features tested

| Feature | Result |
|---|---|
| Home, How it works, navigation | Works. Copy is inaccurate about AI and privacy (SL-13) |
| Event selector | Only 100m exists |
| Upload by file picker, preview, remove | Works |
| Rejecting `.txt`, fake MP4, empty file, HEVC MOV, 58.8 MB file | Works, with clear messages before analysis |
| Truncated MP4, audio-only MP4 | Accepted, then fails during analysis with a clear message (SL-25) |
| Clip with no person | Clear failure message |
| Standard (15 fps) and Detailed (30 fps) | Both complete, but contradict each other (SL-03) |
| Cancel and re-run | Works |
| Player, speed, arrow keys, space, skeleton toggle | Works |
| Timeline chart, table, measurement tabs | Works |
| Deterministic report | Renders. Accuracy problems in section 4 |
| AI report and chat | See section 9 |
| Training dataset export | Works, but is not an athlete feature (SL-30) |
| Refresh, back and forward, leaving the page | Results are lost (SL-10) |
| Second clip in one session | Can produce wrong results (SL-01) |
| Existing checks | 64 of 64 unit tests, type check and lint pass |

## 4. Results from both uploaded clips

### The footage

| | Clip A: `Video-73667.mp4` | Clip B: `Video-8702.mp4` |
|---|---|---|
| Content | Block start and about 13 steps, outdoors | Block start and acceleration, indoors |
| Format | 720×1280, 25 fps, 4.4 s, H.264 | 640×362, 30 fps, 7.1 s, H.264 |
| Camera | Pans with the athlete. Starts near side-on, ends more from behind | Nearly side-on in the blocks. The athlete then runs away from the camera |
| Athlete visibility | Good throughout. Dark clothing hides limb edges | Good to about 3.5 s, then very small |
| Other people | Two bystanders in the background | A starter stands beside the athlete, larger in frame. More people behind |
| Main limits | 25 fps, motion blur, changing angle | Low resolution, blur, burned-in caption, shrinking athlete |
| Fair expectation | Start and most steps should be analyzable | Start and about 4–5 steps should be analyzable. The rest should be declined |

The clips differ usefully: A tests step tracking, and B tests person selection, a long "set" hold and an athlete leaving the usable view.

### Clip A: StrideLab against the footage

| Question | Footage | Standard (default) | Detailed |
|---|---|---|---|
| Is a start visible? | Yes | Yes | **No** |
| First push | About 1.35–1.40 s | 1.40 s, correct | Not reported |
| First wide foot split | About 1.6 s | **2.00 s** | 1.60 s, correct |
| Wide splits up to 4.2 s | 13 | **9** | 13 |
| Which leg leads | Alternates from right | Correct for those found | Correct |
| Torso conclusion | n/a | "Progressive rise", medium confidence | **No conclusion** |
| Torso change reported | n/a | 41° to 17° | 55° to 18° |

Clip A's leg labels could be checked because the stripe on the trousers marks the near (right) leg.

Standard has a gap from 2.40 s to 3.13 s where the steps at about 2.67 s and 2.87 s are missing. The first two steps are also missing. Its "step 4" is really step 8, so its step-by-step torso comparison is mislabeled.

### Clip B: StrideLab against the footage

| Question | Footage | Standard | Detailed |
|---|---|---|---|
| First push | About 2.30 s | **0.93 s** | **0.97 s** |
| What happens at 0.93 s | Rises from "on your marks" to "set" | Called first movement | Called first movement |
| Front foot in blocks | Left. The near (right) leg is on the rear block | **Right, high confidence** | **Right, high confidence** |
| Steps to 3.4 s | About 5 | **1** | **2** |
| Leg leading at about 3.13 s | Left, inferred from alternation | Drawn as right | Drawn as right |
| Camera view while running | Increasingly from behind | "Side-on" | "Side-on" |
| Skeleton at 6.40–6.53 s | Athlete is tiny | No pose | **Drawn on the roof, marked reliable** |

The report says the feet reached their first wide split "2.00 s later" than the first movement. On the footage the gap is about 0.2 s.

### Clip B after Clip A, without a refresh

| | Fresh page | After Clip A |
|---|---|---|
| Person tracked, 0.07–2.6 s | The sprinter | **The starter** |
| First movement | 0.93 s | 2.87 s |
| Start position | 68°, "deep crouched" | **1°, "a fairly upright standing position"** |
| Landmarks moved more than 5 px | n/a | 53 of 55 shared frames, by up to 413 px |

Controls: Clip B after Clip B, and Clip A after Clip B, matched their fresh-page results exactly. The bug depends on the pair of clips, which makes it easy to miss.

### Repeatability

The same instant in the same clip was compared between the two modes, using only values both runs marked reliable, after 1.4 s.

| Angle | Clip A median difference | Clip A 90th percentile | Clip B median | Clip B 90th percentile |
|---|---|---|---|---|
| Left knee | 6.3° | 31.2° | 2.4° | 23.1° |
| Right knee | 4.0° | 17.7° | 4.1° | 24.1° |
| Left hip | 6.0° | 31.6° | 8.8° | 17.6° |
| Right hip | 4.6° | 28.8° | 1.7° | 16.5° |
| Torso | 1.6° | 24.0° | 1.4° | 7.2° |

Typical values agree. Roughly one value in ten changes by about 15–30° when only the sampling setting changes, although both are shown as reliable. This measures consistency, not true accuracy.

## 5. Complete issue register

Types: **Bug** (confirmed), **Accuracy**, **Usability**, **Performance**, **Design**, **Risk** (needs further testing). Each entry gives the cause where it was identified.

### Critical

#### SL-01: A second clip can analyze the wrong person
- **Type / category / feature:** Bug · CV, Data · Multiple clips
- **Steps:** Analyze Clip A. Click "Analyze another video". Analyze Clip B.
- **Expected:** The same result as on a fresh page.
- **Actual:** The skeleton follows the starter until about 2.6 s and the report describes that person.
- **Evidence:** "Clip B after Clip A" table above. Screenshot `wrong-person.jpg`.
- **Root cause:** One landmarker is shared for the whole page (`instances`, `src/pose/poseLandmarker.ts`). It runs in VIDEO mode, which carries tracking from frame to frame. `beginClip()` only moves the timestamps on, so Clip A's last position seeds Clip B. A fresh page removes the effect.
- **Proposed fix:** Create a fresh landmarker, or fully reset it, for every analysis. Keep the downloaded model bytes cached.

#### SL-02: The default mode misses steps and presents the rest as complete
- **Type / category / feature:** Accuracy · CV · Step detection
- **Steps:** Analyze Clip A with Standard sampling and open the report.
- **Expected:** 13 steps, or a statement that the sequence is incomplete.
- **Actual:** "9 steps were identified, so each step can be compared at the same moment", numbered 1–9.
- **Evidence:** Clip A table. Steps found at 2.00, 2.20, 2.40, **3.13**, 3.33, 3.53, 3.73, 3.93 and 4.13 s.
- **Root cause:** Steps last about 0.2 s, which is only three samples at 15 fps. A three-point median filter (`smooth`, `signals.ts`) flattens real peaks. `segmentPeaks` in `segmentation.ts` deletes both steps of any pair closer than 0.15 s, and at 15 fps a slightly early step measures 0.133 s. `stepRhythmConsistent` then ignores the 0.73 s hole because it only examines connected steps.
- **Proposed fix:** Analyze every source frame during movement, with a time-based filter. Any gap must split the sequence, stop numbering across it, and be stated.

#### SL-03: The two modes contradict each other
- **Type / category / feature:** Accuracy · CV, UX · Sampling choice
- **Steps:** Analyze Clip A in Standard, then in Detailed.
- **Expected:** Detailed refines the same findings.
- **Actual:** Detailed says no start is visible and drops the torso conclusion. StrideLab itself recommends re-running with Detailed.
- **Evidence:** Clip A table.
- **Root cause:** `detectOnset` needs three *samples* above 1.5 torso lengths per second: 200 ms at 15 fps but only 100 ms at 30 fps. The rise into "set" passes the shorter test at 0.27 s. That is under `MIN_STATIC_START_S`, so the function returns "already moving" and never looks for the real push at 1.4 s.
- **Proposed fix:** Define thresholds in seconds, keep searching after an early movement, and test that conclusions hold across sampling rates.

### High

#### SL-04: Rising into "set" is reported as the first movement
- **Type / category / feature:** Accuracy · CV · Start detection
- **Steps:** Analyze Clip B on a fresh page and open "First movement and first step".
- **Expected:** About 2.30 s.
- **Actual:** 0.93 s, and "2.00 s later" for the first split.
- **Evidence:** The athlete is almost motionless in "set" from about 1.4 to 2.25 s. Limb speed then jumps from 0.2 to 7.3 torso lengths per second at 2.33 s.
- **Root cause:** `detectOnset` returns the first sustained movement and has no idea of marks → set → push.
- **Proposed fix:** Model those phases. Choose the push as the last stillness before sustained running, confirmed by alternating steps.

#### SL-05: The real "set" position is discarded
- **Type / category / feature:** Bug · CV, Biomechanics · Start position
- **Steps:** Analyze Clip A, open "Start position", and compare it with the Torso lean chart at 1.0 s.
- **Expected:** The report describes "set".
- **Actual:** The report says 72°, which comes from the kneeling position in the first 0.3 s. The chart shows about 128° at the same time.
- **Evidence:** Every Clip A "set" frame from 0.33 to 1.47 s is missing from the report's torso data. Clip B's "set" frames, at about 111°, are missing too.
- **Root cause:** `signals.ts:129` treats shoulders at or below hip height as "a pose-tracking failure". In "set", [hips above shoulders is the normal posture](https://pmc.ncbi.nlm.nih.gov/articles/PMC6684547).
- **Proposed fix:** Accept lean past horizontal during the start. Judge tracking failures by sudden jumps or implausible limb lengths.

#### SL-06: Wrong front foot with "High confidence"
- **Type / category / feature:** Bug · CV · Start position
- **Steps:** Analyze Clip B on a fresh page and read "Start position".
- **Expected:** Left foot in front, or no claim.
- **Actual:** "with the right foot in front", high confidence.
- **Evidence:** Screenshot `start-foot.jpg`. Both skeleton legs sit on the near leg. The measured foot separation is about −0.1 torso lengths, which is close to zero.
- **Root cause:** `observations.ts:71` uses only the sign of the separation, with no minimum. The confidence badge depends on the torso and ignores the feet.
- **Proposed fix:** Require a clear separation and reliable feet on both sides. Give each claim its own confidence.

#### SL-07: A skeleton on the roof counts as reliable data
- **Type / category / feature:** Accuracy · CV · Pose tracking
- **Steps:** Analyze Clip B in Detailed and seek to 6.47 s.
- **Expected:** "No person detected".
- **Actual:** A full skeleton on the roof beams. "Left knee max 176° at 6.47 s" appears under "reliable frames only".
- **Evidence:** Screenshot `ceiling.jpg`. The model's own hip visibility is 1.00.
- **Root cause:** `reliability.ts` trusts visibility scores alone. Nothing checks that the body continues from the previous frame.
- **Proposed fix:** Reject jumps in position or size, implausible proportions, and short isolated detections after a gap.

#### SL-08: "Side-on" is claimed while the athlete runs away
- **Type / category / feature:** Accuracy · CV · Camera assessment
- **Steps:** Analyze Clip B and read what the video allows.
- **Expected:** Side-on for the start, not for the run.
- **Actual:** "The camera is side-on, which suits 2D angle estimates."
- **Evidence:** The shoulder-to-torso ratio is 0.23 in the blocks and 0.46 after 3.0 s. StrideLab's own limit for side-on is 0.35.
- **Root cause:** `estimateViewpoint` takes one median over the clip, and the still start dominates it. One body scale is also used throughout, although the athlete's torso shrinks from about 78 to 53 px.
- **Proposed fix:** Estimate view and scale per phase, and apply them to that phase's findings.

#### SL-09: "Reliable" means visible, not accurate
- **Type / category / feature:** Accuracy · CV · Joint angles
- **Steps:** Compare the same timestamps in both modes.
- **Expected:** Values marked reliable agree closely.
- **Actual:** About one in ten differs by 15–30°. At Clip B's fast steps the skeleton also swaps the legs, inferred from step alternation at about 3.13 s.
- **Evidence:** Repeatability table.
- **Root cause:** Confidence is the lowest visibility score. MediaPipe's video tracking also smooths over time, so the skeleton trails fast limbs. The trailing was seen in stills, and its size was not measured.
- **Proposed fix:** Combine visibility with speed, blur, limb-length stability and left/right consistency. Show a range. Compare tracking options on a labelled set.

#### SL-10: Results are lost on refresh or navigation
- **Type / category / feature:** Usability · Data · Sessions
- **Steps:** Finish an analysis, then refresh, press Back and Forward, or open How it works and return.
- **Expected:** The analysis is still there, or a warning appears.
- **Actual:** An empty upload page each time, with no warning. "Analyze another video" also discards the result without asking.
- **Root cause:** Results live only in `AnalyzeApp` state, which unmounts on navigation. Local storage and IndexedDB are empty.
- **Proposed fix:** First keep state across in-app navigation and warn before discarding. Then save sessions on the device in IndexedDB.

#### SL-11: Invented claims pass the AI check
- **Type / category / feature:** Bug · AI · Validator
- **Steps:** Pass test answers through `validateCoachAnswer` with Clip A's real observations.
- **Expected:** Unsupported claims are rejected.
- **Actual:** All of these were **accepted**: "top speed was about 9.4 m/s and your stride length was 2.1 meters", "your left hamstring is weak", "overstriding on step 3", "4.6 steps per second across 14 steps", "Add wall drives and A-skips three times a week", "You will knock 0.2 off your 100m".
- **Evidence:** Direct run of the validator with hand-written probes. A real local-model answer also passed: the unsupported "left-foot lead" drill in section 9.
- **Root cause:** `checkText` looks only for degrees and seconds plus a short list of banned phrases. The drill check needs the word "drill" or "cue". The interface nevertheless says "numerical claims remain checked".
- **Proposed fix:** Check every number and unit, block unmeasured topics, and have the model select from approved facts and drills by ID.

#### SL-12: Correct answers are blocked
- **Type / category / feature:** Bug · AI · Validator
- **Steps:** Get an answer saying "begin recording 1–2 seconds before you move", which is StrideLab's own advice.
- **Expected:** Shown.
- **Actual:** "The coach response was removed because it mentioned time(s) not in the measured data: 2 s." The suggested question "What should I record differently next time?" invites exactly this answer.
- **Evidence:** Reproduced in the interface with a stubbed reply. In a real local-model report, the "First movement" explanation was also removed. It repeated the "first 0.3 s" phrase from StrideLab's own evidence, and 0.3 is missing from that observation's allowed `seconds`.
- **Root cause:** `pushOffObservation` omits 0.3 from `seconds`, and recording advice is not an allowed source.
- **Also blocked:** A good local-model answer about recording was rejected as "did not match the chat format" because it listed four limitations. The limit is three, but the schema sent to the model does not say so (`coachChat.ts`).
- **Proposed fix:** Build allowed numbers from the text actually supplied, including advice. Trim extra limitations. Remove a bad sentence, not the whole answer.

#### SL-13: Privacy statements are untrue in the default setup
- **Type / category / feature:** Bug · UX, Privacy · Home, How it works, Analyze
- **Steps:** Read the Home privacy card and How it works step 5, then the coach panel.
- **Expected:** Consistent statements.
- **Actual:** Home: "The local AI receives structured findings, never your raw video." How it works: "without seeing your video". The coach panel asks to send the clip to Google, whose free tier may use it to improve products.
- **Root cause:** `HomePage.tsx`, `HowItWorksPage.tsx`, `App.tsx` and parts of the README were not updated when Gemini became the default. The consent panel itself is accurate.
- **Proposed fix:** Say that measurements run on the device, and that the AI coach is optional and sends the clip to Google only with consent.

#### SL-14: Ticking consent uploads the video immediately
- **Type / category / feature:** Usability · UX, Privacy · AI coach
- **Steps:** With AI available, tick "Send this clip to Gemini".
- **Expected:** Nothing is sent until "Explain with AI coach" is pressed.
- **Actual:** The clip was posted within 1.2 s with no button press. Notes typed afterwards are not included.
- **Evidence:** Stubbed route recorded one 2.2 MB request containing video, with notes "none".
- **Root cause:** An effect in `CoachReportPanel.tsx` generates automatically once consent is true.
- **Proposed fix:** Send only when the button is pressed.

#### SL-15: Gemini would see about one frame per second
- **Type / category / feature:** Accuracy · AI · Gemini video
- **Steps:** Inspect the request built by `server/gemini.ts`.
- **Expected:** Enough frames to see a sprint start.
- **Actual:** No frame rate is requested. Google documents [a default of 1 frame per second and warns that fast action may lose detail](https://ai.google.dev/gemini-api/docs/generate-content/video-understanding). Clip A would be about four or five frames, with most steps unseen.
- **Evidence:** Code and vendor documentation. Not tested live. The README already mentions this limit.
- **Proposed fix:** Send a few key frames chosen by the analysis, or request a higher `videoMetadata.fps`. If the video adds nothing, stop uploading it.

#### SL-16: Neither report produced technique advice
- **Type / category / feature:** Usability · AI, UX · Coaching
- **Steps:** Read "One practical next step" for either clip.
- **Expected:** One thing to work on or keep doing.
- **Actual:** Filming advice for both clips. With the local model, Clip A's next step was "Your torso became more upright overall across the detected steps", which is not a step to take.
- **Root cause:** Only an abrupt torso rise or a clear left/right timing difference can be `actionable` in `observations.ts`. `NextStep` accepts any AI text for a non-actionable finding.
- **Proposed fix:** After P0, add a coach-reviewed library linking findings to cues and drills. Show strengths. Label filming advice as filming advice.

#### SL-17: The athlete cannot choose who is analyzed
- **Type / category / feature:** Design · CV, UX · Person selection
- **Steps:** Upload a clip with other people in it.
- **Expected:** Confirm or tap the athlete.
- **Actual:** One person is chosen automatically and nothing asks whether it is right.
- **Evidence:** SL-01 shows the starter being chosen in Clip B.
- **Root cause:** `numPoses: 1` and no selection step.
- **Proposed fix:** Show the first detected frame with "Is this you?" and let the athlete tap someone else. Follow that person by position.

### Medium

#### SL-18: Cut-off Gemini replies are treated as complete
- **Type / category / feature:** Bug · Backend · `/api/coach`
- **Steps:** Return an upstream reply with `finishReason: MAX_TOKENS`.
- **Expected:** A clear "answer was cut off" error.
- **Actual:** HTTP 200 with partial JSON, which then fails as malformed. A report retry uploads the video again.
- **Root cause:** `finishReason` is read only when there is no text.
- **Proposed fix:** Check it always and return a specific error.

#### SL-19: The AI endpoint is an open relay if deployed
- **Type / category / feature:** Risk · Security · `/api/coach`
- **Steps:** Post any prompt and schema with no `Origin` header.
- **Expected:** Only StrideLab coaching requests are accepted.
- **Actual:** The arbitrary prompt was forwarded. The limit of 8 per minute uses the connection address, so everyone behind a proxy shares it, and its map is never cleaned.
- **Evidence:** Local run with Google blocked. The README already recommends authentication.
- **Proposed fix:** Build prompts on the server from validated observations. Add sign-in or signed tokens and a shared rate limit before any public launch.

#### SL-20: Setup instructions are shown to athletes
- **Type / category / feature:** Usability · UX · AI coach
- **Steps:** Open results with no key configured.
- **Expected:** "AI coach isn't available right now."
- **Actual:** "Add GEMINI_API_KEY to the server environment." The consent box stays clickable but does nothing.
- **Proposed fix:** Use athlete wording, hide consent when unavailable, and log the setup detail for developers.

#### SL-21: The key findings are far down the page
- **Type / category / feature:** Design · UX · Results
- **Steps:** Finish an analysis on desktop and on a phone.
- **Expected:** Main finding, evidence and next step first.
- **Actual:** The first panel is two cards reading "Insufficient calibrated data". The coach section starts about 1,800 px down on desktop and 3,000 px on a phone, where the page is about 8,200 px long.
- **Root cause:** Order in `AnalysisWorkspace.tsx`. `PerformanceSnapshot.tsx` is always a placeholder.
- **Proposed fix:** Put a short summary beside the video. Remove the prediction cards until predictions exist. Collapse detail.

#### SL-22: The race-phase choice is ignored
- **Type / category / feature:** Usability · UX · AI coach
- **Steps:** With a start detected, choose "Max velocity".
- **Expected:** It applies, or the control is disabled.
- **Actual:** Still treated as acceleration, while any AI report is marked out of date.
- **Root cause:** `analyzeCoaching.ts` always prefers a detected start.
- **Proposed fix:** Let the athlete override it, or lock the control and say why.

#### SL-23: Every chat message uploads the full video
- **Type / category / feature:** Performance · AI · Chat
- **Steps:** Ask two follow-up questions.
- **Expected:** The clip is sent once at most.
- **Actual:** 2.2 MB each time for a 1.6 MB clip, up to about 16 MB for a 12 MB clip.
- **Proposed fix:** Answer from observations and earlier text. Attach frames only when needed.

#### SL-24: Error recovery keeps the broken file
- **Type / category / feature:** Bug · UX · Upload
- **Steps:** Analyze a truncated MP4, then click "Choose another video".
- **Expected:** The file picker.
- **Actual:** The broken clip is still loaded, with no picker until "Remove" is pressed.
- **Root cause:** `onBack` in `App.tsx` resets the status but not the video.
- **Proposed fix:** Clear the video. Also offer "Replace" when a clip is loaded.

#### SL-26: Upsampling adds duplicate frames
- **Type / category / feature:** Accuracy · CV · Sampling
- **Steps:** Analyze the 25 fps Clip A in Detailed.
- **Expected:** One analysis per real frame.
- **Actual:** 132 samples from 110 frames, so 22 are repeats. The interface says "132 frames sampled".
- **Root cause:** `buildSampleTimes` uses a fixed rate and never checks the source. Repeats distort frame-to-frame speed.
- **Proposed fix:** Step through real frames and report the source frame rate.

#### SL-27: Processing runs on the interface thread
- **Type / category / feature:** Performance · CV · Processing
- **Steps:** Analyze a clip on a slow device.
- **Expected:** A responsive page and a time estimate.
- **Actual:** About 28 s for 66 frames and 48 s for 132 on this software-graphics machine. No estimate is shown.
- **Root cause:** `detectForVideo` is synchronous on the main thread, after a separate seek per frame.
- **Proposed fix:** Measure on real phones first. Then consider a worker, frame-by-frame decoding and an estimate.

#### SL-28: The Home sample looks like a live result
- **Type / category / feature:** Usability · UX · Home
- **Steps:** Open Home.
- **Expected:** Marked as an example.
- **Actual:** Fixed values "39° → 17°", "9 detected steps" and "AI ready", with no example label. "AI ready" shows even when AI is not configured.
- **Proposed fix:** Label it "Example report" and use a verified result.

#### SL-29: Phone layout is cramped
- **Type / category / feature:** Usability · UI · Mobile
- **Steps:** Open the site at 390 px wide.
- **Expected:** Comfortable navigation and touch targets.
- **Actual:** "How it works" wraps and "Home" touches the logo. Speed, tab and time buttons are 23–24 px high. The sticky header covers section headings when jumped to. There is no sideways overflow.
- **Proposed fix:** Compact navigation, touch targets of about 44 px and scroll offsets.

#### SL-30: Developer tools are in the athlete's results
- **Type / category / feature:** Design · UX · Training dataset
- **Steps:** Scroll to the end of the results.
- **Actual:** A "Training dataset" panel offers model-training annotation and JSON export.
- **Proposed fix:** Move it behind a developer setting or separate route.

#### SL-31: Some text is too faint
- **Type / category / feature:** Bug · Accessibility · Theme
- **Steps:** Measure the color tokens on panel backgrounds.
- **Expected:** At least 4.5:1 for small text.
- **Actual:** `ink-600` measures about 1.7:1. It is used for placeholders, the character count and unavailable percentages. `ink-200` and `ink-500` are used in the coach panel but not defined.
- **Proposed fix:** Use `ink-400` for readable text and define the missing tokens.

#### SL-32: Zod has a published high-severity advisory
- **Type / category / feature:** Risk · Security · Dependencies
- **Steps:** Run `npm audit --omit=dev`.
- **Actual:** [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), memory exhaustion, affects versions before 4.6.6. Practical exposure looks limited because Zod parses AI replies in the browser.
- **Proposed fix:** Update to 4.6.6 or later.

#### SL-33: Tests cannot catch these failures
- **Type / category / feature:** Risk · Quality · Tests
- **Steps:** Run `npm test`.
- **Actual:** 64 tests pass while both real clips give wrong results. The coaching fixtures are synthetic. There are no browser tests and no CI workflow.
- **Proposed fix:** Add the reference cases in section 14, a small browser test and CI.

#### SL-34: Hosting needs decisions
- **Type / category / feature:** Risk · Deployment
- **Findings:** No single-page-app rewrite is configured, so `/analyze` may return 404 on refresh on some hosts. The README notes Vercel's 4.5 MB request limit, below the app's 12 MB AI limit. The 47 MB build is mostly MediaPipe files.
- **Proposed fix:** Choose a host, add rewrites, test a preview deployment and align the limits.

#### SL-35: Possible Gemini format mismatches
- **Type / category / feature:** Risk · Backend · Gemini
- **Findings:** MOV clips are sent as `video/mov`, while [Google's current list shows `video/quicktime`](https://ai.google.dev/gemini-api/docs/generate-content/video-understanding). JSON Schema containing `additionalProperties` is sent as `responseSchema`, while [current examples use `responseJsonSchema`](https://ai.google.dev/gemini-api/docs/generate-content/structured-output). Either could fail or work. Not tested.
- **Proposed fix:** One approved live check with a short MOV, then follow the current format.

### Low

| ID | Type · category | Steps | Actual | Proposed fix |
|---|---|---|---|---|
| SL-25 | Usability · UX | Upload a truncated or audio-only MP4 | No warning until analysis starts, although the preview shows no picture | Check for a video track and a decoded frame at upload |
| SL-36 | Bug · AI | Press "Retry last question" after a chat error | The question appears twice and is sent twice in the history | Reuse the failed entry (`askCoach`) |
| SL-37 | Usability · UX | Read "Limitations" for Clip A | 11 points, 14 with AI, several saying the same thing | Merge and show the top three |
| SL-38 | Usability · UX | Read Clip B's report | "Only 1 step(s)", "Steps 1–1". "Use better lighting" is given although the athlete simply became too small | Fix plurals and match advice to the cause |
| SL-39 | Usability · UX | Open `/no-such-page` | Home appears at the wrong address. Every page has the same title | Add a not-found page and titles |
| SL-40 | Usability · Accessibility | Finish an analysis using assistive technology | Focus falls to the page body. The live region covers a counter that changes every frame | Move focus to the result heading and announce milestones |
| SL-41 | Usability · UI | Compare the two step indicators on Analyze | "Analyze" is step 3 in the form but "Process" is step 2 above it | Use one sequence |
| SL-42 | Bug · Backend | Post malformed JSON to `/api/coach` | 502, which suggests Gemini failed | Return 400 |
| SL-43 | Design · Docs | Read the README | "There is no backend" contradicts the Gemini route. `AppShell.tsx` is unused | Correct the text and remove the unused file |

## 6. Critical bugs that prevent normal use

No crash or blocker stops a clip from being analyzed. These three stop the result from being trusted:

1. **SL-01:** the second clip may describe someone else. Until it is fixed, refresh the page before every new clip.
2. **SL-02:** the default step list can have hidden holes.
3. **SL-03:** changing a speed setting changes the conclusion.

SL-04 to SL-06 are close behind, because block starts are the main use of both clips.

## 7. UI/UX improvements

- Lead the results with one finding, the moment that shows it, its confidence and one next step (SL-21).
- Confirm the athlete before analysis (SL-17).
- Keep results through navigation and refresh (SL-10).
- Replace the Standard and Detailed choice with one correct default (SL-03).
- Fix privacy copy, sample labeling and setup messages (SL-13, SL-20, SL-28).
- Remove the prediction placeholders and the dataset panel from the athlete view (SL-21, SL-30).

Keep what works: the preview, progress counter, clear file errors, clickable timestamps, frame stepping, evidence shown beside each finding, and the refusal to invent ideal angles, times or speeds.

## 8. Computer vision and biomechanics improvements

- Isolate each analysis and follow one confirmed person (SL-01, SL-17).
- Use real source frames and time-based thresholds (SL-02, SL-03, SL-26).
- Model marks, set, push and steps separately (SL-04, SL-05).
- Reject implausible bodies and sudden jumps (SL-07).
- Track left and right consistently, using alternation as a check (SL-06, SL-09).
- Judge camera angle and body size per phase (SL-08).
- Derive confidence from measured error on labelled clips (SL-09).

A caution on footage: at 25–30 fps a sprint step spans about five to seven frames. Ground contact and precise timing need 60 fps at minimum, and 120 fps or more is better. Better code cannot recover missing moments.

## 9. AI coaching improvements

### What the coach did with the two clips

These answers came from the local model, `qwen3:4b`. **They do not show how Gemini would perform.** They do show what StrideLab's own checks let through. Four questions were asked about each clip.

| Question | Clip A | Clip B |
|---|---|---|
| Most important finding | Correct repeat of the report, with a citation | Blocked, because it quoted 0.3 s and 0.07 s from StrideLab's own evidence |
| What to record differently | Good answer, **blocked** for listing four limitations instead of three | Ignored the question and repeated the wrong front foot |
| Top speed and stride length | Correctly declined | Correctly declined |
| Front foot, and a drill | **Contradicted the report:** said the front foot is not available, although the report says left | **Suggested practicing a "left-foot lead (for right-handed athletes)"** |

The last answer shows how the problems combine. The analysis picked the wrong front foot (SL-06), the coach built a drill on it, and the check accepted the answer (SL-11) although no finding was marked as supporting a drill. The athlete already has the left foot in front.

The coach also said the footage does not show blocks. Both clips do.

**Strengths:** it declined to invent speed and stride length, cited findings, and used simple language. The report check removed a cue and drill that had no supporting evidence.

### What to improve

- Fix the measurements first. The coach repeats whatever it is given.

- Make the validator strict about facts and tolerant of StrideLab's own text (SL-11, SL-12).
- Choose cues and drills from a reviewed library instead of free text (SL-16).
- Send useful key frames, or no video at all (SL-15, SL-23).
- Send only when the athlete presses the button (SL-14).

## 10. Backend and architecture improvements

- Build prompts and schemas on the server, not in the browser (SL-19).
- Handle cut-off replies and bad input with accurate errors (SL-18, SL-42).
- Add access control and shared rate limits before public launch (SL-19).
- Add on-device session storage before considering accounts or a database (SL-10).
- Separate the athlete app from research tools (SL-30).

## 11. Performance and reliability improvements

- Measure on one mid-range Android phone, one iPhone and one laptop before optimizing (SL-27).
- Avoid duplicate frames (SL-26) and analyze densely only while the athlete moves.
- Move inference off the interface thread if the measurements justify it (SL-27).
- Stop re-uploading the clip for each question (SL-23).
- Add CI with reference clips (SL-33).

## 12. Mobile and accessibility improvements

- Compact navigation, larger touch targets and scroll offsets (SL-29).
- Readable color contrast and defined tokens (SL-31).
- Focus and announcements when analysis finishes (SL-40).
- Test on a real iPhone. iPhone clips are often HEVC, and behavior in Safari was not tested.

## 13. Prioritized implementation roadmap

Effort: S is a small contained change, M touches several modules, L needs design or data work.

### P0: Must fix

**P0.1 Isolate every analysis** (SL-01) · S
- **Why it matters:** An athlete can receive a report about someone else.
- **What changes:** A new or fully reset landmarker for each run, with the model bytes kept cached.
- **Files:** `src/pose/poseLandmarker.ts`, `src/pose/processVideo.ts`
- **Depends on:** Nothing.
- **Verify:** Clip B after Clip A gives the same landmarks as Clip B on a fresh page. Repeat in every order.

**P0.2 Add reference tests from real clips** (SL-33) · M
- **Why it matters:** Every fix below needs a pass or fail answer.
- **What changes:** Save exported landmarks from both clips with hand-labelled start, front foot and steps. Label again from full-rate frames, ideally by a second person.
- **Files:** `src/coaching/__fixtures__/`, new tests, CI workflow
- **Depends on:** P0.1, so the fixtures are clean. Permission to store derived pose data, because the repository is public.
- **Verify:** The new tests fail on today's code for the reasons in section 4.

**P0.3 Make sampling and step detection trustworthy** (SL-02, SL-03, SL-26) · M
- **Why it matters:** The main torso finding depends on the step list.
- **What changes:** Real source frames, thresholds in seconds, no filter that erases steps, and visible gaps. One default mode.
- **Files:** `processVideo.ts`, `signals.ts`, `segmentation.ts`, `analyzeCoaching.ts`, `App.tsx`
- **Depends on:** P0.1, P0.2.
- **Verify:** Clip A finds 13 of 13 steps within one source frame of the labels, and the conclusion holds at 25 fps and at a reduced rate, or the app declines.

**P0.4 Correct block-start analysis** (SL-04, SL-05, SL-06) · M
- **Why it matters:** It is wrong on both clips, once with high confidence.
- **What changes:** Marks, set and push phases. Lean past horizontal is allowed. The front foot needs clear evidence.
- **Files:** `signals.ts`, `segmentation.ts`, `observations.ts`, `types.ts`
- **Depends on:** P0.2, P0.3.
- **Verify:** Push at about 1.4 s for Clip A and 2.3 s for Clip B. "Set" described from the hold. Clip B says left foot or declines.

**P0.5 Reject impossible tracking** (SL-07, SL-08) · M
- **Why it matters:** Roof beams should never become joint angles.
- **What changes:** Continuity, size and proportion checks, plus per-phase camera view and scale.
- **Files:** `reliability.ts`, `signals.ts`, `summarizeAnalysis.ts`
- **Depends on:** P0.2.
- **Verify:** Clip B has no accepted pose from 6.40 to 6.53 s and is not called side-on while the athlete runs away.

**P0.6 Correct privacy copy and consent** (SL-13, SL-14) · S
- **Why it matters:** Athletes, possibly minors, are told their video never leaves the device.
- **What changes:** Accurate copy, and upload only on the button press.
- **Files:** `HomePage.tsx`, `HowItWorksPage.tsx`, `App.tsx`, `CoachReportPanel.tsx`, `README.md`
- **Depends on:** Nothing. Can ship first.
- **Verify:** Ticking consent sends no request. Every privacy statement matches the configured provider.

**P0.7 Repair the AI fact check** (SL-11, SL-12) · M
- **Why it matters:** The interface promises checks that do not happen.
- **What changes:** All numbers and units checked, unmeasured topics blocked, StrideLab's own text allowed.
- **Files:** `validateReport.ts`, `coachChat.ts`, `observations.ts`
- **Depends on:** Nothing for the checks. Repeat after P0.4 changes the observations.
- **Verify:** The probes in SL-11 are rejected, those in SL-12 pass, and both become tests.

### P1: Important

| Item | Why it matters | What changes | Files | Depends on | Verify |
|---|---|---|---|---|---|
| **P1.1 Confirm the athlete** (SL-17) · M | Track footage usually includes other people | "Is this you?" with tap to select, then follow that person | `poseLandmarker.ts`, `processVideo.ts`, new component | P0.1 | The sprinter in Clip B is chosen and kept |
| **P1.2 Keep sessions** (SL-10) · M | One refresh destroys the work | Preserve state, warn before discarding, save on device | `App.tsx`, new storage module | P0.1 | Both clips reopen correctly after refresh |
| **P1.3 Summary first** (SL-21, SL-37) · M | Athletes need an answer, not a data page | Finding, moment, confidence and next step at the top | `AnalysisWorkspace.tsx`, `CoachReportView.tsx`, `PerformanceSnapshot.tsx` | P0.3, P0.4 | New users can state the finding and next step in 30 s |
| **P1.4 Honest confidence** (SL-09) · L | "Reliable" currently hides large errors | Confidence calibrated on labelled frames | `reliability.ts`, `measurements.ts` | P0.2, P0.5 | Labels match measured error |
| **P1.5 Useful AI input** (SL-15, SL-23, SL-35) · M | One frame per second misses the sprint | Key frames, or observations only. Current Gemini format | `gemini.ts` (client and server), `coachReport.ts`, `coachChat.ts` | P0.6. Your approval for live calls | One approved test per clip |
| **P1.6 Safer AI route** (SL-18, SL-19, SL-42) · M | Protects your key and budget | Server-built prompts, access control, precise errors | `server/gemini.ts`, `api/coach.ts` | Required before public launch | Arbitrary prompts are refused |
| **P1.7 Recovery and unavailable states** (SL-20, SL-22, SL-24) · S | Removes dead ends | Clear the bad file, use athlete wording, make the phase control work | `App.tsx`, `CoachReportPanel.tsx`, `analyzeCoaching.ts` | None | Repeat the reproduction steps |
| **P1.8 Dependency update** (SL-32) · S | Known advisory | Update Zod | `package.json`, lockfile | None | Clean audit, tests pass |

### P2: Improvements

| Item | Why it matters | What changes | Files | Depends on | Verify |
|---|---|---|---|---|---|
| **P2.1 Cue and drill library** (SL-16) · L | The reason an athlete returns | Coach-reviewed links from findings to cues, drills and strengths | `observations.ts`, new content module, `prompt.ts` | P0.3–P0.5, P0.7. A qualified coach | Coach reviews results on 10 or more clips |
| **P2.2 Performance** (SL-27) · M | Phones are the main device | Measure, then use a worker and show an estimate | `processVideo.ts`, `AnalysisProgress.tsx` | P0.3 | Agreed target on named devices |
| **P2.3 Phone layout** (SL-29) · S | Most clips start on a phone | Navigation, touch targets and offsets | `SiteChrome.tsx`, `PlayerControls.tsx`, `MovementTimeline.tsx` | P1.3 | Real iPhone and Android check |
| **P2.4 Accessibility** (SL-31, SL-40) · S | Text and progress must reach everyone | Contrast, focus and announcements | `index.css`, `AnalysisProgress.tsx`, `AnalysisWorkspace.tsx` | None | Contrast check and screen-reader pass |
| **P2.5 Compare sessions** · M | Progress over time is a strong reason to return | Side-by-side moments from two saved clips | New view | P1.2, P1.4 | Clips A and B compared without mixing |
| **P2.6 Deployment readiness** (SL-34) · M | Avoids launch failures | Host choice, rewrites and size limits | Host configuration, `README.md` | P1.6 | Preview deployment passes the browser test |

### P3: Polish

| Item | Why it matters | What changes | Files | Depends on | Verify |
|---|---|---|---|---|---|
| **P3.1 Honest sample and hidden research tools** (SL-28, SL-30) · S | Avoids confusion | Label the example, move the dataset panel | `HomePage.tsx`, `AnalysisWorkspace.tsx` | None | Visual check |
| **P3.2 Copy and step labels** (SL-38, SL-41, SL-43) · S | Adds polish | Plurals, one step sequence, README, unused file | Several components, `README.md` | P0.6 | Copy review |
| **P3.3 Small flow fixes** (SL-25, SL-36, SL-39) · S | Removes minor friction | Earlier file checks, one chat entry on retry, not-found page | `VideoUploader.tsx`, `CoachReportPanel.tsx`, `App.tsx` | None | Repeat the reproduction steps |

### Recommended order

1. P0.6 and P0.1: small, independent, highest trust gain.
2. P0.2: reference tests.
3. P0.3, then P0.4 and P0.5: make the measurements right.
4. P0.7: make the AI check real.
5. P1.8 and P1.7: quick wins.
6. P1.1, P1.2 and P1.3: a product an athlete can use repeatedly.
7. P1.4, P1.5 and P1.6, then P2 and P3.

Do not launch publicly before P0 and P1.6 are complete.

## 14. Reference values for regression tests

Read by eye from stills, so treat them as approximate (about ±0.07 s) until labelled again at full frame rate.

| | Clip A | Clip B |
|---|---|---|
| Push begins | 1.35–1.40 s | 2.30 s |
| Front foot in blocks | Left | Left |
| Wide splits (R/L = leading leg) | 1.60 R, 1.80 L, 2.03 R, 2.23 L, 2.47 R, 2.67 L, 2.87 R, 3.10 L, 3.33 R, 3.53 L, 3.73 R, 3.93 L, 4.13 R | 2.53 R, 2.73 L, 2.93 R, 3.13 L, 3.33 R |
| Must be declined | n/a | Everything after about 3.8 s |

In Clip B only the near leg could be identified directly in the blocks. The later leg labels assume normal alternation.

Screenshots are kept outside the repository because it is public and they show identifiable people.
