/* physics.js — 物理内核（积分、碰撞、反弹）
 * 依赖：BHM.U */
(function () {
  const U = window.BHM.U;

  const P = {};

  /* 单步积分：重力 + 阻尼 + 位移。
   * speedScale 视为「该球的时间流速」：>1 时重力与位移同步放大，
   * 这样火箭球推进、幽灵球窃取增益在有重力模式下也真实生效。 */
  P.integrate = function (o, dt, world) {
    const cfg = world.cfg;
    const ts = U.clamp(o.speedScale || 1, 0.2, 4);
    const d = dt * ts;
    o.vy += cfg.gravity * d;
    if (cfg.damping !== 1) {
      const k = Math.pow(cfg.damping, d * 60);
      o.vx *= k;
      o.vy *= k;
    }
    /* 恒速模式（重力为 0）时把速度拉回目标速率，避免碰撞后能量衰减 */
    if (cfg.gravity === 0 && o.targetSpeed) {
      const sp = Math.hypot(o.vx, o.vy) || 0.0001;
      const want = o.targetSpeed * ts;
      const k = U.lerp(1, want / sp, Math.min(1, d * 8));
      o.vx *= k;
      o.vy *= k;
    }
    o.x += o.vx * d;
    o.y += o.vy * d;
    return Math.hypot(o.vx, o.vy) * d;
  };

  /* 圆形 vs 轴对齐矩形 */
  P.circleRect = U.circleRect;

  /* 依据法线做镜面反弹 */
  P.reflect = function (o, nx, ny, elasticity) {
    const dot = o.vx * nx + o.vy * ny;
    if (dot < 0) {
      o.vx -= (1 + elasticity) * dot * nx;
      o.vy -= (1 + elasticity) * dot * ny;
    }
  };

  /* 两圆碰撞（球 vs 球）：等质量弹性碰撞，可配置质量 */
  P.circleCircle = function (a, b, elasticity) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const min = a.r + b.r;
    if (dist === 0 || dist >= min) return null;
    const nx = dx / dist, ny = dy / dist;
    const overlap = min - dist;
    const ma = a.mass || 1, mb = b.mass || 1;
    const total = ma + mb;
    a.x -= nx * overlap * (mb / total);
    a.y -= ny * overlap * (mb / total);
    b.x += nx * overlap * (ma / total);
    b.y += ny * overlap * (ma / total);
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn > 0) return { nx, ny, impulse: 0 };
    const j = (-(1 + elasticity) * vn) / (1 / ma + 1 / mb);
    a.vx -= (j * nx) / ma;
    a.vy -= (j * ny) / ma;
    b.vx += (j * nx) / mb;
    b.vy += (j * ny) / mb;
    return { nx, ny, impulse: Math.abs(j) };
  };

  /* 把速度方向做小幅抖动，防止球陷入完全水平/垂直的死循环 */
  P.jitter = function (o, amount) {
    const sp = Math.hypot(o.vx, o.vy) || 1;
    let ang = Math.atan2(o.vy, o.vx);
    ang += (Math.random() * 2 - 1) * amount;
    o.vx = Math.cos(ang) * sp;
    o.vy = Math.sin(ang) * sp;
  };

  /* 保证球不会过于水平（会卡在同层来回弹），最小竖直分量比例 */
  P.ensureVertical = function (o, minRatio) {
    const sp = Math.hypot(o.vx, o.vy) || 1;
    if (Math.abs(o.vy) / sp < minRatio) {
      const sign = o.vy >= 0 ? 1 : -1;
      const ratio = Math.max(Math.abs(o.vy) / sp, 0.02);
      const k = minRatio / ratio;
      o.vy = sp * sign * minRatio;
      o.vx = Math.sign(o.vx || 1) * Math.sqrt(Math.max(1 - k * k * ratio * ratio, 0.2)) * sp;
      P.jitter(o, 0.05);
    }
  };

  window.BHM.Physics = P;
})();
