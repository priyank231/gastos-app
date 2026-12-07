// Sincronización en tiempo real del modo COMPARTIDO con Firebase Firestore (carga perezosa).
// Estructura: groups/{groupId} { name, members, creator, uids?, who?, inviteKey?, joinKey? } y groups/{groupId}/entries/{id} = movimiento.
//  - Grupo "protegido": tiene `uids` (cuentas con acceso, máximo 20). Se entra con el enlace de invitación (`inviteKey`).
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
  const data = { name: extra.name || '', members, creator };
  const uid = extra.protect ? (await getAuthKit()).auth.currentUser?.uid : '';
  if (uid) { data.uids = [uid]; if (extra.inviteKey) data.inviteKey = extra.inviteKey; }
  addWrite(1);
  await setDoc(ref, clean(data));
}

const MAX = 20;
/** Une las personas de la nube con las mías: nunca quita a nadie y solo impone los nombres que yo cambié (`mine`). */
export function mergeMembers(cloud, local, mine) {
  const out = (Array.isArray(cloud) ? cloud : []).map((m) => ({ ...m }));
  for (const m of local) {
    const cur = out.find((x) => x.id === m.id);
    if (!cur) out.push({ ...m });
    else if (mine.includes(m.id)) cur.name = m.name;
  }
  return out.slice(0, MAX);
}

/** Guarda personas (y el nombre del grupo, si lo cambié) sin pisar lo que otros hayan añadido. */
export async function pushMembers(groupId, members, mine, name = null) {
  guard(); addRead(1); addWrite(1);
  const { doc, runTransaction } = await load();
  const ref = doc(db, 'groups', groupId);
  await runTransaction(db, async (t) => {
    const g = (await t.get(ref)).data();
    if (!g) return;
    t.update(ref, clean({ members: mergeMembers(g.members, members, mine), ...(name === null ? {} : { name }) }));
  });
}

/** Asocia mi cuenta a una persona del grupo (existente o nueva). `who`: asociaciones ya conocidas. */
export async function claim(groupId, uid, member, who = {}) {
  guard(); addRead(1); addWrite(1);
  const { doc, runTransaction } = await load();
  const ref = doc(db, 'groups', groupId);
  await runTransaction(db, async (t) => {
    const g = (await t.get(ref)).data();
    if (!g) return;
    const data = { members: mergeMembers(g.members, [member], [member.id]) };
    if (Array.isArray(g.uids)) data.who = { ...who, ...(g.who || {}), [uid]: member.id };
    t.update(ref, clean(data));
  });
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
  await updateDoc(doc(db, 'groups', groupId), { uids: arrayUnion(uid), joinKey: `${key}.${uid}` });
}

/** Grupos a los que ya pertenece esta cuenta (para recuperarlos solos en un móvil nuevo). */
export async function findMyGroups(uid) {
  guard(); addRead(2);
  const { collection, query, where, getDocs } = await load();
  const snap = await getDocs(query(collection(db, 'groups'), where('uids', 'array-contains', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Mis grupos guardados en mi cuenta (para verlos en cualquier dispositivo): { list: [{id, meId}], left: [id] }. */
export async function readIndex(uid) {
  guard(); addRead(1);
  const { doc, getDoc } = await load();
  const d = (await getDoc(doc(db, 'users', uid, 'meta', 'groups'))).data() || {};
  return { list: (Array.isArray(d.list) ? d.list : []).filter((x) => okId(x?.id)), left: (Array.isArray(d.left) ? d.left : []).filter(okId) };
}
export async function writeIndex(uid, list, left) {
  guard(); addWrite(1);
  const { doc, setDoc } = await load();
  await setDoc(doc(db, 'users', uid, 'meta', 'groups'), clean({ list, left }));
}

/** Descarga una vez los movimientos de un grupo. */
export async function fetchEntries(groupId) {
  guard();
  const { collection, getDocs } = await load();
  const snap = await getDocs(collection(db, 'groups', groupId, 'entries'));
  addRead(Math.max(1, snap.docs.length));
  return snap.docs.map((d) => d.data());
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
  let fromServer = false;
  // includeMetadataChanges: avisa también cuando la nube confirma la copia local sin cambios (si no, el LED se queda en ámbar).
  const stopE = onSnapshot(collection(db, 'groups', groupId, 'entries'), { includeMetadataChanges: true }, (snap) => {
    const rows = snap.docChanges().filter((c) => c.type !== 'removed').map((c) => c.doc.data());
    if (rows.length) addRead(rows.length);
    else if (!snap.metadata.fromCache && !fromServer) addRead(1);
    if (!snap.metadata.fromCache) fromServer = true;
    onStatus(snap.metadata.fromCache && !snap.metadata.hasPendingWrites ? 'cache' : 'ok');
    onEntries(rows);                         // también vacío: avisa de que ya llegó el primer estado de la nube
  }, (err) => onStatus(statusFor(err)));
  const stopG = onSnapshot(doc(db, 'groups', groupId), (snap) => {
    addRead(1);
    if (snap.exists()) onGroup(snap.data());
  }, (err) => onStatus(statusFor(err)));
  return () => { stopE(); stopG(); };
}
