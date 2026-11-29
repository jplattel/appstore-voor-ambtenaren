import { BatchOutputs, ExampleButton, Sidebar, SidebarSection } from '@shared/_components'
import '@shared/base.css'
import { AppSettings, SettingsInfo } from '@shared/AppSettings'
import { BrandHeader } from '@shared/BrandHeader'
import { setExampleFiller } from '@shared/exampleFill'
import { Help } from '@shared/Help'
import { ShortcutList, Shortcuts } from '@shared/Shortcuts'
import { StoreFooter } from '@shared/StoreFooter'
import { ThemeSwitch } from '@shared/ThemeSwitch'
import { useEffect } from 'preact/hooks'
import './guide.css'

export function StyleGuide() {
  useEffect(() => setExampleFiller('guide', () => true), [])
  return (
    <div class="app">
      <main>
        <header class="page-header">
          <h1>Stijlen</h1>
          <p class="lede">Gedeelde interface voor elke app.</p>
          <p class="meta">src/base.css</p>
        </header>
        <div class="page-body">
          <section class="specimen">
            <h2>Palet</h2>
            <ul class="swatches">
              <li><span class="swatch accent" /> Primair <code>--accent</code></li>
              <li><span class="swatch brand" /> Merk <code>--brand</code></li>
              <li><span class="swatch secondary" /> Secundair <code>--secondary</code></li>
              <li><span class="swatch info" /> Info <code>--info</code></li>
              <li><span class="swatch success" /> Geslaagd <code>--success</code></li>
              <li><span class="swatch warning" /> Waarschuwing <code>--warning</code></li>
              <li><span class="swatch error" /> Fout <code>--error</code></li>
              <li><span class="swatch ink" /> Tekst <code>--ink</code></li>
              <li><span class="swatch muted" /> Gedempte tekst <code>--muted</code></li>
              <li><span class="swatch paper" /> Achtergrond <code>--paper</code></li>
              <li><span class="swatch panel" /> Paneel <code>--panel</code></li>
              <li><span class="swatch line" /> Rand <code>--line</code></li>
            </ul>
            <p class="meta">
              De kleuren staan in <code>src/base.css</code> en volgen het systeem, tot iemand de schakelaar in het tandwiel
              gebruikt; die keuze blijft bewaard. Gebruik de variabelen, geen vaste kleuren.
            </p>
          </section>

          <section class="specimen">
            <h2>Merkbalk</h2>
            <p class="meta">
              Elke app en de winkel dragen boven aan de pagina de blauwe balk met het icoon en de naam van de Pilot
              Informatie Autonomie. Hij staat buiten de smalle kolom, zodat hij van rand tot rand loopt.
            </p>
            <BrandHeader />
          </section>

          <section class="specimen">
            <h2>Paginakop</h2>
            <header class="page-header">
              <h1>Titel</h1>
              <p class="lede">Eén zin over wat de app doet.</p>
            </header>
          </section>

          <section class="specimen">
            <h2>Help</h2>
            <header class="page-header">
              <h1>Titel</h1>
              <p class="lede">Eén zin over wat de app doet.</p>
              <div class="page-tools">
                <Help>
                  <section class="panel">
                    <p>
                      <strong>Voorbeeld.</strong> Een kort voorbeeld van het gereedschap.
                    </p>
                    <ExampleButton id="guide" />
                  </section>
                </Help>
              </div>
            </header>
          </section>

          <section class="specimen">
            <h2>Toetsen</h2>
            <p class="meta">
              Elke app opent dit overzicht met <kbd>?</kbd> en sluit het met <kbd>Esc</kbd>. De toetsen van de app staan
              bovenaan, de algemene eronder. Hier staat de lijst los.
            </p>
            <div class="panel">
              <ShortcutList
                rows={[
                  { keys: ['Ctrl', 'Z'], text: 'Een stap terug' },
                  { keys: ['Ctrl', 'Shift', 'Z'], text: 'Een stap vooruit' },
                  { keys: ['?'], text: 'Dit overzicht' },
                  { keys: ['Esc'], text: 'Sluit een venster of paneel' },
                ]}
              />
            </div>
            <p class="meta">
              Een app met eigen toetsen zet er een vraagteken bij, in dezelfde pil als het tandwiel. Hier staat die
              pil los, zonder vaste plek in de hoek. Klikken opent dezelfde lijst.
            </p>
            <div class="corner-demo">
              <div class="corner-actions">
                <Shortcuts
                  extra={[
                    { keys: ['Ctrl', 'Z'], text: 'Een stap terug' },
                    { keys: ['Ctrl', 'Shift', 'Z'], text: 'Een stap vooruit' },
                  ]}
                />
                <AppSettings />
              </div>
            </div>
          </section>

          <section class="specimen">
            <h2>Thema</h2>
            <header class="page-header">
              <h1>Titel</h1>
              <p class="lede">De schakelaar zit in het tandwiel rechtsonder en onthoudt de keuze.</p>
              <div class="page-tools">
                <ThemeSwitch />
              </div>
            </header>
          </section>

          <section class="specimen">
            <h2>Paneel</h2>
            <section class="panel">
              <p>Een vlak met een rand voor het gereedschap zelf.</p>
            </section>
          </section>

          <section class="specimen">
            <h2>Sleepvlak</h2>
            <p class="meta">
              Een vlak waar je een bestand op kunt laten vallen. Zodra de wijzer erboven hangt, licht het op met{' '}
              <code>is-over</code>; zo zie je dat de sleep aankomt voordat je hem loslaat. De hint voor een schermlezer
              staat in <code>sr-only</code>.
            </p>
            <section class="panel dropzone">
              <p>Zet hier een bestand neer, of kies een bestand.</p>
            </section>
            <section class="panel dropzone is-over">
              <p>Laat los om het hier neer te zetten.</p>
            </section>
            <p class="sr-only">Deze regel is alleen voor de schermlezer.</p>
          </section>

          <section class="specimen">
            <h2>Vastgelopen</h2>
            <p class="meta">
              Deze kaart vangt een fout tijdens het tekenen op, zodat de pagina niet leeg achterblijft. De titel en de
              voettekst blijven staan.
            </p>
            <section class="panel app-crash">
              <h2>De app liep vast</h2>
              <p>Er ging iets mis bij het verwerken van dit bestand. Kies een ander bestand of herlaad de pagina.</p>
              <p class="actions">
                <button type="button">Probeer opnieuw</button>
                <button type="button" class="secondary">
                  Herlaad de pagina
                </button>
              </p>
            </section>
          </section>

          <section class="specimen">
            <h2>Zijbalk</h2>
            <p class="meta">
              Een kolom met gegroepeerde bediening naast het werkvlak. Op brede schermen blijft hij in beeld en scrolt
              hij apart; onder 48rem zakt hij onder het werkvlak. Zet hem in een <code>sidebar-layout</code> naast een
              <code>sidebar-main</code>.
            </p>
            <div class="sidebar-layout">
              <div class="sidebar-main">
                <section class="panel">
                  <p>Het werkvlak. Hier staat de foto, de pagina of het document.</p>
                </section>
              </div>
              <Sidebar title="Bewerken" description="De bediening staat naast het werkvlak.">
                <SidebarSection title="Afdekken">
                  <div class="actions" role="group" aria-label="Voorbeeld van een keuze">
                    <button type="button">Vervagen</button>
                    <button type="button" class="secondary">
                      Zwart
                    </button>
                  </div>
                  <label class="field">
                    Sterkte
                    <input type="range" min={2} max={30} value={12} />
                  </label>
                </SidebarSection>
                <SidebarSection title="Formaat" description="Een korte toelichting per groep.">
                  <div class="actions" role="group" aria-label="Voorbeeld van draaien">
                    <button type="button" class="secondary">
                      Linksom
                    </button>
                    <button type="button" class="secondary">
                      Rechtsom
                    </button>
                  </div>
                  <label class="field">
                    Breedte
                    <input type="number" value={480} />
                  </label>
                </SidebarSection>
                <SidebarSection title="Opslaan als">
                  <div class="actions">
                    <button type="button">Opslaan</button>
                    <button type="button" class="secondary">
                      Herstel
                    </button>
                  </div>
                </SidebarSection>
              </Sidebar>
            </div>
          </section>

          <section class="specimen">
            <h2>Stapel</h2>
            <div class="stack">
              <section class="panel">
                <p>Eerste vlak.</p>
              </section>
              <section class="panel">
                <p>Tweede vlak, met dezelfde tussenruimte als in de apps.</p>
              </section>
            </div>
          </section>

          <section class="specimen">
            <h2>Velden</h2>
            <div class="panel">
              <label class="field">
                Label
                <input type="text" value="Tekst" />
              </label>
              <label class="field">
                Notities
                <textarea rows={3}>Een paar regels tekst.</textarea>
              </label>
              <label class="field">
                Keuze
                <select>
                  <option>Eerste</option>
                  <option>Tweede</option>
                </select>
              </label>
            </div>
          </section>

          <section class="specimen">
            <h2>Knop</h2>
            <p class="actions">
              <button type="button">Primair</button>
              <button class="secondary" type="button">Secundair</button>
              <a class="button" href="#button">
                Koppeling
              </a>
            </p>
          </section>

          <section class="specimen">
            <h2>Focus</h2>
            <p>Met Tab komt er een ring om het onderdeel dat je kiest. Hier staat de ring vast aan, zodat je hem ziet.</p>
            <p class="actions">
              <button class="focus-demo" type="button">Primair met ring</button>
              <button class="secondary focus-demo" type="button">Secundair met ring</button>
              <input class="focus-demo" type="text" value="Veld met ring" />
            </p>
          </section>

          <section class="specimen" id="button">
            <h2>Status</h2>
            <p class="status info">Info. Het bestand is van dit apparaat gelezen.</p>
            <p class="status success">Gelukt. Het resultaat is klaar.</p>
            <p class="status warning">Let op. Controleer de getallen voor je verdergaat.</p>
            <p class="status error">Fout. Kon het bestand niet lezen.</p>
            <p class="error">Een korte fout onder andere tekst.</p>
          </section>

          <section class="specimen">
            <h2>Reeks</h2>
            <p class="meta">
              De uitkomsten van meerdere bestanden die met dezelfde instellingen zijn verwerkt. Elk bestand is los te
              bewaren; bij meer dan één komt er een zip bij.
            </p>
            <div class="panel">
              <BatchOutputs
                total={3}
                busy={false}
                zipName="voorbeeld.zip"
                results={[
                  { name: 'foto-1.png', blob: new Blob(['een']) },
                  { name: 'foto-2.png', blob: new Blob(['twee']) },
                ]}
                failures={[{ name: 'foto-3.gif', message: 'Kon de afbeelding niet lezen.' }]}
              />
            </div>
          </section>

          <section class="specimen">
            <h2>Voettekst</h2>
            <StoreFooter />
          </section>

          <section class="specimen">
            <h2>Instellingen</h2>
            <p class="meta">
              Het tandwiel rechtsonder opent dit paneel. Hier staat het los, zonder vaste plek in de hoek.
            </p>
            <div class="settings-demo">
              <AppSettings />
              <div class="panel">
                <SettingsInfo meta={{ stage: 'beta', version: '2.0.0', contributors: ['Voorbeeld'] }} />
              </div>
            </div>
          </section>

          <section class="specimen">
            <h2>Koppeling en code</h2>
            <p>
              Een <a href="#button">tekstkoppeling</a> staat naast <code>panel</code>.
            </p>
          </section>
        </div>
      </main>
      <StoreFooter />
    </div>
  )
}
