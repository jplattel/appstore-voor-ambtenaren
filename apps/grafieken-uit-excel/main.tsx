import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { ExcelHelp } from './Help'

bootstrap(<App />, meta, <ExcelHelp />)
