/* ball_registry.js — 球插件清单
 * 想新增一个球：把文件放进 ball/ 目录，然后在这里加一行登记即可。
 * 网页加载时会逐条真实读取（进度条反映真实读取结果）。 */
window.BALL_REGISTRY = [
  { id: 'cube_ball',    name: '自立方',   js: 'ball/cube_ball.js',    css: 'ball/cube_ball.css' },
  { id: 'exponent_ball',name: '指数阶乘', js: 'ball/exponent_ball.js',css: 'ball/exponent_ball.css' },
  { id: 'frost_ball',   name: '冰霜球',   js: 'ball/frost_ball.js',   css: 'ball/frost_ball.css' },
  { id: 'thunder_ball', name: '雷暴球',   js: 'ball/thunder_ball.js', css: 'ball/thunder_ball.css' },
  { id: 'sticky_ball',  name: '黏黏球',   js: 'ball/sticky_ball.js',  css: 'ball/sticky_ball.css' },
  { id: 'bomb_ball',    name: '炸弹球',   js: 'ball/bomb_ball.js',    css: 'ball/bomb_ball.css' },
  { id: 'pierce_ball',  name: '穿透钻',   js: 'ball/pierce_ball.js',  css: 'ball/pierce_ball.css' },
  { id: 'split_ball',   name: '分裂球',   js: 'ball/split_ball.js',   css: 'ball/split_ball.css' },
  { id: 'rocket_ball',  name: '火箭球',   js: 'ball/rocket_ball.js',  css: 'ball/rocket_ball.css' },
  { id: 'vampire_ball', name: '吸血球',   js: 'ball/vampire_ball.js', css: 'ball/vampire_ball.css' },
  { id: 'ghost_ball',   name: '幽灵球',   js: 'ball/ghost_ball.js',   css: 'ball/ghost_ball.css' },
  { id: 'endless_ratio_ball',   name: '无尽比例',  js: 'ball/endless_ratio_ball.js',   css: 'ball/endless_ratio_ball.css' },
  { id: 'power_matrix_ball',    name: 'n^(n×n)',  js: 'ball/power_matrix_ball.js',    css: 'ball/power_matrix_ball.css' },
  { id: 'power_factorial_ball', name: 'n^(n×n!)', js: 'ball/power_factorial_ball.js', css: 'ball/power_factorial_ball.css' },
  { id: 'ice_ball',             name: '冰冰冰',   js: 'ball/ice_ball.js',             css: 'ball/ice_ball.css' },
  { id: 'template_ball',name: '自定义模板', js: 'ball/template_ball.js', css: 'ball/template_ball.css' }
];
