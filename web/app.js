const $ = (s) => document.querySelector(s);
const metricConfig = [
  ['◌', 'Active stations', (d) => `${d.summary.stations}`, (d) => `${d.summary.healthy} healthy · ${d.summary.attention} need attention`],
  ['◉', 'Open anomalies', (d) => `${d.summary.anomalies}`, () => '1 critical · 1 high · 1 medium'],
  ['⌁', 'Temperature', (d) => `${d.readings.temperature}°`, () => 'Network median · rising'],
  ['◒', 'Pressure', (d) => `${d.readings.pressure}`, () => 'hPa · nominal range'],
  ['◌', 'Humidity', (d) => `${d.readings.humidity}%`, () => 'RH · network median'],
];

function drawChart(series) {
  const svg = $('#chart'); const w = 760, h = 250, pad = {l: 28, r: 10, t: 12, b: 25};
  const x = i => pad.l + i * (w - pad.l - pad.r) / (series.length - 1);
  const path = (key, min, max) => series.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${(pad.t + (max-p[key])/(max-min)*(h-pad.t-pad.b)).toFixed(1)}`).join(' ');
  let html = [0,1,2,3].map(i => `<line class="chart-grid" x1="${pad.l}" x2="${w-pad.r}" y1="${pad.t+i*65}" y2="${pad.t+i*65}"/>`).join('');
  html += `<path class="line-temp" d="${path('temperature',26,40)}"/><path class="line-press" d="${path('pressure',1003,1011)}"/><path class="line-humid" d="${path('humidity',55,75)}"/>`;
  [['temperature','temp',26,40],['pressure','press',1003,1011],['humidity','humid',55,75]].forEach(([key,cls,min,max]) => { const p=series.at(-1); const cy=pad.t+(max-p[key])/(max-min)*(h-pad.t-pad.b); html += `<circle class="dot" fill="${cls==='temp'?'#e96c67':cls==='press'?'#4a7ded':'#0ca995'}" cx="${x(series.length-1)}" cy="${cy}" r="4"/>`; });
  [0,6,12,18,23].forEach(i => html += `<text class="axis" x="${x(i)}" y="244" text-anchor="middle">${series[i].time}</text>`);
  svg.innerHTML = html;
}
function render(d) {
  $('#metrics').innerHTML = metricConfig.map(([icon,label,value,note]) => `<article class="metric"><div class="metric-label"><span class="metric-icon">${icon}</span>${label}</div><div class="value">${value(d)}</div><small class="${label==='Open anomalies'?'negative':''}">${note(d)}</small></article>`).join('');
  drawChart(d.series);
  const inv=d.investigation;
  $('#insights').innerHTML=`<div class="status-row"><div><p class="station-code">INVESTIGATING · ${inv.station}</p><h2>${inv.classification}</h2></div><span class="badge">${inv.fault}</span></div><h3 class="fault">${inv.fault}</h3><p class="reason">${inv.reason}</p><div class="score-row"><div>ANOMALY SEVERITY<strong>${inv.severity}<small>/100</small></strong></div><div>MODEL CONFIDENCE<strong>${inv.confidence}<small>%</small></strong></div></div><p class="contrib-title">EXPLAINABLE AI · TOP SIGNALS</p>${inv.contributions.map(c=>`<div class="bar-line ${c.value<0?'positive':''}"><span>${c.label}</span><div class="bar"><i style="width:${Math.abs(c.value)}%"></i></div><b>${c.value>0?'+':''}${c.value}%</b></div>`).join('')}<div class="maint">⚑ &nbsp;<b>Maintenance:</b> ${inv.maintenance}</div>`;
  $('#stations').innerHTML=d.stations.map(s=>`<article class="station ${s.status}"><div class="station-top"><span>${s.id}</span><span><i class="status-dot"></i>${s.status}</span></div><h3>${s.name}</h3><p>${s.last_seen} · AWS telemetry</p><div class="health-row"><span>HEALTH SCORE</span><strong>${s.health}%</strong></div><div class="health-bar"><i style="width:${s.health}%"></i></div><p class="fault-text">${s.anomaly==='—'?'No anomaly detected':s.anomaly}</p></article>`).join('');
  $('#alert-list').innerHTML=d.alerts.map(a=>`<div class="alert"><i></i><span class="alert-code">${a.station}<br>${a.time}</span><div><strong>${a.title}</strong><p>${a.detail}</p></div><span class="severity ${a.severity}">${a.severity.toUpperCase()}</span></div>`).join('');
}
async function load(showToast=false){try{const r=await fetch('/api/dashboard');const d=await r.json();render(d);if(showToast){const t=$('#toast');t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2500)}}catch(e){console.error(e)}}
$('#refresh').addEventListener('click',()=>load(true)); load(); setInterval(load, 30000);
