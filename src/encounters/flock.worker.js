import {flockParts} from './flock-parts.js'

const {parts,transfer}=flockParts()
self.postMessage(parts,transfer)
