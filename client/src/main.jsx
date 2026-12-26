import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { CollegeProvider } from "./context/CollegeContext.jsx";
import { ToastProvider } from "./components/ui/Toast";
import "./styles/tokens.css";
import "./index.css";

// Restore persisted theme & register service worker for PWA support
const savedTheme = localStorage.getItem("attendance_theme");
if (savedTheme === "dark") document.documentElement.dataset.theme = "dark";
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <CollegeProvider>
        <AuthProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </CollegeProvider>
    </BrowserRouter>
  </React.StrictMode>
);
