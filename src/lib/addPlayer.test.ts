/**
 * Run (no hay runner en el panel): npx tsx src/lib/addPlayer.test.ts
 *
 * Pedido de Juanmar (29-12): «desde admin quiero poder crear jugadores para que
 * estén en el ranking NOVA». Formulario: Nombre, Género (Hombre/Mujer) y OVR
 * (1–99). Mismas reglas y mensajes que el backend (POST /admin/ranking-nova/players).
 */
import assert from 'node:assert/strict';
import {
  addPlayerBoardTab, addedPlayerText, manualLinkConfirmText, nameTakenFieldText, nextGender, panelPlayersNote,
  validateAddPlayer, ADD_PLAYER_MESSAGES as M,
} from './addPlayer';

// Vacío: un mensaje por campo.
assert.deepEqual(validateAddPlayer({ name: '', gender: '', ovr: '' }), {
  ok: false,
  errors: { name: M.nameEmpty, gender: M.gender, ovr: M.ovrEmpty },
});
// Nombre.
assert.equal(validateAddPlayer({ name: '   ', gender: 'male', ovr: '50' }).errors?.name, M.nameEmpty);
assert.equal(validateAddPlayer({ name: 'A', gender: 'male', ovr: '50' }).errors?.name, M.nameShort);
assert.equal(validateAddPlayer({ name: '1234', gender: 'male', ovr: '50' }).errors?.name, M.nameShort);
assert.equal(validateAddPlayer({ name: 'x'.repeat(121), gender: 'male', ovr: '50' }).errors?.name, M.nameLong);
// OVR: entero del 1 al 99.
for (const ovr of ['0', '100', '70.5', '7a', '-3', ' ', '1e2']) {
  const r = validateAddPlayer({ name: 'Ana Gómez', gender: 'female', ovr });
  assert.equal(r.ok, false, ovr);
  assert.equal(r.errors?.ovr, ovr.trim() ? M.ovr : M.ovrEmpty, ovr);
}
// OK: el nombre sin espacios de más y el OVR como número.
assert.deepEqual(validateAddPlayer({ name: '  Ana   Gómez ', gender: 'female', ovr: ' 70 ' }), {
  ok: true,
  body: { name: 'Ana Gómez', gender: 'female', ovr: 70 },
});
assert.deepEqual(validateAddPlayer({ name: 'Ñandú Ü', gender: 'male', ovr: '1' }).body, { name: 'Ñandú Ü', gender: 'male', ovr: 1 });
assert.equal(validateAddPlayer({ name: 'Lu', gender: 'male', ovr: '99' }).ok, true);

// Mensajes en español neutro con tuteo (sin voseo).
for (const m of Object.values(M)) {
  assert.doesNotMatch(m, /\b(escribí|elegí|poné|tenés|podés|querés)\b/i, m);
}
assert.equal(M.nameEmpty, 'Escribe el nombre del jugador');
assert.equal(M.gender, 'Elige si es Hombre o Mujer');
assert.equal(M.ovr, 'El OVR tiene que ser un número entero del 1 al 99');

// Tablero que le toca y aviso.
assert.equal(addPlayerBoardTab('male'), 'male');
assert.equal(addPlayerBoardTab('female'), 'female');
assert.equal(addedPlayerText('Ana Gómez', 'female'), 'Agregaste a Ana Gómez al Ranking NOVA de Mujeres. Lo filtramos por su nombre.');
assert.equal(addedPlayerText('Beto Ruiz', 'male'), 'Agregaste a Beto Ruiz al Ranking NOVA de Hombres. Lo filtramos por su nombre.');

// Ronda 1 (M1): el 409 marca el campo Nombre.
assert.equal(nameTakenFieldText('female'), 'Ya existe en Mujeres');
assert.equal(nameTakenFieldText('male'), 'Ya existe en Hombres');

// Ronda 1 (M4): flechas en el selector de género.
assert.equal(nextGender('', 'ArrowRight'), 'male');
assert.equal(nextGender('male', 'ArrowRight'), 'female');
assert.equal(nextGender('female', 'ArrowRight'), 'male');
assert.equal(nextGender('male', 'ArrowLeft'), 'female');
assert.equal(nextGender('female', 'ArrowUp'), 'male');
assert.equal(nextGender('male', 'Enter'), null);

// Ronda 1 (I4): confirmación propia de un reclamo de ficha del panel.
assert.equal(
  manualLinkConfirmText({ player_name: 'Ana Gómez', ranking_nova_ovr: 70, athlete_name: 'Ana Rivas' }),
  'Se vinculará «Ana Gómez» (Ranking NOVA, OVR 70) a la cuenta de Ana Rivas. Si su OVR en la app es menor, sube a 70; si es mayor, se queda.',
);
assert.equal(
  manualLinkConfirmText({ player_name: 'Ana Gómez', ranking_nova_ovr: null, athlete_name: null }),
  'Se vinculará «Ana Gómez» (Ranking NOVA) a la cuenta que la pidió.',
);
// 176 ronda 2: ficha del panel pedida al juntar: también avisa que la cuenta no lo pidió.
assert.equal(
  manualLinkConfirmText({ player_name: 'Ana Gómez', ranking_nova_ovr: 70, athlete_name: 'Ana Rivas', origin: 'panel', requested_from: 'merge' }),
  'Se vinculará «Ana Gómez» (Ranking NOVA, OVR 70) a la cuenta de Ana Rivas. Si su OVR en la app es menor, sube a 70; si es mayor, se queda. La cuenta no lo pidió: lo pediste al juntar; revisa su foto antes de aprobar.',
);
// 176 ronda 1: ficha de torneos pedida al juntar con la que entró desde la app.
assert.equal(
  manualLinkConfirmText({ player_name: 'Ana Gomez', ranking_nova_ovr: 72, athlete_name: 'Ana Gómez Ruiz', origin: 'torneos', requested_from: 'merge' }),
  'Se vinculará «Ana Gomez» (Ranking NOVA, de torneos) a la cuenta de Ana Gómez Ruiz y se juntará con la ficha con la que entró desde la app. La cuenta no lo pidió: lo pediste al juntar; revisa su foto antes de aprobar.',
);

// Ronda 1 (M11): aviso del recálculo con las fichas del panel.
assert.equal(panelPlayersNote(0), '');
assert.equal(panelPlayersNote(1), ' (+1 agregado desde el panel)');
assert.equal(panelPlayersNote(3), ' (+3 agregados desde el panel)');
assert.equal(panelPlayersNote(undefined), '');

console.log('addPlayer.test.ts: OK');
