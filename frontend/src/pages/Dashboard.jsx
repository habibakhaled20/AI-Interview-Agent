import { useNavigate } from "react-router-dom";
import AppNav from "../components/AppNav.jsx";
import ClipboardArt from "../components/ClipboardArt.jsx";

export default function Dashboard() {
  const navigate = useNavigate();

  return (
    <div className="app-shell">
      <AppNav />
      <section className="welcome container">
        <div>
          <h1>
            Welcome back, Amal <span aria-hidden="true">👋</span>
          </h1>
          <p>Practice, improve, and get ready for your next interview.</p>
        </div>
        <div className="welcome-art">
          <img src="/hero-desk.jpg" alt="Laptop and desk setup" />
        </div>
      </section>

      <section className="dash-grid container">
        <article className="hero-card">
          <div className="badge">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path d="M12 3l2.1 5.4L20 10l-4.4 3.2L16.8 19 12 16.2 7.2 19l1.2-5.8L4 10l5.9-1.6L12 3z" fill="#2563eb" />
            </svg>
            Get Interview Ready
          </div>
          <h2>Start a new interview</h2>
          <p>A personalized, adaptive interview based on your CV and target job.</p>
          <button className="cta" onClick={() => navigate("/interviews")}>
            Start Interview
            <span aria-hidden="true">→</span>
          </button>
          <ClipboardArt />
        </article>

        <div className="side-cards">
          <button className="side-card" onClick={() => navigate("/skills")}>
            <span className="side-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <rect x="5" y="3" width="14" height="18" rx="3" stroke="#2563eb" strokeWidth="1.8" />
                <path d="M8 9h8M8 13h5" stroke="#2563eb" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="16.5" cy="16.5" r="3.2" fill="#EEF3FF" stroke="#2563eb" strokeWidth="1.6" />
                <path d="M15.3 16.6l1 1 1.8-2" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </span>
            <span>
              <h3>CV Skill Verification</h3>
              <p>Test and validate the skills you claim on your CV.</p>
            </span>
            <span className="chevron">›</span>
          </button>

          <button className="side-card" onClick={() => navigate("/progress")}>
            <span className="side-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path d="M5 17V11M12 17V7M19 17v-4" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </span>
            <span>
              <h3>Progress</h3>
              <p>Track your performance and see how you’re improving.</p>
            </span>
            <span className="chevron">›</span>
          </button>
        </div>
      </section>
    </div>
  );
}
