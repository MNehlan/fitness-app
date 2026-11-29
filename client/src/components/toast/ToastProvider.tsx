import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import ToastContainer from "./ToastContainer";
import { ToastContext } from "./ToastContext";
import type { ToastItem, ToastType } from "./Toast";
const TOAST_DURATION_MS = 5000;

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastsRef = useRef<ToastItem[]>([]);
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) clearTimeout(timer);
    timersRef.current.delete(id);
    toastsRef.current = toastsRef.current.filter((toast) => toast.id !== id);
    setToasts(toastsRef.current);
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
