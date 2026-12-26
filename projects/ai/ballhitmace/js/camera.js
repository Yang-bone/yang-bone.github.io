/* camera.js — 视角系统
 * 四种模式：
 *   fixed  固定视角（锁定场地中央，不缩放）
 *   best   最好视角（按场上所有球之间的最佳距离取景：中心取球群中点，
 *          缩放到刚好把球群全部框住。此前跟随「进度最快的球」，两球领先权
 *          来回交替 + 球自身弹跳会让镜头持续抖动，故改为框住球群并加死区）
 *   all    全部视角（缩放到能看见所有赛道）
 *   drag   自由视角（鼠标拖动 + 滚轮缩放，缩放带光标锚点平滑过渡）
 * 空格键 / 工具栏按钮可随时切换，drag 模式下用户操作不会被自动跟随覆盖。 */
(function () {
  const U = window.BHM.U;

  class Camera {
    constructor() {
      this.mode = 'best';
      this.x = 0;
      this.y = 0;
      this.zoom = 1;
      this.tx = 0;
      this.ty = 0;
      this.tz = 1;
      this.userMoved = false;
      this.shakeMag = 0;
      this.shakeTime = 0;
      this.followTarget = null;
      /* 平滑参数（指数平滑，帧率无关） */
      this.followRate = 4.5; /* best 模式球群取景的跟随速度（慢一点更稳） */
      this.zoomRate = 7; /* 缩放过渡速度 */
      this.anchor = null; /* 滚轮缩放锚点：{sx,sy,wx,wy} */
    }

    /* world: 模拟世界；view: {w,h} 画布尺寸 */
    bind(world, view) {
      this.world = world;
      this.view = view;
      this.anchor = null;
      this.fitAll(true);
    }

    setMode(mode) {
      this.mode = mode;
      this.userMoved = false;
      this.anchor = null;
      if (mode === 'all') this.fitAll(false);
      if (mode === 'fixed') this.fixCenter(false);
    }

    /* 全部视角：把整个场地装进画面 */
    fitAll(instant) {
      const w = this.world, v = this.view;
      const zx = (v.w * 0.94) / w.width;
      const zy = (v.h * 0.94) / w.height;
      this.tz = U.clamp(Math.min(zx, zy), 0.12, 3);
      this.tx = w.width / 2;
      this.ty = w.height / 2;
      if (instant) {
        this.zoom = this.tz;
        this.x = this.tx;
        this.y = this.ty;
      }
    }

    /* 固定视角：场地中心 */
    fixCenter(instant) {
      const w = this.world, v = this.view;
      this.tx = w.width / 2;
      this.ty = w.height / 2;
      this.tz = U.clamp(Math.min(zx0(v, w), 1.4), 0.15, 3);
      function zx0(v, w) {
        return Math.min((v.w * 0.9) / w.width, (v.h * 0.9) / w.height);
      }
      if (instant) {
        this.zoom = this.tz;
        this.x = this.tx;
        this.y = this.ty;
      }
    }

    /* 兼容旧接口：聚焦单个球 */
    focus(ball, zoom) {
      if (!ball) return;
      this.tx = ball.x;
      this.ty = ball.y - 40;
      this.tz = U.clamp(zoom || 1.25, 0.15, 4);
    }

    /* 场上存活球（不含碎片）的包围盒 */
    ballsBox() {
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity, n = 0;
      for (const b of this.world.balls) {
        if (!b.active || b.isShard) continue;
        if (!isFinite(b.x) || !isFinite(b.y)) continue;
        n++;
        if (b.x - b.r < x1) x1 = b.x - b.r;
        if (b.y - b.r < y1) y1 = b.y - b.r;
        if (b.x + b.r > x2) x2 = b.x + b.r;
        if (b.y + b.r > y2) y2 = b.y + b.r;
      }
      return n ? { x1: x1, y1: y1, x2: x2, y2: y2, w: x2 - x1, h: y2 - y1, n: n } : null;
    }

    shake(mag, dur) {
      this.shakeMag = Math.max(this.shakeMag, mag);
      this.shakeTime = Math.max(this.shakeTime, dur);
    }

    update(dt) {
      const w = this.world, v = this.view;

      if (this.mode === 'best') {
        const box = this.ballsBox();
        if (box) {
          const cfg = w.cfg || {};
          const trackW = cfg.trackW || w.width || 300;
          const layerH = (cfg.brickH || 26) + (cfg.brickGap || 8);
          /* 横向留出约 1.2 个赛道宽，纵向至少看到 8 层砖，避免贴脸 */
          const needW = Math.max(trackW * 1.2, box.w + trackW * 0.9);
          const needH = Math.max(layerH * 8, box.h + layerH * 3.2);
          let z = Math.min(v.w / needW, v.h / needH);
          z = U.clamp(isFinite(z) && z > 0 ? z : 1, 0.3, 2.2);
          /* 死区：缩放相对变化不足 10% 时保持原值。
             球在砖块间上下弹跳会让包围盒小幅波动，没有死区就会持续「呼吸」抖动。 */
          if (Math.abs(z - this.tz) / Math.max(0.0001, this.tz) < 0.1) z = this.tz;
          this.tz = z;
          this.tx = (box.x1 + box.x2) / 2;
          this.ty = (box.y1 + box.y2) / 2;
        }
      } else if (this.mode === 'all') {
        const zx = (v.w * 0.94) / w.width;
        const zy = (v.h * 0.94) / w.height;
        this.tz = U.clamp(Math.min(zx, zy), 0.12, 3);
        this.tx = w.width / 2;
        this.ty = w.height / 2;
      }
      /* fixed：保持设定不动；drag：由用户输入决定（下面处理锚点） */

      if (this.mode === 'drag' && this.anchor) {
        /* 缩放过渡期间把锚点世界坐标始终钉在光标下，观感才不漂 */
        const a = this.anchor;
        this.tx = a.wx - (a.sx - v.w / 2) / this.zoom;
        this.ty = a.wy - (a.sy - v.h / 2) / this.zoom;
        this.x = this.tx;
        this.y = this.ty;
        if (Math.abs(this.zoom - this.tz) < Math.max(0.0015, this.tz * 0.004)) this.anchor = null;
      }

      /* 指数平滑：与帧率无关，避免不同刷新率下手感不一致 */
      const kPos = this.mode === 'best' ? 1 - Math.exp(-this.followRate * dt) : 1 - Math.exp(-12 * dt);
      const kZoom = 1 - Math.exp(-this.zoomRate * dt);
      this.x = U.lerp(this.x, this.tx, kPos);
      this.y = U.lerp(this.y, this.ty, kPos);
      this.zoom = U.lerp(this.zoom, this.tz, kZoom);

      if (this.shakeTime > 0) {
        this.shakeTime -= dt;
        if (this.shakeTime <= 0) this.shakeMag = 0;
      }
    }

    /* 用户拖动（屏幕像素增量）：1:1 跟手，不做延迟 */
    pan(dxPx, dyPx) {
      this.mode = 'drag';
      this.anchor = null;
      this.tx -= dxPx / this.zoom;
      this.ty -= dyPx / this.zoom;
      this.clampTo();
      this.x = this.tx;
      this.y = this.ty;
    }

    /* 以屏幕某点为中心缩放：只推进目标缩放，实际缩放由 update 平滑过渡，
       此前这里直接 this.zoom = this.tz，滚轮一格一跳，观感生硬。 */
    zoomAt(factor, sxPx, syPx) {
      this.mode = 'drag';
      const before = this.screenToWorld(sxPx, syPx);
      this.tz = U.clamp(this.tz * factor, 0.1, 6);
      this.anchor = { sx: sxPx, sy: syPx, wx: before.x, wy: before.y };
    }

    clampTo() {
      const w = this.world, v = this.view;
      if (!isFinite(this.zoom) || this.zoom <= 0) this.zoom = this.tz = 1;
      const halfW = v.w / 2 / this.zoom;
      const halfH = v.h / 2 / this.zoom;
      const pad = 200;
      const keep = (val, min, max) => (isFinite(val) ? U.clamp(val, min, max) : (min + max) / 2);
      this.tx = keep(this.tx, -pad + Math.min(halfW, w.width / 2), w.width + pad - Math.min(halfW, w.width / 2));
      this.ty = keep(this.ty, -pad + Math.min(halfH, w.height / 2), w.height + pad - Math.min(halfH, w.height / 2));
      this.x = isFinite(this.x) ? this.x : this.tx;
      this.y = isFinite(this.y) ? this.y : this.ty;
    }

    screenToWorld(sx, sy) {
      const v = this.view;
      const z = isFinite(this.zoom) && this.zoom > 0 ? this.zoom : 1;
      return {
        x: (sx - v.w / 2) / z + this.x,
        y: (sy - v.h / 2) / z + this.y,
      };
    }

    applyTransform(ctx, dpr) {
      const v = this.view;
      /* 兜底：任一数值被插件算坏时退回 1:1，绝不让整块画面消失 */
      if (!isFinite(this.x) || !isFinite(this.y) || !isFinite(this.zoom) || this.zoom <= 0) {
        this.x = this.tx = this.world ? this.world.width / 2 : 0;
        this.y = this.ty = this.world ? this.world.height / 2 : 0;
        this.zoom = this.tz = 1;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(v.w / 2, v.h / 2);
      let ox = 0, oy = 0;
      if (this.shakeTime > 0) {
        ox = (Math.random() * 2 - 1) * this.shakeMag;
        oy = (Math.random() * 2 - 1) * this.shakeMag;
      }
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-this.x + ox / this.zoom, -this.y + oy / this.zoom);
    }

    get modeLabel() {
      return { fixed: '固定视角', best: '最好视角', all: '全部视角', drag: '自由视角' }[this.mode] || this.mode;
    }
  }

  window.BHM.Camera = Camera;
})();
