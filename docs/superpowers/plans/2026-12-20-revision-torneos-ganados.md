# Revisión de Torneos Ganados en el panel — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** El backend ya tiene el endpoint de revisión de torneos (`GET/POST /admin/tournament-wins`) desde hace tiempo, pero el panel nunca le construyó una pantalla: no existe ruta, ni pestaña, ni link. Este plan agrega esa pantalla, siguiendo el mismo patrón que certificados de coach, con el contexto de ranking (FEPAD/circuito privado) que el backend expone de forma informativa.

**Architecture:** Página nueva (`TournamentWinsPage`) con una tabla de cola (filtro por estado) y un modal de revisión, calcados de `CoachCertificationsTab.tsx`/`CertificationReviewModal.tsx`. Se agrega al nav superior y a las rutas. Depende del plan paralelo en el repo `nova-sports-mvp-eleva` (`2026-12-20-galeria-de-trofeos.md`) para los campos nuevos (`entry_type`, `category`, `circuit_name`, `country_code`, `country_flag_url`, `competition_name`, `placement`, `ranking_context`) — si ese plan aún no se desplegó, estos campos no existirán en la respuesta; los tipos de este plan los marcan opcionales para no romper si se despliega antes el panel.

**Tech Stack:** React + TypeScript + Vite + Tailwind + TanStack Query, mismo stack que el resto del panel. Sin corredor de tests en este repo (confirmado: no hay vitest/jest, solo `tsc -b` y `eslint .`) — la verificación de cada task es build + lint limpios.

**Spec:** Diseño aprobado en la conversación del repo `nova-sports-mvp-eleva` (ver ese repo para el detalle del modelo de datos). Este plan solo cubre el panel.

## Global Constraints

- Panel "100% dumb": no lógica de negocio aquí — todo lo que se muestra viene tal cual de `/api/v1/admin/*`. La validación de ranking (opción A, informativa) ya la calculó el backend; el panel solo la pinta.
- Seguir el patrón visual/estructural existente (`card`, `th`/`td`, `SegmentedControl`, `Modal`, `btn`/`btn-primary`/`btn-danger`) — no introducir una librería de UI nueva.
- `ranking_context` nunca bloquea nada en la UI: aprobar/rechazar deben seguir disponibles sin importar lo que diga.

## Review Focus

- `ranking_context` ausente en la respuesta (panel desplegado antes que el backend, o atleta sin match): la fila/modal deben mostrar "Sin datos de ranking" en vez de romper o mostrar `undefined`.
- Un torneo de tipo `national_team` sin `circuit_name`: la tabla y el modal deben mostrar bandera + competencia + puesto, no un hueco donde normalmente iría el nombre del circuito.
- Filtrar por "Pendientes" y aprobar uno: el badge de conteo en el nav debe bajar sin recargar la página (igual que ya hace `coachesCount` con `useCoachesPendingCounts`).
- Un `country_code` que no tiene bandera (`country_flag_url: null`): no debe quedar un `<img>` roto.

---

### Task 1: Tipos y cliente API

**Files:**
- Modify: `src/types.ts`
- Modify: `src/api/endpoints.ts`

**Interfaces:**
- Produces:
  ```ts
  export type TournamentWinEntryType = 'circuit' | 'national_team';
  export type TournamentWinFilter = 'pending' | 'approved' | 'rejected' | 'all';
  export type AthleteRankingContext = {
    linked: boolean;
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
    placement?: string | null;
    ranking_context?: AthleteRankingContext;
  };
  export const tournamentWinsApi: {
    list(status: TournamentWinFilter): Promise<{ tournament_wins: TournamentWin[] }>;
    review(id: string, body: { action: 'approve' | 'reject'; reason?: string }): Promise<{ tournament_win: TournamentWin | null }>;
  };
  ```
  (Los 7 campos de `entry_type` en adelante son opcionales — ver nota de dependencia en el header del plan.)

- [ ] **Step 1: Agregar los tipos a `src/types.ts`**

Copiar el bloque `TournamentWinEntryType`/`TournamentWinFilter`/`AthleteRankingContext`/`TournamentWin` de arriba, cerca de `CoachCertification` (línea ~489) para que quede junto a su primo más parecido.

- [ ] **Step 2: Agregar `tournamentWinsApi` a `src/api/endpoints.ts`**

Mismo patrón que `coachesApi.certifications`/`reviewCertification` (línea ~296):

```ts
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
};
```

- [ ] **Step 3: Verificar**

Run: `npx tsc -b`
Expected: sin errores (el archivo compila aunque nada lo use todavía — confirma que los tipos son válidos).

- [ ] **Step 4: Commit**

```bash
git add src/types.ts src/api/endpoints.ts
git commit -m "feat: tipos y cliente API para revisión de torneos ganados"
```

---

### Task 2: Página de revisión (tabla + modal)

**Files:**
- Create: `src/pages/TournamentWinsPage.tsx`
- Create: `src/pages/TournamentWinReviewModal.tsx`

**Interfaces:**
- Consumes: `tournamentWinsApi`, `TournamentWin`, `TournamentWinFilter` (Task 1); componentes ya existentes `SegmentedControl`, `SkeletonRows`, `EmptyState`, `Modal`, `IconCheck`/`IconX`, `useToast`, y las funciones `ModerationBadge`/`formatDate` de `./CoachCell` (son genéricas, no específicas de coach — reusar en vez de duplicar).
- Produces: `TournamentWinsPage` (componente default export, sin props) que renderiza la tabla y monta `TournamentWinReviewModal`.

- [ ] **Step 1: `TournamentWinsPage.tsx` — tabla de cola**

Calcar `CoachCertificationsTab.tsx` (ver ese archivo): `useState<TournamentWinFilter>('pending')`, `useQuery({ queryKey: ['tournament-wins', filter], queryFn: () => tournamentWinsApi.list(filter) })`, columnas: Jugador (nombre + foto, igual que `CoachCell` pero con `c.athlete` en vez de `c.coach` — si `CoachCell` ya es genérico en sus props, reusarlo tal cual; si espera específicamente `coach`, crear un pequeño `AthleteCell` calcado, no modificar `CoachCell`), Torneo/Logro (imagen + título, mostrando `circuit_name` o `country_flag_url`+`competition_name` según `entry_type`), Ranking (badge con `ranking_context`: "FEPAD · #3" / "Circuito privado · #12" / "Sin datos de ranking" en gris si `linked: false` o el campo no vino), Estado, Subido, Acciones.

Filtros: mismos 4 segmentos (`pending`/`approved`/`rejected`/`all`) con las mismas etiquetas que `CoachCertificationsTab`.

- [ ] **Step 2: `TournamentWinReviewModal.tsx` — modal de revisión**

Calcar `CertificationReviewModal.tsx` tal cual (imagen a la izquierda, datos a la derecha, flujo de rechazo con motivo y sugerencias). Cambiar:
- El `dl` de datos: en vez de solo "Nombre"/"Archivo", mostrar también Tipo (Torneo de circuito / Selección nacional), y según el tipo: Circuito + Categoría, o País (con bandera) + Competencia + Puesto + Categoría.
- Agregar una fila de contexto de ranking (el mismo badge de la tabla), con una nota fija: "Esto es informativo — tú decides si aprobar, el sistema no bloquea nada." (confirma al admin que opción A no es un candado).
- `REASON_SUGGESTIONS` propio, ajustado a torneos: `['La imagen no se lee bien', 'No es un torneo real', 'El torneo no corresponde al jugador', 'Contenido no permitido', 'El circuito o competencia no coincide']`.
- `queryClient.invalidateQueries({ queryKey: ['tournament-wins'] })` en vez de `coach-certifications`.

- [ ] **Step 3: Verificar**

Run: `npx tsc -b && npx eslint src/pages/TournamentWinsPage.tsx src/pages/TournamentWinReviewModal.tsx`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/pages/TournamentWinsPage.tsx src/pages/TournamentWinReviewModal.tsx
git commit -m "feat: pantalla de revisión de torneos ganados (tabla + modal)"
```

---

### Task 3: Ruta, nav y badge de pendientes

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/layout/AppLayout.tsx`
- Create: `src/hooks/useTournamentWinsPendingCount.ts`

**Interfaces:**
- Consumes: `tournamentWinsApi.list('pending')` (Task 1).
- Produces: `useTournamentWinsPendingCount(): { data: number | undefined }` (hook mínimo, mismo rol que `useCoachesPendingCounts` pero sin endpoint de conteo dedicado — cuenta `tournament_wins.length` del propio `list('pending')`, con `staleTime` razonable ya que es solo para el badge del nav).

- [ ] **Step 1: `useTournamentWinsPendingCount.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { tournamentWinsApi } from '@/api/endpoints';

export function useTournamentWinsPendingCount() {
  return useQuery({
    queryKey: ['tournament-wins', 'pending'],
    queryFn: () => tournamentWinsApi.list('pending'),
    select: (d) => d.tournament_wins.length,
    staleTime: 30_000,
  });
}
```

Nota: usa la misma `queryKey` que la tabla de `TournamentWinsPage` cuando el filtro es `'pending'` (`['tournament-wins', 'pending']`), así React Query comparte la caché y una aprobación invalida ambos de una.

- [ ] **Step 2: Ruta en `App.tsx`**

Agregar `<Route path="/tournament-wins" element={<TournamentWinsPage />} />` junto a la ruta de `/coaches` (línea ~61), con su import.

- [ ] **Step 3: Nav en `AppLayout.tsx`**

Agregar `const trophyCount = useTournamentWinsPendingCount().data ?? 0;` y `<TopNav to="/tournament-wins" badge={trophyCount}>Trofeos</TopNav>` junto a `Coaches` (línea ~33).

- [ ] **Step 4: Verificar**

Run: `npx tsc -b && npx eslint .`
Expected: sin errores.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx src/layout/AppLayout.tsx src/hooks/useTournamentWinsPendingCount.ts
git commit -m "feat: ruta, nav y badge para la cola de torneos ganados"
```

---

## Verificación final (antes de la revisión de rama completa)

- [ ] `npx tsc -b`
- [ ] `npx eslint .`
- [ ] Confirmar a mano en `https://novasports-panel-web.vercel.app/tournament-wins` (tras desplegar) que la cola carga y el modal aprueba/rechaza sin romper nada de `/coaches` (comparten `CoachCell`/`ModerationBadge`/`formatDate`).
