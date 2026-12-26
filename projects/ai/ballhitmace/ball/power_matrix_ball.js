/* power_matrix_ball.js — n^(n×n)（玩家投稿球）
 * 伤害公式（球名即公式）：伤害 = n^(n×n)，n = 本球累计击碎的砖块数。
 * 双重指数式爬坡：前几层很弱，破 8 块后瞬间起飞。封顶 1e18。 */
(function () {
  const CAP = 1e18;

  function formula(n) {
    if (n <= 0) return 1; /* 0^0 记作 1 */
    const e = n * n;
    if (e > 60) return CAP; /* 预判溢出，直接封顶 */
    const v = Math.pow(n, e);
    return isFinite(v) ? Math.min(v, CAP) : CAP;
  }

  PluginManager.registerBall({
    id: 'power_matrix_ball',
    name: 'n^(n×n)',
    color: '#c77dff',
    desc: '伤害 = n^(n×n)（n=累计击碎砖块数），破 8 块后毁天灭地',
    skillName: '被动·矩阵爆炸',
    skillInterval: 0,

    onCreate(ball) {
      ball.breaks = 0;
    },

    damageScale(ball, brick, world, dmg) {
      /* 公式低于基础伤害时取基础伤害，否则 n 小时打不碎任何砖、n 永远不涨 */
      const want = Math.max(formula(ball.breaks || 0), ball.dmg || 0);
      return dmg > 0 ? Math.max(want / dmg, 0.0001) : want;
    },

    onSkill() {},

    onDrawBadge(ball, world, ctx) {
      const n = ball.breaks || 0;
      if (n > 0) {
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#c77dff';
        ctx.fillText('n=' + n, ball.x, ball.y - ball.r - 20);
      }
    },
  });
})();
