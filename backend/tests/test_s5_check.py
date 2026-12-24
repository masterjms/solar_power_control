"""S-5 확인 도구의 순수 부분 — 키 지문, SUBACK 판정."""

from __future__ import annotations

from app.core import device_password as dp
from app.s5_check import _granted, fingerprint


def test_fingerprint_is_short_and_not_the_key():
    key = bytes.fromhex(dp.SPEC_TEST_KEY_HEX)
    fp = fingerprint(key)
    assert len(fp) == 12
    assert fp not in dp.SPEC_TEST_KEY_HEX


def test_granted_reads_suback_codes():
    assert _granted([1])
    assert _granted((0, 1))
    assert not _granted([0x80])
    assert not _granted([1, 0x87])


def test_spec_vectors_still_hold():
    """업무 문서 2장의 공개 시험 벡터(단말 C 코드와 같은 값)."""
    key = bytes.fromhex(dp.SPEC_TEST_KEY_HEX)
    assert dp.device_password(key, "20363930594D50170004003A") == "p70e8a87fba4a997f7c24d1f98300753a"
    assert dp.device_password(key, "00112233445566778899AABB") == "p13f271bab5a9de23c3577ced778a46b9"
