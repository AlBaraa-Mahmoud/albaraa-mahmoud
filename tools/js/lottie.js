/* Lottie previewer and checker. Everything runs on this page; nothing is uploaded. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MAX_FILE = 60 * 1024 * 1024, MAX_NODES = 2e6;
  var PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  var drop = $('drop'), file = $('file'), player = $('player'), canvas = $('canvas'), host = $('anim');
  var playBtn = $('play'), scrub = $('scrub'), fr = $('fr'), status = $('status');
  var anim = null, data = null, jsonText = '', fromDotLottie = false, baseName = 'animation', speed = 1;

  function say(t) { status.textContent = t || ''; }
  function fmtBytes(b) { return b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB'; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function segs(id, fn) {
    var box = $(id);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !box.contains(b)) return;
      box.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      fn(b.getAttribute('data-v'));
    });
  }

  /* ---------- reading files ---------- */
  function mimeFor(name) {
    var ext = (name.split('.').pop() || '').toLowerCase();
    return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' }[ext] || 'application/octet-stream';
  }
  function b64(u8) {
    var s = '', CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }

  function readDotLottie(buf) {
    var total = 0;
    var files = fflate.unzipSync(new Uint8Array(buf), {
      filter: function (f) {
        if (f.originalSize > MAX_FILE) return false;
        total += f.originalSize; return total <= MAX_FILE * 2;
      }
    });
    var td = new TextDecoder(), manifest = null, id = null;
    if (files['manifest.json']) { try { manifest = JSON.parse(td.decode(files['manifest.json'])); } catch (e) { manifest = null; } }
    if (manifest && Array.isArray(manifest.animations) && manifest.animations[0]) id = String(manifest.animations[0].id || '');
    var names = Object.keys(files), animName = null;
    if (id) ['animations/' + id + '.json', 'a/' + id + '.json'].forEach(function (n) { if (!animName && files[n]) animName = n; });
    if (!animName) animName = names.filter(function (n) { return /^(animations|a)\/[^/]+\.json$/.test(n); })[0];
    if (!animName) throw new Error('This .lottie file has no animation inside.');
    var text = td.decode(files[animName]);
    var json = JSON.parse(text);
    (json.assets || []).forEach(function (a) {
      if (!a || a.layers || typeof a.p !== 'string' || /^data:/.test(a.p)) return;
      var hit = ['images/' + a.p, 'i/' + a.p, (a.u || '').replace(/^\/+/, '') + a.p].filter(function (n) { return files[n]; })[0];
      if (hit) { a.p = 'data:' + mimeFor(hit) + ';base64,' + b64(files[hit]); a.u = ''; a.e = 1; }
    });
    return { json: json, text: JSON.stringify(json) };
  }

  function open(buf, name, size) {
    say('');
    if (size > MAX_FILE) { say('This file is over 60 MB. Lottie files that big won’t play well in apps either.'); return; }
    var u8 = new Uint8Array(buf, 0, Math.min(4, buf.byteLength)), parsed;
    try {
      if (u8[0] === 0x50 && u8[1] === 0x4b) { parsed = readDotLottie(buf); fromDotLottie = true; }
      else { var t = new TextDecoder().decode(buf).replace(/^﻿/, ''); parsed = { json: JSON.parse(t), text: t }; fromDotLottie = false; }
    } catch (e) {
      say(e && /lottie/.test(e.message) ? e.message : 'This doesn’t look like a Lottie file. Use the .json from Bodymovin or LottieFiles, or a .lottie.');
      return;
    }
    var j = parsed.json;
    if (!j || typeof j !== 'object' || !Array.isArray(j.layers) || !(j.w > 0) || !(j.h > 0) || !(j.fr > 0)) {
      say('This JSON isn’t a Lottie animation: it has no size, frame rate or layers.');
      return;
    }
    data = j; jsonText = parsed.text; baseName = (name || 'animation').replace(/\.(json|lottie)$/i, '').replace(/[^\w\- ]+/g, '').slice(0, 60) || 'animation';
    $('fname').textContent = name || 'sample.json';
    $('fmeta').textContent = fmtBytes(size) + ' · ' + j.w + '×' + j.h;
    var report = analyze(j, size);
    play(j, report);
    showInfo(j, size, report);
    showIssues(report, size);
  }

  function readFile(f) {
    if (!f) return;
    if (f.size > MAX_FILE) { say('This file is over 60 MB. Lottie files that big won’t play well in apps either.'); return; }
    f.arrayBuffer().then(function (b) { open(b, f.name, f.size); }, function () { say('Couldn’t read that file.'); });
  }

  /* ---------- checks ---------- */
  function analyze(j) {
    var r = { layers: 0, precomps: 0, images: 0, external: 0, text: 0, expr: 0, effects: 0, three: !!j.ddd, merge: 0, masks: 0, mattes: 0, blend: 0, fonts: 0, tooBig: false };
    var assets = Array.isArray(j.assets) ? j.assets : [];
    assets.forEach(function (a) {
      if (!a) return;
      if (Array.isArray(a.layers)) r.precomps++;
      else if (typeof a.p === 'string') { r.images++; if (!/^data:/.test(a.p)) r.external++; }
    });
    r.fonts = j.fonts && Array.isArray(j.fonts.list) ? j.fonts.list.length : 0;
    var lists = [j.layers].concat(assets.filter(function (a) { return a && Array.isArray(a.layers); }).map(function (a) { return a.layers; }));
    lists.forEach(function (ls) {
      ls.forEach(function (l) {
        if (!l || typeof l !== 'object') return;
        r.layers++;
        if (l.ty === 5) r.text++;
        if (l.ddd === 1) r.three = true;
        if (Array.isArray(l.ef) && l.ef.length) r.effects++;
        if (l.hasMask || (Array.isArray(l.masksProperties) && l.masksProperties.length)) r.masks++;
        if (l.tt) r.mattes++;
        if (l.bm) r.blend++;
      });
    });
    // one pass over everything for expressions and merge paths
    var stack = [j], seen = 0;
    while (stack.length && seen < MAX_NODES) {
      var o = stack.pop(); seen++;
      if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) if (o[i] && typeof o[i] === 'object') stack.push(o[i]); continue; }
      if (typeof o.x === 'string' && 'k' in o) r.expr++;
      if (o.ty === 'mm') r.merge++;
      for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) { var v = o[k]; if (v && typeof v === 'object') stack.push(v); }
    }
    return r;
  }

  function showInfo(j, size, r) {
    var frames = Math.max(0, Math.round((j.op || 0) - (j.ip || 0)));
    var rows = [
      ['Size', j.w + ' × ' + j.h + ' px'],
      ['Frame rate', (Math.round(j.fr * 100) / 100) + ' fps'],
      ['Length', frames + ' frames · ' + (frames / j.fr).toFixed(2) + ' s'],
      ['Layers', String(r.layers)],
      ['Precomps', String(r.precomps)],
      ['Images', r.images ? r.images + (r.external ? ' (' + r.external + ' not embedded)' : ' (embedded)') : '0'],
      ['Text layers', String(r.text) + (r.fonts ? ' · ' + r.fonts + ' font' + (r.fonts > 1 ? 's' : '') : '')],
      ['File size', fmtBytes(size) + (fromDotLottie ? ' (.lottie)' : '')],
      ['Bodymovin version', typeof j.v === 'string' ? j.v.slice(0, 20) : 'Unknown']
    ];
    var ul = $('info'); ul.textContent = '';
    rows.forEach(function (row) { var li = el('li'); li.appendChild(el('span', null, row[0])); li.appendChild(el('b', null, row[1])); ul.appendChild(li); });
  }

  function showIssues(r, size) {
    var list = [];
    if (r.external) list.push(['bad', r.external + ' image' + (r.external > 1 ? 's aren’t' : ' isn’t') + ' inside the file, so ' + (r.external > 1 ? 'they show' : 'it shows') + ' as empty here and in apps. Turn on Assets › Include in json in Bodymovin.']);
    if (r.expr) list.push(['bad', r.expr + ' propert' + (r.expr > 1 ? 'ies use' : 'y uses') + ' expressions. Many players skip them, so bake them to keyframes before export.']);
    if (r.effects) list.push(['bad', r.effects + ' layer' + (r.effects > 1 ? 's have' : ' has') + ' After Effects effects. Most aren’t supported in Lottie (blurs, glows, color effects), so the look can change.']);
    if (r.three) list.push(['bad', 'It has 3D layers. 3D support is limited on iOS and Android players.']);
    if (r.merge) list.push(['bad', 'It uses Merge Paths, which older iOS and Android players ignore.']);
    if (r.fonts) list.push(['bad', 'Text uses ' + r.fonts + ' font' + (r.fonts > 1 ? 's' : '') + '. The app has to have ' + (r.fonts > 1 ? 'them' : 'it') + ', or convert text to shapes before export.']);
    if (r.blend) list.push(['', r.blend + ' layer' + (r.blend > 1 ? 's use' : ' uses') + ' a blend mode. Check it on the real background, since some players draw it as Normal.']);
    if (r.mattes + r.masks > 20) list.push(['', 'It has ' + (r.mattes + r.masks) + ' masks and mattes. That much masking can stutter on phones.']);
    if (size > 1048576) list.push(['bad', 'The file is ' + fmtBytes(size) + '. Over 1 MB loads slowly in apps; embedded images are usually the reason.']);
    else if (size > 400 * 1024) list.push(['', 'The file is ' + fmtBytes(size) + '. That’s fine, but under 400 KB is a good aim for UI animations.']);
    if (!list.length) list.push(['good', 'No common export problems found.']);
    var ul = $('issues'); ul.textContent = '';
    list.forEach(function (it) { ul.appendChild(el('li', it[0] || null, it[1])); });
  }

  /* ---------- player ---------- */
  function safeCopy(j) {
    var c = JSON.parse(JSON.stringify(j));
    (c.assets || []).forEach(function (a) { if (a && !a.layers && typeof a.p === 'string' && !/^data:/.test(a.p)) { a.p = PIXEL; a.u = ''; a.e = 1; } });
    if (c.fonts && Array.isArray(c.fonts.list)) c.fonts.list.forEach(function (f) { if (f) { delete f.fPath; f.origin = 0; } });
    return c;
  }

  function setIcon(playing) {
    $('icoPause').toggleAttribute('hidden', !playing); $('icoPlay').toggleAttribute('hidden', playing);
    playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  function play(j) {
    if (anim) { try { anim.destroy(); } catch (e) {} anim = null; }
    host.textContent = '';
    canvas.style.setProperty('--ar', j.w + ' / ' + j.h);
    drop.hidden = true; $('sample').hidden = true; player.hidden = false;
    try {
      anim = lottie.loadAnimation({ container: host, renderer: 'svg', loop: $('loop').checked, autoplay: true, animationData: safeCopy(j), rendererSettings: { preserveAspectRatio: 'xMidYMid meet' } });
    } catch (e) { say('This Lottie couldn’t be played. It may use features this player doesn’t support.'); return; }
    anim.setSpeed(speed);
    var total = Math.max(1, Math.round(anim.totalFrames));
    scrub.max = String(total - 1); scrub.value = '0';
    fr.textContent = '0 / ' + total;
    anim.addEventListener('enterFrame', function () {
      var f = Math.min(total - 1, Math.floor(anim.currentFrame));
      scrub.value = String(f); fr.textContent = f + ' / ' + total;
    });
    anim.addEventListener('complete', function () { setIcon(false); });
    anim.addEventListener('data_failed', function () { say('This Lottie couldn’t be played.'); });
    setIcon(true);
    $('dlPng').disabled = false;
    $('dlJson').hidden = !fromDotLottie;
  }

  playBtn.addEventListener('click', function () {
    if (!anim) return;
    if (anim.isPaused) {
      if (!anim.loop && anim.currentFrame >= anim.totalFrames - 1) anim.goToAndStop(0, true);
      anim.play(); setIcon(true);
    } else { anim.pause(); setIcon(false); }
  });
  scrub.addEventListener('input', function () {
    if (!anim) return;
    var f = +scrub.value; anim.goToAndStop(f, true); setIcon(false);
    fr.textContent = f + ' / ' + Math.round(anim.totalFrames);
  });
  $('loop').addEventListener('change', function () { if (anim) { if (anim.setLoop) anim.setLoop(this.checked); else anim.loop = this.checked; } });
  segs('speed', function (v) { speed = +v || 1; if (anim) anim.setSpeed(speed); });
  segs('bg', function (v) {
    canvas.className = 'canvas' + (v === 'custom' ? '' : ' bg-' + v);
    canvas.style.background = v === 'custom' ? $('bgColor').value : '';
  });
  $('bgColor').addEventListener('input', function () {
    canvas.className = 'canvas'; canvas.style.background = this.value;
    $('bg').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-v') === 'custom'); });
  });

  /* ---------- downloads ---------- */
  function save(blob, name) {
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  $('dlPng').addEventListener('click', function () {
    var svg = host.querySelector('svg'); if (!svg || !data) return;
    var w = data.w, h = data.h, k = Math.min(1, 4096 / Math.max(w, h));
    var clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', w); clone.setAttribute('height', h);
    clone.removeAttribute('style');
    var src = new XMLSerializer().serializeToString(clone);
    var url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }));
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { if (b) save(b, baseName + '-frame-' + scrub.value + '.png'); else say('Couldn’t make the PNG.'); }, 'image/png');
    };
    img.onerror = function () { URL.revokeObjectURL(url); say('Couldn’t make the PNG from this frame.'); };
    img.src = url;
  });
  $('dlJson').addEventListener('click', function () { if (jsonText) save(new Blob([jsonText], { type: 'application/json' }), baseName + '.json'); });

  /* ---------- input ---------- */
  file.addEventListener('change', function () { readFile(file.files[0]); file.value = ''; });
  ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function () { drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); readFile(e.dataTransfer && e.dataTransfer.files[0]); });
  $('swap').addEventListener('click', function () { file.click(); });
  $('sample').addEventListener('click', function () {
    say('Loading the sample…');
    fetch('js/lottie-sample.json').then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then(function (b) { open(b, 'sample.json', b.byteLength); }, function () { say('Couldn’t load the sample.'); });
  });
})();
