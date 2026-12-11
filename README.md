# Mi Dinero

PWA en español para llevar las cuentas personales en euros. Puedes registrar un movimiento desde el móvil, consultar el balance de cada mes y ver qué categorías concentran tus gastos. El historial empieza vacío y se guarda en el dispositivo mediante IndexedDB.

## Ejecutar en desarrollo

Desde la carpeta del repositorio, con Node.js 22.18 o posterior y npm:

```sh
npm ci
npm run dev
```

Abre la dirección que muestra Vite en la terminal. Para probar la interfaz desde un teléfono en la misma red, inicia el servidor con `npm run dev -- --host 0.0.0.0` y abre su dirección de red. La instalación y el modo sin conexión requieren HTTPS en el teléfono. En el propio ordenador también funciona `localhost`.

## Uso

- **Empezar con tus cuentas de septiembre.** En **Resumen → Saldo inicial del banco**, introduce el saldo bancario que tenías justo antes del primer movimiento. Puede ser positivo, cero o negativo. Si lo ajustaste con el cálculo anterior, revísalo tras clasificar los gastos en efectivo.
- **Registrar.** Pulsa **Nuevo movimiento** o **Nuevo** en el móvil. Elige gasto o ingreso, escribe el importe, añade un concepto si quieres, revisa la categoría y la fecha y pulsa **Guardar movimiento**.
- **Fecha y cambios pendientes.** Cuando la fecha corresponde a otro mes, el formulario indica cuál. Toca **Hoy** para usar la fecha actual. Si cierras un formulario con cambios, puedes seguir editándolo o descartarlos.
- **Confirmación de movimientos.** Al guardar un gasto, ingreso o retirada, el formulario se cierra y aparece una tarjeta con el importe, el total de ese tipo de movimiento y el balance de su mes. La tarjeta se desvanece por sí sola al cabo de unos segundos. Puedes tocar cualquier parte de la pantalla para cerrarla antes.
- **Efectivo y banco.** En los gastos, selecciona **Pagado desde → Cuenta bancaria** para pagos como tarjeta, Bizum y transferencias, o **Efectivo** si pagaste en metálico. **Máquina Trabajo** siempre cuenta como efectivo, incluidos los movimientos antiguos. Los demás gastos antiguos se consideran bancarios hasta que cambies su forma de pago.
- **Ingresos.** En **Recibido en**, elige **Cuenta bancaria** o **Efectivo**. Ambos cuentan en los ingresos del mes. El saldo bancario solo incorpora los recibidos en cuenta. Los ingresos antiguos sin forma de cobro se consideran bancarios y puedes editarlos.
- **Reembolsos y gastos compartidos.** Registra el gasto por su importe completo, ábrelo y pulsa **Registrar reembolso**. Introduce lo cobrado, su fecha y si lo recibiste en efectivo o en cuenta bancaria. Puedes registrar varios reembolsos parciales desde **Ver reembolsos**. El gasto neto se atribuye al mes y la categoría de la compra. El saldo bancario incorpora los reembolsos por cuenta en la fecha de cobro y el historial muestra ambos movimientos por separado.
- **Cajero.** Pulsa **Nuevo → Retirada** para registrar dinero que sacaste de tu cuenta. La retirada reduce el saldo bancario y aparece en el historial como **Cuenta bancaria → Efectivo**. Registra después cada compra como gasto en efectivo para que cuente en el gasto mensual.
- **Consultar.** El balance del mes muestra todos los ingresos menos los gastos netos, incluido el efectivo. El **saldo bancario actual** combina el saldo inicial, los ingresos y gastos bancarios, las retiradas y los reembolsos recibidos en cuenta hasta hoy. Si consultas un mes anterior, también verás el **saldo bancario al cierre** de ese mes.
- **Mes de inicio.** En **Ajustes → General**, elige desde qué mes se muestran el calendario y el historial. Cada dispositivo guarda su elección. Una instalación nueva empieza en enero del año actual. Las instalaciones que ya usaban la app mantienen septiembre de 2026 como punto de partida. Los movimientos anteriores al mes seleccionado se conservan en las copias y siguen contando para el saldo.
- **Fechas de movimientos.** El calendario llega hasta el mes actual y los movimientos y reembolsos se pueden registrar hasta hoy. Los movimientos con fecha futura que ya estén en una copia se conservan y se incorporan al historial y al saldo cuando llega su fecha.
- **Buscar y corregir.** En **Movimientos** puedes combinar la búsqueda por concepto o categoría con los filtros por tipo y forma de pago. Los importes y el neto se calculan con las filas visibles. Cada reembolso usa su propia forma de cobro y las retiradas aparecen en **Cuenta bancaria**. El selector de periodo incluye **Todos los meses**. Toca una fila para editarla o eliminarla con confirmación. Tras borrar un movimiento o reembolso, tienes 10 segundos para pulsar **Deshacer**. Si borraste un gasto con reembolsos vinculados, se recuperan juntos.
- **Repetir un movimiento.** Abre un movimiento guardado y pulsa **Duplicar movimiento**. La copia empieza con la fecha de hoy y puedes ajustar sus datos antes de guardarla.
- **Favoritos con importe.** En **Resumen → Registro rápido → Añadir favorito**, guarda un gasto o ingreso con su importe, categoría y concepto. Al tocar el favorito se abre un movimiento editable con la fecha de hoy. Usa **Gestionar favoritos** para añadir, editar o borrar accesos. Cada dispositivo guarda sus propios favoritos.
- **Presentación del historial.** Los gastos registrados desde favoritos y los de Máquina Trabajo muestran la categoría como título. El concepto se conserva en el formulario y en la búsqueda.
- **Entender los gastos.** **Categorías** ordena los gastos del mes por importe y muestra su porcentaje. Toca una categoría del desglose para consultar los movimientos que la componen.
- **Personalizar categorías.** En **Ajustes → Categorías** puedes crear categorías de gasto o ingreso, cambiar su nombre y ocultarlas del selector de movimientos nuevos. Los cambios de nombre también se ven en el historial. Las instalaciones anteriores conservan sus categorías personales y reciben la lista base. La categoría Comida aparece ahora como Comer fuera.
- **Ordenar categorías.** Mantén pulsada una categoría y arrástrala dentro de su grupo. Con teclado, enfoca la categoría y usa **Alt + ↑** o **Alt + ↓**. El selector de movimientos y las copias de seguridad conservan el orden. **Otro** queda al final.
- **Eliminar categorías.** Abre una categoría en **Ajustes → Categorías** y pulsa **Eliminar categoría**. La lista y el selector dejan de mostrarla. Su nombre se conserva en los movimientos anteriores y en las copias de seguridad. Al reutilizar un favorito o recordatorio de esa categoría, puedes elegir otra en el formulario. La opción **Otro** está siempre disponible.
- **Apariencia.** En **Ajustes → Apariencia** puedes elegir claro, oscuro o seguir el tema del sistema.

En el móvil, abre **Ajustes** desde **Más**. En el ordenador, está en la barra lateral. Dentro de **Apariencia → Diseños** puedes usar **Original**, **Medianoche**, **Grafito**, **Ciruela** o **Arena**. Medianoche, Grafito y Ciruela tienen fondo oscuro. Arena usa tonos crema. La elección se guarda en cada dispositivo y al volver a Original se recupera el modo de color que tenías seleccionado allí.

El mismo selector incluye la colección **One Piece** con cuatro diseños oscuros. **Raíces de Elbaph**, **Luna libre**, **Rumbo al alba** y **Faroles de Wano** aplican un paisaje estático de fondo a toda la app. Las ilustraciones verticales se ajustan al ancho del móvil y en escritorio se usa una composición panorámica.

## Copias de seguridad

Abre **Ajustes → Copias de seguridad**. **Descargar copia** guarda el saldo inicial y todos los meses en un archivo `mi-dinero-AAAA-MM-DD.json`. El archivo contiene los conceptos e importes en texto legible. Guárdalo en un lugar privado.

Las copias nuevas conservan las formas de pago, las retiradas y los reembolsos de cada gasto. Puedes restaurar las copias anteriores. Los gastos antiguos de Máquina Trabajo se interpretan como efectivo también al restaurarlos.

Antes de descargar, compartir o subir la copia a Dropbox, puedes marcar **Incluir favoritos** e **Incluir ajustes de tema, diseño y mes de inicio**. La vista previa de restauración permite escoger cuáles recuperar. Cada opción marcada reemplaza su contenido en ese dispositivo. Si eliges recuperar estas opciones, la copia previa a restaurar también las conserva. La conexión a Dropbox se configura en cada dispositivo.

Las copias incluyen automáticamente las categorías personalizadas, sus nombres y su visibilidad. Al restaurar se incorporan al catálogo de ese dispositivo por identificador, junto con las categorías originales que ya tuviera.

El panel indica la fecha de la última exportación iniciada desde el dispositivo. Si el navegador admite compartir archivos, **Compartir copia** abre el menú del sistema para enviarla o guardarla en **Archivos**.

Para recuperar el historial, pulsa **Elegir archivo** y revisa los movimientos que se añadirán, modificarán o eliminarán, así como los meses y el saldo inicial. Antes de confirmar puedes **Guardar mi historial actual en Dropbox** si has conectado tu cuenta, o descargarlo al dispositivo. La restauración reemplaza todo el historial de ese dispositivo y su saldo inicial en una sola operación. Las copias de la primera versión se recuperan con saldo inicial de 0 €, que puedes ajustar en Resumen. Si el archivo es inválido, está duplicado internamente o el historial cambia en otra ventana durante la confirmación, la app conserva los datos que ya había.

Cada origen web, perfil del navegador o dispositivo puede tener su propio almacén. Exporta una copia antes de cambiar de móvil, dominio o navegador, o de borrar los datos del sitio. Puedes usarla en la app instalada si esta abre un historial vacío.

### Copias en Dropbox desde iPhone y Windows

Mi Dinero usa una carpeta privada de Dropbox. Puedes usar una cuenta gratuita y acceder desde el navegador o la app instalada. Las copias subidas son archivos JSON legibles en tu Dropbox y cada subida crea un archivo nuevo. El historial de trabajo se sigue guardando en el dispositivo.

Después de confirmar una subida, Mi Dinero muestra un aviso junto al botón y conserva las cinco copias más recientes subidas desde la app, incluidas las creadas antes de restaurar. Si Dropbox guarda la copia nueva y falla al eliminar las antiguas, el panel confirma la subida y te avisa de que volverá a intentar la limpieza en la próxima subida.

1. En el ordenador abre la [consola de aplicaciones de Dropbox](https://www.dropbox.com/developers/apps) con la cuenta con la que guardarás las copias. Crea una aplicación con **Scoped access** y **App folder**. Elige un nombre único, por ejemplo `Copias Mi Dinero Diego`.
2. En **Permissions**, marca `files.metadata.read`, `files.content.read` y `files.content.write`. Pulsa **Submit** para guardar. En **Settings**, copia **App key**. Para configurar Mi Dinero solo necesitas la **App key**. Conserva el **App secret** en Dropbox.
3. En **Copias de seguridad → Conectar con Dropbox**, pega la **App key** y pulsa **Continuar → Abrir Dropbox**. Autoriza el acceso, copia el código que te muestra Dropbox y vuelve a Mi Dinero para pegarlo y pulsar **Conectar cuenta**. Hazlo una vez en cada dispositivo con la misma App key y cuenta. El paso del código permite volver a la PWA instalada desde el navegador que abre Dropbox en el iPhone.
4. En el dispositivo de origen, pulsa **Subir copia a la nube**. En el otro, pulsa **Buscar copias en la nube**, elige la copia por fecha y revisa la vista previa. **Restaurar copia** reemplaza el historial local tras confirmarlo. Puedes descargar una copia del historial actual desde esa misma vista.

Puedes usar **Desconectar Dropbox en este dispositivo** al acabar, especialmente en un ordenador compartido. Las copias siguen accesibles en la carpeta de la aplicación en Dropbox. Para transferencias manuales siguen disponibles **Descargar copia**, **Compartir copia** y **Elegir archivo**.

## Recordatorios

Abre **Más → Recordatorios** en el móvil o **Recordatorios** en la barra lateral del ordenador. Crea un pago, elige la fecha y la hora y guarda. Desde el recordatorio puedes editarlo, marcarlo como pagado o eliminarlo. Los recordatorios nuevos se incluyen en el JSON y las copias antiguas conservan los recordatorios del dispositivo.

El día del pago, al abrir Mi Dinero aparece la tarjeta centrada **Pagos pendientes de hoy**. Puedes registrar el gasto o marcar el pago como completado desde la tarjeta. Para cerrarla, toca el fondo, el texto del aviso o el botón de cierre. Los pagos pendientes volverán a aparecer al regresar a la app ese día.

Puedes guardar un importe previsto y una categoría en el recordatorio. Cuando pagues, abre el recordatorio pendiente y pulsa **Registrar gasto**. El formulario propone la fecha de hoy y toma el concepto del título. Revisa el importe, la categoría, la fecha y la forma de pago y pulsa **Guardar gasto**. Al guardar, el gasto entra en el historial y el recordatorio se marca como pagado.

Para recibir el aviso con Mi Dinero cerrada, programa el aviso en el dispositivo desde el recordatorio guardado.

- **Calendario.** Usa **Descargar cita** o **Compartir cita**, si el navegador admite compartir ese archivo. Importa el archivo `.ics` en tu calendario y verifica que la cita tiene un aviso a la hora de inicio. Si el iPhone no permite importar el archivo directamente, usa el atajo siguiente.
- **Recordatorios de Apple.** Configura una vez un atajo llamado **Pago de Mi Dinero** en la app Atajos. Después, en Mi Dinero pulsa **Usar Recordatorios de Apple → Abrir atajo**.

Para configurar el atajo en el iPhone:

1. Crea un atajo con el nombre **Pago de Mi Dinero** y añade **Obtener diccionario de la entrada**. Usa **Entrada del atajo** como entrada.
2. Añade dos acciones **Obtener valor del diccionario**, ambas apuntando al primer diccionario. Obtén las claves `titulo` y `fecha`.
3. Añade **Obtener fechas de la entrada** y selecciona el valor de `fecha`. Mi Dinero proporciona la fecha con su zona horaria.
4. Añade **Añadir nuevo recordatorio**. Usa el valor de `titulo` como título, elige un aviso por hora y usa la fecha que devolvió el paso anterior.

El calendario o Recordatorios de Apple se encargan de la notificación tras guardar el aviso allí. Si cambias un pago, lo marcas como pagado o lo eliminas en Mi Dinero, actualiza también el aviso que ya hayas añadido en la otra app.

## Cierre mensual

En enero, **Resumen → Cierre anual** muestra las historias del año anterior si hay movimientos. Incluye balance, ahorro, categorías, meses con más gasto y saldo bancario. Si el historial empieza avanzado el año, se indica el primer mes incluido. En la última historia, toca la zona de avance para volver al Resumen con un desvanecimiento.

Desde el día 1 puedes abrir el **Cierre del mes anterior** en **Resumen**. El enlace se refiere al mes anterior al que tienes seleccionado, dentro del historial visible y siempre que ya haya cerrado. Por ejemplo, noviembre enlaza a octubre, y octubre a septiembre.

Cada historia avanza automáticamente a los **30 segundos**. Toca a la izquierda para retroceder, toca a la derecha para avanzar o desliza. Puedes usar las flechas, pausar la reproducción y abrir cualquier pantalla desde la barra superior. La última pantalla deja elegir entre **Volver al inicio** y **Ver movimientos**.

El cierre muestra el balance, el porcentaje de ahorro, la categoría con más gasto, el gasto más alto y el saldo bancario. El porcentaje de ahorro divide el balance del mes entre sus ingresos. Un resultado negativo indica que gastaste más de lo que ingresaste. Si no hubo ingresos, el porcentaje queda sin calcular. La comparación indica el dinero y el porcentaje gastado de más o de menos respecto al mes anterior. Si ese mes tuvo 0 € de gasto, muestra la diferencia en euros. Los importes se calculan con los datos de ese dispositivo.

En el iPhone, abre **Más → Ajustes → Notificaciones → Abrir atajo**. Usa el atajo **Pago de Mi Dinero** para crear el primer aviso. Luego abre ese aviso en **Recordatorios** y selecciona **Repetir → Cada mes**. Si prefieres el calendario, en el mismo panel puedes descargar e importar una cita recurrente con alerta. Ambas opciones proponen el día 1 a las 09:00, hora local.

## Probar la versión instalable

```sh
npm run build
npm run preview
```

La compilación genera el sitio estático en `dist/`. Abre la dirección de la vista previa y deja que termine la primera carga. El service worker guarda en el dispositivo el código, los estilos, los iconos, la tipografía y la ilustración. Para comprobarlo, registra un movimiento, desconecta la red y vuelve a abrir la app. Podrás consultar el movimiento y añadir otro.

### iPhone y Android

1. Abre la dirección HTTPS del sitio en el teléfono con conexión.
2. **iPhone.** En Safari, pulsa **Compartir → Añadir a la pantalla de inicio**. Activa **Abrir como app web** si aparece y pulsa **Añadir**.
3. **Android.** En Chrome, abre el menú **⋮** y selecciona **Instalar aplicación** o **Añadir a la pantalla de inicio → Instalar**, según la versión.
4. Inicia **Mi Dinero** desde su icono. Abre la app instalada una primera vez con conexión antes de usarla en modo avión.

## Atajo de nuevo movimiento para iPhone

Para ofrecer el atajo en **Ajustes → General**, crea una vez en Atajos de Apple un atajo llamado **Nuevo movimiento** con la acción **Abrir URLs** y esta dirección:

```text
https://diegogonzalez7.github.io/gastos/#nuevo-movimiento
```

El enlace de iCloud de la versión publicada se configura en `VITE_MOVEMENT_SHORTCUT_URL` en `.env.production`. Si reemplazas el atajo, comparte el nuevo desde Atajos y actualiza esa variable antes de compilar. Quien lo instale solo tiene que confirmar **Añadir atajo** y, si quiere, elegirlo en el widget de Atajos.

Para verificar la integración, ejecuta el atajo en un iPhone con Mi Dinero ya instalado y comprueba que abre el formulario en la misma instalación donde está el historial.

## Pruebas

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

Las pruebas de dominio cubren céntimos, fechas, totales y validación de copias. Playwright compila la versión de producción, la sirve bajo `/gastos/` y recorre los flujos en escritorio y móvil. Cada caso usa un perfil de pruebas aislado. En Linux, si Chromium ya está instalado, puedes ejecutar `CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e` directamente después de `npm ci`.

## Publicación con autorización del propietario

El sitio puede alojarse en cualquier servidor estático con HTTPS. Antes de publicarlo, ejecuta las pruebas y `npm run build`. Sube **el contenido** de `dist/`, con su estructura de carpetas. Mantén `sw.js`, `index.html` y `manifest.webmanifest` en el mismo directorio. Las rutas son relativas y admiten tanto un dominio raíz como una subruta.

En este repositorio, la versión compilada para GitHub Pages está en `main/docs/`.

1. Abre **Settings → Pages → Build and deployment** en GitHub.
2. Elige **Deploy from a branch**, selecciona **main** y **/docs**, y pulsa **Save**.
3. Cuando GitHub indique que el despliegue ha terminado, pulsa **Visit site** y abre la dirección HTTPS en Safari.

Para preparar una actualización de esa carpeta desde la raíz del proyecto, ejecuta `npm test` y `npm run build -- --outDir docs`. Vite regenera la carpeta de publicación. Vuelve a crear el archivo vacío `docs/.nojekyll` y sube los cambios de `docs/` junto con el código a `main`.

Para actualizar una publicación, vuelve a compilar y sustituye sus archivos estáticos en la misma dirección. El navegador descarga la nueva versión con conexión y la activa después de cerrar las ventanas de la versión anterior.

## Estructura

- `src/ledger.ts` contiene el modelo en céntimos, las fechas de calendario, el cálculo de totales y el formato de copia versionado.
- `src/storage.ts` gestiona las transacciones de IndexedDB y la actualización entre pestañas.
- `src/App.tsx` y `src/components/` contienen las vistas, los formularios y los ajustes.
- `vite.config.ts` configura la compilación, el manifiesto y la precarga sin conexión.
- `PROGRESS.md` recoge las fases y la verificación realizada. Los avisos de las dependencias distribuidas se incluyen en `public/avisos-de-terceros.txt`.

## Contador de uso en la rama experimental

**Ajustes → Privacidad → Compartir estadísticas anónimas** empieza activo. Mi Dinero cuenta la primera apertura de cada día, el primer ingreso o gasto desde que se usa el contador y el primer regreso en otro día. La preferencia y la deduplicación se guardan en la instalación y quedan fuera de las copias de seguridad. Al desactivarlo se descartan los eventos pendientes de envío.

La app comparte únicamente el tipo de evento con el Worker. D1 guarda totales por día de recepción en la zona horaria de Madrid y por tipo. El registro del Worker está desactivado. Los recuentos son por instalación, incluyen solo los envíos que llegan al receptor y pueden ser aproximados. Sin conexión, se guardan localmente para cuando vuelva la red. Un envío iniciado se intenta una vez para evitar duplicados cuando se pierde la respuesta.

### Configurar Cloudflare y la app

En una cuenta de Cloudflare con Workers y D1 disponibles en el plan gratuito, autoriza Wrangler con `npx wrangler@4 login`. Usa estos pasos en la rama `contador-anonimo`.

1. Desde `usage-worker/`, ejecuta `npx wrangler@4 d1 create mi-dinero-uso`. Copia el identificador de la base al campo `database_id` de `wrangler.jsonc`. Configura `APP_ORIGIN` con el origen exacto de la web que vaya a enviar los eventos.
2. En la misma carpeta, ejecuta `npx wrangler@4 d1 execute mi-dinero-uso --remote --file schema.sql` y luego `npx wrangler@4 deploy`. El receptor quedará en la URL del Worker con la ruta `/events`.
3. Desde la raíz, para preparar la compilación con esa URL, ejecuta `VITE_USAGE_ENDPOINT=https://mi-dinero-uso.TU-SUBDOMINIO.workers.dev/events npm run build -- --outDir docs` y `touch docs/.nojekyll`. Una compilación sin esa variable mantiene el interruptor disponible y omite los envíos.

Los pasos de Cloudflare crean el receptor y la base en tu cuenta. Para llevar esa compilación a la web habitual, revisa la rama y aprueba su integración en `main`.

Para probarlo en local, aplica `schema.sql` con `wrangler d1 execute mi-dinero-uso --local --file schema.sql` desde `usage-worker/` y arranca `wrangler dev --port 8892 --var APP_ORIGIN:http://127.0.0.1:4176`. Desde la raíz, ejecuta `VITE_USAGE_ENDPOINT=http://127.0.0.1:8892/events npm run test:e2e -- --grep 'las estadísticas de uso'`.

### Consultar los totales

En la consola de D1 de tu cuenta elige la base `mi-dinero-uso` y ejecuta esta consulta. El Worker solo recibe eventos y la consulta se hace desde Cloudflare.

```sql
SELECT day, event, total
FROM daily_usage
ORDER BY day DESC, event;
```

`open` es la apertura diaria, `first_movement` es el primer ingreso o gasto y `return` es el primer regreso en otro día.
