import toast, { type ToastOptions } from "react-hot-toast";

export { toast };
export type { ToastOptions };

export const showToast = {
  success: (message: string, opts?: ToastOptions) =>
    toast.success(message, opts),
  error: (message: string, opts?: ToastOptions) =>
    toast.error(message, opts),
  info: (message: string, opts?: ToastOptions) =>
    toast(message, { icon: "ℹ️", ...opts }),
  brand: (message: string, opts?: ToastOptions) =>
    toast(message, opts),
  loading: (message: string, opts?: ToastOptions) =>
    toast.loading(message, opts),
  dismiss: (id?: string) => (id ? toast.dismiss(id) : toast.dismiss()),
  promise: <T,>(
    promise: Promise<T>,
    messages: { loading: string; success: string; error: string }
  ) => toast.promise(promise, messages),
};
