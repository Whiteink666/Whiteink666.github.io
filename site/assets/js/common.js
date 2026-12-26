/* ==========================================================================
   🐾白墨🐾Whiteink🐾丨白墨(Whiteink)工作室
   单页壳 + 双向可逆动画引擎（「从哪里出来就从哪里回去」）
   - 左侧导航栏常驻 + 真实滑动高亮胶囊（.nav-active-pill）
   - 双层交叉过渡舞台（旧层退出 + 新层进入同步运行，无空白闪烁）
   - Tab 垂直 Shared-Axis / 卡片⇄详情 溯源展开与原路收回 / 同级详情水平 Shared-Axis
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'whiteink_theme';
  var DEFAULT_THEME = { h: 206, s: 88, l: 52, mode: 'light', preset: 'solid', dynamicBg: true };
  var BUILTIN_VIEWS = { home: 0, projects: 1, notes: 2, about: 3 };
  var PROJECTS_ORDER = [
    'projects/gt-neo5-rec.html',
    'projects/android-live-window.html'
  ];
  var NOTES_ORDER = [
    'notes/recovery-backup-guide.html',
    'notes/android16-live-window-api.html',
    'notes/fastboot-adb-cheatsheet.html'
  ];
  var DETAIL_PATH_RE = /^(projects|notes)\/[a-z0-9-]+\.html$/;
  var ANIM_CLEANUP_MS = 460;
  var BEZIER_SMOOTHING = 0.6;
  var BEZIER_SELECTOR = [
    '.glass-sidebar', '.sidebar-collapse-btn',
    '.status-dot', '.nav-active-pill', '.nav-item', '.theme-widget',
    '.mode-toggle-btn', '.swatch-btn', '.reset-theme-btn', '.mobile-dock-trigger',
    '.glass-card', '.glass-inset', '.glass-pill', '.glass-chip', '.glass-btn',
    '.stat-tile', '.project-icon-badge',
    '.social-icon', '.social-arrow', '.risk-icon', '.risk-list li',
    '.risk-list code', '.block-text code', '.article-body :not(pre) > code', '.callout-glass',
    '.code-block-wrap', '.copy-code-btn', '.capsule-stage', '.live-capsule-pill',
    '.capsule-dot', '.capsule-expanded-card', '.glass-input-shell', '.pulse-badge',
    '.m3-switch-track'
  ].join(', ');

  var ANIM_CLASSES = [
    'anim-tab-down-enter', 'anim-tab-down-exit',
    'anim-tab-up-enter', 'anim-tab-up-exit',
    'anim-drill-in-enter', 'anim-drill-in-exit',
    'anim-drill-out-enter', 'anim-drill-out-exit',
    'anim-slide-next-enter', 'anim-slide-next-exit',
    'anim-slide-prev-enter', 'anim-slide-prev-exit'
  ];

  var PRESET_NAMES = {
    206: '淡蓝',
    188: '冰川青',
    248: '晴空紫',
    338: '樱花粉',
    156: '薄荷绿',
    28: '琥珀橙'
  };

  var pageCache = new Map();
  var scrollMemory = new Map();
  var navToken = 0;
  var currentRoute = '';
  var detailSourceRoute = '';
  var lastClickOrigin = null; // { route, rect }
  var activeExitLayer = null;
  var cleanupTimer = null;
  var activeAnimEndHandler = null;
  var activeAnimEndTarget = null;
  var themeTransitionTimer = null;
  var bezierCache = new WeakMap();
  var bezierBoxCache = new WeakMap();
  var bezierObserver = null;
  var stageBezierEls = [];
  var stageObserveTimer = null;
  var bezierPulseRaf = null;
  var bezierResizeRaf = null;

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function loadTheme() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return Object.assign({}, DEFAULT_THEME);
      var parsed = JSON.parse(raw);
      return {
        h: typeof parsed.h === 'number' ? parsed.h : DEFAULT_THEME.h,
        s: typeof parsed.s === 'number' ? parsed.s : DEFAULT_THEME.s,
        l: typeof parsed.l === 'number' ? parsed.l : DEFAULT_THEME.l,
        mode: parsed.mode === 'dark' ? 'dark' : 'light',
        preset: parsed.preset === 'google' ? 'google' : 'solid',
        dynamicBg: parsed.dynamicBg !== false
      };
    } catch (e) {
      return Object.assign({}, DEFAULT_THEME);
    }
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
    } catch (e) {}
  }

  function applyTheme(theme) {
    var root = document.documentElement;
    root.style.setProperty('--accent-h', String(theme.h));
    root.style.setProperty('--accent-s', theme.s + '%');
    root.style.setProperty('--accent-l', theme.l + '%');

    if (theme.mode === 'dark') {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }

    if (theme.preset === 'google') {
      root.setAttribute('data-accent-mode', 'google');
    } else {
      root.removeAttribute('data-accent-mode');
    }

    if (theme.dynamicBg === false) {
      root.setAttribute('data-dynamic-bg', 'off');
    } else {
      root.removeAttribute('data-dynamic-bg');
    }

    var slider = document.getElementById('accentHueSlider');
    if (slider) slider.value = String(theme.h);

    var readout = document.getElementById('hueReadout');
    if (readout) {
      if (theme.preset === 'google') {
        readout.textContent = '谷歌彩虹 · 4色';
      } else {
        var label = PRESET_NAMES[theme.h] || '自定义';
        readout.textContent = label + ' · ' + theme.h + '°';
      }
    }

    document.querySelectorAll('.swatch-btn').forEach(function (btn) {
      var isGoogleBtn = btn.getAttribute('data-preset') === 'google';
      var isActive = theme.preset === 'google'
        ? isGoogleBtn
        : (!isGoogleBtn && Number(btn.getAttribute('data-h')) === theme.h);
      btn.classList.toggle('is-active', isActive);
    });

    var bgToggle = document.getElementById('dynamicBgToggle');
    if (bgToggle) {
      var bgOn = theme.dynamicBg !== false;
      bgToggle.classList.toggle('is-on', bgOn);
      bgToggle.setAttribute('aria-checked', bgOn ? 'true' : 'false');
    }

    if (typeof syncWallpaperTheme === 'function') {
      syncWallpaperTheme(theme);
    }
  }

  function triggerThemeTransition() {
    if (prefersReducedMotion()) return;
    var root = document.documentElement;
    if (themeTransitionTimer) clearTimeout(themeTransitionTimer);
    root.classList.add('theme-transitioning');
    themeTransitionTimer = setTimeout(function () {
      root.classList.remove('theme-transitioning');
      themeTransitionTimer = null;
    }, 340);
  }

  function initThemeControls() {
    var current = loadTheme();
    applyTheme(current);

    document.querySelectorAll('.swatch-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        triggerThemeTransition();
        var isGoogle = btn.getAttribute('data-preset') === 'google';
        current.preset = isGoogle ? 'google' : 'solid';
        current.h = Number(btn.getAttribute('data-h'));
        current.s = Number(btn.getAttribute('data-s'));
        current.l = Number(btn.getAttribute('data-l'));
        applyTheme(current);
        saveTheme(current);
        pulseWallpaper('theme');
      });
    });

    var slider = document.getElementById('accentHueSlider');
    if (slider) {
      slider.addEventListener('input', function () {
        current.preset = 'solid';
        current.h = Number(slider.value);
        current.s = 82;
        current.l = 52;
        applyTheme(current);
        saveTheme(current);
      });
    }

    var modeBtn = document.getElementById('themeModeToggle');
    if (modeBtn) {
      modeBtn.addEventListener('click', function () {
        triggerThemeTransition();
        current.mode = current.mode === 'dark' ? 'light' : 'dark';
        applyTheme(current);
        saveTheme(current);
        pulseWallpaper('theme');
      });
    }

    var bgToggle = document.getElementById('dynamicBgToggle');
    if (bgToggle) {
      bgToggle.addEventListener('click', function () {
        current.dynamicBg = current.dynamicBg === false;
        applyTheme(current);
        saveTheme(current);
      });
    }

    var resetBtn = document.getElementById('resetThemeBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        triggerThemeTransition();
        var keepBg = current.dynamicBg !== false;
        current = Object.assign({}, DEFAULT_THEME, { dynamicBg: keepBg });
        applyTheme(current);
        saveTheme(current);
      });
    }
  }

  function setMobileDrawerOpen(open) {
    var toggleBtn = document.getElementById('sidebarToggle');
    var scrim = document.getElementById('sidebarScrim');
    document.body.classList.toggle('mobile-sidebar-open', open);
    if (scrim) scrim.classList.toggle('is-open', open);
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      requestAnimationFrame(function () {
        syncSlidingNavPill(true);
      });
    }
  }

  // ==========================================================================
  // 左侧导航滑动胶囊指示器（纯 CSS width: 100% 跟随侧栏无缝变形，JS 仅驱动 Y 位移）
  // ==========================================================================
  function syncSlidingNavPill(immediate) {
    var nav = document.querySelector('.side-nav');
    var pill = document.getElementById('navActivePill');
    if (!nav || !pill) return;

    var activeItem = nav.querySelector('.nav-item.active');
    if (!activeItem) {
      pill.style.opacity = '0';
      return;
    }

    if (immediate) {
      pill.classList.add('is-instant');
    }

    pill.style.transform = 'translate3d(0, ' + activeItem.offsetTop + 'px, 0)';
    pill.style.opacity = '1';
    nav.classList.add('has-sliding-pill');

    if (immediate) {
      void pill.offsetWidth;
      pill.classList.remove('is-instant');
    }
  }

  // ==========================================================================
  // 三阶贝塞尔曲线平滑 R 角引擎（G2 连续曲率，纯 C 命令，零 A 圆弧）
  // ==========================================================================
  function fmtNum(n) {
    return n.toFixed(2);
  }

  function buildCubicBezierRectPath(w, h, radius, smoothing, inset) {
    var ins = inset || 0;
    var x0 = ins;
    var y0 = ins;
    var W = Math.max(0, w - 2 * ins);
    var H = Math.max(0, h - 2 * ins);
    if (W <= 0.5 || H <= 0.5) {
      return 'M ' + fmtNum(x0) + ' ' + fmtNum(y0) + ' Z';
    }
    var x1 = x0 + W;
    var y1 = y0 + H;
    var r = Math.max(0, Math.min(radius - ins, W / 2, H / 2));
    if (r <= 0.25) {
      return 'M ' + fmtNum(x0) + ' ' + fmtNum(y0) + ' H ' + fmtNum(x1) + ' V ' + fmtNum(y1) + ' H ' + fmtNum(x0) + ' Z';
    }
    var maxP = Math.min(W / 2, H / 2);
    var smooth = typeof smoothing === 'number' ? smoothing : BEZIER_SMOOTHING;
    var p = Math.min(r * (1 + smooth), maxP);
    var s = Math.max(0, (p / r) - 1);

    if (s < 0.02) {
      var k = 0.5522847498 * r;
      return (
        'M ' + fmtNum(x0 + r) + ' ' + fmtNum(y0) + ' ' +
        'L ' + fmtNum(x1 - r) + ' ' + fmtNum(y0) + ' ' +
        'C ' + fmtNum(x1 - r + k) + ' ' + fmtNum(y0) + ' ' + fmtNum(x1) + ' ' + fmtNum(y0 + r - k) + ' ' + fmtNum(x1) + ' ' + fmtNum(y0 + r) + ' ' +
        'L ' + fmtNum(x1) + ' ' + fmtNum(y1 - r) + ' ' +
        'C ' + fmtNum(x1) + ' ' + fmtNum(y1 - r + k) + ' ' + fmtNum(x1 - r + k) + ' ' + fmtNum(y1) + ' ' + fmtNum(x1 - r) + ' ' + fmtNum(y1) + ' ' +
        'L ' + fmtNum(x0 + r) + ' ' + fmtNum(y1) + ' ' +
        'C ' + fmtNum(x0 + r - k) + ' ' + fmtNum(y1) + ' ' + fmtNum(x0) + ' ' + fmtNum(y1 - r + k) + ' ' + fmtNum(x0) + ' ' + fmtNum(y1 - r) + ' ' +
        'L ' + fmtNum(x0) + ' ' + fmtNum(y0 + r) + ' ' +
        'C ' + fmtNum(x0) + ' ' + fmtNum(y0 + r - k) + ' ' + fmtNum(x0 + r - k) + ' ' + fmtNum(y0) + ' ' + fmtNum(x0 + r) + ' ' + fmtNum(y0) + ' Z'
      );
    }

    var angleAlpha = (45 * s) * Math.PI / 180;
    var angleBeta = (90 * (1 - s)) * Math.PI / 180;

    var uA1 = r * (1 - Math.sin(angleAlpha));
    var vA1 = r * (1 - Math.cos(angleAlpha));
    var dTan = r * Math.tan(angleAlpha / 2);
    var uT = uA1 + dTan * Math.cos(angleAlpha);
    var bLen = 1.5 * (dTan * dTan) / (r * Math.sin(angleAlpha));
    var uP1 = Math.min(p, uT + bLen);

    var kArc = (4 / 3) * Math.tan(angleBeta / 4) * r;
    var uM1 = uA1 - kArc * Math.cos(angleAlpha);
    var vM1 = vA1 + kArc * Math.sin(angleAlpha);
    var uM2 = vA1 + kArc * Math.sin(angleAlpha);
    var vM2 = uA1 - kArc * Math.cos(angleAlpha);

    function corner(mapPt) {
      var p1 = mapPt(uP1, 0), p2 = mapPt(uT, 0), p3 = mapPt(uA1, vA1);
      var m1 = mapPt(uM1, vM1), m2 = mapPt(uM2, vM2), a2 = mapPt(vA1, uA1);
      var q1 = mapPt(0, uT), q2 = mapPt(0, uP1), q3 = mapPt(0, p);
      return (
        'C ' + fmtNum(p1[0]) + ' ' + fmtNum(p1[1]) + ' ' + fmtNum(p2[0]) + ' ' + fmtNum(p2[1]) + ' ' + fmtNum(p3[0]) + ' ' + fmtNum(p3[1]) + ' ' +
        'C ' + fmtNum(m1[0]) + ' ' + fmtNum(m1[1]) + ' ' + fmtNum(m2[0]) + ' ' + fmtNum(m2[1]) + ' ' + fmtNum(a2[0]) + ' ' + fmtNum(a2[1]) + ' ' +
        'C ' + fmtNum(q1[0]) + ' ' + fmtNum(q1[1]) + ' ' + fmtNum(q2[0]) + ' ' + fmtNum(q2[1]) + ' ' + fmtNum(q3[0]) + ' ' + fmtNum(q3[1])
      );
    }

    var tr = corner(function (u, v) { return [x1 - u, y0 + v]; });
    var br = corner(function (u, v) { return [x1 - v, y1 - u]; });
    var bl = corner(function (u, v) { return [x0 + u, y1 - v]; });
    var tl = corner(function (u, v) { return [x0 + v, y0 + u]; });

    return (
      'M ' + fmtNum(x0 + p) + ' ' + fmtNum(y0) + ' ' +
      'L ' + fmtNum(x1 - p) + ' ' + fmtNum(y0) + ' ' + tr + ' ' +
      'L ' + fmtNum(x1) + ' ' + fmtNum(y1 - p) + ' ' + br + ' ' +
      'L ' + fmtNum(x0 + p) + ' ' + fmtNum(y1) + ' ' + bl + ' ' +
      'L ' + fmtNum(x0) + ' ' + fmtNum(y0 + p) + ' ' + tl + ' Z'
    );
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function findDirectBorderSvg(el) {
    var kids = el.children;
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].classList && kids[i].classList.contains('sq-border-svg')) {
        return kids[i];
      }
    }
    return null;
  }

  function ensureBorderSvg(el) {
    var svg = findDirectBorderSvg(el);
    var path = svg ? svg.querySelector('.sq-border-path') : null;
    if (!svg) {
      svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'sq-border-svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      svg.setAttribute('preserveAspectRatio', 'none');
      path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('class', 'sq-border-path');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('shape-rendering', 'geometricPrecision');
      svg.appendChild(path);
      el.appendChild(svg);
    } else if (!path) {
      path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('class', 'sq-border-path');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('shape-rendering', 'geometricPrecision');
      svg.appendChild(path);
    }
    return { svg: svg, path: path };
  }

  function removeBorderSvg(el) {
    var svg = findDirectBorderSvg(el);
    if (svg && svg.parentNode) {
      svg.parentNode.removeChild(svg);
    }
  }

  function getExactBorderBox(el, cs, box) {
    if (box && box.w > 0 && box.h > 0) {
      bezierBoxCache.set(el, box);
      return box;
    }
    var cached = bezierBoxCache.get(el);
    if (cached && cached.w > 0 && cached.h > 0) {
      return cached;
    }
    if (!cs.transform || cs.transform === 'none') {
      var rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return { w: rect.width, h: rect.height };
      }
    }
    return { w: el.offsetWidth, h: el.offsetHeight };
  }

  function parseRadiusPx(raw, w, h) {
    if (!raw || raw === '0px') return 0;
    var first = raw.split(/\s+/)[0];
    if (first.indexOf('%') !== -1) {
      return (parseFloat(first) / 100) * Math.min(w, h);
    }
    return parseFloat(first) || 0;
  }

  function shouldSkipBezier(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.classList.contains('glass-input')) return true;
    if (el.tagName === 'CODE' && el.parentElement && el.parentElement.tagName === 'PRE') {
      return true;
    }
    if (
      el.classList.contains('code-glass') &&
      el.parentElement &&
      el.parentElement.classList.contains('code-block-wrap')
    ) {
      return true;
    }
    return false;
  }

  function updateBezierBatch(els, boxes) {
    if (!els || !els.length) return;
    // Pass 1 (READ-ONLY): collect layout measurements without mutating DOM
    var tasks = [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (shouldSkipBezier(el)) continue;
      var cs = window.getComputedStyle(el);
      var dim = getExactBorderBox(el, cs, boxes ? boxes[i] : null);
      var w = dim.w;
      var h = dim.h;
      if (w < 2 || h < 2) continue;

      var r = parseRadiusPx(cs.borderTopLeftRadius, w, h);
      if (r <= 0.25) continue;

      var useBeforeClip = el.classList.contains('swatch-btn');
      var isReplaced = el.tagName === 'IMG' || el.tagName === 'INPUT';
      var rawBw = parseFloat(cs.borderTopWidth) || 0;
      var bStyle = cs.borderTopStyle;
      var bColor = cs.borderTopColor;
      var hasBorder = (
        !useBeforeClip &&
        !isReplaced &&
        rawBw > 0 &&
        bStyle !== 'none' &&
        (
          el.classList.contains('sq-has-border') ||
          el.classList.contains('glass-pill') ||
          el.classList.contains('copy-code-btn') ||
          (bColor !== 'rgba(0, 0, 0, 0)' && bColor !== 'transparent')
        )
      );

      var key = (
        Math.round(w * 20) + '|' +
        Math.round(h * 20) + '|' +
        Math.round(r * 20) + '|' +
        Math.round(rawBw * 20) + '|' + (hasBorder ? 1 : 0)
      );
      if (bezierCache.get(el) === key) continue;

      tasks.push({
        el: el,
        w: w,
        h: h,
        r: r,
        rawBw: rawBw,
        useBeforeClip: useBeforeClip,
        hasBorder: hasBorder,
        key: key
      });
    }

    // Pass 2 (WRITE-ONLY): apply CSS variables, classes, and SVG paths with zero layout reads
    for (var j = 0; j < tasks.length; j++) {
      var tk = tasks[j];
      var node = tk.el;
      bezierCache.set(node, tk.key);

      var clipPath = buildCubicBezierRectPath(tk.w, tk.h, tk.r, BEZIER_SMOOTHING, 0);
      node.style.setProperty('--sq-clip', "path('" + clipPath + "')");

      if (tk.useBeforeClip) {
        node.classList.add('sq-before-clipped');
        continue;
      }

      node.classList.add('sq-clipped');

      if (tk.hasBorder) {
        var strokeW = Math.max(tk.rawBw, 1.0) * 1.28;
        var inset = strokeW / 2 + 0.12;
        var strokePath = buildCubicBezierRectPath(tk.w, tk.h, tk.r, BEZIER_SMOOTHING, inset);
        node.style.setProperty('--sq-bw-raw', tk.rawBw + 'px');
        node.style.setProperty('--sq-w', fmtNum(tk.w) + 'px');
        node.style.setProperty('--sq-h', fmtNum(tk.h) + 'px');
        var borderEls = ensureBorderSvg(node);
        borderEls.svg.setAttribute('viewBox', '0 0 ' + fmtNum(tk.w) + ' ' + fmtNum(tk.h));
        borderEls.svg.setAttribute('preserveAspectRatio', 'none');
        borderEls.path.setAttribute('d', strokePath);
        borderEls.path.setAttribute('stroke-width', strokeW.toFixed(2));
        node.classList.add('sq-has-border');
      } else if (node.classList.contains('sq-has-border')) {
        node.classList.remove('sq-has-border');
        removeBorderSvg(node);
      }
    }
  }

  function updateBezierElement(el, box) {
    updateBezierBatch([el], box ? [box] : null);
  }

  function ensureBezierObserver() {
    if (bezierObserver || !window.ResizeObserver) return bezierObserver;
    bezierObserver = new ResizeObserver(function (entries) {
      var targetEls = [];
      var targetBoxes = [];
      for (var i = 0; i < entries.length; i++) {
        var entry = entries[i];
        var box = null;
        if (entry.borderBoxSize) {
          var bbs = entry.borderBoxSize.length !== undefined ? entry.borderBoxSize[0] : entry.borderBoxSize;
          if (bbs && bbs.inlineSize > 0 && bbs.blockSize > 0) {
            box = { w: bbs.inlineSize, h: bbs.blockSize };
          }
        }
        targetEls.push(entry.target);
        targetBoxes.push(box);
      }
      updateBezierBatch(targetEls, targetBoxes);
    });
    return bezierObserver;
  }

  function clearStageBezierObserver() {
    if (stageObserveTimer) {
      clearTimeout(stageObserveTimer);
      stageObserveTimer = null;
    }
    if (bezierObserver && stageBezierEls.length) {
      for (var i = 0; i < stageBezierEls.length; i++) {
        bezierObserver.unobserve(stageBezierEls[i]);
      }
    }
    stageBezierEls = [];
  }

  function initBezierCorners(scope, isStage, deferObserve) {
    var root = scope || document;
    var els = Array.prototype.slice.call(root.querySelectorAll(BEZIER_SELECTOR));
    if (root.matches && root.matches(BEZIER_SELECTOR)) {
      els.unshift(root);
    }
    var obs = ensureBezierObserver();
    if (isStage) {
      clearStageBezierObserver();
    }
    var targets = [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (shouldSkipBezier(el)) continue;
      if (!isStage && el.closest && el.closest('#pageStage')) continue;
      targets.push(el);
    }
    updateBezierBatch(targets);
    if (obs && targets.length) {
      if (isStage && deferObserve) {
        stageObserveTimer = setTimeout(function () {
          stageObserveTimer = null;
          for (var k = 0; k < targets.length; k++) {
            obs.observe(targets[k]);
            stageBezierEls.push(targets[k]);
          }
        }, 420);
      } else {
        for (var j = 0; j < targets.length; j++) {
          obs.observe(targets[j]);
          if (isStage) stageBezierEls.push(targets[j]);
        }
      }
    }
  }

  function refreshAllBezierCorners() {
    updateBezierBatch(Array.prototype.slice.call(document.querySelectorAll(BEZIER_SELECTOR)));
  }

  function pulseSidebarBezier(durationMs) {
    if (bezierPulseRaf) {
      cancelAnimationFrame(bezierPulseRaf);
      bezierPulseRaf = null;
    }
    var sidebar = document.getElementById('leftSidebar');
    if (!sidebar) return;
    var targets = [sidebar];
    sidebar.querySelectorAll('.nav-active-pill, .nav-item, .theme-widget').forEach(function (el) {
      targets.push(el);
    });
    var endTime = (window.performance ? performance.now() : Date.now()) + (durationMs || 380);
    function tick(now) {
      for (var i = 0; i < targets.length; i++) {
        bezierBoxCache.delete(targets[i]);
        updateBezierElement(targets[i]);
      }
      if ((now || Date.now()) < endTime) {
        bezierPulseRaf = requestAnimationFrame(tick);
      } else {
        bezierPulseRaf = null;
        for (var j = 0; j < targets.length; j++) {
          bezierBoxCache.delete(targets[j]);
          updateBezierElement(targets[j]);
        }
      }
    }
    bezierPulseRaf = requestAnimationFrame(tick);
  }

  function setTabletDrawerOpen(open) {
    var scrim = document.getElementById('sidebarScrim');
    var tabletBtn = document.getElementById('tabletExpandBtn');
    document.body.classList.toggle('tablet-sidebar-expanded', open);
    if (scrim && !document.body.classList.contains('mobile-sidebar-open')) {
      scrim.classList.toggle('is-open', open);
    }
    if (tabletBtn) tabletBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    pulseSidebarBezier(380);
  }

  function initSidebar() {
    var toggleBtn = document.getElementById('sidebarToggle');
    var scrim = document.getElementById('sidebarScrim');
    var tabletBtn = document.getElementById('tabletExpandBtn');
    var sidebar = document.getElementById('leftSidebar');

    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        setMobileDrawerOpen(!document.body.classList.contains('mobile-sidebar-open'));
      });
    }

    if (scrim) {
      scrim.addEventListener('click', function () {
        setMobileDrawerOpen(false);
        setTabletDrawerOpen(false);
      });
    }

    if (tabletBtn) {
      tabletBtn.addEventListener('click', function () {
        var w = window.innerWidth;
        if (w >= 1080) {
          var collapsed = document.body.classList.toggle('desktop-sidebar-collapsed');
          tabletBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
          pulseSidebarBezier(380);
        } else if (w >= 768) {
          setTabletDrawerOpen(!document.body.classList.contains('tablet-sidebar-expanded'));
        } else {
          setMobileDrawerOpen(false);
        }
      });
    }

    if (sidebar) {
      sidebar.querySelectorAll('.nav-item').forEach(function (link) {
        link.addEventListener('click', function () {
          setMobileDrawerOpen(false);
          if (window.innerWidth >= 768 && window.innerWidth <= 1079) {
            setTabletDrawerOpen(false);
          }
        });
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        setMobileDrawerOpen(false);
        setTabletDrawerOpen(false);
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth >= 768) {
        setMobileDrawerOpen(false);
      }
      if (window.innerWidth >= 1080 || window.innerWidth < 768) {
        if (document.body.classList.contains('tablet-sidebar-expanded')) {
          setTabletDrawerOpen(false);
        }
      }
      syncSlidingNavPill(true);
      if (bezierResizeRaf) cancelAnimationFrame(bezierResizeRaf);
      bezierResizeRaf = requestAnimationFrame(function () {
        bezierResizeRaf = null;
        refreshAllBezierCorners();
      });
    });
  }

  // Material 3 按压涟漪效果
  function initMaterialRipple(scope) {
    if (prefersReducedMotion()) return;
    var root = scope || document;
    root.querySelectorAll('.glass-btn, .nav-item').forEach(function (el) {
      if (el.dataset.rippleBound === '1') return;
      el.dataset.rippleBound = '1';
      el.addEventListener('pointerdown', function (e) {
        var rect = el.getBoundingClientRect();
        var size = Math.max(rect.width, rect.height);
        var ripple = document.createElement('span');
        ripple.className = 'm3-ripple';
        ripple.style.width = size + 'px';
        ripple.style.height = size + 'px';
        ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
        ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
        el.appendChild(ripple);
        setTimeout(function () {
          ripple.remove();
        }, 540);
      });
    });
  }

  // 笔记页分类筛选（无竞态 FLIP 平滑重排 + 进场动画）
  function initNoteFilters(scope) {
    var root = scope || document;
    var filterButtons = root.querySelectorAll('[data-note-filter]');
    var noteCards = Array.prototype.slice.call(root.querySelectorAll('[data-note-category]'));
    if (!filterButtons.length || !noteCards.length) return;

    filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-note-filter');
        filterButtons.forEach(function (item) {
          item.classList.toggle('is-active', item === btn);
        });

        var reduced = prefersReducedMotion();
        var firstRects = new Map();
        noteCards.forEach(function (card) {
          if (card.style.display !== 'none') {
            firstRects.set(card, card.getBoundingClientRect());
          }
          card.style.transition = '';
          card.style.transform = '';
          card.classList.remove('is-flip-entering');
        });

        var newlyShown = [];
        noteCards.forEach(function (card) {
          var cat = card.getAttribute('data-note-category');
          var show = target === 'all' || cat === target;
          var wasVisible = firstRects.has(card);
          card.style.display = show ? '' : 'none';
          if (show && !wasVisible) {
            newlyShown.push(card);
          }
        });

        if (reduced) return;

        // FLIP: 测量新位置并平滑滑过去
        var moving = [];
        noteCards.forEach(function (card) {
          if (!firstRects.has(card) || card.style.display === 'none') return;
          var first = firstRects.get(card);
          var last = card.getBoundingClientRect();
          var dx = first.left - last.left;
          var dy = first.top - last.top;
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
            card.style.transition = 'none';
            card.style.transform = 'translate3d(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px, 0)';
            moving.push(card);
          }
        });

        if (moving.length) {
          void root.offsetWidth;
          moving.forEach(function (card) {
            card.style.transition = 'transform 320ms cubic-bezier(0.2, 0.9, 0.2, 1)';
            card.style.transform = 'translate3d(0, 0, 0)';
            setTimeout(function () {
              card.style.transition = '';
              card.style.transform = '';
            }, 340);
          });
        }

        newlyShown.forEach(function (card) {
          void card.offsetWidth;
          card.classList.add('is-flip-entering');
          setTimeout(function () {
            card.classList.remove('is-flip-entering');
          }, 320);
        });
      });
    });
  }

  function initCopyButtons(scope) {
    var root = scope || document;
    root.querySelectorAll('.copy-code-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var wrap = btn.closest('.code-block-wrap');
        var codeEl = wrap ? wrap.querySelector('code') : null;
        if (!codeEl) return;
        var text = codeEl.textContent || '';

        function setCopyBtnLabel(btnEl, labelText) {
          var borderSvg = findDirectBorderSvg(btnEl);
          btnEl.textContent = labelText;
          if (borderSvg) btnEl.appendChild(borderSvg);
        }

        function markCopied() {
          setCopyBtnLabel(btn, '已复制 ✓');
          btn.classList.add('is-copied');
          setTimeout(function () {
            setCopyBtnLabel(btn, '复制');
            btn.classList.remove('is-copied');
          }, 1600);
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(markCopied).catch(function () {});
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand('copy');
            markCopied();
          } catch (e) {}
          document.body.removeChild(ta);
        }
      });
    });
  }

  // 安卓实况窗胶囊可逆展开/收回预览（从胶囊向下拉出，再向上收回到胶囊）
  function initCapsuleDemo(scope) {
    var root = scope || document;
    var titleInput = root.querySelector('#capsuleTitleInput');
    var subInput = root.querySelector('#capsuleSubInput');
    if (!titleInput || !subInput) return;

    var pillTitle = root.querySelector('#capsulePillTitle');
    var pillSub = root.querySelector('#capsulePillSub');
    var expTitle = root.querySelector('#capsuleExpandedTitle');
    var expBody = root.querySelector('#capsuleExpandedBody');
    var pillBtn = root.querySelector('#liveCapsuleBtn');
    var shell = root.querySelector('#capsuleExpandShell');

    function sync() {
      var t = titleInput.value.trim() || '🐾白墨实况窗';
      var s = subInput.value.trim() || 'Android 16 标准 API 常驻胶囊运行中';
      if (pillTitle) pillTitle.textContent = t;
      if (pillSub) pillSub.textContent = s.length > 14 ? s.slice(0, 14) + '…' : s;
      if (expTitle) expTitle.textContent = t;
      if (expBody) expBody.textContent = s;
    }

    titleInput.addEventListener('input', sync);
    subInput.addEventListener('input', sync);
    sync();

    if (pillBtn && shell) {
      pillBtn.addEventListener('click', function () {
        var open = shell.classList.toggle('is-open');
        pillBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
  }

  function initStageWidgets(stageEl, options) {
    initMaterialRipple(stageEl);
    initNoteFilters(stageEl);
    initCopyButtons(stageEl);
    initCapsuleDemo(stageEl);
    initBezierCorners(stageEl, stageEl && stageEl.id === 'pageStage', Boolean(options && options.deferObserve));
  }

  // ==========================================================================
  // 哈希路由 + 方向感知/溯源可逆切换 + 双层交叉过渡
  // ==========================================================================
  function normalizeRoute(raw) {
    var clean = (raw || '').replace(/^#\/?/, '').trim();
    if (!clean || clean === 'index.html' || clean === 'home') return 'home';
    if (BUILTIN_VIEWS[clean] !== undefined) return clean;
    if (clean === 'about.html') return 'about';
    if (clean === 'projects/index.html') return 'projects';
    if (clean === 'notes/index.html') return 'notes';
    return clean;
  }

  function parseHash() {
    return normalizeRoute(window.location.hash);
  }

  function getRouteSectionIndex(route) {
    if (BUILTIN_VIEWS[route] !== undefined) return BUILTIN_VIEWS[route];
    if (route.indexOf('projects/') === 0) return BUILTIN_VIEWS.projects;
    if (route.indexOf('notes/') === 0) return BUILTIN_VIEWS.notes;
    return -1;
  }

  function resolveTransitionType(fromRoute, toRoute) {
    if (!fromRoute || fromRoute === toRoute) return 'tab-down';

    var fromIsBuiltin = BUILTIN_VIEWS[fromRoute] !== undefined;
    var toIsBuiltin = BUILTIN_VIEWS[toRoute] !== undefined;

    if (fromIsBuiltin && toIsBuiltin) {
      return BUILTIN_VIEWS[toRoute] >= BUILTIN_VIEWS[fromRoute] ? 'tab-down' : 'tab-up';
    }

    if (fromIsBuiltin && !toIsBuiltin) {
      return 'drill-in';
    }

    if (!fromIsBuiltin && toIsBuiltin) {
      var ownSection = fromRoute.indexOf('projects/') === 0
        ? 'projects'
        : fromRoute.indexOf('notes/') === 0
          ? 'notes'
          : '';
      // 返回自身所属列表或原来源页面（如从首页点进详情再回首页）时执行溯源收回
      if (toRoute === ownSection || (detailSourceRoute && toRoute === detailSourceRoute)) {
        return 'drill-out';
      }
      // 从详情页直接切到左侧栏其他主栏目时，与左侧滑动胶囊同向垂直切换
      return BUILTIN_VIEWS[toRoute] >= getRouteSectionIndex(fromRoute)
        ? 'tab-down'
        : 'tab-up';
    }

    // 两个详情页之间切换
    var pFrom = PROJECTS_ORDER.indexOf(fromRoute);
    var pTo = PROJECTS_ORDER.indexOf(toRoute);
    if (pFrom !== -1 && pTo !== -1) {
      return pTo > pFrom ? 'slide-next' : 'slide-prev';
    }

    var nFrom = NOTES_ORDER.indexOf(fromRoute);
    var nTo = NOTES_ORDER.indexOf(toRoute);
    if (nFrom !== -1 && nTo !== -1) {
      return nTo > nFrom ? 'slide-next' : 'slide-prev';
    }

    return getRouteSectionIndex(toRoute) >= getRouteSectionIndex(fromRoute)
      ? 'tab-down'
      : 'tab-up';
  }

  // 记录点击的卡片原点坐标，用于「从哪里出来就从哪里回去」
  function initOriginCapture() {
    document.addEventListener('click', function (e) {
      var link = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
      if (!link) return;
      var href = link.getAttribute('href') || '';
      var route = normalizeRoute(href);
      var card = link.closest('.glass-card') || link;
      var rect = card.getBoundingClientRect();
      lastClickOrigin = {
        route: route,
        rect: {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height
        }
      };
    }, true);

    // 悬停详情链接时预拉取，点击即可 0 延迟展开动画
    document.addEventListener('pointerenter', function (e) {
      var link = e.target && e.target.closest ? e.target.closest('a[href^="#/projects/"], a[href^="#/notes/"]') : null;
      if (!link) return;
      prefetchRoute(normalizeRoute(link.getAttribute('href') || ''));
    }, true);
  }

  function prefetchRoute(route) {
    if (!DETAIL_PATH_RE.test(route) || pageCache.has(route)) return;
    loadRouteData(route);
  }

  function scrollInstant(top) {
    try {
      window.scrollTo({ top: top, behavior: 'instant' });
    } catch (e) {
      window.scrollTo(0, top);
    }
  }

  function applyOriginVars(viewport, rect) {
    if (!viewport || !rect) {
      if (viewport) {
        viewport.style.setProperty('--origin-x', '50%');
        viewport.style.setProperty('--origin-y', '240px');
        viewport.style.setProperty('--delta-x', '0px');
        viewport.style.setProperty('--delta-y', '20px');
      }
      return;
    }

    var vpRect = viewport.getBoundingClientRect();
    var cardCx = rect.left + rect.width / 2;
    var cardCy = rect.top + rect.height / 2;
    var viewCx = vpRect.left + vpRect.width / 2;
    var viewCy = vpRect.top + Math.min(window.innerHeight * 0.42, 340);

    var dx = clamp(cardCx - viewCx, -130, 130);
    var dy = clamp(cardCy - viewCy, -100, 100);
    var ox = clamp(((cardCx - vpRect.left) / Math.max(vpRect.width, 1)) * 100, 12, 88);
    var oyPx = clamp(cardCy, 60, Math.max(window.innerHeight * 0.78, 120));

    viewport.style.setProperty('--origin-x', ox.toFixed(1) + '%');
    viewport.style.setProperty('--origin-y', oyPx.toFixed(1) + 'px');
    viewport.style.setProperty('--delta-x', dx.toFixed(1) + 'px');
    viewport.style.setProperty('--delta-y', dy.toFixed(1) + 'px');
  }

  function findSourceCardRect(stageEl, route) {
    if (!stageEl || !route) return null;
    var link = stageEl.querySelector('a[href="#/' + route + '"]');
    if (!link) return null;
    var card = link.closest('.glass-card') || link;
    var r = card.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }

  function buildNotFoundView() {
    return {
      title: '404 未找到页面 - 🐾白墨🐾Whiteink🐾丨白墨(Whiteink)工作室',
      nav: '',
      html:
        '<section class="glass-card error-card">' +
          '<div class="error-code">404</div>' +
          '<h1 class="section-title">这里暂时没有找到页面</h1>' +
          '<p class="hero-desc">你访问的内容可能已经移动或尚未创建，可以返回首页或浏览白墨的项目与笔记。</p>' +
          '<div class="hero-actions">' +
            '<a class="glass-btn glass-btn-primary" href="#/home">返回首页</a>' +
            '<a class="glass-btn" href="#/projects">查看项目</a>' +
          '</div>' +
        '</section>' +
        '<footer class="site-footer glass-card glass-compact">' +
          '<p class="footer-copy">© 2026 🐾白墨🐾Whiteink🐾丨白墨(Whiteink)工作室</p>' +
        '</footer>'
    };
  }

  function loadRouteData(route) {
    if (BUILTIN_VIEWS[route] !== undefined) {
      var tpl = document.getElementById('view-' + route);
      if (!tpl) return Promise.resolve(buildNotFoundView());
      return Promise.resolve({
        title: tpl.getAttribute('data-title') || document.title,
        nav: tpl.getAttribute('data-nav') || route,
        html: tpl.innerHTML
      });
    }

    if (!DETAIL_PATH_RE.test(route)) {
      return Promise.resolve(buildNotFoundView());
    }

    if (pageCache.has(route)) {
      return Promise.resolve(pageCache.get(route));
    }

    return fetch('./' + route, { credentials: 'same-origin' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (rawHtml) {
        var doc = new DOMParser().parseFromString(rawHtml, 'text/html');
        var main = doc.querySelector('main');
        if (!main) throw new Error('Missing <main> content');
        var data = {
          title: doc.title || '🐾白墨🐾Whiteink🐾丨白墨(Whiteink)工作室',
          nav: route.indexOf('projects/') === 0 ? 'projects' : 'notes',
          html: main.innerHTML
        };
        pageCache.set(route, data);
        return data;
      })
      .catch(function () {
        return buildNotFoundView();
      });
  }

  function updateSidebarActive(navKey, immediatePill) {
    document.querySelectorAll('.side-nav .nav-item').forEach(function (item) {
      var isActive = item.getAttribute('data-nav') === navKey;
      item.classList.toggle('active', isActive);
      if (isActive) {
        item.setAttribute('aria-current', 'page');
      } else {
        item.removeAttribute('aria-current');
      }
    });
    syncSlidingNavPill(Boolean(immediatePill));
  }

  function clearExitLayer(stageEl) {
    if (cleanupTimer) {
      clearTimeout(cleanupTimer);
      cleanupTimer = null;
    }
    if (activeAnimEndTarget && activeAnimEndHandler) {
      activeAnimEndTarget.removeEventListener('animationend', activeAnimEndHandler);
    }
    activeAnimEndTarget = null;
    activeAnimEndHandler = null;
    if (activeExitLayer && activeExitLayer.parentNode) {
      activeExitLayer.parentNode.removeChild(activeExitLayer);
    }
    activeExitLayer = null;
    var viewport = document.getElementById('stageViewport');
    if (viewport) viewport.classList.remove('is-animating');
    if (stageEl) {
      ANIM_CLASSES.forEach(function (cls) {
        stageEl.classList.remove(cls);
      });
    }
  }

  function createExitFrame(stageEl, oldScrollY, targetScrollY, oldStageHeight) {
    var frame = document.createElement('div');
    frame.className = 'stage-exit-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.style.top = targetScrollY.toFixed(1) + 'px';

    var clone = stageEl.cloneNode(true);
    clone.removeAttribute('id');
    clone.removeAttribute('aria-live');
    clone.setAttribute('aria-hidden', 'true');
    clone.querySelectorAll('[id]').forEach(function (el) {
      el.removeAttribute('id');
    });
    clone.classList.remove('page-stage');
    ANIM_CLASSES.forEach(function (cls) {
      clone.classList.remove(cls);
    });
    clone.classList.add('stage-layer-exit');
    clone.style.height = oldStageHeight.toFixed(1) + 'px';
    clone.style.minHeight = oldStageHeight.toFixed(1) + 'px';
    clone.style.transform = 'translate3d(0, ' + (-oldScrollY).toFixed(1) + 'px, 0)';

    frame.appendChild(clone);
    return frame;
  }

  function navigateTo(route, options) {
    var stageEl = document.getElementById('pageStage');
    var viewport = document.getElementById('stageViewport') || (stageEl ? stageEl.parentNode : null);
    if (!stageEl || !viewport) return;

    var fromRoute = currentRoute;
    var animate = Boolean(options && options.animate) && !prefersReducedMotion() && Boolean(fromRoute) && fromRoute !== route;
    var token = ++navToken;

    // 记忆离开页面的滚动位置
    var oldScrollY = window.scrollY || 0;
    if (fromRoute) {
      scrollMemory.set(fromRoute, oldScrollY);
    }

    var transType = resolveTransitionType(fromRoute, route);
    var clickOrigin = (lastClickOrigin && lastClickOrigin.route === route)
      ? lastClickOrigin.rect
      : null;
    lastClickOrigin = null;

    // 立即滑移左侧胶囊指示器，零延迟响应点击
    var previewNav = BUILTIN_VIEWS[route] !== undefined
      ? route
      : route.indexOf('projects/') === 0
        ? 'projects'
        : route.indexOf('notes/') === 0
          ? 'notes'
          : '';
    updateSidebarActive(previewNav, !fromRoute);
    setMobileDrawerOpen(false);

    var fetchPromise = loadRouteData(route);
    var isColdDetail = BUILTIN_VIEWS[route] === undefined && DETAIL_PATH_RE.test(route) && !pageCache.has(route);
    var loadingTimer = null;

    if (isColdDetail) {
      loadingTimer = setTimeout(function () {
        if (token !== navToken) return;
        clearExitLayer(stageEl);
        stageEl.innerHTML =
          '<div class="glass-card stage-loading-card">' +
            '<div class="stage-spinner" aria-hidden="true"></div>' +
            '<span>正在加载页面内容…</span>' +
          '</div>';
      }, 220);
    }

    fetchPromise.then(function (data) {
      if (loadingTimer) clearTimeout(loadingTimer);
      if (token !== navToken) return;

      // 清理上一次未完成的退场层，避免快速连点残留
      clearExitLayer(stageEl);

      // 返回列表时恢复原滚动位置，确保源卡片回到视野
      var targetScrollY = (transType === 'drill-out') ? (scrollMemory.get(route) || 0) : 0;

      // 记忆进入详情页前的来源主页面，便于精准判断「原路收回」还是「同轨切栏」
      if (transType === 'drill-in' && fromRoute) {
        detailSourceRoute = fromRoute;
      } else if (BUILTIN_VIEWS[route] !== undefined) {
        detailSourceRoute = '';
      }

      // 动画开启时，先锁定旧页面真实高度并挂载裁切退出帧，防止 flex 压缩与滚动裁剪
      var oldStageHeight = stageEl.offsetHeight || window.innerHeight;
      var exitFrame = null;
      if (animate) {
        exitFrame = createExitFrame(stageEl, oldScrollY, targetScrollY, oldStageHeight);
        viewport.insertBefore(exitFrame, stageEl);
        activeExitLayer = exitFrame;
      }

      // 写入新内容并绑定交互（先取消旧页面 ResizeObserver，避免内存泄漏）
      clearStageBezierObserver();
      stageEl.innerHTML = data.html;
      stageEl.setAttribute('data-current-route', route);
      document.title = data.title;
      currentRoute = route;
      if (data.nav !== previewNav) {
        updateSidebarActive(data.nav, !fromRoute);
      }
      initStageWidgets(stageEl, { deferObserve: animate });

      if (animate || (options && options.scrollTop !== false)) {
        scrollInstant(targetScrollY);
      }

      if (animate) {
        viewport.classList.add('is-animating');
        if (exitFrame) exitFrame.classList.add('anim-' + transType + '-exit');
        stageEl.classList.add('anim-' + transType + '-enter');

        activeAnimEndTarget = stageEl;
        activeAnimEndHandler = function (e) {
          if (e.target === stageEl && token === navToken) {
            clearExitLayer(stageEl);
          }
        };
        stageEl.addEventListener('animationend', activeAnimEndHandler);

        cleanupTimer = setTimeout(function () {
          if (token === navToken) {
            clearExitLayer(stageEl);
          }
        }, ANIM_CLEANUP_MS);
      }
    });
  }

  // ==========================================================================
  // Google Material 3 Expressive 实时变形动态壁纸引擎（60fps Canvas · 三阶贝塞尔变形）
  // ==========================================================================
  var wpState = {
    canvas: null,
    ctx: null,
    width: 0,
    height: 0,
    dpr: 1,
    rafId: null,
    pauseTimer: null,
    lastTime: 0,
    elapsed: 0,
    active: true,
    dark: false,
    isRainbow: false,
    colors: [[66, 165, 245], [56, 189, 248], [129, 140, 248], [45, 212, 191]],
    targetColors: [[66, 165, 245], [56, 189, 248], [129, 140, 248], [45, 212, 191]],
    pointerX: 0.5,
    pointerY: 0.5,
    smoothPX: 0.5,
    smoothPY: 0.5,
    impX: 0,
    impY: 0,
    impScale: 0,
    shapes: [],
    auroras: [],
    sparkles: [],
    shapeDefs: []
  };

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s /= 100;
    l /= 100;
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs((h / 60) % 2 - 1));
    var m = l - c / 2;
    var r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }

  function quinticSmooth(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function sampleSmoothPalette(phase) {
    var cols = wpState.colors;
    var len = cols.length;
    var p = ((phase % len) + len) % len;
    var i0 = Math.floor(p);
    var i1 = (i0 + 1) % len;
    var f = p - i0;
    var u = f * f * (3 - 2 * f);
    var a = cols[i0];
    var b = cols[i1];
    return [
      a[0] + (b[0] - a[0]) * u,
      a[1] + (b[1] - a[1]) * u,
      a[2] + (b[2] - a[2]) * u
    ];
  }

  function buildWallpaperShapeDefs() {
    var N = 48;
    function sample(fn) {
      var arr = new Array(N);
      for (var i = 0; i < N; i++) {
        var a = (Math.PI * 2 * i) / N;
        arr[i] = fn(a);
      }
      return arr;
    }
    return [
      // 0: 8-lobe Material flower
      sample(function (a) {
        var r = 0.85 + 0.15 * Math.cos(8 * a);
        return [r * Math.cos(a), r * Math.sin(a)];
      }),
      // 1: 4-point Gemini sparkle
      sample(function (a) {
        var r = 0.34 + 0.66 * Math.pow((1 + Math.cos(4 * a)) * 0.5, 1.8);
        return [r * Math.cos(a), r * Math.sin(a)];
      }),
      // 2: 4-lobe Material clover
      sample(function (a) {
        var r = 0.70 + 0.30 * Math.cos(4 * a);
        return [r * Math.cos(a), r * Math.sin(a)];
      }),
      // 3: G2 superellipse squircle
      sample(function (a) {
        var ca = Math.abs(Math.cos(a));
        var sa = Math.abs(Math.sin(a));
        var r = Math.pow(Math.pow(ca, 4.5) + Math.pow(sa, 4.5), -1 / 4.5);
        return [r * Math.cos(a), r * Math.sin(a)];
      }),
      // 4: 3-lobe Material soft triangle
      sample(function (a) {
        var r = 0.78 + 0.22 * Math.cos(3 * a);
        return [r * Math.cos(a), r * Math.sin(a)];
      }),
      // 5: Soft capsule pill
      sample(function (a) {
        var rx = 1.32, ry = 0.68;
        var ca = Math.abs(Math.cos(a) / rx);
        var sa = Math.abs(Math.sin(a) / ry);
        var r = Math.pow(Math.pow(ca, 4.5) + Math.pow(sa, 4.5), -1 / 4.5);
        return [r * Math.cos(a), r * Math.sin(a)];
      }),
      // 6: 12-lobe Android 16 scallop
      sample(function (a) {
        var r = 0.90 + 0.10 * Math.cos(12 * a);
        return [r * Math.cos(a), r * Math.sin(a)];
      })
    ];
  }

  function traceCubicBezierPolygon(ctx, pts) {
    var n = pts.length;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n];
      var p1 = pts[i];
      var p2 = pts[(i + 1) % n];
      var p3 = pts[(i + 2) % n];
      var c1x = p1[0] + (p2[0] - p0[0]) / 6;
      var c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6;
      var c2y = p2[1] - (p3[1] - p1[1]) / 6;
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2[0], p2[1]);
    }
    ctx.closePath();
  }

  function buildWallpaperEntities() {
    wpState.shapeDefs = buildWallpaperShapeDefs();
    wpState.auroras = [
      { bx: 0.18, by: 0.20, ax: 0.14, ay: 0.12, fx: 0.14, fy: 0.19, ph: 0.0, r: 0.44, ci: 0 },
      { bx: 0.82, by: 0.26, ax: 0.15, ay: 0.14, fx: 0.17, fy: 0.13, ph: 1.7, r: 0.42, ci: 1 },
      { bx: 0.72, by: 0.78, ax: 0.16, ay: 0.12, fx: 0.12, fy: 0.16, ph: 3.1, r: 0.46, ci: 2 },
      { bx: 0.28, by: 0.76, ax: 0.13, ay: 0.15, fx: 0.16, fy: 0.11, ph: 4.5, r: 0.40, ci: 3 }
    ];

    var specs = [
      { bx: 0.90, by: 0.14, ax: 0.07, ay: 0.08, fx: 0.21, fy: 0.17, ph: 0.4, size: 0.16, rotSpd: 0.24, depth: 0.9, ring: false, ci: 0, s0: 0, dur: 4.4 },
      { bx: 0.10, by: 0.84, ax: 0.08, ay: 0.07, fx: 0.18, fy: 0.22, ph: 1.9, size: 0.13, rotSpd: -0.32, depth: 1.1, ring: false, ci: 3, s0: 1, dur: 3.9 },
      { bx: 0.84, by: 0.62, ax: 0.09, ay: 0.08, fx: 0.16, fy: 0.19, ph: 3.2, size: 0.14, rotSpd: 0.20, depth: 0.8, ring: true,  ci: 1, s0: 2, dur: 5.2 },
      { bx: 0.36, by: 0.12, ax: 0.10, ay: 0.06, fx: 0.23, fy: 0.15, ph: 4.6, size: 0.10, rotSpd: -0.28, depth: 1.2, ring: false, ci: 2, s0: 3, dur: 4.7 },
      { bx: 0.22, by: 0.52, ax: 0.09, ay: 0.09, fx: 0.19, fy: 0.21, ph: 2.5, size: 0.15, rotSpd: 0.18, depth: 0.7, ring: true,  ci: 0, s0: 5, dur: 5.8 },
      { bx: 0.62, by: 0.88, ax: 0.10, ay: 0.07, fx: 0.17, fy: 0.23, ph: 0.9, size: 0.12, rotSpd: -0.22, depth: 1.0, ring: false, ci: 2, s0: 4, dur: 4.2 },
      { bx: 0.56, by: 0.32, ax: 0.11, ay: 0.09, fx: 0.20, fy: 0.14, ph: 5.1, size: 0.11, rotSpd: 0.26, depth: 0.6, ring: false, ci: 1, s0: 6, dur: 6.1 },
      { bx: 0.92, by: 0.88, ax: 0.06, ay: 0.08, fx: 0.24, fy: 0.18, ph: 1.3, size: 0.11, rotSpd: -0.19, depth: 1.15, ring: true, ci: 3, s0: 3, dur: 4.9 },
      { bx: 0.08, by: 0.24, ax: 0.08, ay: 0.07, fx: 0.15, fy: 0.20, ph: 3.8, size: 0.09, rotSpd: 0.34, depth: 1.3, ring: false, ci: 2, s0: 1, dur: 3.8 }
    ];

    wpState.shapes = specs.map(function (sp, idx) {
      return {
        bx: sp.bx, by: sp.by, ax: sp.ax, ay: sp.ay, fx: sp.fx, fy: sp.fy, ph: sp.ph,
        size: sp.size, rotSpd: sp.rotSpd, rot: idx * 0.7, depth: sp.depth, ring: sp.ring,
        ci: sp.ci, colorTimer: idx * 1.1,
        fromShape: sp.s0,
        toShape: (sp.s0 + 1 + (idx % 3)) % wpState.shapeDefs.length,
        morphT: (idx * 0.19) % 1,
        dur: sp.dur
      };
    });

    wpState.sparkles = [];
    for (var i = 0; i < 14; i++) {
      wpState.sparkles.push({
        bx: 0.08 + ((i * 0.173) % 0.84),
        by: 0.08 + ((i * 0.291) % 0.84),
        ax: 0.03 + (i % 4) * 0.014,
        ay: 0.03 + ((i + 1) % 4) * 0.012,
        fx: 0.25 + (i % 5) * 0.06,
        fy: 0.22 + ((i + 2) % 5) * 0.05,
        ph: i * 1.37,
        size: 3.5 + (i % 4) * 2.2,
        star: i % 2 === 0,
        ci: i % 4,
        twinkleSpd: 1.2 + (i % 4) * 0.35
      });
    }
  }

  function resizeWallpaperCanvas() {
    if (!wpState.canvas || !wpState.ctx) return;
    var w = window.innerWidth;
    var h = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    wpState.width = w;
    wpState.height = h;
    wpState.dpr = dpr;
    wpState.canvas.width = Math.max(1, Math.round(w * dpr));
    wpState.canvas.height = Math.max(1, Math.round(h * dpr));
    wpState.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function advanceShapeMorph(sh) {
    sh.fromShape = sh.toShape;
    var next = (sh.toShape + 1 + Math.floor(Math.random() * 3)) % wpState.shapeDefs.length;
    if (next === sh.fromShape) next = (sh.fromShape + 1) % wpState.shapeDefs.length;
    sh.toShape = next;
    sh.morphT = 0;
  }

  function drawWallpaperFrame(dt) {
    var ctx = wpState.ctx;
    var W = wpState.width;
    var H = wpState.height;
    if (!ctx || !W || !H) return;

    wpState.elapsed += dt;
    var t = wpState.elapsed;

    // Smooth RGB palette interpolation
    var lerpK = 1 - Math.exp(-3.2 * Math.max(dt, 0.001));
    for (var c = 0; c < 4; c++) {
      for (var ch = 0; ch < 3; ch++) {
        wpState.colors[c][ch] += (wpState.targetColors[c][ch] - wpState.colors[c][ch]) * lerpK;
      }
    }

    // Smooth pointer parallax & kinetic impulses
    var pLerp = 1 - Math.exp(-4.2 * Math.max(dt, 0.001));
    wpState.smoothPX += (wpState.pointerX - wpState.smoothPX) * pLerp;
    wpState.smoothPY += (wpState.pointerY - wpState.smoothPY) * pLerp;
    var impDecay = Math.exp(-3.4 * Math.max(dt, 0.001));
    wpState.impX *= impDecay;
    wpState.impY *= impDecay;
    wpState.impScale *= impDecay;

    ctx.clearRect(0, 0, W, H);
    var maxDim = Math.max(W, H);
    var minDim = Math.min(W, H);
    var isDark = wpState.dark;

    // Layer 1: Flowing color aurora mesh glows
    var auroraAlpha = isDark ? 0.24 : 0.30;
    for (var a = 0; a < wpState.auroras.length; a++) {
      var au = wpState.auroras[a];
      var ax = (au.bx + au.ax * Math.sin(t * au.fx + au.ph)) * W + (wpState.smoothPX - 0.5) * 40 + wpState.impX * 0.4;
      var ay = (au.by + au.ay * Math.cos(t * au.fy + au.ph * 1.1)) * H + (wpState.smoothPY - 0.5) * 40 + wpState.impY * 0.4;
      var ar = maxDim * au.r;
      var auSpeed = wpState.isRainbow ? 0.085 : 0.045;
      var auPhase = au.ci + t * auSpeed;
      var col = sampleSmoothPalette(auPhase);
      var colMid = sampleSmoothPalette(auPhase + 0.45);
      var r = col[0] | 0, g = col[1] | 0, b = col[2] | 0;
      var rm = colMid[0] | 0, gm = colMid[1] | 0, bm = colMid[2] | 0;
      var grad = ctx.createRadialGradient(ax, ay, 0, ax, ay, ar);
      grad.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',' + auroraAlpha + ')');
      grad.addColorStop(0.55, 'rgba(' + rm + ',' + gm + ',' + bm + ',' + (auroraAlpha * 0.42) + ')');
      grad.addColorStop(1, 'rgba(' + rm + ',' + gm + ',' + bm + ',0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ax, ay, ar, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layer 2: Morphing Google Material 3 Expressive shapes
    var shapeFillAlpha = isDark ? 0.22 : 0.30;
    var shapeRingAlpha = isDark ? 0.28 : 0.34;
    for (var i = 0; i < wpState.shapes.length; i++) {
      var sh = wpState.shapes[i];
      sh.morphT += dt / sh.dur;
      if (sh.morphT >= 1) {
        sh.morphT = 0;
        advanceShapeMorph(sh);
      }
      sh.colorTimer += dt;
      sh.rot += sh.rotSpd * dt;

      var easeT = quinticSmooth(sh.morphT);
      var bloom = 1 + 0.085 * Math.sin(Math.PI * easeT) + wpState.impScale * 0.09;
      var radius = clamp(maxDim * sh.size, minDim * 0.14, 340) * bloom;

      var sx = (sh.bx + sh.ax * Math.sin(t * sh.fx + sh.ph)) * W +
        (wpState.smoothPX - 0.5) * 62 * sh.depth + wpState.impX * sh.depth;
      var sy = (sh.by + sh.ay * Math.cos(t * sh.fy + sh.ph * 1.15)) * H +
        (wpState.smoothPY - 0.5) * 52 * sh.depth + wpState.impY * sh.depth;

      var fromPts = wpState.shapeDefs[sh.fromShape];
      var toPts = wpState.shapeDefs[sh.toShape];
      var N = fromPts.length;
      var cosR = Math.cos(sh.rot);
      var sinR = Math.sin(sh.rot);
      var pts = new Array(N);
      for (var k = 0; k < N; k++) {
        var lx = fromPts[k][0] + (toPts[k][0] - fromPts[k][0]) * easeT;
        var ly = fromPts[k][1] + (toPts[k][1] - fromPts[k][1]) * easeT;
        pts[k] = [
          sx + (lx * cosR - ly * sinR) * radius,
          sy + (lx * sinR + ly * cosR) * radius
        ];
      }

      var colorSpeed = wpState.isRainbow ? 0.11 : 0.075;
      var cp = sh.ci + sh.colorTimer * colorSpeed;
      var c1 = sampleSmoothPalette(cp);
      var c2 = sampleSmoothPalette(cp + 0.9);
      var sGrad = ctx.createLinearGradient(sx - radius, sy - radius, sx + radius, sy + radius);
      var alpha = sh.ring ? shapeRingAlpha : shapeFillAlpha;
      sGrad.addColorStop(0, 'rgba(' + (c1[0] | 0) + ',' + (c1[1] | 0) + ',' + (c1[2] | 0) + ',' + alpha + ')');
      sGrad.addColorStop(1, 'rgba(' + (c2[0] | 0) + ',' + (c2[1] | 0) + ',' + (c2[2] | 0) + ',' + (alpha * 0.72) + ')');

      traceCubicBezierPolygon(ctx, pts);
      if (sh.ring) {
        ctx.strokeStyle = sGrad;
        ctx.lineWidth = clamp(radius * 0.17, 10, 28);
        ctx.lineJoin = 'round';
        ctx.stroke();
      } else {
        ctx.fillStyle = sGrad;
        ctx.fill();
      }
    }

    // Layer 3: Subtle floating Gemini micro-sparkles & dots
    for (var s = 0; s < wpState.sparkles.length; s++) {
      var sp = wpState.sparkles[s];
      var px = (sp.bx + sp.ax * Math.sin(t * sp.fx + sp.ph)) * W + (wpState.smoothPX - 0.5) * 32;
      var py = (sp.by + sp.ay * Math.cos(t * sp.fy + sp.ph)) * H + (wpState.smoothPY - 0.5) * 28;
      var twinkle = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * sp.twinkleSpd + sp.ph * 2));
      if (isDark) twinkle *= 0.85;
      var sc = sampleSmoothPalette(sp.ci + t * (wpState.isRainbow ? 0.12 : 0.06));
      ctx.fillStyle = 'rgba(' + (sc[0] | 0) + ',' + (sc[1] | 0) + ',' + (sc[2] | 0) + ',' + twinkle.toFixed(3) + ')';
      var sr = sp.size * (0.85 + 0.25 * Math.sin(t * sp.twinkleSpd + sp.ph));
      if (sp.star) {
        var kin = sr * 0.22;
        ctx.beginPath();
        ctx.moveTo(px, py - sr);
        ctx.bezierCurveTo(px, py - kin, px + kin, py, px + sr, py);
        ctx.bezierCurveTo(px + kin, py, px, py + kin, px, py + sr);
        ctx.bezierCurveTo(px, py + kin, px - kin, py, px - sr, py);
        ctx.bezierCurveTo(px - kin, py, px, py - kin, px, py - sr);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, sr * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function startWallpaperLoop() {
    if (!wpState.canvas || wpState.rafId || !wpState.active || document.visibilityState === 'hidden') return;
    if (prefersReducedMotion()) {
      drawWallpaperFrame(0.016);
      return;
    }
    wpState.lastTime = 0;
    function frame(now) {
      if (!wpState.active || document.visibilityState === 'hidden') {
        wpState.rafId = null;
        return;
      }
      var dt = wpState.lastTime ? Math.min((now - wpState.lastTime) / 1000, 0.05) : 0.016;
      wpState.lastTime = now;
      drawWallpaperFrame(dt);
      wpState.rafId = requestAnimationFrame(frame);
    }
    wpState.rafId = requestAnimationFrame(frame);
  }

  function stopWallpaperLoop() {
    if (wpState.rafId) {
      cancelAnimationFrame(wpState.rafId);
      wpState.rafId = null;
    }
  }

  function syncWallpaperTheme(theme) {
    var dark = theme.mode === 'dark';
    wpState.dark = dark;
    wpState.isRainbow = theme.preset === 'google';
    if (theme.preset === 'google') {
      wpState.targetColors = dark
        ? [[102, 157, 246], [242, 139, 130], [253, 214, 99], [129, 201, 149]]
        : [[66, 133, 244], [234, 67, 53], [251, 188, 5], [52, 168, 83]];
    } else {
      var h = typeof theme.h === 'number' ? theme.h : 206;
      wpState.targetColors = dark
        ? [hslToRgb(h, 88, 66), hslToRgb(h - 26, 82, 64), hslToRgb(h + 36, 82, 65), hslToRgb(h + 72, 76, 62)]
        : [hslToRgb(h, 88, 60), hslToRgb(h - 26, 82, 62), hslToRgb(h + 36, 80, 62), hslToRgb(h + 72, 74, 56)];
    }

    var shouldRun = theme.dynamicBg !== false;
    wpState.active = shouldRun;
    if (wpState.pauseTimer) {
      clearTimeout(wpState.pauseTimer);
      wpState.pauseTimer = null;
    }
    if (wpState.canvas) {
      if (shouldRun) {
        startWallpaperLoop();
      } else {
        wpState.pauseTimer = setTimeout(function () {
          if (!wpState.active) stopWallpaperLoop();
        }, 480);
      }
    }
  }

  function pulseWallpaper(kind) {
    if (!wpState.active || prefersReducedMotion() || !wpState.shapes.length) return;
    if (kind === 'tab-down') wpState.impY -= 26;
    else if (kind === 'tab-up') wpState.impY += 26;
    else if (kind === 'slide-next') wpState.impX -= 28;
    else if (kind === 'slide-prev') wpState.impX += 28;
    else if (kind === 'drill-in') wpState.impScale += 1.0;
    else if (kind === 'drill-out') wpState.impScale -= 0.7;
    else if (kind === 'theme') wpState.impScale += 1.1;
  }

  function initLiveWallpaper() {
    var canvas = document.getElementById('googleBgCanvas');
    if (!canvas || !canvas.getContext) return;
    wpState.canvas = canvas;
    wpState.ctx = canvas.getContext('2d');
    buildWallpaperEntities();
    resizeWallpaperCanvas();

    var initTheme = loadTheme();
    syncWallpaperTheme(initTheme);
    // Snap initial colors immediately (no startup wash)
    for (var c = 0; c < 4; c++) {
      wpState.colors[c] = wpState.targetColors[c].slice();
    }
    drawWallpaperFrame(0.016);
    if (wpState.active) startWallpaperLoop();

    window.addEventListener('pointermove', function (e) {
      if (!wpState.active) return;
      wpState.pointerX = e.clientX / Math.max(window.innerWidth, 1);
      wpState.pointerY = e.clientY / Math.max(window.innerHeight, 1);
    }, { passive: true });

    var wpResizeTimer = null;
    window.addEventListener('resize', function () {
      if (wpResizeTimer) clearTimeout(wpResizeTimer);
      wpResizeTimer = setTimeout(function () {
        resizeWallpaperCanvas();
        if (wpState.active && !wpState.rafId) drawWallpaperFrame(0.016);
      }, 120);
    }, { passive: true });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        stopWallpaperLoop();
      } else if (wpState.active) {
        startWallpaperLoop();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initThemeControls();
    initLiveWallpaper();
    initSidebar();
    initOriginCapture();
    var sidebar = document.getElementById('leftSidebar');
    if (sidebar) initMaterialRipple(sidebar);
    initBezierCorners(document, false);

    if (document.getElementById('pageStage')) {
      navigateTo(parseHash(), { animate: false, scrollTop: false });
      window.addEventListener('hashchange', function () {
        navigateTo(parseHash(), { animate: true, scrollTop: true });
      });
      // 空闲时预热项目与笔记详情页，确保点击展开 0 延迟
      var idleWarm = function () {
        PROJECTS_ORDER.concat(NOTES_ORDER).forEach(prefetchRoute);
      };
      if (window.requestIdleCallback) {
        window.requestIdleCallback(idleWarm, { timeout: 1500 });
      } else {
        setTimeout(idleWarm, 600);
      }
    } else {
      initStageWidgets(document);
    }
  });
})();
