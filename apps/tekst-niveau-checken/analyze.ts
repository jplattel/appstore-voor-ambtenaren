export type Sentence = { text: string; words: number }
export type Finding = { term: string; suggestion: string; count: number }
export type Grade = 'green' | 'orange' | 'red'

export type Analysis = {
  words: number
  sentences: number
  paragraphs: number
  characters: number
  averageSentence: number
  readingMinutes: number
  longSentences: Sentence[]
  longSentenceTotal: number
  passiveSentences: Sentence[]
  longWords: { word: string; count: number }[]
  jargon: Finding[]
  jargonTotal: number
  longWordTotal: number
  passiveTotal: number
  score: number
  grade: Grade
  gradeLabel: string
  gradeNote: string
  short: boolean
}

/** Boven deze grens telt een zin als lang. */
export const longSentenceWords = 25
/** Woorden vanaf deze lengte gelden als lang. */
export const longWordLetters = 13
/** Onder dit aantal woorden is een score niet betrouwbaar. */
export const minimumWords = 25

const jargonList: [term: string, suggestion: string][] = [
  ['derhalve', 'daarom'],
  ['alsmede', 'en'],
  ['ten aanzien van', 'over'],
  ['met betrekking tot', 'over'],
  ['voornoemd', 'eerder genoemd'],
  ['ter zake', 'hierover'],
  ['in het kader van', 'voor'],
  ['dient', 'moet'],
  ['dienen', 'moeten'],
  ['teneinde', 'om'],
  ['aldus', 'zo'],
  ['eveneens', 'ook'],
  ['tevens', 'ook'],
  ['indien', 'als'],
  ['betreffende', 'over'],
  ['aangaande', 'over'],
  ['middels', 'met'],
  ['omtrent', 'over'],
  ['geschieden', 'gebeuren'],
  ['alsdan', 'dan'],
  ['wegens', 'door'],
  ['desalniettemin', 'toch'],
  ['niettegenstaande', 'ondanks'],
  ['conform', 'volgens'],
  ['bijgaand', 'hierbij'],
  ['voorts', 'verder'],
  ['zulks', 'dat'],
  ['onverwijld', 'direct'],
  ['behoudens', 'behalve'],
  ['ingevolge', 'volgens'],
  ['ten behoeve van', 'voor'],
  ['dienaangaande', 'daarover'],
  ['te allen tijde', 'altijd'],
  ['in beginsel', 'meestal'],
  ['op grond van', 'omdat of volgens'],
  ['met inachtneming van', 'volgens'],
  ['overeenkomstig', 'volgens'],
  ['in werking', 'ingaan'],
  ['in acht nemen', 'letten op'],
  ['ter beschikking stellen', 'geven'],
  ['tot stand brengen', 'maken'],
]

const abbreviations = [
  'bijv', 'bv', 'etc', 'nr', 'art', 'dhr', 'mevr', 'prof', 'dr', 'drs', 'mr', 'ir', 'jr', 'sr',
  'blz', 'par', 'lid', 'afd', 'resp', 'incl', 'excl', 'ca', 'max', 'min', 'zgn', 'nl', 'st',
  'o.a', 'i.v.m', 'n.a.v', 't.a.v', 'm.b.t', 't.b.v', 'd.w.z', 'm.a.w', 'e.d', 'm.n', 'v.w.t',
]

const dotMark = '\u0000'
const breakMark = '\u0001'
const abbreviationPattern = new RegExp(`\\b(${abbreviations.map(escapeRegExp).join('|')})\\.`, 'gi')

export function analyze(text: string): Analysis {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)

  const sentences: Sentence[] = []
  for (const paragraph of paragraphs) {
    for (const sentence of splitSentences(paragraph)) {
      const words = wordsIn(sentence)
      if (words.length > 0) sentences.push({ text: sentence, words: words.length })
    }
  }

  const allWords = wordsIn(text)
  const words = allWords.length
  const characters = text.replace(/\s/g, '').length
  const averageSentence = sentences.length > 0 ? words / sentences.length : 0

  const longAll = sentences.filter((sentence) => sentence.words >= longSentenceWords)
  const longSentences = [...longAll].sort((left, right) => right.words - left.words).slice(0, 8)

  const passiveAll = sentences.filter((sentence) => /\b(wordt|worden|werd|werden)\b/i.test(sentence.text))
  const passiveSentences = passiveAll.slice(0, 5)

  const wordCounts = new Map<string, number>()
  for (const word of allWords) {
    const key = word.toLowerCase()
    if (key.length >= longWordLetters && /\p{L}/u.test(key)) wordCounts.set(key, (wordCounts.get(key) ?? 0) + 1)
  }
  const longWords = [...wordCounts.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((left, right) => right.count - left.count || right.word.length - left.word.length)
    .slice(0, 10)
  const longWordTotal = [...wordCounts.values()].reduce((sum, count) => sum + count, 0)

  const jargon: Finding[] = []
  for (const [term, suggestion] of jargonList) {
    const count = countMatches(text, term)
    if (count > 0) jargon.push({ term, suggestion, count })
  }
  jargon.sort((left, right) => right.count - left.count || left.term.localeCompare(right.term, 'nl'))
  const jargonTotal = jargon.reduce((sum, item) => sum + item.count, 0)

  const clean = words < minimumWords
  const longSentenceShare = sentences.length > 0 ? longAll.length / sentences.length : 0
  const passiveShare = sentences.length > 0 ? passiveAll.length / sentences.length : 0
  let score = 100
  score -= Math.max(0, averageSentence - 12) * 2.5
  score -= longSentenceShare * 50
  score -= (longWordTotal / Math.max(words, 1)) * 110
  score -= (jargonTotal / Math.max(words, 1)) * 320
  score -= passiveShare * 20
  score = Math.max(0, Math.min(100, Math.round(score)))

  return {
    words,
    sentences: sentences.length,
    paragraphs: paragraphs.length,
    characters,
    averageSentence,
    readingMinutes: Math.max(1, Math.ceil(words / 200)),
    longSentences,
    longSentenceTotal: longAll.length,
    passiveSentences,
    longWords,
    jargon,
    jargonTotal,
    longWordTotal,
    passiveTotal: passiveAll.length,
    score: clean ? 0 : score,
    grade: clean ? 'orange' : gradeOf(score),
    gradeLabel: clean ? 'Nog te kort' : gradeLabelOf(score),
    gradeNote: clean
      ? `Plak minstens ${minimumWords} woorden voor een indicatie.`
      : 'Een indicatie, geen officiële B1-toets.',
    short: clean,
  }
}

function splitSentences(paragraph: string) {
  const prepared = protect(paragraph).replace(/([.!?…])\s+(?=[A-ZÀ-ÖØ-Þ0-9"'“”‘(])/gu, `$1${breakMark}`)
  return prepared
    .split(breakMark)
    .map((sentence) => sentence.replaceAll(dotMark, '.').trim())
    .filter(Boolean)
}

function protect(text: string) {
  return text
    .replace(abbreviationPattern, (_match, word: string) => `${word}${dotMark}`)
    .replace(/\b([A-Z])\./g, `$1${dotMark}`)
}

function wordsIn(text: string) {
  return text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) ?? []
}

function countMatches(text: string, term: string) {
  const pattern = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'gi')
  return (text.match(pattern) ?? []).length
}

function gradeOf(score: number): Grade {
  if (score >= 75) return 'green'
  if (score >= 50) return 'orange'
  return 'red'
}

function gradeLabelOf(score: number) {
  if (score >= 75) return 'Leest vlot'
  if (score >= 50) return 'Kan eenvoudiger'
  return 'Nog te ingewikkeld'
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
