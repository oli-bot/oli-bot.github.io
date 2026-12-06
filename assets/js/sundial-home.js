(() => {
  'use strict';
  const model = Sundial;
  const by = id => document.getElementById(id);
  const svg = (name, attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg',name);
    Object.entries(attrs).forEach(([k,v]) => el.setAttribute(k,v));
    return el;
  };
  const dial = by('dial'), range = by('time-range'), chart = by('river-svg');
  const point = (time,r) => {
    const a = model.angle(time)*Math.PI/180;
    return [112+Math.cos(a)*r,107+Math.sin(a)*r];
  };
  const arc = (start,end,r) => {
    if(start===end) return '';
    const a = point(start,r), b = point(end,r);
    return 'M'+a.join(' ')+' A'+r+' '+r+' 0 '+(model.angle(end)-model.angle(start)>180?1:0)+' 1 '+b.join(' ');
  };
  by('track').setAttribute('d',arc(model.min,model.max,86));
  for(let i=0;i<=48;i++){
    const t = model.min+i*15, major=i%4===0;
    const a=point(t,major?91:92), b=point(t,major?96:94.5);
    by('ticks').append(svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:major?'#7e917a':'#aebba8','stroke-width':major?1.05:.75}));
  }
  const colors={code:'#77958b',design:'#a5ad79',read:'#b69a76',empty:'#d6e0d0'};
  const labels={code:'开发',design:'设计',read:'阅读',empty:'无记录'};
  const bars=[];
  for(let i=0;i<48;i++){
    const s = model.at(model.min+i*15);
    const h=s ? 12+((i*23+i*i*7)%27) : 3;
    const rect=svg('rect',{x:i*10+1,y:40-h,width:8,height:h,rx:1.25,fill:colors[s?.kind || 'empty']});
    by('river-bars').append(rect);
    bars.push(rect);
  }
  let time = 885, activePointer = null;
  function render(value){
    time=model.snap(value);
    const label=model.clock(time), session=model.at(time);
    range.value=String(time);
    range.setAttribute('aria-valuetext',label);
    dial.setAttribute('aria-valuenow',time);
    dial.setAttribute('aria-valuetext',label);
    by('dial-clock').textContent=label;
    by('elapsed').setAttribute('d',arc(model.min,time,86));
    const [hx,hy]=point(time,82);
    Object.entries({x2:hx,y2:hy}).forEach(([k,v])=>by('hand').setAttribute(k,v));
    Object.entries({cx:hx,cy:hy}).forEach(([k,v])=>by('hand-dot').setAttribute(k,v));
    const index=(time-model.min)/model.step;
    const marker= Math.min(479,Math.max(1,index*10));
    by('river-marker').setAttribute('x1',marker);
    by('river-marker').setAttribute('x2',marker);
    bars.forEach((b,i) => b.setAttribute('opacity',i>index?'.53':'1'));
    by('record-dot').style.background=colors[session?.kind || 'empty'];
    const next=[labels[session?.kind || 'empty'],session?model.clock(session.start)+'–'+model.clock(session.end):label,session?.title || '这段时间没有记录',session?.text || '时间轴在没有采集的时段保留空白，不推断你做过什么。'];
    ['record-kind','record-window','record-title','record-text'].forEach((id,i)=>{
      const e=by(id); if(e.textContent!==next[i])e.textContent=next[i];
    });
  }
  function drag(event){
    const matrix=dial.getScreenCTM();
    if(!matrix)return;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    if(Math.hypot(p.x-112,p.y-107)<12)return;
    render(model.fromPoint(p.x-112,p.y-107));
  }
  dial.addEventListener('pointerdown', e=>{
    if(activePointer!==null || e.button!==0)return;
    e.preventDefault();
    activePointer=e.pointerId;dial.setPointerCapture(e.pointerId);drag(e);
  });
  dial.addEventListener('pointermove',e=>{if(activePointer===e.pointerId)drag(e);});
  ['pointerup','pointercancel','lostpointercapture'].forEach(event=>dial.addEventListener(event,e=>{if(activePointer===e.pointerId)activePointer=null;}));
  dial.addEventListener('keydown',e=>{
    const values={ArrowLeft:time-15,ArrowDown:time-15,ArrowRight:time+15,ArrowUp:time+15,Home:model.min,End:model.max};
    if(!Object.hasOwn(values,e.key))return;
    e.preventDefault();render(values[e.key]);
  });
  range.addEventListener('input',()=>render(Number(range.value)));
  chart.addEventListener('click',e=>{
    const r=chart.getBoundingClientRect();
    render(model.min+(e.clientX-r.left)/r.width*(model.max-model.min));
  });
  render(time);
})();
