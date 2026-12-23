// Pestañas, opcionales (ajustes.json → pestanas: true, de la máquina; apagadas por defecto: cada página en su ventana).
// Una pestaña es una ventana de argonauta entera (ventana.js: su barra, sus herramientas, sus DevTools) metida en un View dentro
// de una BaseWindow compartida. Para ventana.js es su `win`: Pestana responde a lo mismo que una BaseWindow, y por eso Ctrl+Tab,
// la paleta, reabrir, restaurar y target=_blank valen igual en los dos modos. Con las pestañas apagadas nada de esto se usa.
// Un Marco es la ventana de verdad: la tira (pestanas.html), la pestaña a la vista y los eventos, que van solo a esa. Las de
// una ventana son todas del mismo perfil (o de la misma sesión aislada: clave).
// Cómo se ven y se comportan (Ajustes › Apariencia; ajustes.json → pest, de la máquina): estilo 'arriba' (la tira sobre la barra de
// título), 'una' (las pestañas dentro de la barra de título de la que está a la vista: titulo.html, sin tira) o 'abajo' (la tira
// debajo de la página); nueva: 'junto' a la que la abrió o al 'final'; cerrar: a la vista queda la de la 'derecha' o la 'ultima'
// usada; x: la ✕ 'siempre' o al pasar ('hover'); ancho: 'fijo' o 'ajustar' (que quepan todas); avisar: al cerrar una ventana con varias.
// Además de los de BaseWindow, una Pestana emite 'medida' (cambió de tamaño sin estar a la vista) y recibe 'se-queda' (no se cerró).
// Arrastrar una pestaña fuera de la barra: a la barra de otra ventana del mismo perfil, pasa a esa (también la única de la suya, que se
// cierra); a otro lugar, a una ventana nueva (si no era la única).
const { BaseWindow, View, WebContentsView, Menu, session, app, dialog, screen } = require('electron')
const { EventEmitter } = require('events')
const { t } = require('./idioma'), ajustes = require('./ajustes'), atajosM = require('./atajos'), barraM = require('./barra'), { wins } = require('./comun'), { PESTANAS, viva } = require('./vistas')

const ALTO = 38, marcos = [] // el último usado, primero
let saliendo = false; app.on('before-quit', () => { saliendo = true })
const activas = () => ajustes.prefs.pestanas === true
const OPC = { estilo: ['arriba', 'una', 'abajo'], nueva: ['junto', 'final'], cerrar: ['derecha', 'ultima'], x: ['siempre', 'hover'], ancho: ['fijo', 'ajustar'] }
const cfg = () => { const p = ajustes.prefs.pest || {}, o = { avisar: p.avisar === true }; for (const [k, l] of Object.entries(OPC)) o[k] = l.includes(p[k]) ? p[k] : l[0]; return o }
const una = () => cfg().estilo === 'una'
// Dónde se suelta una pestaña: en X11 y Windows, por la posición de las ventanas en la pantalla. En Wayland ninguna sabe dónde está (dan
// 0, 0): al soltarla, el sistema le avisa a la de abajo que entró el puntero, y se espera ese evento un momento (ESPERA)
const T = { wayland: require('./comun').wayland, ESPERA: 400 }

class Pestana extends EventEmitter {
  constructor(m) { super(); this.setMaxListeners(60); this.marco = m; this.vista = new View(); this.cerrada = false; this.llena = false; this.titulo = ''; this.icono = ''; this.d = {} }
  get real() { return this.marco.win }
  get contentView() { return this.vista }
  get visible() { return this.marco.act === this }
  get lugar() { return this.marco.l.indexOf(this) + 1 }
  isDestroyed() { return this.cerrada || this.real.isDestroyed() }
  isFocused() { return !this.isDestroyed() && this.visible && this.real.isFocused() }
  get alto() { return this.llena ? 0 : this.marco.alto } // lo que ocupa la tira
  getContentBounds() { const b = this.real.getContentBounds(), a = this.alto, y = this.marco.arriba ? a : 0; return { x: b.x, y: b.y + y, width: b.width, height: Math.max(0, b.height - a) } }
  setContentSize(w, h) { this.real.setContentSize(w, h + this.alto) }
  setTitle(s) { this.titulo = s; if (this.visible) this.real.setTitle(s) }
  setFullScreen(on) { if (this.llena === on || !this.visible) return; this.llena = on; this.real.setFullScreen(on); this.marco.colocar() }
  esconder() { if (!this.visible) { this.vista.setVisible(true); this.vista.setVisible(false) } } // la página de un window.open se cree a la vista aunque su View esté oculto: hay que ocultarlo otra vez
  mostrar() { if (!this.isDestroyed()) this.marco.activar(this) } // a la vista, sin pedir el foco
  focus() { this.mostrar(); this.real.focus() }
  close() { // como la de BaseWindow: 'close' se puede impedir; después, 'closed'
    if (this.cerrada) return
    let no = false; this.emit('close', { get defaultPrevented() { return no }, preventDefault() { no = true } })
    if (no || this.cerrada) return
    this.cerrada = true; const m = this.marco; m.soltar(this); this.emit('closed'); m.vacio()
  }
  pinta(d) { if (JSON.stringify(d) === JSON.stringify(this.d)) return; this.d = d; this.marco.pintar() } // { t: título, carga, av: una pregunta esperando, pf: el perfil }
  ponerIcono(png) { if (png === this.icono) return; this.icono = png; this.marco.pintar() }
}
for (const k of ['show', 'restore', 'minimize', 'maximize', 'unmaximize', 'isMinimized', 'isMaximized', 'isFullScreen', 'isAlwaysOnTop', 'setAlwaysOnTop', 'getBounds', 'getNormalBounds'])
  Pestana.prototype[k] = function (...a) { return this.real[k](...a) }

class Marco {
  constructor(o, clave) {
    this.clave = clave; this.o = o; this.l = []; this.act = null; this.cierre = null // cierre: se está cerrando entera ({ estados, si })
    const w = this.win = new BaseWindow(o); marcos.unshift(this)
    const v = this.tira = new WebContentsView({ webPreferences: { session: session.fromPartition('vistas') } }); w.contentView.addChildView(v); v.webContents.loadURL(viva(PESTANAS))
    v.webContents.on('did-finish-load', () => { this.cargada = true; this.pintar() }); v.webContents.on('console-message', (e, ...a) => { const s = String(e.message ?? a[1]); if (s.startsWith('arg:pest:')) try { this.op(JSON.parse(s.slice(9))) } catch (x) { console.error(`argonauta: ${x.message}`) } })
    v.webContents.on('before-input-event', (e, i) => this.act?.me?.teclas(e, i))
    w.on('focus', () => { marcos.splice(marcos.indexOf(this), 1); marcos.unshift(this); this.act?.emit('focus') })
    w.on('blur', () => this.act?.emit('blur'))
    w.on('resize', () => { this.colocar(); this.act?.emit('resize'); this.pintar() })
    w.on('maximize', () => this.pintar()); w.on('unmaximize', () => this.pintar())
    w.on('leave-full-screen', () => { const p = this.act; if (p?.llena) { p.llena = false; this.colocar(); p.emit('leave-full-screen') } })
    w.on('app-command', (e, c) => this.act?.emit('app-command', e, c))
    w.on('close', e => { // la ventana entera: cada pestaña pregunta lo suyo
      if (!this.l.length) return
      if (saliendo) { this.yendo = true; for (const p of [...this.l]) p.close(); return }
      e.preventDefault(); this.cerrar()
    })
    w.on('closed', () => { for (const p of [...this.l]) if (!p.cerrada) { p.cerrada = true; p.emit('closed') } this.l = []; marcos.splice(marcos.indexOf(this), 1); this.hermanas(); if (!v.webContents.isDestroyed()) v.webContents.close() })
  }
  get alto() { return una() ? 0 : ALTO }
  get arriba() { return cfg().estilo === 'arriba' }
  nueva({ fondo, junto } = {}) { // junto: a la derecha de la que la abrió (y de las que ya abrió)
    const p = new Pestana(this); p.primera = !this.l.length; p.fondo = !!fondo && !p.primera; p.madre = junto?.marco === this ? junto : null; const lado = p.madre && cfg().nueva === 'junto'
    let i = this.l.length; if (lado) { i = this.l.indexOf(junto) + 1; while (this.l[i]?.madre === junto) i++ }
    this.poner(p, i, !p.fondo); return p
  }
  poner(p, i, ver) {
    p.marco = this; this.l.splice(i, 0, p); p.vista.setVisible(false); this.win.contentView.addChildView(p.vista); this.medir(p)
    ver ? this.activar(p) : this.pintar(); this.hermanas()
  }
  hermanas() { for (const m of marcos) if (m !== this && m.clave === this.clave) m.pintar() } // si hay otra ventana adonde llevar la única
  otras() { return marcos.filter(m => m !== this && m.clave === this.clave && m.l.length && !m.cierre && !m.win.isDestroyed() && m.win.isVisible() && !m.win.isMinimized()) }
  barraWc() { const w = una() ? this.act?.me?.barraVista?.().webContents : this.tira.webContents; return w && !w.isDestroyed() ? w : null } // donde están las pestañas
  enBarra(pt) { // la x dentro de la barra de pestañas si ese punto de la pantalla cae ahí; si no, null
    const b = this.win.getContentBounds(), y = una() || this.arriba ? b.y : b.y + b.height - ALTO
    return pt.x >= b.x && pt.x < b.x + b.width && pt.y >= y && pt.y < y + ALTO ? pt.x - b.x : null
  }
  // Soltada fuera de la barra: a la de otra ventana, o a una nueva
  sacar(p, en) {
    const otras = this.otras(), nueva = () => { if (this.l.length > 1) this.aparte(p, en) }
    if (!otras.length) return nueva()
    if (!T.wayland()) { for (const m of otras) { const x = m.enBarra(en); if (x !== null) return m.recibir(p, this, x) } return nueva() } // la última usada, primero: la de más arriba
    let hecho = false; const quitar = []
    const fin = (m, x) => { if (hecho) return; hecho = true; for (const f of quitar) f(); m ? m.recibir(p, this, x) : nueva() }
    for (const m of otras) {
      const w = m.barraWc(); if (!w) continue
      const f = (e, ev) => { if ((ev.type === 'mouseMove' || ev.type === 'mouseEnter') && ev.y >= 0 && ev.y < ALTO) fin(m, ev.x) }
      w.on('before-mouse-event', f); quitar.push(() => { if (!w.isDestroyed()) w.off('before-mouse-event', f) })
    }
    setTimeout(() => fin(null), T.ESPERA)
  }
  async recibir(p, de, x) { // llega de otra ventana, al lugar donde se soltó (lo dice la barra)
    let i = this.l.length; try { const n = await this.barraWc()?.executeJavaScript(`lugarEn(${x | 0})`); if (Number.isInteger(n)) i = Math.max(0, Math.min(this.l.length, n)) } catch {}
    if (p.cerrada || p.marco !== de || this.win.isDestroyed() || this.cierre) return
    de.soltar(p); p.madre = null; this.poner(p, i, true); de.vacio(); this.win.focus(); for (const w of wins) w.paint()
  }
  medir(p) { const { width, height } = this.win.getContentBounds(), a = p.alto, b = { x: 0, y: this.arriba ? a : 0, width, height: Math.max(0, height - a) }, y = p.vista.getBounds(); if (b.width !== y.width || b.height !== y.height || b.y !== y.y) { p.vista.setBounds(b); return true } }
  colocar() { if (this.win.isDestroyed()) return; const { width, height } = this.win.getContentBounds(); this.tira.setBounds({ x: 0, y: this.arriba ? 0 : height - ALTO, width, height: ALTO }); this.tira.setVisible(!this.act?.llena && this.alto > 0); if (this.act) this.medir(this.act) }
  activar(p) {
    const a = this.act; if (a === p || this.win.isDestroyed()) return
    const foco = this.win.isFocused()
    if (a && !a.cerrada) {
      if (foco) a.emit('blur') // su miniatura, antes de ocultarla
      if (a.llena) { a.llena = false; this.win.setFullScreen(false); a.emit('leave-full-screen') }
    }
    this.act = p; p.fondo = false; if (p.me) p.me.used = Date.now(); this.colocar(); p.emit('medida'); p.vista.setVisible(true); if (a && !a.cerrada && a.marco === this) a.vista.setVisible(false)
    this.win.setTitle(p.titulo || 'argonauta'); if (foco) p.emit('focus'); this.pintar()
  }
  soltar(p) { // sale de esta ventana: a la vista queda la que la abrió, o la de al lado
    const i = this.l.indexOf(p); if (i < 0) return
    this.l.splice(i, 1); const sigue = cfg().cerrar === 'ultima' ? this.l.reduce((a, x) => (x.me?.used || 0) > (a?.me?.used || 0) ? x : a, null) : p.madre && this.l.includes(p.madre) && this.l[i]?.madre !== p.madre ? p.madre : this.l[i] || this.l[i - 1]
    if (this.act === p) { if (p.llena) { p.llena = false; this.win.setFullScreen(false) } if (sigue) this.activar(sigue); else this.act = null }
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(p.vista)
    for (const x of this.l) if (x.madre === p) x.madre = null
    this.pintar(); this.hermanas()
  }
  vacio() { if (!this.l.length && !this.yendo && !this.win.isDestroyed()) this.win.destroy() }
  // Cerrarla entera, de a una pestaña: si en alguna el usuario se queda, las que faltan siguen abiertas
  async cerrar() {
    if (this.cierre) return
    const n = this.l.length
    if (n > 1 && cfg().avisar) { // como Firefox: antes de cerrar varias
      this.cierre = { estados: [], si: false }; this.win.focus()
      const r = await dialog.showMessageBox(this.win, { type: 'question', message: t('¿Cerrar {n} pestañas?', { n }), detail: t('Se cierra la ventana con todas sus pestañas.'), buttons: [t('Cancelar'), t('Cerrar')], defaultId: 1, cancelId: 0, noLink: true }).catch(() => ({ response: 0 }))
      this.cierre = null; if (!r.response || this.win.isDestroyed()) return
    }
    const l = [...this.l], g = this.cierre = { estados: l.map(p => p.me?.state()).filter(Boolean), si: false } // para la próxima vez, todas
    for (const p of l) {
      if (p.cerrada || p.marco !== this) continue
      const fin = new Promise(r => { p.once('closed', () => r(true)); p.once('se-queda', () => r(false)) })
      p.close(); if (!p.cerrada && !await fin) break
    }
    if (this.cierre === g) this.cierre = null
  }
  ir(d) { const n = this.l.length; if (n > 1) this.activar(this.l[(this.l.indexOf(this.act) + d + n) % n]) }
  aparte(p, en) { // a una ventana nueva, con lo que tiene: la página no se recarga. en: donde se soltó al arrastrarla (en Wayland la pone el sistema)
    if (this.l.length < 2) return
    const { width, height } = this.win.getNormalBounds(), { x, y, ...o } = this.o
    if (en) { const a = screen.getDisplayNearestPoint(en).workArea; o.x = Math.max(a.x, Math.min(en.x - 120, a.x + a.width - width)); o.y = Math.max(a.y, Math.min(en.y - 18, a.y + a.height - height)) }
    const m = new Marco({ ...o, width, height }, this.clave)
    this.soltar(p); p.madre = null; m.poner(p, 0, true); for (const w of wins) w.paint()
  }
  op(o) {
    if (o.op === 'nueva') return this.act?.me?.pestana()
    if (o.op === 'min') return this.win.minimize()
    if (o.op === 'max') return this.win.isMaximized() ? this.win.unmaximize() : this.win.maximize()
    if (o.op === 'salir') return this.win.close()
    if (o.op === 'perfil') return this.act?.me?.pastilla(o.x | 0)
    if (o.op === 'barramenu') return barraM.menu(this.win, this.act?.me?.PG, () => this.act?.me?.ajustes('apariencia'))
    const p = this.l.find(p => p.me?.n === o.id); if (!p) return
    if (o.op === 'ir') { this.activar(p); if (this.win.isFocused()) p.emit('focus') } // también si ya estaba: el foco vuelve a la página
    else if (o.op === 'cerrar') p.close()
    else if (o.op === 'mover') { this.l.splice(this.l.indexOf(p), 1); this.l.splice(Math.max(0, Math.min(this.l.length, o.a | 0)), 0, p); this.pintar() }
    else if (o.op === 'sacar') this.sacar(p, { x: o.x | 0, y: o.y | 0 })
    else if (o.op === 'menu') this.menu(p)
  }
  menu(p) {
    const varias = this.l.length > 1, cerrar = l => { (async () => { for (const x of l) { const fin = new Promise(r => { x.once('closed', () => r(true)); x.once('se-queda', () => r(false)) }); x.close(); if (!x.cerrada && !await fin) return } })() }
    Menu.buildFromTemplate([
      { label: t('Pestaña nueva'), click: () => p.me.pestana() },
      { label: t('Recargar'), click: () => p.me.recargar() },
      { label: t('Duplicar'), click: () => p.me.duplicar() },
      { label: t('Pasar a una ventana nueva'), enabled: varias, click: () => this.aparte(p) },
      { type: 'separator' },
      { label: t('Cerrar'), click: () => p.close() },
      { label: t('Cerrar las otras'), enabled: varias, click: () => cerrar(this.l.filter(x => x !== p)) },
      { label: t('Cerrar las de la derecha'), enabled: p.lugar < this.l.length, click: () => cerrar(this.l.slice(p.lugar)) },
      { label: t('Reabrir la última que cerraste'), click: () => p.me.reabrir() },
    ]).popup({ window: this.win })
  }
  pintar() {
    if (this.pronto) return
    this.pronto = setImmediate(() => {
      this.pronto = null; if (this.win.isDestroyed()) return
      const l = this.l.filter(p => p.me).map((p, i) => ({ id: p.me.n, t: p.d.t || t('Pestaña nueva'), u: p.d.u || '', carga: !!p.d.carga, av: !!p.d.av && !p.visible, ic: p.icono, act: p.visible, n: i < 9 ? i + 1 : 0 }))
      const c = cfg(), s = { l, otras: this.otras().length > 0, pf: this.act?.d.pf || null, max: this.win.isMaximized(), mm: !barraM.ocultos().includes('mm'), nueva: atajosM.texto('pestana'), cerrar: atajosM.texto('cerrar'), x: c.x, ancho: c.ancho }
      if (c.estilo === 'una') return this.act?.me?.tira(s) // en la barra de título de la que está a la vista
      const w = this.tira.webContents; if (w.isDestroyed() || !this.cargada) return // cargada: en did-finish-load isLoading() todavía puede decir que sí
      w.executeJavaScript(`state(${JSON.stringify(s)})`).catch(() => {})
    })
  }
}

// Dónde se abre una ventana nueva: null, en una suya (como siempre). de: la ventana (su `me`) que la pide: desde una pestaña, otra
// pestaña aunque se hayan apagado; aparte: en otra ventana; clave: el perfil o la sesión aislada
const donde = ({ de, aparte, fondo, junto, clave, o }) => {
  const suyo = de?.win.marco; if (!suyo && !activas()) return null
  const m = aparte ? null : suyo?.clave === clave ? suyo : marcos.find(m => m.clave === clave && !m.cierre && m.l.length)
  return (m || new Marco(o, clave)).nueva({ fondo, junto: junto ? de?.win : null })
}

// Cambió el estilo (Ajustes › Apariencia, aquí o en otro proceso): las ventanas abiertas, ya
const aplicar = () => { for (const m of marcos) { m.colocar(); for (const p of m.l) { if (!una()) p.me?.tira(null); p.me?.paint() } m.act?.emit('medida'); m.pintar() } }

module.exports = { activas, donde, cfg, una, aplicar, OPC, marcos, T }
