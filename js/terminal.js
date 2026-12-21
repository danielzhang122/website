// The site as an old console: each command prints a [data-cmd] section from
// #content into #screen. Shortcut buttons type their command out and run it,
// and #name in the URL runs that command on load, so sections can be linked.
(() => {
  'use strict';

  const screen = document.getElementById('screen');
  const form = document.getElementById('prompt');
  const input = document.getElementById('cmd');
  const cursor = form.querySelector('.cursor');
  const content = document.getElementById('content');
  const lightbox = document.getElementById('lightbox');

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;

  const TYPE_DELAY = reduceMotion ? 0 : 12;   // ms per character when a shortcut types a command
  // Output types itself out: at least TYPE_MIN character a frame, faster for long output
  // so even a big section finishes in about TYPE_FRAMES frames (~0.7 s).
  const TYPE_MIN = 1;
  const TYPE_FRAMES = 40;
  // Things that pop in whole when the typing reaches them, instead of being typed.
  const MEDIA = 'figure, .thumbs > :is(img, video)';

  const SECTIONS = ['whoami', 'projects', 'experience', 'resume', 'contact', 'art', 'misc', 'interests', 'skills', 'certs', 'media', 'fonts'];

  const COMMANDS = {
    help: { help: 'list commands', run: printHelp },
    whoami: { help: 'who i am', run: printWhoami },
    projects: { help: 'things i have built', run: () => printSection('projects') },
    experience: { help: 'work and school', run: () => printSection('experience') },
    resume: { help: 'one-page pdf', run: () => printSection('resume') },
    contact: { help: 'email and links', run: () => printSection('contact') },
    art: { help: 'painting, drawing, carving', run: () => printSection('art') },
    misc: { help: 'side builds, cool but not quite projects', run: () => printSection('misc') },
    interests: { help: 'what i do outside work', run: () => printSection('interests') },
    skills: { help: 'tools and standards', run: () => printSection('skills') },
    certs: { help: 'certifications', run: () => printSection('certs') },
    media: { help: 'art, books, music and shows that stuck with me', run: () => printSection('media') },
    fonts: { help: 'switch the page font', run: () => printSection('fonts') },
    clear: { help: 'clear the screen', run: clear },
    retro: { help: 'toggle the crt screen effect', run: toggleRetro },
  };
  // hardware was misc's old name; kept so old #hardware links and saved sessions still work.
  // The rest are words people try for a section.
  const ALIASES = {
    ls: 'help', '?': 'help', commands: 'help', menu: 'help',
    about: 'whoami', me: 'whoami', bio: 'whoami', home: 'whoami',
    cls: 'clear',
    cv: 'resume', pdf: 'resume',
    hardware: 'misc',
    portfolio: 'projects', project: 'projects', builds: 'projects',
    work: 'experience', jobs: 'experience', job: 'experience', education: 'experience', school: 'experience',
    hobbies: 'interests',
    skill: 'skills', tools: 'skills',
    certifications: 'certs', certificates: 'certs',
    paintings: 'art', drawings: 'art', carvings: 'art', artwork: 'art', gallery: 'art',
    font: 'fonts', typeface: 'fonts',
    socials: 'contact', links: 'contact', connect: 'contact', reach: 'contact',
    // The links in contact, printed on their own (see LINKS).
    mail: 'email', 'e-mail': 'email', gmail: 'email', inbox: 'email',
    gh: 'github', git: 'github', repos: 'github', code: 'github',
    li: 'linkedin',
  };

  // Typing a link's name prints it: the contact section's row of that name (its .key).
  const LINKS = { email: 'Email', github: 'GitHub', linkedin: 'LinkedIn' };

  // Easter eggs: work when typed, but stay out of help and tab completion.
  const HIDDEN = {
    name: printNameArt,
    zhuoyuan: printNameArt,
    '张卓远': printNameArt,
    og: printOg,
    mercury: (line) => printPiece(line, 'liquid-chrome'),
    klein: (line) => printPiece(line, 'klein-bottle'),
    torus: (line) => printPiece(line, 'torus-knot'),
    history: printHistory,
    sudo: (line, text) => (/^sudo\s+rm\s/i.test(text) ? rm(line, text) : printLine('nice try.', 'dim')),
    rm,
    exit,
    logout: exit,
    coffee: () => mailMe('coffee?', "i'm in. "),
    hire: () => mailMe('hiring', "let's talk: "),
    vga: () => setFont('vga'),
    plex: () => setFont('plex'),
    cascadia: () => setFont('cascadia'),
    superhot: toggleSuperhot,
    blue: () => toggleFeature('blue'),
    glow: () => toggleFeature('glow'),
    fisheye: () => toggleFeature('fisheye'),
    outline: () => toggleFeature('outline'),
    default: resetFonts,
  };
  // Not re-run when a refresh restores the session: clear and rm reset it themselves,
  // and the look commands would redo saved settings.
  const UNSAVED = ['clear', 'retro', 'vga', 'plex', 'cascadia', 'superhot', 'blue', 'glow', 'fisheye', 'outline', 'default', 'rm', 'sudo'];

  // What Tab suggests on an empty prompt: the fun ones, never rm, sudo, exit, logout or default.
  const TAB_HINTS = ['superhot', 'vga', 'plex', 'mercury', 'klein', 'torus', 'name', 'coffee', 'history'];
  let tabHint = '';
  let psstShown = false;     // the last unrecognized command got the Tab tip

  // Now and then the banner's last prompt suggests another command: at most once every 5
  // page loads, then a 1 in 3 chance each load. Set before whoami copies the banner, so nothing
  // flashes and a restored session copies the same line.
  // shortcut: with storage blocked the count never advances, so the limit can't hold; that's rare and harmless.
  const BANNER_HINTS = {
    superhot: 'Too cold in here?',
    vga: 'Miss DOS?',
    mercury: 'Want something shiny?',
    name: "What's in a {cmd}?",
    interests: 'Curious what else I do?',
    media: 'Looking for favourites?',
  };
  const clearHint = document.querySelector('.ghost [data-run="clear"]');
  const sinceHint = Number(saved('banner-hint-wait') ?? 4) || 0;
  save('banner-hint-wait', sinceHint + 1);
  if (clearHint && sinceHint >= 4 && Math.random() < 1 / 3) {
    save('banner-hint-wait', 0);
    const names = Object.keys(BANNER_HINTS);
    const name = names[Math.floor(Math.random() * names.length)];
    clearHint.dataset.run = name;
    clearHint.textContent = name;
    // A hint with {cmd} puts the command inside the question ("What's in a name?") instead of after it.
    const [before, after] = BANNER_HINTS[name].split('{cmd}');
    clearHint.parentElement.previousSibling.data = after === undefined ? ` ${before} ` : ` ${before}`;
    if (after !== undefined) clearHint.nextSibling.data = `${after}`;
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /* ---------- printing ---------- */

  let fastForward = false;   // set when a new command arrives mid-print
  let restoring = false;     // re-printing a saved session after a refresh: instant, no scrolling

  // Waits for the next animation frame, or 50 ms if frames aren't coming (a background
  // tab pauses them), so typing never stalls the command queue.
  const nextFrame = () => new Promise((resolve) => {
    const fallback = setTimeout(resolve, 50);
    requestAnimationFrame(() => {
      clearTimeout(fallback);
      resolve();
    });
  });

  // Appends a node and types its text out, keeping links and formatting intact. Media
  // (photos, videos, the chrome art) appear when the typing reaches them.
  async function reveal(node) {
    if (restoring || reduceMotion) {
      screen.appendChild(node);
      return;
    }

    // In document order: text nodes to type, and media to uncover.
    const steps = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (n.nodeType === Node.ELEMENT_NODE) return n.matches(MEDIA) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        if (n.parentElement.closest(MEDIA) || !n.data.trim()) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === Node.ELEMENT_NODE) {
        n.classList.add('pending');
        steps.push({ media: n });
      } else {
        steps.push({ text: n, full: n.data });
        n.data = '';
      }
    }

    screen.appendChild(node);
    const total = steps.reduce((sum, step) => sum + (step.full ? step.full.length : 0), 0);
    const perFrame = Math.max(TYPE_MIN, Math.ceil(total / TYPE_FRAMES));

    let i = 0;
    while (i < steps.length) {
      let budget = fastForward ? Infinity : perFrame;   // a new command finishes this one instantly
      while (i < steps.length && budget > 0) {
        const step = steps[i];
        if (step.media) {
          step.media.classList.remove('pending');
          step.media.classList.add('printing');
          i++;
          continue;
        }
        const shown = step.text.data.length;
        const take = Math.min(budget, step.full.length - shown);
        step.text.data = step.full.slice(0, shown + take);
        budget -= take;
        if (step.text.data.length === step.full.length) i++;
      }
      follow(node);
      if (i < steps.length) await nextFrame();
    }
  }

  // Keeps the newest typed line in view, like a terminal following its output, but
  // never scrolls the command line above the top of the screen.
  function follow(node) {
    const box = node.getBoundingClientRect();
    const bar = document.getElementById('shortcuts').offsetHeight;
    const overflow = box.bottom + bar + 24 - innerHeight;
    const room = box.top - 64;   // leaves the "> command" line just above the output visible
    let by = Math.min(overflow, room);
    // In retro, whole lines, like a terminal (see stepScrollTo): enough to show the line, unless
    // that would take the command line off the top.
    if (by > 0 && steppedScroll()) {
      const line = lineHeight();
      by = Math.ceil(by / line) * line;
      if (by > room) by -= line;
    }
    if (by > 0) scrollBy({ top: by, behavior: 'instant' });
  }

  // Autoplaying videos only decode while they're on screen.
  const videoObserver = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) target.play().catch(() => {}); // autoplay can be refused
      else target.pause();
    }
  }, { rootMargin: '200px' });

  // The reverse of reveal: erases the nodes' text from the end backwards, hiding media
  // as the erasing reaches it and dropping each node once it's empty.
  async function unreveal(nodes) {
    if (!restoring && !reduceMotion) {
      const steps = [];
      for (const owner of nodes) {
        const walker = document.createTreeWalker(owner, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode: (n) => {
            if (n.nodeType === Node.ELEMENT_NODE) return n.matches(MEDIA) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
            if (n.parentElement.closest(MEDIA) || !n.data.trim()) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          },
        });
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          steps.push(n.nodeType === Node.ELEMENT_NODE ? { owner, media: n } : { owner, text: n });
        }
      }
      const total = steps.reduce((sum, step) => sum + (step.text ? step.text.data.length : 0), 0);
      const perFrame = Math.max(TYPE_MIN, Math.ceil(total / TYPE_FRAMES));

      let i = steps.length - 1;
      while (i >= 0) {
        let budget = fastForward ? Infinity : perFrame;   // a new command finishes this one instantly
        while (i >= 0 && budget > 0) {
          const step = steps[i];
          if (step.media) {
            step.media.classList.add('pending');
          } else {
            const take = Math.min(budget, step.text.data.length);
            step.text.data = step.text.data.slice(0, step.text.data.length - take);
            budget -= take;
            if (step.text.data.length) continue;
          }
          i--;
          if (steps[i]?.owner !== step.owner) step.owner.remove();
        }
        if (i >= 0) await nextFrame();
      }
    }
    nodes.forEach((node) => node.remove());
  }

  async function printSection(name) {
    const copy = content.querySelector(`[data-cmd="${name}"]`).cloneNode(true);
    copy.removeAttribute('data-cmd');
    copy.dataset.from = name;   // lets clear find the whoami it keeps
    copy.classList.add('output');
    // Videos in #content stay idle; printed copies play. With reduced motion they show their first
    // frame and only play in the viewer, when opened.
    copy.querySelectorAll('video').forEach((video) => {
      if (reduceMotion) video.preload = 'metadata';
      else video.autoplay = true;
    });
    await reveal(copy);
    if (!reduceMotion) copy.querySelectorAll('video').forEach((video) => videoObserver.observe(video));
  }

  // Once the page has loaded, fetch the photos into the browser cache, so a printed section shows
  // them straight away. Videos stream when played, as they're most of the page's weight. Skipped
  // on phone widths and when the visitor asked to save data.
  addEventListener('load', () => {
    if (navigator.connection?.saveData || !matchMedia('(min-width: 641px)').matches) return;
    const sources = new Set([...content.querySelectorAll('img')].map((media) => media.getAttribute('src')));
    for (const src of sources) fetch(src, { priority: 'low' }).catch(() => {});
  });

  // The banner (art and name) comes with whoami, so the two print as one block.
  async function printWhoami() {
    await printSection('banner');
    await printSection('whoami');
  }

  function printLine(text, className = '') {
    const line = document.createElement('p');
    line.className = className;
    line.textContent = text;
    return reveal(line);
  }

  function echo(text) {
    const line = document.createElement('p');
    line.className = 'cmdline';
    const ps = document.createElement('span');
    ps.className = 'ps';
    ps.textContent = '>';
    line.append(ps, ` ${text}`);
    screen.appendChild(line);
    return line;
  }

  function printHelp() {
    const list = document.createElement('div');
    list.className = 'output list';
    for (const [name, { help }] of Object.entries(COMMANDS)) {
      const row = document.createElement('div');
      row.className = 'row';
      const key = document.createElement('button');
      key.type = 'button';
      key.className = 'key cmd';
      key.dataset.run = name;
      key.textContent = name;
      const desc = document.createElement('p');
      desc.className = 'dim';
      desc.textContent = help;
      row.append(key, desc);
      list.appendChild(row);
    }
    const hint = document.createElement('p');
    hint.className = 'dim';
    hint.textContent = 'not everything is listed here. try tab.';
    list.appendChild(hint);
    return reveal(list);
  }

  // Puts the command in the address bar so the section can be linked. The URL is
  // built from location so a <base> tag can't point it at another page.
  function setHash(name) {
    const url = location.pathname + location.search + (name ? `#${name}` : '');
    try {
      history.replaceState(null, '', url);
    } catch {
      // some file:// setups refuse URL changes; linking just won't update
    }
  }

  // Toggling retro or a font doesn't swap the text in one go: an invisible sweep runs down the
  // screen, and each block takes the new look as it passes, with its characters regenerating
  // (each starts as a dot, flickers through scrambled glyphs and settles, in random order, like
  // rm -rf / in reverse). The CRT overlay switches at once, under a power flicker for retro.
  let sweepFrame = 0;
  let regenerating = [];     // { n, full, start, at }: text nodes mid-regeneration
  let regenFrame = 0;
  const SWEEP_MS = 900;      // the sweep's trip down the screen
  const REGEN = 380;         // ms over which a block's characters start settling
  const REGEN_CELL = 110;    // ms each flickers before it settles
  const SCRAMBLE = '·:=+*#%@';
  // The look a block keeps until the sweep reaches it.
  const PINNED = ['fontFamily', 'fontSize', 'lineHeight', 'letterSpacing', 'textAlign', 'textShadow', 'fontSynthesis', 'color', 'backgroundColor', 'textTransform'];
  const ART = '.chrome-art, .name-art';
  const SWEEP_FADE = 300;    // ms the last block's colour and glow keep fading (see html.sweeping)
  let sweepFade = 0;

  // The block-level element a text node sits in.
  function blockOf(node) {
    let el = node.parentElement;
    while (el && getComputedStyle(el).display.startsWith('inline')) el = el.parentElement;
    return el;
  }

  // The visible text nodes whose block is el.
  function ownText(el) {
    const nodes = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.data.trim() && n.parentElement.getClientRects().length && blockOf(n) === el) nodes.push(n);
    }
    return nodes;
  }

  // Each visible block of page text (the console and the command bar) and piece of ASCII art,
  // in document order. The art takes the new look with the sweep too, line by line as it plays.
  function textBlocks() {
    const found = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.data.trim() || !n.parentElement.getClientRects().length) continue;
      const el = blockOf(n);
      if (el && !el.closest(`${ART}, .gate-art, #gate, #lightbox, script`)) found.add(el);
    }
    document.querySelectorAll(ART).forEach((art) => { if (art.getClientRects().length) found.add(art); });
    return [...found].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  // A block and what's inside it, up to any block nested in it, which is pinned on its own.
  function pinnedIn(block) {
    return [block, ...[...block.querySelectorAll('*')].filter((el) => el.parentElement.closest('[data-px]') === block && !el.hasAttribute('data-px'))];
  }

  function regenTick(now) {
    regenerating = regenerating.filter((cell) => {
      const t = now - cell.start;
      cell.n.data = cell.full.map((c, i) => {
        if (!c.trim() || t >= cell.at[i] + REGEN_CELL) return c;
        if (t < cell.at[i]) return '·';
        return SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];
      }).join('');
      return t < REGEN + REGEN_CELL;
    });
    regenFrame = regenerating.length ? requestAnimationFrame(regenTick) : 0;
  }

  function regenerate(nodes) {
    const start = performance.now();
    for (const n of nodes) {
      const full = [...n.data];
      regenerating.push({ n, full, start, at: full.map(() => Math.random() * REGEN) });
      // Dots now, not on the next frame, or this frame shows the finished text in the new font first.
      n.data = full.map((c) => (c.trim() ? '·' : c)).join('');
    }
    if (!regenFrame && regenerating.length) regenFrame = requestAnimationFrame(regenTick);
  }

  // Lets a block take the new look; with animate, its text regenerates into it.
  function release(el, animate) {
    if (!el.hasAttribute('data-px')) return;
    // Taken while still pinned, so these copies keep the old look.
    const oldArt = animate && el.matches(ART) ? artLayers(el).map((layer) => {
      const copy = layer.cloneNode(true);
      copy.removeAttribute('data-px');
      copy.classList.add('art-old');
      copy.style.opacity = getComputedStyle(layer).opacity;
      return copy;
    }) : null;
    for (const pinned of pinnedIn(el)) {
      for (const prop of PINNED) pinned.style[prop] = '';
    }
    el.removeAttribute('data-px');
    // The banner's "Hard on the eyes?" / "Miss the glow?" changes as the sweep passes too.
    el.querySelectorAll('[data-retro-label]').forEach((label) => { label.style.display = ''; });
    if (!animate) return;
    if (oldArt) replaceArt(el, oldArt);
    else regenerate(ownText(el));
  }

  // The layers of text a piece of art is drawn in: the stacked <pre>s, or the name art itself.
  function artLayers(art) {
    return art.matches('.chrome-art') ? [...art.children] : [art];
  }

  // Replaces art line by line while it plays: the old-look copies sit over the new look, and a seam
  // moves down a row at a time, hiding the copies above it and showing the new look. js/chrome.js
  // draws each frame into the copies too.
  function replaceArt(art, oldLayers) {
    const layers = artLayers(art);
    art.style.setProperty('--rows', layers[0].textContent.split('\n').length);
    if (art.matches('.chrome-art')) {
      art.append(...oldLayers);
    } else {
      const [copy] = oldLayers;
      Object.assign(copy.style, { position: 'absolute', margin: 0, top: `${art.offsetTop}px`, left: `${art.offsetLeft}px`, width: `${art.offsetWidth}px` });
      art.after(copy);
    }
    layers.forEach((layer) => layer.classList.add('art-new'));
    layers[0].addEventListener('animationend', () => {
      oldLayers.forEach((copy) => copy.remove());
      layers.forEach((layer) => layer.classList.remove('art-new'));
    }, { once: true });
  }

  function endSweep() {
    cancelAnimationFrame(sweepFrame);
    sweepFrame = 0;
    cancelAnimationFrame(regenFrame);
    regenFrame = 0;
    for (const { n, full } of regenerating) n.data = full.join('');
    regenerating = [];
    document.querySelectorAll('[data-px]').forEach((el) => release(el, false));
    document.querySelectorAll('[data-retro-label]').forEach((label) => { label.style.display = ''; });
    clearTimeout(sweepFade);
    document.querySelectorAll('.art-old').forEach((copy) => copy.remove());
    document.querySelectorAll('.art-new').forEach((layer) => layer.classList.remove('art-new'));
    document.documentElement.classList.remove('crt-power', 'sweeping');
  }

  // apply switches the classes on <html>; power plays the CRT flicker, and regen regenerates the
  // text as the sweep passes it.
  function sweep(apply, power, regen) {
    const root = document.documentElement;
    // Hold the banner's label as it is, then pin every block to its current look.
    document.querySelectorAll('[data-retro-label]').forEach((label) => {
      label.style.display = getComputedStyle(label).display;
    });
    const blocks = textBlocks();
    blocks.forEach((el) => { el.dataset.px = ''; });
    // Read every look before writing any, or each write would force a fresh style pass.
    const looks = blocks.flatMap(pinnedIn).map((el) => {
      const cs = getComputedStyle(el);
      return [el, Object.fromEntries(PINNED.map((prop) => [prop, cs[prop]]))];
    });
    looks.forEach(([el, look]) => Object.assign(el.style, look));

    if (power) root.classList.add('crt-power');
    apply();
    window.snapPixels?.();

    // Blocks above the screen switch now, out of sight; the rest wait for the sweep.
    const waiting = blocks.filter((el) => {
      if (el.getBoundingClientRect().bottom > 0) return true;
      release(el, false);
      return false;
    });
    root.classList.add('sweeping');
    const startedAt = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - startedAt) / SWEEP_MS);
      const y = (1 - Math.cos(p * Math.PI)) / 2 * innerHeight;   // eases in and out
      // In document order, so roughly top to bottom; re-measured as released blocks reflow.
      while (waiting.length && (p === 1 || waiting[0].getBoundingClientRect().top <= y)) {
        const el = waiting.shift();
        release(el, regen && el.getBoundingClientRect().top < innerHeight);
      }
      if (p < 1) sweepFrame = requestAnimationFrame(tick);
      else {
        sweepFrame = 0;
        root.classList.remove('crt-power');
        sweepFade = setTimeout(() => root.classList.remove('sweeping'), SWEEP_FADE);
      }
    };
    sweepFrame = requestAnimationFrame(tick);
  }

  // Retro and modern each keep their own page font: vga, plex or cascadia, set by the hidden
  // command of the same name for whichever mode is on, and put back by the hidden default.
  // index.html applies the saved choice before first paint, with the same defaults.
  const FONTS = { vga: "16px 'IBM VGA 9x16'", plex: "15px 'IBM Plex Mono'", cascadia: "15px 'Cascadia Mono'" };
  const DEFAULT_FONT = { retro: 'plex', modern: 'cascadia' };
  const modeName = (retro) => (retro ? 'retro' : 'modern');

  function saved(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function save(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // storage blocked: the choice lasts until the page closes
    }
  }

  const retroOn = () => !document.documentElement.classList.contains('no-retro');
  function fontFor(retro) {
    const font = saved(`font-${modeName(retro)}`);
    return FONTS[font] ? font : DEFAULT_FONT[modeName(retro)];
  }
  function currentFont() {
    const { classList } = document.documentElement;
    return classList.contains('vga') ? 'vga' : classList.contains('plex') ? 'plex' : 'cascadia';
  }

  // Moves the page to a mode and font: the scanlines wipe in or out if the mode changes, and the
  // text regenerates if the font does.
  async function applyLook(retro, font) {
    const crtChange = retro !== retroOn();
    const fontChange = font !== currentFont();
    if (!crtChange && !fontChange) return;
    // Fetch the font first, so the sweep doesn't reveal a fallback.
    if (fontChange) {
      await Promise.race([Promise.all([document.fonts.load(FONTS[font]), document.fonts.load(`600 ${FONTS[font]}`)]), wait(1500)]).catch(() => {});
    }
    endSweep();
    const root = document.documentElement;
    const apply = () => {
      root.classList.toggle('no-retro', !retro);
      root.classList.toggle('vga', font === 'vga');
      root.classList.toggle('plex', font === 'plex');
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) apply();
    else sweep(apply, crtChange, fontChange);
    window.snapPixels?.();
  }

  // The CRT screen effect, on by default.
  async function toggleRetro() {
    const on = !retroOn();
    save('retro', on ? 'on' : 'off');
    await applyLook(on, fontFor(on));
    return printLine(`retro ${on ? 'on' : 'off'}`, 'dim');
  }

  // Easter eggs: SUPERHOT's look in retro, in any font, one feature per command, each saved and
  // shown as an sh-<name> class on <html> (css/style.css, js/fisheye.js; index.html applies them
  // before first paint): blue text, its strong glow, the fisheye bend and the screen outline.
  // superhot switches all four. Turning one on turns retro on too. blue is on by default: each is
  // saved as 'on' or 'off' once switched, and unsaved means its default.
  const FEATURES = ['blue', 'glow', 'fisheye', 'outline'];
  const DEFAULT_ON = ['blue'];
  const featureOn = (name) => document.documentElement.classList.contains(`sh-${name}`);
  async function setFeatures(names, on) {
    if (on && !retroOn()) {
      save('retro', 'on');
      await applyLook(true, fontFor(true));
    }
    const apply = () => {
      // blue fades over (css/style.css) rather than switching at once.
      if (names.includes('blue') && featureOn('blue') !== on) fadeColours();
      for (const name of names) {
        save(name, on ? 'on' : 'off');
        document.documentElement.classList.toggle(`sh-${name}`, on);
      }
    };
    // Switching the outline off switches the TV off and back on onto the page without it.
    if (!on && names.includes('outline') && window.Fisheye?.outlineShown()) await window.Fisheye.powerCycle(apply);
    else apply();
  }
  let fadeTimer;
  function fadeColours() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.documentElement;
    root.classList.add('sh-fade');
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => root.classList.remove('sh-fade'), 1600);
  }
  async function toggleFeature(name) {
    const on = !featureOn(name);
    await setFeatures([name], on);
    return printLine(`${name} ${on ? 'on' : 'off'}`, 'dim');
  }
  // All on, or all off if they already are.
  async function toggleSuperhot() {
    const on = !FEATURES.every(featureOn);
    await setFeatures(FEATURES, on);
    return printLine(`superhot ${on ? 'on' : 'off'}`, 'dim');
  }

  // Easter eggs: vga, plex and cascadia set the font for the mode that's on.
  async function setFont(font) {
    const retro = retroOn();
    save(`font-${modeName(retro)}`, font);
    await applyLook(retro, font);
    return printLine(`${font} in ${modeName(retro)}`, 'dim');
  }

  // Easter egg: default puts both modes' fonts back, and superhot's features.
  async function resetFonts() {
    save('font-retro', null);
    save('font-modern', null);
    // superhot's features back to their defaults: the others off first (the outline switching the
    // TV off and on), then blue on, without turning retro on.
    await setFeatures(FEATURES.filter((name) => !DEFAULT_ON.includes(name)), false);
    for (const name of FEATURES) save(name, null);
    for (const name of DEFAULT_ON) document.documentElement.classList.add(`sh-${name}`);
    await applyLook(retroOn(), fontFor(retroOn()));
    return printLine(`default fonts: ${DEFAULT_FONT.retro} in retro, ${DEFAULT_FONT.modern} in modern`, 'dim');
  }

  // Easter egg: a link to the archived first version of the site.
  function printOg() {
    const line = document.createElement('p');
    const link = document.createElement('a');
    link.href = 'v1/';
    link.textContent = 'zhangdz.ca/v1';
    line.append(link);
    return reveal(line);
  }

  // Easter egg: prints the intro's 张卓远 animation into the console as text, at the
  // same size as the Liquid Chrome art, and leaves the finished frame in the scrollback.
  function printNameArt(line) {
    const art = window.IntroArt;
    if (!art) return printLine('name art is unavailable.', 'dim');
    const { CELL_FADE, TYPE_START, TYPE_SPEED, LABEL } = art.timing;

    // The art is drawn for 13px characters; when the console is too narrow for the
    // row of three (phones), the glyphs stack vertically.
    // The art font's advance width (see .name-art): vga's 8px pixel font at 16px, or Plex (0.6em)
    // or Cascadia (1200/2048 em) at 13px times the site's --scale.
    const rootStyle = getComputedStyle(document.documentElement);
    const pxu = parseFloat(rootStyle.getPropertyValue('--pxu')) || 1;
    const scale = parseFloat(rootStyle.getPropertyValue('--scale')) || 1;
    const cls = document.documentElement.classList;
    const charW = cls.contains('vga') ? 8 * pxu : 13 * scale * (cls.contains('plex') ? 0.6 : 1200 / 2048);
    const vertical = screen.clientWidth < art.nameArt().cols * charW;
    const { cols, rows, cells, fillEnd } = art.nameArt({ vertical });
    const labelPad = ' '.repeat(Math.max(0, Math.floor((cols - LABEL.length) / 2)));
    const end = Math.max(fillEnd, TYPE_START + LABEL.length * TYPE_SPEED) + 100;

    const pre = document.createElement('pre');
    pre.className = 'name-art';
    pre.setAttribute('role', 'img');
    pre.setAttribute('aria-label', '张卓远 (Daniel Zhang) drawn in ASCII');
    screen.appendChild(pre);

    const drawing = { cols, rows, cells };
    const render = (t, done) => { pre.innerHTML = art.renderText(drawing, t, { done, labelPad }); };

    // Draw the empty first frame (full height) and scroll first, so the animation
    // plays in view instead of finishing off screen before the usual scroll.
    render(0, false);
    const scrolled = line && !restoring ? scrollAfter(line) : Promise.resolve();

    return scrolled.then(() => new Promise((resolve) => {
      if (reduceMotion || restoring) {
        render(Infinity, true);
        resolve();
        return;
      }
      const startedAt = performance.now();
      const frame = () => {
        const t = performance.now() - startedAt;
        // A new command finishes it instantly, like any other print.
        if (t >= end || fastForward) {
          render(Infinity, true);
          resolve();
          return;
        }
        render(t, false);
        nextFrame().then(frame);
      };
      nextFrame().then(frame);
    }));
  }

  // Easter egg: prints one of the banner's ASCII Magic pieces (js/chrome.js), which
  // builds itself in like the name art and then keeps playing.
  const stopPieces = [];
  // chrome.js is a module, so it runs after this (deferred) script but before
  // DOMContentLoaded; a restored session can get here before it.
  const chromeArtLoaded = new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
  async function printPiece(line, piece) {
    await chromeArtLoaded;
    if (!window.ChromeArt) return printLine('that art is unavailable.', 'dim');
    const art = document.createElement('div');
    art.className = 'chrome-art egg';
    art.setAttribute('role', 'img');
    art.setAttribute('aria-label', `${piece.replace('-', ' ')} in ASCII`);
    for (const layer of ['', 'chrome-mid', 'chrome-red']) {
      const pre = document.createElement('pre');
      pre.className = layer;
      art.appendChild(pre);
    }
    screen.appendChild(art);
    try {
      stopPieces.push(await window.ChromeArt.playPiece(art, piece, {
        build: !restoring && !reduceMotion,
        skip: () => fastForward,
        // Scroll once the art has its full height, and build once it's in view.
        ready: () => (line && !restoring ? scrollAfter(line) : undefined),
      }));
    } catch {
      art.remove();   // the piece didn't load
      await printLine('that art is unavailable.', 'dim');
    }
  }

  // Easter egg: the commands typed this session, numbered like bash.
  function printHistory() {
    const list = document.createElement('p');
    list.className = 'dim';
    list.style.whiteSpace = 'pre';
    const width = String(past.length).length + 2;
    list.textContent = past.map((text, i) => `${String(i + 1).padStart(width)}  ${text}`).join('\n');
    return reveal(list);
  }

  // Easter egg: rm -rf / crumbles the whole screen, then whoami comes back.
  function rm(line, text) {
    return /^(sudo\s+)?rm\s+-(rf|fr)\s+\/\*?$/i.test(text) ? crumble() : printLine('rm: permission denied', 'dim');
  }

  const CRUMBLE = 600;        // ms over which characters start crumbling, in random order
  const CRUMBLE_CELL = 100;   // ms each shows a dot before it's gone

  // Crumbles the screen and the banner art above it. Resolves to whether the banner went with it.
  async function crumbleScreen() {
    stopPieces.splice(0).forEach((stop) => stop());
    endSweep();   // so it crumbles the real text, not a half-regenerated one
    const banner = await window.ChromeArt?.stopBanner();
    if (!restoring && !reduceMotion) {
      screen.querySelectorAll(MEDIA).forEach((media) => media.classList.add('pending'));
      const nodes = [];
      for (const root of banner ? [banner, screen] : [screen]) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const full = [...n.data];
          nodes.push({ n, full, at: full.map(() => Math.random() * CRUMBLE) });
        }
      }
      const startedAt = performance.now();
      for (let t = 0; t < CRUMBLE + CRUMBLE_CELL && !fastForward; t = performance.now() - startedAt) {
        for (const { n, full, at } of nodes) {
          n.data = full.map((c, i) => (!c.trim() || t < at[i] ? c : t < at[i] + CRUMBLE_CELL ? '·' : ' ')).join('');
        }
        await nextFrame();
      }
    }
    screen.replaceChildren();
    if (banner) [...banner.children].forEach((layer) => { layer.textContent = ''; });
    return Boolean(banner);
  }

  async function crumble() {
    const banner = await crumbleScreen();
    setHash('');
    ran = ['whoami'];
    saveSession();
    // The banner builds itself back in as whoami returns.
    if (banner) window.ChromeArt.replayBanner({ build: !reduceMotion });
    echo('whoami');
    await printWhoami();
    await printLine('just kidding.', 'dim');
  }

  // Easter egg: a fresh visit, intro and all, after the screen crumbles away (or switches off).
  async function exit() {
    try {
      sessionStorage.removeItem('gate');
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // storage blocked: the reload starts fresh anyway
    }
    // With superhot's screen outline up, the screen switches off like an old TV (js/fisheye.js);
    // otherwise the text crumbles away. Then the page starts over, superhot's features at their
    // defaults (blue on).
    if (window.Fisheye?.outlineShown()) await window.Fisheye.powerOff();
    else await crumbleScreen();
    for (const name of FEATURES) save(name, null);
    location.reload();
    // Never resolves, so run() can't save the session again before the page goes.
    return new Promise(() => {});
  }

  // Easter egg: a ready-made email. Not opened again when a refresh re-prints it.
  function mailMe(subject, lead) {
    const address = content.querySelector('a[href^="mailto:"]').getAttribute('href').slice('mailto:'.length);
    const link = document.createElement('a');
    link.href = `mailto:${address}?subject=${encodeURIComponent(subject)}`;
    link.textContent = address;
    const line = document.createElement('p');
    line.append(lead, link);
    if (!restoring) location.href = link.href;
    return reveal(line);
  }

  // email, github, linkedin: prints that row of the contact section, link and all.
  function printLink(name) {
    const row = [...content.querySelectorAll('.row')].find((r) => r.querySelector('.key')?.textContent.trim() === LINKS[name]);
    if (!row) return printLine(`${name} is unavailable.`, 'dim');
    return reveal(row.cloneNode(true));
  }

  // Erases everything below the first whoami, which stays put, so the page never goes blank.
  async function clear() {
    stopPieces.splice(0).forEach((stop) => stop());
    setHash('');
    ran = ['whoami'];
    saveSession();
    const kept = screen.querySelector('[data-from="whoami"]');
    if (!kept) {
      screen.replaceChildren();
      echo('whoami');
      await printWhoami();
      return;
    }
    const after = [];
    for (let n = kept.nextElementSibling; n; n = n.nextElementSibling) after.push(n);
    await unreveal(after);
  }

  /* ---------- running commands ---------- */

  const past = [];       // command history for the up/down arrows
  let pastIndex = 0;

  // The session survives a refresh: the commands run (re-printed on load) and the
  // arrow-key history, kept per tab in sessionStorage. `clear` empties the re-print list.
  const SESSION_KEY = 'console';
  const MAX_SAVED = 50;
  let ran = [];
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY)) || {};
    if (Array.isArray(saved.ran)) ran = saved.ran.slice(-MAX_SAVED);
    if (Array.isArray(saved.past)) past.push(...saved.past.slice(-MAX_SAVED));
    pastIndex = past.length;
  } catch {
    // storage blocked or unreadable: start a fresh session
  }

  function saveSession() {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ran: ran.slice(-MAX_SAVED), past: past.slice(-MAX_SAVED) }));
    } catch {
      // storage blocked: a refresh just starts fresh
    }
  }
  let queue = Promise.resolve();

  /* Scrolling like an old terminal, in retro with a mouse or trackpad: the page moves a whole line
     of text at a time, never in between. The wheel and trackpad add up to whole lines and jump by
     them; the page's own scrolls (after a command, to an item) step down line by line. */
  const lineHeight = () => parseFloat(getComputedStyle(document.body).lineHeight) || 19;
  const steppedScroll = () => retroOn() && finePointer && !reduceMotion;
  let stepping = 0;   // the running stepScrollTo's id; a new scroll or the wheel stops it
  function stepScrollTo(top) {
    const id = ++stepping;
    const line = lineHeight();
    return new Promise((resolve) => {
      const step = () => {
        const left = top - scrollY;
        const whole = Math.round(Math.abs(left) / line);   // whole lines to go, to the nearest
        if (id !== stepping || !whole) return resolve();
        // A few lines a frame while far off, one at a time near the end, always whole lines, so it
        // stops within half a line of the target.
        const lines = Math.min(whole, Math.max(1, Math.round(whole / 5)));
        const before = scrollY;
        scrollTo({ top: scrollY + Math.sign(left) * lines * line, behavior: 'instant' });
        if (scrollY === before) return resolve();   // at the end of the page
        requestAnimationFrame(step);
      };
      step();
    });
  }
  let wheelLeft = 0;   // wheel movement not yet a whole line
  addEventListener('wheel', (e) => {
    if (!steppedScroll() || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (document.getElementById('lightbox')?.classList.contains('is-open')) return;
    e.preventDefault();
    stepping++;
    const line = lineHeight();
    const px = e.deltaY * (e.deltaMode === 1 ? line : e.deltaMode === 2 ? innerHeight : 1);
    if (Math.sign(px) !== Math.sign(wheelLeft)) wheelLeft = 0;
    wheelLeft += px;
    const lines = Math.trunc(wheelLeft / line);
    if (!lines) return;
    wheelLeft -= lines * line;
    scrollBy({ top: lines * line, behavior: 'instant' });
  }, { passive: false });

  // Keeps the new output readable: a long one starts at the top of the screen,
  // a short one just scrolls far enough to show the prompt again. Resolves once the scroll ends.
  function scrollAfter(line) {
    if (!line.isConnected) {
      scrollTo({ top: 0 });
      return Promise.resolve();
    }
    const lineTop = line.getBoundingClientRect().top + scrollY - 16;
    const promptBottom = form.getBoundingClientRect().bottom + scrollY;
    const bar = document.getElementById('shortcuts').offsetHeight;
    const target = Math.min(lineTop, promptBottom + bar + 24 - innerHeight);
    const top = Math.min(Math.max(0, target), document.documentElement.scrollHeight - innerHeight);
    if (Math.abs(top - scrollY) < 1) return Promise.resolve();
    if (steppedScroll()) return stepScrollTo(top);
    return new Promise((resolve) => {
      // scrollend, or a timeout where it isn't supported or another scroll cuts this one short.
      const done = () => { clearTimeout(timer); removeEventListener('scrollend', done); resolve(); };
      const timer = setTimeout(done, 700);
      addEventListener('scrollend', done, { once: true });
      scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  }

  // Typo tolerance: the nearest command or alias, within 1 edit (2 for names over 6 letters).
  // Easter eggs need exact spelling.
  function closest(word) {
    let best = null;
    let bestDistance = Infinity;
    for (const candidate of [...Object.keys(COMMANDS), ...Object.keys(LINKS), ...Object.keys(ALIASES)]) {
      if (candidate.length < 3) continue;   // ls, cv and ? would swallow any short word
      const distance = editDistance(word, candidate);
      if (distance <= (candidate.length > 6 ? 2 : 1) && distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
    return best && (ALIASES[best] || best);
  }

  // Edits between two words: inserts, deletes, substitutions and swapped neighbours.
  function editDistance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }

  async function run(raw) {
    const text = raw.trim();
    const line = echo(text);
    if (!restoring && text && past[past.length - 1] !== text) past.push(text);
    pastIndex = past.length;
    if (!text) return;

    const word = text.toLowerCase().split(/\s+/)[0];
    const exact = ALIASES[word] || word;
    const name = COMMANDS[exact] || HIDDEN[exact] || LINKS[exact] ? exact : closest(word) || exact;
    const command = COMMANDS[name];
    if (LINKS[name]) {
      await printLink(name);
    } else if (HIDDEN[name]) {
      await HIDDEN[name](line, text);
    } else if (command) {
      await command.run();
      if (SECTIONS.includes(name)) setHash(name);
    } else {
      await printLine(`'${word}' is not recognized as a command. type help for the list.`, 'dim');
      // Skipped on restore, so a refresh reprints the same lines without a new random one.
      if (!restoring) {
        psstShown = !psstShown && Math.random() < 1 / 4;
        if (psstShown) await printLine('psst: press tab on an empty prompt.', 'dim');
      }
    }
    if (restoring) return;
    if (!UNSAVED.includes(name)) ran.push(text);
    saveSession();
    scrollAfter(line);
  }

  async function typeOut(text) {
    for (let i = 1; i <= text.length; i++) {
      input.value = text.slice(0, i);
      updateCursor();
      if (TYPE_DELAY) await wait(TYPE_DELAY);
    }
  }

  // Commands run one after another; a new one makes the current print finish instantly.
  // `after` runs once the command has printed (used to jump to a specific item).
  function submit(text, { typed = false, after } = {}) {
    fastForward = true;
    queue = queue.then(async () => {
      fastForward = false;
      if (typed) await typeOut(text);
      input.value = '';
      updateCursor();
      await run(text);
      after?.();
    }).catch((error) => {
      // One failed command shouldn't jam every command after it.
      console.error(error);
    });
    return queue;
  }

  /* ---------- input ---------- */

  // The letter under the cursor is redrawn inside it, in the background colour, so it stays readable.
  const ghost = form.querySelector('.ghost');
  function updateCursor() {
    const pos = input.selectionStart ?? input.value.length;
    cursor.style.left = `${pos}ch`;
    cursor.textContent = input.value ? (input.value[pos] ?? '') : (ghost?.textContent.trim()[0] ?? '');
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value;
    input.value = '';
    updateCursor();
    submit(text);
  });

  input.addEventListener('keydown', (e) => {
    if (lightbox.classList.contains('is-open')) return;

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      pastIndex = Math.max(0, Math.min(past.length, pastIndex + (e.key === 'ArrowUp' ? -1 : 1)));
      input.value = past[pastIndex] ?? '';
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (e.key === 'Tab' && !e.shiftKey) {   // Shift+Tab still leaves the prompt
      e.preventDefault();
      const start = input.value.trim().toLowerCase();
      if (!start || start === tabHint) {
        const others = TAB_HINTS.filter((name) => name !== tabHint);
        tabHint = others[Math.floor(Math.random() * others.length)];
        input.value = tabHint;
        input.setSelectionRange(tabHint.length, tabHint.length);
        requestAnimationFrame(updateCursor);
        return;
      }
      const matches = Object.keys(COMMANDS).filter((name) => name.startsWith(start));
      if (matches.length === 1) {
        input.value = matches[0];
      } else if (matches.length > 1) {
        echo(input.value);
        printLine(matches.join('   '), 'dim');
      }
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      submit('clear'); // queued, so it can't interleave with a print in progress
    } else if (e.key === 'Escape') {
      input.blur();   // off the prompt, the arrow keys move the line highlight (see moveMark)
    }
    requestAnimationFrame(updateCursor);
  });

  for (const type of ['input', 'click', 'focus', 'select']) input.addEventListener(type, updateCursor);

  // Shortcut bar and the command names printed by help.
  // Scrolls to the newest printed copy of [data-id="id"] and flashes it.
  function showItem(id) {
    const matches = screen.querySelectorAll(`[data-id="${id}"]`);
    const item = matches[matches.length - 1];
    if (!item) return;
    if (steppedScroll()) {
      const top = item.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(item).scrollMarginTop) || 0);
      stepScrollTo(Math.min(Math.max(0, top), document.documentElement.scrollHeight - innerHeight));
    } else {
      item.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
    item.classList.remove('is-shown');
    void item.offsetWidth;   // restart the flash if it's already running
    item.classList.add('is-shown');
  }

  // Featured thumbs: data-show="command:id" runs the command, then jumps to the item.
  function showFrom(target) {
    const [command, id] = target.dataset.show.split(':');
    submit(command, { typed: true, after: () => showItem(id) });
  }

  addEventListener('keydown', (e) => {
    const target = e.key === 'Enter' && document.activeElement?.closest?.('[data-show]');
    if (target) showFrom(target);
  });

  /* ---------- the line highlight ----------
     Off the prompt (Esc leaves it), Up and Down move an inverted bar through the printed lines,
     like a console's selection, scrolling a line at a time to keep it in view; Enter opens the
     command, link or photo on that line, and Esc or typing goes back to the prompt. A line is a
     line of text as laid out on screen, so a wrapped paragraph is several. It looks exactly like
     selected text: a CSS highlight styled as ::selection is (::highlight(line-mark) in
     css/style.css), over just that line's characters. Browsers without CSS highlights get an
     inverted bar instead (.line-mark). */
  const highlights = typeof Highlight === 'function' && CSS.highlights;
  const mark = Object.assign(document.createElement('div'), { className: 'line-mark' });
  mark.setAttribute('aria-hidden', 'true');
  document.getElementById('console').append(mark);
  let marked = null;   // the highlighted line: { top, bottom, nodes } in page pixels

  // The screen's lines of text, top to bottom, each with the text nodes on it.
  function screenLines() {
    const boxes = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.data.trim() || n.parentElement.closest('[aria-hidden="true"]')) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width && r.height) boxes.push({ top: r.top + scrollY, bottom: r.bottom + scrollY, node: n });
      }
    }
    boxes.sort((a, b) => a.top - b.top);
    const lines = [];
    for (const box of boxes) {
      const last = lines[lines.length - 1];
      const mid = (box.top + box.bottom) / 2;
      if (last && mid > last.top && mid < last.bottom) {
        last.top = Math.min(last.top, box.top);
        last.bottom = Math.max(last.bottom, box.bottom);
        last.nodes.push(box.node);
      } else {
        lines.push({ top: box.top, bottom: box.bottom, nodes: [box.node] });
      }
    }
    return lines;
  }

  function moveMark(down) {
    const lines = screenLines();
    if (!lines.length) return;
    const outline = document.documentElement.classList.contains('sh-outline');
    const inset = outline ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fx-inset')) || 0 : 0;
    const viewTop = scrollY + inset + 8;
    const viewBottom = scrollY + innerHeight - document.getElementById('shortcuts').offsetHeight - inset - 8;
    let next;
    if (!marked) {
      // Starts on the first line on screen going down, the last going up.
      const seen = lines.filter((l) => l.top >= viewTop && l.bottom <= viewBottom);
      next = down ? seen[0] ?? lines[0] : seen[seen.length - 1] ?? lines[lines.length - 1];
    } else {
      const at = (marked.top + marked.bottom) / 2;
      next = down ? lines.find((l) => l.top > at) : lines.filter((l) => l.bottom < at).pop();
      if (!next) return;
    }
    marked = next;
    const box = document.getElementById('console').getBoundingClientRect();
    const column = screen.getBoundingClientRect();
    Object.assign(mark.style, {
      top: `${marked.top - (box.top + scrollY) - 1}px`,
      height: `${marked.bottom - marked.top + 2}px`,
      left: `${column.left - box.left - 4}px`,
      width: `${column.width + 8}px`,
    });
    if (highlights) highlights.set('line-mark', new Highlight(...lineRanges(marked)));
    else mark.classList.add('is-on');
    // Keeps it on screen, a whole line at a time.
    const line = lineHeight();
    const by = marked.bottom > viewBottom ? Math.ceil((marked.bottom - viewBottom) / line) * line
      : marked.top < viewTop ? -Math.ceil((viewTop - marked.top) / line) * line : 0;
    if (by) scrollBy({ top: by, behavior: 'instant' });
  }
  // The line's characters: of each text node on it, the run whose boxes sit on the line.
  function lineRanges(line) {
    const probe = document.createRange();
    return line.nodes.map((node) => {
      let first = -1, last = -1;
      for (let i = 0; i < node.data.length; i++) {
        probe.setStart(node, i);
        probe.setEnd(node, i + 1);
        const box = probe.getClientRects()[0];
        if (!box) continue;
        const mid = (box.top + box.bottom) / 2 + scrollY;
        if (mid > line.top && mid < line.bottom) {
          if (first < 0) first = i;
          last = i;
        } else if (first >= 0) {
          break;
        }
      }
      const range = document.createRange();
      range.setStart(node, Math.max(0, first));
      range.setEnd(node, last + 1);
      return range;
    });
  }
  function clearMark() {
    marked = null;
    mark.classList.remove('is-on');
    if (highlights) highlights.delete('line-mark');
  }
  // Enter: the first command, link or photo on the line.
  function openMark() {
    for (const node of marked.nodes) {
      const target = node.parentElement.closest('a, button, [data-show], [data-lightbox]');
      if (target) {
        clearMark();
        target.click();
        return;
      }
    }
  }

  addEventListener('keydown', (e) => {
    if (e.target === input || e.ctrlKey || e.metaKey || e.altKey) return;
    if (lightbox.classList.contains('is-open') || document.getElementById('gate')?.isConnected) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      moveMark(e.key === 'ArrowDown');
    } else if (e.key === 'Enter' && marked) {
      e.preventDefault();
      openMark();
    } else if (e.key === 'Escape' && marked) {
      clearMark();
      input.focus({ preventScroll: true });
    } else if (e.key.length === 1 && marked) {
      clearMark();
      input.focus({ preventScroll: true });   // the key then types into the prompt
    }
  });
  // Anything else moves the screen on: the highlight goes.
  input.addEventListener('focus', clearMark);
  addEventListener('resize', clearMark);
  addEventListener('pointerdown', clearMark);
  new MutationObserver(() => { if (marked && !marked.nodes[0].isConnected) clearMark(); }).observe(screen, { childList: true });

  document.addEventListener('click', (e) => {
    const shown = e.target.closest('[data-show]');
    if (shown) {
      showFrom(shown);
      return;
    }
    const button = e.target.closest('[data-run]');
    if (button) {
      submit(button.dataset.run, { typed: true });
      if (finePointer) input.focus({ preventScroll: true });
      return;
    }
    // Clicking empty console space puts you back at the prompt, like a real terminal.
    // Desktop only, so tapping around on a phone doesn't keep opening the keyboard.
    if (finePointer && !e.target.closest('a, button, [data-lightbox], figure, #lightbox')
        && !String(getSelection())) {
      input.focus({ preventScroll: true });
    }
  });

  addEventListener('hashchange', () => {
    const hash = location.hash.slice(1).toLowerCase();
    const name = ALIASES[hash] || hash;
    if (COMMANDS[name]) submit(name, { typed: true });
  });

  /* ---------- boot ---------- */

  // Resolves when the intro starts fading out (or right away if there is none), so the
  // first screen is already printing underneath instead of flashing an empty terminal.
  function whenIntroLeaving() {
    return new Promise((resolve) => {
      const gate = document.getElementById('gate');
      if (!gate || gate.classList.contains('is-leaving')) return resolve();
      const observer = new MutationObserver(() => {
        if (gate.isConnected && !gate.classList.contains('is-leaving')) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(gate, { attributes: true, attributeFilter: ['class'] });
      observer.observe(document.body, { childList: true });
    });
  }

  // Resolves once the intro is fully removed; focus waits for this so the
  // intro's skip keys never land in the prompt.
  function whenIntroGone() {
    return new Promise((resolve) => {
      if (!document.getElementById('gate')) return resolve();
      new MutationObserver((_, observer) => {
        if (document.getElementById('gate')) return;
        observer.disconnect();
        resolve();
      }).observe(document.body, { childList: true });
    });
  }

  whenIntroLeaving().then(async () => {
    if (ran.length) {
      // Refreshed mid-session: re-print everything instantly and land at the prompt.
      queue = queue.then(async () => {
        restoring = true;
        try {
          for (const text of ran) await run(text);
        } finally {
          restoring = false;
        }
      }).catch((error) => {
        // A broken saved session shouldn't leave the prompt hidden.
        console.error(error);
      });
      await queue;
      document.getElementById('console').classList.remove('is-booting');
      scrollTo({ top: document.documentElement.scrollHeight });
      return;
    }

    // Read a linked section (#projects) before whoami runs, since whoami rewrites the hash.
    const hash = location.hash.slice(1).toLowerCase();
    const linked = ALIASES[hash] || hash;
    await submit('whoami', { typed: true });
    document.getElementById('console').classList.remove('is-booting');
    if (COMMANDS[linked] && linked !== 'whoami' && linked !== 'clear') submit(linked, { typed: true });
  });

  whenIntroGone().then(() => {
    if (finePointer) input.focus({ preventScroll: true });
  });
})();
