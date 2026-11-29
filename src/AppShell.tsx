import type { ComponentChildren } from 'preact'
import type { AppMeta } from './appMeta'
import { AppSettings } from './AppSettings'
import { BrandHeader } from './BrandHeader'
import { HandoffCard } from './HandoffCard'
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
          <HandoffCard />
        </main>
        <StoreFooter />
        <AppSettings meta={meta} />
        <Shortcuts extra={shortcuts} />
      </div>
    </>
  )
}
