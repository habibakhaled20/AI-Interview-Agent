const userName = localStorage.getItem("interviewiq-user-name") || "";
const safeUserName = userName.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]));

const logo = `
  <a class="brand" href="#/">
    <span class="brand-mark" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <path d="M5 10.5C5 7.5 8.1 5 12 5s7 2.5 7 5.5V16c0 3-3.1 5.5-7 5.5H9l-4 3v-14z" fill="white"/>
        <circle cx="18.5" cy="6.2" r="2.1" fill="#BFDBFE"/>
      </svg>
    </span>
    InterviewIQ
  </a>
`;

const clipboard = `
  <svg class="clipboard" viewBox="0 0 280 260" fill="none" aria-hidden="true">
    <ellipse cx="150" cy="140" rx="118" ry="96" fill="#dbe7ff" opacity="0.7"/>
    <rect x="78" y="28" width="148" height="188" rx="28" fill="#c7d7fb"/>
    <rect x="70" y="22" width="148" height="188" rx="28" fill="white"/>
    <rect x="118" y="14" width="52" height="22" rx="8" fill="#9bb6f5"/>
    <rect x="94" y="58" width="22" height="22" rx="7" fill="#7ea3f4"/>
    <rect x="126" y="62" width="68" height="8" rx="4" fill="#d7e3fb"/>
    <rect x="126" y="76" width="52" height="8" rx="4" fill="#e7eefb"/>
    <rect x="94" y="102" width="22" height="22" rx="7" fill="#7ea3f4"/>
    <path d="M99 113l4 4 8-8" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M99 69l4 4 8-8" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
    <rect x="126" y="106" width="68" height="8" rx="4" fill="#d7e3fb"/>
    <rect x="126" y="120" width="44" height="8" rx="4" fill="#e7eefb"/>
    <rect x="94" y="146" width="22" height="22" rx="7" fill="#7ea3f4"/>
    <path d="M99 157l4 4 8-8" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
    <rect x="126" y="150" width="68" height="8" rx="4" fill="#d7e3fb"/>
    <rect x="126" y="164" width="36" height="8" rx="4" fill="#e7eefb"/>
    <circle cx="196" cy="198" r="32" fill="#5b8def"/>
    <circle cx="196" cy="198" r="26" fill="#3b6ff0"/>
    <path d="M188 186l22 12-22 12V186z" fill="white"/>
  </svg>
`;

function nav(active) {
  const item = (href, label, icon) => `
    <a class="nav-pill ${active === href ? "active" : ""}" href="#${href}">
      ${icon}${label}
    </a>`;
  return `
    <header class="topbar container">
      ${logo}
      <nav class="nav-pills">
        ${item("/dashboard", "Dashboard", `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="3" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="13" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="13" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.8"/></svg>`)}
        ${item("/interviews", "Interviews", `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M5 6h14M5 12h10M5 18h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="18" cy="12" r="2" fill="currentColor"/></svg>`)}
        ${item("/profile", "Profile", `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.2" stroke="currentColor" stroke-width="1.8"/><path d="M5 19c1.4-3.2 3.8-4.8 7-4.8s5.6 1.6 7 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`)}
      </nav>
      <div class="topbar-right">
        <button class="icon-btn" aria-label="Notifications">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9z" stroke="currentColor" stroke-width="1.7"/>
            <path d="M10 19a2 2 0 0 0 4 0" stroke="currentColor" stroke-width="1.7"/>
          </svg>
        </button>
        <div class="avatar-wrap">
          <span class="avatar">${safeUserName.charAt(0).toUpperCase()}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M7 10l5 5 5-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </div>
      </div>
    </header>
  `;
}

function panel(title, subtitle, empty) {
  return `
    <div class="app-shell">
      ${nav(location.hash.replace("#", "") || "/")}
      <section class="page-panel">
        <h1>${title}</h1>
        <p>${subtitle}</p>
        <div class="empty">${empty}</div>
      </section>
    </div>
  `;
}

const pages = {
  "/": () => `
    <div class="app-shell">
      <div class="container">
        <header class="landing-nav">${logo}</header>
        <section class="landing-hero">
          <div class="landing-copy">
            <h1>Practice smarter.<br/>Interview <em>better.</em></h1>
            <p>Personalized AI interviews based on your CV and the job description, with real-time questions, follow-ups, and actionable feedback.</p>
            <a class="cta" href="#/dashboard">Start practicing <span aria-hidden="true">→</span></a>
          </div>
          <div class="landing-art">
            <img src="/hero-landing.jpg" alt="Candidate practicing an AI interview on a laptop" />
          </div>
        </section>
      </div>
    </div>
  `,
  "/dashboard": () => `
    <div class="app-shell">
      ${nav("/dashboard")}
      <section class="welcome container">
        <div>
          <h1>Welcome back, ${safeUserName} <span aria-hidden="true">👋</span></h1>
          <p>Practice, improve, and get ready for your next interview.</p>
        </div>
        <div class="welcome-art">
          <img src="/hero-desk.jpg" alt="Laptop and desk setup" />
        </div>
      </section>
      <section class="dash-grid container">
        <article class="hero-card">
          <div class="badge">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 3l2.1 5.4L20 10l-4.4 3.2L16.8 19 12 16.2 7.2 19l1.2-5.8L4 10l5.9-1.6L12 3z" fill="#2563eb"/></svg>
            Get Interview Ready
          </div>
          <h2>Start a new interview</h2>
          <p>A personalized, adaptive interview based on your CV and target job.</p>
          <a class="cta" href="#/interviews">Start Interview <span aria-hidden="true">→</span></a>
          ${clipboard}
        </article>
        <div class="side-cards">
          <a class="side-card" href="#/skills">
            <span class="side-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <rect x="5" y="3" width="14" height="18" rx="3" stroke="#2563eb" stroke-width="1.8"/>
                <path d="M8 9h8M8 13h5" stroke="#2563eb" stroke-width="1.8" stroke-linecap="round"/>
                <circle cx="16.5" cy="16.5" r="3.2" fill="#EEF3FF" stroke="#2563eb" stroke-width="1.6"/>
                <path d="M15.3 16.6l1 1 1.8-2" stroke="#2563eb" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
            </span>
            <span>
              <h3>CV Skill Verification</h3>
              <p>Test and validate the skills you claim on your CV.</p>
            </span>
            <span class="chevron">›</span>
          </a>
          <a class="side-card" href="#/progress">
            <span class="side-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path d="M5 17V11M12 17V7M19 17v-4" stroke="#2563eb" stroke-width="2.2" stroke-linecap="round"/>
              </svg>
            </span>
            <span>
              <h3>Progress</h3>
              <p>Track your performance and see how you are improving.</p>
            </span>
            <span class="chevron">›</span>
          </a>
        </div>
      </section>
    </div>
  `,
  "/interviews": () => panel("Interviews", "Your upcoming and completed practice interviews will appear here.", "No interviews yet. Start one from the dashboard to begin practicing."),
  "/profile": () => panel("Profile", "Manage your CV, target role, and interview preferences.", `${safeUserName} · upload a CV and job description to personalize interviews.`),
  "/skills": () => panel("CV Skill Verification", "Test and validate the skills you claim on your CV.", "Skill checks will appear here after you upload a CV."),
  "/progress": () => panel("Progress", "Track your performance and see how you are improving.", "Complete an interview to unlock your first progress report."),
};

function render() {
  const path = location.hash.replace("#", "") || "/";
  const view = pages[path] || pages["/"];
  document.getElementById("app").innerHTML = view();
}

window.addEventListener("hashchange", render);
window.addEventListener("DOMContentLoaded", render);
