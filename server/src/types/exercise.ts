interface Exercise {
    id: string;
    name: string;
    description: string | null;
    is_owner: boolean;
    created_at: Date | string;
    updated_at: Date | string;
}

interface DeletedExercise {
    id: string;
}

export type { Exercise, DeletedExercise };
