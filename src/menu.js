// Menú contextual mínimo y nativo: lo justo para editar, copiar e inspeccionar. Es la única excepción a «sin menús»:
// nada de ajustes ni opciones en él.
const { Menu, clipboard } = require('electron')
const { t } = require('./idioma')
const atajosM = require('./atajos'), { real } = require('./comun')

// p: los parámetros del evento context-menu; hist(d): atrás/adelante; reload(): recargar (o reintentar si falló);
// guardar(url): descargarla (sin ella, no se ofrece); twin(url): abrir en otra ventana con el mismo perfil; devtools(): abrirlas donde corresponda (dentro de la ventana o aparte)
// bitwarden: async () => { label, submenu }, el del gestor de contraseñas (como el de la extensión de Bitwarden), o null sin gestor; se espera un poco antes de mostrar el menú
const contextMenu = async (win, wc, p, { hist, reload, twin, devtools, guardar, pestana, bitwarden }) => {
  const baja = u => guardar && /^(https?|blob|data):/.test(u || '')
  const f = p.editFlags, h = wc.navigationHistory, items = []
  const copy = t => clipboard.writeText(t).catch(() => {}) // Electron 45: el portapapeles es asíncrono
  if (p.isEditable) items.push({ label: t('Cortar'), enabled: f.canCut, click: () => wc.cut() },
    { label: t('Copiar'), enabled: f.canCopy, click: () => wc.copy() }, { label: t('Pegar'), enabled: f.canPaste, click: () => wc.paste() },
    { label: t('Seleccionar todo'), click: () => wc.selectAll() })
  else if (p.selectionText) items.push({ label: t('Copiar'), click: () => wc.copy() })
  if (/^https?:/.test(p.linkURL)) items.push({ label: pestana ? t('Abrir enlace en otra pestaña') : t('Abrir enlace en otra ventana'), click: () => twin(p.linkURL) })
  if (baja(p.linkURL)) items.push({ label: t('Guardar enlace'), click: () => guardar(p.linkURL) })
  if (p.linkURL) items.push({ label: t('Copiar enlace'), click: () => copy(p.linkURL) })
  if (p.mediaType === 'image' && baja(p.srcURL)) items.push({ label: t('Guardar imagen'), click: () => guardar(p.srcURL) })
  if (p.mediaType === 'image') items.push({ label: t('Copiar imagen'), click: () => wc.copyImageAt(p.x, p.y) },
    { label: t('Copiar dirección de la imagen'), click: () => copy(p.srcURL) })
  if (!items.length) items.push({ label: t('Atrás'), enabled: h.canGoBack(), click: () => hist(-1) },
    { label: t('Adelante'), enabled: h.canGoForward(), click: () => hist(1) }, { label: t('Recargar'), click: reload })
  const bw = bitwarden && await Promise.race([bitwarden().catch(e => ({ label: t('Contraseñas'), submenu: [{ label: e.message, enabled: false }] })),
    new Promise(r => setTimeout(() => r({ label: t('Contraseñas'), submenu: [{ label: t('El gestor de contraseñas no respondió'), enabled: false }] }), 2000))])
  if (bw) items.push({ type: 'separator' }, bw)
  if (win.isDestroyed?.()) return
  items.push({ type: 'separator' }, { label: t('Inspeccionar'), click: () => {
    devtools(); wc.inspectElement(p.x, p.y)
  } })
  Menu.buildFromTemplate(items).popup({ window: real(win) })
}

// Solo para mostrarlo en el menú (si Electron lo entiende): las teclas las lee ventana.js
const acelera = id => { const c = atajosM.principal(id); return /^[\x21-\x7e]+$/.test(c) ? { accelerator: c.replace(/\+\+$/, '+Plus'), registerAccelerator: false } : {} }

// Clic derecho en el botón de recargar de la barra de título: recargar, o sin caché (con su aviso)
const reloadMenu = (win, { reload, hard }) => Menu.buildFromTemplate([
  { label: t('Recargar'), ...acelera('recargar'), click: reload },
  { label: t('Recargar sin caché'), ...acelera('recargar-forzado'), click: hard },
]).popup({ window: real(win) })

// Clic derecho en el botón del chat con IA: ocultarlo, o ir a sus ajustes
const chatMenu = (win, { ocultar, ajustes, barra }) => Menu.buildFromTemplate([
  { label: t('Ocultar este botón'), click: ocultar },
  { label: t('Ajustes del chat…'), click: ajustes },
  { label: t('Personalizar la barra…'), click: barra },
]).popup({ window: real(win) })

module.exports = { contextMenu, reloadMenu, chatMenu }
