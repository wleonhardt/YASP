import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import "./i18n";
import { installGlobalCrashReporter } from "./lib/crashReporting";
import "./styles/globals.css";
import "./styles/theme.css";
import "./styles/arcade.css";

installGlobalCrashReporter();

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>
  );
}
