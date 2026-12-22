// La bóveda de Bitwarden (el botón del escudo, Ctrl+Shift+Y o la paleta; ventana.js crea una por ventana con su contexto x): como
// la ventanita de la extensión oficial, una tarjeta sobre la página: las cuentas de este sitio primero, buscar, ver (copiar el usuario,
// la clave y el código), crear, editar y borrar, y generar contraseñas. Todo va por bw serve (gestores.js), que guarda en el servidor
// de Bitwarden: argonauta no guarda nada. La vista (boveda.html) pide con arg:bov:{ n, op, … } y main contesta respuesta(n, datos).
// x: win, P, front, mem, bar, pal, mkv, note, layout, rest, onEsc, msg, over, url (la de la página), twin (abrir en otra ventana)
const { WebContentsView, clipboard } = require('electron')
const { t } = require('./idioma'), gestores = require('./gestores'), totp = require('./totp')
const { BOVEDA, viva } = require('./vistas')

// Lo que se muestra en la lista (sin la clave ni el secreto del código)
const resumen = i => ({ id: i.id, n: String(i.name || ''), u: String(i.login?.username || ''), uri: String(i.login?.uris?.[0]?.uri || ''), tipo: i.type,
  fav: !!i.favorite, totp: !!i.login?.totp, pk: !!i.login?.fido2Credentials?.length, carpeta: i.folderId || '' })
// Un ítem completo para el detalle y el editor; el código, ya calculado
const detalle = i => ({ ...resumen(i), p: String(i.login?.password || ''), secreto: String(i.login?.totp || ''), codigo: i.login?.totp ? totp.codigo(i.login.totp) : null,
  uris: (i.login?.uris || []).map(x => String(x.uri || '')).filter(Boolean), notas: String(i.notes || ''),
  pks: (i.login?.fido2Credentials || []).map(f => ({ rp: f.rpId, u: f.userName || f.userDisplayName || '', fecha: f.creationDate })), editado: i.revisionDate })
const host = u => { try { return new URL(u).hostname } catch { return '' } }

let borrarT = null // el portapapeles con una clave se vacía a los 60 s, si sigue ahí
const copiar = async (s, secreto) => { // en Electron 45 el portapapeles es asíncrono
  await clipboard.writeText(s); clearTimeout(borrarT)
  if (secreto) borrarT = setTimeout(async () => { if (await clipboard.readText() === s) clipboard.writeText('') }, 60000)
}

module.exports = Object.assign(x => {
  const bw = () => gestores.de(x.P).gestor('bitwarden') // el del perfil de la ventana
  let v = null
  const reply = (n, r) => { try { v.webContents.executeJavaScript(`respuesta(${n | 0}, ${JSON.stringify(r)})`).catch(() => {}) } catch {} }
  const ops = {
    async estado() {
      const g = bw(); if (!g.on()) return { estado: 'apagado' }
      const e = await g.estado(), u = x.url(), o = { estado: e, host: host(u) }
      if (e === 'unlocked') {
        if (/^https?:/.test(u)) o.sitio = ((await g.buscar(u)).items || []).map(i => ({ id: i.id, n: i.n, u: i.u, totp: !!i.totp, pk: !!i.pk.length }))
        o.carpetas = (await g.carpetas()).filter(c => c.id).map(c => ({ id: c.id, n: c.name }))
      }
      return o
    },
    async lista(o) { return (await bw().lista(String(o.q || ''))).filter(i => i.type === 1 || i.type === 2).map(resumen).slice(0, 300) },
    async item(o) { return detalle(await bw().item(String(o.id))) },
    async codigo(o) { const i = await bw().item(String(o.id)); return i.login?.totp ? totp.codigo(i.login.totp) : null },
    async guardar(o) { // nuevo (sin id) o editado: se parte del ítem que hay, para no perder lo que el editor no muestra (passkeys, campos)
      const d = o.d || {}, g = bw()
      const base = d.id ? await g.item(String(d.id)) : { type: 1, name: '', notes: null, favorite: false, folderId: null, login: { username: '', password: '', totp: null, uris: [] } }
      const uris = (Array.isArray(d.uris) ? d.uris : []).map(s => String(s).trim()).filter(Boolean)
      const viejas = new Map((base.login?.uris || []).map(u => [u.uri, u]))
      const it = { ...base, name: String(d.n || '').trim() || host(uris[0] || '') || t('Sin nombre'), notes: String(d.notas || '') || null, favorite: !!d.fav, folderId: d.carpeta || null,
        login: { ...(base.login || {}), username: String(d.u || '') || null, password: String(d.p || '') || null, totp: String(d.secreto || '').trim() || null,
          uris: uris.map(u => viejas.get(u) || { match: null, uri: u }) } }
      if (it.login.totp && !totp.leer(it.login.totp)) throw new Error(t('El código de verificación no se entiende: pega la clave (base32) o la dirección otpauth://'))
      const r = d.id ? await g.editar(String(d.id), it) : await g.crear(it)
      return detalle(r)
    },
    async borrar(o) { await bw().borrar(String(o.id)); return true }, // a la papelera de Bitwarden
    async generar(o) { return bw().generar(o) },
    async carpeta(o) { const r = await bw().api('POST', '/object/folder', { name: String(o.n || '').trim() }); return { id: r.id, n: r.name } },
    async desbloquear(o) { const r = await bw().desbloquear(String(o.clave || '')); if (r.error) throw new Error(r.error); return true },
    async bloquear() { await bw().bloquear(); return true },
    async sincronizar() { await bw().sincronizar(); return true },
    async copiar(o) { await copiar(String(o.s ?? ''), !!o.secreto); x.note(o.secreto ? t('Copiado: se borra del portapapeles en 60 s') : t('Copiado'), { tono: 'ok', id: 'bov' }); return true },
    async abrir(o) { const u = String(o.u || ''); if (/^https?:\/\//i.test(u)) x.twin(u); return true },
    async ajustes() { hide(); x.ajustes(); return true },
  }
  const show = () => {
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(BOVEDA)); x.onEsc(v, hide)
      x.msg(v, async m => {
        if (m === 'arg:bov-close') return hide()
        if (!m.startsWith('arg:bov:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        const f = ops[o.op]; if (!f) return
        try { reply(o.n, { ok: await f(o) }) } catch (e) { reply(o.n, { error: e.message }) }
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const send = () => v.webContents.executeJavaScript('abrir()').catch(() => {})
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', send) : send()
  }
  const hide = () => { if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  return { toggle: () => v?.getVisible() ? hide() : show(), show, hide, views: () => [v] }
}, { copiar })
