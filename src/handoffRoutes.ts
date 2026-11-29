/* Welke apps een bestand aan welke app doorgeven. De winkel zet deze regels op
   het tabblad Verbindingen, een blok per app die opent. Dezelfde lijst vult de
   doorgeefkaart onderaan elke app: een app meldt met `useHandoff` hoe hij zijn
   bestand maakt, en de kaart toont de regels waar deze app de gever is.

   De volgorde in dit bestand is alleen voor de leesbaarheid van de bron: eerst
   de regels die bij elkaar horen. De winkel groepeert zelf per app en zet die
   groepen op naam.

   `scripts/check-dist.mjs` controleert bij elke build dat deze lijst klopt met
   de `useHandoff`-aanmeldingen en `acceptHandoff`-ontvangers in de apps. Een
   regel op het tabblad of op de kaart is dus nooit een verbinding die alleen
   in de winkel bestaat. */
export type HandoffRoute = { from: string; to: string; label: string }

export const handoffRoutes: HandoffRoute[] = [
  // Een PDF doorgeven: tekenen, verkleinen, de persoonsgegevens eruit halen,
  // en daarna de pagina's als beeld.
  { from: 'edit-pdf', to: 'pdf-tekenen', label: 'Teken op deze PDF' },
  { from: 'edit-pdf', to: 'pdf-verkleinen', label: 'Open in PDF verkleinen' },
  { from: 'edit-pdf', to: 'zwart-lakken', label: 'Zwart lakken' },
  { from: 'edit-pdf', to: 'pdf-concept', label: 'Concept stempelen' },
  { from: 'pdf-concept', to: 'zwart-lakken', label: 'Zwart lakken' },
  { from: 'pdf-tekenen', to: 'pdf-verkleinen', label: 'Open in PDF verkleinen' },
  { from: 'pdf-verkleinen', to: 'pdf-naar-afbeelding', label: 'Naar afbeeldingen' },
  { from: 'pdf-naar-afbeelding', to: 'edit-image', label: 'Bewerken' },

  // Elke app die een afbeelding maakt of oplevert, kan hem aan de editor geven.
  { from: 'convert-images', to: 'edit-image', label: 'Bewerken' },
  { from: 'resize-images', to: 'edit-image', label: 'Bewerken' },
  { from: 'remove-background', to: 'edit-image', label: 'Bewerken' },
  { from: 'foto-metadata', to: 'edit-image', label: 'Bewerken' },
  { from: 'extract-images', to: 'edit-image', label: 'Bewerken' },
  { from: 'handtekening', to: 'edit-image', label: 'Bewerken' },
  { from: 'grafieken-uit-excel', to: 'edit-image', label: 'Bewerken' },
  { from: 'qr-code', to: 'edit-image', label: 'Bewerken' },

  // En terug: de bewerkte afbeelding wordt weer een pagina in een PDF.
  { from: 'edit-image', to: 'edit-pdf', label: 'Naar PDF' },

  // Wat geen PDF is maar er wel een wordt, gaat rechtstreeks naar PDF bewerken.
  { from: 'convert-documents', to: 'edit-pdf', label: 'Naar PDF bewerken' },
  { from: 'convert-documents', to: 'zwart-lakken', label: 'Zwart lakken' },
  { from: 'qr-code', to: 'edit-pdf', label: 'Naar PDF' },
  { from: 'mbox-statistieken', to: 'edit-pdf', label: 'Naar PDF' },

  // Een bericht uit een mbox-bestand gaat naar Zwart lakken voordat het
  // ergens heen gaat: in een mail staan vaak namen en nummers.
  { from: 'mbox-naar-markdown', to: 'zwart-lakken', label: 'Zwart lakken' },

  // Een stuk uit de Markdown-bewerker of een gesprek uit Chat gaat op dezelfde
  // manier eerst langs Zwart lakken. Dezelfde tekst kan ook naar de
  // leesbaarheidscheck.
  { from: 'markdown', to: 'zwart-lakken', label: 'Zwart lakken' },
  { from: 'markdown', to: 'tekst-niveau-checken', label: 'Taalniveau checken' },
  { from: 'chat', to: 'zwart-lakken', label: 'Zwart lakken' },

  // Een lijst met paden uit een map gaat naar CSV bekijken, om te filteren en
  // er een selectie uit te halen.
  { from: 'file-browser', to: 'view-csv', label: 'Naar CSV bekijken' },
  { from: 'dubbele-bestanden', to: 'view-csv', label: 'Naar CSV bekijken' },

  // Een selectie uit een CSV wordt een tabel: als PDF voor de druk, of als
  // platte tekst om elders te lezen of te lakken.
  { from: 'view-csv', to: 'edit-pdf', label: 'Naar PDF bewerken' },
  { from: 'view-csv', to: 'tekst-niveau-checken', label: 'Taalniveau checken' },
  { from: 'view-csv', to: 'zwart-lakken', label: 'Zwart lakken' },
]
