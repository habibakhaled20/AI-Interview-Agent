from collections import Counter
import hashlib
import json
import math
import os
from pathlib import Path
import re
import httpx

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
QUESTIONS_PATH = DATA_DIR / "job_questions.json"
CACHE_PATH = Path(os.getenv("RAG_CACHE_PATH", str(DATA_DIR / "rag_embeddings_cache.json")))

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
EMBED_URL = os.getenv("OLLAMA_EMBED_URL", f"{OLLAMA_BASE_URL}/api/embed")
EMBED_MODEL = os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text:latest")
EMBED_TIMEOUT = float(os.getenv("OLLAMA_EMBED_TIMEOUT", "15"))

STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "for",
    "from", "how", "i", "in", "is", "it", "of", "on", "or", "that", "the",
    "their", "them", "they", "this", "to", "use", "using", "what", "when",
    "where", "which", "who", "why", "with", "would", "you", "your",
}

_bank_cache: dict | None = None
_bank_hash: str | None = None
_embeddings_memory: dict[str, list[list[float]]] = {}
_cache_loaded = False


def _load_bank() -> tuple[dict, str]:
    global _bank_cache, _bank_hash
    raw = QUESTIONS_PATH.read_bytes()
    digest = hashlib.sha256(f"{EMBED_MODEL}:".encode("utf-8") + raw).hexdigest()
    if _bank_cache is None or _bank_hash != digest:
        parsed = json.loads(raw.decode("utf-8"))
        jobs_by_id = {job["id"]: job for job in parsed["jobs"]}
        _bank_cache = {"jobs": parsed["jobs"], "by_id": jobs_by_id}
        _bank_hash = digest
        _embeddings_memory.clear()
    return _bank_cache, digest


def list_jobs() -> list[dict]:
    bank, _ = _load_bank()
    return [
        {
            "id": job["id"],
            "title": job["title"],
            "description": job["description"],
            "skills": job.get("skills", []),
            "question_count": len(job["questions"]),
        }
        for job in bank["jobs"]
    ]


def get_job(job_id: str) -> dict | None:
    bank, _ = _load_bank()
    return bank["by_id"].get(job_id)


def _question_document(job: dict, item: dict) -> str:
    return f"{job['title']} | {item['topic']} ({item['difficulty']}): {item['question']}"


def _load_disk_cache(digest: str) -> None:
    global _cache_loaded
    if _cache_loaded:
        return
    _cache_loaded = True
    if not CACHE_PATH.exists():
        return
    try:
        cached = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        if cached.get("hash") == digest and isinstance(cached.get("embeddings"), dict):
            _embeddings_memory.update(cached["embeddings"])
    except (OSError, ValueError):
        pass


def _save_disk_cache(digest: str) -> None:
    try:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        CACHE_PATH.write_text(
            json.dumps({"hash": digest, "model": EMBED_MODEL, "embeddings": _embeddings_memory}),
            encoding="utf-8",
        )
    except OSError:
        pass


def _cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _tokenize(text: str) -> Counter:
    tokens = re.findall(r"[a-z0-9+#.-]+", text.lower())
    return Counter(token for token in tokens if len(token) > 1 and token not in STOP_WORDS)


def _keyword_score(query_tokens: Counter, doc_text: str) -> float:
    if not query_tokens:
        return 0.0
    doc_tokens = _tokenize(doc_text)
    if not doc_tokens:
        return 0.0
    overlap = sum(min(count, doc_tokens[word]) for word, count in query_tokens.items() if word in doc_tokens)
    return overlap / math.sqrt(sum(doc_tokens.values()))


async def _embed_texts(texts: list[str]) -> list[list[float]]:
    async with httpx.AsyncClient(timeout=EMBED_TIMEOUT) as client:
        response = await client.post(
            EMBED_URL,
            json={"model": EMBED_MODEL, "input": texts, "keep_alive": "15m"},
        )
        response.raise_for_status()
        data = response.json()
        embeddings = data.get("embeddings")
        if not isinstance(embeddings, list) or len(embeddings) != len(texts):
            raise ValueError("Unexpected embedding response from Ollama.")
        return embeddings


def _should_skip_ollama_embeddings() -> bool:
    """Skip slow local Ollama embed calls when running with a cloud LLM and no explicit Ollama embed URL."""
    has_explicit_ollama = bool(os.getenv("OLLAMA_EMBED_URL") or os.getenv("OLLAMA_BASE_URL"))
    if has_explicit_ollama:
        return False
    has_cloud_key = bool(
        os.getenv("GROQ_API_KEY")
        or os.getenv("GEMINI_API_KEY")
        or os.getenv("LLM_API_KEY")
    )
    return has_cloud_key


async def retrieve_questions(
    job_id: str,
    query_text: str,
    top_k: int = 3,
    exclude_ids: set[str] | None = None,
) -> tuple[list[dict], str]:
    job = get_job(job_id)
    if job is None:
        return [], "none"

    _, digest = _load_bank()
    _load_disk_cache(digest)

    excluded = exclude_ids or set()
    candidates = [
        (index, item)
        for index, item in enumerate(job["questions"])
        if item["id"] not in excluded
    ]
    if not candidates:
        candidates = list(enumerate(job["questions"]))

    trimmed_query = (query_text or job["title"]).strip()[:1500]
    mode = "keyword"
    scored: list[tuple[float, dict]] = []

    if _should_skip_ollama_embeddings():
        query_tokens = _tokenize(trimmed_query)
        scored = [
            (_keyword_score(query_tokens, _question_document(job, item)), item)
            for _, item in candidates
        ]
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [item for _, item in scored[:top_k]], "keyword"

    try:
        job_vectors = _embeddings_memory.get(job_id)
        if not job_vectors or len(job_vectors) != len(job["questions"]):
            docs = [_question_document(job, item) for item in job["questions"]]
            job_vectors = await _embed_texts(docs)
            _embeddings_memory[job_id] = job_vectors
            _save_disk_cache(digest)

        query_vector = (await _embed_texts([trimmed_query]))[0]
        scored = [
            (_cosine_similarity(query_vector, job_vectors[index]), item)
            for index, item in candidates
        ]
        mode = "embedding"
    except Exception:
        query_tokens = _tokenize(trimmed_query)
        scored = [
            (_keyword_score(query_tokens, _question_document(job, item)), item)
            for _, item in candidates
        ]
        mode = "keyword"

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in scored[:top_k]], mode
