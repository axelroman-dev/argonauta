// Qué botones se ven en la barra de título: clic derecho en cualquiera de ellos, o Ajustes › Apariencia (un editor visual). ajustes.json →
// barra: { her: false }, de la máquina (no viaja con el sync); el del chat, en ia.boton, como siempre (ia.js). Ocultos,
// siguen sus atajos y la paleta. Cerrar no se puede ocultar. Su orden y su lado, en barraOrden: ['nav', …, '|', 'mk', …] (lo de
// antes de '|', a la izquierda), con las piezas que se agregan (ver ORDEN); se arrastran en Ajustes › Apariencia. El título y
// minimizar/maximizar no se mueven: los controles de la ventana cambian de lado con barraEstilo.ventana.
const { Menu } = require('electron')
const { t } = require('./idioma'), ajustes = require('./ajustes'), ia = require('./ia'), { wins, real } = require('./comun')
const atajosM = require('./atajos')

const BOTONES = [ // [clave, nombre, atajo]
  ['tit', t('Título de la página'), t('Junto a la URL')], // apagado por defecto: sin URL a la vista, sale igual
  ['nav', t('Atrás y adelante'), 'Alt+← / Alt+→'],
  ['rec', t('Recargar'), 'Ctrl+R'],
  ['ini', t('Inicio (la casa)'), t('Alt+Inicio')],
  ['inf', t('Información de la página'), 'Ctrl+Alt+I'],
  ['her', t('Herramientas de desarrollo'), t('También en la paleta')],
  ['uti', t('Utilidades'), 'Ctrl+Alt+J'],
  ['ia', t('Chat con IA'), 'Ctrl+Alt+A'],
  ['mk', t('Marcador (la estrella)'), 'Ctrl+D'],
  ['bov', t('Bóveda de contraseñas'), 'Ctrl+Shift+Y'], // solo con un gestor encendido (Ajustes › Contraseñas)
  ['blq', t('Bloqueador de anuncios'), t('También en la paleta')],
  ['ext', t('Extensiones'), 'Ctrl+Shift+K'],
  ['des', t('Descargas'), 'Ctrl+J'],
  ['ajus', t('Ajustes'), 'Ctrl+,'],
  ['mm', t('Minimizar y maximizar'), t('Desde el escritorio')],
]
const conBw = p => !!require('./gestores').de(p).principal() // p: el perfil de la ventana (PG)
const ve = (k, p) => k === 'bov' ? conBw(p) && ajustes.prefs.barra?.bov !== false : k === 'ia' ? ia.boton() : k === 'tit' ? ajustes.prefs.barra?.tit === true : ajustes.prefs.barra?.[k] !== false
const poner = (k, on) => {
  if (!BOTONES.some(b => b[0] === k)) return
  if (k === 'ia') return ia.ponerBoton(on) // repinta
  ajustes.save({ barra: { ...ajustes.prefs.barra, [k]: !!on } }); for (const w of wins) w.paint()
}
// Lo que se ordena: los botones de siempre, la pastilla del perfil ('pf', no se oculta) y '|' (la URL: lo de antes va a su izquierda).
// Además, piezas que el usuario agrega desde el editor: separadores ('sep:1'), espacios flexibles ('esp:1') y cualquier comando de la
// paleta ('cmd:captura', su id en CMDS). Las piezas se quitan sacándolas de la lista; los botones de siempre se ocultan (barra).
const ORDEN = ['nav', 'rec', 'ini', 'inf', 'her', 'uti', 'ia', 'pf', '|', 'blq', 'mk', 'bov', 'ext', 'des', 'ajus']
const PIEZA = /^(?:(?:sep|esp):\d{1,4}|cmd:[\w-]{1,40})$/
const valido = l => Array.isArray(l) && l.length <= 80 && new Set(l).size === l.length && l.every(k => ORDEN.includes(k) || PIEZA.test(k)) && ORDEN.every(k => l.includes(k))
const orden = () => { // el del usuario; un botón que no conocía (de una versión nueva), en su lado; la pastilla, junto a la URL
  const l = [...new Set(Array.isArray(ajustes.prefs.barraOrden) ? ajustes.prefs.barraOrden : [])].filter(k => ORDEN.includes(k) || PIEZA.test(k)); if (!l.includes('|')) return ORDEN
  for (const k of ORDEN) if (!l.includes(k)) ORDEN.indexOf(k) < ORDEN.indexOf('|') ? l.splice(l.indexOf('|'), 0, k) : l.push(k)
  return l
}
const repintar = () => { for (const w of wins) w.paint() }
const ordenar = l => { // null: el de siempre
  if (l !== null && !valido(l)) return
  ajustes.save({ barraOrden: l === null || l.join() === ORDEN.join() ? undefined : l }); repintar()
}
// Cómo se ve: tam (alto de la barra), ventana (lado de minimizar, maximizar y cerrar), url ('llena': ocupa lo libre; 'ajustada': al texto,
// y los espacios flexibles la mueven; 'medida': ancho, en % de la barra, arrastrando su borde en el editor), nombres ('nunca', 'algunos': los de con, 'todos'). ajustes.json → barraEstilo, de la máquina
const ESTILO = { tam: ['normal', 'compacta', 'grande'], ventana: ['der', 'izq'], url: ['llena', 'ajustada', 'medida'], nombres: ['nunca', 'algunos', 'todos'] }
const ALTOS = { compacta: 32, normal: 38, grande: 44 }
const estilo = () => {
  const p = ajustes.prefs.barraEstilo || {}, o = {}
  for (const [k, l] of Object.entries(ESTILO)) o[k] = l.includes(p[k]) ? p[k] : l[0]
  o.con = Array.isArray(p.con) ? p.con.filter(k => typeof k === 'string') : []
  o.ancho = Number.isFinite(p.ancho) ? Math.min(90, Math.max(15, Math.round(p.ancho))) : 45
  return o
}
const ponerEstilo = (k, v) => {
  if (k === 'ancho') { const n = Number(v); if (!Number.isFinite(n)) return; k = 'url'; v = 'medida'; ajustes.save({ barraEstilo: { ...(ajustes.prefs.barraEstilo || {}), ancho: Math.min(90, Math.max(15, Math.round(n))) } }) }
  if (!ESTILO[k]?.includes(v)) return
  const e = { ...estilo(), [k]: v }, d = Object.fromEntries(Object.entries(ESTILO).map(([k, l]) => [k, l[0]]))
  const g = Object.fromEntries(Object.entries(e).filter(([k, v]) => k === 'con' ? v.length : k === 'ancho' ? v !== 45 : v !== d[k]))
  ajustes.save({ barraEstilo: Object.keys(g).length ? g : undefined }); repintar()
}
const conNombre = k => { // en 'algunos': ponerle o quitarle el nombre a uno
  const e = estilo(), con = e.con.includes(k) ? e.con.filter(x => x !== k) : [...e.con, k]
  ajustes.save({ barraEstilo: { ...(ajustes.prefs.barraEstilo || {}), con: con.length ? con : undefined } }); repintar()
}
const alto = () => ALTOS[estilo().tam]
const restablecer = () => { // la de siempre: el orden, los botones (también el del chat) y cómo se ve
  ajustes.save({ barra: undefined, barraOrden: undefined, barraEstilo: undefined }); if (!ia.boton()) ia.ponerBoton(true); repintar()
}
// El nombre corto de cada uno, para mostrarlo junto al ícono
const ETIQUETAS = () => ({ rec: t('Recargar'), ini: t('Inicio'), inf: t('Información'), her: t('Herramientas'), uti: t('Utilidades'), ia: t('IA'), mk: t('Marcador'), bov: t('Contraseñas'), blq: t('Bloqueador'), ext: t('Extensiones'), des: t('Descargas'), ajus: t('Ajustes') })
// Íconos de los comandos más a mano (16×16, trazo); los demás llevan su inicial
const P = d => `<svg width=14 height=14 viewBox="0 0 16 16" fill=none stroke=currentColor stroke-width=1.3 stroke-linecap=round stroke-linejoin=round>${d}</svg>`
const ICONOS = {
  captura: '<rect x=1.8 y=4 width=12.4 height=9 rx=1.5 /><circle cx=8 cy=8.5 r=2.4 /><path d="M5.5 4l1-1.8h3l1 1.8"/>',
  'captura-entera': '<rect x=3 y=1.5 width=10 height=13 rx=1.2 /><path d="M5.5 5h5M5.5 8h5M5.5 11h3"/>',
  capturas: '<rect x=1.5 y=3 width=9 height=7 rx=1 /><rect x=11 y=6 width=3.5 height=7 rx=.8 /><path d="M4 13h4"/>',
  aislada: '<path d="M2.5 9.5c.5-3 2.7-5 5.5-5s5 2 5.5 5"/><path d="M1.5 9.5h13"/><circle cx=5.2 cy=12 r=1.7 /><circle cx=10.8 cy=12 r=1.7 /><path d="M6.9 12h2.2"/>',
  nueva: '<rect x=1.8 y=2.5 width=12.4 height=11 rx=1.5 /><path d="M1.8 5.5h12.4M8 7.8v3.6M6.2 9.6h3.6"/>',
  pestana: '<path d="M1.5 13.5v-8h5l1.2-2h6.8v10z"/><path d="M8 7.5v4M6 9.5h4"/>',
  devtools: '<path d="M5.5 4L1.8 8l3.7 4M10.5 4l3.7 4-3.7 4M9.2 2.5l-2.4 11"/>',
  peticiones: '<path d="M2 5h10l-2.5-2.5M14 11H4l2.5 2.5"/>',
  problemas: '<path d="M8 1.8l6.5 11.4H1.5z"/><path d="M8 6.5v3.2M8 11.6v.1"/>',
  almacen: '<ellipse cx=8 cy=3.8 rx=5.5 ry=2 /><path d="M2.5 3.8v8.4c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2V3.8M2.5 8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2"/>',
  inspector: '<circle cx=7 cy=7 r=4.5 /><path d="M10.4 10.4l3.8 3.8"/>',
  api: '<path d="M3 13l3-10M8.5 5.5L6.5 8l2 2.5M11 5.5L13 8l-2 2.5"/>',
  reporte: '<path d="M3.5 1.5h6l3 3v10h-9z"/><path d="M9.5 1.5v3h3M5.8 8h4.4M5.8 11h4.4"/>',
  imprimir: '<path d="M4.5 6V1.8h7V6"/><rect x=1.8 y=6 width=12.4 height=5.5 rx=1.2 /><path d="M4.5 9.5h7v5h-7z"/>',
  historial: '<circle cx=8 cy=8 r=6 /><path d="M8 4.5V8l2.5 1.6"/>',
  marcadores: '<path d="M4 1.8h8v12.4L8 11l-4 3.2z"/>',
  buscar: '<circle cx=7 cy=7 r=4.5 /><path d="M10.4 10.4l3.8 3.8M5 7h4"/>',
  tamano: '<rect x=4.5 y=1.5 width=7 height=13 rx=1.5 /><path d="M7 12.5h2"/>',
  esquema: '<path d="M13.5 9.5A6 6 0 1 1 6.5 2.5a4.8 4.8 0 0 0 7 7z"/>',
  red: '<path d="M1.5 6a9.5 9.5 0 0 1 13 0M3.8 8.6a6.2 6.2 0 0 1 8.4 0M6.1 11.1a3 3 0 0 1 3.8 0"/><path d="M8 13.5v.1"/>',
  cpu: '<rect x=3.5 y=3.5 width=9 height=9 rx=1.2 /><rect x=6 y=6 width=4 height=4 /><path d="M6 1.5v2M10 1.5v2M6 12.5v2M10 12.5v2M1.5 6h2M1.5 10h2M12.5 6h2M12.5 10h2"/>',
  region: '<circle cx=8 cy=8 r=6 /><path d="M2 8h12M8 2c2 2 2.6 4 2.6 6S10 12 8 14C6 12 5.4 10 5.4 8S6 4 8 2z"/>',
  cors: '<path d="M6.5 9.5l3-3M5 7.5L3.5 9a2.5 2.5 0 0 0 3.5 3.5L8.5 11M7.5 5L9 3.5A2.5 2.5 0 0 1 12.5 7L11 8.5"/>',
  'borrar-datos': '<path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 10h6.6L12 4M6.8 7v4.5M9.2 7v4.5"/>',
  sesiones: '<circle cx=8 cy=5.5 r=3 /><path d="M2.5 14c.8-2.8 3-4.3 5.5-4.3s4.7 1.5 5.5 4.3"/>',
  perfil: '<circle cx=6 cy=5.5 r=2.6 /><path d="M1.5 13.5c.6-2.4 2.3-3.7 4.5-3.7s3.9 1.3 4.5 3.7M11 4.5v4M9 6.5h4"/>',
  reabrir: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9"/><path d="M2.3 1.8v2.6h2.6"/>',
  encima: '<path d="M8 13.5V3M4 6.5L8 2.5l4 4M3 14.5h10"/>',
  pantalla: '<path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5"/>',
  acercar: '<circle cx=7 cy=7 r=4.5 /><path d="M10.4 10.4l3.8 3.8M5 7h4M7 5v4"/>',
  alejar: '<circle cx=7 cy=7 r=4.5 /><path d="M10.4 10.4l3.8 3.8M5 7h4"/>',
  'url-red': '<rect x=2 y=2 width=5 height=5 rx=.8 /><rect x=9 y=2 width=5 height=5 rx=.8 /><rect x=2 y=9 width=5 height=5 rx=.8 /><path d="M9.5 9.5h1.5v1.5M13.5 9.5v4h-4"/>',
  usuarios: '<circle cx=6 cy=5.5 r=2.5 /><path d="M1.5 13.5c.6-2.4 2.3-3.7 4.5-3.7s3.9 1.3 4.5 3.7M10.5 3.2a2.5 2.5 0 0 1 0 4.6M12.2 9.9c1.1.6 1.9 1.8 2.3 3.6"/>',
  ayuda: '<circle cx=8 cy=8 r=6 /><path d="M6.2 6.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.6M8 11.6v.1"/>',
  docs: '<path d="M2 3c2-.8 4-.8 6 .6 2-1.4 4-1.4 6-.6v10c-2-.8-4-.8-6 .6-2-1.4-4-1.4-6-.6zM8 3.6v10"/>',
  paleta: '<rect x=1.5 y=3 width=13 height=10 rx=1.5 /><path d="M4.5 6.5L6.5 8l-2 1.5M8 10h3.5"/>',
}
const inicial = n => `<svg width=14 height=14 viewBox="0 0 16 16"><rect x=1.5 y=1.5 width=13 height=13 rx=3.5 fill=none stroke=currentColor stroke-width=1.2 /><text x=8 y=11.4 text-anchor=middle font-size=8.5 font-family=system-ui font-weight=600 fill=currentColor>${(n.trim()[0] || '?').toUpperCase().replace(/[<&>]/, '?')}</text></svg>`
const corto = n => n.split(/[:(]/)[0].trim() // «Captura de lo visible», «Red», «Ajustes › Mocks de API»
// Los comandos que pueden ir en la barra (de CMDS: [nombre, id, acción, palabras, categoría]), con su ícono
// los que ya tienen botón, con el mismo ícono (sacado de titulo.html por vistas.js)
const MISMO = { inicio: 'ini', recargar: 'rec', info: 'inf', herramientas: 'her', utilidades: 'uti', ia: 'ia', marcar: 'mk', boveda: 'bov', bloqueador: 'blq', extensiones: 'ext', descargas: 'des', ajustes: 'ajus' }
const icono = (id, n) => { const b = require('./vistas').iconosBarra()
  return ICONOS[id] ? P(ICONOS[id]) : MISMO[id] && b[MISMO[id]] ? b[MISMO[id]] : id === 'atras' && b.nav ? b.nav[0] : id === 'adelante' && b.nav ? b.nav[1] : inicial(n) }
const comandos = CMDS => CMDS.filter(c => c[2]).map(([n, id, , , g]) => ({ k: 'cmd:' + id, n: corto(n), largo: n, g, d: atajosM.texto(id), svg: icono(id, corto(n)) }))
// Lo que necesita la barra de título: las piezas de su orden y cómo se ve
const pintura = CMDS => {
  const e = estilo(), l = orden(), cs = Object.fromEntries(comandos(CMDS).map(c => [c.k, c])), et = ETIQUETAS()
  const ex = Object.fromEntries(l.filter(k => k.startsWith('cmd:')).map(k => [k, cs[k] ? { n: cs[k].n, d: cs[k].d, svg: cs[k].svg } : null]))
  for (const [k, c] of Object.entries(ex)) if (c) et[k] = c.n
  const nom = e.nombres === 'todos' ? Object.keys(et) : e.nombres === 'algunos' ? e.con : []
  return { tam: e.tam, alto: ALTOS[e.tam], vent: e.ventana, url: e.url, ancho: e.ancho, nom, et, ex }
}
const lista = p => BOTONES.filter(([k]) => k !== 'bov' || conBw(p)).map(([k, n, d]) => ({ k, n, d: atajosM.en(d), on: ve(k, p) })) // sin gestor, el de la bóveda no se ofrece
const ocultos = p => BOTONES.map(b => b[0]).filter(k => !ve(k, p))
const menu = (win, p, abrirAjustes) => Menu.buildFromTemplate([
  ...lista(p).map(b => ({ label: b.n, type: 'checkbox', checked: b.on, click: () => poner(b.k, !ve(b.k, p)) })),
  { type: 'separator' }, { label: t('Personalizar la barra…'), click: abrirAjustes },
]).popup({ window: real(win) })

// El menú ⋯ de una ventana angosta: los botones que no caben (titulo.html, cabe()). tocar(k): como un clic en el suyo
const otros = (win, l, CMDS, tocar, abrirAjustes) => Menu.buildFromTemplate([
  ...l.map(({ k, off, on }) => ({ label: k === 'adelante' ? t('Adelante') : k === 'mk' ? on ? t('Editar el marcador') : t('Guardar en marcadores') : BOTONES.find(b => b[0] === k)?.[1] || corto(CMDS.find(c => 'cmd:' + c[1] === k)?.[0] || k),
    enabled: !off, ...(k === 'ia' && on ? { type: 'checkbox', checked: true } : {}), click: () => tocar(k) })),
  { type: 'separator' }, { label: t('Personalizar la barra…'), click: abrirAjustes },
]).popup({ window: real(win) })

module.exports = { otros, estilo, ponerEstilo, conNombre, alto, comandos, pintura, ETIQUETAS, restablecer, orden, ordenar, lista, poner, ve, ocultos, menu }
