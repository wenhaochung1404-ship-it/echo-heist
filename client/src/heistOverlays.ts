import Phaser from "phaser";
import type { LevelData } from "../../shared/src/levelTypes";
import { sfx } from "./soundEffects";

export interface SummaryCardData {
  mode: "win" | "out_of_loops" | "all_complete";
  title: string;
  subtitle: string;
  statsLines: string[];
  primaryLabel: string;
  onPrimary: () => void;
}

export function buildBriefingContainer(
  scene: Phaser.Scene,
  onStart: () => void
): Phaser.GameObjects.Container {
  const w = Math.min(480, scene.scale.width - 24);
  const h = Math.min(390, scene.scale.height - 24);

  const container = scene.add
    .container(scene.scale.width / 2, scene.scale.height / 2)
    .setDepth(50)
    .setScrollFactor(0);

  const backdrop = scene.add
    .rectangle(0, 0, scene.scale.width * 2, scene.scale.height * 2, 0x040914, 0.88)
    .setInteractive();
  container.add(backdrop);

  const card = scene.add
    .rectangle(0, 0, w, h, 0x071329, 0.98)
    .setStrokeStyle(2, 0x38f8ff, 0.95);
  container.add(card);

  const accentBar = scene.add.rectangle(0, -h / 2 + 4, w - 4, 5, 0x22d3ee, 0.9);
  container.add(accentBar);

  const badge = scene.add
    .text(0, -h / 2 + 22, "ECHO HEIST // TACTICAL BRIEFING", {
      fontFamily: "monospace",
      fontSize: "11px",
      color: "#38f8ff",
    })
    .setOrigin(0.5);
  container.add(badge);

  const title = scene.add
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
    "5. SYNC & AUDIO: C/V share loops, M mutes sound.",
  ];

  bullets.forEach((line, idx) => {
    const txt = scene.add
      .text(-w / 2 + 22, -h / 2 + 74 + idx * 32, line, {
        fontFamily: "monospace",
        fontSize: "11px",
        color: idx === 3 ? "#fb7185" : "#e2e8f0",
        wordWrap: { width: w - 44 },
      })
      .setOrigin(0, 0.5);
    container.add(txt);
  });

  const btnY = h / 2 - 34;
  const startBtn = scene.add
    .rectangle(0, btnY, Math.min(200, w - 56), 38, 0x22d3ee, 0.22)
    .setStrokeStyle(2, 0x38f8ff, 1)
    .setInteractive({ useHandCursor: true });

  const startLabel = scene.add
    .text(0, btnY, "START HEIST", {
      fontFamily: "monospace",
      fontSize: "13px",
      color: "#38f8ff",
    })
    .setOrigin(0.5);

  startBtn.on("pointerover", () => startBtn.setFillStyle(0x22d3ee, 0.38));
  startBtn.on("pointerout", () => startBtn.setFillStyle(0x22d3ee, 0.22));
  startBtn.on("pointerdown", () => {
    sfx.unlock();
    sfx.playUiClick();
    onStart();
  });

  container.add([startBtn, startLabel]);
  return container;
}

export function buildLevelSelectorContainer(
  scene: Phaser.Scene,
  levels: LevelData[],
  activeLevelIndex: number,
  onSelectLevel: (idx: number) => void
): Phaser.GameObjects.Container {
  const panelW = Math.min(500, scene.scale.width - 24);
  const panelH = Math.min(410, scene.scale.height - 24);
  const container = scene.add
    .container(scene.scale.width / 2, scene.scale.height / 2)
    .setDepth(40)
    .setVisible(false);

  const panel = scene.add.rectangle(0, 0, panelW, panelH, 0x071024, 0.96);
  panel.setStrokeStyle(2, 0x38f8ff, 0.95);
  container.add(panel);

  const title = scene.add
    .text(0, -panelH / 2 + 26, "SELECT LEVEL (1-10) • L to close", {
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

  levels.forEach((lvl, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = (col === 0 ? -1 : 1) * (btnW / 2 + gapX / 2);
    const y = startY + row * (btnH + gapY);

    const btnBg = scene.add
      .rectangle(x, y, btnW, btnH, 0x0d2240, 1)
      .setStrokeStyle(1.5, idx === activeLevelIndex ? 0x4ade80 : 0x29b6f6, 0.9)
      .setInteractive({ useHandCursor: true });

    const btnLabel = scene.add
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
      onSelectLevel(idx);
    });

    container.add([btnBg, btnLabel]);
  });

  const footer = scene.add
    .text(0, panelH / 2 - 22, "Press X to reset current level", {
      fontFamily: "monospace",
      fontSize: "11px",
      color: "#93c5fd",
    })
    .setOrigin(0.5);
  container.add(footer);

  return container;
}

export function buildSummaryCardContainer(
  scene: Phaser.Scene,
  levelId: number,
  levelName: string,
  data: SummaryCardData
): Phaser.GameObjects.Container {
  const isFail = data.mode === "out_of_loops";
  const accentHex = isFail ? 0xfb7185 : 0x4ade80;
  const accentCss = isFail ? "#fb7185" : "#4ade80";

  const w = Math.min(460, scene.scale.width - 24);
  const h = Math.min(340, scene.scale.height - 24);

  const container = scene.add
    .container(scene.scale.width / 2, scene.scale.height / 2)
    .setDepth(55)
    .setScrollFactor(0);

  const backdrop = scene.add
    .rectangle(0, 0, scene.scale.width * 2, scene.scale.height * 2, 0x040914, 0.85)
    .setInteractive();
  container.add(backdrop);

  const card = scene.add
    .rectangle(0, 0, w, h, 0x071329, 0.98)
    .setStrokeStyle(2, accentHex, 0.95);
  container.add(card);

  const topBar = scene.add.rectangle(0, -h / 2 + 4, w - 4, 5, accentHex, 0.95);
  container.add(topBar);

  const badge = scene.add
    .text(0, -h / 2 + 22, `LEVEL ${levelId} // ${levelName.toUpperCase()}`, {
      fontFamily: "monospace",
      fontSize: "11px",
      color: "#93c5fd",
    })
    .setOrigin(0.5);
  container.add(badge);

  const title = scene.add
    .text(0, -h / 2 + 48, data.title, {
      fontFamily: "monospace",
      fontSize: "17px",
      color: accentCss,
    })
    .setOrigin(0.5);
  container.add(title);

  const subtitle = scene.add
    .text(0, -h / 2 + 72, data.subtitle, {
      fontFamily: "monospace",
      fontSize: "12px",
      color: "#f8fafc",
    })
    .setOrigin(0.5);
  container.add(subtitle);

  data.statsLines.forEach((line, idx) => {
    const txt = scene.add
      .text(0, -h / 2 + 106 + idx * 24, line, {
        fontFamily: "monospace",
        fontSize: "11.5px",
        color: "#cbd5e1",
      })
      .setOrigin(0.5);
    container.add(txt);
  });

  const btnY = h / 2 - 42;
  const primaryBtn = scene.add
    .rectangle(0, btnY, Math.min(220, w - 56), 38, accentHex, 0.2)
    .setStrokeStyle(2, accentHex, 1)
    .setInteractive({ useHandCursor: true });

  const primaryTxt = scene.add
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
  return container;
}

