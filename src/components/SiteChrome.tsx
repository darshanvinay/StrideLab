import type { MouseEvent, ReactNode } from 'react'
import { LogoMark } from './icons'

export type SitePath = '/' | '/how-it-works' | '/analyze'

export function SiteLink({ to, navigate, children, className = '' }: { to: SitePath; navigate: (path: SitePath) => void; children: ReactNode; className?: string }) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(to)
  }
  return <a href={to} onClick={follow} className={className}>{children}</a>
}

export function Brand({ navigate }: { navigate: (path: SitePath) => void }) {
  return (
    <SiteLink to="/" navigate={navigate} className="group flex items-center gap-2.5" aria-label="StrideLab home">
      <LogoMark className="transition-transform duration-300 group-hover:rotate-3 group-hover:scale-105" />
      <span className="text-lg font-semibold tracking-[-0.03em] text-white">Stride<span className="gradient-text">Lab</span></span>
    </SiteLink>
  )
}

export function SiteHeader({ path, navigate }: { path: SitePath; navigate: (path: SitePath) => void }) {
  const nav = [
    { to: '/' as const, label: 'Home' },
    { to: '/how-it-works' as const, label: 'How it works' },
    { to: '/analyze' as const, label: 'Analyze' },
  ]
  return (
    <header className="sticky top-0 z-50 border-b border-white/8 bg-[#07091a]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Brand navigate={navigate} />
        <nav aria-label="Main navigation" className="flex items-center gap-1 sm:gap-2">
          {nav.map((item) => (
            <SiteLink
              key={item.to}
              to={item.to}
              navigate={navigate}
              className={`rounded-full px-3 py-2 text-sm transition-colors sm:px-4 ${path === item.to ? 'bg-white/10 text-white' : 'text-ink-300 hover:bg-white/5 hover:text-white'}`}
            >
              {item.label}
            </SiteLink>
          ))}
        </nav>
      </div>
    </header>
  )
}

export function SiteFooter({ navigate }: { navigate: (path: SitePath) => void }) {
  return (
    <footer className="border-t border-white/8 bg-[#060716]">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto] md:items-end lg:px-8">
        <div>
          <Brand navigate={navigate} />
          <p className="mt-3 max-w-md text-sm leading-6 text-ink-400">Accessible sprint analysis from ordinary phone footage. Measurements stay grounded in what the camera can actually support.</p>
        </div>
        <div className="flex gap-5 text-sm text-ink-400">
          <SiteLink to="/how-it-works" navigate={navigate} className="hover:text-white">How it works</SiteLink>
          <SiteLink to="/analyze" navigate={navigate} className="hover:text-white">Analyze a sprint</SiteLink>
        </div>
      </div>
    </footer>
  )
}

export function SiteChrome({ path, navigate, children }: { path: SitePath; navigate: (path: SitePath) => void; children: ReactNode }) {
  return <div className="min-h-screen bg-ink-950"><SiteHeader path={path} navigate={navigate} />{children}<SiteFooter navigate={navigate} /></div>
}
