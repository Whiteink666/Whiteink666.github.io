/* ==========================================================================
   🐾白墨🐾Whiteink🐾丨白墨(Whiteink)工作室
   Material 3 (Material You) 公共交互脚本：
   Monet 动态取色 / 深浅模式 / 三端左侧导航 / M3 涟漪反馈 / 代码复制 / 实况窗预览
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'whiteink_theme';
  var DEFAULT_THEME = { h: 206, s: 88, l: 52, mode: 'light' };

  var PRESET_NAMES = {
    206: '淡蓝',
    188: '冰川青',
    248: '晴空紫',
    338: '樱花粉',
    156: '薄荷绿',
    28: '琥珀橙'
  };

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

    var swatches = document.querySelectorAll('.swatch-btn');
    swatches.forEach(function (btn) {
      var h = Number(btn.getAttribute('data-h'));
      btn.classList.toggle('is-active', h === theme.h);
    });
  }

  function initThemeControls() {
    var current = loadTheme();
    applyTheme(current);

    var swatches = document.querySelectorAll('.swatch-btn');
    swatches.forEach(function (btn) {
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

  function initSidebar() {
    var toggleBtn = document.getElementById('sidebarToggle');
    var scrim = document.getElementById('sidebarScrim');
    var tabletBtn = document.getElementById('tabletExpandBtn');
    var sidebar = document.getElementById('leftSidebar');

    function setMobileOpen(open) {
      document.body.classList.toggle('mobile-sidebar-open', open);
      if (scrim) scrim.classList.toggle('is-open', open);
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        var isOpen = document.body.classList.contains('mobile-sidebar-open');
        setMobileOpen(!isOpen);
      });
    }

    if (scrim) {
      scrim.addEventListener('click', function () {
        setMobileOpen(false);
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
          setMobileOpen(false);
        });
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        document.body.classList.remove('tablet-sidebar-expanded');
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth >= 768) {
        setMobileOpen(false);
      }
    });
  }

  // Material 3 按压涟漪效果
  function initMaterialRipple() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    document.querySelectorAll('.glass-btn, .nav-item').forEach(function (el) {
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

  // 笔记页分类筛选
  function initNoteFilters() {
    var filterButtons = document.querySelectorAll('[data-note-filter]');
    var noteCards = document.querySelectorAll('[data-note-category]');
    if (!filterButtons.length || !noteCards.length) return;

    filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-note-filter');
        filterButtons.forEach(function (item) {
          item.classList.toggle('is-active', item === btn);
        });
        noteCards.forEach(function (card) {
          var cat = card.getAttribute('data-note-category');
          var visible = target === 'all' || cat === target;
          card.style.display = visible ? '' : 'none';
        });
      });
    });
  }

  // 代码块一键复制
  function initCopyButtons() {
    document.querySelectorAll('.copy-code-btn').forEach(function (btn) {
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

  // 安卓实况窗交互式胶囊预览
  function initCapsuleDemo() {
    var titleInput = document.getElementById('capsuleTitleInput');
    var subInput = document.getElementById('capsuleSubInput');
    var pillTitle = document.getElementById('capsulePillTitle');
    var pillSub = document.getElementById('capsulePillSub');
    var expTitle = document.getElementById('capsuleExpandedTitle');
    var expBody = document.getElementById('capsuleExpandedBody');
    var pillBtn = document.getElementById('liveCapsuleBtn');
    var expCard = document.getElementById('capsuleExpandedCard');

    if (!titleInput || !subInput) return;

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
        var hidden = expCard.hasAttribute('hidden');
        if (hidden) {
          expCard.removeAttribute('hidden');
        } else {
          expCard.setAttribute('hidden', '');
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initThemeControls();
    initSidebar();
    initMaterialRipple();
    initNoteFilters();
    initCopyButtons();
    initCapsuleDemo();
  });
})();
