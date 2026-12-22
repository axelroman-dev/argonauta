// La paleta de comandos (Ctrl+Shift+P) y lo que se elige en ella (paleta.html; ventana.js crea una por ventana con su
// contexto x): las ventanas abiertas, los comandos (CMDS, de ordenes.js) y sus otros modos: sesiones guardadas, perfiles,
// «Abrir esta ruta en…», parámetros guardados y el nombre del puerto. palMode dice cuál se ve.
// x: win, bar, pal, mkv, wc, ses, failed, me, P, setups, sesiones, prefsP, params y marcadores (funciones), visits, CMDS, panel, dv,
// note, rest, nav, blank, msg, keys, portName, paintAll
const { t } = require('./idioma'), { local, wins } = require('./comun'), { PALETTE } = require('./vistas')
const atajosM = require('./atajos')
const { lista: perfilesLista, crear: crearPerfil, abrirEn } = require('./perfiles'), paramsM = require('./params'), apariencia = require('./apariencia')

module.exports = x => {
  const { bar, pal, mkv, P, setups, sesiones, prefsP, note, rest, nav, blank, msg, keys, portName, paintAll } = x, params = x.params()
  const tree = () => { // [ventana, profundidad]: cada una seguida de las que abrió su página (si la madre se cerró, va suelta)
    const l = [...wins], out = []
    const add = (w, d) => { out.push([w, d]); for (const c of l) if (c.parent === w) add(c, d + 1) }
    for (const w of l) if (!w.parent || !wins.has(w.parent)) add(w, 0)
    return out
  }
  const used = [] // índices de CMDS, lo último usado primero (mientras dure la ventana)
  let others = [] // las ventanas que se ofrecen en la paleta, en el orden en que se mostraron
  let palMode = '', sesList = [], sesUrl = '' // palMode 'ses': la paleta muestra las sesiones guardadas del sitio; 'perfil', los perfiles
  const showPalette = () => {
    palMode = ''; bar.setVisible(false); mkv.setVisible(false); x.panel.hide()
    const recent = used.slice(0, 5), order = [...recent, ...x.CMDS.keys()].filter((x, j, l) => l.indexOf(x) === j) // los 5 últimos usados, en «Recientes»
    const tr = tree().filter(([w]) => w !== x.me); others = tr.map(([w]) => w) // primero, para saltar rápido; en árbol
    const go = tr.map(([w, d], j) => ({ i: 'w' + j, n: w.nDe(x.me) ? t('Ir a: {n} · {t}', { n: w.nDe(x.me), t: w.title() || t('ventana en blanco') }) : t('Ir a: {t}', { t: w.title() || t('ventana en blanco') }), k: w.nDe(x.me) && w.nDe(x.me) <= 9 ? `Ctrl+${w.nDe(x.me)}` : '', a: `ventana window pestaña tab ${w.url()}`, d, g: t('Ventanas abiertas') }))
    mkv.setVisible(false); pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify([...go, ...order.map(j => ({ i: 'c' + j, n: x.CMDS[j][0], k: atajosM.texto(x.CMDS[j][1]), a: x.CMDS[j][3], g: x.CMDS[j][4], r: recent.includes(j) }))])})`).catch(() => {})
  }
  const hidePalette = () => { pal.setVisible(false); rest() }
  // Sesiones guardadas (Ctrl+Alt+U), en la paleta: elegir una la carga y recarga; escribir un nombre guarda la actual
  const showSessions = () => {
    const u = x.failed || blank() ? '' : x.wc.getURL()
    if (!/^https?:/.test(u)) return note(t('Las sesiones son de un sitio: abre primero la página'), 'warn')
    palMode = 'ses'; sesUrl = u; sesList = sesiones.listFor(u)
    bar.setVisible(false); mkv.setVisible(false); x.panel.hide()
    const host = new URL(u).host, items = sesList.map((n, j) => ({ i: 'z' + j, n: t('Cambiar a «{n}»', { n }), nombre: n, k: '', a: n, del: true }))
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: t('Sesiones de {h}: elige una, o escribe un nombre para guardar la actual', { h: host }),
      nuevo: t('Guardar la sesión actual como «%»'), reemplazar: t('Reemplazar «%» con la sesión actual'),
      vacio: t('Escribe un nombre (p. ej. admin) para guardar la sesión actual'),
      pie: t('Enter usa o guarda · Shift+Supr borra · Ajustes › Sesiones para renombrar'),
    })})`).catch(() => {})
  }
  // Ventana en otro perfil (Ctrl+Alt+P), en la paleta: elegir uno abre una ventana en blanco en él; escribir un nombre nuevo lo crea
  let pfList = []
  const showPerfiles = () => {
    palMode = 'perfil'; pfList = perfilesLista()
    bar.setVisible(false); mkv.setVisible(false); x.panel.hide()
    const items = pfList.map((p, j) => ({ i: 'p' + j, n: p.n || t('Principal'), nombre: p.n || 'principal', otros: p.n ? [] : ['principal', t('Principal').toLowerCase()], ...(({ svg, color }) => ({ svg, c: color }))(apariencia.de(p.n)), k: p.n === P ? t('esta ventana') : '', a: p.n ? '' : 'localhost' }))
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: t('Ventana nueva en el perfil… (o escribe un nombre para crear uno)'), nuevo: t('Crear el perfil «%» y abrir una ventana'), reemplazar: '',
      vacio: t('Escribe un nombre (p. ej. trabajo) para crear un perfil'), pie: t('Enter abre una ventana · Ajustes › Perfiles para renombrar, borrar y sincronizar'),
    })})`).catch(() => {})
  }
  const saveSession = name => sesiones.save(x.wc, x.ses, sesUrl, name)
    .then(({ cookies: n, falta }) => { note(atajosM.en(t(n === 1 ? 'Sesión «{s}» guardada: 1 cookie y el storage · Ctrl+Alt+U para volver a ella' : 'Sesión «{s}» guardada: {n} cookies y el storage · Ctrl+Alt+U para volver a ella', { s: name, n })), 'ok'); if (falta.length) note(t('Sin guardar de IndexedDB: {l}', { l: falta.join(', ') }), 'warn') })
    .catch(e => note(t('No se pudo guardar la sesión: {e}', { e: e.message }), 'err'))
  const loadSession = name => { const w = x.wc
    sesiones.load(w, x.ses, sesUrl, name).then(falta => { if (!w.isDestroyed()) x.dv.ours(), w.reload(); note(t('Sesión «{s}»', { s: name }), 'ok'); if (falta.length) note(t('Sin restaurar de IndexedDB: {l}', { l: falta.join(', ') }), 'warn') })
      .catch(e => note(t('No se pudo cambiar de sesión: {e}', { e: e.message }), 'err')) }
  // «Abrir esta ruta en…» (Ctrl+Alt+O, la paleta o el inspector), en la paleta: los orígenes conocidos (historial de
  // localhost, ventanas abiertas, marcadores, nombres de puertos), lo más reciente primero; escribir un host, un
  // host:puerto o solo un puerto también vale. Navega a ese origen con la misma ruta, query y hash
  let otroUrl = '', otroList = []
  const origenDe = s => { // lo escrito: «8080», «localhost:8080», «staging.x.com» o una URL entera
    const cur = new URL(otroUrl); s = s.trim().replace(/\/+$/, ''); if (!s) return ''
    if (/^\d{1,5}$/.test(s)) return `${cur.protocol}//${cur.hostname}:${s}`
    if (!/^[a-z][\w+.-]*:\/\//i.test(s)) s = (local('http://' + s) || /^[\d.]+(:\d+)?$/.test(s) ? 'http://' : cur.protocol + '//') + s
    try { const o = new URL(s).origin; return o === 'null' ? '' : o } catch { return '' }
  }
  const showOtro = () => {
    const u = x.failed || (blank() ? '' : x.wc.getURL())
    if (!/^https?:/.test(u)) return note(t('Abre primero una página: se abre su ruta en otro host'), 'warn')
    otroUrl = u; palMode = 'otro'
    const cur = new URL(u).origin, seen = new Set([cur]), add = x => { try { const o = new URL(x).origin; if (/^https?:/.test(o) && !seen.has(o)) seen.add(o), otroList.push(o) } catch {} }
    otroList = []
    for (const w of wins) w !== x.me && add(w.url())
    for (const { u } of x.visits()) if (P || local(u)) add(u) // en el principal, los externos serían ruido
    for (const h of Object.keys(prefsP.prefs.nombres || {})) add('http://' + h)
    for (const { u } of x.marcadores().flat()) add(u)
    const ruta = u.slice(cur.length) || '/'
    const items = otroList.map((o, j) => { const nm = local(o) && portName(o); return { i: 'o' + j, n: o.replace(/^https?:\/\//, '') + ruta, k: nm || '', a: o + ' ' + (nm || '') } })
    bar.setVisible(false); mkv.setVisible(false); x.panel.hide()
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: t('Abrir {r} en… (elige un host o escribe uno: 8080, localhost:3000, staging.ejemplo.com)', { r: ruta.length > 40 ? ruta.slice(0, 40) + '…' : ruta }),
      nuevo: t('Abrir la ruta en «%»'), reemplazar: t('Abrir la ruta en «%»'),
      vacio: t('No hay otros hosts conocidos: escribe uno (8080, localhost:3000, staging.ejemplo.com)'), pie: t('Enter abre aquí · la misma ruta, query y hash'),
    })})`).catch(() => {})
  }
  const goOtro = o => {
    if (!o) return note(t('No es un host válido'), 'warn')
    const cur = new URL(otroUrl).origin; nav(o + otroUrl.slice(cur.length))
  }
  // Parámetros guardados del host (Ctrl+Alt+K, la paleta; también en el inspector), en la paleta: elegir uno lo prende
  // o lo apaga en la URL y navega; escribir «clave=valor» lo guarda y lo agrega. Shift+Supr lo olvida (params.json)
  let parUrl = '', parList = []
  const showParams = () => {
    const u = x.failed || (blank() ? '' : x.wc.getURL())
    if (!/^https?:/.test(u)) return note(t('Los parámetros guardados son de un sitio: abre primero la página'), 'warn')
    parUrl = u; parList = params.paramsFor(u); palMode = 'params'
    const h = new URL(u).host, items = parList.map((p, j) => { const on = paramsM.tiene(u, p.k, p.v), s = p.v === '' ? p.k : `${p.k}=${p.v}`
      return { i: 'k' + j, n: (on ? '✓ ' : '') + s, nombre: s, k: on ? t('en la URL: quitarlo') : t('agregarlo'), a: s, del: true } })
    bar.setVisible(false); mkv.setVisible(false); x.panel.hide()
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: t('Parámetros de {h}: elige uno para prenderlo o apagarlo, o escribe clave=valor', { h }), nuevo: t('Guardar «%» y agregarlo a la URL'), reemplazar: '',
      vacio: t('Escribe un parámetro para guardarlo (p. ej. debug=true o lang=en)'), pie: t('Enter lo prende o lo apaga · Shift+Supr lo olvida · se guardan por host (params.json)'),
    })})`).catch(() => {})
  }
  const toggleParam = (k, v) => nav(paramsM.alternar(parUrl, k, v))
  const newParam = s => {
    const i = s.indexOf('='), k = (i < 0 ? s : s.slice(0, i)).trim(), v = i < 0 ? '' : s.slice(i + 1).trim()
    if (!k) return note(t('Escribe clave=valor (p. ej. debug=true)'), 'warn')
    params.add(parUrl, k, v); if (!paramsM.tiene(parUrl, k, v)) toggleParam(k, v)
    note(t('«{p}» guardado para {h}', { p: v === '' ? k : `${k}=${v}`, h: new URL(parUrl).host }), 'ok')
  }
  // Nombre del puerto (clic en la marca verde, el inspector de la URL o la paleta): «Panel» → una marca verde con «Panel» antes de la URL entera. En ajustes.json
  let nameHost = ''
  const nameIt = () => {
    const u = x.failed || (blank() ? '' : x.wc.getURL())
    if (!local(u)) return note(t('El nombre es para los puertos de localhost'), 'warn')
    nameHost = new URL(u).host; palMode = 'nombre'; const now = portName(u)
    bar.setVisible(false); mkv.setVisible(false); x.panel.hide()
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(now ? [{ i: 'q', n: t('Quitar el nombre «{n}»', { n: now }), k: '', a: 'borrar' }] : [])}, ${JSON.stringify({
      ph: t('Nombre para {h} (p. ej. Panel, API, Facturación)', { h: nameHost }), nuevo: t('Llamar «%» a {h}', { h: nameHost }), reemplazar: t('Llamar «%» a {h}', { h: nameHost }),
      vacio: t('Escribe un nombre corto: se ve en verde antes de la URL'), pie: t('Se guarda en ajustes.json · vale para todas las ventanas de ese puerto'),
    })})`).catch(() => {})
  }
  const setName = name => {
    const all = { ...prefsP.prefs.nombres }; if (name) all[nameHost] = name.slice(0, 30); else delete all[nameHost]
    prefsP.save({ nombres: all }); paintAll(); note(name ? t('{h} se llama «{n}»', { h: nameHost, n: name.slice(0, 30) }) : t('{h} ya no tiene nombre', { h: nameHost }), 'ok')
  }
  const runCmd = id => {
    if (palMode === 'params') { hidePalette(); if (id.startsWith('n:')) return newParam(id.slice(2)); const p = parList[+id.slice(1)]; return p && toggleParam(p.k, p.v) }
    if (palMode === 'otro') { hidePalette(); return goOtro(id.startsWith('n:') ? origenDe(id.slice(2)) : otroList[+id.slice(1)]) }
    if (palMode === 'nombre') { hidePalette(); return id.startsWith('n:') ? setName(id.slice(2).trim()) : id === 'q' && setName('') }
    if (palMode === 'perfil') {
      hidePalette()
      if (!id.startsWith('n:')) return pfList[+id.slice(1)] && abrirEn(pfList[+id.slice(1)].n)
      const n = id.slice(2).trim()
      try { crearPerfil(n); abrirEn(n); note(t('Perfil «{n}» creado', { n }), 'ok') } catch (e) { note(e.message[0].toUpperCase() + e.message.slice(1), 'err') }
      return
    }
    if (palMode === 'ses') {
      hidePalette()
      if (id.startsWith('n:')) return saveSession(id.slice(2))
      const n = sesList[+id.slice(1)]; return n && loadSession(n)
    }
    const j = +id.slice(1)
    if (id[0] === 'w') { const w = others[j]; pal.setVisible(false); rest(); return w && wins.has(w) && w.focus() }
    if (!x.CMDS[j]) return; hidePalette(); used.splice(0, used.length, j, ...used.filter(x => x !== j)); x.CMDS[j][2]()
  }
  setups.set(PALETTE, v => { v.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') { hidePalette(); e.preventDefault() } else keys(e, i)
  }); msg(v, m => {
    if (m === 'arg:paleta') hidePalette()
    else if (m.startsWith('arg:cmd:')) runCmd(m.slice(8))
    else if (m.startsWith('arg:del:') && palMode === 'ses') { // Shift+Supr: borrar una sesión guardada
      const n = sesList[+m.slice(9)]; if (n) { try { sesiones.remove(sesiones.key(sesUrl), n); note(t('Sesión «{n}» borrada', { n }), 'ok') } catch (e) { note(e.message, 'err') } showSessions() }
    } else if (m.startsWith('arg:del:') && palMode === 'params') { // Shift+Supr: olvidar un parámetro guardado
      const p = parList[+m.slice(9)]; if (p) { params.remove(parUrl, p.k, p.v); note(t('«{p}» olvidado', { p: p.v === '' ? p.k : `${p.k}=${p.v}` }), 'ok'); showParams() }
    }
  }) })
  return { show: showPalette, toggle: () => pal.getVisible() ? hidePalette() : showPalette(), sesiones: showSessions, perfiles: showPerfiles, otro: showOtro, params: showParams, nombre: nameIt,
    usarSesion: n => { sesUrl = x.failed || x.wc.getURL(); loadSession(n) } }
}
