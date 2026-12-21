// Una petición a la API del panel; los errores llegan como Error con su código
export const api = async (metodo, ruta, body) => {
  let r, d
  try { r = await fetch('/admin/api/' + ruta, { method: metodo, headers: { 'X-Argonauta': 'admin', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }); d = await r.json() } catch { throw new Error('red') }
  if (!r.ok) throw new Error(d.error || 'interno')
  return d
}
