// Administración: `bun src/admin.js` (en Docker: docker compose exec argonauta-server argonauta-admin …)
import { abrir } from './datos.js'

const [op, a, b] = process.argv.slice(2), f = ms => ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : 'never'
const USO = `argonauta-admin
  invite [email]           a code to create one account (valid 7 days; with an email, only for that one)
  accounts                 the accounts, their devices and last sync
  devices <email>          the devices signed in
  revoke <device id>       sign out a device
  versions <email>         the stored versions
  restore <email> <n>      bring back a version (devices get it as a change)
  delete <email> --yes     delete an account and all its data
  backup <file>            a copy of the whole database, safe while running`
const db = abrir(process.env.DATA || './data'), fallo = m => { console.error(m); process.exitCode = 1 }
if (op === 'invite') console.log(db.invitar(a))
else if (op === 'accounts') for (const c of db.cuentas()) console.log(`${c.correo}  devices: ${c.equipos}  last sync: ${f(c.fecha)}  created: ${f(c.creada)}`)
else if (op === 'devices' && a) for (const e of db.equipos(a)) console.log(`${e.id}  ${e.nombre}  last seen: ${f(e.visto)}`)
else if (op === 'revoke' && a) db.revocar(+a) ? console.log('signed out') : fallo('no such device')
else if (op === 'versions' && a) for (const c of db.copias(a)) console.log(`${c.version}  ${f(c.fecha)}  ${c.equipo}  ${Math.ceil(c.bytes / 1024)} KB`)
else if (op === 'restore' && b) db.restaurar(a, +b) ? console.log(`version ${b} restored`) : fallo('no such account or version')
else if (op === 'delete' && a) b !== '--yes' ? fallo('this deletes the account and its data: add --yes') : db.borrar(a) ? console.log('deleted') : fallo('no such account')
else if (op === 'backup' && a) { db.respaldo(a); console.log(a) }
else { console.log(USO); if (op && op !== '--help') process.exitCode = 1 }
db.cerrar()
