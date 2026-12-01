import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Logo from "../components/Logo.jsx";
import { getUserName, saveUserName } from "../api.js";

export default function Landing() {
  const navigate = useNavigate();
  const nameInputRef = useRef(null);
  const [name, setName] = useState(getUserName);
  const [nameError, setNameError] = useState("");

  const startPracticing = (event) => {
    event?.preventDefault();
    if (!saveUserName(name)) {
      setNameError("Enter your name to get started.");
      nameInputRef.current?.focus();
      return;
    }
    navigate("/dashboard");
  };

  return (
    <div className="app-shell landing">
      <div className="container">
        <header className="landing-nav">
          <Logo />
        </header>
        <section className="landing-hero">
          <div className="landing-copy">
            <span className="eyebrow">AI-powered interview practice</span>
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
            <form className="name-entry-form" onSubmit={startPracticing}>
              <label htmlFor="visitor-name">What should we call you?</label>
              <input
                ref={nameInputRef}
                id="visitor-name"
                type="text"
                name="name"
                autoComplete="name"
                maxLength={80}
                placeholder="Enter your name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setNameError("");
                }}
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? "visitor-name-error" : undefined}
                required
              />
              {nameError && <span className="name-entry-error" id="visitor-name-error" role="alert">{nameError}</span>}
              <button className="cta" type="submit">
                Start practicing
                <span aria-hidden="true">→</span>
              </button>
            </form>
          </div>
          <div className="landing-art">
            <div className="landing-art-glow" aria-hidden="true" />
            <img src="/hero-landing.jpg" alt="Candidate practicing an interview with an AI assistant" />
            <div className="art-caption">
              <span className="status-dot" aria-hidden="true" />
              Real-time interview coaching
            </div>
          </div>
        </section>
        <section className="landing-next-step" aria-labelledby="next-step-title">
          <div>
            <span className="eyebrow">Your next opportunity starts here</span>
            <h2 id="next-step-title">Ready to feel more confident?</h2>
            <p>Continue to your dashboard and choose the practice path that fits your goals.</p>
          </div>
          <button className="cta cta-light" onClick={startPracticing}>
            Go to dashboard
            <span aria-hidden="true">→</span>
          </button>
        </section>
      </div>
    </div>
  );
}
