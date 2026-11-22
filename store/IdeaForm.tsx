import { useEffect, useRef, useState } from 'preact/hooks'
import { isGithubRepo } from '../scripts/githubRepo.mjs'

const maxTitle = 256
const maxUrl = 8000

/* `seed` is de zoekopdracht waarmee iemand geen app vond. Die vult de titel
   vast in, zodat het idee niet opnieuw omschreven hoeft te worden. Wat de
   bezoeker zelf al typte blijft staan; een vorige zoekopdracht wordt vervangen. */
export function IdeaForm({ repo, seed = '' }: { repo: string; seed?: string }) {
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

  if (repo === '') {
    return (
      <section class="panel idea">
        <h2>Stel een idee voor</h2>
        <p>Heb je een idee? Tof! Hier kun je straks een idee voor een app insturen. Deze pagina is nog niet gekoppeld aan een GitHub-repository.</p>
      </section>
    )
  }

  if (!isGithubRepo(repo)) {
    return <p class="status error">site.json github moet owner/repo zijn.</p>
  }

  function onSubmit(event: Event) {
    event.preventDefault()
    const nextTitle = title.trim()
    const nextDescription = description.trim()
    const nextName = name.trim()
    if (!nextTitle || !nextDescription) {
      setLink('')
      setMessage('Vul een titel en een beschrijving in.')
      return
    }
    if (nextTitle.length > maxTitle) {
      setLink('')
      setMessage('De titel mag hoogstens 256 tekens zijn.')
      return
    }
    const url = issueUrl(repo, nextTitle, issueBody(nextDescription, nextName))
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

  return (
    <section class="panel idea">
      <h2>Stel een idee voor</h2>
      <p>
        Heb je een idee wat ik de Appstore voor Ambtenaren zou kunnen? Beschrijf het idee. GitHub opent daarna een nieuw issue. Je hebt een GitHub-account nodig om het te versturen. In de toekomst wordt het vast ook mogelijk om het op een andere manier in te sturen!
      </p>
      <form onSubmit={onSubmit}>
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
          <textarea rows={5} value={description} onInput={(event) => setDescription(event.currentTarget.value)} />
        </label>
        <label class="field">
          Naam (optioneel)
          <input type="text" value={name} onInput={(event) => setName(event.currentTarget.value)} />
        </label>
        <p class="actions">
          <button type="submit">Openen op GitHub</button>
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

function issueBody(description: string, name: string) {
  const parts = [description]
  if (name) parts.push(`Naam: ${name}`)
  parts.push('Ingediend via de appstore.')
  return parts.join('\n\n')
}

function issueUrl(repo: string, title: string, body: string) {
  const url = new URL(`https://github.com/${repo}/issues/new`)
  url.searchParams.set('title', title)
  url.searchParams.set('body', body)
  url.searchParams.set('labels', 'idee')
  return url.toString()
}
