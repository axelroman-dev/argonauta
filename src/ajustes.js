// Ajustes: ~/.config/argonauta/ajustes.json, sin interfaz. La URL junto al título (Ctrl+Shift+L o --url=), la última
// ventana (al cerrar), las extensiones desactivadas (desde el gestor), los avisos apagados y el idioma (Ajustes › General;
// lo lee idioma.js, sin Electron, y no viaja con el sync).
const fs = require('fs'), path = require('path')
const { DIR, wins, datos, cambio } = require('./comun')
const COMPARTIDOS = ['url', 'avisos', 'nombres', 'noGuardar', 'extensiones', 'apariencia'] // los que viajan con el sync

const PREFS = path.join(DIR, 'ajustes.json'), MODES = ['siempre', 'cambio', 'nunca']
// Los avisos (toasts) que se pueden apagar: los que llegan solos. Los que responden a algo que hizo el usuario
// («Captura guardada», «No se pudo…») no: sin ellos no sabría si funcionó. [clave, nombre, detalle]
const NOVEDADES = '0.5.1' // la versión de la tarjeta de novedades de la bienvenida (subirla al cambiarla)
const ver = s => /^\d+\.\d+\.\d+$/.test(s) ? s.split('.').map(Number) : null
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
const AVISOS = [
  ['peticiones', 'Peticiones que fallan', 'fetch y XHR con 4xx, 5xx o sin respuesta, en localhost y perfiles con nombre'],
  ['cors', 'Bloqueos de CORS', 'Qué origen rechazó la petición y por qué, con el botón para desactivarlo'],
  ['redir', 'Redirecciones de la página', 'Redirigida: /dashboard → /login (302)'],
  ['recargas', 'Recargas que no hiciste tú', 'location.reload() de la página (el HMR) y argo --reload'],
  ['sincache', 'Recarga sin caché', 'Ctrl+Shift+R, Shift+clic o el menú del botón de recargar'],
  ['hmr', 'Servidor de desarrollo', 'Cuando se corta (y cuando vuelve) la conexión del HMR: Vite, webpack, Next'],
  ['version', 'Versión nueva de argonauta', 'Una vez al día mira el último release en GitHub (solo la versión instalada); apagado, no pregunta'],
  ['tam', 'Tamaño de la página', 'Al cambiar el tamaño de la ventana, unos segundos'],
  ['sync', 'Cambios de otras máquinas', 'Lo que trae el sync con git: «Marcadores y mocks de otra máquina»'],
]
const read = (old = {}) => { try { return JSON.parse(fs.readFileSync(PREFS, 'utf8')) } catch { return old } } // si no se puede leer, lo que había

const A = module.exports = {
  MODES, AVISOS,
  prefs: read(), // se lee con ajustes.prefs: save() lo reemplaza
  // La primera vez que se abre (se muestra la bienvenida): sin ajustes.json, o con uno que solo trajo el sync (sin la
  // bienvenida ni la última ventana, que se guarda al cerrar cualquiera y no se sincroniza)
  firstRun: !fs.existsSync(PREFS) || !['bienvenida', 'ventana'].some(k => k in read()),
  // ¿Mostrar las novedades? Si ya vio la bienvenida en una versión anterior a la de las novedades (NOVEDADES); una que no
  // es una versión (las pruebas) no cuenta, y quien llegó antes de que existiera la bienvenida tampoco (lo nuevo es todo)
  novedades(v = A.prefs.bienvenida) { const a = ver(v); return !!a && cmp(a, ver(NOVEDADES)) < 0 },
  // Lo que se anota al cerrar la bienvenida: la versión, o la de las novedades si es mayor (antes de sacarla), para que
  // no vuelvan a salir
  vista(v) { return ver(v) && cmp(ver(v), ver(NOVEDADES)) >= 0 ? v : NOVEDADES },
  urlMode: 'siempre',
  save(patch) { // relee antes de escribir: otro proceso pudo cambiarlo
    A.prefs = { ...read(A.prefs), ...patch }
    try { fs.mkdirSync(path.dirname(PREFS), { recursive: true }); fs.writeFileSync(PREFS, JSON.stringify(A.prefs, null, 2) + '\n') } catch {}
    if (Object.keys(patch).some(k => COMPARTIDOS.includes(k))) cambio(PREFS)
  },
  reload() { A.prefs = read(A.prefs); A.urlMode = MODES.includes(once) ? once : MODES.includes(A.prefs.url) ? A.prefs.url : 'siempre' }, // lo cambió el sync
  aviso: k => A.prefs.avisos?.[k] !== false, // ¿se muestra ese tipo de aviso? (avisos: { cors: false } en ajustes.json)
  setAviso(k, on) { if (AVISOS.some(x => x[0] === k)) A.save({ avisos: { ...A.prefs.avisos, [k]: !!on } }) },
  // Lo que es de cada perfil (nombres de los puertos, «Nunca en este sitio»): el principal, en ajustes.json; un perfil con
  // nombre, en el ajustes.json de su carpeta de datos (solo esas claves). { prefs, save(patch) }
  perfil(p) {
    if (!p || p === 'principal') return A
    const f = path.join(datos(p), 'ajustes.json'), get = () => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return {} } }
    return { get prefs() { return get() }, save(patch) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ ...get(), ...patch }, null, 2) + '\n') } catch {} cambio(f) } }
  },
  setUrlMode(m) { A.urlMode = m; A.save({ url: m }); for (const w of wins) w.paint(true) },
}

const once = /^--url=(\w+)$/.exec(process.argv.find(a => a.startsWith('--url=')) || '')?.[1] // --url= vale solo para esta vez
A.urlMode = MODES.includes(once) ? once : MODES.includes(A.prefs.url) ? A.prefs.url : 'siempre'
