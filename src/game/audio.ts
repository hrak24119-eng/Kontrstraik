import { Rarity, WeaponId } from './types';

class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.72;
  private muted = false;

  public unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setVolume(volume: number, muted: boolean) {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  private createNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private playNoise(freq: number, q: number, duration: number, gainVal: number, filterType: BiquadFilterType = 'bandpass', delay = 0) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  private playTone(freqStart: number, freqEnd: number, duration: number, gainVal: number, type: OscillatorType = 'sine', delay = 0) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  public playShot(weaponId: WeaponId, distanceAttenuation = 1) {
    if (this.muted || distanceAttenuation <= 0.04) return;
    this.unlock();
    const vol = Math.min(1, distanceAttenuation);
    const pitchJitter = 0.94 + Math.random() * 0.12;

    if (weaponId === 'knife') {
      this.playKnifeSwing(false);
      return;
    }
    if (weaponId === 'awp') {
      this.playTone(185 * pitchJitter, 34, 0.34, 0.65 * vol, 'sawtooth');
      this.playNoise(900 * pitchJitter, 0.6, 0.48, 0.85 * vol, 'lowpass');
      this.playNoise(2600, 1.4, 0.09, 0.5 * vol, 'highpass');
      // Crisp bolt action clack
      this.playTone(900, 420, 0.05, 0.12 * vol, 'square', 0.42);
      this.playTone(620, 1100, 0.05, 0.11 * vol, 'square', 0.56);
      return;
    }
    if (weaponId === 'ssg08') {
      this.playTone(230 * pitchJitter, 48, 0.24, 0.5 * vol, 'sawtooth');
      this.playNoise(1300 * pitchJitter, 0.8, 0.3, 0.65 * vol, 'lowpass');
      this.playTone(850, 500, 0.04, 0.09 * vol, 'square', 0.36);
      return;
    }
    if (weaponId === 'ak47') {
      this.playTone(190 * pitchJitter, 55, 0.12, 0.42 * vol, 'sawtooth');
      this.playNoise(1450 * pitchJitter, 0.85, 0.15, 0.55 * vol, 'bandpass');
      this.playNoise(3400 * pitchJitter, 1.6, 0.05, 0.3 * vol, 'highpass');
      return;
    }
    if (weaponId === 'm4a4' || weaponId === 'famas') {
      this.playTone(240 * pitchJitter, 70, 0.09, 0.3 * vol, 'triangle');
      this.playNoise(1800 * pitchJitter, 1.1, 0.11, 0.42 * vol, 'bandpass');
      this.playNoise(4200 * pitchJitter, 2.0, 0.04, 0.24 * vol, 'highpass');
      return;
    }
    if (weaponId === 'usp') {
      // Silenced crisp puff
      this.playNoise(1100 * pitchJitter, 1.4, 0.075, 0.22 * vol, 'bandpass');
      this.playTone(320 * pitchJitter, 110, 0.05, 0.14 * vol, 'sine');
      return;
    }
    if (weaponId === 'deagle') {
      this.playTone(220 * pitchJitter, 46, 0.19, 0.52 * vol, 'sawtooth');
      this.playNoise(1200 * pitchJitter, 0.7, 0.22, 0.65 * vol, 'lowpass');
      return;
    }
    // SMGs / Glock / P250
    this.playTone(260 * pitchJitter, 78, 0.07, 0.24 * vol, 'triangle');
    this.playNoise(1950 * pitchJitter, 1.2, 0.08, 0.32 * vol, 'bandpass');
  }

  public playHitmarker(headshot: boolean, kill: boolean) {
    if (this.muted) return;
    this.unlock();
    if (headshot) {
      // Iconic metallic helmet dink!
      this.playTone(1950, 2900, 0.085, 0.38, 'triangle');
      this.playTone(2800, 1400, 0.06, 0.26, 'square', 0.015);
    } else {
      this.playTone(1100, 650, 0.045, 0.18, 'triangle');
    }
    if (kill) {
      this.playTone(660, 880, 0.09, 0.2, 'sine', 0.04);
    }
  }

  public playHurt() {
    if (this.muted) return;
    this.unlock();
    this.playTone(150, 62, 0.14, 0.28, 'sawtooth');
    this.playNoise(420, 1.1, 0.1, 0.22, 'lowpass');
  }

  public playKnifeSwing(heavy: boolean) {
    if (this.muted) return;
    this.unlock();
    const jitter = 0.92 + Math.random() * 0.16;
    if (heavy) {
      // Heavy thrust whoosh + sharp steel glint
      this.playNoise(900 * jitter, 0.9, 0.22, 0.42, 'bandpass');
      this.playNoise(2600 * jitter, 2.2, 0.11, 0.26, 'highpass', 0.04);
      this.playTone(220, 95, 0.14, 0.18, 'sawtooth');
    } else {
      // Crisp fast diagonal blade swoosh
      this.playNoise(1500 * jitter, 1.4, 0.15, 0.34, 'bandpass');
      this.playNoise(3200 * jitter, 2.0, 0.08, 0.22, 'highpass', 0.02);
    }
  }

  public playFootstep() {
    if (this.muted) return;
    this.unlock();
    const f = 290 + Math.random() * 110;
    this.playNoise(f, 1.5, 0.06, 0.08, 'bandpass');
  }

  public playReload() {
    if (this.muted) return;
    this.unlock();
    this.playTone(540, 320, 0.05, 0.14, 'square', 0.05);
    this.playTone(380, 720, 0.05, 0.14, 'square', 0.55);
    this.playTone(880, 1320, 0.06, 0.16, 'triangle', 1.1);
  }

  public playBuy() {
    if (this.muted) return;
    this.unlock();
    this.playTone(520, 780, 0.06, 0.15, 'triangle');
    this.playTone(780, 1040, 0.08, 0.12, 'triangle', 0.05);
  }

  public playBombBeep(urgent = false) {
    if (this.muted) return;
    this.unlock();
    this.playTone(urgent ? 3100 : 2400, urgent ? 3100 : 2400, 0.065, urgent ? 0.28 : 0.16, 'sine');
  }

  public playExplosion() {
    if (this.muted) return;
    this.unlock();
    this.playTone(120, 26, 0.65, 0.72, 'sawtooth');
    this.playNoise(380, 0.45, 0.9, 0.85, 'lowpass');
    this.playNoise(1600, 0.8, 0.35, 0.35, 'bandpass');
  }

  public playFlash() {
    if (this.muted) return;
    this.unlock();
    this.playNoise(3200, 0.7, 0.25, 0.45, 'highpass');
    this.playTone(3900, 3700, 1.35, 0.16, 'sine');
  }

  public playCaseTick() {
    if (this.muted) return;
    this.unlock();
    this.playTone(1080 + Math.random() * 140, 740, 0.028, 0.16, 'triangle');
  }

  public playCaseReveal(rarity: Rarity) {
    if (this.muted) return;
    this.unlock();
    if (rarity === 'special') {
      this.playTone(523, 523, 0.35, 0.25, 'triangle', 0);
      this.playTone(659, 659, 0.35, 0.25, 'triangle', 0.08);
      this.playTone(784, 784, 0.45, 0.25, 'triangle', 0.16);
      this.playTone(1046, 1046, 0.75, 0.3, 'sine', 0.24);
    } else if (rarity === 'covert') {
      this.playTone(440, 440, 0.25, 0.24, 'triangle', 0);
      this.playTone(660, 660, 0.32, 0.24, 'triangle', 0.09);
      this.playTone(880, 880, 0.52, 0.26, 'sine', 0.18);
    } else if (rarity === 'classified' || rarity === 'restricted') {
      this.playTone(494, 494, 0.22, 0.2, 'triangle', 0);
      this.playTone(740, 740, 0.35, 0.22, 'triangle', 0.09);
    } else {
      this.playTone(392, 523, 0.18, 0.16, 'triangle', 0);
    }
  }

  public playRoundEnd(won: boolean) {
    if (this.muted) return;
    this.unlock();
    if (won) {
      this.playTone(392, 392, 0.16, 0.18, 'triangle', 0);
      this.playTone(494, 494, 0.18, 0.18, 'triangle', 0.1);
      this.playTone(587, 587, 0.28, 0.2, 'triangle', 0.2);
    } else {
      this.playTone(330, 294, 0.22, 0.18, 'sawtooth', 0);
      this.playTone(262, 220, 0.36, 0.18, 'sawtooth', 0.16);
    }
  }
}

export const audio = new TacticalAudio();
