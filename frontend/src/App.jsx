
import { Navigate, Route, Routes } from "react-router-dom";

import Landing from "./pages/Landing.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Interviews from "./pages/Interviews.jsx";
import Profile from "./pages/Profile.jsx";
import Skills from "./pages/Skills.jsx";
import Progress from "./pages/Progress.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/interviews" element={<Interviews />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/skills" element={<Skills />} />
      <Route path="/progress" element={<Progress />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
