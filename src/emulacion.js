// Red simulada, CPU lenta, región, móvil/tablet, mocks y URLs bloqueadas, por CDP (webContents.debugger, por ventana):
// session.enableNetworkEmulation no tiene efecto en Electron 45. El debugger convive con las DevTools abiertas.
const { mockPattern } = require('./mocks')
const { t } = require('./idioma')

const NETS = [['', {}], [t('3G lento'), { latency: 400, downloadThroughput: 50000, uploadThroughput: 50000 }], [t('sin conexión'), { offline: true }]]
// Tamaños de la página (no de la ventana); los de móvil y tablet también simulan el toque y el user-agent de Android.
const SIZES = [[375, 812, 'móvil'], [768, 1024, 'tablet'], [1280, 800], [1440, 900]]
const DEVICES = { móvil: ['Pixel 8', true], tablet: ['Pixel Tablet', false] } // modelo, mobile (en el user-agent y en los client hints)
const CPUS = [1, 4, 6] // CPU más lenta: 4× y 6×, como las DevTools
// Región: idioma (Intl, navigator.language y Accept-Language) y zona horaria. Husos negativos, positivos y de media hora, y un idioma RTL.
const REGIONS = [['', '', ''], ['en-US', 'America/New_York', t('Nueva York')], ['es-ES', 'Europe/Madrid', t('Madrid')], ['en-GB', 'UTC', 'UTC'],
  ['ja-JP', 'Asia/Tokyo', t('Tokio')], ['hi-IN', 'Asia/Kolkata', t('Calcuta')], ['ar-EG', 'Africa/Cairo', t('El Cairo')]]

// net, cpu y region: índices en NETS, CPUS y REGIONS; device: '', 'móvil' o 'tablet'; mocks: las reglas de la página;
// blocked: patrones de URL bloqueadas; dev: es una página de desarrollo (localhost o perfil con nombre: se escucha la red
// para los avisos y los detalles de las peticiones que fallan). Sin nada, suelta el debugger (Chromium quita entonces
// todas las simulaciones); con dev y nada más, queda conectado y todo en sus valores normales.
const active = o => !!(o.net || o.cpu || o.region || o.device || o.mocks.length || o.blocked.length || o.dev)
const logs = new WeakSet() // los debuggers con Runtime y Log activos: una vez por conexión (Log.enable repite lo que ya mandó)
const emulate = async (d, o) => {
  await apply(d, o)
  // los errores con su stack (la lista de errores), después de la emulación: antes, la retrasaban
  if (o.dev && d.isAttached() && !logs.has(d)) { logs.add(d); try { await d.sendCommand('Runtime.enable'); await d.sendCommand('Log.enable') } catch (e) { logs.delete(d); throw e } }
}
const apply = async (d, o) => {
  const { net, cpu, region, device, mocks, blocked } = o, send = (c, p) => d.sendCommand(c, p)
  if (!active(o)) return logs.delete(d), d.isAttached() && d.detach()
  if (!d.isAttached()) logs.delete(d), d.attach('1.3')
  if (mocks.length) await send('Fetch.enable', { patterns: [...new Set(mocks.map(mockPattern))].map(urlPattern => ({ urlPattern })) })
  else await send('Fetch.disable')
  await send('Network.enable')
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, ...NETS[net][1] })
  await send('Network.setBlockedURLs', { urls: blocked })
  await send('Emulation.setCPUThrottlingRate', { rate: CPUS[cpu] })
  const [locale, timezoneId] = REGIONS[region], lang = locale ? { acceptLanguage: locale } : {}
  await send('Emulation.setTimezoneOverride', { timezoneId }) // '': la del sistema
  await send('Emulation.setLocaleOverride', locale ? { locale } : {})
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!device, maxTouchPoints: 5 })
  await send('Emulation.setEmitTouchEventsForMouse', { enabled: !!device, configuration: 'mobile' })
  if (!device) return await send('Emulation.clearDeviceMetricsOverride'), await send('Emulation.setUserAgentOverride', { userAgent: '', ...lang }) // '': el de siempre
  const [model, mobile] = DEVICES[device], v = process.versions.chrome
  await send('Emulation.setDeviceMetricsOverride', { width: 0, height: 0, deviceScaleFactor: 0, mobile: true }) // 0: el tamaño real
  await send('Emulation.setUserAgentOverride', {
    userAgent: `Mozilla/5.0 (Linux; Android 14; ${model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} ${mobile ? 'Mobile ' : ''}Safari/537.36`,
    userAgentMetadata: { brands: [{ brand: 'Chromium', version: v.split('.')[0] }], fullVersion: v, platform: 'Android',
      platformVersion: '14', architecture: '', model, mobile },
    ...lang,
  })
}

// La página entera (no solo lo visible), en PNG; cut: si se recortó por ser demasiado alta
const MAXH = 16384
const fullShot = async d => {
  const mine = !d.isAttached() // si ya estaba (simulaciones), se deja
  if (mine) d.attach('1.3')
  try {
    const { cssContentSize: c } = await d.sendCommand('Page.getLayoutMetrics')
    const r = await d.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(c.width), height: Math.min(Math.ceil(c.height), MAXH), scale: 1 } })
    return { png: Buffer.from(r.data, 'base64'), cut: c.height > MAXH }
  } finally { if (mine) d.detach() }
}

// Capturas responsive: lo visible de la página en cada tamaño ([ancho, alto, dispositivo]), sin tocar la ventana. Al
// terminar quita el tamaño simulado: quien llama vuelve a aplicar su emulación (la de móvil o tablet, si la había)
const responsive = async (d, sizes) => {
  const mine = !d.isAttached(), send = (c, p) => d.sendCommand(c, p), out = []
  if (mine) d.attach('1.3')
  try {
    await send('Emulation.setScrollbarsHidden', { hidden: true }).catch(() => {}) // como en el dispositivo: sin barras
    for (const [width, height, device] of sizes) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 0, mobile: !!device })
      await send('Runtime.evaluate', { expression: 'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))', awaitPromise: true }).catch(() => {})
      await new Promise(r => setTimeout(r, 350)) // lo que depende del tamaño: imágenes de srcset, transiciones
      out.push(Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    }
  } finally {
    await send('Emulation.clearDeviceMetricsOverride').catch(() => {}); await send('Emulation.setScrollbarsHidden', { hidden: false }).catch(() => {})
    if (mine) d.detach()
  }
  return out
}

module.exports = { NETS, SIZES, CPUS, REGIONS, active, emulate, fullShot, responsive }
