// Arranque común de Firebase (carga perezosa: la app abre aunque no haya conexión).
// La apiKey web de Firebase NO es secreta: la protección real son las reglas de Firestore (firestore.rules).
export const SDK = 'https://www.gstatic.com/firebasejs/12.12.1/';
// Clave pública de Web Push (Firebase › Cloud Messaging › Certificados web push). Vacía = la clave por defecto de Firebase.
export const VAPID_KEY = '';
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCH__BgTsHWGGs0aUNXr_H-9NfDlcV4bgg',
  authDomain: 'gastos-pareja-42b1f.firebaseapp.com',
  projectId: 'gastos-pareja-42b1f',
  storageBucket: 'gastos-pareja-42b1f.firebasestorage.app',
  messagingSenderId: '501876211542',
  appId: '1:501876211542:web:1ae473faa644b93f0020f7',
};

let appP = null, authP = null, fsP = null;

export function getApp() {
  appP ||= import(`${SDK}firebase-app.js`).then((m) => m.initializeApp(FIREBASE_CONFIG));
  return appP;
}

/** { lib, auth } con el módulo de autenticación ya cargado. */
export function getAuthKit() {
  authP ||= (async () => {
    const [app, lib] = await Promise.all([getApp(), import(`${SDK}firebase-auth.js`)]);
    return { lib, auth: lib.getAuth(app) };
  })();
  return authP;
}

/** { lib, db }. Carga antes la autenticación para que cada petición lleve la sesión y espera a restaurarla. */
export function getFirestoreKit() {
  fsP ||= (async () => {
    const [app, kit, lib] = await Promise.all([getApp(), getAuthKit(), import(`${SDK}firebase-firestore.js`)]);
    await kit.auth.authStateReady?.();
    let db;
    try {          // copia local en el móvil: al abrir solo se descargan los cambios (ahorra lecturas) y las escrituras sin conexión no se pierden
      db = lib.initializeFirestore(app, { localCache: lib.persistentLocalCache({ tabManager: lib.persistentMultipleTabManager() }) });
    } catch { db = lib.getFirestore(app); }
    return { lib, db };
  })();
  return fsP;
}
