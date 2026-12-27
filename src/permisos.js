// Permisos de los sitios externos (localhost recibe todos): cámara, micrófono, ubicación, notificaciones y leer el
// portapapeles se preguntan con una tarjeta sobre la página (dialogo.js: «Permitir» / «Bloquear»), solo con https. Lo demás se niega, como siempre.
// La respuesta vale para esa sesión hasta cerrar argonauta; en un perfil con nombre, lo permitido se guarda (permisos en su
// ajustes.json, sin sync; «!camara», lo bloqueado desde ⓘ). ⓘ los muestra y los cambia de a uno. perfiles.js conecta cada sesión; ventana.js crea las preguntas
// de cada ventana con su contexto x (wc, paintTitle).
const { app, ipcMain, webContents } = require('electron'), path = require('path')
const { t } = require('./idioma'), { local, wins } = require('./comun'), ajustes = require('./ajustes')

// display-capture: qué pantalla se comparte lo elige el usuario cada vez (compartir.js)
const SAFE = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'display-capture'])
const NOMBRES = { camara: t('cámara'), microfono: t('micrófono'), ubicacion: t('ubicación'), notificaciones: t('notificaciones'), portapapeles: t('portapapeles') }
const OTROS = { geolocation: 'ubicacion', notifications: 'notificaciones', 'clipboard-read': 'portapapeles' }
const CONSULTAS = { camera: 'camara', microphone: 'microfono', ...OTROS } // los nombres de navigator.permissions.query
const media = m => m === 'video' ? 'camara' : m === 'audio' ? 'microfono' : null
const pregunta = (h, q) => q.length > 1 ? t('¿Permitir que {h} use la cámara y el micrófono?', { h }) : q[0] === 'camara' ? t('¿Permitir que {h} use la cámara?', { h })
  : q[0] === 'microfono' ? t('¿Permitir que {h} use el micrófono?', { h }) : q[0] === 'ubicacion' ? t('¿Permitir que {h} sepa tu ubicación?', { h })
  : q[0] === 'notificaciones' ? t('¿Permitir que {h} muestre notificaciones?', { h }) : t('¿Permitir que {h} lea el portapapeles?', { h })

// Los enlaces a una aplicación (claude://, x-github-desktop-auth://, vscode://, mailto:…): Electron pide el permiso openExternal y, si
// se da, se lo pasa al sistema. Fuera de localhost se pregunta cada vez, sin recordarlo, como en Chrome. Nunca los de la web ni los
// que el sistema usa para ejecutar cosas (ms-msdt: fue Follina; search-ms: abre carpetas remotas)
const NUNCA = /^(https?|file|ftp|data|blob|javascript|about|chrome|devtools|ms-msdt|search-ms|search|ms-officecmd|ms-cxh|ms-cxh-full):$/i
const esquema = u => { try { const p = new URL(u).protocol; return /^[a-z][a-z0-9+.-]*:$/i.test(p) && !NUNCA.test(p) ? p.slice(0, -1) : '' } catch { return '' } }
const aplicacion = u => { try { return String(app.getApplicationNameForProtocol(u) || '').replace(/\.(exe|desktop)$/i, '').trim() } catch { return '' } }
// La pregunta en la tarjeta de la ventana de w (o la última usada); da true si el usuario eligió abrirla
const abrirApp = (w, u, desde) => {
  const e = esquema(u); if (!e) return Promise.resolve(false)
  if (local(desde) && local(w?.getURL?.() || desde)) return Promise.resolve(true) // localhost recibe todos
  const v = [...wins].find(x => x.tiene(w)) || [...wins].sort((a, b) => b.used - a.used)[0]; if (!v) return Promise.resolve(false)
  const n = aplicacion(u), h = origen(desde) && new URL(desde).host
  return v.permisos.abrir(n ? t('¿Abrir {a}?', { a: n }) : t('¿Abrir el enlace {e}:?', { e }),
    h ? t('{h} quiere abrir esta aplicación', { h }) : t('La página quiere abrir esta aplicación'))
}

const origen = u => { try { const o = new URL(u).origin; return o === 'null' ? '' : o } catch { return '' } }
// De quién es el permiso: el origen; un marco de otro sitio, solo dentro de esa página
const clave = (pide, arriba) => { const a = origen(pide), b = origen(arriba); return !a || !b || a === b ? a : `${a} ${b}` }
const sesiones = new WeakMap() // sesión -> { pf, dados: Map(clave -> { camara: true | false }) }

const anotar = (s, k, que, si) => {
  const { pf, dados } = sesiones.get(s), d = { ...dados.get(k) }; for (const q of que) d[q] = si
  dados.set(k, d); if (pf && si) for (const q of que) guardar(pf, k, q, true); avisar(s)
}
// Lo que contesta navigator.permissions.query en la página (permisos-pagina.js): con «sin decidir», que Electron no tiene
const avisar = s => { for (const w of webContents.getAllWebContents()) if (w.session === s) w.send('arg:permiso') }
ipcMain.handle('arg:permiso', (e, n) => {
  const s = sesiones.get(e.sender.session), u = e.senderFrame?.url || ''
  if (!s || !/^https:/.test(u) || local(u) || !Object.hasOwn(CONSULTAS, n)) return null
  const v = s.dados.get(clave(u, e.sender.getURL() || u))?.[CONSULTAS[n]]; return v === undefined ? 'prompt' : v ? 'granted' : 'denied'
})
const guardar = (pf, k, q, v) => { // v: true, false (bloqueado desde ⓘ: queda; un «No» a la pregunta vale solo hasta cerrar) o undefined
  const a = ajustes.perfil(pf), p = { ...a.prefs.permisos }, l = (Array.isArray(p[k]) ? p[k] : []).filter(y => y !== q && y !== '!' + q)
  if (v !== undefined) l.push(v ? q : '!' + q)
  if (l.length) p[k] = l; else delete p[k]
  a.save({ permisos: p })
}

const conectar = (s, pf = '') => { // en cada sesión, una vez; pf: el perfil con nombre, si es la suya
  const dados = new Map()
  if (pf) for (const [k, l] of Object.entries(ajustes.perfil(pf).prefs.permisos || {})) if (Array.isArray(l)) dados.set(k, Object.fromEntries(l.map(q => [String(q).replace(/^!/, ''), !/^!/.test(q)]).filter(([q]) => Object.hasOwn(NOMBRES, q))))
  sesiones.set(s, { pf, dados })
  s.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'permisos-pagina.js') })
  s.setPermissionCheckHandler((w, p, o, d) => {
    if (SAFE.has(p) || (local(o + '/') && (!d.embeddingOrigin || local(d.embeddingOrigin + '/')))) return true // localhost, también la página de arriba: no un iframe tuyo dentro de otro sitio
    if (!/^https:/.test(o)) return false
    const k = dados.get(clave(o, d.embeddingOrigin || w?.getURL() || o)) || {}
    if (p === 'media') {
      const q = media(d.mediaType); if (d.securityOrigin) return k[q] === true // los nombres de los dispositivos: solo si ya se permitió
      // Electron no tiene «preguntar»: sin decidir se contesta que sí (a la página se le dice 'prompt': permisos-pagina.js). No da
      // nada: al usarla, Chromium pasa siempre por la petición de abajo (probado)
      return q ? k[q] !== false : k.camara !== false || k.microfono !== false
    }
    if (p === 'speaker-selection') return k.microfono === true // elegir la bocina: con el micrófono, como en Chrome
    return p === 'geolocation' ? k.ubicacion !== false : k[OTROS[p]] === true
  })
  s.setPermissionRequestHandler((w, p, cb, d) => {
    const u = d.requestingUrl || '', si = r => { try { cb(r) } catch {} } // la página pudo irse mientras se preguntaba
    if (p === 'openExternal') return abrirApp(w, d.externalURL || '', u).then(si) // antes que localhost: tampoco ahí se abre un file: ni un ms-msdt:
    if (SAFE.has(p) || (local(u) && local(w?.getURL() || u))) return si(true) // ídem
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

// Los permisos de la página u, para ⓘ: [{ k, en, l: [{ q, n: nombre, v: true | false | null (se pregunta) }] }]. Primero los suyos,
// todos; después los de los marcos de otros sitios que tiene dentro (en: cuál), solo los decididos
const estado = (s, u) => {
  const o = origen(u), { dados } = sesiones.get(s) || {}; if (!o || !dados || !/^https:/.test(o) || local(o + '/')) return []
  const fila = (d, q) => ({ q, n: NOMBRES[q], v: d[q] ?? null }), suyo = dados.get(o) || {}
  return [{ k: o, en: '', l: Object.keys(NOMBRES).map(q => fila(suyo, q)) },
    ...[...dados].filter(([k, d]) => k.endsWith(' ' + o) && Object.keys(d).length).map(([k, d]) => ({ k, en: new URL(k.split(' ')[0]).host, l: Object.keys(d).map(q => fila(d, q)) }))]
}
// Cambiar uno (v: true, false, o null para que se vuelva a preguntar); solo los de la página u. Devuelve si cambió
const poner = (s, u, k, q, v) => {
  if (!estado(s, u).some(g => g.k === k) || !Object.hasOwn(NOMBRES, q)) return false
  const { pf, dados } = sesiones.get(s), d = { ...dados.get(k) }; if ((d[q] ?? null) === v) return false
  if (v === null) delete d[q]; else d[q] = v
  Object.keys(d).length ? dados.set(k, d) : dados.delete(k)
  if (pf) guardar(pf, k, q, v ?? undefined)
  avisar(s); return true
}

// Las preguntas de una ventana, de a una
const deVentana = x => {
  let cola = []
  const preguntar = (k, que, texto, queda) => {
    const id = k + ' ' + que, ya = cola.find(c => c.id === id); if (ya) return ya.p // la página lo pidió dos veces
    const c = { id, texto, queda, que }; c.p = new Promise(r => { c.dar = r }); cola.push(c); x.paintTitle(); return c.p
  }
  const abrir = (titulo, texto) => { // una aplicación (abrirApp): no es un permiso, no se recuerda ni sale en ⓘ
    const id = 'app ' + titulo, ya = cola.find(c => c.id === id); if (ya) return ya.p
    const c = { id, titulo, texto, app: true, que: [] }; c.p = new Promise(r => { c.dar = v => r(v === true) }); cola.push(c); x.paintTitle(); return c.p
  }
  const contestar = r => { const c = cola.shift(); if (c) c.dar(r), x.paintTitle() }
  const fuera = () => { const l = cola; cola = []; for (const c of l) c.dar(null) } // navegó o se cerró
  return { preguntar, abrir, contestar, fuera, get pregunta() { return cola[0] } }
}
module.exports = { conectar, estado, poner, deVentana, abrirApp, esquema }
