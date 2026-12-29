# Pase de Planta 0.4.0 · Trabajo sin conexión

El manual visual explica el uso en las páginas 43 a 46. El código QR y la dirección de la página 5 apuntan a la web pública. Para ensayos, utiliza el entorno de pruebas independiente.

## Qué se guarda y cuándo se comparte

Con conexión, una cuenta activa y el aviso de confidencialidad vigente, «Pase sin conexión» prepara el mapa de ingresos activos completo y la lista personal. El filtro «Mis pacientes» limita la vista. Se excluyen el archivo, las estadísticas y el registro de actividad reciente. Utilizar solo dispositivos personales autorizados y casos ficticios en las pruebas.

- En la fila de sincronización, pulsar «Pase» (nube) o «Pase sin conexión». Inventar una clave exclusiva de 8 caracteres o más con letras y números, distinta de la contraseña de la cuenta. Otra opción es pulsar «Generar clave» y guardar los 12 caracteres en un lugar seguro. Usar la misma clave para desbloquear el pase. En los pases anteriores sigue siendo válida la frase original.
- Cada nuevo pase combina la clave elegida con una clave aleatoria de 256 bits no exportable por Web Crypto mediante HMAC-SHA256. El navegador deriva la clave de cifrado en memoria con PBKDF2-SHA256, 600 000 iteraciones y una sal aleatoria. Cada escritura genera un nuevo vector de inicialización para AES-GCM de 256 bits. IndexedDB guarda juntos la proyección, los borradores, las operaciones pendientes y las revisiones en un único registro cifrado. La clave personal no viaja al servidor. La clave aleatoria se almacena en el mismo registro local y se elimina con él. No es un segundo factor ni sustituye la protección del dispositivo.
- La aplicación solicita almacenamiento persistente. El navegador puede denegarlo o eliminar datos. La pérdida de la clave, el dispositivo o los datos del sitio puede hacer irrecuperable el trabajo pendiente. Evitar navegación privada, perfiles compartidos y copias de texto o PDF fuera de entornos protegidos.
- Los recursos web y la configuración pública se guardan por separado en la caché del navegador. La sesión de Supabase conserva el mecanismo habitual de la aplicación. La protección de la copia local no cubre el portapapeles, archivos exportados, un dispositivo desbloqueado o código malicioso del mismo origen. Revisar la política de dispositivos y el aislamiento del origen antes del uso asistencial.
- La pantalla se bloquea tras 5 minutos sin actividad. La ventana sin conexión dura hasta 8 horas y caduca antes si vence la aceptación de confidencialidad. La caducidad bloquea el uso y conserva la copia cifrada hasta finalizar el pase. Una retirada de permisos solo se detecta al contactar con el servidor. Para renovar, identificarse con la misma cuenta en línea, aceptar el aviso si procede y pulsar «Retomar pase».
- Con el pase activo se puede consultar, filtrar, seleccionar, editar la ficha, escribir evoluciones, añadir, marcar o quitar tareas, registrar hitos y destinos de traslado y actualizar avisos. Guardar la evolución convierte el borrador en un cambio pendiente. Para ingresos, altas, cambios de cama, estadísticas y administración se vuelve al registro en línea tras finalizar.
- La fila inferior muestra el estado, la hora o el número de cambios y la hora límite del pase. El candado bloquea el pase y la bandera permite finalizarlo. Mantener pulsado un icono para leer su función. Con la app visible y desbloqueada, volver al mapa inicia los reintentos, también al recuperar conexión o foco. «Actualizar» fuerza una comprobación. No hay sincronización garantizada con el navegador cerrado o en segundo plano. Los avisos urgentes deben comunicarse por el canal habitual del servicio.
- La función valida cuenta, autorización y aviso de privacidad. Procesa cada operación con su UUID, identifica el ingreso por ID estable y aplica las diferencias sobre la última revisión del censo. El recibo y la modificación se guardan en la misma transacción. Cada evolución conserva la hora de redacción del dispositivo y la de registro del servidor. Comprobar el reloj del dispositivo.
- Si cambia la cama, la evolución sigue al ingreso. Si se ha dado de alta o hay un conflicto de campo, «Revisar» conserva la propuesta y detiene los cambios dependientes de ese ingreso. Comprobar el registro vigente antes de recuperar el texto y confirmar el descarte de la copia. Descartar no envía el texto. Guardar o descartar también los borradores.
- Con conexión, «Finalizar pase» y «Finalizar y volver al mapa» comprueban la cuenta, los permisos y la aceptación del aviso antes de borrar la copia local. Si siguen vigentes, se vuelve al mapa actualizado sin introducir la contraseña. Si falla la red, conservar la copia y reintentar. Para salir de la cuenta, usar «Cerrar sesión» y confirmar «Finalizar y cerrar sesión».

## Prueba local reproducible

Desde esta carpeta con Node.js 24 y npm, en un entorno de desarrollo aislado. Las pruebas utilizan PGlite con las migraciones, el controlador de la función con identidad y transporte simulados y Chromium con un servidor local de datos ficticios. El modo demostración de la web pública es independiente de estas pruebas.

```sh
npm ci
npm test
npm run build
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/offline.browser.cjs
```

Si ya existe un Chromium compatible, se puede indicar su ruta en la variable CHROMIUM y omitir la instalación del navegador. La prueba arranca su propio servidor local, sustituye la configuración y prueba anchos de 390 y 1366 píxeles. Al modificar la lógica compartida, mantener idénticos src/offline-operations.js y supabase/functions/pase-de-planta/offline-operations.js.

## Producción

La migración `offline_selection` figura en el historial de producción como `20261229201646`. Corresponde a `20261227233000_offline_selection.sql` y ya se ha aplicado. El servidor conserva la papelera de evoluciones. Si no se define `PDP_OFFLINE_ENABLED`, la función habilita el pase únicamente para la URL del proyecto de producción. El valor explícito `true` lo habilita y `false` lo desactiva. Antes de desactivarlo, sincronizar y finalizar todos los pases pendientes.

## Integración aislada con Supabase

1. Crear un entorno de ensayo independiente con cuentas de prueba y datos sintéticos. Aplicar las migraciones en orden. Sobre un esquema 0.3.42 se añade supabase/migrations/20261227233000_offline_selection.sql. La función SQL de selección privada requiere el rol de servicio y conserva los recibos de operación.
2. Desplegar la función pase-de-planta con los módulos de esta rama en ese proyecto. Mantener la validación de usuario de la función y las credenciales de servicio exclusivamente en el servidor. En el proyecto de ensayo configurar `PDP_OFFLINE_ENABLED=true`. Los proyectos de ensayo requieren esa activación explícita.
3. Tras compilar, crear dist/config.json con supabaseUrl y publishableKey del proyecto de ensayo. Verificar el destino antes de iniciar sesión. No incluir claves de servicio en el cliente ni guardar la configuración de ensayo en Git.
4. Ejecutar `npm run preview -- --port 4173 --strictPort` y abrir http://localhost:4173/www/pase-de-planta/ en un perfil de prueba. Para dispositivos físicos, usar un origen HTTPS de pruebas, añadirlo expresamente a ORIGINS en la función de ensayo y ajustar las URL de retorno de autenticación. Evitar invitaciones con enlaces a la web pública. Servir dist/ en /www/pase-de-planta/ con round-sw.js como JavaScript y sin caché HTTP prolongada para el HTML y el trabajador.
5. Con dos usuarios ficticios, verificar un cambio de cama y la reutilización de la cama original, altas, notas simultáneas, edición del mismo campo, pérdida de respuesta tras guardar, expiración y revocación. Probar también el modo avión con cierre y reapertura desde el icono instalado, recuperación de borradores y sincronización tras volver al mapa en Android e iOS. Comprobar desde el otro usuario que cada evolución aparece una sola vez. Revisar las excepciones y terminar el pase.
6. Antes de retirar la versión, sincronizar y finalizar los pases abiertos en cada dispositivo. Desactivar el indicador en el servidor, restaurar los archivos de la versión anterior y retirar el trabajador del ámbito de Pase de Planta en los perfiles de ensayo. La migración es aditiva y se puede dejar instalada. Desactivar el servicio con cambios pendientes impedirá enviarlos hasta restablecerlo. No borrar el almacenamiento de un pase pendiente.
