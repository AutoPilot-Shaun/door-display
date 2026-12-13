/* 조 짜기와 잠자리 복불복. 두 디자인이 함께 쓴다.
   - 조 짜기: 명단을 끌어서(또는 눌러서, 또는 랜덤 배치로) 조로 나누고, 조마다 룰렛을 돌리거나 모든 조가 사다리를 타서 전반·후반 활동을 정한다.
   - 잠자리 복불복: 한 사람씩 룰렛을 돌려 자리를 뽑는다. 칸 크기는 남은 자리 수에 비례하고,
     자리보다 사람이 많으면 모자란 만큼 '꽝'이 섞인다(누가 먼저 돌리든 확률이 같다).
   저장은 이 기기의 localStorage('door.teams')에만 한다. */
function mountDoorTeams(app){
  'use strict';
  var $ = function(id){ return document.getElementById(id); };
  var esc = app.escape;
  var KEY = 'door.teams', VERSION = 2;
  var DEFAULT = {
    people: ['최성환','김민준','김건우','진승욱','임해원','박병하','유중근','유태근','김응찬','김창성','홍정환','이홍규','양경현','방성우'],
    layout: [3,3,4,4],
    halves: [
      {key:'first', name:'전반부(야외)', options:'스크린야구\n스크린골프\n볼링\n코인노래방'},
      {key:'second', name:'후반부(실내)', options:'컴퓨터게임(3인)\n보드게임(루핑루이/차오차오/세트/노땡스/5초준다/요기/스플렌더)'}
    ],
    spots: '작은방 (1인) x2\n안방 (3인)\n거실 쇼파 (2인)\n거실 바닥 (3인)'
  };
  var QUICK = [[3,3,4,4],[5,5,4]];
  var GROUP_COLORS = ['#c9853f','#4f7a63','#5c6f9a','#a4545e','#7d6aa6','#3f8a8a','#9a7b3c','#6b7f3a','#8a5a7a','#4a6b8a'];
  var PALETTES = {
    first: [['#e7b586','#332b22'], ['#355d4c','#fff4d8'], ['#eae3c4','#283c32'], ['#b75d45','#fff8ed'], ['#abbea1','#203c30'], ['#796039','#fff4d8']],
    second: [['#a6c4c2','#203b41'], ['#435475','#fff2dc'], ['#e6d8af','#303a40'], ['#6b8294','#ffffff'], ['#c7b7bd','#39313c'], ['#42615e','#fff4d8']]
  };
  var RANK_COLORS = [['#e6bb5f','#33240c'], ['#9fc2b4','#1b382f'], ['#c6b3da','#31264a'], ['#7c90b6','#ffffff'], ['#dca58e','#3a2117'], ['#a8b88e','#25311b']];
  var BLANK_COLOR = ['#5c6067','#f4efe3'];
  var LADDER_COLORS = GROUP_COLORS.concat(['#b0653a','#55708f','#7a8f4e','#96607f']);

  /* ---------- 도우미 ---------- */
  function rand(){ try{ var a=new Uint32Array(1); crypto.getRandomValues(a); return a[0]/4294967296; }catch(e){ return Math.random(); } }
  function shuffle(a){ for(var i=a.length-1;i>0;i--){ var j=Math.floor(rand()*(i+1)), t=a[i]; a[i]=a[j]; a[j]=t; } return a; }
  function pickIndex(items){        // 칸의 무게(w)에 비례해 고른다
    var total=0; items.forEach(function(it){ total+=it.w||1; });
    var r=rand()*total;
    for(var i=0;i<items.length;i++){ r-=items[i].w||1; if(r<0) return i; }
    return items.length-1;
  }
  function splitNames(text){ return String(text||'').split(/[\s,\/·]+/).map(function(s){ return s.trim().slice(0,12); }).filter(Boolean).slice(0,60); }
  function uniqueNames(list){       // 같은 이름이 또 나오면 '이름(2)'처럼 구별한다
    var used=Object.create(null);
    return list.map(function(n){ var name=n, k=2; while(used[name]) name=n+'('+(k++)+')'; used[name]=1; return name; });
  }
  function parseLayout(text){ return String(text||'').split(/[^0-9]+/).filter(Boolean).map(Number).filter(function(x){ return x>=1 && x<=30; }).slice(0,10); }
  function splitTop(text){          // 줄바꿈·/·쉼표로 나누되 괄호 안은 그대로 둔다
    var out=[], cur='', depth=0;
    Array.from(String(text||'')).forEach(function(ch){
      if(ch==='(' || ch==='（') depth++;
      if(ch===')' || ch==='）') depth=Math.max(0,depth-1);
      if(depth===0 && (ch==='\n' || ch==='/' || ch===',')){ out.push(cur); cur=''; return; }
      cur+=ch;
    });
    out.push(cur);
    return out.map(function(s){ return s.trim(); }).filter(Boolean);
  }
  /* '컴퓨터게임(3인)' → 3명 이하 조에만, '보드게임(루핑루이/차오차오)' → 한 번 더 돌려 고른다 */
  function parseOptions(text){
    var seen=Object.create(null), out=[];
    splitTop(text).forEach(function(token){
      var cap=0, subs=[];
      var label=token.replace(/[（(]([^()（）]*)[)）]/g, function(_, inner){
        inner=inner.trim();
        var c=/^(\d{1,2})\s*(인|명)(\s*이하)?$/.exec(inner);
        if(c) cap=+c[1];
        else inner.split(/[\/,]+/).forEach(function(s){ s=s.trim().replace(/\s+/g,' ').slice(0,16); if(s && subs.indexOf(s)<0) subs.push(s); });
        return '';
      }).replace(/\s+/g,' ').trim().slice(0,16);
      if(!label || seen[label]) return;
      seen[label]=1;
      out.push({label:label, cap:cap, subs:subs.slice(0,18)});
    });
    return out.slice(0,18);
  }
  /* 잠자리: '1위 : 작은방 (1인) x2'처럼 적은 줄을 {이름, 정원, 방 수}로 읽는다. 위에서부터 1위 */
  function parseSpots(text){
    var seen=Object.create(null), out=[];
    splitTop(text).forEach(function(token){
      var cap=0, rooms=1;
      var t=token.replace(/^\s*\d{1,2}\s*(위|등)\s*[:：.)\-]?\s*/, '');
      t=t.replace(/[（(]\s*(\d{1,2})\s*(인|명)\s*(실)?\s*[)）]/, function(_, n){ cap=+n; return ' '; });
      t=t.replace(/\s*[x×X*]\s*(\d{1,2})\s*(개|칸|곳)?\s*$/, function(_, n){ rooms=+n; return ' '; });
      if(!cap) t=t.replace(/(\d{1,2})\s*(인|명)(실)?/, function(_, n){ cap=+n; return ' '; });
      var label=t.replace(/[（(][^()（）]*[)）]/g,' ').replace(/\s+/g,' ').replace(/^[\s:：·\-]+|[\s:：·\-]+$/g,'').slice(0,16);
      if(!label || label==='꽝' || seen[label]) return;
      seen[label]=1;
      cap=Math.min(30, Math.max(1, cap||1)); rooms=Math.min(10, Math.max(1, rooms));
      out.push({label:label, cap:cap, rooms:rooms, seats:cap*rooms});
    });
    return out.slice(0,12).map(function(s,i){ s.rank=i+1; return s; });
  }
  function capText(s){ return s.rooms>1 ? s.cap+'인 × '+s.rooms : s.cap+'인'; }
  function rankColor(rank){ return RANK_COLORS[(Math.max(1,rank)-1)%RANK_COLORS.length]; }

  /* ---------- 저장 ---------- */
  function cleanLadder(x, people){  // 저장된 사다리가 깨져 있으면 버린다
    if(!x || typeof x!=='object' || !Array.isArray(x.rungs) || !Array.isArray(x.bottoms) || !Array.isArray(x.done)) return null;
    var n=x.bottoms.length, rows=+x.rows, used=Object.create(null);
    if(!(n>=1 && n<=60) || !(rows>=1 && rows<=40) || rows!==Math.floor(rows) || x.done.length!==n) return null;
    var ok=x.rungs.every(function(p){
      if(!Array.isArray(p) || p[0]!==Math.floor(p[0]) || p[1]!==Math.floor(p[1]) || p[0]<0 || p[0]>=rows || p[1]<0 || p[1]>=n-1) return false;
      if(used[p[0]+':'+p[1]] || used[p[0]+':'+(p[1]-1)] || used[p[0]+':'+(p[1]+1)]) return false;
      used[p[0]+':'+p[1]]=1; return true;
    });
    if(!ok) return null;
    var ids=null;
    if(people){
      if(!Array.isArray(x.ids) || x.ids.length!==n || !x.ids.every(function(v){ return typeof v==='string'; })) return null;
      ids=x.ids.slice();
    }
    return { rows:rows, rungs:x.rungs.map(function(p){ return [p[0],p[1]]; }), ids:ids, done:x.done.map(function(d){ return d?1:0; }), sig:typeof x.sig==='string' ? x.sig : '',
      bottoms:x.bottoms.map(function(b){ return people ? (typeof b==='string' ? b : '') : (b && typeof b.main==='string' ? {main:b.main, sub:typeof b.sub==='string' ? b.sub : null} : null); }) };
  }
  function fresh(){
    var names=uniqueNames(DEFAULT.people);
    return { v:VERSION, seq:names.length,
      people:names.map(function(n,i){ return {id:'p'+(i+1), name:n}; }),
      layout:DEFAULT.layout.slice(),
      groups:DEFAULT.layout.map(function(){ return []; }),
      results:DEFAULT.layout.map(function(){ return {}; }),
      halves:DEFAULT.halves.map(function(h){ return {key:h.key, name:h.name, options:h.options}; }),
      unique:{first:true, second:true},
      sleep:{spots:DEFAULT.spots, out:[], draws:[]},
      ladders:{first:null, second:null, sleep:null},
      view:'team' };
  }
  var migrated=false;
  function load(){
    var s=app.store.get(KEY, null), f=fresh();
    if(!s || typeof s!=='object' || !Array.isArray(s.people)) return f;
    var ids=Object.create(null), people=[];
    s.people.forEach(function(p){
      if(p && typeof p.id==='string' && typeof p.name==='string' && p.name.trim() && !ids[p.id]){ ids[p.id]=1; people.push({id:p.id, name:p.name.trim().slice(0,12)}); }
    });
    if(!people.length) return f;
    if(s.v!==VERSION){              // 1판에서 겹쳐 들어갔던 '임해원(2)' 자리에 김창성(조 배정은 그대로)
      migrated=true;
      var dup=null, has=false;
      people.forEach(function(p){ if(p.name==='임해원(2)') dup=p; if(p.name==='김창성') has=true; });
      if(dup && !has) dup.name='김창성';
      else if(dup){ people.splice(people.indexOf(dup),1); delete ids[dup.id]; }
    }
    var layout=Array.isArray(s.layout) ? s.layout.map(Number).filter(function(x){ return x>=1 && x<=30; }).slice(0,10) : [];
    if(!layout.length) layout=f.layout.slice();
    var used=Object.create(null);
    var groups=layout.map(function(_,i){
      var g=Array.isArray(s.groups) && Array.isArray(s.groups[i]) ? s.groups[i] : [];
      return g.filter(function(id){ if(!ids[id] || used[id]) return false; used[id]=1; return true; });
    });
    var results=layout.map(function(_,i){
      var r=Array.isArray(s.results) && s.results[i] && typeof s.results[i]==='object' ? s.results[i] : {}, o={};
      ['first','second'].forEach(function(k){ if(r[k] && typeof r[k].main==='string') o[k]={main:r[k].main, sub:typeof r[k].sub==='string' ? r[k].sub : null}; });
      return o;
    });
    var halves=f.halves.map(function(h,i){
      var x=Array.isArray(s.halves) && s.halves[i] || {};
      return {key:h.key,
        name: typeof x.name==='string' && x.name.trim() ? x.name.trim().slice(0,20) : h.name,
        options: typeof x.options==='string' && parseOptions(x.options).length ? x.options.slice(0,2000) : h.options};
    });
    var sl=s.sleep && typeof s.sleep==='object' ? s.sleep : {};
    return { v:VERSION, seq:Math.max(+s.seq||0, people.length), people:people, layout:layout, groups:groups, results:results, halves:halves,
      unique:{first:!(s.unique && s.unique.first===false), second:!(s.unique && s.unique.second===false)},
      sleep:{
        spots: typeof sl.spots==='string' && parseSpots(sl.spots).length ? sl.spots.slice(0,1000) : DEFAULT.spots,
        out: Array.isArray(sl.out) ? sl.out.filter(function(x){ return typeof x==='string'; }) : [],
        draws: Array.isArray(sl.draws) ? sl.draws.filter(function(d){ return d && typeof d.id==='string' && typeof d.spot==='string'; }).map(function(d){ return {id:d.id, spot:d.spot}; }) : []
      },
      ladders:{first:cleanLadder(s.ladders && s.ladders.first), second:cleanLadder(s.ladders && s.ladders.second), sleep:cleanLadder(s.ladders && s.ladders.sleep, true)},
      view: s.view==='sleep' ? 'sleep' : 'team' };
  }
  var st=load();
  function save(){ app.store.set(KEY, st); }
  function newId(){ var id; do{ id='p'+(++st.seq); }while(st.people.some(function(p){ return p.id===id; })); return id; }

  /* ---------- 사람과 조 ---------- */
  function person(id){ for(var i=0;i<st.people.length;i++) if(st.people[i].id===id) return st.people[i]; return null; }
  function waiting(){
    var inGroup=Object.create(null);
    st.groups.forEach(function(list){ list.forEach(function(id){ inGroup[id]=1; }); });
    return st.people.filter(function(p){ return !inGroup[p.id]; }).map(function(p){ return p.id; });
  }
  function moveTo(id, g){
    st.groups.forEach(function(list){ var k=list.indexOf(id); if(k>=0) list.splice(k,1); });
    if(g>=0 && g<st.groups.length) st.groups[g].push(id);
  }
  function setLayout(layout){
    var old=st.groups, oldResults=st.results;
    st.layout=layout.slice();
    st.groups=layout.map(function(_,i){ return old[i] ? old[i].slice() : []; });          // 없어진 조의 사람은 대기로
    st.results=layout.map(function(_,i){ return oldResults[i] || {}; });
  }
  function fill(){                  // 대기 중인 사람을 빈자리에 무작위로, 정원보다 많으면 인원이 적은 조부터
    var left=shuffle(waiting()), slots=[];
    st.layout.forEach(function(size,g){ for(var k=st.groups[g].length;k<size;k++) slots.push(g); });
    shuffle(slots);
    while(left.length && slots.length) st.groups[slots.pop()].push(left.pop());
    while(left.length){
      var best=0;
      st.groups.forEach(function(list,g){ if(list.length-st.layout[g] < st.groups[best].length-st.layout[best]) best=g; });
      st.groups[best].push(left.pop());
    }
  }
  function groupSize(g){ return st.groups[g].length || st.layout[g]; }
  function resultText(r){ return r.sub ? r.main+' · '+r.sub : r.main; }
  function half(key){ return st.halves[key==='second' ? 1 : 0]; }

  /* ---------- 잠자리 ---------- */
  function outSet(){ var o=Object.create(null); st.sleep.out.forEach(function(id){ o[id]=1; }); return o; }
  function validateSleep(){         // 명단·자리가 바뀌면 맞지 않는 결과를 정리한다(자리가 줄면 먼저 뽑은 사람부터 남긴다)
    var alive=Object.create(null); st.people.forEach(function(p){ alive[p.id]=1; });
    st.sleep.out=st.sleep.out.filter(function(id,i,a){ return alive[id] && a.indexOf(id)===i; });
    var out=outSet(), cap=Object.create(null), seen=Object.create(null), used=Object.create(null);
    parseSpots(st.sleep.spots).forEach(function(s){ cap[s.label]=s.seats; });
    st.sleep.draws=st.sleep.draws.filter(function(d){
      if(!alive[d.id] || out[d.id] || seen[d.id]) return false;
      if(d.spot){ if(!(d.spot in cap) || (used[d.spot]||0)>=cap[d.spot]) return false; used[d.spot]=(used[d.spot]||0)+1; }
      seen[d.id]=1; return true;
    });
  }
  function sleepInfo(){
    var spots=parseSpots(st.sleep.spots), out=outSet(), drawOf=Object.create(null), used=Object.create(null), blanks=0;
    st.sleep.draws.forEach(function(d){ drawOf[d.id]=d.spot; if(d.spot) used[d.spot]=(used[d.spot]||0)+1; else blanks++; });
    var parts=st.people.filter(function(p){ return !out[p.id]; });
    var undrawn=parts.filter(function(p){ return !(p.id in drawOf); });
    var seats=0, left=0;
    spots.forEach(function(s){ s.used=used[s.label]||0; s.left=Math.max(0, s.seats-s.used); seats+=s.seats; left+=s.left; });
    return { spots:spots, parts:parts, undrawn:undrawn, drawOf:drawOf, seats:seats, left:left, blanks:blanks,
      blankLeft:Math.max(0, undrawn.length-left), shortfall:Math.max(0, parts.length-seats) };
  }
  function tickets(info){           // 아직 안 뽑은 사람이 뽑을 표: 남은 자리 + 모자란 만큼의 꽝
    var t=info.spots.filter(function(s){ return s.left>0; }).map(function(s){ return {label:s.label, rank:s.rank, w:s.left}; });
    if(info.blankLeft) t.push({label:'꽝', rank:0, w:info.blankLeft, blank:true});
    return t;
  }
  function boardWheel(info){        // 이미 뽑은 사람을 다시 볼 때: 자리 전체를 정원 비율대로
    var t=info.spots.map(function(s){ return {label:s.label, rank:s.rank, w:s.seats}; });
    var b=Math.max(info.shortfall, info.blanks);
    if(b) t.push({label:'꽝', rank:0, w:b, blank:true});
    return t;
  }
  function drawFor(id, info){
    var t=tickets(info); if(!t.length) return null;
    var it=t[pickIndex(t)];
    st.sleep.draws.push({id:id, spot: it.blank ? '' : it.label});
    return it;
  }
  validateSleep();
  if(migrated) save();

  /* ---------- 화면 그리기 ---------- */
  var root=$('pteam'), selected=null, drag=null, afterDrag=false, armed={fill:0, clear:0, all:0, sreset:0}, renderLater=false;
  function chip(id){
    var p=person(id); if(!p) return '';
    return '<button type="button" class="tm-chip" data-id="'+esc(id)+'" data-noptr aria-pressed="'+(selected===id)+'">'+esc(p.name)+'</button>';
  }
  function columns(){
    var n=st.layout.length, wide=window.innerWidth>window.innerHeight;
    return wide ? Math.min(n,5) : (n===4 ? 2 : Math.min(n,3));
  }
  function render(){
    if(drag){ renderLater=true; return; }
    if(selected && !person(selected)) selected=null;
    renderTabs(); renderTeam(); renderSleep();
  }
  function renderTabs(){
    var sleep=st.view==='sleep';
    $('tm-heading').textContent = sleep ? '잠자리 복불복' : '조 짜기';
    $('tm-team').hidden=sleep; $('tm-sleep').hidden=!sleep;
    [['team','tm-team-tab'],['sleep','tm-sleep-tab']].forEach(function(x){
      var on=(x[0]==='sleep')===sleep, tab=$(x[1]);
      tab.setAttribute('aria-selected', on); tab.tabIndex=on?0:-1;
    });
  }
  function renderTeam(){
    var left=waiting(), total=st.layout.reduce(function(a,b){ return a+b; },0), n=st.people.length, cur=st.layout.join(',');
    // 조 구성 버튼
    var layouts=QUICK.slice();
    if(!QUICK.some(function(l){ return l.join(',')===cur; })) layouts.push(st.layout);
    $('tm-layouts').innerHTML=layouts.map(function(l){
      var k=l.join(',');
      return '<button type="button" data-layout="'+k+'" aria-pressed="'+(k===cur)+'">'+l.join('·')+'</button>';
    }).join('');
    // 상태와 버튼
    var status=$('tm-status');
    status.textContent=n+'명 · '+st.layout.length+'개 조'+(total!==n ? ' · 정원 합 '+total+'명' : '');
    status.classList.toggle('warn', total!==n);
    var now=Date.now(), placed=n-left.length, randBtn=$('tm-random'), fillBtn=$('tm-fill');
    if(!placed) armed.fill=0;
    randBtn.textContent = now-armed.fill<4000 ? '한 번 더 누르면 모두 다시 섞어요' : placed ? '전체 다시 섞기' : '랜덤 배치';
    randBtn.classList.toggle('armed', now-armed.fill<4000);
    fillBtn.hidden=!left.length || !placed;           // 몇 명만 손으로 넣었을 때: 나머지만 무작위로
    fillBtn.textContent='남은 '+left.length+'명 채우기';
    var clearBtn=$('tm-clear');
    clearBtn.disabled=left.length===n;
    clearBtn.textContent = now-armed.clear<4000 ? '한 번 더 누르면 모두 빠져요' : '모두 대기로';
    clearBtn.classList.toggle('armed', now-armed.clear<4000);
    // 대기 줄
    var hint = selected ? esc(person(selected).name)+' → 옮길 곳을 누르세요' : left.length ? '이름을 끌어서 조에 넣으세요' : '모두 들어갔어요 · 여기로 끌면 대기로 돌아와요';
    var pool=$('tm-pool');
    pool.classList.toggle('done', !left.length);
    pool.innerHTML='<div class="tm-head"><b>대기</b><span class="tm-count">'+left.length+'명</span><span class="tm-hint'+(selected?' sel':'')+'">'+hint+'</span></div>'+
      (left.length ? '<div class="tm-chips">'+left.map(chip).join('')+'</div>' : '');
    // 조 카드
    var groups=$('tm-groups');
    groups.style.setProperty('--tm-cols', columns());
    groups.innerHTML=st.layout.map(function(size,g){
      var list=st.groups[g], slots=Math.max(0,size-list.length);
      var acts=st.halves.map(function(h){
        var r=st.results[g][h.key];
        return '<button type="button" class="tm-act'+(r?'':' empty')+'" data-g="'+g+'" data-half="'+h.key+'"><small>'+esc(h.name)+'</small><span>'+(r ? esc(resultText(r)) : '룰렛 돌리기')+'</span></button>';
      }).join('');
      return '<div class="tm-group" data-drop="'+g+'" role="group" aria-label="'+(g+1)+'조">'+
        '<div class="tm-head"><i class="tm-dot" style="background:'+GROUP_COLORS[g%GROUP_COLORS.length]+'"></i><b>'+(g+1)+'조</b><span class="tm-count'+(list.length>size?' over':'')+'">'+list.length+' / '+size+'명</span></div>'+
        '<div class="tm-chips">'+list.map(chip).join('')+new Array(slots+1).join('<span class="tm-slot" aria-hidden="true"></span>')+'</div>'+
        '<div class="tm-acts">'+acts+'</div></div>';
    }).join('');
  }
  function sleepChip(p, out){ return '<button type="button" class="tm-chip'+(out?' tm-out':'')+'" data-pid="'+esc(p.id)+'"'+(out?' data-out':'')+'>'+esc(p.name)+'</button>'; }
  function spotRow(color, badge, label, sub, ids, empty){
    return '<div class="tm-spot"><span class="tm-rank" style="background:'+color[0]+';color:'+color[1]+'">'+esc(badge)+'</span>'+
      '<div class="tm-spot-name"><b>'+esc(label)+'</b>'+(sub ? '<small>'+esc(sub)+'</small>' : '')+'</div>'+
      '<div class="tm-chips">'+ids.map(function(id){ var p=person(id); return p ? sleepChip(p,false) : ''; }).join('')+
      new Array(Math.max(0,empty)+1).join('<span class="tm-slot" aria-hidden="true"></span>')+'</div></div>';
  }
  function renderSleep(){
    var info=sleepInfo(), now=Date.now(), drawnCount=st.sleep.draws.length;
    var status=$('tm-sleep-status');
    status.textContent=info.parts.length+'명 · 자리 '+info.seats+'개'+(info.shortfall ? ' · 꽝 '+info.shortfall+'개' : '');
    status.classList.toggle('warn', info.shortfall>0);
    var nextBtn=$('tm-sleep-next');
    nextBtn.disabled=!info.undrawn.length;
    nextBtn.textContent=info.undrawn.length ? '한 명씩 돌리기' : '모두 뽑았어요';
    var allBtn=$('tm-sleep-all'), allArmed=now-armed.all<4000 && info.undrawn.length>0;
    allBtn.disabled=!info.undrawn.length;
    allBtn.textContent = allArmed ? '한 번 더 누르면 모두 뽑아요' : info.undrawn.length ? '남은 '+info.undrawn.length+'명 한 번에' : '남은 사람 한 번에';
    allBtn.classList.toggle('armed', allArmed);
    var resetBtn=$('tm-sleep-reset'), resetArmed=now-armed.sreset<4000 && drawnCount>0;
    resetBtn.disabled=!drawnCount;
    resetBtn.textContent = resetArmed ? '한 번 더 누르면 모두 지워요' : '다시 하기';
    resetBtn.classList.toggle('armed', resetArmed);
    // 자리판: 위에서부터 1위, 뽑힌 순서대로 이름
    var by=Object.create(null);
    st.sleep.draws.forEach(function(d){ (by[d.spot]=by[d.spot]||[]).push(d.id); });
    var rows=info.spots.map(function(s){ return spotRow(rankColor(s.rank), s.rank+'위', s.label, capText(s), by[s.label]||[], s.left); });
    var blankIds=by['']||[];
    if(info.shortfall || blankIds.length) rows.push(spotRow(BLANK_COLOR, '꽝', '정해진 자리 없음', '', blankIds, info.shortfall-blankIds.length));
    $('tm-board').innerHTML=rows.join('');
    // 아직 안 뽑은 사람과 빠진 사람
    var out=st.sleep.out.map(person).filter(Boolean), pool=$('tm-sleep-pool');
    pool.classList.toggle('done', !info.undrawn.length && !out.length);
    pool.innerHTML='<div class="tm-head"><b>아직</b><span class="tm-count">'+info.undrawn.length+'명</span><span class="tm-hint">'+(info.undrawn.length ? '이름을 누르면 그 사람 룰렛이 떠요' : '모두 뽑았어요 · 이름을 누르면 결과를 볼 수 있어요')+'</span></div>'+
      (info.undrawn.length ? '<div class="tm-chips">'+info.undrawn.map(function(p){ return sleepChip(p,false); }).join('')+'</div>' : '')+
      (out.length ? '<div class="tm-head tm-out-head"><b>빠짐</b><span class="tm-count">'+out.length+'명</span><span class="tm-hint">누르면 다시 넣어요</span></div>'+
        '<div class="tm-chips">'+out.map(function(p){ return sleepChip(p,true); }).join('')+'</div>' : '');
  }
  function setView(v, focus){
    v = v==='sleep' ? 'sleep' : 'team';
    if(st.view!==v){ st.view=v; selected=null; save(); }
    render();
    if(focus){ try{ $(v==='sleep' ? 'tm-sleep-tab' : 'tm-team-tab').focus({preventScroll:true}); }catch(e){} }
  }
  $('tm-team-tab').addEventListener('click', function(){ setView('team'); });
  $('tm-sleep-tab').addEventListener('click', function(){ setView('sleep'); });
  ['tm-team-tab','tm-sleep-tab'].forEach(function(id){
    $(id).addEventListener('keydown', function(e){
      if(['ArrowLeft','ArrowRight','Home','End'].indexOf(e.key)<0) return;
      e.preventDefault(); e.stopPropagation();         // 옆 화면으로 넘어가지 않게
      setView(e.key==='Home' ? 'team' : e.key==='End' ? 'sleep' : (st.view==='team' ? 'sleep' : 'team'), true);
    });
  });

  /* ---------- 끌어서 옮기기(손가락·마우스) + 눌러서 옮기기 ---------- */
  function dropAt(x,y){ var el=document.elementFromPoint(x,y); return el && el.closest ? el.closest('#tm-team [data-drop]') : null; }
  function setOver(el){ if(drag.over===el) return; if(drag.over) drag.over.classList.remove('tm-over'); drag.over=el; if(el) el.classList.add('tm-over'); }
  function edgeScroll(y){ var r=root.getBoundingClientRect(); if(y<r.top+44) root.scrollTop-=14; else if(y>r.bottom-44) root.scrollTop+=14; }
  function endDrag(commit){
    var d=drag; if(!d) return;
    drag=null;
    if(d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
    if(d.over) d.over.classList.remove('tm-over');
    d.chip.classList.remove('tm-lifted');
    document.documentElement.classList.remove('tm-dragging');
    if(d.moved){
      afterDrag=true;              // 끌기가 끝난 뒤 따라오는 클릭은 무시한다
      if(commit && d.over){ moveTo(d.id, +d.over.getAttribute('data-drop')); save(); }
      render();
    } else if(renderLater) render();
    renderLater=false;
  }
  root.addEventListener('pointerdown', function(e){
    afterDrag=false;
    var c=e.target.closest('#tm-team .tm-chip');
    if(!c || drag || (e.pointerType==='mouse' && e.button!==0)) return;
    drag={id:c.getAttribute('data-id'), chip:c, pid:e.pointerId, x:e.clientX, y:e.clientY, moved:false, ghost:null, over:null};
    try{ c.setPointerCapture(e.pointerId); }catch(err){}
  });
  root.addEventListener('pointermove', function(e){
    if(!drag || e.pointerId!==drag.pid) return;
    var dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    if(!drag.moved){
      if(dx*dx+dy*dy<64) return;
      drag.moved=true; selected=null;
      var g=drag.chip.cloneNode(true);
      g.className='tm-chip tm-ghost'; g.removeAttribute('data-id'); g.setAttribute('aria-hidden','true'); g.setAttribute('aria-pressed','false');
      document.body.appendChild(g); drag.ghost=g;
      drag.chip.classList.add('tm-lifted');
      document.documentElement.classList.add('tm-dragging');
    }
    e.preventDefault();
    drag.ghost.style.left=e.clientX+'px'; drag.ghost.style.top=e.clientY+'px';
    setOver(dropAt(e.clientX,e.clientY));
    edgeScroll(e.clientY);
  });
  root.addEventListener('pointerup', function(e){ if(drag && e.pointerId===drag.pid) endDrag(true); });
  root.addEventListener('pointercancel', function(e){ if(drag && e.pointerId===drag.pid) endDrag(false); });
  window.addEventListener('blur', function(){ endDrag(false); });
  $('tm-team').addEventListener('click', function(e){
    if(afterDrag){ afterDrag=false; return; }
    var c=e.target.closest('.tm-chip');
    if(c){ var id=c.getAttribute('data-id'); selected = selected===id ? null : id; render(); return; }
    var act=e.target.closest('.tm-act');
    if(act){ selected=null; render(); openSpin(+act.getAttribute('data-g'), act.getAttribute('data-half')); return; }
    if(e.target.closest('button')) return;
    var drop=e.target.closest('[data-drop]');
    if(drop && selected){ moveTo(selected, +drop.getAttribute('data-drop')); selected=null; save(); render(); }
  });
  $('tm-layouts').addEventListener('click', function(e){
    var b=e.target.closest('[data-layout]'); if(!b) return;
    var l=parseLayout(b.getAttribute('data-layout'));
    if(l.length && l.join(',')!==st.layout.join(',')){ setLayout(l); save(); render(); }
  });
  function pop(){ var g=$('tm-groups'); g.classList.remove('tm-pop'); void g.offsetWidth; g.classList.add('tm-pop'); setTimeout(function(){ g.classList.remove('tm-pop'); }, 700); }
  $('tm-fill').addEventListener('click', function(){ if(!waiting().length) return; fill(); save(); render(); pop(); });
  $('tm-random').addEventListener('click', function(){            // 모든 사람을 무작위로 조에 넣는다(이미 넣은 사람이 있으면 두 번 눌러야 한다)
    var placed=st.people.length-waiting().length;
    if(placed && Date.now()-armed.fill>=4000){ armed.fill=Date.now(); render(); setTimeout(render,4100); return; }
    armed.fill=0; selected=null; st.groups=st.layout.map(function(){ return []; }); fill(); save(); render(); pop();
  });
  $('tm-clear').addEventListener('click', function(){
    if(Date.now()-armed.clear>=4000){ armed.clear=Date.now(); render(); setTimeout(render,4100); return; }
    armed.clear=0; selected=null; st.groups=st.layout.map(function(){ return []; }); save(); render();
  });
  $('tm-editbtn').addEventListener('click', openEdit);
  window.addEventListener('resize', function(){ if(!drag) $('tm-groups').style.setProperty('--tm-cols', columns()); });

  /* 잠자리 화면의 버튼과 이름 */
  $('tm-sleep').addEventListener('click', function(e){
    var b=e.target.closest('[data-pid]'); if(!b) return;
    var id=b.getAttribute('data-pid');
    if(b.hasAttribute('data-out')){ st.sleep.out=st.sleep.out.filter(function(x){ return x!==id; }); save(); render(); return; }
    openSleep(id);
  });
  $('tm-sleep-next').addEventListener('click', function(){ var u=sleepInfo().undrawn; if(u.length) openSleep(u[0].id); });
  $('tm-sleep-all').addEventListener('click', function(){
    if(!sleepInfo().undrawn.length) return;
    if(Date.now()-armed.all>=4000){ armed.all=Date.now(); render(); setTimeout(render,4100); return; }
    armed.all=0;
    for(var guard=0; guard<100; guard++){
      var info=sleepInfo(), u=info.undrawn;
      if(!u.length || !drawFor(u[Math.floor(rand()*u.length)].id, info)) break;
    }
    save(); render();
  });
  $('tm-sleep-reset').addEventListener('click', function(){
    if(!st.sleep.draws.length) return;
    if(Date.now()-armed.sreset>=4000){ armed.sreset=Date.now(); render(); setTimeout(render,4100); return; }
    armed.sreset=0; st.sleep.draws=[]; save(); render();
  });
  $('tm-sleep-edit').addEventListener('click', openEdit);

  /* ---------- 룰렛 창(조별 활동 + 잠자리) ---------- */
  var ov=$('tm-spin'), disc=$('tm-disc');
  var sp={mode:'group', g:0, half:'first', stage:'main', main:null, pid:null, next:null, items:[], rot:0, spinning:false, sig:'', settle:null, armedReset:0, frozen:false};
  function colorOf(item, i, n){
    if(sp.mode==='sleep') return item && item.blank ? BLANK_COLOR : rankColor(item ? item.rank : 1);
    var pal=PALETTES[sp.half], idx=i%pal.length;
    if(i && i===n-1 && idx===0) idx=2;
    return pal[idx];
  }
  function xy(angle, radius){ var rad=angle*Math.PI/180; return (radius*Math.cos(rad)).toFixed(3)+' '+(radius*Math.sin(rad)).toFixed(3); }
  function layoutWheel(){           // 칸 크기는 무게에 비례, 0번 칸 가운데가 12시
    var total=0; sp.items.forEach(function(it){ total+=it.w||1; });
    var unit=360/Math.max(1,total), start=-90-((sp.items[0] && sp.items[0].w)||1)*unit/2;
    sp.items.forEach(function(it){ var span=(it.w||1)*unit; it.a0=start; it.span=span; it.mid=start+span/2; start+=span; it.a1=start; });
  }
  function drawWheel(){
    layoutWheel();
    var n=sp.items.length, paths=[], labels=[];
    sp.items.forEach(function(item,i){
      var c=colorOf(item,i,n);
      paths.push(n===1 ? '<circle r="100" fill="'+c[0]+'"/>' : '<path d="M0 0 L'+xy(item.a0,100)+' A100 100 0 '+(item.span>180?1:0)+' 1 '+xy(item.a1,100)+' Z" fill="'+c[0]+'"/>');
      var chars=Array.from(item.label), limit=item.span<30 ? 6 : 8;
      var label=chars.length>limit ? chars.slice(0,limit-1).join('')+'…' : item.label;
      var size=Math.min(10.4, 65/Math.max(1,Array.from(label).length), item.span*.42);
      labels.push('<g transform="rotate('+item.mid.toFixed(3)+')"><text data-angle="'+item.mid.toFixed(3)+'" x="61" y="0" dy=".34em" text-anchor="middle" fill="'+c[1]+'" font-size="'+size.toFixed(2)+'">'+esc(label)+'</text></g>');
    });
    disc.innerHTML=paths.concat(labels).join('');
  }
  function alignLabels(){
    disc.querySelectorAll('text').forEach(function(t){
      var a=((Number(t.getAttribute('data-angle'))+sp.rot)%360+360)%360;
      t.setAttribute('transform', a>90 && a<270 ? 'rotate(180 61 0)' : 'rotate(0)');
    });
  }
  function setWheel(items, focus){  // focus: 바늘 아래에 둘 칸(-1이면 처음 자리)
    sp.items=items;
    drawWheel();
    sp.rot = focus>=0 && items[focus] ? ((-90-items[focus].mid)%360+360)%360 : 0;
    disc.style.transform='rotate('+sp.rot+'deg)';
    alignLabels();
  }
  function sigOf(items){ return sp.mode+'|'+sp.half+'|'+sp.stage+'|'+sp.pid+'|'+items.map(function(i){ return i.label+':'+(i.w||1); }).join('|'); }
  function drawSpin(){ if(sp.mode==='sleep') drawSleepSpin(); else drawGroupSpin(); }

  /* 조별 활동 */
  function taken(){                 // 다른 조가 이미 뽑은 것
    var main=Object.create(null), sub=Object.create(null);
    st.results.forEach(function(r,i){
      if(i===sp.g || !r[sp.half]) return;
      var x=r[sp.half];
      (main[x.main]=main[x.main]||[]).push(i+1);
      if(x.sub){ var k=x.main+'\u0000'+x.sub; (sub[k]=sub[k]||[]).push(i+1); }
    });
    return {main:main, sub:sub};
  }
  function findOption(label){ var o=null; parseOptions(half(sp.half).options).forEach(function(x){ if(x.label===label) o=x; }); return o; }
  function candidates(){
    var t=taken(), uniq=st.unique[sp.half], size=groupSize(sp.g);
    if(sp.stage==='sub'){
      var o=findOption(sp.main);
      return (o ? o.subs : []).map(function(s){
        var by=t.sub[sp.main+'\u0000'+s];
        return {label:s, ok:!(uniq && by), why:by ? by.join('·')+'조' : ''};
      });
    }
    return parseOptions(half(sp.half).options).map(function(o){
      if(o.cap && size>o.cap) return {label:o.label, opt:o, ok:false, why:o.cap+'명 이하 조만'};
      if(uniq){
        if(o.subs.length){
          var free=o.subs.filter(function(s){ return !t.sub[o.label+'\u0000'+s]; });
          if(!free.length) return {label:o.label, opt:o, ok:false, why:'모두 뽑힘'};
        } else if(t.main[o.label]) return {label:o.label, opt:o, ok:false, why:t.main[o.label].join('·')+'조'};
      }
      return {label:o.label, opt:o, ok:true, why:o.cap ? o.cap+'명 이하' : (o.subs.length ? o.subs.length+'가지 중' : (t.main[o.label] ? t.main[o.label].join('·')+'조도' : ''))};
    });
  }
  function current(){ return st.results[sp.g] && st.results[sp.g][sp.half] || null; }
  function members(){ return st.groups[sp.g].map(function(id){ var p=person(id); return p ? p.name : ''; }).filter(Boolean); }
  function drawGroupSpin(){
    var cands=candidates(), items=cands.filter(function(c){ return c.ok; }), r=current();
    var want = sp.stage==='sub' ? (r && r.main===sp.main ? r.sub : null) : (r ? r.main : null);
    var sig=sigOf(items);
    if(sig!==sp.sig && !sp.spinning){
      sp.sig=sig;
      var focus=-1; items.forEach(function(it,i){ if(it.label===want) focus=i; });
      setWheel(items, focus);
    }
    ov.classList.remove('sleep');
    ov.classList.toggle('second', sp.half==='second');
    $('tm-spin-half').textContent=half(sp.half).name;
    $('tm-spin-group').textContent=(sp.g+1)+'조';
    var m=members();
    $('tm-spin-members').textContent=m.length ? m.join(' · ') : '아직 조원이 없어요';
    var sub='', title, detail='';
    var pendingSub = sp.stage==='main' && r && !r.sub && findOption(r.main) && findOption(r.main).subs.length;
    if(sp.spinning) title='고르는 중…';
    else if(sp.stage==='sub'){
      sub=sp.main;
      if(r && r.main===sp.main && r.sub) title=r.sub;
      else { title=sp.main+'!'; detail='종류를 한 번 더 돌려서 골라요.'; }
    } else if(r){
      title = r.sub ? r.sub : r.main; if(r.sub) sub=r.main;
      if(pendingSub) detail='종류를 한 번 더 돌려서 골라요.';
    } else title='무엇을 할까요?';
    if(!sp.spinning && !items.length && !(pendingSub)) detail = st.unique[sp.half] ? '남은 활동이 없어요. 겹쳐도 되면 아래 칸을 끄세요.' : '이 조가 할 수 있는 활동이 없어요.';
    $('tm-spin-sub').textContent=sub;
    $('tm-spin-title').textContent=title;
    $('tm-spin-detail').textContent=detail;
    var btn=$('tm-spin-btn'), label;
    if(sp.spinning) label='돌아가는 중…';
    else if(pendingSub) label=r.main+' 고르기';
    else if(!items.length) label='남은 활동이 없어요';
    else if(items.length===1){
      var only=items[0].label, done = sp.stage==='sub' ? (r && r.main===sp.main && r.sub===only) : (r && r.main===only);
      label = done ? '남은 게 이것뿐이에요' : '이걸로 정하기';
    }
    else if(sp.stage==='sub') label = (r && r.main===sp.main && r.sub) ? '다시 돌리기' : '룰렛 돌리기';
    else label = r ? '다시 돌리기' : '룰렛 돌리기';
    btn.querySelector('span').textContent=label;
    btn.disabled = sp.spinning || (!items.length && !pendingSub) || label==='남은 게 이것뿐이에요';
    $('tm-wheel').disabled = sp.spinning || items.length<2;
    $('tm-unique').checked=!!st.unique[sp.half];
    $('tm-unique').disabled=sp.spinning;
    // 후보 목록: 룰렛에 들어간 것은 같은 색 점, 빠진 것은 이유와 함께
    var k=0, win = sp.stage==='sub' ? (r && r.main===sp.main ? r.sub : null) : (r ? r.main : null);
    $('tm-spin-list').innerHTML=cands.map(function(c){
      var dot = c.ok ? colorOf(null, k++, items.length)[0] : 'transparent';
      var isWin = !sp.spinning && win===c.label;
      return '<li class="'+(c.ok?'':'tm-off')+(isWin?' tm-win':'')+'"><i style="background:'+dot+'"></i><span>'+esc(c.label)+'</span>'+(c.why?'<em>'+esc(c.why)+'</em>':'')+(isWin?'<b aria-label="선택됨">✓</b>':'')+'</li>';
    }).join('');
    var reset=$('tm-spin-reset');
    reset.hidden=!r || sp.spinning;
    reset.textContent = Date.now()-sp.armedReset<4000 ? '한 번 더 누르면 지워져요' : '이 조 결과 지우기';
    reset.classList.toggle('armed', Date.now()-sp.armedReset<4000);
    $('tm-spin-skip').hidden=true;
  }
  function choose(item){
    var results=st.results[sp.g];
    if(sp.stage==='sub') results[sp.half]={main:sp.main, sub:item.label};
    else {
      results[sp.half]={main:item.label, sub:null};
      var o=item.opt || findOption(item.label);
      if(o && o.subs.length){       // 세부 후보가 하나뿐이면 바로 정한다
        var keep=sp.stage; sp.stage='sub'; sp.main=item.label;
        var only=candidates().filter(function(c){ return c.ok; });
        if(only.length===1) results[sp.half].sub=only[0].label;
        sp.stage=keep; sp.main=null;
      }
    }
    save(); render(); drawSpin();
  }

  /* 잠자리 */
  function drawSleepSpin(){
    var info=sleepInfo(), p=person(sp.pid), drawn=!!p && (sp.pid in info.drawOf), mine=drawn ? info.drawOf[sp.pid] : null;
    if(!sp.spinning && !sp.frozen){
      var items = drawn ? boardWheel(info) : tickets(info), sig=sigOf(items)+'|'+(drawn?'d':'u');
      if(sig!==sp.sig){
        sp.sig=sig;
        var focus=-1;
        if(drawn) items.forEach(function(it,i){ if(mine ? (!it.blank && it.label===mine) : it.blank) focus=i; });
        setWheel(items, focus);
      }
    }
    var spot=null; if(mine) info.spots.forEach(function(s){ if(s.label===mine) spot=s; });
    ov.classList.remove('second'); ov.classList.add('sleep');
    $('tm-spin-half').textContent='잠자리 복불복';
    $('tm-spin-group').textContent=p ? p.name : '';
    var mates = drawn ? st.sleep.draws.filter(function(d){ return d.spot===mine && d.id!==sp.pid; }).map(function(d){ var q=person(d.id); return q ? q.name : ''; }).filter(Boolean) : [];
    $('tm-spin-members').textContent = drawn ?
      (mates.length ? (mine ? '같은 자리: ' : '같이 꽝: ')+mates.join(' · ') : (mine ? '아직 같은 자리에 아무도 없어요' : '')) :
      '아직 '+info.undrawn.length+'명 남았어요 · 남은 자리 '+info.left+'개'+(info.blankLeft ? ' · 꽝 '+info.blankLeft+'개' : '');
    var title, sub='', detail='';
    if(sp.spinning) title='고르는 중…';
    else if(drawn){
      if(spot){ sub=spot.rank+'위'; title=spot.label; detail=capText(spot); }
      else { title='꽝!'; detail='정해진 자리가 없어요.'; }
    } else {
      title='어디서 잘까요?';
      if(info.blankLeft) detail='자리보다 사람이 많아서 꽝이 '+info.blankLeft+'개 섞여 있어요.';
    }
    $('tm-spin-sub').textContent=sub; $('tm-spin-title').textContent=title; $('tm-spin-detail').textContent=detail;
    var btn=$('tm-spin-btn'), label, next=null;
    if(sp.spinning) label='돌아가는 중…';
    else if(drawn){ next=info.undrawn[0]||null; label = next ? '다음 사람: '+next.name : '모두 뽑았어요'; }
    else label = sp.items.length===1 ? '이걸로 정하기' : '룰렛 돌리기';
    sp.next = next ? next.id : null;
    btn.querySelector('span').textContent=label;
    btn.disabled = sp.spinning || !p || (drawn && !next) || (!drawn && !sp.items.length);
    $('tm-wheel').disabled = sp.spinning || drawn || sp.items.length<2;
    // 자리 목록(남은 수)
    var rows=info.spots.map(function(s){
      var c=rankColor(s.rank), win=!sp.spinning && drawn && mine===s.label;
      return '<li class="'+(s.left?'':'tm-off')+(win?' tm-win':'')+'"><i style="background:'+c[0]+'"></i><span>'+s.rank+'위 '+esc(s.label)+'</span><em>'+(s.left ? s.left+' / '+s.seats+' 남음' : '다 찼어요')+'</em>'+(win?'<b aria-label="뽑힘">✓</b>':'')+'</li>';
    });
    if(info.shortfall || info.blanks){
      var bwin=!sp.spinning && drawn && !mine;
      rows.push('<li class="'+(info.blankLeft?'':'tm-off')+(bwin?' tm-win':'')+'"><i style="background:'+BLANK_COLOR[0]+'"></i><span>꽝</span><em>'+(info.blankLeft ? info.blankLeft+'개 남음' : '없음')+'</em>'+(bwin?'<b aria-label="뽑힘">✓</b>':'')+'</li>');
    }
    $('tm-spin-list').innerHTML=rows.join('');
    var reset=$('tm-spin-reset'), now=Date.now();
    reset.hidden=!drawn || sp.spinning;
    reset.textContent = now-sp.armedReset<4000 ? '한 번 더 누르면 지워져요' : '이 사람 결과 지우기';
    reset.classList.toggle('armed', now-sp.armedReset<4000);
    $('tm-spin-skip').hidden = drawn || sp.spinning || !p;
  }
  function commitSleep(item){
    if(!(sp.pid in sleepInfo().drawOf)) st.sleep.draws.push({id:sp.pid, spot: item.blank ? '' : item.label});
    sp.frozen=true;                 // 방금 돌린 룰렛을 그대로 둬서 바늘이 결과를 가리키게 한다
    save(); render(); drawSpin();
  }

  /* 돌리기 */
  function runSpin(done){
    var index=pickIndex(sp.items), item=sp.items[index];
    var target=-90-item.mid+(rand()-.5)*item.span*.7;       // 고른 칸 안쪽이 12시 바늘 아래로 오게
    var start=sp.rot, finish=start+360*(5+Math.floor(rand()*3))+(((target-start)%360)+360)%360;
    sp.spinning=true; sp.rot=finish%360;
    disc.style.transform='rotate('+sp.rot+'deg)';
    drawSpin();
    var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches, animation, timer;
    function settle(){
      if(!sp.spinning) return;
      clearTimeout(timer); sp.settle=null;
      if(animation){ animation.onfinish=null; animation.cancel(); }
      sp.spinning=false;
      alignLabels();
      done(item);
    }
    sp.settle=settle;
    if(!reduce && disc.animate){
      animation=disc.animate([{transform:'rotate('+start+'deg)'},{transform:'rotate('+finish+'deg)'}], {duration:4300, easing:'cubic-bezier(.12,.64,.14,1)'});
      animation.onfinish=settle;
      timer=setTimeout(settle, 4650);
    } else timer=setTimeout(settle, 60);
  }
  function spin(){
    if(sp.spinning) return;
    if(sp.mode==='sleep'){
      if(!person(sp.pid) || (sp.pid in sleepInfo().drawOf) || !sp.items.length) return;
      if(sp.items.length===1){ commitSleep(sp.items[0]); return; }
      runSpin(commitSleep);
      return;
    }
    var r=current();
    if(sp.stage==='main' && r && !r.sub && findOption(r.main) && findOption(r.main).subs.length){
      sp.stage='sub'; sp.main=r.main; sp.sig=''; drawSpin();
      if(sp.items.length>=2) setTimeout(spin, 380);
      else if(sp.items.length===1) choose(sp.items[0]);
      return;
    }
    var n=sp.items.length;
    if(!n) return;
    if(n===1){ choose(sp.items[0]); return; }
    runSpin(choose);
  }
  function openSpin(g, key){
    if(!(g>=0 && g<st.layout.length)) return;
    if(sp.settle) sp.settle();
    sp.mode='group'; sp.pid=null; sp.next=null; sp.frozen=false;
    sp.g=g; sp.half=key==='second' ? 'second' : 'first'; sp.stage='main'; sp.main=null; sp.sig=''; sp.armedReset=0;
    var r=current(), o=r && !r.sub ? findOption(r.main) : null;
    if(o && o.subs.length){ sp.stage='sub'; sp.main=r.main; }      // 큰 활동만 정해진 상태면 종류 고르기부터
    ov.classList.add('open');
    drawSpin();
    try{ $('tm-spin-close').focus({preventScroll:true}); }catch(e){}
  }
  function openSleep(id){
    if(!person(id)) return;
    if(sp.settle) sp.settle();
    sp.mode='sleep'; sp.pid=id; sp.next=null; sp.frozen=false; sp.sig=''; sp.armedReset=0; sp.stage='main'; sp.main=null;
    ov.classList.add('open');
    drawSpin();
    try{ $('tm-spin-close').focus({preventScroll:true}); }catch(e){}
  }
  function closeSpin(){ if(sp.settle) sp.settle(); ov.classList.remove('open'); }
  $('tm-spin-btn').addEventListener('click', function(){
    if(sp.mode==='sleep' && !sp.spinning && sp.next && (sp.pid in sleepInfo().drawOf)){ openSleep(sp.next); return; }
    spin();
  });
  $('tm-wheel').addEventListener('click', spin);
  $('tm-spin-close').addEventListener('click', closeSpin);
  ov.addEventListener('click', function(e){ if(e.target===ov) closeSpin(); });
  $('tm-unique').addEventListener('change', function(){ st.unique[sp.half]=this.checked; save(); drawSpin(); });
  $('tm-spin-reset').addEventListener('click', function(){
    if(Date.now()-sp.armedReset>=4000){ sp.armedReset=Date.now(); drawSpin(); setTimeout(function(){ if(ov.classList.contains('open')) drawSpin(); },4100); return; }
    sp.armedReset=0;
    if(sp.mode==='sleep'){ st.sleep.draws=st.sleep.draws.filter(function(d){ return d.id!==sp.pid; }); sp.frozen=false; }
    else { delete st.results[sp.g][sp.half]; sp.stage='main'; sp.main=null; }
    sp.sig='';
    save(); render(); drawSpin();
  });
  $('tm-spin-skip').addEventListener('click', function(){         // 안 자고 가는 사람은 잠자리에서 뺀다(자리판에서 다시 넣을 수 있다)
    if(sp.mode!=='sleep' || sp.spinning || !person(sp.pid)) return;
    if(st.sleep.out.indexOf(sp.pid)<0) st.sleep.out.push(sp.pid);
    st.sleep.draws=st.sleep.draws.filter(function(d){ return d.id!==sp.pid; });
    save(); render(); closeSpin();
  });

  /* ---------- 사다리타기: 조별 활동은 모든 조를 한 번에, 잠자리는 아직 안 뽑은 사람을 한 번에 정한다 ---------- */
  var lov=$('tm-ladder');
  var ld={kind:'first', busy:false, sel:-1, armedNew:0, settle:null};
  function tracePath(L, start){     // 위에서 아래로 내려가다 가로줄을 만나면 옆 줄로 건너간다
    var m=Object.create(null), c=start, pts=[[c,-1]];
    L.rungs.forEach(function(p){ m[p[0]+':'+p[1]]=1; });
    for(var r=0;r<L.rows;r++){
      if(m[r+':'+c]){ pts.push([c,r]); c++; pts.push([c,r]); }
      else if(c>0 && m[r+':'+(c-1)]){ pts.push([c,r]); c--; pts.push([c,r]); }
    }
    pts.push([c,L.rows]);
    return {end:c, pts:pts};
  }
  function makeRungs(n){            // 가로줄을 무작위로 놓는다(같은 높이에서 이웃한 가로줄은 없음, 줄 사이마다 적어도 둘)
    var rows=n<=5 ? 9 : 12, used=Object.create(null), rungs=[], count=[], r, c;
    for(c=0;c<n-1;c++) count.push(0);
    function free(r,c){ return !used[r+':'+c] && !used[r+':'+(c-1)] && !used[r+':'+(c+1)]; }
    function add(r,c){ used[r+':'+c]=1; rungs.push([r,c]); count[c]++; }
    for(r=0;r<rows;r++) for(c=0;c<n-1;c++) if(rand()<.4 && free(r,c)) add(r,c);
    for(c=0;c<n-1;c++){
      for(var tries=0; count[c]<2 && tries<80; tries++){ r=Math.floor(rand()*rows); if(free(r,c)) add(r,c); }
    }
    return {rows:rows, rungs:rungs};
  }
  function leafEq(a,b){ return (!a && !b) || (!!a && !!b && a.main===b.main && (a.sub||null)===(b.sub||null)); }
  function groupSig(key){ return [st.layout.length, st.layout.map(function(_,g){ return groupSize(g); }).join(','), st.unique[key]?1:0, half(key).options].join('|'); }
  function drawAllGroups(key){      // 모든 조가 무작위 순서로 룰렛을 돌린 것과 같은 결과(인원 제한·겹침 방지 포함)
    var opts=parseOptions(half(key).options), uniq=st.unique[key], usedMain=Object.create(null), usedSub=Object.create(null), out=[], order=[];
    st.layout.forEach(function(_,g){ order.push(g); out.push(null); });
    shuffle(order).forEach(function(g){
      var size=groupSize(g);
      var ok=opts.filter(function(o){
        if(o.cap && size>o.cap) return false;
        if(!uniq) return true;
        return o.subs.length ? o.subs.some(function(s){ return !usedSub[o.label+'\u0000'+s]; }) : !usedMain[o.label];
      });
      if(!ok.length) return;
      var o=ok[Math.floor(rand()*ok.length)], sub=null;
      if(o.subs.length){
        var free=o.subs.filter(function(s){ return !uniq || !usedSub[o.label+'\u0000'+s]; });
        sub=free[Math.floor(rand()*free.length)];
        usedSub[o.label+'\u0000'+sub]=1;
      }
      usedMain[o.label]=1;
      out[g]={main:o.label, sub:sub};
    });
    return out;
  }
  function ladderValid(kind){       // 저장해 둔 사다리가 지금 조·결과와 맞는지(룰렛으로 바꿨거나 편집했으면 새로 만든다)
    var L=st.ladders[kind]; if(!L) return false;
    if(kind==='sleep'){
      var info=sleepInfo(), left=Object.create(null), pending=Object.create(null), count=0, ok=true;
      if(!L.ids || L.ids.length!==L.bottoms.length || L.sig!==st.sleep.spots) return false;
      info.spots.forEach(function(s){ left[s.label]=s.left; });
      L.ids.forEach(function(id,i){
        var b=L.bottoms[tracePath(L,i).end];
        if(L.done[i]){ if(info.drawOf[id]!==b) ok=false; return; }
        pending[id]=1; count++;
        if(b){ if(left[b]>0) left[b]--; else ok=false; }
      });
      return ok && count===info.undrawn.length && info.undrawn.every(function(p){ return pending[p.id]; });
    }
    if(L.bottoms.length!==st.layout.length || L.sig!==groupSig(kind)) return false;
    return L.bottoms.every(function(_,g){
      var b=L.bottoms[tracePath(L,g).end], r=st.results[g][kind]||null;
      return L.done[g] ? leafEq(r,b) : !r;
    });
  }
  function newLadder(kind){         // 결과를 먼저 뽑고, 무작위 사다리의 도착점에 맞춰 아래 칸에 놓는다
    var L, base, i;
    if(kind==='sleep'){
      var info=sleepInfo(), ids=info.undrawn.map(function(p){ return p.id; }), tickets=[];
      if(!ids.length){ st.ladders.sleep=null; save(); return null; }
      info.spots.forEach(function(s){ for(var k=0;k<s.left;k++) tickets.push(s.label); });
      tickets=shuffle(tickets).slice(0, ids.length);
      while(tickets.length<ids.length) tickets.push('');          // 자리가 모자란 만큼은 꽝
      shuffle(tickets);
      base=makeRungs(ids.length);
      L={rows:base.rows, rungs:base.rungs, ids:ids, bottoms:[], done:[], sig:st.sleep.spots};
      for(i=0;i<ids.length;i++){ L.bottoms[tracePath(L,i).end]=tickets[i]; L.done[i]=0; }
    } else {
      var picks=drawAllGroups(kind), n=st.layout.length;
      st.results.forEach(function(r){ delete r[kind]; });
      base=makeRungs(n);
      L={rows:base.rows, rungs:base.rungs, ids:null, bottoms:[], done:[], sig:groupSig(kind)};
      for(i=0;i<n;i++){ L.bottoms[tracePath(L,i).end]=picks[i]||null; L.done[i]=0; }
    }
    st.ladders[kind]=L; save();
    return L;
  }
  function ldTop(i){                // 위 칸: 조 이름이나 사람 이름, 길 색
    var L=st.ladders[ld.kind];
    if(ld.kind==='sleep'){ var p=person(L.ids[i]); return {label:p ? p.name : '?', color:LADDER_COLORS[i%LADDER_COLORS.length]}; }
    return {label:(i+1)+'조', color:GROUP_COLORS[i%GROUP_COLORS.length]};
  }
  function ldBottom(col){           // 아래 칸: 큰 글자와 작은 글자
    var b=st.ladders[ld.kind].bottoms[col];
    if(ld.kind==='sleep'){
      if(!b) return {main:'꽝', sub:''};
      var rank=0; parseSpots(st.sleep.spots).forEach(function(s){ if(s.label===b) rank=s.rank; });
      return {main:b, sub:rank ? rank+'위' : ''};
    }
    return b ? {main:b.sub || b.main, sub:b.sub ? b.main : ''} : {main:'없음', sub:''};
  }
  function ldPoints(L, i, W, H){
    var n=L.bottoms.length, pad=8, step=(H-pad*2)/(L.rows+1);
    return tracePath(L,i).pts.map(function(p){
      var y = p[1]<0 ? 0 : p[1]>=L.rows ? H : pad+(p[1]+1)*step;
      return ((p[0]+.5)*W/n).toFixed(1)+','+y.toFixed(1);
    }).join(' ');
  }
  function drawLines(){
    var L=st.ladders[ld.kind], box=$('tm-ld-lines'), W=box.clientWidth, H=box.clientHeight;
    if(!L || !W || !H) return;
    var n=L.bottoms.length, pad=8, step=(H-pad*2)/(L.rows+1), s=[], order=[], i;
    for(i=0;i<n;i++){ var x=((i+.5)*W/n).toFixed(1); s.push('<line class="tm-ld-rail" x1="'+x+'" y1="0" x2="'+x+'" y2="'+H+'"/>'); }
    L.rungs.forEach(function(p){
      var y=(pad+(p[0]+1)*step).toFixed(1);
      s.push('<line class="tm-ld-rung" x1="'+((p[1]+.5)*W/n).toFixed(1)+'" y1="'+y+'" x2="'+((p[1]+1.5)*W/n).toFixed(1)+'" y2="'+y+'"/>');
    });
    for(i=0;i<n;i++) if(L.done[i] && i!==ld.sel) order.push(i);
    if(ld.sel>=0 && L.done[ld.sel]) order.push(ld.sel);          // 고른 길을 맨 위에 그린다
    order.forEach(function(k){
      s.push('<polyline class="tm-ld-path'+(ld.sel>=0 && ld.sel!==k ? ' dim' : '')+'" data-path="'+k+'" points="'+ldPoints(L,k,W,H)+'" stroke="'+ldTop(k).color+'"/>');
    });
    box.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" aria-hidden="true">'+s.join('')+'</svg>';
  }
  function drawLadder(){
    var kind=ld.kind, sleep=kind==='sleep', L=st.ladders[kind], now=Date.now();
    $('tm-ld-title').textContent = sleep ? '잠자리 복불복' : half(kind).name;
    var halves=$('tm-ld-halves');
    halves.hidden=sleep;
    halves.innerHTML = sleep ? '' : st.halves.map(function(h){
      return '<button type="button" data-kind="'+h.key+'" aria-pressed="'+(h.key===kind)+'"'+(ld.busy?' disabled':'')+'>'+esc(h.name)+'</button>';
    }).join('');
    var board=$('tm-ld-board'), hint=$('tm-ld-hint'), allBtn=$('tm-ld-all'), newBtn=$('tm-ld-new');
    var lose=!sleep && st.results.some(function(r){ return r[kind]; }), armedNew=lose && now-ld.armedNew<4000;
    newBtn.textContent = armedNew ? '한 번 더 누르면 결과를 지우고 새로 만들어요' : '새 사다리';
    newBtn.classList.toggle('armed', armedNew);
    board.hidden=!L;
    if(!L){
      hint.textContent = sleep ? '아직 안 뽑은 사람이 없어요. 자리판에서 결과를 볼 수 있어요.' : '룰렛으로 정한 결과가 있어요. 새 사다리를 만들면 그 결과를 지우고 모든 조를 다시 정해요.';
      hint.classList.toggle('warn', !sleep);
      allBtn.disabled=true; allBtn.textContent='모두 보기';
      newBtn.disabled=sleep;
      return;
    }
    var n=L.bottoms.length, pending=0, owner=[], i;
    for(i=0;i<n;i++){ if(L.done[i]) owner[tracePath(L,i).end]=i; else pending++; }
    board.style.setProperty('--tm-n', n);
    board.classList.toggle('dense', board.clientWidth/n<64);       // 칸이 좁으면 세로 글씨
    $('tm-ld-tops').innerHTML=L.bottoms.map(function(_,k){
      var t=ldTop(k);
      return '<button type="button" class="tm-ld-top'+(L.done[k]?' done':'')+(ld.sel===k?' sel':'')+'" data-top="'+k+'" style="--c:'+t.color+'"'+(ld.busy?' disabled':'')+'><span>'+esc(t.label)+'</span></button>';
    }).join('');
    $('tm-ld-bottoms').innerHTML=L.bottoms.map(function(_,col){
      var o=owner[col];
      if(o===undefined) return '<div class="tm-ld-bottom hid"><span>?</span></div>';
      var b=ldBottom(col), t=ldTop(o);
      return '<div class="tm-ld-bottom'+(ld.sel===o?' sel':'')+'" style="--c:'+t.color+'"><span>'+esc(b.main)+'</span>'+(b.sub?'<small>'+esc(b.sub)+'</small>':'')+'<em>'+esc(t.label)+'</em></div>';
    }).join('');
    drawLines();
    var msg;
    if(ld.busy) msg=ldTop(ld.sel).label+' 내려가는 중…';
    else if(ld.sel>=0 && L.done[ld.sel]){
      var b=ldBottom(tracePath(L,ld.sel).end);
      msg=ldTop(ld.sel).label+' → '+(b.sub && !sleep ? b.sub+' · ' : '')+b.main;
    }
    else msg = pending ? (sleep ? '이름을 누르면 사다리를 타고 내려가요.' : '조를 누르면 사다리를 타고 내려가요.') : '모두 내려왔어요. 누르면 지나온 길을 다시 볼 수 있어요.';
    hint.textContent=msg; hint.classList.remove('warn');
    allBtn.disabled=ld.busy || !pending;
    allBtn.textContent = pending && pending<n ? '남은 '+pending+'개 모두 보기' : '모두 보기';
    newBtn.disabled=ld.busy || (sleep && !sleepInfo().undrawn.length);
  }
  function markDone(i){             // 내려온 결과를 조 카드(또는 자리판)에 적는다
    var kind=ld.kind, L=st.ladders[kind], b=L.bottoms[tracePath(L,i).end];
    L.done[i]=1;
    if(kind==='sleep'){ if(!(L.ids[i] in sleepInfo().drawOf)) st.sleep.draws.push({id:L.ids[i], spot:b||''}); }
    else if(b) st.results[i][kind]={main:b.main, sub:b.sub||null};
  }
  function runLadder(i){
    var L=st.ladders[ld.kind];
    if(ld.busy || !L || L.done[i]) return;
    ld.busy=true; ld.sel=i;
    drawLadder();
    var box=$('tm-ld-lines'), svg=box.querySelector('svg'), line=null, len=0, anim=null, timer=0;
    if(svg){
      line=document.createElementNS('http://www.w3.org/2000/svg','polyline');
      line.setAttribute('class','tm-ld-path');
      line.setAttribute('points', ldPoints(L, i, box.clientWidth, box.clientHeight));
      line.setAttribute('stroke', ldTop(i).color);
      svg.appendChild(line);
      try{ len=line.getTotalLength(); }catch(e){ len=0; }
    }
    function settle(){
      if(!ld.busy) return;
      clearTimeout(timer); ld.settle=null;
      if(anim){ anim.onfinish=null; try{ anim.cancel(); }catch(e){} }
      ld.busy=false;
      markDone(i); save(); render(); drawLadder();
    }
    ld.settle=settle;
    var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(!reduce && line && len && line.animate){
      var dur=Math.max(1500, Math.min(3600, len*2.2));
      line.style.strokeDasharray=len+' '+len; line.style.strokeDashoffset=len;
      anim=line.animate([{strokeDashoffset:len},{strokeDashoffset:0}], {duration:dur, easing:'linear', fill:'forwards'});
      anim.onfinish=settle;
      timer=setTimeout(settle, dur+350);
    } else timer=setTimeout(settle, 60);
  }
  function stopLadder(){ if(ld.settle) ld.settle(); }
  function openLadder(kind){
    stopLadder();
    ld.kind=kind; ld.sel=-1; ld.armedNew=0;
    if(!ladderValid(kind)){
      st.ladders[kind]=null;
      if(kind==='sleep' || !st.results.some(function(r){ return r[kind]; })) newLadder(kind);      // 지울 결과가 없으면 바로 새로 만든다
    }
    lov.classList.add('open');
    drawLadder();
    try{ $('tm-ld-close').focus({preventScroll:true}); }catch(e){}
  }
  function closeLadder(){ stopLadder(); lov.classList.remove('open'); }
  $('tm-ld-tops').addEventListener('click', function(e){
    var b=e.target.closest('[data-top]'), L=st.ladders[ld.kind];
    if(!b || !L || ld.busy) return;
    var i=+b.getAttribute('data-top');
    if(L.done[i]){ ld.sel = ld.sel===i ? -1 : i; drawLadder(); }
    else runLadder(i);
  });
  $('tm-ld-halves').addEventListener('click', function(e){
    var b=e.target.closest('[data-kind]');
    if(!b || ld.busy) return;
    var k=b.getAttribute('data-kind')==='second' ? 'second' : 'first';
    if(k!==ld.kind) openLadder(k);
  });
  $('tm-ld-all').addEventListener('click', function(){
    var L=st.ladders[ld.kind];
    if(!L || ld.busy) return;
    L.bottoms.forEach(function(_,i){ if(!L.done[i]) markDone(i); });
    ld.sel=-1; save(); render(); drawLadder();
  });
  $('tm-ld-new').addEventListener('click', function(){
    var kind=ld.kind;
    if(ld.busy) return;
    if(kind!=='sleep' && st.results.some(function(r){ return r[kind]; }) && Date.now()-ld.armedNew>=4000){
      ld.armedNew=Date.now(); drawLadder();
      setTimeout(function(){ if(lov.classList.contains('open') && !ld.busy) drawLadder(); }, 4100);
      return;
    }
    ld.armedNew=0; ld.sel=-1; newLadder(kind); render(); drawLadder();
  });
  $('tm-ld-close').addEventListener('click', closeLadder);
  lov.addEventListener('click', function(e){ if(e.target===lov) closeLadder(); });
  $('tm-ladder-btn').addEventListener('click', function(){
    selected=null; render();
    var firstDone=st.results.every(function(r){ return r.first; }), secondDone=st.results.every(function(r){ return r.second; });
    openLadder(firstDone && !secondDone ? 'second' : 'first');
  });
  $('tm-sleep-ladder').addEventListener('click', function(){ openLadder('sleep'); });
  window.addEventListener('resize', function(){ if(lov.classList.contains('open')){ stopLadder(); drawLadder(); } });

  /* ---------- 편집 창 ---------- */
  var ed=$('tm-edit');
  function openEdit(){
    $('tm-in-people').value=st.people.map(function(p){ return p.name; }).join('\n');
    $('tm-in-layout').value=st.layout.join('/');
    $('tm-in-spots').value=st.sleep.spots;
    $('tm-in-name1').value=st.halves[0].name; $('tm-in-opt1').value=st.halves[0].options;
    $('tm-in-name2').value=st.halves[1].name; $('tm-in-opt2').value=st.halves[1].options;
    $('tm-edit-error').hidden=true;
    ed.classList.add('open');
  }
  function closeEdit(){ if(!ed.classList.contains('open')) return; ed.classList.remove('open'); if(document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
  ed.addEventListener('click', function(e){
    var b=e.target.closest('[data-act]'); if(!b) return;
    var act=b.getAttribute('data-act'), err=$('tm-edit-error');
    if(act==='cancel'){ closeEdit(); return; }
    if(act==='reset'){
      $('tm-in-people').value=DEFAULT.people.join('\n'); $('tm-in-layout').value=DEFAULT.layout.join('/');
      $('tm-in-spots').value=DEFAULT.spots;
      $('tm-in-name1').value=DEFAULT.halves[0].name; $('tm-in-opt1').value=DEFAULT.halves[0].options;
      $('tm-in-name2').value=DEFAULT.halves[1].name; $('tm-in-opt2').value=DEFAULT.halves[1].options;
      err.hidden=true; return;
    }
    if(act==='results'){
      if(b.getAttribute('data-armed')!=='1'){ b.setAttribute('data-armed','1'); b.textContent='한 번 더 누르면 결과가 모두 지워져요'; setTimeout(function(){ b.removeAttribute('data-armed'); b.textContent='룰렛 결과 모두 지우기'; },4000); return; }
      st.results=st.layout.map(function(){ return {}; }); save(); render();
      b.removeAttribute('data-armed'); b.textContent='결과를 지웠어요'; return;
    }
    if(act!=='save') return;
    var names=uniqueNames(splitNames($('tm-in-people').value)), layout=parseLayout($('tm-in-layout').value);
    var o1=$('tm-in-opt1').value, o2=$('tm-in-opt2').value, spots=$('tm-in-spots').value;
    var problem = !names.length ? '명단을 한 명 이상 적어 주세요.' : !layout.length ? '조 구성을 3/3/4/4처럼 적어 주세요.' :
      (!parseOptions(o1).length || !parseOptions(o2).length) ? '활동을 하나 이상 적어 주세요.' :
      !parseSpots(spots).length ? '잠자리를 한 곳 이상 적어 주세요.' : '';
    if(problem){ err.textContent=problem; err.hidden=false; return; }
    // 이름이 같은 사람은 그대로 두어 조 배정과 잠자리 결과를 지킨다
    var byName=Object.create(null);
    st.people.forEach(function(p){ if(!byName[p.name]) byName[p.name]=p; });
    st.people=names.map(function(nm){ return byName[nm] ? {id:byName[nm].id, name:nm} : {id:newId(), name:nm}; });
    var alive=Object.create(null); st.people.forEach(function(p){ alive[p.id]=1; });
    st.groups=st.groups.map(function(list){ return list.filter(function(id){ return alive[id]; }); });
    if(layout.join(',')!==st.layout.join(',')) setLayout(layout);
    st.halves[0].name=$('tm-in-name1').value.trim().slice(0,20) || DEFAULT.halves[0].name; st.halves[0].options=o1.slice(0,2000);
    st.halves[1].name=$('tm-in-name2').value.trim().slice(0,20) || DEFAULT.halves[1].name; st.halves[1].options=o2.slice(0,2000);
    st.sleep.spots=spots.slice(0,1000);
    validateSleep();
    save(); render(); closeEdit();
  });
  [ov, ed, lov].forEach(function(box){
    box.addEventListener('keydown', function(e){
      if(e.key==='Escape'){ e.stopPropagation(); if(box===ov) closeSpin(); else if(box===lov) closeLadder(); else closeEdit(); return; }
      if(e.target.tagName==='TEXTAREA' || e.target.tagName==='INPUT') e.stopPropagation();
    });
  });
  window.addEventListener('keydown', function(e){      // 버튼이 꺼지며 초점이 창 밖으로 나가도 Esc로 닫힌다
    if(e.key!=='Escape' || (e.target.closest && e.target.closest('.tm-ov'))) return;
    if(lov.classList.contains('open')) closeLadder(); else if(ov.classList.contains('open')) closeSpin(); else if(ed.classList.contains('open')) closeEdit();
  });
  // 열어 둔 채 자리를 뜨면 닫는다(룰렛 2분 반, 편집 5분)
  setInterval(function(){
    var idle=Date.now()-app.lastTouch();
    if(ov.classList.contains('open') && !sp.spinning && idle>150000) closeSpin();
    if(lov.classList.contains('open') && !ld.busy && idle>150000) closeLadder();
    if(ed.classList.contains('open') && idle>300000) closeEdit();
  }, 5000);
  // 다른 화면으로 넘어가면(자동 복귀 포함) 열려 있던 창과 끌던 이름을 정리한다
  if('IntersectionObserver' in window){
    new IntersectionObserver(function(entries){
      entries.forEach(function(en){ if(en.intersectionRatio<0.4){ endDrag(false); closeSpin(); closeLadder(); closeEdit(); } });
    }, {threshold:[0, 0.4]}).observe(root);
  }

  render();
  return { isOpen: function(){ return ov.classList.contains('open') || ed.classList.contains('open') || lov.classList.contains('open') || !!drag; } };
}
