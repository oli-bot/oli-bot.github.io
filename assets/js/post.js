// ===== 文章页脚本：目录生成 / 返回顶部 / 社交分享 =====
(function() {
  'use strict';

  // ===== 1. 自动生成目录 + 返回顶部 =====
  document.addEventListener('DOMContentLoaded', function() {
    const postContent = document.querySelector('.post-content');
    const tocContent = document.querySelector('.toc-content');

    // 移动端默认收起目录，避免强占首屏；用户点开时仍可查看
    const tocEl = document.getElementById('toc');
    if (tocEl && window.matchMedia('(max-width: 1024px)').matches) {
      tocEl.removeAttribute('open');
    }

    if (postContent && tocContent) {
      const headings = postContent.querySelectorAll('h2, h3');
      if (headings.length > 0) {
        const ul = document.createElement('ul');
        headings.forEach((heading, index) => {
          let id = heading.id;
          if (!id) {
            const base = 'heading-' + index;
            id = base;
            for (let suffix = 1; document.getElementById(id); suffix++) {
              id = base + '-' + suffix;
            }
            heading.id = id;
          }

          const li = document.createElement('li');
          li.className = heading.tagName.toLowerCase();

          const a = document.createElement('a');
          a.href = '#' + encodeURIComponent(id);
          a.textContent = heading.textContent;

          li.appendChild(a);
          ul.appendChild(li);
        });
        tocContent.appendChild(ul);
      } else {
        document.getElementById('toc').style.display = 'none';
      }
    }

    // 返回顶部按钮
    const backToTop = document.getElementById('back-to-top');

    window.addEventListener('scroll', function() {
      if (window.scrollY > 300) {
        backToTop.classList.add('show');
      } else {
        backToTop.classList.remove('show');
      }
    });

    backToTop.addEventListener('click', function() {
      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    });
  });

  // ===== 2. 社交分享 =====
  function copyArticleLink(button) {
    const url = window.location.href;
    const original = button.textContent;
    button.setAttribute('aria-live', 'polite');
    navigator.clipboard.writeText(url).then(() => {
      button.textContent = '[已复制]';
    }).catch(() => {
      button.textContent = '[复制失败]';
    }).finally(() => {
      setTimeout(() => { button.textContent = original; }, 2000);
    });
  }

  function showQRCode(trigger) {
    const url = window.location.href;
    // 使用 goqr.me API（国内可访问备选：草料二维码 API）
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url)}`;

    const modal = document.createElement('div');
    modal.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0,0,0,0.8);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10001;
      cursor: pointer;
    `;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', '微信扫码分享');
    modal.setAttribute('tabindex', '-1');

    const img = document.createElement('img');
    img.src = qrUrl;
    img.alt = '二维码';
    img.style.marginBottom = '15px';

    const fallback = document.createElement('p');
    fallback.style.margin = '0';
    fallback.style.color = '#333';
    fallback.textContent = '微信扫码阅读';
    img.onerror = function() {
      img.style.display = 'none';
      fallback.textContent = '二维码加载失败，请复制链接：' + url;
    };

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', '关闭二维码弹窗');
    closeBtn.style.cssText = 'position:absolute;top:8px;right:12px;border:0;background:transparent;color:#333;font-size:24px;line-height:1;cursor:pointer;padding:4px;';

    const inner = document.createElement('div');
    inner.style.cssText = 'position:relative;background:white;padding:30px;border-radius:12px;text-align:center;max-width:min(90vw,420px);overflow-wrap:anywhere;';
    inner.appendChild(closeBtn);
    inner.appendChild(img);
    inner.appendChild(fallback);
    modal.appendChild(inner);

    let releaseTrap = null;
    function closeModal() {
      if (releaseTrap) releaseTrap();
      modal.remove();
      document.removeEventListener('keydown', onKey);
      if (trigger && trigger.focus) trigger.focus();
    }
    function onKey(e) {
      if (e.key === 'Escape') closeModal();
    }
    closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', function(e) {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(modal);
    releaseTrap = window.BlogA11y ? window.BlogA11y.trapFocus(modal) : null;
    modal.focus();
  }

  // 分享按钮事件绑定（post.html 已去掉内联 onclick，改由 id 统一绑定）
  document.addEventListener('DOMContentLoaded', function() {
    const copyBtn = document.getElementById('share-copy-link');
    if (copyBtn) copyBtn.addEventListener('click', function() { copyArticleLink(copyBtn); });
    const qrBtn = document.getElementById('share-qrcode');
    if (qrBtn) qrBtn.addEventListener('click', function() { showQRCode(qrBtn); });
  });

  // 图片 / 流程图灯箱：点击或 Enter/Space 放大，Esc、关闭按钮或点击遮罩关闭
  document.addEventListener('DOMContentLoaded', function() {
    const content = document.querySelector('.post-content');
    if (!content) return;
    let overlay = null;
    let lastFocus = null;
    let releaseTrap = null;

    function onKey(e) {
      if (e.key === 'Escape') closeLightbox();
    }

    function closeLightbox() {
      if (!overlay) return;
      if (releaseTrap) {
        releaseTrap();
        releaseTrap = null;
      }
      overlay.remove();
      overlay = null;
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    function openLightbox(node, captionText) {
      closeLightbox();
      lastFocus = document.activeElement;
      overlay = document.createElement('div');
      overlay.className = 'lightbox';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', captionText ? '图片放大：' + captionText : '图片放大');
      overlay.setAttribute('tabindex', '-1');

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'lightbox-close-btn';
      closeBtn.textContent = '×';
      closeBtn.setAttribute('aria-label', '关闭图片放大');
      closeBtn.addEventListener('click', closeLightbox);
      overlay.appendChild(closeBtn);

      const clone = node.cloneNode(true);
      clone.removeAttribute('tabindex');
      clone.removeAttribute('role');
      clone.removeAttribute('aria-label');
      if (clone.tagName === 'IMG') {
        // 放大时必须加载原图，不能继续受响应式 srcset 限制在小图档位。
        clone.src = node.getAttribute('data-full') || node.currentSrc || node.src;
        clone.removeAttribute('srcset');
        clone.removeAttribute('sizes');
        clone.removeAttribute('fetchpriority');
        clone.removeAttribute('loading');
        clone.removeAttribute('width');
        clone.removeAttribute('height');
      }
      if (clone.tagName === 'svg') {
        clone.removeAttribute('aria-hidden');
        clone.setAttribute('role', 'img');
        clone.setAttribute('aria-label', captionText || '流程图');
        clone.style.width = '92vw';
        clone.style.height = 'auto';
        clone.style.maxWidth = '94vw';
        clone.style.maxHeight = '88vh';
      }
      overlay.appendChild(clone);
      if (captionText) {
        const cap = document.createElement('div');
        cap.className = 'lightbox-caption';
        cap.textContent = captionText;
        overlay.appendChild(cap);
      }
      overlay.addEventListener('click', function(e) {
        if (e.target === overlay) closeLightbox();
      });
      document.body.appendChild(overlay);
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', onKey);
      releaseTrap = window.BlogA11y ? window.BlogA11y.trapFocus(overlay) : null;
      overlay.focus();
    }

    function activateOnKey(e, open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        open();
      }
    }

    content.querySelectorAll('img').forEach(function(img) {
      if (img.closest('a')) return;
      const alt = img.getAttribute('alt');
      img.setAttribute('tabindex', '0');
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', alt ? '放大图片：' + alt : '放大图片');
      img.addEventListener('click', function() { openLightbox(img, alt); });
      img.addEventListener('keydown', function(e) {
        activateOnKey(e, function() { openLightbox(img, alt); });
      });
    });

    content.querySelectorAll('.diagram-figure').forEach(function(box) {
      const label = box.getAttribute('aria-label') || '流程图';
      box.setAttribute('tabindex', '0');
      box.setAttribute('role', 'button');
      box.setAttribute('aria-label', '放大' + label);
      function open() {
        const svg = box.querySelector('svg');
        if (svg) openLightbox(svg, label);
      }
      box.addEventListener('click', open);
      box.addEventListener('keydown', function(e) { activateOnKey(e, open); });
    });
  });
})();
