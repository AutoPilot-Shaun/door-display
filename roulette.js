/* Shared by both display themes. */
function mountDoorRoulette(app){
  'use strict';
  var $ = function(id){ return document.getElementById(id); };
  var esc = app.escape;
  var RL_PLACES = ['집','만나밀베이커리','카페 어코브','카페 플레져','국립세종도서관','대전','증바람'];
  // 아무거나 룰렛: 그때그때 후보를 적어 쓰는 룰렛. 처음 목록과 한 번에 바꾸는 묶음.
  var RL_FREE = {title:'오늘 뭐 하지', items:['산책','운동','독서','영화 보기','게임','낮잠']};
  var RL_PRESETS = [
    {key:'yesno', label:'예 · 아니오', title:'할까 말까', items:['예','아니오']},
    {key:'dice', label:'주사위 1~6', title:'주사위', items:['1','2','3','4','5','6']},
    {key:'today', label:'오늘 뭐 하지', title:RL_FREE.title, items:RL_FREE.items}
  ];
  var RL_NOT_MEAL = /콜라|사이다|우유|엔요|요구르트|요거트|주스|쥬스|음료|포카리|이온|커피|맥주|소주|와인|머스타드|케첩|케찹|마요|소스|드레싱|잼$|버터|케이크|케익|쿠키|과자|크래커|초콜|사탕|젤리|아이스크림|호빵|식빵|과일|귤|사과|바나나|포도|견과|시리얼|김치|햇반/;
  var RL_MEAL = /갈비|삼겹|목살|불고기|제육|볶음|찌개|전골|찜|구이|스테이크|닭|치킨|윙|돈까스|돈가스|만두|딤섬|교자|라면|우동|국수|파스타|스파게티|짜장|짬뽕|떡볶이|피자|버거|카레|덮밥|비빔밥|김밥|곱창|족발|보쌈|고등어|연어|새우|타코야|핫도그|소시지|샌드위치|리조또|국밥|탕수육|냉면/;
  var rlCfg = app.store.get('door.roulette', null);
  if(!rlCfg || typeof rlCfg!=='object' || Array.isArray(rlCfg)) rlCfg = {};
  if(!Array.isArray(rlCfg.places) || !rlCfg.places.length) rlCfg.places = RL_PLACES.slice();
  if(!rlCfg.free || !Array.isArray(rlCfg.free.items) || !rlCfg.free.items.length) rlCfg.free = {title:RL_FREE.title, items:RL_FREE.items.slice()};
  var RL = { menu:{rot:0, spinning:false, items:[], sig:null, picked:null, edit:false, dirty:false, late:0},
             place:{rot:0, spinning:false, items:[], sig:null, picked:null, edit:false, dirty:false, late:0},
             free:{rot:0, spinning:false, items:[], sig:null, picked:null, edit:false, dirty:false, late:0} };
  function rlRand(){ try{ var a=new Uint32Array(1); crypto.getRandomValues(a); return a[0]/4294967296; }catch(e){ return Math.random(); } }
  function rlNorm(s){ return String(s||'').replace(/\s+/g,''); }
  function rlList(text){
    return Array.from(new Set(String(text||'').split(/[\/,\n]+/).map(function(s){
      return s.trim().replace(/\s+/g,' ').slice(0,20);
    }).filter(Boolean))).slice(0,18);
  }
  function rlIsMeal(it){
    if(it.meal===true || it.meal===false) return it.meal;
    var n=rlNorm(it.name);
    if(RL_NOT_MEAL.test(n)) return false;
    return it.kind==='meat' || it.kind==='cooked' || RL_MEAL.test(n);
  }
  function rlItems(kind){
    var w=RL[kind]; w.late=0;
    if(kind==='place') return rlCfg.places.map(function(p){ return {label:p}; });
    if(kind==='free') return rlCfg.free.items.map(function(p){ return {label:p}; });
    var seen=Object.create(null), expired=Object.create(null), out=[];
    app.foods().forEach(function(it){
      var n=rlNorm(it.name); if(!n || seen[n] || !rlIsMeal(it)) return;
      var st=app.status(it); if(st.lvl>=2){ expired[n]=true; return; }            // 기한 지난 것은 권하지 않는다
      seen[n]=1;
      out.push({label:it.name, id:it.id, loc:it.loc||'', st:st});
    });
    w.late=Object.keys(expired).filter(function(n){ return !seen[n]; }).length;
    return out.slice(0,18);
  }

  var kinds = ['menu', 'place', 'free'];
  var TEXT = {
    menu:  {ask:'오늘은 뭘 먹을까요?', empty:'메뉴를 선택', edit:'후보 고르기', done:'완료'},
    place: {ask:'어디서 공부할까요?', empty:'장소를 추가', edit:'후보 편집', done:'닫기'},
    free:  {ask:'무엇이 나올까요?', empty:'후보를 추가', edit:'후보 편집', done:'닫기'}
  };
  var palettes = {
    menu: [
      ['#e7b586','#332b22'], ['#355d4c','#fff4d8'], ['#eae3c4','#283c32'],
      ['#b75d45','#fff8ed'], ['#abbea1','#203c30'], ['#796039','#fff4d8']
    ],
    place: [
      ['#a6c4c2','#203b41'], ['#435475','#fff2dc'], ['#e6d8af','#303a40'],
      ['#6b8294','#ffffff'], ['#c7b7bd','#39313c'], ['#42615e','#fff4d8']
    ],
    free: [
      ['#e8b9a2','#3a2630'], ['#6c3f56','#fff1e6'], ['#efe0c4','#3b2d33'],
      ['#a8505a','#fff6ee'], ['#cbb8d2','#33283a'], ['#7c5a45','#fff2df']
    ]
  };
  function el(kind, part){ return $('rl-'+kind+(part ? '-'+part : '')); }
  function freeTitle(){ return rlCfg.free.title || '아무거나'; }
  function colorFor(kind, i, n){
    var palette=palettes[kind], idx=i%palette.length;
    if(i && i===n-1 && idx===0) idx=2;
    return palette[idx];
  }
  function xy(angle, radius){
    var rad=angle*Math.PI/180;
    return (radius*Math.cos(rad)).toFixed(3)+' '+(radius*Math.sin(rad)).toFixed(3);
  }
  function draw(kind){
    var w=RL[kind], n=w.items.length, step=360/Math.max(1,n), paths=[], labels=[];
    w.items.forEach(function(item,i){
      var mid=-90+i*step, c=colorFor(kind,i,n), start=mid-step/2, end=mid+step/2;
      paths.push(n===1 ? '<circle r="100" fill="'+c[0]+'"/>' :
        '<path d="M0 0 L'+xy(start,100)+' A100 100 0 0 1 '+xy(end,100)+' Z" fill="'+c[0]+'"/>');
      var characters=Array.from(item.label), limit=n>12 ? 6 : 8;
      var label=characters.length>limit ? characters.slice(0,limit-1).join('')+'…' : item.label;
      var size=Math.min(10.4,65/Math.max(1,Array.from(label).length),360/Math.max(1,n)*.42);
      labels.push('<g transform="rotate('+mid+')"><text data-angle="'+mid+'" x="61" y="0" dy=".34em" text-anchor="middle" fill="'+c[1]+'" font-size="'+size.toFixed(2)+'">'+esc(label)+'</text></g>');
    });
    el(kind,'disc').innerHTML=paths.concat(labels).join('');
    alignLabels(kind);
  }
  function alignLabels(kind){
    var angle=RL[kind].rot;
    el(kind,'disc').querySelectorAll('text').forEach(function(label){
      var finalAngle=(Number(label.getAttribute('data-angle'))+angle+360)%360;
      label.setAttribute('transform',finalAngle>90 && finalAngle<270 ? 'rotate(180 61 0)' : 'rotate(0)');
    });
  }
  function showList(kind){
    var w=RL[kind], n=w.items.length;
    el(kind,'list').innerHTML=w.items.map(function(item,i){
      var picked=w.picked && w.picked.label===item.label;
      return '<li'+(picked?' class="rl-winner"':'')+'><i aria-hidden="true" style="background:'+colorFor(kind,i,n)[0]+'"></i><span>'+esc(item.label)+'</span>'+(picked?'<b aria-label="선택됨">✓</b>':'')+'</li>';
    }).join('');
    el(kind,'count').textContent=n+'개';
    var note=el(kind,'note');
    note.textContent=w.late ? '기한이 지난 메뉴 '+w.late+'개는 제외했어요.' : '';
    note.hidden=!w.late;
  }
  function result(kind){
    var w=RL[kind], n=w.items.length, p=w.picked || (n===1 ? w.items[0] : null);
    var title, details='';
    if(w.spinning) title='고르는 중…';
    else if(p){
      title=p.label;
      if(kind==='menu'){
        if(p.loc) details+='<p class="rl-location">'+esc(p.loc)+'</p>';
        if(p.st && p.st.lvl===1) details+='<p class="rl-warning">'+esc([p.st.badge,p.st.meta].filter(Boolean).join(' · '))+'</p>';
        details+='<button class="rl-photo" type="button" data-food="'+esc(p.id)+'">보관 위치 보기 <span aria-hidden="true">↗</span></button>';
      }
    } else if(!n){
      title='후보가 비어 있어요';
      details='<p>아래에서 '+TEXT[kind].empty+'해 주세요.</p>';
    } else title=TEXT[kind].ask;
    el(kind,'result').innerHTML='<p class="rl-title">'+esc(title)+'</p>'+details;
    var disabled=w.spinning || n<2, spin=el(kind,'spin');
    spin.disabled=disabled;
    spin.querySelector('span').textContent=w.spinning ? '돌아가는 중…' : n===1 ? '후보가 1개예요' : !n ? '후보가 필요해요' : w.picked ? '다시 돌리기' : '룰렛 돌리기';
    el(kind,'wheel').disabled=disabled || w.edit;
    el(kind,'editbtn').disabled=w.spinning;
  }
  function render(kind){
    var w=RL[kind];
    if(w.spinning){ w.dirty=true; return; }
    if(kind==='free'){
      el('free','topic').textContent=freeTitle();
      el('free','wheel').setAttribute('aria-label',freeTitle()+' 룰렛 돌리기');
    }
    var items=rlItems(kind);
    var signature=JSON.stringify(items.map(function(item){ return item.label; }));
    w.items=items;
    if(signature!==w.sig){
      w.sig=signature;
      w.picked=null;
      w.rot=0;
      el(kind,'disc').style.transform='rotate(0deg)';
      draw(kind);
    } else if(w.picked){
      w.picked=items.find(function(it){return it.label===w.picked.label;}) || null;
    }
    showList(kind);
    result(kind);
  }
  function spin(kind){
    var w=RL[kind], n=w.items.length;
    if(w.spinning || w.edit || n<2) return;
    var index=Math.floor(rlRand()*n), step=360/n;
    // Sector zero and the fixed pointer both begin at twelve o'clock.
    var target=-index*step+(rlRand()-.5)*step*.7;
    var start=w.rot, finish=start+360*(5+Math.floor(rlRand()*3))+((target-start+720)%360);
    var chosen=w.items[index], disc=el(kind,'disc');
    w.spinning=true; w.picked=null; w.rot=finish%360;
    showList(kind); result(kind);
    // Install the resting angle first. The temporary animation can be cancelled
    // or suspended when switching tabs without changing the drawn winner.
    disc.style.transform='rotate('+w.rot+'deg)';
    var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var animation, timer;
    function settle(){
      if(!w.spinning) return;
      clearTimeout(timer);
      if(animation){ animation.onfinish=null; animation.cancel(); }
      w.spinning=false; w.picked=chosen;
      alignLabels(kind);
      if(w.dirty){ w.dirty=false; render(kind); }
      else { showList(kind); result(kind); }
    }
    if(!reduce && disc.animate){
      animation=disc.animate([{transform:'rotate('+start+'deg)'},{transform:'rotate('+finish+'deg)'}],
        {duration:4300,easing:'cubic-bezier(.12,.64,.14,1)'});
      animation.onfinish=settle;
      timer=setTimeout(settle,4650);
    } else {
      timer=setTimeout(settle,60);
    }
  }
  function fillMenuEditor(){
    var foods=app.foods(), groups=new Map();
    foods.forEach(function(it){
      var name=rlNorm(it.name);
      if(!name) return;
      var previous=groups.get(name);
      if(!previous || app.status(previous).lvl>=2) groups.set(name,it);
    });
    if(!groups.size){
      el('menu','edit').innerHTML='<p>먹거리 화면에서 음식을 먼저 등록해 주세요.</p>';
      return;
    }
    var chips=[];
    groups.forEach(function(it,key){
      var expired=app.status(it).lvl>=2;
      chips.push('<button type="button" class="rl-chip" data-name="'+esc(key)+'" aria-pressed="'+(!expired && rlIsMeal(it))+'"'+(expired?' disabled':'')+'>'+esc(it.name)+(expired?' · 기한 지남':'')+'</button>');
    });
    el('menu','edit').innerHTML='<p>룰렛에 넣을 메뉴를 눌러 선택하세요. 변경 사항은 바로 저장돼요.</p><div class="rl-chips">'+chips.join('')+'</div>';
  }
  function fillFreeEditor(){
    el('free','edit').innerHTML='<p>누르면 바로 바뀌어요.</p><div class="rl-chips rl-presets">'+RL_PRESETS.map(function(p){
        return '<button type="button" class="rl-chip" data-preset="'+p.key+'">'+esc(p.label)+'</button>';
      }).join('')+'</div>'+
      '<label for="rl-free-title">무엇을 정하나요? <small>(선택)</small></label><input type="text" id="rl-free-title" maxlength="20" autocomplete="off" spellcheck="false" placeholder="예: 저녁 먹고 할 일">'+
      '<label for="rl-free-input">후보를 한 줄에 하나씩 입력하세요.</label><textarea id="rl-free-input" rows="5" maxlength="1600" autocomplete="off" spellcheck="false" aria-describedby="rl-free-help"></textarea>'+
      '<p id="rl-free-help">슬래시(/)나 쉼표로도 나눌 수 있어요. 최대 18개까지 저장돼요.</p>'+
      '<p class="rl-warning" id="rl-free-error" role="alert" hidden>후보를 하나 이상 입력해 주세요.</p>'+
      '<div class="rl-actions"><button type="button" data-act="clear">모두 지우기</button><button type="button" data-act="save">저장</button></div>';
    $('rl-free-title').value=rlCfg.free.title||'';
    $('rl-free-input').value=rlCfg.free.items.join('\n');
  }
  function edit(kind, on, restoreFocus){
    var w=RL[kind], button=el(kind,'editbtn');
    w.edit=on;
    el(kind).classList.toggle('rl-editing',on);
    el(kind,'edit').hidden=!on;
    el(kind,'summary').hidden=on;
    el(kind,'pick').hidden=on;
    el(kind,'wheel').disabled=on || w.items.length<2 || w.spinning;
    button.setAttribute('aria-expanded',String(on));
    button.querySelector('span').textContent=on ? TEXT[kind].done : TEXT[kind].edit;
    if(on && kind==='menu') fillMenuEditor();
    if(on && kind==='place'){
      el(kind,'edit').innerHTML='<label for="rl-place-input">장소를 한 줄에 하나씩 입력하세요.</label><textarea id="rl-place-input" rows="5" maxlength="1600" autocomplete="off" spellcheck="false" aria-describedby="rl-place-help"></textarea><p id="rl-place-help">슬래시(/)나 쉼표로도 나눌 수 있어요. 최대 18곳까지 저장돼요.</p><p class="rl-warning" id="rl-place-error" role="alert" hidden>장소를 한 곳 이상 입력해 주세요.</p><div class="rl-actions"><button type="button" data-act="reset">처음 목록으로</button><button type="button" data-act="save">저장</button></div>';
      $('rl-place-input').value=rlCfg.places.join('\n');
    }
    if(on && kind==='free') fillFreeEditor();
    if(restoreFocus) button.focus({preventScroll:true});
  }
  function selectTab(kind, focus){
    kinds.forEach(function(key){
      var active=key===kind, tab=el(key,'tab');
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex=active ? 0 : -1;
      el(key).hidden=!active;
    });
    if(focus) el(kind,'tab').focus({preventScroll:true});
  }
  kinds.forEach(function(kind){
    var tab=el(kind,'tab');
    tab.addEventListener('click',function(){ selectTab(kind,false); });
    tab.addEventListener('keydown',function(event){
      var i=kinds.indexOf(kind), next;
      if(event.key==='ArrowRight') next=kinds[(i+1)%kinds.length];
      else if(event.key==='ArrowLeft') next=kinds[(i+kinds.length-1)%kinds.length];
      else if(event.key==='Home') next=kinds[0];
      else if(event.key==='End') next=kinds[kinds.length-1];
      else return;
      event.preventDefault(); event.stopPropagation();
      selectTab(next,true);
    });
    el(kind,'wheel').addEventListener('click',function(){ spin(kind); });
    el(kind,'spin').addEventListener('click',function(){ spin(kind); });
    el(kind,'editbtn').addEventListener('click',function(){ edit(kind,!RL[kind].edit,false); });
    el(kind,'edit').addEventListener('keydown',function(event){
      if(event.key==='Escape'){ event.stopPropagation(); edit(kind,false,true); return; }
      if(event.target.tagName==='TEXTAREA' || event.target.tagName==='INPUT') event.stopPropagation();
      if(event.target.tagName==='INPUT' && event.key==='Enter' && !event.isComposing){ event.preventDefault(); var next=$('rl-'+kind+'-input'); if(next) next.focus(); }
    });
  });
  el('menu','result').addEventListener('click',function(event){
    var link=event.target.closest('[data-food]');
    if(link) app.openFood(link.getAttribute('data-food'));
  });
  el('menu','edit').addEventListener('click',function(event){
    var chip=event.target.closest('.rl-chip');
    if(!chip || chip.disabled) return;
    var name=chip.getAttribute('data-name'), on=chip.getAttribute('aria-pressed')!=='true';
    app.foods().forEach(function(it){ if(rlNorm(it.name)===name) it.meal=on; });
    app.saveFood(); chip.setAttribute('aria-pressed',String(on)); render('menu');
  });
  el('place','edit').addEventListener('click',function(event){
    var button=event.target.closest('[data-act]');
    if(!button) return;
    var input=$('rl-place-input'), places=RL_PLACES.slice();
    if(button.getAttribute('data-act')==='save') places=rlList(input.value);
    if(!places.length){ $('rl-place-error').hidden=false; input.focus(); return; }
    rlCfg.places=places; app.store.set('door.roulette',rlCfg);
    edit('place',false,true); render('place');
  });
  el('free','edit').addEventListener('click',function(event){
    var preset=event.target.closest('[data-preset]'), button=event.target.closest('[data-act]');
    if(preset){
      var key=preset.getAttribute('data-preset'), p=RL_PRESETS.find(function(x){ return x.key===key; });
      if(!p) return;
      rlCfg.free={title:p.title, items:p.items.slice()}; app.store.set('door.roulette',rlCfg);
      edit('free',false,true); render('free');
      return;
    }
    if(!button) return;
    var input=$('rl-free-input'), topic=$('rl-free-title');
    if(button.getAttribute('data-act')==='clear'){
      input.value=''; topic.value=''; $('rl-free-error').hidden=true; input.focus();
      return;
    }
    var items=rlList(input.value);
    if(!items.length){ $('rl-free-error').hidden=false; input.focus(); return; }
    rlCfg.free={title:topic.value.trim().replace(/\s+/g,' ').slice(0,20), items:items}; app.store.set('door.roulette',rlCfg);
    edit('free',false,true); render('free');
  });
  setInterval(function(){
    if(Date.now()-app.lastTouch()>180000) kinds.forEach(function(kind){ if(RL[kind].edit) edit(kind,false,false); });
  },5000);
  kinds.forEach(render);
  return function(){
    render('menu');
    if(RL.menu.edit) fillMenuEditor();
  };
}
