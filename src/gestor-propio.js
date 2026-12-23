// Las contraseñas de argonauta (gestores.js lo ofrece junto a Bitwarden; es el de siempre si no se elige otro): una bóveda en los datos
// de cada perfil (boveda.json, permisos 600). Habla como Bitwarden: las cuentas tienen su formato (type 1, login.username, password, totp,
// uris, fido2Credentials; carpetas), así la bóveda (boveda.js), el desplegable, los códigos y las passkeys son los mismos.
// Cifrado: una clave de la bóveda al azar (32 bytes) cifra cada cuenta y cada carpeta por separado (AES-256-GCM; el id va en los datos
// autenticados: un cifrado no se puede pasar a otra cuenta). Esa clave se guarda envuelta:
//   - por el llavero del sistema (safeStorage: GNOME Keyring, KWallet, el de Windows o el de macOS): se abre sola, como en Chrome;
//   - o, si el usuario lo pide, por una contraseña maestra (scrypt N = 2^17, r = 8: ~0,3 s y 128 MB por intento), como la contraseña
//     principal de Firefox. Sin llavero de verdad (Linux con basic_text, una clave fija), la contraseña maestra es obligatoria.
// No Argon2id: crypto.argon2 existe en el Node de Electron 45 (24.24) pero lanza ERR_CRYPTO_ARGON2_NOT_SUPPORTED (BoringSSL).
// Sync (sync.js, ganchos.boveda): viajan la clave de la bóveda y los cifrados de cada cuenta, dentro de lo que ya cifra el transporte
// (la frase del repo, o la cuenta del servidor); la contraseña maestra es de cada equipo y no viaja. Se sincroniza solo desbloqueada.
// Dos equipos con bóvedas distintas: al juntarlas, la de aquí se vuelve a cifrar con la clave de la otra (unir).
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const { t } = require('./idioma')

const KDF = { alg: 'scrypt', N: 2 ** 17, r: 8, p: 1 }, MAXMEM = 512 * 1024 * 1024, MINIMO = 8
// Un boveda.json tocado a mano no puede pedir un scrypt enorme (colgaría argonauta) ni uno débil
const kdfValido = k => k?.alg === 'scrypt' && [2 ** 15, 2 ** 16, 2 ** 17, 2 ** 18, 2 ** 19, 2 ** 20].includes(k.N) && k.r === 8 && [1, 2].includes(k.p)
  && typeof k.sal === 'string' && Buffer.from(k.sal, 'base64').length >= 16
const derivar = (clave, kdf) => new Promise((ok, mal) => {
  const m = Buffer.from(String(clave).normalize('NFC'), 'utf8')
  crypto.scrypt(m, Buffer.from(kdf.sal, 'base64'), 32, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: MAXMEM }, (e, k) => { m.fill(0); e ? mal(e) : ok(k) })
})
const sellar = (k, obj, aad) => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv); c.setAAD(Buffer.from(aad))
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()])
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') }
}
const abrirSello = (k, s, aad) => { // con otra clave o otro id, GCM falla
  const c = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(s.iv, 'base64')); c.setAAD(Buffer.from(aad)); c.setAuthTag(Buffer.from(s.tag, 'base64'))
  return JSON.parse(Buffer.concat([c.update(Buffer.from(s.ct, 'base64')), c.final()]).toString('utf8'))
}
const AAD = { clave: 'argonauta-boveda-2', cuenta: id => 'argonauta-cuenta:' + id, carpeta: id => 'argonauta-carpeta:' + id }
const sello = s => !!s && typeof s.iv === 'string' && typeof s.tag === 'string' && typeof s.ct === 'string'

// El llavero del sistema, si es de verdad: en Linux, basic_text es una clave fija (no protege nada). Fuera de Electron (la CLI), ninguno.
// ARGONAUTA_LLAVERO, solo para las pruebas: 'prueba' (uno falso que funciona) o 'no' (sin llavero), igual en Linux, Windows y macOS
const PRUEBA = crypto.createHash('sha256').update('argonauta-llavero-de-prueba').digest()
const llavero = () => {
  if (process.env.ARGONAUTA_LLAVERO === 'no') return null
  if (process.env.ARGONAUTA_LLAVERO === 'prueba') return { cifrar: b => JSON.stringify(sellar(PRUEBA, b.toString('base64'), 'llavero')), descifrar: x => Buffer.from(abrirSello(PRUEBA, JSON.parse(x), 'llavero'), 'base64') }
  let s; try { s = require('electron').safeStorage } catch { return null }
  try {
    if (!s?.isEncryptionAvailable()) return null
    if (process.platform === 'linux' && ['basic_text', 'unknown'].includes(s.getSelectedStorageBackend())) return null
  } catch { return null }
  return { cifrar: b => s.encryptString(b.toString('base64')).toString('base64'), descifrar: x => Buffer.from(s.decryptString(Buffer.from(x, 'base64')), 'base64') }
}

// ¿La cuenta es de esta URL? Como Bitwarden: por el dominio base (mail.google.com y accounts.google.com, el mismo), salvo que la
// dirección diga otra cosa (match: 1 el host, 2 empieza por, 3 exacta, 5 nunca; 4, una regex, no se ejecuta: viene de los datos).
// localhost y las IP, por host y puerto: cada app en desarrollo, la suya.
const deUrl = u => { try { return new URL(/^[a-z][\w+.-]*:/i.test(u) ? u : 'https://' + u) } catch { return null } }
const esLocal = h => /^(localhost|\[[\d:a-f]+\]|[\d.]+)$/i.test(h) || h.endsWith('.localhost')
const base = h => { const p = h.split('.'); if (p.length <= 2) return h; return p.slice(p.at(-1).length === 2 && p.at(-2).length <= 3 ? -3 : -2).join('.') }
const coincide = (uri, url) => {
  const a = deUrl(uri.uri || ''), b = deUrl(url); if (!a || !b || !/^https?:$/.test(b.protocol)) return false
  const m = uri.match ?? null
  if (m === 5 || m === 4) return false
  if (m === 3) return a.href === b.href
  if (m === 2) return b.href.startsWith(a.href)
  if (esLocal(b.hostname) || esLocal(a.hostname)) return a.host === b.host
  if (m === 1) return a.host === b.host
  return base(a.hostname) === base(b.hostname)
}

// Una cuenta limpia, del editor, de passkeys.js o de un archivo importado: solo lo que se entiende
const str = v => v == null || v === '' ? null : String(v)
const limpia = (o, id, antes) => {
  const ahora = new Date().toISOString(), l = o.login || {}
  return {
    id, type: o.type === 2 ? 2 : 1, name: String(o.name || '').trim() || t('Sin nombre'), notes: str(o.notes), favorite: !!o.favorite, folderId: str(o.folderId),
    fields: (Array.isArray(o.fields) ? o.fields : []).filter(f => f && f.name != null).map(f => ({ name: String(f.name), value: str(f.value), type: f.type | 0 })),
    ...(o.type === 2 ? { secureNote: { type: 0 } } : { login: {
      username: str(l.username), password: str(l.password), totp: str(l.totp),
      uris: (Array.isArray(l.uris) ? l.uris : []).filter(u => u && u.uri).map(u => ({ match: Number.isInteger(u.match) ? u.match : null, uri: String(u.uri) })),
      fido2Credentials: (Array.isArray(l.fido2Credentials) ? l.fido2Credentials : []).filter(f => f && f.credentialId && f.keyValue && f.rpId),
    } }),
    creationDate: antes?.creationDate || ahora, revisionDate: ahora,
  }
}
const copia = o => JSON.parse(JSON.stringify(o))
// Lo que el desplegable necesita de una cuenta (de este gestor o de Bitwarden): id, el secreto del código (totp) y las passkeys, solo para
// main; a la página van el nombre y el usuario
const resumir = l => (l || []).filter(i => i.type === 1 && i.login && (i.login.username || i.login.password || i.login.totp || i.login.fido2Credentials?.length))
  .map(i => ({ id: i.id, n: String(i.name || ''), u: String(i.login.username || ''), p: String(i.login.password || ''), totp: String(i.login.totp || ''), pk: i.login.fido2Credentials || [] }))

// CSV de Chrome, Edge, Firefox, Safari o Bitwarden: por el nombre de las columnas
const csv = s => {
  const filas = [], f = []; let c = '', q = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) { if (ch === '"' && s[i + 1] === '"') { c += '"'; i++ } else if (ch === '"') q = false; else c += ch }
    else if (ch === '"') q = true
    else if (ch === ',') { f.push(c); c = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; f.push(c); c = ''; filas.push(f.splice(0)) }
    else c += ch
  }
  if (c || f.length) { f.push(c); filas.push(f) }
  return filas.filter(r => r.some(x => x.trim()))
}
const COL = { uri: ['url', 'login_uri', 'website', 'uri'], u: ['username', 'login_username', 'user', 'email'], p: ['password', 'login_password'],
  n: ['name', 'title'], notas: ['note', 'notes', 'extra'], totp: ['totp', 'login_totp', 'otpauth'], carpeta: ['folder', 'grouping'] }
const deCsv = texto => {
  const [cab, ...filas] = csv(texto.replace(/^\uFEFF/, '')), nombres = (cab || []).map(x => x.trim().toLowerCase())
  const I = Object.fromEntries(Object.keys(COL).map(k => [k, nombres.findIndex(n => COL[k].includes(n))]))
  if (I.p < 0 || (I.uri < 0 && I.n < 0)) throw new Error(t('No reconozco las columnas del CSV: hace falta una de contraseña y una de dirección o nombre'))
  const v = (r, k) => I[k] >= 0 ? String(r[I[k]] ?? '').trim() : ''
  const carpetas = new Map()
  const items = filas.map(r => {
    const uri = v(r, 'uri'), c = v(r, 'carpeta'); if (c && !carpetas.has(c)) carpetas.set(c, crypto.randomUUID())
    return { type: 1, name: v(r, 'n') || deUrl(uri)?.hostname || uri, notes: v(r, 'notas'), folderId: c ? carpetas.get(c) : null,
      login: { username: v(r, 'u'), password: v(r, 'p'), totp: v(r, 'totp'), uris: uri ? [{ uri }] : [] } }
  }).filter(i => i.login.password || i.login.username)
  return { folders: [...carpetas].map(([name, id]) => ({ id, name })), items }
}
const cambio = f => { try { require('./comun').cambio(f) } catch {} } // el sync lo sube al rato (fuera de Electron no hay comun)

module.exports = (dir, cfg) => {
  const archivo = path.join(dir, 'boveda.json')
  // Desbloqueada: k (la clave de la bóveda), kek (la de la contraseña maestra, para volver a envolver k), datos (lo descifrado) y, para
  // no volver a cifrar lo que no cambió (el sync compara cifrados), los cifrados (sellos) y el texto de cada uno (planos)
  let k = null, kek = null, envuelta = null, datos = null, sellos = null, planos = null, bloqueoT = null
  const leer = () => {
    let f; try { f = JSON.parse(fs.readFileSync(archivo, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return null; throw new Error(t('No se pudo leer la bóveda: {e}', { e: e.message })) }
    if (f?.v !== 2 || !f.clave || (typeof f.clave.sistema !== 'string' && !(f.clave.maestra && kdfValido(f.clave.maestra.kdf) && sello(f.clave.maestra)))) throw new Error(t('La bóveda no tiene un formato que entienda'))
    return { clave: f.clave, cuentas: f.cuentas && typeof f.cuentas === 'object' ? f.cuentas : {}, carpetas: f.carpetas && typeof f.carpetas === 'object' ? f.carpetas : {} }
  }
  const escribir = () => { // entero y de una vez: a un temporal y se renombra (un corte a mitad no la rompe)
    fs.mkdirSync(dir, { recursive: true })
    const tmp = archivo + '.' + process.pid + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify({ v: 2, clave: envuelta, cuentas: sellos.cuentas, carpetas: sellos.carpetas }), { mode: 0o600 })
    fs.renameSync(tmp, archivo); try { fs.chmodSync(archivo, 0o600) } catch {}
    cambio(archivo)
  }
  // Lo que está en memoria, a cifrados: solo lo que cambió (o todo, con una clave nueva)
  const sellarCambios = () => {
    for (const [tipo, l, m] of [['cuenta', datos.items, 'cuentas'], ['carpeta', datos.folders, 'carpetas']]) {
      const vivos = new Set()
      for (const x of l) {
        const id = String(x.id), s = JSON.stringify(x); vivos.add(id)
        if (planos[m].get(id) !== s) { sellos[m][id] = sellar(k, x, AAD[tipo](id)); planos[m].set(id, s) }
      }
      for (const id of [...planos[m].keys()]) if (!vivos.has(id)) { planos[m].delete(id); delete sellos[m][id] } // los que no se pudieron abrir siguen
    }
  }
  const cargar = (c, clave) => { // descifra todo con la clave de la bóveda
    k = clave; sellos = { cuentas: { ...c.cuentas }, carpetas: { ...c.carpetas } }; planos = { cuentas: new Map(), carpetas: new Map() }; datos = { items: [], folders: [] }
    for (const [tipo, m, l] of [['cuenta', 'cuentas', datos.items], ['carpeta', 'carpetas', datos.folders]]) for (const [id, s] of Object.entries(sellos[m])) {
      try { const x = abrirSello(k, s, AAD[tipo](id)); if (x && String(x.id) === id) { l.push(x); planos[m].set(id, JSON.stringify(x)) } } catch {} // otra clave: se deja como está
    }
  }
  const maestra = () => !!envuelta?.maestra
  const minutos = () => { const n = Number(cfg().bloqueo); return Number.isFinite(n) && n >= 0 ? n : 15 } // 0: hasta cerrar argonauta
  const uso = () => { clearTimeout(bloqueoT); const m = minutos(); if (m && maestra()) { bloqueoT = setTimeout(bloquear, m * 60000); bloqueoT.unref?.() } }
  const bloquear = () => { clearTimeout(bloqueoT); if (k) k.fill(0); if (kek) kek.fill(0); k = kek = datos = sellos = planos = null }
  const abierta = () => { if (!datos) throw new Error(t('La bóveda está bloqueada')); uso(); return datos }
  const cuenta = id => { const i = abierta().items.find(x => x.id === id); if (!i) throw new Error(t('Esa cuenta ya no está en la bóveda')); return i }
  const guardar = cambio_ => { const antes = copia(datos); try { cambio_(); sellarCambios(); escribir() } catch (e) { datos = antes; throw e } }
  // La clave de la bóveda, envuelta por la contraseña maestra (con kdf) o por el llavero
  const envolver = async (clave, kdf) => {
    if (kdf) { const kk = await derivar(clave, kdf); return { e: { maestra: { kdf, ...sellar(kk, k.toString('base64'), AAD.clave) } }, kk } }
    const ll = llavero(); if (!ll) throw new Error(t('Sin el llavero del sistema hace falta una contraseña maestra'))
    return { e: { sistema: ll.cifrar(k) }, kk: null }
  }
  const largo = c => { if (String(c ?? '').length < MINIMO) throw new Error(t('La contraseña maestra necesita al menos {n} caracteres', { n: MINIMO })) }
  const nuevoKdf = () => ({ ...KDF, sal: crypto.randomBytes(16).toString('base64') })
  const conLlavero = () => { // abrirla sola con el llavero; si no hay llavero o no la abre, sigue bloqueada
    let f; try { f = leer() } catch { return false }
    if (!f || typeof f.clave.sistema !== 'string' || f.clave.maestra) return false
    const ll = llavero(); if (!ll) return false
    try { const c = ll.descifrar(f.clave.sistema); if (c.length !== 32) return false; envuelta = f.clave; cargar(f, c); return true } catch { return false }
  }

  const g = {
    id: 'argonauta', nombre: 'argonauta', propio: true, sincroniza: false, aaguid: Buffer.alloc(16),
    on: () => cfg().on === true,
    puerto: () => null, instalado: () => true,
    bloqueo: minutos, minimo: MINIMO,
    llavero: () => !!llavero(),
    protegida: () => { if (datos) return maestra(); try { return !!leer()?.clave.maestra } catch { return false } },
    // 'unlocked', 'locked' (con contraseña maestra), 'nueva' (sin crear) o 'llavero' (el llavero del sistema no la abre)
    async estado() {
      if (datos) return 'unlocked'
      const f = leer(); if (!f) return 'nueva'
      if (f.clave.maestra) return 'locked'
      return conLlavero() ? 'unlocked' : 'llavero'
    },
    cuantas: () => datos?.items.length ?? null,
    // Crearla: sin clave, con el llavero (sin preguntar nada); con clave, protegida por la contraseña maestra
    async crearBoveda(clave) {
      if (fs.existsSync(archivo)) throw new Error(t('La bóveda ya existe'))
      if (clave != null) largo(clave)
      bloquear(); k = crypto.randomBytes(32)
      try { const r = await envolver(clave, clave != null && nuevoKdf()); envuelta = r.e; kek = r.kk } catch (e) { bloquear(); throw e }
      datos = { items: [], folders: [] }; sellos = { cuentas: {}, carpetas: {} }; planos = { cuentas: new Map(), carpetas: new Map() }
      escribir(); uso(); return { ok: true }
    },
    async desbloquear(clave) {
      const f = leer(); if (!f) return { error: t('Todavía no creaste la bóveda') }
      if (!f.clave.maestra) return conLlavero() ? { ok: true } : { error: t('El llavero del sistema no abre la bóveda') }
      const kk = await derivar(clave, f.clave.maestra.kdf)
      let c; try { c = Buffer.from(abrirSello(kk, f.clave.maestra, AAD.clave), 'base64') } catch { kk.fill(0); return { error: t('Contraseña incorrecta') } }
      bloquear(); kek = kk; envuelta = f.clave; cargar(f, c)
      uso(); return { ok: true }
    },
    async bloquear() { if (maestra()) bloquear() }, // con el llavero se abriría sola otra vez: no hace nada
    cerrar: () => bloquear(), // olvidar lo de memoria (la clave y lo descifrado): la próxima vez se vuelve a leer el archivo
    async comprobar(clave) {
      const f = leer(); if (!f?.clave.maestra) return true // sin contraseña maestra no hay qué pedir
      const kk = await derivar(clave, f.clave.maestra.kdf); try { abrirSello(kk, f.clave.maestra, AAD.clave); return true } catch { return false } finally { kk.fill(0) }
    },
    // La contraseña maestra: ponerla o cambiarla (la actual primero), o quitarla (vuelve al llavero). Las cuentas no se vuelven a cifrar
    async ponerMaestra(actual, nueva) {
      abierta(); largo(nueva)
      if (maestra() && !await g.comprobar(actual)) throw new Error(t('La contraseña actual no es esa'))
      const r = await envolver(nueva, nuevoKdf()), viejo = [envuelta, kek]; envuelta = r.e; kek = r.kk
      try { escribir() } catch (e) { r.kk.fill(0); [envuelta, kek] = viejo; throw e }
      viejo[1]?.fill(0); uso()
    },
    async quitarMaestra(actual) {
      abierta(); if (!maestra()) return
      if (!await g.comprobar(actual)) throw new Error(t('La contraseña actual no es esa'))
      const r = await envolver(null, null), viejo = [envuelta, kek]; envuelta = r.e; kek = null
      try { escribir() } catch (e) { [envuelta, kek] = viejo; throw e }
      viejo[1]?.fill(0); clearTimeout(bloqueoT)
    },
    // Lo de esta URL, para el desplegable: el mismo formato que el de Bitwarden (gestores.js). Sin crear, nada (se crea al guardar)
    async buscar(u) {
      const e = await g.estado()
      if (e === 'nueva') return { items: [] }
      if (e === 'locked') return { aviso: { texto: t('Bloqueado: desbloquear…'), accion: 'desbloquear' } }
      if (e === 'llavero') return { aviso: { texto: t('El llavero del sistema no abre la bóveda') } }
      return { items: resumir(abierta().items.filter(i => (i.login?.uris || []).some(x => coincide(x, u)))) }
    },
    // La bóveda (boveda.js), como los métodos de bw serve
    async lista(q) {
      const s = String(q || '').toLowerCase()
      return copia(abierta().items.filter(i => !s || [i.name, i.notes, i.login?.username, ...(i.login?.uris || []).map(x => x.uri)].some(v => String(v || '').toLowerCase().includes(s)))
        .sort((a, b) => a.name.localeCompare(b.name)))
    },
    async carpetas() { return copia(abierta().folders) },
    async item(id) { return copia(cuenta(String(id))) },
    async crear(o) { const i = limpia(o, crypto.randomUUID()); abierta(); guardar(() => datos.items.push(i)); return copia(i) },
    async editar(id, o) {
      const viejo = cuenta(String(id)), i = limpia(o, viejo.id, viejo)
      guardar(() => { datos.items[datos.items.indexOf(viejo)] = i }); return copia(i)
    },
    async borrar(id) { const i = cuenta(String(id)); guardar(() => { datos.items = datos.items.filter(x => x !== i) }) },
    async crearCarpeta(n) {
      const name = String(n || '').trim(); if (!name) throw new Error(t('Falta el nombre'))
      const c = { id: crypto.randomUUID(), name }; abierta(); guardar(() => datos.folders.push(c)); return copia(c)
    },
    async generar(o = {}) { // de cada grupo elegido, al menos una
      const L = Math.min(128, Math.max(8, Number(o.largo) || 20))
      const grupos = [['uppercase', 'ABCDEFGHJKLMNPQRSTUVWXYZ'], ['lowercase', 'abcdefghijkmnopqrstuvwxyz'], ['number', '23456789'], ['special', '!@#$%^&*']]
        .filter(([n]) => o[n] !== false).map(([, s]) => s)
      const todo = grupos.join('') || 'abcdefghijkmnopqrstuvwxyz', c = grupos.map(s => s[crypto.randomInt(s.length)])
      while (c.length < L) c.push(todo[crypto.randomInt(todo.length)])
      for (let i = c.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [c[i], c[j]] = [c[j], c[i]] }
      return c.join('')
    },
    async sincronizar() {},
    // Importar: un JSON de Bitwarden sin cifrar, un CSV (Chrome, Edge, Firefox, Safari, Bitwarden) o { items, folders } (traer las de
    // Bitwarden: gestores.js). Lo que ya estaba (misma dirección, usuario y clave) no se repite. Da cuántas entraron y cuántas ya estaban
    async importar(texto) {
      abierta()
      let d; const s = typeof texto === 'string' ? texto.trim() : null
      if (s === null) d = texto
      else if (s.startsWith('{')) {
        try { d = JSON.parse(s) } catch { throw new Error(t('El archivo no es un JSON válido')) }
        if (d.encrypted) throw new Error(t('Está cifrado: exporta desde Bitwarden en «.json» sin cifrar'))
        if (!Array.isArray(d.items)) throw new Error(t('No es una exportación de Bitwarden: le falta la lista de cuentas'))
      } else d = deCsv(s)
      const huella = i => JSON.stringify([i.login?.uris?.[0]?.uri || '', i.login?.username || '', i.login?.password || '', i.type === 2 ? i.name : ''])
      const ya = new Set(datos.items.map(huella)), carpetas = new Map(), nuevas = []; let repetidas = 0
      for (const f of Array.isArray(d.folders) ? d.folders : []) if (f?.id && f.name) {
        const hay = datos.folders.find(x => x.name === f.name); carpetas.set(f.id, hay?.id || crypto.randomUUID()); if (!hay) nuevas.push({ id: carpetas.get(f.id), name: String(f.name) })
      }
      const items = (Array.isArray(d.items) ? d.items : []).filter(i => i && (i.type === 1 || i.type === 2)).map(i => limpia({ ...i, folderId: carpetas.get(i.folderId) || null }, crypto.randomUUID()))
        .filter(i => ya.has(huella(i)) ? ++repetidas && false : (ya.add(huella(i)), true))
      if (items.length || nuevas.length) guardar(() => { datos.folders.push(...nuevas); datos.items.push(...items) })
      return { nuevas: items.length, repetidas }
    },
    // Exportar: un JSON de Bitwarden sin cifrar (lo entiende Bitwarden, y casi todos los gestores)
    async exportar() {
      const d = abierta()
      return JSON.stringify({ encrypted: false, folders: d.folders, items: d.items.map(i => ({ ...i, folderId: i.folderId || null })) }, null, 2)
    },
    // Para el sync (sync.js): { clave, cuentas, carpetas } con los cifrados tal cual; {} si no hay bóveda y se puede crear con la que
    // llegue (con el llavero); null si ahora no se puede (bloqueada, o sin llavero y sin crear): esta vez no se sincroniza
    async paraSync() {
      const e = await g.estado().catch(() => 'error')
      if (e === 'nueva') return llavero() ? {} : null
      if (e !== 'unlocked') return null
      return { clave: k.toString('base64'), cuentas: { ...sellos.cuentas }, carpetas: { ...sellos.carpetas } }
    },
    // Lo que quedó tras fusionar: la misma clave (o, sin bóveda, la que llegó) y los cifrados de cada cuenta
    async deSync(d) {
      const c = Buffer.from(String(d?.clave || ''), 'base64'); if (c.length !== 32) return
      const e = await g.estado()
      if (e === 'nueva') { bloquear(); k = Buffer.from(c); envuelta = (await envolver(null, null)).e }
      else if (e !== 'unlocked' || !c.equals(k)) throw new Error(t('La bóveda cambió de clave mientras se sincronizaba'))
      cargar({ cuentas: d.cuentas || {}, carpetas: d.carpetas || {} }, Buffer.from(c)); escribir(); uso()
    },
    // Juntar esta bóveda con la de otro equipo, que tiene otra clave: todo lo de aquí se vuelve a cifrar con la suya
    async unir(claveRemota) {
      const c = Buffer.from(String(claveRemota || ''), 'base64'); if (c.length !== 32 || await g.estado() !== 'unlocked') return null
      const vieja = k; k = Buffer.from(c)
      planos = { cuentas: new Map(), carpetas: new Map() }; sellos = { cuentas: {}, carpetas: {} }; sellarCambios()
      envuelta = maestra() ? { maestra: { kdf: envuelta.maestra.kdf, ...sellar(kek, k.toString('base64'), AAD.clave) } } : (await envolver(null, null)).e
      vieja.fill(0); escribir()
      return g.paraSync()
    },
    // Una cuenta de un conflicto del sync, para mostrarla sin la clave: { n, u, fecha } o null
    describir(s, id) {
      if (!datos || !sello(s)) return null
      try { const i = abrirSello(k, s, AAD.cuenta(id)); return { n: String(i.name || ''), u: String(i.login?.username || ''), fecha: i.revisionDate || '' } } catch { return null }
    },
  }
  process.on('exit', bloquear)
  return g
}
module.exports.coincide = coincide
module.exports.resumir = resumir
module.exports.llavero = () => !!llavero()
