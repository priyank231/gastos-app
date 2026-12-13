# Gastos del mes

PWA para registrar el **gasto real del día a día** frente a tu **plan mensual**, compartir gastos en grupo y preparar **listas** (compra, viajes). Funciona sin conexión; con cuenta, los datos se sincronizan con Firebase. Versión actual: **39**.

## Avisos push (v39)
Cuando otra persona añade un gasto o un pago en un grupo compartido, llega un aviso al móvil (Perfil › **Avisos** › Activar, en cada móvil). Los manda un script en el mini PC (`notifier/`, instrucciones en `notifier/LEEME.md`); si el mini PC está apagado la app funciona igual, solo sin avisos. Hay que pegar de nuevo `firestore.rules` (v39 añade `push_tokens`).

## Pantallas (v38)
Barra de abajo: **Gastos** (Resumen e Historial; en Compartido, Saldo y Movimientos) · **Calculadoras** · **+** · **Listas** · **Perfil** (cuenta y ajustes).
Arriba, siempre, el selector **Individual / Compartido**. Tema claro, oscuro o automático.

### Panel de Gastos
- Tarjeta del mes: gastado frente al presupuesto con **anillo de %** (azul bien, naranja por encima del ritmo, rojo superado), aviso con texto y 4 datos: *Te quedan*, *Al día*, *Días*, *Libre*.
- **Categorías**: las 3 con más gasto y su barra frente a su presupuesto; *Ver todas* despliega todas con el detalle de cada gasto. Colores por posición de la categoría (paleta validada para daltonismo en claro y oscuro).
- Mis listas, Últimos movimientos y 3 botones (*Ahorro*, *Objetivos*, *Grandes gastos*) que abren su tarjeta.

### Listas (compra, viajes, casa)
- Solo listas: los gastos se apuntan aparte. Cada lista y cada producto es un documento en Firestore: `users/{uid}/lists` (mías) y `groups/{gid}/lists` (del grupo); la última edición gana y borrar es una marca.
- **Calendario**: semana arriba con puntos (mías / compartidas), mes desplegable, filtrar por día. Cada lista puede tener **fecha** o **ida y vuelta** (`date`, `end`): Próximas, Sin fecha, Pasadas; «Hoy», «Faltan N días», «En curso».
- **Secciones automáticas con color** (la primera palabra manda: «Jersey crema» es Ropa): super y viaje (Documentos, Ropa, Calzado, Higiene, Electrónica, Medicinas…). En viajes salen primero Documentos y Ropa.
- **Pegar una nota** (📋): un producto por línea o separados por comas; quita viñetas y casillas, [x]/✓ entra como cogido, «2 leche» / «pan x3» ponen cantidad.
- **Compartir después**: una lista mía pasa a un grupo con todos sus productos.
- Las listas entran en la copia de seguridad completa.
- **Reglas de Firestore**: al cambiar `firestore.rules` hay que pegarlas en Firebase › Firestore › Reglas › Publicar (v36 y v37 las cambiaron).

### Calculadoras
Calculadora rápida y **interés compuesto** (pago inicial, aportación mensual, años, inflación, subida anual y objetivo, con gráfico y tabla).

## Importar extracto del banco (modo individual)
Botón *Importar extracto del banco (PDF)* en Historial y en Perfil. La app lee el PDF **en tu móvil**, clasifica cada movimiento y tú revisas y
corriges antes de importar:
| Tipo | Efecto |
|---|---|
| Gasto | A tus gastos, con categoría |
| Gasto compartido (pagaste tú) | Se crea en *Compartido* (pagó tu, 50/50). En tus gastos solo cuenta **tu parte** |
| Pago de/a pareja | Un Bizum o transferencia de tu pareja **no es ingreso**: es un *pago entre vosotros* y baja lo que te debe |
| Ingreso | A tus ingresos (nómina, dividendos...) |
| Inversión | Se anota aparte (*Invertido este mes*); invertir **no** es gastar ni resta del ahorro |
| Ignorar | Traspasos entre tus cuentas, etc. |
- **Lectura**: usa el texto del PDF si lo tiene; si es una imagen (p. ej. un PDF tachado o impreso), lo lee con OCR y **detecta solo si la página está girada**.
- **Comprobación de saldos**: cada fila se valida con la columna *Balance* del extracto (saldo anterior + importe = saldo). Lo que el OCR lee mal se recupera con esa cadena o se marca en naranja para revisar.
- **Aprende**: recuerda tus cambios por comercio (solo si todas las filas de ese comercio del extracto quedan igual). Revolut empieza como *Inversión* y se puede cambiar a *Gasto* por línea.
- **No duplica**: guarda una huella de cada movimiento y avisa si ya lo importaste o ya hay uno igual ese día.
- **Neto**: en Resumen, "Compartido (mi parte)" se suma a tus gastos (se puede apagar en Ajustes).
- **Soporte actual**: extractos de **Trade Republic** (probado con un extracto real leído por OCR: 44 movimientos, todos cuadran con los saldos). Otros bancos (imagin...) necesitan un PDF de muestra para añadir su lector.
- Los PDF **no se suben a ningún sitio** y `*.pdf` está en `.gitignore` (los extractos llevan IBAN y nombres).

## Lectura de tickets (en los dos modos)
Haz una foto al ticket y la app **intenta leer importe, fecha, local y categoría** y rellena el formulario. Lo leído se marca (borde azul) y
siempre lo revisas antes de guardar; si no se puede leer, lo rellenas a mano.
- **Individual**: botón *Escanear ticket* (la foto solo se usa para leer, no se guarda).
- **Compartido**: la foto se guarda con el gasto, se lee sola al añadirla (se puede desactivar en Ajustes) y hay botón *Leer el ticket* para repetirlo.
- Se lee **en el móvil** (Tesseract.js + idioma español): la foto no se envía a ningún sitio. La primera vez descarga el lector (~7 MB, necesita conexión) y después queda en caché.
- Es una ayuda, no magia: con fotos movidas, arrugadas o con poca luz se equivoca. Prueba hecha con un ticket sintético limpio (importe, fecha, local y categoría correctos); las fotos reales rinden peor.

## Dos modos (se pregunta al abrir)
- **Individual**: tus gastos, privados, solo en tu movil (lo de abajo).
- **Compartido** (tipo Splitwise para dos): gastos con **lugar/local, quien pago, reparto (mitad, todo para el otro u otro %), fecha, nota y foto del ticket**;
  saldo total ("te debe X" / "le debes X"), totales por **semana, mes o todo**, y **pagos entre vosotros** para liquidar.
  Copia de seguridad: un boton en Ajustes guarda individual, compartido y fotos en un solo archivo, y otro la recupera.
  El historial de cada grupo se exporta a Excel.

### Como empezar el modo compartido
1. **Tu**: Compartido -> nombre del grupo y de los demas (2 a 20 personas) -> *Crear grupo* -> *Enviar invitación*. Varios grupos con *+ Grupo*.
2. **Tu pareja**: abre el enlace, crea su cuenta o entra, y queda unida (sin codigos ni verificar correo). En iPhone con la app instalada: copiar el enlace y *Pegar el enlace y unirme*.
Manual completo dentro de la app (menu o boton ⓘ) y en `docs/Manual_Completo.pdf`. Guías de una hoja: `docs/Manual_iPhone.pdf` y `docs/Manual_Android.pdf`. Con la misma cuenta se ven datos y grupos en cualquier movil o PC.
3. **Liquidar**: Saldo -> *Liquidar* (todo, la mitad u otra cantidad). Cada pago guarda quien, cuanto, cuando, quien lo registro y lo pendiente.
4. **Control**: *Excel del historial* (Resumen, Historial con lo borrado, Liquidaciones).

## Que hace (modo individual)
- **Boton +** con tres pestanas: **Gasto**, **Ingreso extra** (paga extra, regalos...) y **Aportacion** a un objetivo de ahorro (p. ej. "Viaje", tu eliges importe, fecha y objetivo).
- **Resumen**: cuanto te queda del mes, ritmo (dentro / por encima), gasto por dia disponible, barra por categoria con aviso de superado.
- **Ahorro**: ahorro del mes (ingresos incluidos los extra - gastos reales) y **promedio mensual** sobre meses completos (el mes en curso no cuenta; se puede fijar desde que mes contar).
- **Objetivos de ahorro**: total aportado y barra si defines una meta.
- **Grandes pagos** (seguro, ITV, vacaciones...): eliges repartirlos **en 12 meses, en 6 o solo en el mes del pago**, y si se repiten cada anio. La app te dice cuanto apartar al mes.
- **Historial** del mes con gastos, ingresos y aportaciones; editar, borrar y deshacer.
- **Importar tu Excel** (hoja `Gastos`): varios pagos al anio -> media mensual; un pago anual -> gran pago repartido segun tu columna "Prorratear"; "Solo en el anio" -> pago de ese mes.
- **Categorías editables**: en Ajustes renombras una categoría (se actualiza en todos sus gastos, grandes pagos y reglas) o la borras eligiendo a cuál se mueven sus gastos (con *Deshacer*). El presupuesto mensual de cada una se guarda al escribir.

## Cambio de móvil y copias
- **Copia de seguridad** (Ajustes, en cualquiera de los dos modos): *Guardar copia de todo* crea UN archivo con lo individual, los grupos compartidos, las fotos y los ajustes; *Recuperar una copia* lo carga en este u otro móvil. También admite las copias antiguas del modo individual.
- **CSV (Excel)**: tus movimientos (gastos, ingresos, aportaciones, inversiones) con columnas en español (`Fecha;Mes;Tipo;Categoría u objetivo;Concepto;Importe (€)`), separador `;` y coma decimal para que Excel en español lo abra bien. Los gastos, aportaciones e inversiones llevan el importe en negativo. La app también puede **importar ese mismo CSV** (no duplica lo ya existente), pero no lleva presupuestos ni grandes pagos: para eso usa la copia completa.
- La app avisa si llevas más de 30 días sin copia, con un botón para guardarla.

## Como se calcula
- Presupuesto del mes = media mensual por categoria + parte que toca apartar de cada gran pago.
- Ahorro del mes = sueldo + ingresos extra - gastos reales. Las aportaciones a objetivos no restan (es dinero ahorrado).
- "Libre tras plan e inversion" = ingresos - presupuesto - inversion mensual (campo opcional en Ajustes).

## Exportar a Excel por periodo
En Ajustes -> *Exportar a Excel por periodo*: **Hoy, Semana, Mes, Año o Todo** (eligiendo el mes o el año) y botón *Excel (.xlsx)* o *CSV*.
- Hoja **Movimientos**: Fecha (fecha real de Excel), Tipo, Categoría u objetivo, Concepto, Importe (€), Pagó, Local, Mi parte (€). Gastos, aportaciones e inversiones en negativo; ingresos en positivo. Los gastos compartidos llevan quién pagó, el local y **tu parte**; los pagos entre vosotros entran con su signo.
- Hoja **Resumen**: presupuesto frente a gasto real por categoría (mes, año o todo), "Compartido (mi parte)", ingresos, gastos, ahorro, invertido y aportado a objetivos. Un año o periodo en curso cuenta solo hasta el mes actual (indica "Meses contados").
- Con modo Compartido activo se puede incluir o no. Formato español (coma decimal, tildes y ñ correctas). Genera el archivo en el móvil (SheetJS 0.18.5 desde cdnjs, queda en caché) y lo entrega con el menú Compartir.
- Para guardar **todo** (presupuestos, grandes pagos, reglas, modo compartido y fotos) usa la *Copia completa*; el Excel/CSV es para consultar y analizar.

## Privacidad
- Ningun dato sale del dispositivo. Este repo NO contiene datos personales ni tu Excel (`*.xlsx` esta en `.gitignore`).
- La importacion de Excel carga SheetJS 0.18.5 desde cdnjs solo cuando pulsas importar. Esa version tiene una vulnerabilidad
  conocida con archivos Excel maliciosos: importa **solo archivos tuyos**.

## Uso en el movil (iPhone)
1. En **Safari** abre la URL publicada -> **Compartir** -> **Anadir a pantalla de inicio**.
2. Abre la app desde el icono y configura todo DENTRO de ella (los datos de Safari y los de la app instalada son independientes).

## Desarrollo
```
npm test                     # logica pura (core.js) con node --test
python -m http.server 8099   # y abre http://127.0.0.1:8099
```
Estructura: `core.js`, `shared.js`, `ticket.js` y `statement.js` (lógica, probadas) · `app.js` (individual) · `shared-ui.js` (compartido) · `ui.js` · `ocr.js` (lector de tickets) · `pdfread.js` (PDF/OCR) · `import-ui.js` (extractos) · `exportxl.js` (Excel por periodo e historial) · `invite.js` (enlaces de invitación) · `backup.js` (copia completa) · `photos.js` (IndexedDB) · `sw.js` (offline, red primero) · `styles.css` · `index.html`.
Para continuar desde otro PC ver `CONTINUAR.md`.
Los datos antiguos (v1) se migran solos al abrir la nueva version.

## Limitaciones
- **Sincronizacion**: Firebase en tiempo real. Si los dos editan el MISMO gasto sin conexion, gana la edicion mas reciente segun el reloj de cada movil.
- La lectura de tickets y de PDF necesita conexión la primera vez (lector ~7 MB + visor de PDF) y es aproximada.
- Extractos: solo Trade Republic por ahora; un PDF con texto real de Trade Republic no se ha probado (solo uno en imagen).
- En iPhone un enlace abre Safari (la app instalada no los captura): copiar invitacion y pegarla en la app. Las fotos no se sincronizan.
- Las categorias del modo compartido son fijas (Súper, Comida fuera, Casa, Compras, Regalos, Viajes, Salud, Ocio, Otros).
- Los datos estan atados a UN dispositivo/navegador: si borras los datos del sitio, se pierden. Haz una copia completa de vez en cuando.
- No sincroniza entre movil y PC.
- Los grandes pagos no son una "hucha" real con saldo: solo reparten el presupuesto mensual.
- Las aportaciones a objetivos no se restan cuando gastas ese dinero (p. ej. el viaje): son un contador de lo apartado.
