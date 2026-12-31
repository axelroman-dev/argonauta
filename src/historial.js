// Historial de cada perfil, de todas las páginas ([{ u, t, f: la última visita, en ms }], lo último primero; las de antes del 22 de diciembre de 2026, sin f): el principal en
// ~/.config/argonauta/localhost/historial.json; uno con nombre, en sus datos (comun.datos). Con permisos 600 y sin sync.
// No lo dejan las ventanas aisladas ni --temp (ventana.js). Varios procesos pueden escribir el del principal (uno por cada
// `argo sitio.com`): por eso no se guarda la lista en memoria sino los cambios, y se aplican sobre lo que haya en el disco.
const fs = require('fs'), path = require('path')
const { LOCAL } = require('./perfiles'), { datos, porPerfil } = require('./comun')

const MAX = 1000
const pendientes = new Set() // los save() con algo sin escribir, de todos los perfiles
process.on('exit', () => { for (const f of [...pendientes]) f() })
// Lo que se guarda de una URL: sin #hash ni usuario y clave; '' si no es una página (about:, data:…)
const limpia = u => {
  if (!/^(https?|file):/i.test(u)) return ''
  u = u.replace(/#.*$/, ''); if (!/^\w+:\/\/[^/?]*@/.test(u)) return u
  try { const x = new URL(u); x.username = x.password = ''; return x.href } catch { return '' }
}

// El sitio de una URL, para contar las visitas: el dominio general (mail.google.com y drive.google.com son google.com; con los de
// segundo nivel de un país, como .com.mx o .co.uk, uno más), y en localhost, las IP y los hosts de una palabra, host y puerto: cada
// app en desarrollo es otra. '' si no es una página web
const IP = /^(\d+\.){3}\d+$|^\[.*\]$/, SEGUNDO = /^(com|co|org|net|gob|gov|edu|ac|or|ne|go|mil|nom)$/
const sitio = u => {
  let x; try { x = new URL(u) } catch { return '' }
  if (!/^https?:$/.test(x.protocol) || !x.hostname) return ''
  const h = x.hostname.toLowerCase().replace(/^www\./, ''), l = h.split('.')
  if (IP.test(h) || l.length < 2 || l.at(-1) === 'localhost' || /^127\./.test(h)) return x.host.toLowerCase().replace(/^www\./, '')
  return l.slice(l.length > 2 && l.at(-1).length === 2 && SEGUNDO.test(l.at(-2)) ? -3 : -2).join('.')
}
// Las visitas pesan la mitad cada 14 días (como la «frecencia» de Firefox): lo que se usa esta semana gana a lo que se usó mucho hace meses
const MEDIA = 14 * 864e5
const peso = (v, ahora = Date.now()) => v ? v.s * 0.5 ** ((ahora - v.f) / MEDIA) : 0

module.exports = porPerfil((dir, p) => {
  const HIST = path.join(p ? datos(p) : LOCAL, 'historial.json')
  let cambios = [], timer = null // cada cambio: una función que modifica la lista
  const leer = () => { try { const l = JSON.parse(fs.readFileSync(HIST, 'utf8')); return Array.isArray(l) ? l.filter(x => x && typeof x.u === 'string').map(x => ({ u: x.u, t: String(x.t || ''), ...(x.f > 0 && { f: +x.f }) })) : [] } catch { return [] } }
  const visits = () => { const l = leer(); for (const f of cambios) f(l); return l }
  const save = () => {
    clearTimeout(timer); pendientes.delete(save); if (!cambios.length) return
    const tmp = `${HIST}.${process.pid}.tmp`
    try { const l = visits(); fs.mkdirSync(path.dirname(HIST), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(l), { mode: 0o600 }); fs.renameSync(tmp, HIST) } catch {}
    cambios = []
  }
  const cambiar = f => { cambios.push(f); pendientes.add(save); clearTimeout(timer); timer = setTimeout(save, 1000) } // se agrupan las escrituras

  const remember = (u, t) => { // al navegar y al cambiar el título
    if (!(u = limpia(u))) return; const f = Date.now()
    cambiar(l => {
      const i = l.findIndex(x => x.u === u), x = i >= 0 ? l.splice(i, 1)[0] : { u, t: '' }
      if (t) x.t = t; x.f = f
      l.unshift(x); l.length = Math.min(l.length, MAX)
    })
  }
  const iconos = () => require('./iconos').de(p).limpiar() // sin dejar el ícono de un sitio que se borró
  const forget = u => cambiar(l => { const i = l.findIndex(x => x.u === u); if (i >= 0) l.splice(i, 1) })
  const olvidar = u => { for (const v of require('./buscador').iguales(visits(), u)) forget(v); iconos() } // como se ve en las listas: una búsqueda, con sus repetidas
  // Las visitas por sitio (visitas.json, junto al historial, también 600 y sin sync): { sitio: { s: puntaje, f: la última, u: el origen visitado } }.
  // Como el historial, se guardan los cambios y se aplican sobre el disco (varios procesos)
  const VIS = path.join(path.dirname(HIST), 'visitas.json')
  let cuentas = [], tv = null
  const leerV = () => { try { const o = JSON.parse(fs.readFileSync(VIS, 'utf8')); return o && typeof o === 'object' && !Array.isArray(o) ? o : {} } catch { return {} } }
  const visitas = () => { const o = leerV(); for (const f of cuentas) f(o); return o }
  const saveV = () => {
    clearTimeout(tv); pendientes.delete(saveV); if (!cuentas.length) return
    const tmp = `${VIS}.${process.pid}.tmp`, o = visitas(), ahora = Date.now()
    for (const k of Object.keys(o).sort((a, b) => peso(o[b], ahora) - peso(o[a], ahora)).slice(300)) delete o[k] // los 300 que más pesan
    try { fs.mkdirSync(path.dirname(VIS), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(o), { mode: 0o600 }); fs.renameSync(tmp, VIS) } catch {}
    cuentas = []
  }
  const contar = u => { // llegó a un sitio (desde otro: ventana.js no cuenta las recargas ni las páginas del mismo sitio)
    const k = sitio(u = limpia(u)); if (!k) return
    const f = Date.now(), origen = new URL(u).origin + '/'
    cuentas.push(o => { o[k] = { s: peso(o[k], f) + 1, f, u: origen } }); pendientes.add(saveV); clearTimeout(tv); tv = setTimeout(saveV, 1000)
  }
  // Lo que pesa cada sitio ahora: { sitio: puntaje }, y los que más se visitan, [{ n: sitio, u }], de al menos dos visitas
  const pesos = () => { const o = visitas(), ahora = Date.now(), r = {}; for (const k in o) r[k] = peso(o[k], ahora); return r }
  const masVisitados = (n = 8) => { const o = visitas(), ahora = Date.now(); return Object.keys(o).filter(k => peso(o[k], ahora) >= 1.5).sort((a, b) => peso(o[b], ahora) - peso(o[a], ahora)).slice(0, n).map(k => ({ n: k, u: o[k].u })) }
  const olvidarVarias = us => { // «Borrar estas» de Ajustes › Historial: lo que muestra el filtro, en un solo cambio
    const v = visits(), iguales = require('./buscador').iguales, fuera = new Set(us.flatMap(u => iguales(v, u)))
    cambiar(l => { for (let j = l.length; j--;) if (fuera.has(l[j].u)) l.splice(j, 1) }); iconos()
  }
  const clear = () => { cambiar(l => { l.length = 0 }); save(); cuentas.push(o => { for (const k in o) delete o[k] }); saveV(); iconos() }
  return { HIST, visits, vistas: () => require('./buscador').leidas(visits()), remember, forget, olvidar, olvidarVarias, clear, contar, pesos, masVisitados }
})
module.exports.MAX = MAX; module.exports.sitio = sitio
