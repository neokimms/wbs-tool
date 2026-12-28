"""프로젝트 진척 스냅샷·추이(S-커브) — 공통 산식(wbs_rules.compute_wbs_rollup) 기반.

· 스냅샷: 프로젝트별 하루 1행(wbs_progress_snapshots, UNIQUE(project_id, snapshot_date)).
  WBS 저장·작업 진척 변경·프로젝트 목록/진척 조회 시점에 '오늘' 행을 갱신한다.
  (Container Apps scale-to-zero 환경에서도 상시 스케줄러 없이 사용 시점마다 누적)
· 추이: 계획선은 WBS 일정으로 임의 시점 계산, 실적선은 스냅샷 누적값.
"""
from __future__ import annotations

from datetime import date, timedelta
import math
from typing import Any
from uuid import UUID

import asyncpg

from app.core.db import normalize_metadata
from app.domain.wbs_rules import compute_wbs_rollup
from app.services.wbs import fetch_project_rollup


def snapshot_metadata(summary: dict[str, Any]) -> dict[str, Any]:
    return {
        "progress_pct": summary.get("progress_pct"),
        "planned_pct": summary.get("planned_pct"),
        "spi": summary.get("spi"),
        "earned_value": summary.get("earned_value"),
        "planned_value": summary.get("planned_value"),
        "leaf_count": summary.get("leaf_count"),
        "done_leaf_count": summary.get("done_leaf_count"),
        "delayed_leaf_count": summary.get("delayed_leaf_count"),
    }


async def upsert_progress_snapshots(
    connection: asyncpg.Connection,
    rollups: dict[str, dict[str, Any]],
    snapshot_date: date | None = None,
) -> int:
    """{project_id: rollup} → 해당 일자 스냅샷 upsert. 항목이 없는 프로젝트는 건너뛴다."""
    day = snapshot_date or date.today()
    rows = []
    for pid, rollup in rollups.items():
        summary = (rollup or {}).get("summary") or {}
        if not summary.get("item_count"):
            continue
        rows.append((
            UUID(str(pid)), day,
            float(summary.get("total_weight") or 0),
            float(summary.get("earned_weight") or 0),
            snapshot_metadata(summary),
        ))
    if not rows:
        return 0
    await connection.executemany(
        """
        INSERT INTO wbs_progress_snapshots (project_id, snapshot_date, total_weight, earned_weight, metadata)
        VALUES ($1, $2, $3, $4, $5::jsonb)
        ON CONFLICT (project_id, snapshot_date) DO UPDATE
          SET total_weight = EXCLUDED.total_weight,
              earned_weight = EXCLUDED.earned_weight,
              metadata = EXCLUDED.metadata,
              created_at = now()
        """,
        rows,
    )
    return len(rows)


async def record_project_snapshot(connection: asyncpg.Connection, project_id: UUID) -> dict[str, Any]:
    """단일 프로젝트의 오늘 스냅샷 갱신 후 롤업 반환."""
    rollup = await fetch_project_rollup(connection, project_id)
    await upsert_progress_snapshots(connection, {str(project_id): rollup})
    return rollup


def _as_date(value: Any) -> date | None:
    if isinstance(value, date):
        return value
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def trend_sample_dates(start: date, end: date, today: date, max_points: int = 40) -> list[date]:
    """계획선 표본 일자: 시작·종료·오늘 포함, 7일 이상 간격으로 최대 max_points 개."""
    span = max((end - start).days, 1)
    step = max(7, math.ceil(span / max_points))
    days = {start, end}
    d = start
    while d < end:
        days.add(d)
        d += timedelta(days=step)
    if start <= today <= end:
        days.add(today)
    return sorted(days)


def build_progress_trend(
    project: dict[str, Any],
    rows: list[dict[str, Any]],
    snapshots: list[dict[str, Any]],
    today: date | None = None,
) -> dict[str, Any]:
    today = today or date.today()
    meta = normalize_metadata(project.get("metadata"))
    item_dates = [d for r in rows for d in (_as_date(r.get("start_date")), _as_date(r.get("finish_date"))) if d]
    start = _as_date(project.get("start_date")) or (min(item_dates) if item_dates else None)
    end = _as_date(meta.get("end_date")) or (max(item_dates) if item_dates else None)
    if item_dates:
        start = min([start, *item_dates]) if start else min(item_dates)
        end = max([end, *item_dates]) if end else max(item_dates)
    current = compute_wbs_rollup(rows, today)["summary"]
    planned: list[dict[str, Any]] = []
    if start and end and end >= start:
        for d in trend_sample_dates(start, end, today):
            pct = compute_wbs_rollup(rows, d)["summary"]["planned_pct"]
            planned.append({"date": d.isoformat(), "pct": round(float(pct or 0), 1)})
    actual = []
    for s in snapshots:
        sm = normalize_metadata(s.get("metadata"))
        pct = sm.get("progress_pct")
        if pct is None:
            total = float(s.get("total_weight") or 0)
            pct = round(float(s.get("earned_weight") or 0) / total * 100, 1) if total else 0.0
        actual.append({"date": str(s["snapshot_date"]), "pct": float(pct), "planned_pct": sm.get("planned_pct"), "spi": sm.get("spi")})
    return {
        "start": start.isoformat() if start else None,
        "end": end.isoformat() if end else None,
        "today": today.isoformat(),
        "planned": planned,
        "actual": actual,
        "current": {
            "progress_pct": current["progress_pct"],
            "planned_pct": current["planned_pct"],
            "spi": current["spi"],
            "delayed_leaf_count": current["delayed_leaf_count"],
        },
    }
