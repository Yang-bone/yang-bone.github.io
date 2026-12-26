/* sticky_ball.js — 黏黏球
 * 特性：命中砖块后短暂黏附 0.18 秒并持续腐蚀掉血（每秒 60% 基础伤害）。
 * 技能「黏合」：下一次命中额外造成 3 倍伤害。 */
(function () {
  PluginManager.registerBall({
    id: 'sticky_ball',
    name: '黏黏球',
    color: '#8bd450',
    desc: '命中黏附并持续腐蚀，技能蓄3倍重击',
    skillName: '黏合',
    skillInterval: 7,

    onCreate(ball) {
      ball.data.stick = 0;
      ball.data.charge = 0;
      ball.data.corrode = 0;
    },

    onHitBrick(ball, brick, world, dmg) {
      ball.data.stick = 0.18;
      ball.data.corrodeBrick = brick;
      ball.vx *= 0.25;
      ball.vy *= 0.25;
      if (ball.data.charge > 0) {
        ball.data.charge = 0;
        world.popText(brick.x + brick.w / 2, brick.y, '黏合重击', '#b6f07a');
      }
    },

    onUpdate(ball, world, dt) {
      if (ball.data.stick > 0) {
        ball.data.stick -= dt;
        const b = ball.data.corrodeBrick;
        if (b && b.active) {
          world.damageBrick(b, ball.dmg * 0.6 * dt * ball.mult, ball, false);
        }
      }
    },

    damageScale(ball, brick, world, dmg) {
      if (ball.data.charge > 0) return 3;
      return 1;
    },

    onSkill(ball, world) {
      ball.data.charge = 1;
      world.popText(ball.x, ball.y - 24, '黏合就绪', '#b6f07a');
    },
  });
})();
