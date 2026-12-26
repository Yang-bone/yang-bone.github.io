/* plugin_registry.js — 系统插件清单
 * 与球插件清单（js/ball_registry.js）同一套机制：想新增一个系统插件，
 * 把文件放进 plugins/ 目录，然后在这里加一行登记，刷新即被真实读取。
 *
 * 系统插件能做什么（详见任意一个示例插件顶部注释）：
 *   onBoot(pm)            加载完成后拿到全局 API，可增删改球插件
 *   onLobby(root, Lobby, pm) 往大厅注入自定义区块（按钮、表单、开关）
 *   onStart(cfg, entries, opts, pm) 赛前改配置/加球/删球；返回 false 取消本场
 *   introDuration         声明开场画面时长（秒），world 会先进入 intro 阶段
 *   onUpdate(world, dt, pm) 每帧逻辑（比赛阶段调用）
 *   onIntro(world, ctx, view, pm) 画开场画面
 *   onOverlay(world, ctx, view, pm) 画屏幕覆盖层（HUD 之外的自定义 UI）
 *   drawScene(ctx, world, camera, renderer) 整体接管画风（像素/代码扩展）
 *   onFinish(result, pm)  结算时回调（result: {winner, losers, reason, world}）
 */
window.SYSTEM_REGISTRY = [
  { id: 'sample_intro',   name: '开场动画',   js: 'plugins/sample_intro.js' },
  { id: 'sample_duo',     name: '同赛道双球', js: 'plugins/sample_duo.js' },
  { id: 'sample_lobby',   name: '大厅工具箱', js: 'plugins/sample_lobby.js' },
  { id: 'ext_flashlight', name: '手电筒扩展', js: 'plugins/ext_flashlight.js' },
  { id: 'ext_code',       name: '代码扩展',   js: 'plugins/ext_code.js' },
  { id: 'ext_pixel',      name: '像素扩展',   js: 'plugins/ext_pixel.js' },
  { id: 'ext_savecode',   name: '存档码',     js: 'plugins/ext_savecode.js' },
];
