import ResourceBrowser from "./ResourceBrowser";
import AdminChromeFallback from "./AdminChromeFallback";

/** RootPage owns the shell where available. Custom route fallback fills gaps only. */
export default function AdminDataView() {
  return <><AdminChromeFallback /><ResourceBrowser /></>;
}
