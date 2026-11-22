export const stages = ['alpha', 'beta'] as const

export type AppStage = (typeof stages)[number]

export type AppMeta = {
  title: string
  description: string
  version?: string
  tags: string[]
  // Een geimporteerd app.json geeft een string, geen letterlijke waarde, dus
  // staat hier de brede vorm. scripts/discover.mjs weigert alles buiten alpha
  // en beta, en appStage() maakt er de smalle waarde van voor de weergave.
  stage?: string
  contributors?: string[]
}

export function appStage(meta: { stage?: string }): AppStage {
  return meta.stage === 'alpha' ? 'alpha' : 'beta'
}
