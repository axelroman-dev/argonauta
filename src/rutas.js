// Lo que cambia entre Linux y Windows, sin Electron (lo usan también los comandos que corren con bun/node).
const os = require('os'), path = require('path'), crypto = require('crypto')

const WIN = process.platform === 'win32'
// La carpeta de configuración: ~/.config/argonauta, o %APPDATA%\argonauta en Windows (la de app.getPath('appData'))
const CFG = () => path.join(process.env.ARGONAUTA_APPDATA || (WIN ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')), 'argonauta')
// Por dónde le habla otra instancia al dueño de un perfil: un socket en el directorio del perfil, o en Windows un named
// pipe (no pueden estar en una carpeta) con un nombre sacado de esa ruta
const sockPath = d => WIN ? `\\\\.\\pipe\\argonauta-${crypto.createHash('sha1').update(path.resolve(d).toLowerCase()).digest('hex').slice(0, 16)}`
  : path.join(d, 'argonauta.sock')
// ¿Sigue ese proceso? (de otro usuario, también)
const vivo = pid => { try { return process.kill(pid, 0) } catch (e) { return e.code === 'EPERM' } }

module.exports = { WIN, CFG, sockPath, vivo }
