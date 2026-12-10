// Vistas internas: los HTML de src/vistas, como data: URLs. Avisan a main con console.log('arg:…'): no hay preload ni IPC.
const fs = require('fs'), path = require('path')
const { KEYS } = require('./teclas'), { esc } = require('./comun')

const read = n => fs.readFileSync(path.join(__dirname, 'vistas', n + '.html'), 'utf8').replace(/^<!--[\s\S]*?-->\s*/, '') // sin el comentario inicial
const data = html => 'data:text/html;charset=utf-8,' + encodeURIComponent(html)

const TITLE = data(read('titulo')), BAR = data(read('barra')), FIND = data(read('buscar')), AUTH = data(read('auth'))
const CREDS = data(read('credenciales')), EXTV = data(read('extensiones'))
const HELP = data(read('ayuda').replace('<!--teclas-->', KEYS.map(([k, d]) => `<tr><td>${esc(k)}<td>${esc(d)}`).join('')))

// Página de error propia (Electron, a diferencia de Chrome, deja la vista en blanco). Ctrl+R reintenta la URL original.
const ERROR = read('error')
const errorPage = (url, titulo, motivo, detalle) => {
  const v = { url, titulo, motivo, detalle }
  return data(ERROR.replace(/\{\{(\w+)\}\}/g, (x, k) => esc(v[k])))
}
const WHY = {
  [-105]: 'Ese host no existe. Revisa que esté bien escrito.',
  [-102]: 'Nadie responde en esa dirección. ¿Está levantado el servidor?',
  [-106]: 'No hay conexión a internet.',
  [-118]: 'El servidor tardó demasiado en responder.',
  [-100]: 'El servidor cerró la conexión.',
  [-101]: 'Se cortó la conexión.',
  [-109]: 'No se puede llegar a esa dirección.',
}
const why = code => WHY[code] || (code <= -200 && code > -300 ? 'El certificado del sitio no es válido.' : 'Falló la carga.')

module.exports = { TITLE, HELP, BAR, FIND, AUTH, CREDS, EXTV, errorPage, why }
