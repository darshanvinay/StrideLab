/**
 * Coaching library for block starts, the first steps and the acceleration that follows.
 *
 * Every entry links a pattern the app can measure to a likely cause, one cue,
 * one drill and a check for the next clip. Reference values come from published
 * measurements of sprinters, cited per entry. They describe what fast sprinters
 * did, not what every athlete must do.
 *
 * Status: written from the cited research, not yet reviewed by a qualified coach.
 */

export interface Source {
  label: string
  url: string
}

export const SOURCES = {
  worldFinalSet: {
    label: 'Bissas et al. 2019: set position of the 2018 world indoor 60 m finalists',
    url: 'https://eprints.glos.ac.uk/7922/',
  },
  worldFinalFirstStep: {
    label: 'Bissas et al. 2021: start and first contact of the 2018 world indoor 60 m finalists',
    url: 'https://eprints.glos.ac.uk/9874/',
  },
  startReview: {
    label: 'Review of sprint start biomechanics (open access)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6684547/',
  },
  externalFocus: {
    label: 'Meta-analysis: cues aimed at the ground or a target work better than cues aimed at the body',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9140706/',
  },
  entireAcceleration: {
    label: 'Nagahara et al. 2014: posture and step rate of 12 male sprinters, steps 1 to 25 (open access)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4133722/',
  },
  eliteStepRate: {
    label: 'Step rate of 38 elite US 100 m sprinters, women and men (open access)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8580521/',
  },
  juniorStepTime: {
    label: 'Step times of 16 junior 100 m sprinters, women and men (open access)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8255486/',
  },
} satisfies Record<string, Source>

/** Mean and standard deviation, in degrees, of the 8 finalists (men, world indoor 60 m, 2018). */
export const FINALISTS = {
  /** How far the hips are above the shoulders in "set". */
  setHipsAboveShoulders: { mean: 19, sd: 4 },
  setFrontKnee: { mean: 93, sd: 5 },
  setRearKnee: { mean: 121, sd: 10 },
  /** Torso above horizontal when the foot of the first step leaves the ground. */
  firstStepTorso: { mean: 43, sd: 3 },
}

/** How sprinters behave after the first steps. */
export const ACCELERATION = {
  /** The torso keeps rising until about this step. */
  torsoRisesUntilStep: 16,
  /** Upper torso above horizontal at step 25, the most upright it gets. */
  topSpeedTorso: { mean: 76, sd: 6 },
  /** Step rate stops rising at about this step, so it can be compared from here on. */
  steadyRateFromStep: 4,
  /** Steps per second of elite women and men at top speed. */
  eliteStepRate: { women: 4.6, men: 4.7 },
}

export interface Drill {
  name: string
  how: string
  dose: string
}

export interface LibraryEntry {
  title: string
  likelyCause: string
  whyItMatters: string
  cue: string
  drill: Drill
  /** What to look for in the next clip. */
  nextCheck: string
  sources: Source[]
}

export type EntryId =
  | 'hips-low'
  | 'hips-high'
  | 'front-knee-open'
  | 'front-knee-closed'
  | 'rear-knee-open'
  | 'stands-up-early'
  | 'sudden-rise'
  | 'upright-too-soon'
  | 'bent-too-long'
  | 'slow-step-rate'
  | 'build-start'
  | 'build-acceleration'

export const LIBRARY: Record<EntryId, LibraryEntry> = {
  'hips-low': {
    title: 'Raise your hips a little more in “set”',
    likelyCause: 'The blocks may be too far back, or you may be sitting back onto them when you rise into “set”.',
    whyItMatters: 'With low hips, both legs start very bent and your first push tends to go up instead of forward.',
    cue: 'Lift your hips until they are just above your shoulders, then freeze.',
    drill: {
      name: 'Set-position holds',
      how: 'Rise into “set”, hold for 3 seconds while a partner films from the side, check your hips against your shoulders, then reset. Finish with starts from the same position.',
      dose: '5 holds, then 4 starts over 10 m with 2–3 minutes of rest',
    },
    nextCheck: 'In “set”, your hips should be clearly higher than your shoulders.',
    sources: [SOURCES.worldFinalSet, SOURCES.startReview],
  },
  'hips-high': {
    title: 'Lower your hips slightly in “set”',
    likelyCause: 'Very high hips usually come from standing up on the blocks, or from having them too close to the line.',
    whyItMatters: 'When the hips are very high, the legs are already nearly straight, so there is less push left when you leave the blocks.',
    cue: 'Stop rising when your front shin feels loaded against the block.',
    drill: {
      name: 'Set-position holds',
      how: 'Rise into “set” slowly and stop at three different hip heights. Do one start from each and film them from the side to compare how strongly you leave.',
      dose: '3 heights × 2 starts over 10 m, with 2–3 minutes of rest',
    },
    nextCheck: 'Your hips should still be above your shoulders, but with a clear bend in the front knee.',
    sources: [SOURCES.worldFinalSet, SOURCES.startReview],
  },
  'front-knee-open': {
    title: 'Start with more bend in your front knee',
    likelyCause: 'The front block may be too far from your body, or your hips may be too high.',
    whyItMatters: 'The front leg pushes for longest. If it starts nearly straight, it runs out of push early.',
    cue: 'Load the front block before the gun.',
    drill: {
      name: 'Front-block spacing test',
      how: 'Move the front block one notch closer to the line, do two starts, then compare the side view with your usual setting.',
      dose: '2 starts per setting over 10 m, with 2–3 minutes of rest',
    },
    nextCheck: 'Your front knee should be close to a right angle in “set”.',
    sources: [SOURCES.worldFinalSet, SOURCES.startReview],
  },
  'front-knee-closed': {
    title: 'Open your front knee a little in “set”',
    likelyCause: 'The front block may be too close to the line, or your hips may not rise far enough.',
    whyItMatters: 'A knee that is folded very tightly has to unfold before the leg can push hard.',
    cue: 'Lift your hips up and forward, then freeze.',
    drill: {
      name: 'Front-block spacing test',
      how: 'Move the front block one notch back, do two starts, then compare the side view with your usual setting.',
      dose: '2 starts per setting over 10 m, with 2–3 minutes of rest',
    },
    nextCheck: 'Your front knee should be close to a right angle in “set”.',
    sources: [SOURCES.worldFinalSet, SOURCES.startReview],
  },
  'rear-knee-open': {
    title: 'Test a little more bend in your back knee',
    likelyCause: 'The rear block may be too far back, which straightens the back leg before you push.',
    whyItMatters: 'The back leg gives a short, hard first push. A leg that is already nearly straight has little left to give.',
    cue: 'Push both blocks away behind you.',
    drill: {
      name: 'Rear-block spacing test',
      how: 'Move the rear block one notch forward. Alternate between your usual setting and the new one, and time or film each 10 m start.',
      dose: '3 starts per setting over 10 m, with 3 minutes of rest',
    },
    nextCheck: 'Keep the new setting only if your 10 m starts are at least as quick and feel as strong. Studies disagree on the best back-knee angle, so treat this as a test, not a correction.',
    sources: [SOURCES.worldFinalSet, SOURCES.startReview],
  },
  'stands-up-early': {
    title: 'Stay in your lean for the first steps',
    likelyCause: 'Usually the first step reaches out in front, or you look up for the finish line too soon.',
    whyItMatters: 'Coming up straight away turns your push upward while you still need it to go forward.',
    cue: 'Push the ground away behind you.',
    drill: {
      name: 'Three-step pushes',
      how: 'From your blocks or a 3-point stance, take only three hard steps and then coast. Keep your eyes on the track about 2 m ahead.',
      dose: '6 repetitions over about 5 m, with 1–2 minutes of rest',
    },
    nextCheck: 'Over steps 1 to 4, your torso should rise a little with each step.',
    sources: [SOURCES.worldFinalFirstStep, SOURCES.externalFocus],
  },
  'sudden-rise': {
    title: 'Rise gradually instead of all at once',
    likelyCause: 'A sudden rise often follows a step that lands too far in front, or lifting your head to look down the track.',
    whyItMatters: 'A gradual rise lets you keep pushing backward. A sudden one ends that push early.',
    cue: 'Push the ground away behind you, one step at a time.',
    drill: {
      name: 'Falling starts',
      how: 'Stand tall, lean forward until you have to step, then accelerate. Let your body come up on its own without lifting your head.',
      dose: '5 repetitions over 15–20 m, with 2 minutes of rest',
    },
    nextCheck: 'No single step should show a much bigger change in your torso than the steps around it.',
    sources: [SOURCES.worldFinalFirstStep, SOURCES.externalFocus],
  },
  'upright-too-soon': {
    title: 'Keep leaning for longer as you accelerate',
    likelyCause: 'Often you look up for the finish line, or try to reach your top-speed posture before you have the speed for it.',
    whyItMatters: 'While you are still speeding up, a forward lean helps you push backward. Once you are upright, that gets harder.',
    cue: 'Keep pushing the track away behind you.',
    drill: {
      name: 'Acceleration marks',
      how: 'Put a cone at 10 m and one at 20 m. Sprint from a standing or 3-point start and still be rising when you pass the first cone. Be fully tall only around the second.',
      dose: '5 repetitions over 30 m, with 3–4 minutes of rest',
    },
    nextCheck: 'Your torso should still be rising a little with each step past step 10.',
    sources: [SOURCES.entireAcceleration, SOURCES.externalFocus],
  },
  'bent-too-long': {
    title: 'Come up tall once you are at speed',
    likelyCause: 'Often you force the lean by bending at the waist, instead of letting your body rise as you speed up.',
    whyItMatters: 'At high speed you need room to bring your knees up in front. Staying folded forward takes that room away.',
    cue: 'Run tall toward the finish line.',
    drill: {
      name: 'Build-up runs',
      how: 'Speed up smoothly over 40 m, then hold a tall, relaxed run for 20 m. Film the last 20 m from the side.',
      dose: '4 repetitions over 60 m, with 4–5 minutes of rest',
    },
    nextCheck: 'From about step 16, your torso should be close to upright and steady.',
    sources: [SOURCES.entireAcceleration],
  },
  'slow-step-rate': {
    title: 'Test a quicker step rhythm',
    likelyCause: 'Often the foot reaches out in front of the body, which makes each step take longer.',
    whyItMatters: 'Speed is step length times step rate. If your rate is low, a slightly quicker rhythm can help, as long as your steps do not get much shorter.',
    cue: 'Strike the track and leave it fast.',
    drill: {
      name: 'Rhythm marks',
      how: 'Place 8 flat markers on the track, one for each step, slightly closer together than your normal steps. Run through them at speed, one step per gap. Time 30 m sprints with and without the marks.',
      dose: '4 runs through the marks, then 2 free 30 m sprints, with 3–4 minutes of rest',
    },
    nextCheck: 'Keep the quicker rhythm only if your 30 m time is at least as good. Sprinters reach the same speed with different mixes of step rate and step length.',
    sources: [SOURCES.eliteStepRate, SOURCES.juniorStepTime, SOURCES.entireAcceleration],
  },
  'build-start': {
    title: 'Build on your start with stronger first pushes',
    likelyCause: '',
    whyItMatters: 'The push from the blocks and the first two steps shape the rest of your acceleration, so they are worth training even when nothing needs fixing.',
    cue: 'Push the blocks away behind you.',
    drill: {
      name: 'Block starts to 10 m',
      how: 'Do each start at full effort from the same block setting. Film every second one from the side so you can compare them.',
      dose: '6 starts over 10 m, with 2–3 minutes of rest',
    },
    nextCheck: 'Compare the same moments: “set”, the push and steps 1 to 4. Aim for the same shape on every start.',
    sources: [SOURCES.startReview, SOURCES.externalFocus],
  },
  'build-acceleration': {
    title: 'Practise longer, stronger pushes as you accelerate',
    likelyCause: '',
    whyItMatters: 'Acceleration improves when you keep pushing backward for several steps before you come upright.',
    cue: 'Push the ground away behind you.',
    drill: {
      name: 'Falling starts',
      how: 'Stand tall, lean forward until you have to step, then accelerate hard. Let your body come up on its own.',
      dose: '5 repetitions over 20 m, with 2–3 minutes of rest',
    },
    nextCheck: 'Film the start and at least 6 steps from the side, so StrideLab can compare them.',
    sources: [SOURCES.entireAcceleration, SOURCES.externalFocus],
  },
}
