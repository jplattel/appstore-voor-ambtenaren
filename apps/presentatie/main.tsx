import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { PresentatieHelp } from './Help'

bootstrap(<App />, meta, <PresentatieHelp />)
