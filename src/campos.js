// Autocompletado de los campos, como el de Edge o Chrome: lo que se escribe y se envía se recuerda y se ofrece la próxima
// vez, con una ✕ para quitarlo. campos.json (600), { "localhost:8080": { campo: [valores, el último usado primero] } }, por
// host y por perfil: solo localhost (con su perfil persistente) y los perfiles con nombre. No viaja con el sync.
// autocompletar() no corre en main: se serializa y se ejecuta en la página, en el mundo aislado 1001 (como selector.js).
// Los valores no pasan por la consola: avisa «arg:campos» y main lee la cola con COLA.
const fs = require('fs'), path = require('path')
const { t } = require('./idioma')
const { datos, readJson, writeJson, porPerfil } = require('./comun')
const { LOCAL } = require('./perfiles'), ajustes = require('./ajustes')

const MAX = 30, CAMPOS = 200 // valores por campo, campos por host

// data: { campo: [valores] } de este host; on: recordar y ofrecer; T: los textos (camposT())
function autocompletar(data, on, T) {
  const C = window.__argC ||= { cola: [], edit: new Set(), clave: new WeakSet() }; C.data = Object.assign(Object.create(null), data); C.on = on; C.T = T
  if (!on) { C.edit.clear(); C.cerrar?.() }
  if (C.host) return
  const host = C.host = document.createElement('argonauta-campos'), root = host.attachShadow({ mode: 'closed' })
  C.raiz = root // para las pruebas: el mundo aislado lo ve, la página no
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;display:none'
  const css = new CSSStyleSheet(); root.adoptedStyleSheets = [css] // construida: a un <style> lo bloquearía la CSP de la página (default-src 'self')
  css.replaceSync('#b{box-sizing:border-box;max-height:268px;overflow:auto;background:#1c1c1f;border:1px solid #3a3a40;border-radius:10px;' +
    'box-shadow:0 12px 32px #000a;padding:4px;font:13px system-ui;color:#eee;scrollbar-width:thin;scrollbar-color:#444 transparent}' +
    '.i{display:flex;align-items:center;gap:6px;height:30px;padding:0 4px 0 10px;border-radius:6px;cursor:pointer}' +
    '.i span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:pre}.i.s{background:#2b4f80}' +
    '.x{all:unset;box-sizing:border-box;width:22px;height:22px;border-radius:5px;display:grid;place-items:center;color:#999;font-size:12px;cursor:pointer}' +
    '.x:hover{background:#ffffff22;color:#fff}'); root.innerHTML = '<div id=b></div>'
  const b = root.getElementById('b')
  let campo = null, items = [], sel = -1, llenando = false
  const SECRETO = /passw|contrase|^(la_?)?clave$|pwd|secret|token|otp\b|cvv|cvc|captcha|card.?num|tarjeta|\bpin\b/i
  const attr = (e, a) => e.getAttribute(a) || ''
  const etiqueta = e => attr(e, 'aria-label') || [...(e.labels || [])].map(l => l.textContent).join(' ').trim() || attr(e, 'placeholder')
  // El name; si no hay, la etiqueta; el id, al final y sin números (los frameworks lo generan: mat-input-3)
  const nombre = e => (e.name || etiqueta(e) || e.id.replace(/\d+/g, '')).replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80)
  const sirve = e => {
    if (!C.on || !(e instanceof HTMLInputElement) || !/^(text|search|email|tel|url|number)$/.test(e.type) || e.disabled || e.readOnly) return false
    if (C.clave.has(e) || [e.name, e.id, etiqueta(e)].some(x => SECRETO.test(x))) return false // también una clave «a la vista»
    const ac = (attr(e, 'autocomplete') || (e.form ? attr(e.form, 'autocomplete') : '')).toLowerCase()
    if (/^(off|false)$|cc-|one-time|password/.test(ac)) return false
    if (e.hasAttribute('list') || attr(e, 'role') === 'combobox' || !/^(none)?$/.test(attr(e, 'aria-autocomplete'))) return false // ya tiene el suyo
    return !!nombre(e)
  }
  const tarjeta = v => { // un número de tarjeta (Luhn)
    const d = v.replace(/[ -]/g, ''); if (!/^\d{13,19}$/.test(d)) return false
    return [...d].reverse().reduce((s, c, i) => { const n = c * (i % 2 ? 2 : 1); return s + (n > 9 ? n - 9 : n) }, 0) % 10 === 0
  }
  const de = e => C.data[nombre(e)] || []
  const avisar = o => { C.cola.push(o); console.log('arg:campos') }

  // Recordar: solo lo que escribió el usuario (no lo que puso la página), al enviarlo
  const guardar = es => {
    for (const e of es) {
      C.edit.delete(e); const v = e.value.trim(), k = nombre(e)
      if (!sirve(e) || v.length < 2 || v.length > 200 || tarjeta(v)) continue
      C.data[k] = [v, ...de(e).filter(x => x !== v)]; avisar({ k, v })
    }
  }
  const editados = form => [...C.edit].filter(e => e.isConnected && e.form === form)
  const real = e => e.composedPath()[0] // dentro de un componente web, el campo de verdad
  addEventListener('submit', e => guardar(editados(real(e))), true)
  addEventListener('click', e => { // sin submit (Angular, React…): un botón común del formulario, o de la página si no hay formulario
    const x = e.isTrusted && real(e).closest?.('button, input[type=button], [role=button]'); if (!x || !C.edit.size) return
    const form = x.form || x.closest('form'); if (form && x.type === 'submit') return // llega el submit, si es válido
    if (x.type === 'reset' || /cancel|cerrar|close|limpiar|clear|reset|borrar|eliminar|delete/i.test(x.textContent + attr(x, 'aria-label') + (x.value || ''))) return
    guardar(editados(form || null))
  }, true)

  // El desplegable
  const cerrar = C.cerrar = () => { host.style.display = 'none'; campo = null; sel = -1 }
  C.visible = () => !!campo
  const ubicar = () => {
    if (!campo) return; if (!campo.isConnected) return cerrar()
    const r = campo.getBoundingClientRect(), s = host.style, w = Math.min(Math.max(r.width, 180), 440)
    b.style.width = w + 'px'; s.left = s.top = '0px'
    const o = host.getBoundingClientRect() // dentro de un <dialog> con transform, «fixed» no parte de la ventana
    const abajo = innerHeight - r.bottom >= o.height + 8 || r.top < o.height + 8
    s.left = Math.max(4, Math.min(r.left, innerWidth - w - 4)) - o.left + 'px'; s.top = (abajo ? r.bottom + 4 : r.top - o.height - 4) - o.top + 'px'
  }
  const marcar = n => { sel = n; [...b.children].forEach((x, i) => { x.classList.toggle('s', i === n); if (i === n) x.scrollIntoView({ block: 'nearest' }) }) }
  const abrir = (e, todo) => {
    if (!sirve(e)) return cerrar()
    const q = todo ? '' : e.value.trim().toLowerCase(), l = de(e).filter(v => v.toLowerCase().includes(q) && v !== e.value)
    items = [...l.filter(v => v.toLowerCase().startsWith(q)), ...l.filter(v => !v.toLowerCase().startsWith(q))]
    if (!items.length) return cerrar()
    campo = e; entera = !!todo
    b.replaceChildren(...items.map((v, i) => {
      const d = document.createElement('div'), s = document.createElement('span'), x = document.createElement('button')
      d.className = 'i'; d.dataset.i = i; s.textContent = s.title = v; x.className = 'x'; x.textContent = '✕'; x.title = C.T.quitar; x.tabIndex = -1
      d.append(s, x); return d
    }))
    const en = e.closest('dialog[open]') || document.documentElement // con un <dialog> modal, lo de afuera no recibe clics
    if (host.parentNode !== en) en.append(host)
    window.__arg?.close?.(); host.style.display = 'block'; sel = -1; b.scrollTop = 0; ubicar()
  }
  const elegir = i => {
    const e = campo, v = items[i]; cerrar(); if (!e || v === undefined) return
    llenando = true // con el setter nativo y sus eventos, para que React, Vue, etc. lo noten
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v)
    for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true, composed: true }))
    llenando = false; C.edit.add(e)
  }
  const quitar = i => {
    const e = campo, v = items[i]; if (!e || v === undefined) return
    const k = nombre(e); C.data[k] = de(e).filter(x => x !== v); avisar({ k, v, quitar: true })
    const n = Math.min(i, items.length - 2); abrir(e, entera); if (campo && sel0) marcar(n)
  }
  let sel0 = false, entera = false // al quitar con el teclado, la selección pasa al siguiente
  // Los clics del desplegable no llegan a la página: si no, un modal o un menú creería que se hizo clic afuera
  for (const k of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend']) b.addEventListener(k, e => {
    e.stopPropagation(); if (k === 'mousedown') e.preventDefault() // el campo no pierde el foco
    if (k !== 'click') return
    const d = e.target.closest('.i'); if (!d) return
    if (e.target.closest('.x')) { sel0 = false; quitar(+d.dataset.i) } else elegir(+d.dataset.i)
  })
  b.addEventListener('mouseover', e => { const d = e.target.closest('.i'); if (d && +d.dataset.i !== sel) { sel = +d.dataset.i; for (const x of b.children) x.classList.toggle('s', x === d) } })

  addEventListener('focusin', e => { const x = real(e); if (x.type === 'password') C.clave.add(x) }, true)
  addEventListener('input', e => {
    const x = real(e); if (llenando || !e.isTrusted || !(x instanceof HTMLInputElement)) return
    if (x.type === 'password') return C.clave.add(x)
    if (sirve(x)) { C.edit.add(x); abrir(x) }
  }, true)
  // En un login con usuarios guardados (selector.js), el primer clic muestra esos; el siguiente, lo ya escrito en el campo
  let ofrecido = false
  addEventListener('mousedown', e => { ofrecido = window.__arg?.ofrecido === real(e) }, true)
  addEventListener('click', e => {
    const x = real(e); if (!e.isTrusted || !(x instanceof HTMLInputElement) || campo || (window.__arg?.login?.(x) && !ofrecido)) return
    abrir(x)
  }, true)
  addEventListener('focusout', () => setTimeout(() => { if (campo && !campo.matches(':focus')) cerrar() }), true)
  addEventListener('scroll', e => { if (e.target !== host) ubicar() }, true); addEventListener('resize', ubicar)
  addEventListener('keydown', e => {
    const x = real(e); if (!e.isTrusted || e.isComposing || !(x instanceof HTMLInputElement) || window.__arg?.visible?.()) return // con el de Usuarios de prueba abierto, las teclas son suyas
    if (!campo) {
      if (e.key === 'ArrowDown' && x.type !== 'number' && !e.ctrlKey && !e.altKey && !e.metaKey) { abrir(x, true); if (campo) { marcar(0); e.preventDefault(); e.stopImmediatePropagation() } }
      // Enter sin un botón que envíe: no habrá submit
      else if (e.key === 'Enter' && C.edit.has(x) && !x.form?.querySelector('button:not([type]), [type=submit], [type=image]')) guardar([x])
      return
    }
    const n = items.length
    if (e.key === 'ArrowDown') marcar(sel + 1 >= n ? 0 : sel + 1)
    else if (e.key === 'ArrowUp') marcar(sel <= 0 ? n - 1 : sel - 1)
    else if (e.key === 'Enter' && sel >= 0) elegir(sel)
    else if (e.key === 'Delete' && e.shiftKey && sel >= 0) { sel0 = true; quitar(sel) }
    else if (e.key === 'Escape') cerrar()
    else { // sin nada elegido, Enter envía como siempre
      if (e.key === 'Tab' && sel >= 0) elegir(sel)
      else if (e.key === 'Enter') { const y = C.edit.has(x) && !x.form?.querySelector('button:not([type]), [type=submit], [type=image]'); cerrar(); if (y) guardar([x]) }
      return
    }
    e.preventDefault(); e.stopImmediatePropagation()
  }, true)
}

// Lo que anotó la página, con su host (main vacía la cola)
const COLA = '(() => { const C = window.__argC; if (!C) return ""; const q = C.cola; C.cola = []; return JSON.stringify({ host: location.host, q }) })()'
const camposT = () => ({ quitar: t('Quitar de las sugerencias (Shift+Supr)') })
const activo = () => ajustes.prefs.campos !== false

module.exports = porPerfil((dir, p) => {
  const CAMPOS_F = path.join(p ? datos(p) : LOCAL, 'campos.json')
  const obj = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {}
  const camposDe = host => Object.fromEntries(Object.entries(obj(readJson(CAMPOS_F).all[host])).filter(([, l]) => Array.isArray(l)).map(([k, l]) => [k, l.filter(v => typeof v === 'string')]))
  const aplicar = (host, q) => { // [{ k, v, quitar }]
    const { all, err } = readJson(CAMPOS_F); if (err) throw new Error(err)
    const m = new Map(Object.entries(obj(all[host])))
    for (const { k, v, quitar } of q) {
      if (typeof k !== 'string' || !k || typeof v !== 'string' || !v || v.length > 200) continue
      const l = (Array.isArray(m.get(k)) ? m.get(k) : []).filter(x => x !== v); if (!quitar) l.unshift(v)
      m.delete(k); if (l.length) m.set(k, l.slice(0, MAX)) // al final: el campo usado hace más tiempo es el primero que sale
    }
    if (m.size) all[host] = Object.fromEntries([...m].slice(-CAMPOS)); else delete all[host]
    writeJson(CAMPOS_F, all, 0o600)
  }
  const todo = () => { const { all, err } = readJson(CAMPOS_F); return { all: Object.fromEntries(Object.keys(all).map(h => [h, camposDe(h)])), err } } // para Ajustes › Autocompletado
  const borrar = (h, k) => { // un campo, o el sitio entero sin k
    const { all, err } = readJson(CAMPOS_F); if (err) throw new Error(err)
    if (k !== undefined && all[h]) delete all[h][k]
    if (k === undefined || !Object.keys(obj(all[h])).length) delete all[h]
    writeJson(CAMPOS_F, all, 0o600)
  }
  const olvidar = () => fs.rmSync(CAMPOS_F, { force: true })
  return { CAMPOS_F, camposDe, aplicar, todo, borrar, olvidar }
})
Object.assign(module.exports, { autocompletar, COLA, camposT, activo })
