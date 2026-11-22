export type Call = {
  text: string
  app: string
}

export const FREE_ID = 12

export const freeCall: Call = { text: 'Bingo', app: 'Gratis' }

const calls: Call[] = [
  { text: 'Een collega wil mijn Word als pdf.', app: 'Documenten omzetten' },
  { text: 'De pdf moet platte tekst worden.', app: 'Documenten omzetten' },
  { text: 'De presentatie moet een Word-bestand worden.', app: 'Documenten omzetten' },
  { text: 'Ik heb de nota als markdown nodig.', app: 'Documenten omzetten' },
  { text: 'Ik moet pdf’s samenvoegen.', app: 'PDF bewerken' },
  { text: 'Deze pagina moet uit de pdf.', app: 'PDF bewerken' },
  { text: 'Een pagina staat op zijn kop.', app: 'PDF bewerken' },
  { text: 'Een foto moet bij de pdf.', app: 'PDF bewerken' },
  { text: 'Ik moet een naam zwart lakken.', app: 'Zwart lakken' },
  { text: 'Een nummer moet zwart in het document.', app: 'Zwart lakken' },
  { text: 'Een BSN mag niet naar de chatbot.', app: 'Gegevens verbergen' },
  { text: 'Ik wil de namen later kunnen terugzetten.', app: 'Gegevens verbergen' },
  { text: 'Er moet Concept op de pdf.', app: 'PDF als concept' },
  { text: 'Er moet Vertrouwelijk op de pdf.', app: 'PDF als concept' },
  { text: 'Ik moet tekenen op een pdf.', app: 'PDF tekenen' },
  { text: 'Ik wil een zin markeren in de pdf.', app: 'PDF tekenen' },
  { text: 'De foto is te groot voor de mail.', app: 'Afbeeldingen verkleinen' },
  { text: 'Deze afbeelding moet kleiner.', app: 'Afbeeldingen verkleinen' },
  { text: 'Dit plaatje moet een png zijn.', app: 'Afbeeldingen omzetten' },
  { text: 'De jpeg moet een webp worden.', app: 'Afbeeldingen omzetten' },
  { text: 'De achtergrond van de foto moet weg.', app: 'Achtergrond verwijderen' },
  { text: 'Ik wil een pijl op een screenshot.', app: 'Afbeelding bewerken' },
  { text: 'Ik wil tekst op een foto zetten.', app: 'Afbeelding bewerken' },
  { text: 'Er staat een locatie in de foto.', app: 'Metadata van foto’s' },
  { text: 'Ik wil een foto zonder camera-gegevens.', app: 'Metadata van foto’s' },
  { text: 'Ik heb een plaatje uit de PowerPoint nodig.', app: 'Afbeeldingen extraheren' },
  { text: 'Ik wil de foto’s uit de pdf halen.', app: 'Afbeeldingen extraheren' },
  { text: 'Ik heb een qr-code van een link nodig.', app: 'QR-code maken' },
  { text: 'De wifi moet een qr-code worden.', app: 'QR-code maken' },
  { text: 'Twee teksten, waar zit het verschil?', app: 'Teksten vergelijken' },
  { text: 'Twee versies van de nota, wat is veranderd?', app: 'Teksten vergelijken' },
  { text: 'Ik wil een paar kolommen uit een csv.', app: 'CSV bekijken' },
  { text: 'Ik wil een selectie uit de csv als Excel.', app: 'CSV bekijken' },
  { text: 'Er staan dubbele bestanden in de map.', app: 'Dubbele bestanden' },
  { text: 'De bestandsnamen zijn een rommeltje.', app: 'Bestanden hernoemen' },
  { text: 'Ik wil een datum voor elke bestandsnaam.', app: 'Bestanden hernoemen' },
  { text: 'Ik wil zien wat er in de map zit.', app: 'Bestanden bekijken' },
  { text: 'Ik wil de map als zip.', app: 'Bestanden bekijken' },
  { text: 'Klopt dit IBAN of BSN?', app: 'Nummers controleren' },
  { text: 'Ik moet een btw-nummer controleren.', app: 'Nummers controleren' },
  { text: 'Ik wil een bestand sturen zonder mail.', app: 'Chat' },
  { text: 'Ik wil een tekst delen met een sleutel.', app: 'Chat' },
  { text: 'Ik moet een markdown-notitie bewerken.', app: 'Markdown bewerken' },
  { text: 'Ik wil sneller leren typen.', app: 'Leren typen' },
]

export function deal(random: () => number = Math.random): Call[] {
  const pool = shuffle(calls, random)
  const picked: Call[] = []
  const counts = new Map<string, number>()
  for (const call of pool) {
    const count = counts.get(call.app) ?? 0
    if (count >= 2) continue
    picked.push(call)
    counts.set(call.app, count + 1)
    if (picked.length === 24) break
  }
  if (picked.length < 24) {
    for (const call of pool) {
      if (picked.includes(call)) continue
      picked.push(call)
      if (picked.length === 24) break
    }
  }
  const board: Call[] = []
  let next = 0
  for (let cell = 0; cell < 25; cell += 1) {
    board.push(cell === FREE_ID ? freeCall : picked[next++])
  }
  return board
}

export function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(items: readonly T[], random: () => number) {
  const next = [...items]
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const item = next[index]
    next[index] = next[swap]
    next[swap] = item
  }
  return next
}
