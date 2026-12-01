
import { useNavigate } from "react-router-dom";
import AppNav from "../components/AppNav.jsx";
import ClipboardArt from "../components/ClipboardArt.jsx";
import { getUserName } from "../api.js";

export default function Dashboard() {
  const navigate = useNavigate();
  const userName = getUserName();

  return (
    <div className="app-shell">
      <AppNav />

      <section className="welcome container">
        <div>
          <h1>
            Welcome back, {userName} <span aria-hidden="true">👋</span>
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
              <path
                d="M12 3l2.1 5.4L20 10l-4.4 3.2L16.8 19 12 16.2 7.2 19l1.2-5.8L4 10l5.9-1.6L12 3z"
                fill="#2563eb"
              />
            </svg>
            Get Interview Ready
          </div>

          <h2>Start a new interview</h2>
          <p>
            A personalized, adaptive interview based on your CV and target job.
          </p>

          <button
            className="cta"
            onClick={() => navigate("/interviews")}
          >
            Start Interview
            <span aria-hidden="true">→</span>
          </button>

          <ClipboardArt />
        </article>

        <div className="side-cards">
          {/* Progress card */}
          <button
            className="side-card progress-card"
            onClick={() => navigate("/progress")}
          >
            <span className="side-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 17V11M12 17V7M19 17v-4"
                  stroke="#2563eb"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </span>

            <span>
              <h3>Progress</h3>
              <p>
                Track your performance and see how you’re improving.
              </p>
            </span>

            <span className="chevron">›</span>
          </button>
        </div>
      </section>
    </div>
  );
}
