import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { StatsHelp } from './Help'

bootstrap(<App />, meta, <StatsHelp />)
