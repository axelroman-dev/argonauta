// Códigos de verificación (TOTP, RFC 6238) a partir del secreto que guarda el gestor de contraseñas (gestores.js): el secreto en
// base32, una dirección otpauth://totp/…?secret=…&algorithm=…&digits=…&period=… o steam://SECRETO (Steam Guard: 5 caracteres).
// Se calculan en main: el secreto no llega a la página, solo el código que el usuario elige.
const crypto = require('crypto')

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', STEAM = '23456789BCDFGHJKMNPQRTVWXY'
const base32 = s => {
  let bits = 0, v = 0; const out = []
  for (const c of s.toUpperCase().replace(/[\s=-]/g, '')) {
    const i = B32.indexOf(c); if (i < 0) throw new Error('base32')
    v = (v << 5) | i; bits += 5
    if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8 }
  }
  return Buffer.from(out)
}
// { clave, algo, digitos, periodo, steam } o null si no se entiende
const leer = s => {
  s = String(s || '').trim(); if (!s) return null
  try {
    if (/^steam:\/\//i.test(s)) return { clave: base32(s.slice(8)), algo: 'sha1', digitos: 5, periodo: 30, steam: true }
    if (/^otpauth:\/\//i.test(s)) {
      const u = new URL(s), q = u.searchParams; if (u.host.toLowerCase() !== 'totp') return null
      const algo = (q.get('algorithm') || 'SHA1').toLowerCase().replace('-', ''), digitos = +q.get('digits') || 6, periodo = +q.get('period') || 30
      if (!['sha1', 'sha256', 'sha512'].includes(algo) || digitos < 4 || digitos > 10 || periodo < 1) return null
      const steam = q.get('encoder') === 'steam'
      return { clave: base32(q.get('secret') || ''), algo, digitos: steam ? 5 : digitos, periodo, steam }
    }
    return { clave: base32(s), algo: 'sha1', digitos: 6, periodo: 30, steam: false }
  } catch { return null }
}
// { codigo, resta (segundos que le quedan) } o null
const codigo = (s, ahora = Date.now()) => {
  const o = leer(s); if (!o || !o.clave.length) return null
  const n = Math.floor(ahora / 1000 / o.periodo), b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n))
  const h = crypto.createHmac(o.algo, o.clave).update(b).digest(), off = h[h.length - 1] & 15
  let x = h.readUInt32BE(off) & 0x7fffffff, c = ''
  if (o.steam) for (let i = 0; i < 5; i++) { c += STEAM[x % STEAM.length]; x = Math.floor(x / STEAM.length) }
  else c = String(x % 10 ** o.digitos).padStart(o.digitos, '0')
  return { codigo: c, resta: o.periodo - Math.floor(ahora / 1000) % o.periodo }
}

module.exports = { leer, codigo }
