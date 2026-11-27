import type { PiiLabel, Span } from '../verberg-gegevens/rampart/types'

/** De soorten waarin de app de vondsten groepeert. */
export type GroupId = 'naam' | 'email' | 'telefoon' | 'nummer' | 'adres' | 'document' | 'link' | 'overig'

type Group = {
  id: GroupId
  label: string
  hint: string
  labels: readonly PiiLabel[]
}

/**
 * Wat bij elkaar hoort, staat bij elkaar. De volgorde is de volgorde in het
 * overzicht: eerst wat het vaakst in een brief staat, daarna de rest.
 */
const groupList: readonly Group[] = [
  {
    id: 'naam',
    label: 'Namen',
    hint: 'Voor- en achternamen van personen',
    labels: ['GIVEN_NAME', 'SURNAME'],
  },
  {
    id: 'email',
    label: 'E-mailadressen',
    hint: 'Adressen met een @',
    labels: ['EMAIL'],
  },
  {
    id: 'telefoon',
    label: 'Telefoonnummers',
    hint: 'Vaste nummers en mobiele nummers',
    labels: ['PHONE'],
  },
  {
    id: 'nummer',
    label: 'Nummers',
    hint: 'BSN, rekeningnummer, kaartnummer en fiscaal nummer',
    labels: ['SSN', 'GOVERNMENT_ID', 'TAX_ID', 'BANK_ACCOUNT', 'ROUTING_NUMBER', 'CREDIT_CARD'],
  },
  {
    id: 'adres',
    label: 'Adres',
    hint: 'Straat en huisnummer',
    labels: ['STREET_NAME', 'BUILDING_NUMBER', 'SECONDARY_ADDRESS'],
  },
  {
    id: 'document',
    label: 'Documentnummers',
    hint: 'Paspoort- en rijbewijsnummer',
    labels: ['PASSPORT', 'DRIVERS_LICENSE'],
  },
  {
    id: 'link',
    label: 'Links',
    hint: 'Webadressen in de tekst',
    labels: ['URL'],
  },
  {
    id: 'overig',
    label: 'Overig',
    hint: 'Overige persoonsgegevens',
    labels: ['IP_ADDRESS'],
  },
]

const groupOfLabel = new Map<PiiLabel, GroupId>()
for (const group of groupList) {
  for (const label of group.labels) groupOfLabel.set(label, group.id)
}

export type GroupSummary = {
  id: GroupId
  label: string
  hint: string
  /** Hoeveel plekken deze soort dekt, ook als dezelfde waarde vaker voorkomt. */
  total: number
  /** De verschillende waarden, met hoe vaak elke waarde voorkomt. */
  values: { value: string; count: number }[]
}

/** Telt de vondsten per soort en per waarde, zodat je ze kunt nalopen. */
export function summarize(spans: readonly Span[]): GroupSummary[] {
  const buckets = new Map<GroupId, Map<string, { value: string; count: number }>>()
  for (const span of spans) {
    const id = groupOfLabel.get(span.label)
    if (!id) continue
    const value = clean(span.text)
    if (value === '') continue
    const key = value.toLowerCase()
    let bucket = buckets.get(id)
    if (!bucket) {
      bucket = new Map()
      buckets.set(id, bucket)
    }
    const known = bucket.get(key)
    if (known) known.count += 1
    else bucket.set(key, { value, count: 1 })
  }

  const summary: GroupSummary[] = []
  for (const group of groupList) {
    const bucket = buckets.get(group.id)
    if (!bucket) continue
    const values = [...bucket.values()].sort((left, right) => right.count - left.count || left.value.localeCompare(right.value, 'nl'))
    summary.push({
      id: group.id,
      label: group.label,
      hint: group.hint,
      total: values.reduce((sum, item) => sum + item.count, 0),
      values,
    })
  }
  return summary
}

/** De stukken die bij de aangevinkte soorten horen. */
export function rangesOf(spans: readonly Span[], off: ReadonlySet<GroupId>) {
  return spans
    .filter((span) => {
      const id = groupOfLabel.get(span.label)
      return id === undefined || !off.has(id)
    })
    .map((span) => ({ start: span.start, end: span.end }))
}

function clean(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}
