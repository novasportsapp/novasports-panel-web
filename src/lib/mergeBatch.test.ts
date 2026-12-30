/**
 * Run (no hay runner en el panel): npx tsx src/lib/mergeBatch.test.ts
 * Juntar jugadores: cuál queda por defecto y el envío de varios pares en tandas.
 */
import assert from 'node:assert/strict';
import {
  MERGE_BATCH_MAX, NOT_SENT, SKIPPED_IN_BATCH, batchSummaryText, defaultKeep, finalOvr, nameWords, pairFor, pairsToRetry,
  appRaiseFailedText, groupSkips, orderLikeList, playersInSeveralPairs, predictSkips, runMergeBatch,
  type MergeBatchResponse, type MergePair,
} from './mergeBatch';

const side = (id: string, name: string | null, ovr: number | null) => ({ id, name, ovr });
const P0 = (s: string, t: string): MergePair => ({ source_id: s, target_id: t });

// --- nombre más completo ---
assert.equal(nameWords('  María José   Pérez '), 3);
assert.equal(nameWords(null), 0);
assert.equal(nameWords(''), 0);

// más palabras gana aunque tenga menos OVR
assert.equal(defaultKeep({ a: side('a', 'Juan Pérez', 80), b: side('b', 'Juan Carlos Pérez', 60) }), 'b');
assert.equal(defaultKeep({ a: side('a', 'Juan Carlos Pérez', 60), b: side('b', 'Juan Pérez', 80) }), 'a');
// empate de palabras → OVR más alto
assert.equal(defaultKeep({ a: side('a', 'Juan Pérez', 60), b: side('b', 'Juan Perez', 74) }), 'b');
// sin OVR cuenta como el más bajo
assert.equal(defaultKeep({ a: side('a', 'Juan Pérez', null), b: side('b', 'Juan Perez', 10) }), 'b');
// empate total → a
assert.equal(defaultKeep({ a: side('a', 'Juan Pérez', 70), b: side('b', 'Juan Perez', 70) }), 'a');
assert.equal(defaultKeep({ a: side('a', null, null), b: side('b', null, null) }), 'a');
// 176: la que entró desde la app nunca queda por defecto si la otra no entró desde la app
assert.equal(defaultKeep({ a: { ...side('a', 'Juan Carlos Pérez', 80), from_app: true }, b: side('b', 'Juan Pérez', 40) }), 'b');
assert.equal(defaultKeep({ a: side('a', 'Juan Pérez', 40), b: { ...side('b', 'Juan Carlos Pérez', 80), from_app: true } }), 'a');
// las dos desde la app → reglas de siempre
assert.equal(defaultKeep({ a: { ...side('a', 'Juan Pérez', 40), from_app: true }, b: { ...side('b', 'Juan Carlos Pérez', 80), from_app: true } }), 'b');

// el par: el que se une (source) entra en el que queda (target)
const c = { a: side('a', 'Ana', 50), b: side('b', 'Ana Lucía', 40) };
assert.deepEqual(pairFor(c, 'b'), { source_id: 'a', target_id: 'b' });
assert.deepEqual(pairFor(c, 'a'), { source_id: 'b', target_id: 'a' });

// jugadores en más de un par
assert.deepEqual(
  [...playersInSeveralPairs([{ source_id: 'a', target_id: 'b' }, { source_id: 'c', target_id: 'b' }, { source_id: 'd', target_id: 'e' }])],
  ['b'],
);

// --- OVR final: el más alto de los dos ---
{
  const x = { a: side('a', 'Juan Pérez', 62), b: side('b', 'Juan Carlos Pérez Mora', 58) };
  assert.deepEqual(finalOvr(x, 'b'), { ovr: 62, from: 58, raised: true });
  assert.deepEqual(finalOvr(x, 'a'), { ovr: 62, from: 62, raised: false });
  // el que queda sin OVR: sube desde nada
  assert.deepEqual(finalOvr({ a: side('a', 'A', null), b: side('b', 'B', 40) }, 'a'), { ovr: 40, from: null, raised: true });
  // ninguno con OVR
  assert.deepEqual(finalOvr({ a: side('a', 'A', null), b: side('b', 'B', null) }, 'a'), { ovr: null, from: null, raised: false });
  // empate
  assert.deepEqual(finalOvr({ a: side('a', 'A', 70), b: side('b', 'B', 70) }, 'b'), { ovr: 70, from: 70, raised: false });
}

// --- saltos que ya se saben antes de mandar ---
{
  // Diana M. (b3) se une en el par 0; el par 1 la vuelve a usar → se salta por el par 0
  assert.deepEqual(predictSkips([P0('b3', 'a3'), P0('b3', 'c3')]), [null, 0]);
  // A→B y luego B→C: no se salta nada
  assert.deepEqual(predictSkips([P0('A', 'B'), P0('B', 'C')]), [null, null]);
  // B→C y luego A→B: se salta el segundo por el primero
  assert.deepEqual(predictSkips([P0('B', 'C'), P0('A', 'B')]), [null, 0]);
  // un par saltado no hace saltar a otros
  assert.deepEqual(predictSkips([P0('x', 'y'), P0('x', 'z'), P0('z', 'w')]), [null, 0, null]);
  // mismo destino en varios pares: todos se juntan
  assert.deepEqual(predictSkips([P0('a', 'b'), P0('c', 'b')]), [null, null]);
}

// --- orden del lote: como aparecen en la lista, no en el orden en que se marcaron ---
{
  const list = ['p1', 'p2', 'p3', 'p4'].map((id) => ({ id }));
  const key = (x: { id: string }) => x.id;
  assert.deepEqual(orderLikeList([{ id: 'p3' }, { id: 'p1' }, { id: 'p4' }], list, key).map(key), ['p1', 'p3', 'p4']);
  // los que ya no están en la lista van al final, en el orden en que llegaron
  assert.deepEqual(orderLikeList([{ id: 'zz' }, { id: 'p2' }, { id: 'yy' }], list, key).map(key), ['p2', 'zz', 'yy']);
  assert.deepEqual(orderLikeList([], list, key), []);
}

// --- un solo aviso por jugador aunque esté en varios pares saltados ---
{
  // b3 se une en el par 0; los pares 1 y 2 lo vuelven a usar
  const g = groupSkips([P0('b3', 'a3'), P0('b3', 'c3'), P0('d3', 'b3'), P0('x', 'y')]);
  assert.deepEqual(g, [{ gone: 'b3', keeper: 'a3', j: 0, skipped: [1, 2], others: ['c3', 'd3'], count: 3 }]);
  assert.deepEqual(groupSkips([P0('a', 'b'), P0('c', 'b')]), []);
}

// --- aviso cuando no se pudo subir la cuenta ---
assert.equal(appRaiseFailedText('Juan Pérez', 58, 62), 'La cuenta de Juan Pérez sigue con OVR 58. Súbela a 62 desde Usuarios.');
assert.equal(appRaiseFailedText('Juan Pérez', null, 62), 'La cuenta de Juan Pérez no subió de OVR. Súbela a 62 desde Usuarios.');
// si ya estaba en ese OVR (o más), no se pide subirla a un número que no sube
assert.equal(appRaiseFailedText('Luis Andrade', 74, 74), 'No se pudo actualizar la cuenta de Luis Andrade. Revisa su OVR desde Usuarios.');
assert.equal(appRaiseFailedText('Luis Andrade', 70, null), 'No se pudo actualizar la cuenta de Luis Andrade. Revisa su OVR desde Usuarios.');

// --- envío en tandas ---
/** Backend falso con la misma regla que merge-batch: dentro de la solicitud, salta si ya se unió. */
function fakeBackend(fail: Set<string> = new Set()) {
  const calls: MergePair[][] = [];
  const gone = new Set<string>();
  const send = async (chunk: MergePair[]): Promise<MergeBatchResponse> => {
    calls.push(chunk);
    const unidos = new Set<string>();
    const results = chunk.map((p) => {
      if (unidos.has(p.source_id) || unidos.has(p.target_id)) return { ...p, status: 'skipped' as const, message: SKIPPED_IN_BATCH };
      if (gone.has(p.source_id) || gone.has(p.target_id)) return { ...p, status: 'failed' as const, message: 'Jugador no encontrado' };
      if (fail.has(p.source_id)) return { ...p, status: 'failed' as const, message: 'Jugador no encontrado' };
      unidos.add(p.source_id); gone.add(p.source_id);
      return { ...p, status: 'merged' as const, player_id: p.target_id };
    });
    const n = (s: string) => results.filter((r) => r.status === s).length;
    return { results, merged: n('merged'), skipped: n('skipped'), failed: n('failed') };
  };
  return { send, calls };
}

const P = (s: string, t: string): MergePair => ({ source_id: s, target_id: t });

(async () => {
  // 7 pares en tandas de 3: 3 solicitudes, avance 0,3,6,7, todo juntado
  {
    const be = fakeBackend();
    const progress: number[] = [];
    const pairs = [P('s1', 't1'), P('s2', 't2'), P('s3', 't3'), P('s4', 't4'), P('s5', 't5'), P('s6', 't6'), P('s7', 't7')];
    const r = await runMergeBatch(pairs, be.send, (d) => progress.push(d), 3);
    assert.equal(be.calls.length, 3);
    assert.deepEqual(be.calls.map((x) => x.length), [3, 3, 1]);
    assert.deepEqual(progress, [0, 3, 6, 7]);
    assert.equal(r.merged, 7);
    assert.deepEqual(r.results.map((x) => x.source_id), pairs.map((p) => p.source_id));
  }

  // un jugador unido en una tanda anterior: el par de una tanda posterior se salta sin mandarlo
  {
    const be = fakeBackend();
    const pairs = [P('x', 'y'), P('s2', 't2'), P('x', 'z'), P('w', 'x')];
    const r = await runMergeBatch(pairs, be.send, undefined, 2);
    assert.deepEqual(r.results.map((x) => x.status), ['merged', 'merged', 'skipped', 'skipped']);
    assert.equal(r.results[2].message, SKIPPED_IN_BATCH);
    assert.equal(be.calls.length, 1, 'la segunda tanda no tenía nada que mandar');
    // cadena válida: A→B y luego B queda como destino de C → sí se manda
    const be2 = fakeBackend();
    const r2 = await runMergeBatch([P('a', 'b'), P('c', 'b')], be2.send, undefined, 1);
    assert.deepEqual(r2.results.map((x) => x.status), ['merged', 'merged']);
  }

  // dentro de una misma tanda la regla la aplica el backend
  {
    const be = fakeBackend();
    const r = await runMergeBatch([P('x', 'y'), P('x', 'z')], be.send, undefined, 5);
    assert.deepEqual(r.results.map((x) => x.status), ['merged', 'skipped']);
  }

  // un par que falla no corta el lote, y no cuenta como unido
  {
    const be = fakeBackend(new Set(['s1']));
    const r = await runMergeBatch([P('s1', 't1'), P('s1', 't9'), P('s2', 't2')], be.send, undefined, 1);
    assert.deepEqual(r.results.map((x) => x.status), ['failed', 'failed', 'merged']);
    assert.equal(r.failed, 2);
    assert.equal(be.calls.length, 3);
  }

  // una tanda que falla entera: sus pares con error, los siguientes no se mandan
  {
    let n = 0;
    const be = fakeBackend();
    const send = async (chunk: MergePair[]) => {
      n++;
      if (n === 2) throw new Error('Demasiadas solicitudes, intenta en un momento.');
      return be.send(chunk);
    };
    const progress: number[] = [];
    const r = await runMergeBatch([P('a', 'b'), P('c', 'd'), P('e', 'f'), P('g', 'h'), P('i', 'j')], send, (d) => progress.push(d), 2);
    assert.deepEqual(r.results.map((x) => x.status), ['merged', 'merged', 'failed', 'failed', 'skipped']);
    assert.deepEqual(r.results.map((x) => x.outcome), [undefined, undefined, 'unconfirmed', 'unconfirmed', 'not_sent']);
    assert.equal(r.results[2].message, 'Sin confirmar');
    assert.equal(r.results[4].message, NOT_SENT);
    assert.equal(r.batchError, 'Demasiadas solicitudes, intenta en un momento.');
    // se reintentan los que no se sabe y los que no se mandaron, no los juntados
    assert.deepEqual(pairsToRetry(r), [P('e', 'f'), P('g', 'h'), P('i', 'j')]);
    assert.equal(batchSummaryText(r), '2 pares juntados · 2 sin confirmar · 1 sin enviar');
    assert.equal(n, 2);
    assert.deepEqual(progress, [0, 2, 4, 5]);
    assert.deepEqual({ m: r.merged, s: r.skipped, f: r.failed }, { m: 2, s: 1, f: 2 });
  }

  // respuesta en otro orden: se empareja por ids; si falta, error claro
  {
    const send = async (chunk: MergePair[]): Promise<MergeBatchResponse> => ({
      results: [{ ...chunk[1], status: 'merged' }], merged: 1, skipped: 0, failed: 0,
    });
    const r = await runMergeBatch([P('a', 'b'), P('c', 'd')], send, undefined, 5);
    assert.deepEqual(r.results.map((x) => x.status), ['failed', 'merged']);
    assert.equal(r.results[1].source_id, 'c');
  }

  // juntado con aviso (no se pudo subir la cuenta): sigue siendo juntado, cuenta como aviso
  {
    const send = async (chunk: MergePair[]): Promise<MergeBatchResponse> => ({
      results: [
        { ...chunk[0], status: 'merged', player_id: chunk[0].target_id, app_ovr: { status: 'raised', athlete_id: 'x', before: 48, after: 74 } },
        { ...chunk[1], status: 'merged', player_id: chunk[1].target_id, app_ovr: { status: 'failed', message: 'Sin conexión con la app' },
          message: 'Se juntaron, pero no se pudo subir el OVR de la cuenta: Sin conexión con la app' },
      ],
      merged: 2, skipped: 0, failed: 0,
    });
    const r = await runMergeBatch([P('a', 'b'), P('c', 'd')], send);
    assert.equal(r.merged, 2);
    assert.equal(r.warned, 1);
    assert.equal(r.batchError, undefined);
    assert.deepEqual(r.results[0].app_ovr, { status: 'raised', athlete_id: 'x', before: 48, after: 74 });
    assert.match(r.results[1].message!, /no se pudo subir el OVR de la cuenta/);
    assert.deepEqual(pairsToRetry(r), []);
  }

  // cadenas entre tandas distintas (misma regla que el backend)
  {
    // A→B y luego B→C: los dos se juntan
    const be = fakeBackend();
    const r = await runMergeBatch([P('A', 'B'), P('B', 'C')], be.send, undefined, 1);
    assert.deepEqual(r.results.map((x) => x.status), ['merged', 'merged']);
    assert.equal(be.calls.length, 2);
    // B→C y luego A→B: B ya no existe, el segundo se salta sin mandarlo
    const be2 = fakeBackend();
    const r2 = await runMergeBatch([P('B', 'C'), P('A', 'B')], be2.send, undefined, 1);
    assert.deepEqual(r2.results.map((x) => x.status), ['merged', 'skipped']);
    assert.equal(r2.results[1].message, SKIPPED_IN_BATCH);
    assert.equal(be2.calls.length, 1);
  }

  // el tope por solicitud es el del backend (10)
  {
    assert.equal(MERGE_BATCH_MAX, 10);
    const be = fakeBackend();
    const pairs = Array.from({ length: 23 }, (_, i) => P('s' + i, 't' + i));
    await runMergeBatch(pairs, be.send, undefined, 50);
    assert.ok(be.calls.every((c) => c.length <= 10));
  }

  // textos
  assert.equal(batchSummaryText({ merged: 1, skipped: 0, failed: 0, warned: 0 }), '1 par juntado');
  assert.equal(batchSummaryText({ merged: 3, skipped: 1, failed: 2, warned: 0 }), '3 pares juntados · 1 saltado · 2 con error');
  assert.equal(batchSummaryText({ merged: 3, skipped: 0, failed: 0, warned: 1 }), '3 pares juntados (1 con aviso)');

  console.log('mergeBatch: OK');
})().catch((e) => { console.error(e); process.exit(1); });
