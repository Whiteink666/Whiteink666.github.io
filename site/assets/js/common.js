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
  var DEFAULT_THEME = { h: 206, s: 88, l: 52, mode: 'light' };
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
  var ANIM_CLEANUP_MS = 520;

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
        mode: parsed.mode === 'dark' ? 'dark' : 'light'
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

    var slider = document.getElementById('accentHueSlider');
    if (slider) slider.value = String(theme.h);

    var readout = document.getElementById('hueReadout');
    if (readout) {
      var label = PRESET_NAMES[theme.h] || '自定义';
      readout.textContent = label + ' · ' + theme.h + '°';
    }

    document.querySelectorAll('.swatch-btn').forEach(function (btn) {
      var h = Number(btn.getAttribute('data-h'));
      btn.classList.toggle('is-active', h === theme.h);
    });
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
        current.h = Number(btn.getAttribute('data-h'));
        current.s = Number(btn.getAttribute('data-s'));
        current.l = Number(btn.getAttribute('data-l'));
        applyTheme(current);
        saveTheme(current);
      });
    });

    var slider = document.getElementById('accentHueSlider');
    if (slider) {
      slider.addEventListener('input', function () {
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
      });
    }

    var resetBtn = document.getElementById('resetThemeBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        triggerThemeTransition();
        current = Object.assign({}, DEFAULT_THEME);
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

  function setTabletDrawerOpen(open) {
    var scrim = document.getElementById('sidebarScrim');
    var tabletBtn = document.getElementById('tabletExpandBtn');
    document.body.classList.toggle('tablet-sidebar-expanded', open);
    if (scrim && !document.body.classList.contains('mobile-sidebar-open')) {
      scrim.classList.toggle('is-open', open);
    }
    if (tabletBtn) tabletBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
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

        function markCopied() {
          btn.textContent = '已复制 ✓';
          btn.classList.add('is-copied');
          setTimeout(function () {
            btn.textContent = '复制';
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

  function initStageWidgets(stageEl) {
    initMaterialRipple(stageEl);
    initNoteFilters(stageEl);
    initCopyButtons(stageEl);
    initCapsuleDemo(stageEl);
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

      // 写入新内容并绑定交互
      stageEl.innerHTML = data.html;
      stageEl.setAttribute('data-current-route', route);
      document.title = data.title;
      currentRoute = route;
      updateSidebarActive(data.nav, !fromRoute);
      initStageWidgets(stageEl);

      if (animate || (options && options.scrollTop !== false)) {
        scrollInstant(targetScrollY);
      }

      if (animate) {
        // 先更新溯源坐标变量，再同帧给退出层与进场层挂上动画类
        if (transType === 'drill-in') {
          applyOriginVars(viewport, clickOrigin || findSourceCardRect(exitFrame, route));
        } else if (transType === 'drill-out') {
          var backRect = findSourceCardRect(stageEl, fromRoute) || clickOrigin;
          applyOriginVars(viewport, backRect);
        }

        void viewport.offsetWidth;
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

  document.addEventListener('DOMContentLoaded', function () {
    initThemeControls();
    initSidebar();
    initOriginCapture();
    var sidebar = document.getElementById('leftSidebar');
    if (sidebar) initMaterialRipple(sidebar);

    if (document.getElementById('pageStage')) {
      navigateTo(parseHash(), { animate: false, scrollTop: false });
      window.addEventListener('hashchange', function () {
        navigateTo(parseHash(), { animate: true, scrollTop: true });
      });
      // 空闲时预热两个主项目详情页，确保点击展开 0 延迟
      var idleWarm = function () {
        PROJECTS_ORDER.forEach(prefetchRoute);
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
