import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { BRAND_NAME } from "./brand";
// Plus Jakarta Sans for the page's text, self-hosted so no font host is waited on. The
// vietnamese subset is there so a name like "phở" is not set half in a fallback.
import "@fontsource/plus-jakarta-sans/latin-500.css";
import "@fontsource/plus-jakarta-sans/latin-ext-500.css";
import "@fontsource/plus-jakarta-sans/vietnamese-500.css";
import "@fontsource/plus-jakarta-sans/latin-600.css";
import "@fontsource/plus-jakarta-sans/latin-ext-600.css";
import "@fontsource/plus-jakarta-sans/vietnamese-600.css";
import "@fontsource/plus-jakarta-sans/latin-700.css";
import "@fontsource/plus-jakarta-sans/latin-ext-700.css";
import "@fontsource/plus-jakarta-sans/vietnamese-700.css";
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
