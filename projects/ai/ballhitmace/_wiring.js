/* 一次性接线补丁：把存档码模块接入页面、插件清单、大厅默认值与样式 */
'use strict';
const fs = require('fs');

let total = 0;
function patch(file, pairs) {
  let s = fs.readFileSync(file, 'utf8');
  for (const [oldS, newS, tag] of pairs) {
    const c = s.split(oldS).length - 1;
    if (c !== 1) { console.error('FAIL ' + file + ' :: ' + tag + ' match=' + c); process.exit(2); }
    s = s.replace(oldS, newS);
    total++;
    console.log('OK ' + file + ' :: ' + tag);
  }
  fs.writeFileSync(file, s, 'utf8');
}

/* 1. index.html — 引入核心模块（utils 之后，早于所有插件） */
patch('index.html', [[
  '<script src="js/utils.js"></script>',
  '<script src="js/utils.js"></script>\n<script src="js/savecode.js"></script>',
  'script-tag',
]]);

/* 2. 插件清单 — 登记存档码面板 */
patch('plugins/plugin_registry.js', [[
  "  { id: 'ext_pixel',      name: '像素扩展',   js: 'plugins/ext_pixel.js' },\n",
  "  { id: 'ext_pixel',      name: '像素扩展',   js: 'plugins/ext_pixel.js' },\n" +
  "  { id: 'ext_savecode',   name: '存档码',     js: 'plugins/ext_savecode.js' },\n",
  'registry',
]]);

/* 3. 大厅默认值与表单 — 矢量长度比例随配置一起保存 */
patch('js/ui.js', [
  [
    "    endWait: 3,\n    seed: 0,",
    "    endWait: 3,\n    seed: 0,\n    /* 矢量长度比例（顶栏滑杆 2~30），一并进存档码 */\n    vectorScale: 9,",
    'track-default',
  ],
  [
    "        ['seed', 'number', '随机种子'],",
    "        ['seed', 'number', '随机种子'],\n        ['vectorScale', 'number', '矢量长度比例'],",
    'track-form',
  ],
]);

/* 4. 启动流程 — 带 ?SVW= 进页面时自动载入 */
patch('js/boot.js', [
  [
    "            window.BHM.Lobby.init();\n            window.BHM.Lobby.refreshPresetOptions();",
    "            window.BHM.Lobby.init();\n" +
    "            window.BHM.Lobby.refreshPresetOptions();\n" +
    "            /* 链接里带 ?SVW= 存档码时自动恢复整套配置 */\n" +
    "            const SC = window.BHM.SaveCode;\n" +
    "            if (SC) {\n" +
    "              const hit = SC.consumeUrl();\n" +
    "              if (hit && hit.ok) {\n" +
    "                SC.applyToLobby(window.BHM.Lobby, hit.state);\n" +
    "                const st = hit.state;\n" +
    "                SC._loadedMsg = (st.track.trackName || '未命名赛道') + ' · ' +\n" +
    "                  st.balls.length + ' 球 · 种子 ' + st.track.seed;\n" +
    "                console.log('[boot] 已应用存档码：' + SC._loadedMsg);\n" +
    "              } else if (SC._urlError) {\n" +
    "                console.warn('[boot] 存档码未能载入：' + SC._urlError);\n" +
    "              }\n" +
    "            }",
    'boot-apply',
  ],
]);

/* 5. 样式 — 存档码面板的输入框与战绩表 */
patch('css/main.css', [
  [
    ".check i { font-style: normal; font-size: 12px; color: var(--ink-soft); }",
    ".check i { font-style: normal; font-size: 12px; color: var(--ink-soft); }\n" +
    "\n" +
    "/* 存档码面板 */\n" +
    "#svw-out, #svw-in {\n" +
    "  width: 100%;\n" +
    "  box-sizing: border-box;\n" +
    "  font-family: ui-monospace, Consolas, monospace;\n" +
    "  font-size: 12px;\n" +
    "  line-height: 1.5;\n" +
    "  padding: 8px 10px;\n" +
    "  border: 1px solid var(--line);\n" +
    "  border-radius: 8px;\n" +
    "  background: #fffdf8;\n" +
    "  color: var(--ink);\n" +
    "  resize: vertical;\n" +
    "  word-break: break-all;\n" +
    "}\n" +
    "#svw-out { background: #f6f3ec; color: var(--ink-soft); }\n" +
    "#svw-out:focus, #svw-in:focus { outline: 2px solid var(--gold); border-color: var(--gold-deep); }\n" +
    ".svw-ok { color: #2f7d32; }\n" +
    ".svw-err { color: var(--danger); }\n" +
    ".svw-history { margin-top: 12px; display: flex; flex-direction: column; gap: 6px; }\n" +
    ".svw-table { width: 100%; border-collapse: collapse; font-size: 12px; }\n" +
    ".svw-table th, .svw-table td {\n" +
    "  text-align: left;\n" +
    "  padding: 5px 8px;\n" +
    "  border-bottom: 1px solid var(--line);\n" +
    "  white-space: nowrap;\n" +
    "}\n" +
    ".svw-table th { color: var(--ink-soft); font-weight: 600; background: #faf8f2; }",
    'css',
  ],
]);

console.log('done, patched ' + total);
