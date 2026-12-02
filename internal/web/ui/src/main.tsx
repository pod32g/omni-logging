import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// omni-ui.css (tokens and components) is linked from index.html, outside the
// bundler, and loads first; this file holds only the layout Omni UI lacks.
// uPlot's own stylesheet is not imported: the few structural rules it needs
// are in styles.css, written with Omni UI tokens.
import "./styles.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
