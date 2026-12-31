// Lo que se puede hacer en una ventana: los comandos de la paleta (Ctrl+Shift+P), que también usan los atajos y los botones de la barra,
// y las herramientas de desarrollo de la llave. Solo las listas: las acciones llegan de ventana.js y de sus módulos
const { t } = require('./idioma'), ajustes = require('./ajustes'), { MODES } = ajustes

module.exports = ({ bovT, blq, showBar, inicio, hist, reload, hard, showFind, paleta, des, imp, listas, fresh, pestana, tab, win, panel, isoWin, dup, sw, reopen, top, users, wipe, dt, dv, her, uti, ia, api, ins, alm, lan, nextSize, theme, network, cpu, region, cors, shot, shots, zoom, toggleHelp, verDocs, bien, restaurar, pantalla, borde }) => {
  // Paleta de comandos: [nombre, su clave en atajos.js, acción, otras palabras, categoría]. Sin buscar se ven por categoría, en este orden
  const CMDS = Object.entries({
    [t('Navegar')]: [
      [t('Abrir una URL'), 'url', showBar, 'barra direccion ir navegar'],
      [t('Ir al inicio en esta ventana'), 'inicio', () => inicio(), 'casa home pagina principal volver regresar'],
      [t('Atrás'), 'atras', () => hist(-1), 'volver'],
      [t('Adelante'), 'adelante', () => hist(1), ''],
      [t('Recargar'), 'recargar', reload, 'refrescar'],
      [t('Recargar sin caché'), 'recargar-forzado', hard, 'refrescar forzar'],
      [t('Buscar en la página'), 'buscar', showFind, 'texto encontrar'],
      [t('Abrir esta ruta en otro host o puerto'), 'otro-host', () => paleta.otro(), 'ruta path host puerto port staging produccion entorno cambiar'],
      [t('Parámetros guardados de este host: prenderlos o apagarlos en la URL'), 'params', () => paleta.params(), 'params query debug lang parametros guardados interruptor'],
      [t('Descargas: abrir, mostrar en la carpeta o volver a descargar'), 'descargas', () => des.toggle(), 'bajar archivos reportes download pdf excel'],
      [t('Imprimir o guardar como PDF'), 'imprimir', () => imp.show(), 'impresora print exportar reporte papel'],
      [t('Historial: buscar y abrir'), 'historial', () => listas.historial(), 'visitas historial'],
      [t('Buscar en marcadores'), 'marcadores', () => listas.marcadores(), 'favoritos bookmarks abrir'],
      [t('Guardar en marcadores o editarlo: nombre, URL y carpeta'), 'marcar', () => listas.marcar(), 'marcador favorito bookmark carpeta estrella editar renombrar'],
    ],
    [t('Ventanas')]: [
      [t('Ventana nueva en blanco (en este perfil)'), 'nueva', () => fresh(), ''],
      [t('Pestaña nueva'), 'pestana', () => pestana(), 'tab pestañas abrir blanco'],
      [t('Pestaña siguiente'), 'pest-siguiente', () => tab ? win.marco.ir(1) : pestana(), 'tab derecha cambiar'],
      [t('Pestaña anterior'), 'pest-anterior', () => tab ? win.marco.ir(-1) : pestana(), 'tab izquierda cambiar'],
      [t('Pasar esta pestaña a una ventana nueva'), 'pest-aparte', () => tab ? win.marco.aparte(win) : pestana(), 'tab separar sacar'],
      [t('Pestañas: encenderlas, su estilo'), 'pestanas', () => panel.open('apariencia', t('Pestañas')), 'tabs ventanas modo configuracion'],
      [t('Ventana aislada con esta página'), 'aislada', isoWin, 'incognito privada sesion'],
      [tab ? t('Otra pestaña con esta página') : t('Otra ventana con esta página'), 'duplicar', dup, 'duplicar copia'],
      [t('Siguiente ventana'), 'siguiente', () => sw.direct(1), 'cambiar alternar visor'],
      [t('Ventana anterior'), 'anterior', () => sw.direct(-1), 'cambiar alternar visor'],
      [tab ? t('Cerrar la pestaña') : t('Cerrar la ventana'), 'cerrar', () => win.close(), 'salir'],
      [t('Reabrir la última ventana cerrada'), 'reabrir', () => reopen(), 'deshacer recuperar restaurar'],
      [t('Restaurar las ventanas de la última vez'), 'restaurar', () => restaurar(), 'sesion anterior recuperar abrir'],
      [t('Siempre encima'), 'encima', top, 'fijar'],
    ],
    [t('Perfiles y sesiones')]: [
      [t('Ventana nueva en otro perfil (o crear uno)'), 'perfil', () => paleta.perfiles(), 'perfil profile trabajo cliente proyecto cuenta'],
      [t('Sesiones guardadas de este sitio: cambiar de usuario o guardar la actual'), 'sesiones', () => paleta.sesiones(), 'usuario login cuenta cookies rol perfil'],
      [t('Usuarios de prueba del login'), 'usuarios', () => users(true), 'credenciales rellenar entrar'],
      [t('Borrar los datos de este sitio'), 'borrar-datos', wipe, 'cookies storage cache limpiar'],
    ],
    [t('Desarrollo')]: [
      [t('DevTools'), 'devtools', () => dt.toggle(), 'inspeccionar consola herramientas'],
      [t('DevTools: a la derecha, abajo, a la izquierda o en otra ventana'), 'devtools-lado', () => dt.nextSide(), 'acoplar lado dock'],
      [t('Información de la página: carga, Web Vitals, servidor, framework, almacenamiento'), 'info', () => dv.toggleInfo(), 'permisos cookies rendimiento tiempo lcp cls cookies storage react vue'],
      [t('Herramientas de desarrollo: el menú de la llave, con sus atajos'), 'herramientas', () => her.toggle(), 'llave herramientas tools menu atajos'],
      [t('Utilidades: JSON, Base64, JWT, hash, UUID, fechas, colores, regex, comparar textos…'), 'utilidades', () => uti.toggle(), 'it-tools extras convertir generar encode decode codificar decodificar url html timestamp unix epoch color hex rgb contraseña password token qr lorem diff camelcase snake md5 sha256 hmac binario typescript interface csv excel cron crontab scrypt firmar datos falsos fake'],
      [t('Chat con IA al lado de la página: abrir o cerrar'), 'ia', () => ia.toggle(), 'ai asistente inteligencia artificial preguntar'],
      [t('Agente: Claude Code programa en la carpeta de tu proyecto'), 'agente', () => ia.ver('agente'), 'ai ia claude code programar agente'],
      [t('Chat web: Claude, ChatGPT, Copilot o Gemini al lado de la página'), 'chat-web', () => ia.ver('web'), 'ai ia chatgpt gpt copilot gemini claude preguntar'],
      [t('Peticiones: las últimas fetch y XHR, para copiarlas como curl o fetch o repetirlas'), 'peticiones', () => dv.showRequests(), 'red api fetch xhr curl repetir network peticiones recientes'],
      [t('Probar una API: peticiones, colecciones y entornos, al estilo de Bruno'), 'api', () => api.toggle(), 'cliente http rest bruno bru coleccion entorno variables graphql postman insomnia post put delete curl peticion endpoint soap'],
      [t('Problemas: peticiones que fallaron (respuesta y curl) y errores de la consola (con su stack)'), 'problemas', () => dv.showDetails(), 'errores red api fetch xhr 500 respuesta excepciones consola stack'],
      [t('Inspector de la URL: partes, parámetros, JWT y copiar como curl o fetch'), 'inspector', () => ins.toggle(), 'url params query parametros curl fetch jwt token decodificar copiar'],
      [t('Almacenamiento: ver y editar localStorage, sessionStorage y cookies'), 'almacen', () => alm.toggle(), 'storage cookies localstorage sessionstorage editar valores token'],
      [t('Reporte de error: captura, información, errores y peticiones en Markdown'), 'reporte', () => dv.report(), 'bug ticket issue copiar compartir'],
      [t('Copiar la URL de red'), 'url-red', lan, 'ip celular otro dispositivo'],
      [t('Nombre de este puerto de localhost (se ve antes de la URL)'), 'nombre-puerto', () => paleta.nombre(), 'alias proyecto etiqueta renombrar'],
    ],
    [t('Simular')]: [
      [t('Tamaño: móvil, tablet o escritorio'), 'tamano', nextSize, 'movil celular responsive dispositivo'],
      [t('Esquema de color: sistema, oscuro o claro'), 'esquema', () => theme(), 'dark light modo prefers-color-scheme'],
      [t('Red: normal, 3G lento o sin conexión'), 'red', () => network(), 'offline lenta conexion'],
      [t('CPU lenta: normal, 4× o 6×'), 'cpu', () => cpu(), 'procesador rendimiento'],
      [t('Región: idioma y zona horaria'), 'region', () => region(), 'locale hora pais'],
      [t('Activar o desactivar CORS'), 'cors', cors, 'seguridad'],
    ],
    [t('Capturas')]: [
      [t('Captura de lo visible'), 'captura', () => shot(false), 'screenshot pantallazo imagen'],
      [t('Captura de la página entera'), 'captura-entera', () => shot(true), 'screenshot pantallazo imagen completa'],
      [t('Capturas en móvil, tablet y escritorio'), 'capturas', () => shots(), 'responsive screenshot pantallazo tamaños diseño'],
    ],
    [t('Vista')]: [
      [t('Acercar'), 'acercar', () => zoom(1), 'zoom'],
      [t('Alejar'), 'alejar', () => zoom(-1), 'zoom'],
      [t('Zoom al 100 %'), 'zoom-100', () => zoom(0), 'restablecer'],
      [t('Pantalla completa'), 'pantalla', () => pantalla(), ''],
      [t('Borde fino'), 'borde', () => borde(), 'marco'],
      [t('URL junto al título: siempre, al cambiar o nunca'), 'url-modo', () => ajustes.setUrlMode(MODES[(MODES.indexOf(ajustes.urlMode) + 1) % 3]), 'barra titulo'],
    ],
    [t('Ajustes')]: [
      [t('Ajustes'), 'ajustes', () => panel.open(panel.last), 'configuracion preferencias'],
      [t('Ajustes › General'), 'aj-general', () => panel.open('general'), 'configuracion escritorio carpeta idioma'],
      [t('Ajustes › Apariencia'), 'aj-apariencia', () => panel.open('apariencia'), 'barra botones pestañas tabs url inicio json'],
      [t('Ajustes › Avisos y preguntas'), 'aj-avisos', () => panel.open('avisos'), 'notificaciones toasts preguntar cerrar'],
      [t('Ajustes › Perfiles: crear, renombrar, borrar y sincronizar con git'), 'aj-perfiles', () => panel.open('perfiles'), 'perfil profile sync git repo maquinas sincronizar'],
      [t('Ajustes › Atajos: cambiarlos o quitarlos'), 'aj-atajos', () => panel.open('atajos'), 'teclas teclado keymap shortcuts combinaciones reasignar'],
      [t('Personalizar la barra: ordenar, mostrar u ocultar botones'), 'aj-barra', () => panel.open('apariencia', t('Barra de título')), 'barra titulo botones iconos ocultar'],
      [t('Ajustes › Búsqueda: elegir el buscador o agregar otro'), 'aj-busqueda', () => panel.open('busqueda'), 'duckduckgo google bing brave ecosia motor buscar'],
      [t('Ajustes › Historial: borrar visitas o todo'), 'aj-historial', () => panel.open('historial'), 'visitas limpiar'],
      [t('Ajustes › Marcadores: organizar en carpetas'), 'aj-marcadores', () => panel.open('marcadores'), 'favoritos bookmarks carpetas renombrar'],
      [t('Ajustes › Usuarios de prueba'), 'credenciales', () => panel.open('credenciales'), 'credenciales claves login'],
      [t('Bóveda de contraseñas: ver, copiar, crear y editar cuentas'), 'boveda', () => bovT(), 'bitwarden argonauta contraseñas claves passwords vault 2fa totp otp passkeys generar'],
      [t('Bloqueador de anuncios: lo bloqueado en esta página, permitirlo en el sitio o apagarlo'), 'bloqueador', () => blq.toggle(), 'ads anuncios rastreadores trackers ublock adblock privacidad publicidad'],
      [t('Ajustes › Contraseñas: el gestor de argonauta o Bitwarden'), 'aj-contrasenas', () => panel.open('contrasenas'), 'bitwarden keepassxc importar exportar contraseña maestra gestor de contraseñas claves passwords vault'],
      [t('Ajustes › Autocompletado: ver y borrar lo guardado en los campos'), 'aj-campos', () => panel.open('campos'), 'formularios sugerencias olvidar valores autocompletar'],
      [t('Ajustes › Sesiones guardadas: renombrar o borrar'), 'aj-sesiones', () => panel.open('sesiones'), 'usuarios cookies login administrar'],
      [t('Ajustes › Extensiones'), 'extensiones', () => panel.open('extensiones'), 'react vue redux devtools'],
      [t('Ajustes › Mocks de API'), 'aj-mocks', () => panel.open('mocks'), 'respuestas falsas fetch lenta retraso'],
      [t('Ajustes › URLs bloqueadas'), 'aj-bloqueos', () => panel.open('bloqueos'), 'bloquear peticiones'],
      [t('Ajustes › Descargas: preguntar o guardar directo, carpeta por sitio y PDF'), 'aj-descargas', () => panel.open('descargas'), 'download carpeta guardar bajar reportes'],
      [t('Ajustes › IA: agente, chat web y su botón'), 'aj-ia', () => panel.open('chatia'), 'ai ia inteligencia artificial claude code chatgpt copilot gemini apagar ocultar boton'],
      [t('Ajustes › Encabezados extra por host'), 'aj-encabezados', () => panel.open('encabezados'), 'headers authorization token tenant cabeceras'],
      [t('Ajustes › Acerca de: versión y repositorio'), 'aj-acerca', () => panel.open('acerca'), 'informacion version autor github licencia'],
    ],
    [t('Ayuda')]: [
      [t('Ayuda: los atajos'), 'ayuda', toggleHelp, 'teclas'],
      [t('Documentación: cómo se usa todo, en la web'), 'docs', () => verDocs(), 'docs manual guia ayuda tutorial instrucciones'],
      [t('Bienvenida: el recorrido inicial y la configuración'), 'bienvenida', () => bien.show(), 'tour inicio primeros pasos ayuda'],
      [t('Novedades de esta versión'), 'novedades', () => bien.show(true), 'nuevo cambios version perfiles sync'],
    ],
  }).flatMap(([c, l]) => l.map(x => [...x, c]))

  // Herramientas de desarrollo (la llave de la barra de título, herramientas.js): [título, [[id, nombre, ayuda, su clave en atajos.js, acción,
  // pestañas]]]. Una entrada por ventana: si tiene pestañas, [[nombre, acción]], van debajo de ella como botones
  const TOOLS = [
    [t('Inspeccionar'), [
      ['dt', t('DevTools'), t('Consola, elementos, red; dentro de la ventana'), 'devtools', () => dt.toggle()],
      ['peticiones', t('Peticiones y errores'), t('Las últimas fetch y XHR (copiar como curl o fetch, repetir), las que fallaron y los errores de la consola, con su stack'), 'peticiones', () => dv.showRequests(), [
        [t('Peticiones'), () => dv.showRequests()], [t('Fallidas'), () => dv.showDetails()], [t('Errores de la consola'), () => dv.showErrors()]]],
      ['api', t('Probar una API'), t('Enviar peticiones y guardarlas en colecciones de Bruno, con entornos y variables'), 'api', () => api.toggle()],
      ['almacen', t('Almacenamiento'), t('Ver y editar localStorage, sessionStorage y cookies'), 'almacen', () => alm.toggle(), [
        ['localStorage', () => alm.show('local')], ['sessionStorage', () => alm.show('session')], [t('Cookies'), () => alm.show('cookie')]]],
    ]],
    [t('URL'), [
      ['url', t('Inspector de la URL'), t('Partes, parámetros, JWT; copiar como curl o fetch'), 'inspector', () => ins.toggle()],
      ['params', t('Parámetros guardados'), t('Prender o apagar ?debug=true y otros de este host'), 'params', () => paleta.params()],
      ['otro', t('Abrir en otro host o puerto'), t('La misma ruta en staging, otro puerto…'), 'otro-host', () => paleta.otro()],
      ['red', t('Copiar la URL de red'), t('Para abrirla desde el celular u otro equipo'), 'url-red', lan],
    ]],
    [t('Sitio'), [
      ['sesiones', t('Sesiones guardadas'), t('Cambiar de usuario o guardar la sesión actual'), 'sesiones', () => paleta.sesiones()],
      ['borrar', t('Borrar los datos de este sitio'), t('Cookies, storage y caché; recarga'), 'borrar-datos', wipe],
    ]],
    [t('Compartir'), [
      ['reporte', t('Reporte de error'), t('Captura, información, errores y peticiones en Markdown'), 'reporte', () => dv.report()],
      ['capturas', t('Capturas en móvil, tablet y escritorio'), t('Una por tamaño, sin barras'), 'capturas', () => shots()],
    ]],
  ]

  return { CMDS, TOOLS }
}
