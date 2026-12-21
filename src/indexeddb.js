// El IndexedDB de una página, para las sesiones guardadas (sesiones.js): Firebase, Supabase o MSAL dejan ahí su login. Las dos
// funciones corren en la página (se serializan) y no usan nada de afuera. Lo que JSON no tiene (fechas, bytes, Map…) va marcado
// con $. Lo que no se puede leer (una CryptoKey) o pasa de `max` caracteres por base no se guarda: su nombre va en `falta`.
const volcar = async max => {
  const pide = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }
  const enc = async (v, n = 0) => {
    if (n > 60) throw new Error('hondo') // o circular
    if (v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v) && !Object.is(v, -0))) return v
    if (v === undefined) return { $: 'u' }
    if (typeof v === 'number') return { $: 'n', v: Object.is(v, -0) ? '-0' : String(v) }
    if (typeof v === 'bigint') return { $: 'b', v: String(v) }
    if (Array.isArray(v)) { const l = []; for (const x of v) l.push(await enc(x, n + 1)); return l }
    if (ArrayBuffer.isView(v)) return { $: 't', c: v.constructor.name, v: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) }
    const tipo = Object.prototype.toString.call(v).slice(8, -1)
    if (tipo === 'Date') return { $: 'd', v: v.getTime() }
    if (tipo === 'ArrayBuffer') return { $: 'a', v: b64(new Uint8Array(v)) }
    if (tipo === 'RegExp') return { $: 'r', v: v.source, f: v.flags }
    if (tipo === 'Map') return { $: 'm', v: await enc([...v], n + 1) }
    if (tipo === 'Set') return { $: 's', v: await enc([...v], n + 1) }
    if (tipo === 'Blob' || tipo === 'File') { if (v.size > max) throw new Error('grande'); return { $: 'f', c: tipo, n: v.name, t: v.type, v: b64(new Uint8Array(await v.arrayBuffer())) } }
    if (tipo !== 'Object') throw new Error(tipo) // CryptoKey, handles de archivos…
    const o = []; for (const k of Object.keys(v)) o.push([k, await enc(v[k], n + 1)])
    return Object.hasOwn(v, '$') || Object.hasOwn(v, '__proto__') ? { $: 'o', v: o } : Object.fromEntries(o)
  }
  const bases = [], falta = []
  for (const { name, version } of await indexedDB.databases()) {
    let db
    try {
      const r = indexedDB.open(name); r.onupgradeneeded = () => r.transaction.abort() // la borraron entre medio
      db = await pide(r); const almacenes = []; let suma = 0
      for (const n of db.objectStoreNames) {
        const s = db.transaction(n).objectStore(n), filas = []
        const a = { n, keyPath: s.keyPath, auto: s.autoIncrement, indices: [...s.indexNames].map(i => { const x = s.index(i); return { n: i, keyPath: x.keyPath, unico: x.unique, multi: x.multiEntry } }) }
        // De a tandas, para no traer de golpe una base enorme; se codifican fuera de la transacción (los Blob son asíncronos)
        for (let desde = null; ;) {
          const t = db.transaction(n).objectStore(n), q = desde === null ? null : IDBKeyRange.lowerBound(desde, true)
          const [k, v] = await Promise.all([pide(t.getAllKeys(q, 200)), pide(t.getAll(q, 200))])
          for (let i = 0; i < k.length; i++) { const f = [await enc(k[i]), await enc(v[i])]; suma += JSON.stringify(f).length; if (suma > max) throw new Error('grande'); filas.push(f) }
          if (k.length < 200) break
          desde = k.at(-1)
        }
        almacenes.push({ ...a, filas })
      }
      bases.push({ n: name, version, almacenes })
    } catch { falta.push(name) } finally { db?.close() }
  }
  return { bases, falta }
}

// Deja el IndexedDB como estaba en `bases`. La página tiene sus conexiones abiertas, y borrar una base esperaría a que las cierre: si
// los almacenes son los mismos, se vacían y se llenan. Una base que no estaba queda vacía. Devuelve las que no se pudieron
const poner = async bases => {
  const pide = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('abierta')) })
  const fin = t => new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || new Error('abortada')) })
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
  const dec = v => {
    if (v === null || typeof v !== 'object') return v
    if (Array.isArray(v)) return v.map(dec)
    switch (v.$) {
      case undefined: return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]))
      case 'u': return undefined
      case 'n': return Number(v.v)
      case 'b': return BigInt(v.v)
      case 'd': return new Date(v.v)
      case 'a': return bytes(v.v).buffer
      case 't': { const b = bytes(v.v).buffer; return new ({ DataView, Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array }[v.c])(b) }
      case 'r': return new RegExp(v.v, v.f)
      case 'm': return new Map(dec(v.v))
      case 's': return new Set(dec(v.v))
      case 'f': return v.c === 'File' ? new File([bytes(v.v)], v.n, { type: v.t }) : new Blob([bytes(v.v)], { type: v.t })
      case 'o': return Object.fromEntries(v.v.map(([k, x]) => [k, dec(x)]))
    }
  }
  const forma = l => JSON.stringify(l.map(a => [a.n, a.keyPath, a.auto, a.indices.map(i => [i.n, i.keyPath, i.unico, i.multi])]).sort())
  const falta = [], hay = new Set((await indexedDB.databases()).map(b => b.name))
  const abrir = (n, version, crear) => { const r = indexedDB.open(n, version); r.onupgradeneeded = () => crear ? crear(r.result) : r.transaction.abort(); return pide(r) }
  const crear = b => abrir(b.n, b.version, db => { for (const a of b.almacenes) { const s = db.createObjectStore(a.n, { keyPath: a.keyPath, autoIncrement: a.auto }); for (const i of a.indices) s.createIndex(i.n, i.keyPath, { unique: i.unico, multiEntry: i.multi }) } })
  for (const b of [...bases, ...[...hay].filter(n => !bases.some(b => b.n === n)).map(n => ({ n, almacenes: null }))]) {
    let db
    try {
      if (hay.has(b.n)) {
        db = await abrir(b.n)
        if (b.almacenes && db.objectStoreNames.length) {
          const t = db.transaction([...db.objectStoreNames]), suya = [...db.objectStoreNames].map(n => { const s = t.objectStore(n); return { n, keyPath: s.keyPath, auto: s.autoIncrement, indices: [...s.indexNames].map(i => { const x = s.index(i); return { n: i, keyPath: x.keyPath, unico: x.unique, multi: x.multiEntry } }) } })
          if (db.version !== b.version || forma(suya) !== forma(b.almacenes)) { db.close(); await pide(indexedDB.deleteDatabase(b.n)); db = await crear(b) }
        } else if (b.almacenes) { db.close(); await pide(indexedDB.deleteDatabase(b.n)); db = await crear(b) }
      } else db = await crear(b)
      const nombres = [...db.objectStoreNames]; if (!nombres.length) continue
      const t = db.transaction(nombres, 'readwrite'), listo = fin(t)
      for (const n of nombres) {
        const s = t.objectStore(n); s.clear()
        for (const [k, v] of b.almacenes?.find(a => a.n === n)?.filas || []) s.keyPath === null ? s.put(dec(v), dec(k)) : s.put(dec(v))
      }
      await listo
    } catch { falta.push(b.n) } finally { db?.close() }
  }
  return falta
}

const MAX = 8 << 20 // por base: lo de un login es poco; una caché enorme no va en un JSON
const conTope = p => Promise.race([p, new Promise((ok, no) => setTimeout(() => no(new Error('IndexedDB')), 15000))])
module.exports = {
  leer: wc => conTope(wc.executeJavaScript(`(${volcar})(${MAX})`)).catch(() => ({ bases: [], falta: ['IndexedDB'] })),
  escribir: (wc, bases) => conTope(wc.executeJavaScript(`(${poner})(${JSON.stringify(bases)})`)).catch(() => ['IndexedDB']),
}
