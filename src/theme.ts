export type Theme = 'light' | 'dark'

// One key for the store and every app. On http the whole site shares it, and on
// file:// a browser may share it between files too, so the choice follows you.
const key = 'theme'

const listeners = new Set<(theme: Theme) => void>()

export function isTheme(value: string | null): value is Theme {
  return value === 'light' || value === 'dark'
}

export function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(key)
    return isTheme(value) ? value : null
  } catch {
    /* zonder opslag volgt het systeem */
    return null
  }
}

export function systemTheme(): Theme {
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function resolvedTheme(): Theme {
  return storedTheme() ?? systemTheme()
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  for (const listener of listeners) listener(theme)
}

export function rememberTheme(theme: Theme) {
  try {
    localStorage.setItem(key, theme)
  } catch {
    /* de keuze geldt dan alleen voor deze keer */
  }
  applyTheme(theme)
}

export function subscribeTheme(listener: (theme: Theme) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

let watching = false

// Een eigen keuze blijft staan; zonder keuze volgt de pagina het systeem, ook
// als dat verandert terwijl de pagina openstaat. Een keuze in een ander tabblad
// komt hier ook binnen.
export function watchTheme() {
  if (watching) return
  watching = true
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (storedTheme() === null) applyTheme(systemTheme())
  })
  window.addEventListener('storage', (event) => {
    if (event.key !== key) return
    applyTheme(isTheme(event.newValue) ? event.newValue : systemTheme())
  })
}
