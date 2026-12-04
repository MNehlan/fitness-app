import type { WorkoutDayResponse } from './workout';

export interface CreatePlanRequest {
  name: string;
  description?: string;
  duration_days: number;
}

export interface CreatedPlan {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
}

export interface CopiedPlan {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
  source_plan_id: string | null;
}

export interface UpdatePlanRequest {
  name: string;
  description: string;
  duration_days: number;
}

export interface UpdatedPlan {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
}

export interface PlanSummary {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
  scheduled_workouts: number;
  is_owner: boolean;
}

export interface PlanDaySummary {
  day_number: number;
  workout: {
    plan_workout_id: string;
    id: string;
    name: string;
  } | null;
}

export interface ScheduleWorkoutInput {
  workout_id: string;
  day_number: number;
}

export interface ScheduleWorkoutsRequest {
  workouts: ScheduleWorkoutInput[];
}

export interface ScheduledWorkout {
  id: string;
  plan_id: string;
  workout_id: string;
  day_number: number;
}

export interface PlanDetail {
  id: string;
  name: string;
  description: string | null;
  duration_days: number;
  is_owner: boolean;
  days: PlanDaySummary[];
}

export interface PlanDayDetail {
  plan: {
    id: string;
    name: string;
    duration_days: number;
    is_owner: boolean;
  };
  day_number: number;
  is_rest_day: boolean;
  plan_workout_id: string | null;
  workout: WorkoutDayResponse | null;
}
