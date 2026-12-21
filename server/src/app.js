// La API (/v1). Los errores son códigos ({ error: 'credenciales' }): el navegador los dice en el idioma del usuario.
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { correoDe } from './datos.js'
import { panel } from './panel.js'

const MB = 1 << 20
const b64 = n => v => typeof v === 'string' && v.length <= 200 && Buffer.from(v, 'base64').length === n
const texto = max => v => typeof v === 'string' && v.length > 0 && v.length <= max
const TIPOS = { correo: v => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(v.trim()), salt: b64(16), auth: b64(32), authNueva: b64(32), rec: b64(32), recNueva: b64(32),
  clave: texto(1000), claveRec: texto(1000), equipo: texto(100), invitacion: texto(100) }

// Hasta max intentos fallidos por clave cada 15 min (en memoria: el servidor es un solo proceso)
export const limite = (max, ms = 15 * 60000) => {
  const m = new Map()
  const vivo = k => { const e = m.get(k); if (e && e.hasta < Date.now()) { m.delete(k); return null } return e }
  return { lleno: k => (vivo(k)?.n || 0) >= max, bien: k => m.delete(k),
    mal(k) { const e = vivo(k); if (e) e.n++; else { if (m.size > 10000) for (const c of [...m.keys()]) vivo(c); m.set(k, { n: 1, hasta: Date.now() + ms }) } } }
}

export function crear(db, { version = '0', modo = 'normal', contrasena = '', archivos = new Map() } = {}) {
  const app = new Hono(), porPar = limite(10), porIp = limite(60)
  app.use(async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); c.header('X-Content-Type-Options', 'nosniff') })
  app.onError((e, c) => { console.error(`${c.req.method} ${c.req.path}: ${e.stack}`); return c.json({ error: 'interno' }, 500) })
  app.notFound(c => c.json({ error: 'ruta' }, 404))
  // Solo por https (env.seguro lo decide index.js); info no lleva nada secreto, y la usa el healthcheck
  for (const r of ['/v1/*', '/admin', '/admin/*']) app.use(r, async (c, next) => c.env?.seguro || c.req.path === '/v1/info' ? next() : c.json({ error: 'https' }, 403))
  app.get('/', c => c.text('argonauta-server'))
  app.get('/v1/info', c => c.json({ nombre: 'argonauta-server', api: 1, version, modo }))

  const tope = n => bodyLimit({ maxSize: n, onError: c => c.json({ error: 'grande' }, 413) })
  const cuerpo = async (c, ...campos) => { // el JSON con esos campos, válidos, o null
    let d; try { d = await c.req.json() } catch { return null }
    return d && typeof d === 'object' && campos.every(k => TIPOS[k](d[k])) ? d : null
  }
  // Una petición sin sesión que comprueba un secreto: f(d) devuelve null si no es el correcto
  const secreta = (ruta, campos, f) => app.post(ruta, tope(16 * 1024), async c => {
    const d = await cuerpo(c, ...campos); if (!d) return c.json({ error: 'datos' }, 400)
    const ip = c.env?.ip || '', par = `${ip} ${correoDe(d.correo)}`
    if (porPar.lleno(par) || porIp.lleno(ip)) return c.json({ error: 'intentos' }, 429)
    const r = f(d); if (!r || r.error) { porPar.mal(par); porIp.mal(ip); return c.json({ error: r?.error || 'credenciales' }, r?.error === 'existe' ? 409 : 401) }
    porPar.bien(par); return c.json(r)
  })
  app.post('/v1/salt', tope(1024), async c => { const d = await cuerpo(c, 'correo'); return d ? c.json({ salt: db.salt(d.correo) }) : c.json({ error: 'datos' }, 400) })
  secreta('/v1/cuentas', ['invitacion', 'correo', 'salt', 'auth', 'clave', 'rec', 'claveRec', 'equipo'], db.crear)
  secreta('/v1/sesiones', ['correo', 'auth', 'equipo'], d => db.entrar(d))
  secreta('/v1/recuperar', ['correo', 'rec'], d => db.recuperar(d))
  secreta('/v1/renovar', ['correo', 'rec', 'salt', 'auth', 'clave', 'recNueva', 'claveRec', 'equipo'], db.renovar)

  const sesion = async (c, next) => {
    const e = db.equipo(/^Bearer (\S+)$/.exec(c.req.header('Authorization') || '')?.[1] || '')
    if (!e) return c.json({ error: 'sesion' }, 401)
    c.set('equipo', e); await next()
  }
  app.delete('/v1/sesiones', sesion, c => { db.revocar(c.get('equipo').id); return c.json({}) })
  app.get('/v1/equipos', sesion, c => c.json({ equipos: db.equiposDe(c.get('equipo')) }))
  app.delete('/v1/equipos/:id', sesion, c => db.revocarDe(c.get('equipo'), +c.req.param('id')) ? c.json({}) : c.json({ error: 'no' }, 404))
  app.put('/v1/contrasena', sesion, tope(16 * 1024), async c => {
    const d = await cuerpo(c, 'auth', 'salt', 'authNueva', 'clave'), k = `cuenta ${c.get('equipo').cuenta}`; if (!d) return c.json({ error: 'datos' }, 400)
    if (porPar.lleno(k)) return c.json({ error: 'intentos' }, 429)
    if (!db.cambiar(c.get('equipo'), d)) { porPar.mal(k); return c.json({ error: 'credenciales' }, 401) }
    porPar.bien(k); return c.json({})
  })
  // La copia cifrada: { rev, datos } (rev null si todavía no hay); ?rev= la que ya tiene el navegador: si sigue igual, sin datos
  app.get('/v1/datos', sesion, c => {
    const a = db.actual(c.get('equipo').cuenta); if (!a) return c.json({ rev: null })
    return c.json(c.req.query('rev') === a.rev ? { rev: a.rev } : { rev: a.rev, datos: a.datos })
  })
  app.put('/v1/datos', sesion, tope(10 * MB), async c => {
    let d; try { d = await c.req.json() } catch {}
    if (!d || typeof d.datos !== 'string' || !d.datos || !(d.base === null || typeof d.base === 'string')) return c.json({ error: 'datos' }, 400)
    const rev = db.guardar(c.get('equipo'), d.base, d.datos)
    return rev ? c.json({ rev }) : c.json({ error: 'adelantado' }, 409)
  })
  if (contrasena) app.route('/admin', panel(db, { contrasena, version, archivos })) // sin ADMIN_PASSWORD no existe
  return app
}
