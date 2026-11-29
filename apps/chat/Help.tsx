import { ExampleButton } from '@shared/_components'

export function ChatHelp() {
  return (
    <>
      <section class="panel">
        <p>
          De sleutel ontstaat op dit apparaat. Berichten gaan versleuteld naar de ander, via servers van Tailscale
          (Tailcat). Daarvoor geldt het fair-use-beleid van Tailscale.
        </p>
        <ol>
          <li>Kies Maak een sleutel en kopieer die.</li>
          <li>De ander plakt de sleutel en kiest Gebruik deze sleutel. Daarna kan die een bericht sturen.</li>
          <li>
            Voor een antwoord maakt de ander ook een sleutel. Het eerste bericht neemt het antwoordadres mee. Of die
            plakt <code>#invite=</code> en de sleutel achter het eigen bestand: dan gaat het hallo vanzelf.
          </li>
          <li>
            Met Gesprek zwart lakken gaat het gesprek als tekst naar Zwart lakken, om namen en nummers eruit te halen
            voordat je het doorgeeft. De bestanden zelf gaan niet mee; hun naam staat wel in de tekst.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> Het vak krijgt een proefzin. Er wordt nog niets verstuurd.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Deel de sleutel alleen met de mensen in het gesprek. Wie de sleutel heeft, kan meeschrijven. Een pad naar dit
        bestand werkt alleen op het apparaat waar het bestand staat. Laat Bewaar deze sleutel uit: een lokaal bestand
        kan die vaak niet bewaren, en elke keer openen maakt dan een nieuwe sleutel. Een microfoon of een gesprek
        werkt niet vanuit een lokaal bestand in Chrome. Bestanden kunnen tot 1,5 MB.
      </p>
      <section class="panel">
        <details>
          <summary>Licentie</summary>
        <p>
          Tailcat, Copyright (c) 2020 Tailscale Inc &amp; contributors. Het programma{' '}
          <code>wasm_exec.js</code>, Copyright 2018 The Go Authors. Beide onder de BSD-3-Clause-licentie.
        </p>
        <p>
          Redistribution and use in source and binary forms, with or without modification, are permitted provided that
          the following conditions are met:
        </p>
        <ol>
          <li>
            Redistributions of source code must retain the above copyright notice, this list of conditions and the
            following disclaimer.
          </li>
          <li>
            Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the
            following disclaimer in the documentation and/or other materials provided with the distribution.
          </li>
          <li>
            Neither the name of the copyright holder nor the names of its contributors may be used to endorse or
            promote products derived from this software without specific prior written permission.
          </li>
        </ol>
        <p>
          THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS “AS IS” AND ANY EXPRESS OR IMPLIED
          WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A
          PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY
          DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
          PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
          CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE
          OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH
          DAMAGE.
        </p>
        </details>
      </section>
    </>
  )
}
