import Phaser from "phaser";
import level1Data from "../../shared/levels/level1.json";
import {
  isWallAt,
  parseLevel,
  tileCenterPx,
  type LevelData,
  type ParsedLevel,
} from "../../shared/src/levelTypes";

class HeistScene extends Phaser.Scene {
  private level!: ParsedLevel;
  private player!: Phaser.GameObjects.Arc;
  private playerX = 0;
  private playerY = 0;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private readonly speed = 180;
  private readonly radius = 14;

  constructor() {
    super("HeistScene");
  }

  create(): void {
    this.level = parseLevel(level1Data as LevelData);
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
    const exitPx = tileCenterPx(this.level.exitPos.col, this.level.exitPos.row, tileSize);
    gfx.lineStyle(2, 0x4ade80, 0.9);
    gfx.strokeRect(exitPx.x - 16, exitPx.y - 16, 32, 32);
    this.add
      .text(exitPx.x, exitPx.y, "E", {
        fontFamily: "monospace",
        fontSize: "16px",
        color: "#4ade80",
      })
      .setOrigin(0.5);

    // Gem (G)
    const gemPx = tileCenterPx(this.level.gemPos.col, this.level.gemPos.row, tileSize);
    this.add.star(gemPx.x, gemPx.y, 4, 7, 15, 0xffffff).setAngle(45);

    // Player (S) — Player 1 cyan circle
    const spawnPx = tileCenterPx(this.level.spawn.col, this.level.spawn.row, tileSize);
    this.playerX = spawnPx.x;
    this.playerY = spawnPx.y;
    this.player = this.add.circle(this.playerX, this.playerY, this.radius, 0x22d3ee);
    this.player.setStrokeStyle(2, 0xffffff);

    // Top-left label
    this.add.text(16, 12, `Level 1: ${name} — WASD / Arrows to move`, {
      fontFamily: "monospace",
      fontSize: "15px",
      color: "#93c5fd",
    });

    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
    }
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

  update(_time: number, deltaMs: number): void {
    const dt = deltaMs / 1000;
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
