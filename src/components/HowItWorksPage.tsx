import { CheckIcon, InfoIcon, RunnerIcon, ShieldIcon, UploadIcon, VideoIcon } from './icons'
import { VIDEO_PRIVACY_NOTE } from '../ai/privacy'
import { SiteLink, type SitePath } from './SiteChrome'

const steps = [
  ['01','Record','Film from a stable side view with your full body and feet visible.'],
  ['02','Upload','Choose a short sprint clip. Your browser processes it on your device.'],
  ['03','Detect','MediaPipe identifies body landmarks in every video frame and follows one athlete.'],
  ['04','Measure','StrideLab calculates supported joint angles, torso lean, timing, and repeatable step moments.'],
  ['05','Coach',`Fixed rules compare you with published sprint data and pick one fix, a cue and a drill. ${VIDEO_PRIVACY_NOTE}`],
  ['06','Review','Use timestamps and limitations to discuss the evidence with your coach.'],
]

export function HowItWorksPage({ navigate }: { navigate: (path: SitePath) => void }) {
  return <main>
    <section className="relative overflow-hidden border-b border-white/8"><div className="hero-orb hero-orb-one" /><div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28"><p className="section-kicker">How it works</p><h1 className="mt-4 max-w-4xl text-5xl font-semibold tracking-[-.05em] text-white sm:text-6xl">From phone footage to <span className="gradient-text">useful evidence.</span></h1><p className="mt-6 max-w-2xl text-lg leading-8 text-ink-300">StrideLab combines pose estimation, deterministic measurement rules, and a constrained AI explanation layer. Each stage has a specific job.</p></div></section>

    <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"><div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{steps.map(([n,title,body])=><article key={n} className="feature-card relative"><span className="font-mono text-sm text-violet-300">{n}</span><h2 className="mt-7 text-xl font-semibold text-white">{title}</h2><p className="mt-3 text-sm leading-6 text-ink-300">{body}</p></article>)}</div></section>

    <section className="border-y border-white/8 bg-white/[.018] py-20"><div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8"><div><p className="section-kicker">Pose estimation</p><h2 className="section-title">A moving map of the athlete.</h2><p className="section-copy">The pose model estimates landmarks such as shoulders, hips, knees, and ankles. StrideLab connects these points into measurements only when landmark confidence is usable.</p><div className="mt-8 aspect-[4/3] rounded-[28px] border border-white/10 bg-[#090c20] p-7"><div className="pose-demo mx-auto h-full max-w-sm" aria-label="Stylized pose landmark diagram"><span className="pose-head" /><i className="pose-line torso" /><i className="pose-line arm-a" /><i className="pose-line arm-b" /><i className="pose-line leg-a" /><i className="pose-line leg-b" />{Array.from({length:9},(_,i)=><b key={i} className={`pose-dot dot-${i+1}`} />)}</div></div></div><div className="space-y-4 lg:pt-16">{[
      [RunnerIcon,'Joint angles','Knee and hip angles come from three tracked points. They are 2D image measurements, not laboratory joint motion.'],
      [VideoIcon,'Torso lean','The hip-to-shoulder line is compared with image vertical and interpreted relative to running direction.'],
      [ShieldIcon,'Confidence first','Low-confidence landmarks remain visibly labeled or are excluded. One uncertain metric does not erase unrelated usable evidence.'],
    ].map(([Icon,title,body])=>{const C=Icon as typeof RunnerIcon;return <article key={title as string} className="flex gap-4 rounded-2xl border border-white/8 bg-white/[.025] p-5"><span className="feature-icon shrink-0"><C /></span><div><h3 className="font-semibold text-white">{title as string}</h3><p className="mt-2 text-sm leading-6 text-ink-300">{body as string}</p></div></article>})}</div></div></section>

    <section className="mx-auto grid max-w-7xl gap-8 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8"><div className="rounded-[28px] border border-violet-300/15 bg-violet-400/[.055] p-7"><h2 className="flex items-center gap-2 text-xl font-semibold text-white"><CheckIcon className="text-violet-300" /> What StrideLab measures</h2><ul className="mt-5 space-y-3 text-sm text-ink-300">{['Pose landmark positions in every frame, up to 60 per second','Supported 2D joint angles and torso lean','Movement onset and repeatable foot-split events','Confidence, timing resolution, and evidence limitations'].map(x=><li key={x} className="flex gap-2"><span className="text-violet-300">•</span>{x}</li>)}</ul></div><div className="rounded-[28px] border border-fuchsia-300/15 bg-fuchsia-400/[.045] p-7"><h2 className="flex items-center gap-2 text-xl font-semibold text-white"><InfoIcon className="text-fuchsia-300" /> What it cannot assume</h2><ul className="mt-5 space-y-3 text-sm text-ink-300">{['Ground forces, true contact time, or uncalibrated speed','Depth hidden by a single 2D camera view','Ideal angles that apply to every athlete','Guaranteed performance improvements or diagnoses'].map(x=><li key={x} className="flex gap-2"><span className="text-fuchsia-300">•</span>{x}</li>)}</ul></div></section>

    <section className="mx-auto max-w-7xl px-4 pb-24 sm:px-6 lg:px-8"><div className="rounded-[32px] border border-white/10 bg-gradient-to-r from-violet-950/80 to-fuchsia-950/60 p-8 sm:p-12"><div className="grid gap-8 md:grid-cols-[1fr_auto] md:items-center"><div><p className="section-kicker">Recording checklist</p><h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">Give the analyzer a clean side view.</h2><p className="mt-3 max-w-2xl text-ink-300">Place the phone around hip height, perpendicular to the lane, keep both feet visible, include several steps, and use 60 fps capture when available.</p></div><SiteLink to="/analyze" navigate={navigate} className="cta-primary whitespace-nowrap"><UploadIcon width={17} /> Analyze a clip</SiteLink></div></div></section>
  </main>
}
