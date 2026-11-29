import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { BRAND_NAME } from "./brand";
import "./styles/tokens.css";
import "./styles/global.css";

document.title = BRAND_NAME;
// The theme is already on <html>, set by the script in index.html before the
// first paint; hooks/useTheme.ts keeps it there from here on.

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
