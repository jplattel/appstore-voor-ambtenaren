import type { ComponentChildren } from 'preact'
import type { AppMeta } from './appMeta'
import { AppSettings } from './AppSettings'
import { BrandHeader } from './BrandHeader'
import { Help } from './Help'
import { Shortcuts, type Shortcut } from './Shortcuts'
import { StoreFooter } from './StoreFooter'

export function AppShell({
  meta,
  help,
  shortcuts,
  children,
}: {
  meta: AppMeta
  help?: ComponentChildren
  shortcuts?: Shortcut[]
  children: ComponentChildren
}) {
  return (
    <>
      <BrandHeader />
      <div class="app">
        <main>
          <header class="page-header">
            <h1>{meta.title}</h1>
            <p class="lede">{meta.description}</p>
            {help ? (
              <div class="page-tools">
                <Help>{help}</Help>
              </div>
            ) : null}
          </header>
          <div class="page-body">{children}</div>
        </main>
        <StoreFooter />
        {/* Eén pil rechtsonder: het vraagteken voor de toetsen en het
            tandwiel voor de instellingen. De volgorde houdt het tandwiel op
            zijn oude plek, in de hoek, en laat het vraagteken ervoor groeien. */}
        <div class="corner-actions">
          <Shortcuts extra={shortcuts} />
          <AppSettings meta={meta} />
        </div>
      </div>
    </>
  )
}
