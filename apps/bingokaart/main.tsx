import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { BingoHelp } from './Help'

bootstrap(<App />, meta, <BingoHelp />)
