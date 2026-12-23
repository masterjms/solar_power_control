// 백엔드 REST 호출. docs/05_API.md (2026-09-26 개정 + 2026-09-27 "5차 API") 기준. fetch 만 쓴다.

export interface ApiError {
  code: string;
  message: string;
  detail?: unknown;
}

export class ApiErrorException extends Error {
  status: number;
  err: ApiError;
  constructor(status: number, err: ApiError) {
    super(`${err.code}: ${err.message}`);
    this.status = status;
    this.err = err;
  }
}

export interface Telemetry {
  received_at?: string;
  ts_device?: string;
  ts?: string;
  sq?: number;
  fw?: string;
  ss?: number;
  cv?: number;
  er?: number;
  on?: number;
  md?: number;
  pw?: number[];
  bv?: number;
  bi?: number;
  sc?: number;
  pp?: number;
  li?: number;
  cs?: number;
  /** 일일 전력량 kWh×100 — 금일 발전·사용, 전일 발전·사용(단말 빌드 2026-10-01-1, 문제점 23번). 옛 펌웨어는 없음. */
  eg?: number | null;
  eu?: number | null;
  yg?: number | null;
  yu?: number | null;
  /** 수위 단계(0 낮음, 1~5, 6 높음, 9 센서 이상)·센서에서 물까지 거리 mm — DMX 점등 중 수위 값이 있을 때만(문제점 85번). */
  ws?: number;
  wd?: number;
}

export type DeviceState = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED" | "RETIRED";
export const STATES: DeviceState[] = ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED", "RETIRED"];

/** DeviceOut = device 컬럼 전부(docs/03) + 계산 필드(docs/05). */
export interface Device {
  uuid: string;
  state: DeviceState;
  state_reason: string | null;
  state_changed_at: string | null;
  register_ack_at: string | null;
  fw: string | null;
  device_model: string | null;
  modem_model: string | null;
  imei: string | null;
  iccid: string | null;
  msisdn: string | null;
  cv_device: number | null;
  ss_device: number | null;
  ti_device: number | null;
  ka_device: number | null;
  cv_server: number;
  profile_id: number;
  profile_name: string | null;
  ti_override: number | null;
  ka_override: number | null;
  ti_effective: number;
  ka_effective: number;
  lat: number | null;
  lon: number | null;
  site: string | null;
  address: string | null;
  bjd_code: string | null;
  grp: string | null;
  last_register_at: string | null;
  last_telemetry_at: string | null;
  last_seen_at: string | null;
  last_sq: number | null;
  last_telemetry: Telemetry | null;
  online: boolean;
  online_changed_at: string | null;
  offline_at: string | null;
  lost_count: number;
  reboot_count: number;
  config_sent_at: string | null;
  created_at: string;
  updated_at: string;
  // 계산 필드
  config_pending: boolean;
  config_mismatch: boolean;
  is_online: boolean;
  // 5차 (docs/05 "단말 배정")
  node_id: number | null;
  node_name: string | null;
  node_path: string | null; // "경기도 > 안양시 만안구 > 안양동"
  override_act: CmdAct | null;
  override_level: string | null;
  override_seq: number | null;
  override_until: string | null;
  remote_active: boolean; // last_telemetry.md == 2 AND override_until > now
  remote_remaining_sec: number | null;
  /** 채널별 원격(F/W 2026-09-27-9, "채널마다 마지막 명령 하나"). "1" 주등, "2" 입간판. 끝난 채널은 없다. */
  override_ch?: Record<string, { act: CmdAct; seq: number; level: string; remaining_sec: number }>;
  // S-23 (docs/05 "단말 설정 API"): device_settings.sync, 없으면 "unknown"
  settings_sync?: SettingsSync;
}

/** GET /api/devices/map — 좌표가 있는 단말만. */
export interface MapPoint {
  uuid: string;
  site: string | null;
  lat: number;
  lon: number;
  state: DeviceState;
  is_online: boolean;
  on: number | null;
  /** 점등 중(주등·입간판 중 하나라도). Telemetry 없으면 null. 오프라인이면 마지막 값 */
  lit?: boolean | null;
  /** 마지막 배터리 전압 x100 V. 오프라인이어도 마지막 값 */
  bv?: number | null;
  /** 마지막 배터리 잔량 %(문제점 55번) */
  sc?: number | null;
  node_name: string | null;
}

/** GET /api/devices/energy — 오늘 발전량·사용량. 단말이 보낸 eg·eu(문제점 23번), 옛 펌웨어만 서버 계산. */
export interface EnergyToday {
  samples: number;
  /** 모르면 null(화면 공백). */
  gen_wh: number | null;
  use_wh: number | null;
  co2_g: number | null;
  /** MPPT 무응답 — 화면은 "값 없음". */
  no_value?: boolean;
  source?: "device" | "server";
}

/** GET /api/ui-config */
export interface UiConfig {
  kakao_js_key: string | null;
  ghg_kg_per_kwh: number;
  /** 원격 명령 응답 기다리는 시간(초)·보내는 횟수 — 서버 설정(문제점 14번). */
  command_wait_sec?: number;
  command_attempts?: number;
}

export interface ServerSettingItem {
  key: string;
  label: string;
  help: string;
  unit: string;
  min: number;
  max: number;
  default: number;
  value: number;
  /** 저장값 = 표시값 × scale (소수 항목). */
  scale: number;
  /** int | date(YYYYMMDD 정수, 0 = 없음). */
  kind: "int" | "date";
  updated_by: string | null;
  updated_at: string | null;
}
export interface ServerSettings {
  groups: { id: string; title: string; items: ServerSettingItem[] }[];
}

/** GET /api/energy/summary — 대시보드 발전·사용 그래프와 합계(문제점 29번). Wh 단위. */
export interface EnergySummary {
  period: "7d" | "30d" | "12m";
  since: string | null;
  from: string;
  today: string;
  days: { day: string; gen_wh: number; use_wh: number; est_gen_wh: number; devices: number; today: boolean }[];
  now: { gen_wh: number; use_wh: number; reported: number; no_report: number; mppt_offline: number; total_devices: number };
  total: { gen_wh: number; use_wh: number; co2_kg: number };
  ghg_kg_per_kwh: number;
}

export interface DeviceCounts {
  PENDING: number;
  ACTIVE: number;
  SUSPENDED: number;
  REJECTED: number;
  RETIRED: number;
  online: number;
  /** 켜져 있는(온라인) 승인 대기 — 등록·승인 목록·메뉴 숫자(문제점 45번) */
  PENDING_ONLINE?: number;
}

export interface DeviceList {
  items: Device[];
  total: number;
  page: number;
  size: number;
  counts: DeviceCounts;
}

export interface DeviceEvent {
  id: number;
  kind: string;
  payload: unknown;
  received_at: string;
}

export interface Health {
  ok: boolean;
  mqtt_connected: boolean;
  db_ok: boolean;
  buffer_pending: number;
  register_queue: number;
  telemetry_dropped: number;
  flush_failures: number;
  broker_log_tail: boolean;
  hmac_keys: string[];
  test_account_enabled: boolean;
  env: string;
}

export interface Profile {
  id: number;
  name: string;
  ti: number;
  ka: number;
  device_count: number;
}

export interface ProfilePatchRes extends Profile {
  bumped_devices?: number;
}

export interface StatePatchBody {
  state: DeviceState;
  site?: string;
  reason?: string | null;
  node_id?: number; // 5차: ACTIVE 로 갈 때 말단 배정(APPROVE_REQUIRES_NODE)
}

export interface StatePatchRes {
  uuid: string;
  state: DeviceState;
  site: string | null;
  published: boolean;
  register_ack: unknown;
}

export interface ConfigPatchBody {
  profile_id?: number;
  ti_override?: number | null;
  ka_override?: number | null;
  lat?: number | null;
  lon?: number | null;
  site?: string;
  address?: string | null;
  bjd_code?: string | null;
  node_id?: number | null; // 5차: 말단만(NODE_NOT_LEAF). null = 배정 해제
}

export interface ConfigPatchRes {
  uuid: string;
  cv_server: number;
  ti_effective: number;
  ka_effective: number;
  lat: number | null;
  lon: number | null;
  site: string | null;
  published: boolean;
  reason?: string; // published=false 일 때 "NOT_ACTIVE" 등
  payload: unknown;
  register_ack_republished?: boolean;
}

// ---------------- 5차: 권한 · 법정동 트리 · 명령 ----------------

/** super_admin 최고관리자 · region_admin 지역관리자 · guest 게스트 · admin 옛 .env 관리자(전 지역) — ADR-013 */
export type Role = "super_admin" | "admin" | "region_admin" | "guest";
export interface Me {
  user: string;
  role: Role;
  /** env(.env 계정) · db(화면에서 만든 계정) · dev */
  source?: "env" | "db" | "dev";
  /** 맡은 시·도(트리 최상위 id). null = 전 지역 */
  region_ids?: number[] | null;
  regions?: string[];
  expires_at?: string | null;
  can_change_password?: boolean;
  /** 비밀번호를 바꿔야 함(관리자가 정한 것·90일 지남, 문제점 54번) — 화면이 닫을 수 없는 바꾸기 창을 띄운다 */
  must_change_password?: boolean;
  password_reason?: string | null;
  password_rule?: string;
  /** 무동작 자동 로그아웃(분, 0 = 끔) */
  idle_logout_min?: number;
}

/** GET /api/accounts 한 줄(문제점 21번). */
export interface Account {
  id: number | null;
  username: string;
  role: Role;
  role_label: string;
  region_ids: number[] | null;
  regions: string[];
  expires_at: string | null;
  expired: boolean;
  expiring: boolean;
  disabled: boolean;
  created_by: string | null;
  created_at: string | null;
  last_login_at: string | null;
  source: "env" | "db";
  /** 연속 실패 잠금이면 풀리는 시각(문제점 54번) */
  locked_until?: string | null;
  must_change_password?: boolean;
  password_expired?: boolean;
}
export interface AccountList {
  items: Account[];
  regions: { id: number; name: string }[];
  max_super: number;
  super_count: number;
  expiry_choices: string[];
}
export interface LoginRecord { at: string; username: string; ok: boolean; reason: string; ip: string | null }

/** 쪽 나눈 목록 공통 모양(문제점 39번). */
export interface Paged<T> { items: T[]; total: number; page: number; size: number }

/** GET /api/activity — 대시보드 최근 활동(문제점 30·34번). */
export interface ActivityItem {
  at: string;
  cat: "alarm" | "device" | "control" | "admin";
  kind: string;
  uuid: string | null;
  site: string | null;
  region: string | null;
  text: string;
  by?: string | null;
  severity?: string;
  seq?: number;
  job_id?: number;
}
export interface ActivityPage { items: ActivityItem[]; total: number; page: number; size: number; max_rows: number; cats: string[] }

/** GET /api/system/status — 서버 상태(문제점 31번). */
export interface SystemStatus {
  at: string;
  broker: { backend_connected: boolean; port_1883: boolean; port_8883: boolean; devices_online: number;
    devices_broker_connected: number; devices_active: number; log_tail: boolean };
  db: { ok: boolean; size_bytes: number | null; tables: { name: string; bytes: number }[]; disk_total_bytes: number;
    disk_free_bytes: number; disk_used_pct: number | null; disk_warn: boolean; last_rollup_at: string | null;
    last_rollup_day: string | null; last_purge_at: string | null; telemetry_months: number };
  processing: { buffer_pending: number; register_queue: number; telemetry_dropped: number; flush_failures: number;
    commands_open: number; deploy_open: number; mqtt_reconnects: number };
  security: { hmac_keys: string[]; test_account_enabled: boolean; login_failures_24h: number; accounts_expiring_7d: number };
  server: { version: string; started_at: string; uptime_sec: number; env: string };
}

export type RegionLevel = "sido" | "sigungu" | "dong";
/** GET /api/regions 평면 목록 한 줄. 말단(dong)만 bjd_code·grp 를 가진다. */
export interface Region {
  id: number;
  parent_id: number | null;
  level: RegionLevel;
  name: string;
  bjd_code: string | null;
  grp: string | null;
  lat: number | null;
  lon: number | null;
  device_count: number; // 자신 포함 하위 전체
  active_count: number;
}

/** GET /api/geo/search 결과 한 줄(카카오 로컬 프록시). */
export interface GeoResult {
  address_name: string;
  bjd_code: string;
  sido: string;
  sigungu: string;
  dong: string;
  lat: number | null;
  lon: number | null;
}

/** POST /api/regions/from-address 본문 — 검색어 / 고른 결과 / (dev) 직접 입력. */
export type FromAddressBody =
  | { query: string }
  | { pick: GeoResult }
  | { sido: string; sigungu: string; dong: string; bjd_code: string; lat?: number; lon?: number };

export type CmdAct = "on" | "off" | "pwm" | "auto";
export type DurPreset = "30m" | "1h" | "3h" | "tonight";
export type TargetKind = "device" | "node" | "all";

export interface CommandTargetRef {
  kind: TargetKind;
  id: string | null; // device = uuid, node = region id(문자열), all = null
}

export interface CommandBody {
  target: CommandTargetRef;
  act: CmdAct;
  ch: number[];
  pwm?: number[];
  dur?: number | null;
  dur_preset?: DurPreset | null;
  exp?: number;
}

export interface CommandPreview {
  expected: number;
  online: number;
  offline: number;
  low_battery: number;
  not_active: number;
  topics: string[];
  dur: number | null;
  payload: Record<string, unknown>;
}

export interface CommandCreated {
  seq: number;
  target: { kind: TargetKind; id: string | null; label: string };
  topics: string[];
  payload: Record<string, unknown>;
  /** 실제로 보내고 응답을 기다리는 대수(온라인) */
  expected: number;
  /** 오프라인이라 보내지 않은 대수 */
  offline?: number;
  sent_at: string;
  created_by: string;
}

/** OFFLINE = 보낼 때 오프라인이라 안 보냄 · NO_RESPONSE = 보냈지만 시간 안에 응답 없음(실패) — 문제점 14번 */
export type AckStatus = "OK" | "LOCAL" | "EXPIRED" | "BAD" | "STATE" | "pending" | "NO_RESPONSE" | "OFFLINE";
export const ACK_STATUSES: AckStatus[] = ["OK", "LOCAL", "EXPIRED", "BAD", "STATE", "pending", "NO_RESPONSE", "OFFLINE"];

export interface CommandSummary {
  seq: number;
  created_by: string;
  target_kind: TargetKind;
  target_id: string | null;
  target_label: string | null;
  act: CmdAct;
  ch: number[] | null;
  pwm: number[] | null;
  dur: number | null;
  sent_at: string;
  finished_at: string | null;
  result: string | null; // OK / PARTIAL / TIMEOUT, 진행 중이면 null
  expected_count: number;
  counts: Partial<Record<AckStatus, number>>;
}

export interface CommandTargetRow {
  uuid: string;
  site: string | null;
  node_name: string | null;
  status: AckStatus;
  attempts: number;
  last_sent_at: string | null;
  acked_at: string | null;
  is_online: boolean;
}

export interface CommandDetail extends CommandSummary {
  targets: CommandTargetRow[];
}

// ---------------- S-23: 단말 운전 설정 (docs/05 "단말 설정 API", ADR-007) ----------------

export type SettingsSync = "unknown" | "synced" | "writing" | "local_saved" | "device_changed";

/** ui_items.json 의 항목 한 개. value = 단말 정수, 화면값 = value / scale. */
export interface SettingsItem {
  key: string;
  label: string;
  unit: string;
  scale: number;
  min: number;
  max: number;
  default: number;
  widget: string; // spin | slider | time_h | time_m | decimal2 … (모르는 것은 spin 으로)
  help: string;
}
export interface SettingsGroup {
  id: string;
  title: string;
  items: SettingsItem[];
}
export interface SettingsRule {
  id: string;
  text: string;
  why: string;
}
export interface YearTableInput {
  key: string;
  label: string;
  type: string;
  unit?: string;
  min?: number;
  max?: number;
  default?: number;
  max_bytes_utf8?: number;
  help: string;
}
/** GET /api/settings/schema = docs/spec/settings/ui_items.json 그대로. */
export interface SettingsSchema {
  version: string;
  note?: string;
  groups: SettingsGroup[];
  rules: SettingsRule[];
  calc: { id: string; text: string; keys: string[] };
  year_table: { inputs: YearTableInput[]; preview?: string; origin_display?: string; calc?: string };
}

/** 단말 표 조건(SETTINGS tbl) + 서버가 같은 조건으로 계산한 CRC. */
export interface SettingsTbl {
  region: string;
  lat_e6: number;
  lon_e6: number;
  on: number;
  off: number;
  src: number; // 0 펌웨어 기본 표 / 1 PC 도구 / 2 서버
  ss: number;
  crc: string;
  crc_expected: string | null;
  matches: boolean | null;
}

export interface SettingsPending {
  kind: "SETTINGS_GET" | "SETTINGS_SET";
  seq: number;
  sent_at: string;
  attempts: number;
}

export interface SettingsDiff {
  key: string;
  db: number | null;
  device: number | null;
}

export interface DeviceSettings {
  uuid: string;
  sync: SettingsSync;
  read_at: string | null;
  values: Record<string, number> | null;
  sh_db: string | null;
  sh_device: string | null;
  tbl: SettingsTbl | null;
  dev: { dip: number; bat: number } | null;
  ss_known: number | null;
  ss_telemetry: number | null;
  report: Record<string, number> | null;
  diff: SettingsDiff[];
  pending: SettingsPending | null;
  last_result: string | null;
  last_result_at: string | null;
}

/** PUT 본문. tbl 은 표를 바꿀 때만(lat/lon 은 실수, 서버가 round(x*1e6)). */
export interface SettingsTblIn {
  region: string;
  lat: number;
  lon: number;
  on: number;
  off: number;
}
export interface SettingsPutBody {
  values: Record<string, number>;
  tbl: SettingsTblIn | null;
}
export interface SettingsSent {
  seq: number;
  sent_at: string;
  sh_expected?: string;
  payload_bytes?: number;
}
export interface SettingsHistoryRow {
  changed_at: string;
  by: string;
  key: string;
  old: number | string | null;
  new: number | string | null;
  note: string | null;
}
export interface SchedulePreviewRow {
  month: number;
  day: number;
  on: string;
  off: string;
  hours: number;
}
export interface SchedulePreview {
  crc: string;
  lat_e6: number;
  lon_e6: number;
  rows: SchedulePreviewRow[];
}

// ── S-24 알람 (ADR-009) ──────────────────────────────────────────────────
export type AlarmTab = "fault" | "comm" | "pending" | "config" | "local";
export type AlarmSeverity = "warn" | "caution" | "info";
export interface Alarm {
  id: number;
  uuid: string;
  kind: string;
  label: string;
  tab: AlarmTab | null;
  severity: AlarmSeverity;
  first_seen_at: string;
  opened_at: string | null;
  last_seen_at: string;
  closed_at: string | null;
  duration_sec: number;
  value: Record<string, unknown> | null;
  /** 관리자가 확인한 시각·계정(문제점 81번) — 확인한 알람은 왼쪽 메뉴·탭 숫자에서 빠진다 */
  acked_at?: string | null;
  acked_by?: string | null;
  site: string | null;
  address: string | null;
  node_path: string | null;
  state: DeviceState | null;
}
export interface AlarmPage {
  items: Alarm[];
  total: number;
  page: number;
  size: number;
  counts: Record<AlarmTab | "all", number>;
}

// ── S-25 스케줄 배포 (ADR-010) ───────────────────────────────────────────
export interface ScheduleProfile {
  id: number;
  name: string;
  version: number;
  region: string;
  lat_e6: number;
  lon_e6: number;
  on: number;
  off: number;
  crc: string;
  values: Record<string, number>;
  address: string | null;
  updated_at: string;
  updated_by: string | null;
  assigned_nodes: number;
  assigned_devices: number;
  targets: number;
  applied: number;
}
export interface ScheduleProfileIn {
  name: string;
  region: string;
  lat: number;
  lon: number;
  on: number;
  off: number;
  values: Record<string, number>;
  address?: string | null;
}
export interface ScheduleAssign {
  id: number;
  node_id: number | null;
  uuid: string | null;
  profile_id: number;
  profile_name: string;
  label: string | null;
  assigned_at: string;
  assigned_by: string | null;
}
export interface DeviceSchedule {
  uuid: string;
  site: string | null;
  state: DeviceState;
  is_online: boolean;
  node_path: string | null;
  profile_id: number | null;
  profile_name: string | null;
  profile_version: number | null;
  profile_crc: string | null;
  source: string | null;
  applied_profile_id: number | null;
  applied_version: number | null;
  applied_crc: string | null;
  applied_at: string | null;
  device_crc: string | null;
  device_region: string | null;
  device_src: number | null;
  applied_ok: boolean;
  deploy_status: string | null;
  deploy_job_id: number | null;
  dip4: boolean | null;
  today_on: string | null;
  today_off: string | null;
}
export interface DeployItem {
  uuid: string;
  site: string | null;
  is_online: boolean;
  status: string;
  rounds: number;
  sent_at: string | null;
  acked_at: string | null;
  detail: string | null;
}
export interface DeployJob {
  id: number;
  profile_id: number | null;
  profile_name: string;
  profile_version: number;
  crc: string;
  scope_kind: "profile" | "node" | "device";
  scope_id: string | null;
  scope_label: string | null;
  total: number;
  created_by: string | null;
  created_at: string;
  finished_at: string | null;
  cancelled_at: string | null;
  counts: Record<string, number>;
  items: DeployItem[] | null;
}

/** 401 을 받으면 발생 — main.tsx 의 AuthGate 가 로그인 화면으로 바꾼다. */
export const AUTH_EVENT = "iotl-auth-required";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    // 로그인이 없거나 끝남(nginx auth_request 401, 문제점 16번) → 로그인 화면으로. 로그인 요청 자체의 실패는 제외.
    if (res.status === 401 && !url.startsWith("/api/auth/")) window.dispatchEvent(new Event(AUTH_EVENT));
    const e = (body as { error?: ApiError } | null)?.error;
    throw new ApiErrorException(
      res.status,
      e ?? { code: `HTTP_${res.status}`, message: text || res.statusText },
    );
  }
  return body as T;
}

function json(method: string, data?: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  };
}

export const api = {
  // 시스템
  health: () => request<Health>("/health"),
  metrics: () => request<Record<string, unknown>>("/api/metrics"),

  // 프로필
  listProfiles: () => request<Profile[]>("/api/profiles"),
  createProfile: (body: { name: string; ti: number; ka: number }) =>
    request<Profile>("/api/profiles", json("POST", body)),
  patchProfile: (id: number, body: { name?: string; ti?: number; ka?: number }) =>
    request<ProfilePatchRes>(`/api/profiles/${id}`, json("PATCH", body)),
  deleteProfile: (id: number) => request<unknown>(`/api/profiles/${id}`, json("DELETE")),

  // 단말
  listDevices: (p: {
    page?: number; size?: number; state?: string; online?: string; q?: string;
    node_id?: number; remote?: boolean;
  }) => {
    const q = new URLSearchParams();
    if (p.page) q.set("page", String(p.page));
    if (p.size) q.set("size", String(p.size));
    if (p.state) q.set("state", p.state);
    if (p.online) q.set("online", p.online);
    if (p.q) q.set("q", p.q);
    if (p.node_id !== undefined) q.set("node_id", String(p.node_id));
    if (p.remote) q.set("remote", "true");
    return request<DeviceList>(`/api/devices?${q}`);
  },
  getDevice: (uuid: string) => request<Device>(`/api/devices/${uuid}`),
  mapPoints: (state?: string) =>
    request<MapPoint[]>(`/api/devices/map${state ? `?state=${encodeURIComponent(state)}` : ""}`),
  energyToday: (uuids: string[]) => {
    const q = new URLSearchParams();
    uuids.forEach((u) => q.append("uuid", u));
    return uuids.length ? request<Record<string, EnergyToday>>(`/api/devices/energy?${q}`) : Promise.resolve({});
  },
  telemetry: (uuid: string, limit = 50) =>
    request<Telemetry[]>(`/api/devices/${uuid}/telemetry?limit=${limit}`),
  events: (uuid: string, limit = 50, kind?: string) =>
    request<DeviceEvent[]>(
      `/api/devices/${uuid}/events?limit=${limit}${kind ? `&kind=${kind}` : ""}`,
    ),
  patchState: (uuid: string, body: StatePatchBody) =>
    request<StatePatchRes>(`/api/devices/${uuid}/state`, json("PATCH", body)),
  republishRegisterAck: (uuid: string) =>
    request<unknown>(`/api/devices/${uuid}/register-ack`, json("POST")),
  patchConfig: (uuid: string, body: ConfigPatchBody) =>
    request<ConfigPatchRes>(`/api/devices/${uuid}/config`, json("PATCH", body)),
  ping: (uuid: string) => request<{ uuid: string; seq: number }>(`/api/devices/${uuid}/ping`, json("POST")),
  deleteDevice: (uuid: string) => request<unknown>(`/api/devices/${uuid}`, json("DELETE")),

  // 5차: 권한
  me: () => request<Me>("/api/me"),
  // 계정(문제점 21번)
  accounts: () => request<AccountList>("/api/accounts"),
  createAccount: (body: { username: string; password: string; role: Role; region_ids: number[] | null; expires: string }) =>
    request<Account>("/api/accounts", json("POST", body)),
  patchAccount: (id: number, body: { role?: Role; region_ids?: number[] | null; expires?: string; disabled?: boolean }) =>
    request<Account>(`/api/accounts/${id}`, json("PATCH", body)),
  resetPassword: (id: number, password: string) => request<{ ok: boolean }>(`/api/accounts/${id}/password`, json("POST", { password })),
  deleteAccount: (id: number) => request<{ deleted: string }>(`/api/accounts/${id}`, json("DELETE")),
  loginLog: (p: { page: number; size: number }) => request<Paged<LoginRecord>>(`/api/accounts/logins?page=${p.page}&size=${p.size}`),
  // OTA 관리(문제점 56번, 최고관리자)
  otaOverview: () => request<OtaOverview>("/api/ota/overview"),
  otaPackages: () => request<OtaPackage[]>("/api/ota/packages"),
  otaUpload: (file: File, version: string, note: string) => {
    const f = new FormData();
    f.append("file", file);
    f.append("version", version);
    f.append("note", note);
    return request<OtaPackage>("/api/ota/packages", { method: "POST", body: f });
  },
  otaDeletePackage: (id: number) => request<{ deleted: number }>(`/api/ota/packages/${id}`, json("DELETE")),
  otaDevices: (p: { node_id?: number; uuid?: string }) => {
    const q = new URLSearchParams();
    if (p.node_id !== undefined) q.set("node_id", String(p.node_id));
    if (p.uuid) q.set("uuid", p.uuid);
    return request<{ items: OtaDevice[] }>(`/api/ota/devices?${q}`);
  },
  otaCreateJob: (body: { package_id: number; kind: "device" | "node"; id: string }) =>
    request<OtaJobCreated>("/api/ota/jobs", json("POST", body)),
  otaJobs: (page = 1, size = 20) => request<{ items: OtaJob[]; total: number; page: number; size: number }>(`/api/ota/jobs?page=${page}&size=${size}`),
  otaJob: (id: number) => request<OtaJob & { items: OtaItem[] }>(`/api/ota/jobs/${id}`),
  otaCancel: (id: number) => request<{ cancelled: number }>(`/api/ota/jobs/${id}/cancel`, json("POST")),
  otaRetry: (id: number) => request<OtaJobCreated>(`/api/ota/jobs/${id}/retry`, json("POST")),
  checkUsername: (username: string) =>
    request<{ ok: boolean; reason: string | null }>(`/api/accounts/check?username=${encodeURIComponent(username)}`),
  unlockAccount: (username: string) => request<{ ok: boolean }>("/api/accounts/unlock", json("POST", { username })),
  changeMyPassword: (old: string, nw: string) => request<{ ok: boolean }>("/api/accounts/me/password", json("POST", { old, new: nw })),
  systemStatus: () => request<SystemStatus>("/api/system/status"),
  activity: (p: { page: number; size: number; cat?: string; q?: string }) => {
    const qs = new URLSearchParams({ page: String(p.page), size: String(p.size) });
    if (p.cat) qs.set("cat", p.cat);
    if (p.q) qs.set("q", p.q);
    return request<ActivityPage>(`/api/activity?${qs}`);
  },
  pendingSearch: (suffix: string) => request<{ count: number; uuid: string | null }>(`/api/devices/pending-search?suffix=${encodeURIComponent(suffix)}`),
  login: (user: string, password: string, remember = true) => request<{ user: string }>("/api/auth/login", json("POST", { user, password, remember })),
  /** idle = 무동작 자동 로그아웃(로그인 기록에 따로 남는다, 문제점 72번) */
  logout: (idle = false) => request<{ ok: boolean }>(`/api/auth/logout${idle ? "?idle=true" : ""}`, json("POST")),
  ackAlarm: (id: number) => request<Alarm>(`/api/alarms/${id}/ack`, json("POST")),
  uiConfig: () => request<UiConfig>("/api/ui-config"),
  serverSettings: () => request<ServerSettings>("/api/server-settings"),
  putServerSettings: (values: Record<string, number>) =>
    request<ServerSettings>("/api/server-settings", json("PUT", { values })),
  energySummary: (period: EnergySummary["period"], nodeId?: number | null) =>
    request<EnergySummary>(`/api/energy/summary?${new URLSearchParams({ period, ...(nodeId ? { node_id: String(nodeId) } : {}) })}`),
  energyReset: () => request<{ since: string; daily_rows_deleted: number; devices_zeroed: number }>("/api/energy/reset", json("POST")),

  // 5차: 법정동 트리
  listRegions: () => request<Region[]>("/api/regions"),
  geoSearch: (query: string) =>
    request<GeoResult[]>(`/api/geo/search?${new URLSearchParams({ query })}`),
  geoReverse: (lat: number, lon: number) =>
    request<GeoResult | null>(`/api/geo/reverse?${new URLSearchParams({ lat: String(lat), lon: String(lon) })}`),
  createRegionFromAddress: (body: FromAddressBody) =>
    request<Region>("/api/regions/from-address", json("POST", body)),
  patchRegion: (id: number, body: { name: string }) =>
    request<Region>(`/api/regions/${id}`, json("PATCH", body)),
  deleteRegion: (id: number) => request<unknown>(`/api/regions/${id}`, json("DELETE")),

  // 5차: 명령
  previewCommand: (body: CommandBody) =>
    request<CommandPreview>("/api/commands/preview", json("POST", body)),
  createCommand: (body: CommandBody) => request<CommandCreated>("/api/commands", json("POST", body)),
  listCommands: (p: { limit?: number; uuid?: string; node_id?: number } = {}) => {
    const q = new URLSearchParams();
    q.set("limit", String(p.limit ?? 50));
    if (p.uuid) q.set("uuid", p.uuid);
    if (p.node_id !== undefined) q.set("node_id", String(p.node_id));
    return request<CommandSummary[]>(`/api/commands?${q}`);
  },
  /** 명령 이력 한 쪽(문제점 39번). */
  commandPage: (p: { page: number; size: number; uuid?: string; node_id?: number }) => {
    const q = new URLSearchParams({ page: String(p.page), size: String(p.size) });
    if (p.uuid) q.set("uuid", p.uuid);
    if (p.node_id !== undefined) q.set("node_id", String(p.node_id));
    return request<Paged<CommandSummary>>(`/api/commands?${q}`);
  },
  getCommand: (seq: number) => request<CommandDetail>(`/api/commands/${seq}`),
  retryCommand: (seq: number, uuids: string[] | null = null) =>
    request<{ resent: number }>(`/api/commands/${seq}/retry`, json("POST", { uuids })),

  // S-23: 단말 운전 설정
  settingsSchema: () => request<SettingsSchema>("/api/settings/schema"),
  getSettings: (uuid: string) => request<DeviceSettings>(`/api/devices/${uuid}/settings`),
  readSettings: (uuid: string) => request<SettingsSent>(`/api/devices/${uuid}/settings/read`, json("POST")),
  putSettings: (uuid: string, body: SettingsPutBody) =>
    request<SettingsSent>(`/api/devices/${uuid}/settings`, json("PUT", body)),
  acceptSettings: (uuid: string) => request<unknown>(`/api/devices/${uuid}/settings/accept`, json("POST")),
  revertSettings: (uuid: string) => request<SettingsSent>(`/api/devices/${uuid}/settings/revert`, json("POST")),
  settingsHistory: (uuid: string, limit = 100) =>
    request<SettingsHistoryRow[]>(`/api/devices/${uuid}/settings/history?limit=${limit}`),
  schedulePreview: (p: { lat: number; lon: number; on: number; off: number }) =>
    request<SchedulePreview>(`/api/schedule/preview?${new URLSearchParams({
      lat: String(p.lat), lon: String(p.lon), on: String(p.on), off: String(p.off),
    })}`),

  // S-24 알람
  alarms: (p: { status?: "open" | "closed"; tab?: string; q?: string; page?: number; size?: number; acked?: boolean }) => {
    const q = new URLSearchParams();
    if (p.status) q.set("status", p.status);
    if (p.tab) q.set("tab", p.tab);
    if (p.q) q.set("q", p.q);
    if (p.acked !== undefined) q.set("acked", String(p.acked));
    if (p.page) q.set("page", String(p.page));
    if (p.size) q.set("size", String(p.size));
    return request<AlarmPage>(`/api/alarms?${q}`);
  },
  deviceAlarms: (uuid: string, limit = 30) => request<Alarm[]>(`/api/devices/${uuid}/alarms?limit=${limit}`),
  /** 단말 상세 목록 한 쪽(문제점 50번) — 알람(열린 것 먼저)·최근 보고·이벤트. */
  deviceAlarmPage: (uuid: string, page: number, size: number) =>
    request<Paged<Alarm>>(`/api/devices/${uuid}/alarms?page=${page}&size=${size}`),
  telemetryPage: (uuid: string, page: number, size: number) =>
    request<Paged<Telemetry>>(`/api/devices/${uuid}/telemetry?page=${page}&size=${size}`),
  eventPage: (uuid: string, page: number, size: number) =>
    request<Paged<DeviceEvent>>(`/api/devices/${uuid}/events?page=${page}&size=${size}`),

  // S-25 스케줄 배포
  scheduleKeys: () => request<{ keys: string[]; defaults: Record<string, number> }>("/api/schedule/profile-keys"),
  scheduleProfiles: () => request<ScheduleProfile[]>("/api/schedule/profiles"),
  createScheduleProfile: (body: ScheduleProfileIn) =>
    request<ScheduleProfile>("/api/schedule/profiles", json("POST", body)),
  patchScheduleProfile: (id: number, body: Partial<ScheduleProfileIn>) =>
    request<ScheduleProfile>(`/api/schedule/profiles/${id}`, json("PATCH", body)),
  deleteScheduleProfile: (id: number) => request<unknown>(`/api/schedule/profiles/${id}`, json("DELETE")),
  scheduleAssigns: () => request<ScheduleAssign[]>("/api/schedule/assign"),
  setScheduleAssign: (body: { node_id?: number; uuid?: string; profile_id: number | null }) =>
    request<unknown>("/api/schedule/assign", json("PUT", body)),
  scheduleDevices: (p: { node_id?: number; profile_id?: number; q?: string; page?: number; size?: number }) => {
    const q = new URLSearchParams();
    if (p.node_id !== undefined) q.set("node_id", String(p.node_id));
    if (p.profile_id !== undefined) q.set("profile_id", String(p.profile_id));
    if (p.q) q.set("q", p.q);
    q.set("page", String(p.page ?? 1));
    q.set("size", String(p.size ?? 200));
    return request<{ items: DeviceSchedule[]; total: number; page: number; size: number }>(`/api/schedule/devices?${q}`);
  },
  deviceSchedule: (uuid: string) => request<DeviceSchedule>(`/api/devices/${uuid}/schedule`),
  createDeploy: (body: { profile_id: number; scope: "profile" | "node" | "device"; scope_id?: string | null }) =>
    request<DeployJob>("/api/schedule/deploy", json("POST", body)),
  deployJobs: (p: { limit?: number; profile_id?: number; uuid?: string } = {}) => {
    const q = new URLSearchParams();
    q.set("limit", String(p.limit ?? 30));
    if (p.profile_id !== undefined) q.set("profile_id", String(p.profile_id));
    if (p.uuid) q.set("uuid", p.uuid);
    return request<DeployJob[]>(`/api/schedule/deploy?${q}`);
  },
  /** 보낸 기록 한 쪽(문제점 39번). */
  deployJobPage: (p: { page: number; size: number }) =>
    request<Paged<DeployJob>>(`/api/schedule/deploy?page=${p.page}&size=${p.size}`),
  deployJob: (id: number) => request<DeployJob>(`/api/schedule/deploy/${id}`),
  retryDeploy: (id: number, uuids: string[] | null = null) =>
    request<{ retried: number; skipped: number }>(`/api/schedule/deploy/${id}/retry`, json("POST", { uuids })),
  cancelDeploy: (id: number) => request<DeployJob>(`/api/schedule/deploy/${id}/cancel`, json("POST")),
};

/** 5차 에러 코드 → 화면에 먼저 보일 한 줄(docs/05 "에러 코드 추가"). */
const ERROR_HINT: Record<string, string> = {
  FORBIDDEN: "최고관리자만 할 수 있습니다",
  GEO_UNAVAILABLE: "주소 검색(카카오 키)을 쓸 수 없습니다",
  REGION_IN_USE: "하위 지역이나 배정된 단말이 있어 지울 수 없습니다",
  NODE_NOT_LEAF: "말단 법정동만 고를 수 있습니다",
  OTA_NO_TARGETS: "보낼 단말이 없습니다(운영 단말이 없거나 모두 이미 OTA 대기·진행 중)",
  NODE_REQUIRED: "승인하려면 말단 법정동을 골라야 합니다",
  REGION_NOT_FOUND: "지역이 없습니다(다른 사람이 지웠을 수 있음)",
  COMMAND_NOT_FOUND: "명령이 없습니다",
  COMMAND_FINISHED: "이미 끝난 명령이라 재시도할 수 없습니다",
  NO_TARGETS: "대상 범위에 운영(ACTIVE) 단말이 없습니다",
  NO_ONLINE_TARGETS: "대상 단말이 모두 오프라인이라 보내지 않았습니다",
  SCHEDULE_PROFILE_NAME_TAKEN: "같은 이름의 스케줄 프로필이 있습니다",
  SCHEDULE_PROFILE_IN_USE: "배정된 프로필은 지울 수 없습니다 — 배정을 먼저 푸세요",
  DEPLOY_NO_TARGETS: "이 프로필이 배정된 운영(ACTIVE) 단말이 없습니다",
  MQTT_UNAVAILABLE: "브로커에 연결되어 있지 않아 보내지 못했습니다",
  INVALID_STATE: "이 승인 상태에서는 할 수 없습니다(읽기는 PENDING·ACTIVE, 쓰기는 ACTIVE 만)",
  SETTINGS_PENDING: "이미 단말 응답을 기다리는 요청이 있습니다",
  SETTINGS_NOT_READ: "아직 단말에서 읽지 않았습니다 — 먼저 '단말에서 읽기'",
  SETTINGS_INCOMPLETE: "25개 값이 다 있어야 보낼 수 있습니다",
  SETTINGS_RANGE: "범위를 벗어난 값이 있습니다",
  SETTINGS_RULE: "설정 규칙(차단<복귀, 다단계 순서)에 어긋납니다",
  SETTINGS_NOT_CHANGED: "받아들이거나 되돌릴 차이가 없습니다",
};

/** 사용자에게 보일 짧은 문장 — 상태 번호·코드 없이 메시지만(문제점 33번, 로그인 등). */
export function userMessage(e: unknown): string {
  if (e instanceof ApiErrorException) return ERROR_HINT[e.err.code] ?? e.err.message;
  return e instanceof Error ? e.message : String(e);
}

export function errorText(e: unknown): string {
  if (e instanceof ApiErrorException) {
    const d = e.err.detail ? ` ${JSON.stringify(e.err.detail)}` : "";
    const hint = ERROR_HINT[e.err.code];
    return `${hint ? `${hint} — ` : ""}[${e.status}] ${e.err.code}: ${e.err.message}${d}`;
  }
  return e instanceof Error ? e.message : String(e);
}

// ── OTA(문제점 56번, 사양서 §24) ──
export interface OtaOverview {
  parallel: number;
  hour_start: number;
  hour_end: number;
  /** 지금 새 단말을 시작할 수 있는 시간대인가 */
  window_open: boolean;
  open: { waiting: number; sending: number; running: number };
  base_url: string;
  /** 새로 올리는 파일의 형식(2 = 펌웨어 원본, 문제점 79번) */
  pkg_version: number;
  fw_max: number;
}
export interface OtaPackage {
  id: number;
  filename: string;
  version: string | null;
  note: string | null;
  fw_size: number;
  /** 1 = base64 한 줄(옛 형식), 2 = 펌웨어 원본 */
  pkg_version: number;
  /** OTA_START.size — 옛 형식은 base64 글자 수, 원본은 바이트 수 */
  size: number;
  sha256: string;
  created_by: string | null;
  created_at: string;
  /** 이 파일로 보낸 작업 수, 성공(DONE) 단말 수 */
  jobs: number;
  done: number;
}
export type OtaStatus = "waiting" | "sending" | "running" | "DONE" | "ROLLBACK" | "BAD" | "STATE" | "BATT" | "BUSY"
  | "HTTP" | "SIZE" | "HASH" | "FLASH" | "NO_RESPONSE" | "CANCELLED" | "SKIPPED";
export interface OtaDevice {
  uuid: string;
  site: string | null;
  fw: string | null;
  state: DeviceState;
  online: boolean;
  last_ota: { item_id: number; job_id: number; status: OtaStatus; at: string | null } | null;
}
export interface OtaJob {
  id: number;
  package_id: number | null;
  filename: string;
  version: string | null;
  size: number;
  sha256: string;
  scope_kind: "device" | "node" | "retry";
  scope_label: string | null;
  total: number;
  created_by: string | null;
  created_at: string;
  finished_at: string | null;
  cancelled_at: string | null;
  counts: Partial<Record<OtaStatus, number>>;
}
export interface OtaItem {
  id: number;
  uuid: string;
  site: string | null;
  status: OtaStatus;
  detail: string | null;
  attempts: number;
  downloads: number;
  sent_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  fw_before: string | null;
  fw_after: string | null;
  fw_now: string | null;
  online: boolean;
}
export interface OtaJobCreated {
  id: number;
  total: number;
  /** 이미 OTA 대기·진행 중이라 뺀 단말 */
  skipped_busy: string[];
}
