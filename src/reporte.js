// Reporte de error (Ctrl+Alt+R, problemas.js): la petición como curl, sin secretos, y el Markdown. Sin efectos: quien
// lo llama guarda la captura, el .md y lo copia al portapapeles.
const os = require('os')
const red = require('./red'), { home } = require('./comun'), { t, actual } = require('./idioma')

const curl = r => { // la petición como curl, con sus encabezados (sin los de HTTP/2 ni Content-Length) y su cuerpo
  const q = x => `'${String(x).replace(/'/g, "'\\''")}'`
  const h = Object.entries(r.reqHeaders || {}).filter(([k]) => !k.startsWith(':') && !/^content-length$/i.test(k)).map(([k, v]) => ` \\\n  -H ${q(`${k}: ${v}`)}`).join('')
  return `curl${r.method !== 'GET' ? ` -X ${r.method}` : ''} ${q(r.url)}${h}${r.post ? ` \\\n  --data-raw ${q(r.post)}` : ''}`
}

// Para la consola de las DevTools: los encabezados que el navegador no deja poner (o pone solo) quedan fuera; las cookies
// las manda él (credentials)
const NO_FETCH = /^(:|host$|cookie$|content-length$|connection$|keep-alive$|accept-encoding$|user-agent$|referer$|origin$|sec-|proxy-|te$|trailer$|transfer-encoding$|upgrade$|via$|date$|expect$|dnt$|access-control-request)/i
const fetchJs = r => {
  const h = Object.fromEntries(Object.entries(r.reqHeaders || {}).filter(([k]) => !NO_FETCH.test(k))), o = []
  if (r.method && r.method !== 'GET') o.push(`method: ${JSON.stringify(r.method)}`)
  if (Object.keys(h).length) o.push(`headers: ${JSON.stringify(h, null, 2).replace(/\n/g, '\n  ')}`)
  if (r.post) o.push(`body: ${JSON.stringify(r.post)}`)
  o.push("credentials: 'include'")
  return `await fetch(${JSON.stringify(r.url)}, {\n  ${o.join(',\n  ')}\n})`
}
const fetchOpts = r => ({ method: r.method || 'GET', headers: Object.fromEntries(Object.entries(r.reqHeaders || {}).filter(([k]) => !NO_FETCH.test(k))),
  ...(r.post && !/^(GET|HEAD)$/.test(r.method) && { body: r.post }), credentials: 'include' }) // para repetirla desde la página

const SECRET = /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-csrf-token|x-xsrf-token)$/i
const SECRET_KEY = /pass|clave|contraseña|token|secret|api.?key/i
const redact = r => { // los encabezados con credenciales (y los extra de encabezados.json) y las claves del cuerpo
  const extra = Object.keys(red.headersFor(r.url) || {}).map(k => k.toLowerCase())
  const reqHeaders = Object.fromEntries(Object.entries(r.reqHeaders || {}).map(([k, v]) => [k, SECRET.test(k) || extra.includes(k.toLowerCase()) ? '<oculto>' : v]))
  let post = r.post || ''
  try { post = JSON.stringify(JSON.parse(post), (k, v) => SECRET_KEY.test(k) && typeof v !== 'object' ? '<oculto>' : v) }
  catch { if (/^[^=&\s]+=/.test(post)) post = post.split('&').map(x => { const [k] = x.split('='); return SECRET_KEY.test(decodeURIComponent(k)) ? `${k}=<oculto>` : x }).join('&') }
  return { ...r, reqHeaders, post }
}

const fence = (lang, t) => '```' + lang + '\n' + String(t).replace(/```/g, '``​`') + '\n```'
const stackOf = e => e.stack && e.stack.startsWith(e.msg.replace(/^Uncaught /, '')) ? e.stack : [e.msg, e.stack].filter(Boolean).join('\n')

// o: { titulo, u, when, size: [ancho, alto], states, png (o ''), errs, fails (ya sin secretos), secs (info.secciones) }
const markdown = o => {
  const pkg = require('../package.json'), out = [`# ${t('Reporte: {t}', { t: o.titulo || o.u })}`, '',
    `- **URL:** ${o.u}`, `- **${t('Fecha')}:** ${o.when.toLocaleString(actual)}`,
    `- **${t('Navegador')}:** argonauta ${pkg.version} · Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · ${os.type()} ${os.release()}`,
    `- **${t('Página')}:** ${o.size[0]} × ${o.size[1]}${o.states.length ? ` · ${o.states.join(' · ')}` : ''}`,
    ...(o.png ? [`- **${t('Captura')}:** ${home(o.png)}`] : []), '']
  out.push(`## ${t('Errores de la consola ({n})', { n: o.errs.length })}`, '')
  if (!o.errs.length) out.push(t('Ninguno.'), '')
  o.errs.forEach((e, i) => out.push(`### ${i + 1}. ${e.msg.split('\n')[0].slice(0, 200)}${e.count > 1 ? ` (× ${e.count})` : ''}`, '',
    `${e.tipo}${e.src ? ` · \`${e.src}\`` : ''}`, '', fence('text', stackOf(e)), ''))
  out.push(`## ${t('Peticiones que fallaron ({n})', { n: o.fails.length })}`, '')
  if (!o.fails.length) out.push(t('Ninguna.'), '')
  o.fails.forEach((r, i) => out.push(`### ${i + 1}. \`${r.method} ${red.short(r.url, o.u)}\` → ${red.why(r)}`, '', fence('bash', curl(r)), '',
    ...(r.body ? [(r.body.length > 3000 ? t('Respuesta (los primeros 3000 caracteres)') : t('Respuesta')) + ':', '', fence(/json/.test(r.mime || '') ? 'json' : 'text', r.body.slice(0, 3000)), ''] : [])))
  out.push('## ' + t('Información de la página'), '', ...o.secs.flatMap(s => [`**${s.t}**`, '', ...s.filas.map(([k, v]) => `- ${k}: ${v}`), '']))
  return out.join('\n')
}

module.exports = { curl, fetchJs, fetchOpts, redact, markdown }
