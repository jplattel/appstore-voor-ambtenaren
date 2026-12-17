# De tekstlaag van een gelakte PDF

Ontwerp voor het lakken van tekst *in* de content stream van een PDF, zodat de
tekstlaag van de pagina origineel blijft in plaats van een afbeelding te worden.
Dit document beschrijft wat er al staat, wat er nog komt en waar de grens ligt.

## Wat er nu staat

| onderdeel | gedrag |
| --- | --- |
| A | Een pagina zonder balk wordt met `copyPages` ongewijzigd overgenomen: content stream, lettertypen, links en tekstlaag blijven zoals ze waren. |
| B | Een pagina met een balk wordt een afbeelding. De behouden tekens gaan mee als onzichtbare tekstlaag (rendermodus 3), zodat zoeken en kopiëren blijven werken voor alles wat niet gelakt is. |
| 0 | De glyph-tracker slaat tekens over die PDF.js niet tekent (`isInFont === false`, bijvoorbeeld een spatie die uit de subset is weggelaten). Zonder die stap weigerde de export elk normaal document. |

B is veilig maar niet mooi: de tekstlaag van een gelakte pagina is een
reconstructie (positie per cluster, Helvetica-metrieken, geen tags, geen
leesvolgorde-garantie) en de pagina is een bitmap.

## Wat C toevoegt

C lakst in de pagina zelf: de geselecteerde glyphs worden uit de content stream
verwijderd en de balken worden vector-rechthoeken. De pagina blijft het
originele pagina-object, dus tekstlaag, lettertypen, afbeeldingen, links,
formuliervelden en metadata blijven wat ze waren.

C is **geen** algemene PDF-editor. Het is een smalle, per pagina te controleren
operatie met een fallback naar B.

### De veiligheidseigenschap

Nu zegt de export tegen de gebruiker: *"de gelakte tekst staat niet meer in het
bestand"*. Die belofte hangt aan twee invarianten die na het opslaan opnieuw
worden gecontroleerd:

1. **Tekst**: de tekst die uit het exportbestand komt is precies de tekst van de
   bron, min de glyphs die we hebben verwijderd. Geen teken meer, geen teken
   minder.
2. **Beeld**: het gerenderde exportbestand is buiten de balken pixelgelijk aan
   de bron, en binnen de balken ondoorzichtig zwart.

Faalt een van beide op een pagina, dan valt die pagina terug op B. C mag nooit
"waarschijnlijk goed" zijn.

## Pijplijn

0. **Kiezen** — staat er op deze pagina een balk? Nee: kopiëren (A). Ja: verder.
1. **Lezen** — `/Contents` (stream of array), decoderen (`decodePDFRawStream`),
   en later terugschrijven met `context.flateStream`.
2. **Tokeniseren** — strings, hex-strings, namen, getallen, arrays, dicts,
   reacties en inline images (`BI … ID <binair> … EI`). Elke token houdt zijn
   byte-offset, zodat een wijziging een splice is en geen herdruk. De tokens
   bedekken de invoer precies: achter elkaar geplakt geven ze het origineel.
3. **Lettertypen** — breedtes (`/Widths` + `/FirstChar` + `/MissingWidth`, of
   `/W` + `/DW` voor CID) en tekens (`/ToUnicode`-CMap, of `/Encoding` +
   `/Differences` voor simple fonts).
4. **Glyphs** — een tekst-state-machine over de operators (`Tf`, `Td`, `TD`,
   `Tm`, `T*`, `TL`, `Tc`, `Tw`, `Tz`, `Ts`, `Tj`, `TJ`, `'`, `"`) die per
   glyph de oorsprong in user space en de advance berekent:
   `advance = width/1000 · fontSize + charSpacing + (spatie ? wordSpacing : 0)`.
5. **Uitlijnen** — de glyph-rij van onze eigen motor moet teken voor teken
   overeenkomen met wat PDF.js uit dezelfde pagina haalt (dat is de tekst die
   de gebruiker ziet en selecteert). Elke afwijking → B.
6. **Herschrijven** — geselecteerde glyphs weghalen. Staat elke glyph op zijn
   eigen `Td` (zoals Chromium print), dan is weghalen genoeg; in een `TJ`-array
   wordt de code vervangen door een sprong met dezelfde breedte, zodat de rest
   niet verschuift. De hele stream wordt in `q … Q` gezet zodat resterende
   state de balken niet kan beïnvloeden.
7. **Balken** — `page.drawRectangle` per vak, zwart, Vector.
8. **Controleren** — de twee invarianten hierboven, op de bytes die
   gedownload worden.

## Modules

| bestand | inhoud | fase |
| --- | --- | --- |
| `pdf-content.ts` | tokenizer, operator-groepering, content streams lezen/schrijven | 1, klaar |
| `pdf-text.ts` | breedtes, CMaps, tekst-state-machine → glyphs met positie en teken | 2, klaar |
| `pdf-redact.ts` | uitlijnen op de app-tekst, herschrijven, balken, poorten | 3, klaar |
| `pdf.ts` | orkestratie: per pagina C proberen, anders B; controle na opslaan | 3, klaar |

### Wat de motor nu oplevert

`readPageText(pdf, pagina)` geeft per glyph het teken, de oorsprong in user
space (rise inbegrepen), de visuele breedte, de zetting-afstand, de effectieve
fontgrootte, de horizontale schaal en de tekstmatrix, plus `blockers`. Op de
Chromium-fixture en op een `TJ`-fixture met `Tc`, `Tw`, `Tz`, `'` en `"`
komen positie, transform en glyph-breedte overeen met PDF.js (0,5 pt voor
posities, 0,02 op de breedte in duizendsten van een em).

Twee dingen die daarbij bleken:

- **De item-breedte van PDF.js is geen betrouwbare maat.** PDF.js verdeelt tekst
  in items op basis van witruimte-heuristiek en zet soms een spatie tussen twee
  items waar geen glyph voor is. De vergelijking gaat daarom per glyph tegen de
  operator-list, niet per tekst-item.
- **Standaard-14 lettertypen hebben vaak geen `/Widths`.** Hun breedtes zitten in
  de viewer. Zo'n pagina krijgt de blocker `font-without-widths` en wordt
  geschilderd; de tekst wordt wel gewoon uitgelezen.

Blockers die de motor nu meldt: `form-xobject`, `actual-text`,
`font-without-widths`. Een lettertype dat helemaal niet te modelleren is
(Type3, een onbekende CMap, geen teken-mapping) laat `readPageText` falen met
een `ContentError`; de aanroeper valt dan terug op schilderen.

## Poorten: wanneer een pagina niet in aanmerking komt

| situatie | waarom | gevolg |
| --- | --- | --- |
| tekst uit een `Form`-XObject dat op de pagina wordt getekend | die glyphs staan niet in de stream van de pagina zelf | B |
| `Type3`-lettertype | glyph-procedures kunnen zelf tekst tekenen | B |
| `/ActualText`, `/Alt` of `/RC` over een te lakken glyph | extractie gebruikt die tekst, dus glyphs weghalen verbergt niets | B |
| verticale tekst (`WMode 1`) of RTL | andere advance-berekening | B |
| filter buiten none/Flate, of versleutelde stream | niet betrouwbaar te ontleden | B |
| stream ontleedt niet schoon | onbekend | B |
| `/Annots` of veld met de te lakken waarde | zelfde regel als nu | B (of weigeren) |
| lettertype zonder breedtes of zonder teken-mapping | positie onbekend | B |

De poorten worden per pagina geëvalueerd en geteld; de app laat zien hoeveel
pagina's als afbeelding zijn opgeslagen.

## Tests

Bestaande fixtures: pdf-lib met standaardlettertypen, en `printed-pdf.ts` (echte
Chromium-print: Type0/Identity-H, ingebedde subset zonder spatieglyph, `/W`,
`/ToUnicode`, twee pagina's). Nodig erbij:

- `TJ` met `Tc`/`Tw`/`Tz` (Word-achtig);
- `'` en `"` operators;
- een pagina met tekst in een `Form`-XObject → moet B worden;
- `/ActualText` over de te lakken tekst → moet B worden;
- een pagina met een inline image (tokenizer);
- een subset-lettertype met een ligatuur (`ﬁ`) → tekenreeks blijft kloppen.

## Fasen

1. **Tokenizer** — `pdf-content.ts` + tests. Acceptatie: round-trip is
   bytegelijk op de echte fixture, en operators (`BT`, `Tf`, `Tm`, `Tj`, `Td`)
   komen er in de juiste volgorde uit. Geen gedragswijziging in de app.
2. **Lettertypen en state machine** — `pdf-text.ts` + tests. Acceptatie: de
   berekende glyph-vakken komen overeen met de `transform` en `width` van
   PDF.js' tekst-items op de fixture, binnen een halve punt.
3. **Herschrijven en balken** — `pdf-redact.ts` + poorten + de twee controles,
   met B als fallback. Acceptatie: op de fixture is de tekstlaag na export
   gelijk aan de bron min de gelakte tekens, is het beeld buiten de balken
   pixelgelijk, en blijven links op de pagina werken.

### Wat C nu doet

Per pagina met een balk probeert `pdf.ts` eerst C:

1. `readPageText` leest de pagina; de glyph-rij wordt teken voor teken gelijkgelegd
   aan de tekst die de gebruiker selecteerde. Elke afwijking → B.
2. De gekozen glyphs worden per string-token verzameld. In de stream wordt de
   token vervangen door hex-strings met daartussen een sprong met dezelfde
   breedte (`TJ`-getal), zodat de volgende tekens niet verschuiven. Een `Tj`
   wordt `[...] TJ`; bij `'` komt er `T*` voor de array; `"` wordt geweigerd.
3. De hele stream gaat tussen `q` en `Q`, en daarna worden de balken als
   `re`/`f` toegevoegd, zodat resterende state ze niet kan beïnvloeden.
4. De pagina wordt als *kopie* in het exportbestand gezet (zo blijven bijlagen
   en metadata buiten het resultaat) en de content stream wordt vervangen.
5. Omdat pdf-lib ook objecten opslaat waarnaar niets meer verwijst, worden de
   pagina's daarna nog één keer naar een leeg document gekopieerd. De oude
   contentstream met de gelakte tekst komt zo niet in het bestand terecht.

De balken zijn 8% breder dan de advance-box van de glyphs: inkt kan links van
de oorsprong steken (de J in de fixture doet dat) en dan zou de beeldcontrole
inkt buiten de balk vinden.

### Controle na het opslaan

Voor een herschreven pagina wordt het exportbestand opnieuw geopend en:

- moet de tekst gelijk zijn aan de bron min precies de verwijderde glyphs;
- mag het bestand geen niet-gerefereerde objecten bevatten, zodat een oude
  contentstream met de gelakte tekst er niet in kan achterblijven;
- wordt de pagina twee keer gerenderd (bron en export) en pixel voor pixel
  vergeleken: buiten de balken identiek, binnen de balken ondoorzichtig zwart.

Die tweede controle is ook het bewijs dat elke verwijderde glyph onder een balk
ligt. Faalt een van beide, dan wordt de pagina alsnog geschilderd; de app meldt
hoeveel pagina's dat waren.

## Buiten scope

- Geen algemene PDF-parser: alleen wat een pagina-content-stream nodig heeft.
- Geen tekst opnieuw zetten, geen font-subsetting, geen CID-hercodering.
- Geen verticale of RTL-tekst, geen Type3, geen `ActualText`.
- Geen wijzigingen aan `/Info`, XMP, `/Names` of bijlagen: die worden nu al niet
  overgenomen.

## Risico's

- **Twee motoren moeten het eens zijn.** Onze state machine en PDF.js' extractie
  zijn onafhankelijk; weigeren bij verschil is de enige veilige houding, en dat
  kost gebruikers een fallback naar een afbeelding.
- **Onderhoud.** Een tokenizer en CMap-parser zijn blijvende oppervlakken. Ze
  staan daarom los, met eigen tests, en zonder afhankelijkheid van pdf.js.
- **Schijnzekerheid.** Zonder de beeldcontrole is C niet te vertrouwen; die
  controle is geen luxe maar deel van de functie.
