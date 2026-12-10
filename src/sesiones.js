// Sesiones guardadas: ~/.config/argonauta/sesiones.json, { "host:puerto": { nombre: { cookies, local, session, fecha } } }.
// Ctrl+Alt+U: guardar la sesión actual de un sitio con un nombre («admin», «vendedor») y volver a ella después sin
// iniciar sesión. Se guardan las cookies que el navegador mandaría a ese origen (también las HttpOnly), y el
// localStorage y el sessionStorage de la página. No IndexedDB. Con permisos 600: llevan tokens.
const path = require('path')
const { DIR, readJson, writeJson } = require('./comun')

const SESIONES = path.join(DIR, 'sesiones.json')
const key = u => new URL(u).host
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
  const st = JSON.parse(await wc.executeJavaScript(DUMP))
  const a = readJson(SESIONES); if (a.err) throw new Error(a.err) // un JSON roto no se sobrescribe
  const k = key(u); a.all[k] = { ...a.all[k], [name]: { cookies: list, ...st, fecha: new Date().toISOString() } }
  writeJson(SESIONES, a.all, 0o600)
  return list.length
}

// Reemplaza la sesión del sitio por la guardada: borra sus cookies y pone las de entonces; después, los storages
const load = async (wc, ses, u, name) => {
  const s = all()[key(u)]?.[name]; if (!s) throw new Error(`no hay una sesión «${name}»`)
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
    }).catch(e => console.error(`argonauta: la cookie ${c.name} no se pudo restaurar: ${e.message}`))
  }
  await wc.executeJavaScript(LOAD({ local: s.local || [], session: s.session || [] }))
}

const remove = (u, name) => {
  const a = readJson(SESIONES); if (a.err) return
  const k = key(u); if (!a.all[k]) return
  delete a.all[k][name]; if (!Object.keys(a.all[k]).length) delete a.all[k]
  writeJson(SESIONES, a.all, 0o600)
}

module.exports = { SESIONES, listFor, save, load, remove }
