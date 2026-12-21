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
