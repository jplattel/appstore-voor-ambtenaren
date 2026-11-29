/* De inhoud van de kaarten.

   Elke regel noemt de toetsen voor Windows en voor de Mac. Op de Mac is een
   sneltoets meestal dezelfde letter met ⌘ in plaats van Ctrl; dat wordt hier
   afgeleid, zodat een tikfout niet twee keer hoeft te worden gemaakt. Waar de
   Mac echt iets anders doet, of waar de sneltoets daar niet bestaat, staat het
   er met de hand bij: `null` betekent "geldt hier niet".

   De regel eronder is de belangrijkste: een kaart die iets belooft wat niet
   werkt is erger dan een korte kaart. Daarom staan er geen sneltoetsen in die
   per versie verschillen, en zegt elke kaart dat de lijst de meest gebruikte
   is en niet de volledige. */

export type Row = {
  /** Toetsen op Windows, of null als deze regel daar niet geldt. */
  win: string[] | null
  /** Toetsen op de Mac, of null als deze regel daar niet geldt. */
  mac: string[] | null
  /** Wat de toetsen doen, zonder punt aan het eind. */
  note: string
}

export type Section = { title: string; rows: Row[] }

export type Platform = 'windows' | 'mac'

/** Dezelfde toetsen op de Mac: Ctrl wordt ⌘, Alt wordt ⌥, Enter wordt ↩. */
function onMac(keys: string[]): string[] {
  const map: Record<string, string> = { Ctrl: '⌘', Shift: '⇧', Alt: '⌥', Enter: '↩' }
  return keys.map((key) => map[key] ?? key)
}

/* `auto` leidt de Mac-kant af, een Array zegt het zelf, `null` zegt dat de
   sneltoets alleen op Windows bestaat. */
function row(win: string[] | null, note: string, mac: string[] | null | 'auto' = 'auto'): Row {
  return { win, mac: mac === 'auto' ? (win ? onMac(win) : null) : mac, note }
}

/** Een regel die alleen op de Mac bestaat. */
function macRow(mac: string[], note: string): Row {
  return { win: null, mac, note }
}

export type Program = {
  id: string
  name: string
  group: 'Office' | 'Browsers' | 'Computer'
  intro: string
  sections: Section[]
}

/** Een kaart die iemand zelf heeft gemaakt of van een bestaande kaart kopieerde. */
export type CustomSheet = {
  id: string
  name: string
  platform: Platform
  intro: string
  sections: Section[]
}

/* Word, Excel en PowerPoint hebben op de Mac vrijwel dezelfde letters als op
   Windows. Voor die drie is de afgeleide Mac-kant betrouwbaar; Outlook wijkt
   op de Mac te veel af om te gokken, dus daar staan de Mac-toetsen er met de
   hand bij. */

const word: Program = {
  id: 'word',
  name: 'Microsoft Word',
  group: 'Office',
  intro: 'De meest gebruikte sneltoetsen voor tekst, opmaak en navigatie in Word.',
  sections: [
    {
      title: 'Bestand',
      rows: [
        row(['Ctrl', 'N'], 'Nieuw document'),
        row(['Ctrl', 'O'], 'Bestaand document openen'),
        row(['Ctrl', 'S'], 'Opslaan'),
        row(['Ctrl', 'P'], 'Afdrukken'),
        row(['Ctrl', 'W'], 'Document sluiten'),
      ],
    },
    {
      title: 'Bewerken',
      rows: [
        row(['Ctrl', 'Z'], 'Ongedaan maken'),
        row(['Ctrl', 'Y'], 'Opnieuw uitvoeren'),
        row(['Ctrl', 'C'], 'Kopiëren'),
        row(['Ctrl', 'X'], 'Knippen'),
        row(['Ctrl', 'V'], 'Plakken'),
        row(['Ctrl', 'Alt', 'V'], 'Plakken speciaal', null),
        row(['Ctrl', 'Shift', 'C'], 'Opmaak van de selectie kopiëren'),
        row(['Ctrl', 'Shift', 'V'], 'Die opmaak plakken'),
        row(['Ctrl', 'F'], 'Zoeken'),
        row(['Ctrl', 'H'], 'Zoeken en vervangen', ['⌃', '⌘', 'H']),
        row(['Ctrl', 'K'], 'Hyperlink invoegen'),
        row(['F4'], 'De laatste handeling herhalen', null),
        row(['Ctrl', 'Shift', 'G'], 'Woorden tellen', null),
      ],
    },
    {
      title: 'Opmaak',
      rows: [
        row(['Ctrl', 'B'], 'Vet'),
        row(['Ctrl', 'I'], 'Cursief'),
        row(['Ctrl', 'U'], 'Onderstrepen'),
        row(['Ctrl', 'Shift', '>'], 'Lettertype groter'),
        row(['Ctrl', 'Shift', '<'], 'Lettertype kleiner'),
        row(['Shift', 'F3'], 'Hoofdletters, kleine letters of beginhoofdletters'),
        row(['Ctrl', 'D'], 'Het venster Lettertype openen'),
        row(['Ctrl', 'E'], 'Centreren'),
        row(['Ctrl', 'L'], 'Links uitlijnen'),
        row(['Ctrl', 'R'], 'Rechts uitlijnen'),
        row(['Ctrl', 'J'], 'Uitvullen'),
        row(['Ctrl', '1'], 'Regelafstand 1'),
        row(['Ctrl', '2'], 'Regelafstand 1,5'),
        row(['Ctrl', '5'], 'Regelafstand 2'),
        row(['Ctrl', 'Shift', 'N'], 'Stijl Normaal'),
        row(['Ctrl', 'Alt', '1'], 'Kop 1', ['⌥', '⌘', '1']),
        row(['Ctrl', 'Alt', '2'], 'Kop 2', ['⌥', '⌘', '2']),
        row(['Ctrl', 'Alt', '3'], 'Kop 3', ['⌥', '⌘', '3']),
        row(['Ctrl', 'Shift', '8'], 'Opmaakmarkeringen tonen of verbergen', ['⌘', '8']),
      ],
    },
    {
      title: 'Invoegen en verplaatsen',
      rows: [
        row(['Ctrl', 'Enter'], 'Pagina-einde'),
        row(['Ctrl', 'Alt', 'M'], 'Opmerking invoegen', null),
        row(['Ctrl', 'Alt', 'F'], 'Voetnoot invoegen', ['⌥', '⌘', 'F']),
        row(['Alt', 'Shift', '↑'], 'Deze alinea omhoog verplaatsen', ['⌃', '⇧', '↑']),
        row(['Alt', 'Shift', '↓'], 'Deze alinea omlaag verplaatsen', ['⌃', '⇧', '↓']),
      ],
    },
  ],
}

const excel: Program = {
  id: 'excel',
  name: 'Microsoft Excel',
  group: 'Office',
  intro: 'De meest gebruikte sneltoetsen voor cellen, formules en het werkblad in Excel.',
  sections: [
    {
      title: 'Bestand en werkblad',
      rows: [
        row(['Ctrl', 'N'], 'Nieuw werkboek'),
        row(['Ctrl', 'O'], 'Werkboek openen'),
        row(['Ctrl', 'S'], 'Opslaan'),
        row(['Ctrl', 'P'], 'Afdrukken'),
        row(['Shift', 'F11'], 'Een nieuw werkblad toevoegen'),
        row(['Ctrl', 'PageDown'], 'Naar het volgende werkblad', ['⌃', 'PageDown']),
        row(['Ctrl', 'PageUp'], 'Naar het vorige werkblad', ['⌃', 'PageUp']),
      ],
    },
    {
      title: 'Cellen bewerken',
      rows: [
        row(['Ctrl', 'Z'], 'Ongedaan maken'),
        row(['Ctrl', 'Y'], 'Opnieuw uitvoeren'),
        row(['Ctrl', 'C'], 'Kopiëren'),
        row(['Ctrl', 'X'], 'Knippen'),
        row(['Ctrl', 'V'], 'Plakken'),
        row(['Ctrl', 'Alt', 'V'], 'Plakken speciaal', ['⌃', '⌘', 'V']),
        row(['F2'], 'De cel bewerken', null),
        row(['Delete'], 'De inhoud van de cel wissen', ['⌫']),
        row(['Alt', 'Enter'], 'Een regeleinde in de cel', ['⌥', '↩']),
        row(['Ctrl', 'Enter'], 'Dezelfde waarde in alle geselecteerde cellen'),
        row(['Ctrl', 'D'], 'Naar beneden vullen'),
        row(['Ctrl', 'R'], 'Naar rechts vullen'),
        row(['Ctrl', ';'], 'De datum van vandaag invoegen', null),
        row(['Ctrl', 'Shift', 'L'], 'Filter aan- of uitzetten'),
        row(['Ctrl', 'T'], 'Een tabel van de selectie maken'),
      ],
    },
    {
      title: 'Navigeren en selecteren',
      rows: [
        row(['Ctrl', '←'], 'Naar de rand van het gegevensblok'),
        row(['Ctrl', '→'], 'Naar de rechterrand van het gegevensblok'),
        row(['Ctrl', '↑'], 'Naar de bovenrand van het gegevensblok'),
        row(['Ctrl', '↓'], 'Naar de onderrand van het gegevensblok'),
        row(['Ctrl', 'Shift', '←'], 'Selecteren tot de rand, naar links'),
        row(['Ctrl', 'Shift', '→'], 'Selecteren tot de rand, naar rechts'),
        row(['Ctrl', 'Home'], 'Naar cel A1', ['⌘', 'Home']),
        row(['Ctrl', 'End'], 'Naar de laatste gebruikte cel', ['⌘', 'End']),
        row(['Shift', 'Space'], 'De hele rij selecteren'),
        row(['Ctrl', 'Space'], 'De hele kolom selecteren'),
        row(['Ctrl', 'Shift', '+'], 'Cellen, rijen of kolommen invoegen', ['⌃', '⇧', '+']),
        row(['Ctrl', '-'], 'Cellen, rijen of kolommen verwijderen', ['⌃', '-']),
      ],
    },
    {
      title: 'Opmaak',
      rows: [
        row(['Ctrl', '1'], 'Het venster Celeigenschappen openen'),
        row(['Ctrl', 'B'], 'Vet'),
        row(['Ctrl', 'I'], 'Cursief'),
        row(['Ctrl', 'U'], 'Onderstrepen'),
        row(['Ctrl', 'Shift', '$'], 'De notatie voor bedragen'),
        row(['Ctrl', 'Shift', '%'], 'De notatie voor percentages'),
        row(['Ctrl', 'Shift', '#'], 'De notatie voor datums'),
        row(['Ctrl', 'Shift', '!'], 'Getal met duizendtallen en twee decimalen'),
        row(['Ctrl', '9'], 'De geselecteerde rijen verbergen', null),
        row(['Ctrl', '0'], 'De geselecteerde kolommen verbergen', null),
      ],
    },
    {
      title: 'Formules',
      rows: [
        row(['Alt', '='], 'Automatisch sommen', null),
        row(['F4'], 'De verwijzing vastzetten, zoals $A$1', null),
        row(['Ctrl', '`'], 'Alle formules in plaats van uitkomsten tonen'),
        row(['F9'], 'Alle formules opnieuw berekenen', null),
        row(['Shift', 'F9'], 'Alleen het actieve blad opnieuw berekenen', null),
      ],
    },
  ],
}

const powerpoint: Program = {
  id: 'powerpoint',
  name: 'Microsoft PowerPoint',
  group: 'Office',
  intro: 'De meest gebruikte sneltoetsen voor dia’s, objecten en het geven van een presentatie.',
  sections: [
    {
      title: 'Presenteren',
      rows: [
        row(['F5'], 'De presentatie vanaf het begin starten', ['⌘', '↩']),
        row(['Shift', 'F5'], 'De presentatie vanaf deze dia starten', ['⇧', '⌘', '↩']),
        row(['Alt', 'F5'], 'De presentatorweergave starten', null),
        row(['Esc'], 'De presentatie stoppen'),
        row(['B'], 'Het scherm zwart maken', null),
        row(['W'], 'Het scherm wit maken', null),
        row(['Ctrl', 'P'], 'Tijdens de presentatie een pen pakken', null),
        row(['Ctrl', 'L'], 'Tijdens de presentatie terug naar de aanwijzer', null),
      ],
    },
    {
      title: 'Dia’s',
      rows: [
        row(['Ctrl', 'M'], 'Een nieuwe dia'),
        row(['Ctrl', 'D'], 'De geselecteerde dia of het object dupliceren'),
        row(['Alt', 'Shift', '↑'], 'De dia omhoog verplaatsen', ['⌥', '⇧', '↑']),
        row(['Alt', 'Shift', '↓'], 'De dia omlaag verplaatsen', ['⌥', '⇧', '↓']),
        row(['Ctrl', 'N'], 'Een nieuwe presentatie'),
        row(['Ctrl', 'S'], 'Opslaan'),
        row(['Ctrl', 'P'], 'Afdrukken'),
      ],
    },
    {
      title: 'Objecten en opmaak',
      rows: [
        row(['Ctrl', 'Z'], 'Ongedaan maken'),
        row(['Ctrl', 'Y'], 'Opnieuw uitvoeren'),
        row(['Ctrl', 'C'], 'Kopiëren'),
        row(['Ctrl', 'X'], 'Knippen'),
        row(['Ctrl', 'V'], 'Plakken'),
        row(['Ctrl', 'Shift', 'C'], 'De opmaak van het ene object kopiëren'),
        row(['Ctrl', 'Shift', 'V'], 'Die opmaak op een ander object plakken'),
        row(['Ctrl', 'G'], 'Objecten groeperen', ['⌥', '⌘', 'G']),
        row(['Ctrl', 'Shift', 'G'], 'De groep weer opheffen', null),
        row(['Ctrl', 'B'], 'Vet'),
        row(['Ctrl', 'I'], 'Cursief'),
        row(['Ctrl', 'U'], 'Onderstrepen'),
        row(['Ctrl', 'E'], 'Centreren'),
        row(['Ctrl', 'L'], 'Links uitlijnen'),
        row(['Ctrl', 'R'], 'Rechts uitlijnen'),
        row(['Ctrl', 'T'], 'Het venster Lettertype openen'),
        row(['Ctrl', 'K'], 'Een hyperlink invoegen'),
        row(['Tab'], 'Naar het volgende object of tekstvak'),
        row(['Ctrl', 'Enter'], 'Naar het volgende object of de volgende dia', null),
      ],
    },
  ],
}

const outlook: Program = {
  id: 'outlook',
  name: 'Microsoft Outlook',
  group: 'Office',
  intro: 'De meest gebruikte sneltoetsen voor berichten, antwoorden en de agenda.',
  sections: [
    {
      title: 'Een bericht schrijven',
      rows: [
        row(['Ctrl', 'N'], 'Een nieuw bericht'),
        row(['Ctrl', 'Shift', 'M'], 'Ook een nieuw bericht', ['⌘', 'N']),
        row(['Ctrl', 'Enter'], 'Het bericht verzenden', ['⌘', '↩']),
        row(['Alt', 'S'], 'Het bericht verzenden', null),
        row(['Ctrl', 'K'], 'De namen in het adresveld controleren'),
        row(['Ctrl', 'Shift', 'A'], 'Een nieuwe afspraak', ['⌘', 'N']),
      ],
    },
    {
      title: 'Antwoorden en doorsturen',
      rows: [
        row(['Ctrl', 'R'], 'Beantwoorden'),
        row(['Ctrl', 'Shift', 'R'], 'Allen beantwoorden', ['⇧', '⌘', 'R']),
        row(['Ctrl', 'F'], 'Doorsturen', ['⇧', '⌘', 'F']),
        row(['Ctrl', 'Q'], 'Als gelezen markeren'),
        row(['Ctrl', 'U'], 'Als ongelezen markeren'),
        row(['Ctrl', 'Shift', 'G'], 'Het bericht van een vlag voorzien', null),
        row(['Ctrl', 'Shift', 'V'], 'Het bericht naar een andere map verplaatsen'),
        row(['Ctrl', 'Shift', 'E'], 'Een nieuwe map'),
      ],
    },
    {
      title: 'Zoeken en postvakken',
      rows: [
        row(['Ctrl', 'E'], 'In de huidige map zoeken'),
        row(['Ctrl', 'Shift', 'F'], 'Uitgebreid zoeken'),
        row(['F9'], 'Verzenden en ontvangen', null),
        row(['Ctrl', 'Shift', 'I'], 'Naar Postvak IN'),
        row(['Ctrl', 'Shift', 'O'], 'Naar Postvak UIT', null),
        row(['Ctrl', '.'], 'Het volgende bericht in de lijst', ['⌃', '.']),
      ],
    },
  ],
}

/* Chrome en Edge delen dezelfde sneltoetsen: ze komen allebei uit Chromium.
   De lijst staat er daarom één keer en Edge zet er zijn eigen regels onder. */
const chromium: Section[] = [
  {
    title: 'Tabbladen en vensters',
    rows: [
      row(['Ctrl', 'T'], 'Een nieuw tabblad'),
      row(['Ctrl', 'W'], 'Dit tabblad sluiten', ['⌘', 'W']),
      row(['Ctrl', 'Shift', 'T'], 'Het laatst gesloten tabblad heropenen', ['⇧', '⌘', 'T']),
      row(['Ctrl', 'Tab'], 'Naar het volgende tabblad', ['⌃', 'Tab']),
      row(['Ctrl', 'Shift', 'Tab'], 'Naar het vorige tabblad', ['⌃', '⇧', 'Tab']),
      row(['Ctrl', '1'], 'Naar het eerste tabblad', ['⌘', '1']),
      row(['Ctrl', '9'], 'Naar het laatste tabblad', ['⌘', '9']),
      row(['Ctrl', 'N'], 'Een nieuw venster'),
      row(['Ctrl', 'Shift', 'N'], 'Een incognitovenster', ['⇧', '⌘', 'N']),
      row(['Ctrl', 'Shift', 'W'], 'Het hele venster sluiten', ['⇧', '⌘', 'W']),
    ],
  },
  {
    title: 'Navigeren',
    rows: [
      row(['Ctrl', 'L'], 'Naar de adresbalk'),
      row(['Alt', '←'], 'Een pagina terug', ['⌘', '[']),
      row(['Alt', '→'], 'Een pagina vooruit', ['⌘', ']']),
      row(['Ctrl', 'R'], 'De pagina opnieuw laden'),
      row(['Ctrl', 'Shift', 'R'], 'De pagina opnieuw laden zonder de cache', ['⇧', '⌘', 'R']),
      row(['Ctrl', 'F'], 'Op deze pagina zoeken'),
      row(['Ctrl', 'G'], 'Naar de volgende treffer', ['⌘', 'G']),
      row(['Ctrl', 'Shift', 'G'], 'Naar de vorige treffer', ['⇧', '⌘', 'G']),
      row(['Space'], 'Een scherm omlaag', null),
      row(['Shift', 'Space'], 'Een scherm omhoog', null),
    ],
  },
  {
    title: 'Favorieten en geschiedenis',
    rows: [
      row(['Ctrl', 'D'], 'Deze pagina als bladwijzer bewaren'),
      row(['Ctrl', 'Shift', 'B'], 'De bladwijzerbalk tonen of verbergen', ['⇧', '⌘', 'B']),
      row(['Ctrl', 'Shift', 'O'], 'Het bladwijzerbeheer openen', ['⌥', '⌘', 'B']),
      row(['Ctrl', 'H'], 'De geschiedenis openen', ['⌘', 'Y']),
      row(['Ctrl', 'J'], 'De downloads openen', ['⇧', '⌘', 'J']),
      row(['Ctrl', 'Shift', 'Delete'], 'Browsegegevens wissen', ['⇧', '⌘', '⌫']),
    ],
  },
  {
    title: 'Beeld en afdrukken',
    rows: [
      row(['Ctrl', 'P'], 'Afdrukken'),
      row(['Ctrl', 'S'], 'De pagina opslaan'),
      row(['Ctrl', '0'], 'De zoom terug naar 100%', ['⌘', '0']),
      row(['Ctrl', '+'], 'Inzoomen', ['⌘', '+']),
      row(['Ctrl', '-'], 'Uitzoomen', ['⌘', '-']),
      row(['F11'], 'Volledig scherm', ['⌃', '⌘', 'F']),
    ],
  },
  {
    title: 'Ontwikkelaarstools',
    rows: [
      row(['F12'], 'De ontwikkelaarstools openen', ['⌥', '⌘', 'I']),
      row(['Ctrl', 'Shift', 'I'], 'De ontwikkelaarstools openen', ['⌥', '⌘', 'I']),
      row(['Ctrl', 'Shift', 'J'], 'De console openen', ['⌥', '⌘', 'J']),
      row(['Ctrl', 'U'], 'De broncode van de pagina bekijken', ['⌥', '⌘', 'U']),
    ],
  },
]

const edgeExtras: Section = {
  title: 'Alleen in Edge',
  rows: [
    row(['Ctrl', 'Shift', 'U'], 'De pagina laten voorlezen', null),
    row(['Ctrl', 'Shift', 'S'], 'Een schermopname maken', null),
    row(['Ctrl', 'Shift', 'K'], 'Dit tabblad dupliceren', null),
    row(['Alt', 'F'], 'Het menu van Edge openen', null),
  ],
}

const chrome: Program = {
  id: 'chrome',
  name: 'Google Chrome',
  group: 'Browsers',
  intro: 'De meest gebruikte sneltoetsen in Chrome. Edge en Firefox hebben een eigen kaart.',
  sections: chromium,
}

const edge: Program = {
  id: 'edge',
  name: 'Microsoft Edge',
  group: 'Browsers',
  intro: 'De sneltoetsen van Chromium, met daaronder wat Edge extra kan.',
  sections: [...chromium, edgeExtras],
}

const firefox: Program = {
  id: 'firefox',
  name: 'Mozilla Firefox',
  group: 'Browsers',
  intro: 'De meest gebruikte sneltoetsen in Firefox. Veel komen overeen met Chrome.',
  sections: [
    {
      title: 'Tabbladen en vensters',
      rows: [
        row(['Ctrl', 'T'], 'Een nieuw tabblad'),
        row(['Ctrl', 'W'], 'Dit tabblad sluiten', ['⌘', 'W']),
        row(['Ctrl', 'Shift', 'T'], 'Het laatst gesloten tabblad heropenen', ['⇧', '⌘', 'T']),
        row(['Ctrl', 'Tab'], 'Naar het volgende tabblad', ['⌃', 'Tab']),
        row(['Ctrl', 'Shift', 'Tab'], 'Naar het vorige tabblad', ['⌃', '⇧', 'Tab']),
        row(['Ctrl', 'Shift', 'P'], 'Een privévenster', ['⇧', '⌘', 'P']),
        row(['Ctrl', 'N'], 'Een nieuw venster'),
        row(['Ctrl', 'Shift', 'W'], 'Het hele venster sluiten', ['⇧', '⌘', 'W']),
      ],
    },
    {
      title: 'Navigeren',
      rows: [
        row(['Ctrl', 'L'], 'Naar de adresbalk'),
        row(['Alt', '←'], 'Een pagina terug', ['⌘', '[']),
        row(['Alt', '→'], 'Een pagina vooruit', ['⌘', ']']),
        row(['Alt', 'Home'], 'Naar de startpagina', ['⌥', 'Home']),
        row(['Ctrl', 'R'], 'De pagina opnieuw laden'),
        row(['Ctrl', 'Shift', 'R'], 'De pagina opnieuw laden zonder de cache', ['⇧', '⌘', 'R']),
        row(['Ctrl', 'F'], 'Op deze pagina zoeken'),
        row(['Ctrl', 'G'], 'Naar de volgende treffer', ['⌘', 'G']),
        row(['F6'], 'Naar de adresbalk of de werkbalk'),
      ],
    },
    {
      title: 'Favorieten en geschiedenis',
      rows: [
        row(['Ctrl', 'D'], 'Deze pagina als bladwijzer bewaren'),
        row(['Ctrl', 'Shift', 'O'], 'De bladwijzerbibliotheek openen', ['⇧', '⌘', 'O']),
        row(['Ctrl', 'H'], 'De geschiedenis openen', ['⌘', 'Y']),
        row(['Ctrl', 'J'], 'De downloads openen', ['⇧', '⌘', 'J']),
        row(['Ctrl', 'Shift', 'Delete'], 'Recente geschiedenis wissen', ['⇧', '⌘', '⌫']),
        row(['Ctrl', 'Shift', 'A'], 'De add-ons openen', ['⇧', '⌘', 'A']),
      ],
    },
    {
      title: 'Beeld en afdrukken',
      rows: [
        row(['Ctrl', 'P'], 'Afdrukken'),
        row(['Ctrl', 'S'], 'De pagina opslaan'),
        row(['Ctrl', '0'], 'De zoom terug naar 100%', ['⌘', '0']),
        row(['Ctrl', '+'], 'Inzoomen', ['⌘', '+']),
        row(['Ctrl', '-'], 'Uitzoomen', ['⌘', '-']),
        row(['F11'], 'Volledig scherm', ['⌃', '⌘', 'F']),
      ],
    },
    {
      title: 'Ontwikkelaarstools',
      rows: [
        row(['F12'], 'De ontwikkelaarstools openen', ['⌥', '⌘', 'I']),
        row(['Ctrl', 'Shift', 'I'], 'De ontwikkelaarstools openen', ['⌥', '⌘', 'I']),
        row(['Ctrl', 'Shift', 'K'], 'De console openen', ['⌥', '⌘', 'K']),
        row(['Ctrl', 'U'], 'De broncode van de pagina bekijken', ['⌘', 'U']),
      ],
    },
  ],
}

const windows11: Program = {
  id: 'windows-11',
  name: 'Windows 11',
  group: 'Computer',
  intro: 'De sneltoetsen van Windows zelf: vensters, schermen en het systeem.',
  sections: [
    {
      title: 'Vensters',
      rows: [
        row(['Win', 'D'], 'Het bureaublad tonen', null),
        row(['Alt', 'Tab'], 'Wisselen tussen vensters', null),
        row(['Alt', 'F4'], 'Het actieve venster sluiten', null),
        row(['Win', '←'], 'Het venster links vastzetten', null),
        row(['Win', '→'], 'Het venster rechts vastzetten', null),
        row(['Win', '↑'], 'Het venster maximaliseren', null),
        row(['Win', '↓'], 'Het venster minimaliseren of herstellen', null),
        row(['Win', 'Z'], 'De indelingen voor vastzetten tonen', null),
        row(['Win', 'Shift', '←'], 'Het venster naar het andere scherm', null),
        row(['Win', 'Tab'], 'De taakweergave', null),
        row(['Win', 'Ctrl', 'D'], 'Een nieuw virtueel bureaublad', null),
        row(['Win', 'Ctrl', '←'], 'Naar het vorige bureaublad', null),
        row(['Win', 'Ctrl', '→'], 'Naar het volgende bureaublad', null),
      ],
    },
    {
      title: 'Systeem',
      rows: [
        row(['Win'], 'Het startmenu', null),
        row(['Win', 'S'], 'Zoeken', null),
        row(['Win', 'A'], 'De snelle instellingen', null),
        row(['Win', 'N'], 'Meldingen en de agenda', null),
        row(['Win', 'I'], 'Instellingen', null),
        row(['Win', 'L'], 'De computer vergrendelen', null),
        row(['Win', 'X'], 'Het snelmenu van Windows', null),
        row(['Win', 'R'], 'Het venster Uitvoeren', null),
        row(['Ctrl', 'Shift', 'Esc'], 'Taakbeheer', null),
        row(['Win', 'Pause'], 'Systeeminformatie', null),
        row(['Win', 'P'], 'Projecteren of een tweede scherm kiezen', null),
        row(['Win', 'Space'], 'De toetsenbordindeling wisselen', null),
        row(['Win', '.'], 'Emoji en symbolen', null),
        row(['Win', '+'], 'Het vergrootglas', null),
      ],
    },
    {
      title: 'Scherm en klembord',
      rows: [
        row(['Win', 'Shift', 'S'], 'Een deel van het scherm vastleggen', null),
        row(['Win', 'PrtScn'], 'Een schermafbeelding als bestand bewaren', null),
        row(['PrtScn'], 'Het hele scherm naar het klembord', null),
        row(['Alt', 'PrtScn'], 'Alleen het actieve venster naar het klembord', null),
        row(['Win', 'V'], 'De klembordgeschiedenis', null),
        row(['Win', 'E'], 'Verkenner', null),
      ],
    },
  ],
}

const macos: Program = {
  id: 'macos',
  name: 'macOS',
  group: 'Computer',
  intro: 'De sneltoetsen van macOS zelf. Op de Mac is ⌘ de toets waar Ctrl op Windows zit.',
  sections: [
    {
      title: 'Bestanden en apps',
      rows: [
        macRow(['⌘', 'N'], 'Een nieuw venster of document'),
        macRow(['⌘', 'O'], 'Openen'),
        macRow(['⌘', 'S'], 'Opslaan'),
        macRow(['⌘', 'P'], 'Afdrukken'),
        macRow(['⌘', 'W'], 'Het venster sluiten'),
        macRow(['⌘', 'Q'], 'De app stoppen'),
        macRow(['⌘', 'H'], 'De app verbergen'),
        macRow(['⌥', '⌘', 'H'], 'Alle andere apps verbergen'),
        macRow(['⌘', ','], 'De instellingen van de app'),
        macRow(['⌘', 'Tab'], 'Wisselen tussen apps'),
        macRow(['⌘', '`'], 'Wisselen tussen vensters van dezelfde app'),
        macRow(['⌃', '⌘', 'F'], 'Volledig scherm aan of uit'),
      ],
    },
    {
      title: 'Bewerken',
      rows: [
        macRow(['⌘', 'C'], 'Kopiëren'),
        macRow(['⌘', 'X'], 'Knippen'),
        macRow(['⌘', 'V'], 'Plakken'),
        macRow(['⌘', 'Z'], 'Ongedaan maken'),
        macRow(['⇧', '⌘', 'Z'], 'Opnieuw uitvoeren'),
        macRow(['⌘', 'A'], 'Alles selecteren'),
        macRow(['⌘', 'F'], 'Zoeken'),
        macRow(['⌘', '⌫'], 'Naar de prullenmand'),
        macRow(['⇧', '⌘', '⌫'], 'De prullenmand leegmaken'),
        macRow(['⌘', 'I'], 'Informatie over het bestand'),
      ],
    },
    {
      title: 'Navigeren in tekst',
      rows: [
        macRow(['⌘', '←'], 'Naar het begin van de regel'),
        macRow(['⌘', '→'], 'Naar het eind van de regel'),
        macRow(['⌥', '←'], 'Een woord naar links'),
        macRow(['⌥', '→'], 'Een woord naar rechts'),
        macRow(['⌘', '↑'], 'Naar het begin van het document'),
        macRow(['⌘', '↓'], 'Naar het eind van het document'),
        macRow(['⇧', '⌘', '←'], 'Alles tot het begin van de regel selecteren'),
        macRow(['Space'], 'Een snelle blik op het bestand'),
      ],
    },
    {
      title: 'Systeem',
      rows: [
        macRow(['⌘', 'Space'], 'Spotlight'),
        macRow(['⌃', '⌘', 'Space'], 'Emoji en symbolen'),
        macRow(['⌥', '⌘', 'Esc'], 'Een vastgelopen app geforceerd stoppen'),
        macRow(['⌃', '⌘', 'Q'], 'De Mac vergrendelen'),
        macRow(['⌃', '↑'], 'Mission Control'),
        macRow(['⌃', '←'], 'Naar het vorige bureaublad'),
        macRow(['⌃', '→'], 'Naar het volgende bureaublad'),
      ],
    },
    {
      title: 'Schermafbeeldingen',
      rows: [
        macRow(['⇧', '⌘', '3'], 'Het hele scherm vastleggen'),
        macRow(['⇧', '⌘', '4'], 'Een deel van het scherm vastleggen'),
        macRow(['⇧', '⌘', '5'], 'Het venster voor schermopnames'),
        macRow(['⇧', '⌘', '4', 'Space'], 'Eén venster vastleggen'),
      ],
    },
  ],
}

const verkenner: Program = {
  id: 'verkenner',
  name: 'Windows Verkenner',
  group: 'Computer',
  intro: 'De sneltoetsen voor mappen en bestanden in Windows Verkenner.',
  sections: [
    {
      title: 'Mappen en bestanden',
      rows: [
        row(['Win', 'E'], 'Verkenner openen', null),
        row(['Ctrl', 'N'], 'Een nieuw venster', null),
        row(['Ctrl', 'Shift', 'N'], 'Een nieuwe map', null),
        row(['F2'], 'De naam van het bestand wijzigen', null),
        row(['Delete'], 'Naar de prullenmand', null),
        row(['Shift', 'Delete'], 'Definitief verwijderen, zonder prullenmand', null),
        row(['Ctrl', 'Z'], 'Ongedaan maken', null),
        row(['Ctrl', 'A'], 'Alles selecteren', null),
        row(['Alt', 'Enter'], 'De eigenschappen van het bestand', null),
        row(['Ctrl', 'Shift', 'C'], 'Het pad van het bestand kopiëren', null),
        row(['Shift', 'F10'], 'Het contextmenu van het bestand', null),
      ],
    },
    {
      title: 'Navigeren',
      rows: [
        row(['Alt', 'D'], 'Naar de adresbalk', null),
        row(['Alt', '↑'], 'Een map omhoog', null),
        row(['Alt', '←'], 'Terug naar de vorige map', null),
        row(['Alt', '→'], 'Vooruit naar de volgende map', null),
        row(['Backspace'], 'Terug naar de vorige map', null),
        row(['F5'], 'Vernieuwen', null),
        row(['Ctrl', 'E'], 'Het zoekveld', null),
        row(['F11'], 'Volledig scherm', null),
      ],
    },
  ],
}

export const programs: Program[] = [
  word,
  excel,
  powerpoint,
  outlook,
  chrome,
  edge,
  firefox,
  windows11,
  macos,
  verkenner,
]

export const groups = ['Office', 'Browsers', 'Computer'] as const

/** De toetsen van een regel op dit systeem, of null als ze daar niet gelden. */
export function keysFor(entry: Row, platform: Platform): string[] | null {
  return platform === 'windows' ? entry.win : entry.mac
}

/** Dezelfde regel, met andere toetsen voor dit systeem. */
export function withKeys(entry: Row, platform: Platform, keys: string[] | null): Row {
  return platform === 'windows' ? { ...entry, win: keys } : { ...entry, mac: keys }
}

/** Hoeveel regels een kaart telt op dit platform. */
export function rowCount(sections: Section[], platform: Platform | 'both'): number {
  const shown =
    platform === 'both'
      ? (entry: Row) => entry.win !== null || entry.mac !== null
      : (entry: Row) => keysFor(entry, platform) !== null
  return sections.reduce((total, section) => total + section.rows.filter(shown).length, 0)
}

export function emptyRow(): Row {
  return { win: [], mac: [], note: '' }
}

export function emptySection(): Section {
  return { title: 'Nieuwe groep', rows: [emptyRow()] }
}
