import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { TimersHelp } from './Help'

bootstrap(<App />, meta, <TimersHelp />, [{ keys: ['F'], text: 'Groot scherm aan of uit' }])
