/*
 * main.js - the whole front-end of the Mau Tales scrapbook site.
 *
 * Reading order (search for the "====" banners):
 *   1. SETUP            smooth scrolling (Lenis), small helpers, device checks
 *   2. SMALL EFFECTS    torn paper edges, handwriting, paper-plane cursor, drag physics,
 *                       idle flutter, hanging cards, music button, contact form, YouTube popup
 *   3. SCROLL SCENES    build(): the animation for each section (pop-in, collage, services, envelope)
 *   4. PAGE TURN        also inside build(): the 3D page curl (three.js) that turns between sections
 *   5. LOADING COVER    boot(): the book cover + counter, then starts everything
 *
 * Handy globals for the test scripts in the repo root: window.__ready, __lenis, __ST, __snaps.
 */

import gsap from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import * as THREE from 'three';
import {toCanvas, getFontEmbedCSS} from 'html-to-image';

gsap.registerPlugin(ScrollTrigger);
window.__ST = ScrollTrigger;

/* ===================== 1. SETUP ===================== */
// $ = find one element, $$ = find all, mobile = narrow screen, fine = real mouse (not touch)
const $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => [...r.querySelectorAll(s)];
const mobile = matchMedia('(max-width:860px)').matches,
  // phone scroll: upright phones get a simple, naturally scrolling scrapbook (class set by the head script)
  PS = document.documentElement.classList.contains('ps'),
  // phone book: upright phones turn fixed full-screen pages with the 3D curl, driven by vertical scroll flicks
  PB = document.documentElement.classList.contains('pb'),
  fine = matchMedia('(pointer:fine)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);
// phone book: photos/stickers of the later pages are written as data-src / data-srcset so they don't compete with the
// first page while it loads. They are filled in once the site is ready (or straight away everywhere else, and in ?snap
// so the build-time page textures always contain every image).
const LATE = 'img[data-src],source[data-srcset],video[data-src]';
const fillLate = () => {
  $$(LATE).forEach(el => {
    if (el.dataset.srcset) {
      el.setAttribute('srcset', el.dataset.srcset);
      delete el.dataset.srcset;
    }
    if (el.dataset.src) {
      el.setAttribute('src', el.dataset.src);
      delete el.dataset.src;
    }
  });
};
const deferLate = PB && !new URLSearchParams(location.search).has('snap');
if (!deferLate) fillLate();
else {
  const later = () => {
    const t0 = Date.now();
    const c = () => (window.__ready || Date.now() - t0 > 20000 ? setTimeout(fillLate, 300) : setTimeout(c, 100));
    c();
  };
  if (document.readyState === 'complete') later();
  else addEventListener('load', later);
}
// Lenis gives the buttery smooth scrolling; it is paused until the loading cover finishes.
// Upright phones use the browser's own scrolling instead.
const lenis = PS || PB
  ? {velocity: 0, on() {}, raf() {}, start() {}, stop() {}}
  : new Lenis({lerp: 0.085, wheelMultiplier: 0.9});
window.__lenis = lenis;
lenis.stop();
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add(t => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);
history.scrollRestoration = 'manual';
scrollTo(0, 0);

/* ===================== 2. SMALL EFFECTS ===================== */
// Torn edges: gives each .torn paper a random ragged clip-path outline
function torn(el, a = 1.6) {
  const p = [],
    n = 22;
  const j = () => rnd(0, a);
  for (let i = 0; i <= n; i++) p.push(`${(i / n) * 100}% ${j()}%`);
  for (let i = 1; i <= n; i++) p.push(`${100 - j()}% ${(i / n) * 100}%`);
  for (let i = n - 1; i >= 0; i--) p.push(`${(i / n) * 100}% ${100 - j()}%`);
  for (let i = n - 1; i > 0; i--) p.push(`${j()}% ${(i / n) * 100}%`);
  el.style.clipPath = `polygon(${p.join(',')})`;
}
$$('.torn').forEach(e => torn(e, e.classList.contains('cv-label') ? 2.4 : 1.4));

// Handwriting: svg.hw text is split per letter and 'written' by animating the stroke (buildHW sets up, drawHW plays)
const NS = 'http://www.w3.org/2000/svg';
function buildHW(svg) {
  const t = document.createElementNS(NS, 'text'),
    s = +svg.dataset.size || 120;
  t.setAttribute('font-size', s);
  t.setAttribute('y', s);
  [...svg.dataset.text].forEach(c => {
    const ts = document.createElementNS(NS, 'tspan');
    ts.textContent = c;
    t.appendChild(ts);
  });
  svg.appendChild(t);
  const b = t.getBBox();
  svg.setAttribute('viewBox', `${b.x - 8} ${b.y - 6} ${b.width + 16} ${b.height + 12}`);
  const ts = $$('tspan', t).filter(x => x.textContent.trim());
  ts.forEach(x => {
    x.style.strokeDasharray = s * 5;
    x.style.strokeDashoffset = s * 5;
  });
  svg._ts = ts;
  svg._s = s;
}
function drawHW(svg, d = 1) {
  const tl = gsap.timeline();
  tl.to(svg._ts, {
    strokeDashoffset: 0,
    duration: 0.9 * d,
    stagger: 0.11 * d,
    ease: 'power1.inOut',
  }).to(svg._ts, {fillOpacity: 1, duration: 0.5, stagger: 0.08 * d}, 0.45 * d);
  return tl;
}
function drawPath(svg, d = 1.1) {
  const ps = $$('path', svg);
  ps.forEach(p => {
    const L = p.getTotalLength();
    p.style.strokeDasharray = L;
    p.style.strokeDashoffset = L;
  });
  return gsap.to(ps, {strokeDashoffset: 0, duration: d, stagger: 0.25, ease: 'power2.inOut'});
}

// Custom cursor: a little paper plane that follows the mouse (desktop only)
const cur = $('#cursor');
if (fine && !mobile) {
  let x = innerWidth / 2,
    y = innerHeight / 2,
    cx = x,
    cy = y,
    ang = 0;
  addEventListener('pointermove', e => {
    x = e.clientX;
    y = e.clientY;
  });
  gsap.ticker.add(() => {
    const dx = x - cx,
      dy = y - cy;
    cx += dx * 0.22;
    cy += dy * 0.22;
    if (Math.hypot(dx, dy) > 2)
      ang += ((((Math.atan2(dy, dx) * 180) / Math.PI + 45 - ang + 540) % 360) - 180) * 0.15;
    cur.style.transform = `translate(${cx}px,${cy}px) rotate(${ang}deg)`;
  });
  document.addEventListener('pointerover', e => {
    const d = e.target.closest('.drag'),
      l = e.target.closest('a,button,input,textarea');
    cur.classList.toggle('on', !!d);
    cur.classList.toggle('link', !!l && !d);
  });
} else cur.remove();

// Drag physics: .drag items (photos, polaroids) can be picked up, tilt with speed and glide when released
let zTop = 20;
function physics(el) {
  const st = {x: 0, y: 0, vx: 0, vy: 0, on: false, moved: 0};
  const g = p => gsap.getProperty(el, p);
  el.addEventListener('pointerdown', e => {
    if (e.button) return;
    st.on = true;
    st.moved = 0;
    st.px = e.clientX;
    st.py = e.clientY;
    st.x = g('x');
    st.y = g('y');
    st.vx = st.vy = 0;
    el.setPointerCapture(e.pointerId);
    el.classList.add('lift');
    el.style.zIndex = ++zTop;
    gsap.to(el, {scale: 1.07, duration: 0.3, ease: 'back.out(3)'});
    gsap.killTweensOf(el, 'x,y,rotationX,rotationY');
  });
  el.addEventListener('pointermove', e => {
    if (!st.on) return;
    const dx = e.clientX - st.px,
      dy = e.clientY - st.py;
    st.px = e.clientX;
    st.py = e.clientY;
    st.moved += Math.abs(dx) + Math.abs(dy);
    st.x += dx;
    st.y += dy;
    st.vx = st.vx * 0.5 + dx * 0.5;
    st.vy = st.vy * 0.5 + dy * 0.5;
    gsap.set(el, {
      x: st.x,
      y: st.y,
      rotationY: gsap.utils.clamp(-35, 35, st.vx * 2.2),
      rotationX: gsap.utils.clamp(-35, 35, -st.vy * 2.2),
      rotation: '+=' + st.vx * 0.12,
    });
  });
  const up = () => {
    if (!st.on) return;
    st.on = false;
    el.classList.remove('lift');
    gsap.to(el, {
      x: st.x + st.vx * 14,
      y: st.y + st.vy * 14,
      rotation: '+=' + st.vx * 1.2,
      duration: 1.1,
      ease: 'power3.out',
    });
    gsap.to(el, {rotationX: 0, rotationY: 0, scale: 1, duration: 1.6, ease: 'elastic.out(1,.35)'});
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener(
    'click',
    e => {
      if (st.moved > 6) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
}

// Moments collage: each photo gets a wrapper so the scroll animation and the drag don't fight

/* ===================== 6. PHONE BOOK: page set-up =====================
 * Upright phones: a scroll-driven page-turning book. Builds the page list before anything else runs, so cloned
 * pages (second Services / Content pages) get the same click handlers as the originals.
 * Order: hero, [chapter] moments, [chapter] about, [chapter] services "what I do", services "why work with me",
 *        [chapter] content shorts, content latest videos, [chapter] contact. */
const PB_SMALL = {"/img/hero/crown.webp": "/img/hero/m/crown.webp", "/img/contact/youtube.webp": "/img/contact/m/youtube.webp", "/img/contact/insta.webp": "/img/contact/m/insta.webp", "/img/hero/hero_pic.webp": "/img/hero/m/hero_pic.webp", "/img/hero/film1.webp": "/img/hero/m/film1.webp", "/img/hero/pic1.webp": "/img/hero/m/pic1.webp", "/img/hero/pic4.webp": "/img/hero/m/pic4.webp", "/img/hero/note_top.webp": "/img/hero/m/note_top.webp", "/img/hero/note_bottom.webp": "/img/hero/m/note_bottom.webp", "/img/services/cam.webp": "/img/services/m/cam.webp", "/img/services/coffee.webp": "/img/services/m/coffee.webp", "/img/about/flower1.webp": "/img/about/m/flower1.webp", "/img/about/6.webp": "/img/about/m/6.webp", "/img/hero/pic5.webp": "/img/hero/m/pic5.webp", "/img/hero/pic6.webp": "/img/hero/m/pic6.webp", "/img/hero/pic3.webp": "/img/hero/m/pic3.webp", "/img/about/heart.webp": "/img/about/m/heart.webp", "/img/about/star.webp": "/img/about/m/star.webp", "/img/about/flower2.webp": "/img/about/m/flower2.webp", "/img/about/tag1.webp": "/img/about/m/tag1.webp", "/img/about/cam.webp": "/img/about/m/cam.webp", "/img/services/mau.webp": "/img/services/m/mau.webp", "/img/services/flowers.webp": "/img/services/m/flowers.webp", "/img/contact/contact_me.webp": "/img/contact/m/contact_me.webp", "/img/contact/mail.webp": "/img/contact/m/mail.webp", "/img/contact/response_time.webp": "/img/contact/m/response_time.webp", "/img/contact/send_letter.webp": "/img/contact/m/send_letter.webp", "/img/contact/seal.webp": "/img/contact/m/seal.webp", "/yt/s2mBiQzp1Uc.webp": "/yt/m/s2mBiQzp1Uc.webp", "/yt/yXhniFOILDA.webp": "/yt/m/yXhniFOILDA.webp", "/yt/xyJa-wStcCM.webp": "/yt/m/xyJa-wStcCM.webp", "/yt/GvJLfmbod4s.webp": "/yt/m/GvJLfmbod4s.webp", "/yt/KFBepyrHDAg.webp": "/yt/m/KFBepyrHDAg.webp", "/yt/WckXw83NMFE.webp": "/yt/m/WckXw83NMFE.webp", "/yt/VPUOnl-RxGg.webp": "/yt/m/VPUOnl-RxGg.webp", "/img/hero/pic2.webp": "/img/hero/m/pic2.webp", "/img/about/15.webp": "/img/about/m/15.webp", "/img/about/tag2.webp": "/img/about/m/tag2.webp", "/img/services/book.webp": "/img/services/m/book.webp", "/img/services/pen.webp": "/img/services/m/pen.webp", "/img/contact/available_for.webp": "/img/contact/m/available_for.webp", "/img/contact/telephone.webp": "/img/contact/m/telephone.webp"}; // phone-sized copies (3x the displayed size) of the chapter stickers
const PB_PAGES = [];
function preparePhoneBook() {
  const main = $('main');
  const chapters = {
    moments: ['01', 'moments', 'a peek into my favorite days ✿', '/img/about/flower1.webp'],
    about: ['02', 'about me', 'the girl behind all these little stories ♡', '/img/about/flower2.webp'],
    services: ['03', 'work with me', 'got an idea? let’s make something lovely ✿', '/img/services/coffee.webp'],
    content: ['04', 'my content', 'press play on my everyday adventures ♡', '/img/services/cam.webp'],
    contact: ['05', 'contact', 'psst… i’d love to hear from you ✉', '/img/services/flowers.webp'],
  };
  const title = key => {
    const [num, name, line, sticker] = chapters[key];
    const sec = document.createElement('section');
    sec.id = 'ch-' + key;
    sec.className = 'spread pb-title pb-ch-' + key;
    sec.setAttribute('aria-label', 'chapter ' + num + ' · ' + name);
    sec.innerHTML =
      '<div class="sheet"><div class="pb-card">' +
      '<i class="pb-card-paper torn" aria-hidden="true"></i>' +
      '<i class="tape pb-tape t1" aria-hidden="true"></i><i class="tape pb-tape t2" aria-hidden="true"></i>' +
      '<p class="type pb-num">chapter ' + num + '</p>' +
      '<h2 class="pb-name"><svg class="hw" data-size="150" data-text="' + name + '"></svg></h2>' +
      '<i class="pb-rule" aria-hidden="true"></i>' +
      '<p class="hand pb-line">' + line + '</p>' +
      '<img class="pb-sticker" src="' + (PB_SMALL[sticker] || sticker) + '" alt="" />' +
      '<svg class="doo pb-star" viewBox="0 0 60 60" aria-hidden="true"><path d="M30 6l6 17 18 1-14 11 5 18-15-10-15 10 5-18L6 24l18-1z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/></svg>' +
      '<p class="hand pb-next">turn the page ↓</p>' +
      '</div></div>';
    $$('.torn', sec).forEach(e => torn(e, 1.6));
    return sec;
  };
  const stripIds = root => {
    $$('[id]', root).forEach(e => e.removeAttribute('id'));
  };
  // chapter title pages before each section
  for (const key of ['moments', 'about', 'services', 'content', 'contact']) $('#' + key).before(title(key));

  // services page 2: "why work with me" (honest fresh-creator framing: no collabs yet, so no brands / stats / rates)
  {
    const s1 = $('#services'),
      s3 = s1.cloneNode(true),
      s2 = s1.cloneNode(true);
    s3.id = 'services3';
    stripIds(s3);
    s2.id = 'services2';
    stripIds(s2);
    s1.after(s3);
    s3.after(s2);
    s1.classList.add('pb-svc1');
    s3.classList.add('pb-svc3');
    s2.classList.add('pb-svc2');
    // page 1 keeps the first 4 collab cards, the new page after it holds the remaining 6 (big and readable)
    $$('.hang', s1).forEach((h, i) => i >= 4 && h.remove());
    $$('.hang', s3).forEach((h, i) => i < 4 && h.remove());
    const hm = document.createElement('div');
    hm.className = 'pb-more-head';
    hm.innerHTML =
      '<p class="type">chapter 03 · work with me</p><h3 class="pb-more-title"><svg class="hw light" data-size="150" data-text="more services"></svg></h3><p class="hand pb-more-sub">and a few more ways we can create together ♡</p>';
    $('.sv-track', s3).prepend(hm);
    const end = $('.sv-end', s2);
    end.classList.add('pb-why');
    const h2 = document.createElement('h3');
    h2.className = 'pb-subhead';
    h2.innerHTML = '<small>chapter 03 · work with me</small>why work with me';
    const why = document.createElement('p');
    why.className = 'pb-why-text';
    why.textContent =
      'I’m an engineering student and lifestyle creator sharing everyday stories about travel, fashion, beauty and café hopping — open to my first collaborations with brands that feel like me.';
    const fresh = document.createElement('p');
    fresh.className = 'pb-why-heart';
    fresh.textContent = 'early collabs get my full heart & attention ♡';
    const old = $('.hand', end);
    const cta = document.createElement('a');
    cta.className = 'pb-collab';
    cta.href = '#contact';
    cta.textContent = old.textContent.trim();
    old.replaceWith(cta);
    end.prepend(h2);
    cta.before(why, fresh);
    end.appendChild($('.nh-sv', s2));
  }

  // content: page 1 = channel + shorts, page 2 = latest videos
  {
    const c1 = $('#content'),
      c2 = c1.cloneNode(true);
    c2.id = 'content2';
    stripIds(c2);
    c1.after(c2);
    c1.classList.add('pb-con1');
    c2.classList.add('pb-con2');
    const lab = document.createElement('p');
    lab.className = 'hand pb-con2-head';
    lab.textContent = 'latest videos ↓';
    $('.sheet', c2).appendChild(lab);
  }
  // photos can't be dragged on phones
  const sub = $('.mo-head .sub');
  if (sub) sub.textContent = 'little pieces of the mau tales ♡';
  PB_PAGES.push(
    '#hero',
    '#ch-moments',
    '#moments',
    '#ch-about',
    '#about',
    '#ch-services',
    '#services',
    '#services3',
    '#services2',
    '#ch-content',
    '#content',
    '#content2',
    '#ch-contact',
    '#contact'
  );
  main.dataset.pbPages = PB_PAGES.length;
}
if (PB) preparePhoneBook();

// desktop (and landscape tablets): Services becomes three page-turn spreads, like the phone book:
// 'my services' with the first 4 cards, 'more services' with the remaining 6, then 'why work with me'.
const DK = !PB && !PS && !mobile;
// desktop book: a chapter title spread before each chapter (title card on the left page, a short intro note on the right)
function prepareDesktopChapters() {
  const chapters = {
    moments: ['01', 'moments', 'a peek into my favorite days ✿', '/img/about/flower1.webp', 'little pieces of the Mau Tales ♡'],
    about: ['02', 'about me', 'the girl behind all these little stories ♡', '/img/about/flower2.webp', 'coffee first, always ☕'],
    services: ['03', 'work with me', 'got an idea? let’s make something lovely ✿', '/img/services/coffee.webp', 'open for collabs ✿'],
    content: ['04', 'my content', 'press play on my everyday adventures ♡', '/img/services/cam.webp', 'new vlogs, pinky promise ✿'],
    contact: ['05', 'contact', 'psst… i’d love to hear from you ✉', '/img/services/flowers.webp', 'let’s create something beautiful together ♡'],
  };
  for (const key of Object.keys(chapters)) {
    const [num, name, line, sticker, note] = chapters[key];
    const sec = document.createElement('section');
    sec.id = 'dk-ch-' + key;
    sec.className = 'spread dk-title dk-ch-' + key;
    sec.setAttribute('aria-label', 'chapter ' + num + ' · ' + name);
    sec.innerHTML =
      '<div class="sheet"><div class="dk-title-l"><div class="pb-card">' +
      '<i class="pb-card-paper torn" aria-hidden="true"></i>' +
      '<i class="tape pb-tape t1" aria-hidden="true"></i><i class="tape pb-tape t2" aria-hidden="true"></i>' +
      '<p class="type pb-num">chapter ' + num + '</p>' +
      '<h2 class="pb-name"><svg class="hw" data-size="150" data-text="' + name + '"></svg></h2>' +
      '<i class="pb-rule" aria-hidden="true"></i>' +
      '<p class="hand pb-line">' + line + '</p>' +
      '<img class="pb-sticker" src="' + sticker + '" alt="" />' +
      '<svg class="doo pb-star" viewBox="0 0 60 60" aria-hidden="true"><path d="M30 6l6 17 18 1-14 11 5 18-15-10-15 10 5-18L6 24l18-1z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/></svg>' +
      '<p class="hand pb-next">turn the page →</p>' +
      '</div></div>' +
      '<div class="dk-title-r"><div class="dk-note"><i class="tape dk-note-tape" aria-hidden="true"></i>' +
      '<p class="type">chapter ' + num + ' · ' + name + '</p>' +
      '<p class="hand dk-note-text">' + note + '</p>' +
      '<img class="dk-note-sticker" src="' + sticker + '" alt="" />' +
      '</div></div></div>';
    $('#' + key).before(sec);
  }
  $$('.dk-title .torn').forEach(e => torn(e, 1.6));
}
if (DK) prepareDesktopChapters();
function prepareDesktopServices() {
  const stripIds = root => {
    $$('[id]', root).forEach(e => e.removeAttribute('id'));
  };
  const s1 = $('#services'),
    s3 = s1.cloneNode(true),
    s2 = s1.cloneNode(true);
  s3.id = 'services3';
  stripIds(s3);
  s2.id = 'services2';
  stripIds(s2);
  s1.after(s3);
  // desktop: 'more services' (left page) and 'why work with me' (right page) share one spread
  s3.classList.add('dk-svc-merged');
  s1.classList.add('dk-svc1');
  s3.classList.add('dk-svc3');
  s2.classList.add('dk-svc2');
  $$('.hang', s1).forEach((h, i) => i >= 4 && h.remove());
  $$('.hang', s3).forEach((h, i) => i < 4 && h.remove());
  const hm = document.createElement('div');
  hm.className = 'dk-more-head';
  hm.innerHTML =
    '<p class="type">chapter 03 · work with me</p><h3 class="dk-more-title"><svg class="hw" data-size="150" data-text="more services"></svg></h3><p class="hand dk-more-sub">and a few more ways we can create together ♡</p>';
  $('.sheet', s3).appendChild(hm);
  const end = $('.sv-end', s2);
  end.classList.add('dk-why');
  const h2 = document.createElement('h3');
  h2.className = 'dk-subhead';
  h2.innerHTML = '<small>chapter 03 · work with me</small>why work with me';
  const why = document.createElement('p');
  why.className = 'dk-why-text';
  why.textContent =
    'I’m an engineering student and lifestyle creator sharing everyday stories about travel, fashion, beauty and café hopping — open to my first collaborations with brands that feel like me.';
  const fresh = document.createElement('p');
  fresh.className = 'dk-why-heart';
  fresh.textContent = 'early collabs get my full heart & attention ♡';
  const old = $('.hand', end);
  const cta = document.createElement('a');
  cta.className = 'dk-collab';
  cta.href = '#contact';
  cta.textContent = old.textContent.trim();
  old.replaceWith(cta);
  end.prepend(h2);
  cta.before(why, fresh);
  end.appendChild($('.nh-sv', s2));
  const whyWrap = document.createElement('div');
  whyWrap.className = 'dk-why-page';
  whyWrap.appendChild(end);
  $('.sheet', s3).appendChild(whyWrap);
  // desktop: the 'What I Do' notebook in the bottom-left corner becomes a latte cup + torn coffee note
  const intro = $('.sv-intro', s1);
  const coffee = document.createElement('div');
  coffee.className = 'dk-coffee';
  coffee.setAttribute('aria-hidden', 'true');
  coffee.innerHTML =
    '<img class="dk-latte" src="/img/services/latte.webp" alt="" />' +
    '<div class="dk-coffee-note"><i class="dk-coffee-paper torn"></i><i class="tape dk-coffee-tape"></i>' +
    '<p class="hand">let\u2019s brew<br />some ideas<br />together <span class="dk-coffee-cup">\u2615</span> <span class="dk-coffee-heart">\u2661</span></p>' +
    '<span class="dk-coffee-hearts">\u2661<br />\u2661</span></div>';
  intro.appendChild(coffee);
  torn($('.torn', coffee), 1.8);
}
if (DK) prepareDesktopServices();

const items = $$('.collage .c');
items.forEach(it0 => {
  // phone: a sticker wrapped in <picture> (phone-sized copy) moves together with its <picture>
  const it = it0.parentElement && it0.parentElement.tagName === 'PICTURE' ? it0.parentElement : it0;
  const w = document.createElement('div');
  w.className = 'cw';
  it.before(w);
  w.appendChild(it);
});
// phone scroll: polaroids stay put (scrolling over a photo must never move it)
if (!PS && !PB) $$('.drag').forEach(physics);

// Idle flutter: items gently sway and shift with the mouse. Only items near the screen are updated (IntersectionObserver)
const flut = $$('.drag,.stkr').map(e => ({
  e,
  ph: rnd(0, 6.28),
  sp: rnd(0.6, 1.2),
  d: +(e.dataset.d || rnd(1, 4)),
}));
let mx = 0,
  my = 0;
addEventListener('pointermove', e => {
  mx = e.clientX / innerWidth - 0.5;
  my = e.clientY / innerHeight - 0.5;
});
// only elements on (or near) screen get style writes; off-screen ones pick up the same time-based pose when they return
const vis = new Set(),
  io = new IntersectionObserver(
    es => es.forEach(x => (x.isIntersecting ? vis.add(x.target) : vis.delete(x.target))),
    {rootMargin: '25% 25%'}
  );
flut.forEach(f => io.observe(f.e));
let smx = 0,
  smy = 0;
gsap.ticker.add(t => {
  smx += (mx - smx) * 0.06;
  smy += (my - smy) * 0.06;
  for (const f of flut) {
    if (!vis.has(f.e)) continue;
    if (PS || PB) return; // phone scroll: photos stay perfectly still
    f.e.style.rotate = `${Math.sin(t * f.sp + f.ph) * 0.9}deg`;
    if (!mobile)
      f.e.style.translate = `${(+f.e.dataset.sx || 0) - smx * f.d * 9}px ${-smy * f.d * 7}px`;
  }
});

// Hanging cards on the string (services section): placed along a curve and swing with scroll speed
const hangs = $$('.hang');
function layoutHangs() {
  if (mobile) return;
  const line = $('.line'),
    W = line.offsetWidth,
    H = innerHeight;
  hangs.forEach((h, i) => {
    const t = (i + 0.5) / hangs.length,
      yy = 0.1 * (1 - t) ** 2 + 2 * t * (1 - t) * 1.1 + 0.1 * t * t;
    h.style.left = t * W - h.offsetWidth / 2 + 'px';
    h.style.top = H * 0.12 + H * 0.14 * yy - 14 + (i % 2) * H * 0.05 + 'px';
  });
}
const sw = hangs.map(() => ({a: 0, v: 0}));
let lastV = 0;
if (!PS && !PB && !DK)
  gsap.ticker.add(() => {
    const v = lenis.velocity || 0;
    lastV += (v - lastV) * 0.2;
    hangs.forEach((h, i) => {
      const s = sw[i];
      s.v += -s.a * 0.035 - s.v * 0.06 + -lastV * 0.012;
      s.a += s.v;
      if (!vis.has(h)) return;
      h.style.transform = `rotate(${s.a + Math.sin(performance.now() / 900 + i) * 1.2}deg)`;
    });
  });
hangs.forEach(h => io.observe(h));
hangs.forEach((h, i) =>
  h.addEventListener('pointerenter', e => {
    sw[i].v += (e.movementX || 4) * 0.25;
  })
);

// 'Play our song' button: a mini cassette; its reels spin only while the audio is playing
const mus = $('#music'),
  mb = $('#musicBtn');
function syncMusic() {
  const playing = !mus.paused && !mus.ended;
  mb.classList.toggle('on', playing);
  mb.setAttribute('aria-pressed', String(playing));
  mb.setAttribute('aria-label', playing ? 'Pause music' : 'Play music');
  $('small', mb).textContent = 'music';
}
mb.onclick = () => {
  if (mus.paused) {
    mus.volume = 0.5;
    mus.play().then(syncMusic).catch(syncMusic);
  } else {
    mus.pause();
  }
  syncMusic();
};
['play', 'pause', 'ended', 'error'].forEach(ev => mus.addEventListener(ev, syncMusic));
// Contact form: opens the visitor's email app with the message filled in (no server). Also smooth-scrolls #anchor links
$('#letter').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target);
  location.href = `mailto:mansip1007@gmail.com?subject=${encodeURIComponent('Hello Mau! — ' + (f.get('brand') || f.get('name')))}&body=${encodeURIComponent(`Dear Mau,\n\n${f.get('msg')}\n\n— ${f.get('name')} (${f.get('email')})${f.get('brand') ? '\n' + f.get('brand') : ''}`)}`;
});
$$('a[href^="#"]').forEach(a =>
  a.addEventListener('click', e => {
    e.preventDefault();
    const t = $(a.getAttribute('href'));
    if (PS) {
      if (t) {
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        t.scrollIntoView({block: 'start', behavior: reduce ? 'instant' : 'smooth'});
        history.replaceState(null, '', a.getAttribute('href'));
      }
      return;
    }
    t && lenis.scrollTo(t, {duration: 1.6});
  })
);

// YouTube popup: clicking a video thumbnail opens it in an overlay instead of leaving the site
{
  const box = $('#ytbox'),
    fr = $('.yt-fr', box),
    inn = $('.yt-in', box),
    out = $('.yt-out', box);
  const close = () => {
    box.hidden = true;
    fr.innerHTML = '';
    lenis.start();
    if (PS) document.body.classList.remove('ps-modal');
  };
  $$('[data-yt]').forEach(a =>
    a.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      const id = a.dataset.yt;
      inn.classList.toggle('short', !!a.dataset.short);
      fr.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="${a.title.replace(/"/g, '&quot;')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
      out.href = a.href;
      box.hidden = false;
      lenis.stop();
      if (PS) document.body.classList.add('ps-modal');
    })
  );
  $('.yt-x', box).onclick = close;
  box.addEventListener('click', e => {
    if (e.target === box) close();
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && !box.hidden) close();
  });
}

/* ===================== 3. SCROLL SCENES ===================== */
// popIn: reveals a section's stickers, tape, handwriting and doodles when it scrolls into view
function popIn(scope, trig) {
  const pops = $$('.pop', scope),
    tapes = $$('.tape', scope),
    docs = $$('.doodle', scope),
    hws = $$('svg.hw', scope);
  const tl = gsap.timeline({
    paused: !!trig,
    scrollTrigger: trig ? {trigger: trig, start: 'top 65%', once: true} : undefined,
  });
  hws.forEach((s, i) => tl.add(drawHW(s, 0.8), i * 0.4));
  tl.from(
    pops,
    {scale: 0, rotation: () => rnd(-40, 40), duration: 0.9, stagger: 0.07, ease: 'back.out(2.6)'},
    0.15
  );
  tl.from(
    tapes,
    {
      scaleX: 0,
      transformOrigin: '0% 50%',
      opacity: 0,
      duration: 0.6,
      stagger: 0.06,
      ease: 'power3.out',
    },
    0.3
  );
  docs.forEach(d => tl.add(drawPath(d), 0.8));
  return tl;
}

/* ===================== 6. PHONE SCROLL =====================
 * Upright phones: one normal, native scrolling page. No Lenis, no pinning, no page turns.
 * Everything stays where it is placed; each section fades in once when it first enters view. */
function buildPhoneScroll() {
  // torn-paper edges between the chapters
  const sections = $$('main > section.spread');
  sections.forEach((sec, i) => {
    if (!i) return;
    const edge = document.createElement('i');
    edge.className = 'ps-torn';
    edge.setAttribute('aria-hidden', 'true');
    $('.sheet', sec).appendChild(edge);
  });

  // group the hero portrait and its stickers, above a separate row of two polaroids
  const heroPics = $('#hero .pg-r');
  const portrait = document.createElement('div');
  portrait.className = 'ps-portrait';
  heroPics.prepend(portrait);
  $$('.kraftback,.hero-pic,.film,.note,.nb,.coffee,.d-arrow,.note-hand', heroPics).forEach(e =>
    portrait.appendChild(e)
  );
  $('#hero h1').appendChild($('#hero .h-crown'));

  // handwritten notes close their chapters instead of floating at the top
  $('#about .sheet').appendChild($('#about .nh-ab'));

  // photos can't be dragged on phones, so don't tell visitors to drag them
  $('.mo-head .sub').textContent = 'little pieces of the mau tales ♡';

  // the hero crown, title and every handwritten heading are fully visible from the start
  $$('main svg.hw').forEach(svg => {
    $$('tspan', svg).forEach(t => {
      t.style.strokeDasharray = 'none';
      t.style.strokeDashoffset = '0';
      t.style.fillOpacity = '1';
    });
  });

  // contact stickers: one roomy 2 x 2 grid
  const contacts = document.createElement('div');
  contacts.className = 'ps-contacts';
  const cl = $('#contact .ct-side.l'),
    cr = $('#contact .ct-side.r');
  cl.before(contacts);
  contacts.append(cl.children[0], cr.children[0], cl.children[1], cr.children[1]);
  cl.remove();
  cr.remove();

  // chapter headers: a short scrapbook introduction at the start of every chapter
  const chapters = [
    ['hero', 'hello', 'come on in, stay a while ♡', '/img/services/coffee.webp'],
    ['moments', 'moments', 'a peek into my favorite days ✿', '/img/about/flower1.webp'],
    ['about', 'about me', 'the girl behind all these little stories ♡', '/img/about/flower2.webp'],
    [
      'services',
      'work with me',
      'got an idea? let’s make something lovely ✿',
      '/img/about/flower2.webp',
    ],
    ['content', 'content', 'press play on my everyday adventures ♡', '/img/services/cam.webp'],
    ['contact', 'contact', 'psst… i’d love to hear from you ✉', '/img/services/flowers.webp'],
  ];
  chapters.forEach(([id, name, line, sticker], i) => {
    const sec = $('#' + id),
      sheet = $('.sheet', sec);
    const header = document.createElement('div');
    header.className = 'ps-chapter';
    const card = document.createElement('div');
    card.className = 'ps-chapter-card';
    const paper = document.createElement('i');
    paper.className = 'ps-chapter-paper';
    paper.setAttribute('aria-hidden', 'true');
    const label =
      $('.type', sec) && ['moments', 'about', 'services', 'content'].includes(id)
        ? $('.type', sec)
        : document.createElement('p');
    label.classList.add('type', 'ps-chapter-label');
    label.textContent = 'chapter 0' + (i + 1) + ' · ' + name;
    // keep the whole existing label, with the chapter number printed above its name
    const num = document.createElement('span');
    num.className = 'ps-chapter-num';
    num.textContent = 'chapter 0' + (i + 1);
    const nm = document.createElement('span');
    nm.className = 'ps-chapter-name';
    nm.textContent = name;
    label.replaceChildren(num, nm);
    const note = document.createElement('p');
    note.className = 'ps-chapter-note';
    note.textContent = line;
    const tape = document.createElement('i');
    tape.className = 'tape ps-chapter-tape';
    tape.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.className = 'ps-chapter-sticker';
    img.src = sticker;
    img.alt = '';
    card.append(paper, tape, label, note, img);
    header.append(card);
    sheet.prepend(header);
    sec.setAttribute('aria-label', 'chapter 0' + (i + 1) + ' · ' + name);
  });

  // services: two stacked blocks within the same continuous scroll
  {
    const track = $('#services .sv-track'),
      intro = $('#services .sv-intro'),
      line = $('#services .line'),
      end = $('#services .sv-end');
    const first = document.createElement('div');
    first.className = 'ps-service-page';
    const h1 = document.createElement('h3');
    h1.className = 'ps-subhead';
    h1.innerHTML = '<small>1 / 2</small>what I do';
    intro.prepend(h1);
    first.append(intro, line);

    const divider = document.createElement('div');
    divider.className = 'ps-service-divider';
    divider.setAttribute('aria-hidden', 'true');
    divider.innerHTML = '<span>✿</span>';

    end.classList.add('ps-service-page', 'ps-why');
    const h2 = document.createElement('h3');
    h2.className = 'ps-subhead';
    h2.innerHTML = '<small>chapter 03 · work with me</small>why work with me';
    const why = document.createElement('p');
    why.className = 'ps-why-text';
    const old = $('.hand', end);
    const cta = document.createElement('a');
    cta.className = 'ps-collab';
    cta.href = '#contact';
    cta.textContent = old.textContent.trim();
    cta.addEventListener('click', e => {
      e.preventDefault();
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      $('#contact').scrollIntoView({block: 'start', behavior: reduce ? 'instant' : 'smooth'});
      history.replaceState(null, '', '#contact');
    });
    old.replaceWith(cta);
    why.textContent =
      'I’m an engineering student and lifestyle creator sharing everyday stories about travel, fashion, beauty and café hopping — open to my first collaborations with brands that feel like me.';
    const fresh = document.createElement('p');
    fresh.className = 'ps-why-heart';
    fresh.textContent = 'early collabs get my full heart & attention ♡';
    end.prepend(h2);
    cta.before(why, fresh);
    end.appendChild($('#services .nh-sv'));
    track.append(first, divider, end);
  }

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce && 'IntersectionObserver' in window) {
    const targets = $$(
      [
        '#hero .pg-l',
        '#hero .ps-portrait',
        '#hero .p1',
        '#hero .p2',
        '#moments .mo-head',
        '#moments .collage .pol',
        '#about .pg-l',
        '#about .pg-r > *',
        '#services .sv-intro',
        '#services .hang',
        '#services .sv-end',
        '#content .co-l > .type',
        '#content .co-l > h2',
        '#content .co-stats',
        '#content .sub-btn',
        '#content .shorts',
        '#content .vid',
        '#contact .ct-head',
        '#contact .env-wrap',
        '#contact .ps-contacts',
      ].join(',')
    );
    const fade = new IntersectionObserver(
      entries => {
        entries.forEach(en => {
          if (!en.isIntersecting) return;
          fade.unobserve(en.target);
          const el = en.target;
          el.classList.add('ps-in');
          const done = () => el.classList.remove('ps-fade', 'ps-in');
          el.addEventListener('animationend', done, {once: true});
          setTimeout(done, 1500);
        });
      },
      {threshold: 0.05}
    );
    // use an opacity-only fade: no element changes position while the visitor scrolls
    targets.forEach(el => {
      el.classList.add('ps-fade');
      fade.observe(el);
    });
  }

  const jump = () => {
    const id = decodeURIComponent(location.hash.slice(1));
    const t = id && document.getElementById(id);
    if (t && sections.includes(t)) t.scrollIntoView({block: 'start', behavior: 'instant'});
  };
  window.__phoneJump = jump;
}

// build(): runs once after images/fonts load. Sets up every scroll animation and the page-turn engine.
function build() {
  $$('.sheet').forEach(sh => {
    const e = document.createElement('i');
    e.className = 'edge';
    sh.appendChild(e);
  });
  layoutHangs();
  // --- hero: intro animation (played by boot() once the cover opens) ---
  const heroTL = popIn($('#hero'));
  heroTL.pause();
  gsap.from('#hero .pol,#hero .hero-pic,#hero .film,#hero .kraftback', {
    y: () => rnd(-60, 60),
    rotation: () => rnd(-25, 25),
    opacity: 0,
    scale: 0.85,
    duration: 1.2,
    stagger: 0.08,
    ease: 'power3.out',
    paused: true,
    id: 'heroDrop',
  });
  const heroDrop = gsap.getById('heroDrop');
  gsap.from('#hero .tag-l,#hero .desc,#hero .type', {
    y: 30,
    opacity: 0,
    duration: 1,
    stagger: 0.12,
    ease: 'power3.out',
    paused: true,
    id: 'heroTxt',
  });
  // --- moments: photos spread out while the section is pinned ---
  const D = [
    [-38, 20, -7],
    [-19, 24, 5],
    [20, -20, -4],
    [0, 22, -3],
    [22, 22, 4],
    [4, -18, 6],
    [40, 24, -6],
    [38, -22, 5],
    [-30, -4, 8],
    [-8, 4, -12],
    [30, 0, 10],
    [-44, -14, 0],
  ];
  const M = [
    [-22, -13, -5],
    [22, -10, 5],
    [-19, 4, 3],
    [0, 0, 0],
    [-18, 21, -3],
    [24, 8, -4],
    [0, 0, 0],
    [19, 25, 4],
    [-22, 37, 5],
    [39, -1, -10],
    [-40, 13, 12],
    [14, 40, 0],
  ];
  const P = mobile ? M : D;
  const wraps = $$('.collage .cw');
  wraps.forEach(w => gsap.set(w, {transformOrigin: '50% 52%'}));
  const mtl = gsap.timeline({
    scrollTrigger: {
      trigger: '#moments',
      start: 'top top',
      end: mobile ? '+=140%' : '+=200%',
      pin: true,
      scrub: 1,
    },
  });
  wraps.forEach((w, i) =>
    gsap.set(w, {
      x: (P[i][0] * innerWidth) / 100,
      y: (P[i][1] * innerHeight) / 100,
      rotation: P[i][2],
    })
  );
  mtl
    .to(
      wraps,
      {
        x: i => ((P[i][0] * innerWidth) / 100) * 1.06,
        y: i => ((P[i][1] * innerHeight) / 100) * 1.05 - 12,
        rotation: i => P[i][2] * 1.25,
        duration: 0.9,
        stagger: 0.01,
        ease: 'sine.inOut',
      },
      0
    )
    .to({}, {duration: 0.1});
  mtl.to('.mo-hint', {opacity: 0, duration: 0.12, ease: 'none'}, 0.86); // the hint isn't on the page texture: fade it before the turn instead of popping off
  popIn($('.mo-head'), '#moments');

  // keep every card / photo / sticker fully on one page (desktop spreads have a gutter)
  const spineSafe = sheet => {
    if (mobile) return;
    const X = innerWidth / 2,
      G = 14;
    const cand = $$(
      '.pol,.stkr,.stk,.film,.hero-pic,.kraftback,.note,.ab-photo,.tab-about,.sticky,img.drag,.mo-head,.ct-head,.vid,.sub-btn,.shorts,.co-stats',
      sheet
    ).filter(e => !e.closest('.sv-track .tags,.sv-end'));
    cand.forEach(e => {
      e.style.translate = '';
      e.dataset.sx = 0;
    });
    cand.forEach(e => {
      const r = e.getBoundingClientRect(),
        sr = sheet.getBoundingClientRect();
      if (r.width > innerWidth * 0.46 || r.bottom < sr.top || r.top > sr.top + innerHeight * 1.05)
        return;
      if (r.left < X - 2 && r.right > X + 2) {
        let dx = (r.left + r.right) / 2 < X ? X - G - r.right : X + G - r.left;
        dx += +e.dataset.sx || 0;
        e.dataset.sx = dx.toFixed(1);
        e.style.translate = dx.toFixed(1) + 'px 0';
      }
    });
  };
  window.__spineSafe = () => $$('.sheet').forEach(spineSafe);
  // --- services: the section stays pinned while the cards slide sideways ---
  const track = $('.sv-track');
  if (!mobile && !DK) {
    const dist = () => {
      const base = track.scrollWidth - innerWidth,
        X = innerWidth / 2,
        tx = gsap.getProperty(track, 'x'),
        tl = track.getBoundingClientRect().left - tx;
      const R = [
        ...$$('.hang', track),
        ...$$('img,.sv-end>*', track).filter(e => !e.closest('.hang')),
      ].map(h => {
        const r = h.getBoundingClientRect();
        return [r.left - tl - tx, r.right - tl - tx];
      });
      for (let e = 0; e <= 320; e += 4)
        for (const sg of [1, -1]) {
          const d = base + sg * e;
          if (R.every(([l, r]) => !(l - d < X + 24 && r - d > X - 24))) return d;
        }
      return base;
    };
    gsap.to(track, {
      x: () => -dist(),
      ease: 'none',
      scrollTrigger: {
        trigger: '#services',
        start: 'top top',
        end: () => '+=' + dist(),
        pin: true,
        scrub: 1,
        invalidateOnRefresh: true,
        onUpdate: s => gsap.set('#svBar', {scaleX: s.progress}),
      },
    });
  } else
    hangs.forEach(h =>
      gsap.from(h, {
        scrollTrigger: {trigger: h, start: 'top 90%', once: true},
        rotation: rnd(-30, 30),
        y: -40,
        opacity: 0,
        duration: 1.2,
        ease: 'elastic.out(1,.4)',
      })
    );

  // --- contact: envelope opens and the letter rises as you scroll ---
  const env = $('.env'),
    wrap = $('.env-wrap'),
    letter = $('#letter'),
    flap = $('.env-flap'),
    seal = $('.seal'),
    head = $('.ct-head');
  const envH = env.offsetHeight,
    lH = letter.offsetHeight;
  const S = lH + envH * 0.04;
  if (mobile) {
    wrap.style.marginTop = '36px';
    // the envelope only slides down a little, so it stays tucked behind the letter and just its bottom edge peeks out (it used to drop fully below it,
    // leaving a big empty envelope and a long blank stretch before the contact stickers)
    wrap.style.setProperty(
      'margin-bottom',
      `calc(${Math.round(envH * 0.3 + innerHeight * 0.05)}px + ${Math.round(lH - envH * 1.38 + innerHeight * 0.18)}px)`,
      'important'
    );
  }
  const ctl = gsap.timeline({
    scrollTrigger: mobile
      ? {trigger: wrap, start: 'top bottom', end: 'top 62%', scrub: 1}
      : {trigger: '#contact', start: 'top top', end: '+=140%', pin: true, scrub: 1},
  });
  ctl
    .to(seal, {scale: 1.25, duration: 0.06, ease: 'power2.out'})
    .to(seal, {
      y: () => innerHeight * 0.5,
      x: 80,
      rotation: 160,
      opacity: 0,
      duration: 0.18,
      ease: 'power2.in',
    })
    .to(flap, {rotationX: 180, duration: 0.22, ease: 'power2.inOut'}, '-=.08')
    .set(flap, {zIndex: 1})
    .addLabel('rise')
    .to(letter, {
      y: mobile ? -lH + envH * 0.8 : -lH * 0.72,
      duration: mobile ? 0.27 : 0.26,
      ease: mobile ? 'power1.inOut' : 'power2.out',
    })
    .set(letter, {zIndex: 7})
    .to(letter, {
      y: () => {
        if (mobile) return -lH + envH * 0.8;
        const hb = head.getBoundingClientRect().bottom - gsap.getProperty(head, 'y');
        const wr =
          wrap.offsetTop +
          $('#contact .sheet').getBoundingClientRect().top -
          wrap.getBoundingClientRect().height * 0;
        return 0;
      },
      duration: 0.001,
    });
  if (mobile)
    ctl.to(
      wrap,
      {y: () => lH - envH * 1.38 + innerHeight * 0.18, duration: 0.27, ease: 'power1.inOut'},
      'rise'
    );
  // final: letter in front, envelope sinks
  if (!mobile) {
    ctl
      .to(
        wrap,
        {y: () => innerHeight * 0.22, scale: 0.92, duration: 0.25, ease: 'power2.inOut'},
        '<'
      )
      .to(
        letter,
        {
          y: () => {
            const wt =
              wrap.getBoundingClientRect().top -
              $('#contact .sheet').getBoundingClientRect().top -
              (+gsap.getProperty(wrap, 'y') || 0);
            const nt = wt + envH * 0.04;
            const target = Math.max(
              innerHeight * 0.04,
              Math.min(head.offsetTop + head.offsetHeight + 14, innerHeight * 0.9 - lH)
            );
            return (target - nt) / 1 - innerHeight * 0.22;
          },
          rotation: -1.5,
          duration: 0.25,
          ease: 'power2.inOut',
        },
        '<'
      )
      .to({}, {duration: 0.08});
  }
  // real-envelope layering: nothing of the letter may ever show below the envelope pocket
  const clipL = () => {
    const b = letter.offsetTop + lH + +gsap.getProperty(letter, 'y');
    const cut = Math.max(0, b - envH * 0.97);
    letter.style.clipPath = cut > 0 ? `inset(-40px -40px ${cut.toFixed(1)}px -40px)` : 'none';
  };
  ctl.eventCallback('onUpdate', clipL);
  clipL();
  addEventListener('resize', () => requestAnimationFrame(clipL));
  popIn($('#contact'), '#contact');

  // --- about / content / services intro: simple reveal on scroll ---
  popIn($('#about'), '#about');
  popIn($('#content'), '#content');
  // popIn($('#coder'), '#coder'); // After Class page hidden for now
  popIn($('.sv-intro'), '#services');
  gsap.from('#about .ab-photo', {
    scrollTrigger: {trigger: '#about', start: 'top 70%', once: true},
    y: 120,
    rotation: -20,
    opacity: 0,
    duration: 1.3,
    ease: 'power3.out',
  });
  gsap.from('#about .big,#about p:not(.type):not(.sign)', {
    scrollTrigger: {trigger: '#about', start: 'top 55%', once: true},
    y: 30,
    opacity: 0,
    duration: 1,
    stagger: 0.12,
    delay: 0.5,
  });

  /* ===================== 4. PAGE TURN (3D page curl) =====================
   * Between two sections the site swaps the real page for a three.js mesh that bends like paper.
   * 1) Each section is photographed to a texture (snapshot, or ready-made from public/turn).
   * 2) While you scroll through the gap, make() crops two textures (front/back of the leaf).
   * 3) draw()/drawM() bend the mesh for scroll progress p (desktop spread / phone single page).
   * 4) kill() puts the normal page back when the turn is finished.
   * Only the right-hand page lifts on desktop. */
  const secs = ['#moments', '#about', '#services', '#content', '#contact']; // '#coder' hidden for now
  const order = ['#hero', '#moments', '#about', '#services', '#content', '#contact']; // '#coder' hidden for now
  if (DK) order.splice(4, 0, '#services3');
  if (DK)
    for (const k of ['moments', 'about', 'services', 'content', 'contact'])
      order.splice(order.indexOf('#' + k), 0, '#dk-ch-' + k);
  if (PB) order.splice(0, order.length, ...PB_PAGES);
  const anims = sec => {
    const out = [];
    ScrollTrigger.getAll().forEach(t => {
      if (t.trigger && sec.contains(t.trigger) && t.animation)
        out.push({a: t.animation, scrub: !!t.vars.scrub});
    });
    if (sec.id === 'hero')
      (['heroDrop', 'heroTxt'].forEach(i => out.push({a: gsap.getById(i), scrub: false})),
        out.push({a: heroTL, scrub: false}));
    return out;
  };
  const finishEntry = sec =>
    anims(sec).forEach(o => {
      if (!o.scrub && o.a.progress() < 1) o.a.progress(1);
    });
  // snapshot a section in a forced state ('exit' = everything finished, 'entry' = reveals finished, scroll scenes at start)
  const snapbox = document.createElement('div');
  snapbox.style.cssText = 'position:fixed;left:-300vw;top:0;pointer-events:none';
  document.body.appendChild(snapbox);
  let fontCSS = null,
    varCSS = null;
  // prepVars(): the paper-grain images are CSS variables; convert them to inline data so the snapshot can draw them
  const prepVars = () => {
    const cs = getComputedStyle(document.documentElement),
      out = {};
    for (const v of ['--noise', '--fiber', '--blot']) {
      const m = cs
        .getPropertyValue(v)
        .trim()
        .match(/^url\(["']?(.*?)["']?\)$/s);
      if (!m) continue;
      out[v] =
        `url("data:image/svg+xml;base64,${btoa(decodeURIComponent(m[1].replace(/^data:image\/svg\+xml,/, '')))}")`;
    }
    return out;
  };
  const dpr = Math.min(devicePixelRatio || 1, 2); // page-turn textures are captured at up to 2x so they stay crisp on high-DPI screens
  // snapshot(sel, mode): builds a picture of one section ('exit' = finished state, 'entry' = just arrived)
  const snapshot = async (sel, mode) => {
    const sec = $(sel),
      sh = $('.sheet', sec);
    // phone book: pages that aren't the current page are visibility:hidden; show this one while it is photographed
    const wasOn = sec.classList.contains('pb-on');
    if (PB && !wasOn) sec.classList.add('pb-on');
    const L = anims(sec),
      saved = L.map(o => o.a.progress());
    L.forEach(o => {
      if (mode === 'exit' || !o.scrub) o.a.progress(1);
    });
    let pose = null;
    if (PB && sec.id === 'contact' && mode === 'exit' && window.__pbContactOpen) window.__pbContactOpen();
    else if (PB && sec.id === 'contact' && window.__pbContactClosed) window.__pbContactClosed();
    // phone book: 'entry' = the page as it looks the moment it is revealed, before its entrance animation plays
    if (PB && mode === 'entry' && window.__pbEntryPose) pose = window.__pbEntryPose(sec);
    const c = sec.cloneNode(false);
    c.removeAttribute('style');
    const s = sh.cloneNode(true);
    L.forEach((o, i) => o.a.progress(saved[i]));
    if (pose) pose.progress(1).kill();
    if (PB && !wasOn) sec.classList.remove('pb-on');
    s.style.transform = 'none';
    s.style.translate = 'none';
    s.style.visibility = 'visible';
    s.style.clipPath = 'none';
    $$('.mo-hint', s).forEach(e => e.remove());
    const vw = innerWidth,
      h = sh.offsetHeight;
    c.appendChild(s);
    c.style.cssText = `position:absolute;left:0;top:0;width:${vw}px;height:${h}px;margin:0;overflow:hidden;transform:none`;
    snapbox.appendChild(c);
    if (!varCSS) varCSS = prepVars();
    for (const v in varCSS) c.style.setProperty(v, varCSS[v]);
    // live video frames
    $$('video', sh).forEach((v, i) => {
      const cv = document.createElement('canvas'),
        cl = $$('video', s)[i];
      try {
        cv.width = v.videoWidth || 2;
        cv.height = v.videoHeight || 2;
        cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
        cv.className = cl.className;
        cv.style.cssText = getComputedStyle(cl).cssText;
        cv.style.width = '100%';
        cv.style.height = '100%';
        cv.style.objectFit = 'cover';
        cl.replaceWith(cv);
      } catch (e) {}
    });
    // inline every image from its already-decoded live twin (html-to-image refetches could drop some, e.g. the contact cards)
    const li = $$('img', sh),
      ci = $$('img', s);
    ci.forEach((im, i) => {
      const L0 = li[i];
      if (!L0 || !L0.complete || !L0.naturalWidth || im.src.startsWith('data:')) return;
      try {
        const k = 1,
          cv = document.createElement('canvas');
        cv.width = Math.round(L0.naturalWidth * k);
        cv.height = Math.round(L0.naturalHeight * k);
        cv.getContext('2d').drawImage(L0, 0, 0, cv.width, cv.height);
        im.removeAttribute('srcset');
        im.removeAttribute('loading');
        im.src = cv.toDataURL('image/webp', 0.9);
      } catch (e) {}
    });
    // <picture><source> (phone-sized copies) made html-to-image drop the <img> from the capture, so photos and stickers
    // vanished from freshly captured page-turn textures. The clone already has the right image inlined, so drop the sources.
    $$('picture > source', s).forEach(e => e.remove());
    if (!fontCSS) fontCSS = await getFontEmbedCSS(c).catch(() => '');
    const cvs = await toCanvas(c, {
      width: vw,
      height: h,
      pixelRatio: dpr,
      fontEmbedCSS: fontCSS,
      cacheBust: false,
      style: {left: '0px', top: '0px'},
    }).catch(e => {
      console.warn('snap', e);
      return null;
    });
    c.remove();
    return cvs ? {cvs, h} : null;
  };
  // crop(): cuts one page-sized piece out of a snapshot and turns it into a three.js texture
  const crop = (snap, x, y, w, h, flip) => {
    const o = document.createElement('canvas');
    o.width = Math.round(w * dpr);
    o.height = Math.round(h * dpr);
    const g = o.getContext('2d');
    g.fillStyle = '#f4e8cf';
    g.fillRect(0, 0, o.width, o.height);
    if (snap) {
      if (flip) {
        g.translate(o.width, 0);
        g.scale(-1, 1);
      }
      const kx = snap.kx || dpr,
        ky = snap.ky || dpr;
      g.drawImage(
        snap.cvs,
        (x - (snap.ox || 0)) * kx,
        y * ky,
        w * kx,
        h * ky,
        0,
        0,
        o.width,
        o.height
      );
    }
    const t = new THREE.CanvasTexture(o);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = gl.capabilities.getMaxAnisotropy();
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    return t;
  };
  // --- three.js renderer, the bendable page mesh and its paper shader ---
  const gl = new THREE.WebGLRenderer({
    alpha: true,
    antialias: !mobile,
    powerPreference: 'high-performance',
    premultipliedAlpha: true,
  });
  gl.setPixelRatio(dpr);
  gl.domElement.id = 'turnGL';
  document.body.appendChild(gl.domElement);
  if (mobile) gl.domElement.style.cssText = 'display:block;visibility:hidden;will-change:transform'; // phones: keep the GL layer alive so a turn's first frame doesn't pay for creating it

  const scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(30, 1, 10, 20000);
  const shR = document.createElement('div'),
    shL = document.createElement('div');
  shR.className = 'tw-sh';
  shL.className = 'tw-sh l';
  if (mobile) {
    shR.className = 'tw-sh m';
    shL.className = 'tw-sh m l';
  }
  document.body.append(shR, shL);
  const SX = mobile ? 64 : 140,
    SY = mobile ? 28 : 24; // more rows on tall phone pages so the diagonal corner curl stays smooth
  // The leaf is a grid of SX x SY points; draw() moves the points every frame to bend it
  const geo = new THREE.BufferGeometry();
  const nv = (SX + 1) * (SY + 1),
    pos = new Float32Array(nv * 3),
    uv = new Float32Array(nv * 2),
    idx = [];
  for (let j = 0; j <= SY; j++)
    for (let i = 0; i <= SX; i++) {
      const k = j * (SX + 1) + i;
      uv[k * 2] = i / SX;
      uv[k * 2 + 1] = j / SY;
      if (i < SX && j < SY) {
        const a = k,
          b = k + 1,
          c = k + SX + 1,
          d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  // Shader: lights the paper, adds a soft highlight and darkens where it turns edge-on
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: false,
    uniforms: {tF: {value: null}, tB: {value: null}, bend: {value: 0}},
    vertexShader: `varying vec2 vUv;varying vec3 vN;void main(){vUv=uv;vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    defines: {MOB: mobile ? '1.' : '0.'},
    fragmentShader: `uniform sampler2D tF,tB;uniform float bend;varying vec2 vUv;varying vec3 vN;
  void main(){vec3 n=normalize(vN);vec4 c;if(gl_FrontFacing){c=texture2D(tF,vUv);}else{n=-n;c=texture2D(tB,vec2(1.-vUv.x,vUv.y));if(MOB>.5){vec4 fr=texture2D(tF,vec2(1.-vUv.x,vUv.y));float g=dot(fr.rgb,vec3(.3,.59,.11));c=vec4(mix(vec3(.93,.88,.78),vec3(g)*vec3(1.,.95,.85),.1),1.);}}
   vec3 L=normalize(vec3(-.35,.3,1.));float d0=L.z;float d=max(dot(n,L),0.);float sh=(.4+.6*d)/(.4+.6*d0);
   vec3 H=normalize(vec3(-.62,.18,.76));float sp=pow(max(dot(n,H),0.),48.)*.32*bend;
   float rim=smoothstep(.0,.35,1.-abs(n.z))*.10*bend; // darken where the sheet turns edge-on
   float ao=mix(1.,.78+.22*smoothstep(-.2,.9,n.z),bend*MOB); // soft self-shadow inside the curl
   if(!gl_FrontFacing)c.rgb*=mix(1.,.93,MOB); // back of the leaf sits in its own shade
   if(!gl_FrontFacing&&MOB<.5)sh=max(sh,.86); // desktop: the back of the leaf stays paper-coloured instead of turning into a dark band
   vec3 col=c.rgb*min(sh,1.06)*ao*(1.-rim)+vec3(1.,.97,.9)*sp;gl_FragColor=vec4(col,1.);
   #include <colorspace_fragment>
  }`,
  });
  const leaf = new THREE.Mesh(geo, mat);
  leaf.renderOrder = 2;
  scene.add(leaf);
  // phones: the page underneath and the cast shadow live in the same fixed GL layer as the leaf, so nothing under the curl
  // is re-positioned by JS while the browser scrolls natively (that lag made the lower page shake during a touch scroll)
  const underMat = new THREE.MeshBasicMaterial({
    map: null,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), underMat);
  under.renderOrder = 0;
  under.visible = false;
  scene.add(under);
  const shC = document.createElement('canvas');
  shC.width = 256;
  shC.height = 1;
  {
    const g = shC.getContext('2d'),
      gr = g.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, 'rgba(30,15,5,.55)');
    gr.addColorStop(0.55, 'rgba(30,15,5,.42)');
    gr.addColorStop(0.82, 'rgba(30,15,5,.12)');
    gr.addColorStop(1, 'rgba(30,15,5,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 1);
  }
  const shT = new THREE.CanvasTexture(shC);
  shT.colorSpace = THREE.SRGBColorSpace;
  const shMat = new THREE.MeshBasicMaterial({
    map: shT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const shG = new THREE.PlaneGeometry(1, 1);
  shG.translate(0.5, 0, 0);
  const shM = new THREE.Mesh(shG, shMat);
  shM.renderOrder = 1;
  shM.visible = false;
  scene.add(shM);
  // keep the 3D camera matched to the window so the leaf lines up pixel-for-pixel with the page
  const sizeGL = () => {
    const vw = innerWidth,
      vh = innerHeight,
      D = mobile ? 1100 : 1600;
    gl.setSize(vw, vh);
    cam.aspect = vw / vh;
    cam.fov = (2 * Math.atan(vh / 2 / D) * 180) / Math.PI;
    cam.position.set(0, 0, D);
    cam.updateProjectionMatrix();
  };
  sizeGL();
  addEventListener('resize', sizeGL);
  // --- page textures: load the prepared ones (public/turn) or capture them live in idle time ---
  const SN = {};
  const jobs = [];
  // phone book: the incoming page's texture shows its pre-animation (entry) state, so Moments/About get their own entry capture
  const one = s => !PB && (s === '#moments' || s === '#about');
  const key = (s, m) => s + (one(s) ? 'exit' : m);
  for (let k = 0; k < order.length - 1; k++) {
    jobs.push([order[k], 'exit'], [order[k + 1], 'entry']);
  }
  // phone book: going back, the page being left is seen underneath in its finished state (Contact: envelope open)
  if (PB) jobs.push(['#contact', 'exit']);
  const SNAPMODE = new URLSearchParams(location.search).has('snap'); // exact ?snap only (not ?nosnap)
  // build-time page textures (node prerender.mjs): same snapshot() output, saved per viewport, so no multi-second snapshot work at runtime
  // loadPre(): load ready-made textures for this exact screen size; returns false if there is no match
  const loadPre = async () => {
    if (SNAPMODE) return false;
    try {
      const man = await (await fetch('/turn/manifest.json')).json();
      const vw = innerWidth,
        vh = innerHeight,
        a = vw / vh;
      const cand = man.filter(m => m.mobile === mobile);
      let set = cand.find(m => m.w === vw && m.h === vh);
      // phone book: a real phone's viewport (browser toolbars, odd sizes) rarely matches a prepared size exactly, and the
      // live capture freezes the phone for seconds. Use the closest prepared phone set instead; its textures are scaled to
      // the screen below (same width = same layout scaled uniformly; otherwise stretched, a few % at most).
      if (!set && PB && cand.length) {
        const score = m => (m.w === vw ? 0 : 1 + Math.abs(m.w - vw) / vw) + Math.abs(m.h / m.w - vh / vw) * 0.5;
        set = cand.slice().sort((x, y) => score(x) - score(y))[0];
        window.__turnSet = set.id;
      }
      // desktop: a window size without its own prepared set (browser chrome, zoom, unusual screens) used to fall back to the
      // live html-to-image capture, which often dropped photos and stickers from the turning page. Use the prepared set with
      // the closest shape instead; it is scaled to the window below.
      if (!set && !PB && cand.length) {
        const score = m => Math.abs(Math.log(m.h / m.w / (vh / vw))) * 3 + (Math.abs(m.w - vw) / vw) * 0.2;
        set = cand.slice().sort((x, y) => score(x) - score(y))[0];
        window.__turnSet = set.id;
      }
      if (!set) return false;
      // phone book: the page list changed; an older texture set without the new pages is unusable, capture live instead
      if (PB && order.some((s, k) => k < order.length - 1 && !set.snaps[key(s, 'exit')])) return false;
      const ks = Object.keys(set.snaps);
      const first = ks.includes('#heroexit') ? ['#heroexit', '#momentsexit'] : [];
      const ord = [...first, ...ks.filter(k => !first.includes(k))];
      const ld = async K => {
        const e = set.snaps[K],
          im = new Image();
        im.src = `/turn/${set.id}/${e.f}`;
        await im.decode();
        const h = (e.h * vh) / set.h,
          kx = (set.dpr * set.w) / vw;
        SN[K] = {cvs: im, h, kx, ky: (set.dpr * e.h) / h, ox: ((e.x || 0) * vw) / set.w};
        if (K === '#momentsexit') window.__snap1 = true;
      };
      await Promise.all(ord.slice(0, 2).map(ld));
      window.__snap1 = true;
      for (const K of ord.slice(2)) await ld(K);
      return true;
    } catch (e) {
      console.warn('pre', e);
      return false;
    }
  };
  let lastSz = mobile ? innerWidth + '' : innerWidth + 'x' + innerHeight,
    rsT;
  addEventListener('resize', () => {
    clearTimeout(rsT);
    rsT = setTimeout(async () => {
      const sz = mobile ? innerWidth + '' : innerWidth + 'x' + innerHeight;
      if (sz === lastSz || SNAPMODE) return;
      lastSz = sz;
      await window.__snaps;
      varCSS = null;
      window.__kills.forEach(f => f());
      window.__snaps = (async () => {
        // old textures stay in use until each new one replaces it, so a turn never shows a blank page
        if (await loadPre()) return true;
        await waitForImages();
        for (const [s, m] of jobs) {
          const K = key(s, m);
          SN[K] = (await snapshot(s, one(s) ? 'exit' : m)) || SN[K];
        }
        return true;
      })();
    }, 400);
  });
  // runtime capture only: make sure every photo/sticker is loaded and decoded first, otherwise it is missing from the texture
  const waitForImages = async () => {
    fillLate();
    const imgs = $$('img').filter(im => im.getAttribute('src') || im.currentSrc);
    await Promise.all(
      imgs.map(async im => {
        if (!im.complete)
          await new Promise(r => {
            im.addEventListener('load', r, {once: true});
            im.addEventListener('error', r, {once: true});
            setTimeout(r, 10000);
          });
        try {
          await im.decode();
        } catch (e) {}
      })
    );
  };
  window.__kills = window.__kills || [];
  window.__exportSnaps = async () => {
    await window.__snaps;
    const o = {};
    for (const K in SN) o[K] = {h: SN[K].h, url: SN[K].cvs.toDataURL('image/webp', 0.92)};
    return o;
  };
  window.__snaps = (async () => {
    await new Promise(r => setTimeout(r, 50));
    window.__spineSafe();
    ScrollTrigger.refresh();
    if (await loadPre()) return true;
    await waitForImages();
    for (const [s, m] of jobs) {
      const t0 = performance.now();
      const K = key(s, m);
      SN[K] = SN[K] || (await snapshot(s, one(s) ? 'exit' : m));
      if (K === '#momentsexit') window.__snap1 = true;
    }
    return true;
  })();
  // phones: page textures are cropped + uploaded to the GPU ahead of time, so the first touch of a turn doesn't hitch
  const TC = {},
    warm = [];
  if (mobile)
    window.__snaps.then(() => {
      let i = 0;
      const nx = () => {
        if (i >= warm.length) return;
        const f = warm[i++];
        (window.requestIdleCallback || setTimeout)(
          () => {
            f();
            nx();
          },
          {timeout: 400}
        );
      };
      setTimeout(nx, 600);
    });
  // --- one page turn per pair of neighbouring sections (hero>moments, moments>about, ...) ---
  const TURNS = [];
  for (let k = 0; k < order.length - 1; k++) {
    const A = $(order[k] + ' .sheet'),
      B = $(order[k + 1] + ' .sheet'),
      secB = B.closest('section');
    const mids = [];
    let n = (A.closest('.pin-spacer') || A.closest('section')).nextElementSibling;
    while (n && !n.contains(B)) {
      mids.push(n);
      n = n.nextElementSibling;
    }
    let T = null;
    const docTop = el => {
      let y = 0,
        n = el;
      while (n) {
        y += n.offsetTop;
        n = n.offsetParent;
      }
      return y;
    };
    // make(): prepare the leaf textures and hide the real pages (called when the scroll enters the turn)
    const make = (st, warm) => {
      if (T) return;
      const sa = SN[key(order[k], 'exit')],
        sb = SN[key(order[k + 1], 'entry')];
      if (!sa || !sb) return; // capture not ready: let the pages scroll normally instead of turning a blank sheet
      if (!warm) finishEntry(secB);
      const vw = innerWidth,
        vh = innerHeight,
        X = mobile ? 0 : vw / 2,
        W = mobile ? vw : vw / 2;
      const yA = sa
        ? Math.max(
            0,
            Math.min(
              sa.h - vh,
              ((A.style.translate = ''),
              -(A.getBoundingClientRect().top + scrollY - (st != null ? st : scrollY)))
            )
          )
        : 0;
      let tF, tB;
      const cc = TC[k];
      if (
        cc &&
        cc.sa === sa &&
        cc.sb === sb &&
        Math.abs(cc.yA - yA) < 1.5 &&
        cc.vw === vw &&
        cc.vh === vh
      ) {
        tF = cc.tF;
        tB = cc.tB;
      } else {
        tF = crop(sa, X, yA, W, vh, false);
        tB = mobile ? crop(sb, 0, 0, W, vh, false) : crop(sb, X - W, 0, W, vh, false);
        if (mobile) {
          if (cc) {
            cc.tF.dispose();
            cc.tB.dispose();
          }
          TC[k] = {sa, sb, yA, vw, vh, tF, tB};
        }
      }
      mat.uniforms.tF.value = tF;
      mat.uniforms.tB.value = tB;
      if (mobile) {
        underMat.map = tB;
        underMat.needsUpdate = true;
        under.scale.set(vw, vh, 1);
        under.position.set(0, 0, 0);
        under.visible = true;
      }
      T = {X, W, vh, vw, tF, tB};
      if (warm) return;
      mobile
        ? (gl.domElement.style.visibility = 'visible')
        : (gl.domElement.style.display = 'block');
      document.body.classList.add('turning');
      mids.forEach(m => (m.style.visibility = 'hidden'));
      if (mobile) {
        A.style.visibility = 'hidden';
        B.style.visibility = 'hidden';
      } else {
        A.style.clipPath = `inset(0 ${A.offsetWidth - X}px 0 0)`;
        B.style.clipPath = `inset(0 0 0 ${X}px)`;
      }
    };
    // kill(): remove the 3D leaf and show the real pages again
    const kill = () => {
      if (!T) return;
      under.visible = shM.visible = false;
      if (!TC[k] || TC[k].tF !== T.tF) {
        T.tF.dispose();
        T.tB.dispose();
      }
      T = null;
      if (mobile) {
        gl.clear();
        gl.domElement.style.visibility = 'hidden';
      } else gl.domElement.style.display = 'none';
      shR.style.display = shL.style.display = 'none';
      A.style.visibility = '';
      B.style.visibility = '';
      A.style.clipPath = '';
      A.style.translate = '';
      B.style.clipPath = '';
      B.style.translate = '';
      mids.forEach(m => (m.style.visibility = ''));
      document.body.classList.remove('turning');
    };
    // draw(p): desktop curl, p goes 0 -> 1 with scroll; bends the mesh and paints soft shadows on the pages
    const draw = p => {
      if (mobile) return drawM(p);
      const {X, W, vw, vh} = T,
        e = gsap.parseEase('power2.inOut')(p),
        th0 = Math.PI * e;
      const s = Math.sin(Math.PI * p),
        C = (mobile ? 1.9 : 2.6) * s * (Math.cos(Math.PI * p) * 1.1 + 0.22);
      mat.uniforms.bend.value = Math.min(1, s * 1.6);
      let minx = X,
        maxx = X,
        zmax = 0;
      const du = 1 / SX;
      for (let j = 0; j <= SY; j++) {
        const v = j / SY,
          f = 1 + 0.55 * (0.5 - v) * s; // bottom corner leads slightly
        let x = X,
          z = 0;
        for (let i = 0; i <= SX; i++) {
          const k = (j * (SX + 1) + i) * 3;
          if (i > 0) {
            const u = (i - 0.5) * du,
              ph = th0 + C * f * Math.pow(u, 2.6);
            x += W * du * Math.cos(ph);
            z += W * du * Math.sin(ph);
          }
          // desktop: let the leaf overlap the spine by 2px so no seam opens between the turning page and the left page
          pos[k] = (i === 0 ? X - 2 : x) - vw / 2;
          pos[k + 1] = vh / 2 - v * vh * -1 - vh + 0;
          pos[k + 1] = -vh / 2 + v * vh;
          pos[k + 2] = z;
          if (j === SY >> 1) {
            minx = Math.min(minx, x);
            maxx = Math.max(maxx, x);
            zmax = Math.max(zmax, z);
          }
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      gl.render(scene, cam);
      // soft cast shadows on the pages below
      const lift = Math.min(1, zmax / (W * 0.5)),
        sp = 30 + lift * W * 0.32,
        a = 0.5 * (1 - 0.4 * lift) * Math.min(1, p * 10) * Math.min(1, (1 - p) * 14);
      if (maxx > X + 2) {
        shR.style.cssText = `display:block;left:${X}px;width:${maxx - X + sp}px;background:linear-gradient(90deg,rgba(30,15,5,${a * 0.7}),rgba(30,15,5,${a}) ${Math.max(0, maxx - X - sp * 0.3)}px,transparent ${maxx - X + sp}px)`;
      } else shR.style.display = 'none';
      const l2 = Math.max(0, X - minx);
      if (!mobile && minx < X - 2) {
        shL.style.cssText = `display:block;left:${minx - sp}px;width:${l2 + sp}px;background:linear-gradient(270deg,rgba(30,15,5,${a * 0.7}),rgba(30,15,5,${a}) ${Math.max(0, l2 - sp * 0.3)}px,transparent ${l2 + sp}px)`;
      } else shL.style.display = 'none';
    };
    // phone: tall narrow page, spine on the left screen edge. The bottom-right corner peels first and the fold
    // travels diagonally up the sheet; flatter arc (z squashed) so the page doesn't balloon toward the camera.
    // drawM(p): same idea for phones (single tall page, spine on the left, corner peels first)
    const drawM = p => {
      const {X, W, vw, vh} = T;
      const e = gsap.parseEase('sine.inOut')(p),
        s = Math.sin(Math.PI * p);
      mat.uniforms.bend.value = Math.min(1, s * 1.8);
      let maxx = X,
        zmax = 0;
      const du = 1 / SX;
      for (let j = 0; j <= SY; j++) {
        const v = j / SY,
          lead = (1 - v) * 0.55 * s; // bottom rows run ahead
        const th0 = Math.PI * Math.min(1, Math.max(0, e + lead * (1 - e) * 0.5 - v * 0.12 * s)),
          C = 2.4 * s * (Math.cos(Math.PI * p) * 0.9 + 0.35) * (1 + lead);
        let x = X,
          z = 0;
        for (let i = 0; i <= SX; i++) {
          const k = (j * (SX + 1) + i) * 3;
          if (i > 0) {
            const u = (i - 0.5) * du,
              ph = th0 + C * Math.pow(u, 2.2);
            x += W * du * Math.cos(ph);
            z += W * du * Math.sin(ph) * 0.62;
          }
          pos[k] = x - vw / 2;
          pos[k + 1] = -vh / 2 + v * vh;
          pos[k + 2] = z;
          if (j === SY >> 1) {
            maxx = Math.max(maxx, x);
            zmax = Math.max(zmax, z);
          }
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      // cast shadow on the page underneath: transform/opacity only (no per-frame blur or blend re-raster)
      const lift = Math.min(1, zmax / (W * 0.4)),
        a = 0.55 * (1 - 0.35 * lift) * Math.min(1, p * 10) * Math.min(1, (1 - p) * 14),
        wd = Math.max(0, maxx - X) + 28 + lift * W * 0.3;
      shM.visible = maxx > X + 2 && a > 0.01;
      shMat.opacity = a;
      shM.scale.set(wd, vh, 1);
      shM.position.set(X - vw / 2, 0, 0);
      gl.render(scene, cam);
    };
    const bTop = () => {
      const e = B.closest('.pin-spacer') || B.closest('section');
      let y = 0,
        n = e;
      while (n) {
        y += n.offsetTop;
        n = n.offsetParent;
      }
      return y;
    };
    ScrollTrigger.create({
      start: () => {
        const pv = k ? ScrollTrigger.getById('turn' + (k - 1)) : null;
        return Math.max(
          0,
          pv ? pv.end + 1 : 0,
          bTop() - innerHeight - mids.reduce((t, m) => t + m.offsetHeight, 0)
        );
      },
      end: () => bTop(),
      invalidateOnRefresh: true,
      id: 'turn' + k,
      // phones: never leave a page hanging half-turned. Release finishes or cancels the turn by finger speed / how far it got
      snap:
        (mobile || !fine) && !new URLSearchParams(location.search).has('nosnap')
          ? {
              snapTo: (v, self) => {
                if (v <= 0.002 || v >= 0.998) return v;
                return self.direction > 0 ? (v > 0.12 ? 1 : 0) : v < 0.88 ? 0 : 1;
              },
              duration: {min: 0.35, max: 0.8},
              delay: 0.22,
              ease: 'power1.inOut',
              inertia: false,
            }
          : undefined,
      onUpdate: self => {
        const p = self.progress;
        if (p <= 0 || p >= 1) {
          kill();
          return;
        }
        make(self.start);
        if (!T) return;
        mobile
          ? (gl.domElement.style.visibility = 'visible')
          : (gl.domElement.style.display = 'block');
        document.body.classList.add('turning');
        if (!mobile) {
          A.style.translate = `0 ${self.scroll() - self.start}px`;
          B.style.translate = `0 ${-(self.end - self.scroll())}px`;
        }
        draw(p);
      },
      onLeave: kill,
      onLeaveBack: kill,
    });
    window.__kills.push(kill);
    // phone book, back turn: the page being left (order[k+1]) stays visible underneath in its finished state
    const underFinal = () => {
      if (!mobile || !T) return;
      const sf = SN[order[k + 1] + 'exit'];
      if (!sf) return;
      underMat.map = crop(sf, 0, 0, innerWidth, innerHeight, false);
      underMat.needsUpdate = true;
    };
    TURNS.push({make, kill, draw, underFinal});
    warm.push(() => {
      if (T) return;
      const st = ScrollTrigger.getById('turn' + k);
      if (!st) return;
      make(st.start, true);
      if (!T) return;
      gl.initTexture(T.tF);
      gl.initTexture(T.tB);
      T = null;
    });
  }
  // --- nav tabs: highlight the tab of the section currently on screen ---
  secs.forEach((s, i) =>
    ScrollTrigger.create({
      trigger: s,
      start: 'top 50%',
      end: 'bottom 50%',
      onToggle: e => $$('.tabs a')[i].classList.toggle('act', e.isActive),
    })
  );

  /* ===================== 6b. PHONE BOOK (scroll-driven page turns) =====================
   * Every page is a fixed full-screen sheet; nothing scrolls. A vertical flick (scroll down = next page,
   * scroll up = previous) drags the 3D curl along with the finger; on release the turn finishes or falls
   * back, so the book never rests between two pages. One flick turns at most one page. */
  if (PB) {
    const pages = order.map(s => $(s));
    const N = pages.length;
    const idxOf = id => order.indexOf('#' + id);
    let cur = 0,
      busy = false, // a turn animation is settling
      drag = null; // active finger drag {k, dir, p}
    lenis.stop();
    lenis.destroy && lenis.destroy();
    const ew = $('.env-wrap');
    ew.style.setProperty('margin-bottom', '0px', 'important');
    // contact envelope: closed at rest (seal on, flap down, letter tucked inside) so the page-turn texture shows it closed;
    // it opens with an animation each time the page lands
    const cEnv = $('#contact .env'),
      cLetter = $('#contact .letter'),
      cFlap = $('#contact .env-flap'),
      cSeal = $('#contact .seal');
    // phone CSS pins the letter with `transform: none !important`, so move it with the separate `translate` property
    const ly = {v: 0};
    const setLY = v => {
      ly.v = v;
      cLetter.style.setProperty('translate', `0px ${v.toFixed(2)}px`, 'important');
    };
    const letterY = () => ly.v;
    const letterHide = () => Math.max(0, cEnv.offsetHeight * 0.06 - cLetter.offsetTop);
    // the letter is taller than the envelope, so while it is tucked inside its lower part would stick out below the
    // envelope: cut it off at the envelope's bottom edge (the stylesheet forces clip-path:none, hence !important)
    const clipLetter = () => {
      const y = letterY();
      const cut = Math.max(0, cLetter.offsetTop + y + cLetter.offsetHeight - cEnv.offsetHeight * 0.97);
      cLetter.style.setProperty('clip-path', cut > 0.5 ? `inset(-400px -40px ${cut.toFixed(1)}px -40px)` : 'none', 'important');
    };
    const contactClosed = () => {
      gsap.set(cLetter, {opacity: 1, zIndex: 3});
      setLY(letterHide());
      clipLetter();
      gsap.set(cFlap, {rotationX: 0, zIndex: 5});
      gsap.set(cSeal, {x: 0, y: 0, rotation: 0, scale: 1, opacity: 1});
    };
    const contactOpen = () => {
      gsap.set(cLetter, {opacity: 1, zIndex: 7});
      setLY(0);
      clipLetter();
      gsap.set(cFlap, {rotationX: 180, zIndex: 1});
      gsap.set(cSeal, {x: 0, y: 0, rotation: 0, scale: 1, opacity: 0});
    };
    // settle every page in its finished state (no scroll-driven scenes on phone pages)
    ScrollTrigger.getAll().forEach(t => {
      if (t.animation && t.vars.scrub) t.animation.progress(1);
    });
    pages.forEach(sec =>
      anims(sec).forEach(o => {
        if (!o.scrub) o.a.progress(1);
      })
    );
    $$('svg.hw', $('main')).forEach(svg =>
      (svg._ts || []).forEach(t => {
        t.style.strokeDashoffset = '0';
        t.style.fillOpacity = '1';
      })
    );
    contactClosed();
    window.__pbContactClosed = contactClosed;
    window.__pbContactOpen = contactOpen;
    // page counter
    const ui = document.createElement('div');
    ui.className = 'pb-ui';
    ui.innerHTML = '<span class="pb-count" aria-live="polite"></span><span class="pb-hint" aria-hidden="true">scroll to turn the page ↓</span>';
    document.body.appendChild(ui);
    const count = $('.pb-count', ui),
      hint = $('.pb-hint', ui);
    let hintGone = false;
    const hideHint = () => {
      if (hintGone) return;
      hintGone = true;
      hint.classList.add('gone');
    };
    setTimeout(hideHint, 6000);
    const sectionOf = i => {
      const id = pages[i].id;
      if (id.startsWith('ch-')) return id.slice(3);
      return id.replace(/\d$/, '');
    };
    const paint = () => {
      pages.forEach((s, i) => s.classList.toggle('pb-on', i === cur));
      count.textContent = cur + 1 + ' / ' + N;
      document.documentElement.dataset.page = pages[cur].id;
      const sec = sectionOf(cur);
      $$('.tabs a').forEach(a => a.classList.toggle('act', a.getAttribute('href') === '#' + sec));
    };

    // ---- entrance animations: play once each time a page lands, then everything stays still ----
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let entrance = null;
    const entranceFor = sec => {
      const tl = gsap.timeline({defaults: {overwrite: 'auto'}});
      if (sec.classList.contains('pb-title')) {
        const num = $('.pb-num', sec),
          name = $('.pb-name svg.hw', sec),
          rule = $('.pb-rule', sec),
          line = $('.pb-line', sec),
          stk = $('.pb-sticker', sec),
          star = $('.pb-star', sec),
          tapes = $$('.pb-tape', sec),
          next = $('.pb-next', sec),
          card = $('.pb-card', sec);
        tl.fromTo(card, {y: 26, rotation: -2.4, scale: 0.96}, {y: 0, rotation: -0.8, scale: 1, duration: 0.7, ease: 'power3.out'}, 0);
        tl.fromTo(num, {opacity: 0, letterSpacing: '0.5em'}, {opacity: 1, letterSpacing: '0.22em', duration: 0.6, ease: 'power2.out'}, 0.1);
        if (name && name._ts) {
          tl.set(name._ts, {strokeDashoffset: i => name._s * 5, fillOpacity: 0}, 0);
          tl.add(drawHW(name, 0.75), 0.25);
        }
        tl.fromTo(rule, {scaleX: 0}, {scaleX: 1, duration: 0.5, ease: 'power2.out'}, 0.55);
        tl.fromTo(line, {opacity: 0, y: 10}, {opacity: 1, y: 0, duration: 0.55, ease: 'power2.out'}, 0.7);
        tl.fromTo(tapes, {scaleX: 0, opacity: 0}, {scaleX: 1, opacity: 1, duration: 0.45, stagger: 0.12, ease: 'power3.out'}, 0.2);
        tl.fromTo(stk, {scale: 0, rotation: -40, opacity: 0}, {scale: 1, rotation: 8, opacity: 1, duration: 0.7, ease: 'back.out(2.4)'}, 0.6);
        tl.fromTo(star, {scale: 0, rotation: 60, opacity: 0}, {scale: 1, rotation: 0, opacity: 1, duration: 0.6, ease: 'back.out(2.2)'}, 0.8);
        tl.fromTo(next, {opacity: 0}, {opacity: 0.8, duration: 0.5}, 1.0);
        return tl;
      }
      const id = sec.id;
      const drop = (sel, extra = {}) => {
        const els = $$(sel, sec);
        if (!els.length) return;
        tl.fromTo(
          els,
          {y: -46, opacity: 0, rotation: i => (i % 2 ? 7 : -7), scale: 0.94, ...extra},
          {y: 0, opacity: 1, rotation: 0, scale: 1, duration: 0.75, stagger: 0.07, ease: 'back.out(1.5)', clearProps: 'transform'},
          0.05
        );
      };
      const rise = (sel, at = 0) => {
        const els = $$(sel, sec);
        if (!els.length) return;
        tl.fromTo(els, {y: 22, opacity: 0}, {y: 0, opacity: 1, duration: 0.6, stagger: 0.08, ease: 'power3.out'}, at);
      };
      const pop = (sel, at = 0.3) => {
        const els = $$(sel, sec);
        if (!els.length) return;
        tl.fromTo(els, {scale: 0, opacity: 0}, {scale: 1, opacity: 1, duration: 0.6, stagger: 0.06, ease: 'back.out(2.2)'}, at);
      };
      const stick = (sel, at = 0.25) => {
        const els = $$(sel, sec);
        if (!els.length) return;
        tl.fromTo(els, {scaleX: 0, opacity: 0}, {scaleX: 1, opacity: 1, duration: 0.45, stagger: 0.05, ease: 'power3.out'}, at);
      };
      const write = (at = 0.1) => {
        $$('svg.hw', sec).forEach((svg, j) => {
          if (!svg._ts) return;
          tl.set(svg._ts, {strokeDashoffset: svg._s * 5, fillOpacity: 0}, 0);
          tl.add(drawHW(svg, 0.7), at + j * 0.2);
        });
      };
      if (id === 'hero') {
        rise('.pg-l > *', 0);
        drop('.hero-pic, .kraftback, .film, .p1, .p2', {});
        pop('.stkr, .stk, .note, .cam', 0.35);
        stick('.tape', 0.3);
        write(0.05);
      } else if (id === 'moments') {
        rise('.mo-head > *', 0);
        write(0.05);
        drop('.collage .pol');
        stick('.collage .tape', 0.45);
        pop('.doo', 0.5);
      } else if (id === 'about') {
        drop('.ab-photo, .tab-about');
        rise('.pg-r > *', 0.2);
        write(0.25);
        pop('.pg-l .stkr, .pg-r .stkr, .doo', 0.45);
        stick('.tape', 0.4);
      } else if (id === 'services') {
        rise('.sv-intro > *', 0);
        write(0.05);
        tl.fromTo(
          $$('.hang', sec),
          {y: -50, opacity: 0, rotation: i => (i % 2 ? 8 : -8)},
          {y: 0, opacity: 1, rotation: 0, duration: 0.8, stagger: 0.05, ease: 'elastic.out(1,.55)'},
          0.2
        );
        pop('.sv-mau, .stkr, .doo', 0.4);
      } else if (id === 'services3') {
        rise('.pb-more-head > *', 0);
        write(0.05);
        tl.fromTo(
          $$('.hang', sec),
          {y: -50, opacity: 0, rotation: i => (i % 2 ? 8 : -8)},
          {y: 0, opacity: 1, rotation: 0, duration: 0.8, stagger: 0.06, ease: 'elastic.out(1,.55)'},
          0.2
        );
      } else if (id === 'services2') {
        const els = $$('.pb-why > *', sec);
        tl.fromTo(els, {y: 24, opacity: 0}, {y: 0, opacity: 1, duration: 0.6, stagger: 0.1, ease: 'power3.out'}, 0);
        pop('.pb-why > .stkr', 0.3);
      } else if (id === 'content') {
        rise('.co-l > *', 0);
        write(0.05);
        drop('.shorts .fr');
        pop('.sub-btn, .co-stats', 0.3);
      } else if (id === 'content2') {
        rise('.pb-con2-head', 0);
        drop('.co-r .vid');
        stick('.co-r .tape', 0.45);
      } else if (id === 'contact') {
        // envelope opening: closed -> seal pops and falls away -> flap folds open in 3D -> letter slides up and settles (~2.2s)
        // (the heading, side cards and footer are already in their final state, like the page-turn texture, so they don't replay)
        contactClosed();
        const hide = letterHide();
        tl.fromTo(cSeal, {scale: 1}, {scale: 1.3, duration: 0.18, ease: 'power2.out'}, 0.2);
        tl.to(cSeal, {scale: 1.05, duration: 0.12, ease: 'power1.in'}, 0.38);
        tl.to(cSeal, {y: 60, x: 30, rotation: 150, opacity: 0, duration: 0.4, ease: 'power2.in'}, 0.5);
        tl.to(cFlap, {rotationX: 180, duration: 0.6, ease: 'power2.inOut'}, 0.7);
        tl.set(cFlap, {zIndex: 1}, 1.02);
        // letter stays behind the envelope's front pocket (z 3) while it slides out, then comes to the front once it is out
        tl.set(cLetter, {zIndex: 3, opacity: 1}, 1.1);
        setLY(hide);
        tl.fromTo(ly, {v: hide}, {v: 0, duration: 1.0, ease: 'power2.inOut', onUpdate: () => {
          setLY(ly.v);
          clipLetter();
        }}, 1.1);
        tl.set(cLetter, {zIndex: 7}, 2.1);
      }
      return tl;
    };
    // snapshot helper: put a page in the state it has at the very start of its entrance animation
    window.__pbEntryPose = sec => {
      if (entrance) {
        entrance.progress(1).kill();
        entrance = null;
      }
      const tl = entranceFor(sec);
      tl.pause(0);
      return tl;
    };
    const playEntrance = i => {
      if (reduce) {
        if (pages[i].id === 'contact') contactOpen();
        return;
      }
      if (entrance) entrance.progress(1).kill();
      entrance = entranceFor(pages[i]);
    };
    // after a page turn the curl texture already showed the landed page in its finished look, so the real page must not
    // jump back to its pre-entrance state and replay. Only the Contact envelope still opens (its texture shows it sealed).
    // forward: the incoming page's turn texture showed its pre-animation state, so its entrance plays now (no flash).
    // back: the landing page was shown finished, so it stays finished without replaying.
    const arrive = (i, dir = 1) => {
      if (dir > 0) playEntrance(i);
      else finishEntrance();
    };
    const finishEntrance = () => {
      if (entrance) {
        entrance.progress(1);
        entrance = null;
      }
    };

    const show = i => {
      cur = i;
      paint();
    };
    const setHash = () => {
      const id = pages[cur].id;
      const h = cur ? '#' + (id.startsWith('ch-') ? id : id) : location.pathname + location.search;
      history.replaceState(null, '', h);
    };
    const showPair = k => {
      pages.forEach((s, i) => s.classList.toggle('pb-on', i === k || i === k + 1));
    };
    // leaving the contact page: put its envelope back to closed, matching its page-turn texture
    const closeIfLeaving = target => {
      if (pages[cur].id === 'contact' && target !== cur) contactClosed();
    };
    // start a turn between page k and k+1; returns false if the curl can't be drawn
    const begin = (k, dir) => {
      finishEntrance();
      showPair(k);
      const T0 = TURNS[k];
      T0.make(null);
      if (dir < 0) T0.underFinal?.();
      if (!document.body.classList.contains('turning')) return false;
      drag = {k, dir, p: 0, ok: true};
      T0.draw(dir > 0 ? 0.0001 : 0.9999);
      return true;
    };
    const drawDrag = () => {
      if (!drag || !drag.ok) return;
      const leaf = drag.dir > 0 ? drag.p : 1 - drag.p;
      TURNS[drag.k].draw(Math.min(0.9999, Math.max(0.0001, leaf)));
    };
    // settle the active turn: finish it (go to the neighbour) or cancel it (stay)
    const settle = finish => {
      if (!drag) return;
      const d = drag;
      drag = null;
      busy = true;
      const target = finish ? cur + d.dir : cur;
      const done = () => {
        if (d.ok) TURNS[d.k].kill();
        closeIfLeaving(target);
        show(target);
        setHash();
        busy = false;
        if (finish) arrive(target, d.dir);
      };
      if (!d.ok) {
        // textures not ready: soft fade
        const to = pages[target];
        if (finish) {
          to.classList.add('pb-on');
          gsap.fromTo(to, {opacity: 0}, {opacity: 1, duration: 0.35, onComplete: done});
        } else done();
        return;
      }
      const from = d.dir > 0 ? d.p : 1 - d.p;
      const to = finish ? (d.dir > 0 ? 1 : 0) : d.dir > 0 ? 0 : 1;
      const st = {p: from};
      const dist = Math.abs(to - from);
      gsap.to(st, {
        p: to,
        duration: Math.max(0.22, 0.62 * dist),
        ease: 'power2.out',
        onUpdate: () => TURNS[d.k].draw(Math.min(0.9999, Math.max(0.0001, st.p))),
        onComplete: done,
      });
    };
    // animated turn without a drag (links, keyboard, buttons)
    const go = (target, animate = true) => {
      target = Math.max(0, Math.min(N - 1, target));
      if (busy || drag || target === cur) return;
      closeIfLeaving(target);
      hideHint();
      if (!animate) {
        const dir0 = target > cur ? 1 : -1;
        finishEntrance();
        show(target);
        setHash();
        arrive(target, dir0);
        return;
      }
      if (Math.abs(target - cur) > 1) {
        const fromIdx = cur;
        finishEntrance();
        const from = pages[cur],
          to = pages[target];
        busy = true;
        to.classList.add('pb-on');
        gsap.fromTo(to, {opacity: 0}, {
          opacity: 1,
          duration: 0.4,
          onComplete: () => {
            from.classList.remove('pb-on');
            show(target);
            setHash();
            busy = false;
            arrive(target, target > fromIdx ? 1 : -1);
          },
        });
        return;
      }
      const dir = target > cur ? 1 : -1;
      const k = dir > 0 ? cur : cur - 1;
      begin(k, dir);
      if (drag) drag.p = 0;
      settle(true);
    };
    window.__pb = {
      go,
      get cur() {
        return cur;
      },
      get busy() {
        return busy || !!drag;
      },
      get n() {
        return N;
      },
      pages: pages.map(p => p.id),
    };
    show(0);
    playEntrance(0);

    // deep links / in-page links
    const fromHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      let i = idxOf(id);
      if (i < 0 && id) i = idxOf('ch-' + id);
      return i < 0 ? 0 : i;
    };
    if (location.hash) {
      const i = fromHash();
      if (i) {
        finishEntrance();
        show(i);
        playEntrance(i);
      }
    }
    addEventListener('hashchange', () => go(fromHash()));
    $$('a[href^="#"]').forEach(a =>
      a.addEventListener(
        'click',
        e => {
          e.preventDefault();
          e.stopImmediatePropagation();
          const id = a.getAttribute('href').slice(1);
          let i = idxOf(id);
          if (i < 0) i = idxOf('ch-' + id);
          if (id === 'hero') i = 0;
          if (i >= 0) go(i);
        },
        true
      )
    );
    addEventListener('keydown', e => {
      if (e.target.closest('input,textarea')) return;
      if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(e.key)) go(cur + 1);
      if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) go(cur - 1);
    });

    // ---- finger / wheel gestures ----
    const RANGE = () => Math.max(220, innerHeight * 0.42); // finger travel for a full turn
    let track = null; // {y0, t0, dir, lastY, lastT, vy, moved, ignore}
    const modalOpen = () => !$('#ytbox').hidden;
    const onStart = (y, target) => {
      if (modalOpen()) {
        track = {ignore: true};
        return;
      }
      // a touch that starts while a page is still turning is ignored: one flick = one page
      if (busy || drag) {
        track = {ignore: true};
        return;
      }
      finishEntrance();
      track = {y0: y, t0: performance.now(), dir: 0, lastY: y, lastT: performance.now(), vy: 0, moved: false};
    };
    const onMove = y => {
      if (!track || track.ignore) return;
      const dy = track.y0 - y; // >0: finger moved up => next page
      const now = performance.now();
      const dt = now - track.lastT;
      if (dt > 0) track.vy = (track.lastY - y) / dt;
      track.lastY = y;
      track.lastT = now;
      if (!track.dir) {
        if (Math.abs(dy) < 7) return;
        const dir = dy > 0 ? 1 : -1;
        track.moved = true;
        if (cur + dir < 0 || cur + dir >= N) {
          track.dir = dir;
          track.edge = true;
          return;
        }
        track.dir = dir;
        hideHint();
        const k = dir > 0 ? cur : cur - 1;
        if (!begin(k, dir)) drag = {k, dir, p: 0, ok: false};
        track.base = dy;
      }
      if (track.edge || !drag) return;
      const travel = (track.dir > 0 ? dy : -dy) - 7;
      drag.p = Math.max(0, Math.min(1, travel / RANGE()));
      drawDrag();
    };
    const onEnd = () => {
      if (!track || track.ignore) {
        track = null;
        return;
      }
      const t = track;
      track = null;
      if (!t.dir || t.edge || !drag) return;
      const stale = performance.now() - t.lastT > 90; // finger paused before lifting: no flick
      const v = stale ? 0 : t.vy * t.dir;
      const finish = drag.p > 0.32 || (v > 0.45 && drag.p > 0.06);
      settle(finish);
    };
    addEventListener(
      'touchstart',
      e => {
        if (e.touches.length !== 1) return;
        onStart(e.touches[0].clientY, e.target);
      },
      {passive: true}
    );
    addEventListener(
      'touchmove',
      e => {
        if (e.touches.length !== 1) return;
        onMove(e.touches[0].clientY);
        if (!modalOpen() && e.cancelable) e.preventDefault();
      },
      {passive: false}
    );
    addEventListener('touchend', onEnd, {passive: true});
    addEventListener('touchcancel', onEnd, {passive: true});
    // mouse drag (desktop-emulation / testing)
    let mouseDown = false;
    addEventListener('mousedown', e => {
      if (e.button) return;
      mouseDown = true;
      onStart(e.clientY, e.target);
    });
    addEventListener('mousemove', e => {
      if (mouseDown) onMove(e.clientY);
    });
    addEventListener('mouseup', () => {
      if (mouseDown) {
        mouseDown = false;
        onEnd();
      }
    });
    // wheel / trackpad: one gesture = one page
    let wheelAcc = 0,
      wheelLock = false,
      wheelT = 0,
      wheelEnd = 0;
    addEventListener(
      'wheel',
      e => {
        if (modalOpen()) return;
        e.preventDefault();
        const now = performance.now();
        if (wheelLock) {
          if (now - wheelT > 140 && !busy && !drag) wheelLock = false;
          else {
            wheelT = now;
            return;
          }
        }
        if (busy || drag) return;
        if (now - wheelT > 200) wheelAcc = 0;
        wheelT = now;
        wheelAcc += e.deltaY;
        clearTimeout(wheelEnd);
        if (Math.abs(wheelAcc) > 40) {
          const dir = wheelAcc > 0 ? 1 : -1;
          wheelAcc = 0;
          if (cur + dir < 0 || cur + dir >= N) return;
          wheelLock = true;
          go(cur + dir);
        }
      },
      {passive: false}
    );
    // never let the document scroll (focus, anchor jumps)
    addEventListener('scroll', () => scrollTo(0, 0), {passive: true});
    scrollTo(0, 0);
  }

  ScrollTrigger.refresh();
  return {heroTL, heroDrop};
}

/* ===================== 5. LOADING COVER ===================== */
// boot(): waits for fonts + images, builds everything, then plays the book-cover opening animation
async function boot() {
  const cnt = $('#count');
  const prog = {v: 0};
  const imgs = $$('img').map(i =>
    i.complete
      ? 1
      : new Promise(r => {
          i.onload = i.onerror = r;
        })
  );
  const ctr = gsap.to(prog, {
    v: 88,
    duration: 2.2,
    ease: 'power1.out',
    onUpdate: () => (cnt.textContent = Math.round(prog.v)),
  });
  await document.fonts.load('400 160px "Caveat Brush"').catch(() => {}); // the coder title is drawn from this font
  await document.fonts.ready;
  await Promise.race([Promise.all(imgs), new Promise(r => setTimeout(r, 6000))]);
  $$('svg.hw').forEach(buildHW);
  if (PS) {
    buildPhoneScroll();
  } else {
    const {heroTL, heroDrop} = build();
    heroTL.progress(1);
    heroDrop.progress(1);
    gsap.getById('heroTxt').progress(1);
    await new Promise(r => {
      const t0 = Date.now(),
        c = () => (window.__snap1 || Date.now() - t0 > 8000 ? r() : setTimeout(c, 100));
      c();
    });
  }
  const cvName = $('.cv-label svg');
  const tl = gsap.timeline();
  tl.add(drawHW(cvName, 0.9), 0)
    .to(
      prog,
      {v: 100, duration: 0.8, onUpdate: () => (cnt.textContent = Math.round(prog.v))},
      Math.max(0, ctr.duration() - ctr.time()) * 0.3
    )
    .to('.cv-hint', {opacity: 0, duration: 0.3}, '+=.2')
    .to(
      '#cover .book',
      {rotationX: 0, rotationZ: 0, scale: 1.05, duration: 0.9, ease: 'power2.inOut'},
      '<'
    )
    .to('.band', {x: 60, opacity: 0, duration: 0.4, ease: 'power2.in'}, '-=.3')
    .to('#cover', {backgroundColor: 'rgba(20,11,6,0)', duration: 0.7, ease: 'power1.in'}, '-=.35')
    .to('#cover .pageblock,.cv-hint', {opacity: 0, duration: 0.5}, '<')
    .to('.cv', {rotationY: -172, duration: 1.6, ease: 'power3.inOut'}, '-=.2')
    .to('.cv-back', {filter: 'brightness(.6)', duration: 1.6}, '<')
    .to(
      '#cover .book',
      {scale: 2.6, x: '-25%', opacity: 0, duration: 1.1, ease: 'power2.in'},
      '-=.55'
    )
    .to('#cover', {backgroundColor: 'rgba(0,0,0,0)', opacity: 0, duration: 0.8}, '<.2')

    .add(() => {
      $('#cover').remove();
      document.body.classList.remove('loading');
      lenis.start();
      if (PS && location.hash) window.__phoneJump();
      window.__ready = true;
    }, '+=.3');
}
// start everything, and keep layout correct if the window is resized
boot();
addEventListener('resize', () => {
  if (PS) return; // the phone address bar showing/hiding must not re-layout anything
  layoutHangs();
  window.__spineSafe && window.__spineSafe();
  ScrollTrigger.refresh();
});
