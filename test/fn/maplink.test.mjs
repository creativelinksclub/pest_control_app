import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const esbuild = createRequire((process.env.TOOLS || '/opt/npm-tools/node_modules') + '/')('esbuild')
const out = await esbuild.build({ entryPoints: [path.join(here, '../../src/lib/maplink.ts')], bundle: true, format: 'esm', write: false })
const { parseMapLink, isShortMapLink } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))
let pass = 0, fail = 0
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : '-> ' + JSON.stringify(got)) }
const P = (lat, lng) => ({ lat, lng })
eq('google @ centre', parseMapLink('https://www.google.com/maps/place/Indiranagar/@12.9784,77.6408,15z/data=x'), P(12.9784, 77.6408))
eq('google exact place marker wins over centre', parseMapLink('https://www.google.com/maps/place/X/@12.97,77.59,17z/data=!3m1!4b1!4m6!3d12.9611!4d77.6387'), P(12.9611, 77.6387))
eq('google ?q=lat,lng', parseMapLink('https://maps.google.com/?q=12.9352,77.6245'), P(12.9352, 77.6245))
eq('google search/?api=1&query=', parseMapLink('https://www.google.com/maps/search/?api=1&query=13.0827%2C80.2707'), P(13.0827, 80.2707))
eq('google dir destination', parseMapLink('https://www.google.com/maps/dir/?api=1&destination=19.076,72.8777'), P(19.076, 72.8777))
eq('osm #map', parseMapLink('https://www.openstreetmap.org/#map=17/28.6139/77.2090'), P(28.6139, 77.209))
eq('osm mlat/mlon', parseMapLink('https://www.openstreetmap.org/?mlat=22.5726&mlon=88.3639#map=16/22.57/88.36'), P(22.5726, 88.3639))
eq('apple ll=', parseMapLink('https://maps.apple.com/?ll=17.385,78.4867&q=Site'), P(17.385, 78.4867))
eq('geo uri', parseMapLink('geo:12.9716,77.5946'), P(12.9716, 77.5946))
eq('plain pair', parseMapLink(' 12.9716, 77.5946 '), P(12.9716, 77.5946))
eq('negative coordinates', parseMapLink('https://www.google.com/maps/@-33.8688,151.2093,12z'), P(-33.8688, 151.2093))
eq('out of range rejected', parseMapLink('123.5, 200.1'), null)
eq('zero,zero rejected', parseMapLink('0,0'), null)
eq('plain text rejected', parseMapLink('near the temple'), null)
eq('empty rejected', parseMapLink('  '), null)
eq('short google link is detected', isShortMapLink('https://maps.app.goo.gl/AbCdEf123'), true)
eq('short google link cannot be parsed', parseMapLink('https://maps.app.goo.gl/AbCdEf123'), null)
eq('full link is not short', isShortMapLink('https://www.google.com/maps/@12.9,77.6,15z'), false)
console.log(`\n${pass}/${pass + fail} map-link checks passed`); process.exit(fail ? 1 : 0)
