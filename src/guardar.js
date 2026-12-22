// Ofrecer guardar un inicio de sesión: al enviar un login, la página lo avisa (arg:enviado, sin la clave) y main lee
// lo capturado del mundo aislado. Si el formulario desaparece (el login funcionó), la barra pregunta si guardar el
// usuario y la clave (Usuarios de prueba, usuarios.json); la sesión la guarda solo el usuario (Ctrl+Alt+U). Solo en localhost y en los perfiles con
// nombre: los sitios externos van en un perfil temporal y usuarios.json es texto plano, para usuarios de prueba.
const ajustes = require('./ajustes')
const usuarios = require('./usuarios')

// Corre en la página, en el mundo aislado 1001 (serializado, como selector.js). Envío: submit, clic en un botón o Enter
// en un campo, con una clave visible y escrita. Los formularios con dos claves (registro, cambiar la clave), no.
function watcher() {
  const W = window.__argG ||= {}; if (W.on) return; W.on = true
  const shown = e => e.offsetParent !== null
  const grab = scope => {
    const all = [...(scope?.querySelectorAll ? scope : document).querySelectorAll('input[type=password]')].filter(shown)
    const pw = all.find(e => e.value); if (!pw || all.length > 1) return
    const user = [...(pw.form || document).querySelectorAll('input')].filter(e => /^(text|email|tel)$/.test(e.type) && shown(e) && e.value &&
      pw.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING).at(-1)
    W.cap = { u: user?.value.trim() || '', p: pw.value }; console.log('arg:enviado')
  }
  addEventListener('submit', e => grab(e.target), true)
  addEventListener('click', e => { const b = e.target.closest?.('button, input[type=submit], input[type=button], [role=button]'); if (b) grab(b.form || b.closest('form')) }, true)
  addEventListener('keydown', e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) grab(e.target.form) }, true)
}
// ¿Sigue el formulario a la vista? (el login falló o todavía no terminó)
const STILL = '[...document.querySelectorAll("input[type=password]")].some(e => e.offsetParent !== null)'

// «Nunca en este sitio»: ajustes.json → noGuardar: ["localhost:8080"] (del perfil de la ventana: pf)
const never = (host, pf) => (ajustes.perfil(pf).prefs.noGuardar || []).includes(host)
const neverAgain = (host, pf) => { const a = ajustes.perfil(pf); a.save({ noGuardar: [...new Set([...(a.prefs.noGuardar || []), host])] }) }

const hasCred = (host, u, p, pf) => { const l = usuarios.de(pf).readUsers().all[host]; return Array.isArray(l) && l.some(x => (x.usuario ?? '') === u && x.clave === p) }
const saveCred = (host, u, p, pf) => { // agrega al usuario, o le cambia la clave si ya estaba
  const { readUsers, saveUsers } = usuarios.de(pf), { all, err } = readUsers(); if (err) throw new Error(err)
  const l = Array.isArray(all[host]) ? all[host] : (all[host] = []), x = l.find(y => (y.usuario ?? '') === u)
  x ? x.clave = p : l.push({ nombre: u, usuario: u, clave: p }); saveUsers(all)
  return !!x
}

module.exports = { watcher, STILL, never, neverAgain, hasCred, saveCred }
