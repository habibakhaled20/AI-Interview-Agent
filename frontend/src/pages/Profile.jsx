import AppNav from "../components/AppNav.jsx";

export default function Profile() {
  return (
    <div className="app-shell">
      <AppNav />
      <section className="page-panel">
        <h1>Profile</h1>
        <p>Manage your CV, target role, and interview preferences.</p>
        <div className="empty">Amal · upload a CV and job description to personalize interviews.</div>
      </section>
    </div>
  );
}
