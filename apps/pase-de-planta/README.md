# Pase de Planta

Registro independiente de Neurología con acceso restringido. **No introducir datos identificativos de pacientes.** La aplicación original de AppDeploy y su enlace de entrada permanecen intactos. No se han exportado ni trasladado sus registros.

## Estructura

- `src/`: aplicación y modelo de validación compartido con el servidor.
- `public/`: configuración pública, iconos y manual PDF de 19 páginas.
- `supabase/migrations/`: tablas protegidas y transacción de escritura atómica.
- `supabase/functions/pase-de-planta/`: API que verifica JWT, correo confirmado, autorización y aceptación del aviso; aplica el modelo de validación antes de guardar.
- `tests/`: pruebas del modelo y de PostgreSQL, incluidas revisión concurrente, repetición de solicitudes, revocación y permisos.
- `docs/`: fuentes del manual, con la ilustración de la portada elegida en la aplicación original.

El código fuente se guarda en `apps/pase-de-planta/` y la compilación publicada en `www/pase-de-planta/` dentro de `rbustamantet/IctusGPS`. La web queda en `https://www.ictusgps.com/www/pase-de-planta/`.

## Desarrollo y publicación

Node.js >=22.12. Ejecutar `npm ci`, `npm test` y `npm run build`. Copiar el contenido de `dist/` a `www/pase-de-planta/`. No cambiar el `CNAME`, los paquetes del proyecto Android ni los archivos de la aplicación anterior. Las dependencias y las fuentes de PDF se incluyen en la compilación: no se necesita CDN externo.

El registro compartido se activa cuando `public/config.json` contiene la URL del proyecto Supabase y su **publishable key** (o la antigua clave `anon`). Son parámetros públicos. **Nunca** poner una clave `service_role`, `sb_secret_*`, contraseña de base de datos o credenciales personales en este archivo ni en GitHub. `googleEnabled` permanece `false` hasta que Google esté configurado y probado.

Sin configuración, solo se ofrece la demostración ficticia en la sesión local de la pestaña. La interfaz no simula un inicio de sesión ni afirma compartir datos.

## Configuración de Supabase

1. Crear un proyecto separado gratuito, preferiblemente en la UE. No reutilizar proyectos con registros clínicos.
2. Aplicar los archivos SQL de `supabase/migrations/` en orden y desplegar la función `pase-de-planta` junto con sus tres módulos de modelo. La función usa las variables automáticas `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` exclusivamente en el servidor. Configurar `verify_jwt=false`: el código **sí verifica** cada JWT con `auth.getUser(token)`, permitiendo claves de firma asimétricas.
3. En Authentication: activar email/contraseña y confirmación de correo; configurar longitud mínima 12. Site URL: `https://www.ictusgps.com/www/pase-de-planta/`. Redirect URLs: esa misma dirección y `https://www.ictusgps.com/www/pase-de-planta/?recovery=1`. Personalizar los mensajes de confirmación y recuperación en español. Los enlaces PKCE se usan en el mismo navegador que inició el proceso.
4. Añadir el correo del responsable como propietario, mediante SQL parametrizado desde una sesión administrativa: `insert into public.pdp_members(email,name,role) values(lower(CORREO_DEL_RESPONSABLE), NOMBRE_DEL_RESPONSABLE, 'owner');`. No hay propietario automático ni cuenta con contraseña incorporada. La cuenta debe confirmarse por correo.
5. Publicar URL y clave pública en `config.json` y volver a compilar. Probar dos cuentas autorizadas en navegadores distintos y comprobar que una cuenta no autorizada no accede al registro.
6. Desde Equipo, el propietario o administrador puede autorizar o retirar correos del equipo. No se envían invitaciones automáticas: se comparte la URL de la página y cada persona crea su propia cuenta.

El servicio de correo predeterminado de Supabase puede tener restricciones de destinatarios y límites de envío. Para probar con compañeros externos a la organización del proyecto, comprobar y configurar un SMTP propio si el proyecto lo requiere. No prometer entrega de mensajes hasta verificarla. Google necesita su propia configuración OAuth y permanece oculto mientras tanto.

## Datos y seguridad

- El navegador se identifica con Supabase Auth; el servidor comprueba correo confirmado y pertenencia activa al equipo en cada petición.
- Todas las tablas tienen RLS y ningún permiso de lectura/escritura para `anon` ni `authenticated`. Solo la API del servidor accede con la clave administrativa.
- Las modificaciones pasan por el mismo modelo de validación en servidor y cliente. Censo, archivo, contadores, justificante de solicitud y auditoría se guardan en una única transacción con revisión esperada.
- Un cambio simultáneo rechaza la escritura obsoleta. Repetir exactamente una solicitud ya confirmada no duplica el ingreso ni el alta.
- Los permisos de administrador se vuelven a comprobar en SQL al autorizar correos. La limpieza solo la puede ejecutar el propietario tras confirmación escrita.
- El aviso de entrada exige no introducir datos identificativos de pacientes ni combinaciones que permitan reconocerlos. El detector de identificadores es adicional y no demuestra anonimato. Esta prueba no constituye un entorno autorizado para uso clínico real.
- Los datos de la demostración permanecen en `sessionStorage` y se eliminan al salir. Los registros compartidos solo se cargan tras identificar, autorizar y aceptar el aviso.
- Los PDF se generan localmente. Descargar utiliza el selector Guardar cuando está disponible; en otros navegadores solicita un adjunto con destino separado de la pestaña principal. La apertura automática final depende de las preferencias del navegador. Imprimir en ordenador utiliza el visor PDF nativo en un iframe; Android prepara el archivo en segundo plano y usa el selector del sistema con una única pulsación en Imprimir y no permite preseleccionar una aplicación.
- La web no añade service worker ni almacena respuestas del servidor para trabajo sin conexión. Es necesario tener conexión para el registro compartido.

## Validación de esta entrega

`npm test` cubre 53 comprobaciones con PostgreSQL real compilado en WASM (PGlite) y el modelo compartido. Las pruebas utilizan identidades y registros ficticios. La verificación en el proyecto remoto se debe registrar después de desplegar y conectar Supabase; una prueba local no confirma por sí sola el entorno remoto.

El mapa y las estadísticas usan el historial del navegador. Atrás vuelve al mapa, Adelante restaura estadísticas, y las actualizaciones de datos no añaden entradas duplicadas. La restauración exige que el acceso siga autorizado y el aviso aceptado.

## Complemento de Actividad asistencial

El complemento privado existente mantiene su identidad y su conexión con ChatGPT, pero sus cuatro herramientas apuntan ahora al registro de **Pase de Planta**: listar camas, registrar ingreso, añadir evolución y obtener casos para resumen. La web y el complemento usan las mismas tablas, revisión global, auditoría y modelo de validación. No se copian casos del Site anterior ni de AppDeploy. El mapa anterior del Site conserva sus propios registros y muestra un enlace a Pase de Planta.

La función `pase-de-planta-mcp` acepta exclusivamente una credencial de servidor dedicada cuyo resumen SHA-256 se guarda en `pdp_connectors`. El valor original se configura como secreto `PASE_PLANTA_CONNECTOR_TOKEN` en el Site y nunca va a GitHub ni al navegador. El Site envía la identidad y el correo verificados por ChatGPT; la API vuelve a comprobar que corresponden al miembro confirmado y activo autorizado para esa conexión. Desactivar la fila del conector o el miembro retira el acceso. Esta credencial no permite gestionar usuarios, exportar el archivo, dar altas ni limpiar el mapa.

Cada escritura exige confirmación y anonimización explícitas; registra la aceptación de la advertencia únicamente para esa operación y la cierra dentro de la misma transacción. No inicia una sesión de navegador. Los ingresos requieren cama vacía y las evoluciones preservan el caso y las anotaciones anteriores. La revisión esperada y el identificador de caso evitan actuar sobre un paciente distinto; una solicitud repetida no duplica el registro. Las evoluciones conservan las fechas y horas aportadas en HH:MM; si falta una hora histórica, se mantiene sin registrar. La fecha de ingreso puede indicarse con `fecha_ingreso` y, si se omite, se usa la fecha actual.

## Gráficos del censo actual (0.2.4)

Estadísticas muestra dos gráficos circulares con número y porcentaje: cargo Ictus frente a Neurología General, y Unidad de Ictus y planta de Neurología frente a ectópicos y Urgencias. UCRI, UCA y URPA se incluyen en ectópicos. Reflejan solo los casos activos de todo el servicio, sin aplicar filtros del mapa ni del periodo histórico. Web, PDF e impresión usan los mismos datos y gráficos vectoriales. Con censo vacío se indica Sin pacientes sin representar porcentajes ficticios.

## Paginación de informes (0.2.5)

La impresión y los PDF trasladan a la página siguiente las secciones que no caben en el espacio restante. Las tablas que exceden una hoja continúan con cabecera repetida y filas completas. Los textos extensos pueden continuar en otra página sin truncarse.

## Ocupación, estancias prolongadas y demoras (0.2.6)

La ocupación actual usa las camas registradas de la Unidad de Ictus y la planta, con desglose y total de áreas propias. No utiliza los ectópicos ni Urgencias como capacidad del servicio. Las estancias prolongadas cuentan los casos que superan 7, 14 y 30 días naturales; los grupos son acumulativos y el porcentaje usa los ingresos con fecha válida, indicando los no calculables. Los traslados pendientes muestran mediana de días desde solicitud, aceptación y gestión en el ciclo vigente, casos que superan 2 días y registros con fecha sobre casos que han alcanzado cada hito. Fechas ausentes, inválidas o futuras no se convierten en cero.

Los cuatro umbrales pueden ajustarse desde Criterios de estancia y demora y quedan guardados en este navegador. Pantalla, impresión y PDF usan los mismos datos, reglas y criterios. El intervalo histórico y los filtros del mapa no alteran estos indicadores actuales.

## Ocupación frente a dotación asignada (0.2.7)

El indicador principal divide todos los pacientes activos del servicio, incluidos ectópicos y Urgencias, entre las 28 camas asignadas confirmadas por el propietario (7 de Unidad de Ictus y 21 de planta). Destaca ingresados / dotación, porcentaje sin limitar al 100 % y pacientes por encima de la dotación. Añadir camas al mapa no aumenta el denominador. La ocupación física por área se conserva como desglose. Pantalla, impresión y PDF utilizan el mismo cálculo.

## Pase diario y recuperación (0.3.0)

La búsqueda desplegable filtra cama o diagnóstico junto a los filtros actuales. Resumen de todos ofrece Pase breve con la última evolución clínica completa y los pendientes abiertos, conservando el estilo A4. Las tareas con casillas se guardan mediante revisión esperada e identidad de caso y conviven con el texto de pendientes anterior. Editar una ficha conserva las tareas y el historial de recuperación.

Los borradores de evolución se guardan en sessionStorage de la pestaña actual, vinculados a usuario, sesión y caso. Se eliminan al guardar, descartar, cerrar sesión, expirar tras 24 horas o dejar de estar activo el caso. Si cambia el caso, el texto puede recuperarse, pero las marcas conservan los valores actuales del registro. No se suben al servidor.

Recuperar alta usa el registro archivado leído por el servidor, una cama existente libre y la revisión global esperada. La función SQL pdp_restore cancela el alta y guarda el mismo episodio, recibo y auditoría en una transacción. Conserva ingreso, evoluciones, tareas e historial del alta anulada; no suma un ingreso nuevo. La función solo admite el rol de servidor y vuelve a comprobar pertenencia activa y aceptación vigente. El complemento mantiene su despliegue existente.

La lectura del complemento incorpora las tareas de la ficha. `pendientes` combina el contexto existente con las tareas abiertas; `contexto_asistencial` conserva el texto de situación y `pendientes_casillas` devuelve solo identificador, texto y estado resuelto. Las tareas resueltas siguen disponibles en el campo estructurado y se excluyen del texto de pendientes abiertos. Los metadatos de procedencia no se exponen. Registrar una evolución conserva las casillas y sus estados. La validación de anonimización también revisa el texto de las tareas.

## Alcance del resumen y selección (0.3.31)

En Resumen, Incluir permite elegir Todas las camas, Mis pacientes (cuando hay selección o se está en esa vista) y Pacientes visibles. Esta última opción usa las mismas camas y el mismo orden que el mapa, aplica la búsqueda, la ubicación, el cargo y el modo Todos o Mis pacientes, y omite camas vacías. Si no queda ningún paciente, se puede cambiar de alcance sin generar ni copiar un documento vacío.

Al abrir Resumen se mantiene el alcance inicial de Mis pacientes cuando hay selección o se está en esa vista. En los demás casos se abre Todas las camas. Cambiar entre Resumen completo y Pase breve conserva el alcance para el texto, la copia, la impresión y el PDF. Limpiar borra la selección personal y vuelve a Todos. Si falla la petición, conserva la lista.

## Pendientes solo en casillas (0.3.2)

El cuadro de texto de situación y pendientes se sustituye por la lista de tareas de cada ficha. El texto anterior se convierte por líneas, sin deducir resoluciones; las coincidencias exactas con tareas existentes no se duplican, aunque estén resueltas. Si dividir el texto superase el límite habitual de tareas, se conserva íntegro en una sola casilla. Las tareas conservan su estado durante edición, evoluciones, cambios de cama, alta y recuperación. Los resúmenes completos, el Pase breve, la copia, impresión, PDF y complemento muestran las tareas abiertas. Las resueltas siguen visibles en la ficha.

Ejecutar `scripts/migrate-pending-tasks.sql` una vez en el proyecto identificado de Pase de Planta después de desplegar el modelo: convierte censo y archivo en una transacción, bloquea escrituras concurrentes y aumenta la revisión para rechazar sesiones obsoletas. Es repetible y conserva el resto del registro. El lector también adapta copias antiguas y los nuevos pendientes del complemento se guardan directamente como tareas. No introduce cambios de esquema ni permisos.

## Revisión de tareas completadas (0.3.3)

Pendientes muestra únicamente las tareas abiertas. Una tarea marcada se retira de esa lista después de confirmar el guardado y se conserva en el desplegable Completadas, cerrado por defecto. Desmarcarla la devuelve a Pendientes. Si falla el guardado, se conserva en su lista con el estado anterior. Casilla y primera línea del texto se alinean en una misma fila, también con texto largo en móvil.

## Menú secundario (0.3.4)

Más opciones reúne Archivo, Equipo y Administrar registro. Archivo sigue disponible para todos los perfiles autorizados y en la demostración; Equipo aparece para administradores y propietario, y Administrar registro solo para el propietario. El menú se cierra al elegir una función, pulsar fuera o usar Escape, que devuelve el foco al control. Las funciones existentes y las confirmaciones de administración conservan su comportamiento.

## Filas de navegación y archivo directo (0.3.5)

La primera fila contiene Todos, Mis camas, Elegir camas y Borrar selección; este último permanece visible y está desactivado si la selección está vacía. La segunda contiene Novedades 24 h, Estadísticas, Demostración y Archivo para usuarios habituales o Más opciones para perfiles de administración. La demostración presenta Archivo directamente y omite el acceso a otra demostración. Ambas filas conservan sus grupos y alineación al cambiar de selección.


## Navegación con iconos (0.3.6)

La botonera conserva dos filas de cuatro controles, ahora con iconos SVG de trazo azul y sin rótulos visibles. Cada control tiene un título nativo al pasar el cursor y nombre accesible: Todos, Mis camas, Elegir, Limpiar, 24 h, Estadísticas, Demo y Opciones o Archivo. Los modos exponen también aria-pressed. El reloj conserva el contador de novedades y lo incorpora al nombre accesible. Limpiar sigue desactivado sin selección y Opciones conserva los permisos y el cierre con Escape. Los elementos dentro del menú mantienen sus nombres visibles.

## Botonera adaptable (0.3.7)

A partir de 521 px, los grupos de selección y herramientas comparten una fila. Hasta 520 px se muestran en dos filas. El reloj abre Últimas 24 horas sin contador en la botonera. El menú del propietario contiene Archivo, Equipo y Registro. Los permisos y las confirmaciones de administración se mantienen.

## Filtros adaptables y selección (0.3.8)

Hasta 820 px, Filtros abre un panel inferior con ubicación, cargo y la opción de ocultar camas vacías. Restablecer modifica la selección del panel. Aplicar filtros actualiza el mapa y cerrar sin aplicar conserva los filtros anteriores. En pantallas más anchas los cambios se aplican al instante. La búsqueda permanece visible.

La estrella se llama Mis pacientes y Seleccionar abre Seleccionar mis pacientes. La selección sigue vinculada al código de cama. El botón Traslados y los avisos de traslado de las tarjetas comparten el mismo icono de doble flecha.

## Cabecera de Estadísticas (0.3.9)

La flecha vuelve al mapa de camas. Documento reúne Imprimir y Descargar PDF en Estadísticas. El navegador prepara el documento en segundo plano y habilita las dos acciones cuando el archivo de altas está completo y el intervalo es válido. Si el navegador no puede abrir el selector de archivos, se ofrece Descarga directa. Cancelar el guardado detiene la operación.

Últimos 7 días, Mes actual y Todo el registro muestran las fechas como texto. Intervalo personalizado muestra Desde y Hasta, juntos en una fila. El filtro afecta a la actividad histórica y conserva el censo actual y los traslados en curso. El estado de sincronización y Actualizar comparten la fila del periodo cuando hay espacio y pasan debajo en pantallas estrechas.

## Cabecera del mapa (0.3.10)

La cabecera muestra Pase de Planta y Neurología · HRU de Málaga. Los cuatro contadores ocupan una fila junto a la fecha de actividad y el manual. Hasta 820 px se distribuyen en dos filas con fecha y manual en la columna derecha.

El resumen utiliza el censo completo aunque se filtre el mapa. Ectópicos reúne los ingresos fuera de las camas propias, incluidos los de Urgencias. La ubicación y el cargo se contabilizan por separado y pueden coincidir en un mismo ingreso.

## Menú Documento (0.3.11)

Estadísticas, los resúmenes individuales, colectivos y archivados, el pase breve, Últimas 24 horas y el manual comparten el menú Documento. Una impresora identifica Imprimir y una flecha hacia abajo identifica Descargar PDF. En el pie de las ventanas, el menú se abre hacia arriba.

## Gráficos del censo en móvil (0.3.12)

En pantallas de hasta 760 px se alterna entre Por cargo y Por ubicación sin recargar los datos. La selección se mantiene al cambiar el periodo o actualizar las estadísticas. En pantallas más anchas, en la impresión y en el PDF se muestran los dos gráficos.

## Pestañas de Estadísticas (0.3.13)

Al entrar se abre Censo actual. Traslados muestra el estado y las demoras actuales. Actividad histórica contiene el selector de fechas y los resultados del periodo. En pantallas estrechas los rótulos son Censo, Traslados y Actividad. Se puede cambiar de pestaña con las flechas, Inicio y Fin.

Actualizar mantiene la pestaña activa. El periodo histórico se conserva al cambiar de pestaña. Documento incluye las tres secciones y los dos gráficos, independientemente de la pestaña visible.

## Ocupación de camas (0.3.14)

El censo compara todos los ingresos con las 28 camas asignadas al servicio. Si se supera la dotación, el tramo naranja y el recuento indican el exceso, con el porcentaje real. Las barras de ocupación física indican camas ocupadas y libres de la Unidad de Ictus, la planta y el conjunto de ambas áreas. En móvil, cada barra ocupa todo el ancho disponible. Los cálculos y las tablas del informe A4 se mantienen.

## Regreso desde una ficha en Estadísticas (0.3.15)

Las fichas de Traslados y Planificación de salidas se abren sobre la pestaña activa. Cerrar, Escape y Atrás devuelven el foco a la fila de origen y conservan la posición de la página y de la lista. Si el paciente ha salido de esa lista, se conserva la posición de la página dentro de los límites del contenido actualizado. El historial de navegación solo recibe una marca de apertura, sin datos de la ficha.

## Ayuda en Estadísticas (0.3.16)

En Censo actual, Traslados y Actividad histórica, los iconos de información despliegan explicaciones bajo el título. Otro toque o Escape las cierran. Las fechas, los recuentos, los avisos de datos incompletos y el exceso de ocupación siguen visibles. El informe A4 incorpora notas de interpretación.

## Indicadores interactivos (0.3.17)

Las tarjetas con flecha y las cifras subrayadas abren los casos que intervienen en cada cálculo. La mediana utiliza solo fechas válidas. La columna de casos incluye también los que carecen de fecha. En el histórico se cuentan episodios de ingreso o hitos de traslado según el indicador. Cada alta muestra la cama y las fechas del episodio archivado, sin abrir la ficha del ocupante actual. Solo los ingresos activos permiten abrir Ficha.

Cerrar o Atrás devuelve de la ficha al listado y del listado al indicador. El historial de navegación guarda únicamente el tipo de vista. Los listados se preparan en memoria con la misma consulta que las cifras, sin incorporar datos clínicos adicionales al PDF.

## Gráfico de ingresos y altas (0.3.18)

Actividad histórica compara ingresos (azul) y altas efectivas (verde) en un solo gráfico, con la misma escala y una columna de cifras para cada serie. Pulsa una cifra subrayada para consultar los episodios de ese día o mes. Cada episodio se cuenta en su fecha de ingreso y en su fecha de alta, según la hora de Madrid. Un ingreso anterior al intervalo puede aportar un alta dentro de él. Se respeta el intervalo seleccionado incluso en meses parciales. El informe general presenta ambas series con una escala común.

## Comparar periodos y firma móvil (0.3.19)

En Actividad histórica, Comparar periodos contrasta la selección con el intervalo inmediatamente anterior de igual duración en días naturales. Inicio anterior permite adelantar la fecha hacia el pasado sin solapar periodos. La flecha circular restablece el intervalo automático. Cambiar la selección principal también restablece esa referencia. Todo el registro no tiene un intervalo anterior definido.

Las cifras subrayadas de ambas columnas abren sus episodios o hitos. Cambio resta el valor anterior al seleccionado. La variación porcentual toma como base el valor anterior y se omite si es cero o no hay cambio. La estancia media se compara en días y solo utiliza altas con fechas válidas. Cuando no hay actividad anterior registrada, se muestra un aviso y se omite la variación. El PDF y la impresión respetan la referencia personalizada cuando la tabla está desplegada.

El pie móvil conserva la foto y los tres renglones de la firma a la izquierda, con el nombre de la aplicación y su versión a la derecha.

## Informe diario (0.3.25)

En Estadísticas → Documento se puede elegir Estadísticas o Informe diario antes de imprimir o descargar el PDF. El informe diario toma el censo completo y los ingresos del día natural de Madrid hasta la generación del documento, independientemente de los filtros del mapa, la pestaña y el periodo histórico. Se prepara al completar la consulta del archivo para incluir ingresos con alta el mismo día. El desglose utiliza el cargo y el área de origen para los ingresos de hoy y los actuales para el censo y las altas previstas. La previsión requiere la marca de alta hospitalaria. Una posible salida de la Unidad de Ictus por sí sola no cuenta como alta.

El listado de traslados incluye las tres fases pendientes y excluye denegaciones. Se ordena de mayor a menor demora desde la solicitud vigente, en días naturales. Las solicitudes sin fecha válida quedan al final, diferenciadas de las de hoy. Solo se detallan cama, destino actual, estado, fecha de solicitud y demora. No incluye diagnósticos ni evoluciones.

Debajo de los traslados, la tabla de altas previstas muestra una fila por paciente con previsión de alta hospitalaria, en orden de cama. Incluye la cama, el cargo y la ubicación actuales, la fecha de ingreso y los días de estancia hasta la fecha del informe. Si no hay altas previstas, se indica expresamente.

## Cabecera del hospital (0.3.23)

El título Pase de Planta queda centrado en una línea. Junto al icono de la aplicación aparece el escudo del Hospital Universitario Regional de Málaga en pantallas de hasta 850 px y el logotipo completo en pantallas más anchas. El logotipo mide el 80 % de la altura del icono. El botón de salida muestra la etiqueta «Cerrar sesión» o «Salir de prueba» al pasar el cursor. Los lectores de pantalla anuncian la misma etiqueta.

## PDF general de Estadísticas (0.3.24)

En Estadísticas → Documento → Estadísticas, la impresión y la descarga utilizan las mismas tres páginas A4. La primera resume la actividad del periodo y distingue el censo actual. La segunda detalla la ocupación, las distribuciones y las estancias prolongadas. La tercera presenta los traslados y las demoras. El informe general solo contiene cifras agregadas. Informe diario mantiene su diseño independiente y su listado de traslados por cama.

Con fechas definidas, el PDF compara el intervalo seleccionado con el anterior de igual duración, incluso con el panel de comparación cerrado. Si está abierto usa la referencia elegida. Todo el registro omite la comparación. Los periodos largos agrupan días o meses contiguos para conservar las dos series completas. La dotación, el censo y las demoras se calculan a la hora de generación en Madrid, con los umbrales de la pantalla.

Las fuentes Inter y Manrope se cargan localmente solo para este informe. Las versiones reducidas a caracteres latinos, signos de puntuación y el signo menos están junto a sus licencias SIL OFL en `public/resources/estadisticas/`.

## Ayuda contextual (0.3.26)

Los iconos de información de Estadísticas también se usan en el acceso, las unidades intermedias, la selección de pacientes, la creación y el cambio de cama, las evoluciones, los traslados y sus demoras, Últimas 24 horas, Archivo y Equipo. La ayuda se despliega junto al título, sin enviar formularios. Se cierra con otra pulsación o con Escape. Dentro de una ventana, Escape cierra primero la ayuda abierta.

Permanecen visibles los avisos de confidencialidad, errores, datos incompletos, borradores recuperados, alcance del resumen, fecha de los hitos, registro del alta por separado, permisos y confirmaciones de operaciones sobre el registro.

## Papelera de evoluciones (0.3.40)

La migración de la papelera vincula la cuenta del único propietario activo y confirmado. Si no había cuentas durante la instalación inicial, un administrador de base de datos debe insertar explícitamente el UUID verificado en pdp_private.note_custodian(user_id). Un segundo propietario no hereda la función. Cada operación exige que el titular siga siendo propietario y conserve una sesión con aceptación vigente.

Para retirar una evolución, abrir la ficha y pulsar la papelera junto a Copiar. En un alta, elegir Archivo → Resumen → Evoluciones. Para recuperarla, ir a Opciones → Papelera de evoluciones. La nota se guarda íntegra y se recupera en el mismo ingreso, en su posición original, incluso después de un traslado o alta. El registro de actividad conserva los eventos históricos sin el cuerpo de la nota. La auditoría conserva la operación, la cuenta, el ingreso y el identificador de evolución.

La papelera no tiene vencimiento automático. La limpieza integral de ingresos o del mapa también vacía la papelera. No aplicar el antiguo script de reversión de la migración de episodios sobre este esquema.
