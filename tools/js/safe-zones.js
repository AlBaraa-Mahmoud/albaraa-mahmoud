/* Ad safe zone checker for albaraa-mahmoud.com/tools/safe-zones. Runs in the visitor's browser; no file is uploaded. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  /* Margins in pixels on the full-size canvas. They follow each platform's published ad templates and lean to the safe side. */
  var P = {
    tiktok: { name: 'TikTok', short: 'TikTok', w: 1080, h: 1920, ratio: '9:16', m: [240, 120, 660, 120], col: { x: 900, y: 840, w: 180 },
      note: 'TikTok In-Feed ad template. A long caption or an anchor link can cover more of the bottom.' },
    reels: { name: 'Instagram & Facebook Reels', short: 'Reels', w: 1080, h: 1920, ratio: '9:16', m: [269, 65, 672, 65],
      note: "Meta's guidance for Reels: keep the top 14%, the bottom 35% and 6% on each side clear." },
    stories: { name: 'Instagram & Facebook Stories', short: 'Stories', w: 1080, h: 1920, ratio: '9:16', m: [269, 65, 269, 65],
      note: "Meta's guidance for Stories: keep the top and bottom 14% clear, plus 6% on each side." },
    shorts: { name: 'YouTube Shorts', short: 'Shorts', w: 1080, h: 1920, ratio: '9:16', m: [288, 48, 672, 192],
      note: 'A conservative Shorts ad template. The right side holds the like, comment and share buttons.' },
    feed: { name: 'Facebook & Instagram Feed', short: 'Feed 4:5', w: 1080, h: 1350, ratio: '4:5', m: [0, 0, 0, 0], feed: true,
      note: 'No buttons cover a feed post, but the profile grid shows a 3:4 crop, and some placements show 1:1.' }
  };
  var ORDER = ['tiktok', 'reels', 'stories', 'shorts', 'feed'];
  var cur = 'tiktok', all = false, media = null; // media: {url, kind, w, h, name}

  /* ---------- SVG overlay ---------- */
  function svgFor(id, o) {
    var p = P[id], W = p.w, H = p.h, m = p.m, s = [];
    var top = m[0], right = m[1], bottom = m[2], left = m[3];
    s.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" preserveAspectRatio="none" font-family="Helvetica, Arial, sans-serif">');
    var red = o.guide ? 'rgba(255,64,64,.28)' : 'rgba(255,64,64,.42)';
    if (o.shade && !p.feed) {
      s.push('<g fill="' + red + '">');
      s.push(rect(0, 0, W, top), rect(0, H - bottom, W, bottom), rect(0, top, left, H - top - bottom), rect(W - right, top, right, H - top - bottom));
      if (p.col) s.push(rect(p.col.x, p.col.y, W - right - p.col.x, H - bottom - p.col.y));
      s.push('</g>');
    }
    if (o.ui && !p.feed) s.push(ui(id));
    if (o.safe) {
      var g = '#3ccf8e', dash = ' stroke-dasharray="22 14"';
      if (p.feed) {
        s.push('<rect x="4" y="4" width="' + (W - 8) + '" height="' + (H - 8) + '" fill="none" stroke="' + g + '" stroke-width="6"' + dash + '/>');
        var cw = Math.round(H * 0.75), cx = Math.round((W - cw) / 2); // 3:4 grid crop
        s.push('<rect x="' + cx + '" y="2" width="' + cw + '" height="' + (H - 4) + '" fill="none" stroke="#ffd166" stroke-width="5" stroke-dasharray="12 12"/>');
        var sq = W, sy = Math.round((H - sq) / 2);
        s.push('<rect x="3" y="' + sy + '" width="' + (W - 6) + '" height="' + sq + '" fill="none" stroke="#7ab8ff" stroke-width="5" stroke-dasharray="12 12"/>');
        s.push(label(40, sy + 60, '1:1 crop', '#7ab8ff'), label(cx + 30, H - 40, '3:4 profile grid', '#ffd166'));
      } else {
        var pts = [[left, top], [W - right, top]];
        if (p.col) pts.push([W - right, p.col.y], [p.col.x, p.col.y], [p.col.x, H - bottom]); else pts.push([W - right, H - bottom]);
        pts.push([left, H - bottom]);
        s.push('<polygon points="' + pts.map(function (q) { return q.join(','); }).join(' ') + '" fill="none" stroke="' + g + '" stroke-width="6"' + dash + '/>');
        if (o.guide) {
          s.push(label(left + 24, top + 60, 'SAFE AREA', g));
          s.push(label(24, Math.max(50, top / 2 + 14), 'top ' + top + ' px', '#ff8a8a'));
          s.push(label(24, H - bottom / 2 + 14, 'bottom ' + bottom + ' px', '#ff8a8a'));
          s.push(label(left + 24, top + 120, 'left ' + left + ' px · right ' + right + ' px', '#ff8a8a'));
          s.push(label(left + 24, H - bottom - 40, p.short + ' · ' + W + '×' + H, '#ffffff'));
        }
      }
    }
    s.push('</svg>');
    return s.join('');
  }
  function rect(x, y, w, h, extra) { return w > 0 && h > 0 ? '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (extra || '') + '/>' : ''; }
  function label(x, y, t, c) { return '<text x="' + x + '" y="' + y + '" font-size="34" font-weight="700" fill="' + c + '" stroke="rgba(0,0,0,.55)" stroke-width="6" paint-order="stroke">' + t + '</text>'; }
  function txt(x, y, t, size, w, anchor) { return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" font-weight="' + (w || 600) + '" fill="#fff"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + ' stroke="rgba(0,0,0,.35)" stroke-width="3" paint-order="stroke">' + t + '</text>'; }
  function bar(x, y, w, h) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + h / 2 + '" fill="rgba(255,255,255,.82)"/>'; }
  function icon(cx, cy, r, n) {
    var s = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="rgba(255,255,255,.9)"/>';
    if (n != null) s += txt(cx, cy + r + 40, n, 30, 700, 'middle');
    return s;
  }
  function cta(x, y, w, h, t, color) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="14" fill="' + (color || 'rgba(255,255,255,.9)') + '"/>' +
      '<text x="' + (x + 36) + '" y="' + (y + h / 2 + 12) + '" font-size="34" font-weight="700" fill="#111">' + t + '</text>' +
      '<text x="' + (x + w - 40) + '" y="' + (y + h / 2 + 12) + '" font-size="38" font-weight="700" fill="#111" text-anchor="end">›</text>';
  }
  function nav(y, H) {
    var s = '<rect x="0" y="' + y + '" width="1080" height="' + (H - y) + '" fill="rgba(0,0,0,.55)"/>';
    for (var i = 0; i < 5; i++) s += '<rect x="' + (88 + i * 216 - 26) + '" y="' + (y + (H - y) / 2 - 26) + '" width="52" height="52" rx="12" fill="rgba(255,255,255,' + (i === 0 ? '.95' : '.6') + ')"/>';
    return s;
  }
  function ui(id) {
    var s = '<g>';
    if (id === 'tiktok') {
      s += txt(420, 120, 'Following', 40, 600, 'middle') + txt(650, 120, 'For You', 42, 800, 'middle') + bar(612, 140, 76, 6);
      s += '<circle cx="990" cy="900" r="54" fill="rgba(255,255,255,.9)"/>';
      s += icon(990, 1070, 40, '82K') + icon(990, 1240, 40, '1,204') + icon(990, 1410, 40, '3,918') + icon(990, 1580, 40, 'Share');
      s += '<circle cx="990" cy="1730" r="44" fill="rgba(40,40,40,.9)" stroke="rgba(255,255,255,.8)" stroke-width="10"/>';
      s += txt(48, 1340, '@yourbrand', 40, 800) + txt(48, 1400, 'Sponsored', 30, 600);
      s += bar(48, 1440, 760, 22) + bar(48, 1482, 560, 22);
      s += cta(48, 1540, 800, 96, 'Learn more', 'rgba(254,44,85,.95)').replace(/fill="#111"/g, 'fill="#fff"');
      s += txt(48, 1710, '♪ Promoted music', 32, 600);
      s += nav(1790, 1920);
    } else if (id === 'reels') {
      s += txt(48, 130, 'Reels', 52, 800) + '<rect x="980" y="88" width="56" height="50" rx="12" fill="rgba(255,255,255,.85)"/>';
      s += icon(1000, 1290, 38, '12.4K') + icon(1000, 1440, 38, '318') + icon(1000, 1590, 38, null) + '<rect x="976" y="1700" width="48" height="48" rx="10" fill="rgba(255,255,255,.85)"/>';
      s += '<circle cx="90" cy="1400" r="42" fill="rgba(255,255,255,.9)"/>' + txt(152, 1395, 'yourbrand', 38, 800) + txt(152, 1440, 'Sponsored', 30, 600);
      s += bar(48, 1480, 780, 22) + bar(48, 1520, 520, 22);
      s += cta(48, 1570, 840, 92, 'Learn more', 'rgba(0,149,246,.95)').replace(/fill="#111"/g, 'fill="#fff"');
      s += txt(48, 1730, '♫ yourbrand · Original audio', 30, 600);
      s += nav(1800, 1920);
    } else if (id === 'stories') {
      for (var i = 0; i < 3; i++) s += '<rect x="' + (24 + i * 348) + '" y="36" width="336" height="8" rx="4" fill="rgba(255,255,255,' + (i === 0 ? '.95' : '.45') + ')"/>';
      s += '<circle cx="80" cy="130" r="40" fill="rgba(255,255,255,.9)"/>' + txt(140, 124, 'yourbrand', 36, 800) + txt(140, 166, 'Sponsored', 28, 600);
      s += txt(1000, 145, '✕', 52, 400, 'middle');
      s += txt(540, 1712, '⌃', 54, 700, 'middle');
      s += '<rect x="330" y="1740" width="420" height="92" rx="46" fill="rgba(255,255,255,.95)"/><text x="540" y="1798" font-size="36" font-weight="700" fill="#111" text-anchor="middle">Learn more</text>';
    } else if (id === 'shorts') {
      s += '<rect x="860" y="86" width="56" height="56" rx="28" fill="rgba(255,255,255,.85)"/><rect x="960" y="86" width="56" height="56" rx="12" fill="rgba(255,255,255,.85)"/>';
      s += icon(1000, 1000, 40, '9.1K') + icon(1000, 1160, 40, 'Dislike') + icon(1000, 1320, 40, '402') + icon(1000, 1480, 40, 'Share') + icon(1000, 1640, 40, 'Remix');
      s += '<rect x="964" y="1760" width="72" height="72" rx="14" fill="rgba(255,255,255,.85)"/>';
      s += '<circle cx="84" cy="1400" r="38" fill="rgba(255,255,255,.9)"/>' + txt(140, 1414, '@yourbrand', 36, 800);
      s += '<rect x="400" y="1372" width="190" height="62" rx="31" fill="rgba(255,255,255,.95)"/><text x="495" y="1414" font-size="30" font-weight="700" fill="#111" text-anchor="middle">Subscribe</text>';
      s += bar(48, 1470, 740, 22) + bar(48, 1510, 480, 22) + txt(48, 1580, 'Sponsored', 30, 600);
      s += cta(48, 1620, 800, 92, 'Learn more', 'rgba(62,166,255,.95)').replace(/fill="#111"/g, 'fill="#fff"');
      s += nav(1800, 1920);
    }
    return s + '</g>';
  }

  /* ---------- render ---------- */
  function opts() { return { shade: $('tShade').checked, ui: $('tUi').checked, safe: $('tSafe').checked }; }
  function phoneHtml(id) {
    var p = P[id], wrap = document.createElement('div');
    wrap.className = 'phone';
    var sc = document.createElement('div');
    sc.className = 'screen' + ($('tFit').checked ? ' contain' : '');
    sc.style.aspectRatio = p.w + ' / ' + p.h;
    if (media) {
      var el = document.createElement(media.kind === 'video' ? 'video' : 'img');
      el.className = 'media'; el.src = media.url;
      if (media.kind === 'video') { el.muted = true; el.loop = true; el.autoplay = true; el.playsInline = true; el.setAttribute('playsinline', ''); }
      else el.alt = '';
      sc.appendChild(el);
    } else { var d = document.createElement('div'); d.className = 'demo'; sc.appendChild(d); }
    var ov = document.createElement('div'); ov.innerHTML = svgFor(id, opts()); // markup built above from fixed values only
    sc.appendChild(ov.firstChild);
    var nm = document.createElement('div'); nm.className = 'pname'; nm.textContent = p.name + ' · ' + p.ratio;
    wrap.appendChild(sc); wrap.appendChild(nm);
    return wrap;
  }
  function render() {
    var box = $('phones'); box.textContent = ''; box.classList.toggle('all', all);
    (all ? ['tiktok', 'reels', 'stories', 'shorts'] : [cur]).forEach(function (id) { box.appendChild(phoneHtml(id)); });
    box.querySelectorAll('video').forEach(function (v) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); });
    var p = P[cur], m = p.m;
    $('pTitle').textContent = p.name;
    var rows = [['Export size', p.w + '×' + p.h + ' (' + p.ratio + ')']];
    if (p.feed) rows.push(['Covered by the app', 'Nothing'], ['Profile grid crop', '3:4, about ' + Math.round((p.w - p.h * 0.75) / 2) + ' px off each side'], ['1:1 crop', Math.round((p.h - p.w) / 2) + ' px off top and bottom']);
    else {
      rows.push(['Keep clear at the top', m[0] + ' px'], ['Keep clear at the bottom', m[2] + ' px'], ['Left / right', m[3] + ' px / ' + m[1] + ' px']);
      if (p.col) rows.push(['Button column', p.col.w + ' px wide, lower right']);
      var sw = p.w - m[1] - m[3], sh = p.h - m[0] - m[2];
      rows.push(['Safe area', sw + '×' + sh + ' px']);
    }
    var ul = $('spec'); ul.textContent = '';
    rows.forEach(function (r) { var li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = r[0]; b.textContent = r[1]; li.appendChild(a); li.appendChild(b); ul.appendChild(li); });
    $('srcNote').textContent = p.note;
    $('dlOverlay').textContent = 'Download overlay PNG (' + p.w + '×' + p.h + ')';
    document.querySelectorAll('#places button').forEach(function (b) { var on = b.dataset.id === cur; b.classList.toggle('on', on && !all); b.setAttribute('aria-selected', on); });
    $('compare').classList.toggle('btn-primary', all); $('compare').classList.toggle('btn-ghost', !all); $('compare').setAttribute('aria-pressed', all);
    fitNote();
  }
  function fitNote() {
    var n = $('fitNote');
    if (!media) { n.className = 'note'; return; }
    var p = P[all ? 'tiktok' : cur], fr = media.w / media.h, pr = p.w / p.h, msg, cls;
    var g = gcdRatio(media.w, media.h);
    if (Math.abs(fr - pr) / pr < 0.02) {
      cls = 'good'; msg = 'Your file is ' + media.w + '×' + media.h + ' (' + g + '), the right shape for ' + p.short + '.';
      if (media.w < p.w * 0.9) msg += ' It\'s smaller than ' + p.w + '×' + p.h + ', so it may look soft.';
    } else {
      cls = 'bad';
      var lost = fr > pr ? 1 - pr / fr : 1 - fr / pr;
      msg = 'Your file is ' + media.w + '×' + media.h + ' (' + g + '). In ' + p.short + ' (' + p.ratio + ') about ' + Math.round(lost * 100) + '% of the ' + (fr > pr ? 'width' : 'height') + ' gets cropped, or shows as bars if the app fits it. Export a ' + p.w + '×' + p.h + ' version.';
    }
    n.className = 'note on ' + cls; n.textContent = msg;
  }
  function gcdRatio(w, h) {
    var known = [[9, 16], [4, 5], [1, 1], [16, 9], [3, 4], [4, 3], [2, 3], [21, 9]];
    for (var i = 0; i < known.length; i++) if (Math.abs(w / h - known[i][0] / known[i][1]) < 0.012) return known[i][0] + ':' + known[i][1];
    return (w / h).toFixed(2) + ':1';
  }

  /* ---------- controls ---------- */
  var tabs = $('places');
  ORDER.forEach(function (id) {
    var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.id = id; b.textContent = P[id].short;
    b.addEventListener('click', function () { cur = id; all = false; render(); });
    tabs.appendChild(b);
  });
  $('compare').addEventListener('click', function () { all = !all; if (all && P[cur].feed) cur = 'tiktok'; render(); });
  ['tShade', 'tUi', 'tSafe', 'tFit'].forEach(function (id) { $(id).addEventListener('change', render); });

  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) load(f); });
  $('file').addEventListener('change', function () { if (this.files[0]) load(this.files[0]); this.value = ''; });

  function load(f) {
    var kind = /^video\//.test(f.type) ? 'video' : /^image\//.test(f.type) ? 'image' : null;
    var n = $('fitNote');
    if (!kind) { n.className = 'note on bad'; n.textContent = 'That file isn\'t a video or an image.'; return; }
    var url = URL.createObjectURL(f);
    var probe = document.createElement(kind === 'video' ? 'video' : 'img');
    var done = function (w, h) {
      if (media) URL.revokeObjectURL(media.url);
      media = { url: url, kind: kind, w: w, h: h, name: f.name };
      $('dropTitle').textContent = f.name; $('dropSub').textContent = w + '×' + h + ' · click or drop to change';
      render();
    };
    if (kind === 'video') { probe.muted = true; probe.preload = 'metadata'; probe.onloadedmetadata = function () { done(probe.videoWidth, probe.videoHeight); }; }
    else probe.onload = function () { done(probe.naturalWidth, probe.naturalHeight); };
    probe.onerror = function () { URL.revokeObjectURL(url); n.className = 'note on bad'; n.textContent = 'This browser can\'t open that file. Try an MP4, PNG or JPG.'; };
    probe.src = url;
  }

  /* ---------- downloads ---------- */
  function downloadSvg(svg, name, w, h) {
    var img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = function () {
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
      c.toBlob(function (b) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      }, 'image/png');
    };
    img.src = url;
  }
  $('dlOverlay').addEventListener('click', function () {
    var p = P[cur]; downloadSvg(svgFor(cur, { shade: true, ui: true, safe: true }), 'safe-zone-' + cur + '-' + p.w + 'x' + p.h + '.png', p.w, p.h);
  });
  $('dlGuide').addEventListener('click', function () {
    var p = P[cur]; downloadSvg(svgFor(cur, { shade: true, ui: false, safe: true, guide: true }), 'safe-area-guide-' + cur + '-' + p.w + 'x' + p.h + '.png', p.w, p.h);
  });

  var q = /[?&]p=(\w+)/.exec(location.search); if (q && P[q[1]]) cur = q[1];
  render();
})();
