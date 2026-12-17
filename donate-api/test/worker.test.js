import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = { CORS_ORIGINS: "https://lichcap2.cv,https://729719.github.io" };

test("allowed Donate origin receives a successful CORS preflight", async () => {
  const request = new Request("https://api.example.test/api/donate/orders", {
    method: "OPTIONS",
    headers: { Origin: "https://lichcap2.cv", "Access-Control-Request-Method": "POST" },
  });
  const response = await worker.fetch(request, env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://lichcap2.cv");
  assert.match(response.headers.get("Access-Control-Allow-Methods"), /POST/);
});

test("unlisted origin is denied before API processing", async () => {
  const request = new Request("https://api.example.test/api/donate/orders", {
    method: "POST",
    headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify({ amount: 5000 }),
  });
  const response = await worker.fetch(request, env);
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "origin_not_allowed" });
});

test("invalid order amount is rejected before database access", async () => {
  const request = new Request("https://api.example.test/api/donate/orders", {
    method: "POST",
    headers: { Origin: "https://lichcap2.cv", "Content-Type": "application/json" },
    body: JSON.stringify({ amount: 999 }),
  });
  const response = await worker.fetch(request, env);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_amount" });
});
