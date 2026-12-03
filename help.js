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
    'Aquí también están tu cuenta, la copia de seguridad, exportar a Excel y los ajustes del lector de tickets.',
    'Tus datos se sincronizan solos con la nube al cambiar algo y cada 3 minutos, y la app guarda copias automáticas en tu móvil que puedes restaurar.',
  ]],
  'shared:mes': ['Saldo con tu pareja', [
    'Muestra quién debe a quién: verde si te deben, naranja si debes. Se calcula con todos los gastos compartidos.',
    'Con tres o más personas verás «Quién paga a quién». «Liquidar» registra un pago, total o parcial. Debajo ves cada pago: quién, cuánto, cuándo y lo que quedó pendiente.',
    '«Excel del historial» guarda todos los movimientos, incluidos los borrados.',
    'La barra indica quién ha pagado más en el periodo elegido (semana, mes o todo).',
  ]],
  'shared:hist': ['Movimientos compartidos', [
    'Los gastos de los dos. Toca uno para editarlo y deslízalo a la izquierda para borrarlo.',
    'Se actualizan solos en los dos móviles. Un punto naranja en «Compartido» avisa de cambios nuevos.',
  ]],
  'shared:ajustes': ['Ajustes del compartido', [
    'Arriba cambias de grupo o creas otro con «+ Grupo». Aquí añades personas, envías la invitación y sacas el Excel.',
    'En «Avanzado» queda la copia manual por archivo, por si algún día cambia el servidor.',
  ]],
};

const GENERAL = [
  ['☰', 'Menú: cambiar de modo, subir tus datos, tema claro u oscuro y cerrar sesión. También se abre deslizando desde el borde izquierdo.'],
  ['↔', 'Desliza a izquierda o derecha sobre el contenido para pasar de Individual a Compartido.'],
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
    <h2>${welcome ? '¡Bienvenido a Gastos!' : esc(title)}</h2>
    ${welcome ? '<p class="mut" style="margin:4px 0 8px">Control de tus gastos y de los de tu pareja. Esta guía rápida está siempre en el botón ⓘ de arriba.</p>' : ''}
    <h3>${welcome ? esc(title) : 'En esta pantalla'}</h3>
    <ul>${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    <h3>Cómo moverte</h3>
    <ul class="gen">${GENERAL.map(([i, t]) => `<li><span class="gi">${i}</span>${esc(t)}</li>`).join('')}</ul>
    <h3>El punto de estado</h3>
    <ul class="gen">${LED.map(([c, t]) => `<li><span class="led-pill ${c}"><i class="led-dot"></i></span>${esc(t)}</li>`).join('')}</ul>
    <p><a class="link" href="docs/Manual_Nuevo_Usuario.pdf" target="_blank" rel="noopener">Manual de nuevo usuario (PDF, una hoja)</a></p>
    <div class="row"><button type="button" class="btn primary" data-close>Entendido</button></div>
    <p class="credit">Diseñado por Priyank Patel</p>`;
  const close = () => { d.close(); d.remove(); };
  d.querySelector('[data-close]').onclick = close;
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  document.body.append(d);
  d.showModal();
}
