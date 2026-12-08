// 📦 ETF 體檢（edgexpert ~/stockml/etf.py）：折溢價、價格位置、殖利率、歷史上同樣位置之後的報酬
'use strict';
let ETF=null, ETF_KIND='全部';
const ETF_KINDS=['全部','台股市值型','高股息','台股主題','海外股票','債券','期貨商品','槓桿／反向'];
const etfPct=x=>x==null?'—':Math.round(x*100)+'%';

function premTag(p){
  if(p==null)return '<span class=neu>—</span>';
  if(p>=1)return `<span class=v-warn>溢價 ${p.toFixed(2)}%</span>`;
  if(p<=-0.5)return `<span class=v-ok>折價 ${p.toFixed(2)}%</span>`;
  return `<span class=neu>${p>0?'+':''}${p.toFixed(2)}%</span>`;
}
function fwdCell(f){
  if(!f)return '<span class=neu>—</span>';
  return `<span class=${cls(f.median)}>${fmt(f.median,'%')}</span> <span class=neu>／漲 ${etfPct(f.up)}</span>`;
}

function renderEtf(){
  const el=document.getElementById('viewEtf');
  if(!ETF||!ETF.etfs){el.innerHTML='<div class=sec>ETF 資料尚未產生</div>';return;}
  const rows=Object.entries(ETF.etfs).filter(([c,e])=>ETF_KIND==='全部'||e.kind===ETF_KIND);
  let h=`<div class=sec><h3>📦 ETF 體檢 <span class=neu style="font-size:12px">${esc(ETF.universe)}（${Object.keys(ETF.etfs).length}／${ETF.n_all} 檔）・資料 ${esc(ETF.as_of)}</span></h3>`;
  h+=`<div class=neu style="font-size:12px;margin:4px 0 8px">看三件事：<b>折溢價</b>（市價比淨值高還是低）、<b>價格位置</b>（離一年高點跌了多少）、<b>歷史上同樣位置買進之後</b>的含息報酬。點一列看細節。都是歷史統計，不是買賣建議。</div>`;
  h+=`<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${ETF_KINDS.map(k=>`<a class="chip${k===ETF_KIND?' on':''}" data-kind="${esc(k)}" style="cursor:pointer${k===ETF_KIND?';background:#0e8a7d':''}">${esc(k)}</a>`).join('')}</div>`;
  h+=`<div class="tw-wrap"><table class="ptbl"><thead><tr><th>ETF</th><th>類型</th><th>收盤</th><th>折溢價</th><th>距一年高點</th><th>近12月殖利率</th><th>同位置後 60 日<br><span class=neu>中位數／上漲機率</span></th><th>同位置後 250 日</th><th>規模(億)</th><th>日均成交(億)</th></tr></thead><tbody>`;
  for(const [c,e] of rows){
    h+=`<tr data-go="#/stock/${encodeURIComponent(c)}"><td>${esc(c)} ${esc(e.name)}</td><td>${esc(e.kind)}</td><td>${e.close}</td><td>${premTag(e.prem)}</td>`+
       `<td class=${cls(e.dd_252)}>${fmt(e.dd_252,'%')}</td><td>${e.yield_12m?e.yield_12m.toFixed(2)+'%':'—'}</td><td>${fwdCell(e.fwd60)}</td><td>${fwdCell(e.fwd250)}</td>`+
       `<td>${e.aum??'—'}</td><td>${e.money60}</td></tr>`;
  }
  h+=`</tbody></table></div><div class=foot style="text-align:left">「同位置」＝過去距 252 日高點的跌幅和現在相差 ${ETF.band_pp} 個百分點以內的交易日；上市不滿 5 年、槓桿／反向型不算。淨值是證交所盤後估計淨值；報酬用還原（含息）價計算。</div></div>`;
  el.innerHTML=h;
  el.querySelectorAll('[data-kind]').forEach(a=>a.onclick=()=>{ETF_KIND=a.dataset.kind;renderEtf();});
  el.querySelectorAll('tr[data-go]').forEach(tr=>tr.onclick=()=>{location.hash=tr.dataset.go;});
}

function etfFwdRow(label,f){
  if(!f)return '';
  return `<tr><td>${label}</td><td class=${cls(f.median)}>${fmt(f.median,'%')}</td><td>${etfPct(f.up)}</td><td>${etfPct(f.drop10)}</td><td class=neu>${fmt(f.all_median,'%')}／${etfPct(f.all_up)}</td><td class=neu>${f.n_episodes} 段・${f.n_days} 天</td></tr>`;
}
function etfDrawerHtml(code){
  const e=ETF.etfs[code];
  let h=`<h2>${esc(code)} ${esc(e.name)}</h2><div class=sub>📦 ETF 體檢・${esc(e.kind)}・資料 ${esc(e.date)}　｜　點背景或 ✕ 關閉　｜　<a href="#/etf">回 ETF 列表</a></div>`;
  h+=`<div class=sec><h4>💰 現在是不是低於淨值？</h4>`;
  if(e.nav!=null&&e.prem!=null){
    const msg=e.prem<=-0.3?'市價<b>低於</b>淨值（折價），等於用比較便宜的價格買到同樣的資產':e.prem>=0.3?'市價<b>高於</b>淨值（溢價），等於多付錢買同樣的資產'+(e.prem>=1?'，溢價超過 1% 要特別小心，之後常會收斂回淨值':''):'市價和淨值差不多';
    h+=`<div>市價 <b>${e.close}</b>　淨值（估計）<b>${e.nav}</b>　→ ${premTag(e.prem)}</div><div style="margin-top:4px">${msg}。</div>`;
    h+=`<div class=neu style="font-size:11px;margin-top:4px">國內 ETF 有造市商，折溢價通常在 ±0.5% 內，所以「低於淨值」只代表沒有買貴，<b>不代表 ETF 本身便宜</b>。便不便宜要看下面的價格位置。</div>`;
  }else h+=`<div class=neu>證交所今天沒有提供這檔的估計淨值。</div>`;
  h+=`</div><div class=sec><h4>📍 價格位置（還原含息價）</h4><div class=grid>`;
  for(const [l,v,u] of [['距一年高點',e.dd_252,'%'],['距歷史高點',e.dd_all,'%'],['和年線(240日)差',e.ma240_gap,'%'],['近12月殖利率',e.yield_12m||null,'%'],['規模',e.aum,' 億'],['日均成交',e.money60,' 億']])
    h+=`<div class=mini><div class="mv ${u==='%'&&l!=='近12月殖利率'?cls(v):''}">${v!=null?v+u:'—'}</div><div>${l}</div></div>`;
  h+=`</div>`;
  if(e.yield_12m>=6)h+=`<div class=neu style="font-size:11px;margin-top:4px">殖利率＝過去 12 個月配息 ÷ 現價。價格跌了之後這個數字會變高，而且過去配息有一部分來自之前的漲幅，<b>不代表之後能配一樣多</b>。</div>`;
  h+=`</div>`;
  h+=`<div class=sec><h4>📊 過去在同樣位置買進，之後的含息報酬</h4>`;
  if(e.fwd60||e.fwd250){
    h+=`<div class=neu style="font-size:12px">過去 ${e.years} 年裡，距一年高點的跌幅和現在（${fmt(e.dd_252,'%')}）差不多的日子：</div>`;
    h+=`<div class="tw-wrap"><table class="ptbl"><thead><tr><th>持有</th><th>中位報酬</th><th>上漲機率</th><th>跌超過10%</th><th>對照：任何時候買</th><th>樣本</th></tr></thead><tbody>${etfFwdRow('60 個交易日',e.fwd60)}${etfFwdRow('250 個交易日（約一年）',e.fwd250)}</tbody></table></div>`;
    h+=`<div class=neu style="font-size:11px;margin-top:4px">怎麼看：如果「同樣位置」的中位報酬和上漲機率明顯比「任何時候買」好，代表過去在這種位置買進比較划算；差不多就代表位置沒什麼參考價值。樣本的「段」是連續的期間數，段數少（例如 5 段以下）時結果很不穩。</div>`;
  }else h+=`<div class=neu>${e.kind==='槓桿／反向'?'槓桿／反向型每天重新平衡，長期報酬會被波動侵蝕，歷史位置沒有參考價值，不做統計。':`上市（或可用的資料）只有 ${e.years} 年，不滿 5 年，不做統計。`}</div>`;
  h+=`</div>`;
  h+=etfHoldHtml(e);
  if(e.risk)h+=`<div class=sec><h4>⚠ 這類 ETF 要注意</h4><div>${esc(e.risk)}</div></div>`;
  h+=`<div class=foot style="text-align:left">資料：FinMind 股價與配息、證交所盤後估計淨值。${e.gap_cut?`${esc(e.gap_cut)} 前有無法還原的價格缺口（例如分割或反分割沒有紀錄），統計只用之後的資料。`:''}歷史統計，不是買賣建議。</div>`;
  return h;
}

function etfHoldHtml(e){
  const H=e.hold;
  if(!H)return `<div class=sec><h4>🧺 成分股</h4><div class=neu>${e.kind==='槓桿／反向'||e.kind==='期貨商品'?'這類 ETF 主要持有期貨契約，沒有股票成分可列。':'目前抓不到這檔的持股資料。'}</div></div>`;
  let h=`<div class=sec><h4>🧺 成分股 <span class=neu>（${esc(H.date||'')} 投信公告，共 ${H.n} 檔，前 10 大合計 ${H.top10}%）</span></h4>`;
  if(H.industry&&H.industry.length)
    h+=`<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">${H.industry.slice(0,8).map(i=>`<span class=chip style="cursor:default">${esc(i.name)} ${i.w}%</span>`).join('')}</div>`;
  const ml=c=>ML&&ML.stocks&&c?ML.stocks[c]:null;
  if(ML&&ML.stocks&&H.tw_w>50){
    let hi=0,mid=0,lo=0,na=0;
    for(const x of H.top){const s=ml(x.code),w=x.w||0;if(!s)na+=w;else if(s.decile>=8)hi+=w;else if(s.decile<=3)lo+=w;else mid+=w;}
    const r=x=>x.toFixed(1)+'%';
    h+=`<div style="font-size:12px;margin-bottom:6px">前 ${H.top.length} 大持股在個股模型的權重分布：<span class=v-ok>高分組(8–10) ${r(hi)}</span>　中間 ${r(mid)}　<span class=v-warn>低分組(1–3) ${r(lo)}</span>　<span class=neu>模型沒評分 ${r(na)}</span></div>`;
  }
  h+=`<div class="tw-wrap"><table class="ptbl"><thead><tr><th>持股</th><th>權重</th><th>較上月</th><th>個股模型</th></tr></thead><tbody>`;
  for(const x of H.top){
    const s=ml(x.code);
    h+=`<tr ${x.code?`data-go="#/stock/${encodeURIComponent(x.code)}"`:''}><td>${x.code?esc(x.code)+' ':''}${esc(x.name)}</td><td>${x.w!=null?x.w+'%':'—'}</td>`+
       `<td class=${cls(x.chg)}>${x.chg!=null?(x.chg>0?'+':'')+x.chg+'%':'—'}</td><td>${s?`<span class="${ML_CC[s.state]||'v-na'}">${esc(s.state)}</span> ${s.decile}`:'<span class=neu>—</span>'}</td></tr>`;
  }
  h+=`</tbody></table></div>`;
  if(H.n>H.top.length)h+=`<div class=neu style="font-size:11px">只列前 ${H.top.length} 大。</div>`;
  h+=`<div class=neu style="font-size:11px;margin-top:4px">持股是投信每月公告的資料，會落後約一個月，ETF 之後可能已經調整。「個股模型」是這檔股票自己的模型排名，模型沒有拿來預測 ETF 整體，權重分布只是讓你看這檔 ETF 主要押在哪些股票上。資料：MoneyDJ。</div></div>`;
  return h;
}

function etfHeldByHtml(code){
  const L=ETF&&ETF.held_by&&ETF.held_by[code];
  if(!L||!L.length)return '';
  const top=L.slice(0,12);
  return `<div style="margin-top:10px;font-size:12px"><b>📦 持有這檔的熱門 ETF</b> <span class=neu>（成交值前 30% 的 ETF 裡有 ${L.length} 檔持有）</span></div>`+
    `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">${top.map(([c,w])=>`<span class=chip style="cursor:pointer" data-go="#/stock/${encodeURIComponent(c)}">${esc(c)} ${esc((ETF.etfs[c]||{}).name||'')} ${w}%</span>`).join('')}</div>`+
    `<div class=neu style="font-size:11px;margin-top:2px">百分比是這檔股票在該 ETF 裡的權重。被很多 ETF 持有的股票，ETF 申購贖回或調整成分時會帶來額外的買賣盤。</div>`;
}
