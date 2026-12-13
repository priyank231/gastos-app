// Avisos push (v39): alta y baja de ESTE móvil para recibir un aviso cuando otra persona añade un gasto compartido.
// El aviso lo manda el mini PC (notifier/gastos_notifier.py). Si el mini PC está apagado, la app funciona igual: solo no llegan avisos.
//   push_tokens/{id} = { uid, token, device, createdAt }   (id = huella del token; cada cuenta solo ve los suyos)
import { getApp, getAuthKit, getFirestoreKit, SDK, VAPID_KEY } from './fb.js';

const KEY = 'pushTokenId';

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

let msgP = null;
const messagingKit = () => (msgP ||= Promise.all([getApp(), import(`${SDK}firebase-messaging.js`)])
  .then(([app, lib]) => ({ lib, app })));

/** 'unsupported' | 'not_installed' | 'denied' | 'off' | 'on' */
export async function pushState() {
  if (isIOS() && !isStandalone()) return 'not_installed';
  if (!('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) return 'unsupported';
  try {
    const { lib } = await messagingKit();
    if (!(await lib.isSupported())) return 'unsupported';
  } catch { return 'unsupported'; }
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && localStorage.getItem(KEY) ? 'on' : 'off';
}

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

function deviceName() {
  const m = /(iPhone|iPad|Android|Windows|Mac OS X)/.exec(navigator.userAgent);
  return `${m?.[1] || 'Navegador'} · ${new Date().toLocaleDateString('es-ES')}`.slice(0, 80);
}

/** Pide permiso (llamar desde un toque), obtiene el token y lo guarda. */
export async function enablePush() {
  const { auth } = await getAuthKit();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Entra con tu cuenta (Perfil › Cuenta) para recibir avisos.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error(perm === 'denied' ? 'Has bloqueado los avisos. Actívalos en Ajustes del móvil › Notificaciones › Gastos.' : 'No has dado permiso.');
  }
  const reg = await navigator.serviceWorker.ready;
  const { lib, app } = await messagingKit();
  const token = await lib.getToken(lib.getMessaging(app), { serviceWorkerRegistration: reg, ...(VAPID_KEY ? { vapidKey: VAPID_KEY } : {}) });
  if (!token) throw new Error('No se pudo activar los avisos en este móvil.');
  const id = await sha(token);
  const old = localStorage.getItem(KEY);
  const { lib: fs, db } = await getFirestoreKit();
  if (old && old !== id) await fs.deleteDoc(fs.doc(db, 'push_tokens', old)).catch(() => {});
  await fs.setDoc(fs.doc(db, 'push_tokens', id), { uid, token, device: deviceName(), createdAt: fs.serverTimestamp() });
  localStorage.setItem(KEY, id);
}

export async function disablePush() {
  const id = localStorage.getItem(KEY);
  localStorage.removeItem(KEY);
  if (id) {
    const { lib: fs, db } = await getFirestoreKit();
    await fs.deleteDoc(fs.doc(db, 'push_tokens', id)).catch(() => {});
  }
  const { lib, app } = await messagingKit();
  await lib.deleteToken(lib.getMessaging(app)).catch(() => {});
}

const TEXT = {
  unsupported: 'Este navegador no admite avisos.',
  not_installed: 'En iPhone, primero instala la app: Safari › Compartir › Añadir a pantalla de inicio. Ábrela desde el icono y vuelve aquí.',
  denied: 'Has bloqueado los avisos. Actívalos en Ajustes del móvil › Notificaciones › Gastos.',
  off: 'Desactivados en este móvil.',
  on: 'Activados en este móvil.',
};

/** Tarjeta de Perfil › Avisos. */
export const pushCard = (h2) => `<section class="card set" id="pushCard">${h2('Avisos', 'Te avisa cuando otra persona añade un gasto o un pago en un grupo compartido. Los envía el mini PC: si está apagado, la app funciona igual pero no llegan avisos. Se activa en cada móvil.')}
  <p class="small mut" id="pushTxt">Comprobando…</p>
  <button class="btn primary" id="pushBtn" style="width:100%" hidden>Activar avisos</button></section>`;

export async function bindPushCard(toast) {
  const txt = document.querySelector('#pushTxt'), btn = document.querySelector('#pushBtn');
  if (!txt || !btn) return;
  const paint = async () => {
    const st = await pushState();
    txt.textContent = TEXT[st];
    btn.hidden = !(st === 'on' || st === 'off');
    btn.textContent = st === 'on' ? 'Desactivar avisos' : 'Activar avisos';
    btn.className = st === 'on' ? 'btn' : 'btn primary';
    btn.dataset.on = st === 'on' ? '1' : '';
  };
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      if (btn.dataset.on) { await disablePush(); toast('Avisos desactivados'); }
      else { await enablePush(); toast('Avisos activados'); }
    } catch (err) { toast(err?.message || 'No se pudo cambiar los avisos'); }
    btn.disabled = false;
    paint();
  };
  paint();
}
