import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { ChatHelp } from './Help'

bootstrap(<App />, meta, <ChatHelp />)
