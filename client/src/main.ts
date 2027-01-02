
const USERNAME_STORAGE_KEY = "echo_heist_username";

function sanitizeUsername(input: string): string {
  return input.trim().replace(/\s+/g, " ");
}

function validateUsername(name: string): string | null {
  if (name.length < 2) return "Username must be at least 2 characters.";
  if (name.length > 16) return "Username must be 16 characters or fewer.";
  if (!/^[A-Za-z0-9 _-]+$/.test(name)) {
    return "Use only letters, numbers, spaces, _ or -.";
  }
  return null;
}

function showUsernameGate(onConfirmed: (username: string) => void): void {
  const existing = document.getElementById("echo-username-gate");
  if (existing) existing.remove();

  const saved = sanitizeUsername(localStorage.getItem(USERNAME_STORAGE_KEY) || "");

  const backdrop = document.createElement("div");
  backdrop.id = "echo-username-gate";
  Object.assign(backdrop.style, {
    position: "fixed",
    inset: "0",
    background: "rgba(2, 6, 23, 0.88)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: "9999",
    fontFamily: "monospace",
  });

  const card = document.createElement("div");
  Object.assign(card.style, {
    width: "min(92vw, 380px)",
    background: "#0f172a",
    border: "2px solid #38f8ff",
    borderRadius: "8px",
    padding: "22px",
    color: "#f8fafc",
    boxShadow: "0 12px 32px rgba(0, 0, 0, 0.6)",
  });

  const title = document.createElement("div");
  title.textContent = "ENTER OPERATIVE USERNAME";
  Object.assign(title.style, {
    fontSize: "16px",
    fontWeight: "bold",
    color: "#38f8ff",
    marginBottom: "8px",
  });

  const hint = document.createElement("div");
  hint.textContent = "2-16 chars. Required to play and appear on the leaderboard.";
  Object.assign(hint.style, {
    fontSize: "12px",
    color: "#94a3b8",
    marginBottom: "14px",
  });

  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 16;
  input.value = saved;
  input.placeholder = "e.g. GhostRunner";
  Object.assign(input.style, {
    width: "100%",
    boxSizing: "border-box",
    padding: "10px 12px",
    fontSize: "14px",
    fontFamily: "monospace",
    color: "#f8fafc",
    background: "#020617",
    border: "1px solid #475569",
    borderRadius: "6px",
    outline: "none",
  });

  const errorText = document.createElement("div");
  Object.assign(errorText.style, {
    minHeight: "18px",
    fontSize: "12px",
    color: "#fb7185",
    marginTop: "8px",
    marginBottom: "12px",
  });

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "CONFIRM & PLAY";
  Object.assign(button.style, {
    width: "100%",
    padding: "10px 14px",
    fontSize: "13px",
    fontWeight: "bold",
    fontFamily: "monospace",
    color: "#020617",
    background: "#38f8ff",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
  });

  const submit = () => {
    const cleaned = sanitizeUsername(input.value);
    const err = validateUsername(cleaned);
    if (err) {
      errorText.textContent = err;
      input.focus();
      return;
    }
    localStorage.setItem(USERNAME_STORAGE_KEY, cleaned);
    backdrop.remove();
    onConfirmed(cleaned);
  };

  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  });
  button.addEventListener("click", submit);

  card.append(title, hint, input, errorText, button);
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);

  setTimeout(() => {
    input.focus();
    input.select();
  }, 0);
}
import Phaser from "phaser";
import level1Data from "../../shared/levels/level1.json";
import level2Data from "../../shared/levels/level2.json";
import level3Data from "../../shared/levels/level3.json";
import level4Data from "../../shared/levels/level4.json";
import level5Data from "../../shared/levels/level5.json";
import level6NewData from "../../shared/levels/level6_new.json";
import level6Data from "../../shared/levels/level6.json";
import level7Data from "../../shared/levels/level7.json";
import level8Data from "../../shared/levels/level8.json";
import level9Data from "../../shared/levels/level9.json";
import level10Data from "../../shared/levels/level10.json";
import level12BossData from "../../shared/levels/level12_boss.json";
import {
  isBlockedAt,
  isDoorOpen,
  parseLevel,
  pointKey,
  tileCenterPx,
  type GridPoint,
  type LevelData,
  type ParsedLevel,
} from "../../shared/src/levelTypes";
import {
  LOOP_DURATION_SEC,
  TICK_INTERVAL_MS,
  getSoloMaxLoops,
  type LoopRecording,
  type PlayerActionType,
  type RecordedTick,
} from "../../shared/src/loopTypes";
import { sfx } from "./soundEffects";
import {
  buildBriefingContainer,
  buildLevelSelectorContainer,
  buildSummaryCardContainer,
  type SummaryCardData,
} from "./heistOverlays";
import { SharedLoopClient } from "./loopSync";
import {
  decodeLoopShareCode,
  encodeLoopShareCode,
  type LoopSyncMessage,
} from "../../shared/src/loopSync";

interface ActiveEcho {
  recording: LoopRecording;
  sprite: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
  gemBadge: Phaser.GameObjects.Star;
  trail: Phaser.GameObjects.Arc[];
}

const LEVELS: LevelData[] = [
  ({ ...level1Data, links: (level1Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level2Data, links: (level2Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level3Data, links: (level3Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level4Data, links: (level4Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level5Data, links: (level5Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level6NewData, links: (level6NewData as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level6Data, links: (level6Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level7Data, links: (level7Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level8Data, links: (level8Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level9Data, links: (level9Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level10Data, links: (level10Data as { links?: LevelData["links"] }).links ?? [] } as LevelData),
  ({ ...level12BossData, links: (level12BossData as { links?: LevelData["links"] }).links ?? [] } as LevelData),
];

function detectHardwareTouch(): boolean {
  if (typeof window === "undefined") return false;
  const hasTouchPoints = (navigator.maxTouchPoints ?? 0) > 0;
  const coarsePointer =
    typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return hasTouchPoints || coarsePointer || mobileUA;
}

class HeistScene extends Phaser.Scene {
  private levelIndex = 0;
  private level!: ParsedLevel;
  private worldContainer?: Phaser.GameObjects.Container;
  private doorsGfx?: Phaser.GameObjects.Graphics;
  private platesGfx?: Phaser.GameObjects.Graphics;
  private leversGfx?: Phaser.GameObjects.Graphics;
  private hazardsGfx?: Phaser.GameObjects.Graphics;
  private fogGfx?: Phaser.GameObjects.Graphics;
  private discoveredTileKeys: Set<string> = new Set();
  private minesGfx?: Phaser.GameObjects.Graphics;
  private minePoints: GridPoint[] = [];
  private player!: Phaser.GameObjects.Arc;
  private gemSprite?: Phaser.GameObjects.Star;
  private carriedGemBadge?: Phaser.GameObjects.Star;

  private loopText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private progressBarGfx?: Phaser.GameObjects.Graphics;
  private progressZeroText?: Phaser.GameObjects.Text;
  private progressThirtyText?: Phaser.GameObjects.Text;
  private progressBarWidth = 180;
  private progressBarHeight = 14;
  private statusText!: Phaser.GameObjects.Text;
  private guideText!: Phaser.GameObjects.Text;
  private briefingGroup?: Phaser.GameObjects.Container;
  private briefingVisible = true;
  private selectorGroup?: Phaser.GameObjects.Container;
  private selectorVisible = false;
  private summaryGroup?: Phaser.GameObjects.Container;
  private summaryVisible = false;
  private currentSummary?: SummaryCardData;
  private levelWinTimer?: Phaser.Time.TimerEvent;
  private rewindOverlay?: Phaser.GameObjects.Graphics;
  private rewindBanner?: Phaser.GameObjects.Text;

  // Device & Touch / Mobile controls state
  private hasHardwareTouch = false;
  private showTouchControls = false;
  private stickPointerId: number | null = null;
  private defaultStickOrigin = { x: 110, y: 445 };
  private stickOrigin = { x: 110, y: 445 };
  private stickMaxRadius = 36;
  private stickVec = { x: 0, y: 0 };
  private stickBase?: Phaser.GameObjects.Arc;
  private stickKnob?: Phaser.GameObjects.Arc;
  private touchButtons: Array<{
    bg: Phaser.GameObjects.Rectangle;
    txt: Phaser.GameObjects.Text;
    role: "loop" | "reset" | "menu" | "room" | "copy" | "paste";
    colorHex: number;
  }> = [];

  private activePlateKeys = new Set<string>();
  private toggledLeverKeys = new Set<string>();
  private openDoorKeys = new Set<string>();

  private gemPx = { x: 0, y: 0 };
  private exitPx = { x: 0, y: 0 };
  private spawnPx = { x: 0, y: 0 };
  private playerX = 0;
  private playerY = 0;
  private hasGem = false;
  private attemptGems = 0;
  private attemptTime = 0;
  private currentLevelResets = 0;
  private levelFinished = false;
  private moveSoundCooldownMs = 0;
  private footstepCounter = 0;

  private isRewinding = false;
  private rewindElapsedMs = 0;
  private readonly rewindDurationMs = 1400;
  private rewindTicks: RecordedTick[] = [];
  private joinedEchoNumber = 1;

  private loopNumber = 1;
  private maxLoops = 5;
  private timeLeftSec = LOOP_DURATION_SEC;
  private tickAccumulatorMs = 0;
  private currentTickIndex = 0;
  private pendingAction: PlayerActionType = "none";
  private currentRecordingTicks: RecordedTick[] = [];
  private pastRecordings: LoopRecording[] = [];
  private activeEchoes: ActiveEcho[] = [];

  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyE?: Phaser.Input.Keyboard.Key;
  private keyR?: Phaser.Input.Keyboard.Key;
  private keyL?: Phaser.Input.Keyboard.Key;
  private keyX?: Phaser.Input.Keyboard.Key;
  private keyM?: Phaser.Input.Keyboard.Key;
  private keyC?: Phaser.Input.Keyboard.Key;
  private keyV?: Phaser.Input.Keyboard.Key;
  private keyU?: Phaser.Input.Keyboard.Key;
  private syncClient?: SharedLoopClient;
  private syncText?: Phaser.GameObjects.Text;
  private keyEnter?: Phaser.Input.Keyboard.Key;
  private keySpace?: Phaser.Input.Keyboard.Key;
  private numberKeys: Phaser.Input.Keyboard.Key[] = [];
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };

  private readonly speed = 180;
  private readonly radius = 11;
  private readonly playerColor = 0x22d3ee;

  constructor() {
    super("HeistScene");
  }

  private resetStick(): void {
    this.stickPointerId = null;
    this.stickVec = { x: 0, y: 0 };
    this.stickOrigin = { ...this.defaultStickOrigin };
    this.stickBase?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
    this.stickKnob?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
  }

  private applyTransparentButtonStyle(btn: {
    bg: Phaser.GameObjects.Rectangle;
    txt: Phaser.GameObjects.Text;
    role: "loop" | "reset" | "menu" | "room" | "copy" | "paste";
    colorHex: number;
  }): void {
    btn.bg.setFillStyle(0x0d2240, 0.24);
    btn.bg.setAlpha(0.65);
    btn.txt.setColor("#e2e8f0");
  }

  private position1x3Centered(
    centerX: number,
    rowY: number,
    cellW: number,
    cellH: number,
    gap: number
  ): void {
    const topOrder: Array<"menu" | "reset" | "loop"> = ["menu", "reset", "loop"];
    const bottomOrder: Array<"room" | "copy" | "paste"> = ["room", "copy", "paste"];
    const totalW = cellW * 3 + gap * 2;
    const startX = centerX - totalW / 2 + cellW / 2;

    for (const btn of this.touchButtons) {
      const topIdx = topOrder.indexOf(btn.role as "menu" | "reset" | "loop");
      if (topIdx !== -1) {
        const bx = startX + topIdx * (cellW + gap);
        btn.bg.setSize(cellW, cellH).setPosition(bx, rowY - cellH * 0.62);
        btn.txt.setPosition(bx, rowY - cellH * 0.62);
        continue;
      }
      const botIdx = bottomOrder.indexOf(btn.role as "room" | "copy" | "paste");
      if (botIdx !== -1) {
        const bx = startX + botIdx * (cellW + gap);
        btn.bg.setSize(cellW, cellH).setPosition(bx, rowY + cellH * 0.62);
        btn.txt.setPosition(bx, rowY + cellH * 0.62);
      }
    }
  }

  private applyResponsiveLayout(rawW?: number, rawH?: number): void {
    const viewW = rawW ?? this.scale.width;
    const viewH = rawH ?? this.scale.height;
    const isPortrait = viewH > viewW;
    const isNarrowMobileView = viewW <= 600 || isPortrait;
    this.showTouchControls = this.hasHardwareTouch || isNarrowMobileView;

    const mapW = this.level ? this.level.cols * this.level.data.tileSize : 912;
    const mapH = this.level ? this.level.rows * this.level.data.tileSize : 384;

    this.stickBase?.setVisible(this.showTouchControls);
    this.stickKnob?.setVisible(this.showTouchControls);
    for (const btn of this.touchButtons) {
      btn.bg.setVisible(this.showTouchControls);
      btn.txt.setVisible(this.showTouchControls);
    }

    if (!this.showTouchControls) {
      this.guideText
        ?.setText(
          "Use WASD to move • Avoid red ^ traps • Touch star for gem • Reach green E • R = Loop, X = Reset, L = Menu"
        )
        .setPosition(viewW / 2, viewH - 22)
        .setVisible(true);
    } else {
      this.guideText?.setVisible(false);
    }

    if (isPortrait) {
      const sidePad = 14;
      const topHudHeight = 64;
      const controlsHeight = this.showTouchControls ? 190 : 44;
      const availW = Math.max(180, viewW - sidePad * 2);
      const availH = Math.max(130, viewH - topHudHeight - controlsHeight - 16);
      const scale = Math.min(availW / mapW, availH / mapH);
      const worldX = (viewW - mapW * scale) / 2;
      const worldY = topHudHeight + (availH - mapH * scale) / 2;

      this.worldContainer?.setScale(scale).setPosition(worldX, worldY);
      this.rewindOverlay?.setScale(scale).setPosition(worldX, worldY);
      this.rewindBanner?.setPosition(viewW / 2, worldY + (mapH * scale) / 2);

      if (this.showTouchControls) {
        const mapBottomY = worldY + mapH * scale;
        this.stickMaxRadius = 34;
        this.stickBase?.setRadius(this.stickMaxRadius);

        const stickY = Math.min(viewH - 145, mapBottomY + 56);
        this.defaultStickOrigin = { x: Math.max(58, viewW * 0.17), y: stickY };
        if (this.stickPointerId === null) {
          this.stickOrigin = { ...this.defaultStickOrigin };
          this.stickBase?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
          this.stickKnob?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
        }

        const btnRowY = Math.min(viewH - 96, stickY + 62);
        const gap = 8;
        const cellW = Math.min(92, Math.max(68, Math.floor((viewW - 32 - gap * 2) / 3)));
        this.position1x3Centered(viewW / 2, btnRowY, cellW, 30, gap);
      }
    } else {
      const topPad = 52;
      const bottomControlsBand = this.showTouchControls ? 88 : 40;
      const sidePad = 24;
      const availW = Math.max(200, viewW - sidePad * 2);
      const availH = Math.max(110, viewH - topPad - bottomControlsBand);
      const scale = Math.min(availW / mapW, availH / mapH);
      const worldX = (viewW - mapW * scale) / 2;
      const worldY = topPad + (availH - mapH * scale) / 2;

      this.worldContainer?.setScale(scale).setPosition(worldX, worldY);
      this.rewindOverlay?.setScale(scale).setPosition(worldX, worldY);
      this.rewindBanner?.setPosition(viewW / 2, worldY + (mapH * scale) / 2);

      if (this.showTouchControls) {
        this.stickMaxRadius = 28;
        this.stickBase?.setRadius(this.stickMaxRadius);
        const rowY = Math.max(38, viewH - 42);
        this.defaultStickOrigin = { x: Math.max(56, viewW * 0.1), y: rowY };
        if (this.stickPointerId === null) {
          this.stickOrigin = { ...this.defaultStickOrigin };
          this.stickBase?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
          this.stickKnob?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
        }

        const gap = 10;
        const cellW = Math.min(96, Math.max(72, Math.floor((viewW * 0.56 - gap * 2) / 3)));
        this.position1x3Centered(viewW / 2, rowY, cellW, 30, gap);
      }
    }

    this.updateLoopProgressBar();
    this.statusText?.setWordWrapWidth(viewW - 32);
    this.guideText?.setWordWrapWidth(viewW - 32);
    this.selectorGroup?.setPosition(viewW / 2, viewH / 2);
    this.briefingGroup?.setPosition(viewW / 2, viewH / 2);
    this.summaryGroup?.setPosition(viewW / 2, viewH / 2);
  }

  private hideSummaryCard(): void {
    this.summaryVisible = false;
    this.currentSummary = undefined;
    this.summaryGroup?.destroy();
    this.summaryGroup = undefined;
  }

  private showSummaryCard(data: SummaryCardData): void {
    this.hideSummaryCard();
    this.resetStick();
    this.currentSummary = data;
    this.summaryVisible = true;
    this.summaryGroup = buildSummaryCardContainer(
      this,
      ((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id)),
      this.level.data.name,
      data
    );
  }

  private createMobileControls(): void {
    this.input.addPointer(2);

    this.stickBase = this.add
      .circle(this.stickOrigin.x, this.stickOrigin.y, this.stickMaxRadius, 0x0d2240, 0.28)
      .setStrokeStyle(2, 0x38f8ff, 0.5)
      .setDepth(35)
      .setScrollFactor(0);

    this.stickKnob = this.add
      .circle(this.stickOrigin.x, this.stickOrigin.y, 14, 0x22d3ee, 0.65)
      .setStrokeStyle(2, 0xffffff, 0.75)
      .setDepth(36)
      .setScrollFactor(0);

    const updateStickFromPointer = (ptr: Phaser.Input.Pointer) => {
      if (!this.showTouchControls || this.briefingVisible || this.summaryVisible || this.isRewinding) {
        return;
      }
      const dx = ptr.x - this.stickOrigin.x;
      const dy = ptr.y - this.stickOrigin.y;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, this.stickMaxRadius);
      if (dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        this.stickKnob?.setPosition(
          this.stickOrigin.x + nx * clampedDist,
          this.stickOrigin.y + ny * clampedDist
        );
        const deadzone = 5;
        if (dist <= deadzone) {
          this.stickVec = { x: 0, y: 0 };
        } else {
          const mag = (clampedDist - deadzone) / (this.stickMaxRadius - deadzone);
          this.stickVec = { x: nx * mag, y: ny * mag };
        }
      } else {
        this.stickKnob?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
        this.stickVec = { x: 0, y: 0 };
      }
    };

    this.input.on("pointerdown", (ptr: Phaser.Input.Pointer) => {
      sfx.unlock();
      if (!this.showTouchControls || this.briefingVisible || this.summaryVisible || this.isRewinding) {
        return;
      }
      if (this.stickPointerId === null && ptr.x < this.scale.width * 0.45) {
        this.stickPointerId = ptr.id;
        this.stickOrigin = { x: ptr.x, y: ptr.y };
        this.stickBase?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
        this.stickKnob?.setPosition(this.stickOrigin.x, this.stickOrigin.y);
        this.stickVec = { x: 0, y: 0 };
      }
    });

    this.input.on("pointermove", (ptr: Phaser.Input.Pointer) => {
      if (!this.showTouchControls || this.briefingVisible || this.summaryVisible || this.isRewinding) {
        return;
      }
      if (this.stickPointerId === ptr.id) {
        updateStickFromPointer(ptr);
      }
    });

    this.input.on("pointerup", (ptr: Phaser.Input.Pointer) => {
      if (this.stickPointerId === ptr.id) {
        this.resetStick();
      }
    });

    const makeTouchBtn = (role: "loop" | "menu" | "reset" | "room" | "copy" | "paste", label: string, colorHex: number, onPress: () => void): void => {
      const bg = this.add
        .rectangle(0, 0, 86, 30, 0x0d2240, 0.24)
        .setAlpha(0.65)
        .setStrokeStyle(2, colorHex, 0.8)
        .setDepth(35)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });

      const txt = this.add
        .text(0, 0, label, {
          fontFamily: "monospace",
          fontSize: "10.5px",
          color: "#e2e8f0",
        })
        .setOrigin(0.5)
        .setDepth(36)
        .setScrollFactor(0);

      const entry = { bg, txt, role, colorHex };

      bg.on(
        "pointerdown",
        (
          _ptr: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          ev: Phaser.Types.Input.EventData
        ) => {
          sfx.unlock();
          if (this.briefingVisible || this.summaryVisible) return;
          ev.stopPropagation();
          sfx.playUiClick();
          bg.setFillStyle(colorHex, 0.9);
          bg.setAlpha(1);
          txt.setColor("#06101f");
          onPress();
        }
      );
      bg.on("pointerup", () => this.applyTransparentButtonStyle(entry));
      bg.on("pointerout", () => this.applyTransparentButtonStyle(entry));

      this.touchButtons.push(entry);
    };

    makeTouchBtn("menu", "MENU (L)", 0xc084fc, () => {
      this.setSelectorOpen(!this.selectorVisible);
    });
    makeTouchBtn("reset", "RESET (X)", 0xfb7185, () => {
      this.setSelectorOpen(false);
      this.buildLevel(this.levelIndex);
    });
    makeTouchBtn("loop", "LOOP (R)", 0x38f8ff, () => {
      this.finishCurrentLoop();
    });
    makeTouchBtn("room", "ROOM (U)", 0xa855f7, () => {
      this.promptSwitchRoom();
    });
    makeTouchBtn("copy", "COPY (C)", 0x38bdf8, () => {
      this.copyShareCode();
    });
    makeTouchBtn("paste", "PASTE (V)", 0x4ade80, () => {
      this.importShareCode();
    });
  }

  private createBriefingScreen(): void {
    this.briefingGroup?.destroy();
    this.briefingGroup = buildBriefingContainer(this, () => {
      this.briefingVisible = false;
      this.briefingGroup?.setVisible(false);
    }).setVisible(this.briefingVisible);
  }

  private spawnGemBurst(x: number, y: number): void {
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12;
      const spark = this.add.circle(x, y, 3, 0xffffff);
      this.worldContainer?.add(spark);
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * 32,
        y: y + Math.sin(angle) * 32,
        alpha: 0,
        duration: 350,
        ease: "Quad.easeOut",
        onComplete: () => spark.destroy(),
      });
    }
  }

  private drawDottedLine(
    gfx: Phaser.GameObjects.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const dashLen = 8;
    const gapLen = 6;
    const step = dashLen + gapLen;
    if (dist <= 0) return;

    const ux = dx / dist;
    const uy = dy / dist;
    gfx.lineStyle(2, color, 0.65);

    for (let d = 0; d < dist; d += step) {
      const startX = x1 + ux * d;
      const startY = y1 + uy * d;
      const endDist = Math.min(dist, d + dashLen);
      const endX = x1 + ux * endDist;
      const endY = y1 + uy * endDist;
      gfx.lineBetween(startX, startY, endX, endY);
    }
  }

  private refreshInteractiveVisuals(): void {
    const tileSize = this.level.data.tileSize;
    const nextOpenDoorKeys = new Set<string>();

    this.doorsGfx?.clear();
    for (const door of this.level.doors) {
      const key = pointKey(door);
      const open = isDoorOpen(this.level, door, this.activePlateKeys, this.toggledLeverKeys);
      if (open) {
        nextOpenDoorKeys.add(key);
      }
      const x = door.col * tileSize;
      const y = door.row * tileSize;
      if (this.doorsGfx) {
        if (open) {
          this.doorsGfx.fillStyle(0x4ade80, 0.18);
          this.doorsGfx.fillRect(x + 4, y + 4, tileSize - 8, tileSize - 8);
          this.doorsGfx.lineStyle(2, 0x4ade80, 0.9);
          this.doorsGfx.strokeRect(x + 4, y + 4, tileSize - 8, tileSize - 8);
        } else {
          this.doorsGfx.fillStyle(0xf59e0b, 0.85);
          this.doorsGfx.fillRect(x + 4, y + 4, tileSize - 8, tileSize - 8);
          this.doorsGfx.lineStyle(2, 0xfde047, 1);
          this.doorsGfx.strokeRect(x + 4, y + 4, tileSize - 8, tileSize - 8);
        }
      }
    }

    const newlyOpened = [...nextOpenDoorKeys].some((k) => !this.openDoorKeys.has(k));
    if (newlyOpened) {
      sfx.playDoorUnlock();
    }
    this.openDoorKeys = nextOpenDoorKeys;

    this.platesGfx?.clear();
    for (const plate of this.level.plates) {
      const pressed = this.activePlateKeys.has(pointKey(plate));
      const center = tileCenterPx(plate.col, plate.row, tileSize);
      this.platesGfx?.fillStyle(pressed ? 0x4ade80 : 0xa855f7, pressed ? 0.9 : 0.65);
      this.platesGfx?.fillRect(center.x - 12, center.y - 12, 24, 24);
      this.platesGfx?.lineStyle(2, 0xffffff, 0.85);
      this.platesGfx?.strokeRect(center.x - 12, center.y - 12, 24, 24);
    }

    this.leversGfx?.clear();
    for (const lever of this.level.levers) {
      const on = this.toggledLeverKeys.has(pointKey(lever));
      const center = tileCenterPx(lever.col, lever.row, tileSize);
      this.leversGfx?.fillStyle(on ? 0x4ade80 : 0xf97316, 0.9);
      this.leversGfx?.fillCircle(center.x, center.y, 11);
      this.leversGfx?.lineStyle(2, 0xffffff, 0.9);
      this.leversGfx?.strokeCircle(center.x, center.y, 11);
    }

    this.hazardsGfx?.clear();
    for (const hazard of this.level.hazards) {
      const x = hazard.col * tileSize;
      const y = hazard.row * tileSize;
      this.hazardsGfx?.fillStyle(0xe11d48, 0.35);
      this.hazardsGfx?.fillRect(x + 4, y + 4, tileSize - 8, tileSize - 8);
      this.hazardsGfx?.lineStyle(2, 0xfb7185, 0.95);
      this.hazardsGfx?.strokeRect(x + 4, y + 4, tileSize - 8, tileSize - 8);
      this.hazardsGfx?.fillStyle(0xfb7185, 1);
      this.hazardsGfx?.fillTriangle(
        x + tileSize * 0.25,
        y + tileSize * 0.72,
        x + tileSize * 0.5,
        y + tileSize * 0.25,
        x + tileSize * 0.75,
        y + tileSize * 0.72
      );
    }
  }

  private updatePlatesFromEntities(positions: Array<{ x: number; y: number }>): void {
    const tileSize = this.level.data.tileSize;
    this.activePlateKeys.clear();

    for (const plate of this.level.plates) {
      const center = tileCenterPx(plate.col, plate.row, tileSize);
      const isSteppedOn = positions.some(
        (pos) => Phaser.Math.Distance.Between(pos.x, pos.y, center.x, center.y) <= tileSize * 0.65
      );
      if (isSteppedOn) {
        this.activePlateKeys.add(pointKey(plate));
      }
    }
  }

  private checkHazardHit(): void {
    if (this.isRewinding || this.levelFinished) return;
    const tileSize = this.level.data.tileSize;
    for (const mine of this.minePoints) {
      const center = tileCenterPx(mine.col, mine.row, tileSize);
      const dist = Phaser.Math.Distance.Between(this.playerX, this.playerY, center.x, center.y);
      if (dist <= tileSize * 0.34) {
        this.playerX = this.spawnPx.x;
        this.playerY = this.spawnPx.y;
        this.player?.setPosition(this.playerX, this.playerY);
        sfx.playTrapHit();
        this.statusText.setText("MINE HIT! Teleported to spawn (+1 loop)").setColor("#facc15");
        this.finishCurrentLoop();
        return;
      }
    }
    for (const hazard of this.level.hazards) {
      const center = tileCenterPx(hazard.col, hazard.row, tileSize);
      const dist = Phaser.Math.Distance.Between(this.playerX, this.playerY, center.x, center.y);
      if (dist <= tileSize * 0.36) {
        sfx.playTrapHit();
        this.statusText.setText("TRAP HIT! Rewinding loop...").setColor("#fb7185");
        this.finishCurrentLoop();
        return;
      }
    }
  }

  private checkAutoGemPickup(): void {
    if (this.hasGem || !this.gemSprite?.visible) return;
    const distToGem = Phaser.Math.Distance.Between(
      this.playerX,
      this.playerY,
      this.gemPx.x,
      this.gemPx.y
    );
    if (distToGem <= 26) {
      this.hasGem = true;
      this.gemSprite.setVisible(false);
      this.carriedGemBadge?.setVisible(true);
      this.spawnGemBurst(this.gemPx.x, this.gemPx.y);
      sfx.playGemPickup();
      this.statusText.setText("Gem auto-collected! Carry it to green E").setColor("#4ade80");
    }
  }

  private triggerUseAction(actorX: number, actorY: number, playAudio = false): void {
    const tileSize = this.level.data.tileSize;
    for (const lever of this.level.levers) {
      const center = tileCenterPx(lever.col, lever.row, tileSize);
      if (Phaser.Math.Distance.Between(actorX, actorY, center.x, center.y) <= 36) {
        const key = pointKey(lever);
        const nowOn = !this.toggledLeverKeys.has(key);
        if (nowOn) {
          this.toggledLeverKeys.add(key);
        } else {
          this.toggledLeverKeys.delete(key);
        }
        if (playAudio) {
          sfx.playLeverToggle(nowOn);
        }
      }
    }
  }

  private drawScanLines(mapWidth: number, mapHeight: number, offsetY: number): void {
    if (!this.rewindOverlay) return;
    this.rewindOverlay.clear();
    this.rewindOverlay.fillStyle(0x06162d, 0.22);
    this.rewindOverlay.fillRect(0, 0, mapWidth, mapHeight);
    this.rewindOverlay.lineStyle(1, 0x38f8ff, 0.22);
    for (let y = (offsetY % 8) - 8; y < mapHeight; y += 8) {
      this.rewindOverlay.lineBetween(0, y, mapWidth, y);
    }
  }

  private clearEchoes(): void {
    for (const echo of this.activeEchoes) {
      echo.sprite.destroy();
      echo.label.destroy();
      echo.gemBadge.destroy();
      for (const dot of echo.trail) {
        dot.destroy();
      }
    }
    this.activeEchoes = [];
  }

  private promptSwitchRoom(): void {
    sfx.unlock();
    const currentRoom = this.syncClient?.roomCode ?? "HEIST1";
    const nextRoom =
      typeof window !== "undefined"
        ? window.prompt("Enter Sync Room Code (e.g. HEIST1, ROOM2):", currentRoom)
        : null;
    if (nextRoom && nextRoom.trim().length > 0) {
      const cleanRoom = nextRoom.trim().toUpperCase().slice(0, 12);
      this.syncClient?.setRoom(cleanRoom);
      this.syncText?.setText("Sync: " + cleanRoom);
      this.syncClient?.sendJoin(this.levelIndex);
      this.statusText
        .setText("Switched to room " + cleanRoom + " - waiting for sync")
        .setColor("#c084fc");
    }
  }

  private copyShareCode(): void {
    sfx.unlock();
    const code = encodeLoopShareCode(
      this.syncClient?.roomCode ?? "HEIST1",
      this.levelIndex,
      this.pastRecordings
    );
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).catch(() => {
        if (typeof window !== "undefined") {
          window.prompt("Copy this Loop Share Code:", code);
        }
      });
    } else if (typeof window !== "undefined") {
      window.prompt("Copy this Loop Share Code:", code);
    }
    this.statusText
      .setText("Copied Loop Share Code (" + this.pastRecordings.length + " loop(s))!")
      .setColor("#c084fc");
  }

  private importShareCode(): void {
    sfx.unlock();
    const input = typeof window !== "undefined" ? window.prompt("Paste Loop Share Code:") : null;
    if (input) {
      const decoded = decodeLoopShareCode(input);
      if (decoded && decoded.levelIndex < LEVELS.length) {
        this.syncClient?.setRoom(decoded.roomCode);
        this.syncText?.setText("Sync: " + decoded.roomCode);
        this.buildLevel(decoded.levelIndex, false);
        this.pastRecordings = [...decoded.recordings];
        this.startLoopState(1);
        this.statusText
          .setText("Imported " + decoded.recordings.length + " echo loop(s) into Lvl " + (decoded.levelIndex + 1) + "!")
          .setColor("#4ade80");
      } else {
        this.statusText.setText("Invalid Loop Share Code").setColor("#fb7185");
      }
    }
  }

  private setSelectorOpen(open: boolean): void {
    this.selectorVisible = open;
    this.selectorGroup?.setVisible(open);
  }

  private createLevelSelectorOverlay(): void {
    this.selectorGroup?.destroy();
    this.selectorGroup = buildLevelSelectorContainer(
      this,
      LEVELS,
      this.levelIndex,
      (idx) => {
        this.setSelectorOpen(false);
        this.buildLevel(idx);
      }
    );
  }

  private buildLevel(idx: number, broadcastReset = true): void {
    this.hideSummaryCard();
    this.resetStick();
    this.levelWinTimer?.remove();
    this.levelWinTimer = undefined;
    this.levelIndex = idx;
    this.pastRecordings = [];
    this.toggledLeverKeys.clear();
    this.activePlateKeys.clear();
    this.openDoorKeys.clear();
    this.moveSoundCooldownMs = 0;
    this.footstepCounter = 0;

    this.worldContainer?.destroy();
    this.worldContainer = this.add.container(0, 0);

    this.level = parseLevel(LEVELS[this.levelIndex]);
    this.maxLoops = getSoloMaxLoops(((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id)));
    const { tileSize, name } = this.level.data;
    const mapWidth = this.level.cols * tileSize;
    const mapHeight = this.level.rows * tileSize;

    const gfx = this.add.graphics();
    this.worldContainer.add(gfx);

    gfx.fillStyle(0x071024, 1);
    gfx.fillRect(0, 0, mapWidth, mapHeight);

    gfx.lineStyle(1, 0x13294b, 0.7);
    for (let c = 0; c <= this.level.cols; c++) {
      const x = c * tileSize;
      gfx.lineBetween(x, 0, x, mapHeight);
    }
    for (let r = 0; r <= this.level.rows; r++) {
      const y = r * tileSize;
      gfx.lineBetween(0, y, mapWidth, y);
    }

    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        if (this.level.data.grid[r][c] === "#") {
          const x = c * tileSize;
          const y = r * tileSize;
          gfx.fillStyle(0x0d2240, 1);
          gfx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
          gfx.lineStyle(2, 0x29b6f6, 0.95);
          gfx.strokeRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
        }
      }
    }

    const linksGfx = this.add.graphics();
    this.worldContainer.add(linksGfx);
    for (const lnk of this.level.links) {
      const a = tileCenterPx(lnk.source.col, lnk.source.row, tileSize);
      const b = tileCenterPx(lnk.target.col, lnk.target.row, tileSize);
      this.drawDottedLine(linksGfx, a.x, a.y, b.x, b.y, 0xc084fc);
    }

    this.minesGfx = this.add.graphics();
    this.hazardsGfx = this.add.graphics();
            this.minesGfx?.clear();
    if (((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id)) >= 6) {
      const fixedMinesByLevel: Record<number, GridPoint[]> = {
        6: [
          { col: 3, row: 2 },
          { col: 7, row: 3 },
          { col: 11, row: 2 },
          { col: 15, row: 4 },
          { col: 6, row: 7 },
          { col: 14, row: 8 },
        ],
        7: [
          { col: 3, row: 2 },
          { col: 8, row: 2 },
          { col: 13, row: 3 },
          { col: 5, row: 6 },
          { col: 11, row: 7 },
          { col: 16, row: 8 },
        ],
        8: [
          { col: 4, row: 2 },
          { col: 9, row: 3 },
          { col: 14, row: 2 },
          { col: 6, row: 6 },
          { col: 12, row: 7 },
          { col: 17, row: 6 },
        ],
        9: [
          { col: 3, row: 3 },
          { col: 8, row: 2 },
          { col: 13, row: 4 },
          { col: 5, row: 7 },
          { col: 10, row: 8 },
          { col: 16, row: 7 },
        ],
        10: [
          { col: 4, row: 2 },
          { col: 9, row: 4 },
          { col: 14, row: 2 },
          { col: 6, row: 7 },
          { col: 12, row: 6 },
          { col: 17, row: 8 },
        ],
        11: [
          { col: 3, row: 2 },
          { col: 7, row: 4 },
          { col: 12, row: 2 },
          { col: 16, row: 3 },
          { col: 5, row: 7 },
          { col: 11, row: 8 },
          { col: 15, row: 7 },
        ],
        12: [
          { col: 3, row: 2 },
          { col: 8, row: 3 },
          { col: 13, row: 2 },
          { col: 18, row: 4 },
          { col: 6, row: 7 },
          { col: 11, row: 8 },
          { col: 16, row: 7 },
        ],
      };

      const rawMines = fixedMinesByLevel[((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id))] ?? [];
      const forbiddenKeys = new Set<string>([
        pointKey(this.level.spawn),
        pointKey(this.level.exitPos),
        pointKey(this.level.gemPos),
        ...this.level.plates.map(pointKey),
        ...this.level.levers.map(pointKey),
        ...this.level.doors.map(pointKey),
        ...this.level.hazards.map(pointKey),
      ]);

      const canReachExit = (extraMineKeys: Set<string>): boolean => {
        const startKey = pointKey(this.level.spawn);
        const goalKey = pointKey(this.level.exitPos);
        if (extraMineKeys.has(startKey) || extraMineKeys.has(goalKey)) return false;

        const visited = new Set<string>([startKey]);
        const queue: GridPoint[] = [this.level.spawn];
        const dirs = [
          { dc: 1, dr: 0 },
          { dc: -1, dr: 0 },
          { dc: 0, dr: 1 },
          { dc: 0, dr: -1 },
        ];

        while (queue.length > 0) {
          const cur = queue.shift()!;
          const curKey = pointKey(cur);
          if (curKey === goalKey) return true;

          for (const d of dirs) {
            const nc = cur.col + d.dc;
            const nr = cur.row + d.dr;
            if (nr < 0 || nr >= this.level.rows || nc < 0 || nc >= this.level.cols) continue;
            const nKey = `${nc},${nr}`;
            if (visited.has(nKey) || extraMineKeys.has(nKey)) continue;
            const ch = this.level.data.grid[nr]?.[nc];
            if (!ch || ch === "#") continue;
            visited.add(nKey);
            queue.push({ col: nc, row: nr });
          }
        }
        return false;
      };

      const activeMineKeys = new Set<string>();
      for (const pt of rawMines) {
        const key = pointKey(pt);
        const distFromSpawn = Math.abs(pt.col - this.level.spawn.col) + Math.abs(pt.row - this.level.spawn.row);
        const distFromExit = Math.abs(pt.col - this.level.exitPos.col) + Math.abs(pt.row - this.level.exitPos.row);
        if (
          pt.row > 0 &&
          pt.row < this.level.rows - 1 &&
          pt.col > 0 &&
          pt.col < this.level.cols - 1 &&
          distFromSpawn >= 3 &&
          distFromExit >= 2 &&
          this.level.data.grid[pt.row]?.[pt.col] === "." &&
          !forbiddenKeys.has(key) &&
          !activeMineKeys.has(key)
        ) {
          const trialKeys = new Set<string>(activeMineKeys);
          trialKeys.add(key);
          if (canReachExit(trialKeys)) {
            activeMineKeys.add(key);
            this.minePoints.push(pt);
            const center = tileCenterPx(pt.col, pt.row, tileSize);
            this.minesGfx?.lineStyle(2, 0xfacc15, 0.95);
            this.minesGfx?.strokeCircle(center.x, center.y, tileSize * 0.24);
            this.minesGfx?.fillStyle(0xf59e0b, 0.85);
            this.minesGfx?.fillCircle(center.x, center.y, tileSize * 0.11);
          }
        }
      }
    }
    this.platesGfx = this.add.graphics();
    this.leversGfx = this.add.graphics();
    this.doorsGfx = this.add.graphics();
    this.worldContainer.add([this.minesGfx, this.hazardsGfx, this.platesGfx, this.leversGfx, this.doorsGfx]);

    this.exitPx = tileCenterPx(this.level.exitPos.col, this.level.exitPos.row, tileSize);
    gfx.lineStyle(2, 0x4ade80, 0.9);
    gfx.strokeRect(this.exitPx.x - 16, this.exitPx.y - 16, 32, 32);
    const exitLabel = this.add
      .text(this.exitPx.x, this.exitPx.y, "E", {
        fontFamily: "monospace",
        fontSize: "16px",
        color: "#4ade80",
      })
      .setOrigin(0.5);
    this.worldContainer.add(exitLabel);

    this.gemPx = tileCenterPx(this.level.gemPos.col, this.level.gemPos.row, tileSize);
    this.gemSprite = this.add.star(this.gemPx.x, this.gemPx.y, 4, 7, 15, 0xffffff).setAngle(45);
    this.worldContainer.add(this.gemSprite);

    this.spawnPx = tileCenterPx(this.level.spawn.col, this.level.spawn.row, tileSize);
    this.playerX = this.spawnPx.x;
    this.playerY = this.spawnPx.y;
    this.player = this.add.circle(this.playerX, this.playerY, this.radius, this.playerColor);
    this.player.setStrokeStyle(2, 0xffffff).setDepth(16);
    this.worldContainer.add(this.player);

    this.carriedGemBadge = this.add
      .star(this.playerX, this.playerY - 22, 4, 4, 8, 0xffffff)
      .setVisible(false);
    this.worldContainer.add(this.carriedGemBadge);
    this.discoveredTileKeys.clear();
    this.fogGfx = this.add.graphics();
    this.fogGfx.setDepth(15); this.worldContainer.add(this.fogGfx);

    this.rewindOverlay?.destroy();
    this.rewindBanner?.destroy();
    this.rewindOverlay = this.add.graphics().setDepth(20);
    this.rewindBanner = this.add
      .text(this.scale.width / 2, this.scale.height / 2, "", {
        fontFamily: "monospace",
        fontSize: "16px",
        color: "#38f8ff",
        backgroundColor: "#071024",
        padding: { x: 14, y: 8 },
      })
      .setOrigin(0.5)
      .setDepth(21)
      .setVisible(false);

    this.startLoopState(1);
    this.statusText.setText(`Level ${((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id))}: ${name}`);
    this.applyResponsiveLayout(this.scale.width, this.scale.height);
    if (broadcastReset) {
      this.syncClient?.sendLevelReset(this.levelIndex);
    }

  }
  private revealFogAround(px: number, py: number): void {
    if (!this.level || !this.fogGfx) return;
    const tileSize = this.level.data.tileSize;
    const centerCol = Math.floor(px / tileSize);
    const centerRow = Math.floor(py / tileSize);

    this.discoveredTileKeys.clear();
    for (let r = centerRow - 1; r <= centerRow + 1; r++) {
      for (let c = centerCol - 1; c <= centerCol + 1; c++) {
        if (r >= 0 && r < this.level.rows && c >= 0 && c < this.level.cols) {
          this.discoveredTileKeys.add(`${c},${r}`);
        }
      }
    }
    this.redrawFogOverlay();
  }

  private redrawFogOverlay(): void {
    if (!this.level || !this.fogGfx) return;
    const tileSize = this.level.data.tileSize;
    this.fogGfx.clear();
    this.fogGfx.fillStyle(0x020617, 1);

    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        if (!this.discoveredTileKeys.has(`${c},${r}`)) {
          this.fogGfx.fillRect(c * tileSize, r * tileSize, tileSize, tileSize);
        }
      }
    }
  }
  private updateLoopProgressBar(): void {
    const viewW = this.scale.width;
    const barW = this.progressBarWidth;
    const barH = 18;
    const barX = Math.round(viewW / 2 - barW / 2);
    const barY = 10;

    const elapsed = Math.min(
      LOOP_DURATION_SEC,
      Math.max(0, LOOP_DURATION_SEC - this.timeLeftSec)
    );
    const ratio = LOOP_DURATION_SEC > 0 ? elapsed / LOOP_DURATION_SEC : 0;

    const pad = 2;
    const innerW = Math.max(0, barW - pad * 2);
    const fillH = Math.max(6, barH - pad * 2);
    const fillW = Math.round(innerW * Math.max(0, Math.min(1, ratio)));
    const fillX = barX + pad;
    const fillY = barY + pad;

    if (this.progressBarGfx) {
      this.progressBarGfx.clear();
      this.progressBarGfx.fillStyle(0x0f172a, 0.95);
      this.progressBarGfx.fillRect(barX, barY, barW, barH);
      this.progressBarGfx.lineStyle(2, 0x94a3b8, 0.95);
      this.progressBarGfx.strokeRect(barX, barY, barW, barH);
      if (fillW > 0) {
        this.progressBarGfx.fillStyle(0xffffff, 1);
        this.progressBarGfx.fillRect(fillX, fillY, fillW, fillH);
      }
    }

    this.progressZeroText?.setPosition(barX - 8, barY + barH / 2);
    this.progressThirtyText?.setPosition(barX + barW + 8, barY + barH / 2);
    this.timerText?.setVisible(false);
  }


private startLoopState(nextLoopNum: number): void {
    this.hideSummaryCard();
    this.resetStick();
    this.loopNumber = nextLoopNum;
    this.timeLeftSec = LOOP_DURATION_SEC;
    this.tickAccumulatorMs = 0;
    this.currentTickIndex = 0;
    this.pendingAction = "none";
    this.currentRecordingTicks = [];
    this.hasGem = false;
    this.attemptGems = 0;
    this.attemptTime = 0;
    this.levelFinished = false;
    this.isRewinding = false;
    this.rewindElapsedMs = 0;
    this.rewindTicks = [];
    this.toggledLeverKeys.clear();
    this.activePlateKeys.clear();
    this.rewindOverlay?.clear();
    this.rewindBanner?.setVisible(false);
    this.moveSoundCooldownMs = 0;

    this.playerX = this.spawnPx.x;
    this.playerY = this.spawnPx.y;
    this.player.setPosition(this.playerX, this.playerY).setAlpha(1);
    this.revealFogAround(this.playerX, this.playerY);
    this.gemSprite?.setVisible(true);
    this.carriedGemBadge?.setVisible(false).setPosition(this.playerX, this.playerY - 22);

    this.clearEchoes();
    for (const rec of this.pastRecordings) {
      const startTick = rec.ticks[0];
      const sx = startTick ? startTick.x : this.spawnPx.x;
      const sy = startTick ? startTick.y : this.spawnPx.y;
      const sprite = this.add.circle(sx, sy, this.radius, rec.colorHex, 0.5);
      sprite.setStrokeStyle(2, 0xffffff, 0.7);

      const label = this.add
        .text(sx, sy - 24, `#${rec.loopNumber}`, {
          fontFamily: "monospace",
          fontSize: "12px",
          color: "#e0f2fe",
        })
        .setOrigin(0.5);

      const gemBadge = this.add
        .star(sx, sy - 36, 4, 3.5, 7, 0xfef08a, 0.95)
        .setVisible(Boolean(startTick?.hasGem));

      const trail: Phaser.GameObjects.Arc[] = [];
      for (let i = 0; i < 4; i++) {
        const dot = this.add.circle(sx, sy, Math.max(3, 9 - i * 2), rec.colorHex, 0.25 - i * 0.05);
        trail.push(dot);
      }

      this.worldContainer?.add([sprite, label, gemBadge, ...trail]);
      this.activeEchoes.push({ recording: rec, sprite, label, gemBadge, trail });
    }

    this.updatePlatesFromEntities([{ x: this.playerX, y: this.playerY }]);
    this.refreshInteractiveVisuals();

    this.loopText.setText(`Loop ${this.loopNumber}/${this.maxLoops}`);
    this.updateLoopProgressBar();
    this.statusText
      .setText(`Lvl ${((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id))} (${this.level.data.name})`)
      .setColor("#fde047");
  }

  private finishCurrentLoop(): void {
    if (this.levelFinished || this.isRewinding || this.briefingVisible || this.summaryVisible) return;

    this.resetStick();

    const completedRecording: LoopRecording = {
      loopNumber: this.loopNumber,
      colorHex: this.playerColor,
      ticks: [...this.currentRecordingTicks],
    };
    this.pastRecordings.push(completedRecording);
    this.syncClient?.sendLoopRecorded(this.levelIndex, completedRecording);

    if (this.loopNumber >= this.maxLoops) {
      this.levelFinished = true;
        const submitFn = (
          window as unknown as {
            submitEchoScore?: (
              loops: number,
              timeSec: number,
              levelId?: number,
              resetsForBestRun?: number,
              hasGem?: boolean
            ) => Promise<unknown>;
          }
        ).submitEchoScore;
        if (submitFn) {
          const completedSec = Math.max(0.01, Number((this.attemptTime || (30 - this.timeLeftSec)).toFixed(2)));
          const activeLvl = ((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id));
          void submitFn(
            this.loopNumber,
            completedSec,
            activeLvl,
            this.currentLevelResets,
            this.hasGem || this.attemptGems > 0
          );
        }
      sfx.playTrapHit();
      this.statusText.setText("OUT OF TIME LOOPS!").setColor("#fb7185");
      this.showSummaryCard({
        mode: "out_of_loops",
        title: "OUT OF TIME LOOPS",
        subtitle: `All ${this.maxLoops} loops used on ${this.level.data.name}`,
        statsLines: [
          `Loops Used: ${this.loopNumber} / ${this.maxLoops} (Par ${this.level.data.parLoops})`,
          `Echoes Recorded: ${this.pastRecordings.length}`,
          `Tip: Press X or tap below to retry this level`,
        ],
        primaryLabel: "RETRY LEVEL (X)",
        onPrimary: () => this.buildLevel(this.levelIndex),
      });
      return;
    }

    if (completedRecording.ticks.length === 0) {
      this.startLoopState(this.loopNumber + 1);
      return;
    }

    sfx.playRewind();
    this.isRewinding = true;
    this.rewindElapsedMs = 0;
    this.rewindTicks = completedRecording.ticks;
    this.joinedEchoNumber = completedRecording.loopNumber;
    this.player.setAlpha(0.65);
    this.carriedGemBadge?.setVisible(false);
    this.rewindBanner
      ?.setText(`REWINDING... Echo ${this.joinedEchoNumber} joins the crew`)
      .setVisible(true);
    this.statusText.setText("Rewinding time...").setColor("#38f8ff");
  }

  private updateRewind(deltaMs: number): void {
    if (!this.level) {
      this.isRewinding = false;
      return;
    }

    const mapWidth = this.level.cols * this.level.data.tileSize;
    const mapHeight = this.level.rows * this.level.data.tileSize;

    this.rewindElapsedMs += Math.max(0, deltaMs);
    const progress = Math.min(1, this.rewindElapsedMs / this.rewindDurationMs);

    if (this.rewindTicks.length > 0) {
      const idx = Math.max(
        0,
        Math.min(
          this.rewindTicks.length - 1,
          Math.floor((1 - progress) * (this.rewindTicks.length - 1))
        )
      );
      const frame = this.rewindTicks[idx];
      if (frame && Number.isFinite(frame.x) && Number.isFinite(frame.y)) {
        this.playerX = frame.x;
        this.playerY = frame.y;
        this.player?.setPosition(this.playerX, this.playerY);
      }
    }

    this.drawScanLines(mapWidth, mapHeight, this.rewindElapsedMs * 0.08);

    if (this.rewindElapsedMs >= this.rewindDurationMs) {
      this.startLoopState(this.loopNumber + 1);
    }
  }

  create(): void {
    this.hasHardwareTouch = detectHardwareTouch();

    this.loopText = this.add
      .text(16, 12, "Loop 1/5", {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#38f8ff",
      })
      .setDepth(30)
      .setScrollFactor(0);

    this.progressBarGfx = this.add.graphics().setDepth(50).setScrollFactor(0).setVisible(true);
    this.progressZeroText = this.add
      .text(0, 0, "0", {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#e2e8f0",
      })
      .setOrigin(1, 0.5)
      .setDepth(50)
      .setScrollFactor(0)
      .setVisible(true);
    this.progressThirtyText = this.add
      .text(0, 0, "30", {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#e2e8f0",
      })
      .setOrigin(0, 0.5)
      .setDepth(50)
      .setScrollFactor(0)
      .setVisible(true);
    this.timerText = this.add
      .text(this.scale.width / 2, 10, "30.0s", {
        fontFamily: "monospace",
        fontSize: "20px",
        color: "#f8fafc",
      })
      .setOrigin(0.5, 0)
      .setDepth(30)
      .setScrollFactor(0);
    this.updateLoopProgressBar();

    this.statusText = this.add
      .text(16, 32, "", {
        fontFamily: "monospace",
        fontSize: "12px",
        color: "#fde047",
      })
      .setDepth(30)
      .setScrollFactor(0);

    this.guideText = this.add
      .text(this.scale.width / 2, this.scale.height - 22, "", {
        fontFamily: "monospace",
        fontSize: "12px",
        color: "#93c5fd",
      })
      .setOrigin(0.5)
      .setDepth(30)
      .setScrollFactor(0);

    this.createLevelSelectorOverlay();
    this.createMobileControls();
    this.createBriefingScreen();

    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.keyE = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
      this.keyR = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
      this.keyL = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.L);
      this.keyX = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.X);
      this.keyM = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.M);
      this.keyC = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.C);
      this.keyV = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.V);
      this.keyU = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.U);
      this.keyEnter = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
      this.keySpace = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
      this.numberKeys = [
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.THREE),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.FOUR),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.FIVE),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SIX),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SEVEN),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.EIGHT),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.NINE),
        this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ZERO),
      ];
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
    }

    this.scale.on("resize", (gameSize: Phaser.Structs.Size) => {
      this.createBriefingScreen();
      if (this.summaryVisible && this.currentSummary) {
        this.showSummaryCard(this.currentSummary);
      }
      this.applyResponsiveLayout(gameSize.width, gameSize.height);
    });

    if (typeof window !== "undefined") {
      window.addEventListener("orientationchange", () => {
        setTimeout(() => {
          this.scale.refresh();
          this.applyResponsiveLayout(this.scale.width, this.scale.height);
        }, 120);
      });
    }

    this.input.keyboard?.on("keydown", () => {
      sfx.unlock();
    });

    this.syncText = this.add
      .text(this.scale.width - 16, 12, "Sync: HEIST1", {
        fontFamily: "monospace",
        fontSize: "12px",
        color: "#c084fc",
      })
      .setOrigin(1, 0)
      .setDepth(30)
      .setScrollFactor(0);

    this.syncClient = new SharedLoopClient("HEIST1");
    this.syncClient.onMessage((msg: LoopSyncMessage) => {
      if (msg.type === "join_room") {
        if (this.pastRecordings.length > 0 && msg.levelIndex === this.levelIndex) {
          this.syncClient?.sendFullSync(this.levelIndex, this.pastRecordings);
        }
      } else if (msg.type === "sync_state") {
        if (msg.levelIndex === this.levelIndex && msg.recordings.length > this.pastRecordings.length) {
          this.pastRecordings = [...msg.recordings];
          this.startLoopState(this.loopNumber);
          this.statusText
            .setText("Synced echo loop(s) from room " + msg.roomCode)
            .setColor("#c084fc");
        }
      } else if (msg.type === "loop_recorded") {
        if (msg.levelIndex === this.levelIndex) {
          const exists = this.pastRecordings.some(
            (r) => r.loopNumber === msg.recording.loopNumber && r.ticks.length === msg.recording.ticks.length
          );
          if (!exists) {
            this.pastRecordings.push(msg.recording);
            this.startLoopState(this.loopNumber);
            this.statusText
              .setText("New echo loop #" + msg.recording.loopNumber + " synced from " + msg.roomCode + "!")
              .setColor("#c084fc");
          }
        }
      } else if (msg.type === "reset_level") {
        if (msg.levelIndex === this.levelIndex) {
          this.buildLevel(msg.levelIndex, false);
          this.statusText
            .setText("Level reset synced from room " + msg.roomCode)
            .setColor("#c084fc");
        }
      }
    });

    this.buildLevel(0, false);
    this.syncClient.sendJoin(0);
  }

  private canOccupy(px: number, py: number): boolean {
    const tileSize = this.level.data.tileSize;
    const points: GridPoint[] = [
      { col: Math.floor((px - this.radius) / tileSize), row: Math.floor((py - this.radius) / tileSize) },
      { col: Math.floor((px + this.radius) / tileSize), row: Math.floor((py - this.radius) / tileSize) },
      { col: Math.floor((px - this.radius) / tileSize), row: Math.floor((py + this.radius) / tileSize) },
      { col: Math.floor((px + this.radius) / tileSize), row: Math.floor((py + this.radius) / tileSize) },
    ];

    for (const pt of points) {
      if (isBlockedAt(this.level, pt.col, pt.row, this.openDoorKeys)) {
        return false;
      }
    }
    return true;
  }

  private stepSimulationTick(): void {
    this.currentRecordingTicks.push({
      tick: this.currentTickIndex,
      x: Number(this.playerX.toFixed(1)),
      y: Number(this.playerY.toFixed(1)),
      hasGem: this.hasGem,
      action: this.pendingAction,
    });
    this.pendingAction = "none";

    const entityPositions: Array<{ x: number; y: number }> = [
      { x: this.playerX, y: this.playerY },
    ];

    for (const echo of this.activeEchoes) {
      if (echo.recording.ticks.length > 0) {
        const clampedIdx = Math.min(this.currentTickIndex, echo.recording.ticks.length - 1);
        const frame = echo.recording.ticks[clampedIdx];
        const prevX = echo.sprite.x;
        const prevY = echo.sprite.y;
        echo.sprite.setPosition(frame.x, frame.y);
        echo.label.setPosition(frame.x, frame.y - 24);
        echo.gemBadge
          .setPosition(frame.x, frame.y - 36)
          .setVisible(Boolean(frame.hasGem));
        if (echo.trail.length > 0) {
          echo.trail[0].setPosition(prevX, prevY);
          for (let i = echo.trail.length - 1; i >= 1; i--) {
            echo.trail[i].setPosition(echo.trail[i - 1].x, echo.trail[i - 1].y);
          }
        }
        if (this.currentTickIndex < echo.recording.ticks.length && frame.action === "use") {
          this.triggerUseAction(frame.x, frame.y, false);
        }
        entityPositions.push({ x: frame.x, y: frame.y });
      }
    }

    this.updatePlatesFromEntities(entityPositions);
    this.refreshInteractiveVisuals();

    const tileSize = this.level.data.tileSize;
    const col = Math.floor(this.playerX / tileSize);
    const row = Math.floor(this.playerY / tileSize);
    const doorStatus = this.openDoorKeys.size > 0 ? "Door OPEN" : "Door CLOSED";
    if (!this.hasGem && !this.levelFinished) {
      this.statusText.setText(
        `Lvl ${((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id))} (${col},${row}) | ${doorStatus}`
      );
    }

    this.currentTickIndex += 1;
  }

  update(time: number, deltaMs: number): void {
    const safeDeltaMs = Math.min(100, Math.max(0, deltaMs));

    if (this.briefingVisible) {
      if (
        (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter)) ||
        (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace))
      ) {
        sfx.unlock();
        sfx.playUiClick();
        this.briefingVisible = false;
        this.briefingGroup?.setVisible(false);
      }
      return;
    }

    if (this.summaryVisible && this.currentSummary) {
      if (
        (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter)) ||
        (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace)) ||
        (this.keyX && Phaser.Input.Keyboard.JustDown(this.keyX))
      ) {
        sfx.unlock();
        sfx.playUiClick();
        this.currentSummary.onPrimary();
      }
      return;
    }

    if (this.keyC && Phaser.Input.Keyboard.JustDown(this.keyC)) {
      this.copyShareCode();
      return;
    }

    if (this.keyU && Phaser.Input.Keyboard.JustDown(this.keyU)) {
      this.promptSwitchRoom();
      return;
    }

    if (this.keyV && Phaser.Input.Keyboard.JustDown(this.keyV)) {
      this.importShareCode();
      return;
    }

    if (this.keyM && Phaser.Input.Keyboard.JustDown(this.keyM)) {
      sfx.unlock();
      sfx.muted = !sfx.muted;
      this.statusText
        .setText(sfx.muted ? "Sound MUTED (press M to unmute)" : "Sound ON (press M to mute)")
        .setColor(sfx.muted ? "#fb7185" : "#4ade80");
      return;
    }

    if (this.keyL && Phaser.Input.Keyboard.JustDown(this.keyL)) {
      sfx.unlock();
      sfx.playUiClick();
      this.setSelectorOpen(!this.selectorVisible);
      return;
    }

    if (this.keyX && Phaser.Input.Keyboard.JustDown(this.keyX)) {
      sfx.unlock();
      sfx.playUiClick();
      this.setSelectorOpen(false);
      this.buildLevel(this.levelIndex);
      return;
    }

    for (let i = 0; i < this.numberKeys.length; i++) {
      const k = this.numberKeys[i];
      if (k && Phaser.Input.Keyboard.JustDown(k) && i < LEVELS.length) {
        sfx.unlock();
        sfx.playUiClick();
        this.setSelectorOpen(false);
        this.buildLevel(i);
        return;
      }
    }

    if (this.selectorVisible) {
      return;
    }

    if (this.gemSprite && this.gemSprite.visible) {
      this.gemSprite.setAngle(45 + Math.sin(time * 0.003) * 18);
    }

    if (this.isRewinding) {
      this.updateRewind(safeDeltaMs);
      return;
    }

    if (this.levelFinished) {
      return;
    }

    const dt = safeDeltaMs / 1000;

    if (this.keyR && Phaser.Input.Keyboard.JustDown(this.keyR)) {
      sfx.unlock();
      this.finishCurrentLoop();
      return;
    }

    let dx = this.showTouchControls ? this.stickVec.x : 0;
    let dy = this.showTouchControls ? this.stickVec.y : 0;
    if (this.cursors?.left.isDown || this.wasd?.A.isDown) dx -= 1;
    if (this.cursors?.right.isDown || this.wasd?.D.isDown) dx += 1;
    if (this.cursors?.up.isDown || this.wasd?.W.isDown) dy -= 1;
    if (this.cursors?.down.isDown || this.wasd?.S.isDown) dy += 1;

    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }

    const startX = this.playerX;
    const startY = this.playerY;

    const nextX = this.playerX + dx * this.speed * dt;
    if (this.canOccupy(nextX, this.playerY)) {
      this.playerX = nextX;
    }

    const nextY = this.playerY + dy * this.speed * dt;
    if (this.canOccupy(this.playerX, nextY)) {
      this.playerY = nextY;
    }

    const movedDist = Math.hypot(this.playerX - startX, this.playerY - startY);
    this.moveSoundCooldownMs = Math.max(0, this.moveSoundCooldownMs - safeDeltaMs);
    if ((movedDist > 0.05 || mag > 0.05) && this.moveSoundCooldownMs <= 0) {
      sfx.unlock();
      sfx.playFootstep(this.footstepCounter++);
      this.moveSoundCooldownMs = 135;
    }

    this.player.setPosition(this.playerX, this.playerY);
    this.carriedGemBadge?.setPosition(this.playerX, this.playerY - 22);
    this.revealFogAround(this.playerX, this.playerY);
    this.checkHazardHit();
    if (this.isRewinding || this.levelFinished) {
      return;
    }
    this.checkAutoGemPickup();

    if (this.keyE && Phaser.Input.Keyboard.JustDown(this.keyE)) {
      sfx.unlock();
      this.pendingAction = "use";
      this.triggerUseAction(this.playerX, this.playerY, true);
    }

    this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
    this.updateLoopProgressBar();

    this.tickAccumulatorMs += safeDeltaMs;
    while (this.tickAccumulatorMs >= TICK_INTERVAL_MS) {
      this.tickAccumulatorMs -= TICK_INTERVAL_MS;
      this.stepSimulationTick();
    }

    if (this.hasGem) {
      const distToExit = Phaser.Math.Distance.Between(
        this.playerX,
        this.playerY,
        this.exitPx.x,
        this.exitPx.y
      );
      if (distToExit <= 28) {
        this.levelFinished = true;
        const submitFn = (
          window as unknown as {
            submitEchoScore?: (loops: number, timeSec: number, levelId?: number) => Promise<unknown>;
          }
        ).submitEchoScore;
        if (submitFn) {
          const loopDur =
            (this.level.data as { loopDurationSec?: number; durationSec?: number })
              .loopDurationSec ??
            (this.level.data as { durationSec?: number }).durationSec ??
            30;
          const elapsedSec = Math.max(0, Number((loopDur - this.timeLeftSec).toFixed(2)));
          void submitFn(this.loopNumber, elapsedSec, ((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id)));
        }
        const parTag = this.loopNumber <= this.level.data.parLoops ? "UNDER/AT PAR!" : "OVER PAR";
        const timeRemaining = `${this.timeLeftSec.toFixed(1)}s`;
        if (this.levelIndex + 1 < LEVELS.length) {
          sfx.playLevelWin(false);
          this.statusText
            .setText(`LVL ${((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__ = ((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__ = this.level.data.id))} DONE in ${this.loopNumber} loop(s) [${parTag}]`)
            .setColor("#38f8ff");
          this.showSummaryCard({
            mode: "win",
            title: "HEIST SUCCESSFUL!",
            subtitle: `Rating: ${parTag}`,
            statsLines: [
              `Loops Used: ${this.loopNumber} / ${this.maxLoops} (Par ${this.level.data.parLoops})`,
              `Echoes Active: ${this.activeEchoes.length}`,
              `Loop Time Left: ${timeRemaining}`,
            ],
            primaryLabel: "NEXT LEVEL (ENTER)",
            onPrimary: () => this.buildLevel(this.levelIndex + 1),
          });
        } else {
          sfx.playLevelWin(true);
          this.statusText
            .setText(`ALL LEVELS COMPLETE! (${this.loopNumber}/${this.level.data.parLoops} par)`)
            .setColor("#38f8ff");
          this.showSummaryCard({
            mode: "all_complete",
            title: "ALL 10 LEVELS CLEARED!",
            subtitle: `Final Rating: ${parTag}`,
            statsLines: [
              `Final Level Loops: ${this.loopNumber} / ${this.maxLoops} (Par ${this.level.data.parLoops})`,
              `Echoes Active: ${this.activeEchoes.length}`,
              `Loop Time Left: ${timeRemaining}`,
            ],
            primaryLabel: "PLAY FROM LVL 1",
            onPrimary: () => this.buildLevel(0),
          });
        }
        return;
      }
    }

    if (this.timeLeftSec <= 0) {
      this.finishCurrentLoop();
    }
  }
}

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game-root",
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: "#060b18",
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [HeistScene],
};

const __heistGame = new Phaser.Game(config);
let __usernameGateActive = true;
__heistGame.scene.scenes.forEach((s: Phaser.Scene) => s.scene.pause());
__heistGame.events.once("ready", () => {
  if (__usernameGateActive) {
    __heistGame.scene.scenes.forEach((s: Phaser.Scene) => s.scene.pause());
  }
});
showUsernameGate((confirmedUsername) => {
  __usernameGateActive = false;
  (window as unknown as { __ECHO_USERNAME__?: string }).__ECHO_USERNAME__ = confirmedUsername;
  __heistGame.scene.scenes.forEach((s: Phaser.Scene) => s.scene.resume());
});




























interface ClientLeaderboardEntry {
  username: string;
  levelId?: number;
  bestScore?: number;
  bestTime?: number;
  resetsForBestRun?: number;
  loops: number;
  timeSec: number;
  updatedAt: number;
}

const LEADERBOARD_SYNC_MS = 5 * 60 * 1000;

function getLeaderboardApiBase(): string {
  const winOverride = (window as unknown as { __ECHO_SERVER_URL__?: string }).__ECHO_SERVER_URL__;
  const envOverride =
    typeof import.meta !== "undefined" && (import.meta as unknown as { env?: Record<string, string> }).env
      ? (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_LEADERBOARD_API
      : "";
  const rawBase = (winOverride || envOverride || "https://echo-heist.onrender.com").trim();
  return rawBase.replace(/\/+$/, "");
}

function formatSyncCountdown(nextSyncAt: number): string {
  const remSec = Math.max(0, Math.ceil((nextSyncAt - Date.now()) / 1000));
  const mins = Math.floor(remSec / 60);
  const secs = remSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function initLeaderboardClient(): void {
  const getActiveLevel = (): number => {
    const raw = Number((window as unknown as { __ECHO_ACTIVE_LEVEL__?: number }).__ECHO_ACTIVE_LEVEL__);
    return Number.isFinite(raw) && raw >= 1 ? Math.round(raw) : 1;
  };
  let activeLeaderboardLevel = Math.max(1, Math.round(Number((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__) || 1));
  const getCurrentGameLevel = () => {
    const winLvl = Number((window as unknown as { __ECHO_CURRENT_LEVEL__?: number }).__ECHO_CURRENT_LEVEL__);
    return Number.isFinite(winLvl) && winLvl >= 1 ? Math.round(winLvl) : activeLeaderboardLevel;
  };
  (window as unknown as { __ECHO_SERVER_URL__?: string }).__ECHO_SERVER_URL__ = (window as unknown as { __ECHO_SERVER_URL__?: string }).__ECHO_SERVER_URL__ || "https://echo-heist.onrender.com";
  if (document.getElementById("echo-leaderboard-hud")) return;

  let entries: ClientLeaderboardEntry[] = [];
  let nextSyncAt = Date.now() + LEADERBOARD_SYNC_MS;
  let selectedLevel = 1;
  let statusMessage = "Waiting for sync...";
  let isOpen = false;

  const hudWrap = document.createElement("div");
  hudWrap.id = "echo-leaderboard-hud";
  Object.assign(hudWrap.style, {
    position: "fixed",
    top: "10px",
    right: "14px",
    zIndex: "9500",
    display: "flex",
    gap: "8px",
    fontFamily: "monospace",
  });

  const makeTopBtn = (label: string) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    Object.assign(btn.style, {
      padding: "5px 10px",
      fontSize: "12px",
      fontWeight: "bold",
      fontFamily: "monospace",
      color: "#e2e8f0",
      background: "rgba(15, 23, 42, 0.9)",
      border: "1px solid #38f8ff",
      borderRadius: "5px",
      cursor: "pointer",
    });
    return btn;
  };

  const boardBtn = makeTopBtn("LEADERBOARD");
  const nameBtn = makeTopBtn("USERNAME");
  hudWrap.append(boardBtn, nameBtn);
  document.body.appendChild(hudWrap);

  const modal = document.createElement("div");
  modal.id = "echo-leaderboard-modal";
  Object.assign(modal.style, {
    position: "fixed",
    inset: "0",
    background: "rgba(2, 6, 23, 0.84)",
    display: "none",
    alignItems: "center",
    justifyContent: "center",
    zIndex: "9800",
    fontFamily: "monospace",
  });

  const panel = document.createElement("div");
  Object.assign(panel.style, {
    width: "min(94vw, 480px)",
    maxHeight: "80vh",
    overflowY: "auto",
    background: "#0f172a",
    border: "2px solid #38f8ff",
    borderRadius: "8px",
    padding: "18px",
    color: "#f8fafc",
    boxShadow: "0 14px 36px rgba(0, 0, 0, 0.65)",
  });

  const headerRow = document.createElement("div");
  Object.assign(headerRow.style, {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "8px",
  });

  const titleEl = document.createElement("div");
  titleEl.textContent = `LEVEL ${getActiveLevel()} LEADERBOARD`;
  const levelSelect = document.createElement("select");
  levelSelect.id = "echo-level-filter";
  levelSelect.style.cssText = "background:#09131d;color:#7ef9ff;border:1px solid #286b7a;border-radius:4px;padding:4px 8px;font-family:inherit;font-size:12px;margin-top:8px;";
  for (let i = 1; i <= LEVELS.length; i++) {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = `Level ${i}`;
    levelSelect.appendChild(opt);
  }
  titleEl.parentElement?.appendChild(levelSelect);
  levelSelect.style.display = "inline-block";
  levelSelect.style.marginLeft = "12px";
  levelSelect.style.cursor = "pointer";
  Object.assign(titleEl.style, {
    fontSize: "15px",
    fontWeight: "bold",
    color: "#38f8ff",
  });

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "CLOSE";
  Object.assign(closeBtn.style, {
    padding: "4px 8px",
    fontSize: "11px",
    fontFamily: "monospace",
    color: "#f8fafc",
    background: "#1e293b",
    border: "1px solid #475569",
    borderRadius: "4px",
    cursor: "pointer",
  });

  headerRow.append(titleEl, closeBtn);

  const syncMetaEl = document.createElement("div");
  Object.assign(syncMetaEl.style, {
    fontSize: "11px",
    color: "#94a3b8",
    marginBottom: "12px",
  });

  const listEl = document.createElement("div");
  panel.append(headerRow, syncMetaEl, listEl);
  modal.appendChild(panel);
  document.body.appendChild(modal);

  const renderRows = () => {
    titleEl.textContent = `LEVEL ${getActiveLevel()} LEADERBOARD`;
    syncMetaEl.textContent = `${statusMessage} | Auto-sync every 5m (next in ${formatSyncCountdown(nextSyncAt)})`;
    listEl.innerHTML = "";

    if (!entries.length) {
      const empty = document.createElement("div");
      empty.textContent = "No runs recorded yet. Fastest run with fewest loops takes #1.";
      empty.style.fontSize = "12px";
      empty.style.color = "#94a3b8";
      listEl.appendChild(empty);
      return;
    }

    const activeUser = (
      (window as unknown as { __ECHO_USERNAME__?: string }).__ECHO_USERNAME__ ||
      localStorage.getItem(USERNAME_STORAGE_KEY) ||
      ""
    ).toLowerCase();

    entries.forEach((row, idx) => {
      const item = document.createElement("div");
      const isSelf = activeUser && row.username.toLowerCase() === activeUser;
      Object.assign(item.style, {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "8px 10px",
        marginBottom: "6px",
        borderRadius: "5px",
        fontSize: "12px",
        background: isSelf ? "rgba(56, 248, 255, 0.12)" : "#020617",
        border: isSelf ? "1px solid #38f8ff" : "1px solid #1e293b",
      });

      const left = document.createElement("span");
      left.textContent = `#${idx + 1}  ${row.username}`;
      left.style.fontWeight = idx === 0 || isSelf ? "bold" : "normal";
      left.style.color = idx === 0 ? "#fde047" : "#f8fafc";

      const right = document.createElement("span");
      const scoreVal = typeof row.bestScore === "number" ? row.bestScore : Math.max(1000, Math.round(2500 - Number(row.timeSec || 0) * 10 - Number(row.loops || 1) * 100));
      const bestTimeVal = Number(row.bestTime ?? row.timeSec ?? 0).toFixed(2);
      const resetsVal = Math.max(0, Math.round(Number(row.resetsForBestRun ?? 0)));
      right.textContent = `${scoreVal} pts | ${bestTimeVal}s | Resets: ${resetsVal}`;
      right.style.color = "#38f8ff";

      item.append(left, right);
      listEl.appendChild(item);
    });
  };

  const fetchLeaderboard = async () => {
    try {
      const base = getLeaderboardApiBase();
      const res = await fetch(`${base}/api/leaderboard?levelId=${getActiveLevel()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data?.entries)) {
        entries = data.entries;
      }
      if (typeof data?.nextSyncAt === "number" && data.nextSyncAt > Date.now()) {
        nextSyncAt = data.nextSyncAt;
      } else {
        nextSyncAt = Date.now() + LEADERBOARD_SYNC_MS;
      }
      statusMessage = "Synced with server";
    } catch {
      nextSyncAt = Date.now() + LEADERBOARD_SYNC_MS;
      statusMessage = "Server offline (will retry every 5m)";
    }
    renderRows();
  };

  const submitEchoScore = async (
    loops: number,
    timeSec: number,
    levelId = 1,
    resetsForBestRun = 0,
    hasGem = true
  ) => {
    selectedLevel = levelId;
    levelSelect.value = String(levelId);
    const username = sanitizeUsername(
      (window as unknown as { __ECHO_USERNAME__?: string }).__ECHO_USERNAME__ ||
        localStorage.getItem(USERNAME_STORAGE_KEY) ||
        ""
    );
    if (!username || validateUsername(username)) {
      return { ok: false, error: "Username required" };
    }
    try {
      const base = getLeaderboardApiBase();
      const res = await fetch(`${base}/api/leaderboard/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          loops,
          timeSec,
          bestTime: timeSec,
          resetsForBestRun,
          hasGem,
          levelId,
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data?.entries)) {
        entries = data.entries;
        nextSyncAt =
          typeof data?.nextSyncAt === "number" && data.nextSyncAt > Date.now()
            ? data.nextSyncAt
            : Date.now() + LEADERBOARD_SYNC_MS;
        statusMessage = data?.updated ? "New best run synced!" : "Run checked against best";
        renderRows();
        return { ok: true, updated: Boolean(data?.updated) };
      }
      return { ok: false, error: data?.error || "Submit failed" };
    } catch {
      statusMessage = "Could not reach server to submit score";
      renderRows();
      return { ok: false, error: "Network error" };
    }
  };

  (window as unknown as { submitEchoScore?: typeof submitEchoScore }).submitEchoScore = submitEchoScore;

  levelSelect.addEventListener("change", () => {
    selectedLevel = Number(levelSelect.value) || 1;
    fetchLeaderboard();
  });

  boardBtn.addEventListener("click", () => {
    activeLeaderboardLevel = getCurrentGameLevel();
    isOpen = true;
    modal.style.display = "flex";
    fetchLeaderboard();
  });

  closeBtn.addEventListener("click", () => {
    isOpen = false;
    modal.style.display = "none";
  });

  modal.addEventListener("click", (e) => {
    if (e.target === modal) {
      isOpen = false;
      modal.style.display = "none";
    }
  });

  nameBtn.addEventListener("click", () => {
    showUsernameGate((confirmedUsername) => {
      (window as unknown as { __ECHO_USERNAME__?: string }).__ECHO_USERNAME__ = confirmedUsername;
      renderRows();
    });
  });

  fetchLeaderboard();
  setInterval(fetchLeaderboard, LEADERBOARD_SYNC_MS);
  setInterval(() => {
    if (isOpen) renderRows();
  }, 1000);
}

initLeaderboardClient();

