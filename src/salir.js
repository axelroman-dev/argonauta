// Preguntar antes de perder algo: cambios sin guardar, Claude Code trabajando, descargas, reiniciar. Cada pregunta tiene un
// «…y no volver a preguntar» (ajustes.PREGUNTAS; se vuelve a encender en Ajustes › Avisos y preguntas). Es un tercer botón y no una
// casilla porque el diálogo síncrono de Electron no la admite.
// beforeunload: Electron no muestra el diálogo de Chrome, y sin atender will-prevent-unload la recarga o el enlace no hacían
// nada, sin avisar. Se pregunta en cualquier página (también los popups y el chat web), con un diálogo síncrono porque Electron
// decide al volver del evento.
// cerrar(wc): cierra la página dejándola preguntar; true si se cerró (o no responde: ESPERA ms), false si el usuario se queda.
const { app, dialog, BaseWindow } = require('electron')
const { t } = require('./idioma'), ajustes = require('./ajustes'), { wins, real } = require('./comun')

const T = { ESPERA: 2000 } // las pruebas lo cambian
const cierres = new WeakMap() // página que se está cerrando -> { fin, esperar, reloj }
const ventanaDe = w => [...wins].map(x => x.win).find(v => !v.isDestroyed() && v.contentView.children.some(c => c.webContents === w)) || BaseWindow.getAllWindows().find(v => v.webContents === w)

const opciones = (message, detail, no, si) => ({ type: 'warning', message, detail, buttons: [no, si, t('{b} y no volver a preguntar', { b: si })], defaultId: 0, cancelId: 0, noLink: true })
const respuesta = (k, r) => { if (r === 2) ajustes.setPregunta(k, false); return r > 0 }
// k: cuál de ajustes.PREGUNTAS; no y si: los botones. true si sigue adelante (o si esa pregunta está apagada)
const preguntar = async (win, k, message, detail, no, si) => !ajustes.pregunta(k) || respuesta(k, (win.mostrar?.(), await dialog.showMessageBox(real(win), opciones(message, detail, no, si))).response)
// Un ajuste que se ve al reiniciar (el idioma, las pestañas): se ofrece hacerlo ya. Es la única pregunta (y no la de reiniciar):
// el usuario ya está eligiendo. Al volver, las ventanas se abren solas donde estaban (ventanas.js: reinicio)
const ofrecerReinicio = async (win, message) => (win.mostrar?.(), await dialog.showMessageBox(real(win), { type: 'question', message,
  detail: t('Las ventanas se cierran y vuelven a abrirse donde estaban; lo que no hayas guardado en una página se pierde.'), buttons: [t('Después'), t('Reiniciar ahora')], defaultId: 1, cancelId: 0, noLink: true })).response === 1
const reiniciar = win => preguntar(win, 'reiniciar', t('¿Reiniciar argonauta?'), t('Se cierran todas sus ventanas: lo que no hayas guardado se pierde.'), t('Cancelar'), t('Reiniciar'))

app.on('web-contents-created', (e, w) => w.on('will-prevent-unload', ev => {
  const c = cierres.get(w); clearTimeout(c?.reloj) // respondió: lo que tarde el usuario no cuenta
  let sale = !ajustes.pregunta('cambios')
  if (!sale) {
    const win = ventanaDe(w), o = opciones(t('¿Salir sin guardar?'), t('Puede que los cambios que hiciste en esta página no se guarden.'), t('Quedarse'), t('Salir'))
    win?.mostrar?.(); sale = respuesta('cambios', win ? dialog.showMessageBoxSync(real(win), o) : dialog.showMessageBoxSync(o))
  }
  if (sale) { ev.preventDefault(); c?.esperar() } // preventDefault: ignorar el beforeunload
  else c?.fin(false)
}))

const cerrar = w => new Promise(r => {
  const c = { fin: ok => { clearTimeout(c.reloj); cierres.delete(w); r(ok) }, esperar: () => { c.reloj = setTimeout(() => c.fin(true), T.ESPERA) } }
  cierres.set(w, c); w.once('destroyed', () => c.fin(true)); c.esperar()
  w.close({ waitForBeforeUnload: true })
})

module.exports = { cerrar, preguntar, reiniciar, ofrecerReinicio, T }
