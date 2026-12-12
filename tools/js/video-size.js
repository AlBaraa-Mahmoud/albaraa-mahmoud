/* Video size and bitrate calculator for albaraa-mahmoud.com/tools/video-size. Runs in the visitor's browser; no file is uploaded. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MB = 1e6;          // bytes in a megabyte, as most upload pages count it
  var MARGIN = 0.97;     // room left for the container
  /* YouTube's recommended SDR upload bitrates in kbps (lower end where a range is given) */
  var REC = { 360: [1000, 1500], 480: [2500, 4000], 720: [5000, 7500], 1080: [8000, 12000], 1440: [16000, 24000], 2160: [35000, 53000] };
  var mode = 'fit', fileName = 'input.mp4';

  function segVal(id) { var b = $(id).querySelector('button.on'); return b ? +b.dataset.v : 0; }
  function num(id) { var v = parseFloat($(id).value); return isFinite(v) && v > 0 ? v : 0; }
  function seconds() { return (parseFloat($('mins').value) || 0) * 60 + (parseFloat($('secs').value) || 0); }
  function fmtRate(k) { return k >= 1000 ? (k / 1000).toFixed(k >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + ' Mbps' : Math.round(k) + ' kbps'; }
  function fmtMB(b) { var m = b / MB; return m >= 100 ? Math.round(m) + ' MB' : m >= 10 ? m.toFixed(1) + ' MB' : m.toFixed(2) + ' MB'; }
  function fmtLen(s) { var m = Math.floor(s / 60), r = +(s - m * 60).toFixed(1); return m ? m + ' min' + (r ? ' ' + r + ' s' : '') : r + ' s'; }

  document.querySelectorAll('.seg').forEach(function (seg) {
    seg.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      calc();
    });
  });
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
      mode = b.dataset.mode;
      $('fTarget').hidden = mode !== 'fit'; $('fVbr').hidden = mode !== 'size';
      calc();
    });
  });
  ['mins', 'secs', 'target', 'vbr', 'res', 'fps'].forEach(function (id) { $(id).addEventListener('input', calc); });
  $('lenChips').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var s = +b.dataset.s; $('mins').value = Math.floor(s / 60); $('secs').value = s % 60; calc();
  });
  $('sizeChips').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; $('target').value = b.dataset.mb; calc();
  });

  /* optional: read a video's length and size on the device */
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) read(f); });
  $('file').addEventListener('change', function () { if (this.files[0]) read(this.files[0]); this.value = ''; });
  function read(f) {
    var url = URL.createObjectURL(f), v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true;
    $('dropTitle').textContent = f.name; $('dropSub').textContent = 'Reading…';
    v.onloadedmetadata = function () {
      var d = v.duration;
      if (!isFinite(d) || d <= 0) { $('dropSub').textContent = 'This browser can\'t read that video\'s length. Type it in instead.'; URL.revokeObjectURL(url); return; }
      fileName = /^[\w.\- ]{1,80}$/.test(f.name) ? f.name : 'input.mp4';
      $('mins').value = Math.floor(d / 60); $('secs').value = +(d % 60).toFixed(2);
      var short = Math.min(v.videoWidth, v.videoHeight), best = 1080;
      [360, 480, 720, 1080, 1440, 2160].forEach(function (r) { if (Math.abs(r - short) < Math.abs(best - short)) best = r; });
      if (short) $('res').value = String(best);
      var kbps = f.size * 8 / d / 1000;
      $('dropSub').textContent = (v.videoWidth ? v.videoWidth + '×' + v.videoHeight + ' · ' : '') + fmtLen(d) + ' · ' + fmtMB(f.size) + ' · about ' + fmtRate(kbps) + ' in total';
      if (mode === 'size') $('vbr').value = +Math.max(0.1, (kbps - segVal('abr')) / 1000).toFixed(2);
      URL.revokeObjectURL(url); calc();
    };
    v.onerror = function () { $('dropSub').textContent = 'This browser can\'t read that video. Type the length in instead.'; URL.revokeObjectURL(url); };
    v.src = url;
  }

  function verdict(vk) {
    var rec = REC[$('res').value][$('fps').value === 'high' ? 1 : 0], r = vk / rec, out;
    if (vk <= 0) out = { w: 0, c: 'var(--border)', t: '', s: '' };
    else if (r >= 1) out = { w: 100, c: 'var(--ok)', t: 'Full upload quality', s: 'At or above YouTube\'s recommended ' + fmtRate(rec) + ' for this size and frame rate.' };
    else if (r >= 0.5) out = { w: 40 + r * 60, c: '#9fd96b', t: 'Good for social', s: 'Below the ' + fmtRate(rec) + ' upload bitrate, but fine for most ads and posts. Fast motion may soften a little.' };
    else if (r >= 0.25) out = { w: 20 + r * 80, c: '#ffb020', t: 'Noticeably softer', s: 'Under half of ' + fmtRate(rec) + '. Try ' + lower() + ', or a lower frame rate.' };
    else out = { w: Math.max(6, r * 160), c: 'var(--accent)', t: 'Too low for this size', s: 'Expect blocky video. Use ' + lower() + ', shorten the clip or raise the limit.' };
    $('meter').style.width = out.w + '%'; $('meter').style.background = out.c;
    $('verdict').textContent = out.t; $('verdict').style.color = out.c; $('verdictSub').textContent = out.s;
  }
  function lower() {
    var order = ['360', '480', '720', '1080', '1440', '2160'], i = order.indexOf($('res').value);
    return i > 0 ? order[i - 1] + 'p' : 'a shorter clip';
  }

  function command(vk, ak) {
    var win = segVal('os') === 2, nul = win ? 'NUL' : '/dev/null', join = win ? ' ^\n  && ' : ' && \\\n';
    var h = $('res').value, inName = '"' + fileName + '"', out = '"' + fileName.replace(/\.[^.]+$/, '') + '-' + h + 'p.mp4"';
    var v = '-c:v libx264 -preset slow -b:v ' + Math.round(vk) + 'k -maxrate ' + Math.round(vk * 1.5) + 'k -bufsize ' + Math.round(vk * 2) + 'k -vf "scale=-2:' + h + ':flags=lanczos" -pix_fmt yuv420p';
    var p1 = 'ffmpeg -y -i ' + inName + ' ' + v + ' -pass 1 -an -f mp4 ' + nul;
    var p2 = 'ffmpeg -i ' + inName + ' ' + v + ' -pass 2 ' + (ak ? '-c:a aac -b:a ' + ak + 'k' : '-an') + ' -movflags +faststart ' + out;
    $('cmd').textContent = p1 + join + p2;
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-ghost btn-sm'; btn.textContent = 'Copy';
    btn.onclick = function () {
      var text = p1 + ' && ' + p2;
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { btn.textContent = 'Copied'; }, function () { btn.textContent = 'Select and copy'; });
      setTimeout(function () { btn.textContent = 'Copy'; }, 1800);
    };
    $('cmd').appendChild(btn);
  }

  function calc() {
    var s = seconds(), ak = segVal('abr');
    if (s <= 0) { $('rBig').textContent = '-'; $('rSub').textContent = 'Add the length to start.'; verdict(0); $('cmd').textContent = ''; return; }
    if (mode === 'fit') {
      var bytes = num('target') * MB * MARGIN, totalK = bytes * 8 / s / 1000, vk = totalK - ak;
      $('rTitle').textContent = 'Export the video at';
      if (vk < 50) {
        $('rBig').innerHTML = 'Too small';
        $('rSub').textContent = num('target') ? 'The audio alone needs about ' + fmtMB(ak * 1000 / 8 * s) + '. Raise the limit, shorten the clip or drop the audio.' : 'Add a size limit.';
        $('v1').textContent = '-'; $('v2').textContent = ak ? ak + ' kbps' : 'None'; $('v3').textContent = '-';
        verdict(0); $('cmd').textContent = ''; return;
      }
      $('rBig').innerHTML = (vk >= 1000 ? (vk / 1000).toFixed(2) + '<small>Mbps</small>' : Math.floor(vk) + '<small>kbps</small>');
      $('rSub').textContent = fmtLen(s) + ' under ' + num('target') + ' MB, with 3% left for the container.';
      $('l1').textContent = 'Video'; $('v1').textContent = fmtRate(vk);
      $('l2').textContent = 'Audio'; $('v2').textContent = ak ? ak + ' kbps' : 'None';
      $('l3').textContent = 'Lands near'; $('v3').textContent = fmtMB((vk + ak) * 1000 / 8 * s);
      verdict(vk); command(vk, ak);
    } else {
      var vk2 = num('vbr') * 1000, size = (vk2 + ak) * 1000 / 8 * s;
      $('rTitle').textContent = 'The file will be about';
      var m = size / MB;
      $('rBig').innerHTML = (m >= 1000 ? (m / 1000).toFixed(2) + '<small>GB</small>' : (m >= 100 ? Math.round(m) : m.toFixed(1)) + '<small>MB</small>');
      $('rSub').textContent = fmtLen(s) + ' at ' + fmtRate(vk2 + ak) + ' in total. The container adds about 1 to 2% on top.';
      $('l1').textContent = 'Video'; $('v1').textContent = fmtMB(vk2 * 1000 / 8 * s);
      $('l2').textContent = 'Audio'; $('v2').textContent = ak ? fmtMB(ak * 1000 / 8 * s) : 'None';
      $('l3').textContent = 'Per minute'; $('v3').textContent = fmtMB((vk2 + ak) * 1000 / 8 * 60);
      verdict(vk2); if (vk2 > 0) command(vk2, ak); else $('cmd').textContent = '';
    }
  }
  calc();
})();
