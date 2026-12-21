// La documentación: buscar (oculta las secciones que no tienen lo escrito) y marcar en el índice la que se está leyendo
const secs = [...document.querySelectorAll('main section')], links = new Map([...document.querySelectorAll('.indice a')].map(a => [a.hash.slice(1), a]))
const llano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const textos = new Map(secs.map(s => [s, llano(s.textContent)]))
const buscar = () => {
  const ps = llano(q.value).split(/\s+/).filter(Boolean); let n = 0
  for (const s of secs) { const si = ps.every(p => textos.get(s).includes(p)); s.hidden = !si; links.get(s.id).parentNode.hidden = !si; n += si }
  for (const h of document.querySelectorAll('.indice h2')) h.hidden = [...h.nextElementSibling.children].every(l => l.hidden)
  nada.hidden = n > 0
}
q.oninput = () => { buscar(); scrollTo(0, 0) }
q.onkeydown = e => { if (e.key === 'Escape') { q.value = ''; buscar() } }
addEventListener('keydown', e => { if (e.key === '/' && !e.ctrlKey && !e.altKey && !e.metaKey && document.activeElement !== q) { e.preventDefault(); q.focus() } })
const marcar = () => {
  const vis = secs.filter(s => !s.hidden), fin = innerHeight + scrollY >= document.body.scrollHeight - 4
  const s = fin && scrollY ? vis.at(-1) : vis.findLast(s => s.getBoundingClientRect().top < 120) || vis[0]
  for (const [id, a] of links) id === s?.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')
}
addEventListener('scroll', marcar, { passive: true }); marcar()
// El enlace al otro idioma lleva a la misma sección
idioma.onclick = () => { const a = document.querySelector('.indice a[aria-current]'); if (a) idioma.hash = a.hash }
