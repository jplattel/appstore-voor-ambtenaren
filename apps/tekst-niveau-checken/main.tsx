import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { TextHelp } from './Help'

bootstrap(<App />, meta, <TextHelp />)
