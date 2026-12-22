// Desplegable de usuarios de prueba en los login. picker() no corre en main: se serializa (String(picker)) y se ejecuta en la
// página, en el mundo aislado 1001 (comparte el DOM, no las variables). Elegir avisa arg:login:<i>[:s]; main responde con
// __arg.fill(usuario, clave, enviar). list: [{ n: nombre, u: usuario }]; show: abrirlo ya (Ctrl+U); warn: usuarios.json legible por otros;
// T: los textos (pickerT()).

const { t } = require('./idioma')

function picker(list, show, warn, T) {
  const A = window.__arg ||= {}; A.list = list; A.warn = warn; A.T = T
  if (!A.box) {
    const host = A.box = document.createElement('argonauta-usuarios'), root = host.attachShadow({ mode: 'closed' })
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;display:none'
    root.innerHTML = '<style>#b{min-width:260px;max-width:440px;background:#1c1c1f;border:1px solid #3a3a40;border-radius:10px;' +
      'box-shadow:0 12px 32px #000a;padding:4px;font:13px system-ui;color:#ddd}.i{padding:7px 10px;border-radius:6px;' +
      'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}.i b{color:#fff;font-weight:600}' +
      '.i span{color:#888;margin-left:8px}.i.s{background:#2b4f80}.i.s span{color:#cde}.m{padding:6px 10px;color:#888;font-size:12px}' +
      '.w{padding:6px 10px;color:#e8a33d;font-size:12px}</style><div id=b></div>'
    const b = root.getElementById('b'), text = e => e instanceof HTMLInputElement && /^(text|email|tel)$/.test(e.type)
    const shown = e => e.offsetParent !== null, pwOf = e => [...(e.form || document).querySelectorAll('input[type=password]')].find(shown)
    const login = e => e instanceof HTMLInputElement && !e.disabled && !e.readOnly && (e.type === 'password' || (text(e) && !!pwOf(e)))
    let sel = 0, field = null, timer
    const div = (c, t) => Object.assign(document.createElement('div'), { className: c, textContent: t ?? '' })
    const close = A.close = () => { host.style.display = 'none'; field = null }
    // Para campos.js (lo ya escrito en ese campo), que comparte el mundo: el primer foco es de las credenciales (ofrecido);
    // al escribir o con otro clic, le toca a él
    A.visible = () => host.style.display !== 'none'; A.login = e => A.list.length > 0 && login(e)
    const place = () => {
      if (!field) return Object.assign(host.style, { top: '16px', left: '50%', transform: 'translateX(-50%)' })
      const r = field.getBoundingClientRect(); Object.assign(host.style, { top: r.bottom + 4 + 'px', left: r.left + 'px', transform: '' })
    }
    const render = msg => {
      const items = msg ? [div('m', msg)] : !A.list.length ? [div('m', A.T.nadie.replace('{h}', location.host))]
        : A.list.map((x, i) => {
          // el usuario, que es lo que se escribe, en blanco; el nombre (la descripción: «admin», «sin permisos»), en gris
          const d = div('i' + (i === sel ? ' s' : '')); d.append(Object.assign(document.createElement('b'), { textContent: x.u || x.n }))
          if (x.u && x.n && x.u !== x.n) d.append(Object.assign(document.createElement('span'), { textContent: x.n }))
          d.dataset.i = i; return d
        }).concat(div('m', A.T.ayuda))
      if (A.warn) items.push(div('w', A.T.permisos))
      b.replaceChildren(...items)
    }
    // Ratón, en el contenedor: si cada ítem volviera a dibujar la lista al pasar por encima, el nodo bajo el cursor
    // cambiaría sin parar (mouseenter otra vez) y el clic caería en uno que ya no está. mousedown sin foco: el campo no se cierra
    const item = e => e.target.closest?.('.i[data-i]')
    b.onmousedown = e => { e.preventDefault(); const d = item(e); if (d) choose(+d.dataset.i, e.shiftKey) }
    b.onmouseover = e => { const d = item(e); if (d && +d.dataset.i !== sel) { sel = +d.dataset.i; for (const x of b.children) x.classList.toggle('s', x === d) } }
    const open = (e, msg) => {
      clearTimeout(timer); window.__argC?.cerrar?.(); A.ofrecido = e; field = e; sel = 0; A.target = e || A.target
      if (!host.isConnected) document.documentElement.append(host)
      render(msg); host.style.display = 'block'; place()
      if (msg) timer = setTimeout(close, 2500)
    }
    const choose = (i, submit) => { close(); A.pedido = `${i}${submit ? ':s' : ''}`; console.log(`arg:login:${A.pedido}`) } // A.pedido: main lo confirma (la página también escribe en la consola)
    A.fill = (u, p, submit) => { // lo llama main con la clave, después de elegir
      const t = A.target; if (!t?.isConnected) return
      const pw = t.type === 'password' ? t : pwOf(t), scope = (pw || t).form || document
      const user = t.type !== 'password' ? t : [...scope.querySelectorAll('input')].filter(e => text(e) && shown(e) &&
        pw.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING).at(-1)
      const set = (e, v) => { // con el setter nativo y eventos input/change, para que React, Vue, etc. lo noten
        if (!e) return; e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v)
        for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true }))
      }
      A.filling = true; set(user, u); set(pw, p); A.filling = false; close()
      if (submit) { const s = scope.querySelector('button[type=submit],input[type=submit],button:not([type])'); s ? s.click() : (pw || t).form?.requestSubmit() }
    }
    A.open = () => { // Ctrl+U
      const a = document.activeElement, e = login(a) || text(a) ? a : [...document.querySelectorAll('input[type=password]')].find(shown)
      if (!e) return open(null, A.T.campo)
      if (e !== a) { A.filling = true; e.focus(); A.filling = false }
      open(e)
    }
    addEventListener('focusin', e => { if (!A.filling && A.list.length && login(e.target)) open(e.target) }, true)
    addEventListener('click', e => { if (A.list.length && host.style.display === 'none' && !window.__argC?.visible?.() && login(e.target)) open(e.target) }, true)
    addEventListener('input', e => { if (e.isTrusted && !A.filling && field) close() }, true) // está escribiendo otro usuario: Enter no debe elegir uno de la lista
    addEventListener('focusout', () => { A.ofrecido = null }, true)
    addEventListener('focusout', () => setTimeout(() => { if (field && document.activeElement !== field) close() }), true)
    addEventListener('scroll', place, true); addEventListener('resize', place)
    addEventListener('keydown', e => {
      if (host.style.display === 'none' || !field || !e.isTrusted) return // solo teclas de verdad: un Enter de la página no elige
      const n = A.list.length
      if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { sel = (sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; render() }
      else if (n && e.key === 'Enter') choose(sel, e.shiftKey)
      else if (e.key === 'Escape') close()
      else return
      e.preventDefault(); e.stopImmediatePropagation()
    }, true)
  }
  if (show) A.open()
}

// Los textos del desplegable, ya traducidos (picker no ve t: corre en la página)
const pickerT = () => ({ nadie: t('No hay usuarios para {h} en usuarios.json'), ayuda: t('Clic o Enter rellena · con Shift, también envía · Esc cierra'),
  permisos: t('usuarios.json lo pueden leer otros usuarios: chmod 600'), campo: t('No hay un campo de usuario o contraseña en esta página') })

module.exports = { picker, pickerT }
