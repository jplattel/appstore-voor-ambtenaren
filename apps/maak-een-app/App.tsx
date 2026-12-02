import { downloadBlob, Status, type Notice } from '@shared/_components'
import { useMemo, useState } from 'preact/hooks'
import './maak-een-app.css'

/* De gids is één lange uitleg in vijf stappen. De stappen staan in deze lijst,
   zodat de inhoud en de knoppen bovenaan bij elkaar blijven. */
const steps = [
  { id: 'idee', label: 'Kies je taak' },
  { id: 'opdracht', label: 'Schrijf de opdracht' },
  { id: 'prompt', label: 'Maak de prompt' },
  { id: 'afmaken', label: 'Maak de app af' },
  { id: 'delen', label: 'Controleer en deel' },
] as const

type StepId = (typeof steps)[number]['id']

const checklist = [
  { id: 'taak', label: 'De app doet één taak, in één keer uit te leggen.' },
  { id: 'titel', label: 'Titel en omschrijving staan in app.json, in gewone taal.' },
  { id: 'tags', label: 'Er staan twee of drie herkenbare tags in app.json.' },
  { id: 'hulp', label: 'De hulp legt de app stap voor stap uit, met één echt voorbeeld.' },
  { id: 'voorbeeld', label: 'Er is voorbeelddata die niet van een echt persoon is.' },
  { id: 'leeg', label: 'De lege toestand zegt wat je moet doen, zonder foutmelding.' },
  { id: 'fout', label: 'Een mislukte actie geeft uitleg en een uitweg.' },
  { id: 'toetsenbord', label: 'Alles werkt met het toetsenbord, met een zichtbaar focuspunt.' },
  { id: 'donker', label: 'De app ziet er ook in het donkere thema goed uit.' },
  { id: 'offline', label: 'De app werkt zonder internet en verstuurt niets.' },
  { id: 'versie', label: 'De versie in app.json is opgehoogd.' },
  { id: 'build', label: 'npm run build eindigt zonder fouten.' },
  { id: 'store', label: 'De store toont de juiste titel en omschrijving.' },
  { id: 'pr', label: 'De branch staat in een pull request naar main, met een korte uitleg.' },
]

const storageKey = 'maak-een-app-checklist-v1'

function readChecks(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const checks: Record<string, boolean> = {}
    for (const item of checklist) {
      if ((parsed as Record<string, unknown>)[item.id] === true) checks[item.id] = true
    }
    return checks
  } catch {
    return {}
  }
}

function writeChecks(checks: Record<string, boolean>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(checks))
  } catch {
    /* Volle of geblokkeerde opslag mag de gids niet laten stoppen. */
  }
}

/* De slug komt uit de titel: kleine letters, geen accenten, alleen letters,
   cijfers en streepjes. Zo heet het bestand meteen goed. */
function slugify(value: string) {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'mijn-app'
  )
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    /* Op file:// weigert de browser soms de clipboard-API. Een tijdelijk
       tekstvak met dezelfde tekst werkt dan nog wel. */
    const field = document.createElement('textarea')
    field.value = text
    field.setAttribute('readonly', 'true')
    field.style.position = 'fixed'
    field.style.top = '-1000px'
    document.body.appendChild(field)
    field.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(field)
    return copied
  }
}

export function App() {
  const [step, setStep] = useState<StepId>('idee')
  const [checks, setChecks] = useState<Record<string, boolean>>(readChecks)
  const [notice, setNotice] = useState<Notice | null>(null)

  const done = checklist.filter((item) => checks[item.id]).length
  const current = steps.findIndex((entry) => entry.id === step)

  /* Een nieuwe stap begint bovenaan, anders blijft de pagina op de hoogte van
     de vorige stap staan. */
  function go(id: StepId) {
    setStep(id)
    setNotice(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function toggle(id: string) {
    const next = { ...checks, [id]: !checks[id] }
    setChecks(next)
    writeChecks(next)
  }

  function resetChecks() {
    setChecks({})
    writeChecks({})
    setNotice({ kind: 'info', text: 'De vinkjes zijn gewist.' })
  }

  return (
    <div class="guide">
      <nav class="guide-steps" aria-label="Stappen">
        {steps.map((entry, index) => (
          <button
            key={entry.id}
            type="button"
            class="guide-step"
            aria-current={entry.id === step ? 'step' : undefined}
            onClick={() => go(entry.id)}
          >
            <span class="guide-step-number" aria-hidden="true">
              {index + 1}
            </span>
            {entry.label}
          </button>
        ))}
      </nav>

      <Status notice={notice} />

      {step === 'idee' ? <StepIdea /> : null}
      {step === 'opdracht' ? <StepBrief /> : null}
      {step === 'prompt' ? <StepPrompt /> : null}
      {step === 'afmaken' ? <StepFinish /> : null}
      {step === 'delen' ? (
        <StepShare checks={checks} done={done} onToggle={toggle} onReset={resetChecks} />
      ) : null}

      <div class="guide-next">
        {current > 0 ? (
          <button type="button" class="button secondary" onClick={() => go(steps[current - 1].id)}>
            Vorige
          </button>
        ) : (
          <span />
        )}
        {current < steps.length - 1 ? (
          <button type="button" class="button" onClick={() => go(steps[current + 1].id)}>
            Volgende: {steps[current + 1].label.toLowerCase()}
          </button>
        ) : null}
      </div>
    </div>
  )
}

function StepIdea() {
  return (
    <div class="stack">
      <section class="panel">
        <h2>Begin bij een taak die je vaker doet</h2>
        <p>
          Een app die één terugkerende taak goed doet, is meer waard dan een app die van alles een beetje kan. Je hoeft
          niet te kunnen programmeren: je moet wel precies kunnen zeggen wat er in gaat en wat er uit moet komen.
        </p>
        <p class="meta">Vuistregel: één invoer, één uitvoer, één scherm.</p>
      </section>

      <section class="panel">
        <h2>Vier vragen voordat je begint</h2>
        <ol>
          <li>
            <strong>Wat doe je nu met de hand?</strong> Tel de stappen die je elke week opnieuw zet.
          </li>
          <li>
            <strong>Wat gaat erin?</strong> Een geplakt stuk tekst, een Word-bestand, een PDF, een Excel-bestand, een
            foto?
          </li>
          <li>
            <strong>Wat moet eruit komen?</strong> Een lijst om te kopiëren, een PDF, een plaatje, een tabel of een
            bestand dat je weer ergens anders in stopt.
          </li>
          <li>
            <strong>Wat mag niet?</strong> Welke gegevens mogen het apparaat niet verlaten, en wat moet de app zeker
            niet zelf doen?
          </li>
        </ol>
      </section>

      <div class="guide-columns">
        <section class="panel">
          <h2 class="guide-good">Dit werkt</h2>
          <ul>
            <li>Uit een brief alle adressen halen, onder elkaar, om te plakken in een verzendlijst.</li>
            <li>Een tekst controleren op zinnen die te lang zijn.</li>
            <li>Een Excel-bestand omzetten naar één PDF per tabblad.</li>
            <li>Een lijst met inspraakreacties tellen per onderwerp.</li>
          </ul>
        </section>
        <section class="panel">
          <h2 class="guide-bad">Dit wordt te vaag</h2>
          <ul>
            <li>‘Een app met AI.’</li>
            <li>‘Een app die al mijn werk doet.’</li>
            <li>‘Een app die bestanden uploadt naar een server.’</li>
            <li>‘Een app zoals Excel, maar dan anders.’</li>
          </ul>
        </section>
      </div>

      <section class="panel">
        <h2>Schrijf je idee op in één zin</h2>
        <p>Vul deze zin in en je hebt de kern van je opdracht aan de LLM:</p>
        <pre class="guide-code">
          <code>{`Ik wil {wat erin gaat} omzetten naar {wat eruit komt}, zodat ik niet meer {wat je nu doet}.`}</code>
        </pre>
        <p>
          <strong>Voorbeeld.</strong> Ik wil een brief omzetten naar een lijst met adressen, zodat ik niet meer elk adres
          met de hand hoef over te typen.
        </p>
      </section>
    </div>
  )
}

function StepBrief() {
  return (
    <div class="stack">
      <section class="panel">
        <h2>Een LLM doet wat je opschrijft, niet wat je bedoelt</h2>
        <p>
          Hoe concreter je opdracht, hoe minder je hoeft te herstellen. Een goede opdracht heeft zeven onderdelen. Je
          hoeft ze niet allemaal even lang te maken, maar sla er geen over.
        </p>
      </section>

      <section class="panel">
        <h2>De zeven onderdelen</h2>
        <dl class="guide-list">
          <div>
            <dt>1. Context</dt>
            <dd>
              In welke map of welk project werkt de LLM? Noem de regels die gelden en vraag om ze eerst te lezen. Zeg
              bijvoorbeeld: <em>Lees AGENTS.md en .cursor/skills/create-app/SKILL.md voordat je begint.</em>
            </dd>
          </div>
          <div>
            <dt>2. Taak</dt>
            <dd>
              Eén zin met wat er gebouwd moet worden. <em>Bouw een app die adressen uit een brief haalt.</em>
            </dd>
          </div>
          <div>
            <dt>3. Voor wie</dt>
            <dd>
              Een collega die geen techniek wil zien, of jijzelf. Dat bepaalt hoeveel uitleg en welke woorden de app
              gebruikt.
            </dd>
          </div>
          <div>
            <dt>4. Invoer</dt>
            <dd>
              Noem de bestandstypen en de vorm. <em>Een .docx- of .txt-bestand, of tekst die je plakt.</em>
            </dd>
          </div>
          <div>
            <dt>5. Uitvoer</dt>
            <dd>
              Beschrijf het resultaat precies. <em>Een lijst met adressen onder elkaar, met een knop Kopieer.</em>
            </dd>
          </div>
          <div>
            <dt>6. Randvoorwaarden</dt>
            <dd>
              Wat mag niet, en wat moet juist wel? <em>Niets versturen, geen internet, geen eigen kleuren, wel het
              donkere thema.</em>
            </dd>
          </div>
          <div>
            <dt>7. Klaar wanneer</dt>
            <dd>
              Noem de controle die moet slagen. <em>npm run build is groen en de store toont de titel en de
              omschrijving.</em>
            </dd>
          </div>
        </dl>
      </section>

      <div class="guide-columns">
        <section class="panel">
          <h2 class="guide-good">Wel doen</h2>
          <ul>
            <li>Geef één echt voorbeeld van invoer en van de uitvoer die je verwacht.</li>
            <li>Zeg wat de app níet mag doen.</li>
            <li>Vraag om eerst een plan in drie of vier stappen te geven.</li>
            <li>Vraag na elke stap om de app te draaien en de build te doen.</li>
            <li>Plak een foutmelding letterlijk in de chat, met wat je verwachtte.</li>
          </ul>
        </section>
        <section class="panel">
          <h2 class="guide-bad">Niet doen</h2>
          <ul>
            <li>
              Echte persoonsgegevens, vertrouwelijke stukken of staatsgeheimen in een publieke LLM plakken. Gebruik een
              voorbeeld dat je zelf verzonnen hebt.
            </li>
            <li>‘Maak iets moois’ of ‘maak het beter’ zonder te zeggen wat beter betekent.</li>
            <li>Alles in één keer vragen en dan pas kijken.</li>
            <li>Een antwoord goedkeuren zonder te controleren of de app iets verstuurt.</li>
          </ul>
        </section>
      </div>

      <section class="panel">
        <h2>Als het antwoord niet klopt</h2>
        <p>Reageer met drie dingen, dan hoeft de LLM niet te raden:</p>
        <ol>
          <li>Wat je deed en wat je verwachtte.</li>
          <li>Wat er in plaats daarvan gebeurde, met de foutmelding erbij.</li>
          <li>Welke kleine wijziging je wilt. ‘Los het op’ is te weinig.</li>
        </ol>
        <p class="meta">
          Je blijft zelf verantwoordelijk voor het resultaat. Klopt de uitleg in de hulp? Staat er geen echt adres in
          het voorbeeld? Werkt de app nog als je internet uitzet?
        </p>
      </section>
    </div>
  )
}

function StepPrompt() {
  const [title, setTitle] = useState('Adressen uit een brief')
  const [goal, setGoal] = useState(
    'Ik haal de adressen uit een brief en zet ze onder elkaar, zodat ik ze kan plakken in een verzendlijst.',
  )
  const [who, setWho] = useState('Een collega die geen techniek wil zien.')
  const [input, setInput] = useState('Een .docx- of .txt-bestand, of tekst die ik plak.')
  const [output, setOutput] = useState('Een lijst met adressen onder elkaar, met een knop Kopieer.')
  const [rules, setRules] = useState('Er mag niets naar internet. Geen echte persoonsgegevens in het voorbeeld.')
  const [example, setExample] = useState(
    'Een korte voorbeeldbrief met twee adressen, waarvan één in een afwijkende volgorde staat.',
  )
  const [notice, setNotice] = useState<Notice | null>(null)

  const slug = slugify(title)

  const prompt = useMemo(() => {
    const lines = [
      'Je werkt aan de appstore voor ambtenaren: een statische store met zelfstandige offline apps.',
      'Lees eerst AGENTS.md en .cursor/skills/create-app/SKILL.md en houd je aan de regels daar.',
      '',
      `Bouw een nieuwe app met slug \`${slug}\` en titel "${title.trim() || 'Naamloze app'}".`,
    ]
    if (goal.trim()) lines.push('', 'Doel', goal.trim())
    if (who.trim()) lines.push('', 'Voor wie', who.trim())
    if (input.trim()) lines.push('', 'Invoer', input.trim())
    if (output.trim()) lines.push('', 'Uitvoer', output.trim())
    if (rules.trim()) lines.push('', 'Randvoorwaarden', rules.trim())
    if (example.trim()) lines.push('', 'Voorbeeld', example.trim())
    lines.push(
      '',
      'Eisen aan de app',
      '- Eén zelfstandig HTML-bestand dat zonder internet werkt en geen bestanden ernaast nodig heeft.',
      '- Gebruik bootstrap uit @shared/bootstrap. Geef app.json als tweede argument en de hulp als derde argument. De app levert alleen het werkvlak.',
      '- Gebruik de klassen uit src/base.css en de gedeelde onderdelen uit @shared/_components. Geen eigen kop, voet of vaste kleuren.',
      '- Geen fetch, geen WASM die van buiten wordt geladen en geen dynamische import().',
      '- Vul app.json met title, description, tags en version 1.0.0.',
      '- Zorg voor een lege toestand, een duidelijke foutmelding en een bevestiging na een geslaagde actie.',
      '- Alles moet met het toetsenbord kunnen, met een zichtbaar focuspunt.',
      '- Controleer ook het donkere thema.',
      '',
      'Werkwijze',
      '1. Geef eerst een plan in drie of vier stappen en wacht op mijn akkoord.',
      '2. Voer daarna stap voor stap uit en laat de app na elke stap draaien.',
      '3. Sluit af met `npm run build` en los elke fout op tot de build groen is.',
      '',
      'Klaar wanneer',
      '- `npm run build` zonder fouten eindigt.',
      '- De store de juiste titel en omschrijving toont.',
      '- De hulp de app stap voor stap uitlegt, met één echt voorbeeld.',
      '- Er geen echte persoonsgegevens in de code of het voorbeeld staan.',
      '',
      'Vraag om ontbrekende informatie voordat je begint. Verzin geen gegevens.',
    )
    return lines.join('\n')
  }, [slug, title, goal, who, input, output, rules, example])

  async function copy() {
    const copied = await copyText(prompt)
    setNotice(
      copied
        ? { kind: 'success', text: 'De prompt staat op je klembord. Plak hem in de LLM.' }
        : { kind: 'warning', text: 'Kopiëren lukte niet. Selecteer de tekst en kopieer hem zelf.' },
    )
  }

  function download() {
    downloadBlob(new Blob([prompt], { type: 'text/markdown' }), `prompt-${slug}.md`)
    setNotice({ kind: 'success', text: 'De prompt staat in je map Downloads.' })
  }

  const fields: Array<{ label: string; value: string; set: (value: string) => void; hint?: string; area?: boolean }> = [
    { label: 'Titel van de app', value: title, set: setTitle, hint: `De slug wordt: ${slug}` },
    { label: 'Wat moet de app doen?', value: goal, set: setGoal, area: true },
    { label: 'Voor wie is de app?', value: who, set: setWho },
    { label: 'Wat gaat erin?', value: input, set: setInput, area: true },
    { label: 'Wat moet eruit komen?', value: output, set: setOutput, area: true },
    { label: 'Wat mag niet, en wat moet juist wel?', value: rules, set: setRules, area: true },
    { label: 'Eén voorbeeld', value: example, set: setExample, area: true, hint: 'Verzonnen gegevens, geen echte personen.' },
  ]

  return (
    <div class="stack">
      <section class="panel">
        <h2>Vul in en kopieer</h2>
        <p>
          Deze velden maken samen een complete opdracht voor een LLM. Pas de tekst gerust aan: het is jouw opdracht,
          niet die van de maker van deze gids.
        </p>
        <p class="status warning">
          Plak geen echte namen, adressen, BSN’s of vertrouwelijke stukken. Gebruik voorbeelden die je zelf verzonnen
          hebt.
        </p>
        {fields.map((field, index) => {
          const id = `prompt-veld-${index}`
          return (
            <div class="field" key={field.label}>
              <label for={id}>{field.label}</label>
              {field.area ? (
                <textarea
                  id={id}
                  rows={3}
                  value={field.value}
                  onInput={(event) => field.set((event.target as HTMLTextAreaElement).value)}
                />
              ) : (
                <input
                  id={id}
                  type="text"
                  value={field.value}
                  onInput={(event) => field.set((event.target as HTMLInputElement).value)}
                />
              )}
              {field.hint ? <p class="meta">{field.hint}</p> : null}
            </div>
          )
        })}
      </section>

      <Status notice={notice} />

      <section class="panel">
        <h2>Dit is je prompt</h2>
        <p class="meta">De vaste regels van deze store zitten er al in. Je hoeft ze niet zelf te bedenken.</p>
        <textarea class="guide-prompt" rows={22} readOnly value={prompt} aria-label="De prompt" />
        <p class="actions">
          <button type="button" class="button" onClick={copy}>
            Kopieer de prompt
          </button>
          <button type="button" class="button secondary" onClick={download}>
            Bewaar als bestand
          </button>
        </p>
      </section>
    </div>
  )
}

function StepFinish() {
  return (
    <div class="stack">
      <section class="panel">
        <h2>Een werkende app is nog geen afgemaakte app</h2>
        <p>
          De LLM levert meestal het scherm en de berekening. Wat een app prettig maakt, zet je er daarna bij. Dit zijn de
          dingen die het verschil maken tussen ‘het werkt bij mij’ en ‘mijn collega snapt het meteen’.
        </p>
      </section>

      <section class="panel">
        <h2>Vertel wat de app is</h2>
        <p>
          In <code>apps/&lt;slug&gt;/app.json</code> staan vier velden. Zonder deze weet niemand in de store wat de app
          doet.
        </p>
        <pre class="guide-code">
          <code>{`{
  "title": "Adressen uit een brief",
  "description": "Haal adressen uit een brief en zet ze onder elkaar, klaar om te plakken.",
  "version": "1.0.0",
  "tags": ["Tekst", "Document"]
}`}</code>
        </pre>
        <ul>
          <li>
            <strong>title</strong>: kort, zoals het in de store moet staan.
          </li>
          <li>
            <strong>description</strong>: één zin over wat de app doet, niet hoe hij is gemaakt.
          </li>
          <li>
            <strong>tags</strong>: twee of drie woorden die bij de app passen, zoals Tekst, Document, Afbeelding of
            Bestanden.
          </li>
          <li>
            <strong>version</strong>: begint op <code>1.0.0</code>. Hoog hem op als je iets verandert: een patch voor
            een reparatie, een minor voor een nieuwe mogelijkheid. Dat kan met{' '}
            <code>npm run bump -- --patch &lt;slug&gt;</code>.
          </li>
        </ul>
      </section>

      <section class="panel">
        <h2>Hulp en voorbeelden</h2>
        <p>
          De knop <strong>Help &amp; voorbeelden</strong> komt vanzelf in de kop als je de hulp meegeeft aan{' '}
          <code>bootstrap</code>. Doe dat altijd: de app zelf blijft dan leeg en de uitleg staat op één plek.
        </p>
        <pre class="guide-code">
          <code>{`bootstrap(<App />, meta, <Help />)`}</code>
        </pre>
        <p>Zet in de hulp:</p>
        <ul>
          <li>de stappen in de volgorde waarin iemand ze doet;</li>
          <li>één concreet voorbeeld met invoer en uitkomst;</li>
          <li>wat de app niet kan of niet doet, en wat je dan moet doen.</li>
        </ul>
      </section>

      <section class="panel">
        <h2>Voorbeelddata</h2>
        <p>
          Een lege app nodigt niet uit. Zet er een voorbeeldbestand of voorbeeldtekst bij, zodat iemand in één klik ziet
          wat de app doet. Verzin de gegevens: geen echte namen, adressen of zaaknummers. Gebruik de knop{' '}
          <code>ExampleButton</code> uit <code>@shared/_components</code> als de app met bestanden werkt.
        </p>
      </section>

      <section class="panel">
        <h2>Randgevallen</h2>
        <ul>
          <li>
            <strong>Niets ingevuld.</strong> Zeg wat er nodig is, in plaats van een leeg scherm of een fout.
          </li>
          <li>
            <strong>Iets mislukt.</strong> Vertel wat er misging en wat je kunt doen. Een foutmelding van de browser
            alleen is niet genoeg.
          </li>
          <li>
            <strong>Het lukte.</strong> Bevestig het met een <code>Status</code> met soort <code>success</code>, zodat
            je weet dat je kunt doorgaan.
          </li>
          <li>
            <strong>Het duurt even.</strong> Zet de knop op ‘Bezig…’ en houd hem uit tot het klaar is.
          </li>
        </ul>
      </section>

      <section class="panel">
        <h2>Toegankelijk en in twee thema’s</h2>
        <ul>
          <li>Elk veld heeft een label. Een icoon alleen is geen naam.</li>
          <li>Alles wat je met de muis doet, kan ook met het toetsenbord.</li>
          <li>Gebruik de kleurvariabelen uit <code>src/base.css</code>, geen vaste kleuren. Dan werkt het donkere thema meteen mee.</li>
          <li>Controleer het contrast van bijtekst en van knoppen in beide thema’s.</li>
          <li>Zet geen tekst in een plaatje dat ook gewoon tekst kan zijn.</li>
        </ul>
      </section>

      <section class="panel">
        <h2>Privacy en offline</h2>
        <p>
          Elke app in deze store is één bestand dat op de computer van de gebruiker draait. Dat is het belangrijkste
          kenmerk, en het is ook een belofte aan de lezer.
        </p>
        <ul>
          <li>Geen <code>fetch</code>, geen upload en geen verborgen verzoek aan een server.</li>
          <li>Zeg in de hulp dat de gegevens op het apparaat blijven.</li>
          <li>Test met het internet uit. De app moet precies hetzelfde werken.</li>
          <li>Bewaar niets in de browser wat je niet nodig hebt, en zeg het als je iets bewaart.</li>
        </ul>
      </section>
    </div>
  )
}

function StepShare({
  checks,
  done,
  onToggle,
  onReset,
}: {
  checks: Record<string, boolean>
  done: number
  onToggle: (id: string) => void
  onReset: () => void
}) {
  return (
    <div class="stack">
      <section class="panel">
        <h2>De klaar-check</h2>
        <p>
          Loop deze lijst na voordat je de app deelt. Je vinkjes worden in deze browser bewaard, dus je kunt later
          verder waar je gebleven was.
        </p>
        <p class="guide-progress-text">
          {done} van {checklist.length} klaar
        </p>
        <progress class="guide-progress" value={done} max={checklist.length}>
          {done} van {checklist.length}
        </progress>
        <ul class="guide-checklist">
          {checklist.map((item) => (
            <li key={item.id}>
              <label>
                <input type="checkbox" checked={Boolean(checks[item.id])} onChange={() => onToggle(item.id)} />
                <span>{item.label}</span>
              </label>
            </li>
          ))}
        </ul>
        <p class="actions">
          <button type="button" class="button secondary" onClick={onReset} disabled={done === 0}>
            Wis de vinkjes
          </button>
        </p>
      </section>

      <section class="panel">
        <h2>Van je computer naar de store</h2>
        <p>
          De store groeit alleen via een pull request. Zo staat er nooit iets live wat niet is nagekeken.
        </p>
        <pre class="guide-code">
          <code>{`git switch main
git pull
git switch -c mijn-nieuwe-app
npm run create-app -- mijn-nieuwe-app --title "Mijn nieuwe app"
# bouw de app in apps/mijn-nieuwe-app/
npm run build
git add apps/mijn-nieuwe-app
git commit -m "Add mijn nieuwe app"
git push -u origin mijn-nieuwe-app
gh pr create --base main --fill`}</code>
        </pre>
        <p>
          Draai tijdens het bouwen <code>npm run dev</code>: de store staat dan op{' '}
          <code>http://localhost:5173/</code> en je app op <code>/apps/&lt;slug&gt;/</code>.
        </p>
      </section>

      <section class="panel">
        <h2>Wat zet je in de pull request?</h2>
        <ul>
          <li>
            <strong>Wat</strong> de app doet, in twee zinnen.
          </li>
          <li>
            <strong>Waarom</strong> deze app er moet zijn: welke taak hij wegneemt.
          </li>
          <li>
            <strong>Hoe je het testte</strong>: met welk bestand, met welke invoer, en met internet uit.
          </li>
          <li>Een schermafbeelding van het werkvlak en van de hulp.</li>
        </ul>
        <p class="meta">
          De controle op de pull request bouwt de store. Is die groen, dan kan de pull request naar <code>main</code>.
          Na het samenvoegen zet de deploy de nieuwe versie op de site.
        </p>
      </section>

      <section class="panel">
        <h2>Hulp nodig?</h2>
        <p>
          Kom je er niet uit, open dan een idee of een bug via het tabblad van de store, of via de broncode op GitHub.
          Plak daarbij geen echte persoonsgegevens; een korte beschrijving en een verzonnen voorbeeld zijn genoeg.
        </p>
        <p class="meta">Deze gids is zelf ook maar een app. Klopt er iets niet, dan horen we het graag.</p>
      </section>
    </div>
  )
}