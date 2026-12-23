import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import CricketDashboard from "./CricketDashboard.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <CricketDashboard />
  </StrictMode>
);