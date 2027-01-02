import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Server } = require("colyseus");
const { WebSocketTransport } = require("@colyseus/ws-transport");

const port = Number(process.env.PORT ?? 2567);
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

const FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || "echo-heist-leaderboard").trim();
const COLLECTION_NAME = "leaderboard_entries";
const FIRESTORE_COLLECTION_URL = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/${COLLECTION_NAME}`;

function docIdFor(username: string, levelId: number): string {
  const safeUser = encodeURIComponent(username.trim().toLowerCase());
  const safeLvl = Math.max(1, Math.round(Number(levelId) || 1));
  return `lvl${safeLvl}__${safeUser}`;
}

function toFirestoreFields(entry: LeaderboardEntry): Record<string, unknown> {
  return {
    username: { stringValue: entry.username },
    levelId: { integerValue: String(entry.levelId) },
    bestScore: { integerValue: String(entry.bestScore) },
    bestTime: { doubleValue: Number(entry.bestTime) },
    resetsForBestRun: { integerValue: String(entry.resetsForBestRun) },
    loops: { integerValue: String(entry.loops) },
    timeSec: { doubleValue: Number(entry.timeSec) },
    updatedAt: { integerValue: String(entry.updatedAt) },
  };
}

function fromFirestoreDoc(doc: any): LeaderboardEntry {
  const f = doc?.fields || {};
  const num = (v: any, fallback = 0) => {
    if (v?.integerValue !== undefined) return Number(v.integerValue);
    if (v?.doubleValue !== undefined) return Number(v.doubleValue);
    return fallback;
  };
  return normalizeEntry({
    username: f.username?.stringValue ?? "",
    levelId: num(f.levelId, 1),
    bestScore: num(f.bestScore, 0),
    bestTime: num(f.bestTime, 0),
    resetsForBestRun: num(f.resetsForBestRun, 0),
    loops: num(f.loops, 1),
    timeSec: num(f.timeSec, 0),
    updatedAt: num(f.updatedAt, Date.now()),
  });
}

async function fetchAllEntriesFromDb(): Promise<LeaderboardEntry[]> {
  const res = await fetch(`${FIRESTORE_COLLECTION_URL}?pageSize=500`);
  if (!res.ok) {
    throw new Error(`Firestore GET failed: ${res.status}`);
  }
  const data = await res.json();
  const docs = Array.isArray(data?.documents) ? data.documents : [];
  return sortEntries(docs.map(fromFirestoreDoc));
}

async function getEntryDocFromDb(docId: string): Promise<LeaderboardEntry | null> {
  const res = await fetch(`${FIRESTORE_COLLECTION_URL}/${encodeURIComponent(docId)}`);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore DOC GET failed: ${res.status}`);
  }
  const doc = await res.json();
  return fromFirestoreDoc(doc);
}

async function putEntryDocToDb(docId: string, entry: LeaderboardEntry): Promise<void> {
  const res = await fetch(`${FIRESTORE_COLLECTION_URL}/${encodeURIComponent(docId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toFirestoreFields(entry) }),
  });
  if (!res.ok) {
    throw new Error(`Firestore PATCH failed: ${res.status}`);
  }
}

async function deleteEntryDocFromDb(docId: string): Promise<void> {
  const res = await fetch(`${FIRESTORE_COLLECTION_URL}/${encodeURIComponent(docId)}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Firestore DELETE failed: ${res.status}`);
  }
}

async function clearEntriesInDb(targetLevel?: number): Promise<number> {
  const res = await fetch(`${FIRESTORE_COLLECTION_URL}?pageSize=500`);
  if (!res.ok) {
    throw new Error(`Firestore list for clear failed: ${res.status}`);
  }
  const data = await res.json();
  const docs = Array.isArray(data?.documents) ? data.documents : [];
  let remaining = 0;
  for (const doc of docs) {
    const entry = fromFirestoreDoc(doc);
    const fullName = String(doc?.name || "");
    const docId = fullName.split("/").pop() || docIdFor(entry.username, entry.levelId);
    if (typeof targetLevel === "number") {
      if ((entry.levelId ?? 1) === targetLevel) {
        await deleteEntryDocFromDb(docId);
      } else {
        remaining += 1;
      }
    } else {
      await deleteEntryDocFromDb(docId);
    }
  }
  return remaining;
}

function sortEntries(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries].sort((a, b) => (isBetterEntry(a, b) ? -1 : isBetterEntry(b, a) ? 1 : 0));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function buildCandidateFromSubmit(body: any): LeaderboardEntry {
  const username = String(body?.username ?? "").trim();
  if (!username) {
    throw new Error("Missing username");
  }
  return normalizeEntry({
    ...body,
    username,
    updatedAt: Date.now(),
  });
}

async function upsertBestEntryInDb(candidate: LeaderboardEntry): Promise<{ updated: boolean; entries: LeaderboardEntry[] }> {
  const docId = docIdFor(candidate.username, candidate.levelId);
  const current = await getEntryDocFromDb(docId);
  let updated = false;
  if (!current || isBetterEntry(candidate, current)) {
    await putEntryDocToDb(docId, candidate);
    updated = true;
  }
  const sorted = await fetchAllEntriesFromDb();
  return { updated, entries: sorted };
}

let lastSyncedAt = Date.now();

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(body);
}

const httpServer = http.createServer(async (req, res) => {
  const rawUrl = req.url || "/";
  const url = rawUrl.split("?")[0];

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  if (url === "/api/leaderboard" && req.method === "GET") {
    try {
      const entries = await fetchAllEntriesFromDb();
      sendJson(res, 200, {
        ok: true,
        entries: entries.slice(0, 50),
        lastSyncedAt,
        nextSyncAt: lastSyncedAt + SYNC_INTERVAL_MS,
      });
    } catch {
      sendJson(res, 500, { error: "Failed to load leaderboard." });
    }
    return;
  }

  if (url === "/api/leaderboard/submit" && req.method === "POST") {
    try {
      const rawBody = await readBody(req);
      const parsedBody = rawBody ? JSON.parse(rawBody) : {};
      const candidate = buildCandidateFromSubmit(parsedBody);
      const result = await upsertBestEntryInDb(candidate);
      const updated = result.updated;
      if (updated) {
        lastSyncedAt = Date.now();
      }
      sendJson(res, 200, {
        ok: true,
        updated,
        entries: result.entries.slice(0, 50),
        lastSyncedAt,
        nextSyncAt: lastSyncedAt + SYNC_INTERVAL_MS,
      });
    } catch {
      sendJson(res, 400, { error: "Bad request." });
    }
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/plain; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
  });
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
