// La bóveda del gestor de contraseñas (el botón del escudo, Ctrl+Shift+Y o la paleta; ventana.js crea una por ventana con su contexto x):
// como la ventanita de la extensión de Bitwarden, una tarjeta sobre la página: las cuentas de este sitio primero, buscar, ver (copiar el
// usuario, la clave y el código), crear, editar y borrar, y generar contraseñas. Es la del gestor encendido (gestores.js): la propia de
// argonauta (gestor-propio.js, cifrada en este equipo) o la de Bitwarden, por bw serve, que guarda en su servidor. La vista (boveda.html) pide con arg:bov:{ n, op, … } y main contesta respuesta(n, datos).
// x: win, PG, front, mem, bar, pal, mkv, note, layout, rest, onEsc, msg, over, wc, url (la de la página), twin (abrir en otra ventana),
// rellenar(u, p, gestor) (el login de la página: rellenar.js)
const { clipboard } = require('electron')
const { t } = require('./idioma'), gestores = require('./gestores'), totp = require('./totp')
const { BOVEDA } = require('./vistas'), tarjeta = require('./tarjeta'), leerqr = require('./leerqr')

// Lo que se muestra en la lista (sin la clave ni el secreto del código)
const resumen = i => ({ id: i.id, n: String(i.name || ''), u: String(i.login?.username || ''), uri: String(i.login?.uris?.[0]?.uri || ''), tipo: i.type,
  fav: !!i.favorite, totp: !!i.login?.totp || !!i.otp, pk: !!i.login?.fido2Credentials?.length, carpeta: i.folderId || '' })
// Un ítem completo para el detalle y el editor; el código, ya calculado
const detalle = i => ({ ...resumen(i), p: String(i.login?.password || ''), secreto: String(i.login?.totp || ''), codigo: i.login?.totp ? totp.codigo(i.login.totp) : null,
  uris: (i.login?.uris || []).map(x => String(x.uri || '')).filter(Boolean), notas: String(i.notes || ''),
  pks: (i.login?.fido2Credentials || []).map(f => ({ rp: f.rpId, u: f.userName || f.userDisplayName || '', fecha: f.creationDate })), editado: i.revisionDate })
const host = u => { try { return new URL(u).hostname } catch { return '' } }
// Lo que dice un otpauth:// de su cuenta: el emisor y el usuario (otpauth://totp/Emisor:usuario?secret=…&issuer=Emisor)
const etiqueta = s => {
  try {
    const u = new URL(s), l = decodeURIComponent(u.pathname.replace(/^\/+/, '')), k = l.indexOf(':')
    return { emisor: (u.searchParams.get('issuer') || (k > 0 ? l.slice(0, k) : '')).trim(), cuenta: (k >= 0 ? l.slice(k + 1) : l).trim() }
  } catch { return { emisor: '', cuenta: '' } }
}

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
      const u = x.url(), o = { estado: e, host: host(u), local: require('./comun').local(u), nombre: g.nombre, propio: !!g.propio, sincroniza: !!g.sincroniza, bloquea: !g.propio || g.protegida(), minimo: g.minimo, externo: !!g.externo, limites: g.limites || null } // KeePassXC: lo que su protocolo no tiene, no se muestra
      if (e === 'unlocked') {
        if (/^https?:/.test(u)) o.sitio = ((await g.buscar(u)).items || []).map(i => ({ id: i.id, n: i.n, u: i.u, totp: !!i.totp || !!i.otp, pk: !!i.pk.length }))
        o.carpetas = (await g.carpetas()).filter(c => c.id).map(c => ({ id: c.id, n: c.name }))
      }
      return o
    },
    async lista(o) { // carpeta: su id, '-' sin carpeta, o todas
      const c = String(o.carpeta || ''), l = (await bw().lista(String(o.q || ''))).filter(i => i.type === 1 || i.type === 2).map(resumen)
      return (c ? l.filter(i => c === '-' ? !i.carpeta : i.carpeta === c) : l).slice(0, 300)
    },
    async item(o) { const g = bw(), i = await g.item(String(o.id)), d = detalle(i); if (!d.codigo && i.otp && g.codigo) d.codigo = await g.codigo(i.id).catch(() => null); return d }, // KeePassXC: el código lo calcula él
    async codigo(o) { const g = bw(), i = await g.item(String(o.id)); return i.login?.totp ? totp.codigo(i.login.totp) : i.otp && g.codigo ? g.codigo(i.id) : null },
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
    // El QR que muestra la página (al encender la verificación en dos pasos): se lee de una captura, aquí; la vista recibe el secreto
    async escanear() {
      const img = await x.wc.capturePage(), s = img.getScaleFactors?.()[0] || 1, px = img.toBitmap({ scaleFactor: s }), sz = img.getSize(s)
      const w = px.length === sz.width * sz.height * 4 ? sz.width : Math.round(sz.width * Math.sqrt(px.length / 4 / (sz.width * sz.height || 1))) // con otra escala, del tamaño del bitmap
      const l = leerqr.leer(px, w, w ? Math.floor(px.length / 4 / w) : 0)
      const d = l.find(q => /^otpauth:\/\/totp\//i.test(q) && totp.leer(q)) || l.find(q => /^steam:\/\//i.test(q) && totp.leer(q))
      if (!d) throw new Error(l.length ? t('El QR de la página no es de un código de verificación') : t('No encuentro un código QR en la página: tiene que verse entero en la pantalla'))
      return { secreto: d, ...etiqueta(d) }
    },
    // Rellenar el login de la página con una cuenta. Una que no es de este sitio pregunta antes (otroSitio): así no se le da a una página
    // que imita a otra
    async rellenar(o) {
      const g = bw(), u = x.url(); if (!/^https?:/.test(u)) throw new Error(t('Abre la página del login para rellenarlo'))
      const i = await g.item(String(o.id)), us = String(i.login?.username || ''), p = String(i.login?.password || '')
      if (!us && !p) throw new Error(t('Esta cuenta no tiene usuario ni contraseña'))
      if (!o.igual && !((await g.buscar(u)).items || []).some(s => s.id === i.id)) return { otroSitio: host(u) }
      if (!await x.rellenar(us, p, true)) throw new Error(t('No encuentro un login en la página'))
      hide(); return { hecho: true }
    },
    async generar(o) { return bw().generar(o) },
    async carpeta(o) { const r = await bw().crearCarpeta(String(o.n || '')); return { id: r.id, n: r.name } },
    async asociar() { await bw().asociar(); return true }, // KeePassXC: se acepta en su ventana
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
    async ajustes(o) { hide(); x.ajustes(o.s); return true }, // Contraseñas, o Usuarios de prueba (todos los sitios)
    // Los usuarios de prueba de este sitio (usuarios.json del perfil): en localhost la tarjeta empieza por ellos. Se editan por posición, y
    // antes se comprueba que ahí sigue el mismo usuario (otro proceso o los ajustes pudieron cambiar la lista)
    async pruebas() { const { all, err } = usu().readUsers(), h = sitio(all); return { host: h, err: err || '', lista: de(all, h).map((u, i) => ({ i, n: String(u.nombre || ''), u: String(u.usuario || '') })) } },
    async prueba(o) { const { all } = usu().readUsers(), u = cual(de(all, sitio(all)), o); return { i: o.i | 0, n: String(u.nombre || ''), u: String(u.usuario || ''), p: String(u.clave || '') } },
    async guardarPrueba(o) {
      const m = usu(), { all, err } = m.readUsers(); if (err) throw new Error(err) // usuarios.json roto: no se sobrescribe
      const h = sitio(all), d = o.d || {}, nu = { nombre: String(d.n || '').trim(), usuario: String(d.u || ''), clave: String(d.p || '') }
      if (!nu.usuario && !nu.clave) throw new Error(t('Falta el usuario o la contraseña'))
      const l = Array.isArray(all[h]) ? all[h] : (all[h] = [])
      if (d.i == null) l.push(nu); else { const k = d.i | 0; cual(l, { i: k, u: d.antes }); l[k] = { ...l[k], ...nu } }
      m.saveUsers(all); x.users(false); return true
    },
    async rellenarPrueba(o) {
      const { all } = usu().readUsers(), u = cual(de(all, sitio(all)), o)
      if (!await x.rellenar(String(u.usuario || ''), String(u.clave || ''), false)) throw new Error(t('No encuentro un login en la página'))
      hide(); return true
    },
    async borrarPrueba(o) {
      const m = usu(), { all, err } = m.readUsers(); if (err) throw new Error(err)
      const h = sitio(all), l = de(all, h); cual(l, o); l.splice(o.i | 0, 1); if (!l.length) delete all[h]
      m.saveUsers(all); x.users(false); return true
    },
  }
  const usu = () => require('./usuarios').de(x.P)
  const sitio = all => { // host:puerto de la página (o el host, si la lista está guardada así)
    let l; try { l = new URL(x.url()) } catch {} if (!l || !/^https?:$/.test(l.protocol)) throw new Error(t('Abre un sitio para ver sus usuarios de prueba'))
    return Array.isArray(all[l.host]) || !Array.isArray(all[l.hostname]) ? l.host : l.hostname
  }
  const de = (all, h) => Array.isArray(all[h]) ? all[h] : []
  const cual = (l, o) => { const u = l[o.i | 0]; if (!u || (o.u != null && String(u.usuario || '') !== String(o.u))) throw new Error(t('La lista cambió mientras tanto: vuelve a abrirla')); return u }
  const show = m => c.mostrar(() => c.run('abrir', m === 'prueba' ? 'prueba' : '')) // m: 'prueba', los usuarios de prueba del sitio
  return { toggle: m => c.visible() ? hide() : show(m), show, hide, visible: c.visible, views: c.views }
}, { copiar })
