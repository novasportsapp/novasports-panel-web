/**
 * «Agregar jugador» del Ranking NOVA (174): Nombre, Género y OVR. Mismas
 * reglas y mensajes que el backend (POST /admin/ranking-nova/players), para
 * avisar antes de enviar. La categoría sale del OVR, como para todos.
 */
import type { RankingNovaGender } from '@/types';

export const ADD_PLAYER_MESSAGES = {
  nameEmpty: 'Escribe el nombre del jugador',
  nameShort: 'El nombre tiene que tener al menos 2 letras',
  nameLong: 'El nombre puede tener hasta 120 caracteres',
  gender: 'Elige si es Hombre o Mujer',
  ovrEmpty: 'Escribe el OVR (un número del 1 al 99)',
  ovr: 'El OVR tiene que ser un número entero del 1 al 99',
} as const;

export type AddPlayerForm = { name: string; gender: '' | RankingNovaGender; ovr: string };
export type AddPlayerBody = { name: string; gender: RankingNovaGender; ovr: number };
export type AddPlayerErrors = Partial<Record<'name' | 'gender' | 'ovr', string>>;
export type AddPlayerResult = { ok: true; body: AddPlayerBody; errors?: undefined } | { ok: false; errors: AddPlayerErrors; body?: undefined };

export function validateAddPlayer(form: AddPlayerForm): AddPlayerResult {
  const M = ADD_PLAYER_MESSAGES;
  const errors: AddPlayerErrors = {};
  const name = form.name.replace(/\s+/g, ' ').trim();
  if (!name) errors.name = M.nameEmpty;
  else if ((name.match(/\p{L}/gu) ?? []).length < 2) errors.name = M.nameShort;
  else if (name.length > 120) errors.name = M.nameLong;

  if (form.gender !== 'male' && form.gender !== 'female') errors.gender = M.gender;

  const raw = form.ovr.trim();
  let ovr = NaN;
  if (!raw) errors.ovr = M.ovrEmpty;
  else if (!/^\d{1,2}$/.test(raw) || (ovr = Number(raw)) < 1 || ovr > 99) errors.ovr = M.ovr;

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, body: { name, gender: form.gender as RankingNovaGender, ovr } };
}

/** La pestaña del tablero donde aparece (Open de su rama). */
export function addPlayerBoardTab(gender: RankingNovaGender): 'male' | 'female' {
  return gender;
}

const BOARD: Record<RankingNovaGender, string> = { male: 'Hombres', female: 'Mujeres' };

export function addedPlayerText(name: string, gender: RankingNovaGender): string {
  return `Agregaste a ${name} al Ranking NOVA de ${BOARD[gender]}. Lo filtramos por su nombre.`;
}

/** Texto corto bajo el campo Nombre cuando el backend responde 409 (nombre repetido en la rama). */
export function nameTakenFieldText(gender: RankingNovaGender): string {
  return `Ya existe en ${BOARD[gender]}`;
}

/** Flechas en el selector Hombre / Mujer (radiogroup). null = la tecla no cambia nada. */
export function nextGender(current: '' | RankingNovaGender, key: string): RankingNovaGender | null {
  if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(key)) return null;
  if (!current) return 'male';
  return current === 'male' ? 'female' : 'male';
}

/** Confirmación de aprobar el reclamo de una ficha del Ranking NOVA creada en el panel. */
export function manualLinkConfirmText(l: {
  player_name: string;
  ranking_nova_ovr: number | null;
  athlete_name: string | null;
  /** 176 ronda 1. */
  origin?: 'panel' | 'torneos';
  requested_from?: 'app' | 'merge';
}): string {
  const ovr = l.ranking_nova_ovr;
  const who = l.athlete_name ? `la cuenta de ${l.athlete_name}` : 'la cuenta que la pidió';
  if (l.origin === 'torneos') {
    const base = `Se vinculará «${l.player_name}» (Ranking NOVA, de torneos) a ${who} y se juntará con la ficha con la que entró desde la app.`;
    return l.requested_from === 'merge' ? `${base} La cuenta no lo pidió: lo pediste al juntar; revisa su foto antes de aprobar.` : base;
  }
  // Ronda 2: también en fichas del panel, si el pedido nació al juntar se avisa.
  const aviso = l.requested_from === 'merge' ? ' La cuenta no lo pidió: lo pediste al juntar; revisa su foto antes de aprobar.' : '';
  if (ovr == null) return `Se vinculará «${l.player_name}» (Ranking NOVA) a ${who}.${aviso}`;
  return `Se vinculará «${l.player_name}» (Ranking NOVA, OVR ${ovr}) a ${who}. Si su OVR en la app es menor, sube a ${ovr}; si es mayor, se queda.${aviso}`;
}

/** Lo que agrega el aviso del recálculo: las fichas del panel no entran en sus totales. */
export function panelPlayersNote(n: number | null | undefined): string {
  if (!n) return '';
  return ` (+${n} ${n === 1 ? 'agregado' : 'agregados'} desde el panel)`;
}
