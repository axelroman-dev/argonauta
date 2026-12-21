// El panel de administración (/admin): lo mismo que admin.js, en una página (panel/, Svelte compilado con `bun run build`). Solo con
// ADMIN_PASSWORD. Sesiones en memoria (reiniciar el servidor las cierra), en una cookie que la página no puede leer. No ve los
// datos de nadie: van cifrados con la contraseña de cada cuenta.
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { limite } from './app.js'
import { correoDe } from './datos.js'

const DIST = join(import.meta.dir, '../panel/dist'), COOKIE = '__Host-admin'
const INACTIVA = 30 * 60000, MAXIMA = 8 * 3600000 // la sesión se cierra a los 30 min sin usarla, y siempre a las 8 h
const sha = s => createHash('sha256').update(String(s)).digest()
const CABECERAS = { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin' }

export const compilado = async () => { // los archivos del panel, en memoria: { ruta: Blob }
  const m = new Map()
  try { for await (const f of new Bun.Glob('**/*').scan(DIST)) { const b = Bun.file(join(DIST, f)); m.set('/' + f.replaceAll('\\', '/'), new Blob([await b.arrayBuffer()], { type: b.type })) } } catch {}
  if (!m.has('/index.html')) console.error('The admin panel is not built: run `bun run build`')
  return m
}

export function panel(db, { contrasena, version, archivos }) {
  const app = new Hono(), buena = sha(contrasena), sesiones = new Map(), intentos = limite(10), todos = limite(100)
  const clave = c => sha(getCookie(c, COOKIE) || '').toString('hex')
  const viva = k => { const s = sesiones.get(k), a = Date.now(); if (!s) return false; if (a - s.uso > INACTIVA || a - s.inicio > MAXIMA) { sesiones.delete(k); return false } s.uso = a; return true }
  const anota = (c, que) => console.log(`${new Date().toISOString()} admin ${c.env?.ip || ''}: ${que}`)
  const cuerpo = async c => { try { return await c.req.json() || {} } catch { return {} } }

  app.use(async (c, next) => { await next(); for (const [k, v] of Object.entries(CABECERAS)) c.header(k, v) })
  // Lo que cambia algo tiene que venir de la propia página: otro sitio no puede mandar este encabezado (además de SameSite=Strict)
  app.use('/api/*', bodyLimit({ maxSize: 4096, onError: c => c.json({ error: 'grande' }, 413) }), async (c, next) => c.req.method !== 'GET' && c.req.header('X-Argonauta') !== 'admin' ? c.json({ error: 'origen' }, 403) : next())
  app.post('/api/entrar', async c => {
    const ip = c.env?.ip || ''
    if (intentos.lleno(ip) || todos.lleno('')) return c.json({ error: 'intentos' }, 429)
    if (!timingSafeEqual(sha((await cuerpo(c)).contrasena ?? ''), buena)) { intentos.mal(ip); todos.mal(''); anota(c, 'wrong password'); return c.json({ error: 'credenciales' }, 401) }
    intentos.bien(ip); for (const k of [...sesiones.keys()]) { const s = sesiones.get(k); if (Date.now() - s.uso > INACTIVA) sesiones.delete(k) }
    const tk = randomBytes(32).toString('base64url'), a = Date.now(); sesiones.set(sha(tk).toString('hex'), { inicio: a, uso: a })
    setCookie(c, COOKIE, tk, { httpOnly: true, secure: true, sameSite: 'Strict', path: '/', maxAge: MAXIMA / 1000 }); anota(c, 'signed in'); return c.json({ version })
  })
  app.use('/api/*', async (c, next) => viva(clave(c)) ? next() : c.json({ error: 'sesion' }, 401))
  app.post('/api/salir', c => { sesiones.delete(clave(c)); deleteCookie(c, COOKIE, { path: '/', secure: true }); return c.json({}) })
  app.get('/api/todo', c => c.json({ version, cuentas: db.cuentas(), invitaciones: db.invitaciones() }))
  app.get('/api/cuentas/:correo', c => { const m = c.req.param('correo'); return c.json({ equipos: db.equipos(m), copias: db.copias(m) }) })
  const hecho = (c, ok, que) => { if (!ok) return c.json({ error: 'no' }, 404); anota(c, que); return c.json({}) }
  app.post('/api/invitaciones', async c => {
    const m = correoDe((await cuerpo(c)).correo); if (m && !/^[^\s@]+@[^\s@]+$/.test(m)) return c.json({ error: 'correo' }, 400)
    anota(c, `invite ${m || '(anyone)'}`); return c.json({ codigo: db.invitar(m || null) })
  })
  app.delete('/api/invitaciones/:id', c => hecho(c, db.anular(+c.req.param('id')), 'invite cancelled'))
  app.delete('/api/equipos/:id', c => hecho(c, db.revocar(+c.req.param('id')), `device ${c.req.param('id')} signed out`))
  app.post('/api/cuentas/:correo/restaurar', async c => { const v = +(await cuerpo(c)).version; return hecho(c, db.restaurar(c.req.param('correo'), v), `${c.req.param('correo')} restored to version ${v}`) })
  app.delete('/api/cuentas/:correo', c => hecho(c, db.borrar(c.req.param('correo')), `${c.req.param('correo')} deleted`))
  app.all('/api/*', c => c.json({ error: 'ruta' }, 404))
  app.get('/', c => c.req.path.endsWith('/') ? pagina(c, '/index.html') : c.redirect('/admin/'))
  app.get('/*', c => pagina(c, c.req.path.replace(/^\/admin(?=\/)/, '')))
  const pagina = (c, f) => { const b = archivos.get(f === '/' ? '/index.html' : f); return b ? c.body(b.stream(), 200, { 'Content-Type': b.type }) : c.json({ error: 'ruta' }, 404) }
  return app
}
