import { Document, ExternalHyperlink, Packer, Paragraph, TextRun } from 'docx'

const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/**
 * Een kort Word-bestand met twee koppelingen naar een oud intranet, één adres
 * als gewone tekst en een projectnaam die twee keer langskomt. Zo is meteen te
 * zien dat de app zowel linkjes als gewone tekst vindt.
 */
export async function sampleDocx() {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Werkwijze', heading: 'Heading1' }),
          new Paragraph({
            children: [
              new TextRun('De handleiding staat op '),
              new ExternalHyperlink({
                children: [new TextRun({ text: 'de wiki', style: 'Hyperlink' })],
                link: 'https://wiki.oude-intranet.nl/aanpak/werkwijze',
              }),
              new TextRun('.'),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun('Vragen kun je stellen via '),
              new ExternalHyperlink({
                children: [new TextRun({ text: 'het contactformulier', style: 'Hyperlink' })],
                link: 'https://www.oude-intranet.nl/contact',
              }),
              new TextRun('.'),
            ],
          }),
          new Paragraph('Het adres staat ook hier: www.oude-intranet.nl/contact'),
          new Paragraph({
            children: [
              new TextRun('Dit document hoort bij het '),
              new TextRun({ text: 'Programma Digitale Weerbaarheid', bold: true }),
              new TextRun('.'),
            ],
          }),
          new Paragraph(
            'Binnen het Programma Digitale Weerbaarheid werken we aan veilige systemen en duidelijke afspraken.',
          ),
        ],
      },
    ],
  })
  const blob = await Packer.toBlob(doc)
  return new File([blob], 'werkwijze.docx', { type: docxType })
}
