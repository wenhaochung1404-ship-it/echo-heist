import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Server } = require("colyseus");
const { WebSocketTransport } = require("@colyseus/ws-transport");

const port = Number(process.env.PORT ?? 2567);
const DATA_FILE = path.resolve(process.cwd(), "leaderboard.json");
const SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

interface LeaderboardEntry {
  username: string;
  levelId: number;
  loops: number;
  timeSec: number;
  updatedAt: number;
}

function loadEntries(): LeaderboardEntry[] {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveEntries(list: LeaderboardEntry[]): void {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to save leaderboard:", err);
  }
}

function sortEntries(list: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...list].sort((a, b) => {
    if (a.timeSec !== b.timeSec) return a.timeSec - b.timeSec;
    if (a.loops !== b.loops) return a.loops - b.loops;
    return a.updatedAt - b.updatedAt;
  });
}

let entries: LeaderboardEntry[] = sortEntries(loadEntries());
let lastSyncedAt = Date.now();

function setCors(res: http.ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  setCors(res);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function readJsonBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 100_000) {
        req.destroy();
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

const httpServer = http.createServer(async (req, res) => {
  const rawUrl = req.url || "/";
  const url = rawUrl.split("?")[0];

  if (req.method === "OPTIONS") {
    setCors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  if (url === "/health") {
    sendJson(res, 200, { ok: true, service: "echo-heist-server" });
    return;
  }

  if (url === "/api/leaderboard/reset" && req.method === "POST") {
      const parsedReset = new URL(rawUrl, "http://localhost");
      const lvlResetParam = parsedReset.searchParams.get("levelId");
      if (lvlResetParam !== null && lvlResetParam !== "") {
        const targetLvl = Math.max(1, Math.round(Number(lvlResetParam) || 1));
        entries = sortEntries(entries.filter((e) => (e.levelId ?? 1) !== targetLvl));
        saveEntries(entries);
        sendJson(res, 200, { ok: true, clearedLevelId: targetLvl, remaining: entries.length });
      } else {
        entries = [];
        saveEntries(entries);
        sendJson(res, 200, { ok: true, clearedAll: true, remaining: 0 });
      }
      return;
    }

    if (url.startsWith("/api/leaderboard") && req.method === "GET") {
      const parsed = new URL(rawUrl, "http://localhost");
      const lvlParam = parsed.searchParams.get("levelId");
      const syncNow = Date.now();
      const syncNext = syncNow + LEADERBOARD_SYNC_MS;
      if (lvlParam !== null && lvlParam !== "") {
        const targetLevel = Math.max(1, Math.round(Number(lvlParam) || 1));
        const perLevelEntries = sortEntries(entries.filter((e) => (e.levelId ?? 1) === targetLevel));
        sendJson(res, 200, { entries: perLevelEntries, lastSyncedAt: syncNow, nextSyncAt: syncNext, intervalMs: LEADERBOARD_SYNC_MS });
        return;
      }
      sendJson(res, 200, { entries: sortEntries(entries).slice(0, 50), lastSyncedAt: syncNow, nextSyncAt: syncNext, intervalMs: LEADERBOARD_SYNC_MS });
      return;
    }sendJson(res, 200, {
      entries: entries.slice(0, 50),
      lastSyncedAt,
      nextSyncAt: lastSyncedAt + SYNC_INTERVAL_MS,
      intervalMs: SYNC_INTERVAL_MS,
    });
    return;
  }

  if (url === "/api/leaderboard/submit" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const username = String(body?.username ?? "").trim().slice(0, 16);
      const levelId = Math.max(1, Math.round(Number(body?.levelId) || 1));
      const loops = Number(body?.loops);
      const timeSec = Number(body?.timeSec);

      if (username.length < 2 || !/^[A-Za-z0-9 _-]+$/.test(username)) {
        sendJson(res, 400, { error: "Invalid username." });
        return;
      }
      if (!Number.isFinite(loops) || loops < 1 || !Number.isFinite(timeSec) || timeSec < 0) {
        sendJson(res, 400, { error: "Invalid loops or timeSec." });
        return;
      }

      const cleanLoops = Math.round(loops);
      const cleanTime = Math.round(timeSec * 100) / 100;
      const now = Date.now();

      const existingIdx = entries.findIndex(
        (e) => e.username.toLowerCase() === username.toLowerCase() && (e.levelId ?? 1) === levelId && (e.levelId ?? 1) === levelId
      );

      let updated = false;
      if (existingIdx === -1) {
        entries.push({ username, levelId, loops: cleanLoops, timeSec: cleanTime, updatedAt: now });
        updated = true;
      } else {
        const cur = entries[existingIdx];
        const isBetter =
          cleanLoops < cur.loops || (cleanLoops === cur.loops && cleanTime < cur.timeSec);
        if (isBetter) {
          entries[existingIdx] = { username, levelId, loops: cleanLoops, timeSec: cleanTime, updatedAt: now };
          updated = true;
        }
      }

      if (updated) {
        entries = sortEntries(entries);
        saveEntries(entries);
        lastSyncedAt = now;
      }

      sendJson(res, 200, {
        ok: true,
        updated,
        entries: entries.slice(0, 50),
        lastSyncedAt,
        nextSyncAt: lastSyncedAt + SYNC_INTERVAL_MS,
      });
    } catch {
      sendJson(res, 400, { error: "Bad request." });
    }
    return;
  }

  setCors(res);
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Echo Heist Server Running");
});

const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
});

httpServer.listen(port, () => {
  console.log(`Echo Heist server listening on http://localhost:${port}`);
});
