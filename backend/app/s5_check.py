"""S-5 단말별 계정 — 1단계 확인표(업무 문서 2장 1~8 + 9·10·11)를 브로커에 직접 돌려 본다.

운영 서버에서 그대로 쓰도록 백엔드 이미지 안에 둔다. 키·비밀번호는 서버 환경 변수
(MQTT_HMAC_KEYS, MQTT_PASSWORD, MQTT_TEST_*)에서 읽고 **화면에 내지 않는다**:

    docker compose exec backend python -m app.s5_check

기본은 컨테이너망의 브로커(MQTT_HOST:MQTT_PORT, 평문 1883 — 8883 과 같은 브로커·같은 인증).
밖에서 TLS 로 보려면 `--host <도메인> --port 8883 --tls`.

부작용이 없게 짰다:
  · 시험 UUID 는 운영 단말이 아닌 00112233445566778899AABB(업무 문서 2장). 운영 단말 UUID 를
    쓰면 그 단말 접속이 끊긴다.
  · 발행은 event 토픽의 type=TEST 뿐 — 백엔드는 경고 로그 한 줄만 남기고 DB 에 쓰지 않는다.
  · 7번의 all/cmd 는 전 단말에 가므로 **기본은 구독 허가(SUBACK)만** 본다. 실제 수신까지
    보려면 `--publish-all`(전 단말이 모르는 type 메시지 1건을 받는다 — 사양상 무시).
  · 그룹은 없는 그룹 번호(000000000000)로만 보낸다.
  · 9번은 매번 새 시험 UUID(001122334455 + 무작위 12자리)로 접속만 한다 — 발행·구독 없음.

8번(시험 키로는 접속 거부)은 "지금 활성 키에 공개 시험 키가 없다"를 본다. 시험 키를 넣었다
뺐다면 go-auth 가 성공 결과를 최대 ~11분 기억하므로 브로커를 재시작한 뒤 돌린다.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import ssl
import sys
import uuid as uuidlib
from dataclasses import dataclass

import aiomqtt

from app.config import settings
from app.core import device_password as dp
from app.core.mqtt_accounts import pc_test_enabled

TEST_UUID = "00112233445566778899AABB"
OTHER_UUID = "00112233445566778899AABC"
NO_GROUP = "000000000000"
FRESH_PREFIX = "001122334455"   # 9번: 뒤 12자리를 매번 새로 만든다(운영 단말 UUID 와 겹치지 않는 시험 대역)
WAIT_SEC = 3.0


@dataclass
class Target:
    host: str
    port: int
    tls: bool

    def client(self, username: str, password: str, client_id: str) -> aiomqtt.Client:
        ctx = ssl.create_default_context() if self.tls else None
        return aiomqtt.Client(
            hostname=self.host, port=self.port, username=username, password=password,
            identifier=client_id, tls_context=ctx, keepalive=30, timeout=10,
        )


def fingerprint(key: bytes) -> str:
    """키 지문(sha256 앞 12자). 키 자체가 아니라 같은 키인지 견주는 용도."""
    return hashlib.sha256(key).hexdigest()[:12]


async def can_connect(t: Target, username: str, password: str, client_id: str) -> tuple[bool, str]:
    try:
        async with t.client(username, password, client_id):
            return True, "접속됨"
    except aiomqtt.MqttError as exc:
        return False, str(exc)[:80]


def _granted(result: object) -> bool:
    """aiomqtt subscribe 결과 → 허가 여부(0x80 이상은 거부)."""
    codes = result if isinstance(result, (list, tuple)) else [result]
    for c in codes:
        value = getattr(c, "value", c)
        if not isinstance(value, int) or value >= 0x80:
            return False
    return True


async def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.s5_check")
    ap.add_argument("--host", default=settings.mqtt_host)
    ap.add_argument("--port", type=int, default=settings.mqtt_port)
    ap.add_argument("--tls", action="store_true", default=settings.mqtt_tls)
    ap.add_argument("--publish-all", action="store_true",
                    help="7번 all/cmd 를 실제로 발행해 수신까지 본다(전 단말에 1건 간다)")
    args = ap.parse_args(argv)
    t = Target(args.host, args.port, args.tls)
    root = settings.mqtt_topic_root

    keys = dp.parse_keys(settings.mqtt_hmac_keys)
    test_key = bytes.fromhex(dp.SPEC_TEST_KEY_HEX)
    print(f"브로커 {t.host}:{t.port} tls={t.tls}")
    for key_id, key in keys.items():
        mark = "  ← 공개 시험 키" if key == test_key else ""
        print(f"활성 키 {key_id}: 지문 {fingerprint(key)}{mark}")
    if not keys:
        print("활성 키가 없습니다 — MQTT_HMAC_KEYS 를 확인하세요")
        return 2
    real = next((k for k in keys.values() if k != test_key), None)
    key = real or test_key
    pw = dp.device_password(key, TEST_UUID)

    results: list[tuple[int, str, bool, str]] = []

    def record(no: int, what: str, ok: bool, detail: str) -> None:
        results.append((no, what, ok, detail))
        print(f"{'통과' if ok else '실패'}  {no}. {what} — {detail}")

    # 1. 공용 계정
    #    켜 둔 동안(1·2단계)은 접속돼야 하고, 끈 뒤(3단계)에는 거부돼야 한다.
    ok, d = await can_connect(t, settings.mqtt_test_username, settings.mqtt_test_password,
                              f"s5-shared-{uuidlib.uuid4().hex[:6]}")
    if settings.mqtt_test_account_enabled:
        record(1, f"공용 계정({settings.mqtt_test_username}) 접속 성공 (아직 켜 둠)", ok, d)
    else:
        record(1, f"공용 계정({settings.mqtt_test_username}) 거부 (3단계: 껐음)", not ok, d)

    # 2~4. UUID 계정
    ok, d = await can_connect(t, TEST_UUID, pw, TEST_UUID)
    record(2, "UUID + 계산한 비밀번호 접속 성공", ok, d)
    wrong = pw[:-1] + ("0" if pw[-1] != "0" else "1")
    ok, d = await can_connect(t, TEST_UUID, wrong, TEST_UUID)
    record(3, "UUID + 한 글자 틀린 비밀번호 거부", not ok, d)
    ok, d = await can_connect(t, "s5-not-a-uuid", pw, "s5-not-a-uuid")
    record(4, "UUID 가 아닌 이름 거부", not ok, d)

    # 5~7. 받는 쪽(서버 계정)에서 확인
    server = t.client(settings.mqtt_username, settings.mqtt_password or "",
                      f"s5-check-{uuidlib.uuid4().hex[:6]}")
    dev = t.client(TEST_UUID, pw, TEST_UUID)
    try:
        async with server as srv, dev as d_cli:
            got: list[str] = []

            async def collect(client: aiomqtt.Client, sink: list[str]) -> None:
                async for m in client.messages:
                    sink.append(str(m.topic))

            mine = f"{root}/device/{TEST_UUID}/event"
            other = f"{root}/device/{OTHER_UUID}/event"
            await srv.subscribe(mine, qos=1)
            await srv.subscribe(other, qos=1)
            srv_task = asyncio.create_task(collect(srv, got))

            body = json.dumps({"type": "TEST", "uuid": TEST_UUID, "note": "S-5 확인표"})
            await d_cli.publish(mine, body, qos=1)
            await d_cli.publish(other, json.dumps({"type": "TEST", "uuid": OTHER_UUID}), qos=1)
            await asyncio.sleep(WAIT_SEC)
            record(5, "자기 event 발행을 서버가 받음", mine in got, f"받은 topic {len(got)}건")
            record(6, "다른 UUID topic 발행은 서버가 받지 않음", other not in got,
                   "받지 않음" if other not in got else "받음 — ACL 확인 필요")

            # 7. 자기 cmd·config, 그룹, all/cmd 구독
            subs = {
                "cmd": f"{root}/device/{TEST_UUID}/cmd",
                "config": f"{root}/device/{TEST_UUID}/config",
                "group": f"{root}/group/+/cmd",
                "all": f"{root}/all/cmd",
            }
            granted = {}
            for name, tp in subs.items():
                granted[name] = _granted(await d_cli.subscribe(tp, qos=1))
            dev_got: list[str] = []
            dev_task = asyncio.create_task(collect(d_cli, dev_got))
            probe = json.dumps({"type": "S5_TEST", "note": "S-5 확인표 — 무시"})
            sent = {
                "cmd": subs["cmd"],
                "config": subs["config"],
                "group": f"{root}/group/{NO_GROUP}/cmd",
            }
            if args.publish_all:
                sent["all"] = subs["all"]
            for tp in sent.values():
                await srv.publish(tp, probe, qos=1, retain=False)
            await asyncio.sleep(WAIT_SEC)
            parts = []
            all_ok = True
            for name in subs:
                if name in sent:
                    ok = granted[name] and sent[name] in dev_got
                    parts.append(f"{name} {'받음' if ok else '못 받음'}")
                else:
                    ok = granted[name]
                    parts.append(f"{name} 구독 {'허가' if ok else '거부'}(발행 안 함)")
                all_ok = all_ok and ok
            record(7, "자기 cmd·config, group/+/cmd, all/cmd 구독", all_ok, ", ".join(parts))
            srv_task.cancel()
            dev_task.cancel()
    except aiomqtt.MqttError as exc:
        done = {r[0] for r in results}
        for no, what in ((5, "자기 event 발행을 서버가 받음"),
                         (6, "다른 UUID topic 발행은 서버가 받지 않음"),
                         (7, "자기 cmd·config, group/+/cmd, all/cmd 구독")):
            if no not in done:
                record(no, what, False, f"시험 접속 실패 — {str(exc)[:60]}")

    # 8. 공개 시험 키는 활성 키에 없어야 하고, 그 비밀번호로는 접속이 거부돼야 한다.
    if real is None:
        record(8, "시험 키 비밀번호 거부", False, "활성 키가 공개 시험 키뿐 — 운영 키(K1) 미설정")
    else:
        ok, d = await can_connect(t, TEST_UUID, dp.device_password(test_key, TEST_UUID), TEST_UUID)
        in_keys = any(k == test_key for k in keys.values())
        record(8, "시험 키 비밀번호 거부", (not ok) and not in_keys,
               d if not in_keys else "활성 키에 공개 시험 키가 들어 있음 — 빼야 함")

    # 9. 한 번도 쓰지 않은 UUID 를, Client ID 를 다르게 해서 접속(문제점 86번 12/24 재확인).
    #    2번은 같은 UUID 를 되풀이해 go-auth 캐시(10분)에 가려질 수 있다 — 매번 새 UUID 로 본다.
    fresh = FRESH_PREFIX + uuidlib.uuid4().hex[:12].upper()
    ok, d = await can_connect(t, fresh, dp.device_password(key, fresh), f"s5-pc-{uuidlib.uuid4().hex[:6]}")
    record(9, "처음 쓰는 UUID + 다른 Client ID 접속 성공", ok, f"{d} ({fresh})")

    # 10. 옛 규격(맨 앞 "p" 없는 32자)은 거부 — 2026-12-24 저녁 규격 변경. 새 UUID 로 본다(캐시 회피).
    fresh2 = FRESH_PREFIX + uuidlib.uuid4().hex[:12].upper()
    old_pw = dp.device_password(key, fresh2)[len(dp.PASSWORD_PREFIX):]
    ok, d = await can_connect(t, fresh2, old_pw, fresh2)
    record(10, "옛 규격 비밀번호(p 없는 32자) 거부", not ok, d)

    # 11. PC 시험 계정(3단계, 업무 문서 4.3) — 비밀번호를 넣어 둔 동안만. 접속 + iotlight/# 구독 허가.
    if pc_test_enabled():
        name = settings.mqtt_pc_test_username
        try:
            async with t.client(name, settings.mqtt_pc_test_password,
                                f"s5-pc-{uuidlib.uuid4().hex[:6]}") as pc:
                sub_ok = _granted(await pc.subscribe(f"{root}/#", qos=1))
            record(11, f"PC 시험 계정({name}) 접속 + {root}/# 구독", sub_ok,
                   "접속됨, 구독 허가" if sub_ok else "접속됨, 구독 거부")
        except aiomqtt.MqttError as exc:
            record(11, f"PC 시험 계정({name}) 접속 + {root}/# 구독", False, str(exc)[:80])
    else:
        print("정보  11. PC 시험 계정 — 만들지 않음(MQTT_PC_TEST_PASSWORD 비어 있음)")

    failed = [r for r in results if not r[2]]
    print(f"\n결과: {len(results) - len(failed)}/{len(results)} 통과")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
