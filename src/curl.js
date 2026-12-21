// Leer un comando curl (para escribirlo, reporte.js). Sin efectos.
// Uno pegado (de la documentación, de Postman, de las DevTools) -> { method, url, headers, body }, o null
const deCurl = s => {
  if (!/^\s*curl(\.exe)?\s/.test(s)) return null
  const a = []; let p = null // las palabras, con las comillas de sh: '…', "…", $'…' y \
  s = s.replace(/\\\r?\n/g, ' ')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (/\s/.test(c)) { if (p !== null) a.push(p); p = null; continue }
    p ??= ''
    if (c === "'") { const f = s.indexOf("'", i + 1); if (f < 0) return null; p += s.slice(i + 1, f); i = f }
    else if (c === '"' || (c === '$' && s[i + 1] === "'")) {
      const ansi = c === '$', q = ansi ? "'" : '"'; if (ansi) i++
      for (i++; i < s.length && s[i] !== q; i++) {
        if (s[i] !== '\\') { p += s[i]; continue }
        const e = s[++i]
        if (!ansi) p += /["\\$`]/.test(e) ? e : '\\' + e
        else if (e === 'u' || e === 'x') { const h = (e === 'u' ? /^[0-9a-f]{1,4}/i : /^[0-9a-f]{1,2}/i).exec(s.slice(i + 1))?.[0] || ''; p += String.fromCharCode(parseInt(h || '0', 16)); i += h.length }
        else p += { n: '\n', r: '\r', t: '\t' }[e] ?? e
      }
      if (i >= s.length) return null
    } else if (c === '\\') p += s[++i] ?? ''
    else p += c
  }
  if (p !== null) a.push(p)
  const o = { method: '', url: '', headers: [], body: '' }, datos = []; let get = false
  const CON = /^(-[oAebFTmxcCKwEYyzQ]|--(output|user-agent|referer|form|upload-file|max-time|connect-timeout|proxy|cookie-jar|cacert|cert|key|write-out|retry|resolve|config))$/
  for (let i = 1; i < a.length; i++) {
    let k = a[i], v = null
    const junto = /^(-[XHdub])(.+)$/s.exec(k), igual = /^(--[\w-]+)=(.*)$/s.exec(k)
    if (junto) [, k, v] = junto; else if (igual) [, k, v] = igual
    const val = () => v ?? a[++i] ?? ''
    if (k === '-X' || k === '--request') o.method = val().toUpperCase()
    else if (k === '-H' || k === '--header') o.headers.push(val())
    else if (k === '--json') { datos.push(val()); o.headers.push('Content-Type: application/json', 'Accept: application/json') }
    else if (k === '--data-urlencode') { const d = val(), j = d.indexOf('='); datos.push(j < 0 ? encodeURIComponent(d) : d.slice(0, j + 1).replace(/^=/, '') + encodeURIComponent(d.slice(j + 1))) }
    else if (/^(-d|--data(-raw|-binary|-ascii)?)$/.test(k)) datos.push(val())
    else if (k === '-u' || k === '--user') o.headers.push('Authorization: Basic ' + Buffer.from(val()).toString('base64'))
    else if (k === '-b' || k === '--cookie') o.headers.push('Cookie: ' + val())
    else if (k === '-A' || k === '--user-agent') o.headers.push('User-Agent: ' + val())
    else if (k === '-e' || k === '--referer') o.headers.push('Referer: ' + val())
    else if (k === '-I' || k === '--head') o.method ||= 'HEAD'
    else if (k === '-G' || k === '--get') get = true
    else if (k === '--url') o.url = val()
    else if (CON.test(k)) val()
    else if (!k.startsWith('-')) o.url ||= k
  }
  if (!o.url) return null
  o.body = datos.join('&')
  if (get && o.body) { o.url += (o.url.includes('?') ? '&' : '?') + o.body; o.body = '' }
  else if (o.body && !o.headers.some(h => /^content-type\s*:/i.test(h))) o.headers.push('Content-Type: application/x-www-form-urlencoded') // lo que haría curl
  o.method ||= o.body ? 'POST' : 'GET'
  return { ...o, headers: o.headers.join('\n') }
}

module.exports = { deCurl }
