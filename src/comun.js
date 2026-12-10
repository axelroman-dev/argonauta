// Rutas y utilidades compartidas por la parte de Electron.
const { app } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path')

const DIR = path.join(app.getPath('appData'), 'argonauta') // ~/.config/argonauta
// Perfil temporal (todo menos localhost): userData y las sesiones de las páginas, en /tmp/argonauta-<pid> (se borra al salir)
const TMP = path.join(os.tmpdir(), `argonauta-${process.pid}`)

const rm = d => { try { fs.rmSync(d, { recursive: true, force: true }) } catch {} }
const wait = ms => new Promise(r => setTimeout(r, ms))
const home = p => p.replace(os.homedir(), '~')
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

// "localhost:5173" -> "http://localhost:5173"; "github.com" -> "https://github.com"; con esquema, tal cual
const fix = u => /^[a-z][\w+.-]*:(\/\/|\D)/i.test(u) ? u
  : (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u) ? 'http://' : 'https://') + u
const local = u => /^https?:\/\/(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])(:\d+)?([/?#]|$)/i.test(u)
const persist = u => !process.argv.includes('--temp') && local(u) // va al perfil persistente de localhost

const lanIp = () => { // IPv4 de la red local (se prefieren las privadas; sin Docker, VPN ni puentes)
  const all = Object.entries(os.networkInterfaces()).filter(([n]) => !/^(lo|docker|br-|veth|virbr|tun|tap|wg)/.test(n))
    .flatMap(([, l]) => l).filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address)
  return all.find(a => /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a)) || all[0]
}

// Las ventanas abiertas (una entrada por ventana: { paint(force), reload(origen) }) y open(), que define ventana.js:
// los perfiles la necesitan para abrir las URLs que llegan por el socket, sin depender de ventana.js.
const wins = new Set()
const abrir = { open: null }

module.exports = { DIR, TMP, rm, wait, home, esc, fix, local, persist, lanIp, wins, abrir }
