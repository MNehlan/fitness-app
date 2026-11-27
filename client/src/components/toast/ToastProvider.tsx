import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import ToastContainer from "./ToastContainer";
import type { ToastItem, ToastType } from "./Toast";

interface ToastContextValue {
  notify: (type: ToastType, message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const TOAST_DURATION_MS = 5000;

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastsRef = useRef(toasts);
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  toastsRef.current = toasts;

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) clearTimeout(timer);
    timersRef.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback((type: ToastType, message: string) => {
    const normalized = message.trim();
    if (!normalized) return;
    if (toastsRef.current.some((toast) => toast.type === type && toast.message === normalized)) {
      return;
    }

    const id = crypto.randomUUID();
    const toast = { id, type, message: normalized };
    toastsRef.current = [...toastsRef.current, toast];
    setToasts(toastsRef.current);
    if (type !== "error") {
      timersRef.current.set(id, setTimeout(() => {
        timersRef.current.delete(id);
        toastsRef.current = toastsRef.current.filter((item) => item.id !== id);
        setToasts(toastsRef.current);
      }, TOAST_DURATION_MS));
    }
  }, []);

  useEffect(() => () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current.clear();
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");

  return {
    success: (message: string) => context.notify("success", message),
    error: (message: string) => context.notify("error", message),
    info: (message: string) => context.notify("info", message),
  };
};
