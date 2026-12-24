// Gestores de contraseñas: el de argonauta (gestor-propio.js, el de siempre), Bitwarden, KeePassXC (keepassxc.js) o ninguno; uno a la vez en cada perfil, como
// elegir el navegador predeterminado. Todos hablan como Bitwarden (sus métodos y el formato de sus cuentas). Sus claves en el desplegable
// de los login (selector.js), en su propio grupo, debajo de las de prueba (usuarios.json, que siguen aparte). Las de Bitwarden no se
// guardan en argonauta; las de argonauta viajan con el sync (cifradas). Se le piden al gestor al enfocar un login, y la página solo
// recibe el nombre y el usuario (la clave se escribe al elegir, como las de prueba). Una extensión no sirve: Electron no tiene
// webNavigation ni native messaging (probado con la de Bitwarden). Cuál se usa (abajo, usar) es de la máquina y de cada perfil
// (porPerfil): elegirlo en uno no lo cambia en los demás. bw es uno solo: los perfiles que lo tengan encendido en el
// mismo puerto comparten la cuenta y si está desbloqueado.
// Bitwarden: su CLI (bw) con `bw serve`, una API en 127.0.0.1 que rechaza las peticiones con Origin (una página no llega). Si no está
// corriendo y bw está instalado, argonauta lo arranca y lo cierra al salir. Iniciar sesión es una vez, en la terminal (bw login);
// desbloquear, con la contraseña maestra en la tarjeta de argonauta (dialogo.js), que va solo a bw.
const http = require('http'), { spawn } = require('child_process'), fs = require('fs')
const { t } = require('./idioma'), propio = require('./gestor-propio'), keepassxc = require('./keepassxc'), ajustes = require('./ajustes'), { wait, porPerfil } = require('./comun'), { ejecutable, entorno } = require('./ejecutables')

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
const elBw = () => process.env.ARGONAUTA_BW || ejecutable('bw', { cmd: true }) // ARGONAUTA_BW: el de las pruebas

const hijos = new Map(), arrancando = new Map() // por puerto: cada perfil puede tener el suyo
const arrancar = p => { if (!arrancando.has(p)) arrancando.set(p, iniciar(p).finally(() => arrancando.delete(p))); return arrancando.get(p) }
const iniciar = async p => { // bw serve, si bw está instalado: true si responde, 'unauthenticated' si se cerró porque falta bw login, o false
  const bw = elBw(); if (!bw) return false
  let hijo = hijos.get(p)
  if (!hijo || hijo.exitCode !== null) {
    // Instalado con bun o npm es un script de Node (#!/usr/bin/env node): corre con el Electron de argonauta como Node, así no hace
    // falta un node en el PATH (con fnm o nvm, solo existe en la terminal)
    const real = fs.realpathSync(bw), js = /\.[cm]?js$/.test(real) || (() => { try { return /^#!.*\bnode\b/.test(fs.readFileSync(real, 'utf8').slice(0, 100)) } catch { return false } })()
    const args = ['serve', '--hostname', '127.0.0.1', '--port', String(p)], stdio = ['ignore', 'ignore', 'pipe']
    hijo = js ? spawn(process.execPath, [real, ...args], { stdio, windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
      : spawn(bw, args, { env: entorno(), stdio, windowsHide: true, shell: /\.cmd$/i.test(bw) })
    hijo.on('error', () => {}); hijos.set(p, hijo)
    const h = hijo; h.stderr.on('data', d => { if (/not logged in/i.test(d)) h.sinSesion = true }); h.fin = new Promise(r => h.once('close', r))
  }
  for (let i = 0; i < 60; i++) { // tarda unos segundos en arrancar
    await wait(250)
    if (hijo.exitCode !== null) { await hijo.fin; return hijo.sinSesion ? 'unauthenticated' : false }
    try { await pedir(p, 'GET', '/status'); return true } catch {}
  }
  return false
}
process.on('exit', () => { for (const h of hijos.values()) try { h.kill() } catch {} })

const hacerBitwarden = cfg => ({
  id: 'bitwarden', nombre: 'Bitwarden', sincroniza: true, aaguid: Buffer.from('d548826e79b4db40a3d811116f7e8349', 'hex'), // el AAGUID de Bitwarden (passkeys.js)
  on: () => cfg().on === true,
  puerto: () => { const n = Number(cfg().puerto); return Number.isInteger(n) && n > 0 && n < 65536 ? n : 8087 },
  instalado: () => !!elBw(),
  async estado() { // 'unlocked', 'locked', 'unauthenticated' o 'falta' (ni bw serve ni bw)
    const p = this.puerto(), de = r => r?.data?.template?.status || 'falta'
    try { return de(await pedir(p, 'GET', '/status')) } catch (e) {
      if (e.code !== 'ECONNREFUSED') throw e
      const a = await arrancar(p); return a === true ? de(await pedir(p, 'GET', '/status')) : a || 'falta'
    }
  },
  async buscar(u) {
    const e = await this.estado()
    if (e === 'locked') return { aviso: { texto: t('Bloqueado: desbloquear…'), accion: 'desbloquear' } }
    if (e === 'unauthenticated') return { aviso: { texto: t('Inicia sesión una vez en la terminal: bw login') } }
    if (e !== 'unlocked') return { aviso: { texto: t('No encuentro bw (la CLI de Bitwarden) ni bw serve en el puerto {p}', { p: this.puerto() }) } }
    const r = await pedir(this.puerto(), 'GET', '/list/object/items?url=' + encodeURIComponent(u))
    if (!r.success) throw new Error(r.message || t('Bitwarden no respondió'))
    const def = propio.COINCIDENCIAS[cfg().coincidencia] // bw serve elige por su cuenta (por el dominio base): lo de este perfil afina
    return { items: propio.resumir((r.data?.data || []).filter(i => !def || (i.login?.uris || []).some(x => propio.coincide(x, u, def)))) }
  },
  // La bóveda (bitwarden.html): todo por bw serve, que guarda en el servidor de Bitwarden
  async api(metodo, ruta, cuerpo) {
    const r = await pedir(this.puerto(), metodo, ruta, cuerpo)
    if (!r.success) throw new Error(r.message || t('Bitwarden no respondió'))
    return r.data
  },
  async lista(q) { return (await this.api('GET', '/list/object/items' + (q ? '?search=' + encodeURIComponent(q) : ''))).data || [] },
  async carpetas() { return (await this.api('GET', '/list/object/folders')).data || [] },
  crearCarpeta(n) { return this.api('POST', '/object/folder', { name: String(n || '').trim() }) },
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

// Abrir el gestor desde una ventana (el desplegable, las passkeys, «¿Guardar?»): la bóveda propia sin crear se crea sola con el llavero
// del sistema, o con una contraseña maestra (dos veces) si no hay llavero; bloqueada, se desbloquea con la tarjeta de argonauta (dialogo.js).
// true si quedó abierto; false si el usuario no quiso o no se pudo
const abrir = async (g, dlg, note, texto) => {
  for (let vuelta = 0; vuelta < 6; vuelta++) { // KeePassXC: conectar y después desbloquear; no más que eso
    let e; try { e = await g.estado() } catch (x) { note(`${g.nombre}: ${x.message}`, 'err'); return false }
    if (e === 'unlocked') return true
    let r
    if (e === 'nueva' && g.llavero()) { try { await g.crearBoveda(); continue } catch (x) { note(`${g.nombre}: ${x.message}`, 'err'); return false } }
    if (e === 'nueva') {
      const c = await dlg.clave({ titulo: t('Tus contraseñas en argonauta'), texto: t('Este equipo no tiene un llavero del sistema que las proteja: elige una contraseña maestra ({n} caracteres o más). Si la olvidas, no hay forma de recuperarlas.', { n: g.minimo }), boton: t('Siguiente') })
      if (!c) return false
      const c2 = await dlg.clave({ titulo: t('Tus contraseñas en argonauta'), texto: t('Escribe la contraseña maestra otra vez'), boton: t('Listo') })
      if (!c2) return false
      if (c !== c2) { note(t('Las dos contraseñas no coinciden'), 'err'); continue }
      try { r = await g.crearBoveda(c) } catch (x) { r = { error: x.message } }
    } else if (e === 'locked' && !g.externo) {
      const c = await dlg.clave({ titulo: t('Desbloquear {g}', { g: g.nombre }), texto: texto || (g.propio ? t('Tu contraseña maestra descifra la bóveda en este equipo; argonauta no la guarda.') : t('Tu contraseña maestra va solo a {g}, en este equipo; argonauta no la guarda.', { g: g.nombre })), boton: t('Desbloquear') })
      if (!c) return false
      try { r = await g.desbloquear(c) } catch (x) { r = { error: x.message } }
    } else if (e === 'locked' && g.externo) { // KeePassXC: se desbloquea en su ventana
      note(t('Desbloquea {g} en su ventana', { g: g.nombre }), { id: 'gestor' })
      try { r = await g.desbloquear() } catch (x) { r = { error: x.message } }
      if (r?.error) { note(`${g.nombre}: ${r.error}`, 'err'); return false }
    } else if (e === 'sinAsociar') { // KeePassXC: aceptar la conexión en su ventana, una vez
      note(t('Acepta la conexión con argonauta en la ventana de {g}', { g: g.nombre }), { id: 'gestor' })
      try { await g.asociar() } catch (x) { note(`${g.nombre}: ${x.message}`, 'err'); return false }
    } else { if (e === 'falta' && g.externo) note(t('Abre KeePassXC con la integración con navegadores encendida'), 'err'); if (e === 'llavero') note(`${g.nombre}: ${t('El llavero del sistema no abre la bóveda')}`, 'err'); return false }
    if (r?.error) note(`${g.nombre}: ${r.error}`, 'err')
  }
  return false
}

// Pasar las cuentas de un gestor al otro (los dos abiertos): sin repetir las que ya están (misma dirección, usuario y clave)
const huella = i => JSON.stringify([i.login?.uris?.[0]?.uri || '', i.login?.username || '', i.login?.password || '', i.type === 2 ? i.name : ''])
const traspasar = async (de, a) => {
  for (const g of [de, a]) if (await g.estado() !== 'unlocked') throw new Error(t('Desbloquea {g} primero', { g: g.nombre }))
  const items = (await de.lista('')).filter(i => i.type === 1 || i.type === 2), folders = (await de.carpetas()).filter(c => c.id)
  if (a.propio) return a.importar({ items, folders })
  const ya = new Set((await a.lista('')).map(huella)), carpetas = new Map((await a.carpetas()).filter(c => c.id).map(c => [c.name, c.id]))
  let nuevas = 0, repetidas = 0
  for (const i of items) {
    if (ya.has(huella(i))) { repetidas++; continue }
    const c = folders.find(f => f.id === i.folderId)
    if (c && !carpetas.has(c.name)) carpetas.set(c.name, (await a.crearCarpeta(c.name)).id)
    const { id, creationDate, revisionDate, ...resto } = i
    await a.crear({ ...resto, folderId: c ? carpetas.get(c.name) : null }); ya.add(huella(i)); nuevas++
  }
  return { nuevas, repetidas }
}

// ajustes.json del perfil → gestores: { usar: 'argonauta' | 'bitwarden' | 'keepassxc' | 'ninguno', argonauta: { bloqueo }, bitwarden: { puerto },
// coincidencia: 'host' | 'inicio' | 'exacta' (sin ella, el dominio base) }.
// Sin usar, argonauta (o Bitwarden, si estaba encendido de antes: gestores.bitwarden.on)
const USOS = ['argonauta', 'bitwarden', 'keepassxc', 'ninguno']
const fabrica = porPerfil((dir, perfil) => {
  const aj = ajustes.perfil(perfil), crudo = k => aj.prefs.gestores?.[k] || {}
  const usar = () => { const u = aj.prefs.gestores?.usar; return USOS.includes(u) ? u : crudo('bitwarden').on === true ? 'bitwarden' : 'argonauta' }
  const coincidencia = () => { const c = aj.prefs.gestores?.coincidencia; return c in propio.COINCIDENCIAS ? c : 'dominio' }
  const cfg = k => ({ ...crudo(k), on: usar() === k, coincidencia: coincidencia() })
  const poner = (k, o) => aj.save({ gestores: { ...aj.prefs.gestores, [k]: { ...crudo(k), ...o } } })
  const ponerUso = u => { const { on: _a, ...a } = crudo('argonauta'), { on: _b, ...b } = crudo('bitwarden'); aj.save({ gestores: { ...aj.prefs.gestores, argonauta: a, bitwarden: b, usar: u } }) }
  const GESTORES = [propio(dir, () => cfg('argonauta')), hacerBitwarden(() => cfg('bitwarden')), keepassxc(dir, () => cfg('keepassxc'), propio.generar)]
  const gestor = id => GESTORES.find(g => g.id === id)
  const activos = () => GESTORES.filter(g => g.on())
  const principal = () => activos()[0] || null // el de la bóveda, las passkeys y «¿Guardar?»: uno a la vez
  // Lo de cada gestor activo para esa URL: [{ id, g: nombre, items: [{ n, u, p }], aviso: { texto, accion } }]
  const buscar = u => Promise.all(activos().map(async g => {
    try { return { id: g.id, g: g.nombre, propio: !!g.propio, items: [], ...await g.buscar(u) } }
    catch (e) { return { id: g.id, g: g.nombre, propio: !!g.propio, items: [], aviso: { texto: e.message } } }
  }))
  // Para Ajustes › Contraseñas
  const lista = async () => ({ usar: usar(), coincidencia: coincidencia(), l: await Promise.all(GESTORES.map(async g => {
    const o = { id: g.id, nombre: g.nombre, on: g.on(), puerto: g.puerto(), instalado: g.instalado(), propio: !!g.propio, externo: !!g.externo }
    if (g.propio) Object.assign(o, { bloqueo: g.bloqueo(), llavero: g.llavero(), minimo: g.minimo })
    if (o.on || g.propio) try { o.estado = await g.estado(); if (g.propio) Object.assign(o, { cuantas: g.cuantas(), protegida: g.protegida() }) } catch (e) { o.estado = 'error'; o.error = e.message }
    return o
  })) })
  const op = async ({ op: k, id, on, puerto, clave, nueva, nueva2, minutos, valor }) => { // devuelve el mensaje
    if (k === 'coincidencia') { // qué cuentas se sugieren en un sitio: las de su dominio, su host, …
      if (!(valor in propio.COINCIDENCIAS)) return ''
      const { coincidencia: _c, ...resto } = aj.prefs.gestores || {}; aj.save({ gestores: valor === 'dominio' ? resto : { ...resto, coincidencia: valor } }); return t('Guardado') }
    if (k === 'usar') { // Ajustes › Contraseñas ya lo confirmó (con lo que pasa con las que tiene)
      if (!USOS.includes(id)) return ''
      if (usar() === 'argonauta' && id !== 'argonauta') await gestor('argonauta').bloquear().catch(() => {}) // con contraseña maestra, no queda abierta en memoria sin usarse
      ponerUso(id); return id === 'ninguno' ? t('Sin gestor de contraseñas en este perfil') : t('Tus contraseñas, en {g}', { g: gestor(id).nombre }) }
    const g = gestor(id); if (!g) return ''
    if (k === 'on') { ponerUso(on ? id : usar() === id ? 'ninguno' : usar()); return on ? t('Tus contraseñas, en {g}', { g: g.nombre }) : t('{g}: desactivado', { g: g.nombre }) }
    if (k === 'puerto') { const n = Number(puerto); if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(t('Puerto no válido')); poner(id, { puerto: n === 8087 ? undefined : n }); return t('Puerto guardado') }
    if (k === 'desbloquear') { const r = await g.desbloquear(String(clave || '')); if (r.error) throw new Error(r.error); return t('{g}: desbloqueado', { g: g.nombre }) }
    if (k === 'bloquear') { await g.bloquear(); return t('{g}: bloqueado', { g: g.nombre }) }
    if (g.externo) { // KeePassXC: conectar (lo acepta en su ventana), desbloquear en su ventana, desconectar
      if (k === 'asociar') return t('Conectado con KeePassXC como «{n}»', { n: await g.asociar() })
      if (k === 'abrir') { const r = await g.desbloquear(); if (r.error) throw new Error(r.error); return t('{g}: desbloqueado', { g: g.nombre }) }
      if (k === 'olvidar') { g.olvidar(); return t('argonauta ya no está conectado con KeePassXC (quita la conexión también en KeePassXC › Ajustes de la base › Integración con navegadores)') }
      return ''
    }
    // Pasar las cuentas: «traer» las de Bitwarden a argonauta, o «llevar» las de argonauta a Bitwarden
    if (k === 'traer' || k === 'llevar') {
      const P = gestor('argonauta'), B = gestor('bitwarden'), [de, a] = k === 'traer' ? [B, P] : [P, B]
      if (a.propio && await a.estado() === 'nueva' && a.llavero()) await a.crearBoveda()
      const r = await traspasar(de, a)
      return t('{n} cuentas pasaron de {de} a {a} · ya estaban: {r}', { n: r.nuevas, r: r.repetidas, de: de.nombre, a: a.nombre })
    }
    if (!g.propio) return ''
    // Los de la bóveda propia
    const iguales = () => { if (String(nueva || '') !== String(nueva2 || '')) throw new Error(t('Las dos contraseñas no coinciden')) }
    if (k === 'crear') { iguales(); await g.crearBoveda(nueva ? String(nueva) : undefined); return nueva ? t('Bóveda creada, con contraseña maestra. Si la olvidas, no hay forma de recuperarla') : t('Bóveda creada') }
    if (k === 'maestra') { iguales(); await g.ponerMaestra(String(clave || ''), String(nueva || '')); return t('Contraseña maestra guardada: se pide al abrir argonauta y tras un rato sin usarla') }
    if (k === 'sinMaestra') { await g.quitarMaestra(String(clave || '')); return t('Sin contraseña maestra: la protege el llavero del sistema') }
    if (k === 'bloqueo') { const n = Number(minutos); if (!Number.isInteger(n) || n < 0 || n > 1440) throw new Error(t('Minutos no válidos')); poner(id, { bloqueo: n === 15 ? undefined : n }); return t('Guardado') }
    return ''
  }

  return { gestor, activos, principal, buscar, lista, op, usar }
})
module.exports = Object.assign(fabrica, { abrir })
