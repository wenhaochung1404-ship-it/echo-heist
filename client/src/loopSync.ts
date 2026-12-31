import type { LoopRecording } from "../../shared/src/loopTypes";
import type { LoopSyncMessage } from "../../shared/src/loopSync";

type SyncListener = (msg: LoopSyncMessage) => void;

function getRelayUrl(): string | null {
  try {
    const envVal = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_SYNC_WS_URL;
    if (typeof envVal === "string" && envVal.trim().length > 0) {
      return envVal.trim();
    }
  } catch {
    // Ignore when import.meta.env is unavailable
  }
  return null;
}

export class SharedLoopClient {
  public readonly senderId: string;
  public roomCode: string;
  public readonly relayUrl: string | null;
  private channel: BroadcastChannel | null = null;
  private socket: WebSocket | null = null;
  private listeners = new Set<SyncListener>();

  constructor(initialRoom = "HEIST1") {
    this.senderId = `p_${Math.random().toString(36).slice(2, 8)}`;
    this.roomCode = initialRoom.trim().toUpperCase() || "HEIST1";
    this.relayUrl = getRelayUrl();
    this.connectChannel();
    this.connectSocket();
  }

  private handleIncoming(data: LoopSyncMessage | null | undefined): void {
    if (!data || data.senderId === this.senderId) return;
    if (data.roomCode !== this.roomCode) return;
    for (const fn of this.listeners) {
      fn(data);
    }
  }

  private connectChannel(): void {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    this.channel?.close();
    this.channel = new BroadcastChannel(`echo-heist-room:${this.roomCode}`);
    this.channel.onmessage = (event: MessageEvent<LoopSyncMessage>) => {
      this.handleIncoming(event.data);
    };
  }

  private connectSocket(): void {
    if (!this.relayUrl || typeof WebSocket === "undefined") {
      return;
    }
    try {
      this.socket?.close();
      const sep = this.relayUrl.includes("?") ? "&" : "?";
      const ws = new WebSocket(
        `${this.relayUrl}${sep}room=${encodeURIComponent(this.roomCode)}&client=${encodeURIComponent(this.senderId)}`
      );
      ws.onmessage = (ev: MessageEvent<string>) => {
        try {
          const parsed = JSON.parse(ev.data) as LoopSyncMessage;
          this.handleIncoming(parsed);
        } catch {
          // Ignore non-JSON relay messages
        }
      };
      this.socket = ws;
    } catch {
      this.socket = null;
    }
  }

  private broadcast(msg: LoopSyncMessage): void {
    this.channel?.postMessage(msg);
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  public setRoom(nextRoom: string): void {
    const normalized = nextRoom.trim().toUpperCase() || "HEIST1";
    if (normalized === this.roomCode && this.channel) return;
    this.roomCode = normalized;
    this.connectChannel();
    this.connectSocket();
  }

  public onMessage(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public sendJoin(levelIndex: number): void {
    this.broadcast({
      type: "join_room",
      roomCode: this.roomCode,
      senderId: this.senderId,
      levelIndex,
    });
  }

  public sendFullSync(levelIndex: number, recordings: LoopRecording[]): void {
    this.broadcast({
      type: "sync_state",
      roomCode: this.roomCode,
      senderId: this.senderId,
      levelIndex,
      recordings,
    });
  }

  public sendLoopRecorded(levelIndex: number, recording: LoopRecording): void {
    this.broadcast({
      type: "loop_recorded",
      roomCode: this.roomCode,
      senderId: this.senderId,
      levelIndex,
      recording,
    });
  }

  public sendLevelReset(levelIndex: number): void {
    this.broadcast({
      type: "reset_level",
      roomCode: this.roomCode,
      senderId: this.senderId,
      levelIndex,
    });
  }

  public destroy(): void {
    this.channel?.close();
    this.channel = null;
    this.socket?.close();
    this.socket = null;
    this.listeners.clear();
  }
}
