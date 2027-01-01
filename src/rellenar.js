// Rellenar un login: el desplegable con los usuarios de prueba y los del gestor de contraseñas, los códigos de verificación y el submenú del
// gestor en el clic derecho. Uno por ventana; ctx: lo de la ventana (ventana.js), con su tarjeta (dlg) y su bóveda (bov)
const { t } = require('./idioma'), { local } = require('./comun')
const { picker, pickerT } = require('./selector'), gestores = require('./gestores'), boveda = require('./boveda'), totpM = require('./totp'), usuarios = require('./usuarios')

module.exports = ctx => {
  const { usersFor, loose } = usuarios.de(ctx.P), gestoresM = gestores.de(ctx.PG), { note, world } = ctx
  // El desplegable de los login (selector.js): los usuarios de prueba de este host y, con un gestor de contraseñas activo (gestores.js),
  // los suyos, que se piden al enfocar un login (gestor: true) o con Ctrl+U. ofrecidos: lo que ve la página, con las claves (solo aquí)
  let ofrecidos = [], ofrecidosEn = '', usadoGestor = null // usadoGestor: lo que se rellenó desde un gestor (login.js no ofrece guardarlo)
  const deOrigen = u => { try { return new URL(u).origin } catch { return '' } }
  const users = async (show, gestor) => {
    const u = ctx.wc.getURL(), hay = /^https?:/.test(u) && gestoresM.activos().length > 0, G = hay && !local(u) // en localhost, solo los de prueba (el gestor, en el clic derecho, la bóveda y los códigos)
    const prueba = usersFor(u).map(x => ({ n: String(x.nombre ?? x.usuario ?? ''), u: String(x.usuario ?? ''), p: String(x.clave ?? ''), g: '' }))
    const pinta = (l, s) => { ofrecidos = l; ofrecidosEn = deOrigen(u)
      return world(`(${picker})(${JSON.stringify(l.map(({ n, u, g, a, m }) => ({ n, u, g, a: !!a, m })))}, ${JSON.stringify(s)}, ${loose()}, ${JSON.stringify(pickerT())}, ${JSON.stringify(G || (hay && 'otp'))})`) }
    if (!G || !(show || gestor)) return (prueba.length || show || hay) && pinta(prueba, !!show) // con un gestor, igual se instala: el clic derecho rellena con él
    const esp = gestoresM.activos().filter(g => !g.propio).map(g => ({ g: g.nombre, m: t('Buscando…') })) // mientras responde el gestor (el de argonauta es al instante)
    if (esp.length) pinta([...prueba, ...esp], show ? true : 'foco')
    const r = await gestoresM.buscar(u); if (ctx.wc.isDestroyed() || deOrigen(ctx.wc.getURL()) !== deOrigen(u)) return
    // Sin nada para el sitio, el de argonauta no se muestra (como en cualquier navegador); Bitwarden sí lo dice
    const l = [...prueba, ...r.flatMap(x => [...x.items.map(i => ({ ...i, g: x.g, id: x.id })),
      ...(x.aviso ? [x.aviso.accion ? { n: x.aviso.texto, g: x.g, id: x.id, a: x.aviso.accion } : { g: x.g, m: x.aviso.texto }] : !x.items.length && !x.propio ? [{ g: x.g, m: t('Nada guardado para este sitio') }] : [])])]
    pinta(l, l.length ? show ? true : 'foco' : !!show)
  }
  // Los códigos de verificación de las cuentas del sitio (totp.js), al enfocar un campo de código: los del gestor, ya calculados.
  // KeePassXC no da el secreto: el código se lo pide a él (codigo(id))
  const codigoDe = async (g, i) => i.totp ? totpM.codigo(i.totp) : i.otp && g?.codigo ? g.codigo(i.id).catch(() => null) : null
  let otpOfrecidos = [], otpEn = ''
  const otps = async () => {
    const u = ctx.wc.getURL(); if (!/^https?:/.test(u) || !gestoresM.activos().length) return
    const r = await gestoresM.buscar(u); if (ctx.wc.isDestroyed() || deOrigen(ctx.wc.getURL()) !== deOrigen(u)) return
    const l = (await Promise.all(r.map(async x => {
      const g = gestoresM.gestor(x.id), c = (await Promise.all(x.items.map(async i => ({ i, c: await codigoDe(g, i) })))).filter(y => y.c)
      return [...c.map(({ i, c }) => ({ u: c.codigo.length === 6 ? c.codigo.slice(0, 3) + ' ' + c.codigo.slice(3) : c.codigo, n: `${i.u || i.n} · ${c.resta} s`, g: x.g, id: x.id, otp: i })),
        ...(x.aviso ? [x.aviso.accion ? { n: x.aviso.texto, g: x.g, id: x.id, a: x.aviso.accion } : { g: x.g, m: x.aviso.texto }] : !c.length && !x.propio ? [{ g: x.g, m: t('Ninguna cuenta de este sitio tiene código de verificación') }] : [])]
    }))).flat()
    if (ctx.wc.isDestroyed() || deOrigen(ctx.wc.getURL()) !== deOrigen(u)) return
    if (!l.length) return // nada que ofrecer (el de argonauta sin códigos para el sitio)
    otpOfrecidos = l; otpEn = deOrigen(u)
    world(`window.__arg?.ponerOtps(${JSON.stringify(l.map(({ n, u, g, a, m }) => ({ n, u, g, a: !!a, m })))})`)
  }
  // El submenú del gestor en el clic derecho (menu.js), como el de la extensión de Bitwarden: rellenar, copiar, el código, generar y la bóveda.
  // Da { label, submenu } o null
  const bwMenu = async p => {
    const u = ctx.wc.getURL(), g = gestoresM.principal(); if (!/^https?:/.test(u) || !g) return null
    if (g.propio && !p.isEditable) return null // las de argonauta, como en un navegador: solo en un campo; Bitwarden, siempre (como su extensión)
    const sm = submenu => ({ label: g.nombre, submenu })
    const boveda_ = { label: t('Abrir la bóveda'), click: () => ctx.bov.show() }
    const r = await g.buscar(u)
    if (r.aviso) return sm([r.aviso.accion ? { label: r.aviso.accion === 'desbloquear' ? t('Desbloquear…') : r.aviso.texto, click: () => desbloquear(g.id) } : { label: r.aviso.texto, enabled: false }, { type: 'separator' }, boveda_])
    const esc = s => s.replace(/&/g, '&&'), nombre = i => esc(i.u && i.n && i.u !== i.n ? `${i.u} · ${i.n}` : i.u || i.n)
    const copia = (s, secreto) => boveda.copiar(s, secreto).then(() => note(secreto ? t('Copiado: se borra del portapapeles en 60 s') : t('Copiado'), { tono: 'ok', id: 'bov' }))
    const sub = (filtro, fn) => { const l = r.items.filter(filtro); return l.length ? l.map(i => ({ label: nombre(i), click: () => fn(i) })) : [{ label: t('Nada guardado para este sitio'), enabled: false }] }
    const generar = async () => { const s = await g.generar(); await copia(s, true); if (p.isEditable) ctx.wc.insertText(s) }
    return sm([
      { label: t('Rellenar el login'), submenu: sub(i => i.u || i.p, i => { usadoGestor = { host: new URL(ctx.wc.getURL()).host, u: i.u, p: i.p }; world(`window.__arg?.rellenarAqui(${JSON.stringify(i.u)}, ${JSON.stringify(i.p)})`) }) },
      { label: t('Copiar usuario'), submenu: sub(i => i.u, i => copia(i.u)) },
      { label: t('Copiar contraseña'), submenu: sub(i => i.p, i => copia(i.p, true)) },
      { label: t('Copiar código de verificación'), submenu: sub(i => (i.totp && totpM.leer(i.totp)) || i.otp, async i => { const c = await codigoDe(g, i); if (c) copia(c.codigo, true) }) },
      { type: 'separator' },
      { label: p.isEditable ? t('Generar una contraseña y escribirla') : t('Generar una contraseña (se copia)'), click: () => generar().catch(e => note(`${g.nombre}: ${e.message}`, 'err')) },
      boveda_,
    ])
  }
  // Desde la bóveda (boveda.js): true si había un login. Sin el desplegable instalado (una página sin gestor ni usuarios de prueba), se instala antes
  const rellenar = async (u, p, gestor) => {
    const una = () => world(`window.__arg?.rellenarAqui ? window.__arg.rellenarAqui(${JSON.stringify(u)}, ${JSON.stringify(p)}) : 'falta'`)
    let r = await una(); if (r === 'falta') { await users(false); r = await una() }
    if (r !== true) return false
    usadoGestor = gestor ? { host: new URL(ctx.wc.getURL()).host, u, p } : null; ctx.wc.focus(); return true
  }
  const desbloquear = async id => { // la contraseña maestra, en la tarjeta de argonauta (o crear la bóveda propia, si no existe)
    const g = gestoresM.gestor(id); if (!g) return
    if (!await gestores.abrir(g, ctx.dlg, note)) return
    note(t('{g}: desbloqueado', { g: g.nombre }), 'ok'); return world('window.__arg?.modo?.()').then(m => m === 'otp' ? otps() : users('foco', true))
  }
  // Lo que avisa la página (arg:login…, arg:otp…); true: era para aquí
  const aviso = text => {
    if (!/^arg:(login|otp):/.test(text)) return false
    // Solo si lo pidió el desplegable (mundo aislado: la página no llega a __arg); si no, una página podría hacerse rellenar las credenciales y leerlas
    if (text === 'arg:login:buscar') return !!world(`window.__arg?.buscado === true && !!(window.__arg.buscado = 'hecho')`).then(ok => ok && users(false, true)) // una vez: la página también escribe en la consola // enfocó un login: lo del gestor
    if (text === 'arg:otp:buscar') return !!world(`window.__arg?.otpPide === true && !(window.__arg.otpPide = false)`).then(ok => ok && otps())
    const m = /^arg:(login|otp):(\d+)(:s)?$/.exec(text), lista = m?.[1] === 'otp' ? otpOfrecidos : ofrecidos
    const x = m && (m[1] === 'otp' ? otpEn : ofrecidosEn) === deOrigen(ctx.wc.getURL()) && lista[parseInt(m[2])]
    if (x && !x.m) world(`window.__arg?.pedido === ${JSON.stringify(text.slice(4))} && !(window.__arg.pedido = '')`).then(ok => {
      if (!ok) return
      if (x.a === 'desbloquear' || x.a === 'crear' || x.a === 'asociar') return desbloquear(x.id)
      if (m[1] === 'otp') return codigoDe(gestoresM.gestor(x.id), x.otp).then(c => c && world(`__arg.fillOtp(${JSON.stringify(c.codigo)})`)) // recalculado: pudo cambiar mientras elegía
      usadoGestor = x.id ? { host: new URL(ctx.wc.getURL()).host, u: x.u, p: x.p } : null
      world(`__arg.fill(${JSON.stringify(x.u)}, ${JSON.stringify(x.p)}, ${!!m[3]})`)
    })
    return true
  }

  return { users, menu: bwMenu, aviso, rellenar, usado: () => usadoGestor }
}
