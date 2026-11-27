import JSZip from 'jszip'

/**
 * Een voorbeeldwerkmap met drie grafieken, zodat de app meteen iets laat zien.
 * Dezelfde vorm als een bestand uit Excel: een werkblad met getallen en
 * grafiekbestanden die daarnaar verwijzen.
 */

const months = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const requests = [120, 138, 151, 164, 158, 172, 148, 139, 161, 175, 182, 168]
const handled = [98, 120, 133, 150, 141, 160, 137, 130, 150, 165, 171, 158]
const channels: [string, number][] = [
  ['Balie', 320],
  ['Telefoon', 480],
  ['Website', 610],
  ['E-mail', 240],
]

export async function sampleWorkbook() {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', contentTypes)
  zip.file('_rels/.rels', rootRels)
  zip.file('xl/workbook.xml', workbook)
  zip.file('xl/_rels/workbook.xml.rels', workbookRels)
  zip.file('xl/worksheets/sheet1.xml', sheet)
  zip.file('xl/worksheets/_rels/sheet1.xml.rels', sheetRels)
  zip.file('xl/drawings/drawing1.xml', drawing)
  zip.file('xl/drawings/_rels/drawing1.xml.rels', drawingRels)
  zip.file('xl/charts/chart1.xml', columnChart)
  zip.file('xl/charts/chart2.xml', lineChart)
  zip.file('xl/charts/chart3.xml', pieChart)
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  return new File([blob], 'voorbeeld-cijfers.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const chartNs = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
const drawNs = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const xdrNs = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing'
const relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

function strCache(values: string[]) {
  const points = values.map((value, index) => `<c:pt idx="${index}"><c:v>${escape(value)}</c:v></c:pt>`).join('')
  return `<c:strCache><c:ptCount val="${values.length}"/>${points}</c:strCache>`
}

function numCache(values: number[]) {
  const points = values.map((value, index) => `<c:pt idx="${index}"><c:v>${value}</c:v></c:pt>`).join('')
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${values.length}"/>${points}</c:numCache>`
}

function title(value: string) {
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${escape(value)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`
}

function axisTitle(value: string) {
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${escape(value)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`
}

function series(index: number, name: string, column: string, values: number[], color: string) {
  return `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx><c:strRef><c:f>Cijfers!$${column}$1</c:f>${strCache([name])}</c:strRef></c:tx><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr><c:cat><c:strRef><c:f>Cijfers!$A$2:$A$13</c:f>${strCache(months)}</c:strRef></c:cat><c:val><c:numRef><c:f>Cijfers!$${column}$2:$${column}$13</c:f>${numCache(values)}</c:numRef></c:val></c:ser>`
}

const columnChart = `${header}
<c:chartSpace xmlns:c="${chartNs}" xmlns:a="${drawNs}" xmlns:r="${relNs}"><c:chart>
${title('Aanvragen per maand')}
<c:plotArea><c:layout/>
<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>
${series(0, 'Aanvragen', 'B', requests, '3F66E6')}
${series(1, 'Afgehandeld', 'C', handled, '0F9D8F')}
<c:axId val="1001"/><c:axId val="1002"/></c:barChart>
<c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${axisTitle('Maand')}<c:crossAx val="1002"/></c:catAx>
<c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${axisTitle('Aantal')}<c:crossAx val="1001"/></c:valAx>
</c:plotArea>
<c:legend><c:legendPos val="b"/></c:legend>
</c:chart></c:chartSpace>`

const lineChart = `${header}
<c:chartSpace xmlns:c="${chartNs}" xmlns:a="${drawNs}" xmlns:r="${relNs}"><c:chart>
${title('Verloop van het jaar')}
<c:plotArea><c:layout/>
<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>
${series(0, 'Aanvragen', 'B', requests, '3F66E6')}
${series(1, 'Afgehandeld', 'C', handled, 'D99A2B')}
<c:marker val="1"/><c:axId val="2001"/><c:axId val="2002"/></c:lineChart>
<c:catAx><c:axId val="2001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${axisTitle('Maand')}<c:crossAx val="2002"/></c:catAx>
<c:valAx><c:axId val="2002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${axisTitle('Aantal')}<c:crossAx val="2001"/></c:valAx>
</c:plotArea>
<c:legend><c:legendPos val="b"/></c:legend>
</c:chart></c:chartSpace>`

const pieChart = `${header}
<c:chartSpace xmlns:c="${chartNs}" xmlns:a="${drawNs}" xmlns:r="${relNs}"><c:chart>
${title('Aanvragen per kanaal')}
<c:plotArea><c:layout/>
<c:pieChart><c:varyColors val="1"/>
<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>Cijfers!$F$1</c:f>${strCache(['Aanvragen'])}</c:strRef></c:tx><c:cat><c:strRef><c:f>Cijfers!$E$2:$E$5</c:f>${strCache(channels.map(([name]) => name))}</c:strRef></c:cat><c:val><c:numRef><c:f>Cijfers!$F$2:$F$5</c:f>${numCache(channels.map(([, value]) => value))}</c:numRef></c:val></c:ser>
</c:pieChart>
</c:plotArea>
<c:legend><c:legendPos val="r"/></c:legend>
</c:chart></c:chartSpace>`

const sheet = `${header}
<worksheet xmlns="${main}" xmlns:r="${relNs}"><sheetData>
<row r="1">${inline('A1', 'Maand')}${inline('B1', 'Aanvragen')}${inline('C1', 'Afgehandeld')}${inline('E1', 'Kanaal')}${inline('F1', 'Aanvragen')}</row>
${months
  .map(
    (month, index) =>
      `<row r="${index + 2}">${inline(`A${index + 2}`, month)}${number(`B${index + 2}`, requests[index])}${number(`C${index + 2}`, handled[index])}</row>`,
  )
  .join('')}
${channels
  .map(([name, value], index) => `<row r="${index + 2}">${inline(`E${index + 2}`, name)}${number(`F${index + 2}`, value)}</row>`)
  .join('')}
</sheetData><drawing r:id="rId1"/></worksheet>`

function inline(ref: string, value: string) {
  return `<c r="${ref}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`
}

function number(ref: string, value: number) {
  return `<c r="${ref}"><v>${value}</v></c>`
}

const contentTypes = `${header}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>
<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>
<Override PartName="/xl/charts/chart3.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>
</Types>`

const rootRels = `${header}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="${relNs}/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

const workbook = `${header}
<workbook xmlns="${main}" xmlns:r="${relNs}"><sheets><sheet name="Cijfers" sheetId="1" r:id="rId1"/></sheets></workbook>`

const workbookRels = `${header}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="${relNs}/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`

const sheetRels = `${header}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="${relNs}/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`

const drawingRels = `${header}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="${relNs}/chart" Target="../charts/chart1.xml"/>
<Relationship Id="rId2" Type="${relNs}/chart" Target="../charts/chart2.xml"/>
<Relationship Id="rId3" Type="${relNs}/chart" Target="../charts/chart3.xml"/>
</Relationships>`

function anchor(id: number, relId: string, name: string, fromRow: number, toRow: number, fromCol: number, toCol: number) {
  return `<xdr:twoCellAnchor><xdr:from><xdr:col>${fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="${escape(name)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${chartNs}"><c:chart xmlns:c="${chartNs}" xmlns:r="${relNs}" r:id="${relId}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`
}

const drawing = `${header}
<xdr:wsDr xmlns:xdr="${xdrNs}" xmlns:a="${drawNs}">
${anchor(2, 'rId1', 'Grafiek 1', 14, 29, 0, 8)}
${anchor(3, 'rId2', 'Grafiek 2', 30, 45, 0, 8)}
${anchor(4, 'rId3', 'Grafiek 3', 14, 29, 9, 16)}
</xdr:wsDr>`

function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}
