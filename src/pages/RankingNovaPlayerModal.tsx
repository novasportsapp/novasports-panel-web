import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { rankingNovaApi } from '@/api/endpoints';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';
import { useConfirm } from '@/ui/Confirm';
import { formatOvr } from '@/lib/formatOvr';
import type { RankingNovaGender, RankingNovaManualPatch, RankingNovaPlayer } from '@/types';

export const NOVA_CATEGORIES = [
  { id: 'primera', label: 'Primera' },
  { id: 'segunda', label: 'Segunda' },
  { id: 'tercera', label: 'Tercera' },
  { id: 'cuarta', label: 'Cuarta' },
  { id: 'quinta', label: 'Quinta' },
  { id: 'sexta', label: 'Sexta' },
  { id: 'septima', label: 'Séptima' },
] as const;

export const NOVA_CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  NOVA_CATEGORIES.map((c) => [c.id, c.label]),
);

export const NOVA_GENDER_LABEL: Record<RankingNovaGender, string> = {
  male: 'Hombres',
  female: 'Mujeres',
};

export type RankingNovaTarget = { id: string; name: string };

type Form = {
  ovr: string;
  category: string;
  name: string;
  gender: '' | RankingNovaGender;
  hidden: boolean;
};

function formFrom(p: RankingNovaPlayer): Form {
  return {
    ovr: p.manual_ovr != null ? String(p.manual_ovr) : '',
    category: p.manual_category ?? '',
    name: p.manual_display_name ?? '',
    gender: p.manual_gender ?? '',
    hidden: p.hidden,
  };
}

/** Solo lo que cambió respecto de lo guardado. Vacío = vuelve a lo estimado. */
function diff(p: RankingNovaPlayer, f: Form): RankingNovaManualPatch {
  const patch: RankingNovaManualPatch = {};
  const ovr = f.ovr.trim() === '' ? null : Number(f.ovr);
  if (ovr !== p.manual_ovr) patch.manual_ovr = ovr;
  const category = f.category || null;
  if (category !== p.manual_category) patch.manual_category = category;
  const name = f.name.replace(/\s+/g, ' ').trim() || null;
  if (name !== p.manual_display_name) patch.manual_display_name = name;
  const gender = f.gender || null;
  if (gender !== p.manual_gender) patch.manual_gender = gender;
  return patch;
}

function ovrError(raw: string): string | null {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 99) return 'El OVR tiene que ser un número entero entre 1 y 99.';
  return null;
}

export function RankingNovaPlayerModal({
  target, onClose,
}: {
  target: RankingNovaTarget | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState<Form | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const detail = useQuery({
    queryKey: ['ranking-nova-player', target?.id],
    queryFn: () => rankingNovaApi.player(target!.id),
    enabled: !!target,
  });
  const player = detail.data?.player;
  const rows = detail.data?.rows ?? [];

  useEffect(() => {
    if (player) setForm(formFrom(player));
  }, [player]);

  useEffect(() => {
    if (!target) {
      setForm(null);
      setSelected(new Set());
    }
  }, [target]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['ranking-nova'] });
    qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
    qc.invalidateQueries({ queryKey: ['ranking-nova-player', target?.id] });
  };

  const save = useMutation({
    mutationFn: async () => {
      const patch = diff(player!, form!);
      if (Object.keys(patch).length) await rankingNovaApi.update(player!.id, patch);
      if (form!.hidden !== player!.hidden) await rankingNovaApi.setHidden(player!.id, form!.hidden);
    },
    onSuccess: () => {
      toast.success('Jugador actualizado');
      refresh();
      onClose();
    },
    onError: (e) => {
      toast.error(e);
      // Si guardó una parte (datos y no "oculto"), que el formulario lo muestre.
      refresh();
    },
  });

  const clear = useMutation({
    mutationFn: () => rankingNovaApi.update(player!.id, { clear_manual: true }),
    onSuccess: () => {
      toast.success('Ajuste manual quitado: vuelve a lo estimado');
      refresh();
    },
    onError: (e) => toast.error(e),
  });

  const split = useMutation({
    mutationFn: () => rankingNovaApi.split(player!.id, [...selected]),
    onSuccess: (r) => {
      toast.success(`${r.moved_entries === 1 ? 'Fila separada' : `${r.moved_entries} filas separadas`} en un jugador nuevo`);
      setSelected(new Set());
      refresh();
    },
    onError: (e) => toast.error(e),
  });

  const busy = save.isPending || clear.isPending || split.isPending;
  const patch = player && form ? diff(player, form) : {};
  const dirty = !!player && !!form && (Object.keys(patch).length > 0 || form.hidden !== player.hidden);
  const ovrMsg = form ? ovrError(form.ovr) : null;

  const askClear = async () => {
    const ok = await confirm({
      title: 'Quitar el ajuste manual',
      message: (
        <p>
          Se borran el OVR, la categoría, el nombre y la rama puestos a mano. El jugador vuelve
          a lo estimado desde los circuitos. Ocultar no cambia.
        </p>
      ),
      confirmLabel: 'Quitar ajuste',
      danger: true,
    });
    if (ok) clear.mutate();
  };

  const askSplit = async () => {
    const ok = await confirm({
      title: 'Separar filas',
      message: (
        <div className="space-y-2">
          <p>
            {selected.size === 1 ? 'La fila elegida pasa' : `Las ${selected.size} filas elegidas pasan`} a
            un jugador nuevo, y los dos quedan marcados como <strong>no son la misma persona</strong>.
          </p>
          <p className="text-white/60">Se mantiene aunque se recalcule o se vuelva a importar el ranking.</p>
        </div>
      ),
      confirmLabel: 'Separar',
    });
    if (ok) split.mutate();
  };

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={`Editar — ${player?.display_name || target?.name || ''}`}
      width="max-w-2xl"
      closeDisabled={busy}
    >
      {detail.isLoading && <div className="text-sm text-white/50 py-6">Cargando…</div>}
      {detail.isError && (
        <div className="text-sm text-red-300 py-6">{(detail.error as Error).message}</div>
      )}

      {player && form && (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!dirty || ovrMsg || busy) return;
            save.mutate();
          }}
        >
          <div className="text-[12.5px] text-white/55">
            Estimado: OVR <strong className="text-white/80">{formatOvr(player.estimated_ovr)}</strong>
            {player.estimated_category && (
              <> · {NOVA_CATEGORY_LABEL[player.estimated_category] ?? player.estimated_category}</>
            )}
            {' · '}{player.circuits.join(', ') || 'sin circuitos'}
            {' · '}{player.entry_count === 1 ? '1 fila' : `${player.entry_count} filas`}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="nova-ovr">OVR manual</label>
              <input
                id="nova-ovr"
                data-autofocus
                className="input"
                type="number"
                min={1}
                max={99}
                step={1}
                inputMode="numeric"
                placeholder={`Estimado: ${formatOvr(player.estimated_ovr)}`}
                value={form.ovr}
                onChange={(e) => set('ovr', e.target.value)}
              />
              {ovrMsg
                ? <p className="text-[11px] text-amber-300 mt-1">{ovrMsg}</p>
                : <p className="text-[11px] text-white/40 mt-1">Vacío = se usa el estimado.</p>}
            </div>
            <div>
              <label className="label" htmlFor="nova-cat">Categoría</label>
              <select
                id="nova-cat"
                className="input"
                value={form.category}
                onChange={(e) => set('category', e.target.value)}
              >
                <option value="">
                  Estimada{player.estimated_category ? ` (${NOVA_CATEGORY_LABEL[player.estimated_category] ?? player.estimated_category})` : ' (sin categoría)'}
                </option>
                {NOVA_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="nova-name">Nombre visible</label>
              <input
                id="nova-name"
                className="input"
                maxLength={120}
                placeholder={player.auto_display_name || ''}
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
              />
              <p className="text-[11px] text-white/40 mt-1">Vacío = el que viene de los circuitos.</p>
            </div>
            <div>
              <label className="label" htmlFor="nova-gender">Rama</label>
              <select
                id="nova-gender"
                className="input"
                value={form.gender}
                onChange={(e) => set('gender', e.target.value as Form['gender'])}
              >
                <option value="">Según el tablero</option>
                <option value="male">Hombres</option>
                <option value="female">Mujeres</option>
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm select-none cursor-pointer">
            <input
              type="checkbox"
              checked={form.hidden}
              onChange={(e) => set('hidden', e.target.checked)}
            />
            Ocultar del Ranking NOVA
          </label>

          {/* Filas del jugador */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="label !mb-0">Filas de los circuitos</div>
              <button
                type="button"
                className="btn-ghost !py-1 !px-2 text-[12px]"
                disabled={selected.size === 0 || busy}
                onClick={() => void askSplit()}
                title={rows.length < 2 ? 'Con una sola fila no hay nada que separar' : undefined}
              >
                {split.isPending ? 'Separando…' : `Separar seleccionadas${selected.size ? ` (${selected.size})` : ''}`}
              </button>
            </div>
            <div className="card overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-[12.5px]">
                <thead className="bg-white/[.02]">
                  <tr>
                    <th className="th w-8"><span className="sr-only">Elegir</span></th>
                    <th className="th">Tablero</th>
                    <th className="th">Nombre en el tablero</th>
                    <th className="th w-16 text-right">Puesto</th>
                    <th className="th w-24">Categoría</th>
                    <th className="th w-14 text-right">OVR</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    // No se puede dejar al jugador sin filas.
                    const lastOne = !selected.has(r.entry_id) && selected.size >= rows.length - 1;
                    return (
                      <tr key={r.entry_id} className="hover:bg-white/[.02]">
                        <td className="td">
                          <input
                            type="checkbox"
                            aria-label={`Elegir ${r.ranking_name}`}
                            checked={selected.has(r.entry_id)}
                            disabled={busy || lastOne}
                            onChange={() => toggle(r.entry_id)}
                          />
                        </td>
                        <td className="td">
                          <div>{r.ranking_name}</div>
                          <div className="text-[11px] text-white/45">
                            {r.age_bracket_label}
                            {r.pinned && ' · fijada a mano'}
                            {r.verified ? ' · verificada en la app' : r.linked_in_app ? ' · vinculada en la app' : ''}
                          </div>
                        </td>
                        <td className="td text-white/70">{r.player_name || '—'}</td>
                        <td className="td text-right tabular-nums">{r.position ?? '—'}</td>
                        <td className="td text-white/70">{r.category ? NOVA_CATEGORY_LABEL[r.category] ?? r.category : '—'}</td>
                        <td className="td text-right tabular-nums">{formatOvr(r.ovr)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-white/40 mt-1">
              El OVR de cada fila open ya incluye el ajuste del circuito (FEPAD −1). Las de edad no tienen OVR propio por fila.
            </p>
          </div>

          <div className="flex flex-wrap justify-between gap-2">
            <button
              type="button"
              className="btn-ghost"
              disabled={!player.has_manual || busy}
              onClick={() => void askClear()}
              title={player.has_manual ? undefined : 'No tiene ajuste manual'}
            >
              {clear.isPending ? 'Quitando…' : 'Quitar ajuste manual'}
            </button>
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
              <button className="btn-primary" disabled={!dirty || !!ovrMsg || busy}>
                {save.isPending ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
