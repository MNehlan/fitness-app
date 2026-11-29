import { createContext } from "react";
import type { ToastType } from "./Toast";

interface ToastContextValue {
  notify: (type: ToastType, message: string) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);
