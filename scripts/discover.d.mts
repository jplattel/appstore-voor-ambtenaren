export function discoverApps(root: string): Array<{
  slug: string
  title: string
  description: string
  version?: string
  stage?: string
  contributors: string[]
  tags: string[]
}>

export function readSite(root: string): { name: string; url: string }
