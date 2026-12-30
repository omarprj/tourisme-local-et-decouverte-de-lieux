import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "leaflet/dist/leaflet.css";
import App from "./App.jsx";
import "./style.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
