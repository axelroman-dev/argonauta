// Las novedades: novedades.json, en español y en inglés. Las de esta versión las muestra la bienvenida (bienvenida.html, #nov);
// las de una versión nueva, la tarjeta de actualizar (#act), que las baja del repo en la etiqueta de esa versión (version.js).
// Por eso se escriben una sola vez, aquí, y no en en.json. Formato: { version, items: [{ es, en, ir?, enlace?: { es, en } }] };
// **texto** va en negrita (la vista lo pinta como texto, nunca como HTML: puede llegar de la red). ir: una sección de los ajustes.
// Al cambiarlas, subir version (es la que decide si la bienvenida las muestra: ajustes.js).
const idioma = require('./idioma')

// Las secciones a las que puede llevar un enlace (las mismas que acepta la bienvenida)
const SECCIONES = ['perfiles', 'sync', 'general', 'apariencia', 'avisos', 'atajos', 'marcadores', 'descargas', 'campos', 'busqueda', 'historial', 'mocks', 'credenciales', 'contrasenas', 'extensiones']
const texto = (s, max) => typeof s === 'string' && s.trim() && s.length <= max ? s.trim() : ''
// Las de un JSON (local o bajado), en el idioma de la interfaz: { version, items: [{ texto, ir, enlace }] }, o null si no sirve
const leer = (j, lang = idioma.actual) => {
  if (!j || typeof j !== 'object' || !/^\d+\.\d+\.\d+$/.test(j.version) || !Array.isArray(j.items)) return null
  const de = o => o && typeof o === 'object' ? texto(o[lang], 400) || texto(o.es, 400) : ''
  const items = j.items.slice(0, 12).map(i => {
    const tx = de(i); if (!tx) return null
    const ir = SECCIONES.includes(i.ir) ? i.ir : '', enlace = ir ? texto(de(i.enlace), 60) : ''
    return { texto: tx, ir: enlace ? ir : '', enlace }
  }).filter(Boolean)
  return { version: j.version, items }
}
const propias = () => leer(require('./novedades.json'))

module.exports = { SECCIONES, leer, propias }
