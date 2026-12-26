import {library} from "./library.js"
import {TerminalSession,Disconnected} from './vendor/src/session/index.js'
import {runApp} from './vendor/src/runtime/index.js'
import {stdioTransport} from './vendor/src/transport/stdio.js'
import {reader} from './reader.js'
const terminal=stdioTransport()
try{
  await runApp(new TerminalSession(terminal),reader,{library:await library()})
}catch(e){if(!(e instanceof Disconnected))throw e}
finally{terminal.close()}
