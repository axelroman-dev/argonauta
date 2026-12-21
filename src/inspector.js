// Inspector de la URL (Ctrl+Alt+L, clic derecho en la URL de la barra de título, la paleta o la llave; ventana.js crea
// uno por ventana con su contexto x): la URL en partes y sus parámetros para editarlos (inspector.html), y copiarla como
// curl o fetch. El curl lleva las cookies de la sesión para esa URL y los encabezados extra del perfil (encabezados.json):
// así reproduce lo que hace la página, también con el login.
// x: win, front, mem, bar, pal, mkv, wc, ses, P, failed, blank, pageTitle, note, layout, rest, onEsc, msg, over, nav, twin, otro, params (params.js del perfil)
const { WebContentsView, clipboard } = require('electron')
const { t } = require('./idioma'), { local } = require('./comun')
const { INSPECTOR, viva } = require('./vistas')
const red = require('./red'), { curl, fetchJs } = require('./reporte')

module.exports = x => {
  let v = null
  const actual = () => x.failed || (x.blank() ? '' : x.wc.getURL())
  const guardados = u => /^https?:/.test(u) ? x.params().paramsFor(u) : []
  const send = () => { const u = actual(); v.webContents.executeJavaScript(`load(${JSON.stringify({ url: u, titulo: x.failed ? '' : x.pageTitle || '', guardados: guardados(u), local: local(u), nombre: !!x.nombreDe?.(u) })})`).catch(() => {}) }
  const op = async o => {
    if (o.op === 'go') {
      const u = String(o.u || ''); if (!/^(https?|file):/i.test(u)) return
      hide(); return o.nueva ? x.twin(u) : x.nav(u)
    }
    if (o.op === 'otro') { hide(); return x.otro() }
    if (o.op === 'nombre') { hide(); return x.nombrar() }
    if (o.op === 'guardar' || o.op === 'olvidar') { // parámetros guardados del host (params.json): la lista vuelve a la vista, sin tocar lo editado
      const u = actual(), k = String(o.k || ''), val = String(o.v ?? ''); if (!/^https?:/.test(u) || !k) return
      o.op === 'guardar' ? x.params().add(u, k, val) : x.params().remove(u, k, val)
      return v.webContents.executeJavaScript(`guardados(${JSON.stringify(guardados(u))})`).catch(() => {})
    }
    let text = '', aviso = ''
    if (o.op === 'texto') { text = String(o.v ?? ''); aviso = t('Copiado como {q}', { q: String(o.que || '') }) }
    else if (o.op === 'copiar') {
      const u = String(o.u || ''); if (!/^https?:/i.test(u)) return x.note(t('curl y fetch son para direcciones http o https'), 'warn')
      const h = { ...(red.headersFor(u, x.P) || {}) }
      if (o.como === 'fetch') { text = fetchJs({ method: 'GET', url: u, reqHeaders: h }); aviso = t('Copiado como {q}', { q: 'fetch' }) }
      else {
        const ck = await x.ses.cookies.get({ url: u }).catch(() => [])
        text = curl({ method: 'GET', url: u, reqHeaders: { ...h, ...(ck.length ? { Cookie: ck.map(c => `${c.name}=${c.value}`).join('; ') } : {}) } })
        aviso = t('Copiado como {q}', { q: 'curl' }) + (ck.length || Object.keys(h).length ? ' · ' + t('lleva las cookies y los encabezados de la sesión: cuidado al compartirlo') : '')
      }
    } else return
    await clipboard.writeText(text); x.note(aviso, 'ok')
  }
  const show = () => {
    const u = actual(); if (!/^(https?|file):/i.test(u)) return x.note(t('No hay una URL que inspeccionar: abre primero una página'), 'warn')
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(INSPECTOR)); x.onEsc(v, hide)
      x.msg(v, m => {
        if (m === 'arg:url-close') return hide()
        if (!m.startsWith('arg:url:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        op(o).catch(e => x.note(t('No se pudo: {e}', { e: e.message }), 'err'))
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', send) : send()
  }
  const hide = () => { if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  return {
    toggle: () => v?.getVisible() ? hide() : show(),
    loaded: () => v?.getVisible() && send(), // la página navegó con el inspector abierto: la URL nueva
    views: () => [v],
  }
}
