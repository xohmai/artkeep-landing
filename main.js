/* Artkeep 落地页交互
   动效原则：每一屏只有一个主动作；视差只出现在 Hero；滚动渐显共用同一条缓动。 */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mqNarrow = window.matchMedia('(max-width: 1040px)');
  const mqTouch = window.matchMedia('(max-width: 900px)');

  const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
  const onFrame = (fn) => {
    let ticking = false;
    return () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        fn();
      });
    };
  };

  /* ---------- 1. 开场动画 ---------- */
  const startOpening = () => {
    if (document.readyState === 'complete') {
      requestAnimationFrame(() => root.classList.add('is-ready'));
    } else {
      window.addEventListener('load', () => requestAnimationFrame(() => root.classList.add('is-ready')), { once: true });
    }
  };
  startOpening();

  /* ---------- 2. 吸顶导航与悬停菜单 ---------- */
  const nav = document.getElementById('nav');
  const navToggle = document.getElementById('nav-toggle');
  const items = Array.from(document.querySelectorAll('.nav__item--has-menu'));

  const setOpen = (item, open) => {
    item.classList.toggle('is-open', open);
    const trigger = item.querySelector('.nav__trigger');
    if (trigger) trigger.setAttribute('aria-expanded', String(open));
  };
  const closeAll = (except) => items.forEach((item) => item !== except && setOpen(item, false));
  const setMenuOpen = (open) => {
    nav.classList.toggle('is-menu-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    if (!open) closeAll();
  };

  items.forEach((item) => {
    const trigger = item.querySelector('.nav__trigger');
    let closeTimer = 0;

    item.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || mqTouch.matches) return;
      clearTimeout(closeTimer);
      closeAll(item);
      setOpen(item, true);
    });
    item.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse' || mqTouch.matches) return;
      closeTimer = window.setTimeout(() => setOpen(item, false), 140);
    });
    trigger.addEventListener('click', () => {
      const open = !item.classList.contains('is-open');
      closeAll(item);
      setOpen(item, open);
    });
    item.addEventListener('focusout', (e) => {
      if (!item.contains(e.relatedTarget)) setOpen(item, false);
    });
    item.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', () => {
        setOpen(item, false);
        if (mqTouch.matches) setMenuOpen(false);
      });
    });
  });

  navToggle.addEventListener('click', () => setMenuOpen(!nav.classList.contains('is-menu-open')));

  document.addEventListener('click', (e) => {
    if (!nav.contains(e.target)) {
      closeAll();
      if (mqTouch.matches) setMenuOpen(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = items.find((item) => item.classList.contains('is-open'));
    if (open) {
      setOpen(open, false);
      open.querySelector('.nav__trigger').focus();
    } else if (nav.classList.contains('is-menu-open')) {
      setMenuOpen(false);
      navToggle.focus();
    }
  });

  /* ---------- 3. 复制命令 ---------- */
  const copyText = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-9999px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  };

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy]');
    if (!btn) return;
    const holder = btn.closest('.code, .cmd');
    const text = btn.dataset.copy || holder?.querySelector('code')?.textContent.trim() || '';
    if (!text) return;
    try {
      await copyText(text);
      const toast = btn.querySelector('.code__toast');
      if (toast) toast.textContent = '已复制';
      btn.classList.add('is-done');
      const plain = btn.classList.contains('mini-btn');
      if (plain) btn.textContent = '已复制';
      window.clearTimeout(btn._timer);
      btn._timer = window.setTimeout(() => {
        btn.classList.remove('is-done');
        if (plain) btn.textContent = '复制';
      }, 1600);
    } catch {
      /* 复制失败时保持原样 */
    }
  });

  /* ---------- 4. 滚动渐显 ---------- */
  const revealEls = Array.from(document.querySelectorAll('[data-reveal]'));
  if (reduceMotion.matches || !('IntersectionObserver' in window)) {
    revealEls.forEach((el) => el.classList.add('is-in'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.08 },
    );
    revealEls.forEach((el) => io.observe(el));
  }

  /* ---------- 5. 滚动驱动：视差、横向画廊、叙事、遮罩 ---------- */
  const hero = document.getElementById('hero');
  const parallaxEls = Array.from(document.querySelectorAll('[data-parallax]'));
  const gallery = document.getElementById('formats');
  const track = gallery?.querySelector('.gallery__track');
  const counter = gallery?.querySelector('.gallery__count b');
  const bar = gallery?.querySelector('.gallery__bar i');
  const steps = Array.from(document.querySelectorAll('.story__step'));
  const panels = Array.from(document.querySelectorAll('.stage__body [data-panel]'));
  const dots = Array.from(document.querySelectorAll('.stage__dots li'));
  const secPanel = document.querySelector('.sec__panel');

  let galleryRange = 0;
  let activeStep = -1;

  // 窄屏或「减少动态效果」时，画廊退回原生横向滑动，不做滚动联动
  const nativeGallery = () => root.classList.contains('js--native-gallery');
  const setCounter = (p) => {
    if (!track) return;
    const total = track.querySelectorAll('.gcard').length;
    const index = Math.min(total, Math.floor(p * (total - 0.001)) + 1);
    if (counter) counter.textContent = String(index).padStart(2, '0');
    if (bar) bar.style.setProperty('--gp', (index / total).toFixed(4));
  };

  const layoutGallery = () => {
    if (!gallery || !track) return;
    const native = nativeGallery();
    if (native) {
      gallery.style.height = '';
      track.style.removeProperty('--gx');
      const max = track.scrollWidth - track.clientWidth;
      setCounter(max > 0 ? track.scrollLeft / max : 0);
      return;
    }
    galleryRange = Math.max(0, track.scrollWidth - track.parentElement.clientWidth);
    gallery.style.height = `${window.innerHeight + galleryRange}px`;
    updateGallery();
  };

  const updateGallery = () => {
    if (!gallery || !track || nativeGallery()) return;
    const rect = gallery.getBoundingClientRect();
    const p = galleryRange > 0 ? clamp(-rect.top / galleryRange) : 0;
    track.style.setProperty('--gx', (p * galleryRange).toFixed(2));
    setCounter(p);
  };

  const setStep = (index) => {
    if (index === activeStep || index < 0) return;
    activeStep = index;
    steps.forEach((step, i) => step.classList.toggle('is-active', i === index));
    panels.forEach((panel, i) => {
      const on = i === index;
      panel.classList.toggle('is-active', on);
      if (on) panel.removeAttribute('inert');
      else panel.setAttribute('inert', '');
    });
    dots.forEach((dot, i) => dot.classList.toggle('is-active', i === index));
  };

  const updateStory = () => {
    if (!steps.length || mqNarrow.matches) return;
    const mid = window.innerHeight * 0.5;
    let best = 0;
    let bestDist = Infinity;
    steps.forEach((step, i) => {
      const r = step.getBoundingClientRect();
      const dist = Math.abs((r.top + r.bottom) / 2 - mid);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    setStep(best);
  };

  const updateMask = () => {
    if (!secPanel) return;
    const r = secPanel.getBoundingClientRect();
    const vh = window.innerHeight;
    const p = reduceMotion.matches ? 1 : clamp((vh * 0.82 - r.top) / (vh * 0.5));
    secPanel.style.setProperty('--p', p.toFixed(4));
    secPanel.style.setProperty('--tp', clamp((p - 0.35) / 0.5).toFixed(4));
  };

  const updateParallax = () => {
    if (!hero || reduceMotion.matches) return;
    const y = window.scrollY;
    if (y > window.innerHeight * 1.3) return;
    parallaxEls.forEach((el) => {
      const factor = parseFloat(el.dataset.parallax) || 0;
      el.style.setProperty('--py', (y * factor).toFixed(2) + 'px');
    });
  };

  const updateAll = onFrame(() => {
    const y = window.scrollY;
    nav.classList.toggle('is-scrolled', y > 12);
    updateParallax();
    updateGallery();
    updateStory();
    updateMask();
  });
  window.addEventListener('scroll', updateAll, { passive: true });
  window.addEventListener(
    'resize',
    onFrame(() => {
      layoutGallery();
      updateStory();
      updateMask();
    }),
  );
  const syncNativeGallery = () => {
    root.classList.toggle('js--native-gallery', mqTouch.matches || reduceMotion.matches);
    layoutGallery();
  };
  reduceMotion.addEventListener('change', syncNativeGallery);
  mqTouch.addEventListener('change', syncNativeGallery);
  track?.addEventListener(
    'scroll',
    onFrame(() => {
      if (!nativeGallery()) return;
      const max = track.scrollWidth - track.clientWidth;
      setCounter(max > 0 ? track.scrollLeft / max : 0);
    }),
    { passive: true },
  );

  /* 窄屏：把叙事面板放进对应步骤下方 */
  steps.forEach((step, i) => {
    const slot = step.querySelector('.story__slot');
    const panel = panels[i];
    if (!slot || !panel) return;
    const clone = panel.cloneNode(true);
    clone.removeAttribute('inert');
    clone.removeAttribute('data-panel');
    clone.classList.remove('is-active');
    clone.classList.add('spanel--inline');
    slot.appendChild(clone);
  });

  layoutGallery();
  updateAll();
})();
