// ¿Hay una versión nueva? Una vez al día pide el último release de GitHub (el repo de package.json) y, si es más nuevo,
// avisa con un toast que lleva a su página. Solo en la versión instalada (AppImage o instalador): desde el repo se
// desarrolla. Si el aviso está apagado (Ajustes › General › Avisos), no se pide nada. ARGONAUTA_RELEASES cambia la URL
// (las pruebas). En ajustes.json: actualizacion: { revisado, ultima, pagina, avisada } (fechas en ms).
const { app, net, shell } = require('electron')
const ajustes = require('./ajustes'), { wins } = require('./comun'), pkg = require('../package.json')

const DIA = 864e5
const api = () => process.env.ARGONAUTA_RELEASES || pkg.homepage.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases/latest'
const nums = v => String(v).replace(/^v/, '').split(/[.-]/).slice(0, 3).map(n => parseInt(n, 10) || 0)
const newer = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }

const check = async (force = false) => {
  if (!wins.size || !ajustes.aviso('version') || (!app.isPackaged && !process.env.ARGONAUTA_RELEASES)) return
  let a = ajustes.prefs.actualizacion || {}
  if (force || !(Date.now() - a.revisado < DIA)) try {
    const r = await net.fetch(api(), { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'argonauta' } })
    if (!r.ok) return
    const j = await r.json()
    a = { ...a, revisado: Date.now(), ultima: String(j.tag_name || ''), pagina: String(j.html_url || '') }
    ajustes.save({ actualizacion: a })
  } catch { return } // sin red: la próxima vez
  if (!a.ultima || !newer(a.ultima, pkg.version) || (!force && Date.now() - a.avisada < DIA)) return // como mucho, un aviso al día
  const pagina = a.pagina.startsWith(pkg.homepage + '/') ? a.pagina : `${pkg.homepage}/releases/latest` // solo hacia el repo
  const w = [...wins].find(w => w.focused()) || [...wins][0]; if (!w) return
  ajustes.save({ actualizacion: { ...a, avisada: Date.now() } })
  w.note(`Hay una versión nueva de argonauta: ${a.ultima.replace(/^v/, '')} (tienes ${pkg.version})`,
    { tipo: 'version', id: 'version', boton: 'Descargar', accion: () => shell.openExternal(pagina).catch(() => {}), ms: 15000 })
}

module.exports = { check, newer }
