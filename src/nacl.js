// NaCl box (crypto_box: X25519 + XSalsa20-Poly1305), el cifrado del protocolo de KeePassXC-Browser (keepassxc.js). Node trae X25519
// pero no XSalsa20 ni Poly1305, y no se suman dependencias: escrito a mano, como lo especifica NaCl, y probado contra libsodium
// (pruebas.js, con vectores sacados de libsodium). Mensajes chicos (JSON de un login): la claridad importa más que la velocidad.
const crypto = require('crypto')

const rotl = (v, c) => (v << c) | (v >>> (32 - c))
// Las 20 vueltas de Salsa20 sobre 16 palabras; con sumar, el bloque de Salsa20; sin sumar (y tomando 8 palabras), HSalsa20
const vueltas = x => {
  for (let i = 0; i < 20; i += 2) {
    x[4] ^= rotl(x[0] + x[12], 7); x[8] ^= rotl(x[4] + x[0], 9); x[12] ^= rotl(x[8] + x[4], 13); x[0] ^= rotl(x[12] + x[8], 18)
    x[9] ^= rotl(x[5] + x[1], 7); x[13] ^= rotl(x[9] + x[5], 9); x[1] ^= rotl(x[13] + x[9], 13); x[5] ^= rotl(x[1] + x[13], 18)
    x[14] ^= rotl(x[10] + x[6], 7); x[2] ^= rotl(x[14] + x[10], 9); x[6] ^= rotl(x[2] + x[14], 13); x[10] ^= rotl(x[6] + x[2], 18)
    x[3] ^= rotl(x[15] + x[11], 7); x[7] ^= rotl(x[3] + x[15], 9); x[11] ^= rotl(x[7] + x[3], 13); x[15] ^= rotl(x[11] + x[7], 18)
    x[1] ^= rotl(x[0] + x[3], 7); x[2] ^= rotl(x[1] + x[0], 9); x[3] ^= rotl(x[2] + x[1], 13); x[0] ^= rotl(x[3] + x[2], 18)
    x[6] ^= rotl(x[5] + x[4], 7); x[7] ^= rotl(x[6] + x[5], 9); x[4] ^= rotl(x[7] + x[6], 13); x[5] ^= rotl(x[4] + x[7], 18)
    x[11] ^= rotl(x[10] + x[9], 7); x[8] ^= rotl(x[11] + x[10], 9); x[9] ^= rotl(x[8] + x[11], 13); x[10] ^= rotl(x[9] + x[8], 18)
    x[12] ^= rotl(x[15] + x[14], 7); x[13] ^= rotl(x[12] + x[15], 9); x[14] ^= rotl(x[13] + x[12], 13); x[15] ^= rotl(x[14] + x[13], 18)
  }
  return x
}
const SIGMA = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574] // «expand 32-byte k»
const estado = (k, n16) => { // k: 32 bytes; n16: 16 bytes (nonce y contador en Salsa20, la entrada en HSalsa20)
  const s = new Uint32Array(16)
  s[0] = SIGMA[0]; s[5] = SIGMA[1]; s[10] = SIGMA[2]; s[15] = SIGMA[3]
  for (let i = 0; i < 4; i++) { s[1 + i] = k.readUInt32LE(i * 4); s[11 + i] = k.readUInt32LE(16 + i * 4); s[6 + i] = n16.readUInt32LE(i * 4) }
  return s
}
const hsalsa20 = (k, n16) => {
  const x = vueltas(estado(k, n16)), o = Buffer.alloc(32)
  ;[0, 5, 10, 15, 6, 7, 8, 9].forEach((j, i) => o.writeUInt32LE(x[j] >>> 0, i * 4))
  return o
}
// El flujo de Salsa20 (n8: 8 bytes de nonce), largo bytes
const salsa20 = (k, n8, largo) => {
  const o = Buffer.alloc(Math.ceil(largo / 64) * 64), n16 = Buffer.alloc(16); n8.copy(n16)
  for (let b = 0; b * 64 < largo; b++) {
    n16.writeUInt32LE(b >>> 0, 8); n16.writeUInt32LE(Math.floor(b / 2 ** 32), 12)
    const s = estado(k, n16), x = vueltas(Uint32Array.from(s))
    for (let i = 0; i < 16; i++) o.writeUInt32LE((x[i] + s[i]) >>> 0, b * 64 + i * 4)
  }
  return o.subarray(0, largo)
}
// Poly1305 (RFC 8439), con BigInt
const P1305 = (1n << 130n) - 5n
const le = b => { let n = 0n; for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i]); return n }
const poly1305 = (clave, m) => {
  const r = le(clave.subarray(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn, s = le(clave.subarray(16, 32))
  let a = 0n
  for (let i = 0; i < m.length; i += 16) { const c = m.subarray(i, i + 16); a = ((a + le(c) + (1n << BigInt(8 * c.length))) * r) % P1305 }
  a = (a + s) & ((1n << 128n) - 1n)
  const o = Buffer.alloc(16); for (let i = 0; i < 16; i++) { o[i] = Number(a & 0xffn); a >>= 8n }
  return o
}
// crypto_secretbox (XSalsa20-Poly1305): el resultado es la etiqueta (16 bytes) y el cifrado
const secretbox = (m, n, k) => {
  const sub = hsalsa20(k, n.subarray(0, 16)), flujo = salsa20(sub, n.subarray(16, 24), 32 + m.length)
  const c = Buffer.alloc(m.length); for (let i = 0; i < m.length; i++) c[i] = m[i] ^ flujo[32 + i]
  return Buffer.concat([poly1305(flujo.subarray(0, 32), c), c])
}
const secretboxAbrir = (bc, n, k) => { // null si la etiqueta no coincide
  if (bc.length < 16) return null
  const sub = hsalsa20(k, n.subarray(0, 16)), c = bc.subarray(16), flujo = salsa20(sub, n.subarray(16, 24), 32 + c.length)
  if (!crypto.timingSafeEqual(poly1305(flujo.subarray(0, 32), c), bc.subarray(0, 16))) return null
  const m = Buffer.alloc(c.length); for (let i = 0; i < c.length; i++) m[i] = c[i] ^ flujo[32 + i]
  return m
}
// X25519 con las claves crudas (32 bytes), por JWK
const b64u = b => Buffer.from(b).toString('base64url')
const privada = sk => crypto.createPrivateKey({ key: { kty: 'OKP', crv: 'X25519', d: b64u(sk), x: b64u(publica(sk)) }, format: 'jwk' })
function publica(sk) { // la pública de una privada: la privada sola alcanza (el JWK con solo d no se acepta: se arma por PKCS#8)
  const der = Buffer.concat([Buffer.from('302e020100300506032b656e04220420', 'hex'), Buffer.from(sk)])
  return Buffer.from(crypto.createPublicKey(crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).export({ format: 'jwk' }).x, 'base64url')
}
const pares = () => { const sk = crypto.randomBytes(32); return { publica: publica(sk), privada: sk } }
// crypto_box_beforenm: HSalsa20 del secreto compartido
const compartida = (pk, sk) => hsalsa20(crypto.diffieHellman({ privateKey: privada(sk), publicKey: crypto.createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: b64u(pk) }, format: 'jwk' }) }), Buffer.alloc(16))
const box = (m, n, pk, sk) => secretbox(Buffer.from(m), Buffer.from(n), compartida(Buffer.from(pk), Buffer.from(sk)))
const boxAbrir = (c, n, pk, sk) => secretboxAbrir(Buffer.from(c), Buffer.from(n), compartida(Buffer.from(pk), Buffer.from(sk)))
// sodium_increment: el nonce como número little-endian, más uno (KeePassXC contesta con el nonce de la pregunta incrementado)
const incrementar = n => { const o = Buffer.from(n); for (let i = 0, c = 1; i < o.length && c; i++) { c += o[i]; o[i] = c & 0xff; c >>= 8 } return o }

module.exports = { box, boxAbrir, pares, publica, incrementar, secretbox, secretboxAbrir, hsalsa20, poly1305 }
