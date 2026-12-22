"""OTA 2차 pkg 형식 · 폐기 뒤 재등록 단말의 옛 설치 정보 비우기 (문제점 79·63·78번, 2026-12-22)

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-22

1. ota_package.pkg_version / ota_job.pkg_version — 1 = base64 한 줄(이미 있는 행), 2 = 펌웨어 원본(새로 올리는 것).
2. 이미 "폐기 → 다시 접속 → 승인 대기"로 돌아와 있는 단말의 옛 설치 정보를 한 번 비운다
   (이후는 서버가 돌아오는 순간 비운다 — core/reinstall). 대상 = 지금 PENDING 이고 지역이 남아 있으며
   마지막 상태 변경 이력이 "RETIRED → PENDING" 인 단말만. 승인 취소(ACTIVE → PENDING)로 대기 중인 단말은 건드리지 않는다.
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

_TARGETS = """
    SELECT d.uuid FROM device d
    WHERE d.state = 'PENDING' AND (d.node_id IS NOT NULL OR d.site IS NOT NULL)
      AND (SELECT e.payload->>'from' FROM device_event e
           WHERE e.uuid = d.uuid AND e.kind = 'STATE_CHANGE'
           ORDER BY e.received_at DESC, e.id DESC LIMIT 1) = 'RETIRED'
"""


def upgrade() -> None:
    for table in ("ota_package", "ota_job"):
        op.add_column(table, sa.Column("pkg_version", sa.SmallInteger(), nullable=False,
                                       server_default="1"))
    op.execute(f"CREATE TEMP TABLE _reinstall ON COMMIT DROP AS {_TARGETS}")
    op.execute("DELETE FROM schedule_assign WHERE uuid IN (SELECT uuid FROM _reinstall)")
    op.execute("DELETE FROM device_schedule WHERE uuid IN (SELECT uuid FROM _reinstall)")
    op.execute("""
        UPDATE device SET site = NULL, address = NULL, lat = NULL, lon = NULL,
               node_id = NULL, bjd_code = NULL, grp = NULL,
               ti_override = NULL, ka_override = NULL, profile_id = 1,
               override_act = NULL, override_level = NULL, override_seq = NULL,
               override_until = NULL, override_ch = NULL, state_reason = NULL
        WHERE uuid IN (SELECT uuid FROM _reinstall)
    """)


def downgrade() -> None:
    for table in ("ota_job", "ota_package"):
        op.drop_column(table, "pkg_version")
