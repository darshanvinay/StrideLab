import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      width={18}
      height={18}
      {...props}
    >
      {children}
    </svg>
  )
}

export const LogoMark = (p: IconProps) => (
  <svg viewBox="0 0 32 32" width={28} height={28} aria-hidden="true" {...p}>
    <defs><linearGradient id="stride-logo" x1="3" y1="29" x2="29" y2="3" gradientUnits="userSpaceOnUse"><stop stopColor="#6366F1" /><stop offset=".52" stopColor="#A855F7" /><stop offset="1" stopColor="#F472B6" /></linearGradient></defs>
    <rect width="32" height="32" rx="9" fill="url(#stride-logo)" />
    <path d="M7 22 L13 10 L19 18 L25 8" fill="none" stroke="white" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export const UploadIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 16V4M7 9l5-5 5 5" />
    <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
  </Icon>
)
export const PlayIcon = (p: IconProps) => (
  <Icon {...p} fill="currentColor" stroke="none">
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" />
  </Icon>
)
export const PauseIcon = (p: IconProps) => (
  <Icon {...p} fill="currentColor" stroke="none">
    <rect x="6" y="4" width="4" height="16" rx="1" />
    <rect x="14" y="4" width="4" height="16" rx="1" />
  </Icon>
)
export const StepBackIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M18 6 10 12l8 6V6Z" fill="currentColor" />
    <path d="M6 5v14" />
  </Icon>
)
export const StepForwardIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m6 6 8 6-8 6V6Z" fill="currentColor" />
    <path d="M18 5v14" />
  </Icon>
)
export const XIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Icon>
)
export const AlertIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 9v4M12 17h.01" />
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
  </Icon>
)
export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M20 6 9 17l-5-5" />
  </Icon>
)
export const InfoIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4M12 8h.01" />
  </Icon>
)
export const ShieldIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
  </Icon>
)
export const RefreshIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5" />
  </Icon>
)
export const RunnerIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="14" cy="4" r="2" />
    <path d="m6 20 4-5 3 2 1-6-4-1-3 3M13 11l3 3 4-1M10 15l-2 1" />
  </Icon>
)
export const VideoIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2" y="6" width="14" height="12" rx="2" />
    <path d="m22 8-6 4 6 4V8Z" />
  </Icon>
)
export const SpinnerIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden="true" className="animate-spin" {...p}>
    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
)
