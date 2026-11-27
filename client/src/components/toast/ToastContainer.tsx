import Toast, { type ToastItem } from "./Toast";

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const ToastContainer = ({ toasts, onDismiss }: ToastContainerProps) => (
  <div
    role="region"
    aria-label="Notifications"
    className="pointer-events-none fixed inset-x-0 top-4 z-50 mx-auto flex w-full max-w-lg flex-col gap-3 px-4 sm:right-4 sm:left-auto sm:mx-0 sm:w-[calc(100%-2rem)]"
  >
    {toasts.map((toast) => (
      <div className="pointer-events-auto" key={toast.id}>
        <Toast toast={toast} onDismiss={onDismiss} />
      </div>
    ))}
  </div>
);

export default ToastContainer;
