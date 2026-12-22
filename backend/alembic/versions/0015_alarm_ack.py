"""알람 확인(문제점 81번, 2026-12-22)

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-22

alarm.acked_at / acked_by — 관리자가 "확인"을 누른 시각·계정. 확인한 알람은 열린 채로 목록에 남지만
왼쪽 메뉴·탭의 건수에서는 빠진다. 원인이 풀리면 지금처럼 저절로 닫히고, 다시 생기면 새 행(확인 안 됨)이다.
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("alarm", sa.Column("acked_at", sa.DateTime(timezone=True)))
    op.add_column("alarm", sa.Column("acked_by", sa.Text()))


def downgrade() -> None:
    op.drop_column("alarm", "acked_by")
    op.drop_column("alarm", "acked_at")
