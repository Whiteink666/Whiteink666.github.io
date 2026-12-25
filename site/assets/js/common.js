/* ==========================================================================
   🐾白墨🐾Whiteink🐾丨白墨(Whiteink)工作室
   单页壳 + 右侧动态拉取内容 + Material 3 动画路由脚本
   - 左侧导航栏与动态取色面板常驻不刷新
   - 4 个主页面（首页 / 项目 / 笔记 / 关于）内置于 index.html 的 <template>
   - 项目详情页 / 笔记详情页通过 fetch() + DOMParser 动态拉取并缓存
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'whiteink_theme';
  var DEFAULT_THEME = { h: 206, s: 88, l: 52, mode: 'light' };
  var BUILTIN_VIEWS = { home: true, projects: true, notes: true, about: true };
  var DETAIL_PATH_RE = /^(projects|notes)\/[a-z0-9-]+\.html$/;
  var LEAVE_MS = 140;

  var PRESET_NAMES = {
    206: '淡蓝',
    188: '冰川青',
    248: '晴空紫',
    338: '樱花粉',
    156: '薄荷绿',
    28: '琥珀橙'
  };

  var pageCache = new Map();
  var navToken = 0;

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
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

  function initThemeControls() {
    var current = loadTheme();
    applyTheme(current);

    document.querySelectorAll('.swatch-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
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
        current.mode = current.mode === 'dark' ? 'light' : 'dark';
        applyTheme(current);
        saveTheme(current);
      });
    }

    var resetBtn = document.getElementById('resetThemeBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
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
        document.body.classList.remove('tablet-sidebar-expanded');
      });
    }

    if (tabletBtn) {
      tabletBtn.addEventListener('click', function () {
        document.body.classList.toggle('tablet-sidebar-expanded');
      });
    }

    if (sidebar) {
      sidebar.querySelectorAll('.nav-item').forEach(function (link) {
        link.addEventListener('click', function () {
          setMobileDrawerOpen(false);
        });
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        setMobileDrawerOpen(false);
        document.body.classList.remove('tablet-sidebar-expanded');
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth >= 768) {
        setMobileDrawerOpen(false);
      }
    });
  }

  // Material 3 按压涟漪效果（按容器绑定，避免动态内容切换后失效）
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

  function initNoteFilters(scope) {
    var root = scope || document;
    var filterButtons = root.querySelectorAll('[data-note-filter]');
    var noteCards = root.querySelectorAll('[data-note-category]');
    if (!filterButtons.length || !noteCards.length) return;

    filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-note-filter');
        filterButtons.forEach(function (item) {
          item.classList.toggle('is-active', item === btn);
        });
        noteCards.forEach(function (card) {
          var cat = card.getAttribute('data-note-category');
          card.style.display = (target === 'all' || cat === target) ? '' : 'none';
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
    var expCard = root.querySelector('#capsuleExpandedCard');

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

    if (pillBtn && expCard) {
      pillBtn.addEventListener('click', function () {
        if (expCard.hasAttribute('hidden')) {
          expCard.removeAttribute('hidden');
        } else {
          expCard.setAttribute('hidden', '');
        }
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
  // 单页哈希路由 + 右侧动态拉取（Built-in <template> + fetch() 详情碎片）
  // ==========================================================================
  function parseHash() {
    var raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
    if (!raw || raw === 'index.html' || raw === 'home') return 'home';
    if (BUILTIN_VIEWS[raw]) return raw;
    if (raw === 'about.html') return 'about';
    if (raw === 'projects/index.html') return 'projects';
    if (raw === 'notes/index.html') return 'notes';
    return raw;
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
    if (BUILTIN_VIEWS[route]) {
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

  function updateSidebarActive(navKey) {
    document.querySelectorAll('.side-nav .nav-item').forEach(function (item) {
      var isActive = item.getAttribute('data-nav') === navKey;
      item.classList.toggle('active', isActive);
      if (isActive) {
        item.setAttribute('aria-current', 'page');
      } else {
        item.removeAttribute('aria-current');
      }
    });
  }

  function waitMs(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function navigateTo(route, options) {
    var stageEl = document.getElementById('pageStage');
    if (!stageEl) return;

    var animate = Boolean(options && options.animate) && !prefersReducedMotion();
    var token = ++navToken;

    // 先更新左侧高亮态，提升点击响应速度
    var previewNav = BUILTIN_VIEWS[route]
      ? route
      : route.indexOf('projects/') === 0
        ? 'projects'
        : route.indexOf('notes/') === 0
          ? 'notes'
          : '';
    updateSidebarActive(previewNav);
    setMobileDrawerOpen(false);

    var fetchPromise = loadRouteData(route);
    var leavePromise = animate ? (
      stageEl.classList.remove('is-entering'),
      stageEl.classList.add('is-leaving'),
      waitMs(LEAVE_MS)
    ) : Promise.resolve();

    var isColdDetail = !BUILTIN_VIEWS[route] && DETAIL_PATH_RE.test(route) && !pageCache.has(route);
    var loadingTimer = null;
    if (isColdDetail) {
      loadingTimer = setTimeout(function () {
        if (token !== navToken) return;
        stageEl.innerHTML =
          '<div class="glass-card stage-loading-card">' +
            '<div class="stage-spinner" aria-hidden="true"></div>' +
            '<span>正在加载页面内容…</span>' +
          '</div>';
      }, animate ? LEAVE_MS + 60 : 120);
    }

    Promise.all([fetchPromise, leavePromise]).then(function (results) {
      if (loadingTimer) clearTimeout(loadingTimer);
      if (token !== navToken) return;

      var data = results[0];
      stageEl.innerHTML = data.html;
      stageEl.setAttribute('data-current-route', route);
      document.title = data.title;
      updateSidebarActive(data.nav);
      initStageWidgets(stageEl);

      if (animate) {
        stageEl.classList.remove('is-leaving');
        void stageEl.offsetWidth;
        stageEl.classList.add('is-entering');
      } else {
        stageEl.classList.remove('is-leaving');
      }

      if (options && options.scrollTop !== false) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initThemeControls();
    initSidebar();
    var sidebar = document.getElementById('leftSidebar');
    if (sidebar) initMaterialRipple(sidebar);

    // 若存在 #pageStage，则启用单页壳 + 动态路由；否则退回普通页面交互
    if (document.getElementById('pageStage')) {
      navigateTo(parseHash(), { animate: false, scrollTop: false });
      window.addEventListener('hashchange', function () {
        navigateTo(parseHash(), { animate: true, scrollTop: true });
      });
    } else {
      initStageWidgets(document);
    }
  });
})();
