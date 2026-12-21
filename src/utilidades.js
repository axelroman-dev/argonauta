// Utilidades (el botón { } de la barra de título, Ctrl+Alt+J o la paleta; ventana.js crea uno por ventana con su contexto
// x): conversores y generadores sueltos (JSON, Base64, hash, UUID, regex…), al estilo de it-tools. Van aparte de la llave:
// aquellas son de la página abierta; estas no la miran y sirven también en una ventana en blanco. Todo es local: nada sale
// a la red ni se guarda (lo escrito dura lo que la ventana). Casi todo lo hace la vista; aquí, lo que necesita Node: los
// hash, las firmas y scrypt (crypto.subtle no existe en una página data:), el QR y el portapapeles.
// x: win, front, mem, bar, pal, mkv, note, layout, rest, onEsc, msg, over
const { WebContentsView, clipboard } = require('electron'), crypto = require('crypto')
const { t } = require('./idioma'), qr = require('./qr')
const { UTILIDADES, viva } = require('./vistas')

const HASH = ['md5', 'sha1', 'sha256', 'sha512']
const hashes = (v, clave) => HASH.map(a => (clave ? crypto.createHmac(a, clave) : crypto.createHash(a)).update(v, 'utf8').digest('hex'))

// Firma de un JWT (HS256, HS384, HS512), en base64url; es64: la clave viene en base64 (jjwt y otros)
const firma = o => crypto.createHmac(o.alg === 'HS512' ? 'sha512' : o.alg === 'HS384' ? 'sha384' : 'sha256', o.es64 ? Buffer.from(String(o.clave), 'base64') : String(o.clave)).update(String(o.v)).digest('base64url')

// Contraseñas con scrypt (el BoringSSL de Electron no trae Argon2), en el formato PHC que entienden otras bibliotecas
// (passlib): $scrypt$ln=17,r=8,p=1$sal$hash, en base64 sin relleno. Asíncrono: no detiene al navegador
const b64 = b => b.toString('base64').replace(/=+$/, '')
const derivar = (clave, sal, largo, ln, r, p) => new Promise((ok, no) =>
  crypto.scrypt(clave, sal, largo, { N: 2 ** ln, r, p, maxmem: 128 * r * (2 ** ln + p + 2) * 2 }, (e, h) => e ? no(e) : ok(h)))
const hashear = async (clave, ln) => { const sal = crypto.randomBytes(16); return `$scrypt$ln=${ln},r=8,p=1$${b64(sal)}$${b64(await derivar(clave, sal, 32, ln, 8, 1))}` }
const comprobar = async (clave, hash) => { // true, false, o null si no es un hash que se pueda comprobar (o pide más de 1 GB)
  const m = /^\$scrypt\$ln=(\d{1,2}),r=(\d{1,3}),p=(\d{1,2})\$([A-Za-z0-9+/]+)=*\$([A-Za-z0-9+/]+)=*$/.exec(hash.trim()); if (!m) return null
  const [ln, r, p] = [+m[1], +m[2], +m[3]], h = Buffer.from(m[5], 'base64')
  if (!ln || !r || !p || p > 16 || 128 * r * 2 ** ln > 2 ** 30 || h.length < 16 || h.length > 128) return null
  return crypto.timingSafeEqual(h, await derivar(clave, Buffer.from(m[4], 'base64'), h.length, ln, r, p))
}

module.exports = x => {
  let v = null
  // n: el número del pedido, para que la vista ignore las respuestas de uno anterior
  const reply = (n, r) => { try { v.webContents.executeJavaScript(`respuesta(${n | 0}, ${JSON.stringify(r)})`).catch(() => {}) } catch {} } // la ventana pudo cerrarse mientras tanto
  const op = o => {
    const s = String(o.v ?? '')
    if (o.op === 'copiar') return clipboard.writeText(s).then(() => x.note(t('Copiado'), { tono: 'ok', id: 'uti' })).catch(() => {})
    if (o.op === 'hash') return reply(o.n, hashes(s, String(o.clave ?? '')))
    if (o.op === 'firma') return reply(o.n, firma(o))
    if (o.op === 'scrypt') return hashear(s, [15, 16, 17].includes(o.ln) ? o.ln : 17).then(h => reply(o.n, h), () => reply(o.n, ''))
    if (o.op === 'comprobar') return comprobar(s, String(o.hash ?? '')).then(r => reply(o.n, r), () => reply(o.n, null))
    if (o.op === 'qr') { let r = ''; try { r = 'data:image/svg+xml;base64,' + Buffer.from(qr.svg(s)).toString('base64') } catch {} return reply(o.n, r) }
  }
  const show = () => {
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(UTILIDADES)); x.onEsc(v, hide)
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
