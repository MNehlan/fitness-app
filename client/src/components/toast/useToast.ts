import { useContext } from "react";
import { ToastContext } from "./ToastContext";

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");

  return {
    success: (message: string) => context.notify("success", message),
    error: (message: string) => context.notify("error", message),
    info: (message: string) => context.notify("info", message),
  };
};
