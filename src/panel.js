// Panel de ajustes (Ctrl+, o el botón de la barra; ventana.js crea uno por ventana con su contexto x): una vista por
// sección (ajustes-*.html dentro de marco.html), creada al abrirla por primera vez, sobre la página. Los datos siguen en
// sus JSON (ajustes, usuarios, mocks, bloqueos, encabezados, sesiones, marcadores, historial).
// x: win, front, mem, P (el perfil de sus datos), PG (el de su gestor de contraseñas), help, bar, pal, mkv, wc, failed, layout, rest, onEsc, msg, users, rules, paintTitle, paintAll, twin,
// nav, useSession (usar una sesión guardada en esta ventana)
const { app, WebContentsView, shell, dialog } = require('electron')
const { t } = require('./idioma')
const atajosM = require('./atajos')
const fs = require('fs'), os = require('os'), path = require('path')
const comun = require('./comun'), { DIR, home, fix, readJson } = comun, idioma = require('./idioma'), pkg = require('../package.json')
const gestoresTodos = require('./gestores'), camposM = require('./campos'), ia = require('./ia'), descargas = require('./descargas'), buscador = require('./buscador')
const ajustes = require('./ajustes'), { MODES } = ajustes, salir = require('./salir')
const pestanasM = require('./pestanas'), modo = require('./modo')
const { SECTIONS, SECTION, viva, textos } = require('./vistas')
const perfiles = require('./perfiles'), apariencia = require('./apariencia')
const historialM = require('./historial'), barra = require('./barra'), inicio = require('./inicio'), anuncios = require('./anuncios')
const { extList, catalogo, extOp } = require('./extensiones')
const mocksM = require('./mocks'), usuariosM = require('./usuarios'), bloqueosM = require('./bloqueos')
const { desktopInstalled, installDesktop, removeDesktop } = require('./comandos')
const sesionesM = require('./sesiones'), marcadoresM = require('./marcadores'), iconosM = require('./iconos'), red = require('./red')

const saveIf = (o, save, file) => { // { host: [...] } desde una sección
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false
  try { save(o); return true } catch (e) { console.error(t('argonauta: no se pudo guardar {f}: {e}', { f: file, e: e.message })); return false }
}

// Los únicos enlaces que abren las secciones (en el navegador del sistema): los del repositorio
const repoLink = u => typeof u === 'string' && (u === pkg.homepage || u.startsWith(pkg.homepage + '/'))

const GEN = ['general', 'apariencia', 'avisos'] // comparten datos y avisos (general())
const ALIAS = { pestanas: 'apariencia' } // secciones que pasaron a otra

module.exports = x => {
  // Los datos del perfil de la ventana (x.P: '' el principal)
  const { HIST, vistas, olvidar, olvidarVarias, clear } = historialM.de(x.P)
  const { MOCKS, saveMocks } = mocksM.de(x.P), { USERS, readUsers, saveUsers } = usuariosM.de(x.P), { BLOCKS, saveBlocks } = bloqueosM.de(x.P)
  const conDialogo = new WeakSet() // las secciones con la confirmación de borrado abierta (marco.html, confirmDel)
  const sesiones = sesionesM.de(x.P), marcadores = marcadoresM.de(x.P), HEADERS = red.HEADERS(x.P), gestoresM = gestoresTodos.de(x.PG)
  const secs = {} // sección -> { v, ready }
  let shown = '', last = 'general'
  const secView = name => secs[name] ||= (() => {
    const v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
    x.win.contentView.addChildView(v, x.over()) // sobre la página; debajo de la ayuda, buscar, auth y la barra (las que existan)
    const ready = new Promise(r => v.webContents.once('did-finish-load', r)).then(() => x.pagina && v.webContents.executeJavaScript("document.body.classList.add('pagina')").catch(() => {}))
    v.webContents.loadURL(viva(SECTION[name])); x.onEsc(v, () => conDialogo.has(v) || close()); x.msg(v, m => m === 'arg:cfd:1' ? conDialogo.add(v) : m === 'arg:cfd:0' ? conDialogo.delete(v) : onSection(name, m)) // con «¿Borrar?» abierto, Esc es de él
    secs[name] = { v, ready }; x.layout()
    return secs[name]
  })()
  const run = (name, code) => secs[name]?.v.webContents.executeJavaScript(code).catch(() => {})
  const aqui = () => x.pagina ? x.origen()?.url() || '' : x.failed || x.wc.getURL() // la página de la que se habla: en la pestaña de los ajustes, la de origen
  const ir = u => { const o = x.pagina && x.origen(); if (o) { o.irA(u); o.focus() } else x.nav(u) }
  const hostOf = () => { const u = aqui(); return /^https?:/.test(u) ? new URL(u).host : '' } // la sección abre con este host
  const notFixed = (err, file, short) => err && t('{e}. Corrígelo a mano: así no se sobrescribe', { e: err.replace(file, short) })
  const fileLoad = (name, { all, err }, file, ...mas) => { // credenciales, mocks, bloqueos y encabezados: load(datos, host, archivo, error)
    const short = home(file)
    return run(name, `load(${[all, hostOf(), short, notFixed(err, file, short) || '', ...mas].map(v => JSON.stringify(v))})`)
  }
  const comandos = () => { const i = x.CMDS.findIndex(c => c[1] === 'ayuda'); return x.CMDS.toSpliced(i, 0, [t('Paleta de comandos'), 'paleta', null, '', x.CMDS[i][4]]) } // la paleta no se ofrece a sí misma
  let choque = null // Ajustes › Atajos: la combinación recién grabada ya es de otro comando
  // General, Apariencia y Avisos y preguntas: los mismos datos (cada una muestra lo suyo) y la misma función para lo que avisan
  const datosGen = (text, bad) => { const mio = modo.barraPropia()
    return { idioma: { eleccion: idioma.eleccion(), destino: idioma.resolver(), actual: idioma.actual, repo: pkg.homepage }, url: ajustes.urlMode, avisos: ajustes.AVISOS.map(([k, n, d]) => ({ k, n, d, on: ajustes.aviso(k) })).map(a => ({ ...a, d: atajosM.en(a.d) })), botones: barra.lista(x.PG), orden: barra.orden(), estilo: barra.estilo(), et: barra.ETIQUETAS(), cat: barra.comandos(x.CMDS), casa: inicio.cfg(), anuncios: anuncios.info(), vistaMk: inicio.vista(x.P), masVisitados: inicio.masVisitados(x.P), restaurar: ajustes.prefs.restaurar === 'seguir' ? 'seguir' : ajustes.prefs.restaurar === true ? 'ofrecer' : 'blanco', ultimo: ajustes.prefs.perfilUltimo !== false, elegir: ajustes.prefs.elegirPerfil !== false, visor: ajustes.prefs.visor !== false, externos: ajustes.prefs.externos !== false, preguntas: ajustes.PREGUNTAS.map(([k, n, d]) => ({ k, n, d, on: ajustes.pregunta(k) })), dir: home(DIR), desk: desktopInstalled(), propio: mio, modo: modo.actual(), pest: { on: pestanasM.activas(), ...pestanasM.cfg() }, msg: text, bad }
  }
  const fill = (name, text = '', bad = false, busy = false) => ({ // le pasa a la sección sus datos (y un mensaje para el pie)
    general: () => run(name, `load(${JSON.stringify(datosGen(text, bad))})`), apariencia: () => run(name, `load(${JSON.stringify(datosGen(text, bad))})`), avisos: () => run(name, `load(${JSON.stringify(datosGen(text, bad))})`),
    atajos: () => run(name, `load(${JSON.stringify({ l: comandos().map(([n, id, , , g]) => ({ id, n, g, c: atajosM.texto(id), fijo: id in atajosM.FIJOS, cambiado: atajosM.cambiado(id) })), hay: atajosM.hay(), choque, msg: text, bad })})`),
    credenciales: () => fileLoad(name, readUsers(), USERS, iconosM.de(x.P).mapa()),
    extensiones: () => run(name, `render(${JSON.stringify(extList())}, ${JSON.stringify(text)}, ${bad}, ${busy}, ${JSON.stringify(catalogo())})`),
    mocks: () => fileLoad(name, readJson(MOCKS), MOCKS),
    bloqueos: () => fileLoad(name, readJson(BLOCKS), BLOCKS),
    chatia: () => { const { agente, web } = ia.pref()
      return run(name, `load(${JSON.stringify({ agente, web, lista: ia.lista(), usado: !!ajustes.prefs.ia?.webUsada || !!web, boton: ia.boton(), msg: text, bad })})`) },
    busqueda: () => run(name, `load(${JSON.stringify({ motor: buscador.actual().k, lista: buscador.lista(), msg: text, bad, limpiar: !!text && !bad })})`),
    descargas: () => { const c = descargas.cfg()
      return run(name, `load(${JSON.stringify({ preguntar: descargas.preguntar(), carpeta: home(descargas.carpeta()), propia: !!c.carpeta, pdf: c.pdf === 'descargar', sitios: Object.entries(c.sitios || {}).map(([h, d]) => [h, home(d)]), host: hostOf(), msg: text, bad })})`) },
    encabezados: () => fileLoad(name, readJson(HEADERS), HEADERS),
    historial: () => run(name, `load(${JSON.stringify({ list: vistas(), iconos: iconosM.de(x.P).mapa(), file: home(HIST), max: historialM.MAX })})`),
    acerca: () => { const p = require('../package.json')
      return run(name, `load(${JSON.stringify({ version: p.version, autor: p.author, repo: p.homepage, docs: comun.urlDocs(), electron: process.versions.electron,
        chrome: process.versions.chrome, plataforma: `${os.type()} ${os.release()} (${process.arch})` })})`) },
    marcadores: () => { const { list, err } = marcadores.read(), f = home(marcadores.MARCADORES)
      return run(name, `load(${JSON.stringify({ list, iconos: iconosM.de(x.P).mapa(), file: f, err: notFixed(err, marcadores.MARCADORES, f), msg: text, bad })})`) },
    perfiles: () => { const S = sincro().S, est = n => S.estado(n) || {}
      const pf = perfiles.lista().map(p => { const repo = S.repoDe(p.n || 'principal') || '', st = repo && est(repo), a = apariencia.de(p.n)
        return { ...p, aqui: p.n === x.P, repo, ap: { color: a.color, colorK: a.colorK, icono: a.icono, svg: a.svg },
          sync: repo ? { ultimo: st.ultimo, error: st.error, conflictos: Object.keys(st.pendientes || {}).filter(k => k.startsWith((p.n || 'principal') + '\t')).length } : null } })
      const repos = S.repos().map(n => ({ n, remoto: est(n).remoto }))
      const iconos = Object.fromEntries(Object.keys(apariencia.ICONOS).map(k => [k, apariencia.svg(k)]))
      return run(name, `load(${JSON.stringify({ perfiles: pf, repos, iconos, colores: apariencia.COLORES, msg: text, bad, busy })})`) },
    sync: () => { const S = sincro().S, { describir } = require('./sync'), ap = p => { const a = apariencia.de(p); return { n: p, color: a.color, svg: a.svg } }
      const repos = S.repos().map(n => { const st = S.estado(n) || {}
        const conflictos = Object.entries(st.pendientes || {}).map(([id, v]) => { const [perfil, archivo, ...k] = id.split('\t')
          let { mia, remota } = v
          if (archivo === 'boveda.json') { // los cifrados de una cuenta: su nombre, usuario y fecha (sin la clave), si la bóveda está abierta
            const g = gestoresTodos.de(perfil === 'principal' ? '' : perfil).gestor('argonauta'), cid = k[1] || ''
            const ver = s => s == null ? s : g.describir(s, cid) || t('(desbloquea la bóveda para verla)'); mia = ver(mia); remota = ver(remota)
          }
          return { id, perfil: ap(perfil), archivo, que: describir(archivo, k.join('\t')), mia, remota, secreto: /^(usuarios|encabezados|boveda)\.json$/.test(archivo) } })
        return { n, remoto: st.remoto, servidor: st.tipo === 'servidor', correo: st.correo, fuera: !!st.fuera, ultimo: st.ultimo, error: st.error, cifrado: st.cifrado || 'no', conflictos, perfiles: Object.keys(st.perfiles || {}).map(ap) } })
      return run(name, `load(${JSON.stringify({ repos, msg: text, bad, busy })})`) },
    campos: () => { const c = camposM.de(x.P), { all, err } = c.todo(), f = home(c.CAMPOS_F)
      return run(name, `load(${JSON.stringify({ all, host: hostOf(), on: camposM.activo(), iconos: iconosM.de(x.P).mapa(), file: f, err: notFixed(err, c.CAMPOS_F, f), msg: text, bad })})`) },
    contrasenas: async () => run(name, `load(${JSON.stringify({ ...await gestoresM.lista(), msg: text, bad })})`),
    sesiones: () => { const { all, err } = sesiones.summary(), f = home(sesiones.SESIONES)
      return run(name, `load(${JSON.stringify({ all, host: hostOf(), file: f, err: notFixed(err, sesiones.SESIONES, f), msg: text, bad })})`) },
  })[name]()
  const soltar = () => { if (atajosM.captura?.x === x) atajosM.captura = null } // dejar de grabar un atajo
  const open = async (name, q) => { // q: lo que se señala en ella (marcar(), en marco.html)
    name = ALIAS[name] || name
    if (x.aPagina(name, q)) return // con pestañas, en la de los ajustes
    soltar(); choque = null // muestra la nueva antes de ocultar la anterior: sin parpadeo
    shown = last = name
    const s = secView(name); await s.ready
    if (shown !== name) return
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false) // desde la barra de URL, la paleta o el buscador de marcadores: quedan encima
    await fill(name); if (shown !== name) return // la cerraron (u otra) mientras se llenaba: no aparecer después
    x.front(s.v); s.v.setVisible(true); s.v.webContents.focus()
    for (const o of Object.values(secs)) if (o !== s) o.v.setVisible(false) // la anterior, y cualquiera que quedara a la vista
    if (q) run(name, `marcar(${JSON.stringify(q)})`)
  }
  // Sin volver a la página (algo la tapa). Todas: mientras se abre otra, la anterior sigue a la vista y shown ya es la nueva
  const hide = () => { if (!shown || x.pagina) return false; soltar(); for (const o of Object.values(secs)) o.v.setVisible(false); shown = ''; return true }
  const close = () => hide() && x.rest()
  // Ctrl+, abre la última sección; Ctrl+Shift+U y Ctrl+Shift+K, la suya. Con el panel abierto en esa sección (o con Ctrl+,), lo cierran
  const toggle = name => shown && !x.pagina && (!name || name === shown) ? close() : open(name || last) // en la pestaña de los ajustes no se cierran: es la pestaña
  // La pestaña de los ajustes navegó a otra página: el panel se va y vuelve a ser el modal
  const dejar = () => { soltar(); for (const s of Object.values(secs)) { s.v.setVisible(false); s.v.webContents.executeJavaScript("document.body.classList.remove('pagina')").catch(() => {}) } shown = '' }
  const extDo = async o => { // una operación del gestor de extensiones; mientras tanto, los botones quedan desactivados
    const name = o.dir; fill('extensiones', { install: t('Instalando {n}…', { n: name }), update: t('Actualizando {n}…', { n: name }) }[o.op] || '', false, true)
    try { fill('extensiones', await extOp(o)) } catch (e) { fill('extensiones', `${name}: ${e.message}`, true) }
  }
  // Ajustes › Perfiles: crear, renombrar, borrar y abrir; el sync (conectar un repo, qué perfil va en cuál)
  const sincro = () => require('./sincronizar')
  const perfilOp = async o => {
    const { S } = sincro(), str = v => typeof v === 'string' ? v.trim() : ''
    let text = '', bad = false
    try {
      if (o.op === 'abrir') return perfiles.abrirEn(str(o.n))
      if (o.op === 'orden' && Array.isArray(o.l)) { perfiles.ordenar(o.l); return fill('perfiles') }
      if (o.op === 'crear') {
        const n = str(o.n); perfiles.crear(n); apariencia.guardar(n, o); perfiles.abrirEn(n); text = t('Perfil «{n}» creado: se abrió una ventana con él', { n })
      } else if (o.op === 'editar') {
        let n = str(o.n); const b = str(o.nombre)
        if (b && b !== n) { perfiles.renombrar(n, b); S.renombrar(n, b); n = b }
        apariencia.guardar(n, o); x.paintAll(); text = t('Perfil «{n}» guardado', { n })
      }
      else if (o.op === 'borrar') { const r = S.repoDe(str(o.n)); perfiles.borrar(str(o.n)); if (r) await S.sacar(r, str(o.n)); text = t('Perfil «{n}» borrado', { n: str(o.n) }) }
      else if (o.op === 'repo') {
        const p = str(o.n), antes = S.repoDe(p), a = str(o.repo)
        if (antes === (a || null)) return fill('perfiles')
        if (antes) await S.sacar(antes, p)
        if (a) { fill('perfiles', t('Sincronizando «{p}» con {a}…', { p, a }), false, true); const r = await S.agregar(a, p); sincro().tras({ [a]: r }); text = t('«{p}» se sincroniza con {a}', { p, a }) }
        else text = t('«{p}» ya no se sincroniza (sus datos aquí siguen igual)', { p })
      }
    } catch (e) { text = e.message[0].toUpperCase() + e.message.slice(1); bad = true }
    fill('perfiles', text, bad)
  }
  // Ajustes › Sincronización: conectar un repo, sincronizar ahora y desconectar
  const syncOp = async o => {
    const { S, uno } = sincro(), str = v => typeof v === 'string' ? v.trim() : ''
    let text = '', bad = false
    try {
      if (o.op === 'guia') return shell.openExternal(pkg.homepage + '/tree/main/server')
      if (o.op === 'conectar') {
        const n = str(o.nombre) || 'personal'; fill('sync', t('Conectando {r}…', { r: str(o.remoto) }), false, true)
        const r = await S.conectar(str(o.remoto), n, null, typeof o.frase === 'string' ? o.frase : '', str(o.desde) || null); sincro().tras({ [n]: r }); run('sync', `conectado('')`)
        const c = r.conflictos.length
        text = t('Conectado: {p}', { p: Object.keys(S.estado(n).perfiles).join(', ') }) + (c ? ' · ' + t(c === 1 ? '1 conflicto: elige con argo --sync' : '{n} conflictos: elige con argo --sync', { n: c }) : '')
      }
      else if (o.op === 'servidor') {
        let n = 'servidor'; for (let i = 2; S.estado(n); i++) n = `servidor-${i}`; const v = k => typeof o[k] === 'string' && o[k] ? o[k] : undefined; fill('sync', t('Conectando {r}…', { r: str(o.url) }), false, true)
        const r = await S.conectarServidor({ url: str(o.url), correo: str(o.correo), contrasena: v('contrasena'), invitacion: v('invitacion')?.trim(), recuperacion: v('recuperacion') }, n, null, str(o.desde) || null)
        run('sync', `conectado(${JSON.stringify(r.codigo || '')})`); sincro().tras({ [n]: r })
        if (r.error) throw new Error(r.error)
        const l = Object.keys(S.estado(n).perfiles).join(', '); text = l ? t('Conectado: {p}', { p: l }) : t('Conectado, sin perfiles: elígelos en Perfiles (menú ⋯)')
      }
      else if (['cuenta', 'cerrar', 'contrasena', 'reentrar'].includes(o.op)) { // la cuenta de un argonauta-server
        const n = str(o.repo), v = k => typeof o[k] === 'string' ? o[k] : ''
        if (o.op === 'cerrar') { await S.cerrarEquipo(n, o.id); text = t('Se cerró la sesión de ese equipo') }
        if (o.op === 'contrasena') { fill('sync', t('Cambiando la contraseña…'), false, true); await S.cambiarContrasena(n, v('actual'), v('nueva')); text = t('Contraseña cambiada: tus otros equipos siguen dentro') }
        if (o.op === 'reentrar') { fill('sync', t('Conectando {r}…', { r: S.estado(n)?.remoto }), false, true); const r = await S.reentrar(n, v('contrasena')); sincro().tras({ [n]: r }); text = t('Entraste de nuevo en {r}', { r: n }) }
        else run('sync', `cuenta(${JSON.stringify(n)}, ${JSON.stringify(await S.equipos(n))})`)
      }
      else if (o.op === 'sync') {
        fill('sync', t('Sincronizando {r}…', { r: str(o.repo) }), false, true); const r = await uno(str(o.repo)), tr = r.traidos.length, u = r.subidos.length
        text = str(o.repo) + ': ' + (tr || u ? t(tr === 1 ? '1 archivo traído' : '{n} archivos traídos', { n: tr }) + ', ' + t(u === 1 ? '1 subido' : '{n} subidos', { n: u }) : t('al día'))
      }
      else if (o.op === 'desconectar') { await S.desconectar(str(o.repo)); text = t('{r} desconectado', { r: str(o.repo) }) }
      else if (o.op === 'frase') {
        fill('sync', t('Comprobando la frase…'), false, true); const r = await S.ponerFrase(str(o.repo), typeof o.frase === 'string' ? o.frase : '')
        await uno(str(o.repo)); text = r.nueva ? t('Frase creada: las credenciales y los encabezados se suben cifrados') : t('Frase correcta: se trajeron las credenciales y los encabezados')
      }
      else if (o.op === 'resolver' && ['mia', 'remota'].includes(o.eleccion)) {
        fill('sync', t('Sincronizando…'), false, true)
        sincro().tras({ [str(o.repo)]: await S.resolver(str(o.repo), o.eleccion, k => !o.id || k === o.id) })
        text = o.id ? t(o.eleccion === 'mia' ? 'Quedó la tuya' : 'Quedó la remota') : t(o.eleccion === 'mia' ? 'Quedaron las tuyas' : 'Quedaron las remotas')
      }
    } catch (e) { text = e.message[0].toUpperCase() + e.message.slice(1); bad = true }
    fill('sync', text, bad)
  }
  const general = async (o, name = 'general') => {
    let text = '', bad = false
    try {
      if (o.op === 'idioma' && idioma.OPCIONES.includes(o.v)) { ajustes.save({ idioma: o.v }); fill(name) // vale al reiniciar: se ofrece ya
        if (idioma.resolver() !== idioma.actual && await salir.ofrecerReinicio(x.win, t('El idioma cambia al reiniciar argonauta. ¿Reiniciar ahora?'))) return comun.reiniciar() }
      else if (o.op === 'reiniciar') { if (await salir.reiniciar(x.win)) return comun.reiniciar() }
      else if (o.op === 'link') { if (repoLink(o.u)) shell.openExternal(o.u).catch(() => {}); return }
      else if (o.op === 'url' && MODES.includes(o.v)) ajustes.setUrlMode(o.v)
      else if (o.op === 'aviso') ajustes.setAviso(o.k, o.on)
      else if (o.op === 'boton') barra.poner(o.k, o.on)
      else if (o.op === 'orden') barra.ordenar(o.l)
      else if (o.op === 'restablecer') barra.restablecer()
      else if (o.op === 'modo' && modo.poner(o.v)) { fill(name); if (modo.distintas()) salir.ofrecerReinicio(x.win, t('Las ventanas abiertas se ven así al reiniciar. ¿Reiniciar ahora?')).then(si => si && comun.reiniciar()) } // zen o clásico
      else if (o.op === 'estilo') barra.ponerEstilo(o.k, o.v)
      else if (o.op === 'nombre') barra.conNombre(o.k)
      else if (o.op === 'casa') inicio.poner(o.v, o.u)
      else if (o.op === 'vistaMk') inicio.ponerVista(x.P, o.v)
      else if (o.op === 'masVisitados') inicio.ponerMasVisitados(x.P, o.on)
      else if (o.op === 'pregunta') ajustes.setPregunta(o.k, o.on)
      else if (o.op === 'externos') await perfiles.recordarExternos(o.on)
      else if (o.op === 'anuncios') { if (o.quitar) anuncios.quitarPermitido(String(o.quitar)); else if (o.actualizar) { await anuncios.actualizar(true); const e = anuncios.info().error; if (e) text = e, bad = true } else anuncios.encender(!!o.on) }
      else if (o.op === 'restaurar' && o.k === 'ultimo') ajustes.save({ perfilUltimo: o.on ? undefined : false })
      else if (o.op === 'restaurar' && o.k === 'elegir') ajustes.save({ elegirPerfil: o.on ? undefined : false })
      else if (o.op === 'alabrir' && ['blanco', 'ofrecer', 'seguir'].includes(o.v)) ajustes.save({ restaurar: o.v === 'seguir' ? 'seguir' : o.v === 'ofrecer' ? true : undefined })
      else if (o.op === 'visor') ajustes.save({ visor: !!o.on }) // vale al recargar
      else if (o.op === 'carpeta') { fs.mkdirSync(DIR, { recursive: true }); text = await shell.openPath(DIR); bad = !!text }
      else if (o.op === 'escritorio') text = o.on ? installDesktop(app.isPackaged) : removeDesktop()
    } catch (e) { text = e.message; bad = true }
    fill(name, text && text[0].toUpperCase() + text.slice(1), bad)
  }
  const atajosOp = o => { // Ajustes › Atajos. Mientras graba, las teclas de esta vista llegan aquí (ventana.js, onEsc)
    let text = '', bad = false; soltar(); choque = null
    const nombre = id => comandos().find(c => c[1] === id)?.[0] || id
    try {
      if (o.op === 'cancelar') return
      if (o.op === 'grabar' && o.id in atajosM.DEF) {
        atajosM.captura = { x, wc: secs.atajos.v.webContents, f: (e, i) => {
          if (i.type !== 'keyDown') return run('atajos', `teclas(${JSON.stringify(atajosM.mods(i))})`)
          e.preventDefault(); const c = atajosM.combo(i)
          if (i.key === 'Escape') { soltar(); return fill('atajos') }
          if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(i.key)) return run('atajos', `teclas(${JSON.stringify(atajosM.mods(i))})`)
          const mal = atajosM.rechazo(c); if (mal) return run('atajos', `malo(${JSON.stringify(mal)})`)
          soltar(); const d = atajosM.dueno(c)
          if (d && d !== o.id && atajosM.principal(d) === c) { choque = { id: o.id, c, ver: atajosM.ver(c), n: nombre(d) }; return fill('atajos') }
          atajosOp({ op: 'poner', id: o.id, c })
        } }
        return
      }
      if (o.op === 'todos') { atajosM.restablecer(); text = t('Todos los atajos, como al principio') }
      else if (!(o.id in atajosM.DEF)) return
      else if (o.op === 'poner' && typeof o.c === 'string') { atajosM.poner(o.id, o.c); text = `${nombre(o.id)}: ${atajosM.texto(o.id) || t('sin atajo')}` }
      else if (o.op === 'quitar') { atajosM.poner(o.id, ''); text = `${nombre(o.id)}: ${t('sin atajo')}` }
      else if (o.op === 'restablecer') {
        atajosM.restablecer(o.id); const c = atajosM.DEF[o.id][0], d = c && atajosM.dueno(c)
        text = d && d !== o.id ? t('{c} ya es de «{n}»', { c: atajosM.ver(c), n: nombre(d) }) : `${nombre(o.id)}: ${atajosM.texto(o.id) || t('sin atajo')}`; bad = !!d && d !== o.id
      }
    } catch (e) { text = e.message; bad = true }
    fill('atajos', text, bad)
  }
  // Importar o exportar la bóveda propia (gestor-propio.js): el archivo lo elige el usuario. Exportar sale sin cifrar: pide la contraseña otra vez
  const archivoBoveda = async o => {
    const g = gestoresM.gestor('argonauta'), w = comun.real(x.win)
    if (o.op === 'importar') {
      const r = await dialog.showOpenDialog(w, { title: t('Importar contraseñas'), properties: ['openFile'], filters: [{ name: t('CSV de un navegador o JSON de Bitwarden'), extensions: ['csv', 'json'] }] })
      if (r.canceled || !r.filePaths?.[0]) return ''
      const f = r.filePaths[0]; if (fs.statSync(f).size > 50e6) throw new Error(t('El archivo es demasiado grande'))
      const n = await g.importar(fs.readFileSync(f, 'utf8'))
      return t('Importadas: {n} · ya estaban: {r}', { n: n.nuevas, r: n.repetidas })
    }
    if (!await g.comprobar(String(o.clave || ''))) throw new Error(t('Contraseña incorrecta'))
    const r = await dialog.showSaveDialog(w, { title: t('Exportar contraseñas'), defaultPath: path.join(app.getPath('home'), 'argonauta-contrasenas.json'), filters: [{ name: 'JSON', extensions: ['json'] }] })
    if (r.canceled || !r.filePath) return ''
    fs.writeFileSync(r.filePath, await g.exportar(), { mode: 0o600 })
    return t('Exportadas sin cifrar a {f}: bórralo cuando ya no lo necesites', { f: r.filePath })
  }
  const gestoresOp = async o => { // Ajustes › Contraseñas
    let text = '', bad = false
    if (o.op !== 'estado') try { text = o.op === 'importar' || o.op === 'exportar' ? await archivoBoveda(o) : await gestoresM.op(o) } catch (e) { text = e.message; bad = true }
    for (const w of comun.wins) { w.users?.(false); w.paint?.() } // las páginas abiertas: el desplegable sabe si hay un gestor; la barra, el botón de la bóveda
    fill('contrasenas', text, bad)
  }
  const camposOp = o => { // Ajustes › Autocompletado
    let text = '', bad = false; const c = camposM.de(x.P)
    try {
      if (o.op === 'activar') ajustes.save({ campos: !!o.on })
      else if (o.op === 'quitar') c.aplicar(String(o.h), [{ k: o.k, v: o.v, quitar: true }])
      else if (o.op === 'campo') { c.borrar(String(o.h), String(o.k)); text = t('Se olvidó lo escrito en «{k}»', { k: o.k }) }
      else if (o.op === 'sitio') { c.borrar(String(o.h)); text = t('Se olvidó lo escrito en {h}', { h: o.h }) }
      else if (o.op === 'todo') { c.olvidar(); text = t('Se olvidó lo escrito en los campos') }
    } catch (e) { text = e.message; bad = true }
    for (const w of comun.wins) w.campos?.() // las páginas abiertas, al día
    fill('campos', text, bad)
  }
  const chatia = async o => { // Ajustes › IA
    let text = '', bad = false
    try {
      if (o.op === 'elegir') { if (o.v) ia.elegir(o.v); else if (['agente', 'web'].includes(o.q)) ia.apagar(o.q) }
      else if (o.op === 'boton') ia.ponerBoton(o.on)
      else if (o.op === 'borrar') { bad = !await ia.borrar(); text = bad ? t('El chat está abierto en otro argonauta: ciérralo para usarlo aquí') : t('Sesiones del chat cerradas') }
    } catch (e) { text = e.message; bad = true }
    fill('chatia', text, bad)
  }
  const descargasOp = async o => { // Ajustes › Descargas
    let text = '', bad = false
    try {
      const h = String(o.h || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '')
      if (o.op === 'preguntar') descargas.guardar({ preguntar: !!o.on })
      else if (o.op === 'pdf') descargas.guardar({ pdf: o.on ? 'descargar' : 'ver' })
      else if (o.op === 'sistema') descargas.guardar({ carpeta: '' })
      else if (o.op === 'carpeta') { const d = await descargas.elegirCarpeta(x.win); if (d) descargas.guardar({ carpeta: d }) }
      else if (o.op === 'sitio' && h) { const d = await descargas.elegirCarpeta(x.win, descargas.cfg().sitios?.[h]); if (d) { descargas.ponerSitio(h, d); text = t('Lo de {h} se guarda en {d}, sin preguntar', { h, d: home(d) }) } }
      else if (o.op === 'quitar') descargas.ponerSitio(String(o.h), '')
    } catch (e) { text = e.message; bad = true }
    fill('descargas', text, bad)
  }
  // El buscador de la barra lateral: los textos de cada sección (los marcados en su HTML y los que llegan de main)
  const indice = () => {
    const o = Object.fromEntries(SECTIONS.map(s => [s, textos(s)]))
    o.avisos.push(...ajustes.AVISOS.flatMap(([, n, d]) => [n, atajosM.en(d)]), ...ajustes.PREGUNTAS.flatMap(([, n, d]) => [n, d]))
    o.apariencia.push(...barra.lista(x.PG).map(b => b.n)); o.atajos.push(...comandos().map(c => c[0])); o.chatia.push(...ia.lista().map(s => s.n))
    for (const s of ['mocks', 'bloqueos', 'encabezados']) o[s].push(t('Reglas por sitio')) // su entrada en la barra lateral
    for (const s in o) o[s] = [...new Set(o[s].filter(x => x.length > 2 && !/^[\W\d]+$/.test(x)))]
    return o
  }
  const onSection = (name, m) => {
    if (m === 'arg:ajustes-close') return close()
    if (m === 'arg:ajustes-indice') return run(name, `indice(${JSON.stringify(indice())})`)
    if (m.startsWith('arg:ajustes-ir:')) { let o; try { o = JSON.parse(m.slice(15)) } catch { return } // abrir esa sección y señalar lo que se buscó
      const b = secs[name] && run(name, 'busca.value'); if (!SECTIONS.includes(o.s)) return
      return Promise.resolve(b).then(async q => { await open(o.s); run(o.s, `marcar(${JSON.stringify(String(o.q || ''))}, ${JSON.stringify(q || '')})`) }) }
    const s = /^arg:ajustes:(\w+)$/.exec(m)
    if (s) return SECTIONS.includes(s[1]) && open(s[1])
    const j = /^arg:(\w+):([\s\S]*)$/.exec(m); if (!j) return
    let o; try { o = JSON.parse(j[2]) } catch { return }
    const here = aqui(), donde = (x.pagina && x.origen()) || x // users y rules: en la pestaña de la página
    if (name === 'credenciales' && j[1] === 'creds') saveIf(o, saveUsers, USERS) && donde.users(false)
    else if (name === 'extensiones' && j[1] === 'ext') extDo(o)
    else if (name === 'mocks' && j[1] === 'mocks') saveIf(o, saveMocks, MOCKS) && donde.rules(here) // en esta página, ya
    else if (name === 'bloqueos' && j[1] === 'bloqueos') saveIf(o, saveBlocks, BLOCKS) && donde.rules(here)
    else if (name === 'encabezados' && j[1] === 'encabezados') saveIf(o, all => red.saveHeaders(all, x.P), HEADERS) && x.paintTitle() // valen desde la próxima petición
    else if (GEN.includes(name) && j[1] === name) general(o, name)
    else if (name === 'atajos' && j[1] === 'atajos') atajosOp(o)
    else if (name === 'chatia' && j[1] === 'chatia') chatia(o)
    else if (name === 'campos' && j[1] === 'campos') camposOp(o)
    else if (name === 'contrasenas' && j[1] === 'gestores') gestoresOp(o)
    else if (name === 'busqueda' && j[1] === 'busqueda') {
      let text = '', bad = false
      try {
        if (o.op === 'elegir') buscador.elegir(o.k)
        else if (o.op === 'agregar') { buscador.agregar(o.n, o.u); text = t('Ahora se busca con {n}', { n: buscador.actual().n }) }
        else if (o.op === 'quitar') buscador.quitar(o.k)
      } catch (e) { text = e.message; bad = true }
      fill('busqueda', text, bad)
    }
    else if (name === 'descargas' && j[1] === 'descargas') descargasOp(o)
    else if (name === 'apariencia' && j[1] === 'pestanas') { // Las pestañas (en Apariencia): el estilo cambia ya las ventanas abiertas
      const p = ajustes.prefs.pest || {}
      if (o.op === 'on') { ajustes.save({ pestanas: !!o.on }); fill(name) // valen para lo que se abra: reiniciando, también para las abiertas
        if ([...comun.wins].some(w => !w.esAjustes() && !!w.win.marco !== !!o.on)) salir.ofrecerReinicio(x.win, o.on ? t('Las pestañas valen para las ventanas que se abran desde ahora. ¿Reiniciar para verlas ya?') : t('Las ventanas abiertas siguen con pestañas hasta cerrarlas. ¿Reiniciar para quitarlas ya?')).then(si => si && comun.reiniciar()) }
      else if (o.op === 'avisar') ajustes.save({ pest: { ...p, avisar: !!o.on } })
      else if (pestanasM.OPC[o.op]?.includes(o.v)) { ajustes.save({ pest: { ...p, [o.op]: o.v } }); pestanasM.aplicar() }
      fill('apariencia', '', false)
    }
    else if (name === 'perfiles' && j[1] === 'perfiles') perfilOp(o)
    else if (name === 'sync' && j[1] === 'sync') syncOp(o)
    else if (name === 'sesiones' && j[1] === 'sesiones') { // renombrar, borrar o usarla en esta ventana
      if (o.op === 'use' && typeof o.n === 'string') { close(); const d = x.pagina && x.origen(); if (d) { d.usarSesion(o.n); return d.focus() } return x.useSession(o.n) }
      let text = '', bad = false
      try {
        if (o.op === 'rename' && typeof o.to === 'string' && o.to.trim()) { sesiones.rename(o.h, o.from, o.to.trim()); text = t('«{a}» ahora es «{b}»', { a: o.from, b: o.to.trim() }) }
        else if (o.op === 'del') { sesiones.remove(o.h, o.n); text = t('Sesión «{n}» borrada', { n: o.n }) }
      } catch (e) { text = t('No se pudo: {e}', { e: e.message }); bad = true }
      fill('sesiones', text, bad)
    }
    else if (name === 'acerca' && j[1] === 'acerca') { // solo los enlaces del autor y el repositorio, en el navegador del sistema
      if (o.op === 'link' && (repoLink(o.u) || o.u === `https://github.com/${pkg.author}`)) shell.openExternal(o.u).catch(() => {})
      else if (o.op === 'docs') { close(); x.docs() }
      else if (o.op === 'bienvenida') { close(); x.bienvenida() } // el recorrido otra vez
      else if (o.op === 'buscar') require('./version').buscar().then(r => run('acerca', `buscado(${JSON.stringify(r)})`))
      else if (o.op === 'instalar') require('./version').instalar().finally(() => run('acerca', 'libre()'))
    }
    else if (name === 'marcadores' && j[1] === 'marcadores') { // abrir uno (aquí, o en otra ventana) o guardar el árbol entero
      if (o.op === 'go' && typeof o.u === 'string' && o.u.trim()) return o.nueva ? x.twin(fix(o.u.trim())) : (close(), ir(o.u.trim()))
      if (o.op === 'save' && Array.isArray(o.list)) try { marcadores.write(o.list); x.paintAll() } catch (e) { fill('marcadores', t('No se pudo guardar: {e}', { e: e.message }), true) }
    }
    else if (name === 'historial' && j[1] === 'historial') { // abrir una entrada, borrarla o vaciarlo
      if (o.op === 'go' && typeof o.u === 'string') return close(), ir(o.u)
      if (o.op === 'del' && typeof o.u === 'string') olvidar(o.u)
      else if (o.op === 'delVarias' && Array.isArray(o.l)) olvidarVarias(o.l.filter(u => typeof u === 'string'))
      else if (o.op === 'clear') clear()
      fill('historial')
    }
  }
  return { open, close, hide, toggle, fill, dejar, get shown() { return shown }, get last() { return last }, views: () => Object.values(secs).map(s => s.v) }
}
