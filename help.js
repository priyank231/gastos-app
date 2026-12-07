// Ayuda contextual: explica la pantalla en la que estás, el significado del LED y los gestos. Sin dependencias.
import { esc } from './ui.js';

const SCREENS = {
  'ind:mes': ['Resumen del mes', [
    'La tarjeta de arriba dice cuánto llevas gastado este mes y de cuánto presupuesto. El anillo marca el % gastado: azul si vas bien, naranja si vas por encima de lo previsto para hoy y rojo si te has pasado.',
    'Te quedan: lo que falta del presupuesto. Al día: lo que puedes gastar cada día que queda. Libre: ingresos menos plan e inversión.',
    'Categorías: las 3 con más gasto y su barra frente a su presupuesto. «Ver todas» muestra todas; toca una para ver sus gastos.',
    'Debajo: tus listas, los últimos movimientos y 3 botones (Ahorro, Objetivos y Grandes gastos) que abren su tarjeta.',
    'Cambia de mes con las flechas. El botón + añade un gasto, un ingreso extra, una aportación o un gran gasto.',
  ]],
  'ind:hist': ['Historial', [
    'Todos tus movimientos del mes, agrupados por día con el total gastado.',
    'Toca un movimiento para editarlo. Deslízalo a la izquierda para borrarlo (puedes deshacerlo).',
    'Con «Importar extracto» cargas el PDF de tu banco y la app clasifica cada línea.',
  ]],
  listas: ['Listas', [
    'Listas para preparar cosas: la compra, la maleta de un viaje, la casa… Son solo listas: los gastos los apuntas aparte con +.',
    'Arriba, la semana: los puntos marcan días con listas (verde, tuyas; azul, compartidas). Toca un día para ver sus listas o «Diciembre ▾» para el mes entero.',
    'Al crear una lista eliges fecha (o ida y vuelta) y quién la ve. Cada lista dice «Hoy», «Faltan N días» o «En curso».',
    'Dentro de una lista, los productos se ordenan solos por secciones con color. Escribe «2 leche» o «pan x3» para poner cantidades.',
    '«📋 Pegar lista» crea todos los productos de una nota de golpe. «👥 Compartir» pasa una lista tuya a un grupo.',
  ]],
  calc: ['Calculadoras', [
    'Calculadora: sumas, restas, porcentajes… Copia el resultado para tus gastos.',
    'Interés compuesto: cuánto crece tu dinero con un pago inicial y una aportación mensual, año a año, con gráfico, inflación y objetivo.',
  ]],
  'ind:ajustes': ['Perfil y ajustes', [
    'Tu plan: sueldo, inversión mensual y presupuesto de cada categoría. Se guarda al escribir.',
    'Aquí también están tu cuenta, la copia de seguridad (un botón lo guarda todo), exportar a Excel y los ajustes del lector de tickets.',
    'Tus datos se sincronizan solos con la nube al cambiar algo y cada 3 minutos, y la app guarda copias automáticas en tu móvil que puedes restaurar.',
  ]],
  'shared:mes': ['Saldo del grupo', [
    'Arriba, en verde, está el nombre del grupo y sus personas. Toca otro nombre para cambiar de grupo o «+ Grupo» para crear uno.',
    'La cifra grande es tu saldo: lo que te deben o lo que debes. Con tres o más personas verás «Quién paga a quién».',
    '«Liquidar» registra un pago, de todo o de una parte.',
    'Más abajo: gastos de la semana, el mes o todo, en qué se ha gastado y los últimos gastos. Al final, «Pagos liquidados y Excel».',
  ]],
  'shared:hist': ['Movimientos del grupo', [
    'Todos los gastos y pagos. Toca uno para editarlo y deslízalo a la izquierda para borrarlo.',
    'Se actualizan solos en todos los móviles. Un punto naranja en «Compartido» avisa de cambios nuevos.',
  ]],
  'shared:ajustes': ['Perfil y ajustes del grupo', [
    'Cambia el nombre del grupo, añade personas y envía la invitación.',
    '«Guardar copia de todo» guarda en un archivo lo individual, lo compartido y las fotos.',
    'En «Más opciones» están la sincronización, el código del grupo y la lectura de tickets.',
  ]],
};

const GENERAL = [
  ['▭', 'Barra de abajo: Gastos (Resumen e Historial), Calculadoras, + , Listas y Perfil (tu cuenta y ajustes).'],
  ['☰', 'Menú: cambiar de modo, subir tus datos, tema claro u oscuro y cerrar sesión. También se abre deslizando desde el borde izquierdo.'],
  ['↔', 'Desliza a izquierda o derecha sobre el contenido para pasar de Individual (azul) a Compartido (verde).'],
  ['↓', 'Para cerrar una ventana que sube desde abajo, deslízala hacia abajo o pulsa «Cancelar».'],
  ['＋', 'El botón + añade un gasto (en Listas, crea una lista). Con «Escanear ticket» la app lee el importe, la fecha y el comercio de una foto: revísalo antes de guardar.'],
];
const LED = [
  ['green', 'Verde: en línea y todo guardado en la nube.'],
  ['amber', 'Ámbar: sincronizando, o en pausa hasta mañana si se acerca el límite diario gratuito (tus datos siguen a salvo en el móvil).'],
  ['red', 'Rojo: sin conexión o error. Se enviará al volver.'],
  ['grey', 'Gris: sin cuenta, los datos están solo en este móvil.'],
];

export function showHelp({ mode, tab, welcome = false }) {
  const key = tab === 'listas' || tab === 'calc' ? tab : `${mode === 'shared' ? 'shared' : 'ind'}:${tab}`;
  const [title, points] = SCREENS[key] || SCREENS['ind:mes'];
  const d = document.createElement('dialog');
  d.className = 'sheet help';
  d.innerHTML = `<div class="grab" aria-hidden="true"></div>
    <button type="button" class="sheetx" data-close aria-label="Cerrar">✕</button>
    <h2>${welcome ? '¡Bienvenido a Gastos!' : esc(title)}</h2>
    ${welcome ? '<p class="mut" style="margin:4px 0 8px">Control de tus gastos y de los que compartes en grupo. Esta guía rápida está siempre en el botón ⓘ de arriba.</p>' : ''}
    <h3>${welcome ? esc(title) : 'En esta pantalla'}</h3>
    <ul>${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    <h3>Cómo moverte</h3>
    <ul class="gen">${GENERAL.map(([i, t]) => `<li><span class="gi">${i}</span>${esc(t)}</li>`).join('')}</ul>
    <h3>El punto de estado</h3>
    <ul class="gen">${LED.map(([c, t]) => `<li><span class="led-pill ${c}"><i class="led-dot"></i></span>${esc(t)}</li>`).join('')}</ul>
    <div class="row"><button type="button" class="btn wide" data-manual="">📖 Manual de usuario completo</button></div>
    <div class="row"><button type="button" class="btn primary" data-close>Entendido</button></div>
    <p class="credit">Diseñado por Priyank Patel</p>`;
  const close = () => { d.close(); d.remove(); };
  d.querySelectorAll('[data-close]').forEach((b) => { b.onclick = close; });
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  document.body.append(d);
  d.showModal();
}
