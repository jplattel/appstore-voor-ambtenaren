import type { ComponentChildren } from 'preact'

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function Frame({ children }: { children: ComponentChildren }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

export function BoldIcon() {
  return (
    <Frame>
      <path {...stroke} d="M7 5h6.5a3.5 3.5 0 0 1 0 7H7zM7 12h7.5a3.5 3.5 0 0 1 0 7H7z" />
    </Frame>
  )
}

export function ItalicIcon() {
  return (
    <Frame>
      <path {...stroke} d="M19 4h-9M14 20H5M15 4 9 20" />
    </Frame>
  )
}

export function StrikeIcon() {
  return (
    <Frame>
      <path {...stroke} d="M16 4H9a4 4 0 0 0-4 4 4 4 0 0 0 4 4h6a4 4 0 0 1 4 4 4 4 0 0 1-4 4H8" />
      <path {...stroke} d="M4 12h16" />
    </Frame>
  )
}

export function HeadingIcon({ level }: { level: 1 | 2 }) {
  return (
    <Frame>
      <text x="12" y="17" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="700" fontFamily="Segoe UI, system-ui, sans-serif">
        H{level}
      </text>
    </Frame>
  )
}

export function ParagraphIcon() {
  return (
    <Frame>
      <path {...stroke} d="M13 5v14M13 5h-3a4 4 0 0 0 0 8h3M17 5v14" />
    </Frame>
  )
}

export function ListIcon() {
  return (
    <Frame>
      <path {...stroke} d="M9 7h11M9 12h11M9 17h11" />
      <circle cx="5" cy="7" r="1" fill="currentColor" />
      <circle cx="5" cy="12" r="1" fill="currentColor" />
      <circle cx="5" cy="17" r="1" fill="currentColor" />
    </Frame>
  )
}

export function NumberedIcon() {
  return (
    <Frame>
      <path {...stroke} d="M10 6.5h11M10 14h11M10 21.5h11" />
      <text fill="currentColor" fontSize="11" fontWeight="700" fontFamily="system-ui, sans-serif">
        <tspan x="1.5" y="8.5">1</tspan>
        <tspan x="1.5" y="16">2</tspan>
        <tspan x="1.5" y="23.2">3</tspan>
      </text>
    </Frame>
  )
}

export function QuoteIcon() {
  return (
    <Frame>
      <path {...stroke} d="M8 17V8h5v5H9M16 17V8h5v5h-4" />
    </Frame>
  )
}

export function CodeIcon() {
  return (
    <Frame>
      <path {...stroke} d="m9 8-4 4 4 4M15 8l4 4-4 4" />
    </Frame>
  )
}

export function LinkIcon() {
  return (
    <Frame>
      <path {...stroke} d="M10 13a5 5 0 0 0 7.5.5l1.5-1.5a5 5 0 0 0-7-7L10.5 6.5" />
      <path {...stroke} d="M14 11a5 5 0 0 0-7.5-.5L5 12.5a5 5 0 0 0 7 7l1.5-1.5" />
    </Frame>
  )
}
