import { apiRequest } from './client';
import type { MergeAppOvr, MergeBatchResponse, MergePair } from '@/lib/mergeBatch';
import type { TieOrderBody, TieOrderResult } from '@/lib/tieOrder';
import type {
  OvrChangePreview, OvrChangeSendResult,
  Admin, Entry, LinkedEntry, Meta, RankingSummary, RankingEntryFormat, Session, RankingType,
  UserRow, AccountStatus, AccountStatusChange, PanelAdminRow, StorageCleanupSummary,
  ReportRow, ReportsMeta, ReportStatus, ReportsQueue,
  CoachTestimonial, TestimonialFilter, CoachCertification, CertificationFilter,
  CoachesPendingCounts, ImportMode, ImportSummary,
  TournamentWin, TournamentWinFilter, CreateTournamentWinInput, UpdateTournamentWinInput,
  PillarSeedState, PillarSeedPatchBody,
  AdminAchievement, AdminEvaluation,
  ContextOvrState,
  OvrContext,
  PartnerBenefit,
  RankingNovaGroup, RankingNovaGender, RankingNovaListResult, RankingNovaPlayerDetail,
  RankingNovaPromotionDeleteResult, RankingNovaPromotionsResult, RankingNovaSplitResult,
  RankingNovaPlayer, RankingNovaManualPatch, RankingNovaDuplicatesResult, RankingNovaRecalcSummary,
  RankingNovaSearchPlayer, RankingNovaConfig,
} from '@/types';

// ---------- auth ----------
export const authApi = {
  sendCode: (email: string) =>
    apiRequest<{ message: string; email: string }>(
      '/admin/auth/send-code',
      { method: 'POST', body: { email }, auth: false }
    ),
  verifyCode: (email: string, code: string) =>
    apiRequest<{ session: Session; admin: Admin }>(
      '/admin/auth/verify-code',
      { method: 'POST', body: { email, code }, auth: false }
    ),
  me: () => apiRequest<{ admin: Admin }>('/admin/auth/me'),
  logout: () => apiRequest<{ success?: boolean }>(
    '/admin/auth/logout', { method: 'POST' }
  ),
};

// ---------- meta ----------
export const metaApi = {
  get: () => apiRequest<Meta>('/admin/rankings/meta'),
};

// ---------- rankings ----------
export type RankingsFilter = {
  ranking_type?: RankingType;
  country?: string;
  age_bracket?: string;
  is_active?: boolean;
};

export type CreateRankingBody = {
  ranking_type: RankingType;
  display_name: string;
  country?: string;
  age_bracket?: string;
  fip_sub_category?: string;
  gender_id?: string | null;
  is_active?: boolean;
  uses_national_categories?: boolean;
};

export type PatchRankingBody = Partial<{
  display_name: string;
  is_active: boolean;
  country: string;
  age_bracket: string;
  fip_sub_category: string;
  gender_id: string | null;
  uses_national_categories: boolean;
  /** Agrupado en Discover. '' o null borran la columna. */
  family_key: string | null;
  family_label: string | null;
  category_label: string | null;
  season_year: number | null;
}>;

export type RankingPatchResult = {
  ranking: RankingSummary;
  warnings?: Array<{ code: string; count: number; message: string }>;
};

export type ReorderRankingsBody = {
  ordered_ids: string[];
};

export const rankingsApi = {
  list: (filter: RankingsFilter = {}) =>
    apiRequest<{ rankings: RankingSummary[] }>('/admin/rankings', { query: filter as any }),
  get: (id: string) =>
    apiRequest<{ ranking: RankingSummary }>(`/admin/rankings/${id}`),
  create: (body: CreateRankingBody) =>
    apiRequest<{ ranking: RankingSummary }>('/admin/rankings', { method: 'POST', body }),
  patch: (id: string, body: PatchRankingBody) =>
    apiRequest<RankingPatchResult>(`/admin/rankings/${id}`, { method: 'PATCH', body }),
  remove: (id: string) =>
    apiRequest<{ deleted: true; recalculated_athletes: number }>(
      `/admin/rankings/${id}`, { method: 'DELETE' }
    ),
  recalc: (id: string) =>
    apiRequest<{ recalculated_athletes: number }>(
      `/admin/rankings/${id}/recalc`, { method: 'POST' }
    ),
  /** Reordena el grupo completo (tipo + país si aplica). */
  reorder: (body: ReorderRankingsBody) =>
    apiRequest<{ rankings: RankingSummary[] }>(
      '/admin/rankings/reorder',
      { method: 'PUT', body },
    ),
  csvExamplePath: (id: string) => `/admin/rankings/${id}/csv-example`,
  /** Multipart field `logo`. No forma parte del create; fallos no deshacen el ranking. */
  uploadLogo: (id: string, file: File) => {
    const body = new FormData();
    body.append('logo', file);
    return apiRequest<{ ranking: RankingSummary }>(
      `/admin/rankings/${id}/logo`,
      { method: 'POST', body },
    );
  },
  removeLogo: (id: string) =>
    apiRequest<{ ranking: RankingSummary }>(
      `/admin/rankings/${id}/logo`,
      { method: 'DELETE' },
    ),
};

// ---------- entries ----------
export type EntryInput = {
  unique_id?: string;
  player_name: string;
  ranking_position: number;
  category_position?: number | null;
  country?: string;
  national_category?: string;
};

export const entriesApi = {
  list: (rankingId: string, params: { search?: string; linked?: boolean } = {}) =>
    apiRequest<{
      ranking: RankingSummary;
      entries: Entry[];
      entry_format?: RankingEntryFormat;
    }>(
      `/admin/rankings/${rankingId}/entries`,
      { query: params }
    ),
  create: (rankingId: string, body: EntryInput) =>
    apiRequest<{ entry: Entry }>(
      `/admin/rankings/${rankingId}/entries`, { method: 'POST', body }
    ),
  /** Con `preview: true` el backend no escribe nada: devuelve lo que pasaría. */
  importCsv: (
    rankingId: string,
    body: { csv: string; mode: ImportMode; preview: boolean }
  ) =>
    apiRequest<ImportSummary>(
      `/admin/rankings/${rankingId}/entries/import-csv`, { method: 'POST', body }
    ),
  patch: (entryId: string, body: Partial<EntryInput>) =>
    apiRequest<{ entry: Entry }>(
      `/admin/rankings/entries/${entryId}`, { method: 'PATCH', body }
    ),
  remove: (entryId: string) =>
    apiRequest<{ deleted: true }>(
      `/admin/rankings/entries/${entryId}`, { method: 'DELETE' }
    ),
  idPhoto: (entryId: string) =>
    apiRequest<{ signed_url: string; expires_in: number; uploaded_at?: string | null }>(
      `/admin/rankings/entries/${entryId}/id-photo`
    ),
};

// ---------- users ----------
export type UsersFilter = {
  q?: string;
  role?: string;
  account_status?: AccountStatus | '';
  limit?: number;
  offset?: number;
};

export const usersApi = {
  list: (filter: UsersFilter = {}) =>
    apiRequest<{ users: UserRow[]; total?: number; limit?: number; offset?: number }>(
      '/admin/users', { query: filter as any }
    ),
  patchAccount: (userId: string, body: AccountStatusChange) =>
    apiRequest<{ user: UserRow }>(
      `/admin/users/${userId}/account`, { method: 'PATCH', body }
    ),
  patchOvr: (
    userId: string,
    body: { overall_rating: number } | { clear_override: true }
  ) =>
    apiRequest<{ user: UserRow }>(
      `/admin/users/${userId}/ovr`, { method: 'PATCH', body }
    ),
  getContextOvr: (userId: string) =>
    apiRequest<{ age_bracket: string | null; context_ovr: ContextOvrState }>(
      `/admin/users/${userId}/ovr-context`
    ),
  patchContextOvr: (
    userId: string,
    body: { context: OvrContext; ovr: number } | { context: OvrContext; clear: true }
  ) =>
    apiRequest<{ context_ovr: { category: number | null; open: number | null } }>(
      `/admin/users/${userId}/ovr-context`, { method: 'PATCH', body }
    ),
  getPillarSeed: (userId: string) =>
    apiRequest<{ seed: PillarSeedState }>(`/admin/users/${userId}/pillar-seed`),
  patchPillarSeed: (userId: string, body: PillarSeedPatchBody) =>
    apiRequest<{ seed: PillarSeedState; message?: string }>(
      `/admin/users/${userId}/pillar-seed`,
      { method: 'PATCH', body }
    ),
  patchWizard: (userId: string, granted: boolean) =>
    apiRequest<{ user: UserRow }>(
      `/admin/users/${userId}/wizard`,
      { method: 'PATCH', body: { granted } }
    ),
  listAchievements: (userId: string) =>
    apiRequest<{ achievements: AdminAchievement[] }>(
      `/admin/users/${userId}/achievements`
    ),
  listEvaluations: (userId: string) =>
    apiRequest<{ evaluations: AdminEvaluation[] }>(
      `/admin/users/${userId}/evaluations`
    ),
  deleteEvaluation: (userId: string, evaluationId: string) =>
    apiRequest<{ evaluation_id: string; pillar: string; pillar_cleared: boolean }>(
      `/admin/users/${userId}/evaluations/${evaluationId}`,
      { method: 'DELETE' }
    ),
  /** Solo super admin. Borra la cuenta para siempre (mismo flujo que la app). */
  deleteUser: (userId: string, confirmEmail: string) =>
    apiRequest<{ deleted: true; user_id: string; auth_deleted: boolean; resumed: boolean }>(
      `/admin/users/${userId}`,
      { method: 'DELETE', body: { confirm_email: confirmEmail } }
    ),
  patchAchievement: (userId: string, key: string, granted: boolean) =>
    apiRequest<{ achievements: AdminAchievement[] }>(
      `/admin/users/${userId}/achievements/${encodeURIComponent(key)}`,
      { method: 'PATCH', body: { granted } }
    ),
};

// ---------- admins (super admin only) ----------
export const adminsApi = {
  list: () => apiRequest<{ admins: PanelAdminRow[] }>('/admin/admins'),
  patchAccount: (userId: string, body: AccountStatusChange) =>
    apiRequest<{ admin: PanelAdminRow }>(
      `/admin/admins/${userId}/account`, { method: 'PATCH', body }
    ),
};

// ---------- maintenance ----------
export const maintenanceApi = {
  previewStorageCleanup: () =>
    apiRequest<StorageCleanupSummary>('/admin/maintenance/storage-cleanup'),
  runStorageCleanup: () =>
    apiRequest<StorageCleanupSummary>('/admin/maintenance/storage-cleanup', { method: 'POST' }),
};

// ---------- reports ----------
export type ReportsFilter = {
  status?: ReportStatus | '';
  limit?: number;
  offset?: number;
};

export type PatchReportBody = {
  status: ReportStatus;
  admin_notes?: string | null;
  account_status?: AccountStatus;
  suspended_until?: string | null;
  account_reason?: string | null;
};

export const reportsApi = {
  meta: () => apiRequest<ReportsMeta>('/admin/reports/meta'),
  list: (filter: ReportsFilter = {}) =>
    apiRequest<{
      reports: ReportRow[];
      total: number;
      limit: number;
      offset: number;
      queue: ReportsQueue;
    }>('/admin/reports', { query: filter as any }),
  get: (id: string) =>
    apiRequest<{ report: ReportRow }>(`/admin/reports/${id}`),
  patch: (id: string, body: PatchReportBody) =>
    apiRequest<{ report: ReportRow }>(`/admin/reports/${id}`, { method: 'PATCH', body }),
};

// ---------- coaches ----------
export const coachesApi = {
  pendingCounts: () =>
    apiRequest<CoachesPendingCounts>('/admin/coaches/pending-counts'),
  testimonials: (status: TestimonialFilter) =>
    apiRequest<{ testimonials: CoachTestimonial[] }>('/admin/coaches/testimonials', {
      query: { status },
    }),
  reviewTestimonial: (id: string, action: 'confirm' | 'reject') =>
    apiRequest<{ testimonial: CoachTestimonial | null }>(
      `/admin/coaches/testimonials/${id}/review`,
      { method: 'POST', body: { action } }
    ),
  certifications: (status: CertificationFilter) =>
    apiRequest<{ certifications: CoachCertification[] }>('/admin/coaches/certifications', {
      query: { status },
    }),
  reviewCertification: (id: string, body: { action: 'approve' | 'reject'; reason?: string }) =>
    apiRequest<{ certification: CoachCertification | null }>(
      `/admin/coaches/certifications/${id}/review`,
      { method: 'POST', body }
    ),
};

// ---------- tournament wins ----------
export const tournamentWinsApi = {
  list: (status: TournamentWinFilter) =>
    apiRequest<{ tournament_wins: TournamentWin[] }>('/admin/tournament-wins', {
      query: { status },
    }),
  review: (id: string, body: { action: 'approve' | 'reject'; reason?: string }) =>
    apiRequest<{ tournament_win: TournamentWin | null }>(
      `/admin/tournament-wins/${id}/review`,
      { method: 'POST', body },
    ),
  create: (body: CreateTournamentWinInput) =>
    apiRequest<{ tournament_win: TournamentWin }>('/admin/tournament-wins', {
      method: 'POST',
      body,
    }),
  update: (id: string, body: UpdateTournamentWinInput) =>
    apiRequest<{ tournament_win: TournamentWin }>(`/admin/tournament-wins/${id}`, {
      method: 'PATCH',
      body,
    }),
  remove: (id: string) =>
    apiRequest<{ deleted: boolean; id: string }>(
      `/admin/tournament-wins/${id}`,
      { method: 'DELETE' },
    ),
};

// ---------- links ----------
export type LinksFilter = {
  status?: 'pending' | 'confirmed' | 'all';
  ranking_id?: string;
};

export const linksApi = {
  listSelf: (filter: LinksFilter = {}) =>
    apiRequest<{ links: LinkedEntry[] }>('/admin/rankings/links/self', {
      query: filter as any,
    }),
  confirm: (entryId: string) =>
    apiRequest<{ entry: Entry }>(
      `/admin/rankings/entries/${entryId}/confirm`, { method: 'POST' }
    ),
  unlink: (entryId: string) =>
    apiRequest<{ entry: Entry }>(
      `/admin/rankings/entries/${entryId}/unlink`, { method: 'POST' }
    ),
  link: (entryId: string, athleteId: string) =>
    apiRequest<{ entry: Entry }>(
      `/admin/rankings/entries/${entryId}/link`,
      { method: 'POST', body: { athlete_id: athleteId } }
    ),
};

// ---------- categorías de edad (filtro del Ranking NOVA) ----------
export const NOVA_AGE_BRACKETS = [
  { id: 'JUNIOR_U12', label: 'Sub 12' },
  { id: 'JUNIOR_U14', label: 'Sub 14' },
  { id: 'JUNIOR_U16', label: 'Sub 16' },
  { id: 'JUNIOR_U18', label: 'Sub 18' },
  { id: 'OPEN', label: 'Open' },
  { id: 'SENIOR_40', label: '+40' },
  { id: 'SENIOR_45', label: '+45' },
  { id: 'SENIOR_50', label: '+50' },
  { id: 'SENIOR_55', label: '+55' },
  { id: 'SENIOR_60', label: '+60' },
] as const;

// ---------- Avisos de cambio de OVR (Task 8) ----------
export const ovrNoticesApi = {
  preview: () => apiRequest<OvrChangePreview>('/admin/ovr-change-notices/preview'),
  /** expectedTotal: el total de la vista previa; si cambió, el backend responde 409 sin enviar. */
  send: (max: number, expectedTotal: number) =>
    apiRequest<OvrChangeSendResult>('/admin/ovr-change-notices/send', {
      method: 'POST', body: { max, expected_total: expectedTotal },
    }),
};

// ---------- Ranking NOVA ----------
export type RankingNovaFilter = {
  group: RankingNovaGroup;
  gender?: RankingNovaGender;
  age_bracket?: string;
  q?: string;
  include_hidden?: boolean;
  /** Solo los inactivos (temporadas viejas). */
  inactive?: boolean;
  limit?: number;
  offset?: number;
};

/** Categorías de edad de los tableros FEPAD, por grupo. */
export const RANKING_NOVA_AGE_BRACKETS: Record<'sub' | 'seniors', { id: string; label: string }[]> = {
  sub: [
    { id: 'JUNIOR_U18', label: 'Sub-18' },
    { id: 'JUNIOR_U16', label: 'Sub-16' },
    { id: 'JUNIOR_U14', label: 'Sub-14' },
    { id: 'JUNIOR_U12', label: 'Sub-12' },
  ],
  seniors: [
    { id: 'SENIOR_40', label: '+40' },
    { id: 'SENIOR_45', label: '+45' },
    { id: 'SENIOR_50', label: '+50' },
    { id: 'SENIOR_55', label: '+55' },
    { id: 'SENIOR_60', label: '+60' },
  ],
};

export const rankingNovaApi = {
  list: (filter: RankingNovaFilter) =>
    apiRequest<RankingNovaListResult>('/admin/ranking-nova', { query: filter as any }),
  player: (id: string) =>
    apiRequest<RankingNovaPlayerDetail>(`/admin/ranking-nova/players/${id}`),
  /** 174: agregar un jugador (Nombre, Género, OVR). Va al Open de su rama. 409 = nombre repetido (error.data.player_id). */
  create: (body: { name: string; gender: RankingNovaGender; ovr: number }) =>
    apiRequest<{ player: RankingNovaPlayer; board: { group: 'open'; gender: RankingNovaGender } }>(
      '/admin/ranking-nova/players', { method: 'POST', body },
    ),
  update: (id: string, body: RankingNovaManualPatch) =>
    apiRequest<{ player: RankingNovaPlayer }>(`/admin/ranking-nova/players/${id}`, { method: 'PATCH', body }),
  /** 166: las categorías exactas que se muestran (1 o 2) o null = automática. */
  setDisplayCategories: (id: string, categories: string[] | null) =>
    apiRequest<{ player: RankingNovaPlayer }>(`/admin/ranking-nova/players/${id}/display-categories`, {
      method: 'PUT', body: { categories },
    }),
  /** 169: orden de los empatados (mover uno, lista completa o [] = automático). */
  setTieOrder: (body: TieOrderBody) =>
    apiRequest<TieOrderResult>('/admin/ranking-nova/tie-order', { method: 'PUT', body }),
  setHidden: (id: string, hidden: boolean) =>
    apiRequest<{ player: RankingNovaPlayer }>(`/admin/ranking-nova/players/${id}/hide`, {
      method: 'POST', body: { hidden },
    }),
  /** Quitarlo del Ranking NOVA (se puede restaurar; no toca los rankings oficiales). */
  remove: (id: string) =>
    apiRequest<{ player: RankingNovaPlayer }>(`/admin/ranking-nova/players/${id}/delete`, { method: 'POST' }),
  restore: (id: string) =>
    apiRequest<{ player: RankingNovaPlayer }>(`/admin/ranking-nova/players/${id}/restore`, { method: 'POST' }),
  /** Separar filas. `promotionIds`: los ascensos que se van con el jugador nuevo (162). */
  split: (id: string, entryIds: string[], promotionIds: string[] = []) =>
    apiRequest<RankingNovaSplitResult>(
      `/admin/ranking-nova/players/${id}/split`,
      { method: 'POST', body: promotionIds.length ? { entry_ids: entryIds, promotion_ids: promotionIds } : { entry_ids: entryIds } },
    ),
  /** Ascensos de circuito del jugador (162), el más reciente primero. */
  promotions: (id: string) =>
    apiRequest<RankingNovaPromotionsResult>(`/admin/ranking-nova/players/${id}/promotions`),
  /** Quitar un ascenso: recalcula el Ranking NOVA y la cuenta de la app vinculada. */
  deletePromotion: (id: string, promotionId: string) =>
    apiRequest<RankingNovaPromotionDeleteResult>(
      `/admin/ranking-nova/players/${id}/promotions/${promotionId}`, { method: 'DELETE' },
    ),
  merge: (sourceId: string, targetId: string) =>
    apiRequest<{
      player_id: string;
      merged_from: string | null;
      app_ovr?: MergeAppOvr | null;
      /** 176 ronda 1: 'claim_pending' = con una ficha que entró desde la app no se juntan; queda el pedido en «Revisión de vínculos». */
      status?: 'merged' | 'claim_pending';
    }>('/admin/ranking-nova/merge', {
      method: 'POST', body: { source_id: sourceId, target_id: targetId },
    }),
  /** Juntar varios pares (1 a MERGE_BATCH_MAX = 10 por solicitud), en orden; cada par se junta por separado y vuelve con su estado. */
  mergeBatch: (pairs: MergePair[]) =>
    apiRequest<MergeBatchResponse>('/admin/ranking-nova/merge-batch', {
      method: 'POST', body: { pairs },
    }),
  markNotSame: (a: string, b: string) =>
    apiRequest<{ player_a: string; player_b: string }>('/admin/ranking-nova/not-same', {
      method: 'POST', body: { player_a: a, player_b: b },
    }),
  duplicates: (filter: { gender?: RankingNovaGender; limit?: number; offset?: number } = {}) =>
    apiRequest<RankingNovaDuplicatesResult>('/admin/ranking-nova/duplicates', { query: filter as any }),
  recalculate: () =>
    apiRequest<{ summary: RankingNovaRecalcSummary }>('/admin/ranking-nova/recalculate', { method: 'POST' }),
  setActive: (id: string, active: boolean) =>
    apiRequest<{ player: RankingNovaPlayer; ranking_nova_recalculated: boolean }>(
      `/admin/ranking-nova/players/${id}/active`, { method: 'POST', body: { active } }
    ),
  unmarkNotSame: (a: string, b: string) =>
    apiRequest<{ player_a: string; player_b: string; removed: boolean }>('/admin/ranking-nova/not-same/undo', {
      method: 'POST', body: { player_a: a, player_b: b },
    }),
  search: (q: string, opts: { gender?: RankingNovaGender; exclude?: string } = {}) =>
    apiRequest<{ players: RankingNovaSearchPlayer[] }>('/admin/ranking-nova/search', {
      query: { q, gender: opts.gender, exclude: opts.exclude },
    }),
  config: () => apiRequest<RankingNovaConfig>('/admin/ranking-nova/config'),
  updateCircuit: (familyLabel: string, body: Partial<{ current_season: number | null; is_active: boolean }>) =>
    apiRequest<{ config: RankingNovaConfig; ranking_nova_recalculated: boolean }>(
      `/admin/ranking-nova/config/circuits/${encodeURIComponent(familyLabel)}`, { method: 'PATCH', body }
    ),
  updateSettings: (body: { previous_season_penalty: number }) =>
    apiRequest<{ config: RankingNovaConfig; ranking_nova_recalculated: boolean }>(
      '/admin/ranking-nova/config/settings', { method: 'PATCH', body }
    ),
  updateAgeCap: (bracket: string, body: Partial<{ ovr_cap: number; ovr_floor: number }>) =>
    apiRequest<{ config: RankingNovaConfig; ranking_nova_recalculated: boolean }>(
      `/admin/ranking-nova/config/age-caps/${encodeURIComponent(bracket)}`, { method: 'PATCH', body }
    ),
};

// ---------- partner benefits ("Beneficios") ----------
export type PartnerBenefitInput = {
  company_name: string;
  title: string;
  description?: string | null;
  link_url?: string | null;
  is_active?: boolean;
  display_order?: number;
};

export const benefitsApi = {
  list: () => apiRequest<{ benefits: PartnerBenefit[] }>('/admin/partner-benefits'),
  create: (body: PartnerBenefitInput) =>
    apiRequest<{ benefit: PartnerBenefit }>('/admin/partner-benefits', { method: 'POST', body }),
  update: (id: string, body: Partial<PartnerBenefitInput>) =>
    apiRequest<{ benefit: PartnerBenefit }>(`/admin/partner-benefits/${id}`, { method: 'PATCH', body }),
  remove: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/admin/partner-benefits/${id}`, { method: 'DELETE' }),
  /** Multipart field `image`. No forma parte del create/update; fallos no deshacen el beneficio. */
  uploadImage: (id: string, file: File) => {
    const body = new FormData();
    body.append('image', file);
    return apiRequest<{ benefit: PartnerBenefit }>(`/admin/partner-benefits/${id}/image`, {
      method: 'POST',
      body,
    });
  },
  removeImage: (id: string) =>
    apiRequest<{ benefit: PartnerBenefit }>(`/admin/partner-benefits/${id}/image`, { method: 'DELETE' }),
};
