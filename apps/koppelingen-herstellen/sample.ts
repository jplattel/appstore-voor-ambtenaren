import { Document, ExternalHyperlink, Packer, Paragraph, TextRun } from 'docx'

const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/**
 * Een kort Word-bestand met twee koppelingen naar een oud intranet, plus één
 * adres als gewone tekst. Zo is meteen te zien dat de app beide soorten vindt.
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
        ],
      },
    ],
  })
  const blob = await Packer.toBlob(doc)
  return new File([blob], 'werkwijze.docx', { type: docxType })
}
