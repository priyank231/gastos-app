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

const list = (v) => (Array.isArray(v) ? v : []);

/** Qué persona del grupo es esta cuenta ('' si aún no ha elegido). `who`: cuenta -> persona. */
export function memberFor(group, uid) {
  const members = list(group?.members), uids = list(group?.uids), who = group?.who || {};
  const exists = (id) => (members.some((m) => m && m.id === id) ? id : '');
  if (who[uid]) return exists(who[uid]);
  if (uids[0] === uid) return exists(group.creator);                                    // quien creó el grupo
  if (members.length === 2 && uids[1] === uid && !group.who) return members.find((m) => m && m.id !== group.creator)?.id || '';   // parejas de v27
  return '';
}

/** Personas del grupo que ya tienen una cuenta asociada. */
export function claimedIds(group) {
  const members = list(group?.members), uids = list(group?.uids);
  return [...new Set(uids.map((u) => memberFor(group, u)).filter((id) => members.some((m) => m.id === id)))];
}
