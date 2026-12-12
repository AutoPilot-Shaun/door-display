/* 조 짜기: 명단을 끌어서(또는 눌러서) 조로 나누고, 조마다 룰렛으로 전반·후반 활동을 정한다.
   두 디자인이 함께 쓴다. 저장은 이 기기의 localStorage('door.teams')에만 한다. */
function mountDoorTeams(app){
  'use strict';
  var $ = function(id){ return document.getElementById(id); };
  var esc = app.escape;
  var KEY = 'door.teams';
  var DEFAULT = {
    people: ['최성환','김민준','김건우','진승욱','임해원','박병하','유중근','유태근','김응찬','임해원','홍정환','이홍규','양경현','방성우'],
    layout: [3,3,4,4],
    halves: [
      {key:'first', name:'전반부(야외)', options:'스크린야구\n스크린골프\n볼링\n코인노래방'},
      {key:'second', name:'후반부(실내)', options:'컴퓨터게임(3인)\n보드게임(루핑루이/차오차오/세트/노땡스/5초준다/요기/스플렌더)'}
    ]
  };
  var QUICK = [[3,3,4,4],[5,5,4]];
  var GROUP_COLORS = ['#c9853f','#4f7a63','#5c6f9a','#a4545e','#7d6aa6','#3f8a8a','#9a7b3c','#6b7f3a','#8a5a7a','#4a6b8a'];
  var PALETTES = {
    first: [['#e7b586','#332b22'], ['#355d4c','#fff4d8'], ['#eae3c4','#283c32'], ['#b75d45','#fff8ed'], ['#abbea1','#203c30'], ['#796039','#fff4d8']],
    second: [['#a6c4c2','#203b41'], ['#435475','#fff2dc'], ['#e6d8af','#303a40'], ['#6b8294','#ffffff'], ['#c7b7bd','#39313c'], ['#42615e','#fff4d8']]
  };

  /* ---------- 도우미 ---------- */
  function rand(){ try{ var a=new Uint32Array(1); crypto.getRandomValues(a); return a[0]/4294967296; }catch(e){ return Math.random(); } }
  function shuffle(a){ for(var i=a.length-1;i>0;i--){ var j=Math.floor(rand()*(i+1)), t=a[i]; a[i]=a[j]; a[j]=t; } return a; }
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

  /* ---------- 저장 ---------- */
  function fresh(){
    var names=uniqueNames(DEFAULT.people);
    return { v:1, seq:names.length,
      people:names.map(function(n,i){ return {id:'p'+(i+1), name:n}; }),
      layout:DEFAULT.layout.slice(),
      groups:DEFAULT.layout.map(function(){ return []; }),
      results:DEFAULT.layout.map(function(){ return {}; }),
      halves:DEFAULT.halves.map(function(h){ return {key:h.key, name:h.name, options:h.options}; }),
      unique:{first:true, second:true} };
  }
  function load(){
    var s=app.store.get(KEY, null), f=fresh();
    if(!s || typeof s!=='object' || !Array.isArray(s.people)) return f;
    var ids=Object.create(null), people=[];
    s.people.forEach(function(p){
      if(p && typeof p.id==='string' && typeof p.name==='string' && p.name.trim() && !ids[p.id]){ ids[p.id]=1; people.push({id:p.id, name:p.name.trim().slice(0,12)}); }
    });
    if(!people.length) return f;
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
    return { v:1, seq:Math.max(+s.seq||0, people.length), people:people, layout:layout, groups:groups, results:results, halves:halves,
      unique:{first:!(s.unique && s.unique.first===false), second:!(s.unique && s.unique.second===false)} };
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

  /* ---------- 화면 그리기 ---------- */
  var root=$('pteam'), selected=null, drag=null, afterDrag=false, armed={fill:0, clear:0}, renderLater=false;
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
    var fillBtn=$('tm-fill'), now=Date.now();
    if(left.length){ armed.fill=0; fillBtn.textContent='남은 '+left.length+'명 채우기'; }
    else fillBtn.textContent = now-armed.fill<4000 ? '한 번 더 누르면 모두 섞어요' : '다시 섞기';
    fillBtn.classList.toggle('armed', !left.length && now-armed.fill<4000);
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

  /* ---------- 끌어서 옮기기(손가락·마우스) + 눌러서 옮기기 ---------- */
  function dropAt(x,y){ var el=document.elementFromPoint(x,y); return el && el.closest ? el.closest('#pteam [data-drop]') : null; }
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
    var c=e.target.closest('.tm-chip');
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
  root.addEventListener('click', function(e){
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
  $('tm-fill').addEventListener('click', function(){
    if(waiting().length){ fill(); save(); render(); return; }
    if(Date.now()-armed.fill>=4000){ armed.fill=Date.now(); render(); setTimeout(render,4100); return; }
    armed.fill=0; st.groups=st.layout.map(function(){ return []; }); fill(); save(); render();
  });
  $('tm-clear').addEventListener('click', function(){
    if(Date.now()-armed.clear>=4000){ armed.clear=Date.now(); render(); setTimeout(render,4100); return; }
    armed.clear=0; selected=null; st.groups=st.layout.map(function(){ return []; }); save(); render();
  });
  $('tm-editbtn').addEventListener('click', openEdit);
  window.addEventListener('resize', function(){ if(!drag) $('tm-groups').style.setProperty('--tm-cols', columns()); });

  /* ---------- 조별 룰렛 ---------- */
  var ov=$('tm-spin'), disc=$('tm-disc');
  var sp={g:0, half:'first', stage:'main', main:null, items:[], rot:0, spinning:false, sig:'', settle:null, armedReset:0};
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
  function colorFor(i, n){
    var pal=PALETTES[sp.half], idx=i%pal.length;
    if(i && i===n-1 && idx===0) idx=2;
    return pal[idx];
  }
  function xy(angle, radius){ var rad=angle*Math.PI/180; return (radius*Math.cos(rad)).toFixed(3)+' '+(radius*Math.sin(rad)).toFixed(3); }
  function drawWheel(){
    var n=sp.items.length, step=360/Math.max(1,n), paths=[], labels=[];
    sp.items.forEach(function(item,i){
      var mid=-90+i*step, c=colorFor(i,n);
      paths.push(n===1 ? '<circle r="100" fill="'+c[0]+'"/>' : '<path d="M0 0 L'+xy(mid-step/2,100)+' A100 100 0 0 1 '+xy(mid+step/2,100)+' Z" fill="'+c[0]+'"/>');
      var chars=Array.from(item.label), limit=n>12 ? 6 : 8;
      var label=chars.length>limit ? chars.slice(0,limit-1).join('')+'…' : item.label;
      var size=Math.min(10.4, 65/Math.max(1,Array.from(label).length), 360/Math.max(1,n)*.42);
      labels.push('<g transform="rotate('+mid+')"><text data-angle="'+mid+'" x="61" y="0" dy=".34em" text-anchor="middle" fill="'+c[1]+'" font-size="'+size.toFixed(2)+'">'+esc(label)+'</text></g>');
    });
    disc.innerHTML=paths.concat(labels).join('');
    alignLabels();
  }
  function alignLabels(){
    disc.querySelectorAll('text').forEach(function(t){
      var a=(Number(t.getAttribute('data-angle'))+sp.rot+360)%360;
      t.setAttribute('transform', a>90 && a<270 ? 'rotate(180 61 0)' : 'rotate(0)');
    });
  }
  function current(){ return st.results[sp.g] && st.results[sp.g][sp.half] || null; }
  function members(){ return st.groups[sp.g].map(function(id){ var p=person(id); return p ? p.name : ''; }).filter(Boolean); }
  function drawSpin(){
    var cands=candidates(), items=cands.filter(function(c){ return c.ok; }), r=current();
    sp.items=items;
    var sig=sp.half+'|'+sp.stage+'|'+items.map(function(i){ return i.label; }).join('|');
    if(sig!==sp.sig && !sp.spinning){ sp.sig=sig; sp.rot=0; disc.style.transform='rotate(0deg)'; drawWheel(); }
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
    // 버튼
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
      var dot = c.ok ? colorFor(k++, items.length)[0] : 'transparent';
      var isWin = !sp.spinning && win===c.label;
      return '<li class="'+(c.ok?'':'tm-off')+(isWin?' tm-win':'')+'"><i style="background:'+dot+'"></i><span>'+esc(c.label)+'</span>'+(c.why?'<em>'+esc(c.why)+'</em>':'')+(isWin?'<b aria-label="선택됨">✓</b>':'')+'</li>';
    }).join('');
    var reset=$('tm-spin-reset');
    reset.hidden=!r || sp.spinning;
    reset.textContent = Date.now()-sp.armedReset<4000 ? '한 번 더 누르면 지워져요' : '이 조 결과 지우기';
    reset.classList.toggle('armed', Date.now()-sp.armedReset<4000);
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
  function spin(){
    if(sp.spinning) return;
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
    var index=Math.floor(rand()*n), step=360/n;
    var target=-index*step+(rand()-.5)*step*.7;            // 0번 칸과 바늘이 모두 12시에서 시작한다
    var start=sp.rot, finish=start+360*(5+Math.floor(rand()*3))+((target-start+720)%360);
    var chosen=sp.items[index];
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
      choose(chosen);
    }
    sp.settle=settle;
    if(!reduce && disc.animate){
      animation=disc.animate([{transform:'rotate('+start+'deg)'},{transform:'rotate('+finish+'deg)'}], {duration:4300, easing:'cubic-bezier(.12,.64,.14,1)'});
      animation.onfinish=settle;
      timer=setTimeout(settle, 4650);
    } else timer=setTimeout(settle, 60);
  }
  function openSpin(g, key){
    if(!(g>=0 && g<st.layout.length)) return;
    sp.g=g; sp.half=key==='second' ? 'second' : 'first'; sp.stage='main'; sp.main=null; sp.sig=''; sp.armedReset=0;
    var r=current(), o=r && !r.sub ? findOption(r.main) : null;
    if(o && o.subs.length){ sp.stage='sub'; sp.main=r.main; }      // 큰 활동만 정해진 상태면 종류 고르기부터
    ov.classList.add('open');
    drawSpin();
    try{ $('tm-spin-close').focus({preventScroll:true}); }catch(e){}
  }
  function closeSpin(){ if(sp.settle) sp.settle(); ov.classList.remove('open'); }
  $('tm-spin-btn').addEventListener('click', spin);
  $('tm-wheel').addEventListener('click', spin);
  $('tm-spin-close').addEventListener('click', closeSpin);
  ov.addEventListener('click', function(e){ if(e.target===ov) closeSpin(); });
  $('tm-unique').addEventListener('change', function(){ st.unique[sp.half]=this.checked; save(); drawSpin(); });
  $('tm-spin-reset').addEventListener('click', function(){
    if(Date.now()-sp.armedReset>=4000){ sp.armedReset=Date.now(); drawSpin(); setTimeout(function(){ if(ov.classList.contains('open')) drawSpin(); },4100); return; }
    sp.armedReset=0; delete st.results[sp.g][sp.half]; sp.stage='main'; sp.main=null; sp.sig='';
    save(); render(); drawSpin();
  });

  /* ---------- 편집 창 ---------- */
  var ed=$('tm-edit');
  function openEdit(){
    $('tm-in-people').value=st.people.map(function(p){ return p.name; }).join('\n');
    $('tm-in-layout').value=st.layout.join('/');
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
    var o1=$('tm-in-opt1').value, o2=$('tm-in-opt2').value;
    var problem = !names.length ? '명단을 한 명 이상 적어 주세요.' : !layout.length ? '조 구성을 3/3/4/4처럼 적어 주세요.' :
      (!parseOptions(o1).length || !parseOptions(o2).length) ? '활동을 하나 이상 적어 주세요.' : '';
    if(problem){ err.textContent=problem; err.hidden=false; return; }
    // 이름이 같은 사람은 그대로 두어 조 배정을 지킨다
    var byName=Object.create(null);
    st.people.forEach(function(p){ if(!byName[p.name]) byName[p.name]=p; });
    st.people=names.map(function(nm){ return byName[nm] ? {id:byName[nm].id, name:nm} : {id:newId(), name:nm}; });
    var alive=Object.create(null); st.people.forEach(function(p){ alive[p.id]=1; });
    st.groups=st.groups.map(function(list){ return list.filter(function(id){ return alive[id]; }); });
    if(layout.join(',')!==st.layout.join(',')) setLayout(layout);
    st.halves[0].name=$('tm-in-name1').value.trim().slice(0,20) || DEFAULT.halves[0].name; st.halves[0].options=o1.slice(0,2000);
    st.halves[1].name=$('tm-in-name2').value.trim().slice(0,20) || DEFAULT.halves[1].name; st.halves[1].options=o2.slice(0,2000);
    save(); render(); closeEdit();
  });
  [ov, ed].forEach(function(box){
    box.addEventListener('keydown', function(e){
      if(e.key==='Escape'){ e.stopPropagation(); if(box===ov) closeSpin(); else closeEdit(); return; }
      if(e.target.tagName==='TEXTAREA' || e.target.tagName==='INPUT') e.stopPropagation();
    });
  });
  // 열어 둔 채 자리를 뜨면 닫는다(룰렛 2분 반, 편집 5분)
  setInterval(function(){
    var idle=Date.now()-app.lastTouch();
    if(ov.classList.contains('open') && !sp.spinning && idle>150000) closeSpin();
    if(ed.classList.contains('open') && idle>300000) closeEdit();
  }, 5000);

  // 다른 화면으로 넘어가면(자동 복귀 포함) 열려 있던 창과 끌던 이름을 정리한다
  if('IntersectionObserver' in window){
    new IntersectionObserver(function(entries){
      entries.forEach(function(en){ if(en.intersectionRatio<0.4){ endDrag(false); closeSpin(); closeEdit(); } });
    }, {threshold:[0, 0.4]}).observe(root);
  }

  render();
  return { isOpen: function(){ return ov.classList.contains('open') || ed.classList.contains('open') || !!drag; } };
}
