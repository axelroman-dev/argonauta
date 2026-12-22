// Los programas del usuario que argonauta arranca: bw (gestores.js) y claude (agente.js). Dónde están y con qué entorno corren.
const fs = require('fs'), os = require('os'), path = require('path')
const { WIN } = require('./rutas')

// En el PATH o donde los dejan sus instaladores (abierto desde el menú de aplicaciones, el PATH no trae las carpetas del usuario); '' si no
// está. Solo rutas absolutas: con un PATH que traiga «.» o una entrada vacía, correría lo que haya en la carpeta de un repo ajeno.
// cmd: también vale un .cmd de Windows (npm), que necesita un shell. mas: otras carpetas, desde la personal
const ejecutable = (n, { cmd, mas = [] } = {}) => {
  const h = os.homedir(), casa = ['.local/bin', ...mas, '.bun/bin', '.npm-global/bin', '.volta/bin'].map(d => path.join(h, d))
  const dirs = [...(process.env.PATH || '').split(path.delimiter), ...casa, '/usr/local/bin', ...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm')] : [])]
  const nombres = WIN ? [n + '.exe', ...(cmd ? [n + '.cmd'] : [])] : [n]
  return dirs.filter(d => path.isAbsolute(d)).flatMap(d => nombres.map(x => path.join(d, x)))
    .find(f => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile() } catch { return false } }) || ''
}
// Su entorno: sin lo que es de Electron, del AppImage o de otro Claude Code desde el que se haya abierto argonauta
const entorno = () => {
  const e = { ...process.env }, app = e.APPDIR
  for (const k of Object.keys(e)) if (/^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SSE_PORT|SESSION_ID|CHILD_SESSION)|ELECTRON_.*|APPDIR|APPIMAGE|ARGV0|OWD)$/.test(k)) delete e[k]
  if (app) for (const k of ['PATH', 'LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR']) if (e[k]) { e[k] = e[k].split(':').filter(d => d && !d.startsWith(app)).join(':'); if (!e[k]) delete e[k] }
  return e
}

module.exports = { ejecutable, entorno }
