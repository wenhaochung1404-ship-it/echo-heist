import Phaser from "phaser";

class BootScene extends Phaser.Scene {
  constructor() {
    super("BootScene");
  }

  create(): void {
    this.add
      .text(40, 40, "ECHO HEIST — Empty Phaser Screen Ready", {
        fontFamily: "monospace",
        fontSize: "24px",
        color: "#38f8ff",
      })
      .setOrigin(0, 0);
  }
}

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game-root",
  width: 960,
  height: 540,
  backgroundColor: "#071024",
  scene: [BootScene],
};

new Phaser.Game(config);
