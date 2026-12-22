// Gestores de contraseñas: sus claves en el desplegable de los login (selector.js), en su propio grupo, debajo de las de prueba
// (usuarios.json). No se guardan en argonauta ni viajan con el sync: se le piden al gestor al enfocar un login, y la página solo
// recibe el nombre y el usuario (la clave se escribe al elegir, como las de prueba). Una extensión no sirve: Electron no tiene
// webNavigation ni native messaging (probado con la de Bitwarden). ajustes.json → gestores: { bitwarden: { on, puerto } }, de la máquina
// y de cada perfil (porPerfil): encenderlo en uno no lo enciende en los demás. bw es uno solo: los perfiles que lo tengan encendido en el
// mismo puerto comparten la cuenta y si está desbloqueado.
// Bitwarden: su CLI (bw) con `bw serve`, una API en 127.0.0.1 que rechaza las peticiones con Origin (una página no llega). Si no está
// corriendo y bw está instalado, argonauta lo arranca y lo cierra al salir. Iniciar sesión es una vez, en la terminal (bw login);
// desbloquear, con la contraseña maestra en la tarjeta de argonauta (dialogo.js), que va solo a bw.
const http = require('http'), { spawn } = require('child_process'), fs = require('fs'), path = require('path')
const { t } = require('./idioma'), ajustes = require('./ajustes'), { wait, porPerfil } = require('./comun')

const pedir = (puerto, metodo, ruta, cuerpo) => new Promise((ok, mal) => {
  const b = cuerpo && JSON.stringify(cuerpo)
  const r = http.request({ host: '127.0.0.1', port: puerto, method: metodo, path: ruta, timeout: 15000,
    headers: b ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(b) } : {} }, res => {
    let d = ''; res.setEncoding('utf8')
    res.on('data', c => { d += c; if (d.length > 50e6) r.destroy(new Error(t('Respuesta demasiado grande'))) })
    res.on('end', () => { try { ok(JSON.parse(d)) } catch { mal(new Error(t('Bitwarden respondió algo que no es JSON (¿otro programa en el puerto {p}?)', { p: puerto }))) } })
  })
  r.on('timeout', () => r.destroy(new Error(t('Bitwarden no respondió')))); r.on('error', mal); r.end(b)
})
// El ejecutable, si está instalado: en el PATH o donde lo dejan bun, npm, volta o pipx (abierto desde el menú de aplicaciones, el PATH
// no trae las carpetas del usuario)
const os = require('os'), H = os.homedir()
const EXTRA = [path.join(H, '.bun', 'bin'), path.join(H, '.local', 'bin'), path.join(H, '.npm-global', 'bin'), path.join(H, '.volta', 'bin'), '/usr/local/bin',
  ...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm')] : [])]
const enPath = n => {
  for (const d of [...(process.env.PATH || '').split(path.delimiter), ...EXTRA]) for (const x of process.platform === 'win32' ? [n + '.exe', n + '.cmd'] : [n]) {
    const f = path.join(d, x); try { fs.accessSync(f, fs.constants.X_OK); if (fs.statSync(f).isFile()) return f } catch {}
  }
  return ''
}

const hijos = new Map(), arrancando = new Map() // por puerto: cada perfil puede tener el suyo
const arrancar = p => { if (!arrancando.has(p)) arrancando.set(p, iniciar(p).finally(() => arrancando.delete(p))); return arrancando.get(p) }
const iniciar = async p => { // bw serve, si bw está instalado; true si responde
  const bw = process.env.ARGONAUTA_BW || enPath('bw'); if (!bw) return false
  let hijo = hijos.get(p)
  if (!hijo || hijo.exitCode !== null) {
    // Instalado con bun o npm es un script de Node (#!/usr/bin/env node): corre con el Electron de argonauta como Node, así no hace
    // falta un node en el PATH (con fnm o nvm, solo existe en la terminal)
    const real = fs.realpathSync(bw), js = /\.[cm]?js$/.test(real) || (() => { try { return /^#!.*\bnode\b/.test(fs.readFileSync(real, 'utf8').slice(0, 100)) } catch { return false } })()
    const args = ['serve', '--hostname', '127.0.0.1', '--port', String(p)]
    hijo = js ? spawn(process.execPath, [real, ...args], { stdio: 'ignore', windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
      : spawn(bw, args, { stdio: 'ignore', windowsHide: true, shell: /\.cmd$/i.test(bw) })
    hijo.on('error', () => {}); hijos.set(p, hijo)
  }
  for (let i = 0; i < 60; i++) { // tarda unos segundos en arrancar
    await wait(250)
    if (hijo.exitCode !== null) return false
    try { await pedir(p, 'GET', '/status'); return true } catch {}
  }
  return false
}
process.on('exit', () => { for (const h of hijos.values()) try { h.kill() } catch {} })

const hacerBitwarden = cfg => ({
  id: 'bitwarden', nombre: 'Bitwarden',
  on: () => cfg().on === true,
  puerto: () => { const n = Number(cfg().puerto); return Number.isInteger(n) && n > 0 && n < 65536 ? n : 8087 },
  instalado: () => !!(process.env.ARGONAUTA_BW || enPath('bw')),
  async estado() { // 'unlocked', 'locked', 'unauthenticated' o 'falta' (ni bw serve ni bw)
    const p = this.puerto(), de = r => r?.data?.template?.status || 'falta'
    try { return de(await pedir(p, 'GET', '/status')) } catch (e) {
      if (e.code !== 'ECONNREFUSED') throw e
      return await arrancar(p) ? de(await pedir(p, 'GET', '/status')) : 'falta'
    }
  },
  async buscar(u) {
    const e = await this.estado()
    if (e === 'locked') return { aviso: { texto: t('Bloqueado: desbloquear…'), accion: 'desbloquear' } }
    if (e === 'unauthenticated') return { aviso: { texto: t('Inicia sesión una vez en la terminal: bw login') } }
    if (e !== 'unlocked') return { aviso: { texto: t('No encuentro bw (la CLI de Bitwarden) ni bw serve en el puerto {p}', { p: this.puerto() }) } }
    const r = await pedir(this.puerto(), 'GET', '/list/object/items?url=' + encodeURIComponent(u))
    if (!r.success) throw new Error(r.message || t('Bitwarden no respondió'))
    // id, el secreto del código (totp) y las passkeys, solo para main: a la página van el nombre y el usuario
    const items = (r.data?.data || []).filter(i => i.type === 1 && i.login && (i.login.username || i.login.password || i.login.totp || i.login.fido2Credentials?.length))
      .map(i => ({ id: i.id, n: String(i.name || ''), u: String(i.login.username || ''), p: String(i.login.password || ''), totp: String(i.login.totp || ''), pk: i.login.fido2Credentials || [] }))
    return { items }
  },
  // La bóveda (bitwarden.html): todo por bw serve, que guarda en el servidor de Bitwarden
  async api(metodo, ruta, cuerpo) {
    const r = await pedir(this.puerto(), metodo, ruta, cuerpo)
    if (!r.success) throw new Error(r.message || t('Bitwarden no respondió'))
    return r.data
  },
  async lista(q) { return (await this.api('GET', '/list/object/items' + (q ? '?search=' + encodeURIComponent(q) : ''))).data || [] },
  async carpetas() { return (await this.api('GET', '/list/object/folders')).data || [] },
  item(id) { return this.api('GET', '/object/item/' + encodeURIComponent(id)) },
  crear(o) { return this.api('POST', '/object/item', o) },
  editar(id, o) { return this.api('PUT', '/object/item/' + encodeURIComponent(id), o) },
  borrar(id) { return this.api('DELETE', '/object/item/' + encodeURIComponent(id)) },
  async generar(o = {}) { // la contraseña con las reglas de Bitwarden
    const q = new URLSearchParams({ length: String(o.largo || 20) }); for (const k of ['uppercase', 'lowercase', 'number', 'special']) if (o[k] !== false) q.set(k, '')
    if (o.frase) { q.set('passphrase', ''); q.set('words', String(o.palabras || 4)) }
    return (await this.api('GET', '/generate?' + q)).data
  },
  sincronizar() { return this.api('POST', '/sync') },
  async desbloquear(clave) { // { ok } o { error }
    const r = await pedir(this.puerto(), 'POST', '/unlock', { password: clave })
    if (!r.success) return { error: r.message || t('Contraseña incorrecta') }
    pedir(this.puerto(), 'POST', '/sync').catch(() => {}) // lo último de la bóveda, sin esperar
    return { ok: true }
  },
  async bloquear() { await pedir(this.puerto(), 'POST', '/lock') },
})

module.exports = porPerfil((dir, perfil) => {
  const aj = ajustes.perfil(perfil), cfg = k => aj.prefs.gestores?.[k] || {}
  const poner = (k, o) => aj.save({ gestores: { ...aj.prefs.gestores, [k]: { ...cfg(k), ...o } } })
  const GESTORES = [hacerBitwarden(() => cfg('bitwarden'))]
  const gestor = id => GESTORES.find(g => g.id === id)
  const activos = () => GESTORES.filter(g => g.on())
  // Lo de cada gestor activo para esa URL: [{ id, g: nombre, items: [{ n, u, p }], aviso: { texto, accion } }]
  const buscar = u => Promise.all(activos().map(async g => {
    try { return { id: g.id, g: g.nombre, items: [], ...await g.buscar(u) } }
    catch (e) { return { id: g.id, g: g.nombre, items: [], aviso: { texto: e.message } } }
  }))
  // Para Ajustes › Contraseñas
  const lista = async () => Promise.all(GESTORES.map(async g => {
    const o = { id: g.id, nombre: g.nombre, on: g.on(), puerto: g.puerto(), instalado: g.instalado() }
    if (o.on) try { o.estado = await g.estado() } catch (e) { o.estado = 'error'; o.error = e.message }
    return o
  }))
  const op = async ({ op: k, id, on, puerto, clave }) => { // devuelve el mensaje
    const g = gestor(id); if (!g) return ''
    if (k === 'on') { poner(id, { on: !!on }); return t(on ? '{g}: activado. Sus claves salen en el desplegable de los login' : '{g}: desactivado', { g: g.nombre }) }
    if (k === 'puerto') { const n = Number(puerto); if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(t('Puerto no válido')); poner(id, { puerto: n === 8087 ? undefined : n }); return t('Puerto guardado') }
    if (k === 'desbloquear') { const r = await g.desbloquear(String(clave || '')); if (r.error) throw new Error(r.error); return t('{g}: desbloqueado', { g: g.nombre }) }
    if (k === 'bloquear') { await g.bloquear(); return t('{g}: bloqueado', { g: g.nombre }) }
    return ''
  }

  return { gestor, activos, buscar, lista, op }
})
