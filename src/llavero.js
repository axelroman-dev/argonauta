// El llavero del sistema (safeStorage: GNOME Keyring, KWallet, el de Windows o el de macOS), si es de verdad: en Linux, basic_text es una
// clave fija (no protege nada). Fuera de Electron, o antes de app.whenReady, ninguno. Lo usan las contraseñas de argonauta
// (gestor-propio.js: la clave de la bóveda) y el sync (sync.js: la clave de cada repo y la cuenta del servidor).
// ARGONAUTA_LLAVERO, solo para las pruebas: 'prueba' (uno falso que funciona, también en la CLI) o 'no' (sin llavero), igual en todos lados.
// → { cifrar(Buffer) → texto, descifrar(texto) → Buffer } o null
const crypto = require('crypto')

const PRUEBA = crypto.createHash('sha256').update('argonauta-llavero-de-prueba').digest()
const falso = {
  cifrar: b => {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', PRUEBA, iv); c.setAAD(Buffer.from('llavero'))
    const ct = Buffer.concat([c.update(JSON.stringify(b.toString('base64')), 'utf8'), c.final()])
    return JSON.stringify({ iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') })
  },
  descifrar: x => {
    const s = JSON.parse(x), c = crypto.createDecipheriv('aes-256-gcm', PRUEBA, Buffer.from(s.iv, 'base64')); c.setAAD(Buffer.from('llavero')); c.setAuthTag(Buffer.from(s.tag, 'base64'))
    return Buffer.from(JSON.parse(Buffer.concat([c.update(Buffer.from(s.ct, 'base64')), c.final()]).toString('utf8')), 'base64')
  },
}

module.exports = () => {
  if (process.env.ARGONAUTA_LLAVERO === 'no') return null
  if (process.env.ARGONAUTA_LLAVERO === 'prueba') return falso
  let s; try { s = require('electron').safeStorage } catch { return null }
  try {
    if (!s?.isEncryptionAvailable()) return null
    if (process.platform === 'linux' && ['basic_text', 'unknown'].includes(s.getSelectedStorageBackend())) return null
  } catch { return null }
  return { cifrar: b => s.encryptString(b.toString('base64')).toString('base64'), descifrar: x => Buffer.from(s.decryptString(Buffer.from(x, 'base64')), 'base64') }
}
