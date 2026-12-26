// Apariencia de cada perfil: un color y un ícono (de un set propio, con el estilo de la interfaz) para distinguirlos en
// la barra de título (pastilla y línea), en el visor de Ctrl+Tab y en Ajustes › Perfiles. Se guarda en el ajustes.json
// del perfil (apariencia: { color, icono }) y viaja con el sync. El principal: casa gris, pastilla «Principal» sin la línea de color (solo si hay otros perfiles).
const ajustes = require('./ajustes')
const { t } = require('./idioma')

// Trazos de 16×16 (sin relleno, trazo 1.4), como los íconos de los ajustes
const ICONOS = {
  maletin: 'M2 5.5h12v8H2zM5.5 5.5v-2h5v2M2 9h12',
  casa: 'M2.5 7.5L8 3l5.5 4.5M4 6.5v7h8v-7M6.5 13.5v-4h3v4',
  codigo: 'M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5M9 3l-2 10',
  terminal: 'M2 3h12v10H2zM4.5 6.5L6.5 8l-2 1.5M8 10h3.5',
  cohete: 'M8 1.5c2.5 1.5 3.5 4.5 3 8l-1.5 2h-3L5 9.5c-.5-3.5.5-6.5 3-8zM5 9.5l-2 1.5.5 2.5L6 12M11 9.5l2 1.5-.5 2.5L10 12M6.8 6.3a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0',
  matraz: 'M6 2h4M6.5 2v4.5L3 13a1 1 0 0 0 .9 1.5h8.2A1 1 0 0 0 13 13L9.5 6.5V2M4.6 10h6.8',
  bicho: 'M5.5 6.5a2.5 2.5 0 0 1 5 0v3a2.5 2.5 0 0 1-5 0zM8 7v5M5.5 8.5h-3M13.5 8.5h-3M5.6 11l-2 1.5M10.4 11l2 1.5M6 4.8L4.5 3M10 4.8L11.5 3',
  nube: 'M4.5 12.5a3 3 0 0 1-.3-6 4 4 0 0 1 7.6-1 3.5 3.5 0 0 1 .2 7z',
  globo: 'M2 8a6 6 0 1 0 12 0A6 6 0 1 0 2 8zM2 8h12M8 2c-2.2 2-2.2 10 0 12M8 2c2.2 2 2.2 10 0 12',
  escudo: 'M8 1.8l5 2v4c0 3-2.2 5.3-5 6.4-2.8-1.1-5-3.4-5-6.4v-4z',
  carrito: 'M1.5 2.5h2l1.5 8h7.5l1.5-5.5H4.3M5.7 13.3a.8.8 0 1 0 1.6 0 .8.8 0 1 0-1.6 0M10.7 13.3a.8.8 0 1 0 1.6 0 .8.8 0 1 0-1.6 0',
  grafica: 'M2 13.5h12M4 11V8M7 11V4.5M10 11V6.5M13 11V3',
  libro: 'M2.5 3.5c2-.8 3.8-.8 5.5.5 1.7-1.3 3.5-1.3 5.5-.5V13c-2-.8-3.8-.8-5.5.5-1.7-1.3-3.5-1.3-5.5-.5zM8 4v9.5',
  estrella: 'M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z',
  rayo: 'M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z',
  bandera: 'M3.5 14V2.5M3.5 3h8L10 6l1.5 3h-8',
}
// Colores que se leen sobre el fondo oscuro de la interfaz (los de los chips y avisos)
const COLORES = { azul: '#8ab4f8', verde: '#81c995', amarillo: '#fdd663', naranja: '#fcad70', rojo: '#f28b82', rosa: '#ff8bcb', morado: '#c58af9', cian: '#78d9ec' }
const GRIS = '#9aa0a6'

const svg = (k, size = 14) => `<svg width=${size} height=${size} viewBox="0 0 16 16" fill=none stroke=currentColor stroke-width=1.4 stroke-linejoin=round stroke-linecap=round><path d="${ICONOS[k] || ICONOS.maletin}"/></svg>`
// Para un perfil nuevo: color e ícono según el nombre (dos perfiles casi nunca empiezan iguales)
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const porDefecto = n => {
  const cs = Object.keys(COLORES), is = Object.keys(ICONOS).filter(k => k !== 'casa')
  return { color: cs[hash(n) % cs.length], icono: is[hash(n + '·') % is.length] }
}
// { n, color (hex), colorK (nombre), icono, svg, principal }
const de = p => {
  if (!p || p === 'principal') return { n: 'principal', color: GRIS, colorK: '', icono: 'casa', svg: svg('casa'), principal: true }
  const a = ajustes.perfil(p).prefs.apariencia || {}, d = porDefecto(p)
  const colorK = COLORES[a.color] ? a.color : d.color, icono = ICONOS[a.icono] ? a.icono : d.icono
  return { n: p, color: COLORES[colorK], colorK, icono, svg: svg(icono), principal: false }
}
const guardar = (p, { color, icono } = {}) => {
  if (!p || p === 'principal') throw new Error(t('el perfil principal no cambia de apariencia'))
  const a = { ...porDefecto(p), ...ajustes.perfil(p).prefs.apariencia }
  if (COLORES[color]) a.color = color
  if (ICONOS[icono]) a.icono = icono
  ajustes.perfil(p).save({ apariencia: a })
}

// La ventana aislada (el incógnito de argonauta): sombrero y anteojos, morado, con la línea de la barra de su color. No está en
// ICONOS para que ningún perfil la tome
const ISO = 'M2 7.5h12M4 7.5l1.2-4.1a1 1 0 0 1 1.3-.7L8 3.3l1.5-.6a1 1 0 0 1 1.3.7L12 7.5M3 11a2 2 0 1 0 4 0 2 2 0 1 0-4 0M9 11a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 11h2'
const iso = (size = 14) => ({ n: t('Aislada'), c: COLORES.morado, svg: `<svg width=${size} height=${size} viewBox="0 0 16 16" fill=none stroke=currentColor stroke-width=1.4 stroke-linejoin=round stroke-linecap=round><path d="${ISO}"/></svg>`, iso: true })

module.exports = { ICONOS, COLORES, svg, de, guardar, iso }
