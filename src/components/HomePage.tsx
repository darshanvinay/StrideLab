import { CheckIcon, RunnerIcon, ShieldIcon, VideoIcon } from './icons'
import { SiteLink, type SitePath } from './SiteChrome'

const features = [
  { icon: VideoIcon, eyebrow: 'Computer vision', title: 'See movement frame by frame', body: 'Pose landmarks turn ordinary side-view footage into a timeline of supported joint angles, torso position, and step events.' },
  { icon: RunnerIcon, eyebrow: 'Evidence-led coaching', title: 'Know what to work on next', body: 'Get one main fix with a cue, a drill and a check for next time, based on published sprint data. When the camera angle hides something, StrideLab says so.' },
  { icon: ShieldIcon, eyebrow: 'Private by design', title: 'Your video stays with you by default', body: 'Pose tracking and coaching rules run in your browser. Your clip is sent to Google Gemini only if you tick the consent box for an AI explanation.' },
]

export function HomePage({ navigate }: { navigate: (path: SitePath) => void }) {
  return (
    <main className="overflow-hidden">
      <section className="relative isolate">
        <div className="hero-orb hero-orb-one" /><div className="hero-orb hero-orb-two" />
        <div className="mx-auto grid min-h-[680px] max-w-7xl items-center gap-14 px-4 py-20 sm:px-6 lg:grid-cols-[1.05fr_.95fr] lg:px-8 lg:py-28">
          <div className="relative z-10">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-fuchsia-300/20 bg-fuchsia-400/8 px-3 py-1.5 text-xs font-medium uppercase tracking-[0.16em] text-fuchsia-200">
              <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-300 shadow-[0_0_12px_#f0abfc]" /> Sprint intelligence, grounded in evidence
            </p>
            <h1 className="max-w-4xl text-5xl font-semibold leading-[.96] tracking-[-0.055em] text-white sm:text-6xl lg:text-7xl">Every stride tells a story. <span className="gradient-text">Understand yours.</span></h1>
            <p className="mt-7 max-w-2xl text-lg leading-8 text-ink-300">StrideLab uses computer vision and published sprint data to turn ordinary phone footage into one clear thing to work on, without pretending the camera measured what it did not.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <SiteLink to="/analyze" navigate={navigate} className="cta-primary">Analyze your sprint <span aria-hidden="true">→</span></SiteLink>
              <SiteLink to="/how-it-works" navigate={navigate} className="cta-secondary">How it works</SiteLink>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-400">
              {['No account required', 'Local video processing', 'Honest confidence limits'].map((item) => <span key={item} className="flex items-center gap-2"><CheckIcon className="text-violet-300" width={15} />{item}</span>)}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-xl">
            <div className="absolute -inset-10 rounded-full bg-violet-600/15 blur-3xl" />
            <div className="relative overflow-hidden rounded-[28px] border border-white/12 bg-[#0c1028]/90 p-3 shadow-2xl shadow-violet-950/50">
              <div className="rounded-[20px] border border-white/8 bg-[#080b20] p-5">
                <div className="flex items-center justify-between"><div><p className="text-xs uppercase tracking-[.18em] text-fuchsia-300">Sprint analysis</p><p className="mt-1 text-sm text-white">Block start · example report</p></div><span className="rounded-full bg-violet-400/12 px-2.5 py-1 text-xs text-violet-200">Example</span></div>
                <div className="mt-5 grid grid-cols-3 gap-2">
                  {[['1','Main fix'],['1','Cue and drill'],['Every','Frame checked']].map(([value,label]) => <div key={label} className="rounded-xl border border-white/8 bg-white/[.035] p-3"><p className="font-mono text-lg text-white">{value}</p><p className="mt-1 text-[11px] text-ink-400">{label}</p></div>)}
                </div>
                <div className="mt-4 rounded-2xl border border-fuchsia-300/15 bg-gradient-to-br from-violet-500/10 to-fuchsia-500/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-white"><span className="h-2 w-2 rounded-full bg-fuchsia-300" /> Stay in your lean for the first steps</div>
                  <p className="mt-2 text-sm leading-6 text-ink-300">Think “push the ground away behind you”. Drill: three-step pushes, 6 repetitions.</p>
                  <div className="mt-4 flex h-24 items-end gap-1.5" aria-hidden="true">{[82,66,70,60,67,42,48,35,24].map((h,i)=><span key={i} className="flex-1 rounded-t bg-gradient-to-t from-violet-600 to-fuchsia-300" style={{height:`${h}%`,opacity:.55+i*.045}} />)}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-white/8 bg-white/[.018] py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl"><p className="section-kicker">Built for better questions</p><h2 className="section-title">A clearer view of how you move.</h2><p className="section-copy">From raw frames to an explanation you can use, every layer keeps measurement and interpretation separate.</p></div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">{features.map(({icon:Icon,...feature})=><article key={feature.title} className="feature-card"><span className="feature-icon"><Icon /></span><p className="mt-6 text-xs font-medium uppercase tracking-[.16em] text-fuchsia-300">{feature.eyebrow}</p><h3 className="mt-2 text-xl font-semibold tracking-tight text-white">{feature.title}</h3><p className="mt-3 text-sm leading-6 text-ink-300">{feature.body}</p></article>)}</div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8"><div className="overflow-hidden rounded-[32px] border border-white/10 bg-gradient-to-br from-violet-950/80 via-[#101331] to-fuchsia-950/50 px-6 py-14 text-center sm:px-12"><p className="section-kicker">Our mission</p><h2 className="mx-auto mt-3 max-w-3xl text-3xl font-semibold tracking-[-.035em] text-white sm:text-4xl">Make thoughtful performance analysis available beyond elite labs.</h2><p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-ink-300">A phone video will never replace a coach or laboratory. It can still help an athlete notice patterns, ask sharper questions, and train with more context.</p><SiteLink to="/analyze" navigate={navigate} className="cta-primary mt-8">Start an analysis <span aria-hidden="true">→</span></SiteLink></div></section>
    </main>
  )
}
