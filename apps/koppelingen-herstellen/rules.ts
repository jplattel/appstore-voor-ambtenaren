export type RuleType =
  | 'text'
  | 'domain-path'
  | 'domain'
  | 'path-prefix'
  | 'path-contains'
  | 'contains'
  | 'starts'
  | 'ends'
  | 'regex'

export type PathTransform = 'first-slash-to-dash' | 'slash-to-dash' | 'dash-to-slash' | 'strip-html' | 'lower'

export type Rule = {
  id: number
  type: RuleType
  pattern: string
  replace: string
  /** Houdt de rest van de link na het vervangen stuk. */
  keepRest: boolean
  /** Alleen linkjes van dit domein aanpassen. Leeg is alle linkjes. */
  domainFilter: string
  stripPathPrefix: string
  addPathPrefix: string
  pathTransforms: PathTransform[]
  /** Alleen bij een tekstregel: maakt het zoeken ongevoelig voor hoofdletters. */
  ignoreCase: boolean
}

export const ruleLabels: Record<RuleType, string> = {
  text: 'Tekst vervangen',
  'domain-path': 'Website verhuisd',
  domain: 'Alleen het domein',
  'path-prefix': 'Map veranderd',
  'path-contains': 'Deel van de link',
  contains: 'Tekst in de link',
  starts: 'Link begint met',
  ends: 'Link eindigt op',
  regex: 'Patroon (gevorderd)',
}

const pathRuleTypes: RuleType[] = ['path-prefix', 'path-contains']

/** Padregels gelden alleen binnen één site, tenzij je een domein invult. */
export function usesDomainFilter(rule: Rule) {
  return pathRuleTypes.includes(rule.type)
}

/** Een regel die de rest van de link kan weggooien, heeft die keuze nodig. */
export function usesKeepRest(rule: Rule) {
  return rule.type === 'domain' || rule.type === 'starts' || rule.type === 'ends'
}

export function ruleProblem(rule: Rule): string | null {
  if (rule.type === 'text') {
    if (rule.pattern === '') return 'Vul in welke tekst er nu staat.'
    if (rule.pattern === rule.replace) return 'De oude en de nieuwe tekst zijn gelijk, dus er verandert niets.'
    return null
  }
  if (rule.pattern.trim() === '') return 'Vul in wat er nu in de link staat.'
  if (rule.replace.trim() === '' && needsReplace(rule.type)) {
    return 'Vul in wat ervoor in de plaats komt.'
  }
  if (rule.type === 'regex') {
    try {
      new RegExp(rule.pattern)
    } catch {
      return 'Dit is geen geldig patroon.'
    }
  }
  return null
}

function needsReplace(type: RuleType) {
  return type === 'domain-path' || type === 'domain' || type === 'starts'
}

export function describeRule(rule: Rule) {
  // Bij gewone tekst doen spaties ertoe; bij een adres is een spatie aan de
  // rand bijna altijd een typefout.
  const trim = rule.type === 'text' ? (value: string) => value : (value: string) => value.trim()
  const from = trim(rule.pattern)
  const to = trim(rule.replace)
  if (rule.type === 'path-prefix') return `${from} → ${to || 'weghalen'}`
  if (rule.type === 'text') return `${from} → ${to || 'weghalen'}`
  return `${from} → ${to}`
}

export function applyRules(url: string, rules: readonly Rule[]) {
  let current = url
  for (const rule of rules) {
    const next = applyRule(current, rule)
    if (next !== null && next !== current) current = next
  }
  return current
}

export function applyRule(url: string, rule: Rule): string | null {
  if (rule.type === 'text') return null
  if (ruleProblem(rule)) return null
  // Een mailadres of een ander soort koppeling laat je met rust, behalve bij
  // een regel die alleen tekst vervangt.
  if (!isWebAddress(url) && rule.type !== 'contains' && rule.type !== 'regex') return null
  const parts = parseUrlParts(url)

  if (rule.type === 'domain-path') {
    if (!parts.ok || parts.pathOnly || !hostMatches(parts, rule.pattern)) return null
    return applyDomainPathChanges(parts, rule)
  }

  if (rule.type === 'domain') {
    if (parts.ok && !parts.pathOnly) {
      if (!hostMatches(parts, rule.pattern)) return null
      if (!rule.keepRest) return withProtocol(rule.replace, getProtocol(rule.replace) ?? getProtocol(url) ?? 'https')
      return applyDomainPathChanges(parts, rule)
    }
    const stripped = stripProtocol(url)
    const oldHost = extractHostname(rule.pattern)
    if (!oldHost || !stripped.includes(oldHost)) return null
    const protocol = getProtocol(url) ?? getProtocol(rule.pattern) ?? 'https'
    if (!rule.keepRest) return withProtocol(rule.replace, getProtocol(rule.replace) ?? protocol)
    const rebuilt = withProtocol(stripped.replace(oldHost, extractHostname(rule.replace)), protocol)
    const rebuiltParts = parseUrlParts(rebuilt)
    return rebuiltParts.ok ? applyDomainPathChanges(rebuiltParts, rule) : rebuilt
  }

  if (rule.type === 'path-prefix' || rule.type === 'path-contains') {
    if (!parts.ok || parts.pathOnly || !matchesDomainFilter(parts, rule.domainFilter)) return null
    const oldValue = rule.type === 'path-prefix' ? normalizePathPrefix(rule.pattern) : rule.pattern
    const newValue = rule.type === 'path-prefix' ? normalizePathPrefix(rule.replace) : rule.replace
    const path = parts.pathname || '/'
    if (rule.type === 'path-prefix') {
      if (!path.startsWith(oldValue)) return null
      parts.pathname = newValue + path.slice(oldValue.length)
    } else {
      if (!path.includes(oldValue)) return null
      parts.pathname = path.split(oldValue).join(newValue)
    }
    parts.pathname = applyPathTransforms(parts.pathname, rule.pathTransforms)
    return buildUrl(parts)
  }

  const stripped = stripProtocol(url)
  const strippedPattern = stripProtocol(rule.pattern)
  const protocol = getProtocol(url) ?? getProtocol(rule.pattern) ?? 'https'

  if (rule.type === 'starts') {
    if (!stripped.startsWith(strippedPattern)) return null
    if (rule.keepRest) return withProtocol(stripProtocol(rule.replace) + stripped.slice(strippedPattern.length), protocol)
    return withProtocol(rule.replace, getProtocol(rule.replace) ?? protocol)
  }

  if (rule.type === 'contains') {
    if (!strippedPattern || !stripped.includes(strippedPattern)) return null
    return withProtocol(stripped.split(strippedPattern).join(stripProtocol(rule.replace)), protocol)
  }

  if (rule.type === 'ends') {
    if (!strippedPattern || !stripped.endsWith(strippedPattern)) return null
    if (rule.keepRest) {
      return withProtocol(stripped.slice(0, stripped.length - strippedPattern.length) + stripProtocol(rule.replace), protocol)
    }
    return withProtocol(rule.replace, getProtocol(rule.replace) ?? protocol)
  }

  try {
    const pattern = new RegExp(rule.pattern)
    if (!pattern.test(url)) return null
    return url.replace(pattern, rule.replace)
  } catch {
    return null
  }
}

export function getProtocol(url: string) {
  const match = String(url).match(/^(https?):\/\//i)
  return match ? match[1].toLowerCase() : null
}

function stripProtocol(url: string) {
  return String(url).replace(/^https?:\/\//i, '')
}

function withProtocol(url: string, protocol: string | null) {
  const stripped = stripProtocol(url)
  return protocol ? `${protocol}://${stripped}` : stripped
}

function extractHostname(input: string) {
  return String(input)
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0]
    .split(':')[0]
}

function hostMatches(parts: UrlParts, pattern: string) {
  const hostPattern = extractHostname(pattern)
  if (!hostPattern) return true
  return parts.hostname.includes(hostPattern) || parts.host.includes(hostPattern)
}

function replaceHostname(parts: UrlParts, oldPattern: string, newPattern: string) {
  const oldHost = extractHostname(oldPattern)
  const newHost = extractHostname(newPattern)
  if (!newHost) return
  parts.hostname = parts.hostname.replace(oldHost, newHost)
  const port = parts.host.match(/:(\d+)$/)
  parts.host = port ? `${parts.hostname}:${port[1]}` : parts.hostname
  const explicit = getProtocol(newPattern)
  if (explicit) {
    parts.protocol = `${explicit}:`
    parts.hadProtocol = true
  }
}

type UrlParts = {
  ok: boolean
  pathOnly: boolean
  hadProtocol: boolean
  protocol: string
  host: string
  hostname: string
  pathname: string
  search: string
  hash: string
}

function isWebAddress(url: string) {
  return /^https?:\/\//i.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url)
}

function parseUrlParts(url: string): UrlParts {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(url)
  const hadProtocol = /^https?:\/\//i.test(url)
  if (!withScheme && url.startsWith('/')) {
    const [pathAndQuery, hash = ''] = url.split('#')
    const [pathname, search = ''] = pathAndQuery.split('?')
    return {
      ok: true,
      pathOnly: true,
      hadProtocol: false,
      protocol: '',
      host: '',
      hostname: '',
      pathname: pathname || '/',
      search: search ? `?${search}` : '',
      hash: hash ? `#${hash}` : '',
    }
  }
  if (!withScheme && url.startsWith('#')) {
    return {
      ok: true,
      pathOnly: true,
      hadProtocol: false,
      protocol: '',
      host: '',
      hostname: '',
      pathname: '',
      search: '',
      hash: url,
    }
  }
  try {
    const parsed = new URL(withScheme ? url : `http://${url}`)
    return {
      ok: true,
      pathOnly: false,
      hadProtocol,
      protocol: parsed.protocol,
      host: parsed.host,
      hostname: parsed.hostname,
      pathname: parsed.pathname,
      search: parsed.search,
      hash: parsed.hash,
    }
  } catch {
    return {
      ok: false,
      pathOnly: false,
      hadProtocol: false,
      protocol: '',
      host: '',
      hostname: '',
      pathname: '',
      search: '',
      hash: '',
    }
  }
}

function buildUrl(parts: UrlParts) {
  const pathname = parts.pathname || '/'
  if (parts.pathOnly) return `${pathname}${parts.search}${parts.hash}`
  const scheme = parts.hadProtocol ? parts.protocol || 'http:' : ''
  return `${scheme}${scheme ? '//' : ''}${parts.host}${pathname}${parts.search}${parts.hash}`
}

function normalizePathPrefix(prefix: string) {
  const trimmed = prefix.trim()
  return trimmed ? (trimmed.startsWith('/') ? trimmed : `/${trimmed}`) : trimmed
}

function removePathPrefix(pathname: string, stripPrefix: string) {
  const normalized = normalizePathPrefix(stripPrefix)
  if (!normalized) return pathname || '/'
  const path = pathname || '/'
  const variants = normalized.endsWith('/') ? [normalized, normalized.slice(0, -1)] : [normalized, `${normalized}/`]
  for (const prefix of variants) {
    if (path.startsWith(prefix)) {
      let rest = path.slice(prefix.length)
      if (!rest) return '/'
      if (!rest.startsWith('/')) rest = `/${rest}`
      return rest
    }
  }
  return path
}

function prependPathPrefix(pathname: string, addPrefix: string) {
  const normalized = normalizePathPrefix(addPrefix)
  if (!normalized) return pathname || '/'
  const add = normalized.endsWith('/') ? normalized.slice(0, -1) : normalized
  const path = pathname || '/'
  if (path === '/' || path === '') return `${add}/`
  const rest = path.startsWith('/') ? path : `/${path}`
  return `${add}${rest}`
}

function applyDomainPathChanges(parts: UrlParts, rule: Rule) {
  replaceHostname(parts, rule.pattern, rule.replace)
  if (rule.stripPathPrefix) parts.pathname = removePathPrefix(parts.pathname, rule.stripPathPrefix)
  parts.pathname = applyPathTransforms(parts.pathname, rule.pathTransforms)
  if (rule.addPathPrefix) parts.pathname = prependPathPrefix(parts.pathname, rule.addPathPrefix)
  return buildUrl(parts)
}

function applyPathTransforms(pathname: string, transforms: readonly PathTransform[]) {
  if (transforms.length === 0) return pathname
  let path = pathname || '/'
  for (const transform of transforms) {
    if (transform === 'first-slash-to-dash') {
      const rest = path.startsWith('/') ? path.slice(1) : path
      const index = rest.indexOf('/')
      if (index !== -1) path = `${path.startsWith('/') ? '/' : ''}${rest.slice(0, index)}-${rest.slice(index + 1)}`
    } else if (transform === 'slash-to-dash') {
      path = path.startsWith('/') ? `/${path.slice(1).replace(/\//g, '-')}` : path.replace(/\//g, '-')
    } else if (transform === 'dash-to-slash') {
      path = path.startsWith('/') ? `/${path.slice(1).replace(/-/g, '/')}` : path.replace(/-/g, '/')
    } else if (transform === 'strip-html') {
      path = path.replace(/\.html?$/i, '')
    } else if (transform === 'lower') {
      path = path.toLowerCase()
    }
  }
  return path
}

function matchesDomainFilter(parts: UrlParts, filter: string) {
  if (!filter.trim()) return true
  const host = extractHostname(filter)
  return parts.host.includes(host) || parts.hostname.includes(host)
}
