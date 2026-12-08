import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";
import { SubmissionProvider } from "./context/SubmissionContext";
import "./index.css";

// Unregister any stale service workers from unrelated local projects on the same origin.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) {
      reg.unregister();
    }
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <SubmissionProvider>
          <App />
        </SubmissionProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
