import React from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import "./i18n";
import "./theme/global.css";
import { FullScreenLoading } from "./components/loadings";

const container = document.getElementById("root") as HTMLElement;
const root = createRoot(container);

root.render(
  <React.StrictMode>
    <React.Suspense fallback={<FullScreenLoading />}>
      <App />
    </React.Suspense>
  </React.StrictMode>,
);
