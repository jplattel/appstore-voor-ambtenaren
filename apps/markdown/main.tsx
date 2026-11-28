import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { MarkdownHelp } from './Help'

bootstrap(<App />, meta, <MarkdownHelp />, [{ keys: ['Ctrl', 'S'], text: 'Opslaan' }])
