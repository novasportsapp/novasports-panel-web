/** Una prueba (test) que un coach le hizo a un jugador. */
export type AdminEvaluation = {
  id: string;
  /** tech | tact | ment | phys */
  pillar: string;
  /** full_test | partial_test | class_session | post_match… */
  source: string;
  overall_score: number | null;
  created_at: string;
  coach_id: string;
  coach_name: string | null;
};

/** Un logro y el estado que tiene para un jugador concreto. */
export type AdminAchievement = {
  key: string;
  role: 'player' | 'coach' | 'special';
  title: string;
  description: string;
  icon: string;
  sort_order: number;
  target: number;
  unit: string;
  unlocked: boolean;
  unlocked_at: string | null;
  progress_value: number;
  /** true = lo otorgó un admin, y ningún test puede quitárselo. */
  granted_by_admin: boolean;
};

/** Avisos de cambio de OVR (Task 8): vista previa. */
export type OvrChangePreview = {
  total: number;
  /** Habrían recibido aviso, pero su tarjeta muestra otro OVR que el general: quedan fuera. */
  excluded_card_mismatch?: number;
  counts: { up: number; down: number; category_only: number };
  players: Array<{
    athlete_id: string;
    name: string | null;
    before_ovr: number;
    after_ovr: number;
    before_category: string | null;
    after_category: string | null;
    /** 166: el rótulo de la tarjeta, el mismo que dice el aviso. */
    after_category_label?: string | null;
    title: string;
    body: string;
  }>;
};

export type OvrChangeSendResult = { sent: number; skipped: number; failed: number; remaining: number };

export type RankingType = 'national' | 'country_open' | 'fip' | 'fip_promises';

export type RankingCreateField =
  | 'ranking_type'
  | 'display_name'
  | 'country'
  | 'age_bracket'
  | 'fip_sub_category'
  | 'is_active';

export type RankingCreateSpec = {
  required_fields: RankingCreateField[];
  example?: Record<string, unknown>;
};

export type RankingEntryFormat = {
  uses_national_categories: boolean;
  show_category_column: boolean;
  required_columns: string[];
  optional_columns: string[];
  description: string;
};

export type RankingSummary = {
  id: string;
  ranking_type: RankingType;
  ranking_type_label: string;
  display_name: string;
  country: string | null;
  age_bracket: string | null;
  age_bracket_label: string | null;
  fip_sub_category: string | null;
  gender_id?: string | null;
  gender_label?: string | null;
  ranking_scope: string | null;
  uses_national_categories?: boolean;
  uses_national_categories_editable?: boolean;
  entry_format?: RankingEntryFormat;
  /** URL pública del logo (opcional). Recomendado 1:1. */
  logo_url?: string | null;
  /** Orden en panel/app dentro del tipo. Menor = primero. */
  display_order?: number;
  /** Agrupado en Discover: tableros con la misma family_key salen en un solo tab. */
  family_key?: string | null;
  /** Nombre del tab. Si varios de la familia lo traen, gana el del tablero por defecto. */
  family_label?: string | null;
  /** Reemplaza el chip de categoría cuando el de edad no sirve (ej. "Primera categoría"). */
  category_label?: string | null;
  /** Temporada del tablero. Hoy separa tabs; con el selector de año los junta. */
  season_year?: number | null;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
  entry_count?: number;
  matched_count?: number;
};

export type MultiCategoryLinkConflict = {
  athlete_id: string;
  athlete_name: string | null;
  entry_count: number;
  categories: string[];
  category_labels: string[];
};

export type MatchedAthlete = {
  id: string;
  full_name: string;
  photo_url: string | null;
  overall_rating: number | null;
};

export type IdVerification = {
  available: boolean;
  uploaded_at?: string | null;
  photo_url_path?: string | null;
};

export type LinkStatus = 'pending' | 'confirmed';

export type Entry = {
  id: string;
  ranking_id: string;
  /** ID del jugador en el CSV del cliente. null solo en filas anteriores a la migración 094. */
  unique_id?: string | null;
  player_name: string;
  country: string | null;
  ranking_position: number | null;
  category_position: number | null;
  /** 180: OVR de la fila por su puesto. Solo PREMIER (tipo fip); en los demás, null o ausente. */
  ovr?: number | null;
  national_category: string | null;
  national_category_label: string | null;
  display_label: string | null;
  linked_by_self: boolean;
  linked_at: string | null;
  admin_verified?: boolean;
  admin_verified_at?: string | null;
  matched_athlete: MatchedAthlete | null;
  id_verification?: IdVerification | null;
  updated_at: string | null;
};

export type LinkedEntry = Entry & {
  /** 174: reclamo de una ficha del Ranking NOVA creada en el panel (id rn-<ficha>, ranking_id null). */
  ranking_nova_player_id?: string | null;
  /** 174: el OVR de esa ficha (entra a la cuenta solo si es mayor). */
  ranking_nova_ovr?: number | null;
  /** 176 ronda 1: de dónde salió la ficha pedida. Falta en un backend viejo (= 'panel'). */
  ranking_nova_origin?: 'panel' | 'torneos';
  /** 176 ronda 1: 'merge' = lo pidió un admin al juntar en «Posibles repetidos»; 'app' = el jugador. */
  requested_from?: 'app' | 'merge';
  ranking_display_name: string;
  ranking_gender_label?: string | null;
  ranking_type: RankingType | 'ranking_nova';
  ranking_type_label: string;
  status?: LinkStatus;
  pending?: boolean;
  can_confirm?: boolean;
  can_unlink?: boolean;
  admin_verified?: boolean;
  admin_verified_at?: string | null;
  is_nova_verified?: boolean;
};

export type MetaOption = {
  id: string;
  label: string;
  ovr?: number;
  /** Presentación de ranking_genders (meta); el panel no lo pinta aún. */
  icon_key?: string | null;
  color_hex?: string | null;
};
export type CountryOption = { code: string; name: string };
export type RankingFamilyOption = { key: string; label: string; count: number };
export type EntryColumn = {
  key: string;
  label: string;
  hint?: string;
  ranking_types?: string[];
  /** En estos tipos se puede guardar una fila vieja sin categoría. El alta y el CSV siguen exigiéndola. */
  allow_blank_edit_types?: string[];
};
export type OvrRow = { max_position: number; ovr: number };

export type OvrReferenceCategoryBand = {
  table: OvrRow[];
  /** OVR del #1 de esa categoría (el más alto). */
  cap: number;
  /** OVR más bajo de esa categoría (162): nadie de la categoría baja de aquí. Octava (la más baja): 1. */
  piso?: number;
  beyond: string;
};

export type OvrReferenceBoard = {
  table: OvrRow[];
  beyond: string;
  categories_note?: string;
  by_category?: Record<string, OvrReferenceCategoryBand>;
};

export type CsvFormat = {
  header?: string;
  example?: string;
  description?: string;
  required_columns?: string[];
  optional_columns?: string[];
  notes?: string;
  example_filename?: string;
  example_download_path?: string;
};

export type ImportMode = 'update' | 'replace' | 'append';

export type ImportModeOption = {
  id: ImportMode;
  label: string;
  description: string;
  default?: boolean;
  requires_confirmation?: boolean;
};

export type Meta = {
  ranking_types: MetaOption[];
  age_brackets: MetaOption[];
  fip_sub_categories: MetaOption[];
  national_categories: MetaOption[];
  ranking_genders?: MetaOption[];
  /** Familias ya en uso, para elegir en vez de escribir la clave. */
  ranking_families?: RankingFamilyOption[];
  countries: CountryOption[];
  entry_columns?: EntryColumn[];
  ovr_reference: Record<string, OvrReferenceBoard>;
  csv_formats?: Record<string, CsvFormat>;
  unique_id_rules?: string;
  import_modes?: ImportModeOption[];
  create_ranking_bodies?: Record<string, RankingCreateSpec>;
  uses_national_categories?: {
    label: string;
    hint?: string;
    editable_ranking_types: RankingType[];
    default_by_type: Record<RankingType, boolean>;
  };
};

// ---------- ranking import (preview / apply) ----------
export type ImportRowError = {
  code: string;
  message: string;
  row?: number;
  rows?: number[];
  unique_id?: string;
};

export type ImportCounts = {
  csv_rows: number;
  updated: number;
  unchanged: number;
  inserted: number;
  removed: number;
  unlinked: number;
  assigned_by_name: number;
  ovr_changes: number;
};

export type ImportSummary = {
  mode: ImportMode;
  mode_label: string;
  preview: boolean;
  can_apply: boolean;
  errors: ImportRowError[];
  counts: ImportCounts;
  unlinked: {
    entry_id: string;
    unique_id: string | null;
    player_name: string;
    ranking_position: number | null;
    athlete_id: string;
    athlete_name: string | null;
  }[];
  renamed_linked: {
    entry_id: string;
    unique_id: string;
    old_name: string;
    new_name: string;
    athlete_id: string;
  }[];
  ovr_changes: {
    entry_id: string;
    unique_id: string;
    player_name: string;
    athlete_id: string;
    old_ranking_position: number | null;
    new_ranking_position: number | null;
    old_national_category: string | null;
    new_national_category: string | null;
  }[];
  assigned_by_name: {
    entry_id: string;
    unique_id: string;
    player_name: string;
    linked: boolean;
  }[];
  name_assign_skipped: {
    row: number;
    unique_id: string;
    player_name: string;
    reason: string;
    message: string;
  }[];
  possible_id_changes: {
    entry_id: string;
    old_unique_id: string | null;
    new_unique_id: string;
    player_name: string;
    athlete_id: string;
  }[];
  recalculated_athlete_ids: string[];
  /** Solo al aplicar. */
  imported?: number;
  recalculated_athletes?: number;
};

/** 'deleted' is only set by the account deletion flow; the panel can't choose it. */
export type AccountStatus = 'active' | 'suspended' | 'banned' | 'blocked' | 'deleted';
export type SettableAccountStatus = Exclude<AccountStatus, 'deleted'>;

export type AccountStatusChange = {
  status: SettableAccountStatus;
  reason?: string;
  suspended_until?: string;
};

// ---------- reports ----------
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';
export type ReportTargetType = 'athlete' | 'coach' | 'club';
export type ReportAccountAction = 'none' | AccountStatus;

export type ReportUserSummary = {
  id: string;
  email: string | null;
  full_name: string | null;
  photo_url: string | null;
  account_status?: AccountStatus | null;
  account_status_reason?: string | null;
};

export type ReportRow = {
  id: string;
  created_at: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: string;
  reason_label: string;
  details: string | null;
  status: ReportStatus;
  status_label: string;
  admin_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  reporter: ReportUserSummary | null;
  target_user: ReportUserSummary | null;
};

export type ReportsMeta = {
  statuses: MetaOption[];
  reasons: MetaOption[];
  account_actions: MetaOption[];
};

export type ReportsQueue = { open: number; reviewing: number };

export type UserRow = {
  id: string;
  /** Perfil de jugador. Null si el usuario no es jugador. Lo necesita el
   *  vínculo manual de entradas de ranking, que trabaja con athlete_id. */
  athlete_id?: string | null;
  email: string | null;
  full_name: string | null;
  photo_url: string | null;
  /** App roles: 'player' | 'coach' | 'club_admin'. Panel admins are not listed. */
  roles: string[];
  account_status: AccountStatus | null;
  account_status_reason: string | null;
  suspended_until: string | null;
  overall_rating: number | null;
  overall_rating_override: number | null;
  /** El OVR de su tarjeta en la app (el mismo del Ranking NOVA). Puede diferir del general. */
  card_ovr?: number | null;
  /** Su OVR open (tableros open). En un adulto es el mismo de la tarjeta. */
  open_ovr?: number | null;
  wizard_granted?: boolean;
  /** Club this account administers, if any. */
  club_name?: string | null;
  club_closed_at?: string | null;
  created_at: string | null;
  updated_at: string | null;
};

/** Estado de seed admin de pilares (GET/PATCH /admin/users/:id/pillar-seed). */
/** coach | nota del panel | vacío. «self» (autoevaluación) ya no se escribe desde la migración 188. */
export type PillarSeedFieldOrigin = 'admin_seed' | 'coach' | 'self' | null;

export type PillarSeedFieldState = {
  value: number | null;
  locked: boolean;
  origin: PillarSeedFieldOrigin;
  seed_id: string | null;
};

export type PillarSeedState = {
  athlete_id: string;
  user_id: string;
  overall_rating: number | null;
  ovr_source: string | null;
  pillars: {
    phys: PillarSeedFieldState;
    tech: PillarSeedFieldState;
    tact: PillarSeedFieldState;
    ment: PillarSeedFieldState;
  };
  aerial: PillarSeedFieldState;
  volley: PillarSeedFieldState;
  consistency: PillarSeedFieldState;
};

export type PillarSeedPatchBody = {
  phys?: number | null;
  tech?: number | null;
  tact?: number | null;
  ment?: number | null;
  aerial?: number | null;
  volley?: number | null;
  consistency?: number | null;
  clear_all?: boolean;
  note?: string;
};

// ---------- maintenance ----------
export type StorageCleanupSummary = {
  dry_run: boolean;
  unfinished_deletions: { found: number; fixed: number; blocked_open_club: number; failed: number };
  auth_leftovers: { found: number; fixed: number; failed: number };
  orphan_files: { folders: number; files: number; removed: number; failed: number; by_bucket: Record<string, number> };
  expired_media: { videos: number; photos: number };
};

// ---------- coaches ----------
export type CoachSummary = {
  id: string | null;
  full_name: string | null;
  photo_url: string | null;
  onboarding_completed: boolean;
  onboarding_step?: number;
};

export type TestimonialFilter = 'pending' | 'confirmed' | 'all';

export type CoachTestimonial = {
  id: string;
  athlete_id: string | null;
  status: 'pending' | 'accepted' | 'rejected' | null;
  status_label: string;
  status_hint: string;
  requested_at: string | null;
  responded_at: string | null;
  admin_verified: boolean;
  counts_in_legacy: boolean;
  requires_player_approval: boolean;
  player_has_app: boolean;
  athlete: {
    id: string;
    full_name: string | null;
    photo_url: string | null;
    national_position: number | null;
    fip_position: number | null;
    has_id_photo: boolean;
  } | null;
  coach: CoachSummary | null;
};

export type CertificationStatus = 'pending' | 'approved' | 'rejected';
export type CertificationFilter = CertificationStatus | 'all';

export type ModerationStatus = 'clean' | 'flagged' | 'blocked' | 'skipped';

export type CoachCertification = {
  id: string;
  /** Name the coach gave it; shown on their card once approved. */
  title: string;
  /** Original file name, for reference only. */
  file_name: string | null;
  status: CertificationStatus;
  status_label: string;
  created_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  auto_rejected: boolean;
  image_url: string | null;
  moderation: {
    status: ModerationStatus | null;
    status_label: string;
    flags: { category: string; category_label: string; likelihood: string; likelihood_label: string }[];
  };
  moderation_text: string | null;
  can_approve: boolean;
  can_reject: boolean;
  coach: CoachSummary | null;
};

export type CoachesPendingCounts = {
  testimonials: number;
  certifications: number;
  total: number;
};

/** `year_end_ranking` es un ranking pasado (posición final de un año), no un trofeo. */
export type TournamentWinEntryType = 'circuit' | 'national_team' | 'year_end_ranking';
export type TournamentWinFilter = 'pending' | 'approved' | 'rejected' | 'all';
export type AthleteRankingEntry = {
  ranking_type: 'national' | 'country_open';
  ranking_type_label: string;
  board_name: string | null;
  position: number | null;
};
export type AthleteRankingContext = {
  linked: boolean;
  /** Todos los rankings del jugador, nacional primero. Opcional: el backend anterior no lo envía. */
  rankings?: AthleteRankingEntry[];
  ranking_type: 'national' | 'country_open' | null;
  ranking_type_label: string | null;
  board_name: string | null;
  position: number | null;
} | null;
export type TournamentWin = {
  id: string;
  title: string;
  file_name: string | null;
  won_on: string | null;
  status: 'pending' | 'approved' | 'rejected';
  status_label: string;
  created_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  auto_rejected: boolean;
  image_url: string | null;
  moderation: CoachCertification['moderation']; // misma forma, reusar el tipo
  moderation_text: string | null;
  can_approve: boolean;
  can_reject: boolean;
  athlete: { id: string | null; full_name: string | null; photo_url: string | null } | null;
  entry_type?: TournamentWinEntryType;
  category?: string | null;
  circuit_name?: string | null;
  country_code?: string | null;
  country_flag_url?: string | null;
  competition_name?: string | null;
  /** Selección: puesto (texto libre). Circuito: `CircuitPlacement` o null (= campeón).
   *  Ranking pasado: posición final ("2"), y `competition_name` es el nombre del ranking. */
  placement?: string | null;
  city?: string | null;
  ranking_context?: AthleteRankingContext;
  created_by_admin?: boolean;
};

/** PATCH de un trofeo agregado por el equipo: `null` borra el campo, lo omitido se conserva. */
export type UpdateTournamentWinInput = {
  entryType: TournamentWinEntryType;
  title?: string;
  wonOn?: string | null;
  category?: string | null;
  circuitName?: string;
  countryCode?: string;
  competitionName?: string;
  placement?: string;
  city?: string | null;
};

/** Resultado de un torneo de circuito (va en `placement`; null = campeón). */
export type CircuitPlacement = 'Campeón' | 'Subcampeón';

export type CreateTournamentWinInput = {
  athleteId: string;
  title: string;
  wonOn?: string | undefined;
  entryType: TournamentWinEntryType;
  category?: string | undefined;
  circuitName?: string | undefined;
  countryCode?: string | undefined;
  competitionName?: string | undefined;
  placement?: string | undefined;
  city?: string | undefined;
};

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_at?: number | string;
};

export type Admin = {
  id: string;
  email: string;
  is_admin: boolean;
  is_super_admin?: boolean;
};

/** Row of the admins page (super admin only). */
export type PanelAdminRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  is_super_admin: boolean;
  is_self: boolean;
  account_status: AccountStatus;
  account_status_label: string;
  account_status_reason: string | null;
  suspended_until: string | null;
  created_at: string | null;
  /** App roles left over from before admins were panel-only accounts. */
  app_roles: string[];
  can_change_status: boolean;
  status_locked_reason: string | null;
};

/** OVR por contexto (backend: GET /admin/users/:id/ovr-context). */
export type ContextOvrState = {
  /** Ya con lo manual aplicado. null = todavía no tiene número en ese contexto. */
  category: number | null;
  open: number | null;
  /** Lo fijado a mano, para distinguir un número calculado de uno puesto por un admin. */
  overrides: { category: number | null; open: number | null };
};

export type OvrContext = 'category' | 'open';

/** Beneficio de una empresa aliada, mostrado a jugador/coach en la app (tab "Beneficios"). */
export type PartnerBenefit = {
  id: string;
  company_name: string;
  title: string;
  description: string | null;
  link_url: string | null;
  image_url: string | null;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
};

// ---------- Ranking NOVA (backend: /admin/ranking-nova) ----------
export type RankingNovaGroup = 'open' | 'sub' | 'seniors';
export type RankingNovaGender = 'male' | 'female';

/** 174: vínculo directo de una ficha creada en el panel (pedido desde la app o aprobado). */
export type RankingNovaClaim = {
  status: 'pending' | 'verified';
  athlete_id: string;
  athlete_name: string | null;
  linked_at: string | null;
  /** 176 ronda 2: 'merge' = lo pidió un admin al juntar (la cuenta no lo pidió). Falta en un backend viejo. */
  requested_from?: 'app' | 'merge';
};

export type RankingNovaEntry = {
  player_id: string;
  /** 174: la ficha se agregó desde el panel (Nombre, Género, OVR). */
  created_in_panel?: boolean;
  /** 176: ficha automática de una cuenta que terminó el registro. */
  created_from_app?: boolean;
  /** 174: su vínculo directo con una cuenta, o null. */
  claim?: RankingNovaClaim | null;
  /** 169: lugar dentro del grupo con el mismo OVR (1..size); manual = orden elegido en el panel. null sin empate. */
  tie?: { index: number; size: number; manual: boolean } | null;
  /** null si está oculto: no ocupa puesto. */
  position: number | null;
  display_name: string | null;
  auto_display_name: string | null;
  gender: RankingNovaGender;
  gender_is_manual: boolean;
  /** Solo en Sub y Seniors. */
  age_bracket: string | null;
  age_bracket_label: string | null;
  ovr: number | null;
  /** true solo si el OVR que se ve es el manual del ranking (no el de la app). */
  ovr_is_manual: boolean;
  /** De dónde sale `ovr`. Falta si el backend es anterior a la migración 157. */
  ovr_source?: RankingNovaOvrSource | null;
  /** OVR manual guardado en el ranking (no se usa mientras tenga cuenta en la app). */
  manual_ovr?: number | null;
  /** Tiene cuenta en la app (vínculo verificado): su OVR es el de la app. */
  app_athlete_id?: string | null;
  app_user_id?: string | null;
  /** El OVR de su tarjeta en la app (el que se muestra en `ovr`). */
  app_ovr?: number | null;
  /** El OVR general (overall_rating), solo informativo si difiere del de tarjeta. */
  app_general_ovr?: number | null;
  /** El OVR de la app está fijado a mano (Usuarios → OVR o desde aquí). */
  app_ovr_override?: boolean;
  /** Otros jugadores del ranking verificados a la misma cuenta: conviene juntarlos. */
  app_shared_with?: string[];
  /** Los mismos, con nombre. */
  app_shared?: { id: string; name: string | null }[];
  /** Fila repetida de esa cuenta: sin puesto, solo con «Mostrar borrados y duplicados». */
  app_duplicate?: boolean;
  /** Qué OVR es el de esta fila: 'open' (Hombres / Mujeres) u 'category' (Sub / Seniors). */
  ovr_context?: 'open' | 'category' | null;
  /** El puesto a mano en la categoría de esta fila (Sub / Seniors). */
  manual_category_ovr?: number | null;
  /**
   * 186: 'app' = es el de su cuenta (cambiarlo cambia su tarjeta); 'ranking' =
   * vale solo en esta fila. null = el servidor no pudo leer su edad.
   */
  ovr_target?: 'app' | 'ranking' | null;
  /** Los dos OVR de la app. */
  app_open_ovr?: number | null;
  app_category_ovr?: number | null;
  /** Adulto: sus dos OVR son el mismo número. */
  app_adult?: boolean;
  estimated_ovr: number | null;
  /** De qué temporada sale el OVR estimado. */
  estimated_season: RankingNovaSeasonStatus | null;
  /** OVR por puesto en la categoría de edad (Sub y Seniors). */
  bracket_ovr: number | null;
  best_position: number | null;
  bracket_season: RankingNovaSeasonStatus | null;
  category: string | null;
  category_label: string | null;
  /** 28-12: la categoría como la ve la app («Primera · Segunda»). Falta en un backend viejo. */
  category_display?: string | null;
  /** 166: la que daría lo automático; las elegidas por el admin (null = automática). */
  category_display_auto?: string | null;
  display_categories?: string[] | null;
  category_display_fixed?: boolean;
  /** 166: se rotula como menor («Sub 16 · Tercera») y su categoría Sub. */
  category_minor?: boolean;
  category_sub_label?: string | null;
  category_is_manual: boolean;
  circuits: string[];
  has_open: boolean;
  hidden: boolean;
  /** false = solo aparece en temporadas anteriores a la anterior. */
  season_active: boolean;
  manual_active: boolean;
  /** 176: 'unverified' = entró solo desde la app y todavía no lo evaluó un coach ni tiene fila de torneo verificada. */
  status: 'verified' | 'estimated' | 'unverified';
  linked_in_app: boolean;
  entry_count: number;
};

export type RankingNovaSeasonStatus = 'current' | 'previous' | 'old' | 'future';

/** app = athletes.overall_rating (tiene cuenta) · manual = puesto en el ranking · estimated / bracket = calculado. */
export type RankingNovaOvrSource = 'app' | 'manual' | 'estimated' | 'bracket';

/** Cuenta en la app de un jugador del Ranking NOVA. */
export type RankingNovaApp = {
  athlete_id: string;
  user_id: string;
  /** El de su tarjeta en la app. */
  ovr: number | null;
  /** El general (overall_rating). */
  general_ovr?: number | null;
  /** El OVR de la app está fijado a mano. */
  ovr_override: boolean;
  /** Otros jugadores del ranking verificados a la misma cuenta. */
  shared_with?: string[];
  /** Los mismos, con nombre. */
  shared?: { id: string; name: string | null }[];
  /** Sus dos OVR en la app y si están fijados. */
  open_ovr?: number | null;
  category_ovr?: number | null;
  open_override?: boolean;
  category_override?: boolean;
  /** Adulto: sus dos OVR son el mismo número. */
  adult?: boolean;
};

export type RankingNovaListResult = {
  group: RankingNovaGroup;
  inactive: boolean;
  total: number;
  limit: number;
  offset: number;
  entries: RankingNovaEntry[];
};

export type RankingNovaPlayer = {
  id: string;
  /** 174: la ficha se agregó desde el panel. */
  created_in_panel?: boolean;
  /** 176: ficha automática de una cuenta que terminó el registro. */
  created_from_app?: boolean;
  /** 176 ronda 1: la que entró desde la app y todavía no está verificada. */
  unverified?: boolean;
  claim?: RankingNovaClaim | null;
  display_name: string | null;
  auto_display_name: string | null;
  gender: RankingNovaGender;
  gender_is_manual: boolean;
  ovr: number | null;
  ovr_is_manual: boolean;
  ovr_source?: RankingNovaOvrSource | null;
  /** null = no tiene cuenta en la app. Con cuenta, el OVR es el de la app. */
  app?: RankingNovaApp | null;
  estimated_ovr: number | null;
  category: string | null;
  category_label: string | null;
  category_is_manual: boolean;
  estimated_category: string | null;
  estimated_season: RankingNovaSeasonStatus | null;
  /** OVR manual open (Hombres / Mujeres). */
  manual_ovr: number | null;
  /** Antes de la 186: un solo número para todas sus categorías de edad. */
  manual_category_ovr?: number | null;
  /** 186: el puesto a mano en cada categoría ({ JUNIOR_U12: 91 }). */
  manual_bracket_ovrs?: Record<string, number | null> | null;
  manual_category: string | null;
  manual_display_name: string | null;
  manual_gender: RankingNovaGender | null;
  has_manual: boolean;
  hidden: boolean;
  season_active: boolean;
  manual_active: boolean;
  circuits: string[];
  ranking_names: string[];
  has_open: boolean;
  entry_count: number;
  manual_updated_at: string | null;
  /** 166: categorías elegidas por el admin (null = automática) y cómo se ve. Faltan en un backend viejo. */
  display_categories?: string[] | null;
  category_display?: string | null;
  category_display_auto?: string | null;
  category_minor?: boolean;
  category_sub_label?: string | null;
};

export type RankingNovaPlayerRowEntry = {
  entry_id: string;
  ranking_id: string | null;
  ranking_name: string;
  family_label: string;
  age_bracket: string;
  age_bracket_label: string | null;
  season_year: number | null;
  season_status: RankingNovaSeasonStatus | null;
  counted: boolean;
  player_name: string | null;
  position: number | null;
  category: string | null;
  category_label: string | null;
  ovr: number | null;
  pinned: boolean;
  linked_in_app: boolean;
  verified: boolean;
};

/** Ascenso de circuito (162, `ranking_nova_promotions`). */
export type RankingNovaPromotion = {
  id: string;
  family_label: string;
  category: string;
  category_label: string | null;
  /** Task 6: segunda categoría en ese circuito y temporada (solo se muestra). */
  extra_category?: string | null;
  extra_category_label?: string | null;
  season_year: number;
  created_at: string | null;
  /** null: lo cargó un script en la base, sin usuario. */
  created_by?: string | null;
  created_by_name?: string | null;
  /**
   * Lo que dice el último recálculo. Cuenta hasta que el jugador tenga en ese
   * circuito resultados de una temporada posterior (aunque el ascenso sea de
   * una temporada futura). false no significa «temporada futura».
   */
  counted: boolean;
  season_status: RankingNovaSeasonStatus | null;
  /** OVR que le da: el mínimo de esa categoría. */
  ovr: number | null;
};

export type RankingNovaPromotionsResult = { promotions: RankingNovaPromotion[] };

export type RankingNovaPromotionDeleteResult = RankingNovaPromotionsResult & {
  deleted: string;
  /** false: se quitó, pero no se pudo recalcular (el OVR sigue como antes hasta Recalcular). */
  ranking_nova_recalculated: boolean;
};

export type RankingNovaSplitResult = {
  player_id: string;
  new_player_id: string | null;
  moved_entries: number;
  name_keys_moved?: string[];
  /** 162: cuántos ascensos se fueron con el jugador nuevo. */
  promotions_moved?: number;
};

export type RankingNovaBracket = {
  age_bracket: string;
  age_bracket_label: string | null;
  season_year: number | null;
  season_status: RankingNovaSeasonStatus | null;
  best_position: number | null;
  /** El estimado de sus resultados en esa categoría. */
  bracket_ovr: number | null;
  /** 186: el que se ve en esa fila del tablero y de dónde sale. */
  ovr?: number | null;
  ovr_source?: RankingNovaOvrSource | null;
  /** El puesto a mano en esa categoría. */
  manual_ovr?: number | null;
  /** 'app' = la categoría de su edad: es el de su tarjeta. 'ranking' = vale solo ahí. */
  ovr_target?: 'app' | 'ranking';
  /** En la de su tarjeta: está fijado a mano en la app. */
  ovr_override?: boolean;
};

export type RankingNovaPlayerDetail = {
  player: RankingNovaPlayer;
  rows: RankingNovaPlayerRowEntry[];
  brackets: RankingNovaBracket[];
  not_same: { id: string; name: string | null; ovr: number | null }[];
};

export type RankingNovaSearchPlayer = {
  id: string;
  name: string | null;
  gender: RankingNovaGender;
  ovr: number | null;
  category: string | null;
  category_label: string | null;
  circuits: string[];
  ranking_names: string[];
  hidden: boolean;
  season_active: boolean;
  entry_count: number;
  /** 176 ronda 1: entró sola desde la app. Falta en un backend viejo. */
  created_from_app?: boolean;
  /** 176 ronda 3: la creó el admin en el panel (aunque ya sume filas de torneo). */
  created_in_panel?: boolean;
};

export type RankingNovaCircuitConfig = {
  family_label: string;
  current_season: number | null;
  effective_season: number | null;
  is_active: boolean;
  name_order_reversed: boolean;
  display_order: number;
  seasons: { season: number; boards: number }[];
  boards_without_season: { id: string; display_name: string; season_from_name: number | null }[];
};

export type RankingNovaConfig = {
  circuits: RankingNovaCircuitConfig[];
  age_caps: { age_bracket: string; label: string | null; ovr_cap: number; ovr_floor: number }[];
  previous_season_penalty: number;
  duplicate_min_similarity: number;
};

export type RankingNovaManualPatch = Partial<{
  /** OVR manual open (Hombres / Mujeres). */
  manual_ovr: number | null;
  /** 186: el OVR de cada categoría de edad; solo las que cambian. null = vaciar. */
  manual_bracket_ovrs: Record<string, number | null>;
  manual_category: string | null;
  manual_display_name: string | null;
  manual_gender: RankingNovaGender | null;
  clear_manual: true;
}>;

export type RankingNovaCandidateSide = {
  id: string;
  name: string | null;
  ovr: number | null;
  circuits: string[];
  ranking_names: string[];
  category: string | null;
  category_label: string | null;
  /** 28-12: la categoría como la ve la app. Falta en un backend viejo. */
  category_display?: string | null;
  /** 166: las elegidas por el admin (null = automática). */
  display_categories?: string[] | null;
  category_display_fixed?: boolean;
  has_manual: boolean;
  season_active: boolean;
  /** 176: la ficha la creó la app al registrarse. Falta en un backend viejo. */
  from_app?: boolean;
  /** 174: la ficha la creó el admin en el panel. Falta en un backend viejo. */
  from_panel?: boolean;
  /** 176 ronda 1: la que entró desde la app y todavía no está verificada. */
  unverified?: boolean;
};

export type RankingNovaCandidate = {
  gender: RankingNovaGender;
  similarity: number;
  a: RankingNovaCandidateSide;
  b: RankingNovaCandidateSide;
};

export type RankingNovaDuplicatesResult = {
  total: number;
  limit: number;
  offset: number;
  candidates: RankingNovaCandidate[];
};

export type RankingNovaRecalcSummary = Partial<{
  players: number;
  inactive_players: number;
  open_male: number;
  open_female: number;
  age_rows: number;
  entries: number;
  skipped_entries: number;
  created_players: number;
  removed_players: number;
  duration_ms: number;
  /** 174: fichas del panel sin filas (no entran en los totales). */
  panel_players: number;
}>;
