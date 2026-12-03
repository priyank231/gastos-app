// Sincronización en tiempo real del modo COMPARTIDO con Firebase Firestore (carga perezosa).
// Estructura: groups/{groupId} { members, creator, uids?, inviteKey?, joinKey? } y groups/{groupId}/entries/{id} = movimiento.
//  - Grupo "protegido": tiene `uids` (cuentas con acceso, máximo 2). Se entra con el enlace de invitación (`inviteKey`).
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

/** Datos del grupo (para unirse con un código). null si no existe. Falla (permission-denied) si el grupo es protegido y no eres miembro. */
export async function fetchGroup(groupId) {
  if (!okId(groupId)) return null;
  guard(); addRead(1);
  const { doc, getDoc } = await load();
  const snap = await getDoc(doc(db, 'groups', groupId));
  return snap.exists() ? snap.data() : null;
}

/**
 * Crea el documento del grupo si aún no existe (así `creator` no se pisa entre móviles).
 * `extra`: { protect, inviteKey } -> si protect, se crea ya privado para tu usuario actual.
 */
export async function ensureGroup(groupId, members, creator, extra = {}) {
  if (!okId(groupId)) return;
  guard(); addRead(1);
  const { doc, getDoc, setDoc } = await load();
  const ref = doc(db, 'groups', groupId);
  if ((await getDoc(ref)).exists()) return;
  const data = { members, creator };
  const uid = extra.protect ? (await getAuthKit()).auth.currentUser?.uid : '';
  if (uid) { data.uids = [uid]; if (extra.inviteKey) data.inviteKey = extra.inviteKey; }
  addWrite(1);
  await setDoc(ref, clean(data));
}

export async function pushMembers(groupId, members) {
  guard(); addWrite(1);
  const { doc, setDoc } = await load();
  await setDoc(doc(db, 'groups', groupId), clean({ members }), { merge: true });
}

/** Guarda la clave de invitación de un grupo privado (solo sus miembros). */
export async function setInviteKey(groupId, key) {
  guard(); addWrite(1);
  const { doc, updateDoc } = await load();
  await updateDoc(doc(db, 'groups', groupId), { inviteKey: key });
}

/** Entra en un grupo privado con la clave del enlace: tu cuenta se añade a `uids`. */
export async function joinWithKey(groupId, uid, key) {
  guard(); addWrite(1);
  const { doc, updateDoc, arrayUnion } = await load();
  await updateDoc(doc(db, 'groups', groupId), { uids: arrayUnion(uid), joinKey: key });
}

/** Grupos a los que ya pertenece esta cuenta (para recuperarlos solos en un móvil nuevo). */
export async function findMyGroups(uid) {
  guard(); addRead(2);
  const { collection, query, where, getDocs } = await load();
  const snap = await getDocs(query(collection(db, 'groups'), where('uids', 'array-contains', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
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
 * Escucha cambios remotos. onEntries(array de objetos crudos), onGroup(documento del grupo), onStatus('ok'|'cache'|'error').
 * Devuelve una función para parar.
 */
export async function listen(groupId, { onEntries, onGroup, onStatus }) {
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
    if (snap.exists()) onGroup(snap.data());
  }, (err) => onStatus(statusFor(err)));
  return () => { stopE(); stopG(); };
}
