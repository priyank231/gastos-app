// Sincronización en tiempo real del modo COMPARTIDO con Firebase Firestore (carga perezosa).
// Estructura: groups/{groupId} { members, creator } y groups/{groupId}/entries/{id} = movimiento.
// La app sigue funcionando sin conexión: los datos viven en el móvil y esto solo los iguala.

const SDK = 'https://www.gstatic.com/firebasejs/12.12.1/';
// La apiKey web de Firebase NO es secreta: la protección real son las reglas de Firestore (ver README).
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCH__BgTsHWGGs0aUNXr_H-9NfDlcV4bgg',
  authDomain: 'gastos-pareja-42b1f.firebaseapp.com',
  projectId: 'gastos-pareja-42b1f',
  storageBucket: 'gastos-pareja-42b1f.firebasestorage.app',
  messagingSenderId: '501876211542',
  appId: '1:501876211542:web:1ae473faa644b93f0020f7',
};

let lib = null, db = null;
async function load() {
  if (lib) return lib;
  const [{ initializeApp }, fs] = await Promise.all([import(`${SDK}firebase-app.js`), import(`${SDK}firebase-firestore.js`)]);
  db = fs.getFirestore(initializeApp(FIREBASE_CONFIG));
  lib = fs;
  return lib;
}

const okId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64 && !id.includes('/');
const clean = (o) => JSON.parse(JSON.stringify(o));

/** Datos del grupo (para unirse con un código). null si no existe. */
export async function fetchGroup(groupId) {
  if (!okId(groupId)) return null;
  const { doc, getDoc } = await load();
  const snap = await getDoc(doc(db, 'groups', groupId));
  return snap.exists() ? snap.data() : null;
}

/** Crea el documento del grupo si aún no existe (así `creator` no se pisa entre móviles). */
export async function ensureGroup(groupId, members, creator) {
  if (!okId(groupId)) return;
  const { doc, getDoc, setDoc } = await load();
  const ref = doc(db, 'groups', groupId);
  if (!(await getDoc(ref)).exists()) await setDoc(ref, clean({ members, creator }));
}

export async function pushMembers(groupId, members) {
  const { doc, setDoc } = await load();
  await setDoc(doc(db, 'groups', groupId), clean({ members }), { merge: true });
}

/**
 * Sube movimientos uno a uno. Las reglas rechazan (permission-denied) una versión más antigua que la de la nube:
 * eso cuenta como "ya sincronizado" (la versión nueva llegará por la escucha). Devuelve los ids resueltos.
 * Cualquier otro fallo (red, reglas sin publicar) se relanza para reintentar más tarde.
 */
export async function pushEntries(groupId, entries) {
  const { doc, setDoc } = await load();
  const list = entries.filter((e) => okId(e.id));
  const done = [];
  let fatal = null;
  await Promise.all(list.map((e) => setDoc(doc(db, 'groups', groupId, 'entries', e.id), clean(e))
    .then(() => done.push(e.id))
    .catch((err) => { if (err?.code === 'permission-denied') done.push(e.id); else fatal = err; })));
  if (fatal && !done.length) throw fatal;
  return done;
}

/**
 * Escucha cambios remotos. onEntries(array de objetos crudos), onMembers(array), onStatus('ok'|'error').
 * Devuelve una función para parar.
 */
export async function listen(groupId, { onEntries, onMembers, onStatus }) {
  const { doc, collection, onSnapshot } = await load();
  const stopE = onSnapshot(collection(db, 'groups', groupId, 'entries'), (snap) => {
    const rows = snap.docChanges().filter((c) => c.type !== 'removed').map((c) => c.doc.data());
    onStatus(snap.metadata.fromCache && !snap.metadata.hasPendingWrites ? 'cache' : 'ok');
    onEntries(rows);                         // también vacío: avisa de que ya llegó el primer estado de la nube
  }, () => onStatus('error'));
  const stopG = onSnapshot(doc(db, 'groups', groupId), (snap) => {
    const m = snap.exists() ? snap.data().members : null;
    if (Array.isArray(m)) onMembers(m);
  }, () => onStatus('error'));
  return () => { stopE(); stopG(); };
}
