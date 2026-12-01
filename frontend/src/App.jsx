
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import Landing from "./pages/Landing.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Interviews from "./pages/Interviews.jsx";
import Profile from "./pages/Profile.jsx";
import Skills from "./pages/Skills.jsx";
import Progress from "./pages/Progress.jsx";
import { getUserName } from "./api.js";

function RequireName({ children }) {
  const location = useLocation();
  return getUserName() ? children : <Navigate to="/" replace state={{ from: location.pathname }} />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/dashboard" element={<RequireName><Dashboard /></RequireName>} />
      <Route path="/interviews" element={<RequireName><Interviews /></RequireName>} />
      <Route path="/profile" element={<RequireName><Profile /></RequireName>} />
      <Route path="/skills" element={<RequireName><Skills /></RequireName>} />
      <Route path="/progress" element={<RequireName><Progress /></RequireName>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
