import Phaser from "phaser";
import level1Data from "../../shared/levels/level1.json";
import level2Data from "../../shared/levels/level2.json";
import level3Data from "../../shared/levels/level3.json";
import level4Data from "../../shared/levels/level4.json";
import level5Data from "../../shared/levels/level5.json";
import level6Data from "../../shared/levels/level6.json";
import level7Data from "../../shared/levels/level7.json";
import level8Data from "../../shared/levels/level8.json";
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

interface SummaryCardData {
  mode: "win" | "out_of_loops" | "all_complete";
  title: string;
  subtitle: string;
  statsLines: string[];
  primaryLabel: string;
  onPrimary: () => void;
}

const LEVELS: LevelData[] = [
  level1Data as LevelData,
  level2Data as LevelData,
  level3Data as LevelData,
  level4Data as LevelData,
  level5Data as LevelData,
  level6Data as LevelData,
  level7Data as LevelData,
  level8Data as LevelData,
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
  private player!: Phaser.GameObjects.Arc;
  private gemSprite?: Phaser.GameObjects.Star;
  private carriedGemBadge?: Phaser.GameObjects.Star;

  private loopText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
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
    role: "loop" | "reset" | "menu";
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
    role: "loop" | "reset" | "menu";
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
    const order: Array<"menu" | "reset" | "loop"> = ["menu", "reset", "loop"];
    const totalW = cellW * 3 + gap * 2;
    const startX = centerX - totalW / 2 + cellW / 2;

    for (const btn of this.touchButtons) {
      const idx = order.indexOf(btn.role);
      const bx = startX + idx * (cellW + gap);
      btn.bg.setSize(cellW, cellH).setPosition(bx, rowY);
      btn.txt.setPosition(bx, rowY);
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

    this.timerText?.setPosition(viewW / 2, 10);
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

    const isFail = data.mode === "out_of_loops";
    const accentHex = isFail ? 0xfb7185 : 0x4ade80;
    const accentCss = isFail ? "#fb7185" : "#4ade80";

    const w = Math.min(460, this.scale.width - 24);
    const h = Math.min(340, this.scale.height - 24);

    const container = this.add
      .container(this.scale.width / 2, this.scale.height / 2)
      .setDepth(55)
      .setScrollFactor(0);

    const backdrop = this.add
      .rectangle(0, 0, this.scale.width * 2, this.scale.height * 2, 0x040914, 0.85)
      .setInteractive();
    container.add(backdrop);

    const card = this.add
      .rectangle(0, 0, w, h, 0x071329, 0.98)
      .setStrokeStyle(2, accentHex, 0.95);
    container.add(card);

    const topBar = this.add.rectangle(0, -h / 2 + 4, w - 4, 5, accentHex, 0.95);
    container.add(topBar);

    const badge = this.add
      .text(0, -h / 2 + 22, `LEVEL ${this.level.data.id} // ${this.level.data.name.toUpperCase()}`, {
        fontFamily: "monospace",
        fontSize: "11px",
        color: "#93c5fd",
      })
      .setOrigin(0.5);
    container.add(badge);

    const title = this.add
      .text(0, -h / 2 + 48, data.title, {
        fontFamily: "monospace",
        fontSize: "17px",
        color: accentCss,
      })
      .setOrigin(0.5);
    container.add(title);

    const subtitle = this.add
      .text(0, -h / 2 + 72, data.subtitle, {
        fontFamily: "monospace",
        fontSize: "12px",
        color: "#f8fafc",
      })
      .setOrigin(0.5);
    container.add(subtitle);

    data.statsLines.forEach((line, idx) => {
      const txt = this.add
        .text(0, -h / 2 + 106 + idx * 24, line, {
          fontFamily: "monospace",
          fontSize: "11.5px",
          color: "#cbd5e1",
        })
        .setOrigin(0.5);
      container.add(txt);
    });

    const btnY = h / 2 - 42;
    const primaryBtn = this.add
      .rectangle(0, btnY, Math.min(220, w - 56), 38, accentHex, 0.2)
      .setStrokeStyle(2, accentHex, 1)
      .setInteractive({ useHandCursor: true });

    const primaryTxt = this.add
      .text(0, btnY, data.primaryLabel, {
        fontFamily: "monospace",
        fontSize: "12.5px",
        color: accentCss,
      })
      .setOrigin(0.5);

    primaryBtn.on("pointerover", () => primaryBtn.setFillStyle(accentHex, 0.36));
    primaryBtn.on("pointerout", () => primaryBtn.setFillStyle(accentHex, 0.2));
    primaryBtn.on("pointerdown", () => {
      sfx.unlock();
      sfx.playUiClick();
      data.onPrimary();
    });

    container.add([primaryBtn, primaryTxt]);
    this.summaryGroup = container;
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

    const makeTouchBtn = (
      role: "loop" | "reset" | "menu",
      label: string,
      colorHex: number,
      onPress: () => void
    ) => {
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
  }

  private createBriefingScreen(): void {
    this.briefingGroup?.destroy();
    const w = Math.min(480, this.scale.width - 24);
    const h = Math.min(390, this.scale.height - 24);

    const container = this.add
      .container(this.scale.width / 2, this.scale.height / 2)
      .setDepth(50)
      .setScrollFactor(0)
      .setVisible(this.briefingVisible);

    const backdrop = this.add
      .rectangle(0, 0, this.scale.width * 2, this.scale.height * 2, 0x040914, 0.88)
      .setInteractive();
    container.add(backdrop);

    const card = this.add
      .rectangle(0, 0, w, h, 0x071329, 0.98)
      .setStrokeStyle(2, 0x38f8ff, 0.95);
    container.add(card);

    const accentBar = this.add.rectangle(0, -h / 2 + 4, w - 4, 5, 0x22d3ee, 0.9);
    container.add(accentBar);

    const badge = this.add
      .text(0, -h / 2 + 22, "ECHO HEIST // TACTICAL BRIEFING", {
        fontFamily: "monospace",
        fontSize: "11px",
        color: "#38f8ff",
      })
      .setOrigin(0.5);
    container.add(badge);

    const title = this.add
      .text(0, -h / 2 + 44, "HOW TO PULL OFF THE HEIST", {
        fontFamily: "monospace",
        fontSize: "16px",
        color: "#f8fafc",
      })
      .setOrigin(0.5);
    container.add(title);

    const bullets = [
      "1. MOVE: Use WASD / Arrows (or touch stick on mobile).",
      "2. STEAL GEM: Touch the white star to auto-pick it up.",
      "3. ESCAPE: Carry the gem to the green E exit box.",
      "4. TIME LOOPS & TRAPS: Press R to rewind; red ^ traps rewind you!",
    ];

    bullets.forEach((line, idx) => {
      const txt = this.add
        .text(-w / 2 + 22, -h / 2 + 76 + idx * 36, line, {
          fontFamily: "monospace",
          fontSize: "11.5px",
          color: idx === 3 ? "#fb7185" : "#e2e8f0",
          wordWrap: { width: w - 44 },
        })
        .setOrigin(0, 0.5);
      container.add(txt);
    });

    const btnY = h / 2 - 34;
    const startBtn = this.add
      .rectangle(0, btnY, Math.min(200, w - 56), 38, 0x22d3ee, 0.22)
      .setStrokeStyle(2, 0x38f8ff, 1)
      .setInteractive({ useHandCursor: true });

    const startLabel = this.add
      .text(0, btnY, "START HEIST", {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#38f8ff",
      })
      .setOrigin(0.5);

    const dismissBriefing = () => {
      sfx.unlock();
      sfx.playUiClick();
      this.briefingVisible = false;
      this.briefingGroup?.setVisible(false);
    };

    startBtn.on("pointerover", () => startBtn.setFillStyle(0x22d3ee, 0.38));
    startBtn.on("pointerout", () => startBtn.setFillStyle(0x22d3ee, 0.22));
    startBtn.on("pointerdown", dismissBriefing);

    container.add([startBtn, startLabel]);
    this.briefingGroup = container;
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

  private setSelectorOpen(open: boolean): void {
    this.selectorVisible = open;
    this.selectorGroup?.setVisible(open);
  }

  private createLevelSelectorOverlay(): void {
    this.selectorGroup?.destroy();
    const panelW = Math.min(500, this.scale.width - 24);
    const panelH = Math.min(340, this.scale.height - 40);
    const container = this.add
      .container(this.scale.width / 2, this.scale.height / 2)
      .setDepth(40)
      .setVisible(false);

    const panel = this.add.rectangle(0, 0, panelW, panelH, 0x071024, 0.96);
    panel.setStrokeStyle(2, 0x38f8ff, 0.95);
    container.add(panel);

    const title = this.add
      .text(0, -panelH / 2 + 26, "SELECT LEVEL (1-8) • L to close", {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#38f8ff",
      })
      .setOrigin(0.5);
    container.add(title);

    const cols = 2;
    const gapX = 12;
    const gapY = 12;
    const btnW = Math.floor((panelW - 40 - gapX) / cols);
    const btnH = 44;
    const startY = -panelH / 2 + 78;

    LEVELS.forEach((lvl, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = (col === 0 ? -1 : 1) * (btnW / 2 + gapX / 2);
      const y = startY + row * (btnH + gapY);

      const btnBg = this.add
        .rectangle(x, y, btnW, btnH, 0x0d2240, 1)
        .setStrokeStyle(1.5, idx === this.levelIndex ? 0x4ade80 : 0x29b6f6, 0.9)
        .setInteractive({ useHandCursor: true });

      const btnLabel = this.add
        .text(x, y, `[${idx + 1}] ${lvl.name}\nPar ${lvl.parLoops}`, {
          fontFamily: "monospace",
          fontSize: "11px",
          color: "#f8fafc",
          align: "center",
        })
        .setOrigin(0.5);

      btnBg.on("pointerdown", () => {
        sfx.unlock();
        sfx.playUiClick();
        this.setSelectorOpen(false);
        this.buildLevel(idx);
      });

      container.add([btnBg, btnLabel]);
    });

    const footer = this.add
      .text(0, panelH / 2 - 22, "Press X to reset current level", {
        fontFamily: "monospace",
        fontSize: "11px",
        color: "#93c5fd",
      })
      .setOrigin(0.5);
    container.add(footer);

    this.selectorGroup = container;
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
    this.maxLoops = getSoloMaxLoops(this.level.data.id);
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

    this.hazardsGfx = this.add.graphics();
    this.platesGfx = this.add.graphics();
    this.leversGfx = this.add.graphics();
    this.doorsGfx = this.add.graphics();
    this.worldContainer.add([this.hazardsGfx, this.platesGfx, this.leversGfx, this.doorsGfx]);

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
    this.player.setStrokeStyle(2, 0xffffff);
    this.worldContainer.add(this.player);

    this.carriedGemBadge = this.add
      .star(this.playerX, this.playerY - 22, 4, 4, 8, 0xffffff)
      .setVisible(false);
    this.worldContainer.add(this.carriedGemBadge);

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
    this.statusText.setText(`Level ${this.level.data.id}: ${name}`);
    this.applyResponsiveLayout(this.scale.width, this.scale.height);
    if (broadcastReset) {
      this.syncClient?.sendLevelReset(this.levelIndex);
    }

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
    this.timerText.setText(`${this.timeLeftSec.toFixed(1)}s`).setColor("#f8fafc");
    this.statusText
      .setText(`Lvl ${this.level.data.id} (${this.level.data.name})`)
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

    this.timerText = this.add
      .text(this.scale.width / 2, 10, "30.0s", {
        fontFamily: "monospace",
        fontSize: "20px",
        color: "#f8fafc",
      })
      .setOrigin(0.5, 0)
      .setDepth(30)
      .setScrollFactor(0);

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
        `Lvl ${this.level.data.id} (${col},${row}) | ${doorStatus}`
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
      sfx.unlock();
      const code = encodeLoopShareCode(
        this.syncClient?.roomCode ?? "HEIST1",
        this.levelIndex,
        this.pastRecordings
      );
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(code).catch(() => {});
      }
      this.statusText
        .setText("Copied Loop Share Code (" + this.pastRecordings.length + " loop(s))! Press V to import.")
        .setColor("#c084fc");
      return;
    }

    if (this.keyV && Phaser.Input.Keyboard.JustDown(this.keyV)) {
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
    this.timerText.setText(`${this.timeLeftSec.toFixed(1)}s`);
    if (this.timeLeftSec <= 5) {
      this.timerText.setColor("#fb7185");
    }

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
        const parTag = this.loopNumber <= this.level.data.parLoops ? "UNDER/AT PAR!" : "OVER PAR";
        const timeRemaining = `${this.timeLeftSec.toFixed(1)}s`;
        if (this.levelIndex + 1 < LEVELS.length) {
          sfx.playLevelWin(false);
          this.statusText
            .setText(`LVL ${this.level.data.id} DONE in ${this.loopNumber} loop(s) [${parTag}]`)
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
            title: "ALL 8 LEVELS CLEARED!",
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

new Phaser.Game(config);



