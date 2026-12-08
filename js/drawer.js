// 個股抽屜：一般抽屜（openDrawer）與持股抽屜（openPfDrawer）共用區塊
'use strict';
const FUND_ORDER=['1_毛利率趨勢','2_庫存佔營收','3_資本支出/營收','4_法人5日買超','5_商譽佔總資產','6_月營收YoY','7_估值','8_技術面90日','✕_產品營收比重'];

function stockName(code){
  const st=STATS[code];
  if(st&&st.name)return st.name;
  const p=(PF&&PF.stocks||[]).find(s=>s.code===code); if(p)return p.name;
  if(MENT&&MENT.events){const e=MENT.events.find(e=>e.code===code); if(e)return e.name;}
  return '';
}

// 🎯 TP1~3 + 停損階梯一行
// 🧭 進場前體檢：每一項都是「現在的狀況 → 過去 90 天同樣情況的結果」，不是買賣建議
function checkupHtml(code,st){
  if(!EVAL)return '';
  const items=[], fx=v=>(v>0?'+':'')+v+'%';
  const add=(warn,title,body)=>items.push({warn,title,body});
  if(String(code)===EVAL.benchmark)return '';
  const flagged=new Set(riskFlags(code,st.runup_20d_pct,st.mentions_90d).map(f=>f.g));
  const r=evalGroup('by_runup',st.runup_20d_pct);
  if(r)add(flagged.has(r),`近 20 日 ${fx(st.runup_20d_pct)}`,groupFact(r));
  const h=evalGroup('by_heat',st.mentions_90d);
  if(h)add(flagged.has(h),`90 天被提到 ${st.mentions_90d} 次`,groupFact(h));
  const evs=(MENT&&MENT.events||[]).filter(e=>e.code===code&&(e.stance==='bull'||e.stance==='bear')).sort((a,b)=>b.date.localeCompare(a.date));
  if(evs.length){
    const e=evs[0], cb=e.stance==='bull'?evalChannelBull(e.channel_name):null;
    add(isWarnGroup(cb),`最近明確表態：${e.date} ${e.channel_name} ${e.stance==='bull'?'看多':'看空'}`,
      cb?`${e.channel_name} 喊多的紀錄：20 日平均 ${fx(cb.excess20_avg)}（相對 0050），${cb.beat20_pct}% 跑贏，共 ${cb.n20} 筆${cb.n20<30?'（樣本少）':''}`
        :(e.stance==='bear'?'有人示警時，先確認他講的理由是否已經反映在股價上':''));
  } else add(false,'90 天內沒有人明確喊多或喊空','只有順口提到；別把「被提到」當成推薦');
  if(st.beat_20d_pct!=null)add(st.beat_20d_pct<40,`這檔自己被提到後：20 日平均 ${fx(st.excess_20d_avg)}`,`${st.beat_20d_pct}% 的提及之後跑贏 0050`);
  const L=st.levels||{}, stop=(L.stop_ladder||[]).find(s=>!s.breached&&s.dist_pct!=null);
  const warns=items.filter(i=>i.warn).length;
  let h2=`<div class=sec><h4>🧭 進場前體檢 <span class="ck-sum ${warns?'dn':'up'}">${warns?warns+' 個警訊':'沒有明顯警訊'}</span></h4><table class="chk ck">`;
  for(const i of items)h2+=`<tr><td>${i.warn?'⚠️':'✅'}</td><td><b>${esc(i.title)}</b>${i.body?`<div class=neu>${esc(i.body)}</div>`:''}</td></tr>`;
  h2+='</table>';
  if(stop){const d=Math.abs(stop.dist_pct), cap=d>0?Math.min(100,Math.round(1/d*1000)/10):null;
    h2+=`<div class=ck-risk>🛑 風險試算：若跌到停損 ${lv(stop.price)}（距今 ${d}%）會虧 ${d}%。若你規定單筆最多賠總資金 1%，這檔部位上限約 1% ÷ ${d}% ≈ <b>${cap}%</b> 的資金。</div>`;}
  h2+=`<div class=ck-q><b>買之前先寫下來：</b>① 我自己的理由（不是「某某說」）② 跌到哪裡認錯出場 ③ 打算抱多久、什麼情況賣 ④ 這筆佔總資金幾 %<div style="margin-top:4px">${lanLink('📝 寫進我的預測日記','', 'journal?code='+encodeURIComponent(code))}</div></div>
  <div class=foot style="text-align:left">依最近約 90 天的回測整理；警訊＝歷史上同樣情況多半跑輸大盤，不代表這次一定跌，也不是買賣建議。</div></div>`;
  return h2;
}
function tpLadderLine(L){
  return `🎯 TP1 ${lv(L.tp1&&L.tp1.price)}｜TP2 ${lv(L.tp2&&L.tp2.price)}｜TP3 ${lv(L.tp3&&L.tp3.price)}<br>🛑 停損階梯：${ladderHtml(L)}`;
}
// 🧭 目標價錨點交叉表
function anchorsHtml(L){
  if(!(L.anchors&&L.anchors.length))return '';
  let h=`<div style="margin-top:8px;font-size:11px"><b>🧭 目標價錨點交叉</b>（${L.anchors.length} 個方法；±2.5% 內≥2 方法＝共振）<table class=chk style="margin-top:4px">`;
  for(const a of L.anchors){
    const inZone=(L.confluence||[]).some(z=>Math.abs(z.price-a.price)/a.price<=0.03);
    h+=`<tr><td>${a.method}</td><td><span class="${inZone?'v-ok':'neu'}">${Number(a.price).toLocaleString()}</span>${inZone?' <span class=neu>←共振區</span>':''}</td></tr>`;
  }
  return h+'</table></div>';
}
// 🔍 8 項基本面檢查
function fundHtml(f,missingMsg,code){
  let html=`<div class=sec><h4>🔍 8 項基本面檢查</h4><table class=chk>`;
  if(f&&f.items){
    for(const k of FUND_ORDER){
      const it=f.items[k]||{verdict:'未檢查'};
      const vb=k==='7_估值'?valVerdict(valOf(code||f.code)):null;
      const v=vb?vb.txt:(k==='7_估值'&&it.pe!=null?'未比較':(it.verdict||'—'));
      let cc='v-na';
      if(/改善|正常|成長✓|乾淨|連續買超|偏低✓|合理|重資本/.test(v))cc='v-ok';
      if(/偏高⚠|注意|停滯|無連續|偏多|僅单季/.test(v))cc='v-warn';
      if(/轉折⚠|高減損|過熱/.test(v))cc='v-bad';
      let extra='';
      if(it.series)extra=it.series.map(s=>`${s.period}:${s.gm_pct}%`).join(' ');
      if(it.months)extra=it.months.map(m=>`${m.ym}:${m.yoy_pct!=null?(m.yoy_pct>0?'+':'')+m.yoy_pct+'%':'—'}`).join(' ');
      if(it.pct!=null)extra=`${it.label||''} ${it.pct}%`;
      if(it.pe!=null)extra=`PE ${it.pe??'—'} / PB ${it.pb??'—'} / 殖利率 ${it.div_yield??'—'}%`;
      if(it.streak_days!=null)extra=`連續 ${it.streak_days} 日`;
      if(vb)cc=vb.cc;
      html+=`<tr><td>${k.replace(/^\d+_|✕_/,'')}</td><td><span class="${cc}">${v}</span> <span class=neu>${extra}</span><br><span class=neu style="font-size:10px">${k==='7_估值'?'依產業類型選指標，跟自己 5 年歷史比（見上方估值位置）':(it.how||'')}</span></td></tr>`;
    }
    html+=`</table><div class=foot style="text-align:left">檢查時間：${f.checked_at||'—'}　（財報採最新已公告季；資料未取得時如實標示，不推估）</div>`;
  } else html+=`<tr><td colspan=2 class=neu>${missingMsg}</td></tr></table>`;
  return html+`</div>`;
}
// 🧮 估值位置：產業類型決定主指標（valuation_band.py），只跟自己過去 5 年比
const VAL_NAME={pe:'P/E',pb:'P/B',dy:'殖利率'};
function valOf(code){return VAL&&VAL.stocks&&VAL.stocks[code]||null;}
function valVerdict(v){
  if(!v)return null;
  const b=v[v.primary];
  if(!v.zone)return {txt:`${VAL_NAME[v.primary]} 歷史不足`,cc:'v-na'};
  if(v.peak)return {txt:`${VAL_NAME[v.primary]} ${v.zone}・獲利高峰⚠`,cc:'v-warn'};
  return {txt:`${VAL_NAME[v.primary]} ${v.zone}`,cc:v.zone==='便宜端'?'v-ok':v.zone==='昂貴端'?'v-warn':'v-na',
    extra:`${VAL_NAME[v.primary]} ${b.cur}${v.primary==='dy'?'%':''}，5 年第 ${b.pct} 百分位`};
}
function valBar(k,b){
  const u=k==='dy'?'%':'';
  if(b.pct==null)return `<div class=neu>${VAL_NAME[k]} ${b.cur??'—'}${b.cur!=null?u:''}（歷史 ${b.n} 個月，不足 24 個月不比較）</div>`;
  const pos=x=>Math.max(0,Math.min(100,(x-b.min)/((b.max-b.min)||1)*100));
  return `<div style="margin:6px 0 2px"><b>${VAL_NAME[k]} ${b.cur}${u}</b> <span class=neu>· 5 年第 ${b.pct} 百分位${k==='dy'?'（殖利率越高＝股價越便宜）':''}</span></div>
  <div style="position:relative;height:10px;border-radius:5px;background:#30363d">
    <div style="position:absolute;left:${pos(b.p20)}%;width:${pos(b.p80)-pos(b.p20)}%;top:0;bottom:0;background:#484f58;border-radius:5px"></div>
    <div style="position:absolute;left:calc(${pos(b.med)}% - 1px);width:2px;top:0;bottom:0;background:#8b949e"></div>
    <div title="現在" style="position:absolute;left:calc(${pos(b.cur)}% - 5px);top:-2px;width:10px;height:14px;border-radius:3px;background:#d29922"></div>
  </div>
  <div class=neu style="display:flex;justify-content:space-between;font-size:10px"><span>低 ${b.min}${u}</span><span>中位 ${b.med}${u}</span><span>高 ${b.max}${u}</span></div>`;
}
const READ_ICON={warn:'⚠️',ok:'✅',info:'ℹ️'};
function valEvalHtml(v){
  const E=VAL.eval, by=E&&E.by&&E.by[v.cat]; if(!by)return '';
  const fx=x=>(x>0?'+':'')+x+'%';
  const cell=z=>{const g=by[z]&&by[z]['12'];if(!g)return `${z} —`;
    const t=`${z} ${fx(g.ex)}（${g.win}% 跑贏，n=${g.n}）`;return z===v.zone?`<b>${t}</b>`:t;};
  return `<div class=ck-q style="margin-top:6px"><b>📊 這類股票的歷史驗證</b>：上市股 ${esc(E.from)}～${esc(E.to)} 每月底，按當時主指標在自己過去的位置分組，之後 12 個月報酬減同月中位數股票：<br>${['便宜端','中間','昂貴端'].map(cell).join('　・　')}<div class=neu style="font-size:10px;margin-top:2px">只有約 2.5 年、正值 AI 多頭，不含股利、持有期重疊；樣本少或期間單一時別過度解讀。</div></div>`;
}
function valHtml(code){
  const v=valOf(code); if(!v)return '';
  const c=VAL.cats[v.cat]||{}, vv=valVerdict(v);
  let h=`<div class=sec><h4>🧮 估值位置 <span class=neu>（這類看 ${VAL_NAME[v.primary]}）</span> <span class="${vv.cc}">${esc(vv.txt)}</span></h4>`;
  h+=`<div><b>${esc(c.label||v.cat)}</b> <span class=neu>· ${esc(v.ind_name||'產業別未知')}・${esc(v.cat_src)}</span></div><div class=neu style="font-size:11px">${esc(c.why||'')}</div>`;
  if(v.read&&v.read.length)h+=`<div style="margin:6px 0">${v.read.map(r=>`<div>${READ_ICON[r[0]]||''} ${esc(r[1])}</div>`).join('')}</div>`;
  if(v.metric_note)h+=`<div class=ck-risk style="margin-top:4px">⚠ ${esc(v.metric_note)}</div>`;
  if(v.stale)h+=`<div class=neu style="margin-top:4px;font-size:11px">🔧 已排除股票分割／減資造成的失真點${v.stale.gap?`（${esc(v.stale.gap)} 價格缺口）`:''}：${v.stale.pepb.length?`P/E·P/B ${esc(v.stale.pepb.join('、'))}`:''}${v.stale.dy.length?`　殖利率 ${esc(v.stale.dy.join('、'))}`:''}<br>交易所要等下一份財報（每股淨值、EPS）和下次配息（每股股利）才按新股數重算，這段期間的比率會差好幾倍。</div>`;
  h+=valBar(v.primary,v[v.primary]);
  if(v.also)h+=`<div class=neu style="margin-top:6px;font-size:11px">接單型同時看 ${VAL_NAME[v.also]}${v.also==='pb'?'（月營收 YoY 連續轉負、訂單轉弱時，市場會改用它評價）':'（接單旺、獲利穩定時，市場用它評價）'}：</div>`+valBar(v.also,v[v.also]);
  const rest=['pe','pb','dy'].filter(k=>k!==v.primary&&k!==v.also).map(k=>{const b=v[k];return `${VAL_NAME[k]} ${b.cur??'—'}${b.cur!=null&&k==='dy'?'%':''}${b.pct!=null?`（第 ${b.pct} 百分位）`:''}`;});
  if(v.roe&&v.roe.cur!=null)rest.push(`ROE≈P/B÷P/E ${v.roe.cur}%${v.roe.pct!=null?`（第 ${v.roe.pct} 百分位）`:''}`);
  h+=`<div class=neu style="margin-top:6px;font-size:11px">其他：${rest.join('　')}${v.loss_months?`　｜　過去 5 年有 ${v.loss_months} 個月底是虧損（P/E 空白）`:''}</div>`;
  h+=valEvalHtml(v);
  h+=`<div class=foot style="text-align:left">資料：證交所／櫃買中心每月底 P/E、P/B、殖利率（${esc(VAL.months[0]||'')}～${esc(VAL.as_of||'')}）。百分位＝現在的值比過去幾 % 的月份高（殖利率反過來看）；只說明「跟它自己過去比」貴或便宜，低不等於該買；估值是 6–24 個月的安全邊際參考，不是短線進出訊號，也不是買賣建議。</div></div>`;
  return h;
}
// 🤖 模型評分（edgexpert ~/stockml：LightGBM，前 30% 成交金額股票的 60 個交易日相對排名）
const ML_CC={'相對強勢':'v-ok','中性':'v-na','風險偏高':'v-warn'};
function mlPeerHtml(code){
  const s=ML.stocks[code];
  if(!ML.groups||!s.groups||!s.groups.length)return `<div class=neu style="margin-top:8px;font-size:11px">這檔的營收來源沒有明確對應的概念股族群，不做同族群比較。</div>`;
  let h='';
  for(const g of s.groups){
    const G=ML.groups[g]; if(!G)continue;
    const pos=G.members.indexOf(code)+1;
    h+=`<div style="margin-top:10px;font-size:12px"><b>同族群：${esc(g)}</b>　這檔在 ${G.members.length} 檔裡模型排第 <b>${pos}</b>`+
       `<span class=neu>　・族群排名中位數 ${G.median_rank} 百分位、近 3 月漲跌中位數 ${fmt(G.r_3m_median,'%')}</span></div>`;
    h+=`<div class="tw-wrap"><table class="ptbl"><thead><tr><th>公司</th><th>模型</th><th>近1月%</th><th>近3月%</th></tr></thead><tbody>`;
    for(const c of G.members){
      const x=ML.stocks[c], me=c===code;
      h+=`<tr ${me?'style="background:rgba(210,153,34,.15)"':`data-go="#/stock/${encodeURIComponent(c)}"`}><td>${me?'▶ ':''}${esc(c)} ${esc(x.name||stockName(c))}</td>`+
         `<td><span class="${ML_CC[x.state]||'v-na'}">${esc(x.state)}</span> ${x.decile}</td><td class=${cls(x.r_1m)}>${fmt(x.r_1m,'%')}</td><td class=${cls(x.r_3m)}>${fmt(x.r_3m,'%')}</td></tr>`;
    }
    h+=`</tbody></table></div>`;
  }
  return h+`<div class=neu style="font-size:11px;margin-top:2px">族群依各公司主要營收來源分組；同族群一起看，可以分辨是「整個族群在動」還是「這檔自己特別強／弱」。</div>`;
}
function mlHtml(code){
  if(!ML||!ML.stocks)return '';
  const s=ML.stocks[code], pc=x=>Math.round(x*100)+'%';
  const age=Math.round((Date.now()-new Date(ML.as_of))/864e5);
  let h=`<div class=sec><h4>🤖 模型評分 <span class=neu>（之後 60 個交易日，相對排名）</span>${s?` <span class="${ML_CC[s.state]||'v-na'}">${esc(s.state)}</span>`:''}</h4>`;
  if(!s)return h+`<div class=neu>這檔不在當月「60 日平均成交金額前 30%」名單，模型不評分（量小的股票容易被少數人影響，規律不穩）。</div></div>`;
  const c=ML.calibration[s.decile], lo=ML.calibration[1], hi=ML.calibration[10];
  h+=`<div>在 ${ML.n} 檔裡排第 <b>${s.rank_pct}</b> 百分位（第 ${s.decile} 組／共 10 組，10＝最好）</div>`;
  h+=`<div style="display:flex;gap:2px;margin:6px 0">${[1,2,3,4,5,6,7,8,9,10].map(d=>`<div style="flex:1;height:10px;border-radius:2px;background:${d===s.decile?'#d29922':d<=3?'#5a2d2d':d>=8?'#1f4d2e':'#30363d'}"></div>`).join('')}</div>`;
  h+=`<div class=ck-q>過去同一組（第 ${s.decile} 組）的股票，之後 60 個交易日：<b>跑贏 0050 ${pc(c.beat_0050)}</b>、<b>跌超過 10% ${pc(c.drop10)}</b>、漲超過 10% ${pc(c.up10)}`+
     `<div class=neu style="font-size:11px;margin-top:2px">對照：最低組 跑贏 ${pc(lo.beat_0050)}／跌超過 10% ${pc(lo.drop10)}　・　最高組 跑贏 ${pc(hi.beat_0050)}／跌超過 10% ${pc(hi.drop10)}</div></div>`;
  h+=`<div class=neu style="margin-top:6px;font-size:11px">怎麼用：模型最可靠的是<b>分辨風險</b>（低分組跌深的機率是高分組的兩倍以上），以及同一批候選股之間比較；連最高組跑贏 0050 的機率也不到一半，不要當成「買了會贏大盤」。</div>`;
  h+=mlPeerHtml(code);
  h+=etfHeldByHtml(code);
  if(ML.warning)h+=`<div class=ck-risk style="margin-top:4px">⚠ ${esc(ML.warning)}</div>`;
  if(age>5)h+=`<div class=ck-risk style="margin-top:4px">⚠ 分數是 ${esc(ML.as_of)} 的，已 ${age} 天沒更新</div>`;
  h+=`<div class=foot style="text-align:left">資料 ${esc(ML.as_of)}｜模型 ${esc(ML.model_trained||'')} 訓練（每月重練）｜樣本外驗證 ${esc(ML.cal_meta.from)}～${esc(ML.cal_meta.to)}：排名相關 ${ML.oos.ic}（${pc(ML.oos.ic_pos)} 的月份為正），近 12 個月 ${ML.recent_ic}。只用當時已知的價格、估值、月營收；不含消息面。是歷史統計，不是買賣建議。</div></div>`;
  return h;
}
// 🗓 提及時間軸（立場由 stance_label.py 以本機 AI 判讀）
const STANCE_TAG={bull:['看多','t-bull'],bear:['看空','t-bear'],neutral:['只是提到','t-neu']};
function timelineHtml(code,limit,title){
  let html=`<div class=sec><h4>${title}</h4><div class=tl>`;
  if(MENT&&MENT.events){
    const evs=MENT.events.filter(e=>e.code===code).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,limit);
    if(!evs.length)html+=`<div class=neu>90 天內無提及紀錄</div>`;
    for(const e of evs){
      const vlink=e.video_id&&e.video_id!=='report'?` <a href="https://www.youtube.com/watch?v=${encodeURIComponent(e.video_id)}" target=_blank>▶影片</a>`:'';
      const stc=STANCE_TAG[e.stance];
      html+=`<div class=ev><span class=who>${esc(e.channel_name)}</span> ${esc(e.date)}${stc?` <span class="tag ${stc[1]}">${stc[0]}</span>`:''}${vlink}<div class=sn>${esc(e.snippet||'')}</div></div>`;
    }
  } else html+=`<div class=neu>時間軸資料載入中…</div>`;
  return html+`</div></div>`;
}
// 🏦 法人×融資趨勢
function flowSecHtml(code){
  return `<div class=sec><h4>🏦 法人×融資趨勢（近 60 交易日）</h4>${flowChartHtml(code)}<div class=foot style="text-align:left;margin-top:4px">上：三大法人每日買賣超（千股，無進出＝斷線非 0）；下：融資餘額（張）。來源：證交所/櫃買每日公告，夜間排程更新</div></div>`;
}
// 🧩 在產業鏈的位置（先放佔位，非同步載入 concepts 後填入）
let _drawerToken=0;
function chainSecHtml(){return `<div class=sec id="chainSec"><h4>🧩 在產業鏈的位置</h4><div class=neu>載入產業鏈資料…</div></div>`;}
async function fillChainSec(code){
  const tok=++_drawerToken;
  await Concepts.load();
  const el=document.getElementById('chainSec');
  if(!el||tok!==_drawerToken)return;
  if(!Concepts.data){el.innerHTML=`<h4>🧩 在產業鏈的位置</h4><div class=neu>產業鏈資料尚未提供</div>`;return;}
  const ents=Concepts.byCode[code]||[];
  if(!ents.length){el.innerHTML=`<h4>🧩 在產業鏈的位置</h4><div class=neu>此檔未收錄於產業鏈資料</div>`;return;}
  let h=`<h4>🧩 在產業鏈的位置</h4><div class="cpos">`;
  const peers=new Map();
  for(const e of ents){
    const info=Concepts.nodes.get(e.key); if(!info)continue;
    const crumbs=[`<a href="#/chain/${encodeURIComponent(info.product.id)}">${esc(info.product.name)}</a>`]
      .concat(info.path.slice(1).map(n=>`<a href="${chainHref(info.product.id,n.code)}">${esc(n.name)}</a>`)).join(' › ');
    h+=`<div class="cpos-row">${crumbs}${e.confidence==='inferred'?' <span class="cb cb-inf">推測</span>':''}<div class=neu>${esc(e.role)}</div></div>`;
    for(const s of info.node.suppliers){
      if(!isTw(s)||String(s.code)===code)continue;
      if(!peers.has(s.code))peers.set(s.code,{s,nodes:[]});
      peers.get(s.code).nodes.push(info.node.name);
    }
  }
  h+=`</div>`;
  if(peers.size){
    h+=`<div style="margin-top:8px;font-size:12px;color:var(--mut)">同節點同業</div><div class="tw-wrap"><table class="ptbl"><thead><tr><th>公司</th><th>節點</th><th>90日%</th><th>贏大盤5/20</th><th>提及</th></tr></thead><tbody>`;
    const rows=[...peers.values()].sort((a,b)=>((STATS[b.s.code]||{}).ret_90d_pct??-1e9)-((STATS[a.s.code]||{}).ret_90d_pct??-1e9));
    for(const {s,nodes} of rows){
      const st=STATS[s.code]||{};
      h+=`<tr ${STATS[s.code]?`data-go="#/stock/${encodeURIComponent(s.code)}"`:''}><td>${esc(s.code)} ${esc(s.name||st.name||'')}</td><td>${esc([...new Set(nodes)].join('、'))}</td>
        <td class=${cls(st.ret_90d_pct)}>${fmt(st.ret_90d_pct,'%')}</td><td>${st.beat_5d_pct??'—'} / ${st.beat_20d_pct??'—'}</td><td>${st.mentions_90d??'—'}</td></tr>`;
    }
    h+=`</tbody></table></div>`;
  }
  el.innerHTML=h;
}

function showDrawer(html,code){
  document.getElementById('drawerBody').innerHTML=html;
  document.getElementById('drawer').classList.add('open');
  document.getElementById('backdrop').classList.add('show');
  document.getElementById('drawer').scrollTop=0;
  fillChainSec(code);
}
function hideDrawer(){document.getElementById('drawer').classList.remove('open');document.getElementById('backdrop').classList.remove('show')}
function drawerIsOpen(){return document.getElementById('drawer').classList.contains('open');}
// ✕／背景：若目前在 #/stock 路由，交給路由回到原頁
function closeDrawer(){if(typeof Router!=='undefined'&&Router.isDrawerRoute())Router.leaveDrawer();else hideDrawer();}

function openDrawer(code){
  if(ETF&&ETF.etfs&&ETF.etfs[code]){showDrawer(etfDrawerHtml(code),code);return;}
  const st=STATS[code]||{};
  const f=FUND[code];
  let html=`<h2>${esc(code)} ${esc(stockName(code))}</h2><div class=sub>點背景或 ✕ 關閉　｜　<a href="#/stock/${encodeURIComponent(code)}" class="permalink">🔗 分享連結</a></div>`;
  html+=`<div class=sec><h4>📈 90日量化統計</h4><div class=grid>`;
  const cells=[['90日報酬',st.ret_90d_pct,'%'],['年化波動',st.vol_ann_pct,'%'],['最大回撤',st.max_dd_pct,'%'],
    ['上漲天數',st.up_days_pct,'%'],['區間位置',st.pos_in_range_pct,'%'],['提及次數',st.mentions_90d,'次']];
  for(const [l,v,u] of cells) html+=`<div class=mini><div class=mv>${v!=null?v+u:'—'}</div><div>${l}</div></div>`;
  if(st.beat_20d_pct!=null) html+=`<div class=mini><div class="mv ${st.beat_20d_pct>=50?'up':'dn'}">${st.beat_20d_pct}%</div><div>提及後20日贏大盤</div></div>`;
  if(st.excess_20d_avg!=null) html+=`<div class=mini><div class="mv ${st.excess_20d_avg>0?'up':'dn'}">${st.excess_20d_avg>0?'+':''}${st.excess_20d_avg}%</div><div>提及後20日平均超額（vs 0050）</div></div>`;
  if(st.bull_n) html+=`<div class=mini><div class="mv ${st.bull_excess_20d_avg>0?'up':st.bull_excess_20d_avg!=null?'dn':''}">${st.bull_excess_20d_avg!=null?(st.bull_excess_20d_avg>0?'+':'')+st.bull_excess_20d_avg+'%':'—'}</div><div>其中看多 ${st.bull_n} 次的20日超額</div></div>`;
  if(st.avg_fwd5_pct!=null) html+=`<div class=mini><div class="mv ${st.avg_fwd5_pct>0?'up':'dn'}">${st.avg_fwd5_pct}%</div><div>提及後5日均漲跌</div></div>`;
  if(st.avg_fwd20_pct!=null) html+=`<div class=mini><div class="mv ${st.avg_fwd20_pct>0?'up':'dn'}">${st.avg_fwd20_pct}%</div><div>提及後20日均漲跌</div></div>`;
  html+=`</div></div>`;
  const L=st.levels||{};
  if(L.stop_ladder&&L.stop_ladder.length||L.tp1){
    html+=`<div class=sec><h4>🎯 停利／停損（機械化技術規則）</h4><div class=foot style="text-align:left">${tpLadderLine(L)}</div>${anchorsHtml(L)}`;
    html+=`<div class=foot style="text-align:left;margin-top:4px">以 90 日 K 線機械化計算（前高/量度目標/ATR/斐波/整數關卡），非預測；資料缺失顯示 —</div></div>`;
  }
  html+=checkupHtml(code,st);
  html+=valHtml(code);
  html+=mlHtml(code);
  html+=chainSecHtml();
  html+=fundHtml(f,'尚未生成此檔基本面檢查（首次排程後自動補齊）',code);
  html+=timelineHtml(code,25,'🗓 90天提及時間軸');
  html+=flowSecHtml(code);
  showDrawer(html,code);
}
function openPfDrawer(code){
  const r=(PF&&PF.stocks||[]).find(s=>s.code===code); if(!r){openDrawer(code);return;}
  const f=r.fund||FUND[code];
  let html=`<h2>${esc(r.code)} ${esc(r.name)}</h2><div class=sub>持股報告（${esc(PF.report_date)}）｜點背景或 ✕ 關閉　｜　<a href="#/stock/${encodeURIComponent(code)}">看 90 日統計版抽屜</a></div>`;
  const L=r.levels||{};
  html+=`<div class=sec><h4>📐 技術面</h4><div class=grid>`;
  const cells=[['成交',r.last,''],['MA20',r.ma20,''],['MA60',r.ma60,''],['RSI14',r.rsi14,''],['K',r.k,''],['D',r.d,''],
    ['MACD DIF',r.macd_dif,''],['MACD SIG',r.macd_sig,''],['量比',r.volratio,'x'],['PER',r.pe,'x'],['PBR',r.pb,'x'],['殖利率',r.divyield,'%']];
  for(const [l,v,u] of cells) html+=`<div class=mini><div class=mv>${v!=null&&!isNaN(v)?Number(v).toLocaleString()+u:'—'}</div><div>${l}</div></div>`;
  html+=`</div>`;
  if(L.signals&&L.signals.length)html+=`<div style="margin-top:6px">${L.signals.map(x=>`<span class="tag t-ma">${x}</span>`).join(' ')}</div>`;
  html+=`<div class=foot style="text-align:left;margin-top:6px">${tpLadderLine(L)}</div>${anchorsHtml(L)}</div>`;
  html+=valHtml(code);
  html+=mlHtml(code);
  html+=chainSecHtml();
  html+=fundHtml(f,'尚未生成此檔基本面檢查',code);
  html+=timelineHtml(code,15,'🗓 90天分析師提及時間軸');
  if(r.peers)html+=`<div class=sec><h4>🔄 同業比較（資金輪動）</h4><pre style="font-size:11px;white-space:pre-wrap">${esc(r.peers)}</pre></div>`;
  html+=flowSecHtml(code);
  showDrawer(html,code);
}
