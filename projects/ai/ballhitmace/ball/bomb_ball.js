/* bomb_ball.js — 炸弹球
 * 特性：每命中 8 次积满一颗炸弹；技能「爆破」引爆，对半径 130 内砖块造成范围伤害。
 * 炸弹数量显示在球头顶。 */
(function () {
  PluginManager.registerBall({
    id: 'bomb_ball',
    name: '炸弹球',
    color: '#ff8a3d',
    desc: '每8次命中积1颗炸弹，技能范围爆破',
    skillName: '爆破',
    skillInterval: 4,

    onCreate(ball) {
      ball.data.hits = 0;
      ball.data.bombs = 2;
    },

    onHitBrick(ball, brick, world, dmg) {
      ball.data.hits++;
      if (ball.data.hits >= 8) {
        ball.data.hits = 0;
        ball.data.bombs = Math.min(ball.data.bombs + 1, 12);
        world.popText(ball.x, ball.y - 26, '+1 炸弹', '#ffb072');
      }
    },

    onSkill(ball, world) {
      if (ball.data.bombs <= 0) {
        world.popText(ball.x, ball.y - 26, '无炸弹', '#888');
        return;
      }
      ball.data.bombs--;
      const R = 130;
      let hit = 0;
      for (const b of world.bricks) {
        if (!b.active || b.track !== ball.track) continue;
        const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        const d = Math.hypot(cx - ball.x, cy - ball.y);
        if (d <= R) {
          const falloff = 1 - (d / R) * 0.6;
          world.damageBrick(b, ball.dmg * 6 * ball.mult * falloff, ball, true);
          hit++;
        }
      }
      world.fx.push({ type: 'boom', x: ball.x, y: ball.y, life: 0.5, r: R });
      world.shake(10, 0.3);
      world.popText(ball.x, ball.y - 30, '爆破 x' + hit, '#ffb072');
    },

    onDrawBadge(ball, world, ctx) {
      if (ball.data.bombs > 0) {
        ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffb072';
        ctx.fillText('炸弹 x' + ball.data.bombs, ball.x, ball.y - ball.r - 22);
      }
    },
  });
})();
