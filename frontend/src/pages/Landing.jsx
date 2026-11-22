import { useNavigate } from "react-router-dom";
import Logo from "../components/Logo.jsx";

export default function Landing() {
  const navigate = useNavigate();

  return (
    <div className="app-shell landing">
      <div className="container">
        <header className="landing-nav">
          <Logo />
        </header>
        <section className="landing-hero">
          <div className="landing-copy">
            <h1>
              Practice smarter.
              <br />
              Interview <em>better.</em>
            </h1>
            <p>
              Personalized AI interviews based on your CV and the job
              description, with real-time questions, follow-ups, and
              actionable feedback.
            </p>
            <button className="cta" onClick={() => navigate("/dashboard")}>
              Start practicing
              <span aria-hidden="true">→</span>
            </button>
          </div>
          <div className="landing-art">
            <img src="/hero-landing.jpg" alt="Candidate practicing an AI interview on a laptop" />
          </div>
        </section>
      </div>
    </div>
  );
}
