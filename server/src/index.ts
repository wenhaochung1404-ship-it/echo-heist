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
  bestScore: number;
  bestTime: number;
  resetsForBestRun: number;
  loops: number;
  timeSec: number;
  updatedAt: number;
}

function computeRunScore(loops: number, timeSec: number, hasGem = true): number {
  const safeLoops = Math.max(1, Math.round(loops));
  const safeTime = Math.max(0, Number(timeSec) || 0);
  const gemBonus = hasGem ? 500 : 0;
  const loopBonus = Math.max(0, (10 - safeLoops) * 100);
  const timeBonus = Math.max(0, Math.round((120 - Math.min(120, safeTime)) * 10));
  return 1000 + gemBonus + loopBonus + timeBonus;
}

function normalizeEntry(raw: any): LeaderboardEntry {
  const loops = Math.max(1, Math.round(Number(raw?.loops) || 1));
  const timeSec = Math.max(0, Math.round((Number(raw?.timeSec ?? raw?.bestTime) || 0) * 100) / 100);
  const bestTime = Math.max(0, Math.round((Number(raw?.bestTime ?? timeSec) || 0) * 100) / 100);
  const resetsForBestRun = Math.max(
    0,
    Math.round(Number(raw?.resetsForBestRun ?? raw?.resets ?? 0) || 0)
  );
  const bestScore =
    typeof raw?.bestScore === "number" && Number.isFinite(raw.bestScore)
      ? Math.round(raw.bestScore)
      : computeRunScore(loops, bestTime, true);

  return {
    username: String(raw?.username ?? "").trim().slice(0, 16),
    levelId: Math.max(1, Math.round(Number(raw?.levelId) || 1)),
    bestScore,
    bestTime,
    resetsForBestRun,
    loops,
    timeSec: bestTime,
    updatedAt: Number(raw?.updatedAt) || Date.now(),
  };
}

function isBetterEntry(candidate: LeaderboardEntry, current: LeaderboardEntry): boolean {
  if (candidate.bestScore !== current.bestScore) {
    return candidate.bestScore > current.bestScore;
  }
  if (candidate.bestTime !== current.bestTime) {
    return candidate.bestTime < current.bestTime;
  }
  if (candidate.resetsForBestRun !== current.resetsForBestRun) {
    return candidate.resetsForBestRun < current.resetsForBestRun;
  }
  return candidate.updatedAt < current.updatedAt;
}

function loadEntries(): LeaderboardEntry[] {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed.map(normalizeEntry) : [];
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
  return [...list].map(normalizeEntry).sort((a, b) => {
    if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
    if (a.bestTime !== b.bestTime) return a.bestTime - b.bestTime;
    if (a.resetsForBestRun !== b.resetsForBestRun) {
      return a.resetsForBestRun - b.resetsForBestRun;
    }
    return a.updatedAt - b.updatedAt;
  });
}

let entries: LeaderboardEntry[] = sortEntries(loadEntries());
const LEADERBOARD_SYNC_MS = 5 * 60 * 1000;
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
        const perLevelEntries = sortEntries(entries.filter((e) => (e.levelId ?? 1) === targetLevel)).slice(0, 10);
        sendJson(res, 200, { entries: perLevelEntries, lastSyncedAt: syncNow, nextSyncAt: syncNext, intervalMs: LEADERBOARD_SYNC_MS });
        return;
      }
      sendJson(res, 200, { entries: sortEntries(entries).slice(0, 50), lastSyncedAt: syncNow, nextSyncAt: syncNext, intervalMs: LEADERBOARD_SYNC_MS });
      return;
    }

  if (url === "/api/leaderboard/submit" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const username = String(body?.username ?? "").trim().slice(0, 16);
      const levelId = Math.max(1, Math.round(Number(body?.levelId) || 1));
      const loops = Number(body?.loops);
      const timeSec = Number(body?.bestTime ?? body?.timeSec);
      const resetsForBestRun = Math.max(
        0,
        Math.round(Number(body?.resetsForBestRun ?? body?.resets ?? 0) || 0)
      );
      const hasGem = body?.hasGem !== false;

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
      const cleanScore =
        typeof body?.bestScore === "number" && Number.isFinite(body.bestScore)
          ? Math.max(0, Math.round(body.bestScore))
          : computeRunScore(cleanLoops, cleanTime, hasGem);
      const now = Date.now();

      const candidate: LeaderboardEntry = {
        username,
        levelId,
        bestScore: cleanScore,
        bestTime: cleanTime,
        resetsForBestRun,
        loops: cleanLoops,
        timeSec: cleanTime,
        updatedAt: now,
      };

      const existingIdx = entries.findIndex(
        (e) => e.username.toLowerCase() === username.toLowerCase() && (e.levelId ?? 1) === levelId
      );

      let updated = false;
      if (existingIdx === -1) {
        entries.push(candidate);
        updated = true;
      } else {
        const cur = normalizeEntry(entries[existingIdx]);
        entries[existingIdx] = cur;
        if (isBetterEntry(candidate, cur)) {
          entries[existingIdx] = candidate;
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
