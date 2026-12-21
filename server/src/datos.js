// La base (SQLite). El servidor guarda una copia cifrada por cuenta, con sus versiones anteriores, y no la puede leer: la
// clave sale de la contraseña en el navegador. De los secretos (token, prueba de la contraseña, código) solo hay hashes:
// son de 256 bits o salen de scrypt en el navegador, así que basta sha256.
import { Database } from 'bun:sqlite'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const DIA = 86400000, COPIAS = 30 // las últimas 30 versiones, y además la última de cada día de los últimos 30
const hash = s => createHash('sha256').update(String(s)).digest('hex')
const igual = (a, b) => { const [x, y] = [Buffer.from(a), Buffer.from(b)]; return x.length === y.length && timingSafeEqual(x, y) }
export const correoDe = s => String(s ?? '').trim().toLowerCase()

export function abrir(carpeta) {
  if (carpeta !== ':memory:') mkdirSync(carpeta, { recursive: true, mode: 0o700 })
  const archivo = carpeta === ':memory:' ? carpeta : join(carpeta, 'argonauta.db')
  const db = new Database(archivo, { create: true, strict: true })
  if (archivo !== ':memory:') chmodSync(archivo, 0o600)
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cuentas (id INTEGER PRIMARY KEY, correo TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, auth TEXT NOT NULL,
      clave TEXT NOT NULL, rec TEXT NOT NULL, clave_rec TEXT NOT NULL, creada INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS equipos (id INTEGER PRIMARY KEY, cuenta INTEGER NOT NULL REFERENCES cuentas ON DELETE CASCADE,
      nombre TEXT NOT NULL, token TEXT NOT NULL UNIQUE, creado INTEGER NOT NULL, visto INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS invitaciones (codigo TEXT PRIMARY KEY, correo TEXT, vence INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS copias (cuenta INTEGER NOT NULL REFERENCES cuentas ON DELETE CASCADE, version INTEGER NOT NULL,
      rev TEXT NOT NULL, datos TEXT NOT NULL, equipo TEXT NOT NULL, fecha INTEGER NOT NULL, PRIMARY KEY (cuenta, version));`)
  const q = (sql, ...p) => db.query(sql).get(...p), todas = (sql, ...p) => db.query(sql).all(...p), x = (sql, ...p) => db.query(sql).run(...p)
  x("INSERT OR IGNORE INTO meta VALUES ('secreto', ?)", randomBytes(32).toString('hex'))
  const secreto = q("SELECT v FROM meta WHERE k = 'secreto'").v
  const cuenta = correo => q('SELECT * FROM cuentas WHERE correo = ?', correoDe(correo))
  const actual = id => q('SELECT version, rev, datos, equipo, fecha FROM copias WHERE cuenta = ? ORDER BY version DESC LIMIT 1', id)
  const token = (id, equipo) => {
    const s = randomBytes(32).toString('base64url'), a = Date.now()
    x('INSERT INTO equipos (cuenta, nombre, token, creado, visto) VALUES (?, ?, ?, ?, ?)', id, equipo, hash(s), a, a); return s
  }
  const agregar = (id, datos, equipo) => { // una versión nueva, y fuera las que sobran
    const version = (actual(id)?.version || 0) + 1, rev = `${version}-${randomBytes(6).toString('hex')}`, a = Date.now() // con azar: tras restaurar la base, un mismo número puede ser otra cosa
    x('INSERT INTO copias VALUES (?, ?, ?, ?, ?, ?)', id, version, rev, datos, equipo, a)
    x(`DELETE FROM copias WHERE cuenta = ?1 AND version <= ?2 AND NOT (fecha > ?3 AND version IN
      (SELECT MAX(version) FROM copias WHERE cuenta = ?1 GROUP BY fecha / ${DIA}))`, id, version - COPIAS, a - 30 * DIA)
    return rev
  }

  return {
    cerrar: () => db.close(),
    // El salt de una cuenta; para un correo que no existe, uno inventado y estable, para no revelar cuáles existen
    salt: correo => cuenta(correo)?.salt ?? createHmac('sha256', secreto).update(correoDe(correo)).digest().subarray(0, 16).toString('base64'),
    invitar(correo = null, dias = 7) {
      const s = randomBytes(12).toString('base64url')
      x('DELETE FROM invitaciones WHERE vence < ?', Date.now())
      x('INSERT INTO invitaciones VALUES (?, ?, ?)', hash(s), correo && correoDe(correo), Date.now() + dias * DIA); return s
    },
    // Sin cuentas todavía: una invitación para la primera (al arrancar, se muestra en el registro)
    primera() { if (q('SELECT 1 FROM cuentas LIMIT 1')) return null; x('DELETE FROM invitaciones WHERE correo IS NULL'); return this.invitar() },
    crear: db.transaction(d => {
      const correo = correoDe(d.correo), inv = q('SELECT * FROM invitaciones WHERE codigo = ? AND vence > ?', hash(d.invitacion), Date.now())
      if (!inv || (inv.correo && inv.correo !== correo)) return { error: 'invitacion' }
      if (cuenta(correo)) return { error: 'existe' }
      x('DELETE FROM invitaciones WHERE codigo = ?', inv.codigo)
      const { lastInsertRowid: id } = x('INSERT INTO cuentas (correo, salt, auth, clave, rec, clave_rec, creada) VALUES (?, ?, ?, ?, ?, ?, ?)',
        correo, d.salt, hash(d.auth), d.clave, hash(d.rec), d.claveRec, Date.now())
      return { token: token(Number(id), d.equipo) }
    }),
    entrar(d) { const c = cuenta(d.correo); return c && igual(c.auth, hash(d.auth)) ? { token: token(c.id, d.equipo), clave: c.clave } : null },
    recuperar(d) { const c = cuenta(d.correo); return c && igual(c.rec, hash(d.rec)) ? { claveRec: c.clave_rec } : null },
    // Contraseña y código nuevos, con el código anterior; se cierran todos los equipos
    renovar: db.transaction(d => {
      const c = cuenta(d.correo); if (!c || !igual(c.rec, hash(d.rec))) return null
      x('UPDATE cuentas SET salt = ?, auth = ?, clave = ?, rec = ?, clave_rec = ? WHERE id = ?', d.salt, hash(d.auth), d.clave, hash(d.recNueva), d.claveRec, c.id)
      x('DELETE FROM equipos WHERE cuenta = ?', c.id); return { token: token(c.id, d.equipo) }
    }),
    equipo(tk) {
      const e = q('SELECT id, cuenta, nombre, visto FROM equipos WHERE token = ?', hash(tk)); if (!e) return null
      if (Date.now() - e.visto > 60000) x('UPDATE equipos SET visto = ? WHERE id = ?', Date.now(), e.id)
      return e
    },
    revocar: id => x('DELETE FROM equipos WHERE id = ?', id).changes > 0,
    actual,
    equiposDe: e => todas('SELECT id, nombre, creado, visto FROM equipos WHERE cuenta = ? ORDER BY visto DESC', e.cuenta).map(x => ({ ...x, este: x.id === e.id })),
    revocarDe: (e, id) => x('DELETE FROM equipos WHERE id = ? AND cuenta = ?', id, e.cuenta).changes > 0,
    cambiar(e, d) { // otra contraseña, con la de ahora
      const c = q('SELECT auth FROM cuentas WHERE id = ?', e.cuenta); if (!igual(c.auth, hash(d.auth))) return false
      return x('UPDATE cuentas SET salt = ?, auth = ?, clave = ? WHERE id = ?', d.salt, hash(d.authNueva), d.clave, e.cuenta).changes > 0
    },
    // Guarda si la última versión sigue siendo base (null: ninguna); si otro equipo se adelantó, devuelve null
    guardar: db.transaction((e, base, datos) => (actual(e.cuenta)?.rev ?? null) === base ? agregar(e.cuenta, datos, e.nombre) : null),
    // Administración (admin.js)
    cuentas: () => todas(`SELECT correo, creada, (SELECT COUNT(*) FROM equipos WHERE cuenta = c.id) equipos,
      (SELECT MAX(fecha) FROM copias WHERE cuenta = c.id) fecha FROM cuentas c ORDER BY correo`),
    equipos: correo => todas('SELECT e.id, nombre, creado, visto FROM equipos e JOIN cuentas c ON c.id = cuenta WHERE correo = ? ORDER BY visto DESC', correoDe(correo)),
    copias: correo => todas('SELECT version, equipo, fecha, LENGTH(datos) bytes FROM copias JOIN cuentas c ON c.id = cuenta WHERE correo = ? ORDER BY version DESC', correoDe(correo)),
    restaurar: db.transaction((correo, version) => { // una versión anterior, como versión nueva: los equipos la reciben como un cambio
      const c = cuenta(correo), v = c && q('SELECT datos FROM copias WHERE cuenta = ? AND version = ?', c.id, version)
      return v ? agregar(c.id, v.datos, 'admin') : null
    }),
    invitaciones: () => todas('SELECT rowid id, correo, vence FROM invitaciones WHERE vence > ? ORDER BY vence', Date.now()), // sin el código: solo hay su hash
    anular: id => x('DELETE FROM invitaciones WHERE rowid = ?', id).changes > 0,
    borrar: correo => x('DELETE FROM cuentas WHERE correo = ?', correoDe(correo)).changes > 0,
    respaldo: f => { x('VACUUM INTO ?', f); chmodSync(f, 0o600) },
  }
}
