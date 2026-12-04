export interface ExerciseMutationResponse {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Exercise extends ExerciseMutationResponse {
  is_owner: boolean;
}

export interface ExerciseFormState {
  name: string;
  description?: string;
}
