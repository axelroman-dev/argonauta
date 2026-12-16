// Ayuda: la misma lista para `argo --help` y para F1 dentro del navegador.
const KEYS = [
  ['Ctrl+L', 'Barra de URL (Enter confirma, Esc cierra)'],
  ['Alt+← / Alt+→', 'Atrás / adelante (también el ratón)'],
  ['Ctrl+N', 'Ventana nueva en blanco, en el mismo perfil'],
  ['Ctrl+Shift+N', 'Ventana aislada (sesión propia en memoria) con esta página'],
  ['Ctrl+Alt+N', 'Otra ventana con esta página (mismo perfil)'],
  ['Ctrl+Tab / Ctrl+Shift+Tab', 'Visor de ventanas por uso reciente: con Ctrl apretado, Tab elige y soltar va; un toque vuelve a la anterior'],
  ['Ctrl+1 … Ctrl+9', 'Ir a la ventana con ese número (se ve en la barra si hay más de una)'],
  ['Rueda / Ctrl+clic', 'Abrir el enlace en otra ventana (también Shift+clic y el menú contextual)'],
  ['Ctrl+W', 'Cerrar la ventana'],
  ['Ctrl+Shift+T', 'Reabrir la última ventana cerrada, con su historial'],
  ['Ctrl+R', 'Recargar'],
  ['Ctrl+Shift+R', 'Recargar sin caché'],
  ['Ctrl+Alt+R', 'Reporte de error: captura, información, errores (con stack) y peticiones (como curl, sin secretos), en Markdown'],
  ['Ctrl+Alt+S', 'Almacenamiento: ver y editar localStorage, sessionStorage y cookies (también HttpOnly)'],
  ['Ctrl+Alt+I', 'Información de la página: carga, Web Vitals, servidor, framework, almacenamiento (también el botón ⓘ)'],
  ['Ctrl+F', 'Buscar en la página (Enter siguiente, Shift+Enter anterior)'],
  ['Ctrl+= / Ctrl+- / Ctrl+0', 'Zoom (también Ctrl+rueda)'],
  ['F11', 'Pantalla completa'],
  ['Ctrl+B', 'Alternar borde fino'],
  ['Ctrl+Shift+L', 'URL junto al título: siempre → al cambiar → nunca'],
  ['Ctrl+U', 'Usuarios de prueba del login (ver usuarios.json)'],
  ['Ctrl+Alt+U', 'Sesiones guardadas del sitio: cambiar de usuario sin iniciar sesión, o guardar la actual con un nombre'],
  ['Ctrl+Alt+P', 'Ventana nueva en otro perfil (cada uno con sus cookies, marcadores, mocks…); escribir un nombre lo crea'],
  ['Ctrl+Shift+P', 'Paleta de comandos: busca cualquier acción por su nombre'],
  ['Ctrl+,', 'Ajustes (también el botón de la barra)'],
  ['Ctrl+D', 'Guardar la página en marcadores, en una carpeta (o moverla o quitarla); también la estrella de la barra'],
  ['Ctrl+H', 'Historial de localhost: buscar y abrir (Shift+Supr borra; administrarlo, en Ajustes › Historial)'],
  ['Ctrl+Shift+B', 'Buscar en marcadores (Enter abre, Ctrl+Enter en otra ventana); «Organizar» lleva a Ajustes › Marcadores'],
  ['Ctrl+Shift+U', 'Ajustes › credenciales de prueba'],
  ['Ctrl+Shift+Supr', 'Borrar los datos de este sitio (cookies, storage, service workers, caché)'],
  ['Ctrl+Shift+D', 'prefers-color-scheme: sistema → oscuro → claro'],
  ['Ctrl+Shift+M', 'Tamaño: móvil 375×812 → tablet 768×1024 → 1280×800 → 1440×900'],
  ['Ctrl+Shift+S', 'Captura de lo visible (portapapeles y ~/Imágenes/argonauta); con Alt, la página entera'],
  ['Ctrl+Alt+M', 'Capturas de lo visible en móvil, tablet y escritorio (~/Imágenes/argonauta)'],
  ['Ctrl+Shift+O', 'Red: normal → 3G lento → sin conexión'],
  ['Ctrl+Shift+C', 'CPU: normal → 4× → 6× más lenta'],
  ['Ctrl+Shift+G', 'Región: idioma y zona horaria (Nueva York, Madrid, UTC, Tokio, Calcuta, El Cairo)'],
  ['Ctrl+Shift+X', 'Desactivar/activar CORS en esta ventana (solo localhost)'],
  ['Ctrl+Shift+K', 'Ajustes › extensiones'],
  ['Ctrl+Shift+A', 'Siempre encima (en X11; en Wayland, desde el escritorio)'],
  ['Ctrl+Shift+E', 'Copiar la URL de red (la IP local en lugar de localhost)'],
  ['F12 / Ctrl+Shift+I', 'DevTools dentro de la ventana (su menú ⋮ y Ctrl+Shift+D cambian el lado; se recuerda)'],
  ['Alt+F12', 'DevTools: derecha → abajo → izquierda → en otra ventana'],
  ['F1', 'Esta ayuda'],
]

const USO = "uso: argo [--temp] [--fg] [--url=modo] [--cdp[=puerto]] ['url' | archivo]   sin url, ventana en blanco con la barra de URL\n" +
  "     argo --reload ['url']  |  argo --instalar [react|vue|redux|<id>…]  |  argo --quitar <nombre>…  |  argo --escritorio [quitar]\n" +
  "     argo --sync [remoto | --mia | --remota] [--repo=nombre]  |  argo --sync-estado  |  argo --sync-desconectar\n" +
  '  --temp   no usar el perfil persistente de localhost\n' +
  '  --perfil=nombre  perfil con nombre (~/.config/argonauta/perfiles/nombre): sus cookies y sus propios marcadores,\n' +
  '                   mocks, credenciales…; p. ej. uno por proyecto o para staging (Ctrl+Alt+P, Ajustes › Perfiles)\n' +
  '                   Sin --perfil, el de un .argonauta-perfil (con su nombre) en esta carpeta o una de arriba;\n' +
  '                   --perfil=principal lo ignora\n' +
  '  --url=siempre|cambio|nunca   URL junto al título (solo esta vez; Ctrl+Shift+L la cambia y la recuerda)\n' +
  '  --fg     quedarse en primer plano, con los mensajes en la terminal (por defecto se separa de ella)\n' +
  '  --cdp[=puerto]   abrir el puerto de depuración remota (CDP, por defecto 9222) para Playwright, Puppeteer…\n' +
  "  --reload ['url'] recargar las ventanas abiertas (solo las de ese origen, si se da); no abre ninguna\n" +
  '  --instalar …     instalar o actualizar extensiones de la Chrome Web Store; sin nombres, lista las instaladas\n' +
  '  --quitar …       quitar extensiones instaladas\n' +
  '  --sync <remoto>  sincronizar la configuración con un repo git (vacío o de argonauta) entre máquinas: marcadores,\n' +
  '                   mocks, bloqueos y ajustes de cada perfil; --repo=nombre para tener más de uno (por defecto,\n' +
  '                   personal); --perfiles=a,b elige cuáles (si no, los que ya tiene el repo, o el principal)\n' +
  '  --sync --agregar=perfil   sincronizar también ese perfil; --sacar=perfil deja de hacerlo (--borrar-del-repo)\n' +
  '  --sync           sincronizar ahora; con --mia o --remota, elegir en los conflictos\n' +
  '  --sync --frase   la frase del repo: cifra credenciales y encabezados (o la pide para traerlos); también al conectar\n' +
  '  --sync-estado    los repos conectados, su última sincronización y los conflictos sin resolver\n' +
  '  --sync-desconectar   dejar de sincronizar (los datos de esta máquina siguen igual)\n' +
  '  --escritorio     instalar el .desktop y el ícono (menú de aplicaciones y barra de tareas); `quitar` los quita\n' +
  '  --help   mostrar esta ayuda\n\natajos:\n' + KEYS.map(([k, d]) => `  ${k.padEnd(26)}${d}`).join('\n')

module.exports = { KEYS, USO }
