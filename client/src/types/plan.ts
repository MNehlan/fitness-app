export interface PlanSummary {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
  scheduled_workouts: number;
}
