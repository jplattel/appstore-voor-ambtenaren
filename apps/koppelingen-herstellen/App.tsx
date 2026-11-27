import { downloadBlob, DropZone, Status, type Notice } from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import JSZip from 'jszip'
import { Fragment } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './wizard.css'
import {
  kindLabel,
  kindOf,
  maxFiles,
  readDocument,
  rewrite,
  textHits,
  type Change,
  type LoadedFile,
} from './links'
import {
  applyRule,
  applyRules,
  describeRule,
  ruleLabels,
  ruleProblem,
  usesDomainFilter,
  usesKeepRest,
  type PathTransform,
  type Rule,
  type RuleType,
} from './rules'
import { sampleDocx } from './sample'

const accept =
  '.docx,.docm,.pptx,.pptm,.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

type Draft = Omit<Rule, 'id'>

type Match = {
  id: string
  kind: 'hyperlink' | 'text' | 'plain'
  part: string
  /** De tekst zoals hij nu in het bestand staat, voor het scherm. */
  url: string
  /** Exacte tekst in het bestand, voor het herschrijven. */
  raw: string
  nextUrl: string
  location: string
  fileIndex: number
  /** Alleen bij gewone tekst: de alinea, de plek en de tekst eromheen. */
  paragraph?: number
  offset?: number
  before?: string
  after?: string
}

const emptyDraft: Draft = {
  type: 'text',
  pattern: '',
  replace: '',
  keepRest: true,
  domainFilter: '',
  stripPathPrefix: '',
  addPathPrefix: '',
  pathTransforms: [],
  ignoreCase: false,
}

const scenarios: { type: RuleType; title: string; description: string }[] = [
  {
    type: 'text',
    title: 'Tekst vervangen',
    description: 'Een woord, naam of zin die overal in het document anders moet.',
  },
  {
    type: 'domain-path',
    title: 'Website verhuisd',
    description: 'Het webadres verandert, en misschien ook de opbouw van de link.',
  },
  {
    type: 'path-prefix',
    title: 'Mappenstructuur gewijzigd',
    description: 'De site blijft hetzelfde, maar het pad begint anders.',
  },
  {
    type: 'path-contains',
    title: 'Deel van de link gewijzigd',
    description: 'Een woord of stuk tekst in het pad is hernoemd.',
  },
  {
    type: 'domain',
    title: 'Alleen het domein vervangen',
    description: 'Alleen het webadres verandert. De rest van de link blijft gelijk.',
  },
]

const fieldText: Record<RuleType, { pattern: string; replace: string; patternHint: string; replaceHint: string }> = {
  text: {
    pattern: 'Oude tekst',
    replace: 'Nieuwe tekst',
    patternHint: 'Zoals het nu in het document staat',
    replaceHint: 'Laat leeg om het weg te halen',
  },
  'domain-path': {
    pattern: 'Oud webadres',
    replace: 'Nieuw webadres',
    patternHint: 'Zoals het nu in de linkjes staat',
    replaceHint: 'Waar de link naartoe moet wijzen',
  },
  domain: {
    pattern: 'Oud domein',
    replace: 'Nieuw domein',
    patternHint: 'Bijvoorbeeld wiki.oude-intranet.nl',
    replaceHint: 'Bijvoorbeeld wiki.nieuwe-intranet.nl',
  },
  'path-prefix': {
    pattern: 'Oud pad',
    replace: 'Nieuw pad',
    patternHint: 'Bijvoorbeeld /documenten',
    replaceHint: 'Bijvoorbeeld /kennisbank',
  },
  'path-contains': {
    pattern: 'Oud stuk in het pad',
    replace: 'Nieuw stuk',
    patternHint: 'Bijvoorbeeld /oude-map/',
    replaceHint: 'Bijvoorbeeld /nieuwe-map/',
  },
  contains: {
    pattern: 'Stuk tekst in de link',
    replace: 'Vervangen door',
    patternHint: 'Overal waar dit staat, komt het nieuwe stuk',
    replaceHint: 'Laat leeg om het stuk weg te halen',
  },
  starts: {
    pattern: 'De link begint met',
    replace: 'Vervangen door',
    patternHint: 'Bijvoorbeeld https://oud.nl/',
    replaceHint: 'Bijvoorbeeld https://nieuw.nl/',
  },
  ends: {
    pattern: 'De link eindigt op',
    replace: 'Vervangen door',
    patternHint: 'Bijvoorbeeld .html',
    replaceHint: 'Laat leeg om het weg te halen',
  },
  regex: {
    pattern: 'Patroon',
    replace: 'Vervangen door',
    patternHint: 'Bijvoorbeeld /20(\\d{2})/',
    replaceHint: 'Bijvoorbeeld /jaar-$1/',
  },
}

const transformOptions: { id: PathTransform; label: string; hint: string }[] = [
  {
    id: 'first-slash-to-dash',
    label: 'Alleen de eerste schuine streep wordt een streepje',
    hint: '/aanpak/werkwijze/setup → /aanpak-werkwijze/setup',
  },
  {
    id: 'slash-to-dash',
    label: 'Alle schuine strepen worden streepjes',
    hint: '/aanpak/werkwijze/setup → /aanpak-werkwijze-setup',
  },
  {
    id: 'dash-to-slash',
    label: 'Streepjes worden schuine strepen',
    hint: '/aanpak-werkwijze → /aanpak/werkwijze',
  },
  { id: 'strip-html', label: '.html aan het eind eraf', hint: '/pagina.html → /pagina' },
  { id: 'lower', label: 'Kleine letters in het pad', hint: '/Handleiding → /handleiding' },
]

export function App() {
  const [files, setFiles] = useState<LoadedFile[]>([])
  const [rules, setRules] = useState<Rule[]>([])
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [openFile, setOpenFile] = useState<string | null>(null)
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const nextRuleId = useRef(1)

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        void sampleDocx()
          .then((file) => take(asFileList(file)))
          .catch(() => setNotice({ kind: 'error', text: 'Kon het voorbeeld niet maken.' }))
        return true
      }),
    [],
  )

  const draftRule = useMemo<Rule>(() => ({ id: 0, ...draft }), [draft])
  const problem = ruleProblem(draftRule)
  const step = files.length === 0 ? 1 : rules.length === 0 ? 2 : 3

  const matches = useMemo(() => findMatches(files, rules), [files, rules])
  const approved = matches.filter((match) => !off.has(match.id))
  const approvedFiles = new Set(approved.map((match) => match.fileIndex)).size
  const linkCount = files.reduce((sum, file) => sum + file.links.length, 0)
  const preview = useMemo(() => previewOf(files, draftRule), [files, draftRule])

  async function take(list: FileList | null) {
    const picked = Array.from(list ?? [])
    if (picked.length === 0) return
    const usable = picked.filter((file) => kindOf(file))
    const rejected = picked.length - usable.length
    if (usable.length === 0) {
      setNotice({
        kind: 'error',
        text: 'Dat zijn geen .docx-, .pptx- of .xlsx-bestanden. Oude .doc-, .ppt- en .xls-bestanden kunnen niet.',
      })
      return
    }
    const room = maxFiles - files.length
    if (room <= 0) {
      setNotice({ kind: 'warning', text: `Je kunt maximaal ${maxFiles} bestanden tegelijk doen.` })
      return
    }
    const chosen = usable.slice(0, room)
    setBusy(true)
    const parsed: LoadedFile[] = []
    const failed: string[] = []
    for (const file of chosen) {
      try {
        parsed.push(await readDocument(file))
      } catch (cause) {
        failed.push(cause instanceof Error ? cause.message : file.name)
      }
    }
    setBusy(false)
    setFiles((current) => {
      const known = new Set(current.map((item) => `${item.file.name}::${item.file.size}`))
      const fresh = parsed.filter((item) => !known.has(`${item.file.name}::${item.file.size}`))
      return [...current, ...fresh]
    })
    const count = parsed.reduce((sum, file) => sum + file.links.length, 0)
    if (failed.length > 0) {
      setNotice({ kind: 'error', text: failed.join(' ') })
    } else {
      const found =
        count === 0
          ? 'Geen koppelingen gevonden; de app doorzoekt wel alle gewone tekst.'
          : `${count} ${count === 1 ? 'koppeling' : 'koppelingen'} gevonden in ${parsed.length} ${
              parsed.length === 1 ? 'bestand' : 'bestanden'
            }. Alle tekst is doorzocht.`
      setNotice({
        kind: count === 0 ? 'warning' : 'info',
        text: `${found}${rejected > 0 ? ' Bestanden met een ander formaat zijn overgeslagen.' : ''}`,
      })
    }
  }

  function addRule() {
    if (problem) return
    setRules((current) => [...current, { ...draft, id: nextRuleId.current++ }])
    setDraft({ ...draft, pattern: '', replace: '' })
  }

  function removeRule(id: number) {
    setRules((current) => current.filter((rule) => rule.id !== id))
  }

  function clearFiles() {
    setFiles([])
    setOpenFile(null)
    setOff(new Set())
    setNotice(null)
  }

  function removeFile(index: number) {
    setFiles((current) => current.filter((_, position) => position !== index))
    setOpenFile(null)
    setOff(new Set())
  }

  async function save() {
    if (approved.length === 0) return
    setBusy(true)
    try {
      const outputs: { name: string; blob: Blob }[] = []
      let missed = 0
      for (const [index, file] of files.entries()) {
        const list = approved.filter((match) => match.fileIndex === index)
        if (list.length === 0) continue
        const changes = dedupeChanges(list)
        const result = await rewrite(file.file, changes)
        missed += result.missed
        outputs.push({ name: outputName(file.file.name), blob: result.blob })
      }
      if (outputs.length === 0) {
        setNotice({ kind: 'warning', text: 'Er is niets aangevinkt om aan te passen.' })
        return
      }
      if (outputs.length === 1) {
        downloadBlob(outputs[0].blob, outputs[0].name)
      } else {
        const zip = new JSZip()
        for (const output of outputs) zip.file(output.name, output.blob)
        downloadBlob(await zip.generateAsync({ type: 'blob' }), 'bijgewerkt.zip')
      }
      const done = outputs.length === 1 ? outputs[0].name : `bijgewerkt.zip met ${outputs.length} bestanden`
      if (missed > 0) {
        setNotice({
          kind: 'warning',
          text: `${done} opgeslagen. ${missed} ${
            missed === 1 ? 'wijziging is' : 'wijzigingen zijn'
          } niet doorgevoerd; daar staat nog wat er stond.`,
        })
      } else {
        setNotice({ kind: 'success', text: `${done} opgeslagen. De originelen staan er nog.` })
      }
    } catch {
      setNotice({ kind: 'error', text: 'Kon de bestanden niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="stack">
      <nav class="steps" aria-label="Stappen">
        {[
          { id: 1, label: 'Bestanden' },
          { id: 2, label: 'Wat moet anders?' },
          { id: 3, label: 'Controleren' },
        ].map((item, index) => (
          <Fragment key={item.id}>
            {index > 0 ? <span class="step-line" aria-hidden="true" /> : null}
            <button
              type="button"
              class={`step${step === item.id ? ' current' : ''}${step > item.id ? ' done' : ''}`}
              aria-current={step === item.id ? 'step' : undefined}
              onClick={() => document.getElementById(`stap-${item.id}`)?.scrollIntoView({ block: 'start' })}
            >
              <span class="step-dot" aria-hidden="true">
                {item.id}
              </span>
              {item.label}
            </button>
          </Fragment>
        ))}
      </nav>

      <section class="panel step-panel" id="stap-1">
        <div class="step-head">
          <span class="step-dot" aria-hidden="true">
            1
          </span>
          <div>
            <h2>Kies je bestanden</h2>
            <p class="meta">
              Word, PowerPoint of Excel. Klik op een bestand om te zien wat erin staat. De app leest alle tekst, niet
              alleen de linkjes.
            </p>
          </div>
        </div>
        <DropZone
          hint="Zet je bestanden hier neer, of kies ze zelf. Je krijgt een kopie met de nieuwe tekst; de originelen blijven staan."
          label={busy ? 'Bezig…' : 'Kies bestanden'}
          accept={accept}
          multiple
          extra={
            files.length > 0 ? (
              <button type="button" class="secondary" disabled={busy} onClick={clearFiles}>
                Leegmaken
              </button>
            ) : undefined
          }
          onFiles={(list) => void take(list)}
        />
        <p class="meta">
          Alleen de nieuwere bestanden: .docx, .pptx en .xlsx. Oude .doc-, .ppt- en .xls-bestanden kunnen niet. Maximaal{' '}
          {maxFiles} bestanden per keer.
        </p>
        {files.length > 0 ? (
          <ul class="file-list">
            {files.map((item, index) => {
              const key = `${item.file.name}::${item.file.size}`
              const open = openFile === key
              return (
                <li key={key}>
                  <div class="file-row">
                    <div>
                      <strong>{item.file.name}</strong>
                      <p class="meta">
                        {kindLabel(item.kind)} ·{' '}
                        {item.links.length === 0
                          ? 'geen koppelingen'
                          : `${item.links.length} ${item.links.length === 1 ? 'koppeling' : 'koppelingen'}`}
                      </p>
                    </div>
                    <p class="file-actions">
                      {item.links.length > 0 ? (
                        <button
                          type="button"
                          class="secondary"
                          aria-expanded={open}
                          onClick={() => setOpenFile(open ? null : key)}
                        >
                          {open ? 'Verberg' : 'Bekijk'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        class="link-button"
                        aria-label={`${item.file.name} weghalen`}
                        onClick={() => removeFile(index)}
                      >
                        Weghalen
                      </button>
                    </p>
                  </div>
                  {open ? (
                    <ul class="link-list">
                      {item.links.slice(0, 100).map((link) => (
                        <li key={link.id}>
                          <span class="where">{link.location}</span>
                          <code>{link.url}</code>
                          {link.kind === 'text' ? <span class="kind">als tekst</span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {open && item.links.length > 100 ? (
                    <p class="meta">Alleen de eerste 100 staan hier. De app bekijkt ze allemaal.</p>
                  ) : null}
                </li>
              )
            })}
          </ul>
        ) : null}
      </section>

      <section class="panel step-panel" id="stap-2">
        <div class="step-head">
          <span class="step-dot" aria-hidden="true">
            2
          </span>
          <div>
            <h2>Wat moet anders?</h2>
            <p class="meta">
              Kies wat het beste past, en vul in wat er nu staat en wat ervoor in de plaats komt.
            </p>
          </div>
        </div>

        <div class="scenario-grid" role="group" aria-label="Situatie">
          {scenarios.map((scenario) => {
            const active = draft.type === scenario.type
            return (
              <button
                key={scenario.type}
                type="button"
                class={`scenario${active ? ' active' : ''}`}
                aria-pressed={active}
                onClick={() => setDraft({ ...draft, type: scenario.type })}
              >
                <strong>{scenario.title}</strong>
                <span>{scenario.description}</span>
              </button>
            )
          })}
        </div>

        <div class="pair">
          <label class="field">
            {fieldText[draft.type].pattern}
            <input
              value={draft.pattern}
              spellcheck={false}
              autoCapitalize="off"
              placeholder={fieldText[draft.type].patternHint}
              onInput={(event) => setDraft({ ...draft, pattern: event.currentTarget.value })}
            />
            <span class="meta">{fieldText[draft.type].patternHint}</span>
          </label>
          <span class="arrow" aria-hidden="true">
            →
          </span>
          <label class="field">
            {fieldText[draft.type].replace}
            <input
              value={draft.replace}
              spellcheck={false}
              autoCapitalize="off"
              placeholder={fieldText[draft.type].replaceHint}
              onInput={(event) => setDraft({ ...draft, replace: event.currentTarget.value })}
            />
            <span class="meta">{fieldText[draft.type].replaceHint}</span>
          </label>
        </div>

        <details class="more">
          <summary>Meer opties</summary>
          <label class="field">
            Andere manier van zoeken
            <select
              value={draft.type}
              onChange={(event) => setDraft({ ...draft, type: event.currentTarget.value as RuleType })}
            >
              {(Object.keys(ruleLabels) as RuleType[]).map((type) => (
                <option key={type} value={type}>
                  {ruleLabels[type]}
                </option>
              ))}
            </select>
          </label>
          {draft.type === 'text' ? (
            <>
              <label class="check">
                <input
                  type="checkbox"
                  checked={draft.ignoreCase}
                  onChange={(event) => setDraft({ ...draft, ignoreCase: event.currentTarget.checked })}
                />
                Hoofdletters negeren
              </label>
              <p class="meta">
                De app zoekt in alle tekst: hoofdtekst, kop- en voetteksten, notities en celtekst. Ook een woord dat
                over twee stukjes opmaak verdeeld is, wordt gevonden.
              </p>
            </>
          ) : null}
          {usesKeepRest(draftRule) ? (
            <label class="check">
              <input
                type="checkbox"
                checked={draft.keepRest}
                onChange={(event) => setDraft({ ...draft, keepRest: event.currentTarget.checked })}
              />
              De rest van de link behouden
            </label>
          ) : null}
          {usesDomainFilter(draftRule) ? (
            <label class="field">
              Alleen linkjes van dit domein
              <input
                value={draft.domainFilter}
                spellcheck={false}
                autoCapitalize="off"
                placeholder="Laat leeg voor alle linkjes"
                onInput={(event) => setDraft({ ...draft, domainFilter: event.currentTarget.value })}
              />
            </label>
          ) : null}
          {draft.type === 'domain-path' ? (
            <>
              <div class="pair">
                <label class="field">
                  Oud pad weghalen
                  <input
                    value={draft.stripPathPrefix}
                    spellcheck={false}
                    autoCapitalize="off"
                    placeholder="Bijvoorbeeld /documenten"
                    onInput={(event) => setDraft({ ...draft, stripPathPrefix: event.currentTarget.value })}
                  />
                </label>
                <span class="arrow" aria-hidden="true">
                  →
                </span>
                <label class="field">
                  Nieuw pad toevoegen
                  <input
                    value={draft.addPathPrefix}
                    spellcheck={false}
                    autoCapitalize="off"
                    placeholder="Bijvoorbeeld /kennisbank"
                    onInput={(event) => setDraft({ ...draft, addPathPrefix: event.currentTarget.value })}
                  />
                </label>
              </div>
              <p class="meta">Verandert ook de opbouw van het oude pad?</p>
              <div class="checks">
                {transformOptions.map((option) => (
                  <label class="check" key={option.id}>
                    <input
                      type="checkbox"
                      checked={draft.pathTransforms.includes(option.id)}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          pathTransforms: event.currentTarget.checked
                            ? [...draft.pathTransforms, option.id]
                            : draft.pathTransforms.filter((item) => item !== option.id),
                        })
                      }
                    />
                    <span>
                      {option.label} <span class="meta">{option.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </>
          ) : null}
        </details>

        <div class="preview">
          <p class="meta">{preview.changed ? 'Zoals het eruit komt te zien' : 'Voorbeeld'}</p>
          <p class="url-line">
            <span class="url-label">Was</span>{' '}
            {draft.type === 'text' ? (
              <span class="snippet">{preview.before}</span>
            ) : (
              <code>{preview.before}</code>
            )}
          </p>
          <p class="url-line">
            <span class="url-label">Wordt</span>{' '}
            {preview.after === null ? (
              <span class="meta">Vul in wat er nu staat en wat ervoor in de plaats komt.</span>
            ) : draft.type === 'text' ? (
              <span class="snippet">{preview.after}</span>
            ) : (
              <code>{preview.after}</code>
            )}
          </p>
        </div>

        {problem ? <p class="meta">{problem}</p> : null}
        <p class="actions">
          <button type="button" disabled={problem !== null} onClick={addRule}>
            Regel toevoegen
          </button>
        </p>

        {rules.length > 0 ? (
          <ul class="rule-list">
            {rules.map((rule) => (
              <li key={rule.id}>
                <span class="rule-name">{ruleLabels[rule.type]}</span>
                <code>{describeRule(rule)}</code>
                <button
                  type="button"
                  class="link-button"
                  aria-label={`Regel ${ruleLabels[rule.type]} weghalen`}
                  onClick={() => removeRule(rule.id)}
                >
                  Weghalen
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p class="meta">Nog geen regel. Voeg er een toe; daarna verschijnen de voorstellen bij stap 3.</p>
        )}
      </section>

      <section class="panel step-panel" id="stap-3">
        <div class="step-head">
          <span class="step-dot" aria-hidden="true">
            3
          </span>
          <div>
            <h2>Controleer en keur goed</h2>
            <p class="meta">Vink aan welke wijzigingen je wilt doorvoeren. De rest blijft staan.</p>
          </div>
        </div>

        {files.length === 0 || rules.length === 0 ? (
          <p class="meta">
            Voeg eerst bestanden en minstens één regel toe. Daarna staan hier de plekken die veranderen. Je hebt nu{' '}
            {files.length} {files.length === 1 ? 'bestand' : 'bestanden'} en {rules.length}{' '}
            {rules.length === 1 ? 'regel' : 'regels'}.
          </p>
        ) : matches.length === 0 ? (
          <p class="status warning">
            Geen van de regels vindt iets om aan te passen
            {linkCount === 0 ? ' in deze bestanden' : ` in de ${linkCount} gevonden koppelingen`}. Kijk of de oude
            tekst precies zo in het document staat, met dezelfde spaties en leestekens.
          </p>
        ) : (
          <>
            <p class="meta">
              {approved.length} van {matches.length}{' '}
              {matches.length === 1 ? 'wijziging geselecteerd' : 'wijzigingen geselecteerd'}.
            </p>
            <p class="actions">
              <button type="button" class="secondary" onClick={() => setOff(new Set())}>
                Alles aanvinken
              </button>
              <button
                type="button"
                class="secondary"
                onClick={() => setOff(new Set(matches.map((match) => match.id)))}
              >
                Alles uitvinken
              </button>
            </p>
            {files.map((file, index) => {
              const list = matches.filter((match) => match.fileIndex === index)
              if (list.length === 0) return null
              return (
                <div class="match-group" key={`${file.file.name}-${index}`}>
                  <h3>{file.file.name}</h3>
                  <ul class="match-list">
                    {list.slice(0, 100).map((match) => {
                      const checked = !off.has(match.id)
                      return (
                        <li key={match.id}>
                          <label class="check">
                            <input
                              type="checkbox"
                              checked={checked}
                              aria-label={`${match.location}: ${match.raw}`}
                              onChange={() => setOff(toggle(off, match.id, checked))}
                            />
                            <span class="where">{match.location}</span>
                          </label>
                          <p class="url-line">
                            {match.kind === 'plain' ? (
                              <code>
                                {match.before}
                                <mark class="hit">{match.url}</mark>
                                {match.after}
                              </code>
                            ) : (
                              <code>{match.url}</code>
                            )}
                          </p>
                          <p class="url-line">
                            <span class="arrow-small" aria-hidden="true">
                              →
                            </span>
                            {match.kind === 'plain' ? (
                              <code>
                                {match.before}
                                {match.nextUrl ? (
                                  <mark class="hit next">{match.nextUrl}</mark>
                                ) : (
                                  <span class="removed">(weggehaald)</span>
                                )}
                                {match.after}
                              </code>
                            ) : (
                              <code>{match.nextUrl}</code>
                            )}
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                  {list.length > 100 ? (
                    <p class="meta">Alleen de eerste 100 staan hier. Opslaan pakt alles wat je aanving.</p>
                  ) : null}
                </div>
              )
            })}
            <p class="actions">
              <button type="button" disabled={busy || approved.length === 0} onClick={() => void save()}>
                {busy
                  ? 'Bezig…'
                  : approvedFiles === 1
                    ? 'Download het bijgewerkte bestand'
                    : `Download ${approvedFiles} bijgewerkte bestanden`}
              </button>
            </p>
          </>
        )}
      </section>

      <Status notice={notice} />
    </div>
  )
}

function findMatches(files: LoadedFile[], rules: Rule[]): Match[] {
  if (rules.length === 0) return []
  const textRules = rules.filter((rule) => rule.type === 'text' && !ruleProblem(rule))
  const matches: Match[] = []

  files.forEach((file, fileIndex) => {
    // Eerst de gewone tekst. Die beschrijft wat een lezer ziet, dus die gaat
    // voor als een tekstregel en een linkregel dezelfde plek raken.
    const taken: { part: string; paragraph: number; start: number; end: number }[] = []
    const seen = new Set<string>()
    for (const rule of textRules) {
      for (const hit of textHits(file, rule.pattern, rule.ignoreCase)) {
        if (seen.has(hit.id)) continue
        seen.add(hit.id)
        taken.push({
          part: hit.part,
          paragraph: hit.paragraph,
          start: hit.offset,
          end: hit.offset + hit.raw.length,
        })
        matches.push({
          id: `${fileIndex}::plain::${hit.id}`,
          kind: 'plain',
          fileIndex,
          part: hit.part,
          paragraph: hit.paragraph,
          offset: hit.offset,
          raw: hit.raw,
          url: hit.raw,
          nextUrl: rule.replace,
          location: `${hit.location}, ${hit.unit} ${hit.paragraph + 1}`,
          before: hit.before,
          after: hit.after,
        })
      }
    }

    for (const link of file.links) {
      if (link.kind === 'text' && link.paragraph !== undefined && link.offset !== undefined) {
        const start = link.offset
        const end = start + link.raw.length
        const overlap = taken.some(
          (span) =>
            span.part === link.part && span.paragraph === link.paragraph && span.start < end && start < span.end,
        )
        if (overlap) continue
      }
      const nextUrl = applyRules(link.url, rules)
      if (nextUrl === link.url) continue
      matches.push({
        id: `${fileIndex}::${link.id}`,
        kind: link.kind,
        fileIndex,
        part: link.part,
        raw: link.raw,
        url: link.url,
        nextUrl,
        location: link.location,
      })
    }
  })
  return matches
}

function previewOf(files: LoadedFile[], rule: Rule) {
  if (rule.type === 'text') {
    const hit = files.flatMap((file) => textHits(file, rule.pattern, rule.ignoreCase))[0]
    if (!hit) return { before: 'De oude tekst staat hier nog niet in de bestanden.', after: null, changed: false }
    return {
      before: `${hit.before}${hit.raw}${hit.after}`,
      after: `${hit.before}${rule.replace}${hit.after}`,
      changed: true,
    }
  }
  const all = files.flatMap((file) => file.links)
  const before = all[0]?.url ?? 'https://wiki.oude-intranet.nl/aanpak/werkwijze'
  const after = applyRule(before, rule)
  if (after !== null && after !== before) return { before, after, changed: true }
  const other = all.map((link) => link.url).find((url) => {
    const next = applyRule(url, rule)
    return next !== null && next !== url
  })
  if (other) return { before: other, after: applyRule(other, rule), changed: true }
  return { before, after: null, changed: false }
}

function dedupeChanges(list: Match[]): Change[] {
  const seen = new Set<string>()
  return list
    .map((match): Change => {
      if (match.kind === 'hyperlink') {
        return { kind: 'hyperlink', part: match.part, raw: match.raw, nextUrl: match.nextUrl }
      }
      return {
        kind: match.kind,
        part: match.part,
        paragraph: match.paragraph ?? 0,
        offset: match.offset ?? 0,
        raw: match.raw,
        nextUrl: match.nextUrl,
      }
    })
    .filter((change) => {
      const key =
        change.kind === 'hyperlink'
          ? `${change.kind}::${change.part}::${change.raw}::${change.nextUrl}`
          : `${change.kind}::${change.part}::${change.paragraph}::${change.offset}::${change.raw}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

function toggle(current: ReadonlySet<string>, id: string, checked: boolean) {
  const next = new Set(current)
  if (checked) next.add(id)
  else next.delete(id)
  return next
}

function outputName(name: string) {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return `${name}-bijgewerkt`
  return `${name.slice(0, dot)}-bijgewerkt${name.slice(dot)}`
}
