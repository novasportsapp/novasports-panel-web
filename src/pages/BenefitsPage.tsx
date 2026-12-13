import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { benefitsApi } from '@/api/endpoints';
import { useToast } from '@/ui/Toast';
import { useConfirm } from '@/ui/Confirm';
import { SkeletonRows } from '@/ui/Skeleton';
import { EmptyState } from '@/ui/EmptyState';
import { StatusDot } from '@/ui/Badge';
import { IconPlus, IconTrash } from '@/ui/Icons';
import type { PartnerBenefit } from '@/types';
import { BenefitFormModal } from './BenefitFormModal';

export function BenefitsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();

  const q = useQuery({
    queryKey: ['partner-benefits'],
    queryFn: () => benefitsApi.list(),
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PartnerBenefit | null>(null);

  const toggleActive = useMutation({
    mutationFn: (b: PartnerBenefit) => benefitsApi.update(b.id, { is_active: !b.is_active }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['partner-benefits'] });
    },
    onError: (e) => toast.error(e),
  });

  const remove = useMutation({
    mutationFn: (id: string) => benefitsApi.remove(id),
    onSuccess: () => {
      toast.success('Beneficio eliminado');
      qc.invalidateQueries({ queryKey: ['partner-benefits'] });
    },
    onError: (e) => toast.error(e),
  });

  const askRemove = async (b: PartnerBenefit) => {
    const ok = await confirm({
      title: 'Eliminar beneficio',
      message: (
        <p>
          Se eliminará <b>{b.title}</b> de <b>{b.company_name}</b>. Dejará de verse en la app.
        </p>
      ),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (ok) remove.mutate(b.id);
  };

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (b: PartnerBenefit) => {
    setEditing(b);
    setFormOpen(true);
  };

  const rows = q.data?.benefits || [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[17px] font-semibold" style={{ letterSpacing: '-0.02em' }}>
            Beneficios
          </h1>
          <p className="text-[12.5px] text-white/50 mt-0.5">
            Promociones de empresas aliadas que ven jugadores y coaches en la app.
          </p>
        </div>
        <button className="btn-primary" onClick={openCreate}>
          <IconPlus size={14} /> Nuevo beneficio
        </button>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full">
          <thead className="bg-white/[.02]">
            <tr>
              <th className="th w-14"></th>
              <th className="th">Empresa</th>
              <th className="th">Título</th>
              <th className="th w-24">Orden</th>
              <th className="th w-28">Estado</th>
              <th className="th w-48 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && <SkeletonRows rows={4} cols={6} />}
            {q.isError && (
              <tr>
                <td className="td text-red-300" colSpan={6}>
                  {(q.error as Error).message}
                </td>
              </tr>
            )}
            {!q.isLoading && !q.isError && rows.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState
                    compact
                    title="Sin beneficios todavía"
                    hint="Crea el primero para que jugadores y coaches lo vean en la app."
                    action={
                      <button className="btn-primary" onClick={openCreate}>
                        <IconPlus size={14} /> Nuevo beneficio
                      </button>
                    }
                  />
                </td>
              </tr>
            )}
            {rows.map((b) => (
              <tr key={b.id} className="hover:bg-white/[.02] align-top">
                <td className="td">
                  {b.image_url ? (
                    <img
                      src={b.image_url}
                      alt=""
                      className="rounded-lg object-cover border border-white/15 bg-white/5"
                      style={{ width: 36, height: 36 }}
                    />
                  ) : (
                    <div
                      className="rounded-lg border border-dashed border-white/20 bg-white/[.03]"
                      style={{ width: 36, height: 36 }}
                      aria-hidden
                    />
                  )}
                </td>
                <td className="td font-medium max-w-[180px]">
                  <div className="truncate" title={b.company_name}>
                    {b.company_name}
                  </div>
                </td>
                <td className="td max-w-md">
                  <div className="text-[13px] truncate" title={b.title}>
                    {b.title}
                  </div>
                  {b.description && (
                    <div className="text-[11px] text-white/45 mt-0.5 leading-snug line-clamp-2 max-w-md">
                      {b.description}
                    </div>
                  )}
                </td>
                <td className="td text-white/70 tabular-nums">{b.display_order}</td>
                <td className="td">
                  <button
                    className="inline-flex items-center gap-1.5 text-[12.5px] text-white/70 hover:text-white"
                    onClick={() => toggleActive.mutate(b)}
                    disabled={toggleActive.isPending}
                  >
                    <StatusDot active={b.is_active} />
                    {b.is_active ? 'Activo' : 'Inactivo'}
                  </button>
                </td>
                <td className="td">
                  <div className="flex justify-end gap-1.5">
                    <button className="btn-ghost !py-1 !px-2.5 text-xs" onClick={() => openEdit(b)}>
                      Editar
                    </button>
                    <button
                      className="btn-danger !py-1 !px-2.5 text-xs"
                      onClick={() => askRemove(b)}
                      disabled={remove.isPending}
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <BenefitFormModal open={formOpen} onClose={() => setFormOpen(false)} benefit={editing} />
    </div>
  );
}
