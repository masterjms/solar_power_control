"""수위 중계 규칙(문제점 83번) — 단말측 참고 구현(water_relay.py --selftest)과 같은 경우들."""

from __future__ import annotations

from app.core.water_rules import water_payload
from app.mqtt import topics
from app.mqtt.publisher import encode


def test_wr1_relays_ws_and_ts_as_is() -> None:
    p = water_payload({"type": "TELEMETRY", "sq": 5, "ts": "261210T2015", "ws": 3, "wv": 3285, "wr": 1})
    assert p == {"type": "WATER", "ws": 3, "ts": "261210T2015"} and list(p) == ["type", "ws", "ts"]
    assert encode(p) == b'{"type":"WATER","ws":3,"ts":"261210T2015"}'   # 한 줄, 숫자는 따옴표 없이
    assert topics.group_cmd("411351010000") == "iotlight/group/411351010000/cmd"


def test_sensor_fault_9_and_low_0_are_relayed() -> None:
    assert water_payload({"ws": 9, "wv": 0, "wr": 1, "ts": "261210T2016"})["ws"] == 9
    assert water_payload({"ws": 0, "wr": 1, "ts": "t"})["ws"] == 0


def test_not_relayed() -> None:
    assert water_payload({"ws": 2, "wv": 3000, "wr": 0}) is None            # 자체 표시
    assert water_payload({"type": "TELEMETRY", "sq": 6, "er": 0}) is None   # 수위 값 없는 보고(소등·DMX 아님)
    assert water_payload({"ws": 3}) is None                                 # wr 없음
    for bad in (10, -1, "3", 3.0, None, True):
        assert water_payload({"ws": bad, "wr": 1, "ts": "t"}) is None       # ws 가 0~9 정수가 아님
    assert water_payload({"ws": 3, "wr": "1"}) is None and water_payload({"ws": 3, "wr": True}) is None


def test_missing_ts_is_omitted() -> None:
    assert water_payload({"ws": 3, "wr": 1}) == {"type": "WATER", "ws": 3}
