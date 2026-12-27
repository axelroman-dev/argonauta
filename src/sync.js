// Sync entre máquinas con git (argo --sync <remoto>): la configuración que se puede compartir de cada perfil, en un repo
// del usuario. git solo guarda: argonauta fusiona a tres vías (la base: el último commit sincronizado; la nuestra: los JSON
// de la carpeta del perfil; la remota: origin/main) elemento por elemento, y sube encima de origin/main, sin git merge.
// Así no hay marcas de conflicto dentro de un JSON. Un repo puede tener varios perfiles, una carpeta cada uno:
//   repo/argonauta-sync.json, repo/principal/mocks.json, repo/trabajo/marcadores.json…
// En la máquina: un clon por repo en ~/.config/argonauta/repos/<nombre>/ y su estado en repos/<nombre>.json (600).
// En lugar de un repo puede ser un argonauta-server (servidor.js): la fusión es la misma y solo cambia el transporte (porGit y
// porServidor, abajo). Ahí va todo cifrado, y en lugar del clon están la cuenta (<nombre>.cuenta) y la base (<nombre>.base), 600.
// Conflictos (los dos lados cambiaron distinto un mismo elemento): cada máquina se queda con lo suyo, ese elemento no se
// sube, y queda pendiente hasta que el usuario elige (resolver). Sin Electron: corre también con bun/node (la CLI).
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), { execFile } = require('child_process')
const { t } = require('./idioma')
const { CFG, vivo } = require('./rutas')
const servidor = require('./servidor'), { cifrar, descifrar } = servidor, llavero = require('./llavero')

const RAMA = 'main', MARCA = 'argonauta-sync.json', PRINCIPAL = 'principal'
const PERFIL = /^[\w-][\w.-]*$/ // los nombres de perfil (y de sus carpetas en el repo); sin punto al principio: «..» sería la carpeta de arriba

// JSON con las claves de los objetos ordenadas: para comparar valores sin que importe el orden de sus claves
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : x)
// ¿Iguales? Con orden: también en el orden de los elementos (marcadores y mocks: la primera regla que coincide gana)
const same = (a, b, orden) => orden ? canon(Object.entries(a)) === canon(Object.entries(b)) : canon(a) === canon(b)
const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}
const T = '\t' // separa las partes de una clave (host, ruta, carpeta…)

// Cada archivo se parte en elementos { clave: valor } para fusionarlos uno por uno, y se rearma en el orden de las claves.
// join(elementos, previo): previo es el archivo local (en ajustes.json se conservan las claves que no se sincronizan).
const porHost = (f, clave, orden) => ({ // { "host:puerto": [ … ] }: mocks (por método y ruta) y bloqueos (por patrón)
  f, vacio: {}, orden,
  split: all => {
    const out = {}
    for (const [h, l] of Object.entries(obj(all))) for (const x of Array.isArray(l) ? l : []) {
      const k = clave(x); if (k === null) continue
      let id = h + T + k; for (let n = 2; id in out; n++) id = `${h}${T}${k}#${n}` // repetidos: se distinguen por su orden
      out[id] = x
    }
    return out
  },
  join: items => {
    const out = {}
    for (const [id, x] of Object.entries(items)) { const h = id.slice(0, id.indexOf(T)); (out[h] ||= []).push(x) }
    return out
  },
})
const mocks = porHost('mocks.json', r => r && typeof r === 'object' && typeof r.ruta === 'string' ? `${String(r.metodo || '*').toUpperCase()} ${r.ruta}` : null, true)
const bloqueos = porHost('bloqueos.json', p => typeof p === 'string' && p ? p : null)
const params = porHost('params.json', p => p && typeof p === 'object' && typeof p.k === 'string' ? `${p.k}=${p.v ?? ''}` : null, true) // por clave=valor

// ajustes.json: solo lo que es del usuario y no de la máquina (la ventana, el lado de las DevTools, la bienvenida, la
// última actualización y el idioma se quedan en cada una)
const ajustes = {
  f: 'ajustes.json', vacio: {},
  split: p => {
    p = obj(p); const out = {}
    if (typeof p.url === 'string') out.url = p.url
    for (const [k, v] of Object.entries(obj(p.avisos))) if (typeof v === 'boolean') out['avisos' + T + k] = v
    for (const [h, n] of Object.entries(obj(p.nombres))) if (typeof n === 'string' && n) out['nombres' + T + h] = n
    for (const [k, c] of Object.entries(obj(p.atajos))) if (typeof c === 'string') out['atajos' + T + k] = c // '' = sin atajo
    for (const h of Array.isArray(p.noGuardar) ? p.noGuardar : []) if (typeof h === 'string') out['noGuardar' + T + h] = true
    for (const d of Array.isArray(p.extensiones?.desactivadas) ? p.extensiones.desactivadas : []) if (typeof d === 'string') out['desactivada' + T + d] = true
    for (const k of ['color', 'icono']) if (typeof p.apariencia?.[k] === 'string') out['apariencia' + T + k] = p.apariencia[k] // de un perfil con nombre
    return out
  },
  join: (items, prev = {}) => {
    const p = { ...obj(prev) }, ext = { ...obj(p.extensiones) }
    for (const k of ['url', 'avisos', 'nombres', 'noGuardar', 'apariencia', 'atajos']) delete p[k]
    delete ext.desactivadas
    const avisos = {}, nombres = {}, noGuardar = [], desactivadas = [], apariencia = {}, atajos = {}
    for (const [id, v] of Object.entries(items)) {
      const [g, k] = [id.slice(0, id.indexOf(T)), id.slice(id.indexOf(T) + 1)]
      if (id === 'url') p.url = v
      else if (g === 'avisos') avisos[k] = v
      else if (g === 'nombres') nombres[k] = v
      else if (g === 'noGuardar') noGuardar.push(k)
      else if (g === 'desactivada') desactivadas.push(k)
      else if (g === 'apariencia') apariencia[k] = v
      else if (g === 'atajos') atajos[k] = v
    }
    if (Object.keys(apariencia).length) p.apariencia = apariencia
    if (Object.keys(atajos).length) p.atajos = atajos
    if (Object.keys(avisos).length) p.avisos = avisos
    if (Object.keys(nombres).length) p.nombres = nombres
    if (noGuardar.length) p.noGuardar = noGuardar
    if (desactivadas.length) ext.desactivadas = desactivadas
    if (Object.keys(ext).length) p.extensiones = ext; else delete p.extensiones
    return p
  },
}

// marcadores.json, un árbol: cada carpeta (por su camino) y cada marcador (por su URL, que no se repite) son un elemento.
// Así un marcador movido de carpeta o renombrado en una máquina y otro agregado en la otra se juntan.
const marcadores = {
  f: 'marcadores.json', vacio: [], orden: true,
  split: l => {
    const out = {}
    const walk = (l, p, d) => { if (!Array.isArray(l) || d > 10) return; for (const x of l) {
      if (Array.isArray(x?.marcadores)) { const q = [...p, String(x.carpeta ?? '').trim() || 'Carpeta']; out['c' + T + JSON.stringify(q)] = true; walk(x.marcadores, q, d + 1) }
      else if (typeof x?.url === 'string' && x.url.trim()) out['m' + T + x.url.trim()] = { n: String(x.nombre ?? '').trim(), f: p }
    } }
    walk(l, [], 0); return out
  },
  join: items => {
    const root = [], dirs = new Map([['[]', root]])
    const dir = p => { // la lista de la carpeta del camino p (la crea, y a sus madres, si hace falta)
      const k = JSON.stringify(p); if (dirs.has(k)) return dirs.get(k)
      const l = []; dir(p.slice(0, -1)).push({ carpeta: p[p.length - 1], marcadores: l }); dirs.set(k, l); return l
    }
    for (const [id, v] of Object.entries(items)) {
      const k = id.slice(2)
      if (id[0] === 'c') dir(JSON.parse(k)); else dir(Array.isArray(v?.f) ? v.f : []).push({ nombre: v?.n ?? '', url: k })
    }
    return root
  },
}

// Secretos, cifrados en el repo (usuarios.json.enc, encabezados.json.enc) y con permisos 600 aquí: solo viajan si el
// repo tiene frase (y esta máquina la conoce)
const usuarios = { ...porHost('usuarios.json', u => u && typeof u === 'object' ? String(u.usuario ?? u.nombre ?? '') : null, true), cifrado: true, modo: 0o600 }
const encabezados = {
  f: 'encabezados.json', vacio: {}, cifrado: true, modo: 0o600,
  split: all => { const out = {}; for (const [h, o] of Object.entries(obj(all))) for (const [k, v] of Object.entries(obj(o))) if (typeof v === 'string') out[h + T + k] = v; return out },
  join: items => { const out = {}; for (const [id, v] of Object.entries(items)) { const i = id.indexOf(T); (out[id.slice(0, i)] ||= {})[id.slice(i + 1)] = v } return out },
}

// Las contraseñas de argonauta (gestor-propio.js): la clave de la bóveda y el cifrado de cada cuenta y carpeta, como un secreto más (en un
// repo, solo con frase). No se leen del archivo: las da el gestor (ganchos.boveda, que pone el navegador), y solo con la bóveda abierta;
// si no (bloqueada, o la CLI, sin llavero del sistema), esta vez no se sincronizan y quedan para la próxima. Se fusionan los cifrados,
// sin descifrarlos. Si los dos lados tienen bóvedas con distinta clave, la de aquí se vuelve a cifrar con la otra (unir) y se juntan.
const boveda = {
  f: 'boveda.json', vacio: {}, cifrado: true, modo: 0o600, externo: true,
  split: all => {
    const o = obj(all), out = {}; if (typeof o.clave === 'string') out.clave = o.clave
    for (const [g, m] of [['c', 'cuentas'], ['f', 'carpetas']]) for (const [id, v] of Object.entries(obj(o[m]))) out[g + T + id] = v
    return out
  },
  join: items => {
    const out = { cuentas: {}, carpetas: {} }
    for (const [k, v] of Object.entries(items)) { if (k === 'clave') { out.clave = v; continue } const [g, id] = k.split(T); (g === 'c' ? out.cuentas : out.carpetas)[id] = v }
    return out
  },
}
// Lo que pone el navegador: boveda(perfil) → { paraSync, deSync, unir } del gestor de ese perfil
const ganchos = { boveda: null }

const ARCHIVOS = [marcadores, mocks, bloqueos, params, ajustes, usuarios, encabezados, boveda]

// Cifrado: AES-256-GCM con una clave sacada de la frase del repo (scrypt, con el salt de argonauta-sync.json). check: un
// texto conocido cifrado con esa clave, para saber si una frase es la correcta.
const derivar = (frase, salt) => crypto.scryptSync(String(frase).normalize('NFC'), Buffer.from(salt, 'base64'), 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 << 20 })
const CHECK = 'argonauta'
const valida = (key, marca) => { try { return descifrar(key, marca.check) === CHECK } catch { return false } }

// Un elemento, para mostrarlo: «Mocks · localhost:5173 · GET /api/u», «Marcadores · https://…»
const QUE = { 'marcadores.json': t('Marcadores'), 'mocks.json': 'Mocks', 'bloqueos.json': t('Bloqueos'), 'params.json': t('Parámetros'), 'ajustes.json': t('Ajustes'), 'usuarios.json': t('Usuarios de prueba'), 'encabezados.json': t('Encabezados'), 'boveda.json': t('Contraseñas') }
const AJ = { avisos: t('aviso'), nombres: t('nombre de'), noGuardar: t('no guardar en'), desactivada: t('extensión desactivada'), apariencia: t('apariencia:'), atajos: t('atajo de') }
const describir = (archivo, clave) => {
  const [g, ...r] = clave.split(T)
  const d = archivo === 'boveda.json' ? (g === 'c' ? t('una cuenta') : g === 'f' ? t('una carpeta') : t('la clave de la bóveda'))
    : archivo === 'marcadores.json' ? (g === 'c' ? t('carpeta {c}', { c: JSON.parse(r[0]).join(' › ') }) : r[0])
    : archivo === 'ajustes.json' ? (clave === 'url' ? t('URL junto al título') : `${AJ[g] || g} ${r.join(' ')}`) : [g, ...r].join(' · ')
  return `${QUE[archivo] || archivo} · ${d}`
}

// Fusión a tres vías de dos mapas de elementos. pend: { clave: { b, hayB, elegida } } de los conflictos pendientes (su
// base es la de cuando aparecieron; elegida: 'mia' | 'remota' si el usuario ya decidió). Devuelve local (lo que queda en
// esta máquina) y remote (lo que se sube: en un conflicto, lo remoto sigue igual) y los conflictos.
const merge3 = (B, O, R, pend = {}) => {
  const L = {}, U = {}, conflictos = []
  const keys = l => Object.keys(l).join('\n')
  // El orden: el de la remota si aquí no se reordenó nada (y allá sí), si no, el nuestro; después, lo que falte
  const first = keys(O) === keys(B) ? R : O
  for (const k of new Set([...Object.keys(first), ...Object.keys(O), ...Object.keys(R)])) {
    const p = pend[k], b = p ? (p.hayB ? p.b : undefined) : B[k], o = O[k], r = R[k]
    const [cb, co, cr] = [b, o, r].map(x => x === undefined ? undefined : canon(x))
    let l, u
    if (p?.elegida === 'mia') l = u = o
    else if (p?.elegida === 'remota') l = u = r
    else if (co === cr || cb === cr) l = u = o
    else if (cb === co) l = u = r
    else { l = o; u = r; conflictos.push({ clave: k, b, hayB: b !== undefined, mia: o, remota: r }) }
    if (l !== undefined) L[k] = l
    if (u !== undefined) U[k] = u
  }
  return { local: L, remote: U, conflictos }
}

// GIT_ALLOW_PROTOCOL: el remoto lo pega el usuario (quizá de otro); ext:: y los demás ejecutarían comandos
const ENV = () => ({ ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', GIT_ALLOW_PROTOCOL: 'https:http:ssh:git:file', // nunca se queda esperando una clave
  GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes -o ConnectTimeout=15' })
const git = (cwd, args, ms = 30000) => new Promise((ok, no) => execFile('git', args, { cwd, timeout: ms, windowsHide: true, maxBuffer: 64 << 20, env: ENV() },
  (e, out, err) => e ? no(Object.assign(new Error(e.code === 'ENOENT' ? t('no se encontró git: instálalo para sincronizar')
    : e.killed ? `git ${args[0]}: tiempo agotado` : (String(err).trim().split('\n').filter(l => /^(fatal|error|remote: error):/i.test(l)).join(' ') || String(err).trim() || e.message).slice(0, 400)), { git: e.code })) : ok(String(out))))
const rev = (cwd, r) => git(cwd, ['rev-parse', '--verify', '-q', r]).then(s => s.trim(), () => null)

// Borra una carpeta (un clon): en Windows git deja de solo lectura sus objetos y rmSync falla con EPERM, así que antes se
// vuelven escribibles; y se reintenta por si git todavía tiene algo abierto
const borrarDir = d => {
  if (process.platform === 'win32') {
    const w = f => { let st; try { st = fs.lstatSync(f) } catch { return } try { fs.chmodSync(f, 0o666 | (st.isDirectory() ? 0o111 : 0)) } catch {} if (st.isDirectory()) for (const x of fs.readdirSync(f)) w(path.join(f, x)) }
    w(d)
  }
  fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}


// Las funciones de sync para una carpeta de configuración (la de siempre, u otra en las pruebas)
module.exports = (cfg = CFG()) => {
  const REPOS = path.join(cfg, 'repos')
  const clon = n => path.join(REPOS, n), estadoF = n => path.join(REPOS, n + '.json')
  // La carpeta de los JSON de un perfil: el principal, la de siempre; los demás, dentro del suyo
  const perfilDir = p => p === PRINCIPAL ? cfg : path.join(cfg, 'perfiles', p, 'config')

  const write = (f, data, mode) => { // atómica, con los permisos que tenía (o los de mode)
    try { mode ??= fs.statSync(f).mode & 0o777 } catch { mode ??= 0o644 }
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f + '.tmp', JSON.stringify(data, null, 2) + '\n', { mode }); fs.chmodSync(f + '.tmp', mode); fs.renameSync(f + '.tmp', f)
  }
  const leer = n => { try { return JSON.parse(fs.readFileSync(estadoF(n), 'utf8')) } catch { return null } }
  // Las claves de esta máquina (la de cada repo, sacada de su frase, y la cuenta del servidor), 600 y además envueltas por el llavero del
  // sistema (llavero.js), si hay: quien lea el disco no abre con ellas lo que el sync guarda aquí (el clon, la base) ni la bóveda que
  // viaja. Sin llavero (Linux sin uno de verdad, o la CLI fuera de Electron) van como antes, en base64; al haberlo, se envuelven solas.
  // Envuelta y sin llavero ahora: la del repo cuenta como que falta (argo --sync --frase la vuelve a poner); la del servidor, error claro.
  const envolver = async b => { const ll = llavero(); return ll ? { llavero: await ll.cifrar(b) } : null }
  const desenvolver = async (x, f) => {
    const ll = llavero(); if (!ll) throw new Error(t('la clave está en el llavero del sistema, que aquí no se puede abrir'))
    try { return await ll.descifrar(x) } catch { throw new Error(t('el llavero del sistema no abre {f}', { f: path.basename(f) })) }
  }
  const claveF = n => path.join(REPOS, n + '.clave') // la clave del repo (sacada de su frase), 600: no la frase
  const ponerClave = async (n, k) => { const e = await envolver(k); fs.mkdirSync(REPOS, { recursive: true }); fs.writeFileSync(claveF(n) + '.tmp', e ? JSON.stringify(e) : k.toString('base64'), { mode: 0o600 }); fs.chmodSync(claveF(n) + '.tmp', 0o600); fs.renameSync(claveF(n) + '.tmp', claveF(n)) }
  const clave = async n => {
    let s; try { s = fs.readFileSync(claveF(n), 'utf8').trim() } catch { return null }
    let k; try { k = s.startsWith('{') ? await desenvolver(JSON.parse(s).llavero, claveF(n)) : Buffer.from(s, 'base64') } catch { return null }
    if (k.length !== 32) return null
    if (!s.startsWith('{') && llavero()) await ponerClave(n, k) // de antes, o de la CLI: ahora que hay llavero, envuelta
    return k
  }
  const guardar = (n, st) => write(estadoF(n), st, 0o600)
  const repos = () => { try { return fs.readdirSync(REPOS).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(n => leer(n)) } catch { return [] } }
  const local = (A, f) => { // el archivo local, o vacío si no existe; si no es JSON válido no se sincroniza (no se pisa)
    let s; try { s = fs.readFileSync(f, 'utf8') } catch (e) { if (e.code === 'ENOENT') return A.vacio; throw e }
    try { return JSON.parse(s) } catch (e) { throw new Error(`${f}: ${e.message}`) }
  }
  const show = async (tr, rev, f, key) => { // un archivo de esa versión (null si no está); con key, cifrado
    const v = rev ? await tr.leer(rev, f) : null
    if (!key || v === null) return v
    try { return descifrar(key, v) } catch { throw new Error(t('{f} en el repo: no se pudo descifrar (¿cambió la frase?)', { f })) }
  }

  // Los transportes: guardan los archivos y dicen si otra máquina se adelantó. Una versión (rev) es un commit, o la del servidor.
  //   traer() → rev de lo remoto o null si no hay nada · base() → rev de lo último que sincronizó esta máquina, o null
  //   leer(rev, ruta) → JSON o null · carpetas(rev) → las de los perfiles
  //   subir(rev, { archivos, borrar, marca, que }) → la rev nueva; si otra máquina subió antes, falla con e.adelantado
  //   hecho(rev) → la base pasa a ser esa (después de guardar el estado) · todo: cifra todo, no solo los secretos
  const porGit = n => {
    const dir = clon(n)
    return {
      traer: async () => { await git(dir, ['fetch', '-q', 'origin'], 60000); return rev(dir, `refs/remotes/origin/${RAMA}`) },
      base: async st => st.base ? rev(dir, `${st.base}^{commit}`) : null,
      leer: async (sha, f) => {
        let s; try { s = await git(dir, ['show', `${sha}:${f}`]) } catch { return null }
        try { return JSON.parse(s) } catch (e) { throw new Error(t('{f} en el repo: {e}', { f, e: e.message })) }
      },
      carpetas: async sha => !sha ? [] : (await git(dir, ['ls-tree', '-d', '--name-only', sha])).split('\n').filter(c => PERFIL.test(c)),
      subir: async (theirs, { archivos, borrar, marca, que }) => {
        if (theirs) await git(dir, ['checkout', '-q', '-f', '-B', RAMA, `origin/${RAMA}`])
        else { // remoto vacío: el primer commit
          await git(dir, ['symbolic-ref', 'HEAD', `refs/heads/${RAMA}`])
          await git(dir, ['update-ref', '-d', `refs/heads/${RAMA}`]).catch(() => {})
          await git(dir, ['rm', '-rfq', '--cached', '--ignore-unmatch', '.'])
        }
        await git(dir, ['clean', '-fdq'])
        if (marca) write(path.join(dir, MARCA), marca)
        else if (!fs.existsSync(path.join(dir, MARCA))) write(path.join(dir, MARCA), { version: 1 })
        for (const [en, data] of Object.entries(archivos)) write(path.join(dir, en), data)
        for (const c of borrar) fs.rmSync(path.join(dir, c), { recursive: true, force: true })
        await git(dir, ['add', '-A'])
        if (await git(dir, ['diff', '--cached', '--quiet']).then(() => true, () => false)) return theirs
        const quien = await git(dir, ['config', 'user.email']).then(() => [], () => ['-c', 'user.name=argonauta', '-c', `user.email=argonauta@${os.hostname()}`])
        await git(dir, [...quien, 'commit', '-q', '-m', `argonauta (${os.hostname()}): ${que}`])
        try { await git(dir, ['push', '-q', 'origin', `HEAD:refs/heads/${RAMA}`], 60000) } catch (e) {
          // ¿Otra máquina subió antes? (git no siempre dice por qué rechazó): si el remoto avanzó, se vuelve a fusionar
          await git(dir, ['fetch', '-q', 'origin'], 60000).catch(() => {})
          e.adelantado = await rev(dir, `refs/remotes/origin/${RAMA}`) !== theirs; throw e
        }
        return rev(dir, 'HEAD')
      },
      hecho() {},
    }
  }
  // La cuenta: { url, llavero: { token, clave } envueltos } (o, sin llavero, { url, token, clave }). La base: lo último sincronizado,
  // cifrado con la clave de la cuenta (antes iba en claro: todos los archivos, también los secretos y la clave de la bóveda)
  const cuentaF = n => path.join(REPOS, n + '.cuenta'), baseF = n => path.join(REPOS, n + '.base')
  const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
  const ponerCuenta = async (n, c) => { const sec = { token: c.token, clave: c.clave.toString('base64') }, e = await envolver(Buffer.from(JSON.stringify(sec))); write(cuentaF(n), e ? { url: c.url, ...e } : { url: c.url, ...sec }, 0o600) }
  const cuenta = async n => {
    const c = json(cuentaF(n)); if (!c) return null
    let sec = c
    if (c.llavero) try { sec = JSON.parse((await desenvolver(c.llavero, cuentaF(n))).toString('utf8')) } catch (e) { throw new Error(e.message + ': ' + t('abre argonauta en el escritorio para sincronizar «{n}», o vuelve a entrar con argo --sync <url> --cuenta=correo', { n })) }
    const r = { url: c.url, token: sec.token, clave: Buffer.from(sec.clave, 'base64') }
    if (!c.llavero && llavero()) await ponerCuenta(n, r) // de antes: ahora, envuelta
    return r
  }
  const leerBase = (n, c) => {
    const b = json(baseF(n)); if (!b) return null
    if (!b.cifrado) { write(baseF(n), cifrar(c.clave, b), 0o600); return b } // de antes, en claro: se cifra
    try { return descifrar(c.clave, b) } catch { return null } // de otra cuenta: sin base (se fusiona desde cero)
  }
  const porServidor = async n => {
    const c = await cuenta(n); if (!c) throw new Error(t('falta la cuenta de «{n}»: desconéctalo y vuelve a entrar', { n }))
    const base = leerBase(n, c), vistos = new Map(base ? [[base.rev, base.archivos]] : []) // rev → archivos
    return {
      todo: true,
      traer: async () => { const r = await servidor.traer(c, base?.rev); if (r?.archivos) vistos.set(r.rev, r.archivos); return r?.rev ?? null },
      base: async () => base?.rev ?? null,
      leer: async (r, f) => { const a = vistos.get(r); return a && Object.hasOwn(a, f) ? a[f] : null },
      carpetas: async r => [...new Set(Object.keys(vistos.get(r) || {}).map(f => f.split('/')[0]))].filter(p => PERFIL.test(p) && !/^\.+$/.test(p)),
      subir: async (theirs, { archivos, borrar }) => {
        const a = Object.fromEntries(Object.entries({ ...vistos.get(theirs), ...archivos }).filter(([f]) => !borrar.includes(f.split('/')[0])))
        try { const r = await servidor.subir(c, theirs, a); vistos.set(r, a); return r } catch (e) { e.adelantado = e.codigo === 'adelantado'; throw e }
      },
      hecho: r => { if (r !== base?.rev) write(baseF(n), cifrar(c.clave, { rev: r, archivos: vistos.get(r) }), 0o600) },
    }
  }
  const transporte = n => leer(n)?.tipo === 'servidor' ? porServidor(n) : porGit(n)

  // Un candado por repo: entre procesos (un archivo con el pid) y dentro del mismo proceso (una promesa)
  const cola = new Map()
  const conCandado = (n, f) => {
    const run = async () => {
      const lock = path.join(REPOS, n + '.lock')
      try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }) } catch (e) {
        if (e.code !== 'EEXIST') throw e
        const pid = +fs.readFileSync(lock, 'utf8')
        if (pid !== process.pid && vivo(pid)) throw new Error(t('otro proceso de argonauta está sincronizando {n}', { n }))
        fs.writeFileSync(lock, String(process.pid))
      }
      try { return await f() } finally { fs.rmSync(lock, { force: true }) }
    }
    const p = (cola.get(n) || Promise.resolve()).then(run, run); cola.set(n, p.catch(() => {})); return p
  }

  // Sincroniza un repo: trae, fusiona, escribe lo local que cambió y sube lo que cambió (hasta 3 veces si otra máquina
  // subió entre medio). Devuelve { traidos, subidos, conflictos } (los archivos como «perfil/archivo»).
  const sincronizar = n => conCandado(n, async () => {
    const st = leer(n); if (!st) throw new Error(t('no hay un repo «{n}» conectado', { n }))
    try {
      for (let intento = 1; ; intento++) {
        const tr = await transporte(n), theirs = await tr.traer(), base = await tr.base(st)
        const res = { traidos: [], subidos: [], conflictos: [], sacados: [] }, sube = {}, escribe = [], pendientes = {}
        // La base de la bóveda, aparte (sin la clave): solo avanza cuando se sincronizó. Si avanzara con el resto mientras está bloqueada,
        // lo que llegó entretanto parecería borrado aquí la vez siguiente
        const bovedas = { ...st.bovedas }
        // ¿Viajan los secretos? Si el repo tiene frase y esta máquina tiene su clave (o la acaba de poner: st.marca)
        const marca = (!tr.todo && await show(tr, theirs, MARCA)) || {}, nueva = !marca.salt && st.marca
        let key = await clave(n)
        if (marca.salt && st.marca && marca.salt !== st.marca.salt) { delete st.marca; key = null; fs.rmSync(claveF(n), { force: true }) } // otra máquina puso otra antes
        if (key && marca.salt && !valida(key, marca)) { key = null; fs.rmSync(claveF(n), { force: true }) } // cambió la frase del repo
        if (key && !marca.salt && !nueva) key = null
        res.cifrado = key || tr.todo ? 'si' : marca.salt ? 'falta' : 'no'
        const marcaBase = (!tr.todo && await show(tr, base, MARCA)) || {}
        // La base de los secretos: solo si esta máquina ya los sincronizó con esa frase (si no, lo cifrado de la base no es
        // «lo que tenía»: tomarlo como base subiría como borrado todo lo que aquí no hay)
        const keyBase = key && st.conSecretos && marcaBase.salt === (marca.salt || nueva?.salt) ? key : null
        // Una carpeta que estaba en la base y ya no está en el repo: otra máquina sacó ese perfil del repo. Aquí deja de
        // sincronizarse y sus datos se quedan (si no, se tomaría como que se borró todo lo suyo)
        if (base && theirs) {
          const hay = new Set(await tr.carpetas(theirs)), habia = new Set(await tr.carpetas(base))
          for (const [p, c] of Object.entries(st.perfiles || {})) if (habia.has(c) && !hay.has(c)) {
            delete st.perfiles[p]; res.sacados.push(p)
            st.pendientes = Object.fromEntries(Object.entries(st.pendientes || {}).filter(([k]) => !k.startsWith(p + T)))
          }
        }
        for (const [perfil, carpeta] of Object.entries(st.perfiles || {})) for (const A of ARCHIVOS) {
          const cif = A.cifrado && !tr.todo // en un repo, los secretos van cifrados aparte, si hay frase
          if (cif && !key) continue
          const f = path.join(perfilDir(perfil), A.f), en = `${carpeta}/${A.f}${cif ? '.enc' : ''}`, id = `${perfil}${T}${A.f}`
          const gb = A.externo && ganchos.boveda?.(perfil); if (A.externo && !gb) continue // la CLI: sin el gestor, la bóveda no se toca
          let prev = gb ? await gb.paraSync() : local(A, f); if (prev === null) continue // bloqueada: la próxima vez
          const rv = await show(tr, theirs, en, cif && (marca.salt ? key : null))
          const pend = Object.fromEntries(Object.entries(st.pendientes || {}).filter(([k]) => k.startsWith(id + T)).map(([k, v]) => [k.slice(id.length + 1), v]))
          let O = A.split(prev), R = A.split(rv ?? A.vacio), B = gb ? { ...bovedas[perfil] } : A.split((cif && !keyBase ? null : await show(tr, base, en, cif && keyBase)) ?? A.vacio)
          if (gb && O.clave && R.clave && O.clave !== R.clave) { // dos bóvedas distintas: la de aquí pasa a la clave de la otra
            prev = await gb.unir(R.clave); if (!prev) continue
            O = A.split(prev); B = {}
          }
          const m = merge3(B, O, R, pend)
          if (gb) { const { clave: _, ...b } = m.remote; bovedas[perfil] = b } // lo que queda en el repo: la base de la próxima
          if (!same(m.local, O, A.orden)) { escribe.push([f, A.join(m.local, prev), A.modo, gb]); res.traidos.push(`${perfil}/${A.f}`) }
          if (!same(m.remote, R, A.orden)) { sube[en] = cif ? cifrar(key, A.join(m.remote, {})) : A.join(m.remote, {}); res.subidos.push(`${perfil}/${A.f}`) }
          for (const c of m.conflictos) {
            pendientes[id + T + c.clave] = { b: c.b, hayB: c.hayB, mia: c.mia, remota: c.remota }
            res.conflictos.push({ perfil, archivo: A.f, clave: c.clave, mia: c.mia, remota: c.remota })
          }
        }
        for (const [f, data, modo, gb] of escribe) gb ? await gb.deSync(data) : write(f, data, modo) // lo que llegó de otra máquina (aunque falle la subida: ya es de las dos)
        let head = theirs
        const borrar = (st.borrar || []).filter(c => !Object.values(st.perfiles || {}).includes(c)) // carpetas que se sacaron del repo
        if (Object.keys(sube).length || !theirs || borrar.length || nueva) {
          if (nueva) res.subidos.push('frase')
          for (const c of borrar) res.subidos.push(`${c}/ (borrada)`)
          try { head = await tr.subir(theirs, { archivos: sube, borrar, marca: nueva, que: [...new Set(res.subidos)].join(', ') || 'inicio' }) } catch (e) {
            if (e.adelantado && intento < 3) continue // otra máquina subió antes: se vuelve a fusionar
            throw e
          }
        }
        Object.assign(st, { base: head, ultimo: new Date().toISOString(), error: null, fuera: false, pendientes, cifrado: res.cifrado, conSecretos: !!key, bovedas }); delete st.borrar
        if (head !== theirs || marca.salt) delete st.marca // ya está en el repo
        guardar(n, st); tr.hecho(head) // en este orden: si se corta en medio, se vuelve a fusionar con la base de antes
        return res
      }
    } catch (e) { guardar(n, { ...st, error: e.message, fuera: e.codigo === 'sesion', intento: new Date().toISOString() }); throw e }
  })

  // Conecta un repo (vacío, o uno de argonauta) y lo sincroniza: si está vacío sube lo de aquí; si no, junta los dos lados
  // (lo que difiere queda como conflicto). perfiles: cuáles; sin darlos, los que ya tiene el repo (en otra máquina: los
  // trae, y crea los que falten), o el principal si está vacío. Los que ya se sincronizan con otro repo no se repiten.
  // desde: el nombre de otra conexión (repo o servidor) que esta reemplaza: se lleva sus perfiles, con sus carpetas, y la otra se
  // desconecta solo si todo salió bien (lo que ya tenía guardado allá sigue igual)
  // Una conexión a la vez: otra, solo en lugar de la que hay (desde). Quien ya tenía varias las conserva
  const revisar = (n, perfiles, desde) => {
    if (!desde && repos().length) throw new Error(t('ya se sincroniza con «{n}», y solo puede haber una conexión a la vez: desconéctala primero', { n: repos()[0] }))
    if (!/^[\w-][\w.-]*$/.test(n)) throw new Error(t('el nombre del repo solo puede tener letras, números, ., _ y -'))
    if (leer(n)) throw new Error(t('ya hay un repo «{n}» conectado ({r})', { n, r: leer(n).remoto }))
    for (const p of perfiles || []) { if (!PERFIL.test(p)) throw new Error(t('«{p}» no es un nombre de perfil válido', { p })); const r = repoDe(p); if (r && r !== desde) throw new Error(t('el perfil {p} ya se sincroniza con «{r}»', { p, r })) }
  }
  const mudanza = async desde => { // antes de irse: lo último de las otras máquinas (si responde), y sin conflictos a medias
    if (!desde) return
    if (!leer(desde)) throw new Error(t('no hay un repo «{n}» conectado', { n: desde }))
    await sincronizar(desde).catch(() => {})
    if (Object.keys(leer(desde).pendientes || {}).length) throw new Error(t('resuelve primero los conflictos de «{n}»', { n: desde }))
  }
  const repartir = (hay, theirs, perfiles, desde) => { // { perfil: carpeta } de la conexión nueva; hay: las carpetas que ya tiene
    const l = { ...(desde && leer(desde).perfiles) }, libre = p => [null, desde].includes(repoDe(p))
    for (const c of perfiles || hay) if (l[c] === undefined && !Object.values(l).includes(c) && libre(c)) l[c] = c
    if (!Object.keys(l).length && !theirs && libre(PRINCIPAL)) l[PRINCIPAL] = PRINCIPAL
    return l
  }
  const conectar = async (remoto, n = 'personal', perfiles = null, frase = '', desde = null) => {
    revisar(n, perfiles, desde); await mudanza(desde); let mapa
    fs.mkdirSync(REPOS, { recursive: true }) // antes de git: con una carpeta que no existe, execFile también da ENOENT
    await git(REPOS, ['--version']).catch(e => { throw e.git === 'ENOENT' ? e : new Error(t('no se pudo ejecutar git')) })
    borrarDir(clon(n))
    try {
      if (typeof remoto !== 'string' || !remoto.trim() || remoto.trim().startsWith('-')) throw new Error(t('ese remoto no es una dirección de git'))
      await git(REPOS, ['clone', '-q', '--no-checkout', '--', remoto.trim(), n], 120000) // --: un remoto que empiece con - no es una opción
      const theirs = await rev(clon(n), `refs/remotes/origin/${RAMA}`)
      if (!theirs && (await git(clon(n), ['branch', '-r'])).trim()) throw new Error(t('el repo no tiene la rama {r}: usa uno vacío o uno creado por argonauta', { r: RAMA }))
      if (theirs && !(await git(clon(n), ['ls-tree', '--name-only', theirs])).split('\n').includes(MARCA))
        throw new Error(t('el repo tiene otros archivos: usa uno vacío o uno creado por argonauta'))
      mapa = repartir(await porGit(n).carpetas(theirs), theirs, perfiles, desde)
      if (!Object.keys(mapa).length) {
        throw new Error(theirs ? t('los perfiles de ese repo ya se sincronizan con otro') : t('el perfil principal ya se sincroniza con otro repo: di cuáles con --perfiles='))
      }
    } catch (e) { borrarDir(clon(n)); throw e }
    guardar(n, { remoto, perfiles: mapa, base: null, pendientes: {} })
    if (frase) try { await ponerFrase(n, frase) } catch (e) { await desconectar(n); throw e }
    if (!desde) return sincronizar(n)
    try { const r = await sincronizar(n); await desconectar(desde); return r } catch (e) { if (leer(n)) await desconectar(n); throw e }
  }

  // Conecta un argonauta-server (d: { url, correo, contrasena, invitacion?, recuperacion? }) y lo sincroniza. perfiles, como en un
  // repo; si no queda ninguno (el principal ya va en otro), se conecta sin perfiles, para elegirlos después. Devuelve lo de
  // sincronizar y, si la cuenta es nueva o se recuperó, codigo: hay que mostrarlo aunque lo demás falle (entonces, con error)
  const conectarServidor = async (d, n = 'servidor', perfiles = null, desde = null) => {
    revisar(n, perfiles, desde); await mudanza(desde)
    const c = await servidor.entrar(d), codigo = c.codigo
    try {
      fs.mkdirSync(REPOS, { recursive: true })
      await ponerCuenta(n, c); fs.rmSync(baseF(n), { force: true })
      guardar(n, { tipo: 'servidor', remoto: c.url, correo: c.correo, perfiles: {}, pendientes: {} })
      const tr = await transporte(n), theirs = await tr.traer(); guardar(n, { ...leer(n), perfiles: repartir(await tr.carpetas(theirs), theirs, perfiles, desde) })
      const r = await sincronizar(n); if (desde) await desconectar(desde)
      return { ...r, codigo }
    } catch (e) {
      if (codigo && desde && leer(desde) && leer(n)) guardar(n, { ...leer(n), perfiles: {} }) // la cuenta queda; los perfiles, donde estaban
      if (codigo) return { traidos: [], subidos: [], conflictos: [], sacados: [], codigo, error: e.message }
      if (leer(n)) await desconectar(n)
      throw e
    }
  }

  // La cuenta de un argonauta-server conectado: sus equipos, cerrar uno, la contraseña, y volver a entrar si el servidor cerró la
  // sesión (sin perder la base: lo de aquí se fusiona como siempre)
  const suCuenta = async n => { const c = leer(n)?.tipo === 'servidor' && await cuenta(n); if (!c) throw new Error(t('falta la cuenta de «{n}»: desconéctalo y vuelve a entrar', { n })); return c }
  const equipos = async n => servidor.equipos(await suCuenta(n)), cerrarEquipo = async (n, id) => servidor.cerrarEquipo(await suCuenta(n), id)
  const cambiarContrasena = async (n, actual, nueva) => servidor.cambiarContrasena(await suCuenta(n), leer(n).correo, actual, nueva)
  const reentrar = async (n, contrasena) => {
    const antes = await suCuenta(n), c = await servidor.entrar({ url: antes.url, correo: leer(n).correo, contrasena })
    await conCandado(n, async () => {
      if (!c.clave.equals(antes.clave)) fs.rmSync(baseF(n), { force: true }) // es otra cuenta con el mismo correo
      await ponerCuenta(n, c)
    })
    return sincronizar(n)
  }

  // La frase del repo: si ya tiene una, se comprueba (con su check); si no, se crea (salt y check nuevos, que se suben en
  // la próxima sincronización). Aquí se guarda solo la clave que sale de ella. No sincroniza.
  const ponerFrase = (n, frase) => conCandado(n, async () => {
    const st = leer(n); if (!st) throw new Error(t('no hay un repo «{n}» conectado', { n }))
    if (st.tipo === 'servidor') throw new Error(t('el servidor no usa frase: ahí va todo cifrado'))
    if (String(frase || '').length < 8) throw new Error(t('la frase tiene que tener al menos 8 caracteres'))
    const tr = porGit(n), marca = (await show(tr, await tr.traer(), MARCA)) || {}
    let k
    if (marca.salt) { k = derivar(frase, marca.salt); if (!valida(k, marca)) throw new Error(t('esa no es la frase de este repo')); delete st.marca }
    else { const salt = crypto.randomBytes(16).toString('base64'); k = derivar(frase, salt); st.marca = { version: 1, ...marca, salt, check: cifrar(k, CHECK) } }
    await ponerClave(n, k)
    st.cifrado = marca.salt ? 'si' : st.cifrado; st.conSecretos = false; guardar(n, st)
    return { nueva: !marca.salt }
  })
  const repoDe = p => repos().find(r => leer(r).perfiles?.[p] !== undefined) || null // con qué repo se sincroniza un perfil

  // Agrega un perfil a un repo (con su nombre como carpeta) y sincroniza: si el repo ya tiene esa carpeta, se juntan
  const agregar = async (n, p) => {
    const st = leer(n); if (!st) throw new Error(t('no hay un repo «{n}» conectado', { n }))
    if (!PERFIL.test(p)) throw new Error(t('«{p}» no es un nombre de perfil válido', { p }))
    const r = repoDe(p); if (r) throw new Error(t('el perfil {p} ya se sincroniza con «{r}»', { p, r }))
    st.perfiles = { ...st.perfiles, [p]: p }; st.borrar = (st.borrar || []).filter(c => c !== p); guardar(n, st)
    return sincronizar(n)
  }
  // Deja de sincronizar un perfil (sus datos aquí siguen igual); borrar: también saca su carpeta del repo (para todos)
  const sacar = async (n, p, borrar = false) => {
    const st = leer(n); if (st?.perfiles?.[p] === undefined) throw new Error(t('el perfil {p} no se sincroniza con «{n}»', { p, n }))
    const c = st.perfiles[p]; delete st.perfiles[p]
    st.pendientes = Object.fromEntries(Object.entries(st.pendientes || {}).filter(([k]) => !k.startsWith(p + T)))
    if (borrar) st.borrar = [...new Set([...(st.borrar || []), c])]
    guardar(n, st)
    return borrar ? sincronizar(n) : null
  }
  // Un perfil se renombró aquí: sigue en la misma carpeta del repo (las otras máquinas lo siguen llamando como antes)
  const renombrar = (a, b) => {
    for (const n of repos()) {
      const st = leer(n); if (st.perfiles?.[a] === undefined) continue
      st.perfiles = Object.fromEntries(Object.entries(st.perfiles).map(([k, v]) => [k === a ? b : k, v]))
      st.pendientes = Object.fromEntries(Object.entries(st.pendientes || {}).map(([k, v]) => [k.startsWith(a + T) ? b + k.slice(a.length) : k, v]))
      guardar(n, st)
    }
  }

  // Elige en los conflictos pendientes ('mia' | 'remota'; solo los de ese perfil y archivo, si se dan) y sincroniza
  const resolver = async (n, eleccion, filtro = () => true) => {
    const st = leer(n); if (!st) throw new Error(t('no hay un repo «{n}» conectado', { n }))
    for (const [k, v] of Object.entries(st.pendientes || {})) if (filtro(k)) v.elegida = eleccion
    guardar(n, st); return sincronizar(n)
  }

  const desconectar = async n => { // deja los datos locales como están; de un servidor, además cierra su sesión (si responde)
    if (!leer(n)) throw new Error(t('no hay un repo «{n}» conectado', { n }))
    let c = null; try { c = leer(n).tipo === 'servidor' && await cuenta(n) } catch {} // sin el llavero: se desconecta igual (la sesión vence sola)
    if (!leer(n)) return // otro lo desconectó mientras se abría la cuenta
    for (const f of [estadoF(n), claveF(n), cuentaF(n), baseF(n), path.join(REPOS, n + '.lock')]) fs.rmSync(f, { force: true })
    borrarDir(clon(n))
    return c ? servidor.salir(c).then(() => {}, () => {}) : Promise.resolve()
  }

  // Todos los repos: { nombre: resultado | { error } }
  const todos = async () => Object.fromEntries(await Promise.all(repos().map(n => sincronizar(n).then(r => [n, r], e => [n, { error: e.message }]))))

  return { REPOS, repos, estado: leer, perfilDir, conectar, sincronizar, todos, resolver, desconectar, agregar, sacar, renombrar, repoDe, ponerFrase, conectarServidor, equipos, cerrarEquipo, cambiarContrasena, reentrar }
}
Object.assign(module.exports, { merge3, canon, describir, ARCHIVOS, RAMA, ganchos })
