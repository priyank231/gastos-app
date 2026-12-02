// Copia en la nube de los datos del modo INDIVIDUAL, ligada a la cuenta: users/{uid}/...
//   users/{uid}/meta/info      { updated, n }          (n = número de trozos)
//   users/{uid}/chunks/{i}     { i, part }             (el JSON troceado: un documento admite ~1 MB)
import { getFirestoreKit } from './fb.js';

const CHUNK = 300_000;           // caracteres por trozo (con tildes caben de sobra bajo el límite de 1 MiB)

/** Trocea un texto en partes de tamaño fijo. */
export function splitChunks(text, size = CHUNK) {
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out.length ? out : [''];
}
export const joinChunks = (parts) => parts.join('');

export async function getMeta(uid) {
  const { lib, db } = await getFirestoreKit();
  const snap = await lib.getDoc(lib.doc(db, 'users', uid, 'meta', 'info'));
  return snap.exists() ? snap.data() : null;
}

/** Sube el JSON completo. Escribe los trozos y, al final, la meta (así nadie lee una copia a medias). */
export async function upload(uid, json, updated) {
  const { lib, db } = await getFirestoreKit();
  const parts = splitChunks(json);
  const batch = lib.writeBatch(db);
  parts.forEach((part, i) => batch.set(lib.doc(db, 'users', uid, 'chunks', String(i)), { i, part }));
  batch.set(lib.doc(db, 'users', uid, 'meta', 'info'), { updated, n: parts.length });
  await batch.commit();
}

export async function download(uid, n) {
  const { lib, db } = await getFirestoreKit();
  const parts = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const s = await lib.getDoc(lib.doc(db, 'users', uid, 'chunks', String(i)));
    if (!s.exists()) throw new Error('La copia de la nube está incompleta');
    return s.data().part;
  }));
  return joinChunks(parts);
}

/** Escucha la meta (para enterarse de cambios hechos desde otro móvil de la misma cuenta). */
export async function watch(uid, cb, onError = () => {}) {
  const { lib, db } = await getFirestoreKit();
  return lib.onSnapshot(lib.doc(db, 'users', uid, 'meta', 'info'), (s) => cb(s.exists() ? s.data() : null), onError);
}
