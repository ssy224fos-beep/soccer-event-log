(() => {
  'use strict';
  const Core = window.MatchCore;
  const {PERIODS,formatTime,parseTime,clampSeconds,clockSeconds,chronological} = Core;
  const KEY = 'soccer-event-log-local-v1';
  const COMPETITIONS = ['J1リーグ','天皇杯','ルヴァンカップ','ACLE','その他'];
  const COLORS = ['#315b9b','#99551f','#96344d','#225843','#344054','#754157','#375e72','#65518b','#735b36','#46566c'];
  const initialAttack = ['シュート','決定機','得点','クロス','ドリブル','縦パス','サイド突破','カウンター','ビルドアップ','パスミス','セットプレー','その他'];
  const initialDefense = ['ボール奪取','プレス成功','プレス失敗','インターセプト','クリア','ブロック','守備ミス','被決定機','失点','カウンター対応','セットプレー','その他'];
  const initialColor = (side,name) => {
    if (['得点','失点','守備ミス'].includes(name)) return '#96344d';
    if (['決定機','被決定機'].includes(name)) return '#99551f';
    if (['ボール奪取','プレス成功'].includes(name)) return '#225843';
    if (['プレス失敗','パスミス'].includes(name)) return '#754157';
    return name === 'シュート' ? '#315b9b' : '#344054';
  };
  const defaultState = () => ({
    version:1,
    matches:[],
    teamHistory:[],
    settings:{offsetSeconds:3,buttons:{
      attack:initialAttack.map(name=>({id:uid(),name,color:initialColor('attack',name)})),
      defense:initialDefense.map(name=>({id:uid(),name,color:initialColor('defense',name)}))
    }}
  });
  function uid() { return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'id'+Date.now().toString(36)+Math.random().toString(36).slice(2); }
  function load() {
    try {
      const value = localStorage.getItem(KEY);
      if (!value) return defaultState();
      const s = JSON.parse(value);
      if (s.version !== 1 || !Array.isArray(s.matches) || !s.settings?.buttons) throw new Error('形式に互換性がありません');
      s.teamHistory ||= [];
      s.settings.offsetSeconds = Math.max(0,Math.min(30, Number(s.settings.offsetSeconds) || 0));
      return s;
    } catch (e) {
      console.error('データの読み込みに失敗しました',e);
      window.__soccerLoadError = true;
      return defaultState();
    }
  }
  let state = load();
  const resumedMatch = state.matches.find(m => m.status === 'active') || null;
  const ui = {
    page:resumedMatch ? 'record' : 'matches', viewMatchId:resumedMatch?.id || null, editMatchId:null,
    buttonSide:'attack', sheet:null, toast:null, toastTimer:null, lastTap:null,
    suppressButtonClickUntil:0
  };
  const app = document.getElementById('app');
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name,klass='') => `<svg class="ico ${klass}" aria-hidden="true"><use href="#ic-${name}"></use></svg>`;
  const activeMatch = () => state.matches.find(m=>m.status==='active') || null;
  const byId = id => state.matches.find(m=>m.id===id) || null;
  const newestMatch = () => [...state.matches].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))[0] || null;
  const currentRecordMatch = () => activeMatch() || byId(ui.viewMatchId) || newestMatch();
  const contextMatch = () => byId(ui.viewMatchId) || activeMatch() || newestMatch();
  const isPeriod = key => !!PERIODS[key];
  const clockPeriod = m => isPeriod(m?.phase) ? m.phase : (m?.phase==='halftime' ? 'second' : 'extra-second');
  const clockDisplay = m => m ? formatTime(clockPeriod(m),clockSeconds(m)) : '--:--';
  const readableStatus = m => m.status === 'finished' ? '終了' : (m.phase==='halftime'||m.phase==='extra-break' ? '開始待ち' : (m.clock.running ? '計測中' : '一時停止'));
  const teamName = (m, team) => team==='home' ? m.home : m.away;
  const periodName = period => PERIODS[period]?.label ?? '不明';
  const toDateStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  function persist() {
    try { localStorage.setItem(KEY,JSON.stringify(state)); return true; }
    catch (e) { console.error('保存に失敗しました',e); notify('保存に失敗しました。Chromeの空き容量・保存設定を確認してください。',null,true); return false; }
  }
  function savedRender() { persist(); render(); }
  function notify(message, undo=null, error=false) {
    if (ui.toastTimer) clearTimeout(ui.toastTimer);
    ui.toast={message,undo,error}; renderToast();
    ui.toastTimer=setTimeout(()=>{ui.toast=null;renderToast();},undo?5000:2800);
  }
  function renderToast() {
    document.querySelector('#toast')?.remove();
    if (!ui.toast) return;
    const elm=document.createElement('div'); elm.id='toast';
    elm.className='notice-bar'+(ui.toast.error?' error':'');
    elm.innerHTML=`${icon(ui.toast.error?'alert':'check')}<div class="message">${esc(ui.toast.message)}</div>${ui.toast.undo?'<button class="btn small" data-action="undo">取り消し</button>':''}`;
    document.body.append(elm);
  }
  function statusPill(m) {
    const active=m.status==='active';
    return `<span class="pill ${active?'running':'done'}">${active?'<span class="dot"></span>':''}${esc(readableStatus(m))}</span>`;
  }
  function topBar(m) {
    if (ui.page==='record') {
      if (!m) return `<div class="top-fixed"><div class="titlebar"><span class="heading">試合イベント記録</span></div></div>`;
      const p=clockPeriod(m);
      const paused = !m.clock.running;
      return `<div class="top-fixed">
        <div class="titlebar"><span class="heading">試合イベント記録</span>${statusPill(m)}</div>
        <div class="timer-bar"><div class="timer-info"><div class="tiny">${periodName(p)}・${esc(readableStatus(m))}</div>
          <div class="clock" data-clock="${esc(m.id)}">${esc(clockDisplay(m))}</div></div>
          <div class="timer-actions">
            <button class="btn primary" data-action="toggle-timer" ${m.status!=='active'||!isPeriod(m.phase)?'disabled':''}>${icon(paused?'play':'pause','sm')}${paused?'開始':'一時停止'}</button>
            <button class="btn" data-action="timer-menu">${icon('more','sm')} その他</button>
          </div>
        </div>
        ${isPeriod(m.phase) ? `<div class="selection">
          <div class="two-col"><button class="choice-btn team" data-action="select-team" data-team="home" aria-pressed="${m.selection.team==='home'}">${esc(m.home)}</button><button class="choice-btn team" data-action="select-team" data-team="away" aria-pressed="${m.selection.team==='away'}">${esc(m.away)}</button></div>
          <div class="two-col"><button class="choice-btn side" data-action="select-side" data-side="attack" aria-pressed="${m.selection.side==='attack'}">攻撃</button><button class="choice-btn side" data-action="select-side" data-side="defense" aria-pressed="${m.selection.side==='defense'}">守備</button></div>
        </div>`:''}
      </div>`;
    }
    let title = ({history:'イベント履歴',matches:'試合一覧',settings:'設定',newmatch:'新しい試合を作成',editmatch:'試合情報を編集',buttons:'イベントボタン設定',offset:'イベント時刻補正'})[ui.page] || 'サッカーイベントログ';
    const back = ['newmatch','editmatch','buttons','offset'].includes(ui.page);
    const compact=activeMatch();
    return `<div class="top-fixed"><div class="titlebar"><span class="heading">${back?`<button class="icon-btn" data-action="back-page" aria-label="戻る">${icon('back')}</button> `:''}${esc(title)}</span>
      ${compact ? `<button class="compact-clock" data-action="nav" data-page="record">${icon('clock','sm')}<span data-clock="${esc(compact.id)}">${esc(clockDisplay(compact))}</span></button>` : ''}</div></div>`;
  }
  function bottomNav() {
    const pages=[['record','record','記録'],['history','list','履歴'],['matches','calendar','試合'],['settings','settings','設定']];
    const selected = (ui.page==='newmatch'||ui.page==='editmatch')?'matches':(ui.page==='buttons'||ui.page==='offset')?'settings':ui.page;
    return `<nav class="nav" aria-label="画面切り替え">${pages.map(([page,ic,label])=>`<button class="nav-btn ${selected===page?'active':''}" data-action="nav" data-page="${page}" aria-current="${selected===page?'page':'false'}">${icon(ic)}<span>${label}</span></button>`).join('')}</nav>`;
  }
  function renderRecord(m) {
    if (!m) return `<div class="empty">${icon('record')}<h2>最初の試合を作成</h2><p>試合を登録すると、タイマーとイベントボタンが使えるようになります。</p><button class="btn primary" data-action="new-match">${icon('plus')} 新しい試合を作成</button></div>`;
    if (m.phase==='halftime'||m.phase==='extra-break') {
      const half = m.phase==='halftime';
      return `<section class="center-status">${icon('clock','lg')}<div class="status-title">${half?'ハーフタイム':'延長後半 開始待ち'}</div>
        <p>${half?'前半のイベントは保存されています。':'延長前半のイベントは保存されています。'}<br>キックオフに合わせて次のタイマーを開始してください。</p>
        <div class="card"><div class="tiny">前の区分の終了時刻</div><div style="font-size:23px;font-weight:750;margin:6px 0">${esc(m.lastPeriodEnd||'--:--')}</div><div class="tiny">次の開始時刻　${half?'45:00':'105:00'}</div></div>
        <button class="btn primary full" data-action="start-next">${icon('play')} ${half?'後半開始':'延長後半開始'}</button>
        <button class="btn ghost full" data-action="history-for" data-id="${esc(m.id)}">イベントログを確認</button>
        <button class="btn ghost full" data-action="return-prev-phase">${half?'前半':'延長前半'}の記録に戻る</button></section>`;
    }
    const side=m.selection.side || 'attack';
    const list=state.settings.buttons[side];
    const canSelect=Boolean(m.selection.team&&m.selection.side);
    const latest=[...m.events].sort((a,b)=>(b.order||0)-(a.order||0)).slice(0,3);
    return `${m.status==='finished'?`<div class="hint" style="margin-bottom:12px">この試合は終了しています。イベントの追加・編集は引き続き可能です。${m.phase==='second'?'<br>延長戦を行う場合は「その他」から追加できます。':''}</div>`:''}
      <div class="section-head"><h2>${m.selection.side==='defense'?'守備':'攻撃'}イベント</h2><span class="tiny">${list.length}/12ボタン</span></div>
      <div class="event-grid">${list.map((item,index)=>`<button class="event-btn" style="background:${safeColor(item.color)}" data-action="register-event" data-button-id="${esc(item.id)}" data-index="${index}">${esc(item.name)}</button>`).join('')}</div>
      ${!canSelect?'<div class="hint events-help">イベントの登録前に、チームと攻守を選択してください。</div>':''}
      <div class="rule"></div>
      <div class="section-head"><h2>直近のログ</h2><button class="btn small ghost" data-action="history-for" data-id="${esc(m.id)}">すべて見る ${icon('chevron','sm')}</button></div>
      ${latest.length?`<div class="recent-list">${latest.map(e=>logRow(m,e)).join('')}</div>`:'<div class="caption">まだイベントは登録されていません。</div>'}`;
  }
  function logRow(m,e) {
    return `<button class="log-row" data-action="edit-event" data-id="${esc(e.id)}" data-match-id="${esc(m.id)}">
       <div class="first-line"><span class="time">${esc(formatTime(e.period,e.seconds))}</span><span class="event-name">${esc(e.name)}</span>${e.memo?icon('note','sm'):''}${icon('chevron','sm')}</div>
       <div class="meta">${esc(teamName(m,e.team))} / ${e.side==='attack'?'攻撃':'守備'}</div></button>`;
  }
  function renderHistory(m) {
    if (!m) return `<div class="empty">${icon('list')}<h2>イベント履歴がありません</h2><p>試合を作成すると履歴を表示できます。</p><button class="btn primary" data-action="new-match">新しい試合を作成</button></div>`;
    const events=chronological(m.events);
    let prev=null;
    const rows=events.map(e=>{ const separator=prev!==e.period?`<div class="split-label">${esc(periodName(e.period))}</div>`:''; prev=e.period; return separator+logRow(m,e); }).join('');
    return `<div class="page-intro"><div><strong>${esc(m.home)} vs ${esc(m.away)}</strong><div class="caption">${esc(m.date.replace(/-/g,'/'))} / ${esc(m.competition)} / ${events.length}件・時刻順</div></div></div>
      <div class="section-head"><h2>イベント一覧</h2><button class="btn primary small" data-action="add-event" data-id="${esc(m.id)}">${icon('plus','sm')} 追加</button></div>
      ${events.length?`<div class="history-list">${rows}</div>`:`<div class="empty"><p>この試合にはまだイベントがありません。</p><button class="btn primary" data-action="add-event" data-id="${esc(m.id)}">イベントを追加</button></div>`}`;
  }
  function renderMatches() {
    const matches=[...state.matches].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
    return `<div class="page-intro"><div><strong>保存済みの試合</strong><div class="caption">${matches.length}試合・日付の新しい順</div></div>
      <button class="btn primary small" data-action="new-match">${icon('plus','sm')} 新規作成</button></div>
      ${activeMatch()?'<div class="hint" style="margin-bottom:12px">記録中の試合は1件だけです。別の試合を始めるには現在の試合を終了してください。</div>':''}
      ${matches.length?`<div class="match-list">${matches.map(m=>`<div class="match-row">
          <div class="date">${esc(m.date.slice(5).replace('-','/'))}</div>
          <button class="match-body" data-action="history-for" data-id="${esc(m.id)}" style="background:none;border:0;padding:0;color:#fff;text-align:left;min-width:0"><div class="pair">${esc(m.home)} vs ${esc(m.away)}</div><div class="minor">${esc(m.competition)} · ${m.events.length}件 · ${esc(readableStatus(m))}</div></button>
          <div class="match-actions"><button class="icon-btn" aria-label="試合を編集" data-action="edit-match" data-id="${esc(m.id)}">${icon('edit')}</button><button class="icon-btn delete" aria-label="試合を削除" data-action="delete-match" data-id="${esc(m.id)}">${icon('trash')}</button></div>
        </div>`).join('')}</div>`:'<div class="empty"><h2>保存済みの試合はありません</h2><p>「新規作成」から試合情報を登録してください。</p></div>'}`;
  }
  function matchForm(m) {
    return `<form id="match-form" class="form" autocomplete="off">
      <div class="field"><label for="match-date">試合日 *</label><input id="match-date" type="date" name="date" required value="${esc(m?.date||toDateStr())}"></div>
      <div class="field"><label for="match-competition">大会名 *</label><select id="match-competition" name="competition" required>${COMPETITIONS.map(n=>`<option value="${esc(n)}" ${n===(m?.competition||'J1リーグ')?'selected':''}>${esc(n)}</option>`).join('')}</select></div>
      <div class="field"><label for="match-home">ホームチーム *</label><input id="match-home" name="home" maxlength="48" list="history-teams" placeholder="チーム名を入力" required value="${esc(m?.home||'')}"></div>
      <div class="field"><label for="match-away">アウェイチーム *</label><input id="match-away" name="away" maxlength="48" list="history-teams" placeholder="チーム名を入力" required value="${esc(m?.away||'')}"></div>
      <datalist id="history-teams">${state.teamHistory.map(s=>`<option value="${esc(s)}"></option>`).join('')}</datalist>
      <button class="btn primary full" type="submit">${icon('check')} ${m?'変更を保存':'試合を作成'}</button>
      <div class="footer-note">すべて必須項目です。チーム名は過去の入力履歴からも選べます。</div>
    </form>`;
  }
  function renderSettings() {
    return `<div class="settings-list">
      <button class="settings-row" data-action="settings-buttons">${icon('record','lg')}<span class="grow"><div class="name">イベントボタン設定</div><div class="details">攻撃・守備の名称、色、並び順を編集</div></span>${icon('chevron')}</button>
      <button class="settings-row" data-action="settings-offset">${icon('clock','lg')}<span class="grow"><div class="name">イベント時刻補正</div><div class="details">現在の設定：−${state.settings.offsetSeconds}秒（0〜30秒）</div></span>${icon('chevron')}</button>
      <div class="card" style="margin-top:9px"><strong>データの保存</strong><p class="caption">試合・イベント・設定はこのブラウザ内に自動保存します。CSV出力・バックアップ機能はありません。Chromeのサイトデータ削除や端末故障で消失する可能性があります。</p></div>
      <div class="card"><strong>オフライン利用</strong><p class="caption">初回は通信できる環境でアクセスしてください。次回以降は保存済みのアプリファイルから起動する構成です。iOS側でキャッシュが消去されると、再度通信が必要になります。</p></div>
    </div>`;
  }
  function renderButtonsSettings() {
    const side=ui.buttonSide;
    const items=state.settings.buttons[side];
    return `<div class="tab-segment"><button class="btn ${side==='attack'?'primary':''}" aria-pressed="${side==='attack'}" data-action="settings-side" data-side="attack">攻撃</button><button class="btn ${side==='defense'?'primary':''}" aria-pressed="${side==='defense'}" data-action="settings-side" data-side="defense">守備</button></div>
      <p class="caption">ボタンをタップして名称・色を編集します。長押しして別のボタン上で離すと、並び替えられます。</p>
      <div class="section-head"><h2>${side==='attack'?'攻撃':'守備'}イベント</h2><span class="tiny">${items.length}/12</span></div>
      <div class="event-grid settings-grid" id="sortable-grid">${items.map((item,i)=>`<button class="event-btn sortable-btn" style="background:${safeColor(item.color)}" data-action="edit-button" data-index="${i}" data-side="${side}"><span class="slot-index">${i+1}</span>${esc(item.name)}</button>`).join('')}
        ${items.length<12?`<button class="event-btn add-tile" data-action="add-button">${icon('plus')}<br>追加</button>`:''}</div>
      <p class="footer-note">登録数は各12個まで。登録済みのログは、ボタン名を変更・削除しても変化しません。</p>`;
  }
  function renderOffset() {
    return `<div class="card form"><strong>イベント登録時の時刻補正</strong><p class="caption">ボタンをタップした時刻から、設定した秒数を差し引いて記録します。過去のログには影響しません。</p>
      <div class="stepper"><button class="btn" data-action="offset-step" data-step="-1">−</button><strong>${state.settings.offsetSeconds}秒</strong><button class="btn" data-action="offset-step" data-step="1">＋</button></div>
      <div class="field"><label for="offset-range">0〜30秒（1秒刻み）</label><input id="offset-range" type="range" min="0" max="30" step="1" value="${state.settings.offsetSeconds}" data-action="offset-input" style="padding:0;accent-color:#75a8fa;height:36px"></div>
      <div class="hint">例：23:42でイベントボタンを押し、補正が3秒なら「23:39」で記録します。</div>
    </div>`;
  }
  function mainContent() {
    const m=ui.page==='record'?currentRecordMatch():contextMatch();
    if (ui.page==='record') return renderRecord(m);
    if (ui.page==='history') return renderHistory(m);
    if (ui.page==='matches') return renderMatches();
    if (ui.page==='settings') return renderSettings();
    if (ui.page==='newmatch') return matchForm(null);
    if (ui.page==='editmatch') return matchForm(byId(ui.editMatchId));
    if (ui.page==='buttons') return renderButtonsSettings();
    if (ui.page==='offset') return renderOffset();
    return '';
  }
  const safeColor = c => /^#[0-9a-fA-F]{6}$/.test(c||'')?c:'#344054';
  function render() {
    const selected=ui.page==='record'?currentRecordMatch():null;
    app.innerHTML=`<div class="shell">${topBar(selected)}<main class="page" id="page-content">${mainContent()}</main>${bottomNav()}</div>${renderSheet()}`;
    bindSorting();
    renderToast();
    refreshClock();
  }
  function sheetFrame(title,content) {
    return `<div class="sheet-shade" data-overlay="true"><section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-grab"></div><div class="sheet-header"><div class="sheet-title">${esc(title)}</div><button class="icon-btn" data-action="close-sheet" aria-label="閉じる">${icon('close')}</button></div><div class="sheet-content">${content}</div></section></div>`;
  }
  function renderSheet() {
    const sheet=ui.sheet;
    if (!sheet) return '';
    const m=byId(sheet.matchId);
    if (sheet.type==='confirm') return sheetFrame(sheet.title,`<p class="small-text muted" style="line-height:1.65;margin:0">${esc(sheet.message)}</p>${sheet.detail?`<div class="warn">${esc(sheet.detail)}</div>`:''}
      <button class="btn ${sheet.danger?'danger':'primary'} full" data-action="confirm-execute">${esc(sheet.ok||'実行する')}</button><button class="btn ghost full" data-action="close-sheet">キャンセル</button>`);
    if (sheet.type==='timer-menu') {
      if (!m) return '';
      const period=m.phase;
      let nextAction='';
      if (m.status==='active') {
        if (period==='first') nextAction='<button class="btn full" data-action="request-end-phase">前半終了 → ハーフタイム</button>';
        if (period==='second') nextAction='<button class="btn full" data-action="request-end-phase">後半終了 → 試合終了</button>';
        if (period==='extra-first') nextAction='<button class="btn full" data-action="request-end-phase">延長前半終了 → 開始待ち</button>';
        if (period==='extra-second') nextAction='<button class="btn full" data-action="request-end-phase">延長後半終了 → 試合終了</button>';
      } else {
        nextAction=period==='second'?'<button class="btn primary full" data-action="request-extra">延長戦を追加する</button>':'';
        nextAction+='<button class="btn full" data-action="request-reopen">試合の記録を再開</button>';
      }
      return sheetFrame('タイマー操作',`<div class="display-time mono">${esc(clockDisplay(m))}</div>
        <div class="caption">${esc(periodName(clockPeriod(m)))} / ${esc(readableStatus(m))}</div>
        ${isPeriod(period)?'<button class="btn full" data-action="open-time-adjust">'+icon('edit','sm')+' 時刻を修正</button>':''}
        ${nextAction}
        <button class="btn ghost full" data-action="close-sheet">戻る</button>`);
    }
    if (sheet.type==='time-adjust') {
      const initial=sheet.target;
      const parsed=parseTime(m.phase,sheet.timeText);
      const diff=(parsed??initial)-clockSeconds(m);
      return sheetFrame('試合タイマーの時刻修正',`<div class="caption">タイマーを動かしたまま修正できます。試合時刻はアディショナルタイム形式でも入力可能です。</div>
        <div class="field"><label for="time-adjust-input">修正後の時刻（${periodName(m.phase)}）</label><input id="time-adjust-input" data-action="time-text" value="${esc(sheet.timeText)}" placeholder="例：45+2:15"></div>
        <div class="sheet-buttons">${[-10,-1,1,10].map(n=>`<button class="btn" data-action="time-step" data-step="${n}">${n>0?'+':''}${n}秒</button>`).join('')}</div>
        <div class="hint">補正した秒数を、今後のイベントだけに適用するか、過去のイベントもまとめて補正するかを選択します。</div>
        <button class="btn primary full" data-action="apply-time" data-scope="future">今後のイベントのみ補正</button>
        <button class="btn full" data-action="apply-time" data-scope="all">過去のイベントも一括補正</button>`);
    }
    if (sheet.type==='event') {
      const d=sheet.draft;
      const list=state.settings.buttons[d.side].map(e=>e.name);
      if (d.name && !list.includes(d.name)) list.unshift(d.name);
      return sheetFrame(sheet.mode==='edit'?'イベント編集':'イベント追加',`
        <div class="field"><label for="event-period">試合区分</label><select id="event-period" data-action="event-field" data-field="period">${Object.keys(PERIODS).filter(k=>m.phase.startsWith('extra')||k==='first'||k==='second').map(k=>`<option value="${k}" ${d.period===k?'selected':''}>${periodName(k)}</option>`).join('')}</select></div>
        <div class="field"><label for="event-time">試合時刻（例：23:39 / 45+2:15）</label><input id="event-time" data-action="event-field" data-field="timeText" value="${esc(d.timeText)}" inputmode="text" autocomplete="off"></div>
        <div class="sheet-buttons">${[-10,-1,1,10].map(n=>`<button class="btn" data-action="event-time-step" data-step="${n}">${n>0?'+':''}${n}秒</button>`).join('')}</div>
        <div class="two-col"><div class="field"><label>チーム</label><select data-action="event-field" data-field="team"><option value="home" ${d.team==='home'?'selected':''}>${esc(m.home)}</option><option value="away" ${d.team==='away'?'selected':''}>${esc(m.away)}</option></select></div>
        <div class="field"><label>攻守</label><select data-action="event-field" data-field="side"><option value="attack" ${d.side==='attack'?'selected':''}>攻撃</option><option value="defense" ${d.side==='defense'?'selected':''}>守備</option></select></div></div>
        <div class="field"><label>イベント</label><select data-action="event-field" data-field="name">${list.map(n=>`<option value="${esc(n)}" ${d.name===n?'selected':''}>${esc(n)}</option>`).join('')}</select></div>
        <div class="field"><label>メモ（任意）</label><textarea data-action="event-field" data-field="memo" placeholder="プレーの特徴や見返したいポイント">${esc(d.memo)}</textarea></div>
        <button class="btn primary full" data-action="save-event">${sheet.mode==='edit'?'変更を保存':'イベントを追加'}</button>
        ${sheet.mode==='edit'?'<button class="btn danger full" data-action="delete-event">'+icon('trash','sm')+' イベントを削除</button>':''}`);
    }
    if (sheet.type==='event-paused') {
      const e=sheet.pending;
      return sheetFrame('タイマーが停止しています',`<div class="warn">停止中の時刻を使ってイベントを登録しますか？タイマーは停止したままになります。</div>
        <div class="card"><div class="caption">${esc(periodName(e.period))} / 記録時刻</div><div class="display-time" style="margin-top:8px">${esc(formatTime(e.period,e.seconds))}</div>
        <p class="small-text">${esc(teamName(m,e.team))} / ${e.side==='attack'?'攻撃':'守備'} / ${esc(e.name)}</p></div>
        <button class="btn primary full" data-action="confirm-paused-event">この時刻で登録</button><button class="btn ghost full" data-action="close-sheet">キャンセル</button>`);
    }
    if (sheet.type==='edit-button') {
      const d=sheet.draft;
      return sheetFrame('イベントボタンを編集',`
        <div class="field"><label>イベント名</label><input maxlength="28" data-action="button-name" value="${esc(d.name)}"></div>
        <div class="field"><label>ボタンの色</label><div class="palettes">${COLORS.map(color=>`<button class="swatch ${safeColor(d.color).toLowerCase()===color?'current':''}" style="background:${color}" data-action="choose-color" data-color="${color}" aria-label="色 ${color}"></button>`).join('')}</div><input type="color" value="${safeColor(d.color)}" data-action="custom-color"></div>
        <div class="field"><label>並び替え</label><div class="two-col"><button class="btn" data-action="move-button" data-move="-1">${icon('back','sm')} 前へ</button><button class="btn" data-action="move-button" data-move="1">後ろへ ${icon('chevron','sm')}</button></div></div>
        <button class="btn primary full" data-action="save-button">ボタンを保存</button>
        <button class="btn danger full" data-action="delete-button">ボタンを削除</button>`);
    }
    if (sheet.type==='add-button') {
      return sheetFrame('イベントボタンを追加',`
        <div class="field"><label>イベント名</label><input maxlength="28" data-action="button-name" value="${esc(sheet.draft.name)}" placeholder="新しいイベント名"></div>
        <div class="field"><label>色</label><div class="palettes">${COLORS.map(color=>`<button class="swatch ${safeColor(sheet.draft.color).toLowerCase()===color?'current':''}" style="background:${color}" data-action="choose-color" data-color="${color}" aria-label="色 ${color}"></button>`).join('')}</div><input type="color" value="${safeColor(sheet.draft.color)}" data-action="custom-color"></div>
        <button class="btn primary full" data-action="save-button">イベントを追加</button>`);
    }
    return '';
  }
  function openConfirm(title,message,kind,payload={},options={}) {
    ui.sheet={type:'confirm',title,message,kind,payload,ok:options.ok||'実行する',detail:options.detail||'',danger:Boolean(options.danger)};
    render();
  }
  function openEvent(m,event=null) {
    if (!m) return;
    const period=event?.period || (isPeriod(m.phase)?m.phase:'first');
    const side=event?.side || m.selection.side || 'attack';
    const team=event?.team || m.selection.team || 'home';
    const seconds=event ? event.seconds : PERIODS[period].start;
    ui.sheet={type:'event',mode:event?'edit':'add',matchId:m.id,eventId:event?.id||null,
      draft:{period,seconds,timeText:formatTime(period,seconds),side,team,
        name:event?.name||state.settings.buttons[side][0]?.name||'',memo:event?.memo||''}};
    render();
  }
  function submitMatch() {
    const form=document.querySelector('#match-form');
    if (!form || !form.reportValidity()) return;
    const f=new FormData(form), date=f.get('date'), competition=f.get('competition'), home=String(f.get('home')||'').trim(),away=String(f.get('away')||'').trim();
    if (!date||!COMPETITIONS.includes(competition)||!home||!away) {notify('4項目をすべて入力してください。',null,true);return;}
    if (home===away) {notify('ホームとアウェイには別のチームを入力してください。',null,true);return;}
    if (ui.page==='newmatch') {
      if (activeMatch()) {notify('記録中の試合を終了してから新規作成してください。',null,true);return;}
      const m={id:uid(),date,competition,home,away,status:'active',phase:'first',
        clock:{seconds:0,anchorWallMs:0,running:false},selection:{team:null,side:null},
        events:[],nextEventOrder:0,lastPeriodEnd:'',lastPeriodEndSeconds:0};
      state.matches.push(m);
      ui.viewMatchId=m.id; ui.page='record';
    } else {
      const m=byId(ui.editMatchId);
      if(!m) return;
      Object.assign(m,{date,competition,home,away});
      ui.viewMatchId=m.id;ui.page='matches';
    }
    for (const t of [home,away]) if (!state.teamHistory.includes(t)) state.teamHistory.push(t);
    savedRender(); notify(ui.page==='record'?'試合を作成しました。開始ボタンで計測できます。':'試合情報を更新しました。');
  }
  function toggleTimer(m) {
    if (!m||m.status!=='active'||!isPeriod(m.phase)) return;
    if (m.clock.running) {
      m.clock.seconds=clockSeconds(m);m.clock.running=false;m.clock.anchorWallMs=0;
    } else {
      m.clock.seconds=clampSeconds(m.phase,m.clock.seconds);
      m.clock.anchorWallMs=Date.now();m.clock.running=true;
    }
    savedRender();
  }
  function endPhase(m) {
    if(!m||m.status!=='active')return;
    const period=m.phase,seconds=clockSeconds(m);
    m.clock.seconds=seconds;m.clock.anchorWallMs=0;m.clock.running=false;
    if(period==='first'||period==='extra-first') {
      m.lastPeriodEnd=formatTime(period,seconds);
      m.lastPeriodEndSeconds=seconds;
      m.phase=period==='first'?'halftime':'extra-break';
      m.clock.seconds=period==='first'?2700:6300;
    } else if(period==='second'||period==='extra-second') {
      m.status='finished';
    }
    ui.sheet=null; savedRender();
  }
  function startNext(m) {
    if (!m||m.status!=='active')return;
    if (m.phase==='halftime') m.phase='second';
    else if(m.phase==='extra-break')m.phase='extra-second';
    else return;
    m.clock.seconds=PERIODS[m.phase].start;
    m.clock.anchorWallMs=Date.now();m.clock.running=true;
    savedRender();
  }
  function adjustClock(m, delta, scope) {
    if (!m||!isPeriod(m.phase)||!Number.isFinite(delta))return;
    const now=Date.now();
    m.clock.seconds=clampSeconds(m.phase, clockSeconds(m,now)+delta);
    m.clock.anchorWallMs=m.clock.running?now:0;
    if(scope==='all') {
      m.events.forEach(e=>{e.seconds=clampSeconds(e.period,e.seconds+delta);});
    }
    ui.sheet=null;
    savedRender();
    notify(scope==='all'?'タイマーと登録済みイベントの時刻を補正しました。':'タイマーを補正しました。過去のイベントは変更していません。');
  }
  function reopenMatch(m) {
    if(!m||m.status!=='finished')return;
    if (activeMatch()) {ui.sheet=null;notify('別の試合が記録中です。',null,true);return;}
    m.status='active';m.clock.running=false;m.clock.anchorWallMs=0;ui.sheet=null;ui.page='record';ui.viewMatchId=m.id;savedRender();
  }
  function addExtra(m) {
    if (!m||m.status!=='finished'||m.phase!=='second') return;
    if (activeMatch()) {ui.sheet=null;notify('別の試合が記録中です。',null,true);return;}
    m.status='active';m.phase='extra-first';m.clock={seconds:5400,anchorWallMs:0,running:false};
    ui.sheet=null;ui.page='record';ui.viewMatchId=m.id;savedRender();notify('延長前半の開始待ちです。キックオフ時に開始してください。');
  }
  function returnPrev(m) {
    if(!m || (m.phase!=='halftime' && m.phase!=='extra-break'))return;
    m.phase=m.phase==='halftime'?'first':'extra-first';
    m.clock={seconds:m.lastPeriodEndSeconds||PERIODS[m.phase].end,anchorWallMs:0,running:false};
    ui.sheet=null;savedRender();
  }
  function commitEvent(m,event) {
    if (!m)return;
    const now=Date.now();
    if (ui.lastTap && now-ui.lastTap.time <500 && ui.lastTap.buttonId===event.buttonId && ui.lastTap.matchId===m.id && ui.lastTap.team===event.team && ui.lastTap.side===event.side) {
      ui.sheet=null;render();notify('連続タップを検出したため、重複登録を防止しました。');return;
    }
    const id=uid();
    m.nextEventOrder=(m.nextEventOrder||0)+1;
    m.events.push({id,period:event.period,seconds:event.seconds,team:event.team,side:event.side,name:event.name,memo:'',order:m.nextEventOrder});
    ui.lastTap={time:now,buttonId:event.buttonId,matchId:m.id,team:event.team,side:event.side};
    ui.sheet=null;
    savedRender();
    notify(`${formatTime(event.period,event.seconds)}　${event.name} を登録しました`,{matchId:m.id,eventId:id});
  }
  function registerEvent(buttonId) {
    const m=currentRecordMatch();
    if(!m||!isPeriod(m.phase))return;
    const side=m.selection.side;
    if (!side||!m.selection.team) {notify('チームと攻守を選択してください。',null,true);return;}
    const b=state.settings.buttons[side].find(x=>x.id===buttonId);
    if(!b)return;
    const seconds=clampSeconds(m.phase,clockSeconds(m)-state.settings.offsetSeconds);
    const event={period:m.phase,seconds,team:m.selection.team,side,name:b.name,buttonId:b.id};
    if(!m.clock.running) {
      ui.sheet={type:'event-paused',matchId:m.id,pending:event};render();return;
    }
    commitEvent(m,event);
  }
  function saveEvent() {
    const sh=ui.sheet;if(!sh||sh.type!=='event')return;
    const d=sh.draft,m=byId(sh.matchId);
    if(!m) return;
    const seconds=parseTime(d.period,d.timeText);
    if(seconds===null) {notify('時刻の形式が正しくありません。例：23:15 または 45+2:15',null,true);return;}
    if(!['home','away'].includes(d.team)||!['attack','defense'].includes(d.side)||!d.name) {notify('必須項目を入力してください。',null,true);return;}
    if(sh.mode==='edit') {
      const e=m.events.find(e=>e.id===sh.eventId);if(!e)return;
      Object.assign(e,{period:d.period,seconds,team:d.team,side:d.side,name:d.name,memo:d.memo.trim()});
    } else {
      m.nextEventOrder=(m.nextEventOrder||0)+1;
      m.events.push({id:uid(),period:d.period,seconds,team:d.team,side:d.side,name:d.name,memo:d.memo.trim(),order:m.nextEventOrder});
    }
    ui.sheet=null;savedRender();notify(sh.mode==='edit'?'イベントを更新しました。':'イベントを追加しました。');
  }
  function saveButton() {
    const sh=ui.sheet;
    if(!sh||!['add-button','edit-button'].includes(sh.type))return;
    const side=ui.buttonSide;
    const list=state.settings.buttons[side];
    const name=sh.draft.name.trim().replace(/\s+/g,' ');
    if(!name){notify('イベント名を入力してください。',null,true);return;}
    if(list.some((b,i)=>b.name===name && (sh.type==='add-button'||i!==sh.index))){notify('同じ名前のイベントがすでにあります。',null,true);return;}
    if(sh.type==='add-button') {
      if(list.length>=12){notify('ボタンは12個までです。',null,true);return;}
      list.push({id:uid(),name,color:safeColor(sh.draft.color)});
    } else {
      if(!list[sh.index])return;
      list[sh.index].name=name;list[sh.index].color=safeColor(sh.draft.color);
    }
    ui.sheet=null;savedRender();notify('イベントボタン設定を保存しました。');
  }
  function moveButton(side,from,to) {
    const list=state.settings.buttons[side];
    if(from<0||to<0||from>=list.length||to>=list.length||from===to)return;
    list.splice(to,0,list.splice(from,1)[0]);
    savedRender();
  }
  function executeConfirmation() {
    const sh=ui.sheet;
    if(!sh||sh.type!=='confirm')return;
    const m=byId(sh.payload.matchId);
    switch(sh.kind) {
      case 'end-phase': endPhase(m);return;
      case 'reopen': reopenMatch(m);return;
      case 'extra': addExtra(m);return;
      case 'return-prev':returnPrev(m);return;
      case 'time-all': adjustClock(m,sh.payload.delta,'all');return;
      case 'delete-match':
        state.matches=state.matches.filter(x=>x.id!==sh.payload.matchId);
        if(ui.viewMatchId===sh.payload.matchId) ui.viewMatchId=null;
        ui.sheet=null;ui.page='matches';savedRender();notify('試合とイベントログを削除しました。');return;
      case 'delete-event':
        if (m) m.events=m.events.filter(e=>e.id!==sh.payload.eventId);
        ui.sheet=null;savedRender();notify('イベントを削除しました。');return;
      case 'delete-button':
        state.settings.buttons[sh.payload.side].splice(sh.payload.index,1);
        ui.sheet=null;savedRender();notify('イベントボタンを削除しました。');return;
    }
    ui.sheet=null;render();
  }
  function refreshClock() {
    const clocks=document.querySelectorAll('[data-clock]');
    for(const node of clocks) {
      const m=byId(node.dataset.clock);
      if(m){const text=clockDisplay(m);if(node.textContent!==text)node.textContent=text;
        if(node.classList.contains('clock'))node.classList.toggle('long',text.length>8);
      }
    }
  }
  function bindSorting() {
    document.querySelectorAll('.sortable-btn').forEach(tile=>{
      let timer=0,dragging=false,startX=0,startY=0;
      const cancel=()=>{clearTimeout(timer);tile.classList.remove('dragging');};
      tile.addEventListener('pointerdown',ev=>{
        if(ev.button!==0)return;
        startX=ev.clientX;startY=ev.clientY;
        timer=setTimeout(()=>{
          dragging=true;tile.classList.add('dragging');
          ui.suppressButtonClickUntil=Date.now()+600;
        },330);
      });
      tile.addEventListener('pointermove',ev=>{
        if(!dragging && (Math.abs(ev.clientX-startX)>12||Math.abs(ev.clientY-startY)>12))clearTimeout(timer);
        if(dragging)ev.preventDefault();
      });
      tile.addEventListener('pointerup',ev=>{
        clearTimeout(timer);
        if(dragging) {
          const dest=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.sortable-btn');
          const from=Number(tile.dataset.index);
          const to=dest?Number(dest.dataset.index):from;
          dragging=false;cancel();
          ui.suppressButtonClickUntil=Date.now()+600;
          if(from!==to)moveButton(ui.buttonSide,from,to);
          else render();
        }
      });
      tile.addEventListener('pointercancel',()=>{dragging=false;cancel();});
      tile.addEventListener('contextmenu',ev=>ev.preventDefault());
    });
  }
  function go(page) {
    ui.sheet=null;
    if(page==='record') {const m=activeMatch()||contextMatch();ui.viewMatchId=m?.id||null;}
    if(page==='history' && !byId(ui.viewMatchId)) ui.viewMatchId=activeMatch()?.id||newestMatch()?.id||null;
    ui.page=page;render();
  }
  document.addEventListener('submit',event=>{
    if(event.target?.id==='match-form'){event.preventDefault();submitMatch();}
  });
  document.addEventListener('input',event=>{
    const target=event.target;
    const action=target.dataset?.action;
    if(action==='event-field' && ui.sheet?.type==='event') {
      const field=target.dataset.field;
      if(['timeText','memo'].includes(field))ui.sheet.draft[field]=target.value;
    }
    if(action==='button-name' && ['edit-button','add-button'].includes(ui.sheet?.type))ui.sheet.draft.name=target.value;
  });
  document.addEventListener('change',event=>{
    const target=event.target;
    const action=target.dataset?.action;
    if(action==='event-field' && ui.sheet?.type==='event') {
      const field=target.dataset.field, d=ui.sheet.draft;
      d[field]=target.value;
      if(field==='period') {
        d.seconds=PERIODS[d.period].start;
        d.timeText=formatTime(d.period,d.seconds);
      }
      if(field==='side')d.name=state.settings.buttons[d.side][0]?.name||'';
      if(field==='period'||field==='side') render();
    }
    if(action==='custom-color'&&['edit-button','add-button'].includes(ui.sheet?.type)) {ui.sheet.draft.color=target.value;render();}
    if(action==='offset-input') {state.settings.offsetSeconds=Math.max(0,Math.min(30,Number(target.value)||0));savedRender();}
  });
  document.addEventListener('click',event=>{
    if(event.target?.dataset?.overlay==='true'){ui.sheet=null;render();return;}
    const btn=event.target.closest('[data-action]');if(!btn)return;
    const action=btn.dataset.action;
    const m=currentRecordMatch();
    switch(action) {
      case 'nav':go(btn.dataset.page);break;
      case 'back-page':go(ui.page==='buttons'||ui.page==='offset'?'settings':'matches');break;
      case 'new-match':
        if(activeMatch()) {notify('先に記録中の試合を終了してください。',null,true);break;}
        ui.page='newmatch';ui.sheet=null;render();break;
      case 'edit-match':ui.editMatchId=btn.dataset.id;ui.page='editmatch';render();break;
      case 'delete-match': {
        const target=byId(btn.dataset.id);if(!target)return;
        openConfirm('試合を削除しますか？',`${target.home} vs ${target.away} とイベント ${target.events.length}件を完全に削除します。`,'delete-match',{matchId:target.id},{danger:true,ok:'試合を完全に削除'});break;
      }
      case 'history-for':ui.viewMatchId=btn.dataset.id;ui.page='history';ui.sheet=null;render();break;
      case 'select-team':if(m){m.selection.team=btn.dataset.team;savedRender();}break;
      case 'select-side':if(m){m.selection.side=btn.dataset.side;savedRender();}break;
      case 'toggle-timer':toggleTimer(m);break;
      case 'timer-menu':if(m){ui.sheet={type:'timer-menu',matchId:m.id};render();}break;
      case 'close-sheet':ui.sheet=null;render();break;
      case 'request-end-phase':{
        const target=byId(ui.sheet?.matchId);if(!target)return;
        const dest=target.phase==='first'?'ハーフタイム':target.phase==='second'?'試合終了':target.phase==='extra-first'?'延長後半の開始待ち':'試合終了';
        openConfirm(`${periodName(target.phase)}を終了しますか？`,`タイマーを停止し、${dest}に移行します。`,'end-phase',{matchId:target.id},{ok:'終了を確定'});break;
      }
      case 'request-extra':{
        const target=byId(ui.sheet?.matchId);if(target)openConfirm('延長戦を追加しますか？','延長前半を90:00から開始できるようにします。','extra',{matchId:target.id},{ok:'延長戦を追加'});break;
      }
      case 'request-reopen':{
        const target=byId(ui.sheet?.matchId);if(target)openConfirm('記録を再開しますか？','終了した試合を記録中に戻します。タイマーは一時停止状態から再開できます。','reopen',{matchId:target.id},{ok:'記録を再開'});break;
      }
      case 'return-prev-phase':{
        const target=m;
        if(target)openConfirm('前の区分へ戻りますか？','前の区分の終了時刻でタイマーを停止した状態に戻します。','return-prev',{matchId:target.id},{ok:'戻る'});break;
      }
      case 'start-next':startNext(m);break;
      case 'open-time-adjust':{
        const target=byId(ui.sheet?.matchId);if(!target||!isPeriod(target.phase))return;
        const time=clockSeconds(target);
        ui.sheet={type:'time-adjust',matchId:target.id,target:time,timeText:formatTime(target.phase,time)};render();break;
      }
      case 'time-step':{
        const sh=ui.sheet,target=byId(sh?.matchId);
        if(!target)return;
        const parsed=parseTime(target.phase,sh.timeText);
        sh.target=clampSeconds(target.phase,(parsed??sh.target)+Number(btn.dataset.step));
        sh.timeText=formatTime(target.phase,sh.target);
        render();break;
      }
      case 'apply-time':{
        const sh=ui.sheet,target=byId(sh?.matchId);
        if(!target)return;
        const parsed=parseTime(target.phase,sh.timeText);
        if(parsed===null) {notify('正しい試合時刻を入力してください。',null,true);return;}
        const delta=parsed-clockSeconds(target);
        if(btn.dataset.scope==='all') {
          openConfirm('過去のイベントも補正しますか？',`現在のタイマーを${delta>=0?'+':''}${delta}秒調整し、登録済みイベント${target.events.length}件の試合時刻にも同じ秒数を反映します。`,'time-all',{matchId:target.id,delta},{ok:'全イベントに反映',detail:'別の試合区分のイベントも対象です。各区分の開始時刻より前には戻しません。'});
        } else adjustClock(target,delta,'future');
        break;
      }
      case 'confirm-execute':executeConfirmation();break;
      case 'register-event':registerEvent(btn.dataset.buttonId);break;
      case 'confirm-paused-event':{
        const sh=ui.sheet;
        if(sh?.type==='event-paused')commitEvent(byId(sh.matchId),sh.pending);
        break;
      }
      case 'undo':{
        const t=ui.toast?.undo;if(!t)return;
        const target=byId(t.matchId);if(target){target.events=target.events.filter(e=>e.id!==t.eventId);persist();}
        ui.toast=null;if(ui.toastTimer)clearTimeout(ui.toastTimer);render();break;
      }
      case 'add-event':openEvent(byId(btn.dataset.id));break;
      case 'edit-event':{
        const target=byId(btn.dataset.matchId),evt=target?.events.find(e=>e.id===btn.dataset.id);
        if(evt)openEvent(target,evt);break;
      }
      case 'event-time-step':{
        const sh=ui.sheet;
        if(sh?.type!=='event')return;
        const d=sh.draft,parsed=parseTime(d.period,d.timeText);
        d.seconds=clampSeconds(d.period,(parsed??d.seconds)+Number(btn.dataset.step));
        d.timeText=formatTime(d.period,d.seconds);render();break;
      }
      case 'save-event':saveEvent();break;
      case 'delete-event':{
        const sh=ui.sheet,target=byId(sh?.matchId);
        if(target)openConfirm('イベントを削除しますか？',`${formatTime(sh.draft.period,parseTime(sh.draft.period,sh.draft.timeText)??sh.draft.seconds)} のイベントを削除します。`,'delete-event',{matchId:target.id,eventId:sh.eventId},{ok:'イベントを削除',danger:true});break;
      }
      case 'settings-buttons':ui.page='buttons';ui.buttonSide='attack';render();break;
      case 'settings-offset':ui.page='offset';render();break;
      case 'settings-side':ui.buttonSide=btn.dataset.side;render();break;
      case 'offset-step':state.settings.offsetSeconds=Math.max(0,Math.min(30,state.settings.offsetSeconds+Number(btn.dataset.step)));savedRender();break;
      case 'edit-button':{
        if(Date.now()<ui.suppressButtonClickUntil)return;
        const side=btn.dataset.side,index=Number(btn.dataset.index),item=state.settings.buttons[side][index];
        if(!item)return;
        ui.sheet={type:'edit-button',side,index,draft:{name:item.name,color:item.color}};render();break;
      }
      case 'add-button':
        if(state.settings.buttons[ui.buttonSide].length>=12){notify('上限の12個に達しています。',null,true);return;}
        ui.sheet={type:'add-button',draft:{name:'',color:'#344054'}};render();break;
      case 'choose-color':if(['edit-button','add-button'].includes(ui.sheet?.type)){ui.sheet.draft.color=btn.dataset.color;render();}break;
      case 'move-button':{
        const sh=ui.sheet;if(sh?.type!=='edit-button')return;
        const to=sh.index+Number(btn.dataset.move);
        const list=state.settings.buttons[sh.side];
        if(to<0||to>=list.length)return;
        list.splice(to,0,list.splice(sh.index,1)[0]);sh.index=to;persist();render();break;
      }
      case 'save-button':saveButton();break;
      case 'delete-button':{
        const sh=ui.sheet;if(sh?.type!=='edit-button')return;
        openConfirm('イベントボタンを削除しますか？',`「${sh.draft.name}」のボタンを削除します。登録済みのイベントログには影響しません。`,'delete-button',{side:sh.side,index:sh.index},{ok:'ボタンを削除',danger:true});break;
      }
    }
  });
  document.addEventListener('input',event=>{
    const node=event.target;
    if(node?.dataset?.action==='time-text'&&ui.sheet?.type==='time-adjust')ui.sheet.timeText=node.value;
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&ui.sheet){ui.sheet=null;render();}
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshClock();});
  window.addEventListener('pageshow',()=>refreshClock());
  window.addEventListener('storage',event=>{
    if(event.key===KEY && event.newValue) {
      try {const updated=JSON.parse(event.newValue);if(updated.version===1){state=updated;render();}} catch(e){console.warn(e);}
    }
  });
  if('serviceWorker' in navigator && (location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1')){
    navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(err=>console.warn('オフライン準備に失敗しました',err));
  }
  render();
  if(window.__soccerLoadError) notify('保存データを読み取れませんでした。データは上書きしていません。',null,true);
  setInterval(refreshClock,400);
})();