// Manual de usuario completo. El mismo contenido se muestra dentro de la app y genera docs/Manual_Completo.pdf.
// Sin dependencias ni DOM al importar.
const ul = (...items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const ol = (...items) => `<ol>${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;
const h = (t) => `<h4>${t}</h4>`;

/** shot: captura que acompaña a la sección en el PDF. */
export const MANUAL = [
  { id: 'empezar', icon: '🚀', title: 'Empezar: instalar la app', html:
    `<p>«Gastos» es una web que se instala como una app. Es gratis. Dirección: <b>priyank231.github.io/gastos-app</b></p>
    ${h('En iPhone (con Safari)')}${ol('Abre la dirección en <b>Safari</b>.', 'Pulsa el botón <b>Compartir</b> (cuadrado con flecha hacia arriba).', 'Elige <b>Añadir a pantalla de inicio</b>.', 'Abre «Gastos» desde el icono nuevo.')}
    ${h('En Android (con Chrome)')}${ol('Abre la dirección en <b>Chrome</b>.', 'Pulsa el menú de los tres puntos.', 'Elige <b>Instalar aplicación</b> o <b>Añadir a pantalla de inicio</b>.', 'Abre «Gastos» desde el icono nuevo.')}
    ${h('En un ordenador')}<p>Abre la misma dirección en el navegador y entra con tu cuenta.</p>` },

  { id: 'cuenta', icon: '👤', title: 'Tu cuenta', shot: 'cuenta', html:
    `${h('Crear la cuenta')}<p>Nombre, correo y contraseña (mínimo 6 caracteres). Se pide una sola vez y <b>no hay que verificar el correo</b>.</p>
    ${h('Entrar en otro móvil o PC')}<p>Pulsa <b>Ya tengo cuenta · Entrar</b>. Con el mismo correo aparecen tus datos y tus grupos. Las fotos de tickets no pasan de un dispositivo a otro.</p>
    ${h('He olvidado la contraseña')}<p>En la pantalla de entrar, escribe tu correo y pulsa <b>He olvidado la contraseña</b>. Llega un correo para cambiarla; mira también en spam.</p>
    ${h('Usar sin cuenta')}<p><b>Continuar sin cuenta</b> guarda todo solo en ese móvil: si lo pierdes o borras los datos del navegador, se pierde. Puedes crear la cuenta más tarde.</p>
    ${h('Cambiar o cerrar sesión')}<p>En el menú ☰ o en <b>Perfil › Cuenta</b>: «Entrar con otra cuenta» y «Cerrar sesión».</p>` },

  { id: 'moverse', icon: '🧭', title: 'Cómo moverte', html:
    `${ul('<b>Arriba</b> eliges el modo: <b>Individual</b> (azul) es solo tuyo; <b>Compartido</b> (verde) es con otras personas.',
      '<b>Abajo</b> está la barra: <b>Gastos</b> (con Resumen e Historial; en Compartido, Saldo y Movimientos), <b>Calculadoras</b>, el botón <b>+</b>, <b>Listas</b> y <b>Perfil</b> (tu cuenta y todos los ajustes).',
      'El botón <b>+</b> añade un gasto. En la pestaña Listas, crea una lista nueva.',
      '<b>☰</b> abre el menú: modo, ajustes, subir datos, actualizar, calculadoras, tema claro u oscuro y sesión. También deslizando desde el borde izquierdo.',
      '<b>ⓘ</b> explica la pantalla en la que estás y abre este manual.',
      'Desliza a izquierda o derecha sobre el contenido para cambiar de modo.',
      'Las ventanas que suben desde abajo se cierran <b>deslizando hacia abajo</b> o con «Cancelar». En el ordenador, arrastra la barra gris.')}
    ${h('El punto de estado')}${ul('<b>Verde</b>: en línea y guardado en la nube.', '<b>Ámbar</b>: sincronizando, o en pausa hasta mañana por el límite diario gratuito.', '<b>Rojo</b>: sin conexión o error; se envía al volver.', '<b>Gris</b>: los datos están solo en este móvil.')}
    <p>La app funciona sin conexión: apunta igualmente y se sincroniza después. Tema claro, oscuro o automático en el menú ☰.</p>` },

  { id: 'anadir', icon: '➕', title: 'Individual: apuntar', shot: 'anadir', html:
    `<p>Pulsa <b>+</b> y elige arriba qué quieres añadir.</p>
    ${h('Gasto')}<p>Importe, categoría, concepto (opcional) y fecha. <b>Guardar</b>.</p>
    ${h('Ingreso extra')}<p>Una paga extra, un regalo, una devolución. Suma a lo que tienes ese mes.</p>
    ${h('Aportación')}<p>Dinero que apartas para un objetivo de ahorro, por ejemplo «Viaje».</p>
    ${h('Gran gasto')}<p>Un pago grande (seguro, vacaciones, un electrodoméstico) repartido en meses.</p>${ul('Escribe qué es, el importe total, la categoría y el mes y año del pago.', 'Elige en cuántos meses: 1, 2, 3, 6, 12 u otro número hasta 60.', '<b>Repartir después</b>: ya lo pagaste y cuenta en cuotas desde ese mes.', '<b>Ahorrar antes</b>: lo vas apartando los meses anteriores al pago.', 'Marca «Se repite cada año» si toca.')}
    ${h('Escanear un ticket')}<p>Con <b>Escanear ticket</b> o <b>Galería</b> la app intenta leer importe, fecha y comercio. La foto se lee en tu móvil. Puede equivocarse: <b>revisa antes de guardar</b>. La primera vez necesita conexión para descargar el lector.</p>
    ${h('Corregir o borrar')}<p>Toca un movimiento para editarlo. En el historial, deslízalo a la izquierda: un poco muestra «Borrar»; del todo lo borra. Aparece <b>Deshacer</b>.</p>` },

  { id: 'resumen', icon: '📊', title: 'Individual: resumen e historial', shot: 'inicio', html:
    `${h('La tarjeta del mes')}${ul('La cifra grande es lo <b>gastado este mes</b> y, debajo, tu presupuesto.', 'El <b>anillo</b> marca el % gastado: azul si vas bien, <b>naranja</b> si vas por encima de lo previsto para el día de hoy y <b>rojo</b> si te has pasado. Debajo lo dice con palabras.', '<b>Te quedan</b>: lo que falta del presupuesto. <b>Al día</b>: lo que puedes gastar cada día que queda. <b>Días</b>: los que faltan. <b>Libre</b>: ingresos menos plan e inversión (sin sueldo puesto, muestra lo gastado el mes anterior).', 'El botón <b>i</b> explica cada dato.')}
    ${h('Categorías')}${ul('Ves las <b>3 con más gasto</b>, cada una con su color y su barra frente a su presupuesto («93 % de 700 €»). Si una se pasa, sale en rojo con ▲.', '<b>Ver todas</b> muestra todas las categorías; toca una para ver sus gastos del mes.', 'Cada categoría tiene siempre el mismo color (según su orden en Perfil), elegido para distinguirse bien también con daltonismo.')}
    ${h('Más abajo')}${ul('<b>Mis listas</b>: marca productos o añade sin salir del inicio.', '<b>Últimos movimientos</b> y «Ver historial».', 'Tres botones: <b>Ahorro</b>, <b>Objetivos</b> y <b>Grandes gastos</b>. Toca uno para abrir su tarjeta completa y otra vez para cerrarla.')}
    ${h('Ahorro y objetivos')}<p>Ahorro es ingresos menos gastos; invertir no cuenta como gastar. La media usa solo meses completos. Los objetivos muestran lo aportado y, si pones una meta, el avance.</p>
    ${h('Historial')}<p>Arriba, cambia de <b>Resumen</b> a <b>Historial</b>: los movimientos del mes agrupados por día, con el total de cada día.</p>` },

  { id: 'ajustes', icon: '⚙️', title: 'Perfil: cuenta y ajustes', html:
    `<p>La pestaña <b>Perfil</b> (abajo a la derecha) reúne tu cuenta, la copia de seguridad y los ajustes:</p>${ul('<b>Plan mensual</b>: sueldo e inversión mensual.', '<b>Categorías y presupuesto</b>: escribe encima para renombrar; con la papelera borras y eliges a qué categoría pasan sus gastos. No se pierde ningún gasto.', '<b>Objetivos de ahorro</b>: crea el objetivo y su meta.', '<b>Ahorro medio</b>: desde qué mes contar.', '<b>Importar extracto del banco (PDF)</b>: por ahora, Trade Republic. Revisas cada línea antes de importar; recuerda tus cambios y no duplica.', '<b>Importar desde Excel</b>: lee la hoja «Gastos» para montar tu presupuesto.', '<b>Exportar a Excel por periodo</b>: hoy, semana, mes, año o todo, en Excel o CSV.', '<b>Incluir mi parte de los gastos compartidos</b>: si lo marcas, solo cuenta lo que te toca a ti.', '<b>Más opciones</b>: copias automáticas e importar un CSV.', '<b>Borrar todos los datos</b>: pide escribir BORRAR. Con cuenta, también los borra de la nube.')}` },

  { id: 'listas', icon: '✅', title: 'Listas: compra, viajes y casa', shot: 'listas', html:
    `<p>Listas para <b>preparar cosas</b>: la compra del sábado, la maleta del viaje, cosas de casa… Son solo listas: los gastos los apuntas aparte con el botón +, como siempre.</p>
    ${h('Crear una lista')}${ol('Pestaña <b>Listas</b> › una plantilla (🛒 Compra, ✈️ Viaje, 🏠 Casa), <b>＋ Otra</b> o el botón <b>+</b>.', 'Ponle nombre.', '<b>¿Para cuándo?</b> Sin fecha, Hoy, Mañana, el sábado o «Elegir…». En un viaje pones <b>ida y vuelta</b>.', '<b>¿Quién la ve?</b> Solo yo o uno de tus grupos.', '<b>Crear lista</b>.')}
    ${h('Calendario')}${ul('Arriba ves la <b>semana</b>: cada punto es una lista ese día (verde, tuyas; azul, compartidas). Con ‹ › cambias de semana.', 'Toca <b>«Diciembre ▾»</b> para ver el mes entero.', 'Toca un día para ver solo sus listas y crear una para ese día.', 'Las listas se ordenan en <b>Próximas</b>, <b>Sin fecha</b> y <b>Pasadas</b>, con «Hoy», «Faltan 4 días» o «En curso».')}
    ${h('Dentro de una lista')}${ul('Escribe abajo y pulsa <b>Añadir</b>. «2 leche» o «pan x3» ponen la cantidad. Si ya estaba, suma.', 'Los productos se ordenan solos por <b>secciones con color</b>: fruta, lácteos, limpieza… y para viajes documentos, ropa, calzado, aseo, electrónica y medicinas. Los botones de colores de arriba te llevan a cada sección.', 'Marca la casilla al cogerlo: pasa a <b>Cogido</b>. «Vaciar» los quita.', 'Con − y + cambias la cantidad; − en 1 lo borra (con Deshacer).', 'Menú <b>⋯</b>: poner o cambiar fecha, cambiar nombre, vaciar lo cogido o borrar la lista.')}
    ${h('Pegar una nota')}<p><b>📋 Pegar lista</b> (dentro de una lista) o <b>📋 Desde una nota</b> (al crear): pega tu nota y salen todos los productos de golpe. Un producto por línea o «leche, pan, huevos». Quita guiones, viñetas y casillas; lo marcado con [x] o ✓ entra como cogido; «Compra:» en la primera línea da nombre a la lista.</p>
    ${h('Compartir')}<p>Una lista de un grupo la ven y editan todos sus miembros al momento. Una lista tuya se puede compartir después con <b>👥 Compartir</b>: pasa al grupo con todos sus productos.</p>
    ${h('En el inicio')}<p>La tarjeta <b>Mis listas</b> muestra lo pendiente de una lista para marcar o añadir sin salir de Gastos.</p>` },

  { id: 'calculadoras', icon: '🧮', title: 'Calculadoras', shot: 'calc', html:
    `${h('Calculadora')}<p>Pestaña <b>Calculadoras</b> (o menú ☰): sumas, restas, multiplicaciones, divisiones y porcentajes. <b>Copiar resultado</b> lo deja listo para pegarlo en un gasto.</p>
    ${h('Interés compuesto')}<p>Cuánto crece tu dinero: <b>pago inicial</b>, <b>aportación mensual</b>, interés anual y años. Muestra un gráfico y una tabla año a año, y puedes añadir inflación, una subida anual de la aportación y un objetivo. Es una estimación: el rendimiento real puede ser distinto.</p>` },

  { id: 'grupo', icon: '👥', title: 'Compartido: crear grupo e invitar', html:
    `${h('Crear un grupo')}${ol('Pasa a <b>Compartido</b>.', 'Pon un nombre al grupo (Casa, Viaje a Roma…), tu nombre y los de los demás separados por comas.', 'Pulsa <b>Crear grupo</b>. Caben de 2 a 20 personas.')}
    ${h('Invitar')}<p>Pulsa <b>Invitar</b> (o <b>Perfil › Enviar invitación</b>) y mándalo por WhatsApp. El mismo enlace sirve para todo el grupo. <b>Quien tenga el enlace puede entrar</b>: envíalo solo a quien quieras dentro.</p>
    ${h('Varios grupos')}<p>Toca el nombre de un grupo para cambiar, o <b>+ Grupo</b> para crear o unirte a otro.</p>
    ${h('Añadir personas o cambiar nombres')}<p>En <b>Perfil</b> del grupo. No se puede quitar a una persona: si hace falta, crea un grupo nuevo.</p>` },

  { id: 'unirse', icon: '🔗', title: 'Compartido: unirse con una invitación', html:
    `${h('En iPhone con la app instalada')}${ol('Toca el enlace en WhatsApp. Se abre Safari.', 'Pulsa <b>Copiar invitación para mi app</b>.', 'Abre «Gastos» desde tu pantalla de inicio.', '<b>Compartido</b> (y <b>+ Grupo</b> si ya tienes alguno) › <b>Pegar el enlace y unirme</b>.')}
    ${h('En Android o en el navegador')}<p>Toca el enlace, crea tu cuenta o entra, y quedas dentro. Si no entra solo, copia el enlace y usa <b>Pegar el enlace y unirme</b>.</p>
    ${h('¿Quién eres?')}<p>En grupos de tres o más, elige tu nombre en la lista («Soy…») o <b>Soy otra persona</b>.</p>` },

  { id: 'gastos', icon: '🧾', title: 'Compartido: apuntar y ver el saldo', shot: 'grupo', html:
    `${h('Añadir un gasto')}<p>Importe, lugar, categoría, <b>quién pagó</b>, reparto, fecha, nota y foto del ticket (opcional).</p>
    ${ul('Con dos personas: <b>mitad y mitad</b>, <b>todo para la otra persona</b> u <b>otro %</b>.', 'Con tres o más: <b>a partes iguales</b> (eligiendo entre quiénes) o <b>importe por persona</b>.')}
    ${h('La pantalla Saldo')}${ul('Arriba, el nombre del grupo y sus personas.', 'La cifra grande: lo que te deben (verde) o lo que debes (naranja).', '<b>Quién paga a quién</b> (tres o más): los pagos justos para quedar en paz.', '<b>Gastos del grupo</b>: semana, mes o todo; total, tu parte, quién pagó y en qué se ha gastado.', '<b>Últimos gastos</b> y, al final, <b>Pagos liquidados y Excel</b>.')}
    ${h('Movimientos')}<p>Todos los gastos y pagos. Toca para editar; desliza a la izquierda para borrar. Los cambios llegan solos a los demás; un punto naranja en «Compartido» avisa de novedades.</p>` },

  { id: 'liquidar', icon: '💶', title: 'Compartido: liquidar deudas', shot: 'liquidar', html:
    `${ol('Pulsa <b>Liquidar</b> (o toca una línea de «Quién paga a quién»).', 'Elige <b>Todo</b>, <b>Mitad</b> u <b>Otra cantidad</b>. Verás lo que quedará pendiente.', 'Elige la forma: Bizum, efectivo, transferencia u otro. Añade fecha y nota.', '<b>Registrar pago</b>.')}
    <p>La app <b>no mueve dinero</b>: solo apunta el pago que hacéis por vuestra cuenta. Queda guardado quién pagó, cuánto, cuándo, quién lo registró y lo que faltaba. Toca un pago para corregirlo o borrarlo.</p>
    ${h('Excel del historial')}<p>Descarga un Excel con tres hojas: Resumen, Historial (también lo borrado) y Liquidaciones.</p>
    ${h('Salir de un grupo')}<p><b>Perfil › Salir del grupo</b>. Desaparece de tus dispositivos; los demás lo conservan.</p>` },

  { id: 'copias', icon: '💾', title: 'Copias de seguridad y datos', html:
    `${h('Guardar copia de todo')}<p>En <b>Perfil</b> (en cualquiera de los dos modos) › <b>Guardar copia de todo</b>. Un solo archivo con lo individual, los grupos, las listas, las fotos y los ajustes. Guárdalo en Archivos o Drive.</p>
    ${h('Recuperar una copia')}<p><b>Perfil › Recuperar una copia</b> y elige el archivo. Sustituye los datos actuales.</p>
    ${h('Copias automáticas')}<p>La app guarda sola una copia diaria de tus datos individuales (las 10 últimas). En <b>Perfil › Más opciones</b> puedes restaurar una.</p>
    ${h('La nube')}<p>Con cuenta, los datos se suben al cambiar algo y cada 3 minutos. Lo individual y tus listas solo los ves tú; cada grupo y sus listas los ven sus miembros. Las fotos no se suben.</p>
    <p>Si cierras sesión o cambias de móvil, comprueba antes que el punto está verde, o guarda una copia.</p>` },

  { id: 'dudas', icon: '❓', title: 'Problemas y dudas', html:
    `${h('No veo los cambios nuevos de la app')}<p><b>Perfil › Actualizar app</b> (o menú ☰). Tus datos no se borran. En Perfil verás el número de versión.</p>
    ${h('La invitación no funciona')}<p>Comprueba que todos tienen la última versión y pide que te envíen un enlace nuevo. En iPhone, copia el enlace y pégalo dentro de la app.</p>
    ${h('No veo mis datos en otro móvil')}<p>Comprueba que has entrado con el mismo correo. En el móvil anterior, menú ☰ › <b>Subir mis datos ahora</b>.</p>
    ${h('El punto está en rojo')}<p>Revisa la conexión. Lo apuntado se guarda en el móvil y se envía al volver.</p>
    ${h('El ticket se lee mal')}<p>Haz la foto de frente, con luz y sin sombras, o escribe el importe a mano.</p>
    ${h('Una lista compartida no aparece en el otro móvil')}<p>Comprobad que los dos estáis en el mismo grupo y con la última versión, y que el punto está verde.</p>
    ${h('Tema claro u oscuro')}<p>Menú ☰ › Tema: Auto, Claro u Oscuro.</p>` },
];

export const GUIDES = [
  ['docs/Manual_Completo.pdf', 'Manual completo'],
  ['docs/Manual_iPhone.pdf', 'Guía de una hoja · iPhone'],
  ['docs/Manual_Android.pdf', 'Guía de una hoja · Android'],
];
