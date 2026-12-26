/* ice_ball.js — 冰冰冰（玩家投稿球）
 * 素材：贴图 assets/冰冰冰.png，音效 assets/冰冰冰.mp3（每播放一次自动升调）。
 * 特性：不叠层。每次命中对砖块造成其「最大生命值 5%」的伤害。
 * 每冰三次（碰砖三次）播放一次冰冰冰音效，发声后随机触发一档：
 *   30% 冻结敌方小球 5 秒
 *   30% 冻结敌方所有砖块 5 秒（锁血：期间敌方小球伤害一律无效）
 *   30% 冻结屏幕一次，并对本方所有砖块造成 50% 最大生命值伤害
 *   10% 连播 10 次冰冰音效，每次升调并召唤一块从天而降的冰（对砖块 500 伤害）
 */
(function () {
  const PNG = 'assets/冰冰冰.png';
  const MP3 = 'assets/冰冰冰.mp3';
  const FREEZE = 5;

  function sfx(path, rate) {
    const S = window.BHM && window.BHM.Sound;
    if (S && S.playAsset) S.playAsset(path, rate, 0.7);
  }

  PluginManager.registerBall({
    id: 'ice_ball',
    name: '冰冰冰',
    color: '#bfefff',
    image: PNG,
    desc: '每次命中掉 5% 最大生命；每冰三次发声并随机冻结小球/砖块/屏幕，10% 触发十连冰雨',
    skillName: '被动·三连冰',
    skillInterval: 0,

    onCreate(ball) {
      ball.data.taps = 0;
      ball.data.pitch = 1;
    },

    /* 恒定为「该砖最大生命的 5%」：用 damageScale 精确改写本次伤害 */
    damageScale(ball, brick, world, dmg) {
      const want = brick.maxHp * 0.05;
      return dmg > 0 ? Math.max(want / dmg, 0.0001) : want;
    },

    onSkill() {},

    onHitBrick(ball, brick, world, dmg) {
      world.fx.push({ type: 'frost', x: brick.x + brick.w / 2, y: brick.y + brick.h / 2, life: 0.4, r: Math.max(brick.w, brick.h) * 0.6, color: '#bfefff' });
      ball.data.taps++;
      if (ball.data.taps < 3) return;
      ball.data.taps = 0;
      /* 发声（本次音调，连播时会逐次升高） */
      ball.data.pitch = 1;
      sfx(MP3, 1);
      world.popText(ball.x, ball.y - ball.r - 14, '冰冰冰！', '#9fe8ff');
      const roll = world.rng();
      if (roll < 0.3) freezeFoeBalls(ball, world);
      else if (roll < 0.6) freezeFoeBricks(ball, world);
      else if (roll < 0.9) freezeScreen(ball, world);
      else iceRain(ball, world);
    },

    onDrawBadge(ball, world, ctx) {
      const left = 3 - (ball.data.taps || 0);
      if (left < 3) {
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#9fe8ff';
        ctx.fillText('再冰 ' + left + ' 次', ball.x, ball.y - ball.r - 20);
      }
    },
  });

  /* 30%：冻结敌方小球 5 秒。
     组队模式：敌队 = 队伍号不同的球；自由竞速 / 同轨混战：除自己外全是敌人 */
  function freezeFoeBalls(ball, world) {
    let n = 0;
    for (const b of world.balls) {
      if (!b.active || b.isShard || b === ball) continue;
      if (world.teamMode && b.team === ball.team) continue;
      b.frozen = FREEZE;
      n++;
    }
    world.popText(ball.x, ball.y - 40, n ? '冻结 ' + n + ' 个敌球' : '场上无敌球', '#9fe8ff');
  }

  /* 30%：冻结敌方所有砖块 5 秒（锁血，敌方小球这段时间打不动） */
  function freezeFoeBricks(ball, world) {
    let n = 0;
    for (const b of world.bricks) {
      if (!b.active || b.track === ball.track) continue;
      b.frozen = FREEZE;
      n++;
    }
    world.popText(ball.x, ball.y - 40, n ? '敌墙锁血 ' + FREEZE + ' 秒' : '无敌方砖块', '#9fe8ff');
  }

  /* 30%：冻结屏幕一次，本方所有砖块吃 50% 最大生命值伤害 */
  function freezeScreen(ball, world) {
    world.frostWorld = Math.max(world.frostWorld || 0, 2.2);
    let n = 0;
    for (const b of world.bricks) {
      if (!b.active || b.track !== ball.track) continue;
      b.frozen = 0; /* 自己冻的自己砸得开 */
      world.damageBrick(b, b.maxHp * 0.5, ball, true, false);
      n++;
    }
    world.shake(12, 0.4);
    world.popText(world.width / 2, world.fieldTop - 30, '屏幕冻结 · 本方 ' + n + ' 层受 50% 冰爆', '#bfefff');
  }

  /* 10%：连播 10 次冰冰音效，每次升调并召唤一块天降冰（500 伤害） */
  function iceRain(ball, world) {
    world.popText(ball.x, ball.y - 44, '十连冰雨！', '#ffffff');
    for (let k = 0; k < 10; k++) {
      world.after(k * 0.32, function () {
        const rate = 1 + k * 0.12; /* 每播一次升调 */
        sfx(MP3, rate);
        const c = world.cfg;
        const laneL = world.laneX(ball.track);
        const x = laneL + world.rng() * c.trackW;
        world.spawnSkull(x, ball.track, 500);
      });
    }
  }
})();
