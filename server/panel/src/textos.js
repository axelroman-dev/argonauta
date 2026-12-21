// Los textos, en el idioma del navegador: inglés o español
const ES = {
  entrar: 'Entrar', salir: 'Salir', contrasena: 'Contraseña de administrador', cuentas: 'Cuentas', invitaciones: 'Invitaciones',
  sinCuentas: 'Todavía no hay cuentas. Crea una invitación y úsala en argonauta: Ajustes › Sincronización.', invitar: 'Crear invitación', paraCorreo: 'Correo (opcional)',
  invitarNota: 'Sirve para crear una sola cuenta y vence en 7 días. Con un correo, solo vale para ese.', codigo: 'Código de la invitación', codigoNota: 'Cópialo ahora: no se vuelve a mostrar.',
  copiar: 'Copiar', copiado: 'Copiado', cualquiera: 'Cualquier correo', vence: 'vence', anular: 'Anular', equipos: 'Equipos', sinEquipos: 'Ningún equipo conectado.', versiones: 'Versiones guardadas', sinVersiones: 'Todavía no sincroniza nada.',
  equipo1: '1 equipo', equipoN: '{n} equipos', ultima: 'última sincronización', nunca: 'nunca', creada: 'creada', visto: 'visto', cerrar: 'Cerrar sesión', restaurar: 'Restaurar', actual: 'actual', confirmar: 'Confirmar', cancelar: 'Cancelar',
  cerrarNota: 'Ese equipo deja de sincronizar hasta que vuelva a entrar. Sus datos no se borran.', restaurarNota: 'Los equipos recibirán la versión {n} como un cambio. La actual se conserva en la lista.',
  borrar: 'Borrar cuenta', borrarNota: 'Borra la cuenta y todas sus versiones del servidor. Lo que hay en sus equipos sigue ahí. Escribe el correo para confirmar.', cifrado: 'Los datos de cada cuenta van cifrados con su contraseña: desde aquí no se pueden leer.',
  e_credenciales: 'Esa no es la contraseña.', e_intentos: 'Demasiados intentos. Espera 15 minutos.', e_sesion: 'La sesión se cerró. Vuelve a entrar.', e_red: 'El servidor no responde.', e_correo: 'Ese no es un correo.', e_no: 'Ya no existe. La lista se actualizó.', e_https: 'El panel solo funciona por HTTPS.', e_otro: 'Algo falló en el servidor. Revisa su registro.',
}
const EN = {
  entrar: 'Sign in', salir: 'Sign out', contrasena: 'Admin password', cuentas: 'Accounts', invitaciones: 'Invites',
  sinCuentas: 'No accounts yet. Create an invite and use it in argonauta: Settings › Sync.', invitar: 'Create invite', paraCorreo: 'Email (optional)',
  invitarNota: 'It creates a single account and expires in 7 days. With an email, it only works for that one.', codigo: 'Invite code', codigoNota: 'Copy it now: it won’t be shown again.',
  copiar: 'Copy', copiado: 'Copied', cualquiera: 'Any email', vence: 'expires', anular: 'Cancel invite', equipos: 'Devices', sinEquipos: 'No devices signed in.', versiones: 'Stored versions', sinVersiones: 'Nothing synced yet.',
  equipo1: '1 device', equipoN: '{n} devices', ultima: 'last sync', nunca: 'never', creada: 'created', visto: 'seen', cerrar: 'Sign out', restaurar: 'Restore', actual: 'current', confirmar: 'Confirm', cancelar: 'Cancel',
  cerrarNota: 'That device stops syncing until it signs in again. Its data isn’t deleted.', restaurarNota: 'The devices will get version {n} as a change. The current one stays in the list.',
  borrar: 'Delete account', borrarNota: 'Deletes the account and all its versions from the server. What’s on its devices stays. Type the email to confirm.', cifrado: 'Each account’s data is encrypted with its password: it can’t be read from here.',
  e_credenciales: 'That’s not the password.', e_intentos: 'Too many attempts. Wait 15 minutes.', e_sesion: 'You were signed out. Sign in again.', e_red: 'The server isn’t responding.', e_correo: 'That’s not an email.', e_no: 'It no longer exists. The list was updated.', e_https: 'The panel only works over HTTPS.', e_otro: 'Something failed on the server. Check its log.',
}
export const idioma = navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
const T = idioma === 'es' ? ES : EN
export const t = (k, v = {}) => (T[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x])
export const error = e => T['e_' + e.message] ?? T.e_otro
const corta = new Intl.RelativeTimeFormat(idioma, { numeric: 'auto' })
export const hace = ms => { // «hace 5 minutos», «en 7 días»
  if (!ms) return t('nunca')
  const s = (ms - Date.now()) / 1000, [n, u] = Math.abs(s) < 3600 ? [s / 60, 'minute'] : Math.abs(s) < 86400 ? [s / 3600, 'hour'] : [s / 86400, 'day']
  return corta.format(Math.round(n), u)
}
export const fecha = ms => new Date(ms).toLocaleString(idioma, { dateStyle: 'medium', timeStyle: 'short' })
export const peso = b => `${Math.ceil(b / 1024)} KB`
