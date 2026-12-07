// Sincronización de LISTAS con Firestore (carga perezosa).
//   Mis listas:          users/{uid}/lists/{id}
//   Listas de un grupo:  groups/{groupId}/lists/{id}     (las reglas exigen ser miembro del grupo)
// Cada documento es una lista o un producto (ver lists.js). La copia local del SDK guarda lo escrito sin conexión.
import { getFirestoreKit } from './fb.js';
import { guard, addRead, addWrite, statusFor } from './quota.js';

const clean = (o) => JSON.parse(JSON.stringify(o));
const path = (space, uid) => (space === 'me' ? ['users', uid, 'lists'] : ['groups', space.slice(2), 'lists']);

/**
 * Sube documentos y devuelve los ids subidos. Los que fallan (sin red, reglas sin publicar) se quedan pendientes
 * para reintentar; si fallan todos, se lanza el error para mostrarlo.
 */
export async function pushDocs(space, uid, docs) {
  if (!docs.length) return [];
  guard();
  const { lib, db } = await getFirestoreKit();
  addWrite(docs.length);
  const done = [];
  let fatal = null;
  await Promise.all(docs.map((d) => lib.setDoc(lib.doc(db, ...path(space, uid), d.id), clean(d))
    .then(() => done.push(d.id))
    .catch((err) => { fatal = err; })));
  if (fatal && !done.length) throw fatal;
  return done;
}

/** Escucha un espacio. onDocs(array crudo), onStatus('ok'|'cache'|'error'|'paused'). Devuelve la función para parar. */
export async function listenDocs(space, uid, { onDocs, onStatus }) {
  guard();
  const { lib, db } = await getFirestoreKit();
  let fromServer = false;
  // includeMetadataChanges: sin esto, cuando la nube confirma la copia local SIN cambios no llega aviso y el LED se queda en ámbar.
  return lib.onSnapshot(lib.collection(db, ...path(space, uid)), { includeMetadataChanges: true }, (snap) => {
    const rows = snap.docChanges().filter((c) => c.type !== 'removed').map((c) => c.doc.data());
    if (rows.length) addRead(rows.length);
    else if (!snap.metadata.fromCache && !fromServer) addRead(1);
    if (!snap.metadata.fromCache) fromServer = true;
    onStatus(snap.metadata.fromCache && !snap.metadata.hasPendingWrites ? 'cache' : 'ok');
    onDocs(rows);
  }, (err) => onStatus(statusFor(err)));
}
