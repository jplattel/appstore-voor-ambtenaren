import JSZip from 'jszip'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const sentence = 'Mail jan.jansen@example.com, BSN 123456782.'

export async function examplePdf() {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  page.drawText(sentence, { x: 72, y: page.getHeight() - 96, size: 16, font })
  const bytes = await pdf.save()
  return new File([Uint8Array.from(bytes)], 'brief.pdf', { type: 'application/pdf' })
}

export async function exampleDocx() {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  )
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  )
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`)
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r><w:t xml:space="preserve">Mail </w:t></w:r>
      <w:r><w:t>jan.jansen@example.com</w:t></w:r>
      <w:r><w:t xml:space="preserve">, BSN 123456782.</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`,
  )
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  return new File([bytes.slice()], 'brief.docx', { type: docxType })
}
