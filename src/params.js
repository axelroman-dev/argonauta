// Parámetros guardados por host: params.json en la carpeta del perfil, { "localhost:5173": [{ "k": "debug", "v": "true" }] }.
// Los de siempre al desarrollar (?debug=true, ?lang=en, ?mock=1): se prenden y se apagan en la URL desde el inspector
// (Ctrl+Alt+L) o la paleta (Ctrl+Alt+K). Viajan con el sync (sync.js). Las funciones de la URL no cambian la
// codificación del resto de la query (URLSearchParams la reescribiría entera).
const fs = require('fs'), path = require('path')
const { writeJson, porPerfil } = require('./comun')

const dec = s => { try { return decodeURIComponent(s.replace(/\+/g, ' ')) } catch { return s } }
const enc = s => encodeURIComponent(s).replace(/%(2C|3A|2F|40|5B|5D|7C|24|21|2A)/gi, (x, h) => String.fromCharCode(parseInt(h, 16)))
const partes = u => { const m = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(u); return [m[1], (m[2] || '').slice(1), m[3] || ''] }
const pares = q => q.split('&').filter(Boolean).map(x => { const i = x.indexOf('='); return [dec(i < 0 ? x : x.slice(0, i)), i < 0 ? '' : dec(x.slice(i + 1)), x] })
const tiene = (u, k, v) => pares(partes(u)[1]).some(([a, b]) => a === k && b === v)
const alternar = (u, k, v) => { // si está (k=v), lo quita; si no, lo agrega (y quita otros valores de k: ?lang=es → ?lang=en)
  const [base, q, hash] = partes(u), l = pares(q), on = l.some(([a, b]) => a === k && b === v)
  const out = l.filter(([a]) => a !== k).map(x => x[2]); if (!on) out.push(enc(k) + (v === '' ? '' : '=' + enc(v)))
  return base + (out.length ? '?' + out.join('&') : '') + hash
}

module.exports = porPerfil(dir => {
  const PARAMS = path.join(dir, 'params.json')
  const read = () => { try { const o = JSON.parse(fs.readFileSync(PARAMS, 'utf8')); return o && typeof o === 'object' && !Array.isArray(o) ? o : {} } catch { return {} } }
  const hostOf = u => { try { return new URL(u).host } catch { return '' } }
  const paramsFor = u => { const l = read()[hostOf(u)]; return Array.isArray(l) ? l.filter(x => x && typeof x.k === 'string' && x.k).map(x => ({ k: x.k, v: String(x.v ?? '') })) : [] }
  const add = (u, k, v) => {
    const all = read(), h = hostOf(u); if (!h || !k) return
    const l = (Array.isArray(all[h]) ? all[h] : []).filter(x => !(x.k === k && String(x.v ?? '') === v)); l.push({ k, v }); all[h] = l; writeJson(PARAMS, all)
  }
  const remove = (u, k, v) => {
    const all = read(), h = hostOf(u); if (!Array.isArray(all[h])) return
    all[h] = all[h].filter(x => !(x.k === k && String(x.v ?? '') === v)); if (!all[h].length) delete all[h]; writeJson(PARAMS, all)
  }
  return { PARAMS, paramsFor, add, remove }
})
Object.assign(module.exports, { tiene, alternar })
