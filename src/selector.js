// Desplegable de usuarios de prueba en los login. picker() no corre en main: se serializa (String(picker)) y se ejecuta en la
// página, en el mundo aislado 1001 (comparte el DOM, no las variables). Elegir avisa arg:login:<i>[:s]; main responde con
// __arg.fill(usuario, clave, enviar). list: [{ n: nombre, u: usuario, g: grupo ('' = de prueba; o el gestor: gestores.js),
// a: una acción (desbloquear), m: un aviso que no se elige }]; show: abrirlo ya (Ctrl+U), o 'foco': solo si el foco está en un login
// (llegó lo del gestor); warn: usuarios.json legible por otros; T: los textos (pickerT()); G: hay gestores activos ('otp' en localhost: solo sus códigos): al enfocar un
// login, se piden una vez (arg:login:buscar) y main vuelve a llamar con la lista completa.
// Accesibilidad: role=listbox y option (aria-selected), y #voz (role=status) dice la elegida al moverse con las flechas («ana, admin, 1 de 3»):
// el foco sigue en el campo de la página (aria-activedescendant no cruza el shadow DOM, y no se tocan los atributos de la página).
// Con muchas, tiene alto máximo y se desplaza a la elegida; sin lugar abajo, se abre arriba del campo.
// Códigos de verificación (OTP): al enfocar un campo de código con un gestor activo, avisa arg:otp:buscar; main responde con
// __arg.ponerOtps(lista) (los códigos ya calculados, totp.js) y, al elegir uno (arg:otp:<i>), __arg.fillOtp(código).

const { t } = require('./idioma')

function picker(list, show, warn, T, G) {
  const A = window.__arg ||= {}; A.list = list; A.warn = warn; A.T = T; A.G = G
  if (!A.box) {
    const host = A.box = document.createElement('argonauta-usuarios'), root = host.attachShadow({ mode: 'closed' })
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;display:none'
    const css = new CSSStyleSheet(); root.adoptedStyleSheets = [css] // construida: a un <style> lo bloquearía la CSP de la página (default-src 'self')
    css.replaceSync('#b{min-width:260px;max-width:440px;max-height:var(--alto,360px);overflow-y:auto;overscroll-behavior:contain;background:#1c1c1f;border:1px solid #3a3a40;border-radius:10px;' +
      'box-shadow:0 12px 32px #000a;padding:4px;font:13px system-ui;color:#ddd}.i{padding:7px 10px;border-radius:6px;' +
      'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}.i b{color:#fff;font-weight:600}' +
      '.i span{color:#888;margin-left:8px}.i.s{background:#2b4f80}.i.s span{color:#cde}.m{padding:6px 10px;color:#888;font-size:12px}' +
      '.w{padding:6px 10px;color:#e8a33d;font-size:12px}.g{padding:8px 10px 3px;color:#888;font-size:11px;font-weight:600;' +
      'text-transform:uppercase;letter-spacing:.04em}.i.a b{color:#8ab4f8;font-weight:500}.n{padding:5px 10px;color:#999;font-size:12px}' +
      '#voz{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}' +
      '@media (forced-colors:active){.i.s{outline:2px solid Highlight}}'); root.innerHTML = '<div id=b role=listbox></div><div id=voz role=status></div>'
    A.raiz = root // para las pruebas: el mundo aislado lo ve, la página no
    const b = root.getElementById('b'), voz = root.getElementById('voz'), text = e => e instanceof HTMLInputElement && /^(text|email|tel)$/.test(e.type)
    const shown = e => e.offsetParent !== null, pwOf = e => [...(e.form || document).querySelectorAll('input[type=password]')].find(shown)
    const login = e => e instanceof HTMLInputElement && !e.disabled && !e.readOnly && (e.type === 'password' || (text(e) && !!pwOf(e)))
    // Un campo para el código de verificación: autocomplete=one-time-code, o lo dice su nombre; o una de las cajitas de a un dígito
    const PISTA = /(^|[^a-z])(otp|totp|2fa|mfa|one.?time|verification|verify|verif|authenticator|token|code|codigo|código|pin)([^a-z]|$)/i
    const codigo = e => e instanceof HTMLInputElement && !e.disabled && !e.readOnly && /^(text|tel|number|password|)$/.test(e.type) && !login(e) &&
      (e.autocomplete === 'one-time-code' || PISTA.test([e.name, e.id, e.placeholder, e.getAttribute('aria-label'), e.autocomplete].join(' ')) || (e.maxLength === 1 && /numeric|decimal/.test(e.inputMode)))
    let sel = 0, field = null, timer, modo = 'login' // modo: lo que muestra, los usuarios o los códigos
    A.otps ||= []
    const L = () => modo === 'otp' ? A.otps : A.list
    const elegibles = () => L().map((x, i) => x.m ? -1 : i).filter(i => i >= 0)
    const div = (c, t) => Object.assign(document.createElement('div'), { className: c, textContent: t ?? '' })
    const close = A.close = () => { host.style.display = 'none'; field = null }
    // Para campos.js (lo ya escrito en ese campo), que comparte el mundo: el primer foco es de las credenciales (ofrecido);
    // al escribir o con otro clic, le toca a él
    A.visible = () => host.style.display !== 'none'; A.modo = () => modo; A.login = e => A.list.length > 0 && login(e)
    const place = () => {
      if (!field) return Object.assign(host.style, { top: '16px', left: '50%', transform: 'translateX(-50%)', bottom: '' })
      const r = field.getBoundingClientRect(), abajo = innerHeight - r.bottom - 12, arriba = r.top - 12
      const sube = abajo < Math.min(b.scrollHeight, 200) && arriba > abajo // sin lugar abajo: arriba del campo
      b.style.setProperty('--alto', Math.max(120, Math.min(360, sube ? arriba : abajo)) + 'px')
      const left = Math.max(4, Math.min(r.left, innerWidth - Math.min(440, b.offsetWidth || 260) - 4)) // sin salirse por la derecha
      Object.assign(host.style, sube ? { top: '', bottom: innerHeight - r.top + 4 + 'px', left: left + 'px', transform: '' } : { top: r.bottom + 4 + 'px', bottom: '', left: left + 'px', transform: '' })
    }
    // Lo que dice el lector de pantalla de la elegida
    const anuncia = () => {
      const l = elegibles(), x = L()[sel]; if (!x || !l.includes(sel)) return
      voz.textContent = [x.u || x.n || x.codigo, x.u && x.n && x.u !== x.n ? x.n : '', x.g || '', `${l.indexOf(sel) + 1} / ${l.length}`].filter(Boolean).join(', ')
    }
    const marca = () => { // la elegida, sin volver a dibujar: a la vista si la lista se desplaza
      for (const d of b.querySelectorAll('.i[data-i]')) { const si = +d.dataset.i === sel; d.classList.toggle('s', si); d.setAttribute('aria-selected', si) }
      b.querySelector('.i.s')?.scrollIntoView({ block: 'nearest' }); anuncia()
    }
    const render = msg => {
      const l = L(), grupos = new Set(l.map(x => x.g || '')).size > 1 || l.some(x => x.g) // con un gestor, cada grupo con su título
      const items = msg ? [div('m', msg)] : !l.length ? [div('m', A.T.nadie.replace('{h}', location.host))]
        : l.flatMap((x, i) => {
          const h = grupos && (i === 0 || (l[i - 1].g || '') !== (x.g || '')) ? [div('g', x.g || A.T.prueba)] : []
          if (x.m) return [...h, div('n', x.m)]
          // el usuario, que es lo que se escribe, en blanco; el nombre (la descripción: «admin», «sin permisos»), en gris
          const d = div('i' + (x.a ? ' a' : '') + (i === sel ? ' s' : '')); d.append(Object.assign(document.createElement('b'), { textContent: x.u || x.n }))
          if (x.u && x.n && x.u !== x.n) d.append(Object.assign(document.createElement('span'), { textContent: x.n }))
          d.setAttribute('role', 'option'); d.setAttribute('aria-selected', i === sel); d.title = [x.u, x.n].filter(Boolean).filter((v, k, a) => a.indexOf(v) === k).join(' · ') // entero, si no cabe
          d.dataset.i = i; return [...h, d]
        }).concat(elegibles().length ? div('m', modo === 'otp' ? A.T.ayudaOtp : A.T.ayuda) : [])
      if (A.warn) items.push(div('w', A.T.permisos))
      b.replaceChildren(...items)
    }
    // Ratón, en el contenedor: si cada ítem volviera a dibujar la lista al pasar por encima, el nodo bajo el cursor
    // cambiaría sin parar (mouseenter otra vez) y el clic caería en uno que ya no está. mousedown sin foco: el campo no se cierra
    const item = e => e.target.closest?.('.i[data-i]')
    b.onmousedown = e => { e.preventDefault(); const d = item(e); if (d) choose(+d.dataset.i, e.shiftKey) }
    b.onmouseover = e => { const d = item(e); if (d && +d.dataset.i !== sel) { sel = +d.dataset.i; for (const x of b.querySelectorAll('.i[data-i]')) { x.classList.toggle('s', x === d); x.setAttribute('aria-selected', x === d) } } }
    const open = (e, msg, m = 'login') => {
      clearTimeout(timer); window.__argC?.cerrar?.(); modo = m; A.ofrecido = e; field = e; sel = elegibles()[0] ?? 0; A.target = e || A.target
      if (!host.isConnected) document.documentElement.append(host)
      render(msg); host.style.display = 'block'; place(); b.scrollTop = 0; msg ? voz.textContent = msg : anuncia()
      if (msg) timer = setTimeout(close, 2500)
    }
    const choose = (i, submit) => { close(); A.pedido = `${modo}:${i}${submit && modo === 'login' ? ':s' : ''}`; console.log(`arg:${A.pedido}`) } // A.pedido: main lo confirma (la página también escribe en la consola)
    A.ponerOtps = l => { A.otps = l; const a = document.activeElement; if (codigo(a)) open(a, null, 'otp') } // llegaron los códigos
    A.fillOtp = c => { // en el campo; si es una de las cajitas de a un dígito, un carácter en cada una, desde la primera
      const t = A.target; if (!t?.isConnected) return
      const set = (e, v) => { e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true })) }
      let cajas = [t]
      if (t.maxLength === 1) for (let p = t.parentElement; p && p !== document.body; p = p.parentElement) {
        const l = [...p.querySelectorAll('input')].filter(e => e.maxLength === 1 && shown(e)); if (l.length >= c.length) { cajas = l; break }
      }
      A.filling = true
      if (cajas.length > 1) [...c].forEach((d, i) => cajas[i] && set(cajas[i], d)); else set(t, c)
      A.filling = false; close()
    }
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
    A.rellenarAqui = (u, p) => { // el menú contextual y la bóveda: en el campo enfocado, o en el login de la página (false: no hay)
      const a = document.activeElement
      A.target = a instanceof HTMLInputElement && (login(a) || text(a)) ? a : [...document.querySelectorAll('input[type=password]')].find(shown)
      if (!A.target) return false
      A.fill(u, p, false); return true
    }
    A.open = soloFoco => { // Ctrl+U; o lo del gestor, que llegó con el foco todavía en el login
      const a = document.activeElement
      if (soloFoco) { if (login(a)) open(a); return }
      if (codigo(a)) return otp(a) // Ctrl+U en un campo de código
      const e = login(a) || text(a) ? a : [...document.querySelectorAll('input[type=password]')].find(shown)
      if (!e) return open(null, A.T.campo)
      if (e !== a) { A.filling = true; e.focus(); A.filling = false }
      open(e)
    }
    const buscar = () => { if (A.G === true && !A.buscado) { A.buscado = true; console.log('arg:login:buscar') } } // lo del gestor, una vez
    // los códigos cambian cada 30 s: se piden en cada foco (main lo confirma con otpPide)
    const otp = e => { if (A.G && !A.filling && codigo(e)) { A.target = e; A.otpPide = true; console.log('arg:otp:buscar') } }
    addEventListener('focusin', e => { if (!A.filling && login(e.target)) { buscar(); if (A.list.length) open(e.target) } else otp(e.target) }, true)
    addEventListener('click', e => { if (login(e.target)) buscar(); if (A.list.length && host.style.display === 'none' && !window.__argC?.visible?.() && login(e.target)) open(e.target) }, true)
    addEventListener('input', e => { if (e.isTrusted && !A.filling && field) close() }, true) // está escribiendo otro usuario: Enter no debe elegir uno de la lista
    addEventListener('focusout', () => { A.ofrecido = null }, true)
    addEventListener('focusout', () => setTimeout(() => { if (field && document.activeElement !== field) close() }), true)
    addEventListener('scroll', place, true); addEventListener('resize', place)
    addEventListener('keydown', e => {
      if (host.style.display === 'none' || !field || !e.isTrusted) return // solo teclas de verdad: un Enter de la página no elige
      const l = elegibles(), n = l.length
      if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { sel = l[(Math.max(0, l.indexOf(sel)) + (e.key === 'ArrowDown' ? 1 : n - 1)) % n]; marca() }
      else if (n > 5 && (e.key === 'PageDown' || e.key === 'PageUp')) { sel = l[Math.max(0, Math.min(n - 1, l.indexOf(sel) + (e.key === 'PageDown' ? 5 : -5)))]; marca() } // de a cinco, con muchas
      else if (n && e.key === 'Enter' && l.includes(sel)) choose(sel, e.shiftKey)
      else if (e.key === 'Escape') close()
      else return
      e.preventDefault(); e.stopImmediatePropagation()
    }, true)
  }
  if (show) A.open(show === 'foco')
  else if (A.visible?.() && A.modo?.() !== 'otp') A.open(true) // ya estaba abierto: con la lista nueva
}

// Los textos del desplegable, ya traducidos (picker no ve t: corre en la página)
const pickerT = () => ({ ayudaOtp: t('Clic o Enter escribe el código · Esc cierra'), prueba: t('De prueba'), nadie: t('No hay usuarios para {h} en usuarios.json'), ayuda: t('Clic o Enter rellena · con Shift, también envía · Esc cierra'),
  permisos: t('usuarios.json lo pueden leer otros usuarios: chmod 600'), campo: t('No hay un campo de usuario o contraseña en esta página') })

module.exports = { picker, pickerT }
