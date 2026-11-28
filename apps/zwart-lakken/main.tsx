import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { ZwartHelp } from './Help'

bootstrap(<App />, meta, <ZwartHelp />, [{ keys: ['X'], text: 'Lak de selectie' }])
