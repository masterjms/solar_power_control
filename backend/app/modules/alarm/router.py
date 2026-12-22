"""/api/alarms — 알람(조치 필요) 화면(S-24, ADR-009)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import Principal, current_user
from app.db import get_db
from app.modules.alarm import service
from app.modules.alarm.schemas import AlarmOut, AlarmPage, DeviceAlarmPage

router = APIRouter(tags=["alarms"])


@router.get("/api/alarms", response_model=AlarmPage)
async def list_alarms(
    status: str = Query(default="open", pattern="^(open|closed)$",
                        description="open = 열린 알람, closed = 이력"),
    tab: str | None = Query(default=None, pattern="^(fault|comm|pending|config|local)$"),
    kind: str | None = Query(default=None, max_length=40),
    q: str | None = Query(default=None, max_length=64, description="시설명·UUID·주소 부분 일치"),
    acked: bool | None = Query(default=None, description="false = 확인하지 않은 것만(대시보드 조치 필요)"),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=50, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> AlarmPage:
    return await service.list_alarms(db, status=status, tab=tab, kind=kind, q=q, page=page,
                                     size=size, acked=acked)


@router.post("/api/alarms/{alarm_id}/ack", response_model=AlarmOut)
async def ack_alarm(alarm_id: int, me: Principal = Depends(current_user),
                    db: AsyncSession = Depends(get_db)) -> AlarmOut:
    """알람 확인(문제점 81번). 최고관리자·지역관리자(맡은 지역만). 게스트는 access_guard 가 막는다."""
    return await service.ack_alarm(db, alarm_id, me.user)


@router.get("/api/devices/{uuid}/alarms", response_model=list[AlarmOut] | DeviceAlarmPage)
async def device_alarms(
    uuid: str, limit: int = Query(default=30, ge=1, le=500),
    page: int | None = Query(default=None, ge=1), size: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> list[AlarmOut] | DeviceAlarmPage:
    """그 단말의 열린 알람 전부 + 최근 이력 limit 건. page 를 주면 열린 것 먼저 이어서 쪽으로(문제점 50번)."""
    u = uuid.strip().upper()
    if page is None:
        return await service.device_alarms(db, u, limit)
    items, total = await service.device_alarm_page(db, u, size, (page - 1) * size)
    return DeviceAlarmPage(items=items, total=total, page=page, size=size)
