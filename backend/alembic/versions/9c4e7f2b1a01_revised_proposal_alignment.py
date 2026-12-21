"""Align schema with revised BreakBite 2.0 proposal (Mode B default, telemetry flag, order classification).

Revision ID: 9c4e7f2b1a01
Revises: 6fb5ff589f6f
Create Date: 2026-12-21
"""
from alembic import op
import sqlalchemy as sa

revision = "9c4e7f2b1a01"
down_revision = "6fb5ff589f6f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "campuses",
        sa.Column("written_campus_approval", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "menu_items",
        sa.Column("telemetry_missing", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "orders",
        sa.Column("order_classification", sa.String(length=16), nullable=False, server_default="NET_NEW"),
    )
    op.execute(
        "UPDATE campuses SET serviceability_mode = 'B', gate_restricted = true, written_campus_approval = false WHERE code = 'SECE'"
    )


def downgrade() -> None:
    op.drop_column("orders", "order_classification")
    op.drop_column("menu_items", "telemetry_missing")
    op.drop_column("campuses", "written_campus_approval")
