import {
  downloadBlob,
  FileButton,
  Sidebar,
  SidebarSection,
  Status,
  usePasteFiles,
  type Notice,
} from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  addImages,
  clearImages,
  forgetImages,
  imagesFromFiles,
  lookup,
  rememberImages,
  restoreImages,
  uniqueImages,
  type ImageLibrary,
} from './assets'
import { parseDeck, textOf, type Slide } from './deck'
import { exampleMarkdown } from './example'
import { ocideckUrl, openDeckFile, toMarpMarkdown } from './ocideck'
import { deckToPdf } from './pdfExport'
import { buildPptx } from './pptx'
import { ScaledSlide, SlideView } from './preview'
import { accents, paletteFor, themes, type AccentId, type ThemeId } from './theme'
import './presentatie.css'

type Mode = 'single' | 'grid'

type Draft = {
  text: string
  theme: ThemeId
  accent: AccentId
  date: boolean
}

const storageKey = 'presentatie'
const fallback: Draft = { text: exampleMarkdown, theme: 'licht', accent: 'blauw', date: true }

export function App() {
  const [initial] = useState(loadDraft)
  const [text, setText] = useState(initial.text)
  const [theme, setTheme] = useState<ThemeId>(initial.theme)
  const [accent, setAccent] = useState<AccentId>(initial.accent)
  const [showDate, setShowDate] = useState(initial.date)
  const [mode, setMode] = useState<Mode>('single')
  const [previewIndex, setPreviewIndex] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const [library, setLibrary] = useState<ImageLibrary>(new Map())
  const editor = useRef<HTMLTextAreaElement>(null)

  const deck = useMemo(() => parseDeck(text), [text])
  const palette = useMemo(() => paletteFor(theme, accent), [theme, accent])
  const images = useMemo(() => lookup(library), [library])
  const imageCount = useMemo(() => uniqueImages(library).length, [library])
  const dateLabel = useMemo(
    () => new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }),
    [],
  )
  // Een geïmporteerd Marp- of OciDeck-bestand neemt zijn eigen datum mee.
  const coverDate = deck.date ?? dateLabel

  /* De beelden van de vorige keer staan in de opslag van de browser. Ze komen
     er pas bij als ze er zijn, zodat de eerste dia meteen tekent. */
  useEffect(() => {
    let live = true
    void restoreImages().then((saved) => {
      if (!live || saved.size === 0) return
      setLibrary((current) => addImages(current, uniqueImages(saved)).library)
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify({ text, theme, accent, date: showDate }))
      } catch {
        // Zonder opslag werkt de app ook; alleen de tekst is dan na het sluiten weg.
      }
    }, 250)
    return () => window.clearTimeout(id)
  }, [text, theme, accent, showDate])

  useEffect(() => {
    const max = Math.max(0, deck.slides.length - 1)
    setPreviewIndex((current) => (current > max ? max : current))
  }, [deck.slides.length])

  useEffect(
    () =>
      setExampleFiller('default', () => {
        setText(exampleMarkdown)
        setPreviewIndex(0)
        setMode('single')
        setNotice({ kind: 'info', text: 'Het voorbeeld staat in de editor. Kies PowerPoint of PDF om het te bewaren.' })
        return true
      }),
    [],
  )

  const current = deck.slides[previewIndex]

  function syncCaret() {
    const node = editor.current
    if (!node) return
    const position = node.selectionStart ?? 0
    let index = 0
    deck.slides.forEach((slide, slideIndex) => {
      if (slide.start <= position) index = slideIndex
    })
    setPreviewIndex(index)
  }

  function showSlide(index: number) {
    setPreviewIndex(index)
    setMode('single')
  }

  function move(step: number) {
    const next = Math.min(deck.slides.length - 1, Math.max(0, previewIndex + step))
    setPreviewIndex(next)
  }

  async function exportDeck(kind: 'pptx' | 'pdf') {
    if (busy) return
    if (deck.slides.length === 0) {
      setNotice({ kind: 'error', text: 'Er staat nog geen dia om te bewaren.' })
      return
    }
    setBusy(true)
    setNotice({ kind: 'info', text: 'Bezig met maken…' })
    // Eerst één beeld laten tekenen, zodat de melding en de knop meeveranderen.
    await new Promise((resolve) => window.setTimeout(resolve, 30))
    try {
      const name = fileStem(deck.title)
      const date = showDate ? coverDate : null
      if (kind === 'pptx') {
        const blob = await buildPptx(deck, palette, date, library)
        downloadBlob(blob, `${name}.pptx`)
        setNotice({ kind: 'success', text: `De PowerPoint staat klaar: ${name}.pptx.` })
      } else {
        const bytes = await deckToPdf(deck, palette, { date, images: library })
        downloadBlob(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), `${name}.pdf`)
        setNotice({ kind: 'success', text: `De PDF staat klaar: ${name}.pdf.` })
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Er ging iets mis bij het maken van het bestand.'
      setNotice({ kind: 'error', text: message })
    } finally {
      setBusy(false)
    }
  }

  /** Dezelfde presentatie als Marp-Markdown, het formaat dat OciDeck leest. */
  function saveMarkdown() {
    if (deck.slides.length === 0) {
      setNotice({ kind: 'error', text: 'Er staat nog geen dia om te bewaren.' })
      return
    }
    const name = fileStem(deck.title)
    const markdown = toMarpMarkdown(deck, { date: showDate ? coverDate : null })
    downloadBlob(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), `${name}.md`)
    setNotice({
      kind: 'success',
      text: `${name}.md staat klaar. Open hem in OciDeck of een andere Marp-lezer.`,
    })
  }

  async function openFile(files: FileList | File[] | null) {
    const file = files?.[0]
    if (!file) return
    if (text.trim() && text !== exampleMarkdown && !window.confirm('De tekst in het vak wordt vervangen door het bestand. Weet je het zeker?')) {
      return
    }
    try {
      const opened = await openDeckFile(file)
      if (!opened.text.trim()) {
        setNotice({ kind: 'error', text: `In ${file.name} staat geen tekst.` })
        return
      }
      setText(opened.text)
      setPreviewIndex(0)
      setMode('single')
      if (opened.images.length > 0) {
        const merged = addImages(library, opened.images)
        setLibrary(merged.library)
        void rememberImages(merged.library)
      }
      const slides = parseDeck(opened.text).slides.length
      setNotice({
        kind: 'success',
        text:
          opened.images.length > 0
            ? `${file.name} gelezen: ${slides} dia’s en ${opened.images.length} ${
                opened.images.length === 1 ? 'afbeelding' : 'afbeeldingen'
              }.`
            : `${file.name} gelezen: ${slides} dia’s.`,
      })
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : `Ik kon ${file.name} niet lezen.`
      setNotice({ kind: 'error', text: message })
    }
  }

  /** Beelden die bij de tekst horen, bijvoorbeeld de foto's uit een .ocideck-pakket. */
  async function addImageFiles(files: File[]) {
    const pictures = files.filter((file) => file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name))
    if (pictures.length === 0) {
      setNotice({ kind: 'error', text: 'Daar zat geen afbeelding bij. Kies een PNG, JPEG of WebP.' })
      return false
    }
    const { images: found, skipped } = await imagesFromFiles(pictures)
    if (found.length === 0) {
      setNotice({
        kind: 'error',
        text:
          skipped.length > 0
            ? `${skipped[0]} kan ik niet lezen. Gebruik een PNG of JPEG.`
            : 'Daar zat geen afbeelding bij.',
      })
      return false
    }
    const merged = addImages(library, found)
    setLibrary(merged.library)
    void rememberImages(merged.library)
    setNotice({
      kind: 'success',
      text:
        merged.added === 0
          ? 'Die afbeelding stond er al. Een bestaand beeld houdt zijn eigen inhoud.'
          : `${merged.added === 1 ? 'Eén afbeelding' : `${merged.added} afbeeldingen`} toegevoegd${
              skipped.length > 0 ? `, ${skipped.length} overgeslagen` : ''
            }. Zet \`![](${found[0].name})\` in de tekst om ${merged.added === 1 ? 'hem' : 'ze'} te tonen.`,
    })
    return true
  }

  /* Plakken met Ctrl+V of Cmd+V: een schermopname komt meteen in de tekst te
     staan, onder een naam die ook in de Markdown klopt. */
  async function pasteImages(files: File[]) {
    let counter = 1
    const named = files
      .filter((file) => file.type.startsWith('image/'))
      .map((file) => {
        if (/^[^\s]+\.(png|jpe?g)$/i.test(file.name)) return file
        let name = ''
        do {
          name = `geplakt-${counter}.png`
          counter += 1
        } while (library.has(name))
        return new File([file], name, { type: file.type || 'image/png' })
      })
    if (named.length === 0) return
    if (!(await addImageFiles(named))) return
    insertAtCaret(named.map((file) => `![](${file.name})`).join('\n\n'))
  }

  /** Voegt tekst in waar de cursor staat, met lege regels eromheen. */
  function insertAtCaret(snippet: string) {
    const node = editor.current
    if (!node) {
      setText((current) => `${current}\n\n${snippet}\n`)
      return
    }
    const start = node.selectionStart ?? node.value.length
    const end = node.selectionEnd ?? start
    const before = node.value.slice(0, start)
    const after = node.value.slice(end)
    const lead = before === '' ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    const tail = after.startsWith('\n') ? '' : '\n'
    const next = `${before}${lead}${snippet}${tail}${after}`
    setText(next)
    const caret = before.length + lead.length + snippet.length + tail.length
    window.requestAnimationFrame(() => {
      node.focus()
      node.setSelectionRange(caret, caret)
      syncCaret()
    })
  }

  function removeImages() {
    if (imageCount > 0 && !window.confirm('De afbeeldingen worden van dit apparaat gewist. De verwijzingen in de tekst blijven staan. Weet je het zeker?')) {
      return
    }
    setLibrary(clearImages(library))
    void forgetImages()
    setNotice({ kind: 'info', text: 'De afbeeldingen zijn gewist. De tekst is gebleven.' })
  }

  usePasteFiles((files) => void pasteImages(files))

  async function dropFiles(event: DragEvent) {
    event.preventDefault()
    const files = Array.from(event.dataTransfer?.files ?? [])
    if (files.length === 0) return
    const deckFile = files.find((file) => /\.(md|markdown|txt|ocideck)$/i.test(file.name))
    if (deckFile) {
      await openFile([deckFile])
      return
    }
    await addImageFiles(files)
  }

  function restart() {
    if (text.trim() && !window.confirm('De hele tekst wordt gewist. Weet je het zeker?')) return
    setText('')
    setPreviewIndex(0)
    setMode('single')
    setNotice({ kind: 'info', text: 'Het vel is leeg. Begin met een kop, bijvoorbeeld: # Mijn presentatie' })
    editor.current?.focus()
  }

  return (
    <div
      class="sidebar-layout"
      onDragOver={(event) => {
        if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) event.preventDefault()
      }}
      onDrop={(event) => void dropFiles(event)}
    >
      <div class="sidebar-main deck-app">
        <Status notice={notice} />

        <section class="panel deck-preview" aria-label="Voorbeeld van de presentatie">
          <header class="deck-head">
            <h2>Voorbeeld</h2>
            <div class="deck-nav">
              <button
                type="button"
                class="button secondary deck-arrow"
                aria-label="Vorige dia"
                onClick={() => move(-1)}
                disabled={previewIndex <= 0 || deck.slides.length === 0}
              >
                ‹
              </button>
              <button
                type="button"
                class="button secondary deck-arrow"
                aria-label="Volgende dia"
                onClick={() => move(1)}
                disabled={previewIndex >= deck.slides.length - 1}
              >
                ›
              </button>
              <button
                type="button"
                class="button secondary"
                aria-pressed={mode === 'grid'}
                onClick={() => setMode(mode === 'grid' ? 'single' : 'grid')}
                disabled={deck.slides.length === 0}
              >
                {mode === 'grid' ? 'Eén dia' : 'Alle dia’s'}
              </button>
            </div>
          </header>

          <p class="meta deck-count">
            {deck.slides.length === 0
              ? 'Nog geen dia'
              : `${mode === 'grid' ? `Alle ${deck.slides.length} dia’s` : `Dia ${previewIndex + 1} van ${deck.slides.length}`}`}
          </p>

          {deck.slides.length === 0 ? (
            <p class="deck-empty">
              Typ links een kop met <code># </code>. Een regel met <code>---</code> begint een nieuwe dia.
            </p>
          ) : mode === 'single' && current ? (
            <ScaledSlide label={`Dia ${previewIndex + 1}: ${labelOf(current)}`}>
              <SlideView
                slide={current}
                palette={palette}
                date={showDate ? coverDate : null}
                deckTitle={deck.title}
                number={previewIndex + 1}
                images={images}
              />
            </ScaledSlide>
          ) : (
            <div class="deck-grid">
              {deck.slides.map((slide, index) => (
                <button
                  type="button"
                  key={index}
                  class={`deck-thumb${index === previewIndex ? ' is-current' : ''}`}
                  aria-label={`Dia ${index + 1}: ${labelOf(slide)}`}
                  onClick={() => showSlide(index)}
                >
                  <span class="deck-thumb-sheet">
                    <ScaledSlide label={`Dia ${index + 1}`}>
                      <SlideView
                        slide={slide}
                        palette={palette}
                        date={showDate ? coverDate : null}
                        deckTitle={deck.title}
                        number={index + 1}
                        images={images}
                      />
                    </ScaledSlide>
                  </span>
                  <span class="deck-thumb-number">{index + 1}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section class="panel deck-editor">
          <header class="deck-head">
            <h2>Markdown</h2>
            <p class="meta">
              {deck.slides.length} {deck.slides.length === 1 ? 'dia' : 'dia’s'} ·{' '}
              {text.length.toLocaleString('nl-NL')} tekens
            </p>
          </header>
          <label class="sr-only" for="deck-source">
            De Markdown van de presentatie
          </label>
          <textarea
            id="deck-source"
            ref={editor}
            class="deck-source"
            value={text}
            spellcheck={false}
            autocomplete="off"
            placeholder={'# Mijn presentatie\n\nEen regel\n\n---\n\n# De tweede dia\n\n- een punt'}
            onInput={(event) => setText(event.currentTarget.value)}
            onSelect={syncCaret}
            onClick={syncCaret}
            onKeyUp={syncCaret}
          />
          <p class="meta deck-hint">
            Een regel met <code>---</code> begint een nieuwe dia. Het eerste blad is het titelblad. Kies rechts
            PowerPoint of PDF om te bewaren.
          </p>
        </section>
      </div>

      <Sidebar title="Presentatie" description="De tekst blijft op dit apparaat staan.">
        <SidebarSection title="Bestand openen">
          <FileButton accept=".md,.markdown,.txt,.ocideck,text/markdown" onFiles={(files) => void openFile(files)}>
            Open .md of .ocideck
          </FileButton>
          <p class="meta">
            Leest de Markdown van OciDeck, Marp of dit gereedschap. Een .ocideck-pakket wordt uitgepakt, met de
            afbeeldingen die erin zitten.
          </p>
        </SidebarSection>

        <SidebarSection title="Afbeeldingen">
          <FileButton accept="image/*" multiple onFiles={(files) => void addImageFiles(files ? Array.from(files) : [])}>
            Afbeeldingen toevoegen
          </FileButton>
          <p class="meta">
            {imageCount === 0
              ? 'Nog geen afbeeldingen. Sleep ze hierheen, plak een schermopname of kies ze hierboven.'
              : `${imageCount} ${imageCount === 1 ? 'afbeelding' : 'afbeeldingen'} op dit apparaat bewaard.`}
          </p>
          {imageCount > 0 ? (
            <>
              <p class="meta">
                Zet een verwijzing in de tekst om een beeld te tonen: <code>![](bestandsnaam.png)</code>. Het pad
                mag ook, zoals <code>images/bestandsnaam.png</code>.
              </p>
              <ul class="deck-image-list">
                {uniqueImages(library)
                  .slice(0, 8)
                  .map((image) => (
                    <li key={image.key} title={`${image.width} × ${image.height}`}>
                      {image.name}
                    </li>
                  ))}
              </ul>
              <p class="actions">
                <button type="button" class="secondary" onClick={removeImages}>
                  Alles wissen
                </button>
              </p>
            </>
          ) : null}
        </SidebarSection>

        <SidebarSection title="Bewaren">
          <div class="actions">
            <button type="button" onClick={() => void exportDeck('pptx')} disabled={busy || deck.slides.length === 0}>
              {busy ? 'Bezig…' : 'PowerPoint (.pptx)'}
            </button>
            <button
              type="button"
              class="secondary"
              onClick={() => void exportDeck('pdf')}
              disabled={busy || deck.slides.length === 0}
            >
              PDF
            </button>
          </div>
          <button
            type="button"
            class="secondary deck-wide"
            onClick={saveMarkdown}
            disabled={busy || deck.slides.length === 0}
          >
            Marp / OciDeck (.md)
          </button>
          <p class="meta">
            De PowerPoint opent in PowerPoint, Keynote en LibreOffice. De PDF heeft één dia per pagina, op
            16:9. De Markdown opent in OciDeck en in elke andere Marp-lezer.
          </p>
        </SidebarSection>

        <SidebarSection title="Opmaak">
          <p class="deck-field-label">Vlak</p>
          <div class="actions">
            {themes.map((option) => (
              <button
                type="button"
                key={option.id}
                class={theme === option.id ? undefined : 'secondary'}
                aria-pressed={theme === option.id}
                onClick={() => setTheme(option.id)}
              >
                {option.name}
              </button>
            ))}
          </div>

          <p class="deck-field-label">Accent</p>
          <div class="deck-swatches">
            {accents.map((option) => (
              <button
                type="button"
                key={option.id}
                class={`deck-swatch${accent === option.id ? ' is-current' : ''}`}
                style={{ background: option.light }}
                aria-pressed={accent === option.id}
                aria-label={`Accentkleur ${option.name.toLowerCase()}`}
                title={option.name}
                onClick={() => setAccent(option.id)}
              />
            ))}
          </div>

          <label class="choice deck-check">
            <input
              type="checkbox"
              checked={showDate}
              onChange={(event) => setShowDate(event.currentTarget.checked)}
            />
            Datum op het titelblad
          </label>
        </SidebarSection>

        <SidebarSection title="Dia’s">
          <p class="meta">
            {deck.slides.length === 0
              ? 'De presentatie is nog leeg.'
              : `${deck.slides.length} ${deck.slides.length === 1 ? 'dia' : 'dia’s'} in de presentatie.`}
          </p>
          {deck.warnings.length > 0 ? (
            <ul class="deck-warnings">
              {deck.warnings.map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          ) : null}
          <p class="actions">
            <button type="button" class="secondary" onClick={restart}>
              Begin opnieuw
            </button>
          </p>
        </SidebarSection>

        <SidebarSection title="OciDeck">
          <p class="meta">
            OciDeck is een open presentatie-app die dezelfde Markdown leest, met grafieken, vragen, een
            presentatorweergave en een privacycontrole. Open je presentatie daar met de knop hierboven.
          </p>
          <p class="actions">
            <a class="button secondary" href={ocideckUrl} target="_blank" rel="noreferrer">
              Naar OciDeck
            </a>
          </p>
        </SidebarSection>
      </Sidebar>
    </div>
  )
}

function labelOf(slide: Slide) {
  const title = textOf(slide.title).trim()
  if (title) return title
  if (slide.kind === 'quote') return 'citaat'
  return 'zonder kop'
}

function loadDraft(): Draft {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<Draft>
    const theme: ThemeId = parsed.theme === 'donker' ? 'donker' : 'licht'
    const accent: AccentId = accents.some((option) => option.id === parsed.accent)
      ? (parsed.accent as AccentId)
      : 'blauw'
    return {
      text: typeof parsed.text === 'string' ? parsed.text : fallback.text,
      theme,
      accent,
      date: typeof parsed.date === 'boolean' ? parsed.date : true,
    }
  } catch {
    return fallback
  }
}

function fileStem(title: string) {
  const clean = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return clean || 'presentatie'
}
