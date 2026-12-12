// Reading progress and active section. One render per animation frame.
const progress = document.querySelector(".scroll-progress");
const sectionLinks = [...document.querySelectorAll(".nav nav a[href^='#']")];
const sections = sectionLinks.map(link => ({ link, section: document.getElementById(link.hash.slice(1)) })).filter(item => item.section);
let framePending = false;
function updateScrollUI() {
  framePending = false;
  document.querySelector(".header")?.classList.toggle("is-scrolled", window.scrollY > 12);
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  if (progress) progress.style.transform = `scaleX(${maxScroll ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0})`;
  let active = null;
  const marker = Math.min(window.innerHeight * .32, 180);
  for (const item of sections) if (item.section.getBoundingClientRect().top <= marker) active = item;
  if (maxScroll > 0 && window.scrollY >= maxScroll - 2) active = sections.at(-1);
  for (const item of sections) {
    if (item === active) item.link.setAttribute("aria-current", "location");
    else item.link.removeAttribute("aria-current");
  }
}
function requestScrollUI() {
  if (!framePending) { framePending = true; requestAnimationFrame(updateScrollUI); }
}
window.addEventListener("scroll", requestScrollUI, { passive: true });
window.addEventListener("resize", requestScrollUI);
window.addEventListener("load", requestScrollUI, { once: true });
requestScrollUI();

// Content remains visible without JS and when reduced motion is requested.
if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      // Do not replay entrance animations on already visible content.
      entry.target.classList.add("motion-enter");
      observer.unobserve(entry.target);
    }
  }, { threshold: .12 });
  for (const group of document.querySelectorAll(".video-grid, .reel-grid")) {
    [...group.children].forEach((card, i) => {
      card.style.setProperty("--motion-delay", `${i * 65}ms`);
      observer.observe(card);
    });
  }
  document.querySelectorAll(".section-head, .contact").forEach(el => observer.observe(el));
}


// Independent, per-page animation. Keep the final HTML values as the source of truth.
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const statNumbers = [...document.querySelectorAll(".stat-number")];
const statGroup = document.querySelector(".stats-duo");
const stats = statNumbers.map(el => ({
  el, final: el.textContent, count: Number(el.dataset.count),
  suffix: el.dataset.suffix || "", decimals: Number(el.dataset.decimals || 0)
})).filter(x => Number.isFinite(x.count) && Number.isInteger(x.decimals) && x.decimals >= 0 && x.decimals <= 10);
let statsStarted = false;
let statsFrame = 0;
let statsObserver;
let introDone = false;
function renderStats(fraction) {
  for (const x of stats) {
    x.el.textContent = fraction === 1 ? x.final : "+" + new Intl.NumberFormat(document.documentElement.lang, {
      minimumFractionDigits: x.decimals, maximumFractionDigits: x.decimals
    }).format(x.count * fraction) + x.suffix;
  }
}
function finishStats() {
  cancelAnimationFrame(statsFrame);
  statsObserver?.disconnect();
  statsStarted = true;
  renderStats(1);
}
function startStats() {
  if (!introDone || statsStarted || !stats.length || document.hidden) return;
  if (motionPreference.matches) { finishStats(); return; }
  if (statGroup) {
    const rect = statGroup.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= innerHeight) return;
  }
  statsStarted = true;
  statsObserver?.disconnect();
  renderStats(0);
  let start;
  function tick(now) {
    if (motionPreference.matches) { finishStats(); return; }
    start ??= now;
    const fraction = Math.min(1, (now - start) / 2250);
    renderStats(1 - Math.pow(1 - fraction, 2));
    if (fraction < 1) statsFrame = requestAnimationFrame(tick);
    else renderStats(1);
  }
  statsFrame = requestAnimationFrame(tick);
}
if (stats.length && !motionPreference.matches) {
  if (statGroup && "IntersectionObserver" in window) {
    statsObserver = new IntersectionObserver(() => startStats(), { threshold: 0 });
    statsObserver.observe(statGroup);
  }
  window.addEventListener("scroll", startStats, { passive: true });
  window.addEventListener("resize", startStats);
  document.addEventListener("visibilitychange", startStats);
} else finishStats();
motionPreference.addEventListener("change", event => { if (event.matches) finishStats(); });

// One-time section-divider transitions, without hiding any content.
if ("IntersectionObserver" in window && !motionPreference.matches) {
  const sectionObserver = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.classList.add("section-arrive");
      sectionObserver.unobserve(entry.target);
    }
  }, {threshold:0.08});
  document.querySelectorAll("main > .section").forEach(section => sectionObserver.observe(section));
}

// Subtle scroll parallax, max 3px. Desktop only; no layout changes.
const cover = document.querySelector(".hero .cover");
const wideScreen = matchMedia("(min-width: 901px) and (pointer: fine)");
let coverPending = false;
function updateCover() {
  coverPending = false;
  if (!cover) return;
  if (motionPreference.matches || !wideScreen.matches) {
    cover.classList.remove("parallax-ready");
    cover.style.removeProperty("--cover-shift");
    return;
  }
  const rect = cover.getBoundingClientRect();
  const shift = Math.max(-3, Math.min(3, window.scrollY * .012));
  if (rect.bottom > 0 && rect.top < innerHeight) cover.style.setProperty("--cover-shift", `${shift.toFixed(2)}px`);
  cover.classList.add("parallax-ready");
}
function requestCover() {
  if (!coverPending) { coverPending = true; requestAnimationFrame(updateCover); }
}
if (cover) {
  window.addEventListener("scroll", requestCover, {passive:true});
  window.addEventListener("resize", requestCover, {passive:true});
  motionPreference.addEventListener("change", requestCover);
  wideScreen.addEventListener("change", requestCover);
  requestCover();
}


// Sticky header offset, including responsive wrapping and font changes.
const header = document.querySelector(".header");
function syncHeaderHeight() {
  if (header) document.documentElement.style.setProperty("--header-height", `${header.offsetHeight}px`);
}
syncHeaderHeight();
if (header && "ResizeObserver" in window) new ResizeObserver(syncHeaderHeight).observe(header);
else window.addEventListener("resize", syncHeaderHeight);
// Native fragment navigation preserves the back button and keyboard behavior.
// The logo and footer should reach the actual top even with a sticky header.
document.querySelectorAll('a[href="#topo"]').forEach(link => link.addEventListener("click", event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash !== "#topo") history.pushState(null, "", "#topo");
  window.scrollTo({top: 0, behavior: motionPreference.matches ? "auto" : "smooth"});
}));

// Pointer light: a small, non-interactive highlight over the existing artwork.
if (cover) {
  cover.addEventListener("pointermove", event => {
    if (motionPreference.matches || event.pointerType !== "mouse") return;
    const rect = cover.getBoundingClientRect();
    cover.style.setProperty("--light-x", `${(event.clientX - rect.left) / rect.width * 100}%`);
    cover.style.setProperty("--light-y", `${(event.clientY - rect.top) / rect.height * 100}%`);
    cover.classList.add("light-active");
  }, {passive: true});
  cover.addEventListener("pointerleave", () => cover.classList.remove("light-active"));
  motionPreference.addEventListener("change", () => cover.classList.remove("light-active"));
}

// Replay the brand reveal on each fresh page load, then start the counters.
function completeIntro() {
  introDone = true;
  requestAnimationFrame(startStats);
}
function playIntro() {
  if (motionPreference.matches || (location.hash && !["#topo", "#inicio"].includes(location.hash))) {
    completeIntro();
    return;
  }
  const intro = document.createElement("div");
  intro.className = "site-intro";
  intro.setAttribute("aria-hidden", "true");
  intro.innerHTML = '<div class="intro-brand">millenial<span>.</span></div>';
  // Independent timing: the previous 560ms effect often ended before it was noticed.
  // Keep the entry visible for a complete, painted animation, independent of old CSS durations.
  intro.style.animation = "none";
  intro.firstElementChild.style.animation = "none";
  intro.firstElementChild.style.opacity = "1";
  document.body.append(intro);
  let done = false;
  let timer;
  const dismiss = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    window.removeEventListener("keydown", dismiss);
    window.removeEventListener("pointerdown", dismiss);
    motionPreference.removeEventListener("change", onMotionChange);
    intro.remove();
    completeIntro();
  };
  const onMotionChange = event => { if (event.matches) dismiss(); };
  intro.addEventListener("animationend", event => { if (event.target === intro) dismiss(); });
  window.addEventListener("keydown", dismiss, { once: true });
  window.addEventListener("pointerdown", dismiss, { once: true });
  motionPreference.addEventListener("change", onMotionChange);
  // Wait for the first visible frame before beginning the entry transition.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (done) return;
    intro.style.animation = "intro-exit 1350ms cubic-bezier(.65,0,.24,1) both";
    intro.firstElementChild.style.animation = "intro-brand 1350ms ease-out both";
  }));
  timer = setTimeout(dismiss, 1800);
}
// Do not depend on window.load (embedded players may load slowly).
playIntro();
console.info("Millenial Gamer | reduced motion:", motionPreference.matches);
const year = document.getElementById("footer-year");
if (year) { const current = String(new Date().getFullYear()); year.textContent = current; year.dateTime = current; }

// Share current published page, not local file paths. Native sharing where supported.
const feedback = document.querySelector(".feedback-toast");
let feedbackTimer;
function announceFeedback(message) {
  if (!feedback) return;
  clearTimeout(feedbackTimer);
  feedback.textContent = message;
  feedback.classList.add("is-visible");
  feedbackTimer = setTimeout(() => feedback.classList.remove("is-visible"), 3500);
}
async function copyShareLink(url) {
  if (navigator.clipboard && isSecureContext) {
    try { await navigator.clipboard.writeText(url); return true; } catch (_) {}
  }
  const field = document.createElement("textarea");
  field.value = url;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none";
  document.body.append(field);
  try { field.select(); return document.execCommand("copy"); }
  catch (_) { return false; }
  finally { field.remove(); }
}
document.querySelectorAll(".share-trigger").forEach(trigger => {
  trigger.hidden = false;
  trigger.addEventListener("click", async () => {
    const current = new URL(location.href);
    if (!/^https?:$/.test(current.protocol) || ["localhost", "127.0.0.1", "[::1]"].includes(current.hostname)) {
      announceFeedback("Sharing is available after the site is published.");
      return;
    }
    current.hash = ""; current.search = "";
    current.pathname = current.pathname.replace(/index\.html$/, "");
    const url = document.querySelector('link[rel="canonical"]')?.href || current.href;
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: "The Millenial Gamer", text: "Gaming videos, guides and discoveries", url }); return; }
      catch (error) { if (error.name === "AbortError") return; }
    }
    if (await copyShareLink(url)) announceFeedback("Link copied. Ready to share!");
    else announceFeedback("Could not copy. Use the page address.");
  });
});

// Never keep displaying an old live announcement or old API figures indefinitely.
function expireApiData() {
  document.querySelectorAll('[data-api-expires]').forEach(el => {
    if (Date.now() >= Date.parse(el.dataset.apiExpires)) el.hidden = true;
  });
}
expireApiData();
setInterval(expireApiData, 60000);

// Highest available YouTube thumbnail, with original local crop as offline fallback.
for(const img of document.querySelectorAll('[data-yt-thumb]')){
 const id=img.dataset.ytThumb;
 const sizes=[['maxresdefault',640],['sddefault',480],['hqdefault',320]];
 const probe=new Image();let i=0;
 function next(){if(i>=sizes.length)return;const [size,min]=sizes[i++];probe.onload=()=>{if(probe.naturalWidth>=min){img.src=probe.src;}else next();};probe.onerror=next;probe.src=`https://i.ytimg.com/vi/${id}/${size}.jpg`;}
 next();
}
for(const b of document.querySelectorAll('.yt-facade'))b.addEventListener('click',()=>{
 const id=b.dataset.video;if(!/^[\w-]{11}$/.test(id))return;
 const frame=document.createElement('iframe');frame.src=`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;frame.title=b.dataset.title;frame.allow='accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';b.replaceWith(frame);frame.focus();
});
const langButton=document.querySelector('#language');const translations=[...document.querySelectorAll('[data-tr]')].map(el=>({el,en:el.textContent,tr:el.dataset.tr}));
langButton?.addEventListener('click',()=>{const turkish=document.documentElement.lang!=='tr';document.documentElement.lang=turkish?'tr':'en';for(const item of translations)item.el.textContent=turkish?item.tr:item.en;langButton.textContent=turkish?'EN':'TR';langButton.setAttribute('aria-label',turkish?'English':'Türkçe');});
