import AppNav from "../components/AppNav.jsx";

export default function Interviews() {
  return (
    <div className="app-shell">
      <AppNav />
      <section className="page-panel">
        <h1>Interviews</h1>
        <p>Your upcoming and completed practice interviews will appear here.</p>
        <div className="empty">No interviews yet. Start one from the dashboard to begin practicing.</div>
      </section>
    </div>
  );
}
