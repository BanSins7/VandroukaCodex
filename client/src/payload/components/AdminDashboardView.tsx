import Dashboard from "./Dashboard";
import AdminChromeFallback from "./AdminChromeFallback";

/** Use native Payload chrome if present; otherwise render missing navigation. */
export default function AdminDashboardView() {
  return <><AdminChromeFallback /><Dashboard /></>;
}
