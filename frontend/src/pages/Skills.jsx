import AppNav from "../components/AppNav.jsx";

export default function Skills() {
  return (
    <div className="app-shell">
      <AppNav />
      <section className="page-panel">
        <h1>CV Skill Verification</h1>
        <p>Test and validate the skills you claim on your CV.</p>
        <div className="empty">Skill checks will appear here after you upload a CV.</div>
      </section>
    </div>
  );
}
