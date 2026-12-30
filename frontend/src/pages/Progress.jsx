import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppNav from "../components/AppNav.jsx";
import InterviewReportView from "../components/InterviewReportView.jsx";
import { API_BASE_URL, getProfileId } from "../api.js";

function scoreTone(score) {
  if (score >= 75) return "high";
  if (score >= 50) return "mid";
  return "low";
}

function formatDate(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

async function getErrorMessage(response) {
  try {
    const data = await response.json();
    return typeof data.detail === "string" ? data.detail : `Request failed (${response.status}).`;
  } catch {
    return `Request failed (${response.status}).`;
  }
}

export default function Progress() {
  const navigate = useNavigate();
  const [profileId] = useState(getProfileId);
  const [reports, setReports] = useState([]);
  const [selectedReport, setSelectedReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/interview/reports`, {
      headers: { "X-Profile-ID": profileId },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(await getErrorMessage(response));
        return response.json();
      })
      .then((data) => {
        if (!cancelled) setReports(Array.isArray(data.reports) ? data.reports : []);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof TypeError
              ? "Could not reach the InterviewIQ API. Start the local API and retry."
              : err.message || "Could not load your reports."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profileId]);

  const openReport = async (reportId) => {
    setLoadingDetail(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE_URL}/interview/reports/${reportId}`, {
        headers: { "X-Profile-ID": profileId },
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = await response.json();
      setSelectedReport(data);
    } catch (err) {
      setError(err.message || "Could not open this report.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const deleteReport = async (reportId) => {
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE_URL}/interview/reports/${reportId}`, {
        method: "DELETE",
        headers: { "X-Profile-ID": profileId },
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      setReports((previous) => previous.filter((item) => item.report_id !== reportId));
      setSelectedReport(null);
    } catch (err) {
      setError(err.message || "Could not delete this report.");
    } finally {
      setDeleting(false);
    }
  };

  const averageScore = reports.length
    ? Math.round(reports.reduce((sum, item) => sum + item.overall_score, 0) / reports.length)
    : 0;
  const bestScore = reports.length
    ? Math.max(...reports.map((item) => item.overall_score))
    : 0;
  const totalQuestions = reports.reduce((sum, item) => sum + item.questions_answered, 0);

  return (
    <div className="app-shell">
      <AppNav />
      <main className="progress-page container">
        <div className="interview-intro no-print">
          <div>
            <span className="eyebrow">Performance history</span>
            <h1>{selectedReport ? "Saved Interview Report" : "Progress & Reports"}</h1>
            <p>
              {selectedReport
                ? "Inspect your full feedback, score breakdown, and improvement steps."
                : "Track your interview scores, compare past sessions, and reopen full feedback reports."}
            </p>
          </div>
          <button className="cta report-trigger-button" type="button" onClick={() => navigate("/interviews")}>
            Start new interview →
          </button>
        </div>

        {error && <p className="error-message" role="alert">{error}</p>}

        {selectedReport ? (
          <InterviewReportView
            report={selectedReport}
            onBack={() => setSelectedReport(null)}
            backLabel="Back to history"
            onDelete={deleteReport}
            deleting={deleting}
          />
        ) : (
          <>
            <div className="kpi-grid">
              <article className="kpi-card">
                <span>Interviews Completed</span>
                <strong>{reports.length}</strong>
              </article>
              <article className="kpi-card">
                <span>Average Score</span>
                <strong>{reports.length ? `${averageScore}/100` : "—"}</strong>
              </article>
              <article className="kpi-card">
                <span>Best Score</span>
                <strong>{reports.length ? `${bestScore}/100` : "—"}</strong>
              </article>
              <article className="kpi-card">
                <span>Questions Answered</span>
                <strong>{totalQuestions}</strong>
              </article>
            </div>

            <section className="page-panel progress-list-panel">
              <h2>Saved Feedback Reports</h2>
              {loading ? (
                <div className="empty">Loading your saved interview reports...</div>
              ) : !reports.length ? (
                <div className="empty empty-with-action">
                  <p>Complete an interview and click <strong>Finish &amp; View Report</strong> to unlock your first detailed feedback report.</p>
                  <button className="secondary-button" type="button" onClick={() => navigate("/interviews")}>
                    Go to Interviews
                  </button>
                </div>
              ) : (
                <div className="history-list">
                  {reports.map((item) => {
                    const tone = scoreTone(item.overall_score);
                    return (
                      <button
                        key={item.report_id}
                        type="button"
                        className="history-card"
                        onClick={() => openReport(item.report_id)}
                        disabled={loadingDetail}
                      >
                        <div className="history-main">
                          <div className="history-title-row">
                            <strong>{item.job_title}</strong>
                            <span className={`readiness-pill ${tone}`}>{item.readiness_level}</span>
                          </div>
                          <p className="history-summary">{item.summary}</p>
                          <div className="history-meta">
                            <span>{formatDate(item.created_at)}</span>
                            <span>· {item.questions_answered} answered</span>
                            {item.cv_file_name && <span>· {item.cv_file_name}</span>}
                          </div>
                        </div>
                        <div className={`history-score ${tone}`}>
                          <strong>{item.overall_score}</strong>
                          <span>/100</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
