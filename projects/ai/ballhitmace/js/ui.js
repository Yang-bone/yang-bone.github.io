/* ui.js — 大厅（自定义球、赛道、规则、视角、录制、预设、教程）
 * 依赖：BHM.U, PluginManager, BHM.World */
(function () {
  const U = window.BHM.U;
  const $ = (id) => document.getElementById(id);

  const BALL_DEFAULTS = [
    /* angle 采用屏幕坐标系：90=正下，-90=正上，45=右下，135=左下。
       默认取斜下方向，开局就能看到球与左右侧墙的反弹判定。 */
    { name: '自立方', pluginId: 'cube_ball', dmg: 26, speed: 300, radius: 14, angle: 45, color: '#d4a017', hp: 340, crit: 8, skillPower: 1 },
    { name: '指数阶乘', pluginId: 'exponent_ball', dmg: 22, speed: 300, radius: 14, angle: -45, color: '#4a90d9', hp: 320, crit: 8, skillPower: 1 },
  ];

  const TRACK_DEFAULTS = {
    trackName: '默认赛道',
    layers: 10,
    /* 一层默认一整块砖：球必须把整层血量打到 0 才能穿过（>1 才拆块） */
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
    lineupTime: 2,
    endWait: 3,
    seed: 0,
    /* 矢量长度比例（顶栏滑杆 2~30），一并进存档码 */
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
      overtime: true,
    },
  };

  const RULE_DEFS = [
    ['ballDamage', '砖块反伤（球有耐久）', '球每次撞砖损失耐久，耐久归零被消灭'],
    ['ballCollision', '球与球碰撞', '同一赛道内的球互相弹开（跨赛道不碰撞）'],
    ['combo', '连击加成', '连续命中提升伤害（最高 +50%）'],
    ['crit', '暴击', '命中随机造成 2 倍伤害'],
    ['powerups', '掉落道具', '击碎砖块概率掉落增益'],
    ['movingBricks', '砖块左右移动', '砖块沿水平方向缓慢摆动'],
    ['respawn', '砖块再生', '被击碎的砖块 9 秒后以 35% 血量复活'],
    ['shrinkOnHit', '受击缩小砖块', '砖块被命中后变窄'],
    ['speedOnHit', '受击加速球', '每次命中让球略微提速'],
    ['aimAssist', '瞄准辅助', '显示球的预测轨迹'],
    ['showVectors', '速度矢量', '球上显示合速度与水平/垂直分量，撞墙即反向'],
    ['overtime', '平局加时', '时间到且进度并列时延长 30 秒'],
  ];

  const PRESETS = {
    '经典对局': { track: {}, balls: null },
    '高墙血战': { track: { layers: 16, totalHp: 60000, hpGrowth: 1.4, gravity: 520 }, balls: null },
    '无重力速通': { track: { gravity: 0, elasticity: 1, layers: 8, totalHp: 900, hpGrowth: 1.1, damping: 1 }, balls: null },
    '砖块再生马拉松': { track: { layers: 12, totalHp: 5000, hpGrowth: 1.25, timeLimit: 300, rules: { respawn: true, movingBricks: true, ballDamage: false } }, balls: null },
    '四人混战': { track: { trackW: 240, laneGap: 50, layers: 10, rules: { ballCollision: false } }, balls: [0, 1, 2, 3] },
  };

  const Lobby = {
    ballCount: 2,
    balls: [],
    track: null,
    cameraMode: 'best',
    record: false,
    sound: false,
    refs: [],

    init() {
      this.track = JSON.parse(JSON.stringify(TRACK_DEFAULTS));
      this.balls = JSON.parse(JSON.stringify(BALL_DEFAULTS));
      this.bindStatic();
      this.renderBallSlots();
      this.renderTrackForm();
      this.renderRules();
      this.renderBallOptions();
      this.updateSummary();
      /* 让系统插件往大厅注入自定义区块（#plugin-lobby 容器） */
      try {
        const PM = window.PluginManager;
        if (PM && PM.systems.length && typeof PM.initLobby === 'function') {
          PM.initLobby($('plugin-lobby'), this);
        }
      } catch (e) {
        console.warn('[ui] 插件大厅注入失败：', e);
      }
    },

    /* ---------- 静态事件 ---------- */
    bindStatic() {
      const self = this;
      $('btn-start').addEventListener('click', () => self.startMatch());
      $('btn-random').addEventListener('click', () => self.randomize());
      $('btn-reset').addEventListener('click', () => self.reset());
      $('btn-tutorial').addEventListener('click', () => self.showTutorial());
      $('close-tutorial').addEventListener('click', () => $('tutorial-modal').classList.remove('show'));
      $('btn-export').addEventListener('click', () => self.exportConfig());
      $('btn-import').addEventListener('click', () => $('import-file').click());
      $('import-file').addEventListener('change', (e) => self.importConfig(e));
      $('ball-count').addEventListener('change', (e) => {
        const v = e.target.value;
        if (v === 'custom') {
          self.applyBallCount(parseInt($('ball-count-custom').value, 10) || 5);
          $('ball-count-custom-box').classList.add('show');
        } else {
          self.applyBallCount(parseInt(v, 10) || 2);
        }
      });
      $('ball-count-custom').addEventListener('input', (e) => {
        self.applyBallCount(parseInt(e.target.value, 10) || 2);
      });
      $('ball-count-custom').addEventListener('change', (e) => {
        /* 失焦/回车时把输入框回写为合法值（2-10） */
        e.target.value = String(self.ballCount);
      });
      document.querySelectorAll('input[name=camera]').forEach((r) =>
        r.addEventListener('change', (e) => {
          self.cameraMode = e.target.value;
        })
      );
      $('opt-record').addEventListener('change', (e) => {
        self.record = e.target.checked;
        $('record-note').style.display = self.record ? 'block' : 'none';
      });
      $('opt-sound').addEventListener('change', (e) => {
        self.sound = e.target.checked;
        window.BHM.Sound.setEnabled(self.sound);
      });
      $('btn-save-preset').addEventListener('click', () => self.savePreset());
      $('preset-select').addEventListener('change', (e) => self.loadPreset(e.target.value));

      /* 比赛界面按钮 */
      $('btn-back').addEventListener('click', () => window.BHM.Game.backToLobby());
      $('btn-result-lobby').addEventListener('click', () => window.BHM.Game.backToLobby());
      $('btn-again').addEventListener('click', () => window.BHM.Game.run(JSON.parse(JSON.stringify(self.lastCfg)), self.lastEntries, self.lastOpts));
      $('btn-save-video').addEventListener('click', () => window.BHM.Game.saveVideo());
      $('btn-result-video').addEventListener('click', () => window.BHM.Game.saveVideo());
      $('btn-pause').addEventListener('click', () => {
        const g = window.BHM.Game;
        g.paused = !g.paused;
        g.updateHud();
      });
      document.querySelectorAll('[data-cam]').forEach((b) =>
        b.addEventListener('click', () => {
          if (window.BHM.Game.camera) window.BHM.Game.camera.setMode(b.getAttribute('data-cam'));
        })
      );
    },

    /* ---------- 球数控制（2-10，超出下拉预设自动落回自定义框） ---------- */
    applyBallCount(n) {
      n = U.clamp(Math.round(parseFloat(n)) || 2, 2, 10);
      this.ballCount = n;
      const sel = $('ball-count');
      const box = $('ball-count-custom-box');
      const cin = $('ball-count-custom');
      if (n === 2 || n === 3 || n === 4) {
        sel.value = String(n);
        box.classList.remove('show');
      } else {
        sel.value = 'custom';
        box.classList.add('show');
        if (document.activeElement !== cin) cin.value = String(n);
      }
      while (this.balls.length < n) {
        const base = JSON.parse(JSON.stringify(BALL_DEFAULTS[0]));
        base.name = '球 ' + (this.balls.length + 1);
        base.pluginId = '';
        base.team = this.balls.length;
        this.balls.push(base);
      }
      if (this.balls.length > n) this.balls.length = n;
      this.renderBallSlots();
      this.renderBallOptions();
      this.updateSummary();
    },

    /* 依据 balls 数量反向同步下拉与自定义框（预设/导入/重置后用） */
    syncBallCountUI() {
      this.ballCount = this.balls.length;
      const sel = $('ball-count');
      const box = $('ball-count-custom-box');
      const cin = $('ball-count-custom');
      if (this.ballCount === 2 || this.ballCount === 3 || this.ballCount === 4) {
        sel.value = String(this.ballCount);
        box.classList.remove('show');
      } else {
        sel.value = 'custom';
        box.classList.add('show');
        cin.value = String(this.ballCount);
      }
    },

    /* ---------- 球位卡片 ---------- */
    renderBallSlots() {
      const wrap = $('ball-slots');
      wrap.innerHTML = '';
      const self = this;
      this.balls.forEach((b, i) => {
        const card = U.el('div', 'ball-card');
        card.style.setProperty('--ball-accent', b.color);

        const head = U.el('div', 'ball-card-head');
        head.appendChild(U.el('h3', '', '球位 ' + (i + 1)));
        const del = U.el('button', 'mini-btn', '移除');
        del.type = 'button';
        if (this.balls.length <= 2) del.disabled = true;
        del.addEventListener('click', () => {
          self.balls.splice(i, 1);
          self.balls.forEach((b, j) => { if (typeof b.team === 'number' && b.team > self.balls.length - 1) b.team = j; });
          self.applyBallCount(self.balls.length);
        });
        head.appendChild(del);
        card.appendChild(head);

        const grid = U.el('div', 'form-grid');
        grid.appendChild(self.field('球名字', 'text', 'name-' + i, b.name, (v) => (b.name = v)));
        grid.appendChild(self.field('技能', 'select', 'plugin-' + i, b.pluginId, (v) => {
          b.pluginId = v;
          const p = window.PluginManager.get(v);
          if (p && p.color) {
            b.color = p.color;
            const colorInput = $('color-' + i);
            if (colorInput) colorInput.value = p.color;
            card.style.setProperty('--ball-accent', p.color);
          }
          self.updateSummary();
        }));
        grid.appendChild(self.field('基础伤害', 'number', 'dmg-' + i, b.dmg, (v) => (b.dmg = parseFloat(v) || 0)));
        grid.appendChild(self.field('速度', 'number', 'speed-' + i, b.speed, (v) => (b.speed = parseFloat(v) || 0)));
        grid.appendChild(self.field('半径', 'number', 'radius-' + i, b.radius, (v) => (b.radius = parseFloat(v) || 10)));
        /* 初始方向预设：90=正下，-90=正上，45/-45=斜向下/斜向上（左右对称），
           方便验证球对左右侧墙的反弹判定；也可在角度框里手填任意方向 */
        grid.appendChild(self.field('初始方向', 'select', 'dir-' + i, self.dirPresetOf(b.angle), (v) => {
          if (v === 'custom') return;
          b.angle = parseFloat(v);
          const ang = $('angle-' + i);
          if (ang) ang.value = b.angle;
          self.updateSummary();
        }, [
          ['90', '正下方 (90°)'],
          ['-90', '正上方 (-90°)'],
          ['45', '右下斜 (45°)'],
          ['-45', '右上斜 (-45°)'],
          ['135', '左下斜 (135°)'],
          ['-135', '左上斜 (-135°)'],
          ['custom', '自定义（见角度框）'],
        ]));
        grid.appendChild(self.field('发球角度', 'number', 'angle-' + i, b.angle, (v) => (b.angle = parseFloat(v) || 0)));
        grid.appendChild(self.field('耐久上限', 'number', 'hp-' + i, b.hp, (v) => (b.hp = parseFloat(v) || 1)));
        grid.appendChild(self.field('暴击率 %', 'number', 'crit-' + i, b.crit, (v) => (b.crit = parseFloat(v) || 0)));
        grid.appendChild(self.field('技能强度', 'number', 'power-' + i, b.skillPower, (v) => (b.skillPower = parseFloat(v) || 1)));
        grid.appendChild(self.field('球颜色', 'color', 'color-' + i, b.color, (v) => {
          b.color = v;
          card.style.setProperty('--ball-accent', v);
        }));
        /* 组队：选同一队的球会被分到同一条赛道并肩作战，
           先抵达终点的队伍全队获胜；不选 = 自由竞速（一球一轨）。 */
        grid.appendChild(self.field('所属队伍', 'select', 'team-' + i,
          typeof b.team === 'number' ? String(b.team) : '',
          (v) => {
            if (v === '') delete b.team;
            else b.team = parseInt(v, 10) || 0;
            self.updateSummary();
          },
          [['', '不组队（自由竞速）'], ['0', '第 1 队'], ['1', '第 2 队'], ['2', '第 3 队'], ['3', '第 4 队']]));
        card.appendChild(grid);
        const desc = U.el('p', 'ball-desc', '');
        desc.id = 'desc-' + i;
        card.appendChild(desc);
        wrap.appendChild(card);
      });
      this.renderBallOptions();
    },

    renderBallOptions() {
      const list = window.PluginManager.balls;
      this.balls.forEach((b, i) => {
        const sel = $('plugin-' + i);
        if (!sel) return;
        sel.innerHTML = '';
        const none = U.el('option', '', '无技能（纯物理）');
        none.value = '';
        sel.appendChild(none);
        list.forEach((p) => {
          const o = U.el('option', '', p.name + ' — ' + (p.skillName || '被动'));
          o.value = p.id;
          sel.appendChild(o);
        });
        sel.value = b.pluginId || '';
        const d = $('desc-' + i);
        if (d) {
          const p = window.PluginManager.get(b.pluginId);
          d.textContent = p ? p.desc || p.name : '未选择技能：只吃基础伤害与物理规则。';
        }
      });
    },

    /* 角度 -> 方向预设值；不在预设内归为 custom */
    dirPresetOf(angle) {
      const a = parseFloat(angle);
      if (!isFinite(a)) return '90';
      const presets = ['90', '-90', '45', '-45', '135', '-135'];
      return presets.indexOf(String(Math.round(a))) >= 0 ? String(Math.round(a)) : 'custom';
    },

    field(label, type, id, value, onChange, options) {
      const wrap = U.el('label', 'fld');
      wrap.appendChild(U.el('span', 'fld-label', label));
      const input = document.createElement(type === 'select' ? 'select' : 'input');
      input.id = id;
      if (type === 'number') input.type = 'number';
      if (type === 'color') input.type = 'color';
      if (type === 'text') input.type = 'text';
      if (type === 'select' && options) {
        options.forEach((o) => {
          const op = U.el('option', '', o[1]);
          op.value = o[0];
          input.appendChild(op);
        });
      }
      input.value = value == null ? '' : value;
      input.addEventListener('input', () => {
        onChange(input.value);
        this.updateSummary();
      });
      input.addEventListener('change', () => {
        onChange(input.value);
        this.updateSummary();
      });
      wrap.appendChild(input);
      return wrap;
    },

    /* ---------- 赛道表单 ---------- */
    renderTrackForm() {
      const wrap = $('track-form');
      wrap.innerHTML = '';
      const self = this;
      const defs = [
        ['trackName', 'text', '赛道名称'],
        ['layers', 'number', '层级数（砖块层）'],
        ['bricksPerLayer', 'number', '每层砖块数（1=整层一块）'],
        ['totalHp', 'number', '砖块总血量'],
        ['hpGrowth', 'number', '层间血量倍率'],
        ['brickH', 'number', '砖块高度'],
        ['brickGap', 'number', '层间距'],
        ['trackW', 'number', '赛道宽度'],
        ['laneGap', 'number', '赛道间隔'],
        ['topPad', 'number', '顶部留白'],
        ['spawnGap', 'number', '出生点到首层距离'],
        ['finishPad', 'number', '终点前留白'],
        ['gravity', 'number', '重力'],
        ['damping', 'number', '阻尼系数'],
        ['elasticity', 'number', '弹性系数'],
        ['timeLimit', 'number', '时间上限（秒）'],
        ['simSpeed', 'number', '模拟速度'],
        ['countdown', 'number', '倒计时（秒）'],
        ['lineupTime', 'number', '阵容公示（秒）'],
        ['endWait', 'number', '结果等待（秒）'],
        ['seed', 'number', '随机种子'],
        ['vectorScale', 'number', '矢量长度比例'],
      ];
      self.refs = [];
      defs.forEach((d) => {
        const key = d[0];
        const wrapEl = self.field(d[2], d[1], 'trk-' + key, self.track[key], (v) => {
          self.track[key] = d[1] === 'text' ? v : parseFloat(v);
          self.updateSummary();
        });
        wrap.appendChild(wrapEl);
        self.refs.push(key);
      });
    },

    renderRules() {
      const wrap = $('rules');
      wrap.innerHTML = '';
      const self = this;
      RULE_DEFS.forEach((r) => {
        const key = r[0];
        const lab = U.el('label', 'rule');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!self.track.rules[key];
        cb.addEventListener('change', () => {
          self.track.rules[key] = cb.checked;
          self.updateSummary();
        });
        lab.appendChild(cb);
        const txt = U.el('span', 'rule-txt');
        txt.appendChild(U.el('b', '', r[1]));
        txt.appendChild(U.el('i', '', r[2]));
        lab.appendChild(txt);
        wrap.appendChild(lab);
      });
      /* 反伤数值 */
      const dmgWrap = U.el('label', 'rule');
      const span = U.el('span', 'rule-txt');
      span.appendChild(U.el('b', '', '每次反伤数值'));
      span.appendChild(U.el('i', '', '砖块反噬给球的耐久损失'));
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.value = self.track.rules.contactDmg;
      inp.className = 'rule-num';
      inp.addEventListener('input', () => (self.track.rules.contactDmg = parseFloat(inp.value) || 0));
      dmgWrap.appendChild(span);
      dmgWrap.appendChild(inp);
      wrap.appendChild(dmgWrap);
    },

    updateSummary() {
      const t = this.track;
      const per = t.totalHp / Math.max(1, t.layers * t.bricksPerLayer);
      const last = per * Math.pow(t.hpGrowth, Math.max(0, t.layers - 1));
      const teams = {};
      this.balls.forEach((b) => { if (typeof b.team === 'number') teams[b.team] = (teams[b.team] || 0) + 1; });
      const teamCount = Object.keys(teams).length;
      let line =
        '预计：最上层单块 ' + U.fmt(per) + ' 血，最底层单块 ' + U.fmt(last) +
        ' 血，场地高约 ' + Math.round(t.topPad + t.layers * (t.brickH + t.brickGap) + t.finishPad) + ' 像素，' +
        this.ballCount + ' 球同场。';
      if (teamCount >= 2) {
        line += ' 组队模式：' + teamCount + ' 支队伍（' + Object.values(teams).join(' / ') + ' 球），同队同赛道合作，先抵达终点的队伍全队获胜。';
      } else if (teamCount === 1) {
        line += ' 提示：只有一支队选了队伍，组队需要至少两队才会生效。';
      }
      $('summary').textContent = line;
    },

    /* ---------- 预设 / 导入导出 ---------- */
    applyPreset(name) {
      const p = PRESETS[name];
      if (!p) return;
      this.track = JSON.parse(JSON.stringify(TRACK_DEFAULTS));
      this.track = deepMerge(this.track, p.track);
      if (p.balls && p.balls.length) {
        this.balls = p.balls.map((_, i) => JSON.parse(JSON.stringify(BALL_DEFAULTS[i % BALL_DEFAULTS.length])));
        this.syncBallCountUI();
      }
      this.renderBallSlots();
      this.renderTrackForm();
      this.renderRules();
      this.updateSummary();
    },

    savePreset() {
      const name = ($('preset-name').value || '').trim();
      if (!name) {
        alert('请先填写预设名称');
        return;
      }
      const store = JSON.parse(localStorage.getItem('bhm_presets') || '{}');
      store[name] = { track: this.track, balls: this.balls, cameraMode: this.cameraMode, record: this.record };
      localStorage.setItem('bhm_presets', JSON.stringify(store));
      this.refreshPresetOptions();
      $('preset-name').value = '';
      alert('预设「' + name + '」已保存到本机浏览器。');
    },

    refreshPresetOptions() {
      const sel = $('preset-select');
      const store = JSON.parse(localStorage.getItem('bhm_presets') || '{}');
      this._presetStore = store;
      sel.innerHTML = '';
      const ph = U.el('option', '', '— 选择预设 —');
      ph.value = '';
      sel.appendChild(ph);
      Object.keys(PRESETS).forEach((k) => {
        const o = U.el('option', '', '内置：' + k);
        o.value = 'builtin:' + k;
        sel.appendChild(o);
      });
      Object.keys(store).forEach((k) => {
        const o = U.el('option', '', '我的：' + k);
        o.value = 'mine:' + k;
        sel.appendChild(o);
      });
    },

    loadPreset(value) {
      if (!value) return;
      const kind = value.slice(0, value.indexOf(':'));
      const name = value.slice(value.indexOf(':') + 1);
      if (kind === 'builtin') {
        this.applyPreset(name);
        return;
      }
      const p = (this._presetStore || {})[name];
      if (!p) return;
      this.track = deepMerge(JSON.parse(JSON.stringify(TRACK_DEFAULTS)), p.track);
      if (Array.isArray(p.balls) && p.balls.length >= 2) {
        this.balls = JSON.parse(JSON.stringify(p.balls)).slice(0, 10);
        this.syncBallCountUI();
      }
      this.cameraMode = p.cameraMode || 'best';
      document.querySelectorAll('input[name=camera]').forEach((r) => (r.checked = r.value === this.cameraMode));
      this.record = !!p.record;
      $('opt-record').checked = this.record;
      $('record-note').style.display = this.record ? 'block' : 'none';
      this.renderBallSlots();
      this.renderTrackForm();
      this.renderRules();
      this.updateSummary();
    },

    exportConfig() {
      const data = {
        version: 1,
        track: this.track,
        balls: this.balls,
        cameraMode: this.cameraMode,
        record: this.record,
      };
      U.download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'ball-hit-mace-赛道配置-' + U.timestamp() + '.json');
    },

    importConfig(e) {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const self = this;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result));
          if (data.track) self.track = deepMerge(JSON.parse(JSON.stringify(TRACK_DEFAULTS)), data.track);
          if (Array.isArray(data.balls) && data.balls.length >= 2) {
            self.balls = data.balls.slice(0, 10);
            self.syncBallCountUI();
          }
          self.cameraMode = data.cameraMode || 'best';
          document.querySelectorAll('input[name=camera]').forEach((r) => (r.checked = r.value === self.cameraMode));
          self.record = !!data.record;
          $('opt-record').checked = self.record;
          $('record-note').style.display = self.record ? 'block' : 'none';
          self.renderBallSlots();
          self.renderTrackForm();
          self.renderRules();
          self.updateSummary();
          alert('配置已导入。');
        } catch (err) {
          alert('导入失败：JSON 解析错误（' + err.message + '）');
        }
        e.target.value = '';
      };
      reader.readAsText(f);
    },

    /* ---------- 随机 / 重置 ---------- */
    randomize() {
      const list = window.PluginManager.balls;
      this.balls.forEach((b) => {
        const p = list[Math.floor(Math.random() * list.length)];
        if (p) {
          b.pluginId = p.id;
          b.color = p.color || b.color;
          b.name = p.name;
        }
        b.dmg = Math.round(U.rand(8, 60));
        b.speed = Math.round(U.rand(200, 420));
        b.radius = Math.round(U.rand(10, 20));
        b.hp = Math.round(U.rand(60, 200));
        b.crit = Math.round(U.rand(0, 25));
      });
      this.track.layers = Math.round(U.rand(6, 16));
      this.track.bricksPerLayer = 1; /* 随机配置也保持整层一块 */
      this.track.totalHp = Math.round(U.rand(500, 30000));
      this.track.hpGrowth = Math.round(U.rand(90, 160)) / 100;
      this.track.gravity = Math.round(U.rand(0, 900));
      this.track.seed = Math.round(U.rand(1, 99999));
      RULE_DEFS.forEach((r) => {
        if (['ballDamage', 'ballCollision', 'combo', 'crit'].indexOf(r[0]) >= 0) return;
        this.track.rules[r[0]] = Math.random() < 0.4;
      });
      this.renderBallSlots();
      this.renderTrackForm();
      this.renderRules();
      this.updateSummary();
    },

    reset() {
      this.track = JSON.parse(JSON.stringify(TRACK_DEFAULTS));
      this.balls = JSON.parse(JSON.stringify(BALL_DEFAULTS));
      this.syncBallCountUI();
      this.renderBallSlots();
      this.renderTrackForm();
      this.renderRules();
      this.updateSummary();
    },

    /* ---------- 开赛 ---------- */
    sanitize() {
      const t = this.track;
      const num = (v, d) => {
        const n = parseFloat(v);
        return isFinite(n) ? n : d;
      };
      t.layers = Math.round(U.clamp(num(t.layers, 10), 1, 60));
      t.bricksPerLayer = Math.round(U.clamp(num(t.bricksPerLayer, 1), 1, 20));
      t.totalHp = U.clamp(num(t.totalHp, 1600), 1, 1e18);
      t.hpGrowth = U.clamp(num(t.hpGrowth, 1), 0.1, 5);
      t.brickH = U.clamp(num(t.brickH, 26), 8, 80);
      t.brickGap = U.clamp(num(t.brickGap, 8), 0, 60);
      t.trackW = U.clamp(num(t.trackW, 300), 120, 900);
      t.laneGap = U.clamp(num(t.laneGap, 70), 10, 400);
      t.topPad = U.clamp(num(t.topPad, 170), 40, 600);
      t.spawnGap = U.clamp(num(t.spawnGap, 60), 10, 600);
      t.finishPad = U.clamp(num(t.finishPad, 90), 20, 600);
      t.gravity = U.clamp(num(t.gravity, 620), 0, 4000);
      t.damping = U.clamp(num(t.damping, 1), 0.5, 1);
      t.elasticity = U.clamp(num(t.elasticity, 1), 0.2, 1.2);
      t.timeLimit = U.clamp(num(t.timeLimit, 180), 0, 3600);
      t.simSpeed = U.clamp(num(t.simSpeed, 1), 0.25, 8);
      t.countdown = U.clamp(num(t.countdown, 3), 0, 10);
      t.seed = Math.round(num(t.seed, 0));
      if (!t.trackName) t.trackName = '未命名赛道';
      t.rules.contactDmg = U.clamp(num(t.rules.contactDmg, 6), 0, 500);

      this.balls.forEach((b, i) => {
        b.dmg = U.clamp(num(b.dmg, 20), 0.0001, 1e15);
        b.speed = U.clamp(num(b.speed, 300), 40, 2000);
        b.radius = U.clamp(num(b.radius, 14), 5, 60);
        b.angle = U.clamp(num(b.angle, -90), -360, 360);
        b.hp = U.clamp(num(b.hp, 100), 1, 1e12);
        b.crit = U.clamp(num(b.crit, 8), 0, 100);
        b.skillPower = U.clamp(num(b.skillPower, 1), 0.1, 100);
        if (!b.name) b.name = '球 ' + (i + 1);
      });
    },

    startMatch() {
      this.sanitize();
      /* team（组队合作）优先于 track（同轨混战）：带 team 的球由引擎按队分配赛道 */
      const entries = this.balls.map((b, i) => {
        const e = {
          plugin: window.PluginManager.get(b.pluginId),
          track: typeof b.track === 'number' && isFinite(b.track) ? Math.floor(b.track) : i,
          cfg: {
            name: b.name,
            dmg: b.dmg,
            speed: b.speed,
            radius: b.radius,
            angle: b.angle,
            color: b.color,
            hp: b.hp,
            crit: (b.crit || 0) / 100,
            skillPower: b.skillPower,
          },
        };
        if (typeof b.team === 'number' && isFinite(b.team)) e.team = Math.max(0, Math.floor(b.team));
        return e;
      });
      const cfg = JSON.parse(JSON.stringify(this.track));
      cfg.rules.contactDmg = this.track.rules.contactDmg;
      const opts = { camera: this.cameraMode, record: this.record, sound: this.sound };
      /* 系统插件 onStart：可改 cfg / 增删 entries / 取消本场（返回 false） */
      try {
        const PM = window.PluginManager;
        if (PM && PM.systems.length && !PM.onStart(cfg, entries, opts)) {
          alert('有插件取消了本场比赛');
          return;
        }
      } catch (e) {
        console.warn('[ui] 插件 onStart 失败：', e);
      }
      this.lastCfg = cfg;
      this.lastEntries = entries;
      this.lastOpts = opts;
      window.BHM.Game.run(cfg, entries, opts);
    },

    /* ---------- 教程 ---------- */
    showTutorial() {
      const list = window.PluginManager.balls;
      let html = '<h2>使用教程</h2>';
      html += '<h3>一、玩法</h3><p>每个球在自己的赛道里从顶部出发，靠重力与反弹向下击穿砖块层。' +
        '<b>最先落到自己赛道最底部（终点线）的球获胜</b>，其余球被消灭。' +
        '若开启「砖块反伤」，球每次撞砖会掉耐久，耐久归零当场被消灭。</p>';

      html += '<h3>二、视角（空白处可切换）</h3><ul>' +
        '<li><b>固定视角</b>：镜头锁定场地中央，不自动跟随。</li>' +
        '<li><b>最好视角</b>：自动切到场上进度最快的球，实时跟随。</li>' +
        '<li><b>全部视角</b>：缩放到能一次看完所有赛道。</li>' +
        '<li><b>自由视角</b>：鼠标左键拖动平移、滚轮缩放（比赛中随时可用，一拖就切进来）。</li>' +
        '</ul><p>比赛中按 <kbd>V</kbd> 循环切换视角，<kbd>空格</kbd> 暂停，<kbd>F</kbd> 手动释放技能，<kbd>1/2/3</kbd> 调速。</p>';

      html += '<h3>三、大厅能自定义什么</h3><ul>' +
        '<li><b>参赛球数</b>：2 到 4 个球同场，每个球位单独选技能、改名字、伤害、速度、半径、发球角度、耐久、暴击率、技能强度、颜色。</li>' +
        '<li><b>赛道</b>：层级数、每层砖块数、砖块总血量、层间血量倍率、砖块高度与层间距、赛道宽度与间隔、顶部与终点留白。</li>' +
        '<li><b>物理</b>：重力（设 0 即无重力恒速模式）、阻尼、弹性、时间上限、模拟速度、倒计时、随机种子（同种子可复现同一局）。</li>' +
        '<li><b>规则开关</b>：砖块反伤与反伤数值、球球碰撞、连击、暴击、道具、砖块移动、砖块再生、受击缩小、受击加速、瞄准辅助、平局加时。</li>' +
        '<li><b>录制</b>：勾选后比赛开始即录制，结束后可导出视频文件。</li>' +
        '<li><b>预设</b>：内置 5 套模板，也可保存自己的配置到本机，或导出/导入 JSON 文件分享。</li>' +
        '</ul>';

      html += '<h3>四、自己加一个球（插件化）</h3><ol>' +
        '<li>复制 <code>ball/template_ball.js</code> 为 <code>ball/my_ball.js</code>，复制 <code>ball/template_ball.css</code> 为 <code>ball/my_ball.css</code>。</li>' +
        '<li>打开 <code>ball/my_ball.js</code>，把 <code>registerBall</code> 里的 <code>id</code> 改成 <code>my_ball</code>，改 <code>name</code>、<code>color</code>、<code>desc</code>、<code>skillName</code>、<code>skillInterval</code>。</li>' +
        '<li>在文件 <code>js/ball_registry.js</code> 里加一行：<code>{ id: \'my_ball\', name: \'我的球\', js: \'ball/my_ball.js\', css: \'ball/my_ball.css\' }</code></li>' +
        '<li>刷新网页，加载进度条会真实读取你的新文件，大厅球技能下拉里就会出现它。</li>' +
        '<li>想改行为就写钩子（<code>onCreate / onUpdate / damageScale / onHitBrick / onPierce / onSkill / onHitBall / onBrickBreak / onDrawBadge</code>），' +
        '<code>template_ball.js</code> 顶部有每个钩子的说明和 world 可用 API。</li>' +
        '</ol><p>改坏了不会拖垮整场比赛：引擎对每个插件调用都做了隔离，出错的球会被跳过并打印警告。</p>';

      html += '<h3>五、改界面样式</h3><p>大厅与比赛界面在 <code>css/main.css</code>，动画在 <code>css/animations.css</code>，' +
        '画面配色（米色底、砖块血条色阶）在 <code>js/renderer.js</code> 顶部的 <code>PAPER / INK / WHITE</code> 与 <code>js/utils.js</code> 的 <code>hpColor</code>。</p>';

      html += '<h3>六、当前已加载的球（' + list.length + ' 个）</h3><table class="tut-table"><tr><th>ID</th><th>名称</th><th>技能</th><th>间隔</th><th>说明</th></tr>';
      list.forEach((p) => {
        html += '<tr><td><code>' + U.esc(p.id) + '</code></td><td>' + U.esc(p.name) + '</td><td>' + U.esc(p.skillName || '-') +
          '</td><td>' + (p.skillInterval ? p.skillInterval + 's' : '被动') + '</td><td>' + U.esc(p.desc || '') + '</td></tr>';
      });
      html += '</table>';

      const errs = window.PluginManager.errors || [];
      if (errs.length) {
        html += '<h3>加载异常</h3><ul>';
        errs.forEach((e) => (html += '<li><code>' + U.esc(e.id) + '</code>：' + U.esc(e.reason) + '</li>'));
        html += '</ul>';
      }

      $('tutorial-body').innerHTML = html;
      $('tutorial-modal').classList.add('show');
    },
  };

  function deepMerge(base, over) {
    const out = JSON.parse(JSON.stringify(base));
    for (const k in over || {}) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && out[k] && typeof out[k] === 'object') {
        out[k] = deepMerge(out[k], over[k]);
      } else if (over[k] !== undefined) {
        out[k] = over[k];
      }
    }
    return out;
  }

  window.BHM = window.BHM || {};
  window.BHM.Lobby = Lobby;
})();
