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

  { id: 'cuenta', icon: '👤', title: 'Tu cuenta', shot: 'm1-cuenta', html:
    `${h('Crear la cuenta')}<p>Nombre, correo y contraseña (mínimo 6 caracteres). Se pide una sola vez y <b>no hay que verificar el correo</b>.</p>
    ${h('Entrar en otro móvil o PC')}<p>Pulsa <b>Ya tengo cuenta · Entrar</b>. Con el mismo correo aparecen tus datos y tus grupos. Las fotos de tickets no pasan de un dispositivo a otro.</p>
    ${h('He olvidado la contraseña')}<p>En la pantalla de entrar, escribe tu correo y pulsa <b>He olvidado la contraseña</b>. Llega un correo para cambiarla; mira también en spam.</p>
    ${h('Usar sin cuenta')}<p><b>Continuar sin cuenta</b> guarda todo solo en ese móvil: si lo pierdes o borras los datos del navegador, se pierde. Puedes crear la cuenta más tarde.</p>
    ${h('Cambiar o cerrar sesión')}<p>En el menú ☰ o en <b>Ajustes › Cuenta</b>: «Entrar con otra cuenta» y «Cerrar sesión».</p>` },

  { id: 'moverse', icon: '🧭', title: 'Cómo moverte', html:
    `${ul('<b>Arriba</b> eliges el modo: <b>Individual</b> (azul) es solo tuyo; <b>Compartido</b> (verde) es con otras personas.',
      '<b>Abajo</b> tienes tres pestañas. En Individual: Resumen, Historial y Ajustes. En Compartido: Saldo, Movimientos y Ajustes.',
      'El botón redondo <b>+</b> añade.',
      '<b>☰</b> abre el menú: modo, ajustes, subir datos, actualizar, tema claro u oscuro y sesión. También deslizando desde el borde izquierdo.',
      '<b>ⓘ</b> explica la pantalla en la que estás y abre este manual.',
      'Desliza a izquierda o derecha sobre el contenido para cambiar de modo.',
      'Las ventanas que suben desde abajo se cierran <b>deslizando hacia abajo</b> o con «Cancelar». En el ordenador, arrastra la barra gris.')}
    ${h('El punto de estado')}${ul('<b>Verde</b>: en línea y guardado en la nube.', '<b>Ámbar</b>: sincronizando, o en pausa hasta mañana por el límite diario gratuito.', '<b>Rojo</b>: sin conexión o error; se envía al volver.', '<b>Gris</b>: los datos están solo en este móvil.')}
    <p>La app funciona sin conexión: apunta igualmente y se sincroniza después.</p>` },

  { id: 'anadir', icon: '➕', title: 'Individual: apuntar', shot: 'z-anadir', html:
    `<p>Pulsa <b>+</b> y elige arriba qué quieres añadir.</p>
    ${h('Gasto')}<p>Importe, categoría, concepto (opcional) y fecha. <b>Guardar</b>.</p>
    ${h('Ingreso extra')}<p>Una paga extra, un regalo, una devolución. Suma a lo que tienes ese mes.</p>
    ${h('Aportación')}<p>Dinero que apartas para un objetivo de ahorro, por ejemplo «Viaje».</p>
    ${h('Gran gasto')}<p>Un pago grande (seguro, vacaciones, un electrodoméstico) repartido en meses.</p>${ul('Escribe qué es, el importe total, la categoría y el mes y año del pago.', 'Elige en cuántos meses: 1, 2, 3, 6, 12 u otro número hasta 60.', '<b>Repartir después</b>: ya lo pagaste y cuenta en cuotas desde ese mes.', '<b>Ahorrar antes</b>: lo vas apartando los meses anteriores al pago.', 'Marca «Se repite cada año» si toca.')}
    ${h('Escanear un ticket')}<p>Con <b>Escanear ticket</b> o <b>Galería</b> la app intenta leer importe, fecha y comercio. La foto se lee en tu móvil. Puede equivocarse: <b>revisa antes de guardar</b>. La primera vez necesita conexión para descargar el lector.</p>
    ${h('Corregir o borrar')}<p>Toca un movimiento para editarlo. En el historial, deslízalo a la izquierda: un poco muestra «Borrar»; del todo lo borra. Aparece <b>Deshacer</b>.</p>` },

  { id: 'resumen', icon: '📊', title: 'Individual: resumen e historial', shot: 'z-ind-nuevo', html:
    `${h('Resumen')}${ul('La cifra grande es lo que te queda del presupuesto del mes. Si no has puesto presupuesto, muestra lo gastado.', 'El círculo reparte el gasto por categorías, cada una con su color.', 'Debajo: gastado, presupuesto, cuánto puedes gastar por día y lo libre tras el plan y la inversión.', 'Toca una categoría para ver sus gastos. Si la barra se pone roja, te has pasado.', 'Las flechas de arriba cambian de mes.')}
    ${h('Ahorro y objetivos')}<p>Ahorro es ingresos menos gastos; invertir no cuenta como gastar. La media usa solo meses completos. Los objetivos muestran lo aportado y, si pones una meta, el avance.</p>
    ${h('Historial')}<p>Los movimientos del mes agrupados por día, con el total de cada día.</p>` },

  { id: 'ajustes', icon: '⚙️', title: 'Individual: ajustes', html:
    `${ul('<b>Plan mensual</b>: sueldo e inversión mensual.', '<b>Categorías y presupuesto</b>: escribe encima para renombrar; con la papelera borras y eliges a qué categoría pasan sus gastos. No se pierde ningún gasto.', '<b>Objetivos de ahorro</b>: crea el objetivo y su meta.', '<b>Ahorro medio</b>: desde qué mes contar.', '<b>Importar extracto del banco (PDF)</b>: por ahora, Trade Republic. Revisas cada línea antes de importar; recuerda tus cambios y no duplica.', '<b>Importar desde Excel</b>: lee la hoja «Gastos» para montar tu presupuesto.', '<b>Exportar a Excel por periodo</b>: hoy, semana, mes, año o todo, en Excel o CSV.', '<b>Incluir mi parte de los gastos compartidos</b>: si lo marcas, solo cuenta lo que te toca a ti.', '<b>Más opciones</b>: copias automáticas e importar un CSV.', '<b>Borrar todos los datos</b>: pide escribir BORRAR. Con cuenta, también los borra de la nube.')}` },

  { id: 'grupo', icon: '👥', title: 'Compartido: crear grupo e invitar', shot: 'm3-invitar', html:
    `${h('Crear un grupo')}${ol('Pasa a <b>Compartido</b>.', 'Pon un nombre al grupo (Casa, Viaje a Roma…), tu nombre y los de los demás separados por comas.', 'Pulsa <b>Crear grupo</b>. Caben de 2 a 20 personas.')}
    ${h('Invitar')}<p>Pulsa <b>Invitar</b> (o <b>Ajustes › Enviar invitación</b>) y mándalo por WhatsApp. El mismo enlace sirve para todo el grupo. <b>Quien tenga el enlace puede entrar</b>: envíalo solo a quien quieras dentro.</p>
    ${h('Varios grupos')}<p>Toca el nombre de un grupo para cambiar, o <b>+ Grupo</b> para crear o unirte a otro.</p>
    ${h('Añadir personas o cambiar nombres')}<p>En <b>Ajustes</b> del grupo. No se puede quitar a una persona: si hace falta, crea un grupo nuevo.</p>` },

  { id: 'unirse', icon: '🔗', title: 'Compartido: unirse con una invitación', shot: 'm7-iphone', html:
    `${h('En iPhone con la app instalada')}${ol('Toca el enlace en WhatsApp. Se abre Safari.', 'Pulsa <b>Copiar invitación para mi app</b>.', 'Abre «Gastos» desde tu pantalla de inicio.', '<b>Compartido</b> (y <b>+ Grupo</b> si ya tienes alguno) › <b>Pegar el enlace y unirme</b>.')}
    ${h('En Android o en el navegador')}<p>Toca el enlace, crea tu cuenta o entra, y quedas dentro. Si no entra solo, copia el enlace y usa <b>Pegar el enlace y unirme</b>.</p>
    ${h('¿Quién eres?')}<p>En grupos de tres o más, elige tu nombre en la lista («Soy…») o <b>Soy otra persona</b>.</p>` },

  { id: 'gastos', icon: '🧾', title: 'Compartido: apuntar y ver el saldo', shot: 'm6-grupo', html:
    `${h('Añadir un gasto')}<p>Importe, lugar, categoría, <b>quién pagó</b>, reparto, fecha, nota y foto del ticket (opcional).</p>
    ${ul('Con dos personas: <b>mitad y mitad</b>, <b>todo para la otra persona</b> u <b>otro %</b>.', 'Con tres o más: <b>a partes iguales</b> (eligiendo entre quiénes) o <b>importe por persona</b>.')}
    ${h('La pantalla Saldo')}${ul('Arriba, el nombre del grupo y sus personas.', 'La cifra grande: lo que te deben (verde) o lo que debes (naranja).', '<b>Quién paga a quién</b> (tres o más): los pagos justos para quedar en paz.', '<b>Gastos del grupo</b>: semana, mes o todo; total, tu parte, quién pagó y en qué se ha gastado.', '<b>Últimos gastos</b> y, al final, <b>Pagos liquidados y Excel</b>.')}
    ${h('Movimientos')}<p>Todos los gastos y pagos. Toca para editar; desliza a la izquierda para borrar. Los cambios llegan solos a los demás; un punto naranja en «Compartido» avisa de novedades.</p>` },

  { id: 'liquidar', icon: '💶', title: 'Compartido: liquidar deudas', shot: 'm4-liquidar', html:
    `${ol('Pulsa <b>Liquidar</b> (o toca una línea de «Quién paga a quién»).', 'Elige <b>Todo</b>, <b>Mitad</b> u <b>Otra cantidad</b>. Verás lo que quedará pendiente.', 'Elige la forma: Bizum, efectivo, transferencia u otro. Añade fecha y nota.', '<b>Registrar pago</b>.')}
    <p>La app <b>no mueve dinero</b>: solo apunta el pago que hacéis por vuestra cuenta. Queda guardado quién pagó, cuánto, cuándo, quién lo registró y lo que faltaba. Toca un pago para corregirlo o borrarlo.</p>
    ${h('Excel del historial')}<p>Descarga un Excel con tres hojas: Resumen, Historial (también lo borrado) y Liquidaciones.</p>
    ${h('Salir de un grupo')}<p><b>Ajustes › Salir del grupo</b>. Desaparece de tus dispositivos; los demás lo conservan.</p>` },

  { id: 'copias', icon: '💾', title: 'Copias de seguridad y datos', html:
    `${h('Guardar copia de todo')}<p>En <b>Ajustes</b> (en cualquiera de los dos modos) › <b>Guardar copia de todo</b>. Un solo archivo con lo individual, los grupos, las fotos y los ajustes. Guárdalo en Archivos o Drive.</p>
    ${h('Recuperar una copia')}<p><b>Ajustes › Recuperar una copia</b> y elige el archivo. Sustituye los datos actuales.</p>
    ${h('Copias automáticas')}<p>La app guarda sola una copia diaria de tus datos individuales (las 10 últimas). En <b>Ajustes › Más opciones</b> puedes restaurar una.</p>
    ${h('La nube')}<p>Con cuenta, los datos se suben al cambiar algo y cada 3 minutos. Lo individual solo lo ves tú; cada grupo lo ven sus miembros. Las fotos no se suben.</p>
    <p>Si cierras sesión o cambias de móvil, comprueba antes que el punto está verde, o guarda una copia.</p>` },

  { id: 'dudas', icon: '❓', title: 'Problemas y dudas', html:
    `${h('No veo los cambios nuevos de la app')}<p><b>Ajustes › Actualizar app</b>. Tus datos no se borran.</p>
    ${h('La invitación no funciona')}<p>Comprueba que todos tienen la última versión y pide que te envíen un enlace nuevo. En iPhone, copia el enlace y pégalo dentro de la app.</p>
    ${h('No veo mis datos en otro móvil')}<p>Comprueba que has entrado con el mismo correo. En el móvil anterior, menú ☰ › <b>Subir mis datos ahora</b>.</p>
    ${h('El punto está en rojo')}<p>Revisa la conexión. Lo apuntado se guarda en el móvil y se envía al volver.</p>
    ${h('El ticket se lee mal')}<p>Haz la foto de frente, con luz y sin sombras, o escribe el importe a mano.</p>
    ${h('Tema claro u oscuro')}<p>Menú ☰ › Tema: Auto, Claro u Oscuro.</p>` },
];

export const GUIDES = [
  ['docs/Manual_Completo.pdf', 'Manual completo'],
  ['docs/Manual_iPhone.pdf', 'Guía de una hoja · iPhone'],
  ['docs/Manual_Android.pdf', 'Guía de una hoja · Android'],
];
