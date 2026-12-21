// El servidor: `bun src/index.js`. PORT (8787), DATA (./data). Solo por https: con TLS_CERT y TLS_KEY (archivos PEM), o detrás de
// un proxy con TRUST_PROXY=1 (la IP y el protocolo, de X-Forwarded-For y X-Forwarded-Proto). Sin ninguno, solo desde esta máquina
import { abrir } from './datos.js'
import { crear } from './app.js'
import paquete from '../package.json'

const { TLS_CERT, TLS_KEY } = process.env, proxy = process.env.TRUST_PROXY === '1'
if (!TLS_CERT !== !TLS_KEY) { console.error('TLS_CERT and TLS_KEY go together'); process.exit(1) }
const tls = TLS_CERT ? { cert: Bun.file(TLS_CERT), key: Bun.file(TLS_KEY) } : undefined
const ultimo = (req, h) => req.headers.get(h)?.split(',').at(-1).trim() // lo que puso el proxy más cercano
const AQUI = /^(127\.|::1$|::ffff:127\.)/
const db = abrir(process.env.DATA || './data'), app = crear(db, { version: paquete.version })
const srv = Bun.serve({
  port: process.env.PORT ?? 8787, hostname: process.env.HOST || '0.0.0.0', maxRequestBodySize: 11 << 20, tls,
  fetch: (req, s) => {
    const ip = s.requestIP(req)?.address || ''
    return app.fetch(req, { ip: (proxy && ultimo(req, 'x-forwarded-for')) || ip, seguro: !!tls || (proxy ? ultimo(req, 'x-forwarded-proto') === 'https' : AQUI.test(ip)) })
  },
})
console.log(`argonauta-server ${paquete.version} on port ${srv.port}`)
if (!tls && !proxy) console.log('No HTTPS: only this machine can sync. Set TRUST_PROXY=1 behind an HTTPS proxy, or TLS_CERT and TLS_KEY')
const inv = db.primera(); if (inv) console.log(`No accounts yet. Invite code for the first one (valid 7 days): ${inv}`)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await srv.stop(); db.cerrar(); process.exit(0) })
