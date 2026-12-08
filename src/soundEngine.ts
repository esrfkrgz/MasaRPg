/**
 * Yüksek gerçekçiliğe sahip prosedürel Web Audio akustik motoru.
 * Stereo konvolüsyon yankısı (IR), çok bantlı organik rüzgâr/su/kalabalık/ateş
 * yatakları, granüler yüzey adımları (topuk-burun yürüyüş döngüsü),
 * FM kuş/cırcır sentezi, Karplus-Strong akustik lavta teli, formanta dayalı
 * yırtıcı hırıltısı ve fiziksel dövüş/zanaat foley efektleri içerir.
 */

export type FootstepSurface =
  | 'forest'
  | 'grass'
  | 'stone'
  | 'cobble'
  | 'wood'
  | 'mud'
  | 'snow';

export type AmbientScene =
  | 'forest'
  | 'plains'
  | 'mountain'
  | 'water'
  | 'market'
  | 'blacksmith'
  | 'tavern'
  | 'city_streets'
  | 'harbor'
  | 'camp'
  | 'silent';

export interface AmbientContext {
  scene: AmbientScene;
  weather: 'clear' | 'rain' | 'storm' | 'snow';
  night: boolean;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  festival?: boolean;
  /** 0..1 yoğunluk çarpanı */
  intensity?: number;
}

export type SfxKind =
  | 'bow_shot'
  | 'arrow_hit'
  | 'sword_swing'
  | 'sword_hit'
  | 'sword_parry'
  | 'shield_block'
  | 'beast_growl'
  | 'beast_bite'
  | 'blunt_hit'
  | 'heal'
  | 'combat_alert'
  | 'victory'
  | 'defeat'
  | 'flee'
  | 'blacksmith_forge'
  | 'craft_leather'
  | 'craft_cook'
  | 'coins'
  | 'drink'
  | 'eat'
  | 'search_rustle'
  | 'dice'
  | 'door_place'
  | 'map_fold';

export interface SoundSettings {
  muted: boolean;
  volume: number;
  ambientVolume: number;
  sfxVolume: number;
}

const STORAGE_KEY = 'masarpg.sesAyarlari';

const DEFAULT_SETTINGS: SoundSettings = {
  muted: false,
  volume: 0.78,
  ambientVolume: 0.62,
  sfxVolume: 0.88,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function loadSettings(): SoundSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SoundSettings>;
    return {
      muted: !!parsed.muted,
      volume: typeof parsed.volume === 'number' ? clamp01(parsed.volume) : DEFAULT_SETTINGS.volume,
      ambientVolume:
        typeof parsed.ambientVolume === 'number'
          ? clamp01(parsed.ambientVolume)
          : DEFAULT_SETTINGS.ambientVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number' ? clamp01(parsed.sfxVolume) : DEFAULT_SETTINGS.sfxVolume,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private ambientWetGain: GainNode | null = null;
  private sfxWetGain: GainNode | null = null;

  // Özel akustik gürültü tamponları (stereo)
  private whiteBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;
  private brownBuf: AudioBuffer | null = null;
  private crackleBuf: AudioBuffer | null = null;

  private settings: SoundSettings = loadSettings();
  private listeners = new Set<() => void>();
  private unlockBound = false;

  // Sürekli çok katmanlı ortam düğümleri
  private ambientStarted = false;
  private deepWindFilter: BiquadFilterNode | null = null;
  private deepWindGain: GainNode | null = null;
  private foliageHp: BiquadFilterNode | null = null;
  private foliageLp: BiquadFilterNode | null = null;
  private foliageGain: GainNode | null = null;
  private streamFilter: BiquadFilterNode | null = null;
  private streamGain: GainNode | null = null;
  private surfGain: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private hearthRoarGain: GainNode | null = null;
  private hearthCrackleGain: GainNode | null = null;
  private rainBroadGain: GainNode | null = null;
  private rainDropGain: GainNode | null = null;

  private currentCtx: AmbientContext = {
    scene: 'silent',
    weather: 'clear',
    night: false,
    season: 'spring',
    intensity: 1,
  };
  private detailTimer: number | null = null;
  private lastStepMs = 0;
  private stepFoot = 1;

  constructor() {
    this.bindUnlock();
  }

  private bindUnlock() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      this.ensureCtx();
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume().then(() => this.applyAmbientTargets());
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      const ctx = new AC();

      // Master dinamik dengeleyici ve yumuşak koruma
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 16;
      comp.ratio.value = 3.2;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;

      const master = ctx.createGain();
      const ambient = ctx.createGain();
      const sfx = ctx.createGain();

      // Doğal mekan yankısı (Konvolüsyon IR)
      const reverb = ctx.createConvolver();
      reverb.buffer = this.buildImpulseResponse(ctx, 1.35, 3.2);
      const reverbTone = ctx.createBiquadFilter();
      reverbTone.type = 'lowpass';
      reverbTone.frequency.value = 3100;

      const ambWet = ctx.createGain();
      ambWet.gain.value = 0.24;
      const sfxWet = ctx.createGain();
      sfxWet.gain.value = 0.22;

      ambient.connect(comp);
      ambient.connect(ambWet);
      ambWet.connect(reverb);

      sfx.connect(comp);
      sfx.connect(sfxWet);
      sfxWet.connect(reverb);

      reverb.connect(reverbTone);
      reverbTone.connect(comp);

      comp.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.ambientGain = ambient;
      this.sfxGain = sfx;
      this.reverbNode = reverb;
      this.ambientWetGain = ambWet;
      this.sfxWetGain = sfxWet;

      this.whiteBuf = this.buildStereoNoise(ctx, 4, 'white');
      this.pinkBuf = this.buildStereoNoise(ctx, 5, 'pink');
      this.brownBuf = this.buildStereoNoise(ctx, 5, 'brown');
      this.crackleBuf = this.buildStereoCrackle(ctx, 4.5);

      this.syncVolumes();
      this.initAmbientBed();
      return ctx;
    } catch {
      return null;
    }
  }

  /** Gerçekçi erken yansımalı ve sıcak sönümlü stereo oda/doğa impulse response üretir */
  private buildImpulseResponse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    const earlyMs = [11, 19, 29, 43, 61, 83];

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        // Yüksek frekanslar zamanla sönümlenir (doğal hava emilimi)
        const raw = Math.random() * 2 - 1;
        lp = lp * 0.62 + raw * 0.38;
        data[i] = lp * env * 0.45;
      }
      // Belirgin taş/ahşap erken yansımalar
      for (let e = 0; e < earlyMs.length; e++) {
        const idx = Math.floor(((earlyMs[e] + ch * 4.5) / 1000) * rate);
        if (idx < len) {
          data[idx] += (e % 2 === 0 ? 1 : -1) * (0.28 / (e + 1));
        }
      }
    }
    return buf;
  }

  private buildStereoNoise(
    ctx: AudioContext,
    sec: number,
    color: 'white' | 'pink' | 'brown'
  ): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      if (color === 'white') {
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        continue;
      }
      if (color === 'pink') {
        let b0 = 0,
          b1 = 0,
          b2 = 0,
          b3 = 0,
          b4 = 0,
          b5 = 0,
          b6 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856;
          b4 = 0.55 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.016898;
          data[i] = Math.max(
            -1,
            Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11)
          );
          b6 = w * 0.115926;
        }
        continue;
      }
      // Brownian / Velvet low-end rüzgâr ve dalga dokusu
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.025 * w) / 1.025;
        data[i] = Math.max(-1, Math.min(1, last * 3.6));
      }
    }
    return buf;
  }

  /** Ateş çıtırtısı, yağmur damlası ve çakıl/yaprak granülleri için seyrek darbeli gürültü */
  private buildStereoCrackle(ctx: AudioContext, sec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let hold = 0;
      for (let i = 0; i < len; i++) {
        if (Math.random() < 0.0022) {
          hold = (Math.random() * 2 - 1) * (0.45 + Math.random() * 0.55);
        }
        data[i] = hold;
        hold *= 0.82;
      }
    }
    return buf;
  }

  private loopBuf(ctx: AudioContext, buf: AudioBuffer | null): AudioBufferSourceNode | null {
    if (!buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start(0, Math.random() * Math.max(0.1, buf.duration - 0.1));
    return src;
  }

  private initAmbientBed() {
    if (this.ambientStarted || !this.ctx || !this.ambientGain) return;
    const ctx = this.ctx;
    this.ambientStarted = true;

    // 1a. Derin hava akımı (islık çalmayan doğal rüzgâr basıncı)
    const deepSrc = this.loopBuf(ctx, this.brownBuf);
    const deepF = ctx.createBiquadFilter();
    deepF.type = 'lowpass';
    deepF.frequency.value = 175;
    const deepG = ctx.createGain();
    deepG.gain.value = 0;
    const deepLfo = ctx.createOscillator();
    deepLfo.frequency.value = 0.085;
    const deepLfoG = ctx.createGain();
    deepLfoG.gain.value = 65;
    deepLfo.connect(deepLfoG);
    deepLfoG.connect(deepF.frequency);
    deepLfo.start();
    if (deepSrc) {
      deepSrc.connect(deepF);
      deepF.connect(deepG);
      deepG.connect(this.ambientGain);
    }
    this.deepWindFilter = deepF;
    this.deepWindGain = deepG;

    // 1b. Yaprak ve çam iğnesi hışırtısı (geniş bantlı + LFO genlik nefeslenmesi)
    const folSrc = this.loopBuf(ctx, this.pinkBuf);
    const folHp = ctx.createBiquadFilter();
    folHp.type = 'highpass';
    folHp.frequency.value = 820;
    const folLp = ctx.createBiquadFilter();
    folLp.type = 'lowpass';
    folLp.frequency.value = 3900;
    const folMod = ctx.createGain();
    folMod.gain.value = 0.72;
    const folLfo = ctx.createOscillator();
    folLfo.frequency.value = 0.14;
    const folLfoG = ctx.createGain();
    folLfoG.gain.value = 0.28;
    folLfo.connect(folLfoG);
    folLfoG.connect(folMod.gain);
    folLfo.start();
    const folG = ctx.createGain();
    folG.gain.value = 0;
    if (folSrc) {
      folSrc.connect(folHp);
      folHp.connect(folLp);
      folLp.connect(folMod);
      folMod.connect(folG);
      folG.connect(this.ambientGain);
    }
    this.foliageHp = folHp;
    this.foliageLp = folLp;
    this.foliageGain = folG;

    // 2a. Dere / liman suyu akışı
    const stSrc = this.loopBuf(ctx, this.pinkBuf);
    const stF = ctx.createBiquadFilter();
    stF.type = 'bandpass';
    stF.frequency.value = 560;
    stF.Q.value = 0.48;
    const stG = ctx.createGain();
    stG.gain.value = 0;
    if (stSrc) {
      stSrc.connect(stF);
      stF.connect(stG);
      stG.connect(this.ambientGain);
    }
    this.streamFilter = stF;
    this.streamGain = stG;

    // 2b. Yavaş kabaran kıyı dalgası
    const surfSrc = this.loopBuf(ctx, this.brownBuf);
    const surfF = ctx.createBiquadFilter();
    surfF.type = 'lowpass';
    surfF.frequency.value = 260;
    const surfMod = ctx.createGain();
    surfMod.gain.value = 0.65;
    const surfLfo = ctx.createOscillator();
    surfLfo.frequency.value = 0.13;
    const surfLfoG = ctx.createGain();
    surfLfoG.gain.value = 0.35;
    surfLfo.connect(surfLfoG);
    surfLfoG.connect(surfMod.gain);
    surfLfo.start();
    const surfG = ctx.createGain();
    surfG.gain.value = 0;
    if (surfSrc) {
      surfSrc.connect(surfF);
      surfF.connect(surfMod);
      surfMod.connect(surfG);
      surfG.connect(this.ambientGain);
    }
    this.surfGain = surfG;

    // 3. Pazar / han kalabalığı (üç formantlı sıcak organik uğultu + iki fazlı LFO)
    const crSrc = this.loopBuf(ctx, this.pinkBuf);
    const c1 = ctx.createBiquadFilter();
    c1.type = 'bandpass';
    c1.frequency.value = 225;
    c1.Q.value = 1.1;
    const c2 = ctx.createBiquadFilter();
    c2.type = 'bandpass';
    c2.frequency.value = 590;
    c2.Q.value = 1.4;
    const c3 = ctx.createBiquadFilter();
    c3.type = 'bandpass';
    c3.frequency.value = 1520;
    c3.Q.value = 1.2;
    const c3g = ctx.createGain();
    c3g.gain.value = 0.22;

    const crMod = ctx.createGain();
    crMod.gain.value = 0.78;
    const crLfo = ctx.createOscillator();
    crLfo.frequency.value = 0.24;
    const crLfoG = ctx.createGain();
    crLfoG.gain.value = 0.22;
    crLfo.connect(crLfoG);
    crLfoG.connect(crMod.gain);
    crLfo.start();

    const crG = ctx.createGain();
    crG.gain.value = 0;
    if (crSrc) {
      crSrc.connect(c1);
      crSrc.connect(c2);
      crSrc.connect(c3);
      c1.connect(crMod);
      c2.connect(crMod);
      c3.connect(c3g);
      c3g.connect(crMod);
      crMod.connect(crG);
      crG.connect(this.ambientGain);
    }
    this.crowdGain = crG;

    // 4. Ocak / şömine harı + çıtırdayan korlar
    const hRoarSrc = this.loopBuf(ctx, this.brownBuf);
    const hRoarF = ctx.createBiquadFilter();
    hRoarF.type = 'lowpass';
    hRoarF.frequency.value = 175;
    const hRoarG = ctx.createGain();
    hRoarG.gain.value = 0;
    if (hRoarSrc) {
      hRoarSrc.connect(hRoarF);
      hRoarF.connect(hRoarG);
      hRoarG.connect(this.ambientGain);
    }
    this.hearthRoarGain = hRoarG;

    const hCrkSrc = this.loopBuf(ctx, this.crackleBuf);
    const hCrkF = ctx.createBiquadFilter();
    hCrkF.type = 'bandpass';
    hCrkF.frequency.value = 2600;
    hCrkF.Q.value = 0.8;
    const hCrkG = ctx.createGain();
    hCrkG.gain.value = 0;
    if (hCrkSrc) {
      hCrkSrc.connect(hCrkF);
      hCrkF.connect(hCrkG);
      hCrkG.connect(this.ambientGain);
    }
    this.hearthCrackleGain = hCrkG;

    // 5. Gerçekçi yağmur (geniş yaprak yağışı + damla pıtırtısı)
    const rBroadSrc = this.loopBuf(ctx, this.pinkBuf);
    const rHp = ctx.createBiquadFilter();
    rHp.type = 'highpass';
    rHp.frequency.value = 520;
    const rLp = ctx.createBiquadFilter();
    rLp.type = 'lowpass';
    rLp.frequency.value = 6200;
    const rBroadG = ctx.createGain();
    rBroadG.gain.value = 0;
    if (rBroadSrc) {
      rBroadSrc.connect(rHp);
      rHp.connect(rLp);
      rLp.connect(rBroadG);
      rBroadG.connect(this.ambientGain);
    }
    this.rainBroadGain = rBroadG;

    const rDropSrc = this.loopBuf(ctx, this.crackleBuf);
    const rDropF = ctx.createBiquadFilter();
    rDropF.type = 'bandpass';
    rDropF.frequency.value = 3400;
    rDropF.Q.value = 0.7;
    const rDropG = ctx.createGain();
    rDropG.gain.value = 0;
    if (rDropSrc) {
      rDropSrc.connect(rDropF);
      rDropF.connect(rDropG);
      rDropG.connect(this.ambientGain);
    }
    this.rainDropGain = rDropG;

    this.scheduleNextDetail();
    this.applyAmbientTargets();
  }

  private scheduleNextDetail() {
    if (this.detailTimer !== null) {
      window.clearTimeout(this.detailTimer);
      this.detailTimer = null;
    }
    const waitMs = 1250 + Math.random() * 2300;
    this.detailTimer = window.setTimeout(() => {
      this.emitAmbientDetail();
      this.scheduleNextDetail();
    }, waitMs);
  }

  private emitAmbientDetail() {
    if (this.settings.muted || !this.ctx || this.ctx.state !== 'running' || !this.ambientGain) return;
    const { scene, weather, night, season, festival, intensity = 1 } = this.currentCtx;
    if (scene === 'silent' || intensity <= 0.05) return;

    const wet = weather === 'rain' || weather === 'storm';

    if (weather === 'storm' && Math.random() < 0.25) {
      this.playDistantThunder(intensity);
    }

    if (scene === 'forest') {
      if (!night && !wet && season !== 'winter' && Math.random() < 0.62) {
        this.playForestBird((0.45 + Math.random() * 0.45) * intensity);
      } else if (!night && !wet && Math.random() < 0.22) {
        this.playForestBird(0.38 * intensity);
      } else if (night && !wet && season !== 'winter' && Math.random() < 0.58) {
        this.playCricket((0.55 + Math.random() * 0.35) * intensity);
      } else if (night && Math.random() < 0.22) {
        this.playDistantOwl(intensity);
      } else if (Math.random() < 0.42) {
        this.playCanopyGust(0.55 * intensity);
      }
      return;
    }

    if (scene === 'blacksmith') {
      if (!night && Math.random() < 0.62) {
        this.playAnvilCadence((0.42 + Math.random() * 0.22) * intensity);
      } else if (Math.random() < 0.5) {
        this.playBellowsWhoosh(0.5 * intensity);
      } else if (!night && Math.random() < 0.24) {
        this.playQuenchHiss(0.32 * intensity, true);
      }
      return;
    }

    if (scene === 'market') {
      if (!night && Math.random() < 0.34) {
        this.playCoinPouch(0.26 * intensity, true);
      } else if ((!night || festival) && Math.random() < 0.32) {
        this.playWoodCartRoll(0.45 * intensity);
      } else if (festival && Math.random() < 0.42) {
        this.playAcousticLuteNote(0.28 * intensity, true);
      }
      return;
    }

    if (scene === 'tavern' || scene === 'camp') {
      if (Math.random() < 0.62) this.playWoodPop(0.55 * intensity);
      if (scene === 'tavern' && Math.random() < 0.3) this.playTankardSettle(0.45 * intensity);
      return;
    }

    if (scene === 'harbor' || scene === 'water') {
      if (scene === 'harbor' && !night && !wet && Math.random() < 0.28) {
        this.playDistantGull(0.45 * intensity);
      } else if (Math.random() < 0.55) {
        this.playShoreLap(0.5 * intensity);
      }
      return;
    }

    if (scene === 'city_streets') {
      if (!night && Math.random() < 0.24) this.playWoodCartRoll(0.35 * intensity);
      if (!night && !wet && Math.random() < 0.25) this.playForestBird(0.32 * intensity);
      if (festival && Math.random() < 0.36) this.playAcousticLuteNote(0.25 * intensity, true);
      return;
    }

    if (scene === 'plains') {
      if (!night && !wet && season !== 'winter' && Math.random() < 0.35) this.playForestBird(0.38 * intensity);
      else if (night && !wet && season !== 'winter' && Math.random() < 0.48) this.playCricket(0.45 * intensity);
    }
  }

  private applyAmbientTargets() {
    if (!this.ctx || !this.ambientStarted) return;
    const t = this.ctx.currentTime;
    const { scene, weather, night, festival, intensity = 1 } = this.currentCtx;
    const k = clamp01(intensity);

    let deepWind = 0;
    let deepWindFreq = 165;
    let foliage = 0;
    let foliageLpFreq = 3600;
    let stream = 0;
    let streamFreq = 540;
    let surf = 0;
    let crowd = 0;
    let hearthRoar = 0;
    let hearthCrackle = 0;
    let rainBroad = 0;
    let rainDrop = 0;
    let wetReverb = 0.22;

    if (scene === 'forest') {
      deepWind = 0.14 * k;
      deepWindFreq = night ? 135 : 175;
      foliage = 0.11 * k;
      foliageLpFreq = night ? 2500 : 3800;
      wetReverb = 0.32;
    } else if (scene === 'plains') {
      deepWind = 0.16 * k;
      deepWindFreq = 185;
      foliage = 0.055 * k;
      foliageLpFreq = 2400;
      wetReverb = 0.18;
    } else if (scene === 'mountain') {
      deepWind = 0.26 * k;
      deepWindFreq = 225;
      foliage = 0.04 * k;
      foliageLpFreq = 1900;
      wetReverb = 0.38;
    } else if (scene === 'water' || scene === 'harbor') {
      stream = 0.13 * k;
      streamFreq = scene === 'harbor' ? 420 : 620;
      surf = (scene === 'harbor' ? 0.2 : 0.11) * k;
      deepWind = 0.08 * k;
      wetReverb = 0.24;
    } else if (scene === 'market') {
      crowd = (night && !festival ? 0.035 : festival ? 0.22 : 0.15) * k;
      deepWind = 0.04 * k;
      wetReverb = 0.26;
    } else if (scene === 'blacksmith') {
      hearthRoar = (night ? 0.11 : 0.21) * k;
      hearthCrackle = (night ? 0.04 : 0.075) * k;
      crowd = (night ? 0.015 : 0.045) * k;
      wetReverb = 0.34;
    } else if (scene === 'tavern') {
      hearthRoar = 0.16 * k;
      hearthCrackle = 0.085 * k;
      crowd = (night ? 0.15 : 0.095) * k;
      wetReverb = 0.28;
    } else if (scene === 'camp') {
      hearthRoar = 0.15 * k;
      hearthCrackle = 0.11 * k;
      deepWind = 0.06 * k;
      foliage = 0.03 * k;
      wetReverb = 0.2;
    } else if (scene === 'city_streets') {
      crowd = (night && !festival ? 0.025 : festival ? 0.14 : 0.08) * k;
      deepWind = 0.05 * k;
      wetReverb = 0.25;
    }

    if (weather === 'rain') {
      rainBroad = 0.14 * k;
      rainDrop = 0.095 * k;
    } else if (weather === 'storm') {
      rainBroad = 0.22 * k;
      rainDrop = 0.13 * k;
      deepWind = Math.max(deepWind, 0.26 * k);
      foliage = Math.max(foliage, 0.12 * k);
    } else if (weather === 'snow') {
      deepWind = Math.max(deepWind, 0.14 * k);
      deepWindFreq = 140;
      foliage = Math.min(foliage, 0.02 * k);
    }

    const ramp = 0.85;
    this.deepWindFilter?.frequency.setTargetAtTime(deepWindFreq, t, ramp);
    this.deepWindGain?.gain.setTargetAtTime(deepWind, t, ramp);
    this.foliageHp?.frequency.setTargetAtTime(780, t, ramp);
    this.foliageLp?.frequency.setTargetAtTime(foliageLpFreq, t, ramp);
    this.foliageGain?.gain.setTargetAtTime(foliage, t, ramp);
    this.streamFilter?.frequency.setTargetAtTime(streamFreq, t, ramp);
    this.streamGain?.gain.setTargetAtTime(stream, t, ramp);
    this.surfGain?.gain.setTargetAtTime(surf, t, ramp);
    this.crowdGain?.gain.setTargetAtTime(crowd, t, ramp);
    this.hearthRoarGain?.gain.setTargetAtTime(hearthRoar, t, ramp);
    this.hearthCrackleGain?.gain.setTargetAtTime(hearthCrackle, t, ramp);
    this.rainBroadGain?.gain.setTargetAtTime(rainBroad, t, ramp);
    this.rainDropGain?.gain.setTargetAtTime(rainDrop, t, ramp);
    this.ambientWetGain?.gain.setTargetAtTime(wetReverb * k, t, ramp);
  }

  private syncVolumes() {
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const master = this.settings.muted ? 0 : this.settings.volume;
    this.masterGain.gain.setTargetAtTime(master, t, 0.06);
    this.ambientGain.gain.setTargetAtTime(this.settings.ambientVolume, t, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, t, 0.05);
  }

  // -------------------------------------------------------------------------
  // Genel API
  // -------------------------------------------------------------------------

  getSettings(): SoundSettings {
    return this.settings;
  }

  updateSettings(patch: Partial<SoundSettings>) {
    this.settings = {
      muted: patch.muted !== undefined ? !!patch.muted : this.settings.muted,
      volume: patch.volume !== undefined ? clamp01(patch.volume) : this.settings.volume,
      ambientVolume:
        patch.ambientVolume !== undefined ? clamp01(patch.ambientVolume) : this.settings.ambientVolume,
      sfxVolume: patch.sfxVolume !== undefined ? clamp01(patch.sfxVolume) : this.settings.sfxVolume,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
    this.ensureCtx();
    if (this.ctx?.state === 'suspended' && !this.settings.muted) {
      void this.ctx.resume();
    }
    this.syncVolumes();
    for (const cb of this.listeners) cb();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  setAmbient(next: AmbientContext) {
    const prev = this.currentCtx;
    if (
      prev.scene === next.scene &&
      prev.weather === next.weather &&
      prev.night === next.night &&
      prev.season === next.season &&
      prev.festival === next.festival &&
      Math.abs((prev.intensity ?? 1) - (next.intensity ?? 1)) < 0.05
    ) {
      return;
    }
    this.currentCtx = { ...next };
    if (this.ctx) {
      this.applyAmbientTargets();
    }
  }

  /** Mekâna ve yüzeye göre çok katmanlı, topuk-burun döngülü gerçekçi adım sesi */
  playFootstep(surface: FootstepSurface, opts?: { stealth?: boolean; barefoot?: boolean; volume?: number }) {
    if (this.settings.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastStepMs < 115) return;
    this.lastStepMs = nowMs;

    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running' || !this.sfxGain) return;
    const t = ctx.currentTime;
    this.stepFoot = -this.stepFoot;
    const pan = this.stepFoot * 0.14;
    const stealthMul = opts?.stealth ? 0.34 : 1;
    const vol = (opts?.volume ?? 0.62) * stealthMul;
    const pj = 0.89 + Math.random() * 0.22;
    const rollDelay = opts?.stealth ? 0.072 : 0.05;

    if (surface === 'forest') {
      // Topuk: nemli orman toprağına basış
      this.playBodyImpact(t, 86 * pj, 38, 0.065, vol * 0.36, pan);
      // Granüler kuru yaprak ezilmesi (5 mikro darbe)
      for (let i = 0; i < 5; i++) {
        const at = t + i * (0.018 + Math.random() * 0.016);
        const freq = (1450 + Math.random() * 2900) * pj;
        const amp = vol * (i < 2 ? 0.28 : 0.2) * (0.7 + Math.random() * 0.5);
        this.playFilteredBurst(at, 0.024 + Math.random() * 0.02, freq, 1.35, 'bandpass', amp, {
          buf: this.whiteBuf,
          pan: pan + (Math.random() - 0.5) * 0.12,
        });
      }
      // Burun kalkışı: alt yaprak yatağı hışırtısı
      this.playFilteredBurst(t + rollDelay, 0.095, 1150 * pj, 0.85, 'bandpass', vol * 0.26, {
        buf: this.pinkBuf,
        pan,
      });
      // Arada ince kuru dal çıtırtısı (çift darbeli ahşap kırılması)
      if (Math.random() < 0.24 && !opts?.stealth) {
        const st = t + 0.022 + Math.random() * 0.03;
        this.playFilteredBurst(st, 0.011, 2950 * pj, 2.8, 'bandpass', vol * 0.42, { buf: this.crackleBuf, pan });
        this.playFilteredBurst(st + 0.013, 0.014, 2150 * pj, 2.4, 'bandpass', vol * 0.34, {
          buf: this.crackleBuf,
          pan,
        });
      }
      return;
    }

    if (surface === 'grass') {
      this.playBodyImpact(t, 76 * pj, 34, 0.055, vol * 0.3, pan);
      this.playSweptNoise(t, 0.075, 920 * pj, 1950 * pj, 0.9, vol * 0.28, { buf: this.pinkBuf, pan });
      this.playSweptNoise(t + rollDelay, 0.09, 1350 * pj, 2400 * pj, 0.85, vol * 0.24, { buf: this.whiteBuf, pan });
      return;
    }

    if (surface === 'stone') {
      // Dağ/yol çakılı: sert mineral vuruş + kayan çakıl taneleri
      this.playBodyImpact(t, 128 * pj, 52, 0.045, vol * 0.36, pan);
      for (let i = 0; i < 6; i++) {
        const at = t + i * (0.016 + Math.random() * 0.014);
        const freq = (1300 + Math.random() * 2800) * pj;
        this.playFilteredBurst(at, 0.016 + Math.random() * 0.015, freq, 1.8, 'bandpass', vol * 0.28, {
          buf: this.crackleBuf,
          pan,
        });
      }
      this.playFilteredBurst(t + rollDelay, 0.06, 1750 * pj, 1.2, 'bandpass', vol * 0.25, { buf: this.whiteBuf, pan });
      return;
    }

    if (surface === 'cobble') {
      if (opts?.barefoot) {
        this.playBodyImpact(t, 128 * pj, 54, 0.04, vol * 0.3, pan);
        this.playFilteredBurst(t + rollDelay, 0.035, 980 * pj, 1.1, 'bandpass', vol * 0.16, {
          buf: this.pinkBuf,
          pan,
        });
      } else {
        // Çizme topuğu taş kaldırıma vurur + burun + ince kum sürtünmesi
        this.playBodyImpact(t, 210 * pj, 78, 0.035, vol * 0.44, pan);
        this.playFilteredBurst(t, 0.018, 1820 * pj, 1.8, 'bandpass', vol * 0.32, { buf: this.whiteBuf, pan });
        this.playBodyImpact(t + rollDelay, 165 * pj, 68, 0.032, vol * 0.28, pan);
        this.playFilteredBurst(t + rollDelay + 0.01, 0.025, 2900 * pj, 2.0, 'bandpass', vol * 0.2, {
          buf: this.crackleBuf,
          pan,
        });
      }
      return;
    }

    if (surface === 'wood') {
      // Han / rıhtım ahşap tahtası rezonansı
      this.playBodyImpact(t, 118 * pj, 48, 0.075, vol * 0.48, pan);
      this.playFilteredBurst(t, 0.045, 260 * pj, 2.4, 'bandpass', vol * 0.34, { buf: this.pinkBuf, pan });
      this.playBodyImpact(t + rollDelay, 102 * pj, 45, 0.06, vol * 0.28, pan);
      if (Math.random() < 0.2 && !opts?.stealth) {
        // Hafif eski tahta gıcırtısı
        this.playWoodGroan(t + 0.03, 0.14, 240 * pj, vol * 0.18, pan);
      }
      return;
    }

    if (surface === 'mud') {
      // Çamur / sığ su: vakum emişi + su damlacıkları
      this.playBodyImpact(t, 72 * pj, 32, 0.065, vol * 0.35, pan);
      this.playSweptNoise(t + 0.005, 0.11, 1450 * pj, 320 * pj, 1.4, vol * 0.44, { buf: this.pinkBuf, pan });
      for (let i = 0; i < 3; i++) {
        this.playWaterDrop(t + 0.045 + i * (0.025 + Math.random() * 0.025), 580 + Math.random() * 620, vol * 0.14, pan);
      }
      return;
    }

    // Kar: soğuk kristal sıkışma çıtırtısı
    this.playBodyImpact(t, 68 * pj, 30, 0.05, vol * 0.22, pan);
    for (let i = 0; i < 4; i++) {
      this.playFilteredBurst(t + i * 0.022, 0.03, (2600 + Math.random() * 2100) * pj, 1.5, 'bandpass', vol * 0.26, {
        buf: this.whiteBuf,
        pan,
      });
    }
    this.playFilteredBurst(t + rollDelay, 0.06, 3600 * pj, 1.3, 'highpass', vol * 0.2, {
      buf: this.crackleBuf,
      pan,
    });
  }

  /** Tek seferlik savaş, zanaat, ticaret ve doğa olay sesleri */
  playSfx(kind: SfxKind, intensity = 1) {
    if (this.settings.muted) return;
    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running' || !this.sfxGain) return;
    const t = ctx.currentTime;
    const k = Math.max(0.25, Math.min(1.35, intensity));

    switch (kind) {
      case 'bow_shot': {
        // Ahşap yay esnemesi + kiriş vuruşu + tüylü ok vınlaması
        this.playBodyImpact(t, 165, 58, 0.06, 0.32 * k, -0.15);
        this.playOscDecay(t + 0.005, 'triangle', 195, 76, 0.095, 0.26 * k, -0.15);
        this.playFilteredBurst(t + 0.005, 0.02, 2200, 1.4, 'bandpass', 0.28 * k, { buf: this.whiteBuf, pan: -0.15 });
        this.playSweptNoise(t + 0.018, 0.15, 3600, 1180, 2.2, 0.42 * k, { buf: this.whiteBuf, pan: 0.1 });
        break;
      }
      case 'arrow_hit': {
        // Sert et/tahta saplanması + kısa ok şaft titreşimi
        this.playBodyImpact(t, 140, 44, 0.08, 0.56 * k, 0.15);
        this.playFilteredBurst(t, 0.028, 980, 1.1, 'bandpass', 0.44 * k, { buf: this.whiteBuf, pan: 0.15 });
        this.playOscDecay(t + 0.008, 'triangle', 310, 115, 0.065, 0.18 * k, 0.15);
        break;
      }
      case 'sword_swing': {
        // Çelik kılıç hava yarışı (ağır ıslık + düşük hava basıncı)
        this.playSweptNoise(t, 0.15, 340, 1850, 1.05, 0.42 * k, { buf: this.whiteBuf, pan: -0.25 });
        this.playSweptNoise(t + 0.03, 0.11, 1450, 520, 1.4, 0.26 * k, { buf: this.pinkBuf, pan: 0.25 });
        break;
      }
      case 'sword_hit': {
        // Savurma -> zırh/et darbesi + tok çelik tınısı
        this.playSweptNoise(t, 0.075, 480, 2100, 1.1, 0.32 * k, { buf: this.whiteBuf, pan: -0.15 });
        this.playBodyImpact(t + 0.045, 115, 42, 0.095, 0.52 * k, 0.1);
        this.playFilteredBurst(t + 0.045, 0.035, 2200, 1.1, 'bandpass', 0.44 * k, { buf: this.whiteBuf, pan: 0.1 });
        this.playModalClang(t + 0.046, [1040, 1680, 2690], 0.22, 0.18 * k, 0.1);
        break;
      }
      case 'sword_parry': {
        // Kılıç kılıca çarpma ve çelik sıyırması
        this.playFilteredBurst(t, 0.022, 4200, 1.6, 'bandpass', 0.46 * k, { buf: this.crackleBuf, pan: 0 });
        this.playSweptNoise(t + 0.008, 0.085, 4400, 2100, 2.4, 0.34 * k, { buf: this.whiteBuf, pan: 0.12 });
        this.playModalClang(t, [1390, 2210, 3460, 4820], 0.42, 0.26 * k, 0);
        break;
      }
      case 'shield_block': {
        // Meşe kalkan gövde gümbürtüsü + demir göbek tıkırtısı
        this.playBodyImpact(t, 155, 52, 0.11, 0.64 * k, -0.2);
        this.playFilteredBurst(t, 0.03, 520, 1.3, 'bandpass', 0.42 * k, { buf: this.pinkBuf, pan: -0.2 });
        this.playModalClang(t + 0.006, [620, 1080, 1740], 0.16, 0.16 * k, -0.2);
        break;
      }
      case 'beast_growl': {
        // Formant filtreli hayvan gırtlağı hırıltısı
        this.playBeastVocal(t, 0.42, 0.48 * k);
        break;
      }
      case 'beast_bite': {
        // Kısa hırıltı + keskin çene kapanması ve et yırtılması
        this.playBeastVocal(t, 0.22, 0.36 * k);
        this.playFilteredBurst(t + 0.04, 0.022, 1850, 1.4, 'bandpass', 0.52 * k, { buf: this.crackleBuf, pan: 0.1 });
        this.playBodyImpact(t + 0.045, 105, 40, 0.09, 0.45 * k, 0.1);
        this.playSweptNoise(t + 0.05, 0.1, 1600, 580, 1.2, 0.34 * k, { buf: this.whiteBuf, pan: 0.1 });
        break;
      }
      case 'blunt_hit': {
        this.playBodyImpact(t, 98, 36, 0.13, 0.66 * k, 0);
        this.playFilteredBurst(t, 0.055, 680, 0.9, 'bandpass', 0.44 * k, { buf: this.pinkBuf, pan: 0 });
        break;
      }
      case 'heal': {
        // Temiz keten sargı hışırtısı + sıcak akustik tel çözülümü
        this.playSweptNoise(t, 0.16, 850, 1850, 0.9, 0.22 * k, { buf: this.pinkBuf, pan: -0.1 });
        this.playAcousticLuteNote(0.24 * k, false, 392.0, t + 0.04);
        this.playAcousticLuteNote(0.22 * k, false, 493.88, t + 0.17);
        this.playAcousticLuteNote(0.25 * k, false, 587.33, t + 0.3);
        break;
      }
      case 'combat_alert': {
        // Derin savaş davulu + uzak savaş borusu
        this.playBodyImpact(t, 105, 42, 0.34, 0.62 * k, 0);
        this.playBodyImpact(t + 0.18, 96, 38, 0.32, 0.48 * k, 0);
        this.playWarmHorn(t + 0.04, 146.83, 0.55, 0.22 * k);
        break;
      }
      case 'victory': {
        // Sıcak akustik lavta arpeji
        this.playAcousticLuteNote(0.28 * k, false, 293.66, t);
        this.playAcousticLuteNote(0.26 * k, false, 369.99, t + 0.12);
        this.playAcousticLuteNote(0.26 * k, false, 440.0, t + 0.24);
        this.playAcousticLuteNote(0.32 * k, false, 587.33, t + 0.37);
        break;
      }
      case 'defeat': {
        this.playBodyImpact(t, 76, 34, 0.38, 0.44 * k, 0);
        this.playAcousticLuteNote(0.26 * k, false, 293.66, t);
        this.playAcousticLuteNote(0.26 * k, false, 261.63, t + 0.22);
        this.playAcousticLuteNote(0.28 * k, false, 220.0, t + 0.46);
        break;
      }
      case 'flee': {
        this.playFootstep('forest', { volume: 0.54 });
        window.setTimeout(() => this.playFootstep('forest', { volume: 0.44 }), 175);
        window.setTimeout(() => this.playFootstep('forest', { volume: 0.32 }), 345);
        break;
      }
      case 'blacksmith_forge': {
        this.playAnvilCadence(0.68 * k, false);
        window.setTimeout(() => this.playQuenchHiss(0.4 * k, false), 620);
        break;
      }
      case 'craft_leather': {
        this.playSweptNoise(t, 0.14, 1550, 760, 1.3, 0.32 * k, { buf: this.pinkBuf, pan: -0.1 });
        this.playBodyImpact(t + 0.11, 148, 62, 0.05, 0.28 * k, 0.1);
        break;
      }
      case 'craft_cook': {
        // Kızgın tavada cızırtı + odun kaşık tıkırtısı
        this.playFilteredBurst(t, 0.34, 3400, 0.85, 'highpass', 0.22 * k, { buf: this.crackleBuf, pan: 0 });
        this.playBodyImpact(t + 0.08, 280, 160, 0.03, 0.16 * k, 0.15);
        break;
      }
      case 'coins': {
        this.playCoinPouch(0.45 * k, false);
        break;
      }
      case 'drink': {
        // Matara tıpası + su dökülmesi / yudum
        this.playBodyImpact(t, 260, 180, 0.028, 0.22 * k, 0);
        for (let i = 0; i < 3; i++) {
          this.playWaterDrop(t + 0.06 + i * 0.075, 420 + i * 110, 0.22 * k, 0);
        }
        this.playSweptNoise(t + 0.05, 0.22, 460, 1100, 1.5, 0.26 * k, { buf: this.pinkBuf, pan: 0 });
        break;
      }
      case 'eat': {
        this.playFilteredBurst(t, 0.065, 1350, 1.4, 'bandpass', 0.3 * k, { buf: this.crackleBuf, pan: 0 });
        window.setTimeout(() => {
          if (this.ctx) {
            this.playFilteredBurst(this.ctx.currentTime, 0.065, 1180, 1.3, 'bandpass', 0.25 * k, {
              buf: this.crackleBuf,
              pan: 0,
            });
          }
        }, 165);
        break;
      }
      case 'search_rustle': {
        // Çalı/yaprak aralama
        this.playSweptNoise(t, 0.18, 950, 2600, 0.85, 0.3 * k, { buf: this.pinkBuf, pan: -0.15 });
        this.playFilteredBurst(t + 0.04, 0.12, 2200, 1.1, 'bandpass', 0.22 * k, { buf: this.whiteBuf, pan: 0.15 });
        break;
      }
      case 'dice': {
        // Meşe masa üzerinde yuvarlanan kemik/ahşap zarlar
        for (const [off, f, v] of [
          [0, 320, 0.26],
          [0.052, 390, 0.21],
          [0.105, 295, 0.15],
        ] as const) {
          this.playBodyImpact(t + off, f, f * 0.65, 0.026, v * k, (Math.random() - 0.5) * 0.2);
          this.playFilteredBurst(t + off, 0.015, 2400, 1.8, 'bandpass', v * 0.55 * k, { buf: this.crackleBuf, pan: 0 });
        }
        break;
      }
      case 'door_place': {
        // Kısa kaldırım adımı + ağır ahşap kapı açılış gıcırtısı
        this.playFootstep('cobble', { volume: 0.4 });
        window.setTimeout(() => this.playFootstep('wood', { volume: 0.36 }), 210);
        this.playWoodGroan(t + 0.18, 0.18, 195, 0.2 * k, 0);
        break;
      }
      case 'map_fold': {
        // Kalın parşömen harita açılışı
        this.playSweptNoise(t, 0.14, 1250, 2900, 0.85, 0.26 * k, { buf: this.whiteBuf, pan: 0 });
        break;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Akustik yapı taşları
  // -------------------------------------------------------------------------

  private connectOutput(node: AudioNode, pan: number, toAmbient: boolean) {
    if (!this.ctx) return;
    const dest = toAmbient ? this.ambientGain : this.sfxGain;
    if (!dest) return;
    if (typeof this.ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      p.connect(dest);
    } else {
      node.connect(dest);
    }
  }

  private playBodyImpact(
    t: number,
    f0: number,
    f1: number,
    dur: number,
    gainVal: number,
    pan = 0,
    toAmbient = false
  ) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(24, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(22, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    osc.connect(g);
    this.connectOutput(g, pan, toAmbient);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playFilteredBurst(
    t: number,
    dur: number,
    freq: number,
    Q: number,
    type: BiquadFilterType,
    gainVal: number,
    opts?: { buf?: AudioBuffer | null; pan?: number; toAmbient?: boolean }
  ) {
    if (!this.ctx) return;
    const buf = opts?.buf ?? this.whiteBuf;
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(Math.max(30, freq), t);
    flt.Q.value = Q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(gainVal, t + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    src.connect(flt);
    flt.connect(g);
    this.connectOutput(g, opts?.pan ?? 0, !!opts?.toAmbient);
    src.start(t, Math.random() * Math.max(0.1, buf.duration - dur - 0.05));
    src.stop(t + dur + 0.02);
  }

  private playSweptNoise(
    t: number,
    dur: number,
    f0: number,
    f1: number,
    Q: number,
    gainVal: number,
    opts?: { buf?: AudioBuffer | null; pan?: number; toAmbient?: boolean }
  ) {
    if (!this.ctx) return;
    const buf = opts?.buf ?? this.whiteBuf;
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(Math.max(40, f0), t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    flt.Q.value = Q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(gainVal, t + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    src.connect(flt);
    flt.connect(g);
    this.connectOutput(g, opts?.pan ?? 0, !!opts?.toAmbient);
    src.start(t, Math.random() * Math.max(0.1, buf.duration - dur - 0.05));
    src.stop(t + dur + 0.02);
  }

  private playOscDecay(
    t: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    gainVal: number,
    pan = 0
  ) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    osc.connect(g);
    this.connectOutput(g, pan, false);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** İnharmonik dövme çelik ve metal modları */
  private playModalClang(
    t: number,
    freqs: number[],
    dur: number,
    gainVal: number,
    pan = 0,
    toAmbient = false
  ) {
    if (!this.ctx) return;
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * (0.985 + Math.random() * 0.03), t);
      const g = this.ctx.createGain();
      const amp = gainVal / (1 + idx * 0.75);
      const decayDur = dur / (1 + idx * 0.45);
      g.gain.setValueAtTime(0.0008, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0004, t + decayDur);
      osc.connect(g);
      this.connectOutput(g, pan, toAmbient);
      osc.start(t);
      osc.stop(t + decayDur + 0.03);
    });
  }

  /** Çamur ve içme için gerçekçi mikro su damlası tıkırtısı */
  private playWaterDrop(t: number, baseFreq: number, gainVal: number, pan = 0) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.95, t + 0.028);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0004, t + 0.032);
    osc.connect(g);
    this.connectOutput(g, pan, false);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  /** Eski tahta / kapı menteşesi ahşap sürtünme sesi */
  private playWoodGroan(t: number, dur: number, freq: number, gainVal: number, pan = 0, toAmbient = false) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.linearRampToValueAtTime(freq * 1.14, t + dur * 0.55);
    osc.frequency.linearRampToValueAtTime(freq * 0.94, t + dur);
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = freq * 1.45;
    flt.Q.value = 4.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(gainVal, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    osc.connect(flt);
    flt.connect(g);
    this.connectOutput(g, pan, toAmbient);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Çift formantlı hayvan gırtlağı hırıltısı (sentetik bas yerine nefes + gırtlak vokal kanalı) */
  private playBeastVocal(t: number, dur: number, gainVal: number) {
    if (!this.ctx || !this.pinkBuf) return;
    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(240, t);
    f1.frequency.linearRampToValueAtTime(175, t + dur);
    f1.Q.value = 3.1;

    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(640, t);
    f2.frequency.linearRampToValueAtTime(460, t + dur);
    f2.Q.value = 3.4;

    const throat = this.ctx.createOscillator();
    throat.type = 'sawtooth';
    throat.frequency.setValueAtTime(74, t);
    throat.frequency.linearRampToValueAtTime(52, t + dur);
    const flutter = this.ctx.createOscillator();
    flutter.frequency.value = 28;
    const flG = this.ctx.createGain();
    flG.gain.value = 14;
    flutter.connect(flG);
    flG.connect(throat.frequency);

    const tGain = this.ctx.createGain();
    tGain.gain.value = 0.55;
    throat.connect(tGain);

    const breath = this.ctx.createBufferSource();
    breath.buffer = this.pinkBuf;
    const bGain = this.ctx.createGain();
    bGain.gain.value = 0.85;
    breath.connect(bGain);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(gainVal, t + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    tGain.connect(f1);
    bGain.connect(f1);
    tGain.connect(f2);
    bGain.connect(f2);
    f1.connect(env);
    f2.connect(env);
    this.connectOutput(env, 0, false);

    throat.start(t);
    flutter.start(t);
    breath.start(t, Math.random() * 2);
    throat.stop(t + dur + 0.02);
    flutter.stop(t + dur + 0.02);
    breath.stop(t + dur + 0.02);
  }

  /** Sıcak pirinç / boynuz savaş borusu */
  private playWarmHorn(t: number, freq: number, dur: number, gainVal: number) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq * 0.96, t);
    osc.frequency.linearRampToValueAtTime(freq, t + 0.08);
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(340, t);
    flt.frequency.linearRampToValueAtTime(760, t + 0.14);
    flt.frequency.exponentialRampToValueAtTime(280, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.09);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    osc.connect(flt);
    flt.connect(g);
    this.connectOutput(g, 0, false);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  /** Karplus-Strong akustik lavta/arp teli (gerçek tel çekiş tınısı) */
  private playAcousticLuteNote(
    vol: number,
    toAmbient: boolean,
    explicitFreq?: number,
    explicitTime?: number
  ) {
    if (!this.ctx || !this.whiteBuf) return;
    const scale = [293.66, 329.63, 392.0, 440.0, 523.25, 587.33];
    const freq = explicitFreq ?? scale[Math.floor(Math.random() * scale.length)];
    const t0 = explicitTime ?? this.ctx.currentTime;
    const rate = this.ctx.sampleRate;
    const period = Math.max(8, Math.round(rate / freq));
    const durSec = 1.15;
    const len = Math.floor(rate * durSec);
    const buf = this.ctx.createBuffer(1, len, rate);
    const ch = buf.getChannelData(0);

    // Başlangıç tel çekiş darbesi
    for (let i = 0; i < period; i++) {
      ch[i] = (Math.random() * 2 - 1) * 0.9;
    }
    // Düşük geçiren geri besleme sönümlemesi (tel enerjisi sönümü)
    const damp = 0.994;
    for (let i = period; i < len; i++) {
      ch[i] = 0.5 * (ch[i - period] + ch[i - period + 1 < i ? i - period + 1 : i - period]) * damp;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bodyF = this.ctx.createBiquadFilter();
    bodyF.type = 'lowpass';
    bodyF.frequency.value = 2800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.42, t0);
    g.gain.exponentialRampToValueAtTime(0.0005, t0 + durSec);

    src.connect(bodyF);
    bodyF.connect(g);
    this.connectOutput(g, toAmbient ? (Math.random() - 0.5) * 0.55 : 0, toAmbient);
    src.start(t0);
    src.stop(t0 + durSec + 0.02);
  }

  // -------------------------------------------------------------------------
  // Organik ortam detayları (stereo yerleşimli)
  // -------------------------------------------------------------------------

  private playForestBird(vol: number) {
    if (!this.ctx || !this.ambientGain) return;
    const t0 = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.4;
    const syllables = 2 + Math.floor(Math.random() * 3);
    const base = 2400 + Math.random() * 1400;
    for (let i = 0; i < syllables; i++) {
      const t = t0 + i * (0.095 + Math.random() * 0.07);
      const dur = 0.055 + Math.random() * 0.045;
      // Syrinks FM sentezi (saf sinüs bip yerine doğal ötüş vibratosu)
      const car = this.ctx.createOscillator();
      car.type = 'sine';
      const fStart = base + (Math.random() - 0.5) * 520;
      const fEnd = fStart * (0.86 + Math.random() * 0.34);
      car.frequency.setValueAtTime(fStart, t);
      car.frequency.exponentialRampToValueAtTime(fEnd, t + dur);

      const mod = this.ctx.createOscillator();
      mod.frequency.value = 34 + Math.random() * 24;
      const modG = this.ctx.createGain();
      modG.gain.value = 95 + Math.random() * 85;
      mod.connect(modG);
      modG.connect(car.frequency);

      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = fStart;
      flt.Q.value = 1.6;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0006, t);
      g.gain.linearRampToValueAtTime(0.045 * vol, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0004, t + dur);

      car.connect(flt);
      flt.connect(g);
      this.connectOutput(g, pan, true);
      car.start(t);
      mod.start(t);
      car.stop(t + dur + 0.02);
      mod.stop(t + dur + 0.02);
    }
  }

  private playCricket(vol: number) {
    if (!this.ctx || !this.ambientGain) return;
    const t0 = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.5;
    const pulses = 3 + Math.floor(Math.random() * 3);
    const freq = 4050 + Math.random() * 380;
    for (let i = 0; i < pulses; i++) {
      const t = t0 + i * 0.052;
      const car = this.ctx.createOscillator();
      car.type = 'sine';
      car.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.022 * vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0004, t + 0.032);
      car.connect(g);
      this.connectOutput(g, pan, true);
      car.start(t);
      car.stop(t + 0.04);
    }
  }

  private playDistantOwl(vol: number) {
    if (!this.ctx || !this.pinkBuf) return;
    const t0 = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.3;
    for (const [off, dur, f0, f1] of [
      [0, 0.28, 395, 360],
      [0.4, 0.48, 380, 315],
    ]) {
      const t = t0 + off;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = 390;
      flt.Q.value = 2.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.042 * vol, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
      osc.connect(flt);
      flt.connect(g);
      this.connectOutput(g, pan, true);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      // Nefesli üfleme eşliği
      this.playFilteredBurst(t, dur * 0.9, 440, 2.2, 'bandpass', 0.022 * vol, {
        buf: this.pinkBuf,
        pan,
        toAmbient: true,
      });
    }
  }

  private playCanopyGust(vol: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.2;
    this.playSweptNoise(t, 0.95, 950, 2450, 0.65, 0.065 * vol, { buf: this.pinkBuf, pan, toAmbient: true });
  }

  private playAnvilCadence(vol: number, toAmbient = true) {
    if (!this.ctx) return;
    const strike = (at: number, power: number) => {
      const pan = toAmbient ? (Math.random() - 0.5) * 0.6 : 0;
      this.playBodyImpact(at, 145, 58, 0.045, power * 0.35, pan, toAmbient);
      this.playFilteredBurst(at, 0.016, 2600, 1.5, 'bandpass', power * 0.32, {
        buf: this.whiteBuf,
        pan,
        toAmbient,
      });
      const base = 870 + Math.random() * 110;
      this.playModalClang(at, [base, base * 1.58, base * 2.41, base * 3.49], 0.48, power * 0.28, pan, toAmbient);
    };
    const t = this.ctx.currentTime;
    strike(t, vol);
    if (Math.random() < 0.72) {
      window.setTimeout(() => {
        if (this.ctx) strike(this.ctx.currentTime, vol * 0.78);
      }, 280);
    }
    if (toAmbient && Math.random() < 0.4) {
      window.setTimeout(() => {
        if (this.ctx) strike(this.ctx.currentTime, vol * 0.42);
      }, 480);
    }
  }

  private playBellowsWhoosh(vol: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSweptNoise(t, 0.75, 190, 520, 0.9, 0.1 * vol, { buf: this.pinkBuf, pan: -0.25, toAmbient: true });
  }

  private playQuenchHiss(vol: number, toAmbient: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSweptNoise(t, 0.55, 3900, 1350, 0.9, 0.18 * vol, {
      buf: this.whiteBuf,
      pan: toAmbient ? 0.3 : 0,
      toAmbient,
    });
  }

  private playWoodPop(vol: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 0.8;
    const count = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < count; i++) {
      const at = t + i * (0.07 + Math.random() * 0.14);
      this.playFilteredBurst(at, 0.018, 2200 + Math.random() * 2100, 2.2, 'bandpass', 0.08 * vol, {
        buf: this.crackleBuf,
        pan,
        toAmbient: true,
      });
    }
  }

  private playCoinPouch(vol: number, toAmbient: boolean) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const pan = toAmbient ? (Math.random() - 0.5) * 0.8 : 0;
    this.playFilteredBurst(t0, 0.075, 1150, 1.0, 'bandpass', vol * 0.2, { buf: this.pinkBuf, pan, toAmbient });
    const count = toAmbient ? 3 : 4;
    for (let i = 0; i < count; i++) {
      const f = 3600 + Math.random() * 2100;
      this.playModalClang(t0 + i * (0.038 + Math.random() * 0.022), [f, f * 1.43], 0.055, vol * 0.18, pan, toAmbient);
    }
  }

  private playWoodCartRoll(vol: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.2;
    this.playFilteredBurst(t, 0.55, 220, 0.9, 'bandpass', 0.08 * vol, { buf: this.crackleBuf, pan, toAmbient: true });
    this.playWoodGroan(t + 0.08, 0.24, 175, 0.045 * vol, pan, true);
  }

  private playTankardSettle(vol: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 0.9;
    this.playBodyImpact(t, 140, 62, 0.045, 0.09 * vol, pan, true);
    this.playModalClang(t + 0.06, [1580, 2540], 0.085, 0.055 * vol, pan, true);
  }

  private playDistantGull(vol: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.4;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.26);
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 1280;
    flt.Q.value = 2.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, t);
    g.gain.linearRampToValueAtTime(0.036 * vol, t + 0.045);
    g.gain.exponentialRampToValueAtTime(0.0004, t + 0.28);
    osc.connect(flt);
    flt.connect(g);
    this.connectOutput(g, pan, true);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  private playShoreLap(vol: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.2;
    this.playSweptNoise(t, 0.72, 280, 720, 0.7, 0.075 * vol, { buf: this.pinkBuf, pan, toAmbient: true });
  }

  private playDistantThunder(vol: number) {
    if (!this.ctx || !this.brownBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.brownBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(155, t);
    flt.frequency.exponentialRampToValueAtTime(42, t + 2.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.32 * vol, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 2.9);
    src.connect(flt);
    flt.connect(g);
    this.connectOutput(g, (Math.random() - 0.5) * 0.9, true);
    src.start(t, Math.random() * 2);
    src.stop(t + 3.0);
  }
}

export const soundEngine = new ProceduralSoundEngine();

export function landmarkToAmbientScene(cityId: string, landmarkId?: string | null): AmbientScene {
  switch (landmarkId) {
    case 'market':
    case 'slavemarket':
      return 'market';
    case 'tavern':
    case 'manor':
    case 'archive':
    case 'infirmary':
      return 'tavern';
    case 'harbor':
      return 'harbor';
    case 'grove':
    case 'hunters':
      return 'forest';
    case 'saltmine':
      return 'mountain';
    case 'streets':
      return cityId === 'altinova' || cityId === 'yesilkoru' ? 'blacksmith' : 'city_streets';
    case 'overview':
    case 'walls':
    case 'caravanyard':
    case 'tannery':
    default:
      return cityId === 'limanbayir' ? 'harbor' : 'city_streets';
  }
}

export function wildernessToAmbientScene(opts: {
  terrain?: string | null;
  forestCover?: number;
  resting?: boolean;
}): AmbientScene {
  if (opts.resting) return 'camp';
  const t = opts.terrain;
  if (t === 'forest' || (opts.forestCover ?? 0) >= 45) return 'forest';
  if (t === 'river' || t === 'lake' || t === 'sea' || t === 'coast') return 'water';
  if (t === 'mountain' || t === 'alpine') return 'mountain';
  if (t === 'settlement') return 'city_streets';
  return 'plains';
}

export function resolveFootstepSurface(opts: {
  settlementId?: string | null;
  landmarkId?: string | null;
  terrain?: string | null;
  forestCover?: number;
  weather?: 'clear' | 'rain' | 'storm' | 'snow';
  season?: 'spring' | 'summer' | 'autumn' | 'winter';
}): FootstepSurface {
  const { settlementId, landmarkId, terrain, forestCover = 0, weather = 'clear', season = 'spring' } = opts;
  if (settlementId) {
    if (landmarkId === 'tavern' || landmarkId === 'harbor' || landmarkId === 'archive' || landmarkId === 'manor') {
      return 'wood';
    }
    if (landmarkId === 'grove' || landmarkId === 'hunters') return 'forest';
    if (weather === 'snow') return 'snow';
    return 'cobble';
  }
  if (weather === 'snow' || (season === 'winter' && terrain === 'alpine')) return 'snow';
  if (weather === 'rain' || weather === 'storm' || terrain === 'river' || terrain === 'lake' || terrain === 'coast') {
    return 'mud';
  }
  if (terrain === 'forest' || forestCover >= 45) return 'forest';
  if (terrain === 'road' || terrain === 'mountain' || terrain === 'alpine') return 'stone';
  return 'grass';
}
