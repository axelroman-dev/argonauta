// «¿Guardar el inicio de sesión?» en la ventana (ventana.js crea uno por ventana con su contexto x): lee lo que capturó
// guardar.js al enviarse un login, espera a ver si funcionó y pregunta con una tarjeta sobre la página (dialogo.js).
// Solo en localhost y en los perfiles con nombre. x: wc, failed, own, P, world, note, paintTitle, users (el
// desplegable de credenciales)
// Con Bitwarden encendido (gestores.js) pregunta también en los sitios externos, y ofrece guardarlo ahí (o actualizar la clave si ya tiene
// ese usuario); en Usuarios de prueba, solo en localhost y en los perfiles con nombre, como siempre.
const { t } = require('./idioma'), { local } = require('./comun'), guardar = require('./guardar'), gestoresM = require('./gestores')
const atajosM = require('./atajos')

module.exports = x => {
  const { P, world, note, paintTitle } = x, bw_ = gestoresM.de(x.PG).gestor('bitwarden')
  let asking = null, askT = null, pend = null, pendT = null // la pregunta en la barra; lo enviado, mientras se ve si funcionó
  const bwOn = () => bw_.on()
  const enCred = u => local(u) || !!x.own // Usuarios de prueba (usuarios.json, texto plano): solo para desarrollar
  const canAsk = u => /^https?:/.test(u) && !x.iso && !process.argv.includes('--temp') && (enCred(u) || bwOn()) && !guardar.never(new URL(u).host, P) // las aisladas y --temp no guardan nada
  const watch = () => canAsk(x.wc.getURL()) && world(`(${guardar.watcher})()`)
  const sent = async () => { // la página envió un login: se lee lo capturado y se espera a ver si el formulario se va
    const u = x.wc.getURL(); if (!canAsk(u)) return
    let c; try { c = JSON.parse(await world('JSON.stringify(window.__argG?.cap || null)')) } catch {}
    if (!c?.p) return
    pend = { host: new URL(u).host, origen: new URL(u).origin, url: u, u: String(c.u || ''), p: String(c.p) }; settle(0)
  }
  const settle = n => { clearTimeout(pendT); pendT = setTimeout(async () => { // cada segundo, hasta 6: ¿sigue el formulario?
    if (!pend || x.wc.isDestroyed()) return
    const still = await world(guardar.STILL)
    if (!still) offer(); else if (n < 5) settle(n + 1); else pend = null // sigue ahí: el login falló
  }, 1000) }
  const offer = async () => {
    const { host, origen, url, u, p } = pend; pend = null
    const here = x.failed || x.wc.getURL(); if (!/^https?:/.test(here) || new URL(here).host !== host) return
    const g = x.usadoGestor?.(); if (g && g.host === host && g.u === u && g.p === p) return // vino de un gestor de contraseñas: ya está ahí
    const cred = enCred(here) && !guardar.hasCred(host, u, p, P) // en Usuarios de prueba, si no estaba
    let bw = false, act = null // en Bitwarden: nueva, o actualizar la clave de ese usuario
    if (bwOn()) try {
      const r = await bw_.buscar(url), l = r.items || []
      if (!r.aviso && !l.some(i => i.u === u && i.p === p)) { bw = true; act = l.find(i => i.u === u)?.id || null }
    } catch {}
    if (!cred && !bw) return
    asking = { host, origen, u, p, cred, bw, act }; clearTimeout(askT); askT = setTimeout(() => { asking = null; paintTitle() }, 120000); paintTitle()
  }
  const answer = k => { // los botones de la pregunta
    const a = asking; if (!a) return
    if (k === 'gcred') {
      try { note(guardar.saveCred(a.host, a.u, a.p, P) ? t('Clave de «{u}» actualizada en Usuarios de prueba', { u: a.u }) : atajosM.en(t('«{u}» guardado en Usuarios de prueba · Ctrl+U lo ofrece en el login', { u: a.u || t('usuario') })), 'ok'); x.users(false) }
      catch (e) { note(t('No se pudo guardar: {e}', { e: e.message }), 'err') }
    } else if (k === 'gbw') {
      const g = bw_
      ;(async () => {
        if (a.act) { const i = await g.item(a.act); await g.editar(a.act, { ...i, login: { ...i.login, password: a.p } }); return t('Clave de «{u}» actualizada en Bitwarden', { u: a.u }) }
        await g.crear({ type: 1, name: a.host, notes: null, favorite: false, folderId: null, login: { username: a.u || null, password: a.p, totp: null, uris: [{ match: null, uri: a.origen }] } })
        return t('«{u}» guardado en Bitwarden', { u: a.u || t('usuario') })
      })().then(m => { note(m, 'ok'); x.users(false) }, e => note(t('No se pudo guardar en Bitwarden: {e}', { e: e.message }), 'err'))
    } else if (k === 'gnunca') { guardar.neverAgain(a.host, P); note(t('No se preguntará más en {h}', { h: a.host })) }
    asking = null; clearTimeout(askT)
    paintTitle()
  }
  // al navegar: si se fue del sitio, ya no pregunta
  const fuera = u => { if (asking && (!/^https?:/.test(u) || new URL(u).host !== asking.host)) asking = null }
  return { watch, sent, answer, fuera, get pregunta() { return asking } }
}
