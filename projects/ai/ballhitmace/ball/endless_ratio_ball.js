/* endless_ratio_ball.js — 无尽比例（玩家投稿球）
 * 伤害公式（球名即公式）：伤害 = 1.618 × 1.618^n
 *   n = 本球累计击碎的砖块数。黄金比例连乘，越打越痛但曲线平滑。
 * 被动球，无主动技能。伤害封顶 1e18（防止数值爆成 Infinity）。 */
(function () {
  const PHI = 1.618;
  const CAP = 1e18;

  function formula(n) {
    const v = PHI * Math.pow(PHI, n);
    return isFinite(v) ? Math.min(v, CAP) : CAP;
  }

  PluginManager.registerBall({
    id: 'endless_ratio_ball',
    name: '无尽比例',
    color: '#e8b731',
    desc: '伤害 = 1.618×1.618^n（n=累计击碎砖块数），黄金比例无尽成长',
    skillName: '被动·黄金成长',
    skillInterval: 0,

    onCreate(ball) {
      ball.breaks = 0;
    },

    /* 用 damageScale 把本次伤害改写为公式值；公式低于球的基础伤害时取下限，
       否则 n 很小时只有 1.6 点伤害，球会卡死在第一层砖块上。 */
    damageScale(ball, brick, world, dmg) {
      const want = Math.max(formula(ball.breaks || 0), ball.dmg || 0);
      return dmg > 0 ? Math.max(want / dmg, 0.0001) : want;
    },

    onSkill() {},

    onDrawBadge(ball, world, ctx) {
      const n = ball.breaks || 0;
      if (n > 0) {
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e8b731';
        ctx.fillText('n=' + n, ball.x, ball.y - ball.r - 20);
      }
    },
  });
})();
