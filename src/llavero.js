// El llavero del sistema (safeStorage: GNOME Keyring, KWallet, el de Windows o el de macOS), si es de verdad: en Linux, basic_text es una
// clave fija (no protege nada). Fuera de Electron, o antes de app.whenReady, ninguno. Lo usan las contraseñas de argonauta
// (gestor-propio.js: la clave de la bóveda) y el sync (sync.js: la clave de cada repo y la cuenta del servidor).
// ARGONAUTA_LLAVERO, solo para las pruebas: 'prueba' (uno falso que funciona, también en la CLI) o 'no' (sin llavero), igual en todos lados.
// → { cifrar(Buffer) → Promise<texto>, descifrar(texto) → Promise<Buffer> } o null
const crypto = require('crypto')

const PRUEBA = crypto.createHash('sha256').update('argonauta-llavero-de-prueba').digest()
const falso = { // asíncrono como el de verdad
  cifrar: async b => {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', PRUEBA, iv); c.setAAD(Buffer.from('llavero'))
    const ct = Buffer.concat([c.update(JSON.stringify(b.toString('base64')), 'utf8'), c.final()])
    return JSON.stringify({ iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') })
  },
  descifrar: async x => {
    const s = JSON.parse(x), c = crypto.createDecipheriv('aes-256-gcm', PRUEBA, Buffer.from(s.iv, 'base64')); c.setAAD(Buffer.from('llavero')); c.setAuthTag(Buffer.from(s.tag, 'base64'))
    return Buffer.from(JSON.parse(Buffer.concat([c.update(Buffer.from(s.ct, 'base64')), c.final()]).toString('utf8')), 'base64')
  },
}

// Windows: safeStorage no usa un llavero aparte. Chromium crea una clave al azar, la protege con DPAPI (la de tu usuario de Windows) y
// la deja en el Local State de userData, que argonauta pone en una carpeta temporal por proceso: cada arranque traía otra clave y lo
// cifrado en la sesión anterior no se abría («el llavero del sistema no abre servidor.cuenta»; también la bóveda). Se guarda su os_crypt
// en la configuración (llavero-windows.json, sin sync: sigue protegida por DPAPI) y se pone en el Local State nuevo antes de que
// arranque Chromium. Chromium escribe Local State unos segundos después de arrancar: se mira un rato, y si cambió la clave (la
// guardada no se pudo abrir con DPAPI: otro usuario, otra máquina), se guarda la nueva. Da una promesa que se cumple al tenerla guardada.
const fijar = (tmp, dir) => {
  if (process.platform !== 'win32') return Promise.resolve()
  const fs = require('fs'), path = require('path'), F = path.join(dir, 'llavero-windows.json'), LS = path.join(tmp, 'Local State')
  const leer = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
  let guardada = leer(F)?.os_crypt
  if (guardada?.encrypted_key && !fs.existsSync(LS)) try { fs.writeFileSync(LS, JSON.stringify({ os_crypt: guardada })) } catch {}
  return new Promise(listo => {
    let n = 0
    const mirar = () => {
      const k = leer(LS)?.os_crypt
      if (k?.encrypted_key && k.encrypted_key !== guardada?.encrypted_key) try {
        fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(F + '.tmp', JSON.stringify({ os_crypt: k }), { mode: 0o600 }); fs.renameSync(F + '.tmp', F); guardada = k
      } catch {}
      if (k?.encrypted_key && k.encrypted_key === guardada?.encrypted_key) listo()
      if (++n < 40) setTimeout(mirar, 3000).unref() // 2 minutos
    }
    mirar()
  })
}

module.exports = () => {
  if (process.env.ARGONAUTA_LLAVERO === 'no') return null
  if (process.env.ARGONAUTA_LLAVERO === 'prueba') return falso
  let s, app; try { ({ safeStorage: s, app } = require('electron')) } catch { return null }
  // Con las funciones asíncronas: las de siempre (encryptString, isEncryptionAvailable) están obsoletas desde Electron 45 y avisan en la
  // consola. Las asíncronas abren lo cifrado con las de antes, con la misma clave (probado en Windows). Si el llavero no responde, cifrar
  // o descifrar fallan y quien llama lo trata como «no lo abre»
  try {
    if (!s || !app?.isReady()) return null
    if (process.platform === 'linux' && ['basic_text', 'unknown'].includes(s.getSelectedStorageBackend())) return null
  } catch { return null }
  return {
    cifrar: async b => (await s.encryptStringAsync(b.toString('base64'))).toString('base64'),
    descifrar: async x => Buffer.from((await s.decryptStringAsync(Buffer.from(x, 'base64'))).result, 'base64'),
  }
}
module.exports.fijar = fijar
