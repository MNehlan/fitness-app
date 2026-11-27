export type ToastType = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

const typeStyles: Record<ToastType, string> = {
  success: "border-success/40 bg-surface text-success",
  error: "border-error/40 bg-surface text-error",
  info: "border-primary/30 bg-surface text-text",
};

const Toast = ({ toast, onDismiss }: ToastProps) => (
  <div
    role={toast.type === "error" ? "alert" : "status"}
    className={`flex w-full items-start justify-between gap-4 rounded-lg border px-4 py-3 shadow-md ${typeStyles[toast.type]}`}
  >
    <p className="text-sm leading-5">{toast.message}</p>
    <button
      type="button"
      onClick={() => onDismiss(toast.id)}
      aria-label="Dismiss notification"
      className="-mr-1 -mt-1 min-h-8 min-w-8 rounded text-current hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span aria-hidden="true">×</span>
    </button>
  </div>
);

export default Toast;
