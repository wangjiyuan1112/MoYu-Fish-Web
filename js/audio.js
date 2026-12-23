/*
 * 摸鱼小缸 · 声音工坊
 * ------------------------------------------------------------------
 * 不加载任何音频文件：轻柔的海底氛围乐、气泡声和交互音效全部由 WebAudio 实时合成。
 * 默认音量偏轻，不会打扰桌面办公；鱼缸右下角菜单可一键静音。
 */
(function () {
  'use strict';

  const A = {
    ctx: null,
    master: null,
    musicBus: null,
    sfxBus: null,
    ambientGain: null,
    noiseBuf: null,
    enabled: true,
    started: false,
    unlocked: false,
    armed: false,
    timer: null,
    nextTime: 0,
    step: 0,
    bpm: 78,
    melodySeed: 0,
    _suspendTimer: null,
  };

  const EIGHTH = 60 / 78 / 2; // 八分音符时长
  // 四小节和弦循环：Fmaj7 → Em7 → Dm7 → Cmaj7（温暖松弛的海底小调式）
  const CHORDS = [
    { root: 41, notes: [53, 57, 60, 64], arp: [0, 1, 2, 3, 2, 1, 2, 3] }, // Fmaj7
    { root: 40, notes: [52, 55, 59, 62], arp: [0, 1, 2, 3, 2, 3, 1, 2] }, // Em7
    { root: 38, notes: [50, 53, 57, 60], arp: [0, 1, 2, 3, 1, 2, 3, 2] }, // Dm7
    { root: 36, notes: [48, 52, 55, 59], arp: [0, 2, 1, 3, 2, 1, 3, 2] }, // Cmaj7
  ];
  // 五声音阶旋律片段（MIDI），按八分音符索引，-1 表示留白
  const MELODY = [
    [76, -1, 79, -1, 81, -1, 79, -1],
    [76, -1, 74, -1, 72, -1, -1, -1],
    [74, -1, 77, -1, 79, -1, 77, -1],
    [76, -1, 72, -1, 74, -1, -1, -1],
    [76, -1, 79, -1, 81, -1, 84, -1],
    [83, -1, 81, -1, 79, -1, -1, -1],
    [77, -1, 79, -1, 76, -1, 74, -1],
    [72, -1, 74, -1, 76, -1, -1, -1],
    [79, -1, 84, -1, 86, -1, 84, -1],
    [81, -1, 79, -1, 76, -1, -1, -1],
    [79, -1, 77, -1, 74, -1, 77, -1],
    [76, -1, 74, -1, 72, -1, -1, -1],
    [84, -1, 83, -1, 81, -1, 79, -1],
    [77, -1, 79, -1, 76, -1, -1, -1],
    [74, -1, 76, -1, 77, -1, 79, -1],
    [72, -1, 76, -1, 72, -1, -1, -1],
  ];

  function mtof(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function ensureCtx() {
    if (A.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      A.ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      return false;
    }
    const ctx = A.ctx;

    A.master = ctx.createGain();
    A.master.gain.value = A.enabled ? 0.8 : 0;
    A.master.connect(ctx.destination);

    // 音乐总线：低通 + 轻微回声，营造水下的柔化空间感
    A.musicBus = ctx.createGain();
    A.musicBus.gain.value = 0.66;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    lp.Q.value = 0.4;
    A.musicBus.connect(lp);
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.34;
    const fb = ctx.createGain();
    fb.gain.value = 0.24;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    lp.connect(A.master);
    lp.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(A.master);

    A.sfxBus = ctx.createGain();
    A.sfxBus.gain.value = 0.9;
    A.sfxBus.connect(A.master);

    // 白噪声缓冲（水声 / 气泡 / 小音效用）
    const len = Math.floor(ctx.sampleRate * 2);
    A.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = A.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    startAmbient();
    return true;
  }

  /** 持续的海底低频水声 + 缓慢起伏 */
  function startAmbient() {
    const ctx = A.ctx;
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = A.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 250;
    lp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = 0.026;
    // 极慢的潮汐起伏
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.085;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    src.connect(lp);
    lp.connect(g);
    g.connect(A.master);
    src.start();
    lfo.start();

    // 高频的轻微水流嘶声（像远处的水泵）
    const src2 = ctx.createBufferSource();
    src2.buffer = A.noiseBuf;
    src2.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    bp.Q.value = 0.5;
    const g2 = ctx.createGain();
    g2.gain.value = 0.006;
    src2.connect(bp);
    bp.connect(g2);
    g2.connect(A.master);
    src2.start();
    A.ambientGain = g;
  }

  // ------------------------------------------------------------------
  // 合成音色
  // ------------------------------------------------------------------
  function tone(opts) {
    const ctx = A.ctx;
    if (!ctx) return;
    const {
      freq = 440, endFreq = freq, type = 'sine', dur = 0.2, vol = 0.1, attack = 0.008,
      when = 0, dest = null, pan = 0, vibrato = 0,
    } = opts;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    if (vibrato > 0) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 5.2;
      lg.gain.value = vibrato;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur + 0.05);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let out = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    osc.connect(g);
    out.connect(dest || A.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.06);
  }

  function noise(opts) {
    const ctx = A.ctx;
    if (!ctx) return;
    const { dur = 0.1, vol = 0.05, type = 'bandpass', freq = 900, endFreq = freq, q = 1, when = 0, attack = 0.005, dest = null } = opts;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = A.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest || A.sfxBus);
    src.start(t0, Math.random() * 1.2, dur + 0.05);
  }

  /** 木琴/马林巴质感的音符：正弦基音 + 快速衰减的泛音 */
  function mallet(midi, when, vol, dur = 0.5, dest = null) {
    const f = mtof(midi);
    tone({ freq: f, type: 'sine', dur, vol, when, attack: 0.004, dest: dest || A.musicBus });
    tone({ freq: f * 2, type: 'sine', dur: dur * 0.45, vol: vol * 0.28, when, attack: 0.003, dest: dest || A.musicBus });
    tone({ freq: f * 4.02, type: 'triangle', dur: 0.06, vol: vol * 0.12, when, attack: 0.002, dest: dest || A.musicBus });
  }

  /** 柔和的铺底和声 */
  function pad(notes, when, dur) {
    for (let i = 0; i < notes.length; i++) {
      const f = mtof(notes[i]);
      const ctx = A.ctx;
      const t0 = ctx.currentTime + when;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.022, t0 + 0.7);
      g.gain.setValueAtTime(0.022, t0 + dur - 0.8);
      g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      const f1 = ctx.createBiquadFilter();
      f1.type = 'lowpass';
      f1.frequency.value = 750;
      for (const det of [-5, 6]) {
        const o = ctx.createOscillator();
        o.type = i % 2 === 0 ? 'triangle' : 'sine';
        o.frequency.value = f;
        o.detune.value = det;
        o.connect(f1);
        o.start(t0);
        o.stop(t0 + dur + 0.05);
      }
      f1.connect(g);
      g.connect(A.musicBus);
    }
  }

  function bubbleSfx(when, vol, pan) {
    const f = 420 + Math.random() * 520;
    tone({ freq: f, endFreq: f * (1.5 + Math.random() * 0.7), type: 'sine', dur: 0.085, vol, when, dest: A.musicBus, pan });
  }

  // ------------------------------------------------------------------
  // 音乐调度器
  // ------------------------------------------------------------------
  function scheduleMusic() {
    if (!A.ctx || A.ctx.state !== 'running') return;
    const ctx = A.ctx;
    const lookahead = 0.45;
    let guard = 0;
    while (A.nextTime < ctx.currentTime + lookahead && guard < 16) {
      guard++;
      const s = A.step;
      const bar = Math.floor(s / 8) % 16;
      const beat = s % 8;
      const chord = CHORDS[bar % 4];
      const when = Math.max(0, A.nextTime - ctx.currentTime);

      // 每小节开头：和声垫 + 低音
      if (beat === 0) {
        pad(chord.notes, when, EIGHTH * 8 + 1.0);
        tone({ freq: mtof(chord.root), type: 'sine', dur: 1.5, vol: 0.085, when, attack: 0.03, dest: A.musicBus });
        if (bar % 4 === 2) {
          tone({ freq: mtof(chord.root - 12), type: 'sine', dur: 1.8, vol: 0.055, when, attack: 0.05, dest: A.musicBus });
        }
      }
      if (beat === 4) {
        tone({ freq: mtof(chord.root + 7), type: 'sine', dur: 0.9, vol: 0.045, when, attack: 0.03, dest: A.musicBus });
      }

      // 轻柔的马林巴分解和弦
      const note = chord.notes[chord.arp[beat]] + 12;
      const swing = beat % 2 === 1 ? EIGHTH * 0.08 : 0;
      mallet(note, when + swing, beat === 0 ? 0.062 : 0.046, 0.55);

      // 主旋律：前 8 小节只偶尔出现，后 8 小节完整一点，避免循环单调
      const mel = MELODY[bar][beat];
      if (mel > 0 && (bar >= 4 || beat % 2 === 0)) {
        tone({ freq: mtof(mel), type: 'triangle', dur: 0.62, vol: 0.034, when: when + swing, attack: 0.012, dest: A.musicBus, pan: 0.15, vibrato: 2.2 });
        if (bar >= 8) tone({ freq: mtof(mel + 12), type: 'sine', dur: 0.4, vol: 0.012, when: when + swing, dest: A.musicBus, pan: -0.2 });
      }

      // 很轻的沙锤 / 气泡点缀
      if (beat === 2 || beat === 6) {
        noise({ dur: 0.045, vol: 0.016, type: 'highpass', freq: 3800, when, dest: A.musicBus });
      }
      if (Math.random() < 0.16) {
        bubbleSfx(when + Math.random() * 0.2, 0.018, (Math.random() - 0.5) * 0.7);
      }

      A.nextTime += EIGHTH;
      A.step = (A.step + 1) % 128;
    }
  }

  function startMusic() {
    if (!A.ctx || A.timer) return;
    A.nextTime = A.ctx.currentTime + 0.35;
    A.step = 0;
    A.timer = setInterval(scheduleMusic, 120);
  }

  function desktopAudio() {
    return Boolean(window.aquarium && window.aquarium.isDesktop);
  }

  /** 浏览器要等第一次指针或键盘手势后才创建 AudioContext，避免自动播放警告。 */
  function armUnlock() {
    if (A.unlocked || A.armed || A.ctx) return;
    A.armed = true;
    const once = () => {
      window.removeEventListener('pointerdown', once, true);
      window.removeEventListener('mousedown', once, true);
      window.removeEventListener('keydown', once, true);
      A.armed = false;
      A.unlocked = true;
      if (A.enabled) AQAudio.init();
    };
    window.addEventListener('pointerdown', once, true);
    window.addEventListener('mousedown', once, true);
    window.addEventListener('keydown', once, true);
  }

  // ------------------------------------------------------------------
  // 对外接口
  // ------------------------------------------------------------------
  const AQAudio = {
    /** 桌面版可直接出声；网页版推迟到首次点击或按键后再创建音频上下文。 */
    async init() {
      if (!desktopAudio() && !A.unlocked) {
        armUnlock();
        return;
      }
      if (!A.enabled) return;
      if (!ensureCtx()) return;
      const ctx = A.ctx;
      if (ctx.state === 'suspended') {
        try { await ctx.resume(); } catch { /* 手势尚未被浏览器承认时保持静音 */ }
      }
      if (A.enabled && ctx.state === 'running') startMusic();
    },

    async setEnabled(on) {
      A.enabled = Boolean(on);
      if (!A.ctx) {
        if (A.enabled) await this.init();
        return;
      }
      const ctx = A.ctx;
      if (!A.enabled && A.timer) { clearInterval(A.timer); A.timer = null; }
      clearTimeout(A._suspendTimer);
      const now = ctx.currentTime;
      A.master.gain.cancelScheduledValues(now);
      A.master.gain.setValueAtTime(A.master.gain.value, now);
      if (A.enabled) {
        A.master.gain.linearRampToValueAtTime(0.8, now + 0.25);
        if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
        startMusic();
      } else {
        A.master.gain.linearRampToValueAtTime(0.0001, now + 0.18);
        A._suspendTimer = setTimeout(() => {
          if (!A.enabled && A.ctx && A.ctx.state === 'running') A.ctx.suspend().catch(() => {});
        }, 260);
      }
    },

    isEnabled() {
      return A.enabled;
    },

    /** 供自动验收读取的音频状态（不产生声音） */
    debugState() {
      return {
        ctx: Boolean(A.ctx),
        state: A.ctx ? A.ctx.state : 'none',
        enabled: A.enabled,
        unlocked: A.unlocked || desktopAudio(),
        scheduler: Boolean(A.timer),
        ambient: Boolean(A.ambientGain),
      };
    },

    /** 交互音效 */
    sfx(name) {
      if (!A.enabled || !A.ctx || A.ctx.state !== 'running') {
        if (A.enabled && A.ctx && A.ctx.state === 'suspended' && (A.unlocked || desktopAudio())) {
          A.ctx.resume().catch(() => {});
        }
        return;
      }
      switch (name) {
        case 'click':
          tone({ freq: 640, endFreq: 500, type: 'triangle', dur: 0.06, vol: 0.05 });
          break;
        case 'open':
          tone({ freq: 420, endFreq: 760, type: 'sine', dur: 0.12, vol: 0.055 });
          tone({ freq: 630, endFreq: 980, type: 'sine', dur: 0.14, vol: 0.035, when: 0.05 });
          break;
        case 'close':
          tone({ freq: 620, endFreq: 380, type: 'sine', dur: 0.1, vol: 0.045 });
          break;
        case 'feed':
          tone({ freq: 330, endFreq: 170, type: 'sine', dur: 0.09, vol: 0.075 });
          noise({ dur: 0.07, vol: 0.028, type: 'bandpass', freq: 1400, endFreq: 600, q: 1.2 });
          break;
        case 'eat':
          tone({ freq: 480, endFreq: 760, type: 'sine', dur: 0.07, vol: 0.07 });
          tone({ freq: 760, endFreq: 920, type: 'sine', dur: 0.06, vol: 0.045, when: 0.06 });
          break;
        case 'pet':
          tone({ freq: 540, endFreq: 860, type: 'triangle', dur: 0.12, vol: 0.06 });
          tone({ freq: 860, endFreq: 1080, type: 'sine', dur: 0.16, vol: 0.045, when: 0.09 });
          break;
        case 'puff':
          noise({ dur: 0.14, vol: 0.085, type: 'bandpass', freq: 500, endFreq: 1500, q: 0.9 });
          tone({ freq: 210, endFreq: 380, type: 'sine', dur: 0.12, vol: 0.06 });
          break;
        case 'coin':
          mallet(83, 0, 0.085, 0.35, null);
          mallet(88, 0.065, 0.08, 0.5, null);
          tone({ freq: mtof(100), type: 'sine', dur: 0.3, vol: 0.022, when: 0.07 });
          break;
        case 'buy':
          mallet(72, 0, 0.085, 0.4, null);
          mallet(76, 0.08, 0.085, 0.4, null);
          mallet(79, 0.16, 0.09, 0.45, null);
          mallet(84, 0.24, 0.1, 0.7, null);
          noise({ dur: 0.3, vol: 0.035, type: 'highpass', freq: 3200, when: 0.24, attack: 0.02 });
          break;
        case 'levelup':
          [72, 76, 79, 83, 88].forEach((m, i) => mallet(m, i * 0.075, 0.08, 0.5, null));
          noise({ dur: 0.35, vol: 0.03, type: 'highpass', freq: 4000, when: 0.2, attack: 0.04 });
          break;
        case 'turtle':
          tone({ freq: 190, endFreq: 240, type: 'triangle', dur: 0.22, vol: 0.075 });
          tone({ freq: 240, endFreq: 180, type: 'sine', dur: 0.28, vol: 0.055, when: 0.16 });
          break;
        case 'deny':
          tone({ freq: 190, endFreq: 160, type: 'square', dur: 0.1, vol: 0.028 });
          tone({ freq: 160, endFreq: 130, type: 'square', dur: 0.12, vol: 0.028, when: 0.1 });
          break;
        case 'bubble':
          bubbleSfx(0, 0.04, (Math.random() - 0.5) * 0.5);
          break;
        case 'dead':
          // 小鱼饿死：两声下沉的闷音
          tone({ freq: 310, endFreq: 185, type: 'triangle', dur: 0.3, vol: 0.07 });
          tone({ freq: 225, endFreq: 110, type: 'sine', dur: 0.46, vol: 0.055, when: 0.2 });
          noise({ dur: 0.16, vol: 0.022, type: 'lowpass', freq: 520, endFreq: 240, when: 0.05 });
          break;
        case 'scoop':
          // 捞走死鱼：短促的出水声 + 轻响
          noise({ dur: 0.16, vol: 0.05, type: 'bandpass', freq: 850, endFreq: 1750, q: 1.0 });
          tone({ freq: 620, endFreq: 920, type: 'sine', dur: 0.12, vol: 0.042, when: 0.05 });
          break;
        case 'breed':
          // 配对繁殖：轻快上行的三连铃音
          mallet(76, 0, 0.08, 0.42, null);
          mallet(81, 0.08, 0.08, 0.42, null);
          mallet(88, 0.16, 0.1, 0.5, null);
          break;
        case 'hunt':
          // 掠食者锁定猎物：低沉的短促警戒音
          tone({ freq: 180, endFreq: 120, type: 'triangle', dur: 0.16, vol: 0.045 });
          noise({ dur: 0.14, vol: 0.032, type: 'bandpass', freq: 320, endFreq: 170, q: 1.1 });
          break;
        case 'chomp':
          // 一口吞掉：闷响 + 低频咀嚼
          tone({ freq: 150, endFreq: 68, type: 'square', dur: 0.1, vol: 0.03 });
          noise({ dur: 0.15, vol: 0.055, type: 'lowpass', freq: 900, endFreq: 220 });
          tone({ freq: 92, endFreq: 54, type: 'sine', dur: 0.22, vol: 0.065, when: 0.04 });
          break;
        case 'sell':
          // 出售入账：金币两连音 + 一点清亮尾音
          mallet(86, 0, 0.07, 0.45, null);
          mallet(93, 0.07, 0.09, 0.5, null);
          tone({ freq: 1320, endFreq: 1760, type: 'sine', dur: 0.12, vol: 0.03, when: 0.05 });
          break;
        case 'legend':
          // 传说美人鱼诞生：华彩上行琶音 + 闪亮高音
          [72, 76, 79, 84, 88, 91, 96].forEach((m, i) => mallet(m, i * 0.07, 0.1, 0.55, null));
          tone({ freq: 1568, endFreq: 2349, type: 'sine', dur: 0.5, vol: 0.05, when: 0.42 });
          noise({ dur: 0.5, vol: 0.035, type: 'highpass', freq: 5000, when: 0.35, attack: 0.05 });
          break;
        default:
          break;
      }
    },
  };

  window.AQAudio = AQAudio;
})();
