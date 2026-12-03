// Ayuda contextual: explica la pantalla en la que estás, el significado del LED y los gestos. Sin dependencias.
import { esc } from './ui.js';

const SCREENS = {
  'ind:mes': ['Resumen del mes', [
    'El círculo es tu presupuesto del mes. Cada color es una categoría y su tamaño, lo que has gastado en ella. Lo que queda libre es lo que te sobra.',
    'Toca una categoría para ver sus gastos del mes. Si su barra se pone roja, te has pasado.',
    'Cambia de mes con las flechas de arriba. El botón + añade un gasto, un ingreso extra, una aportación o un gran gasto.',
    'Un gran gasto (seguro, vacaciones…) se reparte en los meses que elijas: aparece en su tarjeta «Grandes gastos» y cuenta en tu presupuesto cada mes.',
  ]],
  'ind:hist': ['Historial', [
    'Todos tus movimientos del mes, agrupados por día con el total gastado.',
    'Toca un movimiento para editarlo. Deslízalo a la izquierda para borrarlo (puedes deshacerlo).',
    'Con «Importar extracto» cargas el PDF de tu banco y la app clasifica cada línea.',
  ]],
  'ind:ajustes': ['Ajustes', [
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
  'shared:ajustes': ['Ajustes del grupo', [
    'Cambia el nombre del grupo, añade personas y envía la invitación.',
    '«Guardar copia de todo» guarda en un archivo lo individual, lo compartido y las fotos.',
    'En «Más opciones» están la sincronización, el código del grupo y la lectura de tickets.',
  ]],
};

const GENERAL = [
  ['☰', 'Menú: cambiar de modo, subir tus datos, tema claro u oscuro y cerrar sesión. También se abre deslizando desde el borde izquierdo.'],
  ['↔', 'Desliza a izquierda o derecha sobre el contenido para pasar de Individual (azul) a Compartido (verde).'],
  ['↓', 'Para cerrar una ventana que sube desde abajo, deslízala hacia abajo o pulsa «Cancelar».'],
  ['＋', 'El botón + añade un gasto. Con «Escanear ticket» la app lee el importe, la fecha y el comercio de una foto: revísalo antes de guardar.'],
];
const LED = [
  ['green', 'Verde: en línea y todo guardado en la nube.'],
  ['amber', 'Ámbar: sincronizando, o en pausa hasta mañana si se acerca el límite diario gratuito (tus datos siguen a salvo en el móvil).'],
  ['red', 'Rojo: sin conexión o error. Se enviará al volver.'],
  ['grey', 'Gris: sin cuenta, los datos están solo en este móvil.'],
];

export function showHelp({ mode, tab, welcome = false }) {
  const key = `${mode === 'shared' ? 'shared' : 'ind'}:${tab}`;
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
