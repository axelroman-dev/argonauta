// Extensiones (argo --instalar react, o Ajustes › Extensiones): las de ~/.config/argonauta/extensiones, en todas las sesiones.
// Las páginas esperan a que carguen (ready), para que el hook de React DevTools esté desde la primera carga.
const { WebContentsView } = require('electron')
const { t } = require('./idioma')
const fs = require('fs'), path = require('path')
const { DIR, wait } = require('./comun'), ajustes = require('./ajustes'), { CATALOGO, STORE, storeId, crx } = require('./crx')

const EXTS = path.join(DIR, 'extensiones')
const loading = new WeakMap() // sesión -> promesa de su carga
const sessions = new Set() // todas las sesiones con extensiones, para aplicar los cambios del gestor en caliente

// Como mucho 4 s: si una extensión o la navegación de calentamiento no terminan (pasó en Windows con una sesión nueva,
// la de una ventana aislada), la página carga igual, sin quedar en blanco
const step = new WeakMap() // sesión -> en qué va su carga (para el aviso si se pasa)
const ready = s => !loading.has(s) ? Promise.resolve() : Promise.race([loading.get(s), wait(4000).then(() => {
  if (step.get(s) !== 'listo') console.error(t('argonauta: las extensiones no terminaron de cargar en 4 s ({p}): la página carga igual', { p: step.get(s) }))
})])
const off = () => new Set(ajustes.prefs.extensiones?.desactivadas || []) // en ajustes.json, desde el gestor (Ctrl+Shift+K)
const setOff = o => ajustes.save({ extensiones: { ...ajustes.prefs.extensiones, desactivadas: [...o] } })
const extDirs = () => { try { return fs.readdirSync(EXTS).filter(d => fs.existsSync(path.join(EXTS, d, 'manifest.json'))) } catch { return [] } }

const loadExts = s => { // una vez por sesión (desde guard): las activas
  sessions.add(s)
  const o = off(), names = extDirs().filter(d => !o.has(d))
  if (names.length) loading.set(s, loadInto(s, names).catch(e => console.error(t('argonauta: extensión {d}: {e}', { d: names.join(', '), e: e.message })))
    .finally(() => step.set(s, 'listo')))
}

const loadInto = async (s, names) => { // carga y espera a sus service workers
  const before = new Set(Object.values(s.serviceWorkers.getAllRunning()).map(w => w.scope))
  for (const d of names) {
    step.set(s, `loadExtension ${d}`)
    await s.extensions.loadExtension(path.join(EXTS, d), { allowFileAccess: true }).catch(e => console.error(t('argonauta: extensión {d}: {e}', { d, e: e.message })))
  }
  // Sus service workers arrancan con la primera navegación de la sesión y recién ahí registran sus scripts (el hook de
  // React DevTools): una navegación de calentamiento, para que la primera página ya los tenga. Solo se espera a los nuevos.
  const want = s.extensions.getAllExtensions().filter(e => e.manifest.background?.service_worker && names.includes(path.basename(e.path)))
    .map(e => e.url).filter(u => ![...before].some(x => x.startsWith(u)))
  if (!want.length) return
  step.set(s, 'calentamiento')
  const warm = new WebContentsView({ webPreferences: { session: s } })
  await Promise.race([warm.webContents.loadURL('about:blank').catch(() => {}), wait(3000)])
  step.set(s, 'service workers')
  for (let i = 0; i < 60; i++) {
    const up = Object.values(s.serviceWorkers.getAllRunning()).map(w => w.scope)
    if (want.every(u => up.some(x => x.startsWith(u)))) break
    await wait(50)
  }
  warm.webContents.close()
  await wait(100)
}

const unload = (s, d) => {
  for (const e of s.extensions.getAllExtensions()) if (path.resolve(e.path) === path.join(EXTS, d)) s.extensions.removeExtension(e.id)
}

// Gestor (Ajustes › Extensiones, Ctrl+Shift+K): lista y operaciones, aplicadas en caliente.
const extInfo = d => { // nombre y versión del manifest (con __MSG_x__ resueltos desde _locales)
  const dir = path.join(EXTS, d), m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
  let msgs = {}
  try { msgs = JSON.parse(fs.readFileSync(path.join(dir, '_locales', m.default_locale || 'en', 'messages.json'), 'utf8')) } catch {}
  const loc = v => String(v ?? '').replace(/^__MSG_(\w+)__$/, (x, k) => Object.entries(msgs).find(([n]) => n.toLowerCase() === k.toLowerCase())?.[1].message ?? x)
  return { dir: d, name: loc(m.name) || d, version: m.version || '', desc: loc(m.description), on: !off().has(d), store: !!storeId(d) }
}
// Las del catálogo que no están instaladas (por su clave o por su id)
const catalogo = () => { const h = new Set(extDirs()); return CATALOGO.filter(([k, id]) => !h.has(k) && !h.has(id)).map(([k, , n, d]) => ({ k, n, d })) }
const extList = () => extDirs().map(d => { try { return extInfo(d) } catch { return null } }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name))

const extOp = async ({ op, dir, on }) => { // toggle, remove, install o update; devuelve el mensaje para el gestor
  const all = [...sessions].filter(s => s.isPersistent())
  if (op === 'toggle') {
    const o = off(); on ? o.delete(dir) : o.add(dir); setOff(o)
    for (const s of all) on ? await loadInto(s, [dir]) : unload(s, dir)
    return t(on ? '{n}: activada. Se aplica al recargar la página; sus paneles, al reabrir las DevTools' : '{n}: desactivada. Se aplica al recargar la página; sus paneles, al reabrir las DevTools', { n: extInfo(dir).name })
  }
  if (op === 'remove') {
    const n = extInfo(dir).name
    for (const s of all) unload(s, dir)
    fs.rmSync(path.join(EXTS, dir), { recursive: true, force: true })
    const o = off(); if (o.delete(dir)) setOff(o)
    return `${n}: quitada`
  }
  const id = storeId(dir)
  if (!id) throw new Error(t('no la conozco: usa {l} o el id de la Chrome Web Store (32 letras)', { l: Object.keys(STORE).join(', ') }))
  for (const s of all) unload(s, dir)
  fs.mkdirSync(EXTS, { recursive: true })
  const m = await crx(id, path.join(EXTS, dir)), x = extInfo(dir)
  if (x.on) for (const s of all) await loadInto(s, [dir])
  return t(op === 'update' ? '{n} {v}: actualizada. Recarga la página y reabre las DevTools para verla' : '{n} {v}: instalada. Recarga la página y reabre las DevTools para verla', { n: x.name, v: m.version })
}

module.exports = { ready, loadExts, extList, catalogo, extOp }
