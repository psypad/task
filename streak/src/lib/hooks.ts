import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { IsoDate } from "./types";
import { api } from "./api";

// Query keys (tech spec §7): ['month', y, m], ['day', date], ['goals'], ['stats'].
// Mutations invalidate the touched day plus every calendar/stat view — heatmap
// levels are always computed live, so any write can recolor any zoom level.

export function useMonth(year: number, month: number) {
  return useQuery({ queryKey: ["month", year, month], queryFn: () => api.getMonth(year, month) });
}

export function useYear(year: number) {
  return useQuery({ queryKey: ["year", year], queryFn: () => api.getYear(year) });
}

export function useStats() {
  return useQuery({ queryKey: ["stats"], queryFn: () => api.getStats() });
}

export function useDay(date: IsoDate) {
  return useQuery({ queryKey: ["day", date], queryFn: () => api.getDay(date) });
}

export function useGoals() {
  return useQuery({ queryKey: ["goals"], queryFn: () => api.listGoals() });
}

export function useSettings() {
  return useQuery({ queryKey: ["settings"], queryFn: () => api.getSettings() });
}

export function useInvalidateDay() {
  const qc = useQueryClient();
  return (_date?: IsoDate) => {
    void qc.invalidateQueries({ queryKey: ["day"] });
    void qc.invalidateQueries({ queryKey: ["month"] });
    void qc.invalidateQueries({ queryKey: ["year"] });
    void qc.invalidateQueries({ queryKey: ["stats"] });
  };
}

/** Generic write → invalidate helper for day/task mutations. Invalidates on
 *  settle (not just success) so a rejected write — e.g. end time before start,
 *  refused by the backend — visibly reverts the UI to the server's truth. */
export function useDayMutation<TArgs extends unknown[]>(
  fn: (...args: TArgs) => Promise<unknown>,
) {
  const invalidate = useInvalidateDay();
  return useMutation({
    mutationFn: (args: TArgs) => fn(...args),
    onError: (e) => console.error("mutation rejected:", e),
    onSettled: () => invalidate(),
  });
}

export function useGoalsMutation<TArgs extends unknown[]>(
  fn: (...args: TArgs) => Promise<unknown>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: TArgs) => fn(...args),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}
