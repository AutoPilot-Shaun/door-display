/* 와이파이 QR 화면: 사이트에 올린 QR 사진(wifi-qr.png)을 크게 보여 준다.
   아이패드에서 이름·비밀번호로 만들거나 다른 QR 사진을 고르면 그것을 대신 보여 주고,
   그 내용은 이 기기의 localStorage('door.qr')에만 저장해 어디에도 보내지 않는다. */
function mountDoorQr(app){
  'use strict';
  var $ = function(id){ return document.getElementById(id); };
  var KEY = 'door.qr', root = $('pqr');
  var SITE_QR = {img:'wifi-qr.png?v=1', title:'CH'};      // 사이트에 올린 기본 QR(사진이 없으면 넣기 화면)
  var editing = false, picking = 0, processing = false, reveal = 0, armedClear = 0, drawnFor = null, siteOk = true;
  var SEC = {WPA:'WPA 보안', WPA2:'WPA2 보안', WPA3:'WPA3 보안', SAE:'WPA3 보안', WEP:'WEP 보안', NOPASS:'비밀번호 없음', '':'비밀번호 없음'};

  /* ---------- QR 만들기: QR 표준(ISO/IEC 18004)의 바이트 모드를 따른 작은 구현 ---------- */
  var ECC = {      // 판(1~40)별 블록당 오류 정정 코드워드 수와 블록 수
    L:{bits:1, per:[-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
       blocks:[-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25]},
    M:{bits:0, per:[-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
       blocks:[-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49]}
  };
  function bit(x, i){ return ((x >>> i) & 1) !== 0; }
  function rawModules(ver){
    var r = (16 * ver + 128) * ver + 64;
    if(ver >= 2){ var na = Math.floor(ver / 7) + 2; r -= (25 * na - 10) * na - 55; if(ver >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(ver, ecl){ return Math.floor(rawModules(ver) / 8) - ECC[ecl].per[ver] * ECC[ecl].blocks[ver]; }
  function alignPositions(ver){
    if(ver === 1) return [];
    var size = ver * 4 + 17, na = Math.floor(ver / 7) + 2, step = Math.floor((ver * 8 + na * 3 + 5) / (na * 4 - 4)) * 2, out = [];
    for(var pos = size - 7; out.length < na - 1; pos -= step) out.unshift(pos);
    out.unshift(6);
    return out;
  }
  function gfMul(x, y){ var z = 0; for(var i = 7; i >= 0; i--){ z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; }
  function rsDivisor(degree){
    var r = [], i, j, root = 1;
    for(i = 0; i < degree - 1; i++) r.push(0);
    r.push(1);
    for(i = 0; i < degree; i++){
      for(j = 0; j < r.length; j++){ r[j] = gfMul(r[j], root); if(j + 1 < r.length) r[j] ^= r[j + 1]; }
      root = gfMul(root, 0x02);
    }
    return r;
  }
  function rsRemainder(data, divisor){
    var r = divisor.map(function(){ return 0; });
    data.forEach(function(b){
      var f = b ^ r.shift(); r.push(0);
      divisor.forEach(function(c, i){ r[i] ^= gfMul(c, f); });
    });
    return r;
  }
  function utf8(s){
    if(window.TextEncoder) return Array.from(new TextEncoder().encode(s));
    return Array.from(unescape(encodeURIComponent(s))).map(function(c){ return c.charCodeAt(0); });
  }
  function makeQr(text, ecl){
    var bytes = utf8(text), ver, cap = 0, i, j, k;
    for(ver = 1; ver <= 40; ver++){ cap = dataCodewords(ver, ecl) * 8; if(4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap) break; }
    if(ver > 40) return null;
    // 비트열: 모드(0100) + 길이 + 데이터 + 끝 표시 + 채움
    var bits = [];
    function put(val, len){ for(var b = len - 1; b >= 0; b--) bits.push((val >>> b) & 1); }
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(function(b){ put(b, 8); });
    put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
    for(var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = [];
    for(i = 0; i < bits.length; i += 8){ var v = 0; for(k = 0; k < 8; k++) v = (v << 1) | bits[i + k]; data.push(v); }
    // 블록마다 오류 정정 코드를 붙이고 엇갈려 늘어놓기
    var nb = ECC[ecl].blocks[ver], ecLen = ECC[ecl].per[ver], raw = Math.floor(rawModules(ver) / 8);
    var nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(ecLen), blocks = [];
    for(i = 0, k = 0; i < nb; i++){
      var dat = data.slice(k, k + shortLen - ecLen + (i < nShort ? 0 : 1));
      k += dat.length;
      var ecc = rsRemainder(dat, div);
      if(i < nShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var words = [];
    for(i = 0; i < blocks[0].length; i++) blocks.forEach(function(b, n){ if(i !== shortLen - ecLen || n >= nShort) words.push(b[i]); });
    // 칸 배치
    var size = ver * 4 + 17, mod = [], fn = [];
    for(i = 0; i < size; i++){ mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function set(x, y, dark){ mod[y][x] = dark; fn[y][x] = true; }
    for(i = 0; i < size; i++){ set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    function finder(cx, cy){
      for(var dy = -4; dy <= 4; dy++) for(var dx = -4; dx <= 4; dx++){
        var d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if(x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var ap = alignPositions(ver), na = ap.length;
    for(i = 0; i < na; i++) for(j = 0; j < na; j++){
      if((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
      for(var dy = -2; dy <= 2; dy++) for(var dx = -2; dx <= 2; dx++) set(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    function format(mask){
      var d = ECC[ecl].bits << 3 | mask, rem = d;
      for(var n = 0; n < 10; n++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var b = (d << 10 | rem) ^ 0x5412;
      for(n = 0; n <= 5; n++) set(8, n, bit(b, n));
      set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8));
      for(n = 9; n < 15; n++) set(14 - n, 8, bit(b, n));
      for(n = 0; n < 8; n++) set(size - 1 - n, 8, bit(b, n));
      for(n = 8; n < 15; n++) set(8, size - 15 + n, bit(b, n));
      set(8, size - 8, true);
    }
    format(0);
    if(ver >= 7){
      var rem = ver;
      for(i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = ver << 12 | rem;
      for(i = 0; i < 18; i++){ var a = size - 11 + i % 3, b2 = Math.floor(i / 3); set(a, b2, bit(vb, i)); set(b2, a, bit(vb, i)); }
    }
    for(var right = size - 1, n2 = 0; right >= 1; right -= 2){
      if(right === 6) right = 5;
      for(var vert = 0; vert < size; vert++) for(j = 0; j < 2; j++){
        var x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if(!fn[y][x] && n2 < words.length * 8){ mod[y][x] = bit(words[n2 >>> 3], 7 - (n2 & 7)); n2++; }
      }
    }
    function applyMask(m){
      for(var yy = 0; yy < size; yy++) for(var xx = 0; xx < size; xx++){
        var inv;
        switch(m){
          case 0: inv = (xx + yy) % 2 === 0; break;
          case 1: inv = yy % 2 === 0; break;
          case 2: inv = xx % 3 === 0; break;
          case 3: inv = (xx + yy) % 3 === 0; break;
          case 4: inv = (Math.floor(xx / 3) + Math.floor(yy / 2)) % 2 === 0; break;
          case 5: inv = xx * yy % 2 + xx * yy % 3 === 0; break;
          case 6: inv = (xx * yy % 2 + xx * yy % 3) % 2 === 0; break;
          default: inv = ((xx + yy) % 2 + xx * yy % 3) % 2 === 0;
        }
        if(!fn[yy][xx] && inv) mod[yy][xx] = !mod[yy][xx];
      }
    }
    function penalty(){            // 읽기 어려운 무늬(긴 줄, 2×2 덩어리, 눈 모양, 밝기 쏠림)에 벌점
      var p = 0, dark = 0, yy, xx, run, prev;
      for(var pass2 = 0; pass2 < 2; pass2++){
        for(yy = 0; yy < size; yy++){
          run = 0; prev = null;
          for(xx = 0; xx < size; xx++){
            var c = pass2 ? mod[xx][yy] : mod[yy][xx];
            if(c === prev){ run++; if(run === 5) p += 3; else if(run > 5) p++; } else { run = 1; prev = c; }
          }
          for(xx = 0; xx + 10 < size; xx++){
            var s = '';
            for(var t = 0; t < 11; t++) s += (pass2 ? mod[xx + t][yy] : mod[yy][xx + t]) ? '1' : '0';
            if(s === '10111010000' || s === '00001011101') p += 40;
          }
        }
      }
      for(yy = 0; yy < size - 1; yy++) for(xx = 0; xx < size - 1; xx++){
        var c0 = mod[yy][xx];
        if(c0 === mod[yy][xx + 1] && c0 === mod[yy + 1][xx] && c0 === mod[yy + 1][xx + 1]) p += 3;
      }
      for(yy = 0; yy < size; yy++) for(xx = 0; xx < size; xx++) if(mod[yy][xx]) dark++;
      p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return p;
    }
    var best = 0, bestScore = Infinity;
    for(var m = 0; m < 8; m++){
      applyMask(m); format(m);
      var sc = penalty();
      if(sc < bestScore){ bestScore = sc; best = m; }
      applyMask(m);
    }
    applyMask(best); format(best);
    return {size:size, ver:ver, mask:best, dark:function(r, c){ return mod[r][c]; }};
  }

  /* ---------- 저장 ---------- */
  function load(){
    var s = app.store.get(KEY, null), o = {v:1};
    if(s && typeof s === 'object'){
      if(typeof s.text === 'string' && s.text && s.text.length <= 1500) o.text = s.text;
      else if(typeof s.img === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(s.img)) o.img = s.img;
    }
    return o;
  }
  var st = load();
  function save(next){             // 저장 공간이 모자라면 실패할 수 있어서 다시 읽어 확인한다
    app.store.set(KEY, next);
    var back = app.store.get(KEY, null) || {};
    if((next.text || '') !== (back.text || '') || (next.img || '') !== (back.img || '')) return false;
    st = next; return true;
  }

  /* ---------- 와이파이 QR 글자: WIFI:T:WPA;S:이름;P:비밀번호;; ---------- */
  function parseWifi(t){
    if(!/^WIFI:/i.test(t || '')) return null;
    var o = {}, key = '', val = '', inKey = true, esc = false, body = Array.from(t.slice(5));
    for(var i = 0; i < body.length; i++){
      var ch = body[i];
      if(esc){ if(inKey) key += ch; else val += ch; esc = false; continue; }
      if(ch === '\\'){ esc = true; continue; }
      if(inKey && ch === ':'){ inKey = false; continue; }
      if(ch === ';'){ if(key) o[key.toUpperCase()] = val; key = ''; val = ''; inKey = true; continue; }
      if(inKey) key += ch; else val += ch;
    }
    return 'S' in o ? o : null;
  }
  function escWifi(s){ return String(s).replace(/([\\;,:"])/g, '\\$1'); }
  function makeWifi(ssid, pw, sec){ return 'WIFI:T:' + sec + ';S:' + escWifi(ssid) + ';' + (sec === 'nopass' ? '' : 'P:' + escWifi(pw) + ';') + ';'; }

  /* ---------- 화면 ---------- */
  function svgFor(text){           // 여백 4칸을 둔 흑백 SVG
    var q = makeQr(text, 'M') || makeQr(text, 'L');
    if(!q) return '';
    var n = q.size, pad = 4, size = n + pad * 2, d = [];
    for(var r = 0; r < n; r++){
      for(var c = 0; c < n;){
        if(!q.dark(r, c)){ c++; continue; }
        var c0 = c; while(c < n && q.dark(r, c)) c++;
        d.push('M' + (c0 + pad) + ' ' + (r + pad) + 'h' + (c - c0) + 'v1h-' + (c - c0) + 'z');
      }
    }
    return '<svg class="qr-svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges" role="img" aria-label="QR 코드">' +
      '<rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d.join('') + '" fill="#111"/></svg>';
  }
  function describe(){
    if(!st.text && !st.img) return {kind:'와이파이', title:SITE_QR.title, hint:'휴대폰 카메라로 QR을 비추면 바로 연결돼요', meta:'', pass:null};
    if(st.img) return {kind:'와이파이', title:'와이파이 연결', hint:'휴대폰 카메라로 QR을 비추면 연결돼요', meta:'고른 사진을 그대로 보여 주고 있어요', pass:null};
    var w = parseWifi(st.text);
    if(w){
      var t = (w.T || '').toUpperCase();
      return {kind:'와이파이', title:w.S || '와이파이', hint:'휴대폰 카메라로 QR을 비추면 바로 연결돼요',
        meta:[SEC[t] || (w.T + ' 보안'), w.H === 'true' ? '숨김 네트워크' : ''].filter(Boolean).join(' · '),
        pass:(t && t !== 'NOPASS' && w.P) ? w.P : null};
    }
    var title = st.text;
    try{ if(/^https?:\/\//i.test(st.text)) title = new URL(st.text).hostname; }catch(e){}
    return {kind:'QR 코드', title:Array.from(title).slice(0, 24).join(''), hint:'휴대폰 카메라로 비춰 보세요', meta:Array.from(st.text).slice(0, 120).join(''), pass:null};
  }
  function status(msg, warn){ var el = $('qr-status'); el.textContent = msg || ''; el.classList.toggle('warn', !!warn); }
  function render(){
    var local = !!(st.text || st.img), has = local || siteOk, setup = !has || editing, now = Date.now();
    $('qr-show').hidden = setup; $('qr-setup').hidden = !setup;
    $('qr-cancel').hidden = !has; $('qr-clear').hidden = !local;
    $('qr-clear').textContent = now - armedClear < 4000 ? '한 번 더 누르면 지워져요' : 'QR 지우기';
    $('qr-clear').classList.toggle('armed', now - armedClear < 4000);
    $('qr-setup-title').textContent = has ? 'QR 바꾸기' : '와이파이 QR 넣기';
    if(!has) return;
    var d = describe(), show = !!d.pass && now < reveal, card = $('qr-card');
    var key = local ? (st.img || st.text) : 'site';
    if(drawnFor !== key){
      var html = !local ? '<img class="qr-img" alt="와이파이 QR 코드" src="' + SITE_QR.img + '">' : st.img ? '<img class="qr-img" alt="QR 코드" src="' + st.img + '">' : svgFor(st.text);
      card.innerHTML = html || '<p class="qr-fail">QR을 그리지 못했어요</p>';
      drawnFor = key;
      var im = !local && card.querySelector('img');
      if(im) im.onerror = function(){ siteOk = false; drawnFor = null; render(); };     // 사이트 사진을 못 받으면 넣기 화면
    }
    $('qr-kind').textContent = d.kind; $('qr-title').textContent = d.title; $('qr-hint').textContent = d.hint;
    $('qr-meta').textContent = show ? '비밀번호: ' + d.pass : d.meta;
    $('qr-pass').hidden = !d.pass;
    $('qr-pass').textContent = show ? '비밀번호 숨기기' : '비밀번호 보기';
  }
  function clearForm(){ $('qr-ssid').value = ''; $('qr-pw').value = ''; $('qr-sec').value = 'WPA'; }
  function finish(next, msg){
    if(!save(next)){ status('저장하지 못했어요. 아이패드 저장 공간을 확인해 주세요.', true); return; }
    editing = false; reveal = 0; armedClear = 0;
    clearForm(); render(); status(msg);
  }

  /* ---------- 사진: 고른 QR 사진을 그대로(긴 쪽 900px) 저장해 보여 준다 ---------- */
  function readPhoto(file){
    processing = true;
    status('사진을 넣는 중…');
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function(){
      URL.revokeObjectURL(url);
      var s = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'), data = null;
      c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
      var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      try{ data = c.toDataURL('image/png'); if(data.length > 700000) data = c.toDataURL('image/jpeg', .9); }catch(e){ data = null; }
      processing = false;
      if(!data){ status('사진을 넣지 못했어요. 다른 사진으로 해 주세요.', true); return; }
      finish({v:1, img:data}, 'QR 사진을 넣었어요. 이름·비밀번호로 만들면 더 선명해요.');
    };
    img.onerror = function(){ URL.revokeObjectURL(url); processing = false; status('사진을 열지 못했어요. 다른 사진으로 해 주세요.', true); };
    img.src = url;
  }

  /* ---------- 버튼과 입력 ---------- */
  $('qr-pick').addEventListener('click', function(){ picking = Date.now(); });
  $('qr-file').addEventListener('change', function(){
    var input = this, f = input.files && input.files[0];
    picking = 0;
    if(f) readPhoto(f);
    input.value = '';
  });
  $('qr-form').addEventListener('submit', function(e){
    e.preventDefault();
    var ssid = $('qr-ssid').value, pw = $('qr-pw').value, sec = $('qr-sec').value;
    if(!ssid.trim()){ status('와이파이 이름을 적어 주세요.', true); return; }
    if(sec === 'WPA' && (pw.length < 8 || pw.length > 63)){ status('WPA 비밀번호는 8~63자예요.', true); return; }
    if(sec === 'WEP' && !pw){ status('비밀번호를 적어 주세요.', true); return; }
    if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
    finish({v:1, text:makeWifi(ssid, pw, sec)}, '‘' + ssid + '’ 와이파이 QR을 만들었어요.');
  });
  $('qr-change').addEventListener('click', function(){ editing = true; reveal = 0; status(''); render(); root.scrollTop = 0; });
  $('qr-cancel').addEventListener('click', function(){ editing = false; clearForm(); status(''); render(); });
  $('qr-clear').addEventListener('click', function(){
    if(Date.now() - armedClear >= 4000){ armedClear = Date.now(); render(); setTimeout(render, 4100); return; }
    armedClear = 0; save({v:1}); editing = false; drawnFor = null; clearForm(); render(); status(siteOk ? '아이패드에 넣은 QR을 지우고 사이트의 QR로 돌아왔어요.' : 'QR을 지웠어요.');
  });
  $('qr-pass').addEventListener('click', function(){
    reveal = Date.now() < reveal ? 0 : Date.now() + 20000;           // 20초 뒤 다시 숨긴다
    render(); setTimeout(render, 20100);
  });
  root.addEventListener('keydown', function(e){                     // 입력 칸의 화살표 키로 옆 화면이 넘어가지 않게
    if(/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) e.stopPropagation();
  });
  // 다른 화면으로 넘어가면(자동 복귀 포함) 바꾸던 것과 보이던 비밀번호를 정리한다
  if('IntersectionObserver' in window){
    new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if(en.intersectionRatio >= 0.4 || processing) return;
        if(editing || reveal){ editing = false; reveal = 0; clearForm(); status(''); render(); }
      });
    }, {threshold:[0, 0.4]}).observe(root);
  }

  render();
  return {
    busy: function(){            // 사진을 고르는 중, 칸에 입력하는 중에는 날씨 화면으로 돌아가지 않는다
      if(!editing && (st.text || st.img || siteOk) && !processing) return false;
      var a = document.activeElement;
      return processing || (picking && Date.now() - picking < 180000) || !!(a && root.contains(a) && /^(INPUT|SELECT)$/.test(a.tagName));
    },
    makeQr: makeQr               // 시험용
  };
}
