import type { LoopRecording } from "../../shared/src/loopTypes";
import type { LoopSyncMessage } from "../../shared/src/loopSync";

type SyncListener = (msg: LoopSyncMessage) => void;

export class SharedLoopClient {
  public readonly senderId: string;
  public roomCode: string;
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<SyncListener>();

  constructor(initialRoom = "HEIST1") {
    this.senderId = `p_${Math.random().toString(36).slice(2, 8)}`;
    this.roomCode = initialRoom.trim().toUpperCase() || "HEIST1";
    this.connectChannel();
  }

  private connectChannel(): void {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    this.channel?.close();
    this.channel = new BroadcastChannel(`echo-heist-room:${this.roomCode}`);
    this.channel.onmessage = (event: MessageEvent<LoopSyncMessage>) => {
      const data = event.data;
      if (!data || data.senderId === this.senderId) return;
      if (data.roomCode !== this.roomCode) return;
      for (const fn of this.listeners) {
        fn(data);
      }
    };
  }

  public setRoom(nextRoom: string): void {
    const normalized = nextRoom.trim().toUpperCase() || "HEIST1";
    if (normalized === this.roomCode && this.channel) return;
    this.roomCode = normalized;
    this.connectChannel();
  }

  public onMessage(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public sendJoin(levelIndex: number): void {
    this.channel?.postMessage({
      type: "join_room",
      roomCode: this.roomCode,
      senderId: this.senderId,
      levelIndex,
    } satisfies LoopSyncMessage);
  }

  public sendFullSync(levelIndex: number, recordings: LoopRecording[]): void {
    this.channel?.postMessage({
      type: "sync_state",
      roomCode: this.roomCode,
      senderId: this.senderId,
      levelIndex,
      recordings,
    } satisfies LoopSyncMessage);
  }

  public sendLoopRecorded(levelIndex: number, recording: LoopRecording): void {
    this.channel?.postMessage({
      type: "loop_recorded",
      roomCode: this.roomCode,
      senderId: this.senderId,
      levelIndex,
      recording,
    } satisfies LoopSyncMessage);
  }

  public sendLevelReset(levelIndex: number): void {
    this.channel?.postMessage({
      type: "reset_level",
      roomCode: this.roomCode,
      senderId: this.senderId,
      levelIndex,
    } satisfies LoopSyncMessage);
  }

  public destroy(): void {
    this.channel?.close();
    this.channel = null;
    this.listeners.clear();
  }
}
