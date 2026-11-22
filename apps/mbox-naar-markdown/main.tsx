import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { MboxHelp } from './Help'

bootstrap(<App />, meta, <MboxHelp />)
