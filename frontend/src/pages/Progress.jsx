import AppNav from "../components/AppNav.jsx";

export default function Progress() {
  return (
    <div className="app-shell">
      <AppNav />
      <section className="page-panel">
        <h1>Progress</h1>
        <p>Track your performance and see how you’re improving.</p>
        <div className="empty">Complete an interview to unlock your first progress report.</div>
      </section>
    </div>
  );
}
