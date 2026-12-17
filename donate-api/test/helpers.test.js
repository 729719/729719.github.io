import test from "node:test";
import assert from "node:assert/strict";
import { constantTimeEqual, extractReference, isAllowedOrigin, normalizeAmount } from "../src/index.js";

test("CORS permits only configured exact origins", () => {
  const env = { CORS_ORIGINS: "https://lichcap2.cv,https://729719.github.io" };
  assert.equal(isAllowedOrigin("https://lichcap2.cv", env), true);
  assert.equal(isAllowedOrigin("https://lichcap2.cv.evil.test", env), false);
  assert.equal(isAllowedOrigin("http://lichcap2.cv", env), false);
});

test("amount validation accepts VND integers in range only", () => {
  assert.equal(normalizeAmount(1000), 1000);
  assert.equal(normalizeAmount("25000"), 25000);
  assert.equal(normalizeAmount(999), null);
  assert.equal(normalizeAmount(1000.5), null);
  assert.equal(normalizeAmount(100_000_001), null);
});

test("reference extraction reads SePay code, content, and description", () => {
  const reference = "NTN0123456789ABCDEF01234567";
  assert.equal(extractReference({ code: reference }), reference);
  assert.equal(extractReference({ content: `Chuyen tien ${reference}` }), reference);
  assert.equal(extractReference({ description: `ung ho ${reference.toLowerCase()}` }), reference);
  assert.equal(extractReference({ content: "no payment reference" }), null);
});

test("API key comparison requires exact equal values", () => {
  assert.equal(constantTimeEqual("Apikey secret", "Apikey secret"), true);
  assert.equal(constantTimeEqual("Apikey secret", "Apikey Secret"), false);
  assert.equal(constantTimeEqual("short", "longer"), false);
});
