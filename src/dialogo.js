// La tarjeta con la que argonauta pregunta, una por ventana (ventana.js, con su contexto x). Reemplaza a los chips de la segunda
// fila (pasaban desapercibidos) y a las cajas del sistema de Electron para alert() y confirm(). Dos modos:
// - pregunta (permisos, guardar el usuario y la clave): arriba, al centro de la página, sin bloquearla ni tomar el foco (un
//   Enter a destiempo no debe permitir nada); la vista mide lo que la tarjeta.
// - diálogo de la página (alert, confirm, prompt): oscurece la página, que está detenida esperándolo, y toma el foco. Desde el
//   segundo se puede callar a la página (hasta que navegue).
// prompt() no existe en Electron (lanza un error): dialogo-pagina.js lo reemplaza y pregunta por aquí.
// El de «¿Salir sin guardar?» sigue siendo del sistema: Electron lo decide de forma síncrona (salir.js).
// x: win, mem, wc, per (permisos.deVentana), log (login.js), over, encima, layout, rest, onEsc, msg, pausa
const { ipcMain, WebContentsView } = require('electron')
const { t } = require('./idioma'), { wins } = require('./comun'), { DIALOGO, viva } = require('./vistas')
const atajosM = require('./atajos')

const ANCHO = 460
const quien = u => { try { const a = new URL(u); return a.host || (a.protocol === 'file:' ? decodeURIComponent(a.pathname.split('/').pop()) : '') } catch { return '' } }

// prompt(): la página espera la respuesta (sendSync) hasta que se le da returnValue
ipcMain.on('arg:prompt', (e, texto, valor) => {
  const w = [...wins].find(w => w.tiene(e.sender)), dar = r => { try { e.returnValue = r } catch {} }
  if (!w) return dar(null) // un popup: no tiene tarjeta
  w.dialogo.prompt(e.sender, { u: e.senderFrame?.url || '', texto: String(texto), valor: String(valor), dar })
})

module.exports = x => {
  let v = null, cola = [], vista = null, n = 0, alto = 0, ancho = 0, veces = 0, callada = false, yendo = false // vista: lo que se muestra (el objeto de la pregunta)
  const modal = () => !!vista && vista === cola[0]

  const datos = f => {
    if (f === cola[0] && f.tipo === 'elegir') return { modal: true, icono: 'clave', titulo: f.titulo, texto: f.texto, entrada: null,
      botones: [{ k: 'no', n: t('Cancelar') }, ...f.opciones.map((n, i) => ({ k: 'o' + i, n, pri: i === f.opciones.length - 1 }))] }
    if (f === cola[0] && f.tipo === 'clave') return { modal: true, titulo: f.titulo, texto: f.texto, entrada: '', clave: true, botones: [{ k: 'no', n: t('Cancelar') }, { k: 'si', n: f.boton, pri: true }] }
    if (f === cola[0]) {
      const h = quien(f.u), no = { k: 'no', n: t('Cancelar') }, si = { k: 'si', n: t('Aceptar'), pri: true }
      return { modal: true, titulo: h ? t('{h} dice', { h }) : t('Esta página dice'), texto: f.texto, entrada: f.tipo === 'prompt' ? f.valor : null, botones: f.tipo === 'alert' ? [si] : [no, si], callar: f.vez > 1 }
    }
    if (f === x.per.pregunta && f.app) return { icono: 'app', titulo: f.titulo, texto: f.texto, botones: [{ k: 'no', n: t('Cancelar') }, { k: 'si', n: t('Abrir'), pri: true }] }
    if (f === x.per.pregunta) return { icono: f.que[0], titulo: f.texto, texto: f.queda ? t('Se recuerda en este perfil; lo cambias en ⓘ') : t('Vale hasta cerrar argonauta; lo cambias en ⓘ'),
      botones: [{ k: 'no', n: t('Bloquear') }, { k: 'si', n: t('Permitir'), pri: true }] }
    if (f.bw) return { icono: 'clave', titulo: f.act ? t('¿Actualizar la clave de «{u}» en {g}?', { u: f.u, g: f.g }) : f.u ? t('¿Guardar el usuario y la clave de «{u}»?', { u: f.u }) : t('¿Guardar la clave?'),
      texto: f.act ? t('{g} tiene otra clave para este usuario en {h}', { g: f.g, h: f.host }) : t('En tu bóveda de {g}, para {h}', { g: f.g, h: f.host }),
      botones: [{ k: 'gnunca', n: t('Nunca en este sitio') }, { k: 'gno', n: t('No') }, ...(f.cred ? [{ k: 'gcred', n: t('En Usuarios de prueba') }] : []), { k: 'gbw', n: f.act ? t('Actualizar') : t('Guardar en {g}', { g: f.g }), pri: true }] }
    return { icono: 'clave', titulo: f.u ? t('¿Guardar el usuario y la clave de «{u}»?', { u: f.u }) : t('¿Guardar la clave?'), texto: atajosM.en(t('En Usuarios de prueba: el login de {h} los ofrecerá (Ctrl+U)', { h: f.host })),
      botones: [{ k: 'gnunca', n: t('Nunca en este sitio') }, { k: 'gno', n: t('No') }, { k: 'gcred', n: t('Guardar'), pri: true }] }
  }
  const responder = (f, k, o = {}) => { // k: el botón, o null (✕ o Esc)
    if (f === cola[0]) {
      cola.shift(); if (o.callar) callada = true
      if (f.tipo === 'elegir') f.dar(/^o\d+$/.test(k || '') ? +k.slice(1) : null)
      else f.dar(k === 'si', typeof o.texto === 'string' ? o.texto : '')
    } else if (f === x.per.pregunta) x.per.contestar(k === 'si' ? true : k === 'no' ? false : null)
    else if (f === x.log.pregunta) x.log.answer(k || 'gno')
    paint()
  }
  const crear = () => {
    v = new WebContentsView({ webPreferences: { ...x.mem, focusOnNavigation: false } }); // sin esto, al cargar le quita el foco a la página
    v.setBackgroundColor('#0000'); v.setVisible(false)
    x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(DIALOGO)); x.onEsc(v, () => vista && responder(vista, null))
    x.msg(v, m => {
      const h = /^arg:dlg-alto:(\d+):(\d+)$/.exec(m)
      if (h) { if (+h[1] === n && vista && !modal()) alto = +h[2], x.layout(), v.setVisible(true); return }
      if (!m.startsWith('arg:dlg:')) return
      let o; try { o = JSON.parse(m.slice(8)) } catch { return }
      if (o.id === n && vista) responder(vista, o.k, o) // id: un doble clic no contesta también la siguiente
    })
  }
  const paint = () => { // lo que toca mostrar: primero los diálogos de la página, que la tienen detenida
    if (x.win.isDestroyed()) return
    const f = cola[0] || x.per.pregunta || x.log.pregunta || null; if (f === vista) return
    const foco = !!v && !v.webContents.isDestroyed() && v.webContents.isFocused(); vista = f; alto = 0; n++
    if (!f) { v?.setVisible(false); if (foco) x.rest(); return }
    if (!v) crear()
    const c = x.win.contentView, m = modal(); c.removeChildView(v); c.addChildView(v, m ? x.encima() : x.over()); v.setVisible(m); x.layout() // la pregunta, al saber su alto
    const run = id => id === n && v.webContents.executeJavaScript(`open(${JSON.stringify({ ...datos(f), id, ancho })})`).catch(() => {}), id = n
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', () => run(id)) : run(id)
    if (m ? x.win.isFocused() : foco) m ? v.webContents.focus() : x.rest()
  }
  const bounds = p => { // p: el área de la página
    if (!v) return
    const w = Math.min(ANCHO, p.width)
    if (w !== ancho) { ancho = w; if (vista && !modal() && !v.webContents.isLoading()) v.webContents.executeJavaScript(`medir(${w})`).catch(() => {}) }
    v.setBounds(modal() ? p : { x: p.x + Math.round((p.width - w) / 2), y: p.y, width: w, height: Math.min(alto, p.height) })
  }
  const entra = (w, f) => {
    if (w !== x.wc || callada || yendo) return f.dar(false, '')
    f.vez = ++veces; cola.push(f); paint()
  }
  const vigilar = w => { // en cada página que crea mount: en lugar de la caja del sistema
    fuera(); w.removeAllListeners('-run-dialog')
    w.on('-run-dialog', (i, cb) => entra(w, { tipo: i.dialogType === 'confirm' ? 'confirm' : 'alert', u: i.frame?.url || '', texto: i.messageText, dar: (ok, s) => { if (!w.isDestroyed()) cb(ok, s) } }))
    w.on('-cancel-dialogs', () => w === x.wc && fuera()) // navegó o se cerró: Chromium ya los dio por cancelados
  }
  const prompt = (w, { dar, ...f }) => { x.pausa(); entra(w, { ...f, tipo: 'prompt', dar: (ok, s) => dar(ok ? s : null) }) }
  // La contraseña maestra de un gestor (gestores.js): la pide argonauta, no la página; da la clave o null
  const clave = ({ titulo, texto, boton }) => new Promise(r => { cola.push({ tipo: 'clave', titulo, texto, boton, dar: (ok, s) => r(ok && s ? s : null) }); paint() })
  // Una de varias opciones (passkeys.js: con qué passkey entrar, o dónde guardarla); da su número o null
  const elegir = ({ titulo, texto, opciones }) => new Promise(r => { cola.push({ tipo: 'elegir', titulo, texto, opciones, dar: r }); paint() })
  const fuera = () => { const l = cola; cola = []; veces = 0; callada = yendo = false; for (const f of l) if (f.tipo === 'elegir') f.dar(null); else if (f.tipo === 'prompt' || f.tipo === 'clave') f.dar(false); paint() }
  const cerrar = () => { const l = cola; cola = []; callada = true; for (const f of l) f.dar(false, ''); paint() } // se va a cerrar la ventana: que la página siga
  // El usuario recarga o va a otra página con uno abierto: la navegación espera a la página, que espera la respuesta. Se contestan
  // con «no», y los que siga pidiendo mientras se va, también
  const navega = () => { if (!cola.length) return; yendo = true; const l = cola; cola = []; for (const f of l) f.dar(false, ''); paint() }
  return { navega, quieta: () => { yendo = false }, paint, bounds, vigilar, prompt, clave, elegir, fuera, cerrar, get modal() { return modal() ? v : null } }
}
