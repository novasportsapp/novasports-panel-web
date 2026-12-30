/**
 * Juntar jugadores del Ranking NOVA (posibles repetidos): cuál queda por defecto
 * y el envío de varios pares en tandas, con el resumen por par.
 */

/** `from_app` (176): la ficha la creó la app sola al registrarse; nunca manda sobre una de torneos o del panel. */
export type MergeSide = { id: string; name: string | null; ovr: number | null; from_app?: boolean };
export type MergeCandidateLike = { a: MergeSide; b: MergeSide };
export type MergeKeep = 'a' | 'b';

export type MergePair = { source_id: string; target_id: string };
export type MergeStatus = 'merged' | 'skipped' | 'failed';
/** Qué pasó con el OVR de la cuenta de la app al juntar (si el que queda tiene cuenta). */
export type MergeAppOvr =
  | { status: 'raised'; athlete_id: string; before: number | null; after: number }
  | { status: 'failed'; message: string };
export type MergePairResult = MergePair & {
  status: MergeStatus;
  player_id?: string;
  /** En 'merged' es un aviso (no se pudo subir la cuenta); en 'skipped' y 'failed', el motivo. */
  message?: string;
  app_ovr?: MergeAppOvr;
  /** Solo del panel: la tanda falló entera ('unconfirmed') o no se mandó por eso ('not_sent'). */
  outcome?: 'unconfirmed' | 'not_sent';
};
export type MergeBatchResponse = { results: MergePairResult[]; merged: number; skipped: number; failed: number };
export type MergeBatchSummary = MergeBatchResponse & {
  /** Juntados con aviso (por ejemplo, no se pudo subir el OVR de la cuenta). */
  warned: number;
  /** Motivo si una tanda falló entera (red, sesión, límite, error del servidor). */
  batchError?: string;
};

/** Pares por solicitud: cada junte recalcula el Ranking NOVA, así se ve el avance y ninguna solicitud dura demasiado. */
export const MERGE_CHUNK_SIZE = 5;
/** Lo máximo que acepta POST /admin/ranking-nova/merge-batch por solicitud. */
export const MERGE_BATCH_MAX = 10;

export const SKIPPED_IN_BATCH = 'Ya se juntó en este lote';
export const NOT_SENT = 'No se envió';
export const UNCONFIRMED = 'Sin confirmar';

export const candidateKey = (c: MergeCandidateLike) => `${c.a.id}|${c.b.id}`;

/** Palabras del nombre ("María José  Pérez" → 3). */
export function nameWords(name: string | null | undefined): number {
  return (name ?? '').trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Cuál queda por defecto: si solo una entró desde la app, queda la otra (la de
 * torneos o del panel manda); si no, el de nombre más completo (más palabras);
 * si empatan, el de OVR más alto; si también empatan, `a`.
 */
export function defaultKeep(c: MergeCandidateLike): MergeKeep {
  const appA = c.a.from_app === true;
  const appB = c.b.from_app === true;
  if (appA !== appB) return appA ? 'b' : 'a';
  const wa = nameWords(c.a.name);
  const wb = nameWords(c.b.name);
  if (wa !== wb) return wa > wb ? 'a' : 'b';
  const oa = c.a.ovr ?? -1;
  const ob = c.b.ovr ?? -1;
  if (oa !== ob) return oa > ob ? 'a' : 'b';
  return 'a';
}

export function stayAndGo<C extends MergeCandidateLike>(c: C, keep: MergeKeep): { stays: C['a']; goes: C['a'] } {
  return keep === 'a' ? { stays: c.a, goes: c.b } : { stays: c.b, goes: c.a };
}

/** El par que se manda: el que se une (source) entra en el que queda (target). */
export function pairFor(c: MergeCandidateLike, keep: MergeKeep): MergePair {
  const { stays, goes } = stayAndGo(c, keep);
  return { source_id: goes.id, target_id: stays.id };
}

/** OVR con el que queda: el más alto de los dos. `from` es el que tenía el que queda. */
export function finalOvr(c: MergeCandidateLike, keep: MergeKeep): { ovr: number | null; from: number | null; raised: boolean } {
  const { stays } = stayAndGo(c, keep);
  const vals = [c.a.ovr, c.b.ovr].filter((v): v is number => v != null);
  const ovr = vals.length ? Math.max(...vals) : null;
  return { ovr, from: stays.ovr, raised: ovr != null && (stays.ovr == null || ovr > stays.ovr) };
}

/**
 * Pares que se van a saltar si todo sale bien, con la misma regla que el lote:
 * un par se salta si uno de sus jugadores ya se unió a otro en un par anterior.
 * Para cada par, el índice del par que lo hace saltar (o null).
 */
export function predictSkips(pairs: MergePair[]): (number | null)[] {
  const unidoEn = new Map<string, number>(); // jugador que se une → en qué par
  return pairs.map((p, i) => {
    const por = unidoEn.get(p.source_id) ?? unidoEn.get(p.target_id);
    if (por !== undefined) return por;
    unidoEn.set(p.source_id, i);
    return null;
  });
}

/**
 * Un aviso por jugador que se une en un par y vuelve a aparecer en otros que por
 * eso se saltan: en qué par se une (`j`), con quién (`keeper`), qué pares se
 * saltan y con quiénes habría que juntarlo después (`others`).
 */
export function groupSkips(pairs: MergePair[]): {
  gone: string; keeper: string; j: number; skipped: number[]; others: string[]; count: number;
}[] {
  const skips = predictSkips(pairs);
  const groups = new Map<number, { gone: string; keeper: string; j: number; skipped: number[]; others: string[]; count: number }>();
  skips.forEach((j, i) => {
    if (j == null) return;
    const gone = pairs[j].source_id;
    let g = groups.get(j);
    if (!g) {
      g = { gone, keeper: pairs[j].target_id, j, skipped: [], others: [], count: 0 };
      g.count = pairs.filter((p) => p.source_id === gone || p.target_id === gone).length;
      groups.set(j, g);
    }
    g.skipped.push(i);
    const other = pairs[i].source_id === gone ? pairs[i].target_id : pairs[i].source_id;
    if (!g.others.includes(other)) g.others.push(other);
  });
  return [...groups.values()].sort((a, b) => a.j - b.j);
}

/** Los elegidos en el orden en que aparecen en la lista; los que ya no están, al final. */
export function orderLikeList<T>(chosen: T[], list: T[], key: (x: T) => string): T[] {
  const pos = new Map(list.map((x, i) => [key(x), i]));
  return chosen
    .map((x, i) => ({ x, i, p: pos.get(key(x)) ?? Number.POSITIVE_INFINITY }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map(({ x }) => x);
}

/** Paso siguiente cuando el junte salió bien pero no se pudo subir el OVR de la cuenta de la app. */
export function appRaiseFailedText(name: string, before: number | null, target: number | null): string {
  if (target == null || (before != null && Math.round(before) >= Math.round(target))) {
    return `No se pudo actualizar la cuenta de ${name}. Revisa su OVR desde Usuarios.`;
  }
  const now = before == null ? `La cuenta de ${name} no subió de OVR.` : `La cuenta de ${name} sigue con OVR ${Math.round(before)}.`;
  return `${now} Súbela a ${Math.round(target)} desde Usuarios.`;
}

/** Ids que aparecen en más de un par. */
export function playersInSeveralPairs(pairs: MergePair[]): Set<string> {
  const seen = new Map<string, number>();
  for (const p of pairs) for (const id of [p.source_id, p.target_id]) seen.set(id, (seen.get(id) ?? 0) + 1);
  return new Set([...seen].filter(([, n]) => n > 1).map(([id]) => id));
}

export const isWarned = (r: MergePairResult) => r.status === 'merged' && !!r.message;

export function summarize(results: MergePairResult[], batchError?: string): MergeBatchSummary {
  const count = (s: MergeStatus) => results.filter((r) => r.status === s).length;
  const out: MergeBatchSummary = {
    results, merged: count('merged'), skipped: count('skipped'), failed: count('failed'), warned: results.filter(isWarned).length,
  };
  if (batchError) out.batchError = batchError;
  return out;
}

/** Pares que conviene dejar seleccionados para reintentar: con error, sin confirmar o sin mandar. */
export function pairsToRetry(s: MergeBatchSummary): MergePair[] {
  return s.results
    .filter((r) => r.status === 'failed' || r.outcome === 'not_sent')
    .map(({ source_id, target_id }) => ({ source_id, target_id }));
}

/**
 * Manda los pares en orden, en tandas de `chunkSize`. Igual que el backend dentro
 * de una solicitud, un par cuyo jugador ya se unió a otro en una tanda anterior se
 * salta sin mandarlo. Si una tanda falla entera (red, sesión, límite), sus pares
 * quedan con error (no se sabe si alcanzaron a juntarse) y los que faltaban no se
 * mandan. Devuelve un resultado por par, en el mismo orden.
 */
export async function runMergeBatch(
  pairs: MergePair[],
  send: (chunk: MergePair[]) => Promise<MergeBatchResponse>,
  onProgress?: (done: number, total: number) => void,
  chunkSize = MERGE_CHUNK_SIZE,
): Promise<MergeBatchSummary> {
  const size = Math.max(1, Math.min(chunkSize, MERGE_BATCH_MAX));
  const results: MergePairResult[] = [];
  const unidos = new Set<string>(); // jugadores que ya se unieron a otro (desaparecieron)
  let batchError: string | undefined;
  onProgress?.(0, pairs.length);

  for (let i = 0; i < pairs.length; i += size) {
    const chunk = pairs.slice(i, i + size);
    if (batchError) {
      for (const p of chunk) results.push({ ...p, status: 'skipped', message: NOT_SENT, outcome: 'not_sent' });
      onProgress?.(Math.min(i + chunk.length, pairs.length), pairs.length);
      continue;
    }
    const local = new Map<number, MergePairResult>();
    const toSend: MergePair[] = [];
    chunk.forEach((p, j) => {
      if (unidos.has(p.source_id) || unidos.has(p.target_id)) {
        local.set(j, { ...p, status: 'skipped', message: SKIPPED_IN_BATCH });
      } else {
        toSend.push(p);
      }
    });

    let sent: MergePairResult[] = [];
    if (toSend.length) {
      try {
        const res = await send(toSend);
        sent = toSend.map((p, k) => {
          const r = res.results[k];
          const same = r && r.source_id === p.source_id && r.target_id === p.target_id;
          const found = same ? r : res.results.find((x) => x.source_id === p.source_id && x.target_id === p.target_id);
          return found
            ? { ...found, source_id: p.source_id, target_id: p.target_id }
            : { ...p, status: 'failed' as const, message: 'El servidor no devolvió el resultado de este par. Revisa la lista.' };
        });
      } catch (e) {
        batchError = e instanceof Error && e.message ? e.message : 'Error de conexión';
        sent = toSend.map((p) => ({ ...p, status: 'failed' as const, message: UNCONFIRMED, outcome: 'unconfirmed' as const }));
      }
    }

    let k = 0;
    chunk.forEach((_, j) => {
      const r = local.get(j) ?? sent[k++];
      if (r.status === 'merged') unidos.add(r.source_id);
      results.push(r);
    });
    onProgress?.(Math.min(i + chunk.length, pairs.length), pairs.length);
  }

  return summarize(results, batchError);
}

/** Texto corto del resumen del lote. */
export function batchSummaryText(
  s: Pick<MergeBatchSummary, 'merged' | 'skipped' | 'failed' | 'warned'> & { results?: MergePairResult[] },
): string {
  const unconfirmed = s.results?.filter((r) => r.outcome === 'unconfirmed').length ?? 0;
  const notSent = s.results?.filter((r) => r.outcome === 'not_sent').length ?? 0;
  const skipped = s.skipped - notSent;
  const failed = s.failed - unconfirmed;
  const parts = [`${s.merged} ${s.merged === 1 ? 'par juntado' : 'pares juntados'}${s.warned ? ` (${s.warned} con aviso)` : ''}`];
  if (skipped) parts.push(`${skipped} ${skipped === 1 ? 'saltado' : 'saltados'}`);
  if (failed) parts.push(`${failed} con error`);
  if (unconfirmed) parts.push(`${unconfirmed} sin confirmar`);
  if (notSent) parts.push(`${notSent} sin enviar`);
  return parts.join(' · ');
}

export const pairsLabel = (n: number) => `${n} ${n === 1 ? 'par' : 'pares'}`;
