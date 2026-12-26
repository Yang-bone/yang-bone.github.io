/* power_factorial_ball.js — n^(n×n!)（玩家投稿球）
 * 伤害公式（球名即公式）：伤害 = n^(n × n!)，n = 本球累计击碎的砖块数。
 * 三个投稿球里最极端的一档：阶乘进入指数，破 5 块就已起飞，破 10 块直接顶到封顶。
 * 封顶 1e18，避免数值溢出成 Infinity。 */
(function () {
  const CAP = 1e18;

  function fact(n) {
    let v = 1;
    for (let i = 2; i <= n; i++) {
      v *= i;
      if (v > 1e6) return v; /* 指数已远超需要，提前收手 */
    }
    return v;
  }

  function formula(n) {
    if (n <= 0) return 1; /* 0 记作 1 */
    const e = n * fact(n);
    if (e > 60) return CAP; /* 预判溢出，直接封顶 */
    const v = Math.pow(n, e);
    return isFinite(v) ? Math.min(v, CAP) : CAP;
  }

  PluginManager.registerBall({
    id: 'power_factorial_ball',
    name: 'n^(n×n!)',
    color: '#ff5d8f',
    desc: '伤害 = n^(n×n!)（n=累计击碎砖块数），阶乘进指数，最陡的成长曲线',
    skillName: '被动·阶乘暴走',
    skillInterval: 0,

    onCreate(ball) {
      ball.breaks = 0;
    },

    damageScale(ball, brick, world, dmg) {
      /* 公式低于基础伤害时取基础伤害，否则开局打不碎砖、n 永远不涨 */
      const want = Math.max(formula(ball.breaks || 0), ball.dmg || 0);
      return dmg > 0 ? Math.max(want / dmg, 0.0001) : want;
    },

    onSkill() {},

    onDrawBadge(ball, world, ctx) {
      const n = ball.breaks || 0;
      if (n > 0) {
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff5d8f';
        ctx.fillText('n=' + n, ball.x, ball.y - ball.r - 20);
      }
    },
  });
})();
