/* Twee apps die samenwerken: de ene opent de andere en geeft de bestanden mee.
   Zo gaat een PDF uit PDF bewerken rechtstreeks naar PDF verkleinen, en een
   pagina-afbeelding naar Afbeelding bewerken, zonder eerst op te slaan en weer
   te kiezen.

   De app gaat meteen open op zijn eigen adres. De ontvanger meldt zich zodra
   hij bestanden kan overnemen, en dan gaan de File-objecten direct via
   postMessage over: geen opslag, geen wachttijd, en het werkt ook als de apps
   van schijf (file://) komen. Zegt het venster niet binnen een paar seconden
   iets, of houdt de browser het venster tegen, dan gaan de bestanden via
   IndexedDB en een token in de adresbalk. Ook dan blijft alles op dit apparaat.

   De ontvanger haalt de bestanden op, wist het token en haalt het uit de
   adresbalk, zodat een herlaadbeurt niets dubbel doet. Lukt geen van beide
   wegen, dan gaat er niets open en meldt de gever het, in plaats van een lege
   app te openen waarvan je niet weet waarom hij leeg is. */

export type HandoffOutcome = 'sent' | 'same-tab' | 'error'

/* De kaart onderaan elke app vraagt hier om de bestanden. Een app meldt met
   `useHandoff` wat hij kan geven en wanneer het klaarstaat; de kaart leest die
   stand en toont de knoppen uit `handoffRoutes.ts`. Een app zonder
   doorgeefknop meldt niets en krijgt dus ook geen kaart. */
export type HandoffFiles = File[] | null
export type HandoffSend = (to: string) => HandoffFiles | Promise<HandoffFiles>
export type HandoffSource = { send: HandoffSend; ready: boolean; hint?: string }

const noSource: HandoffSource = { send: () => null, ready: false }
let handoffSource: HandoffSource = noSource
const handoffListeners = new Set<() => void>()

export function currentHandoffSource() {
  return handoffSource
}

export function subscribeHandoffSource(listener: () => void) {
  handoffListeners.add(listener)
  return () => {
    handoffListeners.delete(listener)
  }
}

export function setHandoffSource(next: HandoffSource | null) {
  handoffSource = next ?? noSource
  for (const listener of [...handoffListeners]) listener()
}

const databaseName = 'ava-handoff'
const storeName = 'files'
const param = 'handoff'
const pendingKey = 'ava-handoff-pending'
const keepMs = 10 * 60 * 1000
const readyMs = 5000
const readyType = 'ava-handoff-ready'
const filesType = 'ava-handoff-files'
/* De gever luistert pas na het openen van het venster. Deze momenten geven een
   ontvanger die langzaam opstart nog een paar kansen om zich te melden. */
const announceAt = [0, 400, 1500]

type Entry = { files: File[]; created: number }
type Handler = (files: File[]) => void | Promise<void>
type ReadyMessage = { type: typeof readyType }
type FilesMessage = { type: typeof filesType; files: File[] }

let handler: Handler | null = null
let queued: File[] | null = null
let delivered = false
let listening = false

/* De link naar een andere app, vanaf de plek waar deze app staat: in de
   gebouwde site is dat een bestand naast dit bestand, in de ontwikkelserver
   een map naast deze map. */
export function appUrl(slug: string) {
  const here = window.location.pathname
  if (/\/apps\/[^/]+\.html$/.test(here)) {
    return here.replace(/\/apps\/[^/]+\.html$/, `/apps/${slug}.html`)
  }
  if (/\/apps\/[^/]+\/$/.test(here)) {
    return here.replace(/\/apps\/[^/]+\/$/, `/apps/${slug}/`)
  }
  return `apps/${slug}.html`
}

/* De slug van de app die nu open is, afgeleid uit het adres: in de gebouwde
   site is dat `apps/<slug>.html`, in de ontwikkelserver `/apps/<slug>/`. Zo
   hoeft geen enkele app zijn eigen naam mee te geven aan `bootstrap`. */
export function currentAppSlug() {
  const here = window.location.pathname
  const built = /\/apps\/([a-z0-9-]+)\.html$/.exec(here)
  if (built) return built[1]
  const dev = /\/apps\/([a-z0-9-]+)\/?$/.exec(here)
  return dev ? dev[1] : null
}

/* Open de app en geef de bestanden mee. Het venster gaat meteen open, in de
   klik zelf, op het adres van de app; anders houdt de browser het tegen. De
   app meldt zich vanzelf als hij de bestanden kan overnemen.

   Zonder antwoord gaat het via de opslag. Lukt ook dat niet, dan komt er geen
   lege app in beeld: de gever meldt dan dat het niet ging. */
export async function openInApp(slug: string, files: File[]): Promise<HandoffOutcome> {
  if (files.length === 0) return 'error'
  const url = appUrl(slug)
  const target = window.open(url, '_blank')

  // De app is al open en laadt; hij meldt zich zodra hij klaarstaat.
  if (target && (await offer(target, files))) return 'sent'

  let token: string
  try {
    token = await stash(files)
  } catch {
    return 'error'
  }
  const handoffUrl = `${url}?${param}=${encodeURIComponent(token)}`

  if (target) {
    // Het venster is er wel maar nam de bestanden niet aan; of de gebruiker
    // sloot het. Een gesloten venster krijgt geen bestanden meer.
    if (target.closed) return 'error'
    target.location.href = handoffUrl
    return 'sent'
  }
  window.location.assign(handoffUrl)
  return 'same-tab'
}

/* Wachten tot de andere app zegt dat hij klaarstaat, en dan de bestanden
   sturen. Zonder antwoord binnen een paar tellen gaat de gever verder met de
   opslagweg. */
function offer(target: Window, files: File[]) {
  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      window.removeEventListener('message', onMessage)
      window.clearTimeout(timer)
      resolve(ok)
    }
    const onMessage = (event: MessageEvent) => {
      if (event.source !== target) return
      const data = event.data as ReadyMessage | null
      if (!data || data.type !== readyType) return
      try {
        target.postMessage({ type: filesType, files } satisfies FilesMessage, '*')
        finish(true)
      } catch {
        finish(false)
      }
    }
    const timer = window.setTimeout(() => finish(false), readyMs)
    window.addEventListener('message', onMessage)
  })
}

/* Bij het starten van een app: luisteren naar een gever en, staat er een token
   in de adresbalk, de bestanden ophalen. De app meldt zich met
   `acceptHandoff`; komt die melding later, dan wachten de bestanden hier. */
export function startHandoff() {
  if (!listening) {
    listening = true
    window.addEventListener('message', onMessage)
    window.addEventListener('pagehide', () => {
      void clearHandoff()
    })
  }
  const current = new URL(window.location.href)
  const token = current.searchParams.get(param)
  if (!token) {
    void clearHandoff()
    return
  }
  current.searchParams.delete(param)
  const clean = `${current.pathname}${current.search}${current.hash}`
  window.history.replaceState(null, '', clean)
  void clearHandoff(token)
  void take(token)
    .then((files) => {
      if (files && files.length > 0) deliver(files)
    })
    .catch(() => {
      /* Zonder opslag opent de app gewoon leeg; de gever ziet dat ook. */
    })
}

function onMessage(event: MessageEvent) {
  if (event.source !== window.opener) return
  const data = event.data as FilesMessage | null
  if (!data || data.type !== filesType || !Array.isArray(data.files)) return
  const files = data.files.filter((item): item is File => item instanceof File)
  if (files.length > 0) deliver(files)
}

function deliver(files: File[]) {
  if (delivered) return
  delivered = true
  if (handler) void handler(files)
  else queued = files
}

/* De app meldt hiermee dat hij bestanden kan overnemen. Hij seint de gever in,
   zodat die de bestanden kan sturen. Een paar keer, want de gever begint pas te
   luisteren als het venster al opent, en een zware app doet er even over. */
export function acceptHandoff(onFiles: Handler) {
  handler = onFiles
  for (const delay of announceAt) {
    if (delay === 0) announce()
    else window.setTimeout(announce, delay)
  }
  if (queued) {
    const files = queued
    queued = null
    void handler(files)
  }
  return () => {
    if (handler === onFiles) handler = null
  }
}

function announce() {
  const opener = window.opener as Window | null
  if (!opener || opener.closed) return
  try {
    opener.postMessage({ type: readyType } satisfies ReadyMessage, '*')
  } catch {
    /* Het venster is al weg; dan komt er ook niets meer. */
  }
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function existingDatabase() {
  if (typeof indexedDB === 'undefined') return null
  if (typeof indexedDB.databases === 'function') {
    try {
      const databases = await indexedDB.databases()
      if (!databases.some((entry) => entry.name === databaseName)) return null
    } catch {
      /* Val terug op openen; sommige browsers weigeren databases(). */
    }
  }
  try {
    return await database()
  } catch {
    return null
  }
}

/* Een overdracht die nog loopt (token in de adresbalk, of net opgeslagen voor
   een ander venster) blijft staan tot de ontvanger hem ophaalt. Al het andere
   in de hand-off-opslag verdwijnt zodra de app sluit of opnieuw opent. */
function readPending(): Record<string, number> {
  try {
    const raw = localStorage.getItem(pendingKey)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const now = Date.now()
    const pending: Record<string, number> = {}
    for (const [token, expires] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof expires === 'number' && expires > now) pending[token] = expires
    }
    return pending
  } catch {
    return {}
  }
}

function writePending(pending: Record<string, number>) {
  try {
    if (Object.keys(pending).length === 0) localStorage.removeItem(pendingKey)
    else localStorage.setItem(pendingKey, JSON.stringify(pending))
  } catch {
    /* Zonder localStorage ruimt de TTL het later op. */
  }
}

function trackPending(token: string) {
  const pending = readPending()
  pending[token] = Date.now() + keepMs
  writePending(pending)
}

function untrackPending(token: string) {
  const pending = readPending()
  if (!(token in pending)) return
  delete pending[token]
  writePending(pending)
}

async function clearHandoff(keepToken?: string) {
  const pending = readPending()
  writePending(pending)
  const db = await existingDatabase()
  if (!db) return
  try {
    await new Promise<void>((resolve) => {
      const now = Date.now()
      const tx = db.transaction(storeName, 'readwrite')
      const store = tx.objectStore(storeName)
      const cursor = store.openCursor()
      cursor.onsuccess = () => {
        const at = cursor.result
        if (!at) return
        const token = String(at.key)
        const entry = at.value as Entry
        const expires = pending[token]
        const inFlight = token === keepToken || (typeof expires === 'number' && expires > now)
        const expired = !entry?.created || entry.created + keepMs < now
        if (!inFlight || expired) at.delete()
        at.continue()
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    })
  } catch {
    /* Niets op te ruimen. */
  } finally {
    db.close()
  }
}

function newToken() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

async function stash(files: File[]) {
  const db = await database()
  const token = newToken()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite')
      tx.objectStore(storeName).put({ files, created: Date.now() } satisfies Entry, token)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    trackPending(token)
    // Eerst opruimen, dan sluiten: een transactie op een gesloten verbinding
    // wordt afgebroken en dan verdwijnen verlopen tokens nooit.
    await dropOld(db)
  } finally {
    db.close()
  }
  return token
}

async function take(token: string) {
  const db = await database()
  try {
    const files = await new Promise<File[] | null>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite')
      const store = tx.objectStore(storeName)
      const request = store.get(token)
      let taken: File[] | null = null
      request.onsuccess = () => {
        const entry = request.result as Entry | undefined
        taken = entry?.files ?? null
        store.delete(token)
      }
      request.onerror = () => reject(request.error)
      tx.oncomplete = () => resolve(taken)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    untrackPending(token)
    return files
  } finally {
    db.close()
  }
}

/* Een token dat nooit werd opgehaald, blijft niet voor altijd staan. */
async function dropOld(db: IDBDatabase) {
  const before = Date.now() - keepMs
  await new Promise<void>((resolve) => {
    const tx = db.transaction(storeName, 'readwrite')
    const store = tx.objectStore(storeName)
    const cursor = store.openCursor()
    cursor.onsuccess = () => {
      const at = cursor.result
      if (!at) return
      const entry = at.value as Entry
      if (!entry.created || entry.created < before) at.delete()
      at.continue()
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
    tx.onabort = () => resolve()
  })
}
