# Admin agrega trofeo directo — Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar al admin un botón "Agregar trofeo" en la página de Trofeos que abre un formulario para crear un `tournament_win` aprobado directamente a nombre de un jugador, sin foto.

**Architecture:** Modal nuevo (`TournamentWinFormModal.tsx`) calcado del patrón de creación de `BenefitFormModal.tsx` (crear directo, sin flujo de aprobación) combinado con el patrón de búsqueda de jugador de `LinkAthleteModal.tsx`. Se agrega `tournamentWinsApi.create(...)` en `src/api/endpoints.ts` y un botón en `src/pages/TournamentWinsPage.tsx`.

**Tech Stack:** Vite + React + TypeScript + Tailwind + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-12-21-admin-agrega-trofeo-design.md` (vive en el repo `nova-sports-mvp-eleva`; cópialo o pégalo en el brief si el worker lo necesita — no está en este repo).

## Global Constraints

- **Esta rama parte de `feat/revision-torneos-ganados`, NO de `main`** — ese branch tiene la página de Trofeos (`TournamentWinsPage.tsx`, `TournamentWinReviewModal.tsx`) que todavía no está mergeada a `main` (PR #12 pendiente de revisión del usuario). Verificar al iniciar que el worktree arranca desde ese branch, no desde `main`.
- Depende del backend: `POST /api/admin/tournament-wins` (plan hermano `2026-12-21-admin-agrega-trofeo-backend.md` en `nova-sports-mvp-eleva`, ya mergeado a `main` de ese repo al momento de escribir esto). El payload exacto que esa ruta acepta: `{ athleteId, title?, wonOn?, entryType?, category?, circuitName?, countryCode?, competitionName?, placement? }`.
- Sin campo de archivo/imagen en el formulario — el admin no sube foto.
- El formulario incluye título libre, obligatorio (igual que exige el backend vía `parseTournamentWinTitle`).
- Selector de tipo de logro (circuito/selección nacional) con los mismos 5 valores de circuito (`FEPAD, Padel Plus, Quito Padel Tour, Padel Xperience, Be Padel`) y, para selección nacional, país + competencia + puesto — mismos campos condicionales que ya existen en el formulario mobile del jugador (no inventar nombres nuevos de campo, usar los mismos: `category, circuitName/countryCode/competitionName/placement`).
- Reusar estilos existentes: clase `input`/`label`/`btn`/`btn-primary`, componente `Modal` compartido — no inventar estilos nuevos.
- Cada tarea con su propio revisor de código/spec; la Tarea 2 (UI) además con un revisor de UI/UX dedicado.

## Review Focus

1. El selector de país para selección nacional debe limitarse a los mismos códigos ISO3 que ya acepta el backend (no hay lista en este repo todavía — revisar qué country codes expone `AthleteRankingContext`/si el backend devuelve una lista, o replicar la lista fija de 16 códigos del lado mobile si no hay endpoint — documentar la decisión que tome el implementador).
2. Un intento de crear un trofeo de circuito sin elegir `circuitName` debe bloquearse en el cliente (deshabilitar submit), no solo esperar el error 400 del backend.
3. Tras crear un trofeo exitosamente, la tabla de `TournamentWinsPage` debe reflejarlo sin recargar la página (invalidar `['tournament-wins']`).
4. Un error del backend (ej. jugador no encontrado, 404) debe mostrarse como toast de error legible, no un error genérico de red.
5. El botón "Agregar trofeo" no debe interferir con el `SegmentedControl` de filtros existente (layout responsive — probar en una ventana angosta).

---

### Task 1: Tipos + API client

**Files:**
- Modify: `src/types.ts`
- Modify: `src/api/endpoints.ts`

**Interfaces:**
- Produces: `tournamentWinsApi.create(body)`, tipo `CreateTournamentWinInput`, consumidos por la Tarea 2.

- [ ] **Step 1: Agregar el tipo del body de creación en `src/types.ts`**

Junto al `TournamentWin` existente (línea ~519), agrega:

```ts
export type CreateTournamentWinInput = {
  athleteId: string;
  title: string;
  wonOn?: string | null;
  entryType: TournamentWinEntryType;
  category?: string | null;
  circuitName?: string | null;
  countryCode?: string | null;
  competitionName?: string | null;
  placement?: string | null;
};
```

Agrega también `created_by_admin?: boolean;` al tipo `TournamentWin` existente (campo opcional, el backend ya lo devuelve tras el plan hermano).

- [ ] **Step 2: Agregar `tournamentWinsApi.create` en `src/api/endpoints.ts`**

Junto al objeto `tournamentWinsApi` existente (línea ~309):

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
  create: (body: CreateTournamentWinInput) =>
    apiRequest<{ tournament_win: TournamentWin }>('/admin/tournament-wins', {
      method: 'POST',
      body,
    }),
};
```

Importa `CreateTournamentWinInput` desde `../types` en este archivo.

- [ ] **Step 3: Verificar tipos**

Run: `npx tsc -b`
Expected: sin errores (no hay test runner en este repo — este es el único gate automatizado disponible).

- [ ] **Step 4: Commit**

```bash
git add src/types.ts src/api/endpoints.ts
git commit -m "feat: tipos y cliente API para que el admin cree un trofeo directo"
```

---

### Task 2: Modal "Agregar trofeo" + botón en la página

**Files:**
- Create: `src/pages/TournamentWinFormModal.tsx`
- Modify: `src/pages/TournamentWinsPage.tsx`

**Interfaces:**
- Consumes: `tournamentWinsApi.create` (Tarea 1), patrón de búsqueda de jugador de `src/pages/LinkAthleteModal.tsx` (`usersApi.list({ q, role: 'player', limit: 20 })`, habilitado solo con `q.trim().length >= 2`), patrón de mutación/toast/invalidación de `src/pages/BenefitFormModal.tsx` y `src/pages/TournamentWinReviewModal.tsx`, componente compartido `Modal`.
- Produces: modal reusable, montado desde `TournamentWinsPage.tsx`.

- [ ] **Step 1: Construir `TournamentWinFormModal.tsx`**

Estructura (sin test automatizado — este componente no tiene precedente de tests de interacción en este repo; verificación por `tsc -b` + revisión de UI/UX):

- Prop `open: boolean`, `onClose: () => void`.
- Estado interno: búsqueda de jugador (`q`, `useQuery(['link-athlete-search', q], ...)` igual que `LinkAthleteModal`, pero con label "Seleccionar" en vez de "Vincular"), jugador elegido (`selectedAthlete: { id, full_name } | null`), y los campos del formulario (`title, wonOn, entryType, category, circuitName, countryCode, competitionName, placement`).
- Mientras no haya jugador seleccionado, muestra solo el buscador (igual que `LinkAthleteModal`). Una vez seleccionado, muestra el resto del formulario con un botón para "Cambiar jugador" que vuelve al buscador.
- Selector de tipo (`entryType`): dos botones/radios "Circuito" / "Selección nacional". Campos condicionales:
  - Circuito: selector de los 5 valores cerrados de circuito + categoría (texto libre) + año (`wonOn`, input tipo date o texto "AAAA", seguir lo que ya haga `TournamentWinReviewModal` si muestra `won_on` en algún lado, si no, input simple).
  - Selección nacional: selector de país (usa la misma lista de 16 países/ISO3 que el mobile trae hardcodeada — documenta en el código de dónde salió esa lista, con un comentario, ya que no hay endpoint que la sirva) + competencia (texto libre) + puesto (texto libre) + categoría + año.
- Título: input de texto libre, obligatorio.
- Botón de submit deshabilitado si: no hay jugador seleccionado, falta título, o (según el tipo) falta `circuitName` o faltan `countryCode`/`competitionName`/`placement`.
- `useMutation` con `mutationFn: () => tournamentWinsApi.create({ athleteId: selectedAthlete!.id, title, wonOn, entryType, category, circuitName, countryCode, competitionName, placement })`, `onSuccess`: `toast.success('Trofeo agregado')`, `qc.invalidateQueries({ queryKey: ['tournament-wins'] })`, reset del formulario, `onClose()`. `onError: (e) => toast.error(e)` (mismo patrón que `TournamentWinReviewModal`).

- [ ] **Step 2: Montar el botón y el modal en `TournamentWinsPage.tsx`**

En el `<div className="flex flex-wrap items-center gap-3">` que hoy solo tiene el `SegmentedControl` (línea ~101-108), agrega un botón `btn btn-primary` "Agregar trofeo" alineado al final del contenedor (usa `ml-auto` o un segundo div con `flex-1 flex justify-end` para no romper el wrap en pantallas angostas), que abre un estado local `showAddModal`. Monta `<TournamentWinFormModal open={showAddModal} onClose={() => setShowAddModal(false)} />` junto al `TournamentWinReviewModal` ya existente en el JSX de esta página.

- [ ] **Step 3: Verificar tipos**

Run: `npx tsc -b`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/pages/TournamentWinFormModal.tsx src/pages/TournamentWinsPage.tsx
git commit -m "feat: modal y botón para que el admin agregue un trofeo directo sin foto"
```

---

## Self-review notes (ya aplicado por quien escribió este plan)
- Cobertura del spec: Goals (crear sin foto, aprobado, con título) cubiertos en Tarea 2; Constraints (depende de PR #12, sin archivo) reflejadas en Global Constraints.
- Tipos: `CreateTournamentWinInput` espeja exactamente el body que la ruta backend acepta (Tarea 1 del plan hermano) — mismos nombres de campo en camelCase, consistente con cómo ya nombra campos `tournamentWinsApi.review`.
- Review Focus: puntos 1-2 responsabilidad de Tarea 2 (validación cliente); punto 3 ya cubierto por el patrón de invalidación copiado de `BenefitFormModal`/`TournamentWinReviewModal`; puntos 4-5 son de revisión visual/UX, a verificar explícitamente por el revisor de UI/UX de la Tarea 2.
- Proporción: plan corto porque el spec es corto y casi todo el trabajo es reuso de patrones ya existentes en el repo — no hay lógica nueva que amerite más detalle.
