import { detectDutch } from './dutch'
import { loadClassifier } from './model'
import { detectNer } from './rampart/classifier'
import { detectHeuristics } from './rampart/heuristics'
import { premask, projectMaskedSpan } from './rampart/premask'
import { applyPolicy } from './rampart/policy'
import { PLACEHOLDER_PATTERN, SessionEntityTable, type PlaceholderAliases, type TableSnapshot } from './rampart/session'
import { KEEP_LABELS, type Span } from './rampart/types'

const aliases: PlaceholderAliases = {
  GIVEN_NAME: 'VOORNAAM',
  SURNAME: 'ACHTERNAAM',
  EMAIL: 'EMAIL',
  PHONE: 'TELEFOON',
  URL: 'LINK',
  TAX_ID: 'FISCAAL',
  BANK_ACCOUNT: 'REKENING',
  ROUTING_NUMBER: 'BANKCODE',
  GOVERNMENT_ID: 'BSN',
  PASSPORT: 'PASPOORT',
  DRIVERS_LICENSE: 'RIJBEWIJS',
  BUILDING_NUMBER: 'HUISNUMMER',
  STREET_NAME: 'STRAAT',
  SECONDARY_ADDRESS: 'TOEVOEGING',
  SSN: 'BSN',
  CREDIT_CARD: 'KAART',
  IP_ADDRESS: 'IP',
}

let table = new SessionEntityTable(aliases)
let classifierPromise: ReturnType<typeof loadClassifier> | null = null

export function forget() {
  table = new SessionEntityTable(aliases)
}

export async function protect(text: string, onProgress?: ScanProgress) {
  return table.scrub(text, await detect(text, onProgress))
}

/** Het aantal waarden dat deze pagina nog kent; nul betekent niets te bewaren. */
export function tableSize() {
  return table.size
}

/** De onthouden waarden, om ze in een sleutelbestand te bewaren. */
export function snapshotTable(): TableSnapshot {
  return table.snapshot()
}

/** Zet een eerder bewaard sleutelbestand terug in deze pagina. */
export function restoreTable(snapshot: TableSnapshot) {
  table.restore(snapshot)
}

/** Hoeveel van de tekst het model al heeft nagelopen, in delen van een langer document. */
export type ScanProgress = (done: number, total: number) => void

export async function findSensitive(text: string, onProgress?: ScanProgress): Promise<Span[]> {
  return applyPolicy(await detect(text, onProgress), KEEP_LABELS).sort((a, b) => a.start - b.start)
}

export function reveal(text: string) {
  const next = table.rehydrate(text)
  PLACEHOLDER_PATTERN.lastIndex = 0
  const pending = PLACEHOLDER_PATTERN.test(next)
  PLACEHOLDER_PATTERN.lastIndex = 0
  return { text: next, restored: next !== text, pending }
}

async function detect(raw: string, onProgress?: ScanProgress): Promise<Span[]> {
  const heuristic = detectHeuristics(raw)
  const dutch = detectDutch(raw)
  const masked = premask(raw, heuristic)
  const classifier = await readyClassifier()
  const found = await detectNer(masked.masked, classifier, undefined, onProgress)
  const contextual: Span[] = []
  for (const span of found) {
    const projected = projectMaskedSpan(span, raw, masked)
    if (projected) contextual.push(projected)
  }
  return [...heuristic, ...dutch, ...contextual]
}

function readyClassifier() {
  classifierPromise ??= loadClassifier().catch((error: unknown) => {
    classifierPromise = null
    throw error
  })
  return classifierPromise
}

// Zet het model vast klaar, zodat de eerste klik niet hoeft te wachten. De bytes
// zitten al in dit bestand.
export function preload() {
  return readyClassifier().then(() => undefined)
}
