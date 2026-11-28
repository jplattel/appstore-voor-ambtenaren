import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { EditHelp } from './Help'

bootstrap(<App />, meta, <EditHelp />, [
  { keys: ['Ctrl', 'Z'], text: 'Een stap terug' },
  { keys: ['Ctrl', 'Shift', 'Z'], text: 'Een stap vooruit' },
])
