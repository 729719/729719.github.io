import "dotenv/config";
import express, { type Request } from "express";
import { createServer } from "http";
import { randomBytes } from "crypto";
import { isManagerCodeConfigured, matchesManagerCode, type AppRole } from "../manager-auth";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { eq } from "drizzle-orm";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { getDb } from "../db";
import { scheduleState } from "../../drizzle/schema";
import { rosterSeed } from "../data/rosterSeed";
import { serveStatic, setupVite } from "./vite";

type ScheduleState = { periodStart: string; roster: Array<{ eid: string; name: string; department: string; shifts: string[] }> };
const sessions = new Map<string, { eid: string; role: AppRole; expiresAt: number }>();
const fallbackSchedule: ScheduleState = { periodStart: "2026-11-21", roster: rosterSeed.map(p => ({ ...p, shifts: [...p.shifts] })) };

function sessionFor(req: Request) {
  const token = req.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return undefined;
  const session = sessions.get(token);
  if (!session || session.expiresAt <= Date.now()) { if (session) sessions.delete(token); return undefined; }
  return session;
}

async function readSchedule(): Promise<ScheduleState> {
  const db = await getDb();
  if (!db) return fallbackSchedule;
  const rows = await db.select({ data: scheduleState.data }).from(scheduleState).where(eq(scheduleState.id, "active")).limit(1);
  return rows[0] ? JSON.parse(rows[0].data) as ScheduleState : fallbackSchedule;
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  const allowedOrigins = new Set([
    "https://729719.github.io",
    "https://ca-lam-viec-8aieatwp.manus.space",
    "http://localhost:5173",
  ]);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Requested-With");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  app.post("/api/login", async (req, res) => {
    try {
      const employeeCode = typeof req.body?.employeeCode === "string" ? req.body.employeeCode.trim() : "";
      const managerCode = typeof req.body?.managerCode === "string" ? req.body.managerCode : "";
      const schedule = await readSchedule();
      const person = schedule.roster.find(p => p.eid === employeeCode);
      if (!person) return res.status(401).json({ error: "invalid_employee_code" });
      let role: AppRole = "employee";
      if (managerCode) {
        if (!isManagerCodeConfigured(process.env.CA_MANAGER_CODE)) return res.status(503).json({ error: "manager_code_not_configured" });
        if (!matchesManagerCode(managerCode, process.env.CA_MANAGER_CODE)) return res.status(401).json({ error: "invalid_manager_code" });
        role = "manager";
      }
      const token = randomBytes(32).toString("hex");
      sessions.set(token, { eid: person.eid, role, expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000 });
      return res.json({ token, role, schedule });
    } catch (error) {
      console.error("[schedule] login failed", error);
      return res.status(500).json({ error: "login_failed" });
    }
  });
  app.get("/api/schedule", async (req, res) => {
    const session = sessionFor(req);
    if (!session) return res.status(401).json({ error: "unauthorized" });
    try { return res.json({ ...await readSchedule(), role: session.role }); }
    catch (error) { console.error("[schedule] read failed", error); return res.status(500).json({ error: "schedule_read_failed" }); }
  });
  app.put("/api/schedule", async (req, res) => {
    const session = sessionFor(req);
    if (!session) return res.status(401).json({ error: "unauthorized" });
    if (session.role !== "manager") return res.status(403).json({ error: "manager_required" });
    const body = req.body as { periodStart?: unknown; roster?: unknown };
    if (typeof body.periodStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.periodStart) || !Array.isArray(body.roster) || body.roster.length > 500) return res.status(400).json({ error: "invalid_schedule" });
    const cycleStart = new Date(`${body.periodStart}T12:00:00`);
    if (cycleStart.getDate() !== 21) return res.status(400).json({ error: "cycle_must_start_on_21" });
    const cycleEnd = new Date(cycleStart); cycleEnd.setMonth(cycleStart.getMonth() + 1); cycleEnd.setDate(20);
    const cycleLength = Math.round((cycleEnd.getTime() - cycleStart.getTime()) / 86400000) + 1;
    const valid = body.roster.every((person: any) => person && typeof person.eid === "string" && typeof person.name === "string" && typeof person.department === "string" && Array.isArray(person.shifts) && person.shifts.length === cycleLength && person.shifts.every((shift: unknown) => typeof shift === "string"));
    if (!valid || !body.roster.some((person: any) => person.eid === session.eid)) return res.status(400).json({ error: "invalid_roster" });
    try {
      const db = await getDb();
      if (!db) return res.status(503).json({ error: "database_unavailable" });
      const data = JSON.stringify({ periodStart: body.periodStart, roster: body.roster });
      await db.insert(scheduleState).values({ id: "active", data }).onDuplicateKeyUpdate({ set: { data, updatedAt: new Date() } });
      return res.json({ ok: true });
    } catch (error) { console.error("[schedule] write failed", error); return res.status(500).json({ error: "schedule_write_failed" }); }
  });
  registerOAuthRoutes(app);
  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
  if (process.env.NODE_ENV === "development") await setupVite(app, server);
  else serveStatic(app);

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

startServer().catch(error => { console.error(error); process.exit(1); });
