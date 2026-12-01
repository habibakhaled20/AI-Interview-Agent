
from pathlib import Path
import httpx


# Locate the main project folder
PROJECT_ROOT = Path(__file__).resolve().parents[2]

PROMPT_PATH = PROJECT_ROOT / "system_prompt.txt"

if not PROMPT_PATH.exists():
    raise FileNotFoundError(
        f"System prompt not found: {PROMPT_PATH}"
    )

SYSTEM_PROMPT = PROMPT_PATH.read_text(encoding="utf-8")

OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL_NAME = "qwen3:8b"


async def ask_ai(messages: list[dict], cv_text: str = "") -> str:
    cv_context = ""
    if cv_text.strip():
        cv_context = (
            "\n\nCandidate CV (use it as context for relevant questions and feedback):\n"
            f"{cv_text.strip()}"
        )

    conversation = [
        {
            "role": "system",
            "content": SYSTEM_PROMPT + cv_context
        },
        *messages
    ]

    payload = {
        "model": MODEL_NAME,
        "messages": conversation,
        "stream": False,
        "think": False,
        "options": {
            "temperature": 0.7,
            "num_predict": 600
        }
    }

    async with httpx.AsyncClient(timeout=180.0) as client:
        response = await client.post(
            OLLAMA_URL,
            json=payload
        )

        response.raise_for_status()

        result = response.json()

        return result["message"]["content"]
