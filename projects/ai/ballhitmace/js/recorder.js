/* recorder.js — 比赛录制（Canvas 捕获导出视频）
 * 优先尝试 MP4（H.264），浏览器不支持时自动退回 WebM（VP9/VP8）。
 * 依赖：BHM.U */
(function () {
  const U = window.BHM.U;

  const CANDIDATES = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4;codecs=avc1.640028', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];

  class Recorder {
    constructor() {
      this.rec = null;
      this.chunks = [];
      this.mime = '';
      this.ext = 'webm';
      this.streaming = false;
      this.startedAt = 0;
      this.error = '';
    }

    static pickMime() {
      if (typeof MediaRecorder === 'undefined') return null;
      for (const c of CANDIDATES) {
        try {
          if (MediaRecorder.isTypeSupported(c.mime)) return c;
        } catch (e) {
          /* 某些浏览器对 isTypeSupported 抛错，跳过 */
        }
      }
      return { mime: '', ext: 'webm' };
    }

    static get supported() {
      return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' &&
        !!HTMLCanvasElement.prototype.captureStream;
    }

    /* fps: 录制帧率；bitrate: 码率 bps */
    start(canvas, fps, bitrate) {
      this.error = '';
      if (!Recorder.supported) {
        this.error = '当前浏览器不支持画布录制（MediaRecorder / captureStream）';
        return false;
      }
      const pick = Recorder.pickMime();
      if (!pick) {
        this.error = '没有可用的视频编码器';
        return false;
      }
      try {
        this.stream = canvas.captureStream(fps || 60);
        const opt = { videoBitsPerSecond: bitrate || 8000000 };
        if (pick.mime) opt.mimeType = pick.mime;
        this.rec = new MediaRecorder(this.stream, opt);
        this.mime = this.rec.mimeType || pick.mime;
        this.ext = (this.mime && this.mime.indexOf('mp4') >= 0) ? 'mp4' : pick.ext;
        this.chunks = [];
        this.rec.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) this.chunks.push(e.data);
        };
        this.rec.onerror = (e) => {
          this.error = '录制出错：' + (e && e.error ? e.error.name : '未知');
        };
        this.rec.start(250);
        this.streaming = true;
        this.startedAt = U.now();
        return true;
      } catch (err) {
        this.error = '启动录制失败：' + (err && err.message ? err.message : err);
        this.streaming = false;
        return false;
      }
    }

    get formatLabel() {
      if (!this.streaming) return this.error || '未录制';
      return this.ext.toUpperCase();
    }

    get duration() {
      return this.streaming ? (U.now() - this.startedAt) / 1000 : 0;
    }

    stop() {
      return new Promise((resolve) => {
        if (!this.rec || !this.streaming) {
          resolve(null);
          return;
        }
        this.rec.onstop = () => {
          this.streaming = false;
          try {
            this.stream && this.stream.getTracks().forEach((t) => t.stop());
          } catch (e) { /* 忽略 */ }
          const blob = new Blob(this.chunks, { type: this.mime || 'video/webm' });
          resolve({ blob: blob, ext: this.ext, size: blob.size, duration: this.duration });
        };
        try {
          this.rec.stop();
        } catch (e) {
          this.streaming = false;
          resolve(null);
        }
      });
    }

    async save(filename) {
      const res = await this.stop();
      if (!res || !res.blob || res.blob.size === 0) {
        return { ok: false, reason: '没有采集到任何视频数据（可能录制时间过短）' };
      }
      U.download(res.blob, (filename || 'match') + '.' + res.ext);
      return { ok: true, ext: res.ext, size: res.blob.size, duration: res.duration };
    }
  }

  window.BHM.Recorder = Recorder;
})();
