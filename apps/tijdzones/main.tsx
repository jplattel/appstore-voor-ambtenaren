import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { TimezonesHelp } from './Help'

bootstrap(<App />, meta, <TimezonesHelp />)
