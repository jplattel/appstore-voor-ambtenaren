/* Welke apps een bestand aan welke app doorgeven. De winkel tekent hiermee de
   kaart op het tabblad Integraties; de apps zelf roepen `openInApp` aan en weten
   van deze lijst niets.

   De volgorde is de volgorde waarin de knopen om de kaart staan: eerst komt de
   app die opent, dan de app die ontvangt. Zo liggen verwante apps naast elkaar
   en kruisen de pijlen elkaar zo min mogelijk.

   `scripts/check-dist.mjs` controleert bij elke build dat deze lijst klopt met
   de `openInApp('…')`-aanroepen in de apps, en dat elke ontvanger
   `acceptHandoff` gebruikt. Een pijl op de kaart is dus nooit een pijl die
   alleen in de winkel bestaat. */
export type HandoffRoute = { from: string; to: string; label: string }

export const handoffRoutes: HandoffRoute[] = [
  // Een PDF doorgeven: tekenen, verkleinen, de persoonsgegevens eruit halen,
  // en daarna de pagina's als beeld.
  { from: 'edit-pdf', to: 'pdf-tekenen', label: 'Teken op deze PDF' },
  { from: 'edit-pdf', to: 'pdf-verkleinen', label: 'Open in PDF verkleinen' },
  { from: 'edit-pdf', to: 'zwart-lakken', label: 'Zwart lakken' },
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

  // En terug: de bewerkte afbeelding wordt weer een pagina in een PDF.
  { from: 'edit-image', to: 'edit-pdf', label: 'Naar PDF' },

  // Wat geen PDF is maar er wel een wordt, gaat rechtstreeks naar PDF bewerken.
  { from: 'convert-documents', to: 'edit-pdf', label: 'Naar PDF bewerken' },
  { from: 'convert-documents', to: 'zwart-lakken', label: 'Zwart lakken' },
  { from: 'qr-code', to: 'edit-pdf', label: 'Naar PDF' },
  { from: 'mbox-statistieken', to: 'edit-pdf', label: 'Naar PDF' },

  // Een selectie uit een CSV wordt een tabel: als PDF voor de druk, of als
  // platte tekst om elders te lezen.
  { from: 'view-csv', to: 'edit-pdf', label: 'Naar PDF bewerken' },
  { from: 'view-csv', to: 'tekst-niveau-checken', label: 'Taalniveau checken' },
]
