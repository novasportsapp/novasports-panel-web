import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { entriesApi, linksApi, rankingsApi, type EntryInput } from '@/api/endpoints';
import { ApiError } from '@/api/client';
import { useMeta } from '@/hooks/useMeta';
import { TypeBadge, StatusDot } from '@/ui/Badge';
import {
  IconCheck, IconChevronLeft, IconEdit, IconPlus, IconRefresh,
  IconSearch, IconTrash, IconUnlink, IconUpload, IconX,
} from '@/ui/Icons';
import { useToast } from '@/ui/Toast';
import { useConfirm } from '@/ui/Confirm';
import type {
  Entry, EntryColumn, MetaOption, MultiCategoryLinkConflict, OvrReferenceBoard,
  RankingSummary, RankingType,
} from '@/types';
import { ImportEntriesPanel } from './ImportEntriesPanel';
import { LinkAthleteModal } from './LinkAthleteModal';
import { formatOvr } from '@/lib/formatOvr';
import { categoryRangeText, compactOvrRows, positionsLabel } from '@/lib/ovrReference';
import { RankingLogoCell, RANKING_LOGO_HINT } from '@/ui/RankingLogoThumb';

function rankingUsesCategories(ranking: RankingSummary): boolean {
  if (typeof ranking.uses_national_categories === 'boolean') {
    return ranking.uses_national_categories;
  }
  return ranking.ranking_type === 'national' || ranking.ranking_type === 'country_open';
}

async function showMultiCategoryLinksError(
  confirm: ReturnType<typeof useConfirm>,
  toast: ReturnType<typeof useToast>,
  err: unknown,
): Promise<boolean> {
  if (!(err instanceof ApiError) || err.code !== 'multi_category_links') {
    toast.error(err);
    return false;
  }
  const conflicts = ((err.data as { conflicts?: MultiCategoryLinkConflict[] } | undefined)?.conflicts) || [];
  const lines = conflicts.slice(0, 8).map((c) => {
    const name = c.athlete_name || c.athlete_id;
    const cats = (c.category_labels.length ? c.category_labels : c.categories).join(', ') || 'sin categoría';
    return `· ${name} (${c.entry_count} vínculos: ${cats})`;
  });
  const more = conflicts.length > 8 ? `\n· …y ${conflicts.length - 8} más` : '';
  await confirm({
    title: 'No se pueden desactivar las categorías',
    message: (
      <div className="space-y-2">
        <p>{err.message}</p>
        {lines.length > 0 && (
          <pre className="text-[12px] text-white/70 whitespace-pre-wrap font-sans leading-relaxed">
            {lines.join('\n') + more}
          </pre>
        )}
        <p className="text-[12px] text-white/50">
          Desvincula o elimina las entradas extra en Vínculos / esta tabla y vuelve a intentarlo.
        </p>
      </div>
    ),
    confirmLabel: 'Entendido',
    cancelLabel: 'Cerrar',
  });
  return true;
}

export function RankingEditorPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const meta = useMeta();

  const [search, setSearch] = useState('');
  const [linkedOnly, setLinkedOnly] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const rq = useQuery({
    queryKey: ['ranking', id],
    queryFn: () => rankingsApi.get(id),
    enabled: !!id,
  });
  const eq = useQuery({
    queryKey: ['ranking-entries', id, { search, linkedOnly }],
    queryFn: () => entriesApi.list(id, {
      search: search || undefined,
      linked: linkedOnly || undefined,
    }),
    enabled: !!id,
  });

  const ranking = rq.data?.ranking;

  const patch = useMutation({
    mutationFn: (body: Parameters<typeof rankingsApi.patch>[1]) =>
      rankingsApi.patch(id, body),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['ranking', id] });
      qc.invalidateQueries({ queryKey: ['rankings'] });
      qc.invalidateQueries({ queryKey: ['ranking-entries', id] });
      const warning = d.warnings?.[0];
      if (warning) toast.push('info', warning.message);
    },
    onError: (e) => { void showMultiCategoryLinksError(confirm, toast, e); },
  });

  const recalc = useMutation({
    mutationFn: () => rankingsApi.recalc(id),
    onSuccess: (d) => toast.success(`OVR recalculado: ${d.recalculated_athletes} atletas`),
    onError: (e) => toast.error(e),
  });

  const remove = useMutation({
    mutationFn: () => rankingsApi.remove(id),
    onSuccess: (d) => {
      toast.success(`Ranking eliminado (${d.recalculated_athletes} atletas)`);
      qc.invalidateQueries({ queryKey: ['rankings'] });
      nav('/rankings');
    },
    onError: (e) => toast.error(e),
  });

  const uploadLogo = useMutation({
    mutationFn: (file: File) => rankingsApi.uploadLogo(id, file),
    onSuccess: () => {
      toast.success('Logo actualizado');
      qc.invalidateQueries({ queryKey: ['ranking', id] });
      qc.invalidateQueries({ queryKey: ['rankings'] });
    },
    onError: (e) => toast.error(e),
  });

  const clearLogo = useMutation({
    mutationFn: () => rankingsApi.removeLogo(id),
    onSuccess: () => {
      toast.success('Logo eliminado');
      qc.invalidateQueries({ queryKey: ['ranking', id] });
      qc.invalidateQueries({ queryKey: ['rankings'] });
    },
    onError: (e) => toast.error(e),
  });

  const logoBusy = uploadLogo.isPending || clearLogo.isPending;

  const onDelete = async () => {
    const ok = await confirm({
      title: 'Eliminar ranking',
      message: 'Esta acción elimina el ranking y todas sus entradas, y recalcula el OVR de los atletas vinculados.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (ok) remove.mutate();
  };

  if (rq.isLoading) return <div className="text-white/50 text-sm">Cargando…</div>;
  if (rq.isError || !ranking) {
    return (
      <div className="text-red-300 text-sm">
        {(rq.error as Error)?.message || 'Ranking no encontrado'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-white/60">
        <Link to="/rankings" className="btn-ghost !px-2 !py-1">
          <IconChevronLeft size={14} /> Rankings
        </Link>
      </div>

      <div className="card p-5">
        <div className="flex flex-wrap items-start gap-4 justify-between">
          <div className="min-w-0">
            {editingHeader ? (
              <HeaderEdit
                ranking={ranking}
                onCancel={() => setEditingHeader(false)}
                onSave={(body) => {
                  patch.mutate(body, { onSuccess: () => setEditingHeader(false) });
                }}
              />
            ) : (
              <>
                <div className="flex items-start gap-3 min-w-0">
                  <RankingLogoCell url={ranking.logo_url} size={48} />
                  <div className="min-w-0">
                    <h1 className="heading">{ranking.display_name}</h1>
                    <div className="flex flex-wrap gap-2 mt-2 items-center">
                      <TypeBadge type={ranking.ranking_type} label={ranking.ranking_type_label} />
                      {ranking.country && (
                        <span className="badge border border-line bg-white/5 text-white/70">
                          {ranking.country}
                        </span>
                      )}
                      {ranking.age_bracket_label && (
                        <span className="badge border border-line bg-white/5 text-white/70">
                          {ranking.age_bracket_label}
                        </span>
                      )}
                      {ranking.fip_sub_category && (
                        <span className="badge border border-line bg-white/5 text-white/70">
                          {ranking.fip_sub_category}
                        </span>
                      )}
                      {ranking.gender_label && (
                        <span className="badge border border-line bg-white/5 text-white/70">
                          {ranking.gender_label}
                        </span>
                      )}
                      {(ranking.ranking_type === 'national' || ranking.ranking_type === 'country_open') && (
                        <span className="badge border border-line bg-white/5 text-white/70">
                          {rankingUsesCategories(ranking) ? 'Con categorías 1ª–8ª' : 'Sin categorías de nivel'}
                        </span>
                      )}
                      <span className="badge border border-line bg-white/5 text-white/70">
                        {ranking.entry_count ?? 0} entradas
                      </span>
                      <span className="badge border border-line bg-white/5 text-white/70">
                        {ranking.matched_count ?? 0} vinculados
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        className="btn-ghost !px-2 !py-1 text-xs text-white/60"
                        onClick={() => setEditingHeader(true)}
                      >
                        <IconEdit size={12} /> Editar detalles
                      </button>
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) uploadLogo.mutate(file);
                        }}
                      />
                      <button
                        type="button"
                        className="btn-ghost !px-2 !py-1 text-xs text-white/60"
                        disabled={logoBusy}
                        onClick={() => logoInputRef.current?.click()}
                        title={RANKING_LOGO_HINT}
                      >
                        <IconUpload size={12} />
                        {logoBusy && uploadLogo.isPending
                          ? 'Subiendo…'
                          : ranking.logo_url
                            ? 'Cambiar logo'
                            : 'Añadir logo'}
                      </button>
                      {ranking.logo_url ? (
                        <button
                          type="button"
                          className="btn-ghost !px-2 !py-1 text-xs text-red-300/80"
                          disabled={logoBusy}
                          onClick={() => clearLogo.mutate()}
                        >
                          {clearLogo.isPending ? 'Quitando…' : 'Quitar logo'}
                        </button>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[11px] text-white/40">{RANKING_LOGO_HINT}</p>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <label className="flex items-center gap-2 text-xs text-white/70 px-2 py-1 border border-line rounded-md">
              <StatusDot active={ranking.is_active} />
              Activo
              <input
                type="checkbox" checked={ranking.is_active}
                onChange={(e) => patch.mutate({ is_active: e.target.checked })}
              />
            </label>
            <button className="btn" onClick={() => recalc.mutate()} disabled={recalc.isPending}>
              <IconRefresh size={14} /> {recalc.isPending ? 'Recalculando…' : 'Recalcular OVR'}
            </button>
            <button className="btn-danger" onClick={onDelete}>
              <IconTrash size={14} /> Eliminar
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
        <div className="space-y-4">
          <div className="card p-4 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="label">Buscar</label>
              <div className="relative">
                <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                <input
                  className="input pl-8" placeholder="Jugador…"
                  value={search} onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-white/70">
              <input type="checkbox" checked={linkedOnly}
                onChange={(e) => setLinkedOnly(e.target.checked)} />
              Solo vinculados
            </label>
            <div className="flex gap-2 ml-auto">
              <button className="btn" onClick={() => setShowAdd(true)}>
                <IconPlus size={14} /> Añadir
              </button>
              <button className="btn" onClick={() => setShowImport(v => !v)}>
                <IconUpload size={14} /> Importar
              </button>
            </div>
          </div>

          {showImport && (
            <ImportEntriesPanel
              rankingId={id}
              rankingType={ranking.ranking_type}
              entryFormat={ranking.entry_format || eq.data?.entry_format}
              onDone={() => setShowImport(false)}
            />
          )}

          {showAdd && (
            <AddEntryPanel
              rankingId={id}
              rankingType={ranking.ranking_type}
              usesCategories={rankingUsesCategories(ranking)}
              onDone={() => setShowAdd(false)}
            />
          )}

          <EntriesTable
            entries={eq.data?.entries || []}
            loading={eq.isLoading}
            error={eq.error as Error | null}
            rankingId={id}
            rankingType={ranking.ranking_type}
            usesCategories={rankingUsesCategories(ranking)}
          />
        </div>

        <aside className="space-y-4">
          <div className="card p-4">
            <div className="text-xs uppercase tracking-wider text-white/50 mb-2">
              Referencia OVR
            </div>
            <OvrReference
              rankingType={ranking.ranking_type}
              usesCategories={rankingUsesCategories(ranking)}
              meta={meta.data?.ovr_reference}
              categories={meta.data?.national_categories}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}

// ---------- header edit ----------
function HeaderEdit({
  ranking, onSave, onCancel,
}: {
  ranking: RankingSummary;
  onSave: (body: Parameters<typeof rankingsApi.patch>[1]) => void;
  onCancel: () => void;
}) {
  const meta = useMeta();
  const usesMeta = meta.data?.uses_national_categories;
  const editable = ranking.uses_national_categories_editable
    ?? (ranking.ranking_type === 'national' || ranking.ranking_type === 'country_open');
  const [displayName, setDisplayName] = useState(ranking.display_name);
  const [country, setCountry] = useState(ranking.country || '');
  const [ageBracket, setAgeBracket] = useState(ranking.age_bracket || '');
  const [fipSub, setFipSub] = useState(ranking.fip_sub_category || '');
  const [genderId, setGenderId] = useState(ranking.gender_id || '');
  const [usesCategories, setUsesCategories] = useState(rankingUsesCategories(ranking));
  const families = meta.data?.ranking_families || [];
  const currentKey = ranking.family_key || '';
  // Una familia que todavia no esta en la lista (recien creada en otra pestana) no debe perderse.
  const knownKey = !currentKey || families.some((f) => f.key === currentKey);
  const [familyMode, setFamilyMode] = useState<'none' | 'existing' | 'new'>(
    !currentKey ? 'none' : knownKey ? 'existing' : 'new',
  );
  const [familyKey, setFamilyKey] = useState(currentKey);
  const [familyLabel, setFamilyLabel] = useState(ranking.family_label || '');
  const [categoryLabel, setCategoryLabel] = useState(ranking.category_label || '');
  const [seasonYear, setSeasonYear] = useState(
    ranking.season_year != null ? String(ranking.season_year) : '',
  );

  return (
    <form
      className="space-y-3 min-w-[300px]"
      onSubmit={(e) => {
        e.preventDefault();
        const body: Parameters<typeof rankingsApi.patch>[1] = { display_name: displayName.trim() };
        if (ranking.ranking_type === 'national') {
          body.country = country;
          body.age_bracket = ageBracket;
        }
        if (ranking.ranking_type === 'country_open') {
          body.country = country;
        }
        if (ranking.ranking_type === 'fip_promises') body.fip_sub_category = fipSub;
        if (meta.data?.ranking_genders) body.gender_id = genderId || null;
        if (editable) body.uses_national_categories = usesCategories;

        const key = familyMode === 'none' ? '' : familyKey.trim().toUpperCase();
        body.family_key = key || null;
        body.family_label = key ? familyLabel.trim() || null : null;
        body.category_label = categoryLabel.trim() || null;
        const year = Number.parseInt(seasonYear, 10);
        body.season_year = Number.isFinite(year) && seasonYear.trim() ? year : null;

        onSave(body);
      }}
    >
      <div>
        <label className="label">Nombre</label>
        <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </div>
      {ranking.ranking_type === 'national' && (
        <div className="grid grid-cols-2 gap-2">
          <select className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">País…</option>
            {meta.data?.countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
          <select className="input" value={ageBracket} onChange={(e) => setAgeBracket(e.target.value)}>
            <option value="">Categoría de edad…</option>
            {meta.data?.age_brackets.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </div>
      )}
      {ranking.ranking_type === 'country_open' && (
        <select className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
          <option value="">País…</option>
          {meta.data?.countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      )}
      {ranking.ranking_type === 'fip_promises' && (
        <select className="input" value={fipSub} onChange={(e) => setFipSub(e.target.value)}>
          <option value="">SUB…</option>
          {meta.data?.fip_sub_categories.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      )}
      {!!meta.data?.ranking_genders?.length && (
        <div>
          <label className="label">Género (opcional)</label>
          <select className="input" value={genderId} onChange={(e) => setGenderId(e.target.value)}>
            <option value="">Sin género</option>
            {meta.data.ranking_genders.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </div>
      )}
      {editable && (
        <label className="flex items-start gap-2 text-[13px] text-white/80">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={usesCategories}
            onChange={(e) => setUsesCategories(e.target.checked)}
          />
          <span>
            <span className="block">
              {usesMeta?.label || 'Usar categorías de nivel (1ª–8ª)'}
            </span>
            {usesMeta?.hint && (
              <span className="block mt-0.5 text-[11px] text-white/45 leading-snug">
                {usesMeta.hint}
              </span>
            )}
          </span>
        </label>
      )}
      <div className="pt-2 mt-1 border-t border-white/10 space-y-2">
        <div className="text-[11px] uppercase tracking-wide text-white/40">Agrupado en la app</div>

        <div>
          <label className="label">Familia</label>
          <select
            className="input"
            value={familyMode === 'new' ? '__new__' : familyMode === 'none' ? '' : familyKey}
            onChange={(e) => {
              const v = e.target.value;
              if (v === '') { setFamilyMode('none'); return; }
              if (v === '__new__') { setFamilyMode('new'); setFamilyKey(''); return; }
              setFamilyMode('existing');
              setFamilyKey(v);
              setFamilyLabel(families.find((f) => f.key === v)?.label || '');
            }}
          >
            <option value="">Sin familia — tab propio</option>
            {families.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label} ({f.count})
              </option>
            ))}
            <option value="__new__">Nueva familia…</option>
          </select>
          <p className="mt-1 text-[11px] text-white/45 leading-snug">
            Los tableros con la misma familia salen juntos en un solo tab de Discover.
          </p>
        </div>

        {familyMode === 'new' && (
          <div>
            <label className="label">Clave de la familia</label>
            <input
              className="input"
              value={familyKey}
              placeholder="ECU_FEPAD"
              onChange={(e) => setFamilyKey(e.target.value.toUpperCase())}
            />
            <p className="mt-1 text-[11px] text-white/45 leading-snug">
              Interna, no se muestra. Usa la misma en todos los tableros del grupo.
            </p>
          </div>
        )}

        {familyMode !== 'none' && (
          <div>
            <label className="label">Nombre del tab</label>
            <input
              className="input"
              value={familyLabel}
              placeholder="FEPAD"
              onChange={(e) => setFamilyLabel(e.target.value)}
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">Etiqueta de categoría</label>
            <input
              className="input"
              value={categoryLabel}
              placeholder="Primera categoría"
              onChange={(e) => setCategoryLabel(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Año</label>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={2000}
              max={2100}
              value={seasonYear}
              placeholder="2027"
              onChange={(e) => setSeasonYear(e.target.value)}
            />
          </div>
        </div>
        <p className="text-[11px] text-white/45 leading-snug">
          La etiqueta reemplaza el chip de categoría cuando el de edad no alcanza; dos tableros de la
          misma familia no pueden compartir chip. El año separa temporadas en tabs distintos hasta que
          la app tenga el selector.
        </p>
      </div>

      <div className="flex gap-2">
        <button className="btn-primary"><IconCheck size={14} /> Guardar</button>
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

const NUMERIC_ENTRY_KEYS = new Set(['ranking_position', 'category_position', 'ovr']);

function columnsFor(
  columns: EntryColumn[] | undefined,
  rankingType: string,
  usesCategories: boolean,
) {
  return (columns || []).filter((c) => {
    if (c.key === 'national_category_label' && !usesCategories) return false;
    if (c.ranking_types?.length && !c.ranking_types.includes(rankingType)) return false;
    return true;
  });
}

function entryCell(entry: Entry, key: string): ReactNode {
  const value = entry[key as keyof Entry];
  if (key === 'unique_id') {
    if (!value) {
      return (
        <span
          className="text-amber-300 text-xs"
          title="Fila anterior a los IDs. Recibe el ID del CSV en la próxima actualización (por nombre) o puedes escribirlo a mano."
        >
          Sin ID
        </span>
      );
    }
    return <code className="font-mono text-xs text-white/85">{String(value)}</code>;
  }
  if (key === 'ovr') {
    // 180: OVR de PREMIER por puesto, con el estilo de la referencia OVR.
    if (value == null) return '—';
    return <span className="font-semibold text-nova-cyan">{String(value)}</span>;
  }
  if (value == null || value === '') return '—';
  return String(value);
}

/** Igual que el backend: sin espacios en los extremos y en mayúsculas. */
function normalizeUniqueId(raw: string) {
  return raw.trim().toUpperCase();
}

const UNIQUE_ID_RE = /^[A-Z0-9_-]{1,40}$/;

// ---------- entries table ----------
function EntriesTable({
  entries, loading, error, rankingId, rankingType, usesCategories,
}: {
  entries: Entry[];
  loading: boolean;
  error: Error | null;
  rankingId: string;
  rankingType: RankingType;
  usesCategories: boolean;
}) {
  const meta = useMeta();
  const columns = useMemo(
    () => columnsFor(meta.data?.entry_columns, rankingType, usesCategories),
    [meta.data, rankingType, usesCategories],
  );
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [linkingEntry, setLinkingEntry] = useState<Entry | null>(null);

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: EntryInput }) => entriesApi.patch(id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ranking-entries', rankingId] });
      qc.invalidateQueries({ queryKey: ['ranking', rankingId] });
      setEditingId(null);
    },
    onError: (e) => toast.error(e),
  });

  const remove = useMutation({
    mutationFn: (entryId: string) => entriesApi.remove(entryId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ranking-entries', rankingId] });
      qc.invalidateQueries({ queryKey: ['ranking', rankingId] });
    },
    onError: (e) => toast.error(e),
  });

  const unlink = useMutation({
    mutationFn: (entryId: string) => linksApi.unlink(entryId),
    onSuccess: () => {
      toast.success('Vínculo eliminado');
      qc.invalidateQueries({ queryKey: ['ranking-entries', rankingId] });
      qc.invalidateQueries({ queryKey: ['ranking', rankingId] });
      // La cola de vínculos muestra las mismas entradas desde otra vista.
      qc.invalidateQueries({ queryKey: ['links-self'] });
    },
    onError: (e) => toast.error(e),
  });

  const askUnlink = async (e: Entry) => {
    const name = e.matched_athlete?.full_name || e.player_name;
    const ok = await confirm({
      title: 'Desvincular jugador',
      message: `Se romperá el vínculo con "${name}" y se recalculará su OVR. Si todavía no terminó el onboarding, tendrá que volver a hacerlo para recuperar el ranking.`,
      confirmLabel: 'Desvincular',
      danger: true,
    });
    if (ok) unlink.mutate(e.id);
  };

  const askDelete = async (e: Entry) => {
    const ok = await confirm({
      title: 'Eliminar entrada',
      message: `¿Eliminar "${e.player_name}" del ranking?`,
      confirmLabel: 'Eliminar', danger: true,
    });
    if (ok) remove.mutate(e.id);
  };

  const colSpan = columns.length + 2;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full">
        <thead className="bg-white/[.02]">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={
                  'th ' + (NUMERIC_ENTRY_KEYS.has(col.key) ? 'text-right' : 'text-left')
                }
                title={col.hint}
              >
                <div>{col.label}</div>
                {col.hint && (
                  <div className="mt-0.5 max-w-[16rem] text-[10px] font-normal normal-case tracking-normal text-white/40 leading-snug">
                    {col.hint}
                  </div>
                )}
              </th>
            ))}
            <th className="th">Vínculo</th>
            <th className="th w-28 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {(loading || meta.isLoading) && (
            <tr><td className="td text-white/50" colSpan={colSpan}>Cargando…</td></tr>
          )}
          {error && <tr><td className="td text-red-300" colSpan={colSpan}>{error.message}</td></tr>}
          {!loading && !meta.isLoading && entries.length === 0 && (
            <tr><td className="td text-white/50" colSpan={colSpan}>
              Sin entradas. Añade una o importa una lista.
            </td></tr>
          )}
          {!meta.isLoading && entries.map(e => (
            editingId === e.id ? (
              <InlineEditRow
                key={e.id}
                entry={e}
                columns={columns}
                rankingType={rankingType}
                usesCategories={usesCategories}
                onCancel={() => setEditingId(null)}
                onSave={(body) => patch.mutate({ id: e.id, body })}
                saving={patch.isPending}
              />
            ) : (
              <tr key={e.id} className="hover:bg-white/[.02]">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={
                      'td ' +
                      (col.key === 'player_name' ? 'font-medium ' : 'text-white/70 ') +
                      (NUMERIC_ENTRY_KEYS.has(col.key) ? 'text-right tabular-nums' : '')
                    }
                  >
                    {entryCell(e, col.key)}
                  </td>
                ))}
                <td className="td">
                  {e.matched_athlete ? (
                    <div className="flex items-center gap-2 text-xs">
                      {e.matched_athlete.photo_url ? (
                        <img
                          src={e.matched_athlete.photo_url}
                          alt=""
                          className="w-6 h-6 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-white/10" />
                      )}
                      <div>
                        <div className="text-white flex items-center gap-1">
                          {e.matched_athlete.full_name}
                          {e.admin_verified && (
                            <span
                              className="badge border border-emerald-400/40 bg-emerald-400/[.12] text-emerald-200"
                              title="Verificado por admin"
                            >
                              ✓
                            </span>
                          )}
                        </div>
                        <div className="text-white/50">
                          OVR {formatOvr(e.matched_athlete.overall_rating)}
                          {e.linked_by_self && !e.admin_verified && (
                            <span className="ml-1 text-amber-300">· pendiente</span>
                          )}
                        </div>
                      </div>
                      <button
                        className="btn-ghost !px-2 !py-0.5 text-[11px] text-red-300"
                        title="Desvincular este jugador de la entrada"
                        onClick={() => askUnlink(e)}
                        disabled={unlink.isPending}
                      >
                        <IconUnlink size={12} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-white/40 text-xs">Sin vínculo</span>
                      <button
                        className="btn-ghost !px-2 !py-0.5 text-[11px] text-nova-cyan"
                        title="Vincular un jugador a esta entrada"
                        onClick={() => setLinkingEntry(e)}
                      >
                        Vincular
                      </button>
                    </div>
                  )}
                </td>
                <td className="td">
                  <div className="flex justify-end gap-1">
                    <button className="btn-ghost !px-2 !py-1" title="Editar"
                      onClick={() => setEditingId(e.id)}>
                      <IconEdit size={14} />
                    </button>
                    <button className="btn-ghost !px-2 !py-1 text-red-300" title="Eliminar"
                      onClick={() => askDelete(e)}>
                      <IconTrash size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            )
          ))}
        </tbody>
      </table>
      <LinkAthleteModal
        entry={linkingEntry}
        rankingId={rankingId}
        onClose={() => setLinkingEntry(null)}
      />
    </div>
  );
}

function InlineEditRow({
  entry, columns, rankingType, usesCategories, onCancel, onSave, saving,
}: {
  entry: Entry;
  columns: EntryColumn[];
  rankingType: RankingType;
  usesCategories: boolean;
  onCancel: () => void;
  onSave: (body: EntryInput) => void;
  saving: boolean;
}) {
  const meta = useMeta();
  const confirm = useConfirm();
  const toast = useToast();
  const categoryColumn = columns.find((c) => c.key === 'national_category_label');
  const showCategory = usesCategories && !!categoryColumn;
  const allowBlankCategory = !!categoryColumn?.allow_blank_edit_types?.includes(rankingType);
  const [uniqueId, setUniqueId] = useState(entry.unique_id ?? '');
  const [name, setName] = useState(entry.player_name);
  const [pos, setPos] = useState(String(entry.ranking_position ?? ''));
  const [country, setCountry] = useState(entry.country ?? '');
  const [categoryPosition, setCategoryPosition] = useState(
    entry.category_position != null ? String(entry.category_position) : '',
  );
  const [nationalCategory, setNationalCategory] = useState(entry.national_category ?? '');

  const save = async () => {
    const p = Number(pos);
    if (!name.trim() || !Number.isFinite(p) || p < 1) return;
    if (showCategory && !nationalCategory && !allowBlankCategory) return;
    const body: EntryInput = {
      player_name: name.trim(),
      ranking_position: p,
      category_position: categoryPosition.trim() ? Number(categoryPosition) : null,
    };
    const uid = normalizeUniqueId(uniqueId);
    if (uid) {
      if (!UNIQUE_ID_RE.test(uid)) {
        toast.push('error', 'El ID solo admite letras, números, "-" y "_" (máximo 40 caracteres)');
        return;
      }
      if (uid !== (entry.unique_id ?? '')) {
        const ok = await confirm({
          title: 'Cambiar el ID',
          message: (
            <>
              El ID pasa de <code className="font-mono">{entry.unique_id || 'sin ID'}</code> a{' '}
              <code className="font-mono">{uid}</code>. Cámbialo también en el CSV del cliente:
              si no coinciden, en la próxima actualización
              {entry.matched_athlete ? ` ${entry.matched_athlete.full_name} perderá el ranking.` : ' esta fila se borrará.'}
            </>
          ),
          confirmLabel: 'Cambiar ID',
        });
        if (!ok) return;
      }
      body.unique_id = uid;
    } else if (entry.unique_id) {
      toast.push('error', 'El ID es obligatorio');
      return;
    }
    if (country) body.country = country;
    if (showCategory) body.national_category = nationalCategory;
    onSave(body);
  };

  return (
    <tr className="bg-white/[.02]">
      {columns.map((col) => (
        <td key={col.key} className={'td' + (col.key === 'ovr' ? ' text-right tabular-nums' : '')}>
          {/* 180: el OVR sale del puesto; no se edita (se ve el de antes de guardar). */}
          {col.key === 'ovr' && entryCell(entry, 'ovr')}
          {col.key === 'unique_id' && (
            <input
              className="input !py-1 !px-2 w-32 font-mono text-xs uppercase"
              value={uniqueId}
              placeholder="NAC-0001"
              maxLength={40}
              onChange={(e) => setUniqueId(e.target.value)}
              aria-label="ID"
            />
          )}
          {col.key === 'player_name' && (
            <div className="space-y-1.5 min-w-[180px]">
              <input className="input !py-1 !px-2" value={name} onChange={(e) => setName(e.target.value)} />
              <select
                className="input !py-1 !px-2"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                aria-label="País"
              >
                <option value="">País…</option>
                {meta.data?.countries.map(c => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </div>
          )}
          {col.key === 'national_category_label' && (
            <select
              className="input !py-1 !px-2"
              value={nationalCategory}
              onChange={(e) => setNationalCategory(e.target.value)}
            >
              <option value="">—</option>
              {meta.data?.national_categories?.map(c => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          )}
          {col.key === 'ranking_position' && (
            <input
              className="input !py-1 !px-2 w-24 text-right tabular-nums"
              inputMode="numeric"
              value={pos}
              onChange={(e) => setPos(e.target.value.replace(/[^0-9]/g, ''))}
            />
          )}
          {col.key === 'category_position' && (
            <input
              className="input !py-1 !px-2 w-24 text-right tabular-nums"
              inputMode="numeric"
              value={categoryPosition}
              onChange={(e) => setCategoryPosition(e.target.value.replace(/[^0-9]/g, ''))}
            />
          )}
        </td>
      ))}
      <td className="td text-white/40">—</td>
      <td className="td">
        <div className="flex justify-end gap-1">
          <button className="btn-primary !px-2 !py-1" onClick={save} disabled={saving}>
            <IconCheck size={14} />
          </button>
          <button className="btn-ghost !px-2 !py-1" onClick={onCancel}>
            <IconX size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
}

// ---------- add entry ----------
function AddEntryPanel({
  rankingId, rankingType, usesCategories, onDone,
}: {
  rankingId: string;
  rankingType: RankingType;
  usesCategories: boolean;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const meta = useMeta();
  const columns = columnsFor(meta.data?.entry_columns, rankingType, usesCategories);
  const labelOf = (key: string) => columns.find((c) => c.key === key)?.label;
  const showCategory = usesCategories;
  const [uniqueId, setUniqueId] = useState('');
  const [name, setName] = useState('');
  const [pos, setPos] = useState('');
  const [country, setCountry] = useState('');
  const [categoryPosition, setCategoryPosition] = useState('');
  const [nationalCategory, setNationalCategory] = useState('');
  const uid = normalizeUniqueId(uniqueId);
  const uidInvalid = !!uid && !UNIQUE_ID_RE.test(uid);

  const create = useMutation({
    mutationFn: () => {
      const body: EntryInput = {
        unique_id: uid,
        player_name: name.trim(),
        ranking_position: Number(pos),
      };
      if (country) body.country = country;
      if (categoryPosition.trim()) body.category_position = Number(categoryPosition);
      if (showCategory) body.national_category = nationalCategory;
      return entriesApi.create(rankingId, body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ranking-entries', rankingId] });
      qc.invalidateQueries({ queryKey: ['ranking', rankingId] });
      toast.success('Entrada añadida');
      onDone();
    },
    onError: (e) => toast.error(e),
  });

  const canSubmit = uid && !uidInvalid && name.trim() && pos && (!showCategory || nationalCategory);

  return (
    <div className="card p-4">
      <div className="text-xs uppercase tracking-wider text-white/50 mb-3">Añadir entrada</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field
          label={labelOf('unique_id') || 'ID'}
          hint={
            uidInvalid
              ? 'Solo letras, números, "-" y "_" (máximo 40 caracteres).'
              : 'El mismo ID que tiene el jugador en el CSV del cliente.'
          }
        >
          <input
            className={'input font-mono uppercase ' + (uidInvalid ? 'border-red-400/60' : '')}
            value={uniqueId}
            placeholder="NAC-0001"
            maxLength={40}
            onChange={(e) => setUniqueId(e.target.value)}
          />
        </Field>
        <Field label={labelOf('player_name')}>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {showCategory && (
          <Field label={labelOf('national_category_label')}>
            <select
              className="input"
              value={nationalCategory}
              onChange={(e) => setNationalCategory(e.target.value)}
            >
              <option value="">Selecciona…</option>
              {meta.data?.national_categories?.map(c => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label={labelOf('category_position')} hint={columns.find(c => c.key === 'category_position')?.hint}>
          <input
            className="input tabular-nums"
            inputMode="numeric"
            value={categoryPosition}
            onChange={(e) => setCategoryPosition(e.target.value.replace(/[^0-9]/g, ''))}
          />
        </Field>
        <Field label={labelOf('ranking_position')} hint={columns.find(c => c.key === 'ranking_position')?.hint}>
          <input
            className="input tabular-nums"
            inputMode="numeric"
            value={pos}
            onChange={(e) => setPos(e.target.value.replace(/[^0-9]/g, ''))}
          />
        </Field>
        <Field label="País">
          <select className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">Opcional</option>
            {meta.data?.countries.map(c => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex gap-2 mt-3 justify-end">
        <button className="btn" onClick={onDone}>Cancelar</button>
        <button
          className="btn-primary"
          onClick={() => canSubmit && create.mutate()}
          disabled={!canSubmit || create.isPending}
        >
          Añadir
        </button>
      </div>
    </div>
  );
}

function Field({
  label, hint, children,
}: {
  label?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      {label && <span className="label">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-[11px] text-white/40 leading-snug">{hint}</span>}
    </label>
  );
}

// ---------- OVR reference ----------
/** Para Primera: el #1 cambia según el tablero (87 FEPAD / 88 circuito). */
const OTHER_BOARD: Record<string, { key: string; where: string }> = {
  national: { key: 'country_open', where: 'de un circuito' },
  country_open: { key: 'national', where: 'de FEPAD' },
};

function OvrReference({
  rankingType, usesCategories, meta, categories,
}: {
  rankingType: string;
  usesCategories: boolean;
  meta?: Record<string, OvrReferenceBoard>;
  categories?: MetaOption[];
}) {
  const ref = meta?.[rankingType];
  const canPickCategory = usesCategories
    && !!ref?.by_category
    && (rankingType === 'national' || rankingType === 'country_open');
  const [categoryId, setCategoryId] = useState('primera');

  if (!ref) return <div className="text-white/40 text-xs">Sin referencia para este tipo.</div>;

  const band = canPickCategory ? ref.by_category?.[categoryId] : undefined;
  const table = band?.table ?? ref.table;
  const beyond = band?.beyond ?? ref.beyond;
  const spans = compactOvrRows(table, band?.piso);
  const other = OTHER_BOARD[rankingType];
  const otherBands = other ? meta?.[other.key]?.by_category : undefined;
  const rangeOf = (id: string) => {
    const b = ref.by_category?.[id];
    if (!b) return null;
    const o = otherBands?.[id];
    return categoryRangeText(id, b, o && other ? { cap: o.cap, where: other.where } : null);
  };
  const categoryIds = Object.keys(ref.by_category || {});

  return (
    <div>
      {canPickCategory && (
        <div className="mb-3 space-y-2">
          {ref.categories_note && (
            <p className="text-[11px] text-white/50 leading-relaxed">{ref.categories_note}</p>
          )}
          <ul className="text-[11px] leading-relaxed" aria-label="Rango de OVR de cada categoría">
            {categoryIds.map((id) => (
              <li key={id} className={id === categoryId ? 'text-white font-semibold' : 'text-white/60'}>
                {rangeOf(id)}
              </li>
            ))}
          </ul>
          <label className="block">
            <span className="label !mb-1">Ver la tabla de</span>
            <select
              className="input !py-1.5 !text-xs"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {(categories || categoryIds.map((id) => ({ id, label: id }))).map((c) => (
                <option key={c.id} value={c.id}>{c.label || c.id}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {!canPickCategory && usesCategories === false
        && (rankingType === 'national' || rankingType === 'country_open') && (
        <p className="text-[11px] text-white/50 mb-2 leading-relaxed">
          Este tablero no usa categorías 1ª–8ª: el OVR sale del puesto en el ranking acumulado.
        </p>
      )}
      <table className="w-full text-xs">
        <thead>
          <tr>
            <th className="th text-left !py-1">
              {canPickCategory ? 'Puesto en la categoría' : 'Puesto'}
            </th>
            <th className="th text-right !py-1">OVR</th>
          </tr>
        </thead>
        <tbody>
          {spans.map((r) => (
            <tr key={r.from}>
              <td className="td !py-1 text-white/70">{positionsLabel(r)}</td>
              <td className="td !py-1 text-right tabular-nums font-semibold text-nova-cyan">
                {r.ovr}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[11px] text-white/50 mt-2 leading-relaxed">{beyond}</p>
    </div>
  );
}
