import axios from "axios";
import type { ReplaceWorkoutRequest, WorkoutDetailResponse } from "../types/workout";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL,
    withCredentials: true,
});

export default api;

export const replaceWorkout = async (id: string, payload: ReplaceWorkoutRequest) =>
    api.put<{ data: WorkoutDetailResponse }>(`/workouts/${id}`, payload);
