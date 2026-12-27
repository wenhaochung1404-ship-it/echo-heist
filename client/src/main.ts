import Phaser from "phaser";
import level1Data from "../../shared/levels/level1.json";
import {
  isWallAt,
  parseLevel,
  tileCenterPx,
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

interface ActiveEcho {
  recording: LoopRecording;
  sprite: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
  trail: Phaser.GameObjects.Arc[];
}

class HeistScene extends Phaser.Scene {
  private level!: ParsedLevel;
  private player!: Phaser.GameObjects.Arc;
  private gemSprite?: Phaser.GameObjects.Star;
  private carriedGemBadge?: Phaser.GameObjects.Star;
  private loopText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private rewindOverlay?: Phaser.GameObjects.Graphics;
  private rewindBanner?: Phaser.GameObjects.Text;

  private gemPx = { x: 0, y: 0 };
  private exitPx = { x: 0, y: 0 };
  private spawnPx = { x: 0, y: 0 };
  private playerX = 0;
  private playerY = 0;
  private hasGem = false;
  private levelFinished = false;

  private isRewinding = false;
  private rewindElapsedMs = 0;
  private readonly rewindDurationMs = 2000;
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
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };

  private readonly speed = 180;
  private readonly radius = 14;
  private readonly playerColor = 0x22d3ee;

  constructor() {
    super("HeistScene");
  }

  private spawnGemBurst(x: number, y: number): void {
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12;
      const spark = this.add.circle(x, y, 3, 0xffffff);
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

  private drawScanLines(mapWidth: number, mapHeight: number, offsetY: number): void {
    if (!this.rewindOverlay) return;
    this.rewindOverlay.clear();
    this.rewindOverlay.fillStyle(0x06162d, 0.28);
    this.rewindOverlay.fillRect(0, 0, mapWidth, mapHeight);
    this.rewindOverlay.lineStyle(1, 0x38f8ff, 0.25);
    for (let y = (offsetY % 8) - 8; y < mapHeight; y += 8) {
      this.rewindOverlay.lineBetween(0, y, mapWidth, y);
    }
  }

  private clearEchoes(): void {
    for (const echo of this.activeEchoes) {
      echo.sprite.destroy();
      echo.label.destroy();
      for (const dot of echo.trail) {
        dot.destroy();
      }
    }
    this.activeEchoes = [];
  }

  private startLoopState(nextLoopNum: number): void {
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
    this.rewindOverlay?.clear();
    this.rewindBanner?.setVisible(false);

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

      const trail: Phaser.GameObjects.Arc[] = [];
      for (let i = 0; i < 4; i++) {
        const dot = this.add.circle(sx, sy, Math.max(3, 9 - i * 2), rec.colorHex, 0.25 - i * 0.05);
        trail.push(dot);
      }

      this.activeEchoes.push({ recording: rec, sprite, label, trail });
    }

    this.loopText.setText(`Loop ${this.loopNumber}/${this.maxLoops}`);
    this.timerText.setText(`${this.timeLeftSec.toFixed(1)}s`).setColor("#f8fafc");
    this.statusText
      .setText("Grab Gem (E) -> Reach Exit (E) | R ends loop early")
      .setColor("#fde047");
  }

  private finishCurrentLoop(): void {
    if (this.levelFinished || this.isRewinding) return;

    const completedRecording: LoopRecording = {
      loopNumber: this.loopNumber,
      colorHex: this.playerColor,
      ticks: [...this.currentRecordingTicks],
    };
    this.pastRecordings.push(completedRecording);

    if (this.loopNumber >= this.maxLoops) {
      this.levelFinished = true;
      this.statusText.setText("OUT OF TIME LOOPS!").setColor("#f87171");
      return;
    }

    // Begin 2-second rewind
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
    const mapWidth = this.level.cols * this.level.data.tileSize;
    const mapHeight = this.level.rows * this.level.data.tileSize;

    this.rewindElapsedMs += deltaMs;
    const progress = Math.min(1, this.rewindElapsedMs / this.rewindDurationMs);

    // Reverse motion along the just-finished recording
    if (this.rewindTicks.length > 0) {
      const idx = Math.max(
        0,
        Math.min(
          this.rewindTicks.length - 1,
          Math.floor((1 - progress) * (this.rewindTicks.length - 1))
        )
      );
      const frame = this.rewindTicks[idx];
      this.playerX = frame.x;
      this.playerY = frame.y;
      this.player.setPosition(this.playerX, this.playerY);
    }

    this.drawScanLines(mapWidth, mapHeight, this.rewindElapsedMs * 0.08);

    if (this.rewindElapsedMs >= this.rewindDurationMs) {
      this.startLoopState(this.loopNumber + 1);
    }
  }

  create(): void {
    this.level = parseLevel(level1Data as LevelData);
    this.maxLoops = getSoloMaxLoops(this.level.data.id);
    const { tileSize, name } = this.level.data;
    const mapWidth = this.level.cols * tileSize;
    const mapHeight = this.level.rows * tileSize;

    const gfx = this.add.graphics();

    // Dark navy floor
    gfx.fillStyle(0x071024, 1);
    gfx.fillRect(0, 0, mapWidth, mapHeight);

    // Thin neon blueprint grid lines
    gfx.lineStyle(1, 0x13294b, 0.7);
    for (let c = 0; c <= this.level.cols; c++) {
      const x = c * tileSize;
      gfx.lineBetween(x, 0, x, mapHeight);
    }
    for (let r = 0; r <= this.level.rows; r++) {
      const y = r * tileSize;
      gfx.lineBetween(0, y, mapWidth, y);
    }

    // Glowing walls
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        if (isWallAt(this.level, c, r)) {
          const x = c * tileSize;
          const y = r * tileSize;
          gfx.fillStyle(0x0d2240, 1);
          gfx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
          gfx.lineStyle(2, 0x29b6f6, 0.95);
          gfx.strokeRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
        }
      }
    }

    // Exit (E)
    this.exitPx = tileCenterPx(this.level.exitPos.col, this.level.exitPos.row, tileSize);
    gfx.lineStyle(2, 0x4ade80, 0.9);
    gfx.strokeRect(this.exitPx.x - 16, this.exitPx.y - 16, 32, 32);
    this.add
      .text(this.exitPx.x, this.exitPx.y, "E", {
        fontFamily: "monospace",
        fontSize: "16px",
        color: "#4ade80",
      })
      .setOrigin(0.5);

    // Gem (G)
    this.gemPx = tileCenterPx(this.level.gemPos.col, this.level.gemPos.row, tileSize);
    this.gemSprite = this.add.star(this.gemPx.x, this.gemPx.y, 4, 7, 15, 0xffffff).setAngle(45);

    // Spawn (S) & Player
    this.spawnPx = tileCenterPx(this.level.spawn.col, this.level.spawn.row, tileSize);
    this.playerX = this.spawnPx.x;
    this.playerY = this.spawnPx.y;
    this.player = this.add.circle(this.playerX, this.playerY, this.radius, this.playerColor);
    this.player.setStrokeStyle(2, 0xffffff);

    this.carriedGemBadge = this.add
      .star(this.playerX, this.playerY - 22, 4, 4, 8, 0xffffff)
      .setVisible(false);

    // Rewind scan lines & banner
    this.rewindOverlay = this.add.graphics().setDepth(20);
    this.rewindBanner = this.add
      .text(mapWidth / 2, mapHeight / 2, "", {
        fontFamily: "monospace",
        fontSize: "20px",
        color: "#38f8ff",
        backgroundColor: "#071024",
        padding: { x: 14, y: 8 },
      })
      .setOrigin(0.5)
      .setDepth(21)
      .setVisible(false);

    // HUD
    this.add.text(16, 10, `Level 1: ${name}`, {
      fontFamily: "monospace",
      fontSize: "15px",
      color: "#93c5fd",
    });

    this.loopText = this.add.text(16, 30, "Loop 1/5", {
      fontFamily: "monospace",
      fontSize: "14px",
      color: "#38f8ff",
    });

    this.timerText = this.add
      .text(mapWidth / 2, 14, "30.0s", {
        fontFamily: "monospace",
        fontSize: "20px",
        color: "#f8fafc",
      })
      .setOrigin(0.5, 0);

    this.statusText = this.add.text(16, 50, "", {
      fontFamily: "monospace",
      fontSize: "13px",
      color: "#fde047",
    });

    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.keyE = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
      this.keyR = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
    }

    this.startLoopState(1);
  }

  private canOccupy(px: number, py: number): boolean {
    const tileSize = this.level.data.tileSize;
    const points = [
      { x: px - this.radius, y: py - this.radius },
      { x: px + this.radius, y: py - this.radius },
      { x: px - this.radius, y: py + this.radius },
      { x: px + this.radius, y: py + this.radius },
    ];

    for (const pt of points) {
      const col = Math.floor(pt.x / tileSize);
      const row = Math.floor(pt.y / tileSize);
      if (isWallAt(this.level, col, row)) {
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

    for (const echo of this.activeEchoes) {
      const frame = echo.recording.ticks[this.currentTickIndex];
      if (frame) {
        const prevX = echo.sprite.x;
        const prevY = echo.sprite.y;
        echo.sprite.setPosition(frame.x, frame.y);
        echo.label.setPosition(frame.x, frame.y - 24);
        if (echo.trail.length > 0) {
          echo.trail[0].setPosition(prevX, prevY);
          for (let i = echo.trail.length - 1; i >= 1; i--) {
            echo.trail[i].setPosition(echo.trail[i - 1].x, echo.trail[i - 1].y);
          }
        }
      }
    }

    this.currentTickIndex += 1;
  }

  update(time: number, deltaMs: number): void {
    if (this.gemSprite && this.gemSprite.visible) {
      this.gemSprite.setAngle(45 + Math.sin(time * 0.003) * 18);
    }

    if (this.isRewinding) {
      this.updateRewind(deltaMs);
      return;
    }

    if (this.levelFinished) {
      return;
    }

    const dt = deltaMs / 1000;

    if (this.keyR && Phaser.Input.Keyboard.JustDown(this.keyR)) {
      this.finishCurrentLoop();
      return;
    }

    let dx = 0;
    let dy = 0;
    if (this.cursors?.left.isDown || this.wasd?.A.isDown) dx -= 1;
    if (this.cursors?.right.isDown || this.wasd?.D.isDown) dx += 1;
    if (this.cursors?.up.isDown || this.wasd?.W.isDown) dy -= 1;
    if (this.cursors?.down.isDown || this.wasd?.S.isDown) dy += 1;

    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.SQRT2;
      dx *= inv;
      dy *= inv;
    }

    const nextX = this.playerX + dx * this.speed * dt;
    if (this.canOccupy(nextX, this.playerY)) {
      this.playerX = nextX;
    }

    const nextY = this.playerY + dy * this.speed * dt;
    if (this.canOccupy(this.playerX, nextY)) {
      this.playerY = nextY;
    }

    this.player.setPosition(this.playerX, this.playerY);
    this.carriedGemBadge?.setPosition(this.playerX, this.playerY - 22);

    if (!this.hasGem && this.keyE && Phaser.Input.Keyboard.JustDown(this.keyE)) {
      this.pendingAction = "use";
      const distToGem = Phaser.Math.Distance.Between(
        this.playerX,
        this.playerY,
        this.gemPx.x,
        this.gemPx.y
      );
      if (distToGem <= 36) {
        this.hasGem = true;
        this.gemSprite?.setVisible(false);
        this.carriedGemBadge?.setVisible(true);
        this.spawnGemBurst(this.gemPx.x, this.gemPx.y);
        this.statusText.setText("Gem taken! Carry it to the green Exit (E)").setColor("#4ade80");
      }
    }

    this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
    this.timerText.setText(`${this.timeLeftSec.toFixed(1)}s`);
    if (this.timeLeftSec <= 5) {
      this.timerText.setColor("#fb7185");
    }

    this.tickAccumulatorMs += deltaMs;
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
        this.statusText
          .setText(`LEVEL 1 COMPLETE on Loop ${this.loopNumber}!`)
          .setColor("#38f8ff");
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
  width: 960,
  height: 540,
  backgroundColor: "#060b18",
  scene: [HeistScene],
};

new Phaser.Game(config);
