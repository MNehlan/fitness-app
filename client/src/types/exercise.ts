export interface Exercise {
  id: string;
  name: string;
  description: string | null;
  is_owner: boolean;
}

export interface ExerciseFormState {
  name: string;
  description?: string;
}
