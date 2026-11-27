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
let scheduleMonth = state.lineSchedule.length ? monthKey(new Date(state.lineSchedule[0].start)) : monthKey(new Date());
function renderScheduleCalendar() {
  const month=dateFromKey(scheduleMonth+'-01'), last=new Date(month.getFullYear(),month.getMonth()+1,0);
  $('#schedule-title').textContent=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric'}).format(month)+' · Your schedule';
  $('#schedule-empty').hidden=state.lineSchedule.length>0;
  const first=new Date(month); first.setDate(first.getDate()-first.getDay());
  const final=new Date(last); final.setDate(final.getDate()+6-final.getDay());
  let html='';
  for(let date=new Date(first);date<=final;date.setDate(date.getDate()+1)) {
    const start=+new Date(date.getFullYear(),date.getMonth(),date.getDate()), end=+new Date(date.getFullYear(),date.getMonth(),date.getDate()+1);
    const events=state.lineSchedule.filter(event=>event.start<end&&event.end>start);
    html+=`<div class="schedule-cell${date.getMonth()!==month.getMonth()?' outside':''}"><span class="schedule-date">${date.getDate()}</span>${events.map(event=>`<span class="schedule-event">${esc(event.summary)}</span>`).join('')}</div>`;
  }
  $('#schedule-calendar').innerHTML=html;
  const start=+month,end=+new Date(month.getFullYear(),month.getMonth()+1,1);
  $('#schedule-detail').innerHTML=state.lineSchedule.filter(e=>e.start<end&&e.end>start).map(e=>`<div class="schedule-detail"><strong>${esc(e.summary)}</strong><br>Report ${fmtDate(e.start)}<br>Release ${fmtDate(e.end)}</div>`).join('');
}
for(const [selector,delta] of [['#schedule-prev',-1],['#schedule-next',1]]) $(selector).addEventListener('click',()=>{const d=dateFromKey(scheduleMonth+'-01');d.setMonth(d.getMonth()+delta);scheduleMonth=monthKey(d);renderScheduleCalendar()});
fileInput.addEventListener('change', async () => {
  if (!fileInput.files[0]) return;
  try { const events = parseSchedule(await fileInput.files[0].text()); if (!events.length) { scheduleInfo.textContent='No timed events found in this file; the previous schedule was kept.'; return; } state.lineSchedule=events; scheduleMonth=monthKey(new Date(events[0].start)); scheduleStatus(); renderScheduleCalendar(); save(); renderOpenTime(); }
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
    extra.set(field('pairing')+'|'+(+report)+'|'+(+release), {block:field('block'),blockMins:mins(field('block')),premium:!!percent,offer:cash?Number(cash[1]):0,comment});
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
function estimatedPay(p) { const rate=Number(rateInput.value)||0; return p.creditMins/60*(p.premium?2:1)*rate+(offerInput.checked?(p.offer||0):0); }
function renderLineResults() {
  if (!state.openTime.length) return;
  const hasRate=Number(rateInput.value)>0;
  let list=matching().filter(p=>!hideInput.checked || !checkPairing(p).length);
  const sort=els.openSort.value;
  if (sort==='pay' || sort==='pay-block') list.sort((a,b)=>{
    const metric=p=>{const total=hasRate?estimatedPay(p):p.creditMins/60*(p.premium?2:1);return sort==='pay-block'?(p.blockMins?total/(p.blockMins/60):-1):total};
    return metric(b)-metric(a);
  });
  else list.sort((a,b)=>sort==='tafb-short'?a.tafbMins-b.tafbMins:sort==='tafb-long'?b.tafbMins-a.tafbMins:sort==='report'?a.report-b.report:b.creditMins-a.creditMins);
  els.openSummary.textContent=`${list.length} of ${state.openTime.length} pairings match your filters. Screened against ${state.lineSchedule.length} imported events.`;
  if (currentOpenMonth()) renderOpenCalendar(list,dateFromKey(currentOpenMonth()+'-01'));
  els.openList.innerHTML=list.length?list.map(p=>{
    const conflicts=checkPairing(p), total=estimatedPay(p), block=p.blockMins/60, credit=p.creditMins/60*(p.premium?2:1);
    const pay=hasRate?`$${total.toFixed(2)} estimated${block?` · $${(total/block).toFixed(2)} / block hr`:''}`:`${credit.toFixed(2)} adjusted credit hours${block?` · ${(credit/block).toFixed(2)} credit / block hr`:''}`;
    return `<article class="open-pairing"><header><strong>${esc(p.pairing)} · ${esc(p.dom)}</strong><span>${esc(p.credit)} credit</span></header><div class="meta">${esc(p.aircraft)} · ${esc(p.position)} · ${fmtDate(p.report)} – ${fmtDate(p.release)}<br>Block ${esc(p.block || 'unknown')} · TAFB ${esc(p.tafb)}<br><strong>${pay}</strong><br>${p.premium?'150% / 200% treated as double credit. ':''}${p.offer?`Stated offer: $${p.offer}${offerInput.checked?' included':' excluded'}. `:''}${!hasRate&&p.offer&&offerInput.checked?'Enter hourly pay to compare cash. ':''}</div><p class="meta">${conflicts.length?`<strong>Conflict:</strong> ${esc(conflicts.join('; '))}`:state.lineSchedule.length?'No overlap or short gap found; other checks unverified.':'Schedule not imported; rest unverified.'}</p>${p.comment?`<details><summary>Posting comments</summary><div class="meta">${esc(p.comment)}</div></details>`:''}</article>`;
  }).join(''):'<div class="open-empty">No pairings match these filters.</div>';
}
const oldRenderOpenTime=renderOpenTime;
renderOpenTime=function(){oldRenderOpenTime();renderLineResults()};
[rateInput,offerInput,hideInput].forEach(el=>el.addEventListener('input',()=>{state.lineRate=rateInput.value;state.lineOffers=offerInput.checked;state.lineHideConflicts=hideInput.checked;save();renderOpenTime()}));
// Reparse saved list to add block, cash, and premium metadata from the source rows.
if (state.openRaw) state.openTime=parseOpenTime(state.openRaw);
scheduleStatus();renderScheduleCalendar();renderOpenTime();
