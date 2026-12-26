/* plugin_manager.js — 插件加载器与插件运行时
 * 万物皆插件：本文件同时管理两类插件。
 *   1) 球插件（ball/xxx_ball.js）：PluginManager.registerBall(def) 自注册，
 *      提供单个球的技能钩子（onCreate/onUpdate/onSkill/...）。
 *   2) 系统插件（plugins/xxx.js）：PluginManager.registerSystem(def) 自注册，
 *      可以改大厅 GUI、改赛前配置、加开场画面、每帧逻辑、画覆盖层、
 *      以及增删改任意球（addBall/removeBall/patchBall）。
 * 加载真实读取每个文件，onload 成功才计入进度，失败会明确报告；
 * 所有插件钩子调用都被隔离，单个插件抛错只跳过它自己。 */
(function () {
  const PM = {
    balls: [],
    systems: [],
    errors: [],
    config: {},

    /* ---------------- 球插件 ---------------- */
    registerBall(def) {
      if (!def || !def.id) {
        console.warn('[PluginManager] 忽略无效球插件：', def);
        return;
      }
      if (this.balls.some((b) => b.id === def.id)) {
        console.warn('[PluginManager] 重复球 id 已忽略：' + def.id);
        return;
      }
      this.balls.push(def);
    },

    /* 系统插件运行时 API：增删改球 */
    addBall(def) {
      this.registerBall(def);
    },
    removeBall(id) {
      this.balls = this.balls.filter((b) => b.id !== id);
    },
    patchBall(id, patch) {
      const b = this.get(id);
      if (b && patch) Object.assign(b, patch);
      return !!b;
    },

    /* ---------------- 系统插件 ---------------- */
    registerSystem(def) {
      if (!def || !def.id) {
        console.warn('[PluginManager] 忽略无效系统插件：', def);
        return;
      }
      if (this.systems.some((s) => s.id === def.id)) {
        console.warn('[PluginManager] 重复系统插件 id 已忽略：' + def.id);
        return;
      }
      this.systems.push(def);
    },

    has(hook) {
      return this.systems.some((s) => typeof s[hook] === 'function');
    },

    /* 依次调用所有系统插件的某个钩子；单个插件出错只跳过该插件。
       onStart 特殊：任一插件返回 false 即中止（返回 false）。 */
    call(hook, a, b, c, d) {
      const results = [];
      for (const s of this.systems) {
        const fn = s[hook];
        if (typeof fn !== 'function') continue;
        try {
          results.push(fn.call(s, a, b, c, d));
        } catch (err) {
          console.warn('[系统插件 ' + s.id + '.' + hook + '] 已跳过：', err && err.message ? err.message : err);
        }
      }
      return results;
    },

    /* 便捷分发：返回 false 表示有插件要求中止 */
    onStart(cfg, entries, opts) {
      if (!this.systems.length) return true;
      for (const s of this.systems) {
        if (typeof s.onStart !== 'function') continue;
        try {
          if (s.onStart(cfg, entries, opts, this) === false) {
            console.warn('[系统插件 ' + s.id + '] 取消了本场比赛');
            return false;
          }
        } catch (err) {
          console.warn('[系统插件 ' + s.id + '.onStart] 已跳过：', err && err.message ? err.message : err);
        }
      }
      return true;
    },

    /* 赛前开场长度：取所有系统插件声明的最大值（数字或函数） */
    introLength(world) {
      let n = 0;
      for (const s of this.systems) {
        const d = typeof s.introDuration === 'function' ? s.introDuration(world) : s.introDuration;
        if (typeof d === 'number' && isFinite(d) && d > n) n = d;
      }
      return n;
    },

    /* 大厅初始化：让系统插件往大厅注入自己的 GUI 区块 */
    initLobby(root, Lobby) {
      const withGui = this.systems.filter((s) => typeof s.onLobby === 'function');
      if (!withGui.length) return false;
      for (const s of withGui) {
        try {
          s.onLobby(root, Lobby, this);
        } catch (err) {
          console.warn('[系统插件 ' + s.id + '.onLobby] 已跳过：', err && err.message ? err.message : err);
        }
      }
      return true;
    },

    async loadConfig() {
      try {
        const res = await fetch('config/settings.json', { cache: 'no-store' });
        if (res.ok) this.config = await res.json();
      } catch (e) {
        /* file:// 下 fetch 不可用，使用内置默认值，不算错误 */
        this.config = {};
      }
    },

    /* 逐个真实加载 js + css；单个失败不阻塞其余。先球插件后系统插件，
       系统插件加载时可以立即 addBall/removeBall/patchBall 改球清单。 */
    async loadAll(onProgress) {
      await this.loadConfig();
      const ballMods = window.BALL_REGISTRY || [];
      const sysMods = window.SYSTEM_REGISTRY || [];
      const total = ballMods.length + sysMods.length;
      let done = 0;
      const loadOne = async (mod, kind) => {
        const before = kind === 'ball' ? this.balls.length : this.systems.length;
        try {
          if (mod.css) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = mod.css;
            document.head.appendChild(link);
          }
          if (mod.js) {
            await new Promise((resolve, reject) => {
              const s = document.createElement('script');
              s.src = mod.js;
              s.onload = resolve;
              s.onerror = () => reject(new Error('脚本读取失败'));
              document.head.appendChild(s);
            });
          }
          const now = kind === 'ball' ? this.balls.length : this.systems.length;
          if (now === before) {
            this.errors.push({ id: mod.id, reason: kind === 'ball' ? '未调用 registerBall 注册' : '未调用 registerSystem 注册' });
          }
        } catch (err) {
          this.errors.push({ id: mod.id, reason: err.message });
        }
        done++;
        if (onProgress) onProgress(Math.round((done / Math.max(1, total)) * 100), mod.name || mod.id);
      };
      for (const mod of ballMods) await loadOne(mod, 'ball');
      for (const mod of sysMods) await loadOne(mod, 'system');
      this.call('onBoot', this);
      return this.balls;
    },

    get(id) {
      return this.balls.find((b) => b.id === id) || null;
    },
    getSystem(id) {
      return this.systems.find((s) => s.id === id) || null;
    },
  };

  window.PluginManager = PM;
  window.BHM = window.BHM || {};
  window.BHM.Plugins = PM;
})();
