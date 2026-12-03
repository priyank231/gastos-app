// Invitaciones por enlace (lógica pura). El enlace lleva el grupo y, si es privado, una clave de invitación:
//   https://…/gastos-app/#unirse=<grupo>~<clave>
const ID = '[A-Za-z0-9-]{6,64}';
const LINK = new RegExp(`unirse=(${ID})(?:~(${ID}))?`);
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

export const newKey = () => globalThis.crypto.randomUUID();

export const inviteLink = (base, groupId, key = '') => `${String(base).split('#')[0]}#unirse=${groupId}${key ? `~${key}` : ''}`;

export const inviteMessage = (link, from) => `${from} te invita a compartir gastos. Abre este enlace y entra con tu cuenta:\n${link}`;

/** Acepta el enlace, el mensaje de WhatsApp entero o el código suelto. Devuelve { groupId, key } o null. */
export function parseInvite(text) {
  const s = String(text || '').replace(/%7E/gi, '~');
  const m = s.match(LINK);
  if (m) return { groupId: m[1], key: m[2] || '' };
  const u = s.match(UUID);
  return u ? { groupId: u[0], key: '' } : null;
}

/** Qué persona del grupo es esta cuenta: quien creó el grupo es la primera cuenta de `uids`. */
export function memberFor(group, uid) {
  const members = Array.isArray(group?.members) ? group.members : [];
  const first = Array.isArray(group?.uids) && group.uids[0] === uid;
  return members.find((m) => m && (first ? m.id === group.creator : m.id !== group.creator))?.id || '';
}
