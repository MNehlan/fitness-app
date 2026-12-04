import api from "./api";
import type { CopiedPlan } from "../types/plan";
import type { ReplaceWorkoutRequest } from "../types/workout";

export const copyPlan = (id: string) =>
  api.post<{ data: CopiedPlan }>(`/plans/${id}/copy`);

export const replacePlanDayWorkout = (planId: string, dayNumber: number, payload: ReplaceWorkoutRequest) =>
  api.put(`/plans/${planId}/days/${dayNumber}/workout`, payload);
