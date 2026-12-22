"""TelemetryBuffer 의 DB 없는 부분 — 행 변환, sq 판정 묶음, discard."""

from __future__ import annotations

import datetime as dt

from app.mqtt.telemetry_buffer import TelemetryBuffer, telemetry_row

UUID = "00112233445566778899AABB"
NOW = dt.datetime(2026, 9, 25, 12, 0, tzinfo=dt.timezone.utc)
TM = {"type": "TM", "sq": 41, "ts": "260924T2103", "fw": "1.0.0", "ss": 15, "cv": 3,
      "er": 0, "on": 1, "md": 0, "pw": [70, 64, 64],
      "bv": 2612, "bi": -150, "sc": 87, "pp": 3400, "li": 230, "cs": 3073}


def test_telemetry_row_maps_all_columns():
    row = telemetry_row(UUID, TM, NOW)
    assert row["uuid"] == UUID and row["received_at"] == NOW
    assert row["ts_device"] == "260924T2103"
    assert (row["sq"], row["fw"], row["ss"], row["cv"]) == (41, "1.0.0", 15, 3)
    assert (row["on"], row["md"], row["pw1"], row["pw2"], row["pw3"]) == (1, 0, 70, 64, 64)
    assert (row["bv"], row["bi"], row["sc"], row["pp"], row["li"], row["cs"]) == (
        2612, -150, 87, 3400, 230, 3073)
    assert row["raw"] is TM


def test_telemetry_row_tolerates_missing_and_bad_values():
    row = telemetry_row(UUID, {"type": "TM", "sq": "12", "pw": [1], "bv": "x"}, NOW)
    assert row["sq"] == 12 and row["pw1"] == 1 and row["pw2"] is None and row["bv"] is None
    assert row["ts_device"] is None


def test_judge_batch_counts_lost_and_reboot_per_uuid():
    buf = TelemetryBuffer(interval_sec=1.0, max_pending=100)
    buf._last_sq[UUID] = 10
    batch = [
        (UUID, {**TM, "sq": 11}, NOW),
        (UUID, {**TM, "sq": 14}, NOW),   # 12,13 유실
        (UUID, {**TM, "sq": 0}, NOW),    # 재부팅
        (UUID, {**TM, "sq": 1}, NOW),
        ("B" * 24, {**TM, "sq": 5}, NOW),  # 처음 보는 단말
    ]
    latest, events = buf._judge_batch(batch)
    assert latest[UUID]["lost"] == 2 and latest[UUID]["reboot"] == 1
    assert latest[UUID]["sq"] == 1 and latest[UUID]["payload"]["sq"] == 1
    assert latest["B" * 24] == {"lost": 0, "reboot": 0, "payload": batch[-1][1],
                                 "received_at": NOW, "sq": 5}
    kinds = [e["kind"] for e in events]
    assert kinds == ["LOST", "REBOOT"]
    assert buf.last_sq_of(UUID) == 1 and buf.last_sq_of("B" * 24) == 5


def test_offer_and_discard():
    buf = TelemetryBuffer(interval_sec=1.0, max_pending=100)
    buf.offer(UUID, payload=TM, received_at=NOW)
    buf.offer("B" * 24, payload=TM, received_at=NOW)
    buf.offer(UUID, payload=TM, received_at=NOW)
    assert buf.pending_count == 3
    assert buf.discard(UUID) == 2
    assert buf.pending_count == 1


def test_offer_wakes_at_max_pending():
    buf = TelemetryBuffer(interval_sec=1.0, max_pending=2)
    buf.offer(UUID, payload=TM, received_at=NOW)
    assert not buf._wake.is_set()
    buf.offer(UUID, payload=TM, received_at=NOW)
    assert buf._wake.is_set()


# ── 문제점 82번: 상태 보고 QoS 1 재전송(같은 sq·ts) 거르기 ──────────────────
def test_drop_duplicates_same_sq_and_ts():
    buf = TelemetryBuffer(interval_sec=1.0, max_pending=100)
    a = (UUID, {**TM, "sq": 11, "ts": "261218T1000"}, NOW)
    b = (UUID, {**TM, "sq": 12, "ts": "261218T1010"}, NOW)
    kept = buf._drop_duplicates([a, a, b, b])
    assert kept == [a, b]
    # 다음 묶음에서 다시 와도(재전송이 늦게 옴) 버린다
    assert buf._drop_duplicates([a]) == []


def test_late_retransmit_is_not_reboot():
    """재전송이 다음 보고 뒤에 오면 sq 가 되돌아간 것처럼 보인다 — 재부팅으로 세면 안 된다."""
    buf = TelemetryBuffer(interval_sec=1.0, max_pending=100)
    buf._last_sq[UUID] = 10
    r11 = (UUID, {**TM, "sq": 11, "ts": "261218T1000"}, NOW)
    r12 = (UUID, {**TM, "sq": 12, "ts": "261218T1010"}, NOW)
    batch = buf._drop_duplicates([r11, r12, r11])
    latest, events = buf._judge_batch(batch)
    assert events == [] and latest[UUID]["reboot"] == 0 and buf.last_sq_of(UUID) == 12


def test_same_sq_new_ts_and_other_device_are_kept():
    buf = TelemetryBuffer(interval_sec=1.0, max_pending=100)
    a = (UUID, {**TM, "sq": 0, "ts": "261218T1000"}, NOW)
    reboot = (UUID, {**TM, "sq": 0, "ts": "261218T1003"}, NOW)   # 재부팅 뒤 sq 0, 시각 다름
    other = ("B" * 24, {**TM, "sq": 0, "ts": "261218T1000"}, NOW)  # 다른 단말
    no_ts = (UUID, {"type": "TM", "sq": 5}, NOW)                   # ts 없는 보고는 판정 안 함
    assert buf._drop_duplicates([a, reboot, other, no_ts, no_ts]) == [a, reboot, other, no_ts, no_ts]


def test_recent_keys_are_bounded():
    buf = TelemetryBuffer(interval_sec=1.0, max_pending=100)
    rows = [(UUID, {**TM, "sq": i, "ts": f"t{i}"}, NOW) for i in range(40)]
    assert len(buf._drop_duplicates(rows)) == 40
    assert len(buf._recent[UUID]) == 16
    assert buf._drop_duplicates([rows[0]]) == [rows[0]]   # 16개보다 오래된 것은 잊는다
    assert buf._drop_duplicates([rows[39]]) == []
