import os
from typing import Any

import httpx


def get_supabase_config() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or os.getenv("SUPABASE_KEY", "").strip()
    )
    return url, key


def is_supabase_enabled() -> bool:
    url, key = get_supabase_config()
    return bool(url and key)


def _headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    _, key = get_supabase_config()
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    # Legacy JWT service_role keys require Authorization: Bearer, while new sb_secret_ keys are NOT JWTs.
    if key and not key.startswith(("sb_secret_", "sb_publishable_")):
        headers["Authorization"] = f"Bearer {key}"
    if extra:
        headers.update(extra)
    return headers


def _table_url(table: str) -> str:
    url, key = get_supabase_config()
    if not url or not key:
        raise RuntimeError(
            "Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
        )
    return f"{url}/rest/v1/{table}"


def supabase_select(table: str, params: dict[str, str]) -> list[dict[str, Any]]:
    with httpx.Client(timeout=20.0) as client:
        response = client.get(_table_url(table), params=params, headers=_headers())
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []


def supabase_upsert(
    table: str,
    payload: dict[str, Any],
    *,
    on_conflict: str | None = None,
) -> dict[str, Any]:
    params = {"on_conflict": on_conflict} if on_conflict else {}
    headers = _headers({"Prefer": "resolution=merge-duplicates,return=representation"})
    with httpx.Client(timeout=30.0) as client:
        response = client.post(_table_url(table), params=params, json=payload, headers=headers)
        response.raise_for_status()
        rows = response.json()
        if isinstance(rows, list) and rows:
            return rows[0]
        return payload


def supabase_insert(table: str, payload: dict[str, Any]) -> dict[str, Any]:
    headers = _headers({"Prefer": "return=representation"})
    with httpx.Client(timeout=20.0) as client:
        response = client.post(_table_url(table), json=payload, headers=headers)
        response.raise_for_status()
        rows = response.json()
        if isinstance(rows, list) and rows:
            return rows[0]
        return payload


def supabase_delete(table: str, params: dict[str, str]) -> int:
    headers = _headers({"Prefer": "return=representation"})
    with httpx.Client(timeout=20.0) as client:
        response = client.delete(_table_url(table), params=params, headers=headers)
        response.raise_for_status()
        rows = response.json()
        return len(rows) if isinstance(rows, list) else 0
