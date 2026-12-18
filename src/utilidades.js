// Utilidades (el botón { } de la barra de título, Ctrl+Alt+J o la paleta; ventana.js crea uno por ventana con su contexto
// x): conversores y generadores sueltos (JSON, Base64, hash, UUID, regex…), al estilo de it-tools. Van aparte de la llave:
// aquellas son de la página abierta; estas no la miran y sirven también en una ventana en blanco. Todo es local: nada sale
// a la red ni se guarda (lo escrito dura lo que la ventana). Casi todo lo hace la vista; aquí, lo que necesita Node: los
// hash (crypto.subtle no existe en una página data:), el QR y el portapapeles.
// x: win, front, mem, bar, pal, mkv, note, layout, rest, onEsc, msg, over
const { WebContentsView, clipboard } = require('electron'), crypto = require('crypto')
const { t } = require('./idioma'), qr = require('./qr')
const { UTILIDADES } = require('./vistas')

const HASH = ['md5', 'sha1', 'sha256', 'sha512']
const hashes = (v, clave) => HASH.map(a => (clave ? crypto.createHmac(a, clave) : crypto.createHash(a)).update(v, 'utf8').digest('hex'))

module.exports = x => {
  let v = null
  // n: el número del pedido, para que la vista ignore las respuestas de uno anterior
  const reply = (n, r) => v.webContents.executeJavaScript(`respuesta(${n | 0}, ${JSON.stringify(r)})`).catch(() => {})
  const op = o => {
    const s = String(o.v ?? '')
    if (o.op === 'copiar') return clipboard.writeText(s).then(() => x.note(t('Copiado'), { tono: 'ok', id: 'uti' })).catch(() => {})
    if (o.op === 'hash') return reply(o.n, hashes(s, String(o.clave ?? '')))
    if (o.op === 'qr') { let r = ''; try { r = 'data:image/svg+xml;base64,' + Buffer.from(qr.svg(s)).toString('base64') } catch {} return reply(o.n, r) }
  }
  const show = () => {
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(UTILIDADES); x.onEsc(v, hide)
      x.msg(v, m => {
        if (m === 'arg:uti-close') return hide()
        if (!m.startsWith('arg:uti:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        op(o)
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const send = () => v.webContents.executeJavaScript('abrir()').catch(() => {})
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', send) : send()
  }
  const hide = () => { if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  return { toggle: () => v?.getVisible() ? hide() : show(), views: () => [v] }
}
