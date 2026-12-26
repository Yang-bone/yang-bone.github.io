/* frost_ball.js — 冰霜球
 * 特性：命中砖块使其「脆弱」，脆弱砖块多受 40% 伤害，持续 4 秒。
 * 技能「寒霜脉冲」：每 6 秒冻结周围砖块并施加脆弱。 */
(function () {
  PluginManager.registerBall({
    id: 'frost_ball',
    name: '冰霜球',
    color: '#7fd8f7',
    desc: '命中使砖块脆弱，多受40%伤害',
    skillName: '寒霜脉冲',
    skillInterval: 6,

    onCreate(ball) {
      ball.data.pulse = 0;
    },

    damageScale(ball, brick, world, dmg) {
      /* brick.brittle 由引擎 updateBricks 逐帧衰减，渲染器据此画青色描边 */
      if (brick.brittle > 0) return 1.4;
      return 1;
    },

    onHitBrick(ball, brick, world, dmg) {
      brick.brittle = 4;
      world.fx.push({ type: 'frost', x: brick.x + brick.w / 2, y: brick.y + brick.h / 2, life: 0.45, r: Math.max(brick.w, brick.h) });
    },

    onUpdate(ball, world, dt) {},

    onSkill(ball, world) {
      /* 冻结本层与相邻层的砖块 */
      let n = 0;
      for (const b of world.bricks) {
        if (!b.active || b.track !== ball.track) continue;
        if (Math.abs(b.y - ball.y) < b.h * 3) {
          b.brittle = 5;
          n++;
        }
      }
      world.popText(ball.x, ball.y - 26, '寒霜 x' + n, '#9fe8ff');
    },
  });
})();
