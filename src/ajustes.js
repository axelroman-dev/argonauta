// Ajustes: ~/.config/argonauta/ajustes.json, sin interfaz. La URL junto al título (Ctrl+Shift+L o --url=), la última
// ventana (al cerrar), las extensiones desactivadas (desde el gestor), los avisos apagados, el chat con IA (ia.js) y el idioma (Ajustes › General;
// lo lee idioma.js, sin Electron, y no viaja con el sync).
const fs = require('fs'), path = require('path')
const { t } = require('./idioma')
const { DIR, wins, datos, cambio } = require('./comun')
const COMPARTIDOS = ['url', 'avisos', 'nombres', 'noGuardar', 'extensiones', 'apariencia', 'atajos'] // los que viajan con el sync

const PREFS = path.join(DIR, 'ajustes.json'), MODES = ['siempre', 'cambio', 'nunca']
// Los avisos (toasts) que se pueden apagar: los que llegan solos. Los que responden a algo que hizo el usuario
// («Captura guardada», «No se pudo…») no: sin ellos no sabría si funcionó. [clave, nombre, detalle]
const NOVEDADES = require('./novedades.json').version // la de las novedades de la bienvenida (subirla al cambiarlas: novedades.js)
const ver = s => /^\d+\.\d+\.\d+$/.test(s) ? s.split('.').map(Number) : null
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
const AVISOS = [
  ['peticiones', t('Peticiones que fallan'), t('fetch y XHR con 4xx, 5xx o sin respuesta, en localhost')],
  ['cors', t('Bloqueos de CORS'), t('Qué origen rechazó la petición y por qué, con el botón para desactivarlo')],
  ['redir', t('Redirecciones de la página'), t('Redirigida: /dashboard → /login (302)')],
  ['recargas', t('Recargas que no hiciste tú'), t('location.reload() de la página (el HMR) y argo --reload')],
  ['sincache', t('Recarga sin caché'), t('Ctrl+Shift+R, Shift+clic o el menú del botón de recargar')],
  ['hmr', t('Servidor de desarrollo'), t('Cuando se corta (y cuando vuelve) la conexión del HMR: Vite, webpack, Next')],
  ['otros', t('Avisar también en otros sitios'), t('Los de arriba, en los perfiles con nombre: para staging o paneles')],
  ['version', t('Versión nueva de argonauta'), t('Al abrir argonauta y cada 6 horas mira el último release en GitHub (solo la versión instalada); apagado, no pregunta')],
  ['tam', t('Tamaño de la página'), t('Al cambiar el tamaño de la ventana, unos segundos')],
  ['sync', t('Cambios de otras máquinas'), t('Lo que trae el sync con git: «Marcadores y mocks de otra máquina»')],
]
// Lo que se pregunta antes de cerrar (salir.js); «…y no volver a preguntar» la apaga. preguntas: { cambios: false }, de la máquina
const PREGUNTAS = [
  ['cambios', t('Cambios sin guardar'), t('Al recargar, salir o cerrar una página que lo pide, como un formulario a medias')],
  ['claude', t('Claude Code trabajando'), t('Al cerrar su ventana')],
  ['descargas', t('Descargas sin terminar'), t('Al cerrar la última ventana')],
  ['reiniciar', t('Reiniciar argonauta'), t('Al cambiar el idioma. Actualizar siempre pide confirmación')],
]
const read = (old = {}) => { try { return JSON.parse(fs.readFileSync(PREFS, 'utf8')) } catch { return old } } // si no se puede leer, lo que había

const A = module.exports = {
  MODES, AVISOS, PREGUNTAS,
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
  // Otro argonauta (cada perfil abierto con --perfil es un proceso) guardó un ajuste: se relee y las ventanas quedan al día.
  // Lo que guarda este proceso ya está en prefs, así que no cuenta. Las extensiones, al reiniciar
  vigilar() {
    let pronto = null
    const mirar = () => {
      const p = read(null); if (!p || JSON.stringify(p) === JSON.stringify(A.prefs)) return // a medio escribir: llega otro evento
      const antes = A.prefs, modo = A.urlMode; A.reload(); if (antes.url === A.prefs.url) A.urlMode = modo // el de --url= sigue
      for (const w of wins) { w.paint(antes.url !== A.prefs.url); w.releer() }
      if (JSON.stringify(antes.pest) !== JSON.stringify(A.prefs.pest)) require('./pestanas').aplicar()
      if (JSON.stringify(antes.atajos) !== JSON.stringify(A.prefs.atajos)) require('./atajos').aplicar()
    }
    try { // la carpeta y no el archivo: puede no existir todavía
      fs.mkdirSync(DIR, { recursive: true })
      const w = fs.watch(DIR, (e, f) => { if (f && String(f) !== 'ajustes.json') return; clearTimeout(pronto); pronto = setTimeout(mirar, 150) })
      w.on('error', () => {}); w.unref()
    } catch {} // sin inotify (el límite del sistema): como antes, al guardar algo o al reiniciar
  },
  aviso: k => A.prefs.avisos?.[k] ?? k !== 'otros', // ¿se muestra ese tipo de aviso? (avisos: { cors: false } en ajustes.json); sin elegir sí, menos los de desarrollo fuera de localhost
  setAviso(k, on) { if (AVISOS.some(x => x[0] === k)) A.save({ avisos: { ...A.prefs.avisos, [k]: !!on } }) },
  pregunta: k => A.prefs.preguntas?.[k] !== false,
  setPregunta(k, on) { if (PREGUNTAS.some(x => x[0] === k)) A.save({ preguntas: { ...A.prefs.preguntas, [k]: !!on } }) },
  // Lo que es de cada perfil (nombres de los puertos, «Nunca en este sitio»): el principal, en ajustes.json; un perfil con
  // nombre, en el ajustes.json de su carpeta de datos (solo esas claves). { prefs, save(patch) }
  perfil(p) {
    if (!p || p === 'principal') return A
    const f = path.join(datos(p), 'ajustes.json'), get = () => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return {} } }
    return { get prefs() { return get() }, save(patch) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ ...get(), ...patch }, null, 2) + '\n') } catch {} cambio(f) } }
  },
  // El último perfil usado (ultimoPerfil: '' o ausente, el principal), para abrir argonauta en él sin URL ni --perfil (navegador.js).
  // Lo anota la ventana que toma el foco (no las aisladas ni --temp). perfilUltimo: false lo apaga. De la máquina
  ultimo(p) { if ((A.prefs.ultimoPerfil || '') !== (p || '')) A.save({ ultimoPerfil: p || undefined }) },
  setUrlMode(m) { A.urlMode = m; A.save({ url: m }); for (const w of wins) w.paint(true) },
}

const once = /^--url=(\w+)$/.exec(process.argv.find(a => a.startsWith('--url=')) || '')?.[1] // --url= vale solo para esta vez
A.urlMode = MODES.includes(once) ? once : MODES.includes(A.prefs.url) ? A.prefs.url : 'siempre'
