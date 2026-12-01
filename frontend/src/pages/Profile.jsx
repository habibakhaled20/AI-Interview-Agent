import { useEffect, useRef, useState } from "react";
import AppNav from "../components/AppNav.jsx";
import { API_BASE_URL, getProfileId, getUserName } from "../api.js";

const API_URL = `${API_BASE_URL}/profile/cv`;
const MAX_CV_SIZE = 5 * 1024 * 1024;

async function getErrorMessage(response) {
  try {
    const data = await response.json();
    return typeof data.detail === "string" ? data.detail : `Request failed (${response.status}).`;
  } catch {
    return `Request failed (${response.status}).`;
  }
}

function formatSize(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.ceil(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Profile() {
  const inputRef = useRef(null);
  const userName = getUserName();
  const [profileId] = useState(getProfileId);
  const [savedCv, setSavedCv] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(API_URL, { headers: { "X-Profile-ID": profileId } })
      .then(async (response) => {
        if (!response.ok) throw new Error(await getErrorMessage(response));
        return response.json();
      })
      .then((data) => { if (!cancelled) setSavedCv(data.cv); })
      .catch((requestError) => { if (!cancelled) setError(requestError instanceof TypeError ? "Could not reach the InterviewIQ API. Start the local API task and try again." : requestError.message || "Could not load your saved CV."); })
      .finally(() => { if (!cancelled) setLoadingProfile(false); });
    return () => { cancelled = true; };
  }, [profileId]);

  const chooseFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!["pdf", "docx"].includes(extension)) {
      setError("Choose a PDF or DOCX file.");
      setNotice("");
      return;
    }
    if (file.size > MAX_CV_SIZE) {
      setError("CV file must be 5 MB or smaller.");
      setNotice("");
      return;
    }
    if (file.size === 0) {
      setError("The selected file is empty.");
      setNotice("");
      return;
    }
    setSelectedFile(file);
    setError("");
    setNotice("");
  };

  const saveCv = async () => {
    if (!selectedFile || saving || removing) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      body.append("file", selectedFile);
      const response = await fetch(API_URL, {
        method: "PUT",
        headers: { "X-Profile-ID": profileId },
        body,
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const data = await response.json();
      setSavedCv(data.cv);
      setSelectedFile(null);
      setNotice("Your CV has been saved.");
    } catch (requestError) {
      setError(requestError instanceof TypeError ? "Could not reach the InterviewIQ API. Start the local API task and try again. Your previous CV is unchanged." : requestError.message || "Could not save your CV. Your previous CV is unchanged.");
    } finally {
      setSaving(false);
    }
  };

  const removeCv = async () => {
    if (removing || saving) return;
    setRemoving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(API_URL, {
        method: "DELETE",
        headers: { "X-Profile-ID": profileId },
      });
      if (!response.ok) throw new Error(await getErrorMessage(response));
      setSavedCv(null);
      setSelectedFile(null);
      setNotice("Your saved CV has been removed.");
    } catch (requestError) {
      setError(requestError instanceof TypeError ? "Could not reach the InterviewIQ API. Start the local API task and try again." : requestError.message || "Could not remove your saved CV.");
    } finally {
      setRemoving(false);
    }
  };

  const displayedFile = selectedFile || savedCv;

  return (
    <div className="app-shell">
      <AppNav />
      <main className="profile-page">
        <section className="page-panel profile-panel">
          <div className="profile-heading">
            <span className="eyebrow">Your account</span>
            <h1>Profile</h1>
            <p>Manage your CV, target role, and interview preferences.</p>
          </div>

          <div className="profile-welcome">{userName} · Upload a CV to personalize your interviews.</div>

          <section className="profile-cv" aria-labelledby="profile-cv-title">
            <div className="profile-cv-heading">
              <div className="profile-cv-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                  <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div>
                <h2 id="profile-cv-title">Your CV</h2>
                <p>Upload a PDF or DOCX file up to 5 MB.</p>
              </div>
            </div>

            <input ref={inputRef} className="visually-hidden" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={chooseFile} />

            {displayedFile ? (
              <div className="profile-file-row">
                <span className="profile-file-icon" aria-hidden="true">{(displayedFile.file_type || displayedFile.name.split(".").pop()).toUpperCase() === "PDF" ? "PDF" : "DOC"}</span>
                <span className="profile-file-details">
                  <strong title={displayedFile.file_name || displayedFile.name}>{displayedFile.file_name || displayedFile.name}</strong>
                  <span>{(displayedFile.file_type || displayedFile.name.split(".").pop()).toUpperCase()} · {formatSize(displayedFile.file_size ?? displayedFile.size)}</span>
                </span>
                <span className={`profile-file-status ${selectedFile ? "pending" : "saved"}`}>{selectedFile ? "Ready to save" : "Saved"}</span>
              </div>
            ) : (
              <button className="profile-dropzone" type="button" onClick={() => inputRef.current?.click()} disabled={loadingProfile || saving || removing}>
                <span className="profile-dropzone-mark" aria-hidden="true">+</span>
                <strong>{loadingProfile ? "Loading saved CV..." : "Choose a CV from your device"}</strong>
                <span>PDF or DOCX · up to 5 MB</span>
              </button>
            )}

            <div className="profile-cv-actions">
              <button className="secondary-button" type="button" onClick={() => inputRef.current?.click()} disabled={loadingProfile || saving || removing}>
                {displayedFile ? "Replace CV" : "Browse files"}
              </button>
              {selectedFile && savedCv && <button className="profile-remove-button" type="button" onClick={() => { setSelectedFile(null); setError(""); setNotice(""); }}>Discard selection</button>}
              {selectedFile && <button className="cta profile-save-button" type="button" onClick={saveCv} disabled={saving || removing}>{saving ? <><span className="loading-spinner" aria-hidden="true" /> Saving CV...</> : "Save CV"}</button>}
              {!selectedFile && savedCv && <button className="profile-remove-button" type="button" onClick={removeCv} disabled={removing || saving}>{removing ? "Removing..." : "Remove CV"}</button>}
            </div>
            {error && <p className="profile-feedback error" role="alert">{error}</p>}
            {notice && <p className="profile-feedback success" role="status">{notice}</p>}
          </section>
        </section>
      </main>
    </div>
  );
}
