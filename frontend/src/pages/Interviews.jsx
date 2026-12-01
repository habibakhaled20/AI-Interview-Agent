import { useEffect, useRef, useState } from "react";
import AppNav from "../components/AppNav.jsx";
import { API_BASE_URL, getProfileId } from "../api.js";

const API_URL = API_BASE_URL;
const MAX_CV_SIZE = 5 * 1024 * 1024;

export default function Interviews() {
  const fileInputRef = useRef(null);
  const [profileId] = useState(getProfileId);
  const [savedCv, setSavedCv] = useState(null);
  const [loadingSavedCv, setLoadingSavedCv] = useState(true);
  const [cvLoadError, setCvLoadError] = useState("");
  const [sessionId, setSessionId] = useState(null);
  const [cvFile, setCvFile] = useState(null);
  const [messages, setMessages] = useState([]);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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

  const getErrorMessage = async (response) => {
    try {
      const data = await response.json();
      return typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail || data);
    } catch {
      return `Request failed with status ${response.status}`;
    }
  };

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
    setLoading(true);
    setError("");
    setMessages([]);

    try {
      const body = new FormData();
      if (cvFile) body.append("cv", cvFile);
      const response = await fetch(`${API_URL}/interview/start`, {
        method: "POST",
        headers: { "X-Profile-ID": profileId },
        body,
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = await response.json();
      setSessionId(data.session_id);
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
      setMessages((previous) => [...previous, { role: "assistant", content: data.response }]);
    } catch (err) {
      setError(err.message || "Could not send your message.");
      setMessages((previous) => previous.slice(0, -1));
      setAnswer(candidateAnswer);
    } finally {
      setLoading(false);
    }
  };

  const resetInterview = () => {
    if (loading) return;
    setSessionId(null);
    setMessages([]);
    setAnswer("");
    setError("");
  };

  return (
    <div className="app-shell">
      <AppNav />
      <main className="interview-page container">
        <div className="interview-intro">
          <div>
            <span className="eyebrow">Personalized practice</span>
            <h1>AI Interview Coach</h1>
            <p>Use your saved profile CV or upload a different one for a personalized interview.</p>
          </div>
          {sessionId && <button className="secondary-button" type="button" onClick={resetInterview} disabled={loading}>New interview</button>}
        </div>

        <div className="interview-layout">
          <section className="cv-panel" aria-labelledby="cv-title">
            <div className="panel-icon" aria-hidden="true">↑</div>
            <span className="eyebrow">Step 1</span>
            <h2 id="cv-title">Upload your CV</h2>
            <p>Give InterviewIQ context so questions and feedback can match your experience.</p>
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
              <button className="cta start-chat-button" type="submit" disabled={loading || loadingSavedCv || (!cvFile && !savedCv)}>{loading ? "Connecting..." : sessionId ? "Restart interview" : "Start interview"}<span aria-hidden="true">→</span></button>
            </form>
          </section>

          <section className="chat-panel" aria-labelledby="chat-title">
            <div className="chat-panel-header">
              <div><span className="eyebrow">Step 2</span><h2 id="chat-title">Interview chat</h2></div>
              <span className={`connection-status ${sessionId ? "live" : ""}`}><span aria-hidden="true" /> {sessionId ? "Live" : "Waiting to start"}</span>
            </div>
            <div className="chat-messages">
              {!messages.length && <div className="chat-placeholder"><div className="placeholder-bubble">✦</div><h3>Your AI interviewer is ready</h3><p>Upload your CV and click Start interview to begin the conversation.</p></div>}
              {messages.map((message, index) => <div key={index} className={`chat-message ${message.role === "user" ? "candidate-message" : "ai-message"}`}><strong>{message.role === "user" ? "You" : "InterviewIQ"}</strong><p>{message.content}</p></div>)}
              {loading && sessionId && <div className="chat-message ai-message"><strong>InterviewIQ</strong><p>Thinking...</p></div>}
            </div>
            <form onSubmit={submitAnswer} className="answer-form">
              <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder={sessionId ? "Ask a question or type your answer..." : "Start the interview to unlock the chat..."} rows={3} disabled={!sessionId || loading} />
              <button type="submit" disabled={!sessionId || loading || !answer.trim()}>{loading ? "Sending..." : "Send message"}<span aria-hidden="true">→</span></button>
            </form>
          </section>
        </div>
        {error && <p className="error-message" role="alert">{error}</p>}
      </main>
    </div>
  );
}
