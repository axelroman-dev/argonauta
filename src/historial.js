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
  const clear = () => { cambiar(l => { l.length = 0 }); save(); iconos() }
  return { HIST, visits, vistas: () => require('./buscador').leidas(visits()), remember, forget, olvidar, clear }
})
module.exports.MAX = MAX
