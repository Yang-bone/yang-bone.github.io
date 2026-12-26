/* vampire_ball.js — 吸血球
 * 特性：造成伤害的 20% 转化为「血能」，血能满 100 时自动释放一次 5 倍汲取。
 * 技能「汲取」：对本赛道血量最低的砖块直接抽取其 8% 当前血量。 */
(function () {
  PluginManager.registerBall({
    id: 'vampire_ball',
    name: '吸血球',
    color: '#b5476b',
    desc: '伤害积攒血能，满100自动释放5倍汲取',
    skillName: '汲取',
    skillInterval: 6,

    onCreate(ball) {
      ball.data.energy = 0;
    },

    onHitBrick(ball, brick, world, dmg) {
      ball.data.energy += dmg * 0.2;
      if (ball.data.energy >= 100) {
        ball.data.energy -= 100;
        world.damageBrick(brick, dmg * 5, ball, true);
        world.popText(brick.x + brick.w / 2, brick.y, '汲取爆发', '#ff8fb0');
        world.fx.push({ type: 'frost', x: brick.x + brick.w / 2, y: brick.y + brick.h / 2, life: 0.4, r: 46, color: '#ff8fb0' });
      }
    },

    onSkill(ball, world) {
      const cands = world.bricks.filter((b) => b.active && b.track === ball.track);
      if (!cands.length) return;
      cands.sort((a, b) => a.hp - b.hp);
      const t = cands[0];
      const drain = Math.max(t.hp * 0.08, ball.dmg);
      world.damageBrick(t, drain, ball, true);
      ball.data.energy += drain * 0.3;
      world.popText(t.x + t.w / 2, t.y, '-' + world.fmt(drain), '#ff8fb0');
    },

    onDrawBadge(ball, world, ctx) {
      const w = 34;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(ball.x - w / 2, ball.y - ball.r - 16, w, 4);
      ctx.fillStyle = '#ff8fb0';
      ctx.fillRect(ball.x - w / 2, ball.y - ball.r - 16, (w * Math.min(ball.data.energy, 100)) / 100, 4);
    },
  });
})();
