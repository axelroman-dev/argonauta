// Menú contextual mínimo y nativo: lo justo para editar, copiar e inspeccionar. Es la única excepción a «sin menús»:
// nada de ajustes ni opciones en él.
const { Menu, clipboard } = require('electron')

// p: los parámetros del evento context-menu; hist(d): atrás/adelante; reload(): recargar (o reintentar si falló);
// twin(url): abrir en otra ventana con el mismo perfil; devtools(): abrirlas donde corresponda (dentro de la ventana o aparte)
const contextMenu = (win, wc, p, { hist, reload, twin, devtools }) => {
  const f = p.editFlags, h = wc.navigationHistory, items = []
  const copy = t => clipboard.writeText(t).catch(() => {}) // Electron 45: el portapapeles es asíncrono
  if (p.isEditable) items.push({ label: 'Cortar', enabled: f.canCut, click: () => wc.cut() },
    { label: 'Copiar', enabled: f.canCopy, click: () => wc.copy() }, { label: 'Pegar', enabled: f.canPaste, click: () => wc.paste() },
    { label: 'Seleccionar todo', click: () => wc.selectAll() })
  else if (p.selectionText) items.push({ label: 'Copiar', click: () => wc.copy() })
  if (/^https?:/.test(p.linkURL)) items.push({ label: 'Abrir enlace en otra ventana', click: () => twin(p.linkURL) })
  if (p.linkURL) items.push({ label: 'Copiar enlace', click: () => copy(p.linkURL) })
  if (p.mediaType === 'image') items.push({ label: 'Copiar imagen', click: () => wc.copyImageAt(p.x, p.y) },
    { label: 'Copiar dirección de la imagen', click: () => copy(p.srcURL) })
  if (!items.length) items.push({ label: 'Atrás', enabled: h.canGoBack(), click: () => hist(-1) },
    { label: 'Adelante', enabled: h.canGoForward(), click: () => hist(1) }, { label: 'Recargar', click: reload })
  items.push({ type: 'separator' }, { label: 'Inspeccionar', click: () => {
    devtools(); wc.inspectElement(p.x, p.y)
  } })
  Menu.buildFromTemplate(items).popup({ window: win })
}

// Clic derecho en el botón de recargar de la barra de título: recargar, o sin caché (con su aviso)
const reloadMenu = (win, { reload, hard }) => Menu.buildFromTemplate([
  { label: 'Recargar', accelerator: 'Ctrl+R', registerAccelerator: false, click: reload },
  { label: 'Recargar sin caché', accelerator: 'Ctrl+Shift+R', registerAccelerator: false, click: hard },
]).popup({ window: win })

module.exports = { contextMenu, reloadMenu }
