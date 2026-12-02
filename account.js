// Cuentas de usuario (correo + contraseña) con Firebase Authentication.
import { getAuthKit } from './fb.js';

const MSG = {
  'auth/invalid-email': 'El correo no es válido.',
  'auth/missing-email': 'Escribe tu correo.',
  'auth/email-already-in-use': 'Ese correo ya tiene cuenta. Pulsa «Ya tengo cuenta» para entrar.',
  'auth/weak-password': 'La contraseña es muy corta (mínimo 6 caracteres).',
  'auth/missing-password': 'Escribe tu contraseña.',
  'auth/invalid-credential': 'Correo o contraseña incorrectos.',
  'auth/wrong-password': 'Correo o contraseña incorrectos.',
  'auth/user-not-found': 'Correo o contraseña incorrectos.',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
  'auth/network-request-failed': 'Sin conexión. Comprueba tu internet.',
  'auth/operation-not-allowed': 'El acceso con correo no está activado en Firebase (Authentication → Método de acceso).',
};
/** Texto en castellano para un error de Firebase Auth. */
export const errMsg = (err) => MSG[err?.code] || 'No se pudo completar. Inténtalo de nuevo.';

export async function signUp(name, email, pass) {
  const { lib, auth } = await getAuthKit();
  const cred = await lib.createUserWithEmailAndPassword(auth, email, pass);
  await lib.updateProfile(cred.user, { displayName: name }).catch(() => {});
  await lib.sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}
export async function signIn(email, pass) {
  const { lib, auth } = await getAuthKit();
  return (await lib.signInWithEmailAndPassword(auth, email, pass)).user;
}
export async function signOut() {
  const { lib, auth } = await getAuthKit();
  await lib.signOut(auth);
}
export async function resetPassword(email) {
  const { lib, auth } = await getAuthKit();
  await lib.sendPasswordResetEmail(auth, email);
}
export async function resendVerification() {
  const { lib, auth } = await getAuthKit();
  if (auth.currentUser) await lib.sendEmailVerification(auth.currentUser);
}
/** Recarga el usuario y su token (tras verificar el correo). Devuelve el usuario actualizado o null. */
export async function refreshUser() {
  const { auth } = await getAuthKit();
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}
/** Avisa del usuario actual (null si no hay sesión). Devuelve la función para dejar de escuchar. */
export async function onUser(cb) {
  const { lib, auth } = await getAuthKit();
  return lib.onAuthStateChanged(auth, cb);
}
