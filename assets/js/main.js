// ===== 站点通用脚本：阅读进度 / 代码复制 / 图片灯箱 / 目录高亮 / 主题切换 / 提示块 =====
(function() {
  'use strict';

  // ===== 0. 共享焦点陷阱（风格面板 / 灯箱 / 二维码弹窗共用） =====
  function trapFocus(container) {
    function onKeydown(e) {
      if (e.key !== 'Tab') return;
      const focusable = Array.from(container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter(el => el.getClientRects().length > 0 || el === document.activeElement);
      if (focusable.length === 0) {
        e.preventDefault();
        container.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (document.activeElement === container || !container.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    container.addEventListener('keydown', onKeydown);
    return function releaseTrap() {
      container.removeEventListener('keydown', onKeydown);
    };
  }
  window.BlogA11y = { trapFocus: trapFocus };

  // ===== 1. 阅读进度条 =====
  const progressBar = document.getElementById('reading-progress-bar');

  function updateReadingProgress() {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = (scrollTop / docHeight) * 100;
    progressBar.style.width = progress + '%';
  }

  window.addEventListener('scroll', updateReadingProgress);
  updateReadingProgress();

  // ===== 1.5 移动端悬浮按钮：向下滚动隐藏、向上滚动恢复（避免遮挡内容） =====
  let lastScrollY = window.scrollY;
  let scrollTicking = false;

  function updateFloatButtons() {
    const y = window.scrollY;
    const delta = y - lastScrollY;
    lastScrollY = y;
    // 向下滚动超过 8px 且非页面顶部 → 隐藏；向上滚动或回到顶部 → 显示
    if (delta > 8 && y > 80) {
      document.body.classList.add('scrolling-down');
    } else if (delta < -8 || y <= 80) {
      document.body.classList.remove('scrolling-down');
    }
    scrollTicking = false;
  }

  window.addEventListener('scroll', () => {
    if (!scrollTicking) {
      window.requestAnimationFrame(updateFloatButtons);
      scrollTicking = true;
    }
  }, { passive: true });

  // ===== 2. 代码复制按钮 =====
  document.querySelectorAll('.post-content pre').forEach(pre => {
    // 从 Rouge 的 code class 推断语言，供代码块标题栏显示
    const codeEl = pre.querySelector('code');
    const langClass = codeEl && codeEl.className && codeEl.className.match(/language-([\w+-]+)/);
    if (langClass) {
      pre.setAttribute('data-lang', langClass[1].toLowerCase());
    } else if (!pre.hasAttribute('data-lang')) {
      pre.setAttribute('data-lang', 'sh');
    }

    const btn = document.createElement('button');
    btn.className = 'copy-code-btn';
    btn.textContent = '复制';

    btn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent || pre.textContent;

      try {
        await navigator.clipboard.writeText(code);
        btn.textContent = '已复制!';
        btn.classList.add('copied');

        setTimeout(() => {
          btn.textContent = '复制';
          btn.classList.remove('copied');
        }, 2000);
      } catch (err) {
        btn.textContent = '复制失败';
        setTimeout(() => btn.textContent = '复制', 2000);
      }
    });

    pre.appendChild(btn);
  });

  // ===== 3. 图片懒加载（灯箱由文章页的 post.js 统一管理，main.js 只负责设置懒加载属性） =====
  // 注：post.js 已为 .post-content img 绑定了完整的灯箱（支持流程图 SVG、图注、Esc）；
  //     #image-lightbox 容器保留仅作备用，避免两套灯箱同时弹出造成遮罩重叠。
  document.querySelectorAll('.post-content img').forEach(img => {
    // 首图已声明 fetchpriority=high，不能再被强制懒加载抵消优先级。
    if (img.getAttribute('fetchpriority') !== 'high') img.loading = 'lazy';
    img.decoding = 'async';
  });

  // ===== 4. 目录高亮跟随 =====
  // post.js 在 DOMContentLoaded 中动态构建 .toc-content 的 <a>，
  // 因此必须同样推迟到 DOMContentLoaded 后才能查到这些链接。
  document.addEventListener('DOMContentLoaded', function() {
    const tocLinks = document.querySelectorAll('.toc-content a');
    const headings = document.querySelectorAll('.post-content h2, .post-content h3');

    if (tocLinks.length > 0 && headings.length > 0) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute('id');
            tocLinks.forEach(link => {
              link.classList.remove('active');
              if (link.getAttribute('href') === '#' + encodeURIComponent(id)) {
                link.classList.add('active');
              }
            });
          }
        });
      }, { rootMargin: '0px 0px -60% 0px', threshold: 0 });

      headings.forEach(heading => observer.observe(heading));
    }
  });

  // ===== 5. 主题切换 =====
  const themeToggle = document.getElementById('theme-toggle');
  const html = document.documentElement;

  const savedTheme = localStorage.getItem('theme');
  if (savedTheme) {
    html.setAttribute('data-theme', savedTheme);
  }

  // 5.2 Giscus 评论主题跟随切换
  function setGiscusTheme() {
    const iframe = document.querySelector('iframe.giscus-frame');
    if (!iframe) return;
    iframe.contentWindow.postMessage({
      giscus: { setConfig: { theme: html.getAttribute('data-theme') !== 'light' ? 'dark' : 'light' } }
    }, 'https://giscus.app');
  }

  // giscus iframe 就绪前发送的消息会被丢弃：等它首次回信后再应用主题
  let giscusPending = true;
  window.addEventListener('message', e => {
    if (e.origin === 'https://giscus.app' && e.data && e.data.giscus) {
      if (giscusPending) {
        giscusPending = false;
        setGiscusTheme();
      }
    }
  });

  themeToggle.addEventListener('click', function() {
    const currentTheme = html.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

    html.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    giscusPending = true;
    setGiscusTheme();
  });

  // ===== 6. GitHub 风格提示块（> [!NOTE] / [!TIP] / [!WARNING] 等） =====
  document.querySelectorAll('.post-content blockquote').forEach(bq => {
    const firstP = bq.querySelector('p:first-child');
    if (!firstP) return;
    const match = firstP.textContent.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i);
    if (!match) return;
    bq.classList.add('callout', 'callout-' + match[1].toLowerCase());
    firstP.innerHTML = firstP.innerHTML.replace(/^\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i, '');
  });
})();
