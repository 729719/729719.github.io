const ALLOWED_ORIGINS = new Set([
  "https://729719.github.io",
  "https://lichcap2.cv",
  "https://www.lichcap2.cv",
  "http://localhost:5173",
]);
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const MAX_LOGIN_ATTEMPTS = 10;
const MAX_BODY_BYTES = 2_000_000;
const VALID_SHIFTS = new Set(["", "0600_9", "0830_9", "1400_9", "2200_9", "RDO", "PH", "AL", "AL/TIL", "BD", "SL", "TIL", "TIL/AL"]);
const isValidShift = (value) => VALID_SHIFTS.has(value) || /^(?:[01]\d|2[0-3])[0-5]\d_\d+$/.test(value);
const encoder = new TextEncoder();

function json(data, status, origin = "") {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type, X-Requested-With";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function preflight(origin) {
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Requested-With",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(null, { status: ALLOWED_ORIGINS.has(origin) ? 204 : 403, headers });
}

function constantTimeEqual(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function currentPeriodStart() {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() + 1;
  if (now.getUTCDate() < 21) {
    month -= 1;
    if (month === 0) { month = 12; year -= 1; }
  }
  return `${year}-${String(month).padStart(2, "0")}-21`;
}

function nextPeriodStart(periodStart) {
  const [year, month] = periodStart.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 21));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-21`;
}

async function getSchedule(env, requestedPeriod = "") {
  const periodStart = requestedPeriod || currentPeriodStart();
  const row = await env.DB.prepare("SELECT data FROM schedule_periods WHERE period_start = ? LIMIT 1").bind(periodStart).first();
  if (row?.data) {
    try {
      const value = JSON.parse(row.data);
      if (value && typeof value.periodStart === "string" && Array.isArray(value.roster)) return value;
    } catch {}
    throw new Error("schedule_corrupt");
  }
  // Fallback for an installation that has not run the multi-period migration yet.
  const legacy = await env.DB.prepare("SELECT data FROM schedule_state WHERE id = 'active' LIMIT 1").first();
  if (legacy?.data && (!requestedPeriod || requestedPeriod === currentPeriodStart())) {
    try {
      const value = JSON.parse(legacy.data);
      if (value && typeof value.periodStart === "string" && Array.isArray(value.roster)) return value;
    } catch {}
  }
  return null;
}

async function parseJson(request) {
  const type = request.headers.get("Content-Type") || "";
  if (!type.toLowerCase().includes("application/json")) return { error: "json_required", status: 415 };
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return { error: "request_too_large", status: 413 };
  try {
    return { value: JSON.parse(raw) };
  } catch {
    return { error: "invalid_json", status: 400 };
  }
}

async function recordFailedAttempt(env, ipHash, bucket) {
  await env.DB.prepare("INSERT INTO login_attempts (ip_hash, bucket, attempts) VALUES (?, ?, 1) ON CONFLICT(ip_hash, bucket) DO UPDATE SET attempts = attempts + 1")
    .bind(ipHash, bucket).run();
}

async function login(request, env, origin) {
  const parsed = await parseJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const employeeCode = typeof parsed.value?.employeeCode === "string" ? parsed.value.employeeCode.trim().replace(/\.0$/, "") : "";
  const managerCode = typeof parsed.value?.managerCode === "string" ? parsed.value.managerCode : "";
  if (!employeeCode || employeeCode.length > 32) return json({ error: "invalid_employee_code" }, 401, origin);

  const now = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(now / LOGIN_WINDOW_SECONDS);
  const ipHash = await sha256Hex(request.headers.get("CF-Connecting-IP") || "unknown-client");
  const attempt = await env.DB.prepare("SELECT attempts FROM login_attempts WHERE ip_hash = ? AND bucket = ?")
    .bind(ipHash, bucket).first();
  if ((attempt?.attempts || 0) >= MAX_LOGIN_ATTEMPTS) return json({ error: "too_many_attempts" }, 429, origin);

  const schedule = await getSchedule(env);
  if (!schedule) return json({ error: "schedule_not_configured" }, 503, origin);
  const person = schedule.roster.find((entry) => entry?.eid === employeeCode);
  if (!person) {
    await recordFailedAttempt(env, ipHash, bucket);
    return json({ error: "invalid_employee_code" }, 401, origin);
  }

  let role = "employee";
  if (managerCode) {
    const configured = typeof env.CA_MANAGER_CODE === "string" ? env.CA_MANAGER_CODE : "";
    if (configured.length < 24) return json({ error: "manager_code_not_configured" }, 503, origin);
    if (!constantTimeEqual(managerCode, configured)) {
      await recordFailedAttempt(env, ipHash, bucket);
      return json({ error: "invalid_manager_code" }, 401, origin);
    }
    role = "manager";
  }

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sessions (token_hash, eid, role, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(tokenHash, person.eid, role, now + SESSION_TTL_SECONDS, now),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
    env.DB.prepare("DELETE FROM login_attempts WHERE bucket < ?").bind(bucket - 1),
  ]);
  return json({ token, role, schedule }, 200, origin);
}

async function authenticate(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token || token.length > 256) return null;
  const tokenHash = await sha256Hex(token);
  const now = Math.floor(Date.now() / 1000);
  const session = await env.DB.prepare("SELECT eid, role, expires_at FROM sessions WHERE token_hash = ? LIMIT 1")
    .bind(tokenHash).first();
  if (!session) return null;
  if (session.expires_at <= now) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  return session;
}

function validCycle(periodStart) {
  if (typeof periodStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(periodStart)) return null;
  const [year, month, day] = periodStart.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day));
  if (start.getUTCFullYear() !== year || start.getUTCMonth() !== month - 1 || start.getUTCDate() !== 21) return null;
  const end = new Date(Date.UTC(year, month, 20));
  return Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
}

async function updateSchedule(request, env, origin, session) {
  if (session.role !== "manager") return json({ error: "manager_required" }, 403, origin);
  const parsed = await parseJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const body = parsed.value;
  const cycleLength = validCycle(body?.periodStart);
  if (!cycleLength || !Array.isArray(body?.roster) || body.roster.length < 1 || body.roster.length > 500) {
    return json({ error: "invalid_schedule" }, 400, origin);
  }
  const seen = new Set();
  const validRoster = body.roster.every((person) => {
    if (!person || typeof person.eid !== "string" || !person.eid.trim() || person.eid.length > 32 ||
        typeof person.name !== "string" || !person.name.trim() || person.name.length > 160 ||
        typeof person.department !== "string" || !person.department.trim() || person.department.length > 80 ||
        !Array.isArray(person.shifts) || person.shifts.length !== cycleLength ||
        !person.shifts.every((shift) => typeof shift === "string" && isValidShift(shift)) || seen.has(person.eid)) return false;
    seen.add(person.eid);
    return true;
  });
  if (!validRoster || !seen.has(session.eid)) return json({ error: "invalid_roster" }, 400, origin);

  const data = JSON.stringify({ periodStart: body.periodStart, roster: body.roster });
  const rosterJson = JSON.stringify(body.roster);
  const now = new Date().toISOString();
  const current = await env.DB.prepare("SELECT revision FROM schedule_periods WHERE period_start = ? LIMIT 1").bind(body.periodStart).first();
  const revision = (current?.revision || 0) + 1;
  const statements = [
    env.DB.prepare("INSERT INTO schedule_revisions (period_start, roster_json, editor_eid, created_at) VALUES (?, ?, ?, ?)")
      .bind(body.periodStart, rosterJson, session.eid, now),
    env.DB.prepare("INSERT INTO schedule_periods (period_start, data, revision, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(period_start) DO UPDATE SET data = excluded.data, revision = excluded.revision, updated_at = excluded.updated_at")
      .bind(body.periodStart, data, revision, now),
  ];
  if (body.periodStart === currentPeriodStart()) {
    statements.push(env.DB.prepare("INSERT INTO schedule_state (id, period_start, data, revision, updated_at) VALUES ('active', ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET period_start = excluded.period_start, data = excluded.data, revision = excluded.revision, updated_at = excluded.updated_at")
      .bind(body.periodStart, data, revision, now));
  }
  await env.DB.batch(statements);
  return json({ ok: true, revision }, 200, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "origin_not_allowed" }, 403);
    if (request.method === "OPTIONS") return preflight(origin);
    const url = new URL(request.url);

    try {
      if (url.pathname === "/api/health" && request.method === "GET") {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ status: "ok", storage: "d1" }, 200, origin);
      }
      if (url.pathname === "/api/login" && request.method === "POST") return await login(request, env, origin);
      if (url.pathname === "/api/schedule" && request.method === "GET") {
        const session = await authenticate(request, env);
        if (!session) return json({ error: "unauthorized" }, 401, origin);
        const requestedPeriod = url.searchParams.get("periodStart") || "";
        if (requestedPeriod && !validCycle(requestedPeriod)) return json({ error: "invalid_schedule" }, 400, origin);
        if (requestedPeriod && session.role !== "manager") {
          const currentPeriod = currentPeriodStart();
          if (requestedPeriod !== currentPeriod && requestedPeriod !== nextPeriodStart(currentPeriod)) {
            return json({ error: "period_not_available" }, 403, origin);
          }
        }
        const schedule = await getSchedule(env, requestedPeriod);
        if (!schedule) return json({ error: "schedule_not_configured" }, 503, origin);
        return json({ ...schedule, role: session.role }, 200, origin);
      }
      if (url.pathname === "/api/schedule" && request.method === "PUT") {
        const session = await authenticate(request, env);
        if (!session) return json({ error: "unauthorized" }, 401, origin);
        return await updateSchedule(request, env, origin, session);
      }
      return json({ error: "not_found" }, 404, origin);
    } catch (error) {
      console.error("[lichca-api] request failed", error instanceof Error ? error.message : "unknown_error");
      return json({ error: "internal_error" }, 500, origin);
    }
  },
};
