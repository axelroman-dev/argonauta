// Corre en cada página (preload de las sesiones de perfiles.js): Electron no tiene prompt(), lanza un error. Aquí lo contesta la
// tarjeta de argonauta (dialogo.js); la página queda detenida mientras tanto, como en cualquier navegador. No corre en los iframes.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.executeInMainWorld({
  func: pedir => { window.prompt = function prompt(texto = '', valor = '') { return pedir(String(texto), String(valor)) } },
  args: [(texto, valor) => ipcRenderer.sendSync('arg:prompt', texto, valor)],
})
