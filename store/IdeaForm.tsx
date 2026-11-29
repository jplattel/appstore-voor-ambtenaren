import { useEffect, useRef, useState } from 'preact/hooks'
import { isGithubRepo } from '../scripts/githubRepo.mjs'

const maxTitle = 256
const maxUrl = 8000
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/* Wat iemand instuurt: een app die mist, een verbetering aan een app die er
   al is, of een fout. De keuze bepaalt het label op GitHub en de aanhef van
   de e-mail, zodat een melding meteen op de juiste stapel ligt. */
type Kind = 'idee' | 'verbetering' | 'fout'

type KindOption = {
  id: Kind
  label: string
  subject: string
  githubLabel: string
  hint: string
}

const kinds: KindOption[] = [
  {
    id: 'idee',
    label: 'Idee voor een app',
    subject: 'Idee',
    githubLabel: 'idee',
    hint: 'Welke app mis je, en wat moet die doen?',
  },
  {
    id: 'verbetering',
    label: 'Verbetering',
    subject: 'Verbetering',
    githubLabel: 'verbetering',
    hint: 'Wat kan er beter aan een app die er al is?',
  },
  {
    id: 'fout',
    label: 'Fout of bug',
    subject: 'Fout',
    githubLabel: 'bug',
    hint: 'Wat ging er mis, en wat verwachtte je?',
  },
]

function kindOf(id: Kind) {
  return kinds.find((item) => item.id === id) ?? kinds[0]
}

/* `seed` is de zoekopdracht waarmee iemand geen app vond. Die vult de titel
   vast in, zodat het idee niet opnieuw omschreven hoeft te worden. Wat de
   bezoeker zelf al typte blijft staan; een vorige zoekopdracht wordt vervangen. */
export function IdeaForm({ repo, email = '', seed = '' }: { repo: string; email?: string; seed?: string }) {
  const [kind, setKind] = useState<Kind>('idee')
  const [title, setTitle] = useState(seed.slice(0, maxTitle))
  const [description, setDescription] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  const seeded = useRef(seed.slice(0, maxTitle))

  useEffect(() => {
    const next = seed.slice(0, maxTitle)
    if (next === seeded.current) return
    const previous = seeded.current
    seeded.current = next
    setTitle((current) => (current.trim() === '' || current === previous ? next : current))
  }, [seed])

  const canGithub = repo !== '' && isGithubRepo(repo)
  const canEmail = emailPattern.test(email)
  const option = kindOf(kind)

  if (repo === '' && email === '') {
    return (
      <section class="panel idea">
        <h2>Idee, verbetering of fout</h2>
        <p>
          Deze pagina kan nog geen berichten ontvangen: er is geen GitHub-repository en geen e-mailadres ingesteld.
        </p>
      </section>
    )
  }

  if (!canGithub && !canEmail) {
    return <p class="status error">site.json github moet owner/repo zijn en email een e-mailadres.</p>
  }

  /* Dezelfde controle voor beide knoppen: een lege titel of beschrijving
     levert nergens een bruikbare melding op. */
  function readFields() {
    const nextTitle = title.trim()
    const nextDescription = description.trim()
    const nextName = name.trim()
    if (!nextTitle || !nextDescription) {
      setLink('')
      setMessage('Vul een titel en een beschrijving in.')
      return null
    }
    if (nextTitle.length > maxTitle) {
      setLink('')
      setMessage(`De titel mag hoogstens ${maxTitle} tekens zijn.`)
      return null
    }
    return { title: nextTitle, description: nextDescription, name: nextName }
  }

  function onSubmit(event: Event) {
    event.preventDefault()
    if (!canGithub) return
    const values = readFields()
    if (!values) return
    const url = issueUrl(repo, values.title, issueBody(kind, values.description, values.name), option.githubLabel)
    if (url.length > maxUrl) {
      setLink('')
      setMessage('De beschrijving is te lang. Maak hem korter.')
      return
    }
    const opened = window.open(url, '_blank')
    if (!opened) {
      setLink(url)
      setMessage('De browser blokkeerde het tabblad. Gebruik de link hieronder.')
      return
    }
    opened.opener = null
    setLink('')
    setMessage('')
  }

  /* De e-mailknop is een echte link: de browser opent het e-mailprogramma met
     het bericht erin, en wie geen programma heeft kan hem kopiëren. De tekst
     wordt bij elke toetsaanslag opnieuw samengesteld. */
  const mail = canEmail ? mailtoUrl(email, kind, title, description, name) : ''

  return (
    <section class="panel idea">
      <h2>Idee, verbetering of fout</h2>
      <p>
        Mis je een app, kan iets beter, of ging er iets mis? Kies hieronder wat je instuurt en beschrijf het.
        {canGithub ? ' Met GitHub opent je bericht als een nieuw issue; je hebt daarvoor een GitHub-account nodig.' : ''}
      </p>
      {canEmail ? (
        <p>
          {canGithub ? (
            <>
              Geen GitHub-account? Stuur hetzelfde bericht dan per e-mail naar{' '}
              <a href={`mailto:${email}`}>{email}</a>. De knop onder het formulier zet wat je typt alvast in het bericht.
            </>
          ) : (
            <>
              Je bericht gaat per e-mail naar <a href={`mailto:${email}`}>{email}</a>.
            </>
          )}
        </p>
      ) : null}
      <form onSubmit={onSubmit}>
        <fieldset class="idea-kind">
          <legend>Soort</legend>
          <div class="idea-kind-options">
            {kinds.map((item) => (
              <label key={item.id} class="idea-kind-option">
                <input
                  type="radio"
                  name="idea-kind"
                  value={item.id}
                  checked={kind === item.id}
                  onChange={() => setKind(item.id)}
                />
                {item.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label class="field">
          Titel
          <input
            type="text"
            maxLength={maxTitle}
            value={title}
            onInput={(event) => setTitle(event.currentTarget.value)}
          />
        </label>
        <label class="field">
          Beschrijving
          <textarea
            rows={5}
            placeholder={option.hint}
            value={description}
            onInput={(event) => setDescription(event.currentTarget.value)}
          />
        </label>
        <label class="field">
          Naam (optioneel)
          <input type="text" value={name} onInput={(event) => setName(event.currentTarget.value)} />
        </label>
        <p class="actions">
          {canGithub ? <button type="submit">Openen op GitHub</button> : null}
          {canEmail ? (
            <a
              class={canGithub ? 'button secondary' : 'button'}
              href={mail}
              onClick={(event) => {
                if (!readFields()) {
                  event.preventDefault()
                  return
                }
                if (mail.length > maxUrl) {
                  event.preventDefault()
                  setLink('')
                  setMessage('Het bericht is te lang voor e-mail. Maak de beschrijving korter.')
                  return
                }
                setLink('')
                setMessage('')
              }}
            >
              Per e-mail versturen
            </a>
          ) : null}
        </p>
      </form>
      {message ? <p class={link ? 'status warning' : 'status error'}>{message}</p> : null}
      {link ? (
        <p>
          <a href={link} target="_blank" rel="noopener noreferrer">
            Open het issue op GitHub
          </a>
        </p>
      ) : null}
    </section>
  )
}

function issueBody(kind: Kind, description: string, name: string) {
  const parts = [`Soort: ${kindOf(kind).label}`, description]
  if (name) parts.push(`Naam: ${name}`)
  parts.push('Ingediend via de appstore.')
  return parts.join('\n\n')
}

function issueUrl(repo: string, title: string, body: string, label: string) {
  const url = new URL(`https://github.com/${repo}/issues/new`)
  url.searchParams.set('title', title)
  url.searchParams.set('body', body)
  url.searchParams.set('labels', label)
  return url.toString()
}

/* `encodeURIComponent` in plaats van `URLSearchParams`: die laatste schrijft
   een spatie als `+`, en een e-mailprogramma leest dat teken letterlijk. */
function mailtoUrl(email: string, kind: Kind, title: string, description: string, name: string) {
  const option = kindOf(kind)
  const nextTitle = title.trim()
  const nextDescription = description.trim()
  const nextName = name.trim()
  const subject = `[${option.subject}] ${nextTitle || 'Appstore voor Ambtenaren'}`
  const parts = [nextDescription]
  if (nextName) parts.push(`Naam: ${nextName}`)
  parts.push(`Soort: ${option.label}`, 'Ingediend via de appstore.')
  const body = parts.filter(Boolean).join('\n\n')
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
