import { useEffect, useState } from 'preact/hooks'
import { applyTheme, rememberTheme, resolvedTheme, subscribeTheme, watchTheme, type Theme } from './theme'

export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<Theme>(resolvedTheme)
  const dark = theme === 'dark'

  useEffect(() => {
    // Bij het eerste beeld: daarna houden de luisteraars elke schakelaar gelijk.
    watchTheme()
    const unsubscribe = subscribeTheme(setTheme)
    applyTheme(theme)
    return unsubscribe
  }, [])

  function toggle() {
    rememberTheme(dark ? 'light' : 'dark')
  }

  return (
    <button
      type="button"
      class="theme-switch"
      role="switch"
      aria-checked={dark}
      aria-label="Donker thema"
      title={dark ? 'Schakel naar licht' : 'Schakel naar donker'}
      onClick={toggle}
    >
      <span class="theme-track" aria-hidden="true">
        <span class="theme-knob" />
      </span>
      {compact ? null : 'Donker'}
    </button>
  )
}
