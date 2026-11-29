import { Component, type ComponentChildren, type ErrorInfo } from 'preact'

type Props = { children: ComponentChildren }
type State = { failed: boolean; message: string }

/* Een fout in een app mag niet de hele pagina leegmaken. Zonder deze grens
   laat een kapot bestand een wit vlak achter, zonder titel, zonder uitleg en
   zonder weg terug. De grens houdt de kop en de voettekst staan en biedt twee
   uitwegen: opnieuw proberen of herladen.

   Wat hier wordt opgevangen is een fout tijdens het tekenen. Fouten in een
   netwerk- of bestandsactie loopt elke app zelf al af met een melding. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, message: '' }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // De console is voor wie het bestand nakijkt; de bezoeker ziet de kaart.
    console.error('De app liep vast.', error, info)
    this.setState({ failed: true, message: error.message })
  }

  private reset = () => {
    this.setState({ failed: false, message: '' })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section class="panel app-crash" role="alert">
        <h2>De app liep vast</h2>
        <p>
          Er ging iets mis bij het verwerken van dit bestand. Probeer het opnieuw; ging het mis bij het openen van
          een bestand, kies dan een ander bestand.
        </p>
        {this.state.message ? <p class="meta">{this.state.message}</p> : null}
        <p class="actions">
          <button type="button" onClick={this.reset}>
            Probeer opnieuw
          </button>
          <button type="button" class="secondary" onClick={() => window.location.reload()}>
            Herlaad de pagina
          </button>
        </p>
        <p class="meta">Je gegevens zijn niet verstuurd. Alles bleef op dit apparaat.</p>
      </section>
    )
  }
}
