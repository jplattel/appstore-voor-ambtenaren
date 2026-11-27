import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'
import { SignatureHelp } from './Help'

bootstrap(<App />, meta, <SignatureHelp />)
