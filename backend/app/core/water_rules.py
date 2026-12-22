"""수위 중계 규칙(문제점 83번, 서버 업무 2026-12-18 W-2) — 순수 함수.

하천 옆 DMX 조명: 수위계가 달린 1번 단말이 상태 보고 끝에 `ws`(단계) `wv`(센서값) `wr`(중계 요청)을 싣는다.
서버는 판단하지 않고 **받은 그대로** 같은 법정동 그룹에 내려 준다:

    상태 보고 하나(중복으로 버린 것 제외)에서  wr == 1  and  ws 가 0~9 정수  and  그 단말에 grp 가 있으면
        topic   iotlight/group/{grp}/cmd
        payload {"type":"WATER","ws":<보고의 ws>,"ts":"<보고의 ts>"}     QoS 1, retain 1

  · 값이 같아도 wr 1 보고마다 발행한다 — 1번 단말이 그룹으로 돌아온 자기 값(메아리)으로 수신을 확인한다.
    변화 판정을 넣으면 메아리가 없어 단말이 계속 다시 보낸다.
  · 저장·변화 판정·응답 확인·재시도·알람 없음. ws·wv·wr 은 상태 보고 원문에만 남는다.
  · 그룹 cmd topic 의 retain 은 WATER 만 쓴다. COMMAND 는 지금처럼 retain 하지 않는다. 옛 WATER 가 재접속
    단말에 되살아나도 단말이 ts 로 나이를 재서 보고 주기 x 3 이 넘은 값은 버린다(아무것도 실행하지 않는다).
  · 옛 단말은 모르는 type 이라 WATER 를 버린다.
"""

from __future__ import annotations

from typing import Any

WATER_TYPE = "WATER"
#: 0 수위낮음, 1~5 단계, 6 수위높음, 9 센서 이상.
WS_MIN, WS_MAX = 0, 9


def water_payload(tm: dict[str, Any]) -> dict[str, Any] | None:
    """상태 보고 → 내려 줄 WATER payload. 중계하지 않는 보고면 None. 키 순서 type·ws·ts 고정.

    ws·ts 는 바꾸지 않고 그대로 복사한다. ts 가 없으면 싣지 않는다(참고 구현과 같다)."""
    wr, ws = tm.get("wr"), tm.get("ws")
    if isinstance(wr, bool) or wr != 1:
        return None
    if isinstance(ws, bool) or not isinstance(ws, int) or not WS_MIN <= ws <= WS_MAX:
        return None
    out: dict[str, Any] = {"type": WATER_TYPE, "ws": ws}
    ts = tm.get("ts")
    if isinstance(ts, str) and ts:
        out["ts"] = ts
    return out
