// Comandos que no abren ventanas: corren igual con bun/node o dentro de Electron (p. ej. en el AppImage).
const fs = require('fs'), path = require('path'), os = require('os')
const { t } = require('./idioma')
const { CFG, STORE, storeId, crx } = require('./crx')
const { WIN, sockPath } = require('./rutas')

const RAIZ = path.join(__dirname, '..')

// argo --instalar react vue | argo --quitar react | argo --instalar (lista)
async function extensiones(op, names) {
  const dir = path.join(CFG(), 'extensiones')
  let bad = 0
  if (!names.length) {
    const l = (() => { try { return fs.readdirSync(dir) } catch { return [] } })().map(d => {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(dir, d, 'manifest.json'), 'utf8'))
        return `  ${d.padEnd(12)}${m.name} ${m.version}`
      } catch { return '' }
    }).filter(Boolean)
    console.log((l.length ? t('instaladas ({d}):', { d: dir }) + '\n' + l.join('\n') : t('no hay extensiones instaladas')) +
      '\n\n' + t('conocidas: {l}; o el id de la Chrome Web Store (32 letras)', { l: Object.keys(STORE).join(', ') }))
  }
  for (const n of names) {
    const id = storeId(n), dest = path.join(dir, n)
    try {
      if (op === 'quitar') {
        if (!fs.existsSync(dest)) throw new Error(t('no está instalada'))
        fs.rmSync(dest, { recursive: true, force: true })
        console.log(`${n}: ${t('quitada')}`)
        continue
      }
      if (!id) throw new Error(t('no la conozco: usa {l} o el id de la Chrome Web Store', { l: Object.keys(STORE).join(', ') }))
      fs.mkdirSync(dir, { recursive: true })
      const m = await crx(id, dest)
      console.log(`${n}: ${m.name} ${m.version}`)
    } catch (e) { bad++; console.error(`${n}: ${e.message}`) }
  }
  if (names.length && bad < names.length) console.log(t('Reinicia argonauta para que se apliquen los cambios.'))
  process.exit(bad ? 1 : 0)
}

// .desktop e ícono en ~/.local/share, para el menú y la barra de tareas: argo --escritorio [quitar], y Ajustes › General
const desktop = () => {
  const data = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')
  const desk = path.join(data, 'applications', 'argonauta.desktop'), icons = path.join(data, 'icons', 'hicolor')
  return { desk, icons, png: path.join(icons, '512x512', 'apps', 'argonauta.png'), svg: path.join(icons, 'scalable', 'apps', 'argonauta.svg') }
}
const desktopInstalled = () => WIN ? null : fs.existsSync(desktop().desk) // null: no aplica (Windows)
const installDesktop = packaged => { // packaged: dentro del AppImage o de Electron empaquetado; devuelve el mensaje
  if (WIN) return t('en Windows el acceso directo lo crea el instalador')
  const { desk, icons, png, svg } = desktop(), q = s => `"${s}"`
  const exec = process.env.APPIMAGE ? q(process.env.APPIMAGE) : packaged ? q(process.execPath) : `${q(process.execPath)} ${q(path.join(RAIZ, 'main.js'))}`
  for (const f of [desk, png, svg]) fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.copyFileSync(path.join(RAIZ, 'build', 'icon.png'), png)
  fs.copyFileSync(path.join(RAIZ, 'build', 'icon.svg'), svg)
  fs.writeFileSync(desk, '[Desktop Entry]\nType=Application\nName=argonauta\nGenericName=Navegador web\nComment=Navegador minimalista para desarrollo\n' +
    `Exec=${exec} %u\nIcon=argonauta\nTerminal=false\nCategories=Development;\nKeywords=browser;web;localhost;navegador;\nStartupWMClass=argonauta\n`)
  for (const [c, ...a] of [['update-desktop-database', path.dirname(desk)], ['gtk-update-icon-cache', '-q', '-t', icons]])
    try { require('child_process').execFileSync(c, a, { stdio: 'ignore' }) } catch {} // si no están, no pasa nada
  return t('instalados {d} y el ícono: argonauta aparece en el menú de aplicaciones', { d: desk.replace(os.homedir(), '~') })
}
const removeDesktop = () => {
  const { desk, png, svg } = desktop()
  for (const f of [desk, png, svg]) fs.rmSync(f, { force: true })
  return t('quitados el .desktop y el ícono')
}
function escritorio(quitar, packaged) {
  if (WIN) { console.log('argo: ' + t('en Windows el acceso directo lo crea el instalador')); process.exit(0) }
  console.log('argo: ' + (quitar ? removeDesktop() : installDesktop(packaged)))
  process.exit(0)
}

// argo --reload [url]: se lo pide al argonauta dueño del perfil de localhost, por su socket
function recargar(u = '') {
  const r = [], c = require('net').connect(sockPath(path.join(CFG(), 'localhost')), () => c.write(`arg:reload ${u}\n`))
  c.on('data', b => r.push(b))
    .on('error', () => { console.error('argo: ' + t('no hay un argonauta abierto con el perfil de localhost')); process.exit(1) })
    .on('close', err => {
      if (err) return
      const n = parseInt(Buffer.concat(r)) || 0
      console.log('argo: ' + (n === 1 ? t('1 ventana recargada') : n ? t('{n} ventanas recargadas', { n }) : t('ninguna ventana recargada')))
      process.exit(n ? 0 : 1)
    })
}

// argo --sync <remoto> [--repo=nombre] [--perfiles=a,b]: conecta un repo git (vacío o de argonauta) y sincroniza sus
// perfiles (sin --perfiles: los que ya tiene el repo, o el principal si está vacío). argo --sync: sincroniza ahora;
// --mia / --remota: elige en los conflictos; --agregar=perfil / --sacar=perfil [--borrar-del-repo]; --sync-estado;
// --sync-desconectar. Con --cuenta=correo, <remoto> es un argonauta-server: --invitacion=código crea la cuenta y --recuperar
// pone otra contraseña con el código de recuperación. --desde=nombre: la conexión nueva reemplaza a esa y se lleva sus perfiles
async function sync(cli, has) {
  const opt = k => /^--[\w-]+=(.*)$/.exec(process.argv.find(a => a.startsWith(`--${k}=`)) || '')?.[1]
  const S = require('./sync'), s = S(), repo = opt('repo')
  const pide = q => new Promise(ok => { // sin mostrar lo que se escribe
    const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = s => { if (s.includes(q)) rl.output.write(q) }
    rl.question(q, a => { rl.close(); process.stdout.write('\n'); ok(a) })
  })
  const secreto = async (env, q, otra) => { // de una variable de entorno, o preguntado (con otra, dos veces)
    if (process.env[env]) return process.env[env]
    if (!process.stdin.isTTY) throw new Error(t('hace falta una terminal (o {v})', { v: env }))
    const a = await pide(q); if (otra && a !== await pide(t('Otra vez: '))) throw new Error(otra)
    return a
  }
  // La frase (--frase): de ARGONAUTA_FRASE o preguntada sin mostrarla; nueva: dos veces
  const frase = async nueva => {
    if (process.env.ARGONAUTA_FRASE) return process.env.ARGONAUTA_FRASE
    if (!process.stdin.isTTY) throw new Error(t('para --frase hace falta una terminal (o ARGONAUTA_FRASE)'))
    const a = await pide(nueva ? t('Frase nueva para cifrar credenciales y encabezados (8 o más caracteres): ') : t('Frase del repo: '))
    if (nueva && a !== await pide(t('Otra vez: '))) throw new Error(t('las dos frases no coinciden'))
    return a
  }
  const corto = v => v === undefined ? t('(no está)') : JSON.stringify(v).slice(0, 100)
  const muestra = (n, r) => {
    if (r.error) return console.error(`${n}: ${r.error}`)
    const l = [...r.traidos.map(f => `↓ ${f}`), ...r.subidos.map(f => `↑ ${f}`)]
    console.log(`${n}: ${l.length ? l.join(' · ') : t('al día')}`)
    for (const c of r.conflictos) console.log(`  ${t('conflicto')} · ${c.perfil} · ${S.describir(c.archivo, c.clave)}\n    ${t('tuya:  ')} ${corto(c.mia)}\n    ${t('remota:')} ${corto(c.remota)}`)
    if (r.conflictos.length) console.log('  ' + t('elige con argo --sync --mia (quedan las tuyas) o argo --sync --remota'))
    for (const p of r.sacados || []) console.log(`  ${p}: ${t('otra máquina lo sacó del repo; aquí ya no se sincroniza (sus datos siguen)')}`)
    if (r.cifrado === 'falta') console.log('  ' + t('el repo tiene credenciales y encabezados cifrados: argo --sync --frase para traerlos'))
  }
  const uno = () => { // el repo de --repo=, o el único que hay
    const l = s.repos()
    if (repo) return repo
    if (l.length === 1) return l[0]
    throw new Error(l.length ? t('hay varios repos ({l}): elige uno con --repo=nombre', { l: l.join(', ') }) : t('no hay ningún repo conectado: argo --sync <remoto>'))
  }
  try {
    if (has('--sync-estado')) {
      const l = s.repos(); if (!l.length) console.log(t('sin sync: conecta un repo git con argo --sync <remoto>'))
      for (const n of l) {
        const st = s.estado(n), p = Object.entries(st.pendientes || {})
        const pf = Object.entries(st.perfiles || {}).map(([p, c]) => p === c ? p : `${p} (${t('carpeta {c}', { c })})`)
        console.log(`${n}: ${st.correo ? `${st.correo} · ` : ''}${st.remoto}\n  ${t('perfiles: {l}', { l: pf.join(', ') || t('ninguno') })}\n  ${t('última vez: {f}', { f: st.ultimo ? new Date(st.ultimo).toLocaleString() : t('nunca') })}` +
          `\n  ${st.tipo === 'servidor' ? t('todo va cifrado con tu contraseña') : t('credenciales y encabezados: {c}', { c: { si: t('cifrados en el repo'), falta: t('cifrados, falta la frase (argo --sync --frase)') }[st.cifrado] || t('no viajan (argo --sync --frase para cifrarlos)') })}` +
          (st.error ? `\n  error: ${st.error}` : '') + (p.length ? '\n  ' + t(p.length === 1 ? '1 conflicto sin resolver (argo --sync lo muestra)' : '{n} conflictos sin resolver (argo --sync los muestra)', { n: p.length }) : ''))
      }
    } else if (has('--sync-desconectar')) { const n = uno(); await s.desconectar(n); console.log(`${n}: ${t('desconectado (los datos de esta máquina siguen igual)')}`) }
    else if (has('--frase') && !cli[0]) {
      const n = uno(), st = s.estado(n), nueva = st.cifrado !== 'falta' && st.cifrado !== 'si'
      const r = await s.ponerFrase(n, await frase(nueva)); console.log(r.nueva ? t('frase creada: las credenciales y los encabezados se suben cifrados') : t('frase correcta'))
      muestra(n, await s.sincronizar(n))
    }
    else if (opt('agregar')) { const n = uno(); muestra(n, await s.agregar(n, opt('agregar'))) }
    else if (opt('sacar')) {
      const n = uno(), r = await s.sacar(n, opt('sacar'), has('--borrar-del-repo'))
      console.log(`${n}: ` + t('{p} ya no se sincroniza (sus datos aquí siguen igual)', { p: opt('sacar') }) + (r ? '; ' + t('su carpeta se borró del repo') : ''))
    }
    else if (cli[0] && opt('cuenta')) {
      const n = repo || 'servidor', pf = opt('perfiles')?.split(',').map(p => p.trim()).filter(Boolean), invitacion = opt('invitacion')
      const recuperacion = has('--recuperar') ? await secreto('ARGONAUTA_RECUPERACION', t('Código de recuperación: ')) : undefined, nueva = invitacion || recuperacion
      const contrasena = await secreto('ARGONAUTA_CONTRASENA', nueva ? t('Contraseña nueva (10 o más caracteres): ') : t('Contraseña: '), nueva && t('las dos contraseñas no coinciden'))
      const r = await s.conectarServidor({ url: cli[0], correo: opt('cuenta'), contrasena, invitacion, recuperacion }, n, pf?.length ? pf : null, opt('desde') || null)
      if (r.codigo) console.log(`\n  ${t('Código de recuperación:')} ${r.codigo}\n  ${t('Guárdalo: si olvidas la contraseña, es la única forma de recuperar tus datos. No se vuelve a mostrar.')}\n`)
      muestra(n, r)
      console.log(t('perfiles: {l}', { l: Object.keys(s.estado(n).perfiles).join(', ') || t('ninguno (argo --sync --agregar=perfil)') }))
      if (r.error) process.exit(1)
    }
    else if (cli[0]) {
      const n = repo || 'personal', pf = opt('perfiles')?.split(',').map(p => p.trim()).filter(Boolean)
      const f = has('--frase') ? await frase(true) : '' // dos veces: si el repo está vacío, la crea
      console.log(t('conectando {r}…', { r: cli[0] })); muestra(n, await s.conectar(cli[0], n, pf?.length ? pf : null, f, opt('desde') || null))
      console.log(t('perfiles: {l}', { l: Object.keys(s.estado(n).perfiles).join(', ') }))
      console.log(t('conectado como «{n}»: argonauta sincroniza al abrir y al cerrar; argo --sync, cuando quieras', { n }))
    }
    else if (has('--mia') || has('--remota')) { const n = uno(); muestra(n, await s.resolver(n, has('--mia') ? 'mia' : 'remota')) }
    else {
      const l = repo ? [repo] : s.repos(); if (!l.length) throw new Error(t('no hay ningún repo conectado: argo --sync <remoto>'))
      let bad = 0; for (const n of l) await s.sincronizar(n).then(r => muestra(n, r), e => { bad++; muestra(n, { error: e.message }) })
      process.exit(bad ? 1 : 0)
    }
    process.exit(0)
  } catch (e) { console.error(`argo: ${e.message}`); process.exit(1) }
}

// ¿Hay un escritorio donde abrir Electron (y su llavero)? En Linux, con DISPLAY o WAYLAND_DISPLAY; por SSH, no
const escritorioHay = () => process.platform !== 'linux' || !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)
// La sync desde bun/node, otra vez en Electron (para el llavero), en esta misma terminal. Si Electron no llega a arrancar (sin
// escritorio de verdad, librerías que faltan), aquí mismo y sin llavero: Electron avisa que arrancó (listo()) en un archivo
const sinElectron = () => sync(process.argv.slice(2).filter(a => !a.startsWith('-')), f => process.argv.includes(f))
function enElectron() {
  const marca = path.join(require('os').tmpdir(), `argonauta-sync-${process.pid}`); fs.rmSync(marca, { force: true })
  let p; try { p = require('child_process').spawn(require('electron'), [RAIZ, ...process.argv.slice(2)], { stdio: ['inherit', 'inherit', 'pipe'], env: { ...process.env, ARGONAUTA_SYNC_LISTO: marca } }) } catch { return sinElectron() }
  let err = '' // lo de Chromium al arrancar no se muestra; después de arrancar, los errores sí
  p.stderr.on('data', d => { if (fs.existsSync(marca)) process.stderr.write(d); else err += d })
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
  p.on('error', () => {})
  p.on('close', c => {
    const arranco = fs.existsSync(marca); fs.rmSync(marca, { force: true })
    if (!arranco) return sinElectron()
    process.exit(c ?? 1)
  })
}
const listo = () => { const m = process.env.ARGONAUTA_SYNC_LISTO; if (m) try { fs.writeFileSync(m, '1') } catch {} }

// Lanzado como `argonauta`/`argo` desde bun/node: delega en electron
function lanzar() {
  const fg = process.argv.includes('--fg'), args = [RAIZ, ...process.argv.slice(2)]
  const p = require('child_process').spawn(require('electron'), args, fg ? { stdio: 'inherit' } : { stdio: 'ignore', detached: true, windowsHide: true })
  if (fg) {
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
    p.on('exit', c => process.exit(c ?? 0))
  } else p.unref() // separado de la terminal: el prompt vuelve al instante y cerrarla no cierra el navegador
}

module.exports = { extensiones, escritorio, recargar, sync, lanzar, escritorioHay, enElectron, listo, desktopInstalled, installDesktop, removeDesktop }
