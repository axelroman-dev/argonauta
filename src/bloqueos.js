// URLs bloqueadas: ~/.config/argonauta/bloqueos.json, { "*": ["*google-analytics.com*"], "host:puerto": ["*/anuncios/*"] }.
// "*" vale para todos los sitios. Se relee en cada navegación; se bloquean por CDP (Network.setBlockedURLs) y la página las
// ve fallar como un error de red. Sirve para probar sin analytics, sin scripts de terceros o con un servicio caído.
const fs = require('fs'), path = require('path')
const { writeJson, porPerfil } = require('./comun')

module.exports = porPerfil(dir => { // de un perfil: bloqueos.json en su carpeta
const BLOCKS = path.join(dir, 'bloqueos.json')

const blocksFor = u => { // los patrones para la página u (* = cualquier cosa)
  if (!/^https?:/.test(u)) return []
  let all = {}
  try { all = JSON.parse(fs.readFileSync(BLOCKS, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') console.error(`argonauta: ${BLOCKS}: ${e.message}`) }
  const { host, hostname } = new URL(u), list = k => Array.isArray(all?.[k]) ? all[k] : []
  return [...new Set([...list('*'), ...list(host), ...(host !== hostname ? list(hostname) : [])])].filter(p => typeof p === 'string' && p)
}

const saveBlocks = all => writeJson(BLOCKS, all)

return { BLOCKS, blocksFor, saveBlocks }
})
