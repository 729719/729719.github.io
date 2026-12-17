const DEFAULT_ALLOWED_ORIGINS = [
  "https://lichcap2.cv",
  "https://www.lichcap2.cv",
  "https://729719.github.io",
];
const REFERENCE_RE = /\bNTN[A-F0-9]{24}\b/i;
const MIN_AMOUNT = 1_000;
const MAX_AMOUNT = 100_000_000;
const ORDER_TTL_SECONDS = 24 * 60 * 60;

function allowedOrigins(env) {
  const configured = String(env.CORS_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean);
  return new Set(configured.length ? configured : DEFAULT_ALLOWED_ORIGINS);
}

export function isAllowedOrigin(origin, env = {}) {
  return Boolean(origin && allowedOrigins(env).has(origin));
}

export function normalizeAmount(value) {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) return null;
  return amount;
}

export function extractReference(payload) {
  const candidates = [payload?.code, payload?.content, payload?.description]
    .filter((value) => typeof value === "string");
  for (const value of candidates) {
    const match = value.toUpperCase().match(REFERENCE_RE);
    if (match) return match[0];
  }
  return null;
}

export function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(String(left));
  const b = new TextEncoder().encode(String(right));
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

function createReference() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `NTN${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function corsHeaders(origin, env) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Vary": "Origin",
  });
  if (isAllowedOrigin(origin, env)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

function json(data, status, origin, env) {
  const headers = corsHeaders(origin, env);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { status, headers });
}

function parseAccountNumber(value) {
  return String(value || "").replace(/\D/g, "");
}

async function handleCreateOrder(request, env, origin) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400, origin, env);
  }

  const amount = normalizeAmount(body?.amount);
  if (amount === null) return json({ error: "invalid_amount" }, 400, origin, env);
  const displayName = typeof body?.displayName === "string"
    ? body.displayName.trim().slice(0, 80)
    : "";
  const reference = createReference();
  const now = Math.floor(Date.now() / 1000);

  await env.DB.prepare(
    `INSERT INTO donation_orders (reference, amount, display_name, status, created_at, expires_at)
     VALUES (?, ?, ?, 'pending', ?, ?)`,
  ).bind(reference, amount, displayName, now, now + ORDER_TTL_SECONDS).run();

  return json({ reference }, 201, origin, env);
}

async function handleOrderStatus(reference, env, origin) {
  if (!/^NTN[A-F0-9]{24}$/i.test(reference)) {
    return json({ error: "order_not_found" }, 404, origin, env);
  }
  const order = await env.DB.prepare(
    "SELECT status, expires_at FROM donation_orders WHERE reference = ?",
  ).bind(reference.toUpperCase()).first();
  if (!order) return json({ error: "order_not_found" }, 404, origin, env);

  let status = order.status;
  const now = Math.floor(Date.now() / 1000);
  if (status === "pending" && Number(order.expires_at) <= now) {
    await env.DB.prepare(
      "UPDATE donation_orders SET status = 'expired' WHERE reference = ? AND status = 'pending' AND expires_at <= ?",
    ).bind(reference.toUpperCase(), now).run();
    status = "expired";
  }
  return json({ status }, 200, origin, env);
}

async function handleSePayWebhook(request, env) {
  if (!env.SEPAY_API_KEY) return json({ success: false, error: "webhook_not_configured" }, 503, null, env);
  const authorization = request.headers.get("Authorization") || "";
  if (!constantTimeEqual(authorization, `Apikey ${env.SEPAY_API_KEY}`)) {
    return json({ success: false }, 401, null, env);
  }

  let event;
  try {
    event = await request.json();
  } catch {
    return json({ success: false, error: "invalid_json" }, 400, null, env);
  }

  if (String(event?.transferType || "").toLowerCase() !== "in") {
    return json({ success: true, ignored: true }, 200, null, env);
  }
  const configuredAccount = parseAccountNumber(env.BANK_ACCOUNT_NUMBER || "729719");
  const receivedAccount = parseAccountNumber(event?.accountNumber);
  if (!receivedAccount || receivedAccount !== configuredAccount) {
    return json({ success: true, ignored: true }, 200, null, env);
  }

  const transactionId = String(event?.id ?? "").trim();
  const reference = extractReference(event);
  const amount = normalizeAmount(event?.transferAmount);
  if (!transactionId || !reference || amount === null) {
    return json({ success: true, ignored: true }, 200, null, env);
  }

  const order = await env.DB.prepare(
    "SELECT amount, status, expires_at FROM donation_orders WHERE reference = ?",
  ).bind(reference).first();
  if (!order || Number(order.amount) !== amount || order.status !== "pending") {
    return json({ success: true, ignored: true }, 200, null, env);
  }

  const now = Math.floor(Date.now() / 1000);
  if (Number(order.expires_at) <= now) {
    await env.DB.prepare(
      "UPDATE donation_orders SET status = 'expired' WHERE reference = ? AND status = 'pending' AND expires_at <= ?",
    ).bind(reference, now).run();
    return json({ success: true, ignored: true }, 200, null, env);
  }

  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO sepay_transactions (transaction_id, reference, amount, received_at)
       VALUES (?, ?, ?, ?)`,
    ).bind(transactionId, reference, amount, now),
    env.DB.prepare(
      `UPDATE donation_orders
       SET status = 'paid', paid_at = ?, sepay_transaction_id = ?
       WHERE reference = ? AND status = 'pending' AND amount = ? AND expires_at > ?
         AND EXISTS (
           SELECT 1 FROM sepay_transactions
           WHERE transaction_id = ? AND reference = ? AND amount = ?
         )
         AND NOT EXISTS (
           SELECT 1 FROM donation_orders WHERE sepay_transaction_id = ? AND reference <> ?
         )`,
    ).bind(now, transactionId, reference, amount, now, transactionId, reference, amount, transactionId, reference),
  ]);

  return json({ success: true }, 200, null, env);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const isWebhook = url.pathname === "/webhook/sepay";

    if (origin && !isAllowedOrigin(origin, env)) {
      return json({ error: "origin_not_allowed" }, 403, null, env);
    }

    if (request.method === "OPTIONS") {
      if (!origin || !isAllowedOrigin(origin, env)) {
        return json({ error: "origin_not_allowed" }, 403, null, env);
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    }

    try {
      if (url.pathname === "/health" && request.method === "GET") {
        return json({ status: "ok" }, 200, origin, env);
      }
      if (isWebhook && request.method === "POST") {
        return await handleSePayWebhook(request, env);
      }
      if (url.pathname === "/api/donate/orders" && request.method === "POST") {
        return await handleCreateOrder(request, env, origin);
      }
      const statusMatch = url.pathname.match(/^\/api\/donate\/orders\/([^/]+)$/);
      if (statusMatch && request.method === "GET") {
        return await handleOrderStatus(decodeURIComponent(statusMatch[1]), env, origin);
      }
      return json({ error: "not_found" }, 404, origin, env);
    } catch (error) {
      console.error("Donate API request failed", error instanceof Error ? error.message : "unknown_error");
      return json({ error: "internal_error" }, 500, isWebhook ? null : origin, env);
    }
  },
};
