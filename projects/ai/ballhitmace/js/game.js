/* game.js — 比赛控制器（主循环、输入、HUD、录制、结算）
 * 依赖：BHM.U, BHM.World, BHM.Camera, BHM.Renderer, BHM.Recorder, BHM.Sound */
(function () {
  const U = window.BHM.U;
  const $ = (id) => document.getElementById(id);

  const Game = {
    world: null,
    camera: null,
    renderer: null,
    recorder: null,
    raf: 0,
    running: false,
    paused: false,
    last: 0,
    hudTimer: 0,
    recordRequested: false,
    recordResult: null,
    soundOn: false,

    run(cfg, entries, opts) {
      opts = opts || {};
      this.recordRequested = !!opts.record;
      this.soundOn = !!opts.sound;
      U.Sound && U.Sound.setEnabled(this.soundOn);
      window.BHM.Sound.setEnabled(this.soundOn);

      /* 切换到比赛界面 */
      $('lobby').style.display = 'none';
      $('game-screen').style.display = 'flex';
      /* 结算面板是 DOM 元素，「再来一局」直接复用同一界面，必须显式收起 */
      $('result-panel').style.display = 'none';

      this.world = new window.BHM.World(cfg, entries);
      this.camera = new window.BHM.Camera();
      if (!this.renderer) this.renderer = new window.BHM.Renderer($('game-canvas'));
      this.resize();
      this.camera.bind(this.world, this.renderer.view);
      this.camera.setMode(opts.camera || 'best');

      this.world.onShake = (m, d) => this.camera.shake(m, d);
      this.world.onEvent = (type, data) => this.onEvent(type, data);
      /* 胜利展示阶段：胜者每次落地弹跳给一声轻响 */
      this.world.onJump = () => window.BHM.Sound.tick();

      /* 系统插件开场画面：此时 onEvent 已绑定，intro 长度注入与事件通知都放在这里，
         避免 World 构造期 emit 被丢弃（开场/开始音效失效）。 */
      try {
        const PM = window.PluginManager;
        if (PM && PM.systems && PM.systems.length && PM.introLength) {
          this.world.introLeft = PM.introLength(this.world);
          /* 阵容公示阶段未被跳过时，开场长度先存着，
             由 world.step 在 lineup 结束时接管（并补发 intro 事件） */
          if (this.world.state !== 'lineup') {
            if (this.world.introLeft > 0) {
              this.world.state = 'intro';
              this.world.emit('intro');
            } else {
              this.world.state = this.world.countdownLeft > 0 ? 'countdown' : 'running';
              if (this.world.state === 'running') this.world.emit('start');
            }
          }
        }
      } catch (e) {
        console.warn('[game] 插件开场初始化失败：', e);
      }

      this.bindInput();
      this.buildHud();
      this.updateHud();

      this.recorder = new window.BHM.Recorder();
      if (this.recordRequested) {
        const ok = this.recorder.start($('game-canvas'), 60, 8000000);
        $('rec-dot').classList.toggle('on', ok);
        $('rec-note').textContent = ok
          ? '录制中 · ' + this.recorder.formatLabel
          : '录制不可用：' + this.recorder.error;
        $('btn-save-video').disabled = !ok;
      } else {
        $('rec-dot').classList.remove('on');
        $('rec-note').textContent = '未录制';
        $('btn-save-video').disabled = true;
      }

      this.running = true;
      this.paused = false;
      this.last = performance.now();
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame((t) => this.loop(t));
      $('game-canvas').focus();
    },

    /* ---------- 主循环 ---------- */
    loop(t) {
      if (!this.running) return;
      let dt = (t - this.last) / 1000;
      this.last = t;
      if (dt > 0.05) dt = 0.05; /* 切后台回来不要一次性跳帧 */

      /* 单帧异常不得掐断动画链：否则 canvas 永远停在上一帧（黑屏假死）。
         异常限流打印，循环继续。 */
      try {
        if (!this.paused) {
          this.world.step(dt);
          const PM = window.PluginManager;
          /* 插件每帧逻辑只在比赛进行中跑：
             阵容公示 / 开场 / 倒计时 / 胜利展示阶段不应累计玩法进度或发金币 */
          if (PM && PM.systems && PM.systems.length && this.world.state === 'running') {
            PM.call('onUpdate', this.world, dt, PM);
          }
        }
        this.camera.update(dt);
        this.renderer.render(this.world, this.camera);
        if (this.world.cfg.rules.aimAssist && !this.paused) this.drawAim();
        this._loopErr = 0;
      } catch (err) {
        this._loopErr = (this._loopErr || 0) + 1;
        if (this._loopErr <= 3) console.error('[game] 帧异常（已跳过继续）：', err);
      }

      this.hudTimer += dt;
      if (this.hudTimer > 0.1) {
        this.hudTimer = 0;
        try { this.updateHud(); } catch (e) { /* HUD 异常不影响画面 */ }
      }
      this.raf = requestAnimationFrame((x) => this.loop(x));
    },

    drawAim() {
      const ctx = this.renderer.ctx;
      const w = this.world;
      ctx.save();
      this.camera.applyTransform(ctx, this.renderer.dpr);
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.5;
      for (const ball of w.balls) {
        if (!ball.active || ball.isShard) continue;
        ctx.strokeStyle = U.hexToRgba(ball.color, 0.5);
        ctx.beginPath();
        let px = ball.x, py = ball.y, vx = ball.vx, vy = ball.vy;
        ctx.moveTo(px, py);
        const dt = 1 / 60;
        for (let i = 0; i < 90; i++) {
          vy += w.cfg.gravity * dt;
          px += vx * dt;
          py += vy * dt;
          const laneL = w.laneX(ball.track), laneR = laneL + w.cfg.trackW;
          if (px < laneL + ball.r) { px = laneL + ball.r; vx = Math.abs(vx) * w.cfg.elasticity; }
          if (px > laneR - ball.r) { px = laneR - ball.r; vx = -Math.abs(vx) * w.cfg.elasticity; }
          for (const b of w.bricks) {
            if (!b.active || b.track !== ball.track) continue;
            const hit = U.circleRect(px, py, ball.r, b.x, b.y, b.w, b.h);
            if (hit) {
              px += hit.nx * hit.depth;
              py += hit.ny * hit.depth;
              const dot = vx * hit.nx + vy * hit.ny;
              if (dot < 0) {
                vx -= (1 + w.cfg.elasticity) * dot * hit.nx;
                vy -= (1 + w.cfg.elasticity) * dot * hit.ny;
              }
              break;
            }
          }
          ctx.lineTo(px, py);
          if (py > w.finishY) break;
        }
        ctx.stroke();
      }
      ctx.restore();
    },

    /* ---------- 事件与音效 ---------- */
    onEvent(type, data) {
      const S = window.BHM.Sound;
      if (type === 'start') S.go();
      if (type === 'win') S.win(); /* 分出胜负瞬间就奏胜利音，不等结果揭晓 */
      if (type === 'finish') {
        this.onFinish();
      }
      if (type === 'eliminate') S.boom();
    },

    buildHud() {
      const wrap = $('ball-cards');
      wrap.innerHTML = '';
      const self = this;
      this.world.contenders().forEach((ball) => {
        const card = U.el('div', 'hud-card');
        card.style.borderColor = ball.color;
        const name = U.el('div', 'hud-name', ball.name);
        name.style.color = ball.color;
        card.appendChild(name);
        card.appendChild(U.el('div', 'hud-skill', (ball.plugin && ball.plugin.skillName) || '无技能'));
        const bar = U.el('div', 'hud-bar');
        const fill = U.el('div', 'hud-bar-fill');
        fill.style.background = ball.color;
        bar.appendChild(fill);
        card.appendChild(bar);
        const stats = U.el('div', 'hud-stats', '');
        card.appendChild(stats);
        const btn = U.el('button', 'hud-btn', '释放技能 (F' + (ball.id + 1) + ')');
        btn.type = 'button';
        btn.addEventListener('click', () => self.world.forceSkill(ball.id));
        card.appendChild(btn);
        ball._hud = { card: card, fill: fill, stats: stats, btn: btn };
        wrap.appendChild(card);
      });
    },

    updateHud() {
      const w = this.world;
      $('hud-time').textContent = '时间 ' + w.time.toFixed(1) + 's' + (w.cfg.timeLimit ? ' / ' + w.cfg.timeLimit + 's' : '');
      $('hud-speed').textContent = '速度 x' + w.cfg.simSpeed.toFixed(2);
      $('hud-camera').textContent = '视角 ' + this.camera.modeLabel;
      $('hud-state').textContent =
        w.state === 'lineup' ? '阵容公示' :
        w.state === 'intro' ? '开场动画（O 跳过）' :
        w.state === 'countdown' ? '倒计时' :
        w.state === 'ending' ? '胜利展示（O 跳过）' :
        w.state === 'finished' ? '已结束' : this.paused ? '已暂停' : w.frostWorld > 0 ? '屏幕冻结中' : '进行中';
      $('btn-pause').textContent = this.paused ? '继续' : '暂停';
      /* 顶栏矢量按钮跟随实际状态（大厅勾选 / T 键 / 点击都能改） */
      const vb = $('btn-vectors');
      if (vb) {
        vb.classList.toggle('is-on', !!w.cfg.rules.showVectors);
        vb.textContent = w.cfg.rules.showVectors ? '矢量 开' : '矢量 关';
      }
      if (this.recorder && this.recorder.streaming) {
        $('rec-note').textContent = '录制中 ' + this.recorder.duration.toFixed(0) + 's · ' + this.recorder.formatLabel;
      }
      w.contenders().forEach((ball) => {
        const h = ball._hud;
        if (!h) return;
        h.fill.style.width = (ball.progress * 100).toFixed(1) + '%';
        h.stats.textContent =
          '进度 ' + (ball.progress * 100).toFixed(1) + '%  伤害 ' + U.fmt(ball.damageDealt) +
          '  命中 ' + ball.hits + (w.cfg.rules.ballDamage ? '  耐久 ' + Math.ceil(ball.hp) : '');
        h.card.classList.toggle('dead', !ball.active);
        if (ball.plugin && ball.plugin.skillInterval > 0) {
          const left = Math.max(0, ball.plugin.skillInterval - ball.skillTimer);
          h.btn.textContent = left <= 0.05 ? '释放技能 (F' + (ball.id + 1) + ')' : '技能 ' + left.toFixed(1) + 's';
        } else {
          h.btn.style.display = 'none';
        }
      });
    },

    /* ---------- 结算 ---------- */
    onFinish() {
      $('result-panel').style.display = 'block';
      const w = this.world.winner;
      const mates = this.world.teammates || [];
      $('result-title').textContent = w ? w.name + ' 获胜' + (mates.length ? '（全队 ' + (mates.length + 1) + ' 球共同取胜）' : '') : '无人获胜';
      $('result-title').style.color = w ? w.color : '#fff';
      const reason = { reach: '率先抵达终点层', destroy: '对手耐久被耗尽', last: '对手全部出局', timeout: '时间到 · 进度领先' }[this.world.finishReason] || '比赛结束';
      $('result-sub').textContent = (mates.length ? '队伍胜利 · ' : '') + reason + ' · 用时 ' + this.world.time.toFixed(2) + ' 秒';
      if (this.recorder && this.recorder.streaming) {
        $('btn-save-video').disabled = false;
      }
      /* 系统插件结算回调（可读取胜负结果做统计、解锁等） */
      try {
        const PM = window.PluginManager;
        if (PM && PM.systems && PM.systems.length && PM.has('onFinish')) {
          /* losers 只含对方队伍的球：队友与获胜者共同取胜，不算淘汰 */
          const losers = this.world.contenders().filter((b) => b !== this.world.winner && (!w || b.team !== w.team));
          PM.call('onFinish', {
            winner: this.world.winner,
            losers: losers,
            reason: this.world.finishReason,
            world: this.world,
          }, PM);
        }
      } catch (e) {
        console.warn('[game] 插件结算回调失败：', e);
      }
    },

    async saveVideo() {
      if (!this.recorder || !this.recorder.chunks.length) {
        alert('本次没有录制数据。回到大厅勾选「录制本次比赛」后再开赛。');
        return;
      }
      const name = '打砖块竞速-' + (this.world.cfg.trackName || '赛道') + '-' + U.timestamp();
      const res = await this.recorder.save(name);
      $('rec-dot').classList.remove('on');
      if (!res.ok) {
        alert('导出失败：' + res.reason);
      } else {
        $('rec-note').textContent = '已导出 ' + res.ext.toUpperCase() + ' · ' + (res.size / 1048576).toFixed(1) + ' MB';
      }
    },

    backToLobby() {
      this.running = false;
      cancelAnimationFrame(this.raf);
      if (this.recorder && this.recorder.streaming) this.recorder.stop();
      $('result-panel').style.display = 'none';
      $('game-screen').style.display = 'none';
      $('lobby').style.display = 'block';
      this.unbindInput();
    },

    resize() {
      const box = $('canvas-wrap');
      const rect = box.getBoundingClientRect();
      this.renderer.resize(Math.max(320, rect.width), Math.max(240, rect.height));
      if (this.camera && this.world) {
        this.camera.view = this.renderer.view;
        if (this.camera.mode === 'all') this.camera.fitAll(true);
      }
    },

    /* ---------- 输入 ---------- */
    bindInput() {
      const self = this;
      const canvas = $('game-canvas');
      this._handlers = {};

      this._handlers.key = function (e) {
        if (e.code === 'Space') {
          e.preventDefault();
          self.paused = !self.paused;
          self.updateHud();
        } else if (e.key === 'v' || e.key === 'V') {
          const order = ['fixed', 'best', 'all', 'drag'];
          const i = order.indexOf(self.camera.mode);
          self.camera.setMode(order[(i + 1) % order.length]);
        } else if (e.key === '1') {
          self.world.cfg.simSpeed = 0.5;
        } else if (e.key === '2') {
          self.world.cfg.simSpeed = 1;
        } else if (e.key === '3') {
          self.world.cfg.simSpeed = 2;
        } else if (e.key === '4') {
          self.world.cfg.simSpeed = 4;
        } else if (e.key === 'f' || e.key === 'F') {
          const lead = self.world.leader();
          if (lead) self.world.forceSkill(lead.id);
        } else if (e.key === 't' || e.key === 'T') {
          self.toggleVectors();
        } else if (e.key === 'o' || e.key === 'O') {
          /* O 键：跳过开场动画，或直接揭晓等待中的比赛结果 */
          if (self.world.state === 'intro') self.world.introLeft = 0;
          else if (self.world.state === 'ending') {
            self.world.endWaitLeft = 0;
            self.world.state = 'finished';
            self.world.finishT = 0;
            self.world.emit('finish', {
              winner: self.world.winner, loser: self.world.loser, reason: self.world.finishReason,
            });
          }
        } else if (e.key === 'Escape') {
          self.backToLobby();
        }
      };
      window.addEventListener('keydown', this._handlers.key);

      /* 顶栏矢量按钮与长度滑杆 */
      this._handlers.vecBtn = function () {
        self.toggleVectors();
      };
      $('btn-vectors').addEventListener('click', this._handlers.vecBtn);
      this._handlers.vecScale = function (e) {
        self.world.cfg.vectorScale = parseFloat(e.target.value) || 9;
      };
      const vs = $('vec-scale');
      vs.addEventListener('input', this._handlers.vecScale);
      vs.value = String(this.world.cfg.vectorScale || 9);

      let dragging = false, lastX = 0, lastY = 0;
      this._handlers.down = function (e) {
        if (e.button !== 0 && e.button !== 2) return;
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        canvas.classList.add('grabbing');
      };
      this._handlers.move = function (e) {
        if (!dragging) return;
        self.camera.pan(e.clientX - lastX, e.clientY - lastY);
        lastX = e.clientX;
        lastY = e.clientY;
      };
      this._handlers.up = function () {
        dragging = false;
        canvas.classList.remove('grabbing');
      };
      this._handlers.wheel = function (e) {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        self.camera.zoomAt(e.deltaY < 0 ? 1.12 : 0.89, e.clientX - rect.left, e.clientY - rect.top);
      };
      this._handlers.ctx = function (e) {
        e.preventDefault();
      };
      canvas.addEventListener('mousedown', this._handlers.down);
      window.addEventListener('mousemove', this._handlers.move);
      window.addEventListener('mouseup', this._handlers.up);
      canvas.addEventListener('wheel', this._handlers.wheel, { passive: false });
      canvas.addEventListener('contextmenu', this._handlers.ctx);
      this._handlers.resize = function () {
        self.resize();
      };
      window.addEventListener('resize', this._handlers.resize);

      /* 触摸：单指拖动、双指缩放 */
      let touchPrev = null;
      this._handlers.touch = function (e) {
        if (e.touches.length === 1) {
          const t = e.touches[0];
          if (touchPrev) self.camera.pan(t.clientX - touchPrev.x, t.clientY - touchPrev.y);
          touchPrev = { x: t.clientX, y: t.clientY };
        } else if (e.touches.length === 2) {
          const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
          if (touchPrev && touchPrev.d) {
            const rect = canvas.getBoundingClientRect();
            self.camera.zoomAt(d / touchPrev.d, rect.width / 2, rect.height / 2);
          }
          touchPrev = { d: d };
        }
        e.preventDefault();
      };
      canvas.addEventListener('touchmove', this._handlers.touch, { passive: false });
      canvas.addEventListener('touchend', function () {
        touchPrev = null;
      });
    },

    unbindInput() {
      const h = this._handlers;
      if (!h) return;
      const canvas = $('game-canvas');
      window.removeEventListener('keydown', h.key);
      canvas.removeEventListener('mousedown', h.down);
      window.removeEventListener('mousemove', h.move);
      window.removeEventListener('mouseup', h.up);
      canvas.removeEventListener('wheel', h.wheel);
      canvas.removeEventListener('contextmenu', h.ctx);
      window.removeEventListener('resize', h.resize);
      const vb = $('btn-vectors');
      if (vb && h.vecBtn) vb.removeEventListener('click', h.vecBtn);
      const vs = $('vec-scale');
      if (vs && h.vecScale) vs.removeEventListener('input', h.vecScale);
      this._handlers = null;
    },

    /* 切换球身速度矢量显示（顶栏按钮 / T 键共用） */
    toggleVectors() {
      if (!this.world) return;
      this.world.cfg.rules.showVectors = !this.world.cfg.rules.showVectors;
      this.updateHud();
    },

    /* 大厅视角预览按钮用 */
    setCameraMode(mode) {
      if (this.camera) this.camera.setMode(mode);
    },
  };

  window.BHM = window.BHM || {};
  window.BHM.Game = Game;
})();
