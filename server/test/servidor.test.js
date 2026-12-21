import { expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abrir } from '../src/datos.js'
import { crear, limite } from '../src/app.js'

const r = n => randomBytes(n).toString('base64')
const montar = () => {
  const db = abrir(':memory:'), app = crear(db)
  const pide = async (metodo, ruta, body, token, ip = '1.1.1.1', seguro = true) => {
    const res = await app.request(ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }, { ip, seguro })
    return { s: res.status, ...await res.json() }
  }
  const nueva = (correo = 'yo@test.dev') => ({ correo, salt: r(16), auth: r(32), clave: 'envuelta', rec: r(32), claveRec: 'envuelta-rec', equipo: 'laptop' })
  return { db, pide, nueva }
}

test('la primera cuenta, con la invitación, que vale una sola vez y puede ser de un correo', async () => {
  const { db, pide, nueva } = montar(), inv = db.primera(), c = nueva()
  expect((await pide('POST', '/v1/cuentas', { ...c, invitacion: 'no' })).error).toBe('invitacion')
  expect((await pide('POST', '/v1/cuentas', { ...c, invitacion: inv })).token).toBeString()
  expect(await pide('POST', '/v1/cuentas', { ...nueva('otro@test.dev'), invitacion: inv })).toEqual({ s: 401, error: 'invitacion' })
  expect(db.primera()).toBeNull()
  const suya = db.invitar('Ella@test.dev')
  expect((await pide('POST', '/v1/cuentas', { ...nueva('otro@test.dev'), invitacion: suya })).error).toBe('invitacion')
  expect((await pide('POST', '/v1/cuentas', { ...nueva(), invitacion: db.invitar() })).s).toBe(409)
  expect((await pide('POST', '/v1/cuentas', { ...nueva('ella@test.dev'), invitacion: suya })).s).toBe(200)
  expect((await pide('POST', '/v1/cuentas', { ...nueva('x@test.dev'), invitacion: db.invitar(null, -1) })).error).toBe('invitacion') // vencida
})

test('entrar: el salt no dice qué cuentas existen, y los intentos tienen límite', async () => {
  const { db, pide, nueva } = montar(), c = nueva(); await pide('POST', '/v1/cuentas', { ...c, invitacion: db.primera() })
  expect((await pide('POST', '/v1/salt', { correo: ' YO@test.dev ' })).salt).toBe(c.salt)
  const [a, b] = [await pide('POST', '/v1/salt', { correo: 'nadie@test.dev' }), await pide('POST', '/v1/salt', { correo: 'nadie@test.dev' })]
  expect(a.salt).toBe(b.salt); expect(Buffer.from(a.salt, 'base64').length).toBe(16)
  expect(await pide('POST', '/v1/sesiones', { ...c, equipo: 'pc' })).toMatchObject({ s: 200, clave: 'envuelta' })
  expect(await pide('POST', '/v1/sesiones', { correo: 'nadie@test.dev', auth: r(32), equipo: 'pc' }, null, '3.3.3.3')).toEqual({ s: 401, error: 'credenciales' })
  for (let i = 0; i < 10; i++) expect((await pide('POST', '/v1/sesiones', { ...c, auth: r(32) })).s).toBe(401)
  expect((await pide('POST', '/v1/sesiones', c)).s).toBe(429)
  expect((await pide('POST', '/v1/sesiones', c, null, '2.2.2.2')).s).toBe(200) // desde otra IP, el dueño entra
  expect((await pide('POST', '/v1/sesiones', { correo: 'yo@test.dev', auth: 'corta', equipo: 'x' })).s).toBe(400)
  const l = limite(1, -1); l.mal('a'); expect(l.lleno('a')).toBe(false) // vence
})

test('datos: cada cuenta ve lo suyo, y gana la primera subida', async () => {
  const { db, pide, nueva } = montar(), c = nueva(), { token } = await pide('POST', '/v1/cuentas', { ...c, invitacion: db.primera() })
  const { token: pc } = await pide('POST', '/v1/sesiones', { ...c, equipo: 'pc' }), { token: otra } = await pide('POST', '/v1/cuentas', { ...nueva('o@test.dev'), invitacion: db.invitar() })
  expect((await pide('GET', '/v1/datos')).s).toBe(401)
  expect(await pide('GET', '/v1/datos', null, token)).toEqual({ s: 200, rev: null })
  const { rev } = await pide('PUT', '/v1/datos', { base: null, datos: 'uno' }, token)
  expect(await pide('GET', '/v1/datos', null, pc)).toEqual({ s: 200, rev, datos: 'uno' })
  expect(await pide('GET', `/v1/datos?rev=${rev}`, null, pc)).toEqual({ s: 200, rev })
  expect(await pide('GET', '/v1/datos', null, otra)).toEqual({ s: 200, rev: null })
  const dos = await Promise.all([pide('PUT', '/v1/datos', { base: rev, datos: 'a' }, token), pide('PUT', '/v1/datos', { base: rev, datos: 'b' }, pc)])
  expect(dos.map(x => x.s).sort()).toEqual([200, 409])
  expect((await pide('PUT', '/v1/datos', { base: null, datos: 'x' }, pc)).error).toBe('adelantado')
  expect((await pide('PUT', '/v1/datos', { base: rev, datos: 'x'.repeat(11 << 20) }, pc)).s).toBe(413)
  await pide('DELETE', '/v1/sesiones', null, pc); expect((await pide('GET', '/v1/datos', null, pc)).error).toBe('sesion')
  expect((await pide('GET', '/v1/datos', null, token)).s).toBe(200)
})

test('recuperar: con el código, contraseña y código nuevos; los demás equipos quedan fuera', async () => {
  const { db, pide, nueva } = montar(), c = nueva(), { token } = await pide('POST', '/v1/cuentas', { ...c, invitacion: db.primera() })
  expect((await pide('POST', '/v1/recuperar', { correo: c.correo, rec: r(32) })).error).toBe('credenciales')
  expect((await pide('POST', '/v1/recuperar', c)).claveRec).toBe('envuelta-rec')
  const n = { ...nueva(), rec: c.rec, recNueva: r(32) }; expect((await pide('POST', '/v1/renovar', n)).token).toBeString()
  expect((await pide('GET', '/v1/datos', null, token)).s).toBe(401)
  expect((await pide('POST', '/v1/sesiones', c)).s).toBe(401); expect((await pide('POST', '/v1/sesiones', n)).s).toBe(200)
  expect((await pide('POST', '/v1/recuperar', c)).s).toBe(401)
})

test('versiones: quedan las últimas 30, se restaura una, y borrar la cuenta borra todo', async () => {
  const { db, pide, nueva } = montar(), c = nueva(), { token } = await pide('POST', '/v1/cuentas', { ...c, invitacion: db.primera() }); let base = null
  for (let i = 1; i <= 35; i++) base = (await pide('PUT', '/v1/datos', { base, datos: `v${i}` }, token)).rev
  expect(db.copias(c.correo).map(x => x.version)).toEqual(Array.from({ length: 30 }, (_, i) => 35 - i))
  expect(db.restaurar(c.correo, 10)).toBeString(); expect((await pide('GET', '/v1/datos', null, token)).datos).toBe('v10')
  expect(db.restaurar(c.correo, 1)).toBeNull(); expect(db.cuentas()[0]).toMatchObject({ correo: c.correo, equipos: 1 })
  expect(db.borrar(c.correo)).toBe(true); expect((await pide('GET', '/v1/datos', null, token)).s).toBe(401); expect(db.copias(c.correo)).toEqual([])
})

test('solo por https: detrás de un proxy, con TLS propio o desde esta máquina', async () => {
  const { pide } = montar(); expect(await pide('POST', '/v1/salt', { correo: 'a@b.c' }, null, '', false)).toEqual({ s: 403, error: 'https' }); expect((await pide('GET', '/v1/info', null, null, '', false)).s).toBe(200)
  const dir = mkdtempSync(join(tmpdir(), 'ags-')), cert = join(dir, 'c.pem'), key = join(dir, 'k.pem')
  Bun.spawnSync(['openssl', 'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', key, '-out', cert])
  const probar = async (env, esquema, headers = {}) => { // el estado de /v1/salt con el servidor de verdad
    const p = Bun.spawn(['bun', join(import.meta.dir, '../src/index.js')], { env: { ...process.env, DATA: join(dir, 'd'), PORT: '0', ...env }, stdout: 'pipe', stderr: 'inherit' })
    try {
      const puerto = /port (\d+)/.exec(new TextDecoder().decode((await p.stdout.getReader().read()).value))[1]
      return (await fetch(`${esquema}://127.0.0.1:${puerto}/v1/salt`, { method: 'POST', headers, body: '{"correo":"a@b.c"}', tls: { rejectUnauthorized: false } })).status
    } finally { p.kill(); await p.exited }
  }
  try {
    expect(await probar({}, 'http')).toBe(200) // desde esta máquina
    expect(await probar({ TRUST_PROXY: '1' }, 'http')).toBe(403)
    expect(await probar({ TRUST_PROXY: '1' }, 'http', { 'X-Forwarded-Proto': 'http' })).toBe(403)
    expect(await probar({ TRUST_PROXY: '1' }, 'http', { 'X-Forwarded-Proto': 'https' })).toBe(200)
    expect(await probar({ TLS_CERT: cert, TLS_KEY: key }, 'https')).toBe(200)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('panel: apagado sin contraseña; sesión, origen, límite de intentos y lo que administra', async () => {
  const db = abrir(':memory:'), CLAVE = 'una clave de admin', archivos = new Map([['/index.html', new Blob(['<html>'], { type: 'text/html' })]])
  expect((await crear(db).request('/admin', {}, { seguro: true })).status).toBe(404)
  const app = crear(db, { contrasena: CLAVE, archivos }), viejo = console.log; console.log = () => {}
  let cookie = ''
  const pide = async (metodo, ruta, body, { ip = '1.1.1.1', seguro = true, h = { 'X-Argonauta': 'admin' } } = {}) => {
    const r = await app.request('/admin/api/' + ruta, { method: metodo, headers: { ...h, Cookie: cookie }, body: body && JSON.stringify(body) }, { ip, seguro })
    const c = r.headers.get('set-cookie'); return { s: r.status, c, ...await r.json() }
  }
  try {
    const pag = await app.request('/admin/', {}, { seguro: true }); expect(pag.status).toBe(200); expect(pag.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect((await app.request('/admin', {}, { seguro: true })).status).toBeOneOf([200, 302]); expect((await app.request('/admin/../package.json', {}, { seguro: true })).status).toBe(404)
    expect((await app.request('/admin/', {}, {})).status).toBe(403) // sin https
    for (const [m, r] of [['GET', 'todo'], ['GET', 'cuentas/a@b.c'], ['POST', 'invitaciones'], ['DELETE', 'cuentas/a@b.c'], ['DELETE', 'equipos/1']]) expect((await pide(m, r)).s).toBe(401)
    expect((await pide('POST', 'entrar', { contrasena: 'no' })).error).toBe('credenciales'); expect((await pide('POST', 'entrar', {})).s).toBe(401)
    expect((await pide('POST', 'entrar', { contrasena: CLAVE }, { h: {} })).error).toBe('origen')
    const e = await pide('POST', 'entrar', { contrasena: CLAVE }); expect(e.s).toBe(200); for (const x of ['__Host-admin=', 'HttpOnly', 'Secure', 'SameSite=Strict']) expect(e.c).toContain(x)
    cookie = e.c.split(';')[0]
    const { codigo } = await pide('POST', 'invitaciones', { correo: 'Yo@test.dev' }); expect((await pide('POST', 'invitaciones', { correo: 'no' })).s).toBe(400)
    const { codigo: otro } = await pide('POST', 'invitaciones', {}), l = (await pide('GET', 'todo')).invitaciones; expect(l.map(i => i.correo).sort()).toEqual([null, 'yo@test.dev'])
    expect((await pide('DELETE', 'invitaciones/' + l.find(i => !i.correo).id)).s).toBe(200)
    const d = { correo: 'yo@test.dev', salt: r(16), auth: r(32), clave: 'x', rec: r(32), claveRec: 'x', equipo: 'laptop' }
    expect(db.crear({ ...d, correo: 'z@test.dev', invitacion: otro }).error).toBe('invitacion') // anulada
    const tk = db.crear({ ...d, invitacion: codigo }).token, eq = db.equipo(tk); let base = null; for (const v of ['uno', 'dos']) base = db.guardar(eq, base, v)
    const c = await pide('GET', 'cuentas/yo%40test.dev'); expect(c.equipos[0].nombre).toBe('laptop'); expect(c.copias.map(x => x.version)).toEqual([2, 1]); expect(JSON.stringify(c)).not.toContain('"uno"')
    expect((await pide('POST', 'cuentas/yo%40test.dev/restaurar', { version: 1 })).s).toBe(200); expect(db.actual(eq.cuenta).datos).toBe('uno'); expect((await pide('POST', 'cuentas/yo%40test.dev/restaurar', { version: 99 })).s).toBe(404)
    expect((await pide('DELETE', 'equipos/' + c.equipos[0].id)).s).toBe(200); expect(db.equipo(tk)).toBeNull()
    expect((await pide('DELETE', 'cuentas/yo%40test.dev', null, { h: {} })).error).toBe('origen'); expect((await pide('DELETE', 'cuentas/yo%40test.dev')).s).toBe(200); expect(db.cuentas()).toEqual([])
    await pide('POST', 'salir'); expect((await pide('GET', 'todo')).s).toBe(401) // la cookie vieja ya no sirve
    for (let i = 0; i < 10; i++) await pide('POST', 'entrar', { contrasena: 'no' }, { ip: '9.9.9.9' }); expect((await pide('POST', 'entrar', { contrasena: CLAVE }, { ip: '9.9.9.9' })).s).toBe(429)
  } finally { console.log = viejo }
})

test('la cuenta: sus equipos (no los de otra), cerrar uno, y otra contraseña con la de ahora', async () => {
  const { db, pide, nueva } = montar(), c = nueva(), { token } = await pide('POST', '/v1/cuentas', { ...c, invitacion: db.primera() }), { token: pc } = await pide('POST', '/v1/sesiones', { ...c, equipo: 'pc' })
  const { token: otra } = await pide('POST', '/v1/cuentas', { ...nueva('o@test.dev'), invitacion: db.invitar() }), { equipos } = await pide('GET', '/v1/equipos', null, token)
  expect(equipos.map(e => [e.nombre, e.este]).sort()).toEqual([['laptop', true], ['pc', false]]); const id = equipos.find(e => !e.este).id
  expect((await pide('DELETE', `/v1/equipos/${id}`, null, otra)).s).toBe(404); expect((await pide('GET', '/v1/equipos')).s).toBe(401)
  const n = { auth: c.auth, salt: r(16), authNueva: r(32), clave: 'otra' }
  expect((await pide('PUT', '/v1/contrasena', { ...n, auth: r(32) }, token)).error).toBe('credenciales'); expect((await pide('PUT', '/v1/contrasena', n, token)).s).toBe(200)
  expect((await pide('GET', '/v1/datos', null, pc)).s).toBe(200); expect((await pide('POST', '/v1/sesiones', c)).s).toBe(401) // los equipos siguen; la contraseña vieja, no
  expect(await pide('POST', '/v1/sesiones', { ...c, auth: n.authNueva })).toMatchObject({ s: 200, clave: 'otra' })
  expect((await pide('DELETE', `/v1/equipos/${id}`, null, token)).s).toBe(200); expect((await pide('GET', '/v1/datos', null, pc)).s).toBe(401)
})
