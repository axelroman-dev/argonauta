// El cliente de argonauta-server (server/): el sync sin git, con correo y contraseña. Sin Electron, como sync.js.
// El servidor no puede leer nada: de la contraseña sale aquí (scrypt) una clave maestra, y de ella dos que no permiten volver
// atrás: `auth`, que se le manda para entrar, y `kek`, que no sale de esta máquina y abre la clave de los datos (al azar,
// guardada envuelta en el servidor). El código de recuperación, también al azar, abre otra copia envuelta de esa clave.
const crypto = require('crypto'), os = require('os'), tls = require('tls')
const { t } = require('./idioma')

const cifrar = (key, v) => { // AES-256-GCM de un JSON
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([c.update(JSON.stringify(v), 'utf8'), c.final()])
  return { cifrado: 'aes-256-gcm', iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }
}
const descifrar = (key, e) => {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(e.iv, 'base64'), { authTagLength: 16 }); d.setAuthTag(Buffer.from(e.tag, 'base64'))
  return JSON.parse(Buffer.concat([d.update(Buffer.from(e.data, 'base64')), d.final()]).toString('utf8'))
}

const MIN = 10 // caracteres de la contraseña
const b64 = b => Buffer.from(b).toString('base64')
const rama = (key, uso) => Buffer.from(crypto.hkdfSync('sha256', key, '', `argonauta ${uso}`, 32))
// Los parámetros de scrypt son fijos: si los dijera el servidor, uno malicioso podría pedir unos débiles
const maestra = (contrasena, salt) => new Promise((ok, no) => crypto.scrypt(String(contrasena).normalize('NFC'), Buffer.from(salt, 'base64'), 32,
  { N: 1 << 17, r: 8, p: 1, maxmem: 256 << 20 }, (e, k) => e ? no(e) : ok(k)))
const envolver = (key, clave) => JSON.stringify(cifrar(key, b64(clave)))
const abrir = (key, s) => { const k = Buffer.from(descifrar(key, JSON.parse(s)), 'base64'); if (k.length !== 32) throw new Error('clave'); return k }

// El código de recuperación: 160 bits en base32 sin letras que se confundan, en grupos de 4
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const codigoNuevo = () => [...Array(8)].map(() => [...crypto.randomBytes(4)].map(x => ABC[x & 31]).join('')).join('-')
const codigoClave = s => { // como se escriba: minúsculas, sin guiones, O por 0, I o L por 1
  const c = String(s).toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (c.length !== 32 || [...c].some(x => !ABC.includes(x))) throw new Error(t('ese no es un código de recuperación: son 32 letras y números'))
  return Buffer.from(c)
}

// Solo https; http, únicamente en esta máquina (no sale a la red)
const AQUI = /^(localhost|127\.[\d.]+|\[::1\])$/
const urlDe = s => {
  let u; try { u = new URL(/^https?:\/\//i.test(s = String(s).trim()) ? s : 'https://' + s) } catch { throw new Error(t('esa no es la dirección de un servidor')) }
  if (u.username || u.password) throw new Error(t('esa no es la dirección de un servidor'))
  if (u.protocol === 'http:' && !AQUI.test(u.hostname)) throw new Error(t('el servidor tiene que ser https'))
  return u.origin + u.pathname.replace(/\/+$/, '')
}

// Los certificados del sistema, además de los de Mozilla que trae Node: un servidor de casa o de la empresa puede usar los de su
// propia autoridad. Una vez, con la primera petición. A bun hay que dárselos en cada una
let cas = null
const confiar = () => {
  if (!cas) try { cas = [...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]; tls.setDefaultCACertificates(cas) } catch { cas ||= [] }
  return process.versions.bun && cas.length ? { tls: { ca: cas } } : {}
}
const ERRORES = () => ({ ruta: t('ese argonauta-server es de una versión anterior: actualízalo'), https: t('el servidor tiene que ser https'), credenciales: t('el correo o la contraseña no son correctos'), invitacion: t('la invitación no vale: ya se usó, venció o es de otro correo'), existe: t('ya hay una cuenta con ese correo'),
  sesion: t('el servidor cerró la sesión de este equipo: desconéctalo y vuelve a entrar'), intentos: t('demasiados intentos: espera 15 minutos'), grande: t('la configuración es demasiado grande para el servidor') })
const pedir = async (url, metodo, ruta, { body, token, ms = 30000 } = {}) => {
  let r, d
  try {
    r = await fetch(url + ruta, { ...confiar(), method: metodo, redirect: 'error', signal: AbortSignal.timeout(ms), headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
    d = await r.json()
  } catch (e) { const c = e.cause?.code || e.code || ''
    if (/CERT|ISSUER|SIGNATURE/.test(c) && !/ALTNAME|EXPIRED/.test(c)) throw new Error(t('el sistema no confía en el certificado del servidor: instala el de su autoridad ({e})', { e: c }))
    throw new Error(r ? t('{u} no es un servidor de argonauta', { u: url }) : t('el servidor no responde: {e}', { e: e.name === 'TimeoutError' ? t('tiempo agotado') : e.cause?.code || e.cause?.message || e.message })) }
  if (!r.ok) throw Object.assign(new Error(ERRORES()[d?.error] || t('el servidor respondió {s}', { s: `${r.status} ${typeof d?.error === 'string' ? d.error.slice(0, 40) : ''}`.trim() })), { codigo: d?.error })
  return d
}

// Entra, crea la cuenta (con invitacion) o la recupera (con recuperacion, el código: pone la contraseña nueva y cierra los demás
// equipos). Devuelve { url, correo, token, clave (Buffer) } y, si se creó o se recuperó, codigo: el de recuperación, nuevo
const entrar = async ({ url, correo, contrasena, invitacion, recuperacion }) => {
  url = urlDe(url); correo = String(correo || '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+$/.test(correo)) throw new Error(t('falta el correo'))
  if (!contrasena) throw new Error(t('falta la contraseña'))
  const nueva = invitacion || recuperacion
  if (nueva && contrasena.length < MIN) throw new Error(t('la contraseña tiene que tener al menos {n} caracteres', { n: MIN }))
  const info = await pedir(url, 'GET', '/v1/info')
  if (info.nombre !== 'argonauta-server') throw new Error(t('{u} no es un servidor de argonauta', { u: url }))
  if (info.api !== 1 || info.modo !== 'normal') throw new Error(t('este argonauta no conoce ese servidor: actualízalo'))
  const equipo = (os.hostname() || 'argonauta').slice(0, 100), post = (ruta, body) => pedir(url, 'POST', ruta, { body })
  if (!nueva) {
    const m = await maestra(contrasena, (await post('/v1/salt', { correo })).salt), r = await post('/v1/sesiones', { correo, auth: b64(rama(m, 'auth')), equipo })
    return { url, correo, token: r.token, clave: abrir(rama(m, 'kek'), r.clave) }
  }
  let clave = crypto.randomBytes(32), rec
  if (recuperacion) {
    const k = codigoClave(recuperacion); rec = b64(rama(k, 'rec-auth'))
    const r = await post('/v1/recuperar', { correo, rec }).catch(e => { throw e.codigo === 'credenciales' ? new Error(t('el correo o el código no son correctos')) : e })
    clave = abrir(rama(k, 'rec-kek'), r.claveRec)
  }
  const salt = b64(crypto.randomBytes(16)), m = await maestra(contrasena, salt), codigo = codigoNuevo(), k = codigoClave(codigo)
  const d = { correo, salt, auth: b64(rama(m, 'auth')), clave: envolver(rama(m, 'kek'), clave), claveRec: envolver(rama(k, 'rec-kek'), clave), equipo }, recNueva = b64(rama(k, 'rec-auth'))
  const r = await (recuperacion ? post('/v1/renovar', { ...d, rec, recNueva }) : post('/v1/cuentas', { ...d, rec: recNueva, invitacion: String(invitacion).trim() }))
  return { url, correo, token: r.token, clave, codigo }
}

// Los datos de la cuenta: todos los archivos en una sola copia cifrada ({ ruta: JSON }), así el servidor no ve ni los nombres
const traer = async (c, rev) => { // null si no hay nada; { rev } si sigue siendo la que ya se tenía
  const r = await pedir(c.url, 'GET', '/v1/datos' + (rev ? `?rev=${encodeURIComponent(rev)}` : ''), { token: c.token, ms: 60000 })
  if (!r.rev) return null
  if (r.datos === undefined) return { rev: r.rev }
  let v; try { v = descifrar(c.clave, JSON.parse(r.datos)) } catch { throw new Error(t('no se pudo descifrar lo del servidor')) }
  if (v.version !== 1) throw new Error(t('este argonauta no conoce ese servidor: actualízalo'))
  return { rev: r.rev, archivos: v.archivos }
}
const subir = async (c, base, archivos) => (await pedir(c.url, 'PUT', '/v1/datos', { token: c.token, ms: 60000, body: { base, datos: JSON.stringify(cifrar(c.clave, { version: 1, archivos })) } })).rev
// La cuenta: sus equipos ([{ id, nombre, visto, este }]), cerrar uno, y cambiar la contraseña (la clave de los datos es la misma: los
// demás equipos siguen dentro)
const equipos = async c => (await pedir(c.url, 'GET', '/v1/equipos', { token: c.token })).equipos
const cerrarEquipo = (c, id) => pedir(c.url, 'DELETE', `/v1/equipos/${encodeURIComponent(id)}`, { token: c.token })
const cambiarContrasena = async (c, correo, actual, nueva) => {
  if (String(nueva || '').length < MIN) throw new Error(t('la contraseña tiene que tener al menos {n} caracteres', { n: MIN }))
  const vieja = await maestra(actual, (await pedir(c.url, 'POST', '/v1/salt', { body: { correo } })).salt), salt = b64(crypto.randomBytes(16)), m = await maestra(nueva, salt)
  await pedir(c.url, 'PUT', '/v1/contrasena', { token: c.token, body: { auth: b64(rama(vieja, 'auth')), salt, authNueva: b64(rama(m, 'auth')), clave: envolver(rama(m, 'kek'), c.clave) } })
    .catch(e => { throw e.codigo === 'credenciales' ? new Error(t('la contraseña actual no es correcta')) : e })
}
const salir = c => pedir(c.url, 'DELETE', '/v1/sesiones', { token: c.token, ms: 5000 })

module.exports = { cifrar, descifrar, entrar, traer, subir, salir, equipos, cerrarEquipo, cambiarContrasena, urlDe, MIN }
