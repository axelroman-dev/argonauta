// KeePassXC como gestor de contraseñas (gestores.js), por el protocolo de KeePassXC-Browser: el mismo que usa su extensión, pero hablando
// directo con el socket de KeePassXC (lo que hace keepassxc-proxy por la extensión: Electron no tiene native messaging). Se encienden en
// KeePassXC › Ajustes › Integración con navegadores. Cada mensaje es un JSON; los de después de change-public-keys van cifrados con NaCl
// box (nacl.js) con un par de claves nuevo por conexión. Asociarse lo confirma el usuario en una ventana de KeePassXC, que le pone un
// nombre; la asociación (id y la clave pública de identidad) queda por base de datos en keepassxc.json del perfil (600, envuelta por el
// llavero del sistema si hay uno). Lo que el protocolo no tiene, no se ofrece: listar todas las cuentas (solo las de una dirección),
// borrar, carpetas, notas y el secreto del código de verificación (el código sí: lo calcula KeePassXC, get-totp); desbloquear es en la
// ventana de KeePassXC (triggerUnlock), y las passkeys las hace KeePassXC (passkeys-get y passkeys-register, desde 2.7.7, solo https): su
// ventana pregunta con cuál entrar o dónde guardarla. KeePassXC recuerda la asociación probada por conexión (clientID): al reconectar se
// vuelve a probar. ARGONAUTA_KEEPASSXC: la ruta del socket (en las pruebas, un KeePassXC falso).
const net = require('net'), os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto')
const nacl = require('./nacl'), llavero = require('./llavero'), { t } = require('./idioma'), { ejecutable } = require('./ejecutables')

const SOCKET = 'org.keepassxc.KeePassXC.BrowserServer'
const rutas = () => {
  if (process.env.ARGONAUTA_KEEPASSXC) return [process.env.ARGONAUTA_KEEPASSXC]
  if (process.platform === 'win32') return [`\\\\.\\pipe\\${SOCKET}_${os.userInfo().username}`]
  const r = process.env.XDG_RUNTIME_DIR, tmp = process.env.TMPDIR || os.tmpdir()
  return [...new Set([...(r ? [path.join(r, 'app', 'org.keepassxc.KeePassXC', SOCKET), path.join(r, SOCKET)] : []), path.join(tmp, SOCKET), path.join('/tmp', SOCKET)])] // el de flatpak y el de 2.7+, el de antes
}
const hay = () => process.platform === 'win32' || rutas().some(r => { try { return fs.statSync(r).isSocket() } catch { return false } })

// Los códigos de error del protocolo que importan
const E = { CERRADA: 1, CANCELADO: 6, ASOCIACION: 8, CLAVE_DESCONOCIDA: 10, SIN_CUENTAS: 15 }
const error = (codigo, texto) => Object.assign(new Error(texto), { codigo })
const b64 = b => Buffer.from(b).toString('base64'), deB64 = s => Buffer.from(String(s || ''), 'base64')

// Una conexión por proceso (la comparten los perfiles; cada uno con su asociación). Un pedido a la vez: KeePassXC lee lo que llega junto
let con = null, cola = Promise.resolve(), conexiones = 0
const cerrar = () => { if (!con) return; const c = con; con = null; c.s.destroy(); c.espera?.no(error(0, t('KeePassXC cerró la conexión'))) }
// Los JSON que llegaron completos (pueden venir juntos o partidos)
const sacar = c => {
  const out = []
  for (;;) {
    let i = c.buf.indexOf('{'); if (i < 0) { c.buf = ''; return out }
    let n = 0, cad = false, esc = false, fin = -1
    for (let j = i; j < c.buf.length; j++) {
      const ch = c.buf[j]
      if (cad) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') cad = false }
      else if (ch === '"') cad = true; else if (ch === '{') n++; else if (ch === '}' && --n === 0) { fin = j; break }
    }
    if (fin < 0) { c.buf = c.buf.slice(i); return out }
    try { out.push(JSON.parse(c.buf.slice(i, fin + 1))) } catch {}
    c.buf = c.buf.slice(fin + 1)
  }
}
const conectar = () => con ? Promise.resolve(con) : new Promise((ok, no) => {
  const l = rutas()
  const prueba = k => {
    if (k >= l.length) return no(error(-1, t('No encuentro KeePassXC: ábrelo y enciende la integración con navegadores (Ajustes › Integración con navegadores)')))
    const s = net.connect(l[k]); s.setEncoding('utf8')
    s.once('error', () => { s.destroy(); prueba(k + 1) })
    s.once('connect', async () => {
      s.removeAllListeners('error')
      const c = { s, buf: '', espera: null, par: nacl.pares(), id: b64(crypto.randomBytes(24)), pk: null, n: ++conexiones }
      s.on('data', d => {
        c.buf += d; if (c.buf.length > 20e6) return cerrar()
        for (const m of sacar(c)) if (c.espera && m.action === c.espera.accion) { const e = c.espera; c.espera = null; e.ok(m) } // lo demás (database-locked…) se ignora
      })
      s.on('error', () => con === c && cerrar()); s.on('close', () => con === c && cerrar())
      con = c
      try {
        const n = crypto.randomBytes(24)
        const r = await enviar(c, { action: 'change-public-keys', publicKey: b64(c.par.publica), nonce: b64(n), clientID: c.id }, 10000)
        if (r.success !== 'true' || !r.publicKey) throw error(r.errorCode, r.error || t('KeePassXC no aceptó la conexión'))
        if (r.nonce !== b64(nacl.incrementar(n))) throw error(0, t('KeePassXC respondió con otro nonce'))
        c.pk = deB64(r.publicKey); ok(c)
      } catch (e) { cerrar(); no(e) }
    })
  }
  prueba(0)
})
const enviar = (c, m, ms) => new Promise((ok, no) => {
  const tm = setTimeout(() => { if (c.espera?.ok === hecho) { c.espera = null; no(error(-2, t('KeePassXC no respondió'))) } }, ms)
  const hecho = r => { clearTimeout(tm); ok(r) }
  c.espera = { accion: m.action, ok: hecho, no: e => { clearTimeout(tm); no(e) } }
  c.s.write(JSON.stringify(m))
})
// Un mensaje cifrado: interno, lo que va dentro; extra, lo de afuera (triggerUnlock); ms, cuánto esperar (asociar espera al usuario)
const pedir = (interno, extra = {}, ms = 15000) => {
  const p = cola.then(async () => {
    const c = await conectar(), n = crypto.randomBytes(24)
    const r = await enviar(c, { action: interno.action, message: b64(nacl.box(Buffer.from(JSON.stringify(interno)), n, c.pk, c.par.privada)), nonce: b64(n), clientID: c.id, ...extra }, ms)
    if (!r.message) throw error(Number(r.errorCode) || 0, r.error || t('KeePassXC no respondió'))
    if (r.nonce !== b64(nacl.incrementar(n))) throw error(0, t('KeePassXC respondió con otro nonce'))
    const m = nacl.boxAbrir(deB64(r.message), deB64(r.nonce), c.pk, c.par.privada); if (!m) throw error(0, t('No se pudo descifrar la respuesta de KeePassXC'))
    const d = JSON.parse(m.toString('utf8'))
    if (d.success !== 'true' && d.errorCode) throw error(Number(d.errorCode), d.error || t('KeePassXC no respondió'))
    return d
  })
  cola = p.catch(() => {}); return p
}

// Una cuenta de KeePassXC con la forma de las de Bitwarden (como todos los gestores)
const item = (e, url) => ({ id: String(e.uuid), type: 1, name: String(e.name || e.login || ''), notes: null, favorite: false, folderId: null,
  login: { username: String(e.login || '') || null, password: String(e.password || '') || null, totp: null, uris: url ? [{ match: null, uri: url }] : [], fido2Credentials: [] },
  otp: !!e.totp }) // tiene código de verificación (el secreto no se da: codigo() se lo pide a KeePassXC)
const origen = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : '' } catch { return '' } }

module.exports = (dir, cfg, generar) => {
  const F = path.join(dir, 'keepassxc.json')
  // { [hash de la base]: { id, key } }: con llavero, { llavero: cifrado }; sin él, { asoc } (600)
  const leer = async () => {
    let d; try { d = JSON.parse(fs.readFileSync(F, 'utf8')) } catch { return {} }
    if (d.llavero) { const l = llavero(); if (!l) return {}; try { return JSON.parse((await l.descifrar(d.llavero)).toString('utf8')) } catch { return {} } }
    return d.asoc && typeof d.asoc === 'object' ? d.asoc : {}
  }
  const escribir = async a => {
    const l = llavero(), txt = JSON.stringify(l ? { llavero: await l.cifrar(Buffer.from(JSON.stringify(a))) } : { asoc: a })
    fs.mkdirSync(dir, { recursive: true }); const tmp = F + '.' + process.pid; fs.writeFileSync(tmp, txt, { mode: 0o600 }); fs.renameSync(tmp, F)
  }
  let cache = new Map(), probada = '' // las cuentas vistas (item y editar las buscan aquí: el protocolo no da una por su id); la asociación ya probada, en qué conexión
  const hash = async () => (await pedir({ action: 'get-databasehash' })).hash
  const asociacion = async () => { // { hash, a } de la base abierta, o un error con el estado
    let h; try { h = await hash() } catch (e) { throw Object.assign(e, { estado: e.codigo === E.CERRADA ? 'locked' : e.codigo === -1 ? 'falta' : 'error' }) }
    const a = (await leer())[h]; if (!a) throw Object.assign(error(0, t('Sin conectar con KeePassXC')), { estado: 'sinAsociar' })
    const k = `${con?.n}:${h}:${a.id}`
    if (probada !== k) {
      try { await pedir({ action: 'test-associate', id: a.id, key: a.key }) } catch (e) { throw Object.assign(e, { estado: e.codigo === E.CERRADA ? 'locked' : 'sinAsociar' }) }
      probada = k
    }
    return { h, a }
  }
  const setLogin = async (url, u, p, uuid) => {
    const { a } = await asociacion(), o = origen(url); if (!o) throw new Error(t('Falta la dirección del sitio'))
    await pedir({ action: 'set-login', url: o, submitUrl: o, id: a.id, login: String(u || ''), password: String(p || ''), group: '', groupUuid: '', uuid: uuid || '', downloadFavicon: 'true' }, {}, 120000) // actualizar puede preguntar en KeePassXC
    const l = await logins(o), x = (uuid && l.find(i => i.id === uuid)) || l.find(i => (i.login.username || '') === String(u || '') && (i.login.password || '') === String(p || ''))
    return x || item({ uuid: uuid || '', name: new URL(o).host, login: u, password: p }, o)
  }
  const logins = async u => {
    const { a } = await asociacion()
    let r; try { r = await pedir({ action: 'get-logins', url: u, submitUrl: u, keys: [{ id: a.id, key: a.key }] }, {}, 60000) } // puede preguntar en KeePassXC si se permite el acceso
    catch (e) { if (e.codigo === E.SIN_CUENTAS) return []; throw e }
    const l = (r.entries || []).map(e => item(e, origen(u))); for (const i of l) cache.set(i.id, i)
    return l
  }
  const no = async () => { throw new Error(t('KeePassXC no lo permite desde un navegador: hazlo en KeePassXC')) }

  return {
    id: 'keepassxc', nombre: 'KeePassXC', externo: true,
    limites: { soloSitio: true, sinBorrar: true, campos: ['eU', 'eP', 'eW'] }, // lo que la bóveda muestra (boveda.html)
    on: () => cfg().on === true,
    puerto: () => null,
    instalado: () => hay() || !!ejecutable('keepassxc'),
    async estado() { // 'unlocked', 'locked', 'sinAsociar' o 'falta' (KeePassXC cerrado o sin la integración)
      try { await asociacion(); return 'unlocked' } catch (e) { if (e.estado && e.estado !== 'error') return e.estado; throw e }
    },
    // Que KeePassXC muestre su ventana para desbloquear la base, y esperar a que el usuario lo haga (hasta 2 minutos)
    async desbloquear() {
      pedir({ action: 'get-databasehash' }, { triggerUnlock: 'true' }, 120000).catch(() => {})
      for (let i = 0; i < 240; i++) { await new Promise(r => setTimeout(r, 500)); if (['unlocked', 'sinAsociar'].includes(await this.estado().catch(() => ''))) return { ok: true } } // sin conectar todavía también: ya se abrió
      return { error: t('KeePassXC sigue bloqueado') }
    },
    // Asociarse: KeePassXC muestra una ventana donde el usuario lo acepta y le pone un nombre
    async asociar() {
      const c = await conectar(), idk = nacl.pares()
      const h = await hash().catch(e => { throw e.codigo === E.CERRADA ? error(E.CERRADA, t('Desbloquea KeePassXC primero')) : e })
      let r; try { r = await pedir({ action: 'associate', key: b64(c.par.publica), idKey: b64(idk.publica) }, {}, 300000) }
      catch (e) { throw e.codigo === E.CANCELADO || e.codigo === E.ASOCIACION ? error(e.codigo, t('No se conectó: KeePassXC no lo aceptó')) : e }
      await escribir({ ...await leer(), [r.hash || h]: { id: String(r.id), key: b64(idk.publica) } }); probada = ''
      return String(r.id)
    },
    async buscar(u) {
      const e = await this.estado().catch(x => x)
      if (e === 'locked') return { aviso: { texto: t('Bloqueado: desbloquear…'), accion: 'desbloquear' } }
      if (e === 'sinAsociar') return { aviso: { texto: t('Conectar con KeePassXC…'), accion: 'asociar' } }
      if (e === 'falta') return { aviso: { texto: t('Abre KeePassXC con la integración con navegadores encendida') } }
      if (e instanceof Error) throw e
      return { items: require('./gestor-propio').resumir(await logins(u)).map(i => ({ ...i, otp: !!cache.get(i.id)?.otp })) }
    },
    async lista(q) { // solo las vistas (el protocolo no lista todas)
      const s = String(q || '').toLowerCase()
      return [...cache.values()].filter(i => !s || [i.name, i.login.username, i.login.uris[0]?.uri].some(x => String(x || '').toLowerCase().includes(s)))
    },
    // El código de verificación de una cuenta, calculado por KeePassXC; lo que le queda se cuenta en tramos de 30 s, como casi todos (con otro
    // período, al vencer se vuelve a pedir y sigue siendo el de ahora)
    async codigo(id) {
      await asociacion()
      const r = await pedir({ action: 'get-totp', uuid: String(id) }); if (!r.totp) return null
      return { codigo: String(r.totp), resta: 30 - Math.floor(Date.now() / 1000) % 30 }
    },
    // Una passkey (passkeys.js): op 'get' o 'create', con las opciones de la página (en base64url, como las manda la extensión de KeePassXC)
    // y el origen (https). Da la credencial que arma KeePassXC, o { errorCode }
    async passkey(op, o, origen) {
      const { a } = await asociacion(), uv = ['required', 'preferred', 'discouraged'].includes(o.uv) ? o.uv : 'preferred'
      const ms = Math.min(Math.max(Number(o.timeout) || 0, 60000), 600000) + 5000, cred = l => (l || []).map(id => ({ id: String(id), type: 'public-key' }))
      const publicKey = op === 'get'
        ? { challenge: o.challenge, rpId: o.rp, allowCredentials: cred(o.allow), userVerification: uv, timeout: ms - 5000, extensions: {} }
        : { challenge: o.challenge, rp: { id: o.rp, name: String(o.rpName || o.rp) }, user: { id: o.user?.id, name: String(o.user?.name || ''), displayName: String(o.user?.displayName || o.user?.name || '') },
            pubKeyCredParams: (o.algs || []).map(alg => ({ type: 'public-key', alg })), excludeCredentials: cred(o.exclude), attestation: 'none', timeout: ms - 5000, extensions: {},
            authenticatorSelection: { residentKey: o.residentKey, requireResidentKey: !!o.requireResidentKey, userVerification: uv } }
      const r = await pedir({ action: op === 'get' ? 'passkeys-get' : 'passkeys-register', publicKey, origin: origen, keys: [{ id: a.id, key: a.key }] }, {}, ms)
      return r.response && typeof r.response === 'object' ? r.response : { errorCode: Number(r.errorCode) || 31 }
    },
    async item(id) { const i = cache.get(String(id)); if (!i) throw new Error(t('Esa cuenta ya no está: vuelve a abrir la bóveda')); return JSON.parse(JSON.stringify(i)) },
    async crear(o) { return setLogin(o.login?.uris?.[0]?.uri, o.login?.username, o.login?.password) },
    async editar(id, o) { return setLogin(o.login?.uris?.[0]?.uri || cache.get(String(id))?.login.uris[0]?.uri, o.login?.username, o.login?.password, String(id)) },
    borrar: no, crearCarpeta: no,
    async carpetas() { return [] },
    generar: o => generar(o),
    async sincronizar() {},
    async bloquear() { await pedir({ action: 'lock-database' }).catch(e => { if (e.codigo !== E.CERRADA) throw e }); probada = ''; cache = new Map() },
    olvidar() { try { fs.rmSync(F, { force: true }) } catch {} probada = ''; cache = new Map() }, // desconectar argonauta de KeePassXC
  }
}
module.exports.cerrar = cerrar
