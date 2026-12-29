import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// QR links contain a temporary signed parameter so the delivery-panel
// scanner can identify the order. Remove it before the app renders so a
// normal phone-camera visit leaves only the clean FishTokri URL visible.
(function cleanPublicQrUrl() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("order_qr")) {
      window.history.replaceState({}, document.title, `${url.pathname || "/"}${url.hash}`);
    }
  } catch {}
})();

// Remove bearer tokens left by older builds. New sessions use an HttpOnly cookie
// that JavaScript cannot read.
(function clearLegacyBrowserTokens() {
  try {
    localStorage.removeItem("fishtokri_token");
    sessionStorage.removeItem("fishtokri_token");
    localStorage.removeItem("fishtokri_admin");
  } catch {}
})();

createRoot(document.getElementById("root")!).render(<App />);
