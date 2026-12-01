import { useRef, useState } from "react";
import AppNav from "../components/AppNav.jsx";

const API_URL = "http://127.0.0.1:8000/api";

export default function Interviews() {
  const fileInputRef = useRef(null);
  const [sessionId, setSessionId] = useState(null);
  const [cvFile, setCvFile] = useState(null);
  const [messages, setMessages] = useState([]);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const getErrorMessage = async (response) => {
    try {
      const data = await response.json();
      return typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail || data);
    } catch {
      return `Request failed with status ${response.status}`;
    }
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
      const response = await fetch(`${API_URL}/interview/start`, { method: "POST", body });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = await response.json();
      setSessionId(data.session_id);
      setMessages([{ role: "assistant", content: data.response }]);
    } catch (err) {
      setError(err.message || "Unable to connect to FastAPI and Ollama.");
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
            <p>Upload your CV, then have a real conversation with your AI interviewer.</p>
          </div>
          {sessionId && <button className="secondary-button" type="button" onClick={resetInterview} disabled={loading}>New interview</button>}
        </div>

        <div className="interview-layout">
          <section className="cv-panel" aria-labelledby="cv-title">
            <div className="panel-icon" aria-hidden="true">↑</div>
            <span className="eyebrow">Step 1</span>
            <h2 id="cv-title">Upload your CV</h2>
            <p>Give InterviewIQ context so questions and feedback can match your experience.</p>
            <input ref={fileInputRef} className="visually-hidden" type="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown" onChange={(event) => setCvFile(event.target.files?.[0] || null)} />
            <button className="upload-button" type="button" onClick={() => fileInputRef.current?.click()} disabled={loading}>{cvFile ? "Choose another file" : "Upload CV"}</button>
            {cvFile ? <div className="selected-file"><strong>{cvFile.name}</strong><span>{Math.ceil(cvFile.size / 1024)} KB</span></div> : <p className="file-hint">PDF, TXT, or Markdown · max 5 MB</p>}
            <form onSubmit={startInterview}>
              <button className="cta start-chat-button" type="submit" disabled={loading}>{loading ? "Connecting..." : sessionId ? "Restart interview" : "Start interview"}<span aria-hidden="true">→</span></button>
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
