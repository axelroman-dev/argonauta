// Bloqueador de anuncios y rastreadores, propio (diciembre de 2026): uBlock Origin y uBO Lite no funcionan en Electron 45
// (probado: al primero le faltan webNavigation y contextMenus y no bloquea; el segundo se cae sin chrome.commands, y
// declarativeNetRequest no existe). Como Brave: las listas EasyList y EasyPrivacy, de las que se toman las reglas por dominio
// (||dominio^, la mayoría) y se cortan las peticiones a esos dominios en onBeforeRequest de cada sesión.
// - Nunca la página principal (lo que se pidió abrir) ni nada en localhost o una IP privada: es una herramienta de desarrollo.
// - Un dominio con alguna excepción (@@) no se bloquea: mejor dejar pasar uno que romper un sitio.
// - Sin los filtros cosméticos (ocultar huecos dentro de la página).
// - Las listas son datos (no se ejecuta nada de ellas), por https, en bloqueador.json de la máquina, sin sync; se renuevan cada 24 h.
// ajustes.json (de la máquina) → bloqueador: { on (sin la clave, encendido), permitidos: [sitio] }: los sitios donde no se bloquea.
const fs = require('fs'), path = require('path')
const { DIR, local } = require('./comun'), ajustes = require('./ajustes')

const LISTAS = () => process.env.ARGONAUTA_LISTAS ? process.env.ARGONAUTA_LISTAS.split(' ')
  : ['https://easylist.to/easylist/easylist.txt', 'https://easylist.to/easylist/easyprivacy.txt']
const F = () => path.join(DIR, 'bloqueador.json'), DIA = 864e5
const sitio = u => require('./historial').sitio(u)

// Las reglas que se usan: ||dominio^ sin opciones, o solo con tipos de recurso y third-party (entonces solo desde otro sitio).
// Las de una ruta (||x.com/ads), las de ciertos sitios ($domain=), las de la misma página ($~third-party) y las raras, no.
const TIPOS = new Set(['script', 'image', 'stylesheet', 'xmlhttprequest', 'subdocument', 'media', 'font', 'ping', 'object', 'websocket', 'other', 'third-party', '3p', 'all'])
const compilar = texto => {
  const todos = new Map(), excep = new Set() // dominio -> 1 (siempre), 3 (solo de otro sitio) o 0 (tiene una excepción)
  for (const l of texto.split(/\r?\n/)) {
    const m = /^(@@)?\|\|([a-z0-9][a-z0-9.-]*\.[a-z]{2,})\^(?:\$(.*))?$/.exec(l.trim()); if (!m) continue
    const [, ex, d, ops = ''] = m
    if (ex) { excep.add(d); continue }
    const o = ops ? ops.split(',') : []
    if (!o.every(x => TIPOS.has(x.replace(/^~/, '')) && !/^~(third-party|3p)$/.test(x))) continue
    const tp = o.some(x => x === 'third-party' || x === '3p') ? 3 : 1
    todos.set(d, Math.min(todos.get(d) || tp, tp))
  }
  for (const d of excep) todos.set(d, 0) // 0: no se bloquea, ni sus subdominios (aunque un padre esté en la lista)
  return Object.fromEntries(todos)
}

let reglas = new Map(), info = { n: 0, fecha: 0, error: '' }
const cargar = () => {
  try { const o = JSON.parse(fs.readFileSync(F(), 'utf8')); reglas = new Map(Object.entries(o.reglas || {})); info = { n: [...reglas.values()].filter(Boolean).length, fecha: o.fecha || 0, error: o.error || '' } }
  catch { reglas = new Map(); info = { n: 0, fecha: 0, error: '' } }
}
let bajando = null
const actualizar = (forzar = false) => bajando || (bajando = (async () => {
  if (!forzar && Date.now() - info.fecha < DIA) return
  try {
    const textos = await Promise.all(LISTAS().map(async u => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${new URL(u).host}: ${r.status}`); return r.text() }))
    const r = compilar(textos.join('\n')); if (Object.values(r).filter(Boolean).length < 10) throw new Error('lista vacía')
    const tmp = F() + '.tmp'; fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(tmp, JSON.stringify({ fecha: Date.now(), reglas: r })); fs.renameSync(tmp, F())
  } catch (e) { // se queda con la que tenía; vuelve a intentar la próxima vez
    try { const o = fs.existsSync(F()) ? JSON.parse(fs.readFileSync(F(), 'utf8')) : { reglas: {} }; fs.writeFileSync(F(), JSON.stringify({ ...o, error: e.message })) } catch {}
  } finally { cargar(); bajando = null }
})())

const cfg = () => ajustes.prefs.bloqueador || {}
const activo = () => cfg().on !== false
const permitidos = () => Array.isArray(cfg().permitidos) ? cfg().permitidos : []
const permitido = u => permitidos().includes(sitio(u))
const encender = on => { ajustes.save({ bloqueador: { ...cfg(), on: on ? undefined : false } }); if (on) actualizar() }
const permitir = (u, si) => { const s = sitio(u); if (!s) return; const l = permitidos().filter(x => x !== s); ajustes.save({ bloqueador: { ...cfg(), permitidos: si ? [...l, s] : l } }) }
const quitarPermitido = s => ajustes.save({ bloqueador: { ...cfg(), permitidos: permitidos().filter(x => x !== s) } })

const PRIVADA = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?f[cd])/
const regla = host => { // el dominio o uno de sus padres (ads.x.doubleclick.net → doubleclick.net)
  for (let h = host; h.includes('.'); h = h.slice(h.indexOf('.') + 1)) { const r = reglas.get(h); if (r !== undefined) return r } // el más cercano manda
  return 0
}
// ¿Se corta esta petición de esta página?
const corta = (url, pagina) => {
  if (!activo() || !info.n || !/^(https?|wss?):/.test(url) || !/^https?:/.test(pagina || '')) return false
  if (local(pagina) || PRIVADA.test(new URL(pagina).hostname) || permitido(pagina)) return false
  let h; try { h = new URL(url).hostname.toLowerCase() } catch { return false }
  if (local(url.replace(/^ws/, 'http')) || PRIVADA.test(h)) return false
  const r = regla(h); return r === 1 || (r === 3 && sitio(url.replace(/^ws/, 'http')) !== sitio(pagina))
}

// Cuántas cortó en la página de cada webContents, y de qué dominios (se reinicia al navegar). alCortar: quien quiere saberlo
// (la ventana repinta el botón de la barra y la tarjeta), con el id del webContents
const cuenta = new Map(), porHost = new Map(), alCortar = new Set()
const contadas = id => cuenta.get(id) || 0
const dominios = id => [...(porHost.get(id) || [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) // [[host, n]], los que más primero
const avisar = id => { for (const f of alCortar) try { f(id) } catch {} }
const vistas = new WeakSet()
const vigilar = ses => {
  if (vistas.has(ses)) return; vistas.add(ses)
  ses.webRequest.onBeforeRequest((d, cb) => {
    if (d.resourceType === 'mainFrame') { if (cuenta.delete(d.webContentsId)) porHost.delete(d.webContentsId), avisar(d.webContentsId); return cb({}) }
    let pagina = ''; try { pagina = d.webContents?.getURL() || '' } catch {}
    if (!corta(d.url, pagina)) return cb({})
    const id = d.webContentsId, h = new URL(d.url).hostname, m = porHost.get(id) || new Map()
    cuenta.set(id, contadas(id) + 1); m.set(h, (m.get(h) || 0) + 1); porHost.set(id, m); cb({ cancel: true }); avisar(id)
  })
}

cargar()
const empezar = () => { if (activo() && !process.env.ARGONAUTA_SIN_LISTAS) setTimeout(() => actualizar(), 8000).unref() } // al arrancar, sin demorar la primera ventana
// Lo que se ve de una página: si aplica (no en localhost, una IP privada ni fuera de http), si está permitida, lo cortado y de dónde
const estado = (id, u) => {
  let aplica = /^https?:/.test(u || ''); try { aplica = aplica && !local(u) && !PRIVADA.test(new URL(u).hostname) } catch { aplica = false }
  return { aplica, on: activo(), permitido: aplica && permitido(u), sitio: aplica ? sitio(u) : '', n: contadas(id), hosts: dominios(id) }
}
module.exports = { estado, dominios, alCortar, compilar, cargar, actualizar, activo, encender, permitidos, permitido, permitir, quitarPermitido, corta, vigilar, contadas, info: () => ({ ...info, on: activo(), permitidos: permitidos() }), empezar, F }
