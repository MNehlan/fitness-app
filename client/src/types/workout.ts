export type Difficulty = 'easy' | 'medium' | 'hard';

export type Workout = {
  id: string;
  name: string;
  difficulty: Difficulty;
  created_at: string;
  updated_at: string;
  is_owner: boolean;
};

export type WorkoutMutationResponse = Omit<Workout, 'is_owner'>;

export interface CreateWorkout {
  name: string;
  difficulty: Difficulty;
}

export interface WorkoutFormState {
  name: string;
  difficulty: Difficulty;
}

export interface WorkoutSetInput {
  reps: number;
  weight?: number | null;
}

export interface WorkoutExerciseInput {
  exerciseId: string;
  sets: WorkoutSetInput[];
}

export interface CreateWorkoutPayload {
  name: string;
  difficulty: Difficulty;
  exercises: WorkoutExerciseInput[];
}

export interface ReplaceWorkoutRequest {
  name: string;
  difficulty: Difficulty;
  exercises: Array<{
    exerciseId: string;
    sets: Array<{ reps: number; weight: number | null }>;
  }>;
}

export interface WorkoutSetResponse {
  id: string;
  set_number: number;
  reps: number;
  weight: string | null;
}

export interface WorkoutExerciseResponse {
  workoutExerciseId: string;
  id: string;
  name: string;
  description: string | null;
  position: number;
  sets: WorkoutSetResponse[];
}

export interface WorkoutDetailResponse {
  id: string;
  name: string;
  difficulty: Difficulty;
  created_at: string;
  updated_at: string;
  is_owner: boolean;
  exercises: WorkoutExerciseResponse[];
}

export type WorkoutDayResponse = Omit<WorkoutDetailResponse, 'is_owner'>;
