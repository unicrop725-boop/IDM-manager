import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

// Desktop app only (the website demo is clipped by its own frame): a transparent window with a rounded shell.
// The corners go square while the window is maximized or full screen.
if ((window as any).__TAURI_INTERNALS__) {
  const root = document.documentElement;
  root.classList.add("app-rounded");
  import("@tauri-apps/api/window")
    .then(async ({ getCurrentWindow }) => {
      const w = getCurrentWindow();
      const sync = async () => {
        const full = (await w.isMaximized()) || (await w.isFullscreen());
        root.classList.toggle("is-maxed", full);
      };
      await sync();
      await w.onResized(() => void sync());
    })
    .catch(() => {});
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
