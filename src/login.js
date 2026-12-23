// «¿Guardar el inicio de sesión?» en la ventana (ventana.js crea uno por ventana con su contexto x): lee lo que capturó
// guardar.js al enviarse un login, espera a ver si funcionó y pregunta con una tarjeta sobre la página (dialogo.js).
// x: wc, failed, own, P, PG, world, note, paintTitle, users (el desplegable de credenciales), dlg (la tarjeta)
// Una sola opción, según el sitio: en localhost, Usuarios de prueba (usuarios.json: las cuentas de una app en desarrollo son de prueba);
// en los demás, el gestor de contraseñas (gestores.js: el de argonauta, el de siempre, o Bitwarden), o actualizar la clave si ya tiene ese
// usuario. Sin gestor, un perfil con nombre guarda también los de afuera en Usuarios de prueba, como antes.
// Con la bóveda de argonauta bloqueada o sin crear, la pregunta igual aparece: «Guardar» la abre o la crea (gestores.abrir) y después guarda.
const { t } = require('./idioma'), { local } = require('./comun'), guardar = require('./guardar'), gestoresM = require('./gestores')
const atajosM = require('./atajos')

module.exports = x => {
  const { P, world, note, paintTitle } = x, gm = gestoresM.de(x.PG)
  let asking = null, askT = null, pend = null, pendT = null // la pregunta en la barra; lo enviado, mientras se ve si funcionó
  const bwOn = () => !!gm.principal()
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
    const ge = local(here) ? null : gm.principal() // localhost: Usuarios de prueba; afuera, el gestor (o, sin él, Usuarios de prueba en un perfil con nombre)
    const cred = !ge && enCred(here) && !guardar.hasCred(host, u, p, P) // en Usuarios de prueba, si no estaba
    let bw = false, act = null, gid = null // en el gestor: nueva, o actualizar la clave de ese usuario
    if (ge) try {
      const r = await ge.buscar(url), l = r.items || []
      if (r.aviso?.accion && ge.propio) { bw = true; gid = ge.id } // bloqueada o sin crear: se abre al guardar
      else if (!r.aviso && !l.some(i => i.u === u && i.p === p)) { bw = true; gid = ge.id; act = l.find(i => i.u === u)?.id || null }
    } catch {}
    if (!cred && !bw) return
    asking = { host, origen, u, p, cred, bw, act, g: ge?.nombre, gid }; clearTimeout(askT); askT = setTimeout(() => { asking = null; paintTitle() }, 120000); paintTitle()
  }
  const answer = k => { // los botones de la pregunta
    const a = asking; if (!a) return
    if (k === 'gcred') {
      try { note(guardar.saveCred(a.host, a.u, a.p, P) ? t('Clave de «{u}» actualizada en Usuarios de prueba', { u: a.u }) : atajosM.en(t('«{u}» guardado en Usuarios de prueba · Ctrl+U lo ofrece en el login', { u: a.u || t('usuario') })), 'ok'); x.users(false) }
      catch (e) { note(t('No se pudo guardar: {e}', { e: e.message }), 'err') }
    } else if (k === 'gbw') {
      const g = gm.gestor(a.gid)
      ;(async () => {
        if (!g?.on()) throw new Error(t('El gestor de contraseñas se apagó'))
        if (g.propio && !await gestoresM.abrir(g, x.dlg, note)) return null
        let act = a.act
        if (g.propio && !act) { // recién desbloqueada: ¿ya tenía ese usuario?
          const l = (await g.buscar(a.origen)).items || []; if (l.some(i => i.u === a.u && i.p === a.p)) return null
          act = l.find(i => i.u === a.u)?.id || null
        }
        if (act) { const i = await g.item(act); await g.editar(act, { ...i, login: { ...i.login, password: a.p } }); return t('Clave de «{u}» actualizada en {g}', { u: a.u, g: g.nombre }) }
        await g.crear({ type: 1, name: a.host, notes: null, favorite: false, folderId: null, login: { username: a.u || null, password: a.p, totp: null, uris: [{ match: null, uri: a.origen }] } })
        return t('«{u}» guardado en {g}', { u: a.u || t('usuario'), g: g.nombre })
      })().then(m => { if (m) { note(m, 'ok'); x.users(false) } }, e => note(t('No se pudo guardar en {g}: {e}', { g: a.g, e: e.message }), 'err'))
    } else if (k === 'gnunca') { guardar.neverAgain(a.host, P); note(t('No se preguntará más en {h}', { h: a.host })) }
    asking = null; clearTimeout(askT)
    paintTitle()
  }
  // al navegar: si se fue del sitio, ya no pregunta
  const fuera = u => { if (asking && (!/^https?:/.test(u) || new URL(u).host !== asking.host)) asking = null }
  return { watch, sent, answer, fuera, get pregunta() { return asking } }
}
