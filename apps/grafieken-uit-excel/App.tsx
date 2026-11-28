import { downloadBlob, DropZone, FileButton, Sidebar, SidebarSection, Status, svgToPng, type Notice } from '@shared/_components'
import { openInApp } from '@shared/handoff'
import { setExampleFiller } from '@shared/exampleFill'
import JSZip from 'jszip'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Chart } from './chart'
import './excel.css'
import { readWorkbook, type Workbook } from './read'
import { sampleWorkbook } from './sample'
import { chartSvg } from './svg'

const formats = [
  { id: 'breed', label: 'Liggend', hint: '16 : 9', width: 1280, height: 720 },
  { id: 'vierkant', label: 'Vierkant', hint: '1 : 1', width: 1000, height: 1000 },
  { id: 'staand', label: 'Staand', hint: '3 : 4', width: 900, height: 1200 },
]

const scales = [
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
  { value: 3, label: '3×' },
]

const accept = '.xlsx,.xlsm,.xltx,.xltm'

export function App() {
  const [book, setBook] = useState<Workbook | null>(null)
  const [format, setFormat] = useState('breed')
  const [scale, setScale] = useState(2)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const busyRef = useRef(false)
  const openRef = useRef<(file: File) => Promise<void>>(async () => {})
  const bookRef = useRef<Workbook | null>(null)
  busyRef.current = busy
  bookRef.current = book

  useEffect(() => {
    return setExampleFiller('default', () => {
      if (busyRef.current) return false
      void sampleWorkbook().then((file) => openRef.current(file))
      return true
    })
  }, [])

  // De tijdelijke adressen van de afbeeldingen in het bestand mogen niet blijven staan.
  useEffect(() => {
    return () => {
      if (bookRef.current) for (const image of bookRef.current.images) URL.revokeObjectURL(image.url)
    }
  }, [])

  const currentFormat = formats.find((item) => item.id === format) ?? formats[0]

  async function openFile(file: File) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      const loaded = await readWorkbook(file)
      if (bookRef.current) for (const image of bookRef.current.images) URL.revokeObjectURL(image.url)
      setBook(loaded)
      const charts = loaded.charts.filter((chart) => chart.problem === undefined).length
      setNotice({
        kind: charts > 0 ? 'success' : 'warning',
        text:
          charts > 0
            ? `${file.name}: ${phrase(charts, 'grafiek', 'grafieken')} gevonden.`
            : `${file.name} heeft geen grafieken die de app kan tekenen. ${
                loaded.images.length > 0 ? 'Wel gevonden: losse afbeeldingen in het bestand.' : ''
              }`.trim(),
      })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon dit bestand niet openen.' })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  openRef.current = openFile

  function openList(list: FileList | null) {
    const file = [...(list ?? [])][0]
    if (file) void openFile(file)
  }

  function svgOf(chart: Chart) {
    return chartSvg(chart, currentFormat.width, currentFormat.height)
  }

  async function saveChart(chart: Chart, kind: 'png' | 'svg') {
    if (busy || chart.problem) return
    setBusy(true)
    try {
      const svg = svgOf(chart)
      const name = `${stem(book?.name ?? 'grafieken')}-${slug(chart.title)}.${kind}`
      if (kind === 'png') {
        const blob = await svgToPng(svg, currentFormat.width, currentFormat.height, scale)
        downloadBlob(blob, name)
      } else {
        downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), name)
      }
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Opslaan lukte niet.' })
    } finally {
      setBusy(false)
    }
  }

  /* De grafiek als PNG aan Afbeelding bewerken geven, om er een pijl of
     tekst bij te zetten voordat hij in een verslag gaat. */
  async function editChart(chart: Chart) {
    if (busy || chart.problem) return
    setBusy(true)
    try {
      const blob = await svgToPng(svgOf(chart), currentFormat.width, currentFormat.height, scale)
      const name = `${stem(book?.name ?? 'grafieken')}-${slug(chart.title)}.png`
      const outcome = await openInApp('edit-image', [new File([blob], name, { type: 'image/png' })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${name} is naar Afbeelding bewerken gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon de grafiek niet doorgeven. Open Afbeelding bewerken zelf en kies de PNG daar.',
        })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de grafiek niet doorgeven.' })
    } finally {
      setBusy(false)
    }
  }

  async function copyChart(chart: Chart) {
    if (busy || chart.problem) return
    try {
      const png = svgToPng(svgOf(chart), currentFormat.width, currentFormat.height, scale)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      setNotice({ kind: 'success', text: 'De grafiek staat op het klembord. Plak hem in je document.' })
    } catch {
      setNotice({
        kind: 'warning',
        text: 'Kopiëren lukt hier niet. Kies PNG en voeg het bestand in je document in.',
      })
    }
  }

  async function saveAll(kind: 'png' | 'svg') {
    if (!book || busy) return
    const drawable = book.charts.filter((chart) => chart.problem === undefined)
    if (drawable.length === 0) {
      setNotice({ kind: 'warning', text: 'Er zijn geen grafieken om op te slaan.' })
      return
    }
    setBusy(true)
    const fileStem = stem(book.name)
    try {
      if (drawable.length === 1) {
        const [chart] = drawable
        const name = `${fileStem}-${slug(chart.title)}.${kind}`
        const svg = svgOf(chart)
        if (kind === 'png') {
          downloadBlob(await svgToPng(svg, currentFormat.width, currentFormat.height, scale), name)
        } else {
          downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), name)
        }
        setNotice({ kind: 'success', text: `${name} opgeslagen.` })
        return
      }
      const zip = new JSZip()
      const used = new Set<string>()
      for (const chart of drawable) {
        const name = uniqueName(`${fileStem}-${slug(chart.title)}`, kind, used)
        const svg = svgOf(chart)
        if (kind === 'png') zip.file(name, await svgToPng(svg, currentFormat.width, currentFormat.height, scale))
        else zip.file(name, svg)
      }
      const blob = await zip.generateAsync({ type: 'blob' })
      const name = `${fileStem}-grafieken-${kind}.zip`
      downloadBlob(blob, name)
      setNotice({ kind: 'success', text: `${name} met ${phrase(drawable.length, 'grafiek', 'grafieken')} opgeslagen.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de zip niet maken.' })
    } finally {
      setBusy(false)
    }
  }

  async function saveImages() {
    if (!book || book.images.length === 0 || busy) return
    if (book.images.length === 1) {
      downloadBlob(book.images[0].blob, book.images[0].name)
      return
    }
    setBusy(true)
    try {
      const zip = new JSZip()
      for (const image of book.images) zip.file(image.name, image.blob)
      const name = `${stem(book.name)}-afbeeldingen.zip`
      downloadBlob(await zip.generateAsync({ type: 'blob' }), name)
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch {
      setNotice({ kind: 'error', text: 'Kon de zip niet maken.' })
    } finally {
      setBusy(false)
    }
  }

  if (!book) {
    return (
      <div class="stack">
        <DropZone
          hint="Zet hier een Excel-werkmap neer (.xlsx of .xlsm). De grafieken erin worden losse afbeeldingen."
          label="Kies een Excel-bestand"
          accept={accept}
          onFiles={openList}
        />
        <Status notice={notice} />
      </div>
    )
  }

  const drawable = book.charts.filter((chart) => chart.problem === undefined)

  return (
    <div class="stack">
      <div class="sidebar-layout">
        <div class="sidebar-main">
          <section class="panel">
            <p>
              <strong>{book.name}</strong> · {phrase(book.charts.length, 'grafiek', 'grafieken')} ·{' '}
              {phrase(book.sheets, 'werkblad', 'werkbladen')}
              {book.images.length > 0 ? ` · ${phrase(book.images.length, 'afbeelding', 'afbeeldingen')}` : ''}
            </p>
            <p class="meta">
              De app leest de getallen en de vorm uit het bestand en tekent de grafiek opnieuw. Daardoor ziet de
              afbeelding er iets strakker uit dan in Excel, maar de cijfers zijn precies die uit je werkmap.
            </p>
          </section>

          {book.charts.length === 0 ? (
            <section class="panel">
              <h2>Geen grafieken gevonden</h2>
              <p>
                In dit bestand staat geen grafiek die de app kan tekenen. Dat kan komen doordat de grafiek als
                afbeelding in het werkblad is geplakt: die staat dan hieronder bij de afbeeldingen. Een draaitabel,
                een sparkline of een grafiek uit een invoegtoepassing wordt niet als grafiek bewaard.
              </p>
              <p class="meta">
                Je kunt het bestand in Excel openen, de grafiek aanklikken en kiezen voor Grafiek ontwerpen,
                Grafiek verplaatsen, Nieuw werkblad. Daarna vindt de app hem wel.
              </p>
            </section>
          ) : (
            <ul class="chart-list">
              {book.charts.map((chart) => (
                <li key={chart.id} class="chart-card">
                  {chart.problem ? (
                    <div class="chart-missing">
                      <strong>{chart.title}</strong>
                      <p>{chart.problem}</p>
                    </div>
                  ) : (
                    <div class="chart-frame">
                      <img src={svgUrl(svgOf(chart))} alt={`Grafiek: ${chart.title}`} />
                    </div>
                  )}
                  <div class="chart-foot">
                    <div>
                      <strong>{chart.title}</strong>
                      <p class="meta">{describe(chart)}</p>
                      {chart.note ? <p class="meta">{chart.note}</p> : null}
                    </div>
                    {chart.problem ? null : (
                      <p class="chart-actions">
                        <button type="button" disabled={busy} onClick={() => void copyChart(chart)}>
                          Kopieer
                        </button>
                        <button type="button" class="secondary" disabled={busy} onClick={() => void saveChart(chart, 'png')}>
                          PNG
                        </button>
                        <button type="button" class="secondary" disabled={busy} onClick={() => void saveChart(chart, 'svg')}>
                          SVG
                        </button>
                        <button type="button" class="secondary" disabled={busy} onClick={() => void editChart(chart)}>
                          Bewerken
                        </button>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {book.images.length > 0 ? (
            <section class="panel">
              <h2>Afbeeldingen in het bestand</h2>
              <p class="meta">
                Dit zijn plaatjes die in een werkblad zijn geplakt, bijvoorbeeld een grafiek die iemand als foto
                invoegde. Ze worden niet opnieuw getekend.
              </p>
              <ul class="thumbs">
                {book.images.map((image) => (
                  <li key={image.name}>
                    <figure>
                      <img src={image.url} alt={image.name} />
                      <figcaption>
                        <span>{image.name}</span>
                        <button type="button" class="secondary" onClick={() => downloadBlob(image.blob, image.name)}>
                          Opslaan
                        </button>
                      </figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
              {book.images.length > 1 ? (
                <p class="actions">
                  <button type="button" class="secondary" disabled={busy} onClick={() => void saveImages()}>
                    Alles als zip
                  </button>
                </p>
              ) : null}
              {book.skippedImages > 0 ? (
                <p class="meta">
                  {phrase(book.skippedImages, 'bestand', 'bestanden')} met een indeling die deze browser niet toont
                  (zoals emf of wmf) is overgeslagen.
                </p>
              ) : null}
            </section>
          ) : null}
        </div>

        <Sidebar title="Afbeeldingen maken" description="Kies de verhouding en de scherpte, en sla op wat je nodig hebt.">
          <SidebarSection title="Bestand">
            <p class="meta">
              {phrase(drawable.length, 'grafiek', 'grafieken')} om te tekenen
              {book.images.length > 0 ? `, ${phrase(book.images.length, 'afbeelding', 'afbeeldingen')} in het bestand` : ''}.
            </p>
            <p class="actions">
              <FileButton accept={accept} secondary onFiles={openList}>
                Ander bestand
              </FileButton>
            </p>
          </SidebarSection>
          <SidebarSection title="Verhouding">
            <div class="choices">
              {formats.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  class={format === item.id ? undefined : 'secondary'}
                  aria-pressed={format === item.id}
                  disabled={busy}
                  onClick={() => setFormat(item.id)}
                >
                  {item.label} <span class="choice-hint">{item.hint}</span>
                </button>
              ))}
            </div>
          </SidebarSection>
          <SidebarSection title="Scherpte">
            <div class="choices choices-row">
              {scales.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  class={scale === item.value ? undefined : 'secondary'}
                  aria-pressed={scale === item.value}
                  disabled={busy}
                  onClick={() => setScale(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <p class="meta">
              {currentFormat.width * scale} × {currentFormat.height * scale} pixels. Voor een verslag is 2× genoeg;
              voor drukwerk kies je 3×.
            </p>
          </SidebarSection>
          <SidebarSection title="Opslaan">
            <p class="actions">
              <button type="button" disabled={busy || drawable.length === 0} onClick={() => void saveAll('png')}>
                {drawable.length > 1 ? 'Alles als PNG-zip' : 'Sla PNG op'}
              </button>
            </p>
            <p class="actions">
              <button
                type="button"
                class="secondary"
                disabled={busy || drawable.length === 0}
                onClick={() => void saveAll('svg')}
              >
                {drawable.length > 1 ? 'Alles als SVG-zip' : 'Sla SVG op'}
              </button>
            </p>
            <p class="meta">
              SVG is scherp op elk formaat en blijft klein. PNG kun je overal plakken en meteen bekijken.
            </p>
          </SidebarSection>
        </Sidebar>
      </div>
      <Status notice={notice} />
    </div>
  )
}

function svgUrl(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function describe(chart: Chart) {
  const kinds: Record<Chart['kind'], string> = {
    bar: chart.horizontal ? 'Staafgrafiek' : 'Kolomgrafiek',
    line: 'Lijngrafiek',
    area: 'Vlakgrafiek',
    pie: chart.donut ? 'Ringgrafiek' : 'Taartgrafiek',
    scatter: chart.connected ? 'Spreidingsgrafiek met lijnen' : 'Spreidingsgrafiek',
  }
  const parts = [kinds[chart.kind]]
  if (chart.stacking === 'stacked') parts.push('gestapeld')
  if (chart.stacking === 'percent') parts.push('gestapeld in procenten')
  parts.push(phrase(chart.series.length, 'reeks', 'reeksen'))
  return parts.join(' · ')
}

function stem(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '-') || 'grafieken'
}

function slug(value: string) {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'grafiek'
  )
}

function uniqueName(base: string, kind: string, used: Set<string>) {
  let name = `${base}.${kind}`
  let counter = 2
  while (used.has(name.toLowerCase())) {
    name = `${base}-${counter}.${kind}`
    counter += 1
  }
  used.add(name.toLowerCase())
  return name
}

function phrase(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}
