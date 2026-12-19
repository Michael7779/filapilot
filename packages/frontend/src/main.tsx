import React from "react";
import ReactDOM from "react-dom/client";
// Muss vor allen Schemas stehen (auch denen aus @filapilot/shared).
import "./lib/zodConfig.js";
import App from "./App.js";
import "./i18n/index.js";
import "./index.css";
import { reloadOnceForStaleChunk } from "./lib/staleChunk.js";

window.addEventListener("vite:preloadError", (event) => {
  const reloading = reloadOnceForStaleChunk({
    read: (key) => sessionStorage.getItem(key),
    write: (key, value) => sessionStorage.setItem(key, value),
    reload: () => window.location.reload(),
    now: () => Date.now()
  });
  if (reloading) {
    event.preventDefault();
  }
});

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root-Element #root wurde nicht gefunden.");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
