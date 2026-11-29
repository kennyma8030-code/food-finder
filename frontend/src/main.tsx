import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { BRAND_NAME } from "./brand";
import { applyTheme, browserStore, loadTheme } from "./lib/theme";
import "./styles/tokens.css";
import "./styles/global.css";

document.title = BRAND_NAME;
// Before the first render, so a reader who chose day never sees a night frame.
applyTheme(loadTheme(browserStore()));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
