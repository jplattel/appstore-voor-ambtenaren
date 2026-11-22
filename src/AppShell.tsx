import type { ComponentChildren } from 'preact'
import type { AppMeta } from './appMeta'
import { AppSettings } from './AppSettings'
import { Help } from './Help'
import { StoreFooter } from './StoreFooter'

export function AppShell({
  meta,
  help,
  children,
}: {
  meta: AppMeta
  help?: ComponentChildren
  children: ComponentChildren
}) {
  return (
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
      <AppSettings meta={meta} />
    </div>
  )
}
