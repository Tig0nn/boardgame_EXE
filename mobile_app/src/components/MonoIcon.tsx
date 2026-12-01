import type { ReactNode, SVGProps } from 'react'
import type { MonoIconName } from './mono-icon-types'

const paths: Record<MonoIconName, ReactNode> = {
  chapter: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16M8 7h8M8 11h8"/></>,
  'personal-finance': <><rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M7 6V4.5A1.5 1.5 0 0 1 8.5 3h7A1.5 1.5 0 0 1 17 4.5V6M16 13h5M17 13v.01"/></>,
  startup: <><path d="M4 20c4-1 7-4 9-9M8 8c2-4 6-5 12-5 0 6-1 10-5 12-3 1-6 0-7-2M4 20c0-3 1-5 4-6"/><circle cx="15.5" cy="8.5" r="1.5"/></>,
  operations: <><path d="M4 20V9l8-5 8 5v11M2 20h20M8 20v-6h8v6M8 10h.01M12 10h.01M16 10h.01"/></>,
  'market-shock': <><path d="M3 18h18M5 15l4-4 3 2 7-8"/><path d="M14 5h5v5M12 3l-2 5h3l-2 5"/></>,
  growth: <><path d="M4 19V5M4 19h17M8 16v-4M12 16V8M16 16V5M20 16v-7"/></>,
  cash: <><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9h.01M18 15h.01"/></>,
  report: <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
  sparkle: <><path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></>,
  arrow: <path d="M4 12h16m-6-6 6 6-6 6"/>,
  back: <path d="M20 12H4m6-6-6 6 6 6"/>,
  check: <path d="m5 12 4 4L19 6"/>,
  coffee: <><path d="M5 10h11v4a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16M8 4v3M12 4v3"/></>,
  box: <><path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/></>,
  star: <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9z"/>,
  bank: <><path d="M3 10h18L12 4zM5 10v8M10 10v8M14 10v8M19 10v8M3 19h18"/></>,
  megaphone: <><path d="M4 13v-2a2 2 0 0 1 2-2h4l8-4v14l-8-4H6a2 2 0 0 1-2-2z"/><path d="M8 15v4a2 2 0 0 0 2 2h1"/></>,
}

export function MonoIcon({ name, size = 24, label, className, ...props }: SVGProps<SVGSVGElement> & { name: MonoIconName; size?: number; label?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false" className={className} aria-hidden={label ? undefined : true} aria-label={label} role={label ? 'img' : undefined} {...props}>{paths[name]}</svg>
}
