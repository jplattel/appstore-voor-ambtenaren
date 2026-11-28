import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { DrawHelp } from './Help'

bootstrap(<App />, meta, <DrawHelp />, [
  { keys: ['Ctrl', 'Z'], text: 'Een stap terug' },
  { keys: ['Ctrl', 'Shift', 'Z'], text: 'Een stap vooruit' },
  { keys: ['Ctrl', 'Y'], text: 'Ook een stap vooruit' },
])
