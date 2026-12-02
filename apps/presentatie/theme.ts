/* Twee vlakken (licht en donker) en vier accentkleuren. Dezelfde waarden
   bepalen het voorbeeld op het scherm, de PowerPoint en de PDF, zodat een dia
   er overal hetzelfde uitziet. */

export type ThemeId = 'licht' | 'donker'
export type AccentId = 'blauw' | 'groen' | 'oranje' | 'paars'

export type Palette = {
  background: string
  ink: string
  muted: string
  rule: string
  codeBackground: string
  accent: string
  isDark: boolean
}

export type Accent = {
  id: AccentId
  name: string
  light: string
  dark: string
}

export const accents: Accent[] = [
  { id: 'blauw', name: 'Blauw', light: '#3F66E6', dark: '#9DB6FF' },
  { id: 'groen', name: 'Groen', light: '#1F7A55', dark: '#7FD7AE' },
  { id: 'oranje', name: 'Oranje', light: '#B4530A', dark: '#F3B27A' },
  { id: 'paars', name: 'Paars', light: '#6B3FBF', dark: '#C9AEFF' },
]

export const themes: { id: ThemeId; name: string }[] = [
  { id: 'licht', name: 'Licht' },
  { id: 'donker', name: 'Donker' },
]

export function paletteFor(theme: ThemeId, accent: AccentId): Palette {
  const chosen = accents.find((option) => option.id === accent) ?? accents[0]
  if (theme === 'donker') {
    return {
      background: '#141728',
      ink: '#F3F5FB',
      muted: '#A6AEC7',
      rule: '#333A55',
      codeBackground: '#1F2337',
      accent: chosen.dark,
      isDark: true,
    }
  }
  return {
    background: '#FFFFFF',
    ink: '#20263A',
    muted: '#5E6679',
    rule: '#E2E5EE',
    codeBackground: '#F3F5FA',
    accent: chosen.light,
    isDark: false,
  }
}
