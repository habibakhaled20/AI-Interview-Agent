import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppNav from "../components/AppNav.jsx";
import InterviewReportView from "../components/InterviewReportView.jsx";
import { API_BASE_URL, getProfileId } from "../api.js";

const API_URL = API_BASE_URL;
const MAX_CV_SIZE = 5 * 1024 * 1024;

async function getErrorMessage(response) {
  try {
    const data = await response.json();
    return typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail || data);
  } catch {
    return `Request failed with status ${response.status}`;
  }
}

export default function Interviews() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const [profileId] = useState(getProfileId);
  const [jobs, setJobs] = useState([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [jobsLoadError, setJobsLoadError] = useState("");
  const [selectedJobId, setSelectedJobId] = useState("");
  const [activeJobTitle, setActiveJobTitle] = useState("");
  const [savedCv, setSavedCv] = useState(null);
  const [loadingSavedCv, setLoadingSavedCv] = useState(true);
  const [cvLoadError, setCvLoadError] = useState("");
  const [sessionId, setSessionId] = useState(null);
  const [activeCvName, setActiveCvName] = useState("");
  const [ragMode, setRagMode] = useState("");
  const [cvFile, setCvFile] = useState(null);
  const [messages, setMessages] = useState([]);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [report, setReport] = useState(null);
  const [showReport, setShowReport] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/interview/jobs`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await getErrorMessage(response));
        return response.json();
      })
      .then((data) => {
        if (!cancelled) setJobs(Array.isArray(data.jobs) ? data.jobs : []);
      })
      .catch((requestError) => {
        if (!cancelled) {
          setJobsLoadError(
            requestError instanceof TypeError
              ? "Could not load job roles. Start the local API and retry."
              : requestError.message || "Could not load job roles."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingJobs(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/profile/cv`, { headers: { "X-Profile-ID": profileId } })
      .then(async (response) => {
        if (!response.ok) throw new Error(await getErrorMessage(response));
        return response.json();
      })
      .then((data) => { if (!cancelled) setSavedCv(data.cv); })
      .catch((requestError) => {
        if (!cancelled) setCvLoadError(requestError instanceof TypeError ? "Could not load your saved CV. Start the local API task and retry." : requestError.message || "Could not load your saved CV.");
      })
      .finally(() => { if (!cancelled) setLoadingSavedCv(false); });
    return () => { cancelled = true; };
  }, [profileId]);

  const selectedJob = jobs.find((job) => job.id === selectedJobId) || null;

  const selectCv = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/\.(pdf|docx|txt|md)$/i.test(file.name)) {
      setError("Choose a PDF, DOCX, TXT, or Markdown CV.");
      return;
    }
    if (file.size > MAX_CV_SIZE) {
      setError("CV file must be 5 MB or smaller.");
      return;
    }
    setCvFile(file);
    setError("");
  };

  const startInterview = async (event) => {
    event.preventDefault();
    if (loading) return;
    if (!selectedJobId) {
      setError("Choose the job role you are applying for before starting.");
      return;
    }
    setLoading(true);
    setError("");
    setCvLoadError("");
    setSessionId(null);
    setActiveCvName("");
    setActiveJobTitle("");
    setRagMode("");
    setReport(null);
    setShowReport(false);
    setMessages([]);

    try {
      const body = new FormData();
      body.append("job_role", selectedJobId);
      if (cvFile) body.append("cv", cvFile);
      const response = await fetch(`${API_URL}/interview/start`, {
        method: "POST",
        headers: { "X-Profile-ID": profileId },
        body,
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = await response.json();
      setSessionId(data.session_id);
      setActiveCvName(data.cv_file_name || cvFile?.name || savedCv?.file_name || "");
      setActiveJobTitle(data.job_title || selectedJob?.title || "");
      setRagMode(data.rag_mode || "");
      setMessages([{ role: "assistant", content: data.response }]);
    } catch (err) {
      setError(err instanceof TypeError ? "Could not reach the InterviewIQ API. Start the local API task and try again." : err.message || "Unable to connect to FastAPI and Ollama.");
    } finally {
      setLoading(false);
    }
  };

  const submitAnswer = async (event) => {
    event.preventDefault();
    const candidateAnswer = answer.trim();
    if (!candidateAnswer || !sessionId || loading) return;

    setLoading(true);
    setError("");
    setMessages((previous) => [...previous, { role: "user", content: candidateAnswer }]);
    setAnswer("");

    try {
      const response = await fetch(`${API_URL}/interview/${sessionId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: candidateAnswer }),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = await response.json();
      if (data.rag_mode) setRagMode(data.rag_mode);
      setMessages((previous) => [...previous, { role: "assistant", content: data.response }]);
    } catch (err) {
      setError(err.message || "Could not send your message.");
      setMessages((previous) => previous.slice(0, -1));
      setAnswer(candidateAnswer);
    } finally {
      setLoading(false);
    }
  };

  const generateReport = async () => {
    if (!sessionId || loading || generatingReport) return;
    setGeneratingReport(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/interview/${sessionId}/report`, {
        method: "POST",
        headers: { "X-Profile-ID": profileId },
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = await response.json();
      setReport(data);
      setShowReport(true);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Could not reach the InterviewIQ API to generate your report."
          : err.message || "Could not generate your interview report."
      );
    } finally {
      setGeneratingReport(false);
    }
  };

  const resetInterview = () => {
    if (loading || generatingReport) return;
    setSessionId(null);
    setActiveCvName("");
    setActiveJobTitle("");
    setRagMode("");
    setReport(null);
    setShowReport(false);
    setMessages([]);
    setAnswer("");
    setError("");
  };

  const answeredCount = messages.filter((message) => message.role === "user").length;
  const statusParts = [activeJobTitle, activeCvName].filter(Boolean);
  const liveLabel = statusParts.length ? `Live · ${statusParts.join(" · ")}` : "Live";

  return (
    <div className="app-shell">
      <AppNav />
      <main className="interview-page container">
        <div className="interview-intro no-print">
          <div>
            <span className="eyebrow">Personalized practice</span>
            <h1>{showReport ? "Interview Results & Feedback" : "AI Interview Coach"}</h1>
            <p>
              {showReport
                ? "Review your full score breakdown, strengths, gaps, and question-by-question feedback."
                : "Choose your target job role, attach your CV, and practice with role-specific questions powered by RAG."}
            </p>
          </div>
          {sessionId && (
            <div className="interview-intro-actions">
              {!showReport && answeredCount > 0 && (
                <button
                  className="cta report-trigger-button"
                  type="button"
                  onClick={generateReport}
                  disabled={loading || generatingReport}
                >
                  {generatingReport ? "Generating report..." : "Finish & View Report"}
                </button>
              )}
              {showReport && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => navigate("/progress")}
                >
                  All Reports
                </button>
              )}
              <button
                className="secondary-button"
                type="button"
                onClick={resetInterview}
                disabled={loading || generatingReport}
              >
                New interview
              </button>
            </div>
          )}
        </div>

        {showReport && report ? (
          <InterviewReportView
            report={report}
            onBack={() => setShowReport(false)}
            backLabel="Back to chat"
            onNewInterview={resetInterview}
          />
        ) : (
        <div className="interview-layout">
          <section className="cv-panel" aria-labelledby="cv-title">
            <div className="panel-icon" aria-hidden="true">↑</div>
            <span className="eyebrow">Step 1</span>
            <h2 id="cv-title">Choose your role &amp; CV</h2>
            <p>Pick the job you are applying for so InterviewIQ retrieves tailored questions from that role&apos;s question bank.</p>

            <div className="job-select-group">
              <label htmlFor="job-role-select">Target job role</label>
              <select
                id="job-role-select"
                className="job-select"
                value={selectedJobId}
                onChange={(event) => {
                  setSelectedJobId(event.target.value);
                  setError("");
                }}
                disabled={loading || loadingJobs || !jobs.length}
              >
                <option value="">{loadingJobs ? "Loading job roles..." : "Select a job role..."}</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title}
                  </option>
                ))}
              </select>
              {selectedJob && (
                <p className="job-select-hint">
                  {selectedJob.description} <strong>{selectedJob.question_count} RAG questions ready.</strong>
                </p>
              )}
              {jobsLoadError && <p className="profile-feedback error" role="alert">{jobsLoadError}</p>}
            </div>

            <input ref={fileInputRef} className="visually-hidden" type="file" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown" onChange={selectCv} />
            <button className="upload-button" type="button" onClick={() => fileInputRef.current?.click()} disabled={loading || loadingSavedCv}>{cvFile ? "Choose another file" : savedCv ? "Use a different CV" : "Upload CV"}</button>
            {cvFile ? (
              <div className="selected-file"><strong>{cvFile.name}</strong><span>{Math.ceil(cvFile.size / 1024)} KB · This interview</span></div>
            ) : savedCv ? (
              <div className="selected-file"><strong>{savedCv.file_name}</strong><span>{savedCv.file_type} · saved profile CV</span></div>
            ) : (
              <p className="file-hint">{loadingSavedCv ? "Checking your Profile for a saved CV..." : "No saved CV yet. Upload one here or save one in Profile. PDF, DOCX, TXT, or Markdown · max 5 MB"}</p>
            )}
            {cvFile && savedCv && <button className="use-saved-cv" type="button" onClick={() => { setCvFile(null); setError(""); }} disabled={loading}>Use saved profile CV instead</button>}
            {cvLoadError && <p className="profile-feedback error" role="alert">{cvLoadError}</p>}
            <form onSubmit={startInterview}>
              <button className="cta start-chat-button" type="submit" disabled={loading || loadingJobs || loadingSavedCv || !selectedJobId || (!cvFile && !savedCv)}>{loading ? "Connecting..." : sessionId ? "Restart interview" : "Start interview"}<span aria-hidden="true">→</span></button>
            </form>
          </section>

          <section className="chat-panel" aria-labelledby="chat-title">
            <div className="chat-panel-header">
              <div>
                <span className="eyebrow">Step 2</span>
                <h2 id="chat-title">Interview chat</h2>
              </div>
              <div className="chat-status-wrap">
                {sessionId && ragMode && ragMode !== "none" && (
                  <span className="rag-badge">
                    RAG: {ragMode === "embedding" ? "Vector search" : "Keyword match"}
                  </span>
                )}
                <span className={`connection-status ${sessionId ? "live" : ""}`}><span aria-hidden="true" /> {sessionId ? liveLabel : "Waiting to start"}</span>
              </div>
            </div>
            <div className="chat-messages">
              {!messages.length && <div className="chat-placeholder"><div className="placeholder-bubble">✦</div><h3>Your AI interviewer is ready</h3><p>Choose your target job role, upload your CV, and click Start interview to begin.</p></div>}
              {messages.map((message, index) => <div key={index} className={`chat-message ${message.role === "user" ? "candidate-message" : "ai-message"}`}><strong>{message.role === "user" ? "You" : "InterviewIQ"}</strong><p>{message.content}</p></div>)}
              {loading && sessionId && <div className="chat-message ai-message"><strong>InterviewIQ</strong><p>Thinking...</p></div>}
            </div>
            <form onSubmit={submitAnswer} className="answer-form">
              <textarea
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                onKeyDown={(event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                    submitAnswer(event);
                  }
                }}
                placeholder={sessionId ? "Type your answer... (Ctrl+Enter to send)" : "Start the interview to unlock the chat..."}
                rows={3}
                disabled={!sessionId || loading || generatingReport}
              />
              <button type="submit" disabled={!sessionId || loading || generatingReport || !answer.trim()}>
                {loading ? "Sending..." : "Send message"}
                <span aria-hidden="true">→</span>
              </button>
            </form>
            {sessionId && answeredCount > 0 && (
              <div className="chat-report-bar">
                <span>
                  {answeredCount} question{answeredCount === 1 ? "" : "s"} answered. Ready for feedback?
                </span>
                <button
                  type="button"
                  className="chat-report-link"
                  onClick={generateReport}
                  disabled={loading || generatingReport}
                >
                  {generatingReport ? "Generating full report..." : report ? "View feedback report →" : "Finish & get report →"}
                </button>
              </div>
            )}
          </section>
        </div>
        )}
        {error && <p className="error-message" role="alert">{error}</p>}
      </main>
    </div>
  );
}
