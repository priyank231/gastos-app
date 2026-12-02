// Sincronización en tiempo real del modo COMPARTIDO con Firebase Firestore (carga perezosa).
// Estructura: groups/{groupId} { members, creator, uids?, invited? } y groups/{groupId}/entries/{id} = movimiento.
//  - Grupo "protegido": tiene `uids` (cuentas con acceso) e `invited` (correos invitados). Solo entran sus miembros.
//  - Grupo antiguo (sin `uids`): se accede solo con su código, como en la versión 13.
// La app sigue funcionando sin conexión: los datos viven en el móvil y esto solo los iguala.
import { getFirestoreKit, getAuthKit } from './fb.js';
import { guard, addRead, addWrite, statusFor } from './quota.js';

let lib = null, db = null;
async function load() {
  if (lib) return lib;
  const k = await getFirestoreKit();
  db = k.db; lib = k.lib;
  return lib;
}

const okId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64 && !id.includes('/');
const clean = (o) => JSON.parse(JSON.stringify(o));
const mail = (e) => String(e || '').trim().toLowerCase();

/** Datos del grupo (para unirse con un código). null si no existe. Falla (permission-denied) si el grupo es protegido y no eres miembro. */
export async function fetchGroup(groupId) {
  if (!okId(groupId)) return null;
  guard(); addRead(1);
  const { doc, getDoc } = await load();
  const snap = await getDoc(doc(db, 'groups', groupId));
  return snap.exists() ? snap.data() : null;
}

/** ¿El grupo es protegido (con cuentas)? true / false / null (no se pudo saber). */
export async function isProtected(groupId) {
  try { const g = await fetchGroup(groupId); return g ? Array.isArray(g.uids) : null; } catch { return null; }
}

/**
 * Crea el documento del grupo si aún no existe (así `creator` no se pisa entre móviles).
 * `extra`: { protect, invited } -> si protect, se crea ya protegido por cuentas con tu usuario actual.
 */
export async function ensureGroup(groupId, members, creator, extra = {}) {
  if (!okId(groupId)) return;
  guard(); addRead(1);
  const { doc, getDoc, setDoc } = await load();
  const ref = doc(db, 'groups', groupId);
  if ((await getDoc(ref)).exists()) return;
  const data = { members, creator };
  const uid = extra.protect ? (await getAuthKit()).auth.currentUser?.uid : '';
  if (uid) { data.uids = [uid]; data.invited = extra.invited ? [mail(extra.invited)] : []; }
  addWrite(1);
  await setDoc(ref, clean(data));
}

export async function pushMembers(groupId, members) {
  guard(); addWrite(1);
  const { doc, setDoc } = await load();
  await setDoc(doc(db, 'groups', groupId), clean({ members }), { merge: true });
}

/** Protege el grupo (si era antiguo) y/o invita a un correo. Solo vale para el creador del grupo o sus miembros. */
export async function inviteByEmail(groupId, uid, email) {
  guard(); addWrite(1);
  const { doc, updateDoc, arrayUnion } = await load();
  await updateDoc(doc(db, 'groups', groupId), { uids: arrayUnion(uid), invited: arrayUnion(mail(email)) });
}

/** Invitaciones pendientes para este correo (grupos protegidos que lo tienen en `invited`). Exige correo verificado. */
export async function fetchInvites(email) {
  guard(); addRead(2);
  const { collection, query, where, getDocs } = await load();
  const snap = await getDocs(query(collection(db, 'groups'), where('invited', 'array-contains', mail(email))));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Acepta una invitación: tu cuenta entra en `uids` y tu correo sale de `invited`. */
export async function acceptInvite(groupId, uid, email) {
  guard(); addWrite(1);
  const { doc, updateDoc, arrayUnion, arrayRemove } = await load();
  await updateDoc(doc(db, 'groups', groupId), { uids: arrayUnion(uid), invited: arrayRemove(mail(email)) });
}

/**
 * Sube movimientos uno a uno. Las reglas rechazan (permission-denied) una versión más antigua que la de la nube:
 * eso cuenta como "ya sincronizado" (la versión nueva llegará por la escucha). Devuelve los ids resueltos.
 * Cualquier otro fallo (red, reglas sin publicar) se relanza para reintentar más tarde.
 */
export async function pushEntries(groupId, entries) {
  const { doc, setDoc } = await load();
  const list = entries.filter((e) => okId(e.id));
  guard(); addWrite(list.length);
  const done = [];
  let fatal = null;
  await Promise.all(list.map((e) => setDoc(doc(db, 'groups', groupId, 'entries', e.id), clean(e))
    .then(() => done.push(e.id))
    .catch((err) => { if (err?.code === 'permission-denied') done.push(e.id); else fatal = err; })));
  if (fatal && !done.length) throw fatal;
  return done;
}

/**
 * Escucha cambios remotos. onEntries(array de objetos crudos), onMembers(array), onStatus('ok'|'cache'|'error').
 * Devuelve una función para parar.
 */
export async function listen(groupId, { onEntries, onMembers, onStatus }) {
  guard();
  const { doc, collection, onSnapshot } = await load();
  const stopE = onSnapshot(collection(db, 'groups', groupId, 'entries'), (snap) => {
    const rows = snap.docChanges().filter((c) => c.type !== 'removed').map((c) => c.doc.data());
    addRead(Math.max(1, rows.length));
    onStatus(snap.metadata.fromCache && !snap.metadata.hasPendingWrites ? 'cache' : 'ok');
    onEntries(rows);                         // también vacío: avisa de que ya llegó el primer estado de la nube
  }, (err) => onStatus(statusFor(err)));
  const stopG = onSnapshot(doc(db, 'groups', groupId), (snap) => {
    addRead(1);
    const m = snap.exists() ? snap.data().members : null;
    if (Array.isArray(m)) onMembers(m);
  }, (err) => onStatus(statusFor(err)));
  return () => { stopE(); stopG(); };
}
