import { useState, useEffect, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/ui/Modal';
import { useMeta } from '@/hooks/useMeta';
import { rankingsApi, type CreateRankingBody } from '@/api/endpoints';
import type { RankingType, RankingCreateField } from '@/types';
import { useToast } from '@/ui/Toast';
import { useNavigate } from 'react-router-dom';
import { RankingLogoFileInput, RankingLogoThumb, RANKING_LOGO_HINT } from '@/ui/RankingLogoThumb';

type Props = { open: boolean; onClose: () => void };

// Fallback si el backend no manda create_ranking_bodies (highly defensive)
const DEFAULT_FIELDS: Record<string, RankingCreateField[]> = {
  national: ['display_name', 'country', 'age_bracket'],
  country_open: ['display_name', 'country'],
  fip: ['display_name'],
  fip_promises: ['display_name', 'fip_sub_category'],
};

export function CreateRankingModal({ open, onClose }: Props) {
  const meta = useMeta();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();

  const types = meta.data?.ranking_types || [];
  const usesMeta = meta.data?.uses_national_categories;
  const [type, setType] = useState<RankingType | ''>('');
  const [displayName, setDisplayName] = useState('');
  const [country, setCountry] = useState('');
  const [ageBracket, setAgeBracket] = useState('');
  const [fipSub, setFipSub] = useState('');
  const [genderId, setGenderId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [usesCategories, setUsesCategories] = useState(true);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  const showUsesToggle = !!type && (
    usesMeta?.editable_ranking_types?.includes(type as RankingType)
    || type === 'national'
    || type === 'country_open'
  );

  useEffect(() => {
    if (open) {
      const initial = (types[0]?.id as RankingType | undefined) || '';
      setType(initial);
      setDisplayName('');
      setCountry('');
      setAgeBracket('');
      setFipSub('');
      setGenderId('');
      setIsActive(true);
      setLogoFile(null);
      setLogoPreview(null);
      const def = initial
        ? (usesMeta?.default_by_type?.[initial] ?? (initial === 'national' || initial === 'country_open'))
        : true;
      setUsesCategories(def);
    }
  }, [open, types, usesMeta]);

  useEffect(() => {
    if (!logoFile) {
      setLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  useEffect(() => {
    if (!type) return;
    const def = usesMeta?.default_by_type?.[type]
      ?? (type === 'national' || type === 'country_open');
    setUsesCategories(def);
  }, [type, usesMeta]);

  const requiredFields: RankingCreateField[] = useMemo(() => {
    if (!type) return [];
    const fromMeta = meta.data?.create_ranking_bodies?.[type]?.required_fields;
    return fromMeta || DEFAULT_FIELDS[type] || ['display_name'];
  }, [type, meta.data]);

  const create = useMutation({
    mutationFn: async (body: CreateRankingBody) => {
      const { ranking } = await rankingsApi.create(body);
      // El create no depende del logo: si falla el upload, el ranking ya existe.
      if (logoFile) {
        try {
          await rankingsApi.uploadLogo(ranking.id, logoFile);
        } catch (err) {
          return { ranking, logoError: err };
        }
      }
      return { ranking, logoError: null as unknown };
    },
    onSuccess: ({ ranking, logoError }) => {
      toast.success('Ranking creado');
      if (logoError) {
        toast.error(
          logoError instanceof Error
            ? `El ranking se creó, pero no se pudo subir el logo: ${logoError.message}`
            : 'El ranking se creó, pero no se pudo subir el logo. Puedes reintentarlo en el editor.',
        );
      }
      qc.invalidateQueries({ queryKey: ['rankings'] });
      onClose();
      nav(`/rankings/${ranking.id}`);
    },
    onError: (e) => toast.error(e),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!type) return toast.push('error', 'Selecciona el tipo');
    if (!displayName.trim()) return toast.push('error', 'Falta el nombre');

    const body: CreateRankingBody = {
      ranking_type: type,
      display_name: displayName.trim(),
      is_active: isActive,
    };

    if (requiredFields.includes('country')) {
      if (!country) return toast.push('error', 'Selecciona país');
      body.country = country;
    }
    if (requiredFields.includes('age_bracket')) {
      if (!ageBracket) return toast.push('error', 'Selecciona categoría de edad');
      body.age_bracket = ageBracket;
    }
    if (requiredFields.includes('fip_sub_category')) {
      if (!fipSub) return toast.push('error', 'Selecciona SUB');
      body.fip_sub_category = fipSub;
    }
    if (meta.data?.ranking_genders) {
      body.gender_id = genderId || null;
    }
    if (showUsesToggle) {
      body.uses_national_categories = usesCategories;
    }

    create.mutate(body);
  };

  return (
    <Modal open={open} onClose={onClose} title="Nuevo ranking">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Tipo</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {types.map(t => (
              <button
                key={t.id} type="button"
                onClick={() => setType(t.id as RankingType)}
                className={
                  'rounded-lg border px-3 py-2 text-[13px] transition-colors ' +
                  'duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ' +
                  (type === t.id
                    ? 'border-white/40 bg-white/[.08] text-white'
                    : 'border-line bg-night-800 text-white/70 hover:bg-night-700')
                }
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Nombre visible</label>
          <input
            className="input"
            placeholder="p.ej. Open Ecuador 2026"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>

        {!!meta.data?.ranking_genders?.length && (
          <div>
            <label className="label">Género (opcional)</label>
            <select className="input" value={genderId} onChange={(e) => setGenderId(e.target.value)}>
              <option value="">Sin género</option>
              {meta.data.ranking_genders.map(g => (
                <option key={g.id} value={g.id}>{g.label}</option>
              ))}
            </select>
          </div>
        )}

        {requiredFields.includes('country') && (
          <div>
            <label className="label">País</label>
            <select className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="">Selecciona…</option>
              {meta.data?.countries.map(c => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </div>
        )}

        {requiredFields.includes('age_bracket') && (
          <div>
            <label className="label">Categoría de edad</label>
            <select className="input" value={ageBracket} onChange={(e) => setAgeBracket(e.target.value)}>
              <option value="">Selecciona…</option>
              {meta.data?.age_brackets.map(a => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </div>
        )}

        {requiredFields.includes('fip_sub_category') && (
          <div>
            <label className="label">Categoría SUB</label>
            <select className="input" value={fipSub} onChange={(e) => setFipSub(e.target.value)}>
              <option value="">Selecciona…</option>
              {meta.data?.fip_sub_categories.map(a => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </div>
        )}

        {showUsesToggle && (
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

        <div>
          <label className="label">Logo (opcional)</label>
          <p className="text-[11px] text-white/45 mb-2 leading-snug">{RANKING_LOGO_HINT}</p>
          <div className="flex items-center gap-3">
            {logoPreview ? <RankingLogoThumb url={logoPreview} size={40} alt="Vista previa" /> : null}
            <div className="min-w-0 flex-1">
              <RankingLogoFileInput
                onChange={setLogoFile}
                disabled={create.isPending}
              />
              {logoFile ? (
                <button
                  type="button"
                  className="mt-1 text-[11px] text-white/50 hover:text-white/80"
                  onClick={() => setLogoFile(null)}
                >
                  Quitar selección
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2 text-[13px] text-white/80">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          Activo al crear
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={create.isPending}>
            {create.isPending ? 'Creando…' : 'Crear ranking'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
