function scoreTone(score) {
  if (score >= 75) return "high";
  if (score >= 50) return "mid";
  return "low";
}

function formatDate(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildMarkdownReport(report) {
  const lines = [
    `# InterviewIQ Feedback Report`,
    ``,
    `- **Role:** ${report.job_title}`,
    report.cv_file_name ? `- **CV:** ${report.cv_file_name}` : null,
    `- **Date:** ${formatDate(report.created_at)}`,
    `- **Questions Answered:** ${report.questions_answered}`,
    `- **Overall Score:** ${report.overall_score}/100 (${report.readiness_level})`,
    `- **Evaluation Mode:** ${report.generation_mode === "ai" ? "AI Evaluation" : "Automated Transcript Analysis"}`,
    ``,
    `## Executive Summary`,
    report.summary,
    ``,
    `## Competency Breakdown`,
    ...report.dimension_scores.map(
      (dim) => `- **${dim.name}:** ${dim.score}/100 — ${dim.comment}`
    ),
    ``,
    `## Strengths`,
    ...report.strengths.map((item) => `- ${item}`),
    ``,
    `## Weaknesses / Gaps`,
    ...report.weaknesses.map((item) => `- ${item}`),
    ``,
    `## Actionable Improvement Plan`,
    ...report.improvements.map((item, idx) => `${idx + 1}. ${item}`),
    ``,
    `## Question-by-Question Feedback`,
  ].filter((line) => line !== null);

  for (const item of report.question_breakdown) {
    lines.push(
      ``,
      `### Question ${item.question_number} (${item.score}/100)`,
      `**Interviewer:** ${item.question}`,
      ``,
      `**Your Answer:** ${item.answer}`,
      ``,
      `**Feedback:** ${item.feedback}`,
      ``,
      `**How to Improve:** ${item.improvement}`
    );
  }

  return lines.join("\n");
}

function downloadMarkdown(report) {
  const content = buildMarkdownReport(report);
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const slug = (report.job_id || "interview").replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
  link.href = url;
  link.download = `interviewiq-report-${slug}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function InterviewReportView({
  report,
  onBack,
  backLabel = "Back",
  onNewInterview,
  onDelete,
  deleting = false,
}) {
  if (!report) return null;

  const tone = scoreTone(report.overall_score);
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(100, report.overall_score)) / 100;
  const dashOffset = circumference * (1 - progress);

  return (
    <section className="report-shell" aria-labelledby="report-title">
      <div className="report-hero-card">
        <div className="report-hero-left">
          <div className="report-badges">
            <span className={`readiness-pill ${tone}`}>{report.readiness_level}</span>
            <span className="report-mode-pill">
              {report.generation_mode === "ai" ? "AI evaluation" : "Quick transcript analysis"}
            </span>
          </div>
          <h2 id="report-title">{report.job_title} — Interview Report</h2>
          <p className="report-meta">
            <span>{report.questions_answered} answered</span>
            {report.cv_file_name && <span>· {report.cv_file_name}</span>}
            {report.created_at && <span>· {formatDate(report.created_at)}</span>}
          </p>
          <p className="report-summary">{report.summary}</p>

          <div className="report-actions no-print">
            <button
              className="cta report-primary-btn"
              type="button"
              onClick={() => downloadMarkdown(report)}
            >
              Download report (.md)
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => window.print()}
            >
              Print / Save PDF
            </button>
            {onBack && (
              <button className="secondary-button" type="button" onClick={onBack}>
                {backLabel}
              </button>
            )}
            {onNewInterview && (
              <button className="secondary-button" type="button" onClick={onNewInterview}>
                New interview
              </button>
            )}
            {onDelete && (
              <button
                className="profile-remove-button"
                type="button"
                onClick={() => onDelete(report.report_id)}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            )}
          </div>
        </div>

        <div className={`score-ring-wrap ${tone}`} aria-label={`Overall score ${report.overall_score} out of 100`}>
          <svg viewBox="0 0 120 120" className="score-ring">
            <circle cx="60" cy="60" r={radius} className="score-ring-track" />
            <circle
              cx="60"
              cy="60"
              r={radius}
              className="score-ring-fill"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="score-ring-label">
            <strong>{report.overall_score}</strong>
            <span>/ 100</span>
          </div>
        </div>
      </div>

      <section className="report-section">
        <h3>Competency Breakdown</h3>
        <div className="dimension-grid">
          {report.dimension_scores.map((dim) => {
            const dimTone = scoreTone(dim.score);
            return (
              <article key={dim.name} className="dimension-card">
                <div className="dimension-header">
                  <strong>{dim.name}</strong>
                  <span className={`dimension-score ${dimTone}`}>{dim.score}/100</span>
                </div>
                <div className="dimension-bar">
                  <div
                    className={`dimension-bar-fill ${dimTone}`}
                    style={{ width: `${Math.max(0, Math.min(100, dim.score))}%` }}
                  />
                </div>
                <p>{dim.comment}</p>
              </article>
            );
          })}
        </div>
      </section>

      <div className="report-two-col">
        <section className="report-section strengths-card">
          <h3>Strengths</h3>
          <ul className="report-list">
            {report.strengths.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="report-section weaknesses-card">
          <h3>Areas to Improve</h3>
          <ul className="report-list">
            {report.weaknesses.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </section>
      </div>

      <section className="report-section">
        <h3>Actionable Improvement Plan</h3>
        <ol className="improvement-list">
          {report.improvements.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ol>
      </section>

      <section className="report-section">
        <h3>Question-by-Question Feedback</h3>
        <div className="breakdown-list">
          {report.question_breakdown.map((item) => {
            const qTone = scoreTone(item.score);
            return (
              <article key={item.question_number} className="breakdown-card">
                <div className="breakdown-header">
                  <span className="breakdown-num">Question {item.question_number}</span>
                  <span className={`breakdown-score ${qTone}`}>{item.score}/100</span>
                </div>
                <p className="breakdown-question">
                  <strong>Interviewer:</strong> {item.question}
                </p>
                <p className="breakdown-answer">
                  <strong>Your answer:</strong> {item.answer}
                </p>
                <div className="breakdown-feedback-grid">
                  <div>
                    <span className="feedback-label">Feedback</span>
                    <p>{item.feedback}</p>
                  </div>
                  <div>
                    <span className="feedback-label">How to improve</span>
                    <p>{item.improvement}</p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}
