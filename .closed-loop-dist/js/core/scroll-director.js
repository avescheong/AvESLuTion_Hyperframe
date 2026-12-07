/**
 * Multi-Act Scroll Director (tracks active act link and header scroll separation)
 */
export function createScrollDirector(navEl, sections) {
  const links = navEl ? Array.from(navEl.querySelectorAll('[data-hf-nav-target]')) : [];

  function sync() {
    const y = window.scrollY || window.pageYOffset || 0;
    if (navEl) {
      navEl.classList.toggle('is-scrolled', y > 24);
    }
    if (!sections || !sections.length) return;
    const vh = window.innerHeight || 900;
    let activeId = sections[0].getAttribute('data-hf-id');
    for (const sec of sections) {
      const rect = sec.getBoundingClientRect();
      if (rect.top <= vh * 0.42 && rect.bottom >= vh * 0.18) {
        activeId = sec.getAttribute('data-hf-id');
      }
    }
    links.forEach((lnk) => {
      lnk.classList.toggle('is-active', lnk.getAttribute('data-hf-nav-target') === activeId);
    });
  }

  const onNavClick = (e) => {
    const link = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!link) return;
    const targetId = (link.getAttribute('href') || '').slice(1);
    if (!targetId) return;
    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      e.preventDefault();
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (navEl) navEl.addEventListener('click', onNavClick);
  window.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync, { passive: true });
  sync();

  return {
    sync,
    destroy() {
      if (navEl) navEl.removeEventListener('click', onNavClick);
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    }
  };
}
