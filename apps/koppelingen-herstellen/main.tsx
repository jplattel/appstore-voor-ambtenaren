import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { LinksHelp } from './Help'

bootstrap(<App />, meta, <LinksHelp />)
