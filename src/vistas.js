// Vistas internas: los HTML de src/vistas, como data: URLs. Avisan a main con console.log('arg:…'): no hay preload ni IPC.
const fs = require('fs'), path = require('path')
const { KEYS } = require('./teclas'), { esc } = require('./comun'), idioma = require('./idioma'), { t } = idioma, { en } = require('./atajos')

// Sin el comentario inicial y con los textos marcados {{…}} en el idioma de la interfaz (idioma.js); {{=nombre}} son datos
const read = n => idioma.vista(fs.readFileSync(path.join(__dirname, 'vistas', n + '.html'), 'utf8').replace(/^<!--[\s\S]*?-->\s*/, ''))
// El fragmento (#titulo) no cambia nada: sirve para reconocer cada vista (en las pruebas, por ejemplo)
// Cada vista trae $t(texto, { n }), que pone las variables en un texto ya traducido ('{{{n} conflictos}}' en el JS de la
// vista), y $lang, el idioma (para toLocaleDateString y compañía)
const VARS = `<script>const $t = (s, v = {}) => s.replace(/\\{(\\w+)\\}/g, (x, k) => k in v ? v[k] : x), $lang = '${idioma.actual}'</script>`
const BASE = 'data:text/html;charset=utf-8,', PASIVAS = {} // las que se pueden volver a cargar si cambia un atajo: nombre -> URL
const GUARDAN = new Set(['utilidades', 'agente', 'ia', 'bienvenida', 'toast', 'dialogo', 'cambiar', 'api', 'pestanas']) // no: perderían lo que tienen a medias
const SELECT = read('select') // el estilo común de los select (y de su lista), al final: le gana al de cada vista
const data = (html, name) => { const u = BASE + encodeURIComponent(VARS + html + SELECT) + (name ? '#' + name : ''); if (name && !GUARDAN.has(name)) PASIVAS[name] = u; return u }
// La vista con los atajos actuales en sus textos (atajos.js): se pide al cargarla
const viva = u => { const i = u.lastIndexOf('#'), h = decodeURIComponent(u.slice(BASE.length, i)), n = en(h); return n === h ? u : BASE + encodeURIComponent(n) + u.slice(i) }

const FAVICON = read('favicon'), DIAS = read('dias'), conFavicon = html => html.replace('<!--favicon-->', () => FAVICON).replace('<!--dias-->', () => DIAS) // el ícono de un sitio, y el día y la hora de una visita
const ARRASTRE = read('arrastre'), conArrastre = html => html.replace('<!--arrastre-->', () => ARRASTRE) // ordenar y sacar pestañas
const TITLE = data(conArrastre(read('titulo')), 'titulo'), BAR = data(conFavicon(read('barra')), 'barra'), FIND = data(read('buscar'), 'buscar')
const DECODIFICAR = read('decodificar') // JWT, JSON y base64: la pieza que comparten el inspector, Almacenamiento y Problemas
const conDecodificar = html => html.replace('<!--decodificar-->', () => DECODIFICAR)
const VISOR = require('./visor').pieza(), conVisor = html => html.replace('<!--visor-->', () => VISOR) // el árbol de JSON y XML ($visor)
const API = data(conVisor(read('api')), 'api')
const IA = data(read('ia'), 'ia'), AGENTE = data(read('agente'), 'agente')
const TOAST = data(read('toast'), 'toast'), DETAILS = data(conVisor(conDecodificar(read('detalle'))), 'detalle'), INFO = data(read('info'), 'info'), HERRAMIENTAS = data(read('herramientas'), 'herramientas'), DESCARGAS = data(read('descargas'), 'lista-descargas'), COMPARTIR = data(read('compartir'), 'compartir'), IMPRIMIR = data(read('imprimir'), 'imprimir'), UTILIDADES = data(conDecodificar(read('utilidades')), 'utilidades'), BOVEDA = data(read('boveda'), 'boveda'), BLOQUEADOR = data(read('bloqueador'), 'bloqueador')
const ALMACEN = data(conDecodificar(read('almacen')), 'almacen'), INSPECTOR = data(conDecodificar(read('inspector')), 'inspector'), SWITCHER = data(read('cambiar'), 'cambiar')
const DIALOGO = data(read('dialogo'), 'dialogo'), ELEGIR = data(read('elegir-perfil'), 'elegir-perfil')
const ICON = fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.svg'), 'utf8') // la vela, en Acerca de y en la bienvenida
const WELCOME = data(read('bienvenida').replace('<!--icono-->', () => ICON), 'bienvenida')
const PESTANAS = data(conArrastre(read('pestanas')), 'pestanas')
const AUTH = data(read('auth'), 'auth'), PALETTE = data(read('paleta'), 'paleta'), MARKS = data(conFavicon(read('marcadores-buscar')), 'marcadores-buscar'), MARCAR = data(read('marcar'), 'marcar')
const HELP = data(read('ayuda').replace('<!--teclas-->', KEYS.map(([k, d]) => `<tr><td>${esc(k)}<td>${esc(d)}`).join('')), 'ayuda')

// Los íconos de los botones de la barra de título (para el editor de Ajustes › Apariencia), sacados de titulo.html: así son los mismos
let ICONOS_BARRA = {}
const ICB = (() => {
  const h = read('titulo'), de = id => new RegExp(`id=${id}\\b[^>]*>\\s*(<svg[\\s\\S]*?</svg>)`).exec(h)?.[1] || ''
  const o = { nav: [de('atras'), de('adelante')] }; for (const k of ['rec', 'ini', 'inf', 'her', 'uti', 'ia', 'mk', 'bov', 'blq', 'ext', 'des', 'ajus']) o[k] = de(k)
  ICONOS_BARRA = o; return `<script>const ICB = ${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`
})()
// Los textos de cada sección, para el buscador de los ajustes (panel.js agrega los que llegan de main)
const textos = n => [...fs.readFileSync(path.join(__dirname, 'vistas', `ajustes-${n}.html`), 'utf8').matchAll(idioma.MARCA)].map(m => t(m[1]))

// Panel de ajustes (Ctrl+,): cada sección es una vista, con el marco común (tarjeta y barra lateral) alrededor
const MARCO = read('marco')
const SECTIONS = ['general', 'apariencia', 'avisos', 'atajos', 'perfiles', 'sync', 'busqueda', 'historial', 'marcadores', 'credenciales', 'sesiones', 'extensiones', 'mocks', 'bloqueos', 'encabezados', 'descargas', 'campos', 'contrasenas', 'chatia', 'acerca']
const SITIOS = read('sitios') // una tarjeta por sitio (Autocompletado y Usuarios de prueba)
const OPCIONES = read('opciones') // lo común a las secciones de opciones
const SECTION = Object.fromEntries(SECTIONS.map(n =>
  [n, data(MARCO.replace('<!--seccion-->', () => conFavicon(read('ajustes-' + n).replace('<!--sitios-->', () => SITIOS)).replace('<!--opciones-->', () => OPCIONES).replace('<!--iconos-barra-->', () => ICB)).replaceAll('{{=seccion}}', n)
    .replace('<!--icono-->', () => ICON), n)]))

// Página de error propia (Electron, a diferencia de Chrome, deja la vista en blanco). Ctrl+R reintenta la URL original.
const ERROR = read('error')
// seguir: un certificado que no pasa (autofirmado): el botón para continuar igual, que main confirma en su tarjeta
const SEGUIR = `<div class=seguir>${esc(t('Si sabes qué equipo es (un servidor de tu red, como Proxmox o un router), puedes continuar: argonauta recordará este certificado para este sitio.'))}<br><button onclick="console.log('arg:cert-seguir')">${esc(t('Continuar de todos modos…'))}</button></div>`
const errorPage = (url, titulo, motivo, detalle, seguir = false) => {
  const v = { url, titulo, motivo, detalle }
  return data(en(ERROR).replace(/\{\{=(\w+)\}\}/g, (x, k) => esc(v[k])).replace('<!--seguir-->', () => seguir ? SEGUIR : ''))
}
const WHY = {
  [-105]: t('Ese host no existe. Revisa que esté bien escrito.'),
  [-102]: t('Nadie responde en esa dirección. ¿Está levantado el servidor?'),
  [-106]: t('No hay conexión a internet.'),
  [-118]: t('El servidor tardó demasiado en responder.'),
  [-100]: t('El servidor cerró la conexión.'),
  [-101]: t('Se cortó la conexión.'),
  [-109]: t('No se puede llegar a esa dirección.'),
}
const why = code => WHY[code] || (code <= -200 && code > -300 ? t('El certificado del sitio no es válido.') : t('Falló la carga.'))

module.exports = { iconosBarra: () => ICONOS_BARRA, textos, PESTANAS, API, IA, AGENTE, TITLE, HELP, BAR, FIND, TOAST, DETAILS, INFO, HERRAMIENTAS, DESCARGAS, COMPARTIR, IMPRIMIR, DIALOGO, UTILIDADES, BOVEDA, BLOQUEADOR, ALMACEN, INSPECTOR, SWITCHER, ELEGIR, AUTH, PALETTE, MARKS, MARCAR, WELCOME, SECTIONS, SECTION, errorPage, why, viva, PASIVAS }
