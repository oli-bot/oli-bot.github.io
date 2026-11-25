---
layout: default
title: 关于
permalink: /about/
---

<div class="about-page">
  <section class="about-hero">
    <div class="about-avatar" aria-hidden="true">&gt;_</div>
    <div>
      <h1 class="about-name">oli-bot</h1>
      <p class="about-role">后端开发工程师 · 热爱技术与系统架构</p>
      <div class="about-facts">
        <span>Go / Python / Java</span>
        <span>PostgreSQL / Redis</span>
        <span>Docker / Kubernetes</span>
        <span>Asia/Shanghai</span>
      </div>
    </div>
  </section>

  <section class="about-terminal" id="terminal">
    <div class="term-titlebar">
      <span class="t-dot red"></span>
      <span class="t-dot yellow"></span>
      <span class="t-dot green"></span>
      <span class="term-title">oli-bot@dev: ~/about — zsh</span>
      <button class="term-replay" id="term-replay" type="button" title="重播终端动画">↻ 重播</button>
    </div>
    <div class="term-body" id="term-body" aria-label="终端风格的自我介绍"></div>
  </section>

  <section class="about-section">
    <h2 class="about-sec-title"><span class="sec-prompt">$</span> ls ~/skills</h2>
    <div class="skill-grid">
      {% for cat in site.data.about.skills %}
      <div class="skill-cat">
        <h3>{{ cat.category }}</h3>
        {% for skill in cat.items %}
        <div class="skill-row">
          <span class="skill-name">{{ skill.name }}</span>
          <span class="skill-level">{{ skill.level }}</span>
          <span class="skill-bar" style="--w:{{ skill.level }}%"><span class="skill-fill"></span></span>
        </div>
        {% endfor %}
      </div>
      {% endfor %}
    </div>
  </section>

  <section class="about-section">
    <h2 class="about-sec-title"><span class="sec-prompt">$</span> cat ~/hobbies.txt</h2>
    <div class="hobby-chips">
      {% for hobby in site.data.about.hobbies %}<span class="hobby-chip">{{ hobby }}</span>{% endfor %}
    </div>
  </section>

  <section class="about-section">
    <h2 class="about-sec-title"><span class="sec-prompt">$</span> ./contact.sh</h2>
    <div class="social-links">
      {% for link in site.data.about.socials %}
      <a href="{% if link.absolute %}{{ link.url | absolute_url }}{% else %}{{ link.url }}{% endif %}" class="social-link"{% if link.external %} target="_blank" rel="noopener noreferrer"{% endif %}>
        <span class="social-icon">{{ link.label }}</span>
        <span class="social-name">{{ link.name }}</span>
        <span class="social-arrow" aria-hidden="true">→</span>
      </a>
      {% endfor %}
    </div>
    <ul class="contact-list">
      <li><span class="contact-prompt">&gt;_</span> 在博客文章下留言</li>
      <li><span class="contact-prompt">&gt;_</span> 在 <a href="https://github.com/oli-bot">GitHub</a> 上提 Issue 或 PR</li>
    </ul>
  </section>
</div>

<script>
(function() {
  var term = document.getElementById('term-body');
  var win = document.getElementById('terminal');
  var timers = [];
  var running = false;

  var SCRIPT = [
    { t: 'out', s: 'last login: ' + new Date().toLocaleString('zh-CN') + ' on tty001' },
    { t: 'sep' },
    { t: 'cmd', s: 'whoami' },
    { t: 'out', s: 'oli-bot' },
    { t: 'out', s: '热爱技术的开发者，专注后端开发与系统架构设计' },
    { t: 'sep' },
    { t: 'cmd', s: 'cat ~/skills.txt' },
    { t: 'out', s: 'Languages: Go · Python · Java · C# · Node.js' },
    { t: 'out', s: 'Databases: PostgreSQL · MySQL · Redis · MongoDB' },
    { t: 'out', s: 'DevOps: Docker · Kubernetes · CI/CD · Linux' },
    { t: 'out', s: 'Others: Git · API 设计 · 微服务 · 分布式系统' },
    { t: 'sep' },
    { t: 'cmd', s: 'cat ~/hobbies.txt' },
    { t: 'out', s: '- 技术探索与开源项目' },
    { t: 'out', s: '- 历史文化与人文地理' },
    { t: 'out', s: '- 旅行与摄影' },
    { t: 'out', s: '- 游戏与科技产品' },
    { t: 'sep' },
    { t: 'cmd', s: './contact.sh --help' },
    { t: 'out', s: 'GitHub: ', u: 'https://github.com/oli-bot' },
    { t: 'out', s: 'Blog:   ', u: 'https://oli-bot.github.io' },
    { t: 'out', s: 'RSS:    ', u: 'https://oli-bot.github.io/feed.xml' },
    { t: 'sep' },
    { t: 'done', s: '✓ all systems operational · happy hacking' }
  ];

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }
  function schedule(fn, ms) {
    var id = setTimeout(fn, ms);
    timers.push(id);
  }
  function run(instant) {
    if (running && !instant) return;
    clearTimers();
    term.innerHTML = '';
    running = true;
    win.classList.remove('term-done');
    var idx = 0;

    function emit(line) {
      if (line.t === 'sep') {
        var s = document.createElement('div');
        s.className = 'term-sep';
        term.appendChild(s);
        schedule(next, instant ? 0 : 200);
        return;
      }
      var el = document.createElement('div');
      el.className = 'term-line term-' + line.t;
      if (line.t === 'cmd') {
        var p = document.createElement('span');
        p.className = 'term-prompt';
        p.textContent = '$ ';
        el.appendChild(p);
      }
      var span = document.createElement('span');
      el.appendChild(span);
      if (line.u) {
        var u = document.createElement('a');
        u.className = 'term-url';
        u.textContent = line.u;
        u.href = line.u;
        u.target = '_blank';
        u.rel = 'noopener noreferrer';
        el.appendChild(u);
      }
      term.appendChild(el);
      term.scrollTop = term.scrollHeight;

      var chars = Array.from(line.s);
      var ci = 0;
      function type() {
        if (ci < chars.length) {
          span.textContent += chars[ci++];
          schedule(type, instant ? 0 : 24 + Math.random() * 55);
        } else {
          schedule(next, instant ? 0 : (line.p || 180));
        }
      }
      type();
    }

    function next() {
      if (idx >= SCRIPT.length) {
        var c = document.createElement('div');
        c.className = 'term-cursor-line';
        c.innerHTML = '<span class="term-cursor"></span>';
        term.appendChild(c);
        running = false;
        win.classList.add('term-done');
        return;
      }
      emit(SCRIPT[idx++]);
    }
    next();
  }

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  run(reduced);

  document.getElementById('term-replay').addEventListener('click', function() {
    run(running ? true : false);
  });
  term.addEventListener('click', function() {
    run(running ? true : false);
  });

  var io = new IntersectionObserver(function(entries) {
    entries.forEach(function(e) {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        io.unobserve(e.target);
      }
    });
  }, { threshold: 0.3 });
  document.querySelectorAll('.skill-bar').forEach(function(b) { io.observe(b); });
})();
</script>
