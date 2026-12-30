class SoundEffects {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public playFootstep(stepIndex = 0): void {
    const pitchBoost = stepIndex % 2 === 0 ? 1.0 : 1.12;
    this.playTone(220 * pitchBoost, 115 * pitchBoost, 0.07, "triangle", 0.085);
  }

  public playUiClick(): void {
    this.playTone(520, 680, 0.06, "triangle", 0.09);
  }

  public playLeverToggle(isOn: boolean): void {
    if (isOn) {
      this.playTone(340, 620, 0.11, "square", 0.08);
    } else {
      this.playTone(580, 290, 0.11, "square", 0.08);
    }
  }

  public playDoorUnlock(): void {
    this.playTone(440, 660, 0.12, "triangle", 0.1, 0);
    this.playTone(660, 880, 0.14, "triangle", 0.1, 0.08);
  }

  public playGemPickup(): void {
    this.playTone(587.33, 880, 0.11, "sine", 0.13, 0);
    this.playTone(880, 1174.66, 0.16, "triangle", 0.13, 0.07);
  }

  public playTrapHit(): void {
    this.playTone(260, 85, 0.24, "sawtooth", 0.14, 0);
    this.playTone(150, 60, 0.22, "square", 0.1, 0.06);
  }

  public playRewind(): void {
    this.playTone(760, 220, 0.35, "sine", 0.11, 0);
    this.playTone(540, 160, 0.35, "triangle", 0.08, 0.12);
  }

  public playLevelWin(allComplete = false): void {
    this.playTone(523.25, 523.25, 0.11, "triangle", 0.12, 0);
    this.playTone(659.25, 659.25, 0.11, "triangle", 0.12, 0.1);
    this.playTone(783.99, 783.99, 0.13, "triangle", 0.13, 0.2);
    if (allComplete) {
      this.playTone(1046.5, 1046.5, 0.28, "sine", 0.14, 0.32);
    }
  }
}

export const sfx = new SoundEffects();
