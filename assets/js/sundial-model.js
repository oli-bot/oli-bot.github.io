const Sundial = (() => {
  const min = 480, max = 1200, step = 15;
  const sessions = [
    [480, 540, 'read', '晨间回顾', '整理昨天的笔记，列出今日要推进的两件事。'],
    [540, 660, 'code', '实现采集去重', '调整采集间隔，检查同一窗口切换时的重复记录。'],
    [660, 705, 'read', '阅读技术资料', '整理系统级 OCR 的实现思路。'],
    [780, 825, 'read', '读一份设计笔记', '记录时间轴的标注与留白参考。'],
    [825, 960, 'design', '打磨首页时间视图', '统一晷面刻度、活动色与记录面板。'],
    [960, 1065, 'code', '联调时间选择', '验证晷面、时间河和记录面板使用同一个时间值。'],
    [1110, 1170, 'design', '整理设计稿', '留下两张方案对比图，供下次迭代。'],
  ].map(([start, end, kind, title, text]) => ({start, end, kind, title, text}));
  const snap = t => Math.max(min, Math.min(max, Math.round(t / step) * step));
  const angle = t => 135 + (t-min)/(max-min)*270;
  const clock = t => [Math.floor(t/60), t%60].map(n => String(n).padStart(2,'0')).join(':');
  const at = t => sessions.find(s => t >= s.start && t < s.end) || null;
  function fromPoint(x,y) {
    let a = (Math.atan2(y,x)*180/Math.PI+360)%360;
    if (a > 45 && a < 135) return a-45 < 135-a ? max : min;
    if (a <= 45) a += 360;
    return snap(min+(a-135)/270*(max-min));
  }
  return {min,max,step,sessions,snap,angle,clock,at,fromPoint};
})();
if(typeof module!=='undefined') module.exports = Sundial;
