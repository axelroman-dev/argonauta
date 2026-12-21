// Imprimir y guardar como PDF (Ctrl+P o la paleta; ventana.js crea uno por ventana con su contexto x): una tarjeta con el
// papel, la orientación y los fondos (ajustes.json → imprimir, de la máquina). El PDF lo hace printToPDF y se guarda como
// una descarga más (pregunta dónde, carpeta del sitio, lista de Ctrl+J); «Imprimir…» abre el diálogo del sistema. Sin
// impresoras Electron falla sin mostrar nada: se dice en la tarjeta, y el window.print() de la página («Imprimir» de un
// reporte) abre la tarjeta. Con impresoras, window.print() sigue siendo el del sistema: detiene a la página mientras imprime.
// x: win, front, mem, bar, pal, mkv, wc, failed, blank, pageTitle, note, layout, rest, onEsc, msg, over, des (descargas)
const { app, WebContentsView } = require('electron')
const { t } = require('./idioma'), ajustes = require('./ajustes'), { IMPRIMIR, viva } = require('./vistas')

const PAPEL = ['Letter', 'A4', 'Legal']
const CARTA = new Set(['US', 'CA', 'MX', 'CO', 'CL', 'VE', 'PH', 'GT', 'CR', 'PA', 'SV', 'NI', 'DO', 'PR'])
const pref = () => {
  const p = ajustes.prefs.imprimir || {}
  return { papel: PAPEL.includes(p.papel) ? p.papel : CARTA.has(app.getLocaleCountryCode()) ? 'Letter' : 'A4', horizontal: !!p.horizontal, fondos: p.fondos !== false }
}
// T: lo que las pruebas reemplazan. Preguntar por las impresoras puede tardar (CUPS en red): se recuerda un minuto
const T = { impresoras: async wc => (await wc.getPrintersAsync()).length, imprimir: (wc, o) => new Promise(r => wc.print(o, (ok, e) => r(ok ? '' : e || 'error'))) }
let hay = null, cuando = 0
const impresoras = wc => { if (!hay || Date.now() - cuando > 60000) { cuando = Date.now(); hay = T.impresoras(wc).catch(() => 0) } return hay }

module.exports = x => {
  let v = null
  const visible = () => !!v?.getVisible()
  const esPdf = wc => wc.executeJavaScript('document.contentType === "application/pdf"').catch(() => false)
  const pdf = async () => {
    const wc = x.wc, u = wc.getURL(), p = pref(), nombre = x.pageTitle
    if (await esPdf(wc) && /^https?:/.test(u) && !x.des.esPost(u)) return x.des.bajar(u) // ya es un PDF: el original
    x.note(t('Preparando el PDF…'), { id: 'pdf', ms: 60000 })
    let b; try { b = await wc.printToPDF({ pageSize: p.papel, landscape: p.horizontal, printBackground: p.fondos, preferCSSPageSize: true }) }
    catch (e) { return x.note(t('No se pudo hacer el PDF: {e}', { e: e.message }), { tono: 'err', id: 'pdf' }) }
    x.note(t('PDF listo'), { tono: 'ok', id: 'pdf', ms: 1500 })
    await x.des.guardarDatos(b, (nombre || t('página')).replace(/\.pdf$/i, '') + '.pdf', u)
  }
  const imprimir = async () => {
    const p = pref(), e = await T.imprimir(x.wc, { silent: false, pageSize: p.papel, landscape: p.horizontal, printBackground: p.fondos })
    if (e && !/cancel/i.test(e)) x.note(t('No se pudo imprimir: {e}', { e }), 'err')
  }
  const op = async o => {
    if (o.op === 'pref') return ajustes.save({ imprimir: { papel: PAPEL.includes(o.papel) ? o.papel : pref().papel, horizontal: !!o.horizontal, fondos: !!o.fondos } })
    if (o.op !== 'pdf' && o.op !== 'imprimir') return
    hide(); return o.op === 'pdf' ? pdf() : imprimir()
  }
  const show = async () => {
    if (x.failed || x.blank()) return x.note(t('No hay una página para imprimir'), 'warn')
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(IMPRIMIR)); x.onEsc(v, hide)
      x.msg(v, m => {
        if (m === 'arg:imp-close') return hide()
        if (!m.startsWith('arg:imp:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        op(o).catch(e => x.note(e.message, 'err'))
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const wc = x.wc, di = c => { if (!v.webContents.isDestroyed()) v.webContents.executeJavaScript(c).catch(() => {}) }
    if (v.webContents.isLoading()) await new Promise(r => v.webContents.once('did-finish-load', r))
    di(`load(${JSON.stringify({ ...pref(), titulo: x.pageTitle || wc.getURL() })})`)
    const [n, es] = await Promise.all([impresoras(wc), esPdf(wc)]); di(`estado(${JSON.stringify({ impresoras: n, pdf: es })})`)
  }
  const hide = () => { if (visible()) { v.setVisible(false); x.rest() } }
  // En cada página que carga: sin impresoras, su window.print() abre la tarjeta
  const preparar = async () => {
    const wc = x.wc; if (x.failed || x.blank() || await impresoras(wc) || wc.isDestroyed()) return
    wc.executeJavaScript('window.print = () => { console.log("arg:imprimir") }; 1').catch(() => {})
  }
  return { show, toggle: () => visible() ? hide() : show(), preparar, views: () => [v] }
}
Object.assign(module.exports, { T, pref, olvidar: () => { hay = null } })
