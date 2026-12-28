# Pase de Planta 0.4.0 · Ensayo con datos ficticios

Este paquete sirve únicamente para probar la aplicación en el propio dispositivo. Requiere una cuenta de ensayo. No contiene contraseñas ni datos clínicos. La dirección web y el QR del manual corresponden a la instalación habitual. No se usan para este ensayo.

## Inicio

1. Descomprime Pase_de_Planta_0.4.0_PRUEBAS_R2.zip en una carpeta nueva. Comprueba que contenga index.html, config.json, round-sw.js y las carpetas assets y resources.
2. En un servidor local de archivos estáticos, selecciona solo esa carpeta y restringe el acceso al propio dispositivo (127.0.0.1). Selecciona el puerto 4173. No habilites PHP, ejecución de scripts del servidor ni acceso desde la red local. En ordenador con Python 3 también puedes ejecutar desde la carpeta `python -m http.server 4173 --bind 127.0.0.1`.
3. Abre http://127.0.0.1:4173/ en Chrome. Si se ve el código de la página o no carga, comprueba la carpeta raíz y que el servidor sirva los archivos .js como JavaScript estático. No abras index.html desde el explorador de archivos.
4. Comprueba que indica PRUEBAS. Usa únicamente la contraseña de la cuenta de ensayo comunicada por separado. Utiliza siempre el mismo navegador, dirección y puerto. Si lo instalas en el móvil, abre el icono Pase PRUEBAS antes de preparar el pase.

## Si el servidor devuelve un error 500 al preparar el pase

La revisión 2 ofrece continuar con el servidor local del teléfono activo. Si eliges esta opción, mantén encendido el servidor para bloquear, recargar o reabrir el pase, incluso en modo avión. Utiliza siempre el mismo navegador y la misma dirección. Si no arranca, comprueba el servidor y su carpeta sin borrar datos del navegador. La copia sigue cifrada. Sincroniza todos los cambios y finaliza el pase antes de cambiar de entorno.

## Recorrido

Con conexión, acepta el aviso y prepara «Pase sin conexión» con una frase nueva de al menos 14 caracteres. Espera al estado sincronizado. Activa el modo avión y comprueba que la wifi esté apagada. En B4UI2 añade una evolución de prueba y una tarea con texto ficticio. Vuelve al mapa. Comprueba los pendientes, bloquea y vuelve a abrir con la frase del pase. Activa Internet y vuelve al mapa. Mantén la aplicación visible hasta que aparezca «Sincronizado». Verifica que los cambios aparecen una sola vez. Finaliza el pase, comprueba el registro en línea y cierra sesión. Detén el servidor cuando acabes. No borres datos del navegador si quedan cambios sin sincronizar.

## Alcance

La copia de ensayo usa un proyecto independiente con dos cuentas sin privilegios de administración. La restauración de altas, las invitaciones, la integración del complemento y la limpieza global quedan fuera de la prueba. No se utiliza el proyecto del servicio. La instalación local aplica una cabecera de pruebas, una cuenta prefijada, una configuración aislada y rutas relativas a la raíz del servidor local.
