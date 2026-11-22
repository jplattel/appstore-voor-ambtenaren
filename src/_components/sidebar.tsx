import type { ComponentChildren } from 'preact'

type SidebarProps = {
  title: string
  description?: string
  children: ComponentChildren
}

/**
 * A column of grouped controls beside the workspace. Put it in a
 * `sidebar-layout` next to a `sidebar-main`; the CSS keeps the column in view
 * and gives it its own scroll area on wide screens, and drops it below the
 * workspace on narrow screens.
 */
export function Sidebar({ title, description, children }: SidebarProps) {
  return (
    <aside class="sidebar" aria-label={title}>
      <header class="sidebar-head">
        <h2>{title}</h2>
        {description ? <p class="meta">{description}</p> : null}
      </header>
      {children}
    </aside>
  )
}

type SidebarSectionProps = {
  title: string
  description?: string
  children: ComponentChildren
}

export function SidebarSection({ title, description, children }: SidebarSectionProps) {
  return (
    <section class="sidebar-section">
      <h3>{title}</h3>
      {description ? <p class="meta">{description}</p> : null}
      {children}
    </section>
  )
}
