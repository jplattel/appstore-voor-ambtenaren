/* Een voorbeeldarchief dat met dezelfde lezer werkt als een echte mbox. Het
   wordt met een vaste reeks getallen gemaakt, dus elke keer hetzelfde: vaste
   afzenders, onderwerpen, werkuren, antwoorden en een paar bijlagen. */

type Person = { name: string; address: string }

const people: Person[] = [
  { name: 'Sanne de Wit', address: 's.dewit@minvws.nl' },
  { name: 'Bram Jansen', address: 'b.jansen@minvws.nl' },
  { name: 'Nadia el Amrani', address: 'n.elamrani@rijksoverheid.nl' },
  { name: 'Kees Bakker', address: 'k.bakker@minvws.nl' },
  { name: 'Lise de Groot', address: 'l.degroot@minvws.nl' },
  { name: 'Tom Verhoeven', address: 'tom.verhoeven@voorbeeld.nl' },
  { name: 'Gemeente Utrecht', address: 'dienstverlening@utrecht.nl' },
  { name: 'Iris Mulder', address: 'i.mulder@minvws.nl' },
]

const subjects = [
  'Notulen werkgroep digitale dienstverlening',
  'Planning voor het najaar',
  'Aanvraag formulier digitale toegankelijkheid',
  'Vraag over de nieuwe website',
  'Bijeenkomst kennisdeling',
  'Overzicht lopende aanvragen',
  'Reactie op de begroting',
  'Status van het project',
  'Vraagbaak op de website',
  'Uitnodiging voor de stuurgroep',
]

const sentences = [
  'Hierbij de notulen van de werkgroep, met de afspraken van deze maand.',
  'De planning voor het najaar staat in de bijlage.',
  'Kunnen we de aanvraag voor het einde van de week afronden?',
  'De nieuwe formulieren zijn getest door een kleine groep gebruikers.',
  'Graag hoor ik of de tekst zo duidelijk genoeg is voor inwoners.',
  'De vraagbaak op de website krijgt steeds meer bezoekers.',
  'In de bijlage staat een overzicht van de openstaande punten.',
  'We moeten nog een keuze maken over de vindbaarheid van de pagina.',
  'Het overleg van vorige week leverde drie concrete acties op.',
  'De leverancier heeft laten weten dat de wijziging volgende maand klaar is.',
  'Voor de bijeenkomst zoek ik nog een geschikte locatie in de stad.',
  'De cijfers over het afgelopen kwartaal vallen iets hoger uit dan verwacht.',
  'Ik heb de tekst aangepast op basis van de reacties van de redactie.',
  'Kunnen jullie meekijken naar het voorstel voor de nieuwe werkwijze?',
  'De stuurgroep wil graag eerst een korte toelichting zien.',
  'De resultaten van het onderzoek zijn nu openbaar.',
  'We houden dezelfde volgorde aan als in het vorige plan.',
  'Ik stuur het verslag morgen na, dan kan iedereen nog aanvullen.',
]

const attachmentTypes = [
  { type: 'application/pdf', name: 'overzicht.pdf' },
  { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'notulen.docx' },
  { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name: 'cijfers.xlsx' },
  { type: 'image/png', name: 'schermafbeelding.png' },
]

// Een geldige, korte base64-bijlage. De app decodeert hem nooit, maar telt wel
// de grootte, net als bij een echt archief.
const attachmentBase64 =
  'JVBERi0xLjcKJYGBgYEKCjYgMCBvYmoKPDwKL0ZpbHRlciAvRmxhdGVEZWNvZGUKL0xlbmd0aCAxOTMKPj4Kc3RyZWFtCnicjY9NagMxDEb3OoXXgVJZtj/JEAL9maGLbgK+QCjT0pAuppScP/LsCjMQhCUkhN/TTM+NOPT4/aLHt+lynf6+P04PytWysVoNMYf2SeL5neKyGoN3yqH90D6PChQVfUJFgmkWxgtGZRQMyCjeR49BoeJV+/wQ2pnajoZGR5q3JKp/BpMCC5FXJXJZJJIk9pfl1SunKCycKwZHi+Os47uKi/kUeh9emNm4VMMWXmwNLws+Av1Wv3ns8H/IG+ubUKZW5kc3RyZWFtCmVuZG9iago='

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function buildSample() {
  const random = seeded(20240205)
  const generated: { date: Date; text: string }[] = []
  const threads = new Map<string, { id: string; date: Date }>()

  for (let index = 0; index < 96; index += 1) {
    const subject = pick(subjects, random)
    const parent = threads.get(subject)
    const reply = parent !== undefined && random() < 0.34
    let date = new Date(Date.UTC(2024, 1, 5) + Math.floor(random() * 420) * 86_400_000)
    if (reply && parent) {
      date = new Date(parent.date.getTime() + Math.floor(25 + random() * 3200) * 60_000)
    }
    date.setUTCHours(7 + Math.floor(random() * 13), Math.floor(random() * 60), Math.floor(random() * 60))
    if (date.getTime() > Date.UTC(2025, 3, 1)) date = new Date(Date.UTC(2025, 2, 28, 10, 0, 0))

    const from = pick(people, random)
    const others = people.filter((person) => person.address !== from.address)
    const to = pick(others, random)
    const cc = random() < 0.18 ? people.find((person) => person !== from && person !== to) : undefined
    const messageId = `voorbeeld-${index + 1}@example.nl`

    const body = bodyFor(from, to, random)
    const attachment = random() < 0.22 ? pick(attachmentTypes, random) : null
    const html = attachment === null && random() < 0.3
    const text = messageText({
      from,
      to,
      cc,
      date,
      subject: reply ? `Re: ${subject}` : subject,
      messageId,
      body,
      attachment,
      html,
      inReplyTo: reply && parent ? parent.id : '',
    })

    generated.push({ date, text })
    threads.set(subject, { id: messageId, date })
  }

  generated.sort((a, b) => a.date.getTime() - b.date.getTime())
  return `${generated.map((item) => item.text).join('\n')}\n`
}

function messageText(fields: {
  from: Person
  to: Person
  cc: Person | undefined
  date: Date
  subject: string
  messageId: string
  body: string
  attachment: { type: string; name: string } | null
  html: boolean
  inReplyTo: string
}) {
  const lines = [
    `From ${fields.from.address} ${separatorDate(fields.date)}`,
    `From: "${fields.from.name}" <${fields.from.address}>`,
    `To: "${fields.to.name}" <${fields.to.address}>`,
  ]
  if (fields.cc) lines.push(`Cc: "${fields.cc.name}" <${fields.cc.address}>`)
  lines.push(
    `Date: ${fields.date.toUTCString()}`,
    `Subject: ${fields.subject}`,
    `Message-ID: <${fields.messageId}>`,
    'MIME-Version: 1.0',
  )
  if (fields.inReplyTo !== '') lines.push(`In-Reply-To: <${fields.inReplyTo}>`)

  if (fields.attachment) {
    lines.push(
      'Content-Type: multipart/mixed; boundary="gemengd"',
      '',
      '--gemengd',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      fields.body,
      '',
      '--gemengd',
      `Content-Type: ${fields.attachment.type}; name="${fields.attachment.name}"`,
      `Content-Disposition: attachment; filename="${fields.attachment.name}"`,
      'Content-Transfer-Encoding: base64',
      '',
      attachmentBase64,
      '',
      '--gemengd--',
    )
  } else if (fields.html) {
    lines.push(
      'Content-Type: multipart/alternative; boundary="alternatief"',
      '',
      '--alternatief',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      fields.body,
      '',
      '--alternatief',
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      htmlBody(fields.body),
      '',
      '--alternatief--',
    )
  } else {
    lines.push('Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '', fields.body)
  }
  return `${lines.join('\n')}\n`
}

function bodyFor(from: Person, to: Person, random: () => number) {
  const count = 2 + Math.floor(random() * 3)
  const chosen: string[] = []
  while (chosen.length < count) {
    const sentence = pick(sentences, random)
    if (!chosen.includes(sentence)) chosen.push(sentence)
  }
  const firstName = from.name.split(' ')[0]
  const toName = to.name.split(' ')[0]
  const greeting = random() < 0.5 ? `Hallo ${toName},` : `Beste ${toName},`
  return `${greeting}\n\n${chosen.join(' ')}\n\nGroet,\n${firstName}`
}

function htmlBody(text: string) {
  const paragraphs = text
    .split('\n\n')
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('')
  return `<!doctype html>\n<html><body>${paragraphs}</body></html>`
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function separatorDate(date: Date) {
  const day = String(date.getUTCDate()).padStart(2, ' ')
  const time = `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  return `${weekdays[date.getUTCDay()]} ${months[date.getUTCMonth()]} ${day} ${time} ${date.getUTCFullYear()}`
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function pick<T>(items: T[], random: () => number) {
  return items[Math.floor(random() * items.length)]
}

function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return state / 4_294_967_296
  }
}

export const sampleMbox = buildSample()
