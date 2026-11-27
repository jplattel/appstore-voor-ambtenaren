import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { ShrinkHelp } from './Help'

bootstrap(<App />, meta, <ShrinkHelp />)
