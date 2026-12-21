// Almacenamiento de la página (Ctrl+Alt+S, la paleta o la llave; ventana.js crea uno por ventana con su contexto x):
// localStorage y sessionStorage (en el mundo aislado 1001: comparte el storage con la página) y las cookies del sitio
// (de la sesión, con las HttpOnly), para ver, editar, agregar o borrar valores sueltos sin abrir las DevTools.
// x: win, front, mem, help, bar, pal, mkv, wc, ses, failed, blank, note, layout, rest, onEsc, msg, reload
const { WebContentsView, clipboard } = require('electron')
const { t } = require('./idioma')
const { ALMACEN, viva } = require('./vistas')

const READ = `JSON.stringify([localStorage, sessionStorage].map(s => { const o = []; for (let i = 0; i < s.length; i++) { const k = s.key(i); o.push([k, s.getItem(k)]) } return o }))`
const urlOf = c => `${c.secure ? 'https' : 'http'}://${c.domain.replace(/^\./, '')}${c.path || '/'}` // para cookies.set y remove
const same = (a, b) => a.name === b.name && a.domain === b.domain && a.path === b.path

module.exports = x => {
  let v = null, origin = ''
  const page = () => { const u = x.failed ? '' : x.wc.getURL(); return /^https?:/.test(u) ? new URL(u) : null }
  const world = code => x.wc.executeJavaScriptInIsolatedWorld(1001, [{ code }])
  const cookies = async u => { // las que se mandan a esta página y las del host (también las de otras rutas), sin repetir
    const all = [...await x.ses.cookies.get({ url: u.origin + '/' }), ...await x.ses.cookies.get({ domain: u.hostname })]
    return all.filter((c, i) => all.findIndex(d => same(c, d)) === i).sort((a, b) => a.name.localeCompare(b.name))
  }
  const data = async () => {
    const u = page(); if (!u) return null
    const [l, s] = JSON.parse(await world(READ))
    const ck = (await cookies(u)).map(c => ({ name: c.name, value: c.value, domain: c.domain, path: c.path, hostOnly: !!c.hostOnly, secure: !!c.secure,
      httpOnly: !!c.httpOnly, sameSite: c.sameSite, session: !!c.session, expira: c.expirationDate ? Math.round(c.expirationDate * 1000) : 0 }))
    return { origin: u.origin, host: u.hostname, local: l, session: s, cookies: ck }
  }
  const send = async (msg = '', bad = false) => {
    const d = await data().catch(e => ({ error: e.message }))
    if (!d) return hide()
    v.webContents.executeJavaScript(`load(${JSON.stringify(d)}, ${JSON.stringify(msg)}, ${bad})`).catch(() => {})
  }
  const store = t => t === 'local' ? 'localStorage' : 'sessionStorage'
  const op = async o => {
    const u = page(); if (!u) return
    const k = JSON.stringify(String(o.k ?? '')), val = JSON.stringify(String(o.v ?? ''))
    if (o.op === 'copiar') return clipboard.writeText(String(o.v ?? '')).then(() => x.note(t('Valor copiado'), 'ok')).catch(() => {})
    if (o.op === 'recargar') return x.reload()
    let msg = ''
    if (o.t === 'local' || o.t === 'session') {
      const s = store(o.t)
      if (o.op === 'set') { await world(`${o.old != null && o.old !== o.k ? `${s}.removeItem(${JSON.stringify(String(o.old))}); ` : ''}${s}.setItem(${k}, ${val})`); msg = t('Guardado «{k}»', { k: o.k }) }
      else if (o.op === 'del') { await world(`${s}.removeItem(${k})`); msg = t('Borrado «{k}»', { k: o.k }) }
      else if (o.op === 'clear') { await world(`${s}.clear()`); msg = t('{s} vacío', { s }) }
    } else if (o.t === 'cookie') {
      const all = await cookies(u), old = o.id && all.find(c => same(c, o.id))
      if (o.op === 'set') {
        const base = old || { domain: u.hostname, path: '/', hostOnly: true, secure: u.protocol === 'https:', httpOnly: false, sameSite: 'lax', session: true }
        if (old && old.name !== o.k) await x.ses.cookies.remove(urlOf(old), old.name)
        await x.ses.cookies.set({ url: urlOf(base), name: String(o.k), value: String(o.v ?? ''), path: base.path, secure: base.secure, httpOnly: base.httpOnly,
          sameSite: base.sameSite, ...(base.hostOnly ? {} : { domain: base.domain }), ...(base.session ? {} : { expirationDate: base.expirationDate }) })
        msg = t('Cookie «{k}» guardada', { k: o.k })
      } else if (o.op === 'del' && old) { await x.ses.cookies.remove(urlOf(old), old.name); msg = t('Cookie «{k}» borrada', { k: old.name }) }
      else if (o.op === 'clear') { for (const c of all) await x.ses.cookies.remove(urlOf(c), c.name); msg = all.length === 1 ? t('1 cookie borrada') : t('{n} cookies borradas', { n: all.length }) }
    }
    send(msg ? msg + ' · ' + t('la página lo ve al leerlo de nuevo (o al recargar)') : '')
  }
  const show = async tab => { // tab: 'local', 'session' o 'cookie' (sin decir cuál, la última)
    if (!page()) return x.note(t('El almacenamiento es de un sitio: abre primero la página'), 'warn')
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(ALMACEN)); x.onEsc(v, hide)
      x.msg(v, m => {
        if (m === 'arg:alm-close') return hide()
        if (!m.startsWith('arg:alm:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        op(o).catch(e => send(t('No se pudo: {e}', { e: e.message }), true))
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const go = () => { if (tab) v.webContents.executeJavaScript(`ir(${JSON.stringify(tab)})`).catch(() => {}); send() }
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', go) : go()
  }
  const hide = () => { if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  return {
    show,
    toggle: () => v?.getVisible() ? hide() : show(),
    loaded: () => v?.getVisible() && send(), // la página recargó o navegó: los datos nuevos (o se cierra, si ya no es un sitio)
    views: () => [v],
  }
}
