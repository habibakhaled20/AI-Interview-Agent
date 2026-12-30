import base64
from contextlib import closing
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import os
import sqlite3
from uuid import UUID
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, File, Header, HTTPException, UploadFile

from app.supabase_client import (
    is_supabase_enabled,
    supabase_delete,
    supabase_select,
    supabase_upsert,
)

router = APIRouter(prefix="/profile", tags=["Profile"])
MAX_CV_SIZE = 5 * 1024 * 1024
DATABASE_PATH = Path(
    os.getenv("INTERVIEWIQ_PROFILE_DB", str(Path(__file__).resolve().parent.parent / "data" / "profiles.sqlite3"))
)


def get_user_id(value: str | None) -> str:
    if not value:
        raise HTTPException(status_code=400, detail="Profile ID is required.")
    try:
        return str(UUID(value))
    except ValueError as error:
        raise HTTPException(status_code=400, detail="Invalid profile ID.") from error


def connect_db() -> sqlite3.Connection:
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute(
        """CREATE TABLE IF NOT EXISTS profile_cvs (
            user_id TEXT PRIMARY KEY,
            file_name TEXT NOT NULL,
            file_type TEXT NOT NULL,
            file_size INTEGER NOT NULL,
            content BLOB NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )"""
    )
    return connection


def get_saved_cv(user_id: str) -> dict | None:
    if is_supabase_enabled():
        rows = supabase_select(
            "profile_cvs",
            {
                "select": "file_name,file_type,file_size,content_base64",
                "user_id": f"eq.{user_id}",
                "limit": "1",
            },
        )
        if not rows:
            return None
        row = rows[0]
        return {
            "file_name": row["file_name"],
            "file_type": row["file_type"],
            "file_size": row["file_size"],
            "content": base64.b64decode(row["content_base64"]),
        }

    with closing(connect_db()) as connection, connection:
        row = connection.execute(
            "SELECT file_name, file_type, file_size, content FROM profile_cvs WHERE user_id = ?",
            (user_id,),
        ).fetchone()
    return dict(row) if row is not None else None


@router.get("/cv")
async def get_cv(x_profile_id: str | None = Header(default=None)):
    user_id = get_user_id(x_profile_id)
    if is_supabase_enabled():
        rows = supabase_select(
            "profile_cvs",
            {
                "select": "file_name,file_type,file_size,updated_at",
                "user_id": f"eq.{user_id}",
                "limit": "1",
            },
        )
        return {"cv": rows[0] if rows else None}

    with closing(connect_db()) as connection, connection:
        row = connection.execute(
            "SELECT file_name, file_type, file_size, updated_at FROM profile_cvs WHERE user_id = ?",
            (user_id,),
        ).fetchone()
    if row is None:
        return {"cv": None}
    return {"cv": dict(row)}


@router.put("/cv")
async def save_cv(
    file: UploadFile = File(...),
    x_profile_id: str | None = Header(default=None),
):
    user_id = get_user_id(x_profile_id)
    file_name = Path(file.filename or "").name
    extension = Path(file_name).suffix.lower()
    if extension not in {".pdf", ".docx"}:
        raise HTTPException(status_code=415, detail="Choose a PDF or DOCX file.")

    content = await file.read(MAX_CV_SIZE + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The selected file is empty.")
    if len(content) > MAX_CV_SIZE:
        raise HTTPException(status_code=413, detail="CV file must be 5 MB or smaller.")

    if extension == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise HTTPException(status_code=415, detail="The selected file is not a valid PDF.")
        file_type = "PDF"
    else:
        try:
            with ZipFile(BytesIO(content)) as archive:
                if "[Content_Types].xml" not in archive.namelist() or "word/document.xml" not in archive.namelist():
                    raise HTTPException(status_code=415, detail="The selected file is not a valid DOCX document.")
        except BadZipFile as error:
            raise HTTPException(status_code=415, detail="The selected file is not a valid DOCX document.") from error
        file_type = "DOCX"

    if is_supabase_enabled():
        supabase_upsert(
            "profile_cvs",
            {
                "user_id": user_id,
                "file_name": file_name,
                "file_type": file_type,
                "file_size": len(content),
                "content_base64": base64.b64encode(content).decode("ascii"),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            on_conflict="user_id",
        )
        return {"cv": {"file_name": file_name, "file_type": file_type, "file_size": len(content)}}

    with closing(connect_db()) as connection, connection:
        connection.execute(
            """INSERT INTO profile_cvs (user_id, file_name, file_type, file_size, content, updated_at)
               VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
               ON CONFLICT(user_id) DO UPDATE SET
                   file_name = excluded.file_name,
                   file_type = excluded.file_type,
                   file_size = excluded.file_size,
                   content = excluded.content,
                   updated_at = CURRENT_TIMESTAMP""",
            (user_id, file_name, file_type, len(content), content),
        )
    return {"cv": {"file_name": file_name, "file_type": file_type, "file_size": len(content)}}


@router.delete("/cv")
async def remove_cv(x_profile_id: str | None = Header(default=None)):
    user_id = get_user_id(x_profile_id)
    if is_supabase_enabled():
        supabase_delete("profile_cvs", {"user_id": f"eq.{user_id}"})
        return {"success": True}

    with closing(connect_db()) as connection, connection:
        connection.execute("DELETE FROM profile_cvs WHERE user_id = ?", (user_id,))
    return {"success": True}
