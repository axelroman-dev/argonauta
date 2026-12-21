// Sesiones guardadas: ~/.config/argonauta/sesiones.json, { "host:puerto": { nombre: { cookies, local, session, idb, fecha } } }.
// Ctrl+Alt+U: guardar la sesión actual de un sitio con un nombre («admin», «vendedor») y volver a ella después sin
// iniciar sesión. Se guardan las cookies que el navegador mandaría a ese origen (también las HttpOnly), y el
// localStorage, el sessionStorage y el IndexedDB (indexeddb.js) de la página. Con permisos 600: llevan tokens.
const path = require('path')
const { t } = require('./idioma')
const { readJson, writeJson, porPerfil } = require('./comun'), indexeddb = require('./indexeddb')

const key = u => new URL(u).host
module.exports = porPerfil(dir => { // de un perfil (sus cookies son de ese perfil): sesiones.json en su carpeta
const SESIONES = path.join(dir, 'sesiones.json')
const all = () => readJson(SESIONES).all || {}
const listFor = u => { try { return Object.keys(all()[key(u)] || {}) } catch { return [] } }

// Lo que sabe la página de sí misma: sus dos storages (en la página, serializados)
const DUMP = 'JSON.stringify({ local: Object.entries(localStorage), session: Object.entries(sessionStorage) })'
const LOAD = s => `(() => { const s = ${JSON.stringify(s)}
  localStorage.clear(); sessionStorage.clear()
  for (const [k, v] of s.local) localStorage.setItem(k, v)
  for (const [k, v] of s.session) sessionStorage.setItem(k, v) })()`

const save = async (wc, ses, u, name) => {
  const { origin } = new URL(u)
  const cookies = (await ses.cookies.get({ url: origin + '/' })).concat(await ses.cookies.get({ url: u })) // las de la ruta también
  const seen = new Set(), list = cookies.filter(c => { const id = `${c.domain}|${c.path}|${c.name}`; return !seen.has(id) && seen.add(id) })
  const st = JSON.parse(await wc.executeJavaScript(DUMP)), idb = await indexeddb.leer(wc)
  const a = readJson(SESIONES); if (a.err) throw new Error(a.err) // un JSON roto no se sobrescribe
  const k = key(u); a.all[k] = { ...a.all[k], [name]: { cookies: list, ...st, idb: idb.bases, fecha: new Date().toISOString() } }
  writeJson(SESIONES, a.all, 0o600)
  return { cookies: list.length, falta: idb.falta }
}

// Reemplaza la sesión del sitio por la guardada: borra sus cookies y pone las de entonces; después, los storages
const load = async (wc, ses, u, name) => {
  const s = all()[key(u)]?.[name]; if (!s) throw new Error(t('no hay una sesión «{n}»', { n: name }))
  const { origin, hostname } = new URL(u)
  for (const c of await ses.cookies.get({ url: origin + '/' })) // las que se mandarían a este sitio
    await ses.cookies.remove(`${c.secure ? 'https' : 'http'}://${c.domain.replace(/^\./, '')}${c.path}`, c.name).catch(() => {})
  for (const c of s.cookies) {
    const host = c.domain ? c.domain.replace(/^\./, '') : hostname
    await ses.cookies.set({
      url: `${c.secure ? 'https' : new URL(u).protocol.slice(0, -1)}://${host}${c.path || '/'}`, name: c.name, value: c.value,
      ...(c.hostOnly ? {} : { domain: c.domain }), path: c.path, secure: c.secure, httpOnly: c.httpOnly,
      ...(c.expirationDate && !c.session ? { expirationDate: c.expirationDate } : {}),
      ...(c.sameSite && c.sameSite !== 'unspecified' ? { sameSite: c.sameSite } : {}),
    }).catch(e => console.error(t('argonauta: la cookie {c} no se pudo restaurar: {e}', { c: c.name, e: e.message })))
  }
  const falta = Array.isArray(s.idb) ? await indexeddb.escribir(wc, s.idb) : [] // las guardadas antes de esto no lo tienen: no se toca
  await wc.executeJavaScript(LOAD({ local: s.local || [], session: s.session || [] }))
  return falta
}

// Para Ajustes › Sesiones: por host, cada sesión con su fecha y cuántas cookies tiene (sin los valores: llevan tokens)
const summary = () => {
  const { all: a, err } = readJson(SESIONES), out = {}
  for (const [h, l] of Object.entries(a)) if (l && typeof l === 'object')
    out[h] = Object.entries(l).map(([n, s]) => ({ n, fecha: s?.fecha || '', cookies: s?.cookies?.length || 0, storage: (s?.local?.length || 0) + (s?.session?.length || 0) + (s?.idb || []).reduce((n, b) => n + b.almacenes.reduce((m, a) => m + a.filas.length, 0), 0) }))
  return { all: out, err }
}
const edit = (h, f) => { // cambia las sesiones de un host (h: «host:puerto»): f devuelve las nuevas; un JSON roto no se toca
  const a = readJson(SESIONES); if (a.err) throw new Error(a.err)
  if (!a.all[h]) return
  a.all[h] = f(a.all[h]); if (!Object.keys(a.all[h]).length) delete a.all[h]
  writeJson(SESIONES, a.all, 0o600)
}
const remove = (h, name) => edit(h, l => { delete l[name]; return l })
const rename = (h, from, to) => edit(h, l => { // en el mismo lugar de la lista
  if (!l[from]) throw new Error(t('no hay una sesión «{n}»', { n: from }))
  if (from !== to && l[to]) throw new Error(t('ya hay una sesión «{n}»', { n: to }))
  return Object.fromEntries(Object.entries(l).map(([k, v]) => [k === from ? to : k, v]))
})

return { SESIONES, key, listFor, save, load, remove, rename, summary }
})
