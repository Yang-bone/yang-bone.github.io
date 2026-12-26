/* world.js — 比赛模拟世界
 * 玩法：球从赛道顶部出发，在重力（或恒速）下向下击穿砖块层，
 *       最先落到自己赛道最底部（终点线）的球获胜，对手被消灭。
 * 可选规则：砖块反伤（球有耐久）、球球碰撞、连击、暴击、道具、
 *           移动砖块、砖块再生、受击缩小、受击加速、瞄准辅助、时间上限。
 * 依赖：BHM.U, BHM.Physics, PluginManager */
(function () {
  const U = window.BHM.U;
  const P = window.BHM.Physics;

  const DEFAULT_CFG = {
    trackName: '默认赛道',
    layers: 10,
    /* 一层默认就是一整块砖：球必须把这一层的真实血量打到 0 才能穿过。
       设为 >1 才会把一层拆成多块（旧玩法，作为可选保留）。 */
    bricksPerLayer: 1,
    totalHp: 1600,
    hpGrowth: 1.12,
    brickH: 26,
    brickGap: 8,
    trackW: 300,
    laneGap: 70,
    topPad: 170,
    spawnGap: 60,
    finishPad: 90,
    gravity: 620,
    damping: 1,
    elasticity: 1,
    timeLimit: 180,
    simSpeed: 1,
    countdown: 3,
    /* 赛前阵容公示秒数（画面中央显示参赛队伍与球员，到时淡出）；0 = 关闭 */
    lineupTime: 2,
    /* 分出胜负后的等待秒数：期间销毁的队伍球消失、获胜球在画面中央弹跳，
       等待结束结果才逐渐显示；按 O 可跳过 */
    endWait: 3,
    seed: 0,
    /* 速度矢量长度比例：顶栏滑杆可实时调节（2 极短 ~ 30 极长） */
    vectorScale: 9,
    rules: {
      ballDamage: true,
      contactDmg: 2,
      ballCollision: true,
      combo: true,
      crit: true,
      powerups: true,
      movingBricks: false,
      respawn: false,
      shrinkOnHit: false,
      speedOnHit: false,
      aimAssist: false,
      showVectors: true,
      overtime: true,
    },
  };

  class World {
    constructor(cfg, entries) {
      this.cfg = deepMerge(DEFAULT_CFG, cfg || {});
      this.cfg.rules = deepMerge(DEFAULT_CFG.rules, (cfg && cfg.rules) || {});
      this.rng = mulberry32(this.cfg.seed || (Date.now() & 0xffff));
      this.fmt = U.fmt;
      this.pick = (arr) => arr[Math.floor(this.rng() * arr.length)];

      this.time = 0;
      /* intro：赛前开场阶段，由系统插件绘制/计时；长度 0 时首帧直接进入倒计时。
         阶段流转统一放在 step 里做：Game.run 是「先构造 World，后绑定 onEvent」，
         构造期 emit 会被丢掉（开场音、开始音失效）。
         完整阶段：lineup(阵容公示) → intro(插件开场) → countdown(倒计时) → running →
         ending(胜利展示：败方已销毁，胜者在画面中央弹跳 endWait 秒，O 可跳过) →
         finished(结果逐渐显示)。长度为 0 的阶段自动跳过。 */
      this.state = this.cfg.lineupTime > 0 ? 'lineup' : 'intro'; /* lineup|intro|countdown|running|ending|finished */
      this.lineupLeft = Math.max(0, this.cfg.lineupTime || 0);
      this.introLeft = 0;
      this.introT = 0;
      this.countdownLeft = Math.max(0, this.cfg.countdown);
      this.endingT = 0;
      this.endWaitLeft = Math.max(0, this.cfg.endWait || 0);
      this.finishT = 0;
      /* 全局冻结（冰冰冰球的屏幕冻结）：>0 时暂停一切推进 */
      this.frostWorld = 0;
      this.winner = null;
      this.loser = null;
      this.finishReason = '';
      this.balls = [];
      this.bricks = [];
      this.fx = [];
      this.texts = [];
      this.items = [];
      /* 克隆体（Scratch 语义）：球每走一段就「克隆」一个自身快照，
         克隆体只做淡出，不参与物理、不碰撞、不计分、不影响胜负 */
      this.ghosts = [];
      /* 天降冰晶（冰冰冰音效连击召唤）：只下落砸砖，不是球 */
      this.skulls = [];
      /* 延迟事件队列（插件用 world.after 注册） */
      this.timers = [];
      this.events = [];
      this.onEvent = null;

      this.assign(entries || []);
      this.buildTracks();
      this.spawnBalls(entries || []);
    }

    /* 参赛分配（team 优先于 track）：
       - entry 带 team：同队 = 同赛道合作，一条赛道一队；
         先抵达终点的队伍获胜（全队共同获胜，队内其余球不算被淘汰）；
       - 只带 track（无队伍）：旧「同赛道自由混战」，一轨多球互不结盟；
       - 都不带：一球一轨。
       赛道数上限 8（配合球数上限防卡死）。 */
    assign(entries) {
      const list = entries || [];
      this.trackOf = [];
      this.teamOf = [];
      this.teams = [];
      const hasTeam = list.some((e) => e && typeof e.team === 'number' && isFinite(e.team));
      this.teamMode = hasTeam;
      if (hasTeam) {
        const raw = list.map((e, i) =>
          e && typeof e.team === 'number' && isFinite(e.team) ? Math.floor(e.team) : 'solo' + i);
        raw.forEach((tv) => { if (this.teams.indexOf(tv) < 0) this.teams.push(tv); });
        const count = U.clamp(this.teams.length, 1, 8);
        this.trackCount = count;
        this.teamCount = count;
        list.forEach((e, i) => {
          let idx = this.teams.indexOf(raw[i]);
          if (idx >= count) idx = count - 1;
          this.trackOf[i] = idx;
          this.teamOf[i] = idx;
        });
        return;
      }
      let maxT = -1, explicit = false;
      for (const e of list) {
        if (e && typeof e.track === 'number' && isFinite(e.track)) {
          explicit = true;
          maxT = Math.max(maxT, Math.floor(e.track));
        }
      }
      if (explicit) {
        this.trackCount = U.clamp(maxT + 1, 1, 8);
        list.forEach((e, i) => {
          const t = e && typeof e.track === 'number' && isFinite(e.track) ? Math.floor(e.track) : i;
          this.trackOf[i] = U.clamp(t, 0, this.trackCount - 1);
          this.teamOf[i] = this.trackOf[i];
        });
      } else {
        this.trackCount = U.clamp(list.length || 2, 2, 8);
        list.forEach((e, i) => {
          this.trackOf[i] = U.clamp(i, 0, this.trackCount - 1);
          this.teamOf[i] = this.trackOf[i];
        });
      }
      this.teamCount = new Set(this.teamOf).size;
    }

    /* ---------------- 场景构建 ---------------- */
    buildTracks() {
      const c = this.cfg;
      this.bricks = [];
      const layerH = c.brickH + c.brickGap;
      this.fieldTop = c.topPad;
      this.fieldBottom = this.fieldTop + c.layers * layerH + c.finishPad;
      this.width = c.trackW * this.trackCount + c.laneGap * (this.trackCount - 1);
      this.height = this.fieldBottom + 120;
      this.finishY = this.fieldBottom;
      /* 出生点与首层砖块的间距（像素）。天花板 = 白框顶边 = spawnTop，
         三者共用一个值——此前物理天花板在 y=0 而白框画在下面，
         球会弹到框外的"看不见区域"，看起来就是超出赛道。 */
      this.spawnGap = U.clamp(c.spawnGap == null ? 60 : c.spawnGap, 10, 600);
      this.spawnY = this.fieldTop - this.spawnGap;
      this.spawnTop = this.spawnY - Math.max(26, this.spawnGap * 0.3);

      for (let t = 0; t < this.trackCount; t++) {
        const trackX = t * (c.trackW + c.laneGap);
        const perBrickBase = c.totalHp / Math.max(1, c.layers * c.bricksPerLayer);
        const bw = (c.trackW - (c.bricksPerLayer - 1) * 6) / c.bricksPerLayer;
        for (let l = 0; l < c.layers; l++) {
          /* 越往下血量越高：hpGrowth 为层间倍率 */
          const layerHp = perBrickBase * Math.pow(c.hpGrowth, l);
          for (let i = 0; i < c.bricksPerLayer; i++) {
            this.bricks.push({
              track: t,
              layer: l,
              x: trackX + i * (bw + 6),
              y: this.fieldTop + l * layerH,
              homeX: trackX + i * (bw + 6),
              w: bw,
              h: c.brickH,
              baseW: bw,
              hp: layerHp,
              maxHp: layerHp,
              active: true,
              brittle: 0,
              /* frozen>0：锁血——期间受到的伤害无效（敌方小球打不动） */
              frozen: 0,
              respawnIn: 0,
              movePhase: this.rng() * Math.PI * 2,
              hitFlash: 0,
              data: {},
            });
          }
        }
      }
      this.laneX = (t) => t * (this.cfg.trackW + this.cfg.laneGap);
    }

    spawnBalls(entries) {
      const c = this.cfg;
      const list = entries || [];
      /* 归属赛道与队伍由 assign() 统一算好（team 优先于 track） */
      const tracks = list.map((e, i) => this.trackOf[i]);
      /* 每条赛道内的序号与球数，用于均分出生横坐标 */
      const perTrack = {};
      tracks.forEach((t) => (perTrack[t] = (perTrack[t] || 0) + 1));
      const seen = {};
      list.forEach((entry, i) => {
        const t = tracks[i];
        const k = seen[t] = (seen[t] || 0);
        seen[t]++;
        const bc = entry.cfg;
        const plugin = entry.plugin || null;
        const rad = (bc.angle == null ? -90 : bc.angle) * (Math.PI / 180);
        const speed = Math.max(40, bc.speed || 260);
        const n = perTrack[t];
        /* 同赛道 n 个球：把赛道宽分成 n 等分，各取中心，天然不重叠 */
        const slot = c.trackW / n;
        const xInTrack = slot * (k + 0.5);
        const radius = Math.max(6, bc.radius || 13);
        const ball = {
          id: i,
          track: t,
          team: this.teamOf[i],
          name: bc.name || ('球 ' + (i + 1)),
          plugin: plugin,
          pluginId: plugin ? plugin.id : 'none',
          color: bc.color || (plugin && plugin.color) || (i === 0 ? '#d4a017' : '#4a90d9'),
          r: radius,
          dmg: Math.max(0.0001, bc.dmg || 20),
          hp: Math.max(1, bc.hp || 100),
          maxHp: Math.max(1, bc.hp || 100),
          critRate: bc.crit || 0.08,
          skillPower: bc.skillPower || 1,
          skillBuff: 0,
          maxCombo: 0,
          x: this.laneX(t) + U.clamp(xInTrack, radius + 1, c.trackW - radius - 1),
          y: this.spawnY,
          vx: Math.cos(rad) * speed,
          vy: Math.sin(rad) * speed,
          targetSpeed: speed,
          speedScale: 1,
          mult: 1,
          active: true,
          isShard: false,
          progress: 0,
          bestY: 0,
          damageDealt: 0,
          hits: 0,
          combo: 0,
          comboTimer: 0,
          skillTimer: 0,
          skillReady: 0,
          skillUses: 0,
          invuln: 0,
          /* frozen>0：被冰冰冰球冻结，暂停一切物理推进 */
          frozen: 0,
          data: {},
        };
        this.balls.push(ball);
        if (plugin && plugin.onCreate) safe(() => plugin.onCreate(ball, this), plugin.id, 'onCreate');
      });
    }

    /* 分裂球派生的碎片子球 */
    spawnShard(ball) {
      const live = this.balls.filter((b) => b.isShard && b.active && b.owner === ball.id).length;
      if (live >= 3) return null;
      const ang = this.rng() * Math.PI * 2;
      const sp = ball.targetSpeed * 0.85;
      const shard = {
        id: this.balls.length,
        track: ball.track,
        team: ball.team,
        owner: ball.id,
        name: ball.name + '·碎片',
        color: U.shade(ball.color, 40),
        plugin: ball.plugin,
        pluginId: ball.pluginId,
        r: Math.max(5, ball.r * 0.6),
        dmg: ball.dmg * 0.4,
        x: ball.x,
        y: ball.y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        targetSpeed: sp,
        speedScale: 1,
        mult: 1,
        hp: 999999,
        maxHp: 999999,
        critRate: 0,
        skillPower: 1,
        active: true,
        isShard: true,
        life: 6,
        progress: 0,
        bestY: ball.y,
        damageDealt: 0,
        hits: 0,
        combo: 0,
        comboTimer: 0,
        skillTimer: 999,
        skillReady: 0,
        skillUses: 0,
        invuln: 0,
        data: {},
      };
      this.balls.push(shard);
      return shard;
    }

    /* ---------------- 推进一帧 ---------------- */
    step(dt) {
      if (this.state === 'finished') { this.finishT += dt; return; }
      if (this.state === 'lineup') {
        this.lineupLeft -= dt;
        if (this.lineupLeft <= 0) {
          this.lineupLeft = 0;
          this.state = 'intro';
          if (this.introLeft > 0) this.emit('intro');
        }
        return;
      }
      if (this.state === 'intro') {
        this.introT += dt;
        this.introLeft -= dt;
        if (this.introLeft <= 0) {
          this.introLeft = 0;
          this.state = this.countdownLeft > 0 ? 'countdown' : 'running';
          if (this.state === 'running') this.emit('start');
        }
        return;
      }
      if (this.state === 'countdown') {
        this.countdownLeft -= dt;
        if (this.countdownLeft <= 0) {
          this.state = 'running';
          this.emit('start');
        }
        return;
      }
      /* 胜利展示：败方球已销毁，胜者在画面中央弹跳，等待耗尽才进入结果渐显 */
      if (this.state === 'ending') {
        this.endingT += dt;
        this.endWaitLeft -= dt;
        this.bounceWinner(dt);
        this.updateEffects(dt);
        if (this.endWaitLeft <= 0) {
          this.endWaitLeft = 0;
          this.state = 'finished';
          this.finishT = 0;
          this.emit('finish', { winner: this.winner, loser: this.loser, reason: this.finishReason });
        }
        return;
      }

      const speed = U.clamp(this.cfg.simSpeed, 0.25, 8);
      const scaled = dt * speed;
      /* 屏幕冻结（冰冰冰球）：冻结期间整场比赛暂停推进。
         按模拟时间衰减，倍速调高时冻结的观感时长同步缩短，不会干等。 */
      if (this.frostWorld > 0) { this.frostWorld -= scaled; return; }

      /* 子步长自适应：单步位移必须明显小于「砖块厚度」与「球直径」，
         否则高速球会整步跨过砖块，或把球心送进砖块内部——
         那时按最浅轴弹出会从砖块底面钻出来，表现为「砖块还有 80% 血却被穿过」。 */
      const stepSize = this.adaptiveStep();
      let remain = scaled;
      let guard = 0;
      const budget = Math.min(Math.ceil(scaled / stepSize) + 4, 900);
      while (remain > 0 && guard++ < budget) {
        const s = Math.min(stepSize, remain);
        this.substep(s);
        remain -= s;
        /* 本帧内已分出胜负就立即停止推进，剩余模拟量不计入时间。
           finish 可能把状态切到 ending（胜利展示），此时也不能再跑物理。 */
        if (this.state === 'finished' || this.state === 'ending') break;
      }
      this.time += scaled - Math.max(0, remain);
      this.updateSkulls(scaled);
      this.updateEffects(scaled);
      this.checkEnd();
    }

    /* 依据当前最快球算出不会穿模的子步长 */
    adaptiveStep() {
      let maxV = 0, minR = 999;
      for (const b of this.balls) {
        if (!b.active) continue;
        minR = Math.min(minR, b.r);
        const v = Math.hypot(b.vx, b.vy) * U.clamp(b.speedScale || 1, 0.2, 4);
        if (v > maxV) maxV = v;
      }
      if (!isFinite(maxV) || maxV <= 0) return 1 / 240;
      const minDim = Math.max(6, Math.min(this.cfg.brickH, minR * 2));
      /* 单步最多走这个最小特征的 35% */
      const maxTravel = minDim * 0.35;
      return U.clamp(maxTravel / maxV, 1 / 2400, 1 / 240);
    }

    substep(dt) {
      const c = this.cfg;
      for (const ball of this.balls) {
        if (!ball.active) continue;
        /* 被冻结的球：停在原地，不做积分/碰撞/拾取（冰冰冰「冻结敌方小球」） */
        if (ball.frozen > 0) continue;
        if (ball.isShard) {
          ball.life -= dt;
          if (ball.life <= 0) {
            ball.active = false;
            this.fx.push({ type: 'frost', x: ball.x, y: ball.y, life: 0.3, r: ball.r * 2, color: ball.color });
            continue;
          }
        }
        /* 记录本子步起点，供道具扫掠判定使用（碰撞解算会改变坐标，线段取解算后的终点） */
        ball._px = ball.x;
        ball._py = ball.y;
        P.integrate(ball, dt, this);
        this.collideBricks(ball, dt);
        this.collideWalls(ball);
        /* 道具拾取逐子步判定：放在整帧末尾做离散检测时，球一帧可走 5~15 像素
           （高倍速更多），会直接从道具旁边跨过去，玩家看到道具落下却吃不到。 */
        this.collectItems(ball);
        if (ball.invuln > 0) ball.invuln -= dt;

        /* 进度：到达过的最低点（起点统一用 spawnTop，与天花板/白框顶边一致） */
        if (ball.y > ball.bestY) ball.bestY = ball.y;
        ball.progress = U.clamp((ball.y - this.spawnTop) / (this.finishY - this.spawnTop), 0, 1);

        if (ball.y >= this.finishY) {
          this.finish(ball, 'reach');
          return;
        }
      }
      if (c.rules.ballCollision) this.collideBalls();
      this.updateBricks(dt);
      this.updateBalls(dt);
    }

    updateBalls(dt) {
      /* 插件延迟事件队列：world.after(sec, fn) 注册，到点执行（冰冰冰音效排播） */
      if (this.timers && this.timers.length) {
        for (let i = this.timers.length - 1; i >= 0; i--) {
          this.timers[i].left -= dt;
          if (this.timers[i].left <= 0) {
            const fn = this.timers[i].fn;
            this.timers.splice(i, 1);
            safe(fn, 'world', 'after');
          }
        }
      }
      for (const ball of this.balls) {
        if (!ball.active) continue;
        const pl = ball.plugin;
        if (ball.frozen > 0) {
          ball.frozen -= dt;
          continue; /* 冻结中：不生成克隆体、不跑插件逻辑、不攒技能 */
        }
        /* 克隆体：球每移动约一个半径，就在原地「克隆」一个自身快照。
           快照只带位置/半径/颜色/寿命，不做任何物理模拟（Scratch 克隆语义）。
           间距取一个半径、寿命 0.28 秒：此前半个半径 + 0.45 秒会让快照
           密到连成一条实心带，看起来像拖影而不是「渐渐消失的克隆体」。 */
        ball._gx = ball._gx == null ? ball.x : ball._gx;
        ball._gy = ball._gy == null ? ball.y : ball._gy;
        const gd = Math.hypot(ball.x - ball._gx, ball.y - ball._gy);
        if (gd >= Math.max(9, ball.r)) {
          ball._gx = ball.x;
          ball._gy = ball.y;
          this.ghosts.push({ x: ball.x, y: ball.y, r: ball.r, color: ball.color, life: 0.28, max: 0.28, owner: ball.id });
          if (this.ghosts.length > 200) this.ghosts.splice(0, this.ghosts.length - 200);
        }
        if (ball.comboTimer > 0) {
          ball.comboTimer -= dt;
          if (ball.comboTimer <= 0) ball.combo = 0;
        }
        if (pl) {
          if (pl.onUpdate) safe(() => pl.onUpdate(ball, this, dt), pl.id, 'onUpdate');
          const interval = pl.skillInterval;
          if (interval > 0) {
            ball.skillTimer += dt;
            if (ball.skillTimer >= interval) {
              ball.skillTimer = 0;
              this.castSkill(ball);
            }
          }
        }
      }
      /* 克隆体只减寿命并淡出，绝不参与碰撞/伤害/进度 */
      for (let i = this.ghosts.length - 1; i >= 0; i--) {
        this.ghosts[i].life -= dt;
        if (this.ghosts[i].life <= 0) this.ghosts.splice(i, 1);
      }
    }

    castSkill(ball) {
      const pl = ball.plugin;
      if (!pl || !pl.onSkill || !ball.active) return;
      ball.skillUses++;
      this.sfx('skill');
      /* 技能强度只作用于技能造成的伤害：在 onSkill 同步执行期间放大 damageBrick 输入 */
      const prevScale = this.skillScale;
      this.skillScale = (prevScale || 1) * (ball.skillPower || 1);
      try {
        safe(() => pl.onSkill(ball, this), pl.id, 'onSkill');
      } finally {
        this.skillScale = prevScale || 1;
      }
      this.fx.push({ type: 'ring', x: ball.x, y: ball.y, life: 0.5, r: ball.r * 4, color: ball.color });
    }

    forceSkill(ballId) {
      const ball = this.balls.find((b) => b.id === ballId);
      if (ball && ball.active && this.state === 'running') {
        ball.skillTimer = 0;
        this.castSkill(ball);
      }
    }

    /* 插件 API：sec 秒后执行 fn（模拟时间，冻结阶段同样暂停） */
    after(sec, fn) {
      if (!(sec > 0)) { safe(fn, 'world', 'after'); return; }
      this.timers.push({ left: sec, fn: fn });
    }

    /* 插件 API：召唤一块从天而降的冰，落到 track 赛道砸击砖块 */
    spawnSkull(x, track, dmg) {
      this.skulls.push({
        active: true, x: x, track: track, y: this.spawnTop - 60,
        vy: 120, rot: this.rng() * 6.28, vr: 5, r: 12, dmg: dmg || 500,
      });
      if (this.skulls.length > 40) this.skulls.splice(0, this.skulls.length - 40);
    }

    updateSkulls(dt) {
      for (let i = this.skulls.length - 1; i >= 0; i--) {
        const s = this.skulls[i];
        if (!s.active) { this.skulls.splice(i, 1); continue; }
        s.vy += 900 * dt;
        s.y += s.vy * dt;
        s.rot += s.vr * dt;
        let hit = false;
        for (const b of this.bricks) {
          if (!b.active || b.track !== s.track) continue;
          if (s.y + s.r > b.y && s.y - s.r < b.y + b.h && s.x > b.x - s.r && s.x < b.x + b.w + s.r) {
            /* 天降冰无视锁血：先解冻再结算（玩家自己冻的砖也该被自己的冰砸开） */
            const fz = b.frozen; b.frozen = 0;
            this.damageBrick(b, s.dmg, null, true, false);
            b.frozen = fz;
            hit = true;
            break;
          }
        }
        if (hit || s.y > this.finishY + 60) {
          this.fx.push({ type: 'frost', x: s.x, y: s.y, life: 0.4, r: 26, color: '#bfefff' });
          if (hit) this.shake(4, 0.15);
          s.active = false;
        }
      }
    }

    updateBricks(dt) {
      const c = this.cfg;
      for (const b of this.bricks) {
        if (b.hitFlash > 0) b.hitFlash -= dt;
        if (b.brittle > 0) b.brittle -= dt;
        if (b.frozen > 0) b.frozen -= dt;
        if (!b.active) {
          if (c.rules.respawn && b.respawnIn > 0) {
            b.respawnIn -= dt;
            if (b.respawnIn <= 0) {
              b.active = true;
              b.hp = b.maxHp * 0.35;
              b.x = b.homeX;
              b.w = b.baseW;
              this.fx.push({ type: 'ring', x: b.x + b.w / 2, y: b.y + b.h / 2, life: 0.4, r: b.w * 0.6, color: '#9be7a5' });
            }
          }
          continue;
        }
        if (c.rules.movingBricks) {
          b.movePhase += dt * 1.1;
          const amp = Math.max(4, (c.trackW - b.w * c.bricksPerLayer) / 2 + 20);
          b.x = b.homeX + Math.sin(b.movePhase) * Math.min(amp, b.baseW * 0.5);
        }
      }
      /* 道具上浮（vy 为负，向上） */
      for (const it of this.items) {
        if (!it.active) continue;
        it.y += it.vy * dt;
        it.spin += dt * 3;
        if (it.y < this.spawnTop - 40) it.active = false;
      }
    }

    /* ---------------- 碰撞 ---------------- */
    collideBricks(ball, dt) {
      const c = this.cfg;
      const laneL = this.laneX(ball.track);
      const laneR = laneL + c.trackW;
      let hitAny = false;
      for (const b of this.bricks) {
        if (!b.active || b.track !== ball.track) continue;
        if (Math.abs(b.y - ball.y) > b.h + ball.r + 4) continue;
        const hit = P.circleRect(ball.x, ball.y, ball.r, b.x, b.y, b.w, b.h);
        if (!hit) continue;

        let nx = hit.nx, ny = hit.ny, depth = hit.depth;
        /* 球心已陷入砖块（穿模产物）：最浅轴可能指向底面，
           按「上一步速度方向的反向」把球退回它进入砖块时的那个面 */
        if (hit.inside) {
          const vx = ball.vx, vy = ball.vy;
          if (Math.abs(vy) >= Math.abs(vx)) {
            /* 主要沿竖直进入：从顶面（下落）或底面（上升）退出 */
            ny = vy > 0 ? -1 : 1; nx = 0;
            depth = vy > 0 ? ball.y + ball.r - b.y : b.y + b.h - (ball.y - ball.r);
          } else {
            nx = vx > 0 ? -1 : 1; ny = 0;
            depth = vx > 0 ? ball.x + ball.r - b.x : b.x + b.w - (ball.x - ball.r);
          }
          depth = Math.max(depth, hit.depth);
        }

        /* 推出 */
        ball.x += nx * depth;
        ball.y += ny * depth;

        let pierce = false;
        const pl = ball.plugin;
        if (pl && pl.onPierce) {
          const r = safe(() => pl.onPierce(ball, b, this, 0), pl.id, 'onPierce');
          if (r === true) pierce = true;
        }

        this.hitBrick(ball, b);
        hitAny = true;
        this.sfx('hit');

        if (!pierce) {
          P.reflect(ball, nx, ny, c.elasticity);
          if (c.rules.speedOnHit) {
            ball.targetSpeed = Math.min(ball.targetSpeed * 1.01, 900);
          }
          if (c.rules.contactDmg > 0 && c.rules.ballDamage && !ball.isShard && ball.invuln <= 0) {
            ball.invuln = 0.12;
            ball.hp -= c.rules.contactDmg;
            if (ball.hp <= 0) {
              ball.hp = 0;
              this.eliminate(ball, 'destroyed');
              return;
            }
          }
        }
      }
      /* 防止完全水平卡死 */
      if (hitAny) P.ensureVertical(ball, 0.12);
      if (ball.x < laneL - 400 || ball.x > laneR + 400) ball.x = U.clamp(ball.x, laneL, laneR);
    }

    hitBrick(ball, b) {
      const c = this.cfg;
      let dmg = ball.dmg * ball.mult;

      /* 连击加成 */
      if (c.rules.combo) {
        ball.combo++;
        if (ball.combo > (ball.maxCombo || 0)) ball.maxCombo = ball.combo;
        ball.comboTimer = 1.4;
        dmg *= 1 + Math.min(ball.combo, 25) * 0.02;
      }
      /* 插件伤害倍率 */
      const pl = ball.plugin;
      if (pl && pl.damageScale) {
        const s = safe(() => pl.damageScale(ball, b, this, dmg), pl.id, 'damageScale');
        if (typeof s === 'number' && isFinite(s)) dmg *= s;
      }
      /* 暴击 */
      let crit = false;
      if (c.rules.crit && this.rng() < (ball.critRate || 0)) {
        dmg *= 2;
        crit = true;
      }

      this.damageBrick(b, dmg, ball, true, crit);
      ball.hits++;

      if (c.rules.shrinkOnHit && b.active) {
        b.w = Math.max(b.baseW * 0.45, b.w * 0.985);
      }
      if (pl && pl.onHitBrick) safe(() => pl.onHitBrick(ball, b, this, dmg), pl.id, 'onHitBrick');
    }

    damageBrick(b, dmg, ball, showText, crit) {
      if (!b || !b.active || !(dmg > 0)) return;
      if (this.skillScale && this.skillScale !== 1) dmg *= this.skillScale;
      /* 锁血（冰冰冰「冻结敌方砖块」）：冻结期间受到的伤害一律无效。
         注意这里拦截的是「敌方小球打过来的伤害」，因此对任何来源都生效；
         冰冰冰自己用 damageBrick 的冻结伤害不受影响——它在施加前先解冻。 */
      if (b.frozen > 0) {
        if (showText && b.hitFlash <= 0) {
          b.hitFlash = 0.12;
          this.popText(b.x + b.w / 2, b.y - 2, '锁血', '#9fe8ff');
        }
        return;
      }
      b.hp -= dmg;
      b.hitFlash = 0.12;
      if (ball) {
        ball.damageDealt += dmg;
        /* 击碎计数：无尽比例 / n^n*n / n^n*n! 三球的伤害成长层数 n 就取这个值 */
        if (b.hp <= 0) ball.breaks = (ball.breaks || 0) + 1;
      }
      if (showText) {
        this.texts.push({
          x: b.x + b.w / 2 + (this.rng() * 10 - 5),
          y: b.y - 2,
          vy: -26,
          life: 0.75,
          text: (crit ? '暴击 ' : '') + U.fmt(dmg),
          color: crit ? '#ff7a7a' : '#ffffff',
          size: crit ? 15 : 12,
        });
      }
      if (b.hp <= 0) {
        b.hp = 0;
        b.active = false;
        this.sfx('brick');
        if (this.cfg.rules.respawn) b.respawnIn = 9;
        this.fx.push({ type: 'break', x: b.x + b.w / 2, y: b.y + b.h / 2, life: 0.5, w: b.w, h: b.h, color: '#ffffff' });
        this.emit('brickBreak', { brick: b, ball: ball });
        if (ball && ball.plugin && ball.plugin.onBrickBreak) {
          safe(() => ball.plugin.onBrickBreak(ball, b, this), ball.plugin.id, 'onBrickBreak');
        }
        if (this.cfg.rules.powerups && this.rng() < 0.09 && ball) this.spawnItem(b, ball);
      }
    }

    spawnItem(b, ball) {
      const kinds = ['dmg', 'speed', 'skill', 'heal'];
      const kind = this.pick(kinds);
      this.items.push({
        active: true,
        x: b.x + b.w / 2,
        y: b.y + b.h / 2,
        /* 道具向上浮：此前朝终点线（下方）掉落，往往球还没到就出局；
           现在改为朝出生区升起，球逐层击穿时会迎面遇到道具。 */
        vy: -220,
        spin: 0,
        kind: kind,
        owner: ball.id,
        track: ball.track,
        r: 11,
      });
    }

    collideWalls(ball) {
      const c = this.cfg;
      const laneL = this.laneX(ball.track);
      const laneR = laneL + c.trackW;
      if (ball.x - ball.r < laneL) {
        ball.x = laneL + ball.r;
        ball.vx = Math.abs(ball.vx) * c.elasticity;
      } else if (ball.x + ball.r > laneR) {
        ball.x = laneR - ball.r;
        ball.vx = -Math.abs(ball.vx) * c.elasticity;
      }
      /* 天花板与赛道白框顶边一致（渲染层同用 laneTopY），
         否则球会弹到白框上方看不见的位置，看起来就是「超出赛道」 */
      const ceiling = this.laneTopY();
      if (ball.y - ball.r < ceiling) {
        ball.y = ceiling + ball.r;
        ball.vy = Math.abs(ball.vy) * c.elasticity;
      }
      if (ball.y + ball.r > this.height) {
        /* 兜底：不应发生（终点线在 height 之上） */
        ball.y = this.height - ball.r;
        ball.vy = -Math.abs(ball.vy) * c.elasticity;
      }
    }

    /* 赛道白框顶边（出生区上界）：出生点、天花板、渲染白框共用此值 */
    laneTopY() {
      return this.spawnTop;
    }

    collideBalls() {
      const list = this.balls.filter((b) => b.active && !b.isShard);
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          /* 只与同赛道的球互相碰撞；同队队友不互撞（合作玩法下队友不该互相推挤） */
          if (a.track !== b.track) continue;
          if (a.team === b.team) continue;
          const hit = P.circleCircle(a, b, this.cfg.elasticity);
          if (hit && hit.impulse > 1) {
            this.fx.push({ type: 'ring', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, life: 0.3, r: 22, color: '#ffffff' });
            if (a.plugin && a.plugin.onHitBall) safe(() => a.plugin.onHitBall(a, b, this), a.plugin.id, 'onHitBall');
            if (b.plugin && b.plugin.onHitBall) safe(() => b.plugin.onHitBall(b, a, this), b.plugin.id, 'onHitBall');
          }
        }
      }
    }

    /* ---------------- 效果与文本 ---------------- */
    updateEffects(dt) {
      for (let i = this.fx.length - 1; i >= 0; i--) {
        this.fx[i].life -= dt;
        if (this.fx[i].life <= 0) this.fx.splice(i, 1);
      }
      for (let i = this.texts.length - 1; i >= 0; i--) {
        const t = this.texts[i];
        t.life -= dt;
        t.y += t.vy * dt;
        if (t.life <= 0) this.texts.splice(i, 1);
      }
      /* 道具清理：拾取判定已移到逐子步的 collectItems，这里只回收失效道具 */
      for (let i = this.items.length - 1; i >= 0; i--) {
        if (!this.items[i].active) this.items.splice(i, 1);
      }
    }

    /* 扫掠式拾取：检测球心在本子步走过的线段与道具圆的距离。
       即便球速远快于道具下落速度（300 vs 60），从道具旁边掠过也能吃到。 */
    collectItems(ball) {
      if (!this.items.length || ball.isShard) return;
      const px = ball._px == null ? ball.x : ball._px;
      const py = ball._py == null ? ball.y : ball._py;
      for (const it of this.items) {
        if (!it.active || it.track !== ball.track) continue;
        const rr = ball.r + it.r + 3;
        const dx = ball.x - px, dy = ball.y - py;
        const len2 = dx * dx + dy * dy;
        let d;
        if (len2 < 0.0001) {
          d = Math.hypot(ball.x - it.x, ball.y - it.y);
        } else {
          let t = ((it.x - px) * dx + (it.y - py) * dy) / len2;
          t = U.clamp(t, 0, 1);
          d = Math.hypot(px + dx * t - it.x, py + dy * t - it.y);
        }
        if (d < rr) {
          it.active = false;
          this.applyItem(it, ball);
        }
      }
    }

    applyItem(it, ball) {
      const map = {
        dmg: () => {
          ball.mult *= 1.25;
          return '伤害 +25%';
        },
        speed: () => {
          ball.targetSpeed *= 1.12;
          return '速度 +12%';
        },
        skill: () => {
          this.castSkill(ball);
          return '技能就绪';
        },
        heal: () => {
          ball.hp = Math.min(ball.maxHp, ball.hp + ball.maxHp * 0.2);
          return '耐久 +20%';
        },
      };
      const label = (map[it.kind] || map.dmg)();
      this.sfx('item');
      this.popText(ball.x, ball.y - 30, label, '#9be7a5');
    }

    popText(x, y, text, color) {
      this.texts.push({ x: x, y: y, vy: -30, life: 0.9, text: text, color: color || '#fff', size: 13 });
    }

    shake(mag, dur) {
      if (this.onShake) this.onShake(mag, dur);
    }

    /* 轻量音效：world.js 不依赖 game.js 即可发声 */
    sfx(name) {
      const S = window.BHM.Sound;
      if (S && typeof S[name] === 'function') S[name]();
    }

    emit(type, data) {
      this.events.push({ type: type, t: this.time, data: data });
      if (this.onEvent) this.onEvent(type, data);
    }

    /* ---------------- 胜负 ---------------- */
    leader() {
      let best = null;
      for (const b of this.balls) {
        if (!b.active || b.isShard) continue;
        if (!best || b.progress > best.progress) best = b;
      }
      return best;
    }

    contenders() {
      return this.balls.filter((b) => !b.isShard);
    }

    eliminate(ball, reason) {
      ball.active = false;
      this.fx.push({ type: 'break', x: ball.x, y: ball.y, life: 0.6, w: ball.r * 3, h: ball.r * 3, color: ball.color });
      this.emit('eliminate', { ball: ball, reason: reason });
      const alive = this.contenders().filter((b) => b.active);
      const aliveTeams = new Set(alive.map((b) => b.team)).size;
      if (alive.length <= 1 || (this.teamCount > 1 && aliveTeams <= 1)) {
        this.finish(alive[0] || null, reason === 'destroyed' ? 'destroy' : 'last');
      }
    }

    finish(ball, reason) {
      if (this.state === 'finished' || this.state === 'ending') return;
      this.winner = ball;
      /* 胜者所在队全体共同获胜；败方球当场销毁（爆裂特效），
         随后进入 ending 阶段：胜者在画面中央弹跳 endWait 秒，结果才逐渐显示 */
      const winTeam = ball ? ball.team : null;
      const others = this.contenders().filter((b) => b !== ball && (winTeam == null || b.team !== winTeam));
      this.teammates = ball ? this.contenders().filter((b) => b !== ball && b.team === winTeam) : [];
      this.loser = others.sort((a, b) => b.progress - a.progress)[0] || null;
      others.forEach((b) => {
        b.active = false;
        this.fx.push({ type: 'break', x: b.x, y: b.y, life: 0.7, w: b.r * 3.4, h: b.r * 3.4, color: b.color });
      });
      this.finishReason = reason;
      this.endingT = 0;
      this.endWaitLeft = Math.max(0, this.cfg.endWait || 0);
      this.celebration = ball ? { x: 0.5, y: 0.28, vy: 0, rot: 0, vr: 2.4, squash: 0 } : null;
      this.state = this.endWaitLeft > 0 ? 'ending' : 'finished';
      if (this.state === 'finished') { this.finishT = 0; }
      this.emit('win', { winner: ball, reason: reason });
      if (this.state === 'finished') this.emit('finish', { winner: ball, loser: this.loser, reason: reason });
    }

    /* 胜利展示：胜者球在画面中央（归一化舞台坐标）反复弹跳 */
    bounceWinner(dt) {
      const c = this.celebration;
      if (!c) return;
      c.vy += 5.2 * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      const ground = 0.72;
      if (c.y >= ground) {
        c.y = ground;
        c.vy = -Math.abs(c.vy) * 0.82;
        c.squash = 1;
        if (Math.abs(c.vy) < 1.6) { c.vy = -(2.6 + Math.random() * 1.4); c.vr = (Math.random() * 2 - 1) * 3.2; }
        if (this.onJump) this.onJump();
      }
      c.squash = Math.max(0, c.squash - dt * 5);
    }

    checkEnd() {
      if (this.state !== 'running') return;
      const limit = this.cfg.timeLimit;
      if (limit > 0 && this.time >= limit) {
        const a = this.contenders();
        a.sort((x, y) => y.progress - x.progress);
        if (a[0] && a[1] && Math.abs(a[0].progress - a[1].progress) < 0.001) {
          if (this.cfg.rules.overtime) {
            this.cfg.timeLimit = this.time + 30;
            this.popText(this.width / 2, this.fieldTop - 40, '加时 30 秒', '#ffd76a');
            return;
          }
        }
        this.finish(a[0] || null, 'timeout');
      }
    }

    /* 赛道统计：每层剩余血量比例 */
    layerStats(track) {
      const c = this.cfg;
      const out = [];
      for (let l = 0; l < c.layers; l++) {
        let hp = 0, max = 0;
        for (const b of this.bricks) {
          if (b.track !== track || b.layer !== l) continue;
          hp += b.hp;
          max += b.maxHp;
        }
        out.push({ layer: l, hp: hp, max: max, ratio: max > 0 ? hp / max : 0 });
      }
      return out;
    }

    trackHp(track) {
      let hp = 0, max = 0;
      for (const b of this.bricks) {
        if (b.track !== track) continue;
        hp += b.hp;
        max += b.maxHp;
      }
      return { hp: hp, max: max, ratio: max > 0 ? hp / max : 0 };
    }
  }

  /* ---------------- 工具 ---------------- */
  function safe(fn, pluginId, hook) {
    try {
      return fn();
    } catch (err) {
      console.warn('[插件 ' + pluginId + '.' + hook + '] 已跳过：', err && err.message ? err.message : err);
      return undefined;
    }
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function deepMerge(base, over) {
    const out = {};
    for (const k in base) out[k] = base[k];
    for (const k in over || {}) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object') {
        out[k] = deepMerge(base[k], over[k]);
      } else if (over[k] !== undefined) {
        out[k] = over[k];
      }
    }
    return out;
  }

  World.DEFAULT_CFG = DEFAULT_CFG;
  window.BHM.World = World;
})();
