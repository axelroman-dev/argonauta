// Herramientas de desarrollo (el botón de la llave de la barra de título; ventana.js crea uno por ventana con su
// contexto x): un menú debajo del botón con las herramientas extra y su atajo (herramientas.html). Antes eran botones
// al pie de la información de la página (ⓘ); el usuario pidió separarlas para que ⓘ quede solo para informar.
// x: win, front, mem, title, bar, pal, mkv, blank, failed, layout, rest, onEsc, msg, over, tools (los grupos: [[título, [[id,
// nombre, ayuda, atajo, acción, pestañas?]]]], de ventana.js; pestañas: [[nombre, acción]], las de la ventana que abre)
const atajosM = require('./atajos')
const { HERRAMIENTAS } = require('./vistas'), tarjeta = require('./tarjeta')

module.exports = x => {
  const c = tarjeta(x, HERRAMIENTAS, 'her', m => run(m), { crudo: true }), hide = c.ocultar
  const run = m => { // <id> o <id>:<n>, la pestaña n
    const [id, n] = m.split(':'), it = x.tools().flatMap(([, l]) => l).find(i => i[0] === id); hide()
    n ? it?.[5]?.[+n]?.[1]() : it?.[4]()
  }
  const show = async pos => {
    if (pos == null) pos = await x.title.webContents.executeJavaScript('Math.round(her.getBoundingClientRect().left)').catch(() => 8)
    const d = { x: Math.max(0, pos - 8), grupos: x.tools().map(([t, l]) => ({ t, items: l.map(([id, n, a, k, , tabs]) => [id, n, a, atajosM.texto(k), tabs?.map(p => p[0])]) })) }
    c.mostrar(() => c.run('open', d))
  }
  const toggle = pos => c.visible() ? hide() : (!x.blank() || x.failed) && show(pos)
  return { toggle, hide, views: c.views }
}
