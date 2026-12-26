/* boot.js — 启动流程
 * 1. 逐个真实读取 ball/ 下的球插件（进度条反映真实结果）
 * 2. 初始化大厅 UI
 * 3. 释放界面 */
(function () {
  const Boot = {
    async init() {
      const loader = document.getElementById('loader');
      const fill = document.getElementById('progress-fill');
      const status = document.getElementById('loading-status');
      const errBox = document.getElementById('loading-errors');

      try {
        if (window.PluginManager && PluginManager.loadAll) {
          await PluginManager.loadAll((pct, name) => {
            fill.style.width = pct + '%';
            status.textContent = '正在读取模块：' + name + '（' + pct + '%）';
          });
        }
        const n = (window.PluginManager && window.PluginManager.balls.length) || 0;
        status.textContent = '读取完成，共载入 ' + n + ' 个球插件';
        const errs = (window.PluginManager && window.PluginManager.errors) || [];
        if (errs.length) {
          errBox.textContent = '以下插件读取失败（不影响其余比赛）：' + errs.map((e) => e.id + ' · ' + e.reason).join('，');
          errBox.style.display = 'block';
        }
      } catch (err) {
        status.textContent = '插件加载异常，核心比赛仍可使用';
        status.classList.add('error');
        console.warn('[boot] 插件加载异常：', err);
      } finally {
        try {
          if (window.BHM && window.BHM.Lobby) {
            window.BHM.Lobby.init();
            window.BHM.Lobby.refreshPresetOptions();
            /* 链接里带 ?SVW= 存档码时自动恢复整套配置 */
            const SC = window.BHM.SaveCode;
            if (SC) {
              const hit = SC.consumeUrl();
              if (hit && hit.ok) {
                SC.applyToLobby(window.BHM.Lobby, hit.state);
                const st = hit.state;
                SC._loadedMsg = (st.track.trackName || '未命名赛道') + ' · ' +
                  st.balls.length + ' 球 · 种子 ' + st.track.seed;
                console.log('[boot] 已应用存档码：' + SC._loadedMsg);
              } else if (SC._urlError) {
                console.warn('[boot] 存档码未能载入：' + SC._urlError);
              }
            }
          }
        } catch (e) {
          console.error('[boot] 大厅初始化失败：', e);
        }
        setTimeout(() => {
          loader.classList.add('hide');
          setTimeout(() => (loader.style.display = 'none'), 420);
        }, 260);
      }
    },
  };

  window.addEventListener('load', () => Boot.init());
})();
