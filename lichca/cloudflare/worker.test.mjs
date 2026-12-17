import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) Object.defineProperty(globalThis, "crypto", { value: webcrypto });

const source = await readFile(new URL("./worker.js", import.meta.url), "utf8");
const { default: worker } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

function makeEnv(role, schedules = new Map()) {
  return {
    DB: {
      prepare(sql) {
        let values = [];
        const first = async () => {
          if (sql.includes("FROM sessions")) {
            return { eid: "E100", role, expires_at: Math.floor(Date.now() / 1000) + 3600 };
          }
          if (sql.includes("FROM schedule_periods")) {
            const data = schedules.get(values[0]);
            return data ? { data: JSON.stringify(data) } : null;
          }
          if (sql.includes("FROM schedule_state")) return null;
          throw new Error(`Unexpected query: ${sql}`);
        };
        return {
          first,
          bind(...boundValues) {
            values = boundValues;
            return { first };
          },
        };
      },
    },
  };
}

async function call(role, path, schedules, method = "GET") {
  const request = new Request(`https://worker.test${path}`, {
    method,
    headers: { Authorization: "Bearer test-session", "Content-Type": "application/json" },
    ...(method === "PUT" ? { body: "{}" } : {}),
  });
  return worker.fetch(request, makeEnv(role, schedules));
}

function schedule(periodStart) {
  return { periodStart, roster: [{ eid: "E100", name: "Employee", department: "Office", shifts: [] }] };
}

test("custom-domain origins pass CORS while unknown origins stay blocked", async () => {
  for (const origin of ["https://lichcap2.cv", "https://www.lichcap2.cv"]) {
    const env = { DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) } };
    const response = await worker.fetch(new Request("https://worker.test/api/health", {
      headers: { Origin: origin },
    }), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);

    const preflight = await worker.fetch(new Request("https://worker.test/api/login", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
    }), env);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), origin);
  }

  const blocked = await worker.fetch(new Request("https://worker.test/api/health", {
    headers: { Origin: "https://untrusted.example" },
  }), { DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) } });
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).error, "origin_not_allowed");
});

test("employees can read the current and immediate next cycle only; managers retain multi-period access", async () => {
  const realNow = Date.now;
  Date.now = () => Date.UTC(2027, 0, 10, 10);
  try {
    const current = "2026-12-21";
    const next = "2027-01-21";
    const later = "2027-02-21";
    const previous = "2026-11-21";
    const schedules = new Map([current, next, later, previous].map(period => [period, schedule(period)]));

    const currentResponse = await call("employee", "/api/schedule", schedules);
    assert.equal(currentResponse.status, 200);
    assert.equal((await currentResponse.json()).periodStart, current);

    const queriedCurrent = await call("employee", `/api/schedule?periodStart=${current}`, schedules);
    assert.equal(queriedCurrent.status, 200);

    const nextResponse = await call("employee", `/api/schedule?periodStart=${next}`, schedules);
    assert.equal(nextResponse.status, 200);
    assert.equal((await nextResponse.json()).periodStart, next);

    const laterResponse = await call("employee", `/api/schedule?periodStart=${later}`, schedules);
    assert.equal(laterResponse.status, 403);
    assert.equal((await laterResponse.json()).error, "period_not_available");

    const previousResponse = await call("employee", `/api/schedule?periodStart=${previous}`, schedules);
    assert.equal(previousResponse.status, 403);

    const managerResponse = await call("manager", `/api/schedule?periodStart=${later}`, schedules);
    assert.equal(managerResponse.status, 200);
    assert.equal((await managerResponse.json()).periodStart, later);

    const writeResponse = await call("employee", "/api/schedule", schedules, "PUT");
    assert.equal(writeResponse.status, 403);
    assert.equal((await writeResponse.json()).error, "manager_required");
  } finally {
    Date.now = realNow;
  }
});

test("employees cannot create an unconfigured next cycle", async () => {
  const realNow = Date.now;
  Date.now = () => Date.UTC(2027, 0, 10, 10);
  try {
    const response = await call("employee", "/api/schedule?periodStart=2027-01-21", new Map());
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "schedule_not_configured");
  } finally {
    Date.now = realNow;
  }
});
