import type { WorkoutDetailResponse } from './workout';

export interface PlanSummary {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
  scheduled_workouts: number;
}

export interface PlanDaySummary {
  day_number: number;
  workout: {
    plan_workout_id: string;
    id: string;
    name: string;
  } | null;
}

export interface PlanDetail {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
  days: PlanDaySummary[];
}

export interface PlanDayDetail {
  plan: {
    id: string;
    name: string;
    duration_days: number;
  };
  day_number: number;
  is_rest_day: boolean;
  plan_workout_id: string | null;
  workout: WorkoutDetailResponse | null;
}
