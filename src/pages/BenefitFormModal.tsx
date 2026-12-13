import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';
import { benefitsApi, type PartnerBenefitInput } from '@/api/endpoints';
import type { PartnerBenefit } from '@/types';

const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
const IMAGE_HINT = 'Opcional. JPEG, PNG o WebP, máx. 5 MB.';

type Props = {
  open: boolean;
  onClose: () => void;
  /** null = crear; con valor = editar ese beneficio. */
  benefit: PartnerBenefit | null;
};

export function BenefitFormModal({ open, onClose, benefit }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const editing = !!benefit;

  const [companyName, setCompanyName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [displayOrder, setDisplayOrder] = useState('0');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  // La imagen existente ya se quitó (DELETE confirmado) pero el `benefit` que
  // llega por props es una foto fija de cuando se abrió el modal: sin este
  // flag local, el placeholder seguiría mostrando la imagen vieja hasta que
  // la lista se vuelva a abrir.
  const [existingImageRemoved, setExistingImageRemoved] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCompanyName(benefit?.company_name || '');
    setTitle(benefit?.title || '');
    setDescription(benefit?.description || '');
    setLinkUrl(benefit?.link_url || '');
    setIsActive(benefit?.is_active ?? true);
    setDisplayOrder(String(benefit?.display_order ?? 0));
    setImageFile(null);
    setExistingImageRemoved(false);
  }, [open, benefit]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const save = useMutation({
    mutationFn: async (body: PartnerBenefitInput) => {
      const { benefit: saved } = editing
        ? await benefitsApi.update(benefit!.id, body)
        : await benefitsApi.create(body);
      if (imageFile) {
        try {
          await benefitsApi.uploadImage(saved.id, imageFile);
        } catch (err) {
          return { saved, imageError: err };
        }
      }
      return { saved, imageError: null as unknown };
    },
    onSuccess: ({ imageError }) => {
      toast.success(editing ? 'Beneficio actualizado' : 'Beneficio creado');
      if (imageError) {
        toast.error(
          imageError instanceof Error
            ? `Se guardó, pero no se pudo subir la imagen: ${imageError.message}`
            : 'Se guardó, pero no se pudo subir la imagen. Puedes reintentarlo editando el beneficio.',
        );
      }
      qc.invalidateQueries({ queryKey: ['partner-benefits'] });
      onClose();
    },
    onError: (e) => toast.error(e),
  });

  const removeImage = useMutation({
    mutationFn: () => benefitsApi.removeImage(benefit!.id),
    onSuccess: () => {
      toast.success('Imagen quitada');
      setExistingImageRemoved(true);
      qc.invalidateQueries({ queryKey: ['partner-benefits'] });
    },
    onError: (e) => toast.error(e),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) return toast.push('error', 'Falta el nombre de la empresa');
    if (!title.trim()) return toast.push('error', 'Falta el título');

    const order = Number(displayOrder);
    const body: PartnerBenefitInput = {
      company_name: companyName.trim(),
      title: title.trim(),
      description: description.trim() || null,
      link_url: linkUrl.trim() || null,
      is_active: isActive,
      display_order: Number.isFinite(order) ? Math.trunc(order) : 0,
    };

    save.mutate(body);
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar beneficio' : 'Nuevo beneficio'}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Empresa</label>
          <input
            className="input"
            placeholder="p.ej. Wilson"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Título</label>
          <input
            className="input"
            placeholder="p.ej. 20% en paletas"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Descripción (opcional)</label>
          <textarea
            className="input"
            rows={3}
            placeholder="Detalle corto del beneficio"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Link (opcional)</label>
          <input
            className="input"
            placeholder="https://…"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Imagen (opcional)</label>
          <p className="text-[11px] text-white/45 mb-2 leading-snug">{IMAGE_HINT}</p>
          <div className="flex items-center gap-3">
            {imagePreview ? (
              <img
                src={imagePreview}
                alt="Vista previa"
                className="shrink-0 rounded-lg object-cover border border-white/15 bg-white/5"
                style={{ width: 48, height: 48 }}
              />
            ) : benefit?.image_url && !existingImageRemoved ? (
              <img
                src={benefit.image_url}
                alt=""
                className="shrink-0 rounded-lg object-cover border border-white/15 bg-white/5"
                style={{ width: 48, height: 48 }}
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <input
                type="file"
                accept={IMAGE_ACCEPT}
                disabled={save.isPending || removeImage.isPending}
                className="block w-full text-[12px] text-white/60 file:mr-3 file:rounded-md file:border file:border-line file:bg-night-800 file:px-3 file:py-1.5 file:text-[12px] file:text-white/80 hover:file:bg-night-700"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              />
              {imageFile ? (
                <button
                  type="button"
                  className="mt-1 text-[11px] text-white/50 hover:text-white/80"
                  onClick={() => setImageFile(null)}
                >
                  Quitar selección
                </button>
              ) : benefit?.image_url && !existingImageRemoved ? (
                <button
                  type="button"
                  className="mt-1 text-[11px] text-red-300/80 hover:text-red-300"
                  disabled={removeImage.isPending}
                  onClick={() => removeImage.mutate()}
                >
                  {removeImage.isPending ? 'Quitando…' : 'Quitar imagen'}
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Orden</label>
            <input
              className="input"
              type="number"
              value={displayOrder}
              onChange={(e) => setDisplayOrder(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-[13px] text-white/80 mt-6">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Activo
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear beneficio'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
