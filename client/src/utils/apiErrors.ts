import axios from "axios";

export interface ApiFieldError {
  field: string;
  message: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const getErrorPayload = (error: unknown): Record<string, unknown> | null => {
  if (!axios.isAxiosError(error) || !isRecord(error.response?.data)) {
    return null;
  }
  return error.response.data;
};

export const getApiErrorMessage = (
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string => {
  if (axios.isAxiosError(error) && !error.response) {
    return "Unable to reach the server. Check your connection and try again.";
  }

  if (axios.isAxiosError(error) && (error.response?.status ?? 0) >= 500) {
    return fallback;
  }

  const payload = getErrorPayload(error);
  if (typeof payload?.message === "string" && payload.message.trim()) {
    return payload.message;
  }

  if (Array.isArray(payload?.errors)) {
    const firstLegacyError = payload.errors.find(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
    if (firstLegacyError) return firstLegacyError;
  }

  return fallback;
};

export const getApiFieldErrors = (error: unknown): ApiFieldError[] => {
  const errors = getErrorPayload(error)?.errors;
  if (!Array.isArray(errors)) return [];

  return errors.flatMap((item): ApiFieldError[] => {
    if (typeof item === "string" && item.trim()) {
      return [{ field: "", message: item }];
    }
    if (
      isRecord(item) &&
      typeof item.field === "string" &&
      typeof item.message === "string" &&
      item.message.trim()
    ) {
      return [{ field: item.field, message: item.message }];
    }
    return [];
  });
};
