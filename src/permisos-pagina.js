// Corre en cada página (preload de las sesiones que conecta permisos.js). Electron no sabe decir que un permiso «se va a
// preguntar»: solo sí o no. Con un sí sin decidir, Google Meet creía tener ya la cámara y el micrófono, y como sus nombres
// llegan vacíos hasta permitirlos, decía que no había dispositivos y no los pedía nunca. Aquí las páginas https reciben
// 'prompt' en navigator.permissions.query y 'default' en Notification.permission, y el aviso (change) cuando se decide.
// Solo cambia lo que se contesta: permitir o no lo sigue decidiendo permisos.js. No corre en los marcos (iframes).
const { contextBridge, ipcRenderer } = require('electron')

if (location.protocol === 'https:') contextBridge.executeInMainWorld({
  func: (pedir, alCambiar) => { // en el mundo de la página; pedir(nombre) -> 'prompt' | 'granted' | 'denied' | null (lo de Chromium)
    if (!window.PermissionStatus || !window.Permissions) return
    const dichos = new WeakMap(), query = Permissions.prototype.query, st = Object.getOwnPropertyDescriptor(PermissionStatus.prototype, 'state')
    let vivos = [], noti = null
    Object.defineProperty(PermissionStatus.prototype, 'state', { ...st, get() { return dichos.get(this) ?? st.get.call(this) } })
    Permissions.prototype.query = async function (d) {
      const s = await query.call(this, d), n = String(d.name), v = await pedir(n)
      if (v) { dichos.set(s, v); vivos = vivos.filter(x => x[1].deref()); vivos.push([n, new WeakRef(s)]) }
      return s
    }
    const N = window.Notification, np = N && Object.getOwnPropertyDescriptor(N, 'permission')
    if (np?.get) Object.defineProperty(N, 'permission', { ...np, get() { const r = np.get.call(N); return r === 'granted' || noti === 'denied' ? r : 'default' } })
    const leerNoti = () => pedir('notifications').then(v => { noti = v })
    leerNoti()
    alCambiar(async () => {
      leerNoti()
      for (const [n, r] of vivos) {
        const s = r.deref(), v = s && await pedir(n)
        if (v && v !== dichos.get(s)) { dichos.set(s, v); s.dispatchEvent(new Event('change')) }
      }
    })
  },
  args: [n => ipcRenderer.invoke('arg:permiso', n), f => { ipcRenderer.on('arg:permiso', () => f()) }],
})
