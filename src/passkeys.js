// Passkeys del gestor de contraseñas (gestores.js: el propio de argonauta, Bitwarden o KeePassXC) en las páginas: passkeys-pagina.js reemplaza navigator.credentials.get y create, y aquí se
// hace lo del autenticador. Entrar: la tarjeta (dialogo.js) pregunta con cuál, y se firma con su clave privada, que el gestor da con la
// bóveda desbloqueada. Crear: se genera el par de claves (P-256), se guarda en la cuenta del sitio (o en una nueva), en el formato de
// Bitwarden, y la página recibe la atestación «none». Sin gestor encendido, o sin passkeys para el sitio, la página sigue con lo de Electron.
// El origen sale del marco que pide (solo el principal), no de la página; el rpId tiene que ser su dominio o uno de sus padres.
// El contador queda en 0, como en las passkeys sincronizadas (Bitwarden, Apple, Google): no se escribe en la bóveda en cada uso.
// KeePassXC hace él lo del autenticador (g.passkey: su ventana pregunta y firma); aquí solo se le pasan las opciones y se traduce lo que da.
const { ipcMain } = require('electron'), crypto = require('crypto')
const { t } = require('./idioma'), { wins } = require('./comun'), gestores = require('./gestores')

const b64u = b => Buffer.from(b).toString('base64url')
const deB64u = s => Buffer.from(String(s || ''), 'base64url')
const sha256 = b => crypto.createHash('sha256').update(b).digest()
// El id de una passkey de Bitwarden: un GUID (16 bytes) o, si vino importada, base64url
const idBytes = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? Buffer.from(s.replace(/-/g, ''), 'hex') : deB64u(s)

// CBOR mínimo para la atestación: enteros, bytes, texto y mapas
// y para leer lo que arma KeePassXC (la atestación y la clave COSE): [valor, dónde sigue]
const leer = (b, i = 0) => {
  const m = b[i] >> 5, a = b[i] & 31; let n = a; i++
  if (a === 24) n = b[i++]; else if (a === 25) { n = b.readUInt16BE(i); i += 2 } else if (a === 26) { n = b.readUInt32BE(i); i += 4 } else if (a > 26) throw new Error('CBOR')
  if (m === 0) return [n, i]; if (m === 1) return [-1 - n, i]
  if (m === 2) return [b.subarray(i, i + n), i + n]; if (m === 3) return [b.subarray(i, i + n).toString('utf8'), i + n]
  if (m === 4 || m === 5) { const o = m === 4 ? [] : new Map(); for (let k = 0; k < n; k++) { const [x, j] = leer(b, i); if (m === 4) { o.push(x); i = j } else { const [v, j2] = leer(b, j); o.set(x, v); i = j2 } } return [o, i] }
  if (m === 7 && a >= 20 && a <= 22) return [a === 21 ? true : a === 20 ? false : null, i]
  throw new Error('CBOR')
}
const cabeza = (mayor, n) => n < 24 ? Buffer.from([mayor << 5 | n]) : n < 256 ? Buffer.from([mayor << 5 | 24, n]) : n < 65536 ? Buffer.from([mayor << 5 | 25, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(5); b[0] = mayor << 5 | 26; b.writeUInt32BE(n, 1); return b })()
const cbor = v => {
  if (typeof v === 'number') return v >= 0 ? cabeza(0, v) : cabeza(1, -1 - v)
  if (Buffer.isBuffer(v)) return Buffer.concat([cabeza(2, v.length), v])
  if (typeof v === 'string') { const b = Buffer.from(v, 'utf8'); return Buffer.concat([cabeza(3, b.length), b]) }
  const e = v instanceof Map ? [...v] : Object.entries(v)
  return Buffer.concat([cabeza(5, e.length), ...e.flatMap(([k, x]) => [cbor(k), cbor(x)])])
}

// El origen de quien pide: https, o http en localhost (contexto seguro); y el rpId, validado contra su dominio
const origenDe = f => {
  try {
    const u = new URL(f.url)
    if (u.protocol === 'https:' || (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))) return { origen: u.origin, host: u.hostname }
  } catch {}
  return null
}
const rpValido = (rp, host) => !!rp && (rp === host || (host.endsWith('.' + rp) && rp.includes('.')))
const flags = (at = false) => 0x01 | 0x04 | 0x08 | 0x10 | (at ? 0x40 : 0) // presente, verificado, con respaldo (sincronizada); AT: trae la clave
const datosAut = (rp, at) => { const c = Buffer.alloc(4); return Buffer.concat([sha256(Buffer.from(rp)), Buffer.from([flags(!!at)]), c, ...(at ? [at] : [])]) }

const bwDe = w => gestores.de(w.PG).principal() // el del perfil de la ventana, o null
let cache = null // { t, l, bw }: las cuentas con passkeys, unos segundos (un get y su reintento no piden dos veces)
const conPasskeys = async bw => {
  if (cache && cache.bw === bw && Date.now() - cache.t < 5000) return cache.l
  const l = (await bw.lista()).filter(i => i.type === 1 && i.login?.fido2Credentials?.length)
  cache = { t: Date.now(), l, bw }; return l
}
// Desbloqueada, o null si el usuario no quiso (la tarjeta pide la contraseña maestra)
const lista = async w => {
  const bw = bwDe(w)
  return gestores.abrir(bw, w.dialogo, w.note, bw.propio ? t('Para usar tu passkey. Tu contraseña maestra descifra la bóveda en este equipo; argonauta no la guarda.') : t('Para usar tu passkey. Tu contraseña maestra va solo a {g}, en este equipo; argonauta no la guarda.', { g: bw.nombre }))
}

const entrar = async (w, o, { origen, host }) => {
  const bw = bwDe(w)
  const rp = String(o.rpId || host); if (!rpValido(rp, host)) return { error: 'SecurityError' }
  if (bw.propio && await bw.estado() === 'nueva') return null // sin bóveda no hay passkeys: lo de Electron, sin crearla por una página
  if (!await lista(w)) return { error: 'NotAllowedError' }
  const permitidas = (o.allow || []).map(s => deB64u(s))
  const pks = (await conPasskeys(bw)).flatMap(i => i.login.fido2Credentials.filter(f => f.rpId === rp && f.keyValue).map(f => ({ i, f })))
    .filter(({ f }) => !permitidas.length || permitidas.some(b => b.equals(idBytes(f.credentialId))))
  if (!pks.length) return null // sin passkeys del gestor para el sitio: lo de Electron (una llave USB, por ejemplo)
  const k = await w.dialogo.elegir({ titulo: t('¿Entrar en {s} con tu passkey?', { s: rp }), texto: t('De tu bóveda de {g}', { g: bw.nombre }),
    opciones: pks.map(({ i, f }) => f.userName || f.userDisplayName || i.login.username || i.name) })
  if (typeof k !== 'number') return { error: 'NotAllowedError' }
  const { f } = pks[k], cd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: o.challenge, origin: origen, crossOrigin: false }))
  const ad = datosAut(rp), clave = crypto.createPrivateKey({ key: deB64u(f.keyValue), format: 'der', type: 'pkcs8' })
  const firma = crypto.sign('sha256', Buffer.concat([ad, sha256(cd)]), { key: clave, dsaEncoding: 'der' })
  const id = idBytes(f.credentialId)
  return { id: b64u(id), clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(firma), userHandle: f.userHandle ? b64u(deB64u(f.userHandle)) : null }
}

const crear = async (w, o, { origen, host }) => {
  const bw = bwDe(w)
  const rp = String(o.rp?.id || host); if (!rpValido(rp, host)) return { error: 'SecurityError' }
  if (!(o.algs || []).includes(-7)) return null // solo ES256, como Bitwarden
  if (!await lista(w)) return { error: 'NotAllowedError' }
  const todas = await conPasskeys(bw), excluir = (o.exclude || []).map(s => deB64u(s))
  if (todas.some(i => i.login.fido2Credentials.some(f => f.rpId === rp && excluir.some(b => b.equals(idBytes(f.credentialId)))))) {
    await w.dialogo.elegir({ titulo: t('Ya tienes una passkey para {s}', { s: rp }), texto: t('Está en tu bóveda de {g}', { g: bw.nombre }), opciones: [t('Entendido')] })
    return { error: 'InvalidStateError' }
  }
  const usuario = String(o.user?.name || ''), delSitio = ((await bw.buscar(origen)).items || [])
  const destino = delSitio.find(i => i.u === usuario) || (delSitio.length === 1 && !delSitio[0].pk.length ? delSitio[0] : null)
  const k = await w.dialogo.elegir({ titulo: t('¿Guardar una passkey para {s} en {g}?', { s: rp, g: bw.nombre }),
    texto: destino ? t('Usuario: {u} · en tu cuenta «{c}»', { u: usuario, c: destino.n }) : t('Usuario: {u} · en una cuenta nueva', { u: usuario }), opciones: [t('Guardar')] })
  if (k !== 0) return { error: 'NotAllowedError' }
  // el par de claves y lo que se guarda en la bóveda, en el formato de Bitwarden
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const uuid = crypto.randomUUID(), id = idBytes(uuid), jwk = publicKey.export({ format: 'jwk' })
  const residente = o.residentKey === 'required' || o.residentKey === 'preferred' || o.requireResidentKey === true
  const pk = { credentialId: uuid, keyType: 'public-key', keyAlgorithm: 'ECDSA', keyCurve: 'P-256', keyValue: b64u(privateKey.export({ format: 'der', type: 'pkcs8' })),
    rpId: rp, userHandle: o.user?.id ? String(o.user.id) : null, userName: usuario || null, counter: '0', rpName: String(o.rp?.name || rp), userDisplayName: String(o.user?.displayName || '') || null,
    discoverable: residente ? 'true' : 'false', creationDate: new Date().toISOString() }
  if (destino) { const i = await bw.item(destino.id); await bw.editar(destino.id, { ...i, login: { ...i.login, fido2Credentials: [...(i.login.fido2Credentials || []), pk] } }) }
  else await bw.crear({ type: 1, name: String(o.rp?.name || rp), notes: null, favorite: false, folderId: null, login: { username: usuario || null, password: null, totp: null, uris: [{ match: null, uri: origen }], fido2Credentials: [pk] } })
  cache = null
  const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, deB64u(jwk.x)], [-3, deB64u(jwk.y)]]))
  const largo = Buffer.alloc(2); largo.writeUInt16BE(id.length)
  const ad = datosAut(rp, Buffer.concat([bw.aaguid || Buffer.alloc(16), largo, id, cose])), cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: o.challenge, origin: origen, crossOrigin: false }))
  w.note(t('Passkey guardada en {g}', { g: bw.nombre }), 'ok')
  return { id: b64u(id), clientDataJSON: b64u(cd), attestationObject: b64u(cbor(new Map([['fmt', 'none'], ['attStmt', {}], ['authData', ad]]))),
    authenticatorData: b64u(ad), publicKey: b64u(publicKey.export({ format: 'der', type: 'spki' })) }
}

// KeePassXC: solo con https (en localhost con http, lo de Electron). Sus errores: sin passkey para el sitio o sin un algoritmo que admita,
// lo de Electron; ya registrada, InvalidStateError; el dominio, SecurityError; lo demás, NotAllowedError
const NINGUNA = [15, 20, 29], YA = 21, DOMINIO = [25, 26, 27, 28], CANCELA = [6, 22]
const externa = async (w, op, o, { origen, host }) => {
  const g = bwDe(w); if (!origen.startsWith('https:')) return null
  const rp = String((op === 'get' ? o.rpId : o.rp?.id) || host); if (!rpValido(rp, host)) return { error: 'SecurityError' }
  if (!await lista(w)) return { error: 'NotAllowedError' }
  let r; try { r = await g.passkey(op, { ...o, rp, rpName: o.rp?.name }, origen) } catch (x) { if (!x.codigo) throw x; r = { errorCode: x.codigo, error: x.message } }
  const c = Number(r.errorCode) || 0
  if (c) {
    if (NINGUNA.includes(c)) return null
    if (c === YA) return { error: 'InvalidStateError' }
    if (DOMINIO.includes(c)) return { error: 'SecurityError' }
    if (!CANCELA.includes(c)) w.note(`${g.nombre}: ${t('no pudo con la passkey (error {n})', { n: c })}`, 'err')
    return { error: 'NotAllowedError' }
  }
  const x = r.response || {}, s = v => v ? b64u(Buffer.from(String(v), 'base64')) : null, id = s(r.id || r.rawId) // base64 o base64url: Buffer lee los dos
  if (!id) throw new Error(t('KeePassXC no respondió'))
  if (op === 'get') return { id, clientDataJSON: s(x.clientDataJSON), authenticatorData: s(x.authenticatorData), signature: s(x.signature), userHandle: s(x.userHandle) }
  const ao = deB64u(s(x.attestationObject)), ad = x.authenticatorData ? deB64u(s(x.authenticatorData)) : leer(ao)[0].get('authData')
  if (!Buffer.isBuffer(ad) || ad.length < 55) throw new Error(t('KeePassXC no respondió'))
  const cose = leer(ad, 55 + ad.readUInt16BE(53))[0], kty = cose.get(1) // la clave, tras el aaguid y el id de la credencial
  const jwk = kty === 2 ? { kty: 'EC', crv: 'P-256', x: b64u(cose.get(-2)), y: b64u(cose.get(-3)) } : kty === 1 ? { kty: 'OKP', crv: 'Ed25519', x: b64u(cose.get(-2)) } : { kty: 'RSA', n: b64u(cose.get(-1)), e: b64u(cose.get(-2)) }
  const pub = x.publicKey ? s(x.publicKey) : b64u(crypto.createPublicKey({ key: jwk, format: 'jwk' }).export({ format: 'der', type: 'spki' }))
  w.note(t('Passkey guardada en {g}', { g: g.nombre }), 'ok')
  return { id, clientDataJSON: s(x.clientDataJSON), attestationObject: b64u(ao), authenticatorData: b64u(ad), publicKey: pub, alg: Number(x.publicKeyAlgorithm) || cose.get(3) }
}

// op: 'activo' (hay un gestor: la página ofrece passkeys), 'get' o 'create'. null: que siga lo de Electron
ipcMain.handle('arg:passkey', async (e, op, o) => {
  const w = [...wins].find(w => w.tiene(e.sender)), on = !!w && !!bwDe(w)
  if (op === 'activo') return on
  if (!on) return null // apagado en este perfil, o un popup sin ventana: lo de Electron
  const d = e.senderFrame && e.senderFrame === e.sender.mainFrame && origenDe(e.senderFrame)
  if (!d) return null // un iframe: lo de Electron
  try { return op !== 'get' && op !== 'create' ? null : bwDe(w).passkey ? await externa(w, op, o || {}, d) : op === 'get' ? await entrar(w, o || {}, d) : await crear(w, o || {}, d) }
  catch (x) { w.note(`${bwDe(w)?.nombre || t('Contraseñas')}: ${x.message}`, 'err'); return { error: 'NotAllowedError' } }
})
