"""폐기했던 단말을 다시 쓸 때 설치 정보 비우기 (문제점 63·66·78번).

폐기(RETIRED)한 단말은 기록을 위해 시설명·지역을 그대로 둔다(폐기 목록에서 어디 있던 단말인지 보인다).
그 단말이 다시 접속해 승인 대기(PENDING)로 돌아오는 순간 = A/S 뒤 다른 곳에 다시 설치하는 것이므로,
옛 설치 정보를 비운다. 지역이 남아 있으면 다른 지역의 지역관리자가 "단말 찾아 승인하기"(UUID 뒤 6자리)로
찾지 못한다 — 지역관리자는 지역이 없는 승인 대기 단말만 찾을 수 있다(core/access.device_allowed).

비우는 것: 시설명·주소·좌표·지역(법정동·그룹)·통신 주기 개별값·통신 주기 설정(기본으로)·원격 조작 표시,
          단말 예외 스케줄 지정, 적용된 스케줄 기록.
남기는 것: 단말 고유 정보(펌웨어·모뎀·IMEI 등), 보고·이벤트·명령·알람 이력, 누적 발전·사용량, 단말에서 읽은 운전 설정.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.device import Device
from app.models.profile import DEFAULT_PROFILE_ID
from app.models.schedule import DeviceSchedule, ScheduleAssign

#: device 표에서 비우는 칸과 값.
INSTALL_RESET: dict[str, Any] = {
    "site": None, "address": None, "lat": None, "lon": None,
    "node_id": None, "bjd_code": None, "grp": None,
    "ti_override": None, "ka_override": None, "profile_id": DEFAULT_PROFILE_ID,
    "override_act": None, "override_level": None, "override_seq": None,
    "override_until": None, "override_ch": None,
    "state_reason": None,
}


async def clear_install(db: AsyncSession, uuid: str) -> None:
    """그 단말의 설치 정보를 비운다. 호출부가 상태(PENDING)와 이력을 따로 쓴다."""
    await db.execute(update(Device).where(Device.uuid == uuid).values(**INSTALL_RESET)
                     .execution_options(synchronize_session="fetch"))
    await db.execute(delete(ScheduleAssign).where(ScheduleAssign.uuid == uuid))
    await db.execute(delete(DeviceSchedule).where(DeviceSchedule.uuid == uuid))
