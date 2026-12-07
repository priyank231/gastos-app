// Genera docs/Manual_Completo.pdf, docs/Manual_iPhone.pdf y docs/Manual_Android.pdf con capturas nuevas de la app.
// Uso:  python3 -m http.server 8099   (en otra terminal, desde la carpeta del repo)
//       node tools/make-manual.cjs
// Necesita Playwright con Chromium. Los datos de las capturas son de ejemplo (no hay datos reales).
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const URL = 'http://127.0.0.1:8099/';
const SHOTS = fs.mkdtempSync(path.join(require('os').tmpdir(), 'manual-'));

// ---------- datos de ejemplo ----------
const today = new Date();
const ym = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
const day = (n) => `${ym}-${String(Math.min(n, 28)).padStart(2, '0')}`;
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const DATA = { version: 2, income: 2400, investment: 200,
  categories: [{ name: 'Vivienda', budget: 700 }, { name: 'Alimentación', budget: 350 }, { name: 'Transporte', budget: 150 }, { name: 'Ocio', budget: 150 }, { name: 'Otros', budget: 100 }],
  expenses: [{ id: 'e1', date: day(1), amount: 650, category: 'Vivienda', concept: 'Alquiler' }, { id: 'e2', date: day(3), amount: 82.4, category: 'Alimentación', concept: 'Supermercado' },
    { id: 'e3', date: day(5), amount: 55, category: 'Transporte', concept: 'Gasolina' }, { id: 'e4', date: day(6), amount: 38.9, category: 'Ocio', concept: 'Cine y cena' },
    { id: 'e5', date: iso(0), amount: 23.4, category: 'Alimentación', concept: 'Fruta' }],
  incomes: [], contributions: [], goals: [{ id: 'g1', name: 'Viaje', target: 1500 }], payments: [], investments: [] };
const GID = '11111111-2222-3333-4444-555555555555';
const BOOK = { current: GID, groups: [{ groupId: GID, meId: 'a', name: 'Casa 🏠', members: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Luis' }],
  entries: [{ id: 's1', date: iso(-3), amount: 64.2, place: 'Supermercado', category: 'Alimentación', note: '', payerId: 'a', payerPct: 50 },
    { id: 's2', date: iso(-1), amount: 30, place: 'Farmacia', category: 'Salud', note: '', payerId: 'b', payerPct: 50 },
    { id: 's3', date: iso(0), amount: 45, place: 'Restaurante', category: 'Ocio', note: '', payerId: 'a', payerPct: 50 }] }] };
const now = Date.now();
const L = (id, name, emoji, date, end = '', c = 0) => ({ id, kind: 'list', name, emoji, date, end, by: 'a', created: now + c, updated: now, deleted: false });
const I = (id, listId, name, done, qty = 1) => ({ id, kind: 'item', listId, name, qty, section: 'Otros', note: '', done, by: 'a', created: now, updated: now, deleted: false });
const LISTS = { spaces: {
  me: { dirty: [], docs: [L('l1', 'Compra', '🛒', iso(0)), I('a1', 'l1', 'Leche', false, 2), I('a2', 'l1', 'Pan', true), I('a3', 'l1', 'Aguacates', false, 3), I('a4', 'l1', 'Detergente', false),
    L('l3', 'Regalos', '🎁', iso(2), '', 1), I('b1', 'l3', 'Libro', false), L('l4', 'Casa', '🏠', '', '', 2), I('c1', 'l4', 'Bombillas', false)] },
  [`g:${GID}`]: { dirty: [], docs: [L('l2', 'Viaje Roma', '✈️', iso(4), iso(7), 4), I('d1', 'l2', 'DNI', false), I('d2', 'l2', 'Pasaporte', false), I('d3', 'l2', 'Camisa blanca', false),
    I('d4', 'l2', 'Jersey azul', false), I('d5', 'l2', 'Cargador', true), I('d6', 'l2', 'Crema solar', false), I('d7', 'l2', 'Zapatillas', false)] } } };

async function page(b, { mode = 'ind', account = false } = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  p.on('dialog', (x) => x.accept());
  await p.goto(URL);
  await p.evaluate(({ DATA, BOOK, LISTS, mode, account }) => {
    localStorage.clear();
    if (!account) {
      localStorage.setItem('gastos.v1', JSON.stringify(DATA)); localStorage.setItem('gastos.shared.v2', JSON.stringify(BOOK));
      localStorage.setItem('gastos.lists', JSON.stringify(LISTS)); localStorage.setItem('gastos.tour', '1');
      localStorage.setItem('gastos.lastbackup', new Date().toISOString());
    }
    localStorage.setItem('gastos.theme', 'light'); localStorage.setItem('gastos.mode', mode);
  }, { DATA, BOOK, LISTS, mode, account });
  await p.reload(); await p.waitForTimeout(900);
  if (!account) {
    const el = p.getByText('Continuar sin cuenta').first();
    await el.waitFor({ timeout: 6000 }).catch(() => {});
    if (await el.isVisible().catch(() => false)) { await el.click(); await p.waitForTimeout(500); }
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((x) => x.close()));
    await p.waitForTimeout(200);
  } else {
    await p.getByText('Continuar sin cuenta').first().waitFor({ timeout: 6000 }).catch(() => {});
  }
  return { ctx, p };
}
const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, `${n}.png`) });

async function capture(b) {
  let { ctx, p } = await page(b, { account: true }); await shot(p, 'cuenta'); await ctx.close();
  ({ ctx, p } = await page(b));
  await shot(p, 'inicio');
  await p.click('#fab'); await p.waitForTimeout(500); await shot(p, 'anadir');
  await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((x) => x.close())); await p.waitForTimeout(300);
  await p.click('.tabs [data-tab=listas]'); await p.waitForTimeout(400); await shot(p, 'listas');
  await p.click('.lcard >> text=Viaje Roma'); await p.waitForTimeout(500); await shot(p, 'lista');
  await p.click('dialog.ldetail [data-l-close]'); await p.waitForTimeout(400);
  await p.click('.tabs [data-tab=calc]'); await p.waitForTimeout(300);
  await p.click('[data-interes]'); await p.waitForTimeout(700); await shot(p, 'calc');
  await ctx.close();
  ({ ctx, p } = await page(b, { mode: 'shared' }));
  await shot(p, 'grupo');
  if (await p.$('#gSettle')) { await p.click('#gSettle'); await p.waitForTimeout(500); await shot(p, 'liquidar'); }
  await ctx.close();
}

const img = (n) => { const f = path.join(SHOTS, `${n}.png`); return fs.existsSync(f) ? `data:image/png;base64,${fs.readFileSync(f).toString('base64')}` : ''; };
const CSS = `@page{size:A4;margin:16mm 14mm}*{box-sizing:border-box}body{font-family:Inter,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1c1c1e;font-size:10.5pt;line-height:1.5;margin:0}
h1{font-size:30pt;margin:0 0 4mm;letter-spacing:-.02em}h2{font-size:16pt;margin:0 0 3mm;display:flex;gap:8px;align-items:center}h4{font-size:11pt;margin:4mm 0 1mm;color:#0a66e8}
p{margin:1mm 0 2mm}ul,ol{margin:1mm 0 2mm;padding-left:6mm}li{margin:.6mm 0}b{font-weight:700}
.cover{height:250mm;display:flex;flex-direction:column;justify-content:center;page-break-after:always}
.cover .logo{width:70px;height:70px;border-radius:18px;background:linear-gradient(140deg,#0a66e8,#6d3df0);color:#fff;display:grid;place-items:center;font-size:36px;font-weight:800;margin-bottom:8mm}
.cover .sub{font-size:13pt;color:#555}.toc{margin-top:12mm;columns:2;font-size:11pt}.toc div{margin:1.5mm 0}
section{page-break-inside:auto;margin-bottom:8mm}section.brk{page-break-before:always}
.wrap{display:grid;grid-template-columns:1fr 62mm;gap:7mm;align-items:start}.wrap.no{grid-template-columns:1fr}
.wrap img{width:62mm;border-radius:7mm;box-shadow:0 2mm 6mm rgba(0,0,0,.18);border:1px solid #ddd}
.foot{color:#888;font-size:9pt;margin-top:6mm}`;

async function manualPdf(b, MANUAL, version) {
  const sec = MANUAL.map((m, i) => `<section class="${i ? 'brk' : ''}"><h2>${m.icon} ${m.title}</h2><div class="wrap${m.shot && img(m.shot) ? '' : ' no'}"><div>${m.html}${m.id === 'listas' && img('lista') ? '' : ''}</div>${m.shot && img(m.shot) ? `<img src="${img(m.shot)}">` : ''}</div>
    ${m.id === 'listas' && img('lista') ? `<div class="wrap"><div><h4>Una lista de viaje por dentro</h4><p>Secciones con color, botones para saltar a cada una, cantidades con − y +, y lo ya cogido abajo.</p></div><img src="${img('lista')}"></div>` : ''}</section>`).join('');
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>${CSS}</style></head><body>
    <div class="cover"><div class="logo">€</div><h1>Gastos · Manual de usuario</h1><div class="sub">Gastos del mes, gastos compartidos y listas · versión ${version}</div>
    <div class="sub">priyank231.github.io/gastos-app · gratis</div>
    <div class="toc">${MANUAL.map((m, i) => `<div>${i + 1}. ${m.icon} ${m.title}</div>`).join('')}</div>
    <p class="foot">Diseñado por Priyank Patel. Las capturas usan datos de ejemplo.</p></div>${sec}</body></html>`;
  const p = await b.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.pdf({ path: path.join(ROOT, 'docs/Manual_Completo.pdf'), format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' } });
  await p.close();
}

async function sheetPdf(b, os, version) {
  const ios = os === 'iPhone';
  const steps = [
    ['1', 'Crea tu cuenta', 'Nombre, correo y contraseña. Solo la primera vez. No hay que verificar el correo.'],
    ['2', 'Apunta tus gastos', 'Botón +: importe, categoría y fecha. En Gastos ves el mes: anillo de %, lo que te queda y tus categorías.'],
    ['3', 'Crea un grupo', 'Arriba, Compartido. Pon un nombre y los de los demás, separados por comas (2 a 20 personas).'],
    ['4', 'Envía la invitación', 'Pulsa Invitar (o Perfil › Enviar invitación) y elige WhatsApp. Sirve para todo el grupo.'],
    ['5', 'Unirse con el enlace', ios ? 'Toca el enlace y pulsa Copiar invitación. Abre tu app › Compartido › Pegar el enlace y unirme.' : 'Toca el enlace y entra con tu cuenta: quedas dentro. Si no, cópialo › app › Compartido › Pegar el enlace.'],
    ['6', 'Saldo y liquidar', 'Botón +: importe, quién pagó y reparto. Liquidar: todo, la mitad u otra cantidad. Queda guardado quién, cuánto y cuándo.'],
    ['7', 'Listas', 'Pestaña Listas: compra, viaje o casa, con fecha y calendario. Compártelas con tu grupo o pega una nota con 📋.'],
    ['8', 'Calculadoras', 'Calculadora rápida e interés compuesto (pago inicial, aportación mensual y años), con gráfico.'],
    ['9', 'Control y dudas', 'Perfil › Guardar copia de todo. Para la última versión: Perfil › Actualizar app. El botón ⓘ explica cada pantalla.'],
  ];
  const install = ios ? ['Abre la web en Safari y pulsa Compartir', '«Añadir a pantalla de inicio»', 'Abre «Gastos» desde el icono']
    : ['Abre la web en Chrome y pulsa el menú ⋮', '«Instalar aplicación» o «Añadir a pantalla de inicio»', 'Abre «Gastos» desde el icono'];
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>
    @page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font-family:Inter,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1c1c1e;margin:0;font-size:10pt}
    .hd{display:flex;align-items:center;gap:5mm;margin-bottom:5mm}.logo{width:16mm;height:16mm;border-radius:4mm;background:linear-gradient(140deg,#0a66e8,#6d3df0);color:#fff;display:grid;place-items:center;font-size:22pt;font-weight:800}
    h1{font-size:17pt;margin:0}.sub{color:#666}
    .inst{display:flex;align-items:center;gap:3mm;background:#eef4ff;border-radius:4mm;padding:4mm;margin-bottom:5mm}.inst b{color:#0a66e8;margin-right:2mm}.inst span{flex:1;text-align:center;font-weight:600}.inst i{color:#0a66e8;font-style:normal;font-size:14pt}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}.c{border:1px solid #e3e3e8;border-radius:4mm;padding:3.5mm 4mm}
    .c h3{margin:0 0 1.5mm;font-size:11.5pt;display:flex;gap:2.5mm;align-items:center}.n{width:7mm;height:7mm;border-radius:50%;background:#0a66e8;color:#fff;display:grid;place-items:center;font-size:9.5pt}
    .c p{margin:0;line-height:1.45;color:#333}.foot{margin-top:4mm;color:#888;font-size:8.5pt}</style></head><body>
    <div class="hd"><div class="logo">€</div><div><h1>Gastos · Guía para ${os}</h1><div class="sub">Web: priyank231.github.io/gastos-app · gratis · versión ${version} · barra de abajo: Gastos · Calculadoras · + · Listas · Perfil</div></div></div>
    <div class="inst"><b>0 · Instalar (${ios ? 'Safari' : 'Chrome'})</b>${install.map((t, i) => `${i ? '<i>›</i>' : ''}<span>${t}</span>`).join('')}</div>
    <div class="grid">${steps.map(([n, t, d]) => `<div class="c"><h3><span class="n">${n}</span>${t}</h3><p>${d}</p></div>`).join('')}</div>
    <p class="foot">Otro móvil o PC: abre la web o la app y pulsa «Ya tengo cuenta». Con el mismo correo aparecen tus datos, grupos y listas. Diseñado por Priyank Patel.</p></body></html>`;
  const p = await b.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.pdf({ path: path.join(ROOT, `docs/Manual_${os}.pdf`), format: 'A4', landscape: true, printBackground: true, margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' } });
  await p.close();
}

(async () => {
  const { MANUAL } = await import(path.join(ROOT, 'manual.js'));
  const version = (fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8').match(/APP_VERSION = '([^']+)'/) || [])[1] || '';
  const b = await chromium.launch();
  await capture(b);
  await manualPdf(b, MANUAL, version);
  await sheetPdf(b, 'iPhone', version);
  await sheetPdf(b, 'Android', version);
  await b.close();
  console.log('PDF listos en docs/. Capturas en', SHOTS);
})();
