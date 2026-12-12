/* GIF maker for albaraa-mahmoud.com/tools/gif. Everything runs in the visitor's browser; no file is uploaded. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MAX_PIXELS = 90e6;      // total frame pixels kept in memory
  var MAX_CLIP = 30;          // seconds
  var mode = 'video', file = null, srcUrl = null, outUrl = null, busy = false;
  var gifSrc = null;          // decoded GIF {width,height,frames,delays}
  var worker = null;

  function fmtBytes(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(2) + ' MB'; }
  function segVal(id) { var b = $(id).querySelector('button.on'); return b ? +b.dataset.v : 0; }
  function even(n) { return Math.max(2, Math.round(n / 2) * 2); }
  function setStatus(t) { $('status').textContent = t || ''; }
  function setProg(v) { $('prog').classList.toggle('on', v != null); $('progBar').style.width = ((v || 0) * 100) + '%'; }

  function getWorker() {
    if (!worker) worker = new Worker('js/gif-worker.js');
    return worker;
  }
  function run(msg, transfer, onProgress) {
    return new Promise(function (res, rej) {
      var w = getWorker();
      w.onmessage = function (e) {
        var d = e.data;
        if (d.type === 'progress') onProgress && onProgress(d.value);
        else if (d.type === 'error') rej(new Error(d.message));
        else res(d);
      };
      w.onerror = function (e) { rej(new Error(e.message || 'The GIF engine stopped.')); };
      w.postMessage(msg, transfer || []);
    });
  }

  /* segmented buttons */
  document.querySelectorAll('.seg').forEach(function (seg) {
    seg.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      estimate();
    });
  });
  ['opt', 'loop'].forEach(function (id) { $(id).addEventListener('change', estimate); });

  /* mode tabs */
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (busy || b.dataset.mode === mode) return;
      document.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
      mode = b.dataset.mode; reset();
    });
  });

  function reset() {
    file = null; gifSrc = null;
    if (srcUrl) URL.revokeObjectURL(srcUrl); srcUrl = null;
    $('stage').hidden = true; $('drop').hidden = false; $('result').classList.remove('on');
    $('vid').removeAttribute('src'); $('vid').load(); $('srcImg').removeAttribute('src');
    var v = mode === 'video';
    $('file').accept = v ? 'video/*' : 'image/gif';
    $('dropTitle').textContent = v ? 'Drop a video here' : 'Drop a GIF here';
    $('dropSub').textContent = v ? 'or click to choose. MP4, MOV or WebM.' : 'or click to choose a .gif file.';
    $('videoOpts').hidden = !v; $('gifOpts').hidden = v;
    $('go').textContent = v ? 'Make GIF' : 'Compress GIF';
    $('setTitle').textContent = v ? 'GIF settings' : 'Compression settings';
    if (!v) { setSeg('colors', 128); } else { setSeg('colors', 256); }
    $('go').disabled = true; setStatus(''); setProg(null); estimate();
  }
  function setSeg(id, v) { $(id).querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', +x.dataset.v === v); }); }

  /* file input + drag and drop */
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) load(f); });
  $('file').addEventListener('change', function () { if (this.files[0]) load(this.files[0]); this.value = ''; });
  $('swap').addEventListener('click', function () { if (!busy) $('file').click(); });
  $('again').addEventListener('click', function () { $('result').classList.remove('on'); $('stage').scrollIntoView({ behavior: 'smooth', block: 'center' }); });

  function load(f) {
    if (busy) return;
    var isGif = f.type === 'image/gif' || /\.gif$/i.test(f.name);
    if (mode === 'video' && isGif) { document.querySelector('[data-mode=gif]').click(); }
    if (mode === 'gif' && !isGif) {
      if (/^video\//.test(f.type)) { document.querySelector('[data-mode=video]').click(); }
      else { setStatus('That file isn\'t a GIF. Pick a .gif file.'); return; }
    }
    file = f; $('result').classList.remove('on');
    if (srcUrl) URL.revokeObjectURL(srcUrl);
    srcUrl = URL.createObjectURL(f);
    $('fname').textContent = f.name; $('fmeta').textContent = fmtBytes(f.size);
    $('drop').hidden = true; $('stage').hidden = false;
    if (mode === 'video') loadVideo(); else loadGif();
  }

  function loadVideo() {
    var v = $('vid'); $('srcImg').hidden = true; v.hidden = false;
    v.src = srcUrl; setStatus('Opening the video…');
    v.onloadedmetadata = function () {
      var d = v.duration;
      if (!isFinite(d) || !v.videoWidth) { setStatus('This browser can\'t read that video. Try an MP4 (H.264) file.'); return; }
      $('tStart').value = 0; $('tEnd').value = Math.min(d, 6).toFixed(1);
      $('tStart').max = $('tEnd').max = d.toFixed(1);
      $('fmeta').textContent = fmtBytes(file.size) + ' · ' + v.videoWidth + '×' + v.videoHeight + ' · ' + d.toFixed(1) + 's';
      setStatus(d > 6 ? 'I set the clip to the first 6 seconds. Change the start and end to pick another part.' : '');
      $('go').disabled = false; estimate();
    };
    v.onerror = function () { setStatus('This browser can\'t play that video. Try an MP4 (H.264) file.'); };
  }

  function loadGif() {
    var img = $('srcImg'); $('vid').hidden = true; img.hidden = false; img.src = srcUrl;
    gifSrc = null; $('go').disabled = true; setStatus('Reading the GIF…'); setProg(0); busy = true;
    file.arrayBuffer().then(function (buf) {
      return run({ type: 'decode', buffer: buf }, [buf], setProg);
    }).then(function (d) {
      gifSrc = d; busy = false; setProg(null);
      var total = d.delays.reduce(function (a, b) { return a + b; }, 0);
      $('fmeta').textContent = fmtBytes(file.size) + ' · ' + d.width + '×' + d.height + ' · ' + d.frames.length + ' frames · ' + (total / 1000).toFixed(1) + 's';
      setStatus(''); $('go').disabled = false; estimate();
    }).catch(function (err) { busy = false; setProg(null); setStatus('I couldn\'t read that GIF (' + err.message + ').'); });
  }

  /* plan: what the output will be */
  function plan() {
    if (mode === 'video') {
      var v = $('vid'); if (!v.videoWidth) return null;
      var s = Math.max(0, +$('tStart').value || 0), e = Math.min(v.duration, +$('tEnd').value || 0);
      var fps = segVal('fps'), w = Math.min(segVal('vwidth'), even(v.videoWidth)), h = even(w * v.videoHeight / v.videoWidth);
      var len = Math.max(0, e - s), n = Math.max(1, Math.round(len * fps));
      return { s: s, e: e, len: len, fps: fps, w: w, h: h, n: n };
    }
    if (!gifSrc) return null;
    var sc = segVal('gscale'), k = segVal('gskip');
    return { w: even(gifSrc.width * sc), h: even(gifSrc.height * sc), n: Math.ceil(gifSrc.frames.length / k), k: k, sc: sc };
  }
  function estimate() {
    var p = plan(), warn = '';
    if (mode === 'gif') $('scaleOut').textContent = Math.round(segVal('gscale') * 100) + '%';
    if (!p) { $('est').textContent = 'Add a file to start'; $('warn').classList.remove('on'); return; }
    if (mode === 'video') {
      $('clipOut').textContent = p.s.toFixed(1) + 's to ' + p.e.toFixed(1) + 's';
      if (p.len <= 0) warn = 'Set the end after the start.';
      else if (p.len > MAX_CLIP) warn = 'Keep the clip under ' + MAX_CLIP + ' seconds.';
    }
    if (!warn && p.w * p.h * p.n > MAX_PIXELS) warn = 'That\'s a lot of frames at this size. Lower the width or frame rate, or shorten the clip.';
    $('est').innerHTML = '<b>' + p.w + '×' + p.h + '</b> · ' + p.n + ' frames';
    $('warn').textContent = warn; $('warn').classList.toggle('on', !!warn);
    $('go').disabled = busy || !!warn || !file || (mode === 'gif' && !gifSrc);
  }
  ['tStart', 'tEnd'].forEach(function (id) { $(id).addEventListener('input', estimate); });
  $('setStart').addEventListener('click', function () { $('tStart').value = $('vid').currentTime.toFixed(1); estimate(); });
  $('setEnd').addEventListener('click', function () { $('tEnd').value = $('vid').currentTime.toFixed(1); estimate(); });

  /* frames from the video, by seeking a hidden copy */
  function grabFrames(p) {
    return new Promise(function (res, rej) {
      var v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = srcUrl;
      var c = document.createElement('canvas'); c.width = p.w; c.height = p.h;
      var ctx = c.getContext('2d', { willReadFrequently: true });
      var frames = [], i = 0;
      function next() {
        if (i >= p.n) { v.removeAttribute('src'); v.load(); res(frames); return; }
        var t = Math.min(p.s + i / p.fps, v.duration - 0.001);
        v.currentTime = t;
      }
      v.onseeked = function () {
        ctx.drawImage(v, 0, 0, p.w, p.h);
        frames.push(ctx.getImageData(0, 0, p.w, p.h).data.buffer);
        i++; setProg(i / p.n * 0.5); setStatus('Reading frame ' + i + ' of ' + p.n + '…');
        next();
      };
      v.onerror = function () { rej(new Error('the video stopped loading')); };
      v.onloadeddata = next;
    });
  }

  function gifFrames(p) {
    var c = document.createElement('canvas'), src = document.createElement('canvas');
    c.width = p.w; c.height = p.h; src.width = gifSrc.width; src.height = gifSrc.height;
    var ctx = c.getContext('2d', { willReadFrequently: true }), sctx = src.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    var frames = [], delays = [];
    for (var i = 0; i < gifSrc.frames.length; i += p.k) {
      var d = 0; for (var j = i; j < i + p.k && j < gifSrc.frames.length; j++) d += gifSrc.delays[j];
      var data = new ImageData(new Uint8ClampedArray(gifSrc.frames[i].slice(0)), gifSrc.width, gifSrc.height);
      sctx.putImageData(data, 0, 0);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, p.w, p.h);
      ctx.drawImage(src, 0, 0, p.w, p.h);
      frames.push(ctx.getImageData(0, 0, p.w, p.h).data.buffer); delays.push(d);
    }
    return { frames: frames, delays: delays };
  }

  $('go').addEventListener('click', function () {
    var p = plan(); if (!p || busy) return;
    busy = true; $('go').disabled = true; $('result').classList.remove('on'); setProg(0);
    var started = performance.now();
    var get = mode === 'video'
      ? grabFrames(p).then(function (f) { return { frames: f, delays: f.map(function () { return Math.round(1000 / p.fps); }) }; })
      : Promise.resolve().then(function () { setStatus('Preparing frames…'); return gifFrames(p); });
    get.then(function (fd) {
      setStatus('Building the GIF…');
      var base = mode === 'video' ? 0.5 : 0;
      return run({ type: 'encode', frames: fd.frames, delays: fd.delays, width: p.w, height: p.h, colors: segVal('colors'), loop: $('loop').checked, tolerance: $('opt').checked ? 6 : -1 },
        fd.frames, function (v) { setProg(base + v * (1 - base)); });
    }).then(function (d) {
      var blob = new Blob([d.buffer], { type: 'image/gif' });
      if (outUrl) URL.revokeObjectURL(outUrl);
      outUrl = URL.createObjectURL(blob);
      $('outImg').src = outUrl; $('dl').href = outUrl;
      $('dl').download = (file.name.replace(/\.[^.]+$/, '') || 'animation') + (mode === 'gif' ? '-small' : '') + '.gif';
      $('rSize').textContent = fmtBytes(blob.size);
      if (mode === 'gif') {
        var saved = 1 - blob.size / file.size;
        $('rL2').textContent = 'Saved'; $('rDim').textContent = saved > 0 ? Math.round(saved * 100) + '%' : 'None';
        $('rDim').classList.toggle('good', saved > 0);
        $('rL3').textContent = 'Was'; $('rFrames').textContent = fmtBytes(file.size);
      } else {
        $('rL2').textContent = 'Dimensions'; $('rDim').textContent = p.w + '×' + p.h; $('rDim').classList.remove('good');
        $('rL3').textContent = 'Frames'; $('rFrames').textContent = p.n;
      }
      $('result').classList.add('on');
      var secs = ((performance.now() - started) / 1000).toFixed(1);
      setStatus(mode === 'gif' && blob.size >= file.size ? 'Done in ' + secs + 's. This GIF is already well packed: try a smaller size, fewer colors or every 2nd frame.' : 'Done in ' + secs + 's.');
      $('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }).catch(function (err) {
      setStatus('Something went wrong: ' + err.message + '. Try a smaller width or a shorter clip.');
    }).then(function () { busy = false; setProg(null); estimate(); });
  });

  reset();
})();
