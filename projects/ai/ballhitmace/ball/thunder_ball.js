/* thunder_ball.js — 雷暴球
 * 特性：命中有 25% 概率触发「连锁闪电」，向同赛道相邻砖块跳跃，每次衰减。
 * 技能「落雷」：每 5 秒随机劈击本赛道血量最高的砖块。 */
(function () {
  PluginManager.registerBall({
    id: 'thunder_ball',
    name: '雷暴球',
    color: '#f7d154',
    desc: '25%概率连锁闪电，技能随机落雷',
    skillName: '落雷',
    skillInterval: 5,

    onCreate(ball) {
      ball.data.chain = 0;
    },

    onHitBrick(ball, brick, world, dmg) {
      if (Math.random() > 0.25) return;
      /* 连锁：向同一层左右各跳一次 */
      let cur = brick, jumps = 2, power = dmg * 0.6;
      const bolt = [{ x: brick.x + brick.w / 2, y: brick.y }];
      while (jumps-- > 0 && power > 0) {
        const neigh = world.bricks.filter(
          (b) => b.active && b.track === ball.track && b.layer === cur.layer && b !== cur &&
                 Math.abs(b.x - cur.x) <= (b.w + cur.w) * 0.8
        );
        if (!neigh.length) break;
        cur = world.pick(neigh);
        world.damageBrick(cur, power, ball, false);
        bolt.push({ x: cur.x + cur.w / 2, y: cur.y });
        power *= 0.65;
      }
      world.fx.push({ type: 'bolt', pts: bolt, life: 0.3 });
      ball.data.chain++;
    },

    onSkill(ball, world) {
      const cands = world.bricks.filter((b) => b.active && b.track === ball.track);
      if (!cands.length) return;
      cands.sort((a, b) => b.hp - a.hp);
      const target = cands[0];
      world.damageBrick(target, ball.dmg * 4 * ball.mult, ball, true);
      world.fx.push({ type: 'bolt', pts: [{ x: target.x + target.w / 2, y: target.y - 220 }, { x: target.x + target.w / 2, y: target.y }], life: 0.35 });
      world.shake(6, 0.18);
    },
  });
})();
