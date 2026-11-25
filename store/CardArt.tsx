import { useId } from 'preact/hooks'

export type CardArtKind = 'document' | 'image' | 'pdf' | 'files' | 'mail' | 'default'

const sheet = 'M198 74L172.2 32.8Q168 26 175.8 24.1L224.2 11.9Q232 10 233.5 17.9L244 72'
const page = 'M210 74L210 29Q210 22 217 22L258 22L277.6 39.9Q282 44 282 50L282 74'
const frame = 'M210 74L210 29Q210 22 217 22L275 22Q282 22 282 29L282 74'
const folder = 'M210 74L210 28Q210 22 216 22L231 22Q236 22 236 27L236 29Q236 34 241 34L276 34Q282 34 282 40L282 74'
const tile = 'M220 74L220 30Q220 22 228 22L264 22Q272 22 272 30L272 74'
// De envelop staat, net als de andere tekeningen, met de onderkant op de lijn.
const envelope = 'M220 74L220 34Q220 28 226 28L266 28Q272 28 272 34L272 74'

const behind: Record<CardArtKind, string> = {
  document: sheet,
  pdf: sheet,
  image: sheet,
  files: 'M198 74L166.6 37.3Q162 32 167.9 28.2L191 13.3Q196 10 200.4 14.1L211 24',
  mail: sheet,
  default: sheet,
}

const openings: Record<CardArtKind, string> = {
  document: `M-4 -4H484V88H-4Z ${page}Z`,
  pdf: `M-4 -4H484V88H-4Z ${page}Z`,
  image: `M-4 -4H484V88H-4Z ${frame}Z`,
  files: `M-4 -4H484V88H-4Z ${folder}Z`,
  mail: `M-4 -4H484V88H-4Z ${envelope}Z`,
  default: `M-4 -4H484V88H-4Z ${tile}Z`,
}

const tagToArt: Partial<Record<string, CardArtKind>> = {
  Document: 'document',
  Afbeelding: 'image',
  Bestanden: 'files',
  'E-mail': 'mail',
}

export function cardArtKind(app: { title: string; tags: string[] }): CardArtKind {
  if (/\bpdf\b/i.test(app.title)) return 'pdf'
  if (app.tags.includes('E-mail')) return 'mail'
  if (app.tags.includes('Afbeelding')) return 'image'
  if (app.tags.includes('Document')) return 'document'
  if (app.tags.includes('Bestanden')) return 'files'
  return 'default'
}

export function tagArt(tag: string): CardArtKind | null {
  return tagToArt[tag] ?? null
}

/* De tekening eindigt op de lijn van `M0 74h480`. De viewBox loopt door tot de
   buitenkant van die lijn (74 plus de halve strook van 1.6), zodat er geen lege
   band onder de tekening overblijft en de lijn toch zijn volle dikte houdt. */
export function CardArt({
  kind,
  viewBox = '0 0 480 74.8',
  preserveAspectRatio,
}: {
  kind: CardArtKind
  viewBox?: string
  preserveAspectRatio?: string
}) {
  const clipId = `card-art-${useId().replace(/:/g, '')}`
  const Mark = marks[kind]
  return (
    <svg
      class="card-art"
      data-art={kind}
      viewBox={viewBox}
      preserveAspectRatio={preserveAspectRatio}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
          <path clip-rule="evenodd" d={openings[kind]} />
        </clipPath>
      </defs>
      <path d="M0 74h480" />
      <path d={behind[kind]} clip-path={`url(#${clipId})`} />
      <Mark />
    </svg>
  )
}

const marks = {
  document: DocumentMark,
  pdf: PdfMark,
  image: ImageMark,
  files: FileMark,
  mail: MailMark,
  default: DefaultMark,
}

function DocumentMark() {
  return (
    <>
      <path d={page} />
      <path d="M258 22L258 39Q258 44 263 44L280 44" />
      <rect x="220" y="30" width="30" height="6" rx="3" />
      <rect x="220" y="40" width="32" height="6" rx="3" />
      <rect x="220" y="50" width="50" height="6" rx="3" />
      <rect x="220" y="60" width="40" height="6" rx="3" />
    </>
  )
}

function PdfMark() {
  return (
    <>
      <path d={page} />
      <path d="M258 22L258 39Q258 44 263 44L280 44" />
      <path d="M222 66V52Q222 50 224 50h8c4 0 4 8 0 8h-10" />
      <path d="M242 66V52Q242 50 244 50h4c8 0 8 16 0 16h-6" />
      <path d="M266 66V52Q266 50 268 50h10" />
      <path d="M266 58h8" />
    </>
  )
}

function ImageMark() {
  return (
    <>
      <path d={frame} />
      <circle cx="258" cy="34" r="5" />
      <path d="M220 66L233.3 51Q236 48 239 50.6L247.3 57.7Q250 60 252.6 57.7L263 48.6Q266 46 267.5 49.7L274 66" />
    </>
  )
}

function FileMark() {
  return <path d={folder} />
}

/* Een envelop: de romp met de onderkant op de lijn, en de klep als een V van
   de bovenhoeken naar het midden. Verder niets, zodat hij op kaartformaat
   meteen als post leest en niet als een formulier. */
function MailMark() {
  return (
    <>
      <path d={envelope} />
      <path d="M222.5 31.5L246 50L269.5 31.5" />
    </>
  )
}

function DefaultMark() {
  return (
    <>
      <path d={tile} />
      <rect x="234" y="36" width="10" height="10" rx="2.5" />
      <rect x="248" y="36" width="10" height="10" rx="2.5" />
      <rect x="234" y="50" width="10" height="10" rx="2.5" />
      <rect x="248" y="50" width="10" height="10" rx="2.5" />
    </>
  )
}
