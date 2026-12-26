/* sound.js — 音效（WebAudio 合成 + assets/ 素材文件播放）
 * 合成音负责撞击等高频短音；assets/ 里的 mp3/wav 由 playAsset 播放，
 * 素材缺失或浏览器不允许时静默降级为合成音，不报错、不卡流程。 */
(function () {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const S = {
    ctx: null,
    enabled: false,
    master: 0.18,
    last: {},
    /* 素材缓存：path -> HTMLAudioElement（已加载或加载失败） */
    assets: {},
    bgm: null,
    bgmPath: '',

    init() {
      if (this.ctx) return true;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
        return true;
      } catch (e) {
        return false;
      }
    },

    setEnabled(on) {
      this.enabled = !!on;
      if (on) this.init();
    },

    /* 简单限流，避免同帧大量重复音 */
    throttle(key, ms) {
      const t = performance.now();
      if (this.last[key] && t - this.last[key] < ms) return false;
      this.last[key] = t;
      return true;
    },

    tone(freq, dur, type, vol, slideTo) {
      if (!this.enabled || !this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime((vol == null ? 0.5 : vol) * this.master, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    },

    hit() {
      if (!this.throttle('hit', 26)) return;
      this.tone(220 + Math.random() * 90, 0.05, 'square', 0.16);
    },
    brick() {
      if (!this.throttle('brick', 20)) return;
      this.tone(140 + Math.random() * 60, 0.09, 'sawtooth', 0.2, 70);
    },
    skill() {
      if (!this.throttle('skill', 60)) return;
      this.tone(520, 0.14, 'triangle', 0.22, 880);
    },
    boom() {
      if (!this.throttle('boom', 60)) return;
      this.tone(90, 0.28, 'sawtooth', 0.3, 40);
    },
    item() {
      if (!this.throttle('item', 60)) return;
      this.tone(760, 0.1, 'sine', 0.2, 1180);
    },
    tick() {
      this.tone(660, 0.08, 'sine', 0.25);
    },
    go() {
      this.tone(880, 0.24, 'triangle', 0.3, 1320);
    },
    win() {
      if (!this.enabled || !this.ctx) return;
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.3), i * 130));
    },

    /* 播放 assets/ 里的素材音频（mp3/wav）：支持同时叠放与变调。
       素材加载失败时静默降级（不抛错、不卡流程）。rate 用于「每播放一次升调」。 */
    playAsset(path, rate, vol) {
      if (!this.enabled || !path) return;
      try {
        const a = new Audio(path);
        a.preload = 'auto';
        if (rate && rate !== 1 && 'playbackRate' in a) a.playbackRate = clamp(rate, 0.25, 4);
        a.volume = clamp((vol == null ? 0.6 : vol) * 2.2, 0, 1);
        const p = a.play();
        if (p && p.catch) p.catch(() => { /* 未授权/文件缺失：忽略 */ });
      } catch (e) { /* 忽略 */ }
    },

    /* 背景音乐：循环播放 assets/ 里的一首曲子。重复调用同一路径不会重启。 */
    playBgm(path, vol) {
      if (!path) return;
      if (this.bgm && this.bgmPath === path && !this.bgm.paused) return;
      this.stopBgm();
      this.bgmPath = path;
      try {
        const a = new Audio(path);
        a.loop = true;
        a.volume = clamp((vol == null ? 0.28 : vol) * 2.2, 0, 1);
        a._vol = a.volume;
        if (!this.enabled) a.volume = 0;
        this.bgm = a;
        const p = a.play();
        if (p && p.catch) p.catch(() => { /* 忽略 */ });
      } catch (e) { this.bgm = null; }
    },
    stopBgm() {
      if (this.bgm) {
        try { this.bgm.pause(); } catch (e) { /* 忽略 */ }
        this.bgm = null;
      }
      this.bgmPath = '';
    },
    setBgmAudible(on) {
      if (!this.bgm) return;
      this.bgm.volume = on ? (this.bgm._vol == null ? 0.6 : this.bgm._vol) : 0;
    },
  };

  window.BHM = window.BHM || {};
  window.BHM.Sound = S;
})();
