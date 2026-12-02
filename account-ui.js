// Cuenta de usuario: pantalla de acceso (una sola vez), tarjeta de Ajustes y copia en la nube del modo INDIVIDUAL.
// Los datos siguen guardándose primero en el móvil (funciona sin conexión); la nube los copia y los iguala entre móviles.
import { $, esc, toast, confirmSheet } from './ui.js';
import * as acc from './account.js';
import * as cloud from './cloud.js';
import * as quota from './quota.js';

const K = { profile: 'gastos.profile', owner: 'gastos.owner', localAt: 'gastos.local.at', syncAt: 'gastos.cloud.sync', last: 'gastos.cloud.last' };
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* opcional */ } };
const del = (k) => { try { localStorage.removeItem(k); } catch { /* opcional */ } };
const num = (k) => Number(get(k)) || 0;
const readProfile = () => { try { return JSON.parse(get(K.profile)) || null; } catch { return null; } };

let profile = readProfile();           // { uid, name, email } | { local: true, name } | null
let user = null;                       // usuario de Firebase (null si no hay sesión o aún no se ha restaurado)
let ctx = { render() {}, getData: () => ({}), setData() {}, hasData: () => false, wipe() {}, onSignedIn() {}, snapshot: async () => {}, merge() {} };
let mode = 'signup';
let lastJson = '';
let status = 'off', unwatch = null, upTimer = 0, uploading = false, lastUploadAt = 0, busyDownload = false;
const STATUS = { off: 'Sin conexión con la nube', connecting: 'Conectando…', ok: 'Guardado en la nube ✓', error: 'No se pudo conectar. Se reintentará solo.', paused: 'Sincronización en pausa hasta mañana (límite diario gratuito). Tus datos siguen guardados en este móvil.' };

export const locked = () => !profile;
export const getProfile = () => profile;
export const getUser = () => user;
export const isLocal = () => !!profile?.local;
export const hasAccount = () => !!profile && !profile.local;

export const cloudStatus = () => status;
// Acciones para el menú lateral
export const logout = () => doSignOut(false);
export const changeAccount = () => doSignOut(true);
export const syncNow = () => uploadMine();
export const startLogin = (m = 'signup') => goLogin(m);
function setStatus(s) {
  status = s;
  window.dispatchEvent(new Event('gastos:status'));
  if (s === 'ok') put(K.last, Date.now());
  const el = document.getElementById('acStatus');
  if (el) el.textContent = statusLabel();
}
function statusLabel() {
  const last = num(K.last);
  const when = status === 'ok' && last ? ` · ${new Date(last).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
  return STATUS[status] + when;
}

export function init(c) {
  ctx = { ...ctx, ...c };
  bindGate();
  acc.onUser(onAuth).catch(() => setStatus('error'));
}

// ---------- sesión ----------
async function onAuth(u) {
  user = u;
  if (!u) {
    stopWatch();
    if (profile && !profile.local) {       // la sesión caducó o se cerró desde otro sitio
      const email = profile.email;
      profile = null; del(K.profile);
      mode = 'signin'; ctx.render(); drawGate(email, 'Vuelve a entrar para continuar.');
    }
    return;
  }
  if (profile && !profile.local && profile.uid === u.uid) {      // sesión restaurada al abrir la app
    ctx.onSignedIn?.();
    startCloud();
  }
}

function setProfile(u, fallbackName) {
  profile = { uid: u.uid, name: u.displayName || fallbackName || (u.email || '').split('@')[0] || 'Yo', email: u.email || '' };
  put(K.profile, JSON.stringify(profile));
  if (!get(K.owner)) put(K.owner, u.uid);
}

// ---------- pantalla de acceso ----------
function drawGate(email, note) {
  const signup = mode === 'signup';
  $('#lgSub').textContent = signup ? 'Crea tu cuenta (solo la primera vez) para guardar tus datos y no perderlos.' : 'Entra con tu cuenta para recuperar tus datos.';
  $('#lgNameL').hidden = !signup;
  $('#lgName').required = signup;
  $('#lgPass').autocomplete = signup ? 'new-password' : 'current-password';
  $('#lgGo').textContent = signup ? 'Crear cuenta' : 'Entrar';
  $('#lgToggle').textContent = signup ? 'Ya tengo cuenta · Entrar' : 'No tengo cuenta · Crear una';
  $('#lgReset').hidden = signup;
  if (email) $('#lgEmail').value = email;
  const err = $('#lgErr');
  err.hidden = !note;
  err.textContent = note || '';
}
const gateError = (msg) => { const e = $('#lgErr'); e.hidden = false; e.textContent = msg; e.className = 'error'; };

function bindGate() {
  $('#lgToggle').onclick = () => { mode = mode === 'signup' ? 'signin' : 'signup'; drawGate(); };
  $('#lgLocal').onclick = () => {
    if (!confirm('Sin cuenta, tus datos solo estarán en este móvil: si lo pierdes o cambias, se pierden. Puedes crear la cuenta más tarde en Ajustes. ¿Continuar sin cuenta?')) return;
    profile = { local: true, name: 'Yo' }; put(K.profile, JSON.stringify(profile)); ctx.render();
  };
  $('#lgReset').onclick = async () => {
    const email = $('#lgEmail').value.trim();
    if (!email) return gateError('Escribe tu correo y vuelve a pulsar.');
    try { await acc.resetPassword(email); toast('Te hemos enviado un correo para cambiar la contraseña.', null, null, 8000); } catch (err) { gateError(acc.errMsg(err)); }
  };
  $('#lgForm').onsubmit = async (ev) => {
    ev.preventDefault();
    const name = $('#lgName').value.trim().slice(0, 30), email = $('#lgEmail').value.trim(), pass = $('#lgPass').value;
    const btn = $('#lgGo');
    btn.disabled = true;
    try {
      if (mode === 'signup' && !name) throw Object.assign(new Error('name'), { code: 'name' });
      const u = mode === 'signup' ? await acc.signUp(name, email, pass) : await acc.signIn(email, pass);
      const owner = get(K.owner);
      if (owner && owner !== u.uid) {                      // este móvil tenía datos de otra cuenta
        if (!confirm('Este móvil tiene datos de otra cuenta. Si continúas se borrarán de AQUÍ (siguen guardados en la nube de esa cuenta). ¿Continuar?')) {
          await acc.signOut(); return;
        }
        ctx.wipe(); del(K.localAt); del(K.syncAt); del(K.owner);
      }
      user = u;
      setProfile(u, name);
      $('#lgPass').value = '';
      ctx.render();
      ctx.onSignedIn?.();
      startCloud();
      if (mode === 'signup') toast('Cuenta creada. Te hemos enviado un correo para verificarla.', null, null, 9000);
    } catch (err) {
      gateError(err.code === 'name' ? 'Escribe tu nombre.' : acc.errMsg(err));
    } finally { btn.disabled = false; }
  };
  drawGate();
}

// ---------- tarjeta de Ajustes ----------
export function accountCard() {
  if (!profile) return '';
  if (profile.local) {
    return `<section class="card set"><h2>Cuenta</h2>
      <p class="small mut">Estás sin cuenta: tus datos solo están en este móvil. Con una cuenta se guardan en la nube y los recuperas en otro móvil.</p>
      <div class="row"><button class="btn primary" id="acLogin">Crear cuenta o entrar</button></div></section>`;
  }
  const unverified = user && user.emailVerified === false;
  return `<section class="card set"><h2>Cuenta</h2>
    <div class="acct"><b>${esc(profile.name)}</b><small>${esc(profile.email)}</small></div>
    <div class="small" id="acStatus" role="status" style="margin-top:8px">${esc(statusLabel())}</div>
    <p class="small mut" style="margin:6px 0 0">Tus datos se guardan en este móvil y en la nube: se actualizan solos al cambiar algo y cada 3 minutos.</p>
    <p class="small mut" style="margin:6px 0 0">Uso de la nube hoy en este móvil: ${quota.usage().r} lecturas · ${quota.usage().w} escrituras. Límite gratuito del proyecto: 50.000 y 20.000 al día; si se acercara, la sincronización se pausa sola hasta mañana y tus datos siguen a salvo en el móvil.</p>
    ${unverified ? `<p class="small warnmsg" style="margin:10px 0 0">Falta verificar tu correo (lo necesitas para aceptar invitaciones). Revisa tu bandeja y la carpeta de spam.</p>
      <div class="row"><button class="btn" id="acResend">Reenviar correo</button><button class="btn" id="acCheck">Ya lo verifiqué</button></div>` : ''}
    <div class="row"><button class="btn primary" id="acSync">Subir mis datos ahora</button></div>
    <div class="row"><button class="btn" id="acSwitch">Entrar con otra cuenta</button><button class="btn danger" id="acOut">Cerrar sesión</button></div></section>`;
}

export function bindAccount() {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on('acLogin', () => goLogin('signup'));
  on('acResend', async () => { try { await acc.resendVerification(); toast('Correo enviado'); } catch (err) { toast(acc.errMsg(err)); } });
  on('acCheck', async () => {
    try { user = (await acc.refreshUser()) || user; toast(user?.emailVerified ? 'Correo verificado ✓' : 'Todavía no aparece verificado'); ctx.render(); } catch (err) { toast(acc.errMsg(err)); }
  });
  on('acSync', uploadMine);
  on('acOut', () => doSignOut(false));
  on('acSwitch', () => doSignOut(true));
}

const summary = (d) => [`${d.expenses.length} gastos`, `${d.incomes.length} ingresos`, `${d.categories.length} categorías`, d.investments.length ? `${d.investments.length} inversiones` : ''].filter(Boolean).join(', ');

/** Botón "Subir mis datos ahora": marca todo como pendiente, sube y comprueba que la nube lo tiene. */
async function uploadMine() {
  if (!user) return toast('Aún no hay conexión con tu cuenta. Inténtalo en unos segundos.');
  const b = document.getElementById('acSync');
  if (b) b.disabled = true;
  try {
    put(K.localAt, Date.now());
    await upload();
    const meta = await cloud.getMeta(user.uid);
    toast(meta ? `Subido a la nube: ${summary(ctx.getData())}` : 'No se pudo comprobar la subida', null, null, 9000);
  } catch (err) {
    setStatus(quota.statusFor(err));
    toast(err?.code === 'permission-denied' ? 'La nube rechazó la subida: faltan publicar las reglas de Firestore.' : 'No se pudo subir (¿hay conexión?)', null, null, 9000);
  } finally { if (b) b.disabled = false; }
}

/** Va a la pantalla de acceso (crear cuenta o entrar). */
function goLogin(m) { profile = null; del(K.profile); mode = m; ctx.render(); drawGate(); }

/** Cierra la sesión (si había cuenta) y muestra el acceso. `switching`: viene de "Entrar con otra cuenta". */
async function doSignOut(switching) {
  const ok = await confirmSheet(switching
    ? { title: 'Entrar con otra cuenta', text: 'Se cierra la sesión actual. Tus datos quedan guardados en la nube y en este móvil.', ok: 'Continuar' }
    : { title: 'Cerrar sesión', text: 'Tus datos quedan guardados en la nube y en este móvil. Para verlos tendrás que volver a entrar.', ok: 'Cerrar sesión', danger: true });
  if (!ok) return;
  try { await uploadNow(); } catch { /* se intenta, pero no bloquea salir */ }
  stopWatch();
  await acc.signOut().catch(() => {});
  profile = null; user = null; del(K.profile);
  mode = 'signin'; ctx.render(); drawGate();
}

/** Cuenta en la pantalla de inicio (la primera que se ve): quién eres y cerrar sesión / cambiar de cuenta. */
export function drawChooserAccount() {
  const el = document.getElementById('chAcct');
  if (!el) return;
  if (!profile) { el.replaceChildren(); return; }
  el.innerHTML = profile.local
    ? '<span class="small mut">Sin cuenta · datos solo en este móvil</span><div class="chrow"><button class="link" id="chLogin">Crear cuenta</button><button class="link" id="chEnter">Entrar</button></div>'
    : `<span class="small mut">${esc(profile.name)} · ${esc(profile.email)}</span><div class="chrow"><button class="link" id="chOut">Cerrar sesión</button><button class="link" id="chSwitch">Entrar con otra cuenta</button></div>`;
  const on = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
  on('chLogin', () => goLogin('signup'));
  on('chEnter', () => goLogin('signin'));
  on('chOut', () => doSignOut(false));
  on('chSwitch', () => doSignOut(true));
}

// ---------- copia en la nube del modo individual ----------
export function touch() {                // lo llama la app tras cada guardado local
  put(K.localAt, Date.now());
  if (!hasAccount() || !user) return;
  clearTimeout(upTimer);
  upTimer = setTimeout(() => upload().catch((e) => setStatus(quota.statusFor(e))), 4000);
}

async function upload() {
  if (!user || !hasAccount() || uploading) { if (uploading) touch(); return; }
  uploading = true;
  let at = num(K.localAt) || Date.now();
  try {
    // Si otro móvil cambió la nube desde nuestra última sincronización, se COMBINA antes de subir (así no se pisa nada)
    const meta = await cloud.getMeta(user.uid);
    if (meta && meta.updated > num(K.syncAt)) {
      const cloudData = JSON.parse(await cloud.download(user.uid, meta.n));
      await ctx.snapshot('Antes de combinar con la nube');
      ctx.merge(cloudData);                                   // en conflicto gana lo de este móvil
      at = Date.now(); put(K.localAt, at);
      cloud.forgetParts();
      toast('Se combinaron tus datos con los cambios de otro móvil.', null, null, 6000);
    }
    lastUploadAt = at;
    const json = JSON.stringify(ctx.getData());
    if (json !== lastJson) await cloud.upload(user.uid, json, at);      // si no cambió nada, no se gasta ni una escritura
    lastJson = json;
    put(K.syncAt, at);
    setStatus('ok');
  } finally { uploading = false; }
}
const uploadNow = async () => { clearTimeout(upTimer); if (user && hasAccount() && num(K.localAt) > num(K.syncAt)) await upload(); };

async function download(meta) {
  busyDownload = true;
  try {
    const json = await cloud.download(user.uid, meta.n);
    if (ctx.hasData()) await ctx.snapshot('Antes de bajar cambios de la nube');
    ctx.setData(JSON.parse(json));
    cloud.forgetParts();
    lastJson = JSON.stringify(ctx.getData());
    put(K.syncAt, meta.updated); put(K.localAt, meta.updated);
    setStatus('ok');
  } finally { busyDownload = false; }
}

function stopWatch() { try { unwatch?.(); } catch { /* nada */ } unwatch = null; }

async function startCloud() {
  if (!user || !hasAccount()) return;
  setStatus('connecting');
  try {
    const meta = await cloud.getMeta(user.uid);
    const localAt = num(K.localAt), syncAt = num(K.syncAt);
    if (!meta) {
      await upload();                                         // primera vez de esta cuenta: se sube lo de este móvil
    } else if (meta.updated > syncAt) {
      const neverSynced = syncAt === 0 && localAt === 0 && ctx.hasData();
      if (localAt > syncAt || neverSynced) { if (neverSynced) put(K.localAt, Date.now()); await upload(); }   // upload combina con la nube sin perder nada
      else await download(meta);
    } else if (localAt > syncAt) await upload();
    else setStatus('ok');
    stopWatch();
    unwatch = await cloud.watch(user.uid, (m) => {
      if (!m || busyDownload || uploading || m.updated === lastUploadAt) return;
      if (m.updated > num(K.syncAt) && num(K.localAt) <= num(K.syncAt)) download(m).catch((e) => setStatus(quota.statusFor(e)));
    }, (e) => setStatus(quota.statusFor(e)));
  } catch (e) { setStatus(quota.statusFor(e)); }
}

// Cada 3 minutos (con la app abierta) se comprueba la nube: sube lo pendiente y baja lo que haya cambiado en otro móvil.
async function tick() {
  if (!user || !hasAccount() || document.hidden || navigator.onLine === false || uploading || busyDownload) return;
  try {
    const meta = await cloud.getMeta(user.uid);
    const syncAt = num(K.syncAt);
    if (num(K.localAt) > syncAt) await upload();
    else if (meta && meta.updated > syncAt) await download(meta);
    else setStatus('ok');
  } catch (e) { setStatus(quota.statusFor(e)); }
}
setInterval(tick, 180000);
const retry = () => { if (user && hasAccount()) { if (status === 'ok') tick(); else startCloud(); } };
window.addEventListener('online', retry);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retry(); });
