/* split_ball.js — 分裂球
 * 特性：命中砖块有 12% 概率掉落一枚「碎片」（寿命 6 秒的子球，伤害 40%）。
 * 技能「裂变」：立即分裂出 2 枚碎片。全场碎片上限 6 个。 */
(function () {
  PluginManager.registerBall({
    id: 'split_ball',
    name: '分裂球',
    color: '#5ec8ff',
    desc: '命中概率产出碎片，技能立即裂变2枚',
    skillName: '裂变',
    skillInterval: 6,

    onHitBrick(ball, brick, world, dmg) {
      if (Math.random() < 0.12) world.spawnShard(ball);
    },

    onSkill(ball, world) {
      world.spawnShard(ball);
      world.spawnShard(ball);
      world.popText(ball.x, ball.y - 26, '裂变！', '#8fdcff');
    },
  });
})();
