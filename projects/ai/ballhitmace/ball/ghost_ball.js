/* ghost_ball.js — 幽灵球
 * 特性：每 3 秒进入 1.2 秒「相位」，期间穿过砖块不反弹且不受其他球碰撞影响。
 * 技能「附身」：短暂窃取最近对手球的一项增益（速度倍率）。 */
(function () {
  PluginManager.registerBall({
    id: 'ghost_ball',
    name: '幽灵球',
    color: '#b8c0d8',
    desc: '周期性相位穿透，技能窃取对手速度增益',
    skillName: '附身',
    skillInterval: 7,

    onCreate(ball) {
      ball.data.phase = 0;
      ball.data.timer = 3;
    },

    onUpdate(ball, world, dt) {
      ball.data.timer -= dt;
      if (ball.data.timer <= 0) {
        ball.data.timer = 3;
        ball.data.phase = 1.2;
      }
      if (ball.data.phase > 0) ball.data.phase -= dt;
    },

    onPierce(ball, brick, world, dmg) {
      /* 相位期间完全穿透且不造成伤害衰减 */
      return ball.data.phase > 0;
    },

    damageScale(ball, brick, world, dmg) {
      return ball.data.phase > 0 ? 0.7 : 1;
    },

    onSkill(ball, world) {
      const foe = world.balls.find((b) => b !== ball && b.active && b.track !== ball.track);
      if (!foe) {
        world.popText(ball.x, ball.y - 26, '无目标', '#999');
        return;
      }
      const steal = Math.max(0, (foe.speedScale || 1) - 1);
      ball.speedScale = (ball.speedScale || 1) + steal;
      foe.speedScale = 1;
      world.popText(ball.x, ball.y - 26, steal > 0 ? '附身 +' + steal.toFixed(2) : '附身', '#dfe4f2');
    },

    onDrawBadge(ball, world, ctx) {
      if (ball.data.phase > 0) {
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#dfe4f2';
        ctx.fillText('相位', ball.x, ball.y - ball.r - 20);
      }
    },
  });
})();
