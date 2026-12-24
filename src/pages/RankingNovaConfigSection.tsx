import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { rankingNovaApi } from '@/api/endpoints';
import { useToast } from '@/ui/Toast';
import { useConfirm } from '@/ui/Confirm';
import type { RankingNovaCircuitConfig, RankingNovaConfig } from '@/types';

const NETWORK = { networkMode: 'always' as const };

const CIRCUIT_NAME: Record<string, string> = {
  FEPAD: 'FEPAD (nacional)',
  'PADEL +': 'Padel+',
  'BE PADEL': 'Be Padel',
  'QPT 2030': 'QPT 2030',
  XPERIENCE: 'Xperience',
};

export const RANKING_NOVA_CONFIG_KEY = ['ranking-nova-config'];

/** La configuración la usan la página, el editor y esta sección: una sola consulta. */
export function useRankingNovaConfig() {
  return useQuery({
    queryKey: RANKING_NOVA_CONFIG_KEY,
    queryFn: () => rankingNovaApi.config(),
    staleTime: 60_000,
    ...NETWORK,
  });
}

/** Ajuste de FEPAD y castigo de temporada, con los valores de siempre mientras carga. */
export function useRankingNovaRules() {
  const cfg = useRankingNovaConfig().data;
  const fepad = cfg?.circuits.find((c) => c.family_label === 'FEPAD')?.ovr_adjust ?? -1;
  const penalty = cfg?.previous_season_penalty ?? 2;
  return { fepad, penalty };
}

/** −1, +1 o 0, con el signo menos tipográfico. */
export function signed(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}

/** Acepta "+1", "-1" y el "−" tipográfico. */
function intOrNull(raw: string): number | null {
  const t = raw.trim().replace(/[−–]/g, '-');
  if (!/^[+-]?\d+$/.test(t)) return null;
  return Number(t);
}

type Saved = { config: RankingNovaConfig; ranking_nova_recalculated: boolean };

/**
 * Circuitos (puntos que suma o resta, temporada actual, si cuenta), castigo de
 * la temporada anterior y OVR por puesto en Sub y Seniors. Cada cambio recalcula
 * el Ranking NOVA en el servidor.
 */
export function RankingNovaConfigSection() {
  const qc = useQueryClient();
  const toast = useToast();
  const query = useRankingNovaConfig();

  const onSaved = (r: Saved, before: string) => {
    qc.setQueryData(RANKING_NOVA_CONFIG_KEY, r.config);
    qc.invalidateQueries({ queryKey: ['ranking-nova'] });
    qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
    qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
    if (r.ranking_nova_recalculated) toast.success(`Guardado. El ranking ya está actualizado. Antes: ${before}.`);
    else toast.push('info', `Guardado, pero no se pudo recalcular. Presiona Recalcular. Antes: ${before}.`);
  };

  const fepad = query.data?.circuits.find((c) => c.family_label === 'FEPAD');

  return (
    <section id="configuracion" className="space-y-3 scroll-mt-20">
      <div>
        <h2 className="text-[16px] font-semibold" style={{ letterSpacing: '-0.01em' }}>Configuración</h2>
        <p className="text-[12.5px] text-white/60 mt-1 max-w-2xl">
          Misma regla para todos los circuitos: cuenta la temporada actual y la anterior con un castigo;
          el jugador se queda con lo mejor de las dos. Quien solo aparece en temporadas más viejas queda
          inactivo. Cada cambio recalcula el ranking.
        </p>
      </div>

      {query.isPending && <div className="card p-4 text-sm text-white/60">Cargando…</div>}
      {query.isError && (
        <div role="alert" className="card flex flex-wrap items-center gap-3 text-sm text-red-300 px-4 py-4">
          <span>No pudimos cargar la configuración. Revisa tu conexión e inténtalo de nuevo.</span>
          <button type="button" className="btn !py-1.5" onClick={() => void query.refetch()}>Reintentar</button>
        </div>
      )}

      {query.data && (
        <>
          <div className="card relative overflow-x-auto">
            <table className="w-full">
              <thead className="bg-white/[.02]">
                <tr>
                  <th className="th">Circuito</th>
                  <th className="th w-36">Puntos que suma o resta</th>
                  <th className="th w-56">Temporada actual</th>
                  <th className="th w-24">Cuenta en el ranking</th>
                  <th className="th w-28 text-right"><span className="sr-only">Guardar</span></th>
                </tr>
              </thead>
              <tbody>
                {query.data.circuits.map((c) => (
                  <CircuitRow key={c.family_label} circuit={c} onSaved={onSaved} />
                ))}
              </tbody>
            </table>
            <p className="text-[11.5px] text-white/60 px-4 py-3 border-t border-white/[.06]">
              {fepad && fepad.ovr_adjust !== 0
                ? `FEPAD en ${signed(fepad.ovr_adjust)} significa que cada resultado open de FEPAD vale ${Math.abs(fepad.ovr_adjust)} ${Math.abs(fepad.ovr_adjust) === 1 ? 'punto' : 'puntos'} ${fepad.ovr_adjust < 0 ? 'menos' : 'más'}. `
                : ''}
              0 = sin cambio. Esto no afecta a Sub ni Seniors.
            </p>
          </div>

          <MissingSeasons circuits={query.data.circuits} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PenaltyCard value={query.data.previous_season_penalty} fepad={fepad?.ovr_adjust ?? 0} onSaved={onSaved} />
            <AgeCapsCard caps={query.data.age_caps} onSaved={onSaved} />
          </div>
        </>
      )}
    </section>
  );
}

function CircuitRow({
  circuit, onSaved,
}: {
  circuit: RankingNovaCircuitConfig;
  onSaved: (r: Saved, before: string) => void;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const { penalty } = useRankingNovaRules();
  const sending = useRef(false);
  const [adjust, setAdjust] = useState(String(circuit.ovr_adjust));
  const [season, setSeason] = useState(circuit.current_season == null ? '' : String(circuit.current_season));
  const [active, setActive] = useState(circuit.is_active);

  useEffect(() => {
    setAdjust(String(circuit.ovr_adjust));
    setSeason(circuit.current_season == null ? '' : String(circuit.current_season));
    setActive(circuit.is_active);
  }, [circuit]);

  const adjustN = intOrNull(adjust);
  const adjustBad = adjustN == null || adjustN < -20 || adjustN > 20;
  const seasonN = season === '' ? null : Number(season);
  const dirty = adjustN !== circuit.ovr_adjust || seasonN !== circuit.current_season || active !== circuit.is_active;

  const known = circuit.seasons.map((s) => s.season);
  const next = (known.length ? Math.max(...known) : new Date().getFullYear()) + 1;
  const options = [...new Set([next, ...known, ...(circuit.current_season ? [circuit.current_season] : [])])].sort((a, b) => b - a);
  const name = CIRCUIT_NAME[circuit.family_label] ?? circuit.family_label;
  const autoLabel = circuit.current_season == null && circuit.effective_season
    ? `La más reciente (${circuit.effective_season})`
    : 'La más reciente cargada';
  const seasonText = (v: number | null) =>
    v == null ? `la más reciente${circuit.current_season == null && circuit.effective_season ? ` (${circuit.effective_season})` : ''}` : String(v);

  const before = [
    adjustN !== circuit.ovr_adjust ? `puntos ${signed(circuit.ovr_adjust)}` : null,
    seasonN !== circuit.current_season ? `temporada ${seasonText(circuit.current_season)}` : null,
    active !== circuit.is_active ? (circuit.is_active ? 'contaba en el ranking' : 'no contaba en el ranking') : null,
  ].filter(Boolean).join(', ');

  const save = useMutation({
    mutationFn: () => {
      const body: Partial<{ ovr_adjust: number; current_season: number | null; is_active: boolean }> = {};
      if (adjustN !== circuit.ovr_adjust) body.ovr_adjust = adjustN!;
      if (seasonN !== circuit.current_season) body.current_season = seasonN;
      if (active !== circuit.is_active) body.is_active = active;
      return rankingNovaApi.updateCircuit(circuit.family_label, body);
    },
    onSuccess: (r) => onSaved(r, before),
    onError: (e) => toast.error(e),
    onSettled: () => { sending.current = false; },
    ...NETWORK,
  });

  const submit = async () => {
    if (!dirty || adjustBad || sending.current || save.isPending) return;
    if (!active && circuit.is_active) {
      const ok = await confirm({
        title: `¿Sacar ${name} del Ranking NOVA?`,
        message: <p>Sus resultados dejan de contar. Puedes volver a activarlo cuando quieras.</p>,
        confirmLabel: 'Sí, sacarlo',
        danger: true,
      });
      if (!ok) return;
    }
    if (seasonN !== circuit.current_season) {
      const notLoaded = seasonN != null && !known.includes(seasonN);
      const ok = await confirm({
        title: `¿Cambiar la temporada actual de ${name} a ${seasonText(seasonN)}?`,
        message: (
          <div className="space-y-2">
            <p>Cambiarán OVR y puestos. Antes estaba: {seasonText(circuit.current_season)}.</p>
            {notLoaded && (
              <p className="text-white/60">
                Todavía no hay rankings de {seasonN} en {name}. Hasta que los cargues, sus jugadores solo
                cuentan con la temporada anterior ({signed(-penalty)}).
              </p>
            )}
          </div>
        ),
        confirmLabel: 'Sí, cambiarla',
      });
      if (!ok) return;
    }
    sending.current = true;
    save.mutate();
  };

  return (
    <tr className="hover:bg-white/[.02]">
      <td className="td">
        <div className="font-medium">{name}</div>
        <div className="text-[11px] text-white/60">
          {circuit.seasons.length
            ? circuit.seasons.map((s) => `${s.season} (${s.boards} ${s.boards === 1 ? 'ranking' : 'rankings'})`).join(' · ')
            : 'Sin rankings activos'}
        </div>
      </td>
      <td className="td">
        <input
          className="input w-20"
          type="text"
          inputMode="text"
          maxLength={3}
          aria-label={`Puntos que suma o resta ${name}`}
          aria-invalid={adjustBad}
          value={adjust}
          onChange={(e) => setAdjust(e.target.value)}
        />
        {adjustBad && <div className="text-[11px] text-amber-300 mt-1">Un número entero entre −20 y +20.</div>}
      </td>
      <td className="td">
        <select
          className="input"
          aria-label={`Temporada actual de ${name}`}
          value={season}
          onChange={(e) => setSeason(e.target.value)}
        >
          <option value="">{autoLabel}</option>
          {options.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <div className="text-[11px] text-white/60 mt-1">La automática sale de los rankings open.</div>
      </td>
      <td className="td">
        <input
          type="checkbox"
          aria-label={`${name} cuenta en el ranking`}
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
      </td>
      <td className="td text-right">
        <button
          type="button"
          className="btn !py-1.5"
          aria-label={`Guardar ${name}`}
          aria-disabled={!dirty || adjustBad || save.isPending}
          onClick={() => void submit()}
        >
          {save.isPending ? 'Guardando…' : 'Guardar'}
        </button>
      </td>
    </tr>
  );
}

function MissingSeasons({ circuits }: { circuits: RankingNovaCircuitConfig[] }) {
  const missing = circuits.flatMap((c) => c.boards_without_season.map((b) => ({ ...b, family: c.family_label })));
  if (!missing.length) return null;
  return (
    <div className="card p-4 space-y-2">
      <div className="text-[13px] font-medium">Rankings sin temporada</div>
      <p className="text-[12px] text-white/60">
        Ponles la temporada en su página. Mientras tanto se toma la del nombre (por ejemplo «(26)» = 2026);
        si el nombre tampoco la dice, cuentan como de la temporada actual.
      </p>
      <ul className="text-[12.5px] space-y-1">
        {missing.map((b) => (
          <li key={b.id}>
            <Link to={`/rankings/${b.id}`} className="text-nova-cyan hover:underline">{b.display_name}</Link>
            <span className="text-white/60">
              {' '}· {CIRCUIT_NAME[b.family] ?? b.family}
              {b.season_from_name ? ` · se toma ${b.season_from_name} del nombre` : ' · cuenta como actual'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PenaltyCard({
  value, fepad, onSaved,
}: {
  value: number;
  fepad: number;
  onSaved: (r: Saved, before: string) => void;
}) {
  const toast = useToast();
  const sending = useRef(false);
  const [raw, setRaw] = useState(String(value));
  useEffect(() => { setRaw(String(value)); }, [value]);
  const n = intOrNull(raw);
  const bad = n == null || n < 0 || n > 20;

  const save = useMutation({
    mutationFn: () => rankingNovaApi.updateSettings({ previous_season_penalty: n! }),
    onSuccess: (r) => onSaved(r, signed(-value)),
    onError: (e) => toast.error(e),
    onSettled: () => { sending.current = false; },
    ...NETWORK,
  });

  return (
    <form
      className="card p-4 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (bad || n === value || sending.current || save.isPending) return;
        sending.current = true;
        save.mutate();
      }}
    >
      <label className="label" htmlFor="nova-penalty">Puntos que resta la temporada anterior</label>
      <div className="flex items-center gap-2">
        <span className="text-white/60" aria-hidden>−</span>
        <input
          id="nova-penalty"
          className="input w-20"
          type="text"
          inputMode="numeric"
          maxLength={2}
          aria-invalid={bad}
          aria-describedby="nova-penalty-help"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />
        <span className="text-[12.5px] text-white/60">OVR</span>
        <button className="btn !py-1.5 ml-auto" aria-disabled={bad || n === value || save.isPending}>
          {save.isPending ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      <p id="nova-penalty-help" className={'text-[11px] ' + (bad ? 'text-amber-300' : 'text-white/60')}>
        {bad
          ? 'Un número entero entre 0 y 20.'
          : `Se resta a los resultados de la temporada anterior, en open y en Sub y Seniors.${fepad ? ` El ${signed(fepad)} de FEPAD se suma.` : ''}`}
      </p>
    </form>
  );
}

function AgeCapsCard({
  caps, onSaved,
}: {
  caps: RankingNovaConfig['age_caps'];
  onSaved: (r: Saved, before: string) => void;
}) {
  return (
    <div className="card p-4 space-y-2">
      <div className="label !mb-0">OVR por puesto en Sub y Seniors</div>
      <p className="text-[11px] text-white/60">
        Para quien no juega open. El puesto 1 recibe el máximo y cada puesto siguiente, 1 menos, sin bajar
        del mínimo. Ejemplo: con máximo 70, el puesto 3 recibe 68.
      </p>
      <div className="relative overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr>
              <th className="th">Grupo de edad</th>
              <th className="th w-20">Máximo</th>
              <th className="th w-20">Mínimo</th>
              <th className="th w-24 text-right"><span className="sr-only">Guardar</span></th>
            </tr>
          </thead>
          <tbody>
            {caps.map((c) => <AgeCapRow key={c.age_bracket} cap={c} onSaved={onSaved} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AgeCapRow({
  cap, onSaved,
}: {
  cap: RankingNovaConfig['age_caps'][number];
  onSaved: (r: Saved, before: string) => void;
}) {
  const toast = useToast();
  const sending = useRef(false);
  const [top, setTop] = useState(String(cap.ovr_cap));
  const [floor, setFloor] = useState(String(cap.ovr_floor));
  useEffect(() => { setTop(String(cap.ovr_cap)); setFloor(String(cap.ovr_floor)); }, [cap]);
  const t = intOrNull(top);
  const f = intOrNull(floor);
  const bad = t == null || f == null || t < 1 || t > 99 || f < 1 || f > 99 || f > t;
  const dirty = t !== cap.ovr_cap || f !== cap.ovr_floor;
  const label = cap.label ?? cap.age_bracket;
  const errorId = `nova-cap-error-${cap.age_bracket}`;

  const save = useMutation({
    mutationFn: () => {
      const body: Partial<{ ovr_cap: number; ovr_floor: number }> = {};
      if (t !== cap.ovr_cap) body.ovr_cap = t!;
      if (f !== cap.ovr_floor) body.ovr_floor = f!;
      return rankingNovaApi.updateAgeCap(cap.age_bracket, body);
    },
    onSuccess: (r) => onSaved(r, `${label}: máximo ${cap.ovr_cap}, mínimo ${cap.ovr_floor}`),
    onError: (e) => toast.error(e),
    onSettled: () => { sending.current = false; },
    ...NETWORK,
  });

  return (
    <>
      <tr>
        <td className="td">{label}</td>
        <td className="td">
          <input className="input w-16" type="text" inputMode="numeric" maxLength={2}
            aria-label={`Máximo de ${label}`} aria-invalid={bad} aria-describedby={bad ? errorId : undefined}
            value={top} onChange={(e) => setTop(e.target.value)} />
        </td>
        <td className="td">
          <input className="input w-16" type="text" inputMode="numeric" maxLength={2}
            aria-label={`Mínimo de ${label}`} aria-invalid={bad} aria-describedby={bad ? errorId : undefined}
            value={floor} onChange={(e) => setFloor(e.target.value)} />
        </td>
        <td className="td text-right">
          <button
            type="button"
            className="btn !py-1"
            aria-label={`Guardar ${label}`}
            aria-disabled={!dirty || bad || save.isPending}
            onClick={() => {
              if (!dirty || bad || sending.current || save.isPending) return;
              sending.current = true;
              save.mutate();
            }}
          >
            {save.isPending ? '…' : 'Guardar'}
          </button>
        </td>
      </tr>
      {bad && (
        <tr>
          <td colSpan={4} id={errorId} className="px-4 pb-2 text-[11px] text-amber-300">
            Usa números del 1 al 99. El mínimo no puede ser mayor que el máximo.
          </td>
        </tr>
      )}
    </>
  );
}
