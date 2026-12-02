/* Een echte .pptx maken zonder zware bibliotheek: een PowerPoint-bestand is
   een zip met XML. Elke dia krijgt dezelfde vlakken en tekstblokken als het
   voorbeeld, met vaste maten, zodat de uitvoer lijkt op wat je ziet. */

import JSZip from 'jszip'
import { type DeckImage, type ImageLibrary, lookup } from './assets'
import type { Deck, Run } from './deck'
import {
  buildSlide,
  slideHeight,
  slideWidth,
  type Paragraph,
  type SlideElement,
} from './layout'
import type { Palette } from './theme'

const fonts = { text: 'Arial', mono: 'Courier New' }
const emu = (value: number) => Math.round(value * 12700)

export async function buildPptx(
  deck: Deck,
  palette: Palette,
  date: string | null,
  library: ImageLibrary = new Map(),
): Promise<Blob> {
  const zip = new JSZip()
  const slides = deck.slides
  const images = lookup(library)
  const laidOut = slides.map((slide, index) =>
    buildSlide(slide, palette, {
      date,
      deckTitle: deck.title,
      number: index + 1,
      images,
    }),
  )

  /* Elk beeld één keer in het pakket, met de naam die de dia's gebruiken. */
  const media = new Map<string, { name: string; image: DeckImage }>()
  for (const elements of laidOut) {
    for (const element of elements) {
      if (element.type !== 'image' || media.has(element.key)) continue
      const image = library.get(element.key)
      if (!image) continue
      const extension = image.mime === 'image/png' ? 'png' : 'jpeg'
      media.set(element.key, { name: `image${media.size + 1}.${extension}`, image })
    }
  }

  zip.file('[Content_Types].xml', contentTypes(slides.length, media))
  zip.file('_rels/.rels', rootRels())
  zip.file('docProps/core.xml', coreProps(deck.title))
  zip.file('docProps/app.xml', appProps(slides.length))
  zip.file('ppt/presentation.xml', presentation(slides.length))
  zip.file('ppt/_rels/presentation.xml.rels', presentationRels(slides.length))
  zip.file('ppt/slideMasters/slideMaster1.xml', slideMaster(palette))
  zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', slideMasterRels())
  zip.file('ppt/slideLayouts/slideLayout1.xml', slideLayout())
  zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', slideLayoutRels())
  zip.file('ppt/theme/theme1.xml', theme(palette))
  for (const entry of media.values()) {
    zip.file(`ppt/media/${entry.name}`, entry.image.bytes)
  }

  laidOut.forEach((elements, index) => {
    /* Elke dia heeft zijn eigen relaties: de opmaak en de beelden die erop staan. */
    const rels = new Map<string, string>()
    for (const element of elements) {
      if (element.type !== 'image' || rels.has(element.key) || !media.has(element.key)) continue
      rels.set(element.key, `rId${rels.size + 2}`)
    }
    zip.file(`ppt/slides/slide${index + 1}.xml`, slideXml(elements, palette, rels, media))
    zip.file(`ppt/slides/_rels/slide${index + 1}.xml.rels`, slideRels(rels, media))
  })

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  })
}

function slideXml(
  elements: SlideElement[],
  palette: Palette,
  rels: Map<string, string>,
  media: Map<string, { name: string; image: DeckImage }>,
) {
  const shapes: string[] = []
  let id = 2
  for (const element of elements) {
    if (element.type === 'rect') shapes.push(rectShape(element, id))
    else if (element.type === 'image') {
      const relationship = rels.get(element.key)
      const entry = media.get(element.key)
      if (relationship && entry) shapes.push(pictureShape(element, id, relationship, entry.image))
    } else shapes.push(textShape(element, id))
    id += 1
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill>${color(palette.background)}</a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>
`
}

function rectShape(element: Extract<SlideElement, { type: 'rect' }>, id: number) {
  return `<p:sp>
        <p:nvSpPr><p:cNvPr id="${id}" name="Vlak ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="${emu(element.x)}" y="${emu(element.y)}"/><a:ext cx="${emu(element.w)}" cy="${emu(element.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${solidFill(element.fill, element.alpha)}<a:ln><a:noFill/></a:ln></p:spPr>
      </p:sp>`
}

/* Een beeld als echte afbeelding in de dia. Past het niet precies in het vlak,
   dan snijdt `srcRect` de randen af in plaats van het beeld uit te rekken. */
function pictureShape(
  element: Extract<SlideElement, { type: 'image' }>,
  id: number,
  relationship: string,
  image: DeckImage,
) {
  const description = element.alt.trim() || image.name
  const crop = element.fit === 'cover' ? cropOf(element.w, element.h, image) : null
  const source = crop
    ? `<a:srcRect l="${crop.left}" t="${crop.top}" r="${crop.right}" b="${crop.bottom}"/>`
    : ''
  return `<p:pic>
        <p:nvPicPr>
          <p:cNvPr id="${id}" name="${escapeXml(description)}" descr="${escapeXml(description)}"/>
          <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
          <p:nvPr/>
        </p:nvPicPr>
        <p:blipFill>
          <a:blip r:embed="${relationship}"/>
          ${source}
          <a:stretch><a:fillRect/></a:stretch>
        </p:blipFill>
        <p:spPr>
          <a:xfrm><a:off x="${emu(element.x)}" y="${emu(element.y)}"/><a:ext cx="${emu(element.w)}" cy="${emu(element.h)}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:ln><a:noFill/></a:ln>
        </p:spPr>
      </p:pic>`
}

/* Welk deel van het beeld buiten beeld valt als het het vlak moet vullen. De
   waarden zijn duizendsten van een procent, zoals OOXML ze wil. */
function cropOf(width: number, height: number, image: DeckImage) {
  const target = width / height
  const natural = image.width / image.height
  if (natural > target) {
    const keep = target / natural
    const side = Math.round(((1 - keep) / 2) * 100000)
    return { left: side, right: side, top: 0, bottom: 0 }
  }
  const keep = natural / target
  const side = Math.round(((1 - keep) / 2) * 100000)
  return { left: 0, right: 0, top: side, bottom: side }
}

function textShape(element: Extract<SlideElement, { type: 'text' }>, id: number) {
  const anchor = element.valign === 'middle' ? 'ctr' : 't'
  const paragraphs = element.paragraphs.map(paragraphXml).join('')
  return `<p:sp>
        <p:nvSpPr><p:cNvPr id="${id}" name="Tekst ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="${emu(element.x)}" y="${emu(element.y)}"/><a:ext cx="${emu(element.w)}" cy="${emu(element.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}" rtlCol="0"><a:noAutofit/></a:bodyPr>
          <a:lstStyle/>
          ${paragraphs}
        </p:txBody>
      </p:sp>`
}

function paragraphXml(paragraph: Paragraph) {
  const align = paragraph.align === 'center' ? 'ctr' : paragraph.align === 'right' ? 'r' : 'l'
  const marL = Math.round((paragraph.indent ?? 0) * 12700)
  const indent = Math.round((paragraph.hanging ?? 0) * 12700)
  const attrs = [`algn="${align}"`]
  if (marL) attrs.push(`marL="${marL}"`)
  if (indent) attrs.push(`indent="${indent}"`)

  const bullet = paragraph.marker
    ? /^\d+\.$/.test(paragraph.marker)
      ? `<a:buFont typeface="${fonts.text}"/><a:buAutoNum type="arabicPeriod" startAt="${Number.parseInt(paragraph.marker, 10) || 1}"/>`
      : `<a:buFont typeface="${fonts.text}"/><a:buChar char="•"/>`
    : '<a:buNone/>'

  const pPr = `<a:pPr ${attrs.join(' ')}><a:lnSpc><a:spcPct val="${Math.round((paragraph.lineHeight ?? 1.35) * 100000)}"/></a:lnSpc>${
    paragraph.spaceBefore ? `<a:spcBef><a:spcPts val="${Math.round(paragraph.spaceBefore * 100)}"/></a:spcBef>` : ''
  }${
    paragraph.spaceAfter ? `<a:spcAft><a:spcPts val="${Math.round(paragraph.spaceAfter * 100)}"/></a:spcAft>` : ''
  }${bullet}</a:pPr>`

  const runs = paragraph.runs.filter((run) => run.text.length > 0)
  const body = runs.length > 0
    ? runs.map((run) => runXml(run, paragraph)).join('')
    : `<a:endParaRPr lang="nl-NL" sz="${Math.round(paragraph.size * 100)}" dirty="0"/>`
  return `<a:p>${pPr}${body}</a:p>`
}

function runXml(run: Run, paragraph: Paragraph) {
  const bold = paragraph.bold || run.bold ? 1 : 0
  const italic = paragraph.italic || run.italic ? 1 : 0
  const strike = run.strike ? ' strike="sngStrike"' : ''
  const typeface = paragraph.mono || run.code ? fonts.mono : fonts.text
  return `<a:r><a:rPr lang="nl-NL" sz="${Math.round(paragraph.size * 100)}" b="${bold}" i="${italic}"${strike} dirty="0"><a:solidFill>${color(
    paragraph.color,
  )}</a:solidFill><a:latin typeface="${typeface}"/><a:cs typeface="${typeface}"/></a:rPr><a:t xml:space="preserve">${escapeXml(
    run.text,
  )}</a:t></a:r>`
}

function contentTypes(slideCount: number, media: Map<string, { name: string; image: DeckImage }>) {
  const slides = Array.from(
    { length: slideCount },
    (_, index) =>
      `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
  ).join('')
  const types = new Set<string>()
  for (const entry of media.values()) types.add(entry.image.mime)
  const defaults = [...types]
    .map((mime) =>
      mime === 'image/png'
        ? '<Default Extension="png" ContentType="image/png"/>'
        : '<Default Extension="jpeg" ContentType="image/jpeg"/>',
    )
    .join('\n  ')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${defaults}
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slides}
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>
`
}

function rootRels() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>
`
}

function presentation(slideCount: number) {
  const ids = Array.from(
    { length: slideCount },
    (_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 2}"/>`,
  ).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${ids}</p:sldIdLst>
  <p:sldSz cx="${emu(slideWidth)}" cy="${emu(slideHeight)}"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>
`
}

function presentationRels(slideCount: number) {
  const slides = Array.from(
    { length: slideCount },
    (_, index) =>
      `<Relationship Id="rId${index + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${index + 1}.xml"/>`,
  ).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${slides}
</Relationships>
`
}

function slideMasterRels() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>
`
}

function slideLayoutRels() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>
`
}

function slideRels(rels: Map<string, string>, media: Map<string, { name: string; image: DeckImage }>) {
  const pictures = [...rels.entries()]
    .map(([key, id]) => {
      const entry = media.get(key)
      if (!entry) return ''
      return `\n  <Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${entry.name}"/>`
    })
    .join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${pictures}
</Relationships>
`
}

function slideMaster(palette: Palette) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill>${color(palette.background)}</a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  <p:txStyles>
    <p:titleStyle><a:lvl1pPr><a:defRPr sz="3200" b="1"><a:solidFill>${color(
      palette.ink,
    )}</a:solidFill><a:latin typeface="${fonts.text}"/></a:defRPr></a:lvl1pPr></p:titleStyle>
    <p:bodyStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill>${color(
      palette.ink,
    )}</a:solidFill><a:latin typeface="${fonts.text}"/></a:defRPr></a:lvl1pPr></p:bodyStyle>
    <p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill>${color(
      palette.ink,
    )}</a:solidFill><a:latin typeface="${fonts.text}"/></a:defRPr></a:lvl1pPr></p:otherStyle>
  </p:txStyles>
</p:sldMaster>
`
}

function slideLayout() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Leeg">
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>
`
}

function theme(palette: Palette) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Presentatie">
  <a:themeElements>
    <a:clrScheme name="Presentatie">
      <a:dk1>${color(palette.ink)}</a:dk1>
      <a:lt1>${color(palette.background)}</a:lt1>
      <a:dk2>${color(palette.accent)}</a:dk2>
      <a:lt2><a:srgbClr val="F1F3F8"/></a:lt2>
      <a:accent1>${color(palette.accent)}</a:accent1>
      <a:accent2><a:srgbClr val="1F7A55"/></a:accent2>
      <a:accent3><a:srgbClr val="B4530A"/></a:accent3>
      <a:accent4><a:srgbClr val="6B3FBF"/></a:accent4>
      <a:accent5>${color(palette.muted)}</a:accent5>
      <a:accent6><a:srgbClr val="C9AEFF"/></a:accent6>
      <a:hlink>${color(palette.accent)}</a:hlink>
      <a:folHlink><a:srgbClr val="6B3FBF"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Presentatie">
      <a:majorFont><a:latin typeface="${fonts.text}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="${fonts.text}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Presentatie">
      <a:fillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"><a:tint val="50000"/><a:satMod val="300000"/></a:schemeClr></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"><a:shade val="50000"/><a:satMod val="200000"/></a:schemeClr></a:solidFill>
      </a:fillStyleLst>
      <a:lnStyleLst>
        <a:ln w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
        <a:ln w="12700" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
        <a:ln w="19050" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
      </a:lnStyleLst>
      <a:effectStyleLst>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
      </a:effectStyleLst>
      <a:bgFillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"><a:tint val="95000"/><a:satMod val="170000"/></a:schemeClr></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"><a:shade val="90000"/><a:satMod val="135000"/></a:schemeClr></a:solidFill>
      </a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
  <a:objectDefaults/>
  <a:extraClrSchemeLst/>
</a:theme>
`
}

function coreProps(title: string) {
  const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>Presentatie maken</dc:creator>
  <cp:lastModifiedBy>Presentatie maken</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified>
</cp:coreProperties>
`
}

function appProps(slideCount: number) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <TotalTime>0</TotalTime>
  <Words>0</Words>
  <Application>Presentatie maken</Application>
  <PresentationFormat>Op het scherm (16:9)</PresentationFormat>
  <Paragraphs>0</Paragraphs>
  <Slides>${slideCount}</Slides>
  <Notes>0</Notes>
  <HiddenSlides>0</HiddenSlides>
  <MMClips>0</MMClips>
  <ScaleCrop>false</ScaleCrop>
  <LinksUpToDate>false</LinksUpToDate>
  <SharedDoc>false</SharedDoc>
  <HyperlinksChanged>false</HyperlinksChanged>
  <AppVersion>16.0000</AppVersion>
</Properties>
`
}

function color(hex: string) {
  return `<a:srgbClr val="${hex.replace('#', '').toUpperCase()}"/>`
}

/* Een vlakke kleur, met een doorzichtigheid als het vlak over een foto ligt. */
function solidFill(hex: string, alpha?: number) {
  if (alpha === undefined) return `<a:solidFill>${color(hex)}</a:solidFill>`
  const value = Math.max(0, Math.min(100, Math.round(alpha * 100000)))
  return `<a:solidFill><a:srgbClr val="${hex.replace('#', '').toUpperCase()}"><a:alpha val="${value}"/></a:srgbClr></a:solidFill>`
}

function escapeXml(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
