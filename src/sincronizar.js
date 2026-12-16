// El sync (sync.js) dentro del navegador: al arrancar, en segundo plano, y al salir (se retiene hasta 2 s, como las cookies
// de localhost; lo que no alcance se sube la próxima vez). Lo que llega se relee y los conflictos se avisan. También lo
// usa Ajustes › Perfiles (conectar, sincronizar ahora, qué perfil va en qué repo).
const { app } = require('electron')
const { wins, wait } = require('./comun'), ajustes = require('./ajustes')
const S = require('./sync')()

// Después de sincronizar: res es { repo: resultado | { error } }
const tras = res => {
  const l = Object.entries(res), conf = l.reduce((n, [, r]) => n + (r?.conflictos?.length || 0), 0)
  for (const [n, r] of l) if (r?.error) console.error(`argonauta: sync ${n}: ${r.error}`)
  if (l.some(([, r]) => r?.traidos?.length)) { ajustes.reload(); require('./red').load(); for (const w of wins) w.paint() }
  const w = [...wins].find(w => w.focused()) || [...wins][0]
  if (conf && w) w.note(`${conf} conflicto${conf === 1 ? '' : 's'} de sync: cada máquina conserva lo suyo hasta que elijas (argo --sync los muestra)`, { tono: 'warn', id: 'sync', ms: 12000 })
  return res
}
const todos = () => S.todos().then(tras)
const uno = n => S.sincronizar(n).then(r => (tras({ [n]: r }), r), e => { tras({ [n]: { error: e.message } }); throw e })

let hecho = false, saliendo = null
const iniciar = () => {
  app.whenReady().then(() => setTimeout(() => S.repos().length && todos(), 1500))
  app.on('before-quit', e => {
    if (hecho || !S.repos().length) return
    e.preventDefault(); saliendo ||= Promise.race([S.todos(), wait(2000)]).catch(() => {}).finally(() => { hecho = true; app.quit() })
  })
}

module.exports = { S, tras, todos, uno, iniciar }
