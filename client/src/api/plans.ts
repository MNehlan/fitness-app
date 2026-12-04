import api from "./api";
import type { CopiedPlan } from "../types/plan";

export const copyPlan = (id: string) =>
  api.post<{ data: CopiedPlan }>(`/plans/${id}/copy`);
