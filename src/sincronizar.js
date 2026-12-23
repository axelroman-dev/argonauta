// El sync (sync.js) dentro del navegador: al arrancar, en segundo plano, y al salir (se retiene hasta 2 s, como las cookies
// de localhost; lo que no alcance se sube la próxima vez). Lo que llega se relee y los conflictos se avisan. También lo
// usa Ajustes › Perfiles (conectar, sincronizar ahora, qué perfil va en qué repo).
const { app } = require('electron')
const { t } = require('./idioma')
const path = require('path')
const { DIR, wins, wait, alCambiar } = require('./comun'), ajustes = require('./ajustes')
const S = require('./sync')(DIR) // la carpeta de la app (en las pruebas, otra: no la de ~/.config)
// La bóveda de cada perfil la lee y la escribe su gestor (gestor-propio.js): solo abierta, y solo si ese perfil usa el de argonauta
require('./sync').ganchos.boveda = perfil => { const g = require('./gestores').de(perfil === 'principal' ? '' : perfil).gestor('argonauta'); return g.on() ? g : null }

// Después de sincronizar: res es { repo: resultado | { error } }. Relee lo que llegó y avisa: lo que trajo (se puede
// apagar), los conflictos (con «Resolver»: Ajustes › Sincronización) y si falta la frase (una vez por proceso)
const QUE = { 'marcadores.json': t('marcadores'), 'mocks.json': t('mocks'), 'bloqueos.json': t('bloqueos'), 'params.json': t('parámetros'), 'ajustes.json': t('ajustes'), 'usuarios.json': t('credenciales'), 'encabezados.json': t('encabezados'), 'boveda.json': t('contraseñas') }
let faltaAvisada = false
const tras = res => {
  const l = Object.entries(res), conf = l.reduce((n, [, r]) => n + (r?.conflictos?.length || 0), 0)
  for (const [n, r] of l) if (r?.error) console.error(t('argonauta: sync {n}: {e}', { n, e: r.error }))
  const traidos = l.flatMap(([, r]) => r?.traidos || [])
  if (traidos.length) { ajustes.reload(); require('./red').load(); for (const w of wins) w.paint(); require('./atajos').aplicar() }
  const w = [...wins].find(w => w.focused()) || [...wins][0]; if (!w) return res
  const ir = { boton: t('Resolver'), accion: () => w.ajustes('sync') }
  if (conf) w.note(t(conf === 1 ? '1 conflicto de sync: cada máquina conserva lo suyo hasta que elijas' : '{n} conflictos de sync: cada máquina conserva lo suyo hasta que elijas', { n: conf }), { tono: 'warn', id: 'sync', ms: 20000, ...ir })
  else if (traidos.length) {
    const que = [...new Set(traidos.map(f => QUE[f.split('/')[1]] || f))]
    w.note(t('De otra máquina: {q}', { q: que.join(', ') }), { id: 'sync', tipo: 'sync', icono: 'ok' })
  }
  if (!faltaAvisada && l.some(([, r]) => r?.cifrado === 'falta')) {
    faltaAvisada = true
    w.note(t('El repo tiene credenciales y encabezados cifrados: pon su frase para traerlos'), { tono: 'warn', id: 'sync-frase', ms: 15000, boton: t('Poner la frase'), accion: () => w.ajustes('sync') })
  }
  return res
}
const todos = () => S.todos().then(tras)
const uno = n => S.sincronizar(n).then(r => (tras({ [n]: r }), r), e => { tras({ [n]: { error: e.message } }); throw e })

// Después de cada guardado (de lo que viaja): 30 s después del último cambio, para juntar varios en un commit. Y cada
// 10 min, para traer lo de las otras máquinas. ARGONAUTA_SYNC_MS acorta la espera (las pruebas).
const VIAJAN = new Set(['marcadores.json', 'mocks.json', 'bloqueos.json', 'params.json', 'ajustes.json', 'usuarios.json', 'encabezados.json', 'boveda.json'])
const ESPERA = +process.env.ARGONAUTA_SYNC_MS || 30000
let pronto = null
const despues = f => {
  if (!VIAJAN.has(path.basename(f)) || !S.repos().length) return
  clearTimeout(pronto); pronto = setTimeout(() => { pronto = null; todos().catch(() => {}) }, ESPERA)
}

let hecho = false, saliendo = null
const iniciar = () => {
  app.whenReady().then(() => setTimeout(() => S.repos().length && todos(), 1500))
  alCambiar.add(despues)
  setInterval(() => S.repos().length && !pronto && todos().catch(() => {}), 10 * 60000).unref?.()
  app.on('before-quit', e => {
    if (hecho || !S.repos().length) return
    e.preventDefault(); saliendo ||= Promise.race([S.todos(), wait(2000)]).catch(() => {}).finally(() => { hecho = true; app.quit() })
  })
}

module.exports = { S, tras, todos, uno, iniciar }
