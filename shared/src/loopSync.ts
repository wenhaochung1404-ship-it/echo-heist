import type { LoopRecording } from "./loopTypes";

export type LoopSyncMessage =
  | {
      type: "join_room";
      roomCode: string;
      senderId: string;
      levelIndex: number;
    }
  | {
      type: "sync_state";
      roomCode: string;
      senderId: string;
      levelIndex: number;
      recordings: LoopRecording[];
    }
  | {
      type: "loop_recorded";
      roomCode: string;
      senderId: string;
      levelIndex: number;
      recording: LoopRecording;
    }
  | {
      type: "reset_level";
      roomCode: string;
      senderId: string;
      levelIndex: number;
    };

export function encodeLoopShareCode(
  roomCode: string,
  levelIndex: number,
  recordings: LoopRecording[]
): string {
  const payload = JSON.stringify({
    r: roomCode.trim().toUpperCase() || "HEIST1",
    l: levelIndex,
    recs: recordings,
  });
  const bytes = new TextEncoder().encode(payload);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeLoopShareCode(
  code: string
): { roomCode: string; levelIndex: number; recordings: LoopRecording[] } | null {
  try {
    const clean = code.trim().replace(/-/g, "+").replace(/_/g, "/");
    const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as {
      r?: unknown;
      l?: unknown;
      recs?: unknown;
    };
    if (!Array.isArray(parsed.recs)) return null;
    const levelIndex =
      typeof parsed.l === "number" && Number.isInteger(parsed.l) && parsed.l >= 0
        ? parsed.l
        : 0;
    const roomCode =
      typeof parsed.r === "string" && parsed.r.trim().length > 0
        ? parsed.r.trim().toUpperCase().slice(0, 12)
        : "HEIST1";

    return {
      roomCode,
      levelIndex,
      recordings: parsed.recs as LoopRecording[],
    };
  } catch {
    return null;
  }
}
