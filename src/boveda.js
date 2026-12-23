// La bóveda del gestor de contraseñas (el botón del escudo, Ctrl+Shift+Y o la paleta; ventana.js crea una por ventana con su contexto x):
// como la ventanita de la extensión de Bitwarden, una tarjeta sobre la página: las cuentas de este sitio primero, buscar, ver (copiar el
// usuario, la clave y el código), crear, editar y borrar, y generar contraseñas. Es la del gestor encendido (gestores.js): la propia de
// argonauta (gestor-propio.js, cifrada en este equipo) o la de Bitwarden, por bw serve, que guarda en su servidor. La vista (boveda.html) pide con arg:bov:{ n, op, … } y main contesta respuesta(n, datos).
// x: win, PG, front, mem, bar, pal, mkv, note, layout, rest, onEsc, msg, over, url (la de la página), twin (abrir en otra ventana)
const { clipboard } = require('electron')
const { t } = require('./idioma'), gestores = require('./gestores'), totp = require('./totp')
const { BOVEDA } = require('./vistas'), tarjeta = require('./tarjeta')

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
  const bw = () => { const g = gestores.de(x.PG).principal(); if (!g) throw new Error(t('No hay un gestor de contraseñas encendido')); return g } // el del perfil de la ventana
  const c = tarjeta(x, BOVEDA, 'bov', async o => {
    const f = Object.hasOwn(ops, o.op) && ops[o.op]; if (!f) return
    try { reply(o.n, { ok: await f(o) }) } catch (e) { reply(o.n, { error: e.message }) }
  }, { esc: () => c.run('esc') }), hide = c.ocultar // Esc lo decide la vista: con cambios sin guardar, pregunta
  const reply = (n, r) => c.run('respuesta', n | 0, r)
  const ops = {
    async estado() {
      const g = gestores.de(x.PG).principal(); if (!g) return { estado: 'apagado' }
      let e = await g.estado(); if (e === 'nueva' && g.llavero()) { await g.crearBoveda(); e = await g.estado() } // con el llavero, se crea sola
      const u = x.url(), o = { estado: e, host: host(u), local: require('./comun').local(u), nombre: g.nombre, propio: !!g.propio, sincroniza: !!g.sincroniza, bloquea: !g.propio || g.protegida(), minimo: g.minimo }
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
    async borrar(o) { await bw().borrar(String(o.id)); return true }, // en Bitwarden, a su papelera
    async generar(o) { return bw().generar(o) },
    async carpeta(o) { const r = await bw().crearCarpeta(String(o.n || '')); return { id: r.id, n: r.name } },
    async desbloquear(o) { const r = await bw().desbloquear(String(o.clave || '')); if (r.error) throw new Error(r.error); return true },
    async crear(o) { // la bóveda propia, la primera vez, en un equipo sin llavero del sistema: con contraseña maestra
      const g = bw(); if (!g.propio) return false
      if (String(o.clave || '') !== String(o.clave2 || '')) throw new Error(t('Las dos contraseñas no coinciden'))
      await g.crearBoveda(String(o.clave || '')); return true
    },
    async bloquear() { await bw().bloquear(); return true },
    async sincronizar() { await bw().sincronizar(); return true },
    async copiar(o) { await copiar(String(o.s ?? ''), !!o.secreto); x.note(o.secreto ? t('Copiado: se borra del portapapeles en 60 s') : t('Copiado'), { tono: 'ok', id: 'bov' }); return true },
    async abrir(o) { const u = String(o.u || ''); if (/^https?:\/\//i.test(u)) x.twin(u); return true },
    async ajustes(o) { hide(); x.ajustes(o.s); return true }, // Contraseñas, o Usuarios de prueba (desde localhost)
  }
  const show = () => c.mostrar(() => c.run('abrir'))
  return { toggle: () => c.visible() ? hide() : show(), show, hide, views: c.views }
}, { copiar })
