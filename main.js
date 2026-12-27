import {launch,options} from './local-host.js'
import {library} from "./library.js"
import {reader} from './reader.js'
const settings=options(process.argv.slice(2))
await launch(reader,{library:await library(settings.args)},settings)
