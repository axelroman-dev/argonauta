// Buscar desde la barra de URL: lo que no es una dirección va al buscador elegido (Ajustes › Búsqueda). ajustes.json →
// buscador: { motor: 'google' o 'p:Nombre', propios: [{ n, u }] }, de la máquina; en la URL, %s es lo buscado. Solo se manda
// al confirmar con Enter: no hay sugerencias del buscador mientras se escribe.
// Sin Electron hasta que se lee la configuración: busqueda() se prueba sola y también corre en la barra (barra.html).
const { t } = require('./idioma')

const MOTORES = {
  duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q=%s'],
  google: ['Google', 'https://www.google.com/search?q=%s'],
  bing: ['Bing', 'https://www.bing.com/search?q=%s'],
  brave: ['Brave Search', 'https://search.brave.com/search?q=%s'],
  ecosia: ['Ecosia', 'https://www.ecosia.org/search?q=%s'],
}

// Lo que se buscaría con ese texto, o '' si es una dirección. Se serializa a la barra: no puede usar nada de afuera.
// hosts: los de una palabra ya visitados (http://backend/): esos se abren. «?algo» siempre busca
function busqueda(s, hosts = []) {
  s = s.trim(); if (!s) return ''
  if (s[0] === '?') return s.slice(1).trim()
  if (/^[a-z][\w+.-]*:\/\//i.test(s) || /^(about|data|file|blob|view-source|chrome|devtools|mailto|tel|javascript):/i.test(s)) return ''
  if (/^(~?[/\\]|~$|[a-z]:[/\\])/i.test(s)) return '' // una ruta
  const host = s.replace(/[/?#][^]*$/, ''), h = host.replace(/^[^\s@:]+:[^\s@]+@/, ''), m = /^(\[[\da-f:.]+\]|[^\s:@[\]]+)(:\d{1,5})?$/i.exec(h)
  if (!m) return s // con espacios, «site:…», un correo…
  const n = m[1].toLowerCase(), ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(n)
  if (n === 'localhost' || n.endsWith('.localhost') || n[0] === '[' || ip) return '' // con espacios en la ruta también
  if (/\s/.test(s)) return s
  if (m[2] || s === host + '/' || hosts.includes(n)) return '' // backend:8080, backend/
  const p = n.replace(/\.$/, '').split('.'), fin = p[p.length - 1]
  if (p.length < 2 || p.some(x => !/^[\p{L}\p{N}_]([\p{L}\p{N}_-]*[\p{L}\p{N}_])?$/u.test(x)) || !/^(\p{L}{2,}|xn--[a-z\d-]+)$/u.test(fin)) return s
  // «node.js», «index.html»: archivos, no dominios (esas terminaciones no existen)
  return /^(js|ts|jsx|tsx|mjs|cjs|json|css|scss|html?|xml|ya?ml|txt|java|class|jar|war|pdf|png|jpe?g|gif|svg|webp|exe|sql|php|vue|svelte|log|csv|xlsx?|docx?|env|lock|toml|ini|cfg|conf|cpp|kt|rb|go|dll|bat|properties|gradle|jsp)$/.test(fin) ? s : ''
}

const ajustes = () => require('./ajustes'), cfg = () => ajustes().prefs.buscador || {}
// Una URL de buscador: http(s), con %s después del host
const valida = u => { try { const a = new URL(u.replaceAll('%s', 'uno')), b = new URL(u.replaceAll('%s', 'dos')); return u.includes('%s') && /^https?:$/.test(a.protocol) && a.origin === b.origin && a.href !== b.href } catch { return false } }
const propios = () => (Array.isArray(cfg().propios) ? cfg().propios : []).filter(x => x && typeof x.n === 'string' && x.n && typeof x.u === 'string' && valida(x.u))
const lista = () => [...Object.entries(MOTORES).map(([k, [n, u]]) => ({ k, n, u })), ...propios().map(x => ({ k: 'p:' + x.n, n: x.n, u: x.u, propio: true }))]
const actual = () => { const l = lista(); return l.find(x => x.k === cfg().motor) || l[0] }
const guardar = o => ajustes().save({ buscador: { ...cfg(), ...o } })
const elegir = k => { if (lista().some(x => x.k === k)) guardar({ motor: k }) }
const agregar = (n, u) => { // y queda elegido; con el nombre de uno propio, lo reemplaza
  n = String(n || '').trim().slice(0, 40); u = String(u || '').trim()
  if (!n) throw new Error(t('Ponle un nombre'))
  if (Object.values(MOTORES).some(x => x[0].toLowerCase() === n.toLowerCase())) throw new Error(t('Ya hay un buscador «{n}»', { n }))
  if (!valida(u)) throw new Error(t('La URL tiene que empezar con https:// y llevar %s donde va lo que se busca'))
  guardar({ propios: [...propios().filter(x => x.n !== n), { n, u }], motor: 'p:' + n })
}
const quitar = k => guardar({ propios: propios().filter(x => 'p:' + x.n !== k), ...(cfg().motor === k && { motor: 'duckduckgo' }) })

const url = q => actual().u.replaceAll('%s', () => encodeURIComponent(q))
// Lo escrito en la barra -> lo que se abre: una ruta que existe y las direcciones, tal cual (nav las completa)
const destino = (s, hosts) => { const { fix } = require('./comun'); if (/^file:/.test(fix(s))) return s; const q = busqueda(s, hosts); return q ? url(q) : s }

// Al revés: de la página de resultados de un buscador conocido, { q: lo buscado, m: su nombre }; null si no es una.
// La plantilla dice dónde va lo buscado: en un parámetro (los que agrega el sitio, como &ia=web, no importan) o en la ruta
const Z = 'zz0buscado0zz', sinW = h => h.replace(/^www\./, ''), reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const lector = () => {
  const l = lista().map(({ n, u }) => { const y = new URL(u.replaceAll('%s', Z)); return { n, host: sinW(y.host), par: [...y.searchParams], ruta: new RegExp('^' + y.pathname.split(Z).map(reEsc).join('([^/]+)') + '$') } })
  return u => {
    let x; try { x = new URL(u) } catch { return null }
    for (const { n, host, par, ruta } of l) {
      const r = sinW(x.host) === host && ruta.exec(x.pathname); if (!r || par.some(([k, v]) => v !== Z && x.searchParams.get(k) !== v)) continue
      const k = par.find(p => p[1] === Z); let q = k ? x.searchParams.get(k[0]) : r[1]
      if (!k && q) try { q = decodeURIComponent(q) } catch {}
      if (q?.trim()) return { q: q.trim(), m: n }
    }
    return null
  }
}
// El historial para mostrarlo: las búsquedas llevan q y m, y la misma no se repite (DuckDuckGo redirige y deja dos)
const leidas = l => { const de = lector(), ya = new Set(); return l.flatMap(x => { const c = de(x.u); if (!c) return [x]; const k = c.m + '\n' + c.q; return ya.has(k) ? [] : (ya.add(k), [{ ...x, ...c }]) }) }
// Las URLs que se ven como esa entrada: borrarla las borra todas
const iguales = (l, u) => { const de = lector(), c = de(u); return c ? l.map(x => x.u).filter(v => { const d = de(v); return d && d.q === c.q && d.m === c.m }) : [u] }

module.exports = { leidas, iguales, MOTORES, busqueda, valida, lista, actual, elegir, agregar, quitar, url, destino }
