// Line pickup estimates are advisory; a list view does not include duty-level details.
state.lineSchedule ??= [];
state.lineRate ??= '';
state.lineOffers ??= true;
state.lineHideConflicts ??= false;
const fileInput = $('#schedule-file'), rateInput = $('#hourly-rate'), offerInput = $('#include-offers'), hideInput = $('#hide-conflicts'), scheduleInfo = $('#schedule-info');
rateInput.value = state.lineRate; offerInput.checked = state.lineOffers; hideInput.checked = state.lineHideConflicts;

function parseCalendarDate(raw) {
  const m = String(raw || '').match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?/);
  return m ? +new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : NaN;
}
function parseSchedule(text) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  return [...unfolded.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)\r?\nEND:VEVENT/g)].map(match => {
    const lines = match[1].split(/\r?\n/);
    const get = name => lines.find(x => x.startsWith(name + ':') || x.startsWith(name + ';'))?.split(/:(.*)/s)[1] || '';
    const start = parseCalendarDate(get('DTSTART')), end = parseCalendarDate(get('DTEND'));
    const summary = get('SUMMARY').replace(/\\,/g, ',');
    return Number.isFinite(start) && Number.isFinite(end) && end > start ? {start, end, summary} : null;
  }).filter(Boolean).sort((a,b) => a.start-b.start);
}
function scheduleStatus() {
  scheduleInfo.textContent = state.lineSchedule.length ? `${state.lineSchedule.length} timed schedule events imported. All-day entries are ignored. Import adjacent months for a fuller picture.` : 'No timed schedule events imported. Import an ICS file to screen pairing conflicts.';
}
fileInput.addEventListener('change', async () => {
  if (!fileInput.files[0]) return;
  try { const events = parseSchedule(await fileInput.files[0].text()); if (!events.length) { scheduleInfo.textContent='No timed events found in this file; the previous schedule was kept.'; return; } state.lineSchedule=events; state.openMonth=monthKey(new Date(events[0].start)); scheduleStatus(); save(); renderOpenTime(); }
  catch { scheduleInfo.textContent='Could not read the calendar file; the previous schedule was kept.'; }
});

const oldParseOpenTime = parseOpenTime;
parseOpenTime = function(input) {
  const parsed = oldParseOpenTime(input), rows = input.split(/\r?\n/).filter(x=>x.trim());
  const headerRow = rows.find(row=>splitRow(row).some(c=>norm(c)==='pairing'));
  if (!headerRow) return parsed;
  const header=splitRow(headerRow).map(norm), extra=new Map();
  for (const row of rows.slice(rows.indexOf(headerRow)+1)) {
    const cells=splitRow(row), field=n=>cells[header.indexOf(n)]?.trim() || '', report=parseDT(field('report'));
    if (!report) continue;
    const comment=field('comments'), percent=(comment.match(/(?:auto\s+)?incentive\s*(150|200)\s*%/i)||comment.match(/\b(150|200)\s*%\s*(?:pay|incentive)/i))?.[1];
    const cash=comment.match(/\$\s*(\d+(?:\.\d{1,2})?)\b/);
    const release=parseDT(field('release'));
    extra.set(field('pairing')+'|'+(+report)+'|'+(+release), {block:field('block'),blockMins:mins(field('block')),premiumPercent:percent?Number(percent):100,offer:cash?Number(cash[1]):0,comment});
  }
  return parsed.map(p=>Object.assign(p,extra.get(p.pairing+'|'+p.report+'|'+p.release)||{}));
};
function checkPairing(p) {
  const reasons=[];
  for (const e of state.lineSchedule) {
    if (p.report < e.end && p.release > e.start) reasons.push(`Overlaps ${e.summary}`);
    else if (p.report >= e.end && p.report-e.end < 10*3600000) reasons.push(`Less than 10h after ${e.summary}`);
    else if (e.start >= p.release && e.start-p.release < 10*3600000) reasons.push(`Less than 10h before ${e.summary}`);
  }
  return [...new Set(reasons)];
}
function payMultiplier(p) { return (p.premiumPercent || 100) / 100; }
function estimatedPay(p) { const rate=Number(rateInput.value)||0; return p.creditMins/60*payMultiplier(p)*rate+(offerInput.checked?(p.offer||0):0); }
// Lay awarded trips above open-time bars within each week of the same calendar.
renderOpenCalendar=function(list,month) {
  const first=new Date(month.getFullYear(),month.getMonth(),1),last=new Date(month.getFullYear(),month.getMonth()+1,0),cursor=new Date(first);
  cursor.setDate(cursor.getDate()-cursor.getDay()); let html='';
  while(cursor<=last){
    const weekStart=dayKey(cursor), endDate=new Date(cursor);endDate.setDate(endDate.getDate()+6);const weekEnd=dayKey(endDate);
    const awarded=state.lineSchedule.map(e=>({start:dayKey(new Date(e.start)),end:dayKey(new Date(e.end-1)),title:e.summary,detail:`Report ${fmtDate(e.start)} · Release ${fmtDate(e.end)}`,type:'awarded'}));
    const available=list.map(p=>({start:p.reportDay,end:p.releaseDay,title:`${p.dom} ${p.position} ${p.pairing}`,detail:`${fmtDate(p.report)} – ${fmtDate(p.release)} · Credit ${p.credit} · Block ${p.block||'unknown'}${p.incentive?' · '+p.incentive:''}`,type:p.incentive?'incentive':'available'}));
    const lanes=[], bars=[];
    for(const item of [...awarded,...available]){
      if(item.start>weekEnd||item.end<weekStart)continue;
      const s=Math.round((dateFromKey(item.start<weekStart?weekStart:item.start)-dateFromKey(weekStart))/86400000)+1;
      const e=Math.round((dateFromKey(item.end>weekEnd?weekEnd:item.end)-dateFromKey(weekStart))/86400000)+2;
      let lane=lanes.findIndex(x=>s>=x.end && (item.type==='awarded'?x.type==='awarded':x.type!=='awarded'));
      // Keep the reserved schedule lanes above all available-trip lanes.
      if(lane<0){lane=lanes.length;lanes.push({end:e,type:item.type==='awarded'?'awarded':'available'});}else lanes[lane].end=e;
      bars.push({item,s,e,lane});
    }
    const cells=Array.from({length:7},(_,i)=>{const d=new Date(cursor);d.setDate(d.getDate()+i);const day=dayKey(d),reserve=state.schedule[day.slice(0,7)]?.includes(Number(day.slice(-2)));return `<div class="ot-day${d<first||d>last?' outside':''}${reserve?' reserve-day':''}" style="grid-column:${i+1}">${d.getDate()}${reserve?'<span class="reserve-marker">Reserve</span>':''}</div>`}).join('');
    html+=`<div class="ot-week" style="min-height:${Math.max(118,30+lanes.length*28)}px">${cells}${bars.map(({item,s,e,lane})=>`<div tabindex="0" class="ot-bar ${item.type}" style="grid-column:${s}/${e};grid-row:${lane+2}" aria-label="${esc((item.type==='awarded'?'Your schedule: ':'Available: ')+item.title+', '+item.detail)}">${esc(item.title)}<span class="ot-tooltip"><strong>${esc(item.title)}</strong><br>${esc(item.detail)}</span></div>`).join('')}</div>`;
    cursor.setDate(cursor.getDate()+7);
  }
  els.openCalendar.innerHTML=html;
};
function renderLineResults() {
  if (!state.openTime.length) return;
  const hasRate=Number(rateInput.value)>0;
  let list=matching().filter(p=>!hideInput.checked || !checkPairing(p).length);
  const sort=els.openSort.value;
  if (sort==='pay' || sort==='pay-block') list.sort((a,b)=>{
    const metric=p=>{const total=hasRate?estimatedPay(p):p.creditMins/60*payMultiplier(p);return sort==='pay-block'?(p.blockMins?total/(p.blockMins/60):-1):total};
    return metric(b)-metric(a);
  });
  else list.sort((a,b)=>sort==='tafb-short'?a.tafbMins-b.tafbMins:sort==='tafb-long'?b.tafbMins-a.tafbMins:sort==='report'?a.report-b.report:b.creditMins-a.creditMins);
  els.openSummary.textContent=`${list.length} of ${state.openTime.length} pairings match your filters. Screened against ${state.lineSchedule.length} imported events.`;
  if (currentOpenMonth()) renderOpenCalendar(list,dateFromKey(currentOpenMonth()+'-01'));
  els.openList.innerHTML=list.length?list.map(p=>{
    const conflicts=checkPairing(p), total=estimatedPay(p), block=p.blockMins/60, credit=p.creditMins/60*payMultiplier(p);
    const pay=hasRate?`$${total.toFixed(2)} estimated${block?` · $${(total/block).toFixed(2)} / block hr`:''}`:`${credit.toFixed(2)} adjusted credit hours${block?` · ${(credit/block).toFixed(2)} credit / block hr`:''}`;
    return `<article class="open-pairing"><header><strong>${esc(p.pairing)} · ${esc(p.dom)}</strong><span>${esc(p.credit)} credit</span></header><div class="meta">${esc(p.aircraft)} · ${esc(p.position)} · ${fmtDate(p.report)} – ${fmtDate(p.release)}<br>Block ${esc(p.block || 'unknown')} · TAFB ${esc(p.tafb)}<br><strong>${pay}</strong><br>${p.premiumPercent>100?`${p.premiumPercent}% pay applied. `:''}${p.offer?`Stated offer: $${p.offer}${offerInput.checked?' included':' excluded'}. `:''}${!hasRate&&p.offer&&offerInput.checked?'Enter hourly pay to compare cash. ':''}</div><p class="meta">${conflicts.length?`<strong>Conflict:</strong> ${esc(conflicts.join('; '))}`:state.lineSchedule.length?'No overlap or short gap found; other checks unverified.':'Schedule not imported; rest unverified.'}</p>${p.comment?`<details><summary>Posting comments</summary><div class="meta">${esc(p.comment)}</div></details>`:''}</article>`;
  }).join(''):'<div class="open-empty">No pairings match these filters.</div>';
}
const oldRenderOpenTime=renderOpenTime;
renderOpenTime=function(){oldRenderOpenTime();if(!state.openTime.length&&state.lineSchedule.length){state.openMonth ||= monthKey(new Date(state.lineSchedule[0].start));const month=dateFromKey(state.openMonth+'-01');els.openMonth.textContent=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric'}).format(month);renderOpenCalendar([],month)}renderLineResults()};
[rateInput,offerInput,hideInput].forEach(el=>el.addEventListener('input',()=>{state.lineRate=rateInput.value;state.lineOffers=offerInput.checked;state.lineHideConflicts=hideInput.checked;save();renderOpenTime()}));
// Reparse saved list to add block, cash, and premium metadata from the source rows.
if (state.openRaw) state.openTime=parseOpenTime(state.openRaw);
scheduleStatus();renderOpenTime();
