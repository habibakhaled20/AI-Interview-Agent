import { NavLink } from "react-router-dom";
import Logo from "./Logo.jsx";
import { getUserName } from "../api.js";

export default function AppNav() {
  const userName = getUserName();
  return (
    <header className="topbar container">
      <Logo />
      <nav className="nav-pills">
        <NavLink
          to="/dashboard"
          className={({ isActive }) => `nav-pill ${isActive ? "active" : ""}`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <rect x="3" y="3" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
            <rect x="13" y="3" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
            <rect x="3" y="13" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
            <rect x="13" y="13" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          Dashboard
        </NavLink>
        <NavLink
          to="/interviews"
          className={({ isActive }) => `nav-pill ${isActive ? "active" : ""}`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path
              d="M5 6h14M5 12h10M5 18h12"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <circle cx="18" cy="12" r="2" fill="currentColor" />
          </svg>
          Interviews
        </NavLink>
        <NavLink
          to="/profile"
          className={({ isActive }) => `nav-pill ${isActive ? "active" : ""}`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M5 19c1.4-3.2 3.8-4.8 7-4.8s5.6 1.6 7 4.8"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          Profile
        </NavLink>
      </nav>
      <div className="topbar-right">
        <button className="icon-btn" aria-label="Notifications">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path
              d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9z"
              stroke="currentColor"
              strokeWidth="1.7"
            />
            <path d="M10 19a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.7" />
          </svg>
        </button>
        <div className="avatar-wrap">
          <span className="avatar" title={userName}>{userName.charAt(0).toUpperCase()}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path d="M7 10l5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    </header>
  );
}
