// Permisos de los sitios externos (localhost recibe todos): cámara, micrófono, ubicación, notificaciones y leer el
// portapapeles se preguntan con chips en la barra («Permitir» / «No»), solo con https. Lo demás se niega, como siempre.
// La respuesta vale para esa sesión hasta cerrar argonauta; en un perfil con nombre, lo permitido se guarda (permisos en su
// ajustes.json, sin sync). ⓘ los muestra y los olvida. perfiles.js conecta cada sesión; ventana.js crea las preguntas
// de cada ventana con su contexto x (wc, paintTitle).
const { t } = require('./idioma'), { local, wins } = require('./comun'), ajustes = require('./ajustes')

// display-capture: qué pantalla se comparte lo elige el usuario cada vez (compartir.js)
const SAFE = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'display-capture'])
const NOMBRES = { camara: t('cámara'), microfono: t('micrófono'), ubicacion: t('ubicación'), notificaciones: t('notificaciones'), portapapeles: t('portapapeles') }
const OTROS = { geolocation: 'ubicacion', notifications: 'notificaciones', 'clipboard-read': 'portapapeles' }
const media = m => m === 'video' ? 'camara' : m === 'audio' ? 'microfono' : null
const pregunta = (h, q) => q.length > 1 ? t('¿Permitir que {h} use la cámara y el micrófono?', { h }) : q[0] === 'camara' ? t('¿Permitir que {h} use la cámara?', { h })
  : q[0] === 'microfono' ? t('¿Permitir que {h} use el micrófono?', { h }) : q[0] === 'ubicacion' ? t('¿Permitir que {h} sepa tu ubicación?', { h })
  : q[0] === 'notificaciones' ? t('¿Permitir que {h} muestre notificaciones?', { h }) : t('¿Permitir que {h} lea el portapapeles?', { h })

const origen = u => { try { const o = new URL(u).origin; return o === 'null' ? '' : o } catch { return '' } }
// De quién es el permiso: el origen; un marco de otro sitio, solo dentro de esa página
const clave = (pide, arriba) => { const a = origen(pide), b = origen(arriba); return !a || !b || a === b ? a : `${a} ${b}` }
const sesiones = new WeakMap() // sesión -> { pf, dados: Map(clave -> { camara: true | false }) }

const anotar = (s, k, que, si) => {
  const { pf, dados } = sesiones.get(s), d = { ...dados.get(k) }; for (const q of que) d[q] = si
  dados.set(k, d); if (pf && si) guardar(pf, k, Object.keys(d).filter(q => d[q]))
}
const guardar = (pf, k, l) => { const a = ajustes.perfil(pf), p = { ...a.prefs.permisos }; if (l.length) p[k] = l; else delete p[k]; a.save({ permisos: p }) }

const conectar = (s, pf = '') => { // en cada sesión, una vez; pf: el perfil con nombre, si es la suya
  const dados = new Map()
  if (pf) for (const [k, l] of Object.entries(ajustes.perfil(pf).prefs.permisos || {})) if (Array.isArray(l)) dados.set(k, Object.fromEntries(l.filter(q => Object.hasOwn(NOMBRES, q)).map(q => [q, true])))
  sesiones.set(s, { pf, dados })
  s.setPermissionCheckHandler((w, p, o, d) => {
    if (SAFE.has(p) || local(o + '/')) return true
    if (!/^https:/.test(o)) return false
    const k = dados.get(clave(o, d.embeddingOrigin || w?.getURL() || o)) || {}
    if (p === 'media') {
      const q = media(d.mediaType); if (d.securityOrigin) return k[q] === true // los nombres de los dispositivos: solo si ya se permitió
      // Electron no tiene «preguntar»: sin decidir se contesta que sí, porque hay sitios que con un no ni lo piden. No da
      // nada: al usarla, Chromium pasa siempre por la petición de abajo (probado)
      return q ? k[q] !== false : k.camara !== false || k.microfono !== false
    }
    return p === 'geolocation' ? k.ubicacion !== false : k[OTROS[p]] === true
  })
  s.setPermissionRequestHandler((w, p, cb, d) => {
    const u = d.requestingUrl || '', si = r => { try { cb(r) } catch {} } // la página pudo irse mientras se preguntaba
    if (SAFE.has(p) || local(u)) return si(true)
    const que = p === 'media' ? (d.mediaTypes || []).map(media).filter(Boolean).sort() : Object.hasOwn(OTROS, p) ? [OTROS[p]] : []
    if (!que.length || !/^https:/.test(u)) return si(false)
    const k = clave(u, w?.getURL() || u), ya = dados.get(k) || {}
    if (que.some(q => ya[q] === false)) return si(false)
    const faltan = que.filter(q => ya[q] === undefined); if (!faltan.length) return si(true)
    const v = [...wins].find(x => x.tiene(w)) || [...wins].sort((a, b) => b.used - a.used)[0] // un popup no tiene barra: la última usada
    if (!v) return si(false)
    const [a, b] = k.split(' ').map(o => new URL(o).host)
    v.permisos.preguntar(k, faltan, pregunta(b ? t('{a} (en {b})', { a, b }) : a, faltan), !!pf).then(r => {
      if (r !== null) anotar(s, k, faltan, r) // null: se fue sin contestar
      si(r === true)
    })
  })
}

// Lo decidido para la página u y los marcos que tiene dentro (para ⓘ): { si: [nombres], no: [nombres] }
const suyas = (s, u) => { const o = origen(u); return [...(sesiones.get(s)?.dados || [])].filter(([k]) => o && (k === o || k.endsWith(' ' + o))) }
const estado = (s, u) => { const l = suyas(s, u).flatMap(([, d]) => Object.entries(d)), de = v => [...new Set(l.filter(x => x[1] === v).map(x => NOMBRES[x[0]]))]; return { si: de(true), no: de(false) } }
const olvidar = (s, u) => { const { pf, dados } = sesiones.get(s); for (const [k] of suyas(s, u)) { dados.delete(k); if (pf) guardar(pf, k, []) } }

// Las preguntas de una ventana, de a una
const deVentana = x => {
  let cola = []
  const preguntar = (k, que, texto, queda) => {
    const id = k + ' ' + que, ya = cola.find(c => c.id === id); if (ya) return ya.p // la página lo pidió dos veces
    const c = { id, texto, queda }; c.p = new Promise(r => { c.dar = r }); cola.push(c); x.paintTitle(); return c.p
  }
  const contestar = r => { const c = cola.shift(); if (c) c.dar(r), x.paintTitle() }
  const fuera = () => { const l = cola; cola = []; for (const c of l) c.dar(null) } // navegó o se cerró
  return { preguntar, contestar, fuera, get pregunta() { return cola[0] } }
}
module.exports = { conectar, estado, olvidar, deVentana }
