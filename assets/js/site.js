import { UI, localize, mergeSections } from './content.js';
import { apiFetch } from './api.js';
import { createShowcase } from './showcase.js';
import { blocksToHtml, buildToc, estimateReadingMinutes, escapeHtml as esc, escapeAttribute as attr, safeUrl } from './blocks.js';

const root = document.documentElement;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const gsap = window.gsap;
const motion = Boolean(gsap) && root.classList.contains('motion-ok');
if (!motion) root.classList.remove('motion-ok');
root.classList.add('motion-armed');

const SECTION_ROUTES = { '/about': 'about', '/project': 'project', '/projects': 'project', '/research': 'papers', '/papers': 'papers', '/skill': 'skill', '/education': 'education' };
const SECTION_TITLES = { project: 'nav_projects', papers: 'nav_research', skill: 'nav_skills', education: 'nav_education' };
const SITE_TITLE = 'Nguyen Nhat Bang — AI Engineer';

const state = {
  lang: readLang(),
  content: mergeSections(),
  posts: null,
  postsPromise: null,
  route: null,
  scene: null,
  tunnel: null,
  activeSection: 'about',
  revealCtx: {},
  heroPlayed: false,
  tocHeadings: [],
  jump: null // stop number a link is scrolling to
};

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
const t = (value) => localize(value, state.lang);
const ui = (key) => UI[state.lang]?.[key] ?? UI.en[key] ?? key;

function readLang() {
  try {
    return localStorage.getItem('preferred_lang') === 'vn' ? 'vn' : 'en';
  } catch (_error) {
    return 'en';
  }
}

function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(state.lang === 'vn' ? 'vi-VN' : 'en', { month: 'short', day: '2-digit', year: 'numeric' }).format(date);
}

const isInternal = (href) => /^\/(?!\/)/.test(href || '') && !/\.[a-z0-9]{2,4}$/i.test(href);
const isFile = (href) => /\.(pdf|png|jpe?g|zip)$/i.test(href || '');
const brandIcon = (id) => `<svg aria-hidden="true"><use href="#i-${id}"></use></svg>`;

// Internal routes go through the SPA router, files download (unless newTab), everything else opens a new tab.
function anchor(href, className, inner, { newTab = false } = {}) {
  const url = safeUrl(href);
  const classes = [className, isInternal(url) ? 'nav-link' : ''].filter(Boolean).join(' ');
  let extra = '';
  if (isFile(url) && !newTab) extra = ' download';
  else if (!isInternal(url) && !/^(#|mailto:|tel:)/.test(url)) extra = ' target="_blank" rel="noopener noreferrer"';
  return `<a href="${attr(url)}"${classes ? ` class="${classes}"` : ''}${extra}>${inner}</a>`;
}

// ---------------------------------------------------------------- Home sections

// A phone on its side is too short for one stop per screen, so it gets the plain list, like reduced motion.
const shortScreen = window.matchMedia('(max-height: 480px)');
const isFlat = () => !motion || shortScreen.matches;
shortScreen.addEventListener('change', () => {
  const id = hashId(); // renderShowcase() writes the stop at the old scroll position into the address
  renderShowcase();
  if (state.route?.name === 'home') scrollToSection(id);
});

// A hand-typed address may hold a broken escape such as "#%".
function hashId() {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch (_error) {
    return '';
  }
}

const slugOf = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The server keeps the CV chosen in the admin at one short address; the GitHub Pages copy has no server.
const cvHref = () => (location.hostname.endsWith('nblab.id.vn') ? '/cv.pdf' : state.content.social.cvUrl);

// Products first, then the AI developer tools: one list for the panels, the tunnel and the search.
function showcaseItems() {
  const { projects, tools } = state.content;
  return [
    ...(projects.items || []).map((item) => ({ ...item, summary: item.bullets?.[0], id: slugOf(item.name) })),
    ...(tools.items || []).map((item) => ({ ...item, skill: true, id: slugOf(item.name) }))
  ];
}

function demoHtml(item) {
  const src = safeUrl(item.video, '');
  if (!src) return '';
  const media = /\.(mp4|webm)$/i.test(src)
    ? `<video src="${attr(src)}" poster="${attr(src.replace(/\.\w+$/, '.webp'))}" muted loop playsinline tabindex="0" preload="none" width="1200" height="600" aria-label="${attr(`${item.name} demo`)}"></video>`
    : `<img src="${attr(src)}" alt="${attr(`${item.name} demo`)}" loading="lazy" width="1200" height="600">`;
  return `<figure class="stop__demo">${media}</figure>`;
}

// One box per tool; its commands stay hidden until the box is pressed.
function installHtml(id) {
  const tools = state.content.tools.install || [];
  if (!tools.length) return '';
  return `<div class="stop__install">
    <div class="stop__tools"><span class="meta">${esc(ui('install_with'))}</span>${tools.map((tool, index) => `<button type="button" data-install aria-expanded="false" aria-controls="${attr(`install-${id}-${index}`)}">${esc(tool.name)}</button>`).join('')}</div>
    ${tools.map((tool, index) => `<div class="stop__commands" id="${attr(`install-${id}-${index}`)}" hidden><p class="meta">${esc(t(tool.hint))}</p>${(tool.commands || []).map((line) => `<button type="button" data-copy="${attr(line)}"><code>${esc(line)}</code><span>${esc(ui('copy'))}</span></button>`).join('')}</div>`).join('')}
  </div>`;
}

function stopHtml(item) {
  return `
    <article class="stop${item.skill ? ' stop--skill' : ''}" data-id="${attr(item.id)}"${!isFlat() ? '' : ` id="${attr(item.id)}"`}>
      ${demoHtml(item)}
      <p class="stop__kind">${esc(ui(item.skill ? 'kind_tool' : 'kind_product'))}</p>
      <h2>${esc(item.name)}</h2>
      ${item.role ? `<p class="meta">${esc([item.role, item.period].filter(Boolean).join(' · '))}</p>` : ''}
      <p class="stop__what">${esc(t(item.summary))}</p>
      ${item.input && item.output ? `<dl class="stop__io"><dt>${esc(ui('example_in'))}</dt><dd>${esc(t(item.input))}</dd><dt>${esc(ui('example_out'))}</dt><dd>${esc(t(item.output))}</dd></dl>` : ''}
      ${item.stack?.length ? `<p class="stop__stack">${item.stack.map((name) => `<span class="chip">${esc(name)}</span>`).join('')}</p>` : ''}
      ${item.skill ? installHtml(item.id) : ''}
      <div class="stop__actions">
        ${item.liveUrl ? anchor(item.liveUrl, 'btn btn--primary btn--sm', `${esc(ui('try_live'))}<span class="icon" aria-hidden="true">north_east</span>`) : ''}
        ${item.url ? anchor(item.url, 'btn btn--sm', `${brandIcon('github')}${esc(ui('view_repo'))}`) : ''}
        ${item.postUrl ? anchor(item.postUrl, 'btn btn--sm', `<span class="icon" aria-hidden="true">auto_stories</span>${esc(ui('read_post'))}`) : ''}
        ${item.skill ? '' : anchor(`/projects/${item.id}`, 'btn btn--sm btn--ghost', esc(ui('details')))}
      </div>
    </article>`;
}

// Drawing the same markup again would restart clips and reveals, so it is skipped. Returns whether it drew.
const drawn = {};
function draw(id, html) {
  if (drawn[id] === html) return false;
  drawn[id] = html;
  document.getElementById(id).innerHTML = html;
  return true;
}

// The CV button follows the active CV unless the admin gave it another link (the old repo path counts as "CV").
function primaryCtaHtml() {
  const { hero } = state.content;
  const customHref = hero.primaryCta?.href;
  const primaryHref = !customHref || customHref === '/Nguyen_Nhat_Bang_AI_Engineer.pdf' ? cvHref() : customHref;
  return anchor(primaryHref, 'btn btn--primary', `<span class="icon" aria-hidden="true">download</span>${esc(t(hero.primaryCta?.label))}`);
}

function renderShowcase() {
  const { hero, tools } = state.content;
  const items = showcaseItems();
  const links = (skill, title) => {
    const list = items.filter((item) => Boolean(item.skill) === skill);
    return list.length ? `<div class="index${skill ? ' index--skill' : ''}"><h2 class="index__title">${esc(title)}</h2><ul>${list.map((item) => `<li><a class="nav-link" href="/#${attr(item.id)}">${esc(item.name)}</a></li>`).join('')}</ul></div>` : '';
  };
  const section = $('#showcase');
  section.classList.toggle('tunnel--flat', isFlat());
  section.style.setProperty('--stops', items.length + 2);
  const fresh = draw('showcase', `
    <div class="tunnel__screen">
      <div class="stop stop--open" id="hero">
        <p class="hero__status" data-hero><span class="status-dot" aria-hidden="true"></span>${esc(t(hero.status))}</p>
        <h1 class="hero__name" data-hero>${esc(t(hero.name))}</h1>
        <p class="hero__role" data-hero>${esc(t(hero.role))}</p>
        <p class="hero__claim" data-hero>${esc(t(hero.claim))}</p>
        <ul class="hero__stats" data-hero>${(hero.stats || []).map((stat) => `<li><strong>${esc(t(stat.value))}</strong>${esc(t(stat.label))}</li>`).join('')}</ul>
        <div class="hero__actions" data-hero>
          <span></span>
          ${anchor(hero.secondaryCta?.href || '/contact', 'btn', `${esc(t(hero.secondaryCta?.label))}<span class="icon" aria-hidden="true">arrow_forward</span>`)}
        </div>
        <nav class="indexes" data-hero aria-label="${attr(ui('nav_work'))}">${links(false, ui('products'))}${links(true, t(tools.title))}</nav>
      </div>
      ${items.map(stopHtml).join('')}
      <nav class="stop stop--end" aria-labelledby="next-title">
        <h2 id="next-title">${esc(ui('next_title'))}</h2>
        <div class="next">${[['/about', 'nav_experience'], ['/project', 'nav_projects'], ['/research', 'nav_research'], ['/skill', 'nav_skills'], ['/blog', 'nav_blog']].map(([href, key]) => `<a class="nav-link" href="${href}">${esc(ui(key))}<span class="icon" aria-hidden="true">arrow_forward</span></a>`).join('')}</div>
      </nav>
    </div>
    ${isFlat() ? '' : items.map((item, index) => `<span class="tunnel__anchor" id="${attr(item.id)}" style="--at:${index + 1}"></span>`).join('')}`);
  // The saved CV link nearly always differs from the default one, so it is set without drawing the rest again.
  $('#hero .hero__actions').firstElementChild.outerHTML = primaryCtaHtml();
  if (!fresh) return false;
  if (!isFlat() && state.route?.name === 'home') showcase.refresh();
  armSnap();
  // The tunnel holds one mark per item: rebuild it only when the list itself changed.
  const key = JSON.stringify(items.map((item) => [item.shape, item.skill]));
  if (state.tunnel && state.tunnelKey !== key) buildTunnel();
  return true;
}

// Letting go between two stops would leave a half-faded panel, so the page glides on to the stop ahead.
// Close to a stop it stays put: a small nudge must not turn the page.
function armSnap() {
  state.snap?.kill();
  state.snap = null;
  if (isFlat() || !window.ScrollTrigger || state.route?.name !== 'home') return;
  gsap.registerPlugin(window.ScrollTrigger);
  window.ScrollTrigger.config({ ignoreMobileResize: true });
  const section = $('#showcase');
  const gaps = $$('.stop', section).length - 1;
  state.snap = window.ScrollTrigger.create({
    start: 0,
    end: () => section.offsetHeight - window.innerHeight,
    snap: {
      snapTo(progress, self) {
        const x = progress * gaps;
        // On a slow machine the scroll of a link pauses long enough to look finished: send it on, not to the nearest stop.
        if (state.jump !== null) return state.jump / gaps;
        if (Math.abs(x - Math.round(x)) < 0.14) return progress;
        return (self.direction > 0 ? Math.ceil(x) : Math.floor(x)) / gaps;
      },
      inertia: false, directional: false, delay: 0.12, duration: { min: 0.35, max: 0.8 }, ease: 'power2.inOut'
    }
  });
}

function buildTunnel() {
  const items = showcaseItems();
  state.tunnel?.dispose();
  state.tunnelKey = JSON.stringify(items.map((item) => [item.shape, item.skill]));
  state.tunnel = state.createTunnel(state.scene, [...items, { end: true }], () => showcase.state);
  if (state.route?.name === 'home') state.scene.setHost(state.tunnel);
}

function renderAbout() {
  const about = state.content.about;
  return draw('about', `
    <div class="about">
      <div class="about__head" data-reveal="head">
        <img src="/mascot_transparent.png" alt="" width="64" height="64" loading="lazy">
        <h1 class="section-title">${esc(t(about.title))}</h1>
        ${t(about.intro).split('\n').filter(Boolean).map((line) => `<p class="section-lead">${esc(line)}</p>`).join('')}
      </div>
      <div class="lens" data-specular>
        <span class="timeline__rail" aria-hidden="true"></span>
        <span class="timeline__fill" aria-hidden="true"></span>
        <span class="timeline__dot" aria-hidden="true"></span>
        <ol class="timeline" aria-label="${attr(ui('experience'))}">
          ${(about.experience || []).map((item) => `
            <li class="timeline__item">
              <h3 class="timeline__role">${esc(t(item.role))}</h3>
              <p class="timeline__org">${esc(item.org)}${item.place ? ` · ${esc(item.place)}` : ''}</p>
              <span class="meta">${esc(item.period)}</span>
              <ul class="timeline__desc">${t(item.description).split('\n').filter(Boolean).map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
            </li>`).join('')}
        </ol>
      </div>
    </div>`);
}

// Pieces of a project, shared by the card on /project and the page of one project.
const projectLinks = (project) => (project.liveUrl || project.url || project.postUrl ? `<div class="project__repo">
              ${project.liveUrl ? anchor(project.liveUrl, 'btn btn--primary btn--sm', `${esc(ui('try_live'))}<span class="icon" aria-hidden="true">north_east</span>`) : ''}
              ${project.url ? anchor(project.url, 'btn btn--sm', `${brandIcon('github')}${esc(ui('view_repo'))}`) : ''}
              ${project.postUrl ? anchor(project.postUrl, 'btn btn--sm', `<span class="icon" aria-hidden="true">auto_stories</span>${esc(ui('read_post'))}`) : ''}
            </div>` : '');
const projectDetail = (project) => `<div class="project__detail">
            ${project.facts?.length ? `<ul class="project__facts">${project.facts.map((fact) => `<li><strong>${esc(t(fact.value))}</strong>${esc(t(fact.label))}</li>`).join('')}</ul>` : ''}
            <ul class="project__bullets">
              ${(project.bullets || []).map((bullet) => `<li>${esc(t(bullet))}</li>`).join('')}
            </ul>
            ${project.stack?.length ? `<div class="project__stack">${project.stack.map((item) => `<span class="chip">${esc(item)}</span>`).join('')}</div>` : ''}
          </div>`;
const projectBadge = (project) => (project.badge ? `<span class="badge-live">${esc(project.badge)}</span>` : '');

// One project at its own address, so it can be sent to someone: /projects/<slug>.
function showProject(slug) {
  const projects = showcaseItems().filter((item) => !item.skill);
  const project = projects.find((item) => item.id === slug);
  const back = `<a class="btn btn--sm nav-link" href="/project"><span class="icon" aria-hidden="true">arrow_back</span>${esc(ui('all_projects'))}</a>`;
  document.title = `${project?.name || ui('nav_projects')} — ${t(state.content.hero.name)}`;
  if (!project) {
    $('#view-project').innerHTML = `<div class="section project-page"><div class="state lens" role="status"><span>${esc(ui('no_project'))}</span><span>${back}</span></div></div>`;
    return;
  }
  const others = projects.filter((item) => item !== project);
  $('#view-project').innerHTML = `
    <section class="section project-page">
      ${back}
      <article class="project lens">
        <div>
          <h1 class="project__name">${esc(project.name)}${projectBadge(project)}</h1>
          <p class="project__role">${esc(project.role)}</p>
          <span class="meta">${esc(project.period)}</span>
          ${demoHtml(project)}
          ${projectLinks(project)}
        </div>
        ${projectDetail(project)}
      </article>
      ${others.length ? `<nav aria-labelledby="other-projects"><h2 id="other-projects">${esc(ui('other_projects'))}</h2>${others.map((item) => anchor(`/projects/${item.id}`, 'btn', esc(item.name))).join('')}</nav>` : ''}
    </section>`;
  const video = $('#view-project video');
  if (video) video.controls = true;
}

function renderProjects() {
  const projects = state.content.projects;
  return draw('project', `
    <h2 class="section-title" data-reveal="head">${esc(t(projects.title))}</h2>
    <div class="projects">
      ${(projects.items || []).map((project, index) => {
        const cover = safeUrl(project.video, '').replace(/\.(mp4|webm)$/i, '.webp');
        return `
        <article class="project lens" data-specular style="--i:${index}">
          <div>
            <h3 class="project__name">${anchor(`/projects/${slugOf(project.name)}`, '', esc(project.name))}${projectBadge(project)}</h3>
            <p class="project__role">${esc(project.role)}</p>
            <span class="meta">${esc(project.period)}</span>
            ${cover ? `<img class="project__cover" src="${attr(cover)}" alt="${attr(`${project.name} demo`)}" loading="lazy" decoding="async" width="1920" height="960">` : ''}
            ${projectLinks(project)}
          </div>
          ${projectDetail(project)}
          <span class="project__shade" aria-hidden="true"></span>
        </article>`;
      }).join('')}
    </div>`);
}

function paperLinks(paper) {
  const doi = String(paper.doi || '').replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
  const links = [
    paper.pdfUrl && anchor(paper.pdfUrl, 'btn btn--sm', esc(ui('paper_pdf')), { newTab: true }),
    doi && anchor(`https://doi.org/${doi}`, 'btn btn--sm', `DOI<span class="icon" aria-hidden="true">north_east</span>`),
    paper.url && anchor(paper.url, 'btn btn--sm', `${esc(ui('paper_page'))}<span class="icon" aria-hidden="true">north_east</span>`),
    paper.postUrl && anchor(paper.postUrl, 'btn btn--sm', `<span class="icon" aria-hidden="true">auto_stories</span>${esc(ui('read_post'))}`)
  ].filter(Boolean);
  return links.length ? `<div class="paper__links">${links.join('')}</div>` : '';
}

function renderPapers() {
  const papers = state.content.papers;
  const section = $('#papers');
  section.hidden = !(papers.items || []).length;
  return draw('papers', `
    <h2 class="section-title" data-reveal="head">${esc(t(papers.title))}</h2>
    <ol class="papers">
      ${(papers.items || []).map((paper) => `
        <li class="paper lens" data-specular>
          <p class="paper__venue">${esc(paper.venue)}${t(paper.status) ? `<span class="chip">${esc(t(paper.status))}</span>` : ''}</p>
          <h3>${esc(paper.title)}</h3>
          ${paper.authors ? `<p class="paper__authors">${esc(paper.authors)}${t(paper.position) ? ` · <strong>${esc(t(paper.position))}</strong>` : ''}</p>` : ''}
          <p>${esc(t(paper.note))}</p>
          ${t(paper.abstract) ? `<details><summary>${esc(ui('abstract'))}</summary><p lang="en">${esc(t(paper.abstract))}</p></details>` : ''}
          ${paperLinks(paper)}
        </li>`).join('')}
    </ol>`);
}

function renderSkills() {
  const skills = state.content.skills;
  return draw('skill', `
    <h2 class="section-title" data-reveal="head">${esc(t(skills.title))}</h2>
    <div class="skills lens">
      ${(skills.groups || []).map((group) => `
        <div class="skill-row">
          <h3>${esc(group.name)}</h3>
          <ul>${(group.items || []).map((item) => `<li class="chip">${esc(item)}</li>`).join('')}</ul>
        </div>`).join('')}
    </div>`);
}

function renderEducation() {
  const education = state.content.education;
  return draw('education', `
    <h2 class="section-title" data-reveal="head">${esc(t(education.title))}</h2>
    <div class="education">
      <div class="panel lens" data-specular>
        ${(education.schools || []).map((school) => `
          <div class="school">
            <h3 class="school__name">${esc(school.name)}</h3>
            <p class="school__degree">${esc(t(school.degree))}</p>
            <span class="meta">${esc(school.period)}${school.location ? ` · ${esc(school.location)}` : ''}</span>
          </div>`).join('')}
      </div>
      <div class="panel lens" data-specular>
        <h3>${esc(t(education.certTitle))}</h3>
        <ul class="cert-list">
          ${(education.certifications || []).map((cert) => `
            <li>${anchor(cert.url, '', `<span>${esc(cert.name)}</span><span class="icon" aria-hidden="true">north_east</span>`, { newTab: true })}</li>`).join('')}
        </ul>
      </div>
    </div>`);
}

function renderFooter() {
  const { contact, social, hero } = state.content;
  const facebook = contact.facebookUrl || social.facebook;
  const short = (url) => String(url).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  const row = (href, icon, label, value) => `
    <li>${anchor(href, 'contact-item', `<span class="contact-item__icon">${icon}</span><span><span class="contact-item__label">${esc(label)}</span><span class="contact-item__value">${esc(value)}</span></span><span class="icon" aria-hidden="true">north_east</span>`)}</li>`;
  const icon = (name) => `<span class="icon" aria-hidden="true">${name}</span>`;
  $('#site-footer').innerHTML = `
    <div class="site-footer__main">
      <div>
        <h2>${esc(t(contact.title))}</h2>
        <p class="section-lead">${esc(t(contact.intro))}</p>
        <div class="hero__actions">${anchor(cvHref(), 'btn btn--primary', `<span class="icon" aria-hidden="true">download</span>${esc(ui('resume'))}`)}</div>
      </div>
      <ul class="contact-list">
        ${contact.phone ? row(`tel:${contact.phone.replace(/\s+/g, '')}`, icon('call'), t(contact.phoneLabel) || ui('phone'), contact.phone) : ''}
        ${contact.email ? row(`mailto:${contact.email}`, icon('mail'), ui('email'), contact.email) : ''}
        ${social.linkedin ? row(social.linkedin, brandIcon('linkedin'), 'LinkedIn', short(social.linkedin)) : ''}
        ${social.github ? row(social.github, brandIcon('github'), 'GitHub', short(social.github)) : ''}
        ${facebook ? row(facebook, brandIcon('facebook'), 'Facebook', contact.facebookLabel || short(facebook)) : ''}
      </ul>
    </div>
    <p class="site-footer__end"><span>${esc(t(contact.closing))}</span><span>© ${new Date().getFullYear()} ${esc(t(hero.name))} · ${esc(ui('footer_rights'))}</span></p>`;
  $('#nav-resume').setAttribute('href', safeUrl(cvHref()));
  $('[data-bind="brand"]').textContent = t(hero.name);
  $('.brand').setAttribute('aria-label', `${t(hero.name)}, ${ui('home')}`);
}

function renderWriting() {
  const section = $('#writing');
  const posts = orderedPosts().slice(0, 3);
  if (!posts.length) {
    section.hidden = true;
    return false;
  }
  section.hidden = false;
  return draw('writing', `
    <div class="writing__head" data-reveal="head">
      <h2 class="section-title">${esc(ui('writing'))}</h2>
      <a class="btn nav-link" href="/blog">${esc(ui('all_posts'))}<span class="icon" aria-hidden="true">arrow_forward</span></a>
    </div>
    ${postListHtml(posts)}`);
}

function renderHome() {
  renderShowcase();
  renderAbout();
  renderProjects();
  renderPapers();
  renderSkills();
  renderEducation();
  renderFooter();
  if (state.posts) renderWriting();
}

function applyUiStrings() {
  root.lang = state.lang === 'vn' ? 'vi' : 'en';
  $$('[data-ui]').forEach((el) => {
    el.textContent = ui(el.dataset.ui);
  });
  $('#lang-toggle').setAttribute('aria-label', ui('lang_switch'));
  $('#search-open').setAttribute('aria-label', ui('nav_search'));
  $('#search').setAttribute('aria-label', ui('nav_search'));
  $('#search-input').setAttribute('aria-label', ui('nav_search'));
  $('#search-close').setAttribute('aria-label', ui('close'));
  $('#search-input').placeholder = ui('search_placeholder');
}

// ---------------------------------------------------------------- Blog data

function fetchPosts() {
  if (!state.postsPromise) {
    state.postsPromise = apiFetch('/api/blog/posts?status=published&limit=100')
      .then((data) => {
        state.posts = data.items || [];
        return state.posts;
      })
      .catch((error) => {
        state.postsPromise = null;
        throw error;
      });
  }
  return state.postsPromise;
}

// A Vietnamese version of a post is a second post whose slug ends in "-vi". Lists and links use the one for
// the current language and never show both.
function postVersion(slug, lang = state.lang) {
  const base = slug.replace(/-vi$/, '');
  const has = (candidate) => (state.posts || []).some((post) => post.slug === candidate);
  const wanted = lang === 'vn' ? `${base}-vi` : base;
  return has(wanted) ? wanted : slug;
}

// Order and visibility come from the admin's "Blog listing" settings.
function orderedPosts() {
  const featured = new Map((state.content.blog?.featured || []).map((slug, index) => [slug, index]));
  const hidden = new Set(state.content.blog?.hidden || []);
  return [...(state.posts || [])]
    .filter((post) => !hidden.has(post.slug.replace(/-vi$/, '')) && !hidden.has(post.slug) && postVersion(post.slug) === post.slug)
    .sort((a, b) => {
      const rankA = featured.get(a.slug.replace(/-vi$/, '')) ?? 999;
      const rankB = featured.get(b.slug.replace(/-vi$/, '')) ?? 999;
      if (rankA !== rankB) return rankA - rankB;
      return new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0);
    });
}

function postListHtml(posts) {
  return `
    <ol class="post-list lens">
      ${posts.map((post) => `
        <li class="post-row">
          <a class="nav-link" href="/blog/${attr(encodeURIComponent(post.slug))}">
            <span class="post-row__cover">${post.coverImageUrl ? `<img src="${attr(safeUrl(post.coverImageUrl, ''))}" alt="" loading="lazy" decoding="async">` : ''}</span>
            <span class="meta">${esc(formatDate(post.publishedAt))}</span>
            <h3>${esc(post.title)}</h3>
            <p>${esc(post.excerpt)}</p>
            ${(post.tags || []).length ? `<span class="post-row__tags">${post.tags.map((tag) => `<span class="chip">${esc(tag)}</span>`).join('')}</span>` : ''}
            <span class="icon" aria-hidden="true">arrow_forward</span>
          </a>
        </li>`).join('')}
    </ol>`;
}

function stateHtml(message, { retry = false, back = false } = {}) {
  return `
    <div class="state lens" role="status">
      <span>${esc(message)}</span>
      <span>
        ${back ? `<a class="btn btn--sm nav-link" href="/blog"><span class="icon" aria-hidden="true">arrow_back</span>${esc(ui('back_to_blog'))}</a>` : ''}
        ${retry ? `<button class="btn btn--sm" type="button" data-retry><span class="icon" aria-hidden="true">refresh</span>${esc(ui('retry'))}</button>` : ''}
      </span>
    </div>`;
}

const skeletonRows = (n) => `<div class="post-list lens" aria-hidden="true">${Array.from({ length: n }, () => `<div style="padding:1.4rem 1rem;display:grid;gap:.7rem"><span class="skeleton" style="width:30%"></span><span class="skeleton" style="width:72%;height:20px"></span><span class="skeleton" style="width:55%"></span></div>`).join('')}</div>`;

async function showBlogList() {
  const view = $('#view-blog');
  view.innerHTML = `
    <section class="section blog-head">
      <h1>${esc(ui('blog_title'))}</h1>
      <p class="section-lead">${esc(ui('blog_intro'))}</p>
    </section>
    <section class="section blog-body" id="blog-list" aria-live="polite">${state.posts ? '' : `<p class="sr-only">${esc(ui('loading_posts'))}</p>${skeletonRows(3)}`}</section>`;
  const list = $('#blog-list');
  try {
    await fetchPosts();
    if (state.route?.name !== 'blog') return;
    const posts = orderedPosts();
    list.innerHTML = posts.length ? postListHtml(posts) : stateHtml(ui('no_posts'));
    revealList($$('.post-row', list));
  } catch (_error) {
    if (state.route?.name !== 'blog') return;
    list.innerHTML = stateHtml(ui('posts_failed'), { retry: true });
  }
}

async function showPost(slug) {
  const view = $('#view-post');
  view.innerHTML = `
    <div class="section reader">
      <div class="reader__article lens lens--strong" aria-busy="true">
        <span class="skeleton" style="width:25%"></span>
        <span class="skeleton" style="width:80%;height:38px;margin-top:1.2rem"></span>
        <span class="skeleton" style="width:60%;margin-top:1rem"></span>
        <span class="skeleton" style="width:100%;margin-top:2.5rem"></span>
        <span class="skeleton" style="width:94%;margin-top:.8rem"></span>
        <span class="skeleton" style="width:88%;margin-top:.8rem"></span>
      </div>
    </div>`;

  let post;
  try {
    const [detail] = await Promise.all([apiFetch(`/api/blog/posts/${encodeURIComponent(slug)}`), fetchPosts().catch(() => null)]);
    post = detail.item;
  } catch (error) {
    if (state.route?.name !== 'post' || state.route.slug !== slug) return;
    view.innerHTML = `<div class="section reader" style="grid-template-columns:1fr">${stateHtml(error.status === 404 ? ui('not_found') : ui('post_failed'), { retry: error.status !== 404, back: true })}</div>`;
    return;
  }
  if (state.route?.name !== 'post' || state.route.slug !== slug) return;

  document.title = `${post.title} — ${t(state.content.hero.name)}`;
  const toc = buildToc(post.contentBlocks || [], post.title);
  const all = orderedPosts();
  const index = all.findIndex((item) => item.slug === slug);
  const next = index >= 0 ? all[index - 1] || all[index + 1] || null : null;
  const tocLinks = toc.map((item) => `<li><a href="#${attr(item.id)}" data-toc="${attr(item.id)}">${esc(item.label)}</a></li>`).join('');
  const minutes = post.contentBlocks?.length ? estimateReadingMinutes(post.contentBlocks) : post.readingTimeMinutes;
  const meta = [formatDate(post.publishedAt), minutes ? `${minutes} ${ui('min_read')}` : ''].filter(Boolean).join(' · ');

  view.innerHTML = `
    <div class="section reader">
      <article class="reader__article lens lens--strong">
        <header class="reader__header">
          <p class="meta">${esc(meta)}</p>
          <h1>${esc(post.title)}</h1>
          ${post.excerpt ? `<p class="reader__excerpt">${esc(post.excerpt)}</p>` : ''}
          ${(post.tags || []).length ? `<div class="reader__tags">${post.tags.map((tag) => `<span class="chip">${esc(tag)}</span>`).join('')}</div>` : ''}
        </header>
        ${toc.length ? `<details class="toc-mobile lens"><summary>${esc(ui('contents'))}</summary><ol>${tocLinks}</ol></details>` : ''}
        <div class="article-body">
          ${post.contentBlocks?.length ? blocksToHtml(post.contentBlocks) : `<p class="blk-paragraph">${esc(post.contentMarkdown || '')}</p>`}
        </div>
        <footer class="reader__footer">
          <a class="btn nav-link" href="/blog"><span class="icon" aria-hidden="true">arrow_back</span>${esc(ui('back_to_blog'))}</a>
          ${next ? `<a class="btn nav-link" href="/blog/${attr(encodeURIComponent(next.slug))}">${esc(ui('next_post'))}: ${esc(next.title)}<span class="icon" aria-hidden="true">arrow_forward</span></a>` : ''}
        </footer>
      </article>
      ${toc.length ? `<aside class="toc lens" aria-label="${attr(ui('contents'))}"><h2>${esc(ui('contents'))}</h2><ol>${tocLinks}</ol></aside>` : ''}
    </div>`;

  bindPostReading(view);
  if (location.hash) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  }
}

// The current section is the last TOC heading that has scrolled past the top band.
function bindPostReading(view) {
  const links = $$('[data-toc]', view);
  state.tocHeadings = links.map((link) => ({ link, heading: document.getElementById(link.dataset.toc) })).filter((item) => item.heading);
  updateReadingProgress();
}

function updateReadingProgress() {
  const bar = $('#reading-progress');
  if (state.route?.name !== 'post') return;
  const article = $('.reader__article');
  if (!article) return;
  const rect = article.getBoundingClientRect();
  const total = rect.height - window.innerHeight;
  const progress = total > 0 ? Math.min(Math.max(-rect.top / total, 0), 1) : 1;
  bar.style.setProperty('--progress', progress.toFixed(4));

  const items = state.tocHeadings || [];
  let current = items[0];
  for (const item of items) {
    if (item.heading.getBoundingClientRect().top <= 140) current = item;
  }
  items.forEach((item) => item.link.setAttribute('aria-current', String(item === current)));
}

// ---------------------------------------------------------------- Routing

function parseRoute(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin' || path.startsWith('/admin/')) return { name: 'admin' };
  if (path === '/blog') return { name: 'blog' };
  if (path.startsWith('/blog/')) return { name: 'post', slug: decodeURIComponent(path.slice(6)) };
  if (path.startsWith('/projects/')) return { name: 'project', slug: path.slice(10) };
  if (path === '/contact') return { name: 'about', section: 'site-footer' };
  if (SECTION_ROUTES[path]) return { name: 'about', section: SECTION_ROUTES[path] };
  return { name: 'home', section: hashId() || null };
}

function restoreSpaRedirect() {
  try {
    const stored = sessionStorage.getItem('spa:redirect');
    if (stored && location.pathname === '/') {
      sessionStorage.removeItem('spa:redirect');
      const url = new URL(stored, location.origin);
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  } catch (_error) {
    // Storage blocked: stay on the home page.
  }
}

function viewFor(name) {
  return name === 'blog' ? $('#view-blog') : name === 'post' ? $('#view-post') : name === 'project' ? $('#view-project') : name === 'about' ? $('#view-about') : $('#view-home');
}

async function swapView(nextName) {
  const next = viewFor(nextName);
  const current = $$('.view').find((view) => !view.hidden);
  if (current === next) return;
  // Through the ring the last panel has faded already, and the new page comes from the depth instead of from below.
  const through = state.leaving;
  if (motion && current && !through) {
    await gsap.to(current, { autoAlpha: 0, y: -10, duration: 0.18, ease: 'power2.in' });
    gsap.set(current, { clearProps: 'all' });
  }
  $$('.view').forEach((view) => {
    view.hidden = view !== next;
    view.classList.toggle('is-arriving', motion && view === next);
  });
  $('#site-footer').hidden = nextName === 'home';
  window.scrollTo(0, 0);
  if (motion) {
    // The offset starts on the next frame, so the scroll to a section measures the page at rest.
    gsap.set(next, { autoAlpha: 0 });
    const arrive = { autoAlpha: 1, clearProps: 'all', immediateRender: false, onComplete: () => next.classList.remove('is-arriving') };
    if (through) {
      const transformOrigin = () => `50% ${window.scrollY + window.innerHeight / 2 - next.offsetTop}px`;
      gsap.fromTo(next, { autoAlpha: 0, scale: 0.93, transformOrigin }, { ...arrive, scale: 1, transformOrigin, duration: 0.7, ease: 'power3.out' });
      return;
    }
    gsap.fromTo(next, { autoAlpha: 0, y: 16 }, { ...arrive, y: 0, duration: 0.5, ease: 'expo.out' });
  }
}

function scrollToSection(id, smooth) {
  const target = id ? document.getElementById(id) : null;
  const behavior = smooth && !reduceMotion ? 'smooth' : 'auto';
  if (state.route?.name === 'home' && behavior === 'smooth' && !isFlat()) {
    const stop = target ? showcaseItems().findIndex((item) => item.id === id) + 1 : 0;
    state.jump = stop === state.stop ? null : stop;
  }
  if (target) target.scrollIntoView({ behavior, block: 'start' });
  else window.scrollTo({ top: 0, behavior });
}

async function handleRoute({ initial = false } = {}) {
  const route = parseRoute(location.pathname);
  if (route.name === 'admin') {
    location.replace('/admin/');
    return;
  }
  const previous = state.route;
  state.route = route;
  document.body.dataset.route = route.name;
  $('#reading-progress').hidden = route.name !== 'post';
  state.tocHeadings = [];

  state.jump = null;
  if (route.name !== 'home') {
    showcase.pause();
    armSnap();
    state.scene?.setHost(null);
  }
  if (route.name === 'home') {
    document.title = SITE_TITLE;
    const wasHome = previous?.name === 'home';
    await swapView('home');
    // Leaving a post: give the scene its pointer and drag back.
    state.scene?.setCalm(false);
    state.readingScene = false;
    if (!wasHome) {
      state.scene?.setHost(state.tunnel);
      // The camera is still beyond the ring from the last flight: it backs out while the tunnel comes up.
      if (state.tunnel?.dive) gsap.to(state.tunnel, { dive: 0, duration: 0.9, ease: 'power3.out', overwrite: true });
    }
    if (!wasHome && !isFlat()) showcase.measure();
    scrollToSection(route.section, wasHome);
    if (!wasHome && !isFlat()) showcase.refresh();
    armSnap();
    updateNav('home');
  } else if (route.name === 'about') {
    document.title = `${ui(SECTION_TITLES[route.section] || 'nav_about')} — ${t(state.content.hero.name)}`;
    const wasAbout = previous?.name === 'about';
    await swapView('about');
    // Reveals are measured against the visible page, so they are armed on the first visit, not at boot.
    if (!state.aboutArmed) armReveals(route.section);
    else if (!wasAbout) gsap?.delayedCall(ARRIVAL_S, () => ScrollTrigger?.refresh());
    scrollToSection(route.section === 'about' ? null : route.section, wasAbout);
    state.scene?.setCalm(false);
    state.readingScene = false;
    if (!wasAbout) {
      const section = document.getElementById(route.section);
      state.scene?.dive();
      if (section.dataset.shape) state.scene?.setShape(section.dataset.shape);
    }
    requestAnimationFrame(updateSceneFromScroll);
    updateNav(route.section);
  } else if (route.name === 'project') {
    // Drawn first: unlike a post it needs no loading, so the page arrives complete.
    showProject(route.slug);
    await swapView('project');
    if (previous?.name === 'project') window.scrollTo(0, 0);
    setRouteScene(READING_FOCUS.post);
    updateNav('home');
  } else if (route.name === 'blog') {
    document.title = `${ui('blog_title')} — ${t(state.content.hero.name)}`;
    await swapView('blog');
    setRouteScene(READING_FOCUS.blog);
    updateNav('blog');
    showBlogList();
  } else {
    await swapView('post');
    setRouteScene(READING_FOCUS.post);
    updateNav('blog');
    showPost(route.slug);
  }
}

function navigate(href) {
  const url = new URL(href, location.origin);
  // The contact block is the footer of every page but the home page, so there is nothing to load.
  if (url.pathname === '/contact' && state.route?.name !== 'home') {
    scrollToSection('site-footer', true);
    return;
  }
  if (url.pathname + url.hash === location.pathname + location.hash && ['home', 'about'].includes(state.route?.name)) {
    scrollToSection(state.route.name === 'home' ? url.hash.slice(1) : parseRoute(url.pathname).section, true);
    return;
  }
  history.pushState(null, '', url.pathname + url.search + url.hash);
  handleRoute();
}

// Last stop of the home page: fly through the ring. The page opens while the flight is still going on, so nothing stops in between.
function leaveTunnel(href) {
  const { tunnel } = state;
  if (!motion || !tunnel || isFlat()) return navigate(href);
  if (state.leaving) return undefined;
  state.leaving = true;
  // Already moving on the first frame, then faster: a start from zero reads as a delay after the click.
  const ease = (p) => p * (0.4 + 0.6 * p);
  gsap.fromTo('.stop--end', { opacity: 1, scale: 1 }, { opacity: 0, scale: 1.35, duration: 0.38, ease });
  gsap.to(tunnel, { dive: 1.8, duration: 1.3, ease, overwrite: true });
  return gsap.delayedCall(0.4, () => {
    // Another link may have been used during the flight.
    if (state.route.name === 'home') navigate(href);
    state.leaving = false;
  });
}

// ---------------------------------------------------------------- Navigation state

function updateNav(sectionId) {
  const key = sectionId === 'writing' ? 'blog' : ['project', 'education'].includes(sectionId) ? 'about' : sectionId;
  $$('[data-nav]').forEach((link) => link.setAttribute('aria-current', String(link.dataset.nav === key)));
  const indicator = $('.nav-indicator');
  const active = $(`#nav-links [data-nav="${key}"]`);
  if (!indicator) return;
  if (!active) {
    indicator.style.opacity = '0';
    return;
  }
  indicator.style.width = `${active.offsetWidth}px`;
  indicator.style.setProperty('--ix', `${active.offsetLeft}px`);
  indicator.style.opacity = '1';
}

const currentNav = () => (state.route?.name === 'about' ? state.activeSection : ['home', 'project'].includes(state.route?.name) ? 'home' : 'blog');

function observeSections() {
  const observer = new IntersectionObserver((entries) => {
    if (state.route?.name !== 'about') return;
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      if (state.activeSection !== entry.target.id) state.scene?.wave();
      state.activeSection = entry.target.id;
      updateNav(entry.target.id);
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('#view-about > section').forEach((section) => observer.observe(section));
}

// ---------------------------------------------------------------- Scene

// Where the field sits and how bright it is per section (x in world units; content side decides it).
const SECTION_FOCUS = {
  about: { x: 1.9, intensity: 0.95 },
  project: { x: 0, intensity: 0.9 },
  papers: { x: 0, intensity: 0.85 },
  skill: { x: 0, intensity: 0.9 },
  // Full cards leave free room only beside the title.
  education: { x: 1.5, y: 1.95, intensity: 0.95, scale: 0.52 },
  writing: { x: 0.9, y: 1.95, intensity: 0.9, scale: 0.5 }
};

// On phones the field runs right behind the text, so it is dimmed.
const narrow = window.matchMedia('(max-width: 760px)');
const homeIntensity = (id) => (SECTION_FOCUS[id] || SECTION_FOCUS.about).intensity * (narrow.matches ? 0.5 : 1);

// Blog list: a compact galaxy in the empty space right of the title. Post: behind the contents column.
const READING_FOCUS = {
  blog: { x: 2.7, y: 1.25, intensity: 0.85, scale: 0.62 },
  post: { x: 3.0, y: 0.3, intensity: 0.7, scale: 0.62 }
};

// Reading routes keep one calm shape for the whole visit: slower clock, low glow, no waves or pointer effects.
function setRouteScene(focus) {
  if (!state.readingScene) state.scene?.dive();
  state.readingScene = Boolean(state.scene);
  state.scene?.setCalm(true);
  state.scene?.setShape('galaxy');
  state.scene?.setFocus(focus);
}

const smoothstep = (edge0, edge1, x) => {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
};

// Signature: the field morphs with the scroll position. The last 40% of each section blends into the next shape.
// Section geometry is measured once and re-measured only when the home view changes size, so the scroll
// path does no DOM queries or layout reads.
let sectionGeometry = null;
function measureSections() {
  sectionGeometry = $$('#view-about > section')
    .filter((section) => !section.hidden)
    .map((section) => ({ id: section.id, shape: section.dataset.shape || 'lorenz', top: section.offsetTop, height: section.offsetHeight }));
}
const invalidateSections = () => {
  sectionGeometry = null;
};
if ('ResizeObserver' in window) new ResizeObserver(invalidateSections).observe($('#view-about'));

function updateSceneFromScroll() {
  const scene = state.scene;
  if (!scene || state.route?.name !== 'about') return;
  if (!sectionGeometry) measureSections();
  const sections = sectionGeometry;
  if (!sections.length) return;
  const center = window.scrollY + window.innerHeight * 0.5;
  let index = 0;
  sections.forEach((section, i) => {
    if (section.top <= center) index = i;
  });
  const current = sections[index];
  const next = sections[index + 1] || current;
  const progress = (center - current.top) / Math.max(current.height, 1);
  const t = next === current ? 0 : smoothstep(0.6, 1, progress);
  scene.scrub(current.shape, next.shape, t);
  const a = SECTION_FOCUS[current.id] || SECTION_FOCUS.about;
  const b = SECTION_FOCUS[next.id] || a;
  const from = homeIntensity(current.id);
  const blend = (key, base) => (a[key] ?? base) + ((b[key] ?? base) - (a[key] ?? base)) * t;
  scene.setFocus({ x: blend('x', 0), y: blend('y', 0), scale: blend('scale', 1), intensity: from + (homeIntensity(next.id) - from) * t });
}

let scrollFrame = 0;
let sheenAngle = 0;
const finePointer = window.matchMedia('(pointer: fine)').matches;
function onScrollFrame() {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    updateSceneFromScroll();
    updateReadingProgress();
    // Glass rims catch the light from a slowly rotating angle as the page moves. Desktop only, and only in
    // whole-degree steps: every change restyles all lenses, which touch devices pay for mid-scroll.
    if (!finePointer) return;
    const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    const angle = Math.round(125 + (window.scrollY / max) * 70);
    if (angle !== sheenAngle) {
      sheenAngle = angle;
      root.style.setProperty('--sheen-angle', `${angle}deg`);
    }
  });
}

function startSceneWhenIdle() {
  // The ring on the home page is drawn by the scroll tunnel, which needs GSAP and motion.
  if (!motion) return showStill();
  const begin = async () => {
    const { startScene } = await import('./scene.js');
    const controller = await startScene($('#field'));
    if (!controller) return showStill();
    state.scene = controller;
    state.createTunnel = (await import('./tunnel.js')).createTunnel;
    buildTunnel();
    if (['home', 'about'].includes(state.route?.name)) {
      controller.setFocus({ ...SECTION_FOCUS.about, intensity: homeIntensity('about') });
      // The boot morph runs first; scroll scrubbing resumes when it finishes.
      setTimeout(updateSceneFromScroll, 2700);
    } else {
      setRouteScene(READING_FOCUS[state.route?.name] || READING_FOCUS.blog);
    }
    root.classList.add('scene-ready');
    // Shapes take 10-20 ms each to compute: done here one at a time, or the first visit to a section pays for it.
    const shapes = [...new Set($$('[data-shape]').map((section) => section.dataset.shape))];
    const warm = () => {
      if (!shapes.length) return;
      controller.warm(shapes.pop());
      idle(warm);
    };
    setTimeout(() => idle(warm), 3000);
  };
  const idle = window.requestIdleCallback || ((callback) => setTimeout(callback, 200));
  idle(() => begin().catch(showStill), { timeout: 1500 });
}

// No motion, no WebGL, no three.js or a lost graphics context: a picture of the scene takes the place of the canvas.
function showStill() {
  root.classList.add('scene-still');
}
$('#field').addEventListener('webglcontextlost', showStill);
$('#field').addEventListener('webglcontextrestored', () => root.classList.remove('scene-still'));

// ---------------------------------------------------------------- Motion

function playHeroIntro() {
  if (state.heroPlayed) return;
  state.heroPlayed = true;
  if (!motion || state.route?.name !== 'home') {
    root.classList.add('hero-done');
    return;
  }
  // Every line of the opening uses the move of the name: up from behind an edge, each a short step after the last.
  const items = $$('#hero [data-hero]');
  const splits = [];
  if (window.SplitText) gsap.registerPlugin(window.SplitText);
  const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration: 0.95 }, onComplete: () => {
    root.classList.add('hero-done');
    gsap.set(items, { clearProps: 'all' });
    splits.forEach((split) => split.revert());
  } });
  tl.fromTo('#site-nav', { y: -24, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, 0);
  let at = 0;
  items.forEach((item) => {
    if (window.SplitText && item.matches('.hero__name, .hero__role, .hero__claim')) {
      const isName = item.matches('.hero__name');
      const split = window.SplitText.create(item, { type: isName ? 'lines,words' : 'lines', mask: 'lines', linesClass: 'line' });
      splits.push(split);
      const moving = isName ? split.words : split.lines;
      tl.set(item, { opacity: 1 }, 0).from(moving, { yPercent: 130, stagger: 0.05 }, at);
      at += moving.length * 0.05;
    } else {
      tl.fromTo(item, { y: 34, opacity: 0 }, { y: 0, opacity: 1 }, at);
      at += 0.05;
    }
  });
  return tl;
}

function revealList(elements) {
  if (!motion || !elements.length) return;
  gsap.from(elements, { y: 18, autoAlpha: 0, duration: 0.6, stagger: 0.06, ease: 'expo.out', clearProps: 'all' });
}

// One-shot scroll reveals, one GSAP context per section so a section can be rebuilt (new posts, language
// switch, admin content) without re-running from() tweens on elements that are still mid-reveal or hidden.
const REVEALS = {
  about: (add, section) => {
    const timeline = $('.timeline', section);
    add($('.timeline__rail', section), { scaleY: 0, duration: 1.2, ease: 'expo.out' }, timeline);
    add($$('.timeline__item', section), { x: -14, opacity: 0, duration: 0.7, stagger: 0.09, ease: 'expo.out' }, timeline);
    // The light point runs from the first job to the last one with the scroll, a little behind it so it stays soft.
    const items = $$('.timeline__item', section);
    if (items.length < 2) return;
    const dot = $('.timeline__dot', section);
    const travel = () => items.at(-1).offsetTop - items[0].offsetTop;
    const mark = () => items.forEach((item) => item.classList.toggle('is-on', gsap.getProperty(dot, 'y') >= item.offsetTop - items[0].offsetTop - 6));
    timeline.classList.add('timeline--live');
    mark();
    gsap.timeline({
      onUpdate: mark,
      defaults: { ease: 'none', duration: 1 },
      scrollTrigger: { trigger: timeline, start: 'clamp(top 40%)', endTrigger: items.at(-1), end: 'top 40%', scrub: 0.7, invalidateOnRefresh: true }
    }).to(dot, { y: travel }, 0).fromTo($('.timeline__fill', section), { scaleY: 0 }, { scaleY: () => travel() / $('.timeline__fill', section).offsetHeight }, 0);
  },
  // Cards stick and pile up (site.css); the one behind steps back while the next one slides over it.
  project: (add, section, seen) => {
    const cards = $$('.project', section);
    cards.forEach((card, index) => {
      window.ScrollTrigger.create({ trigger: card, start: 'top 62%', toggleClass: 'is-on' });
      // One wave from top to bottom, tied to the scroll, so nothing pops in on its own.
      if (!seen(card)) gsap.from($$('.project__name, .project__role, .meta, .project__cover, .project__repo, .project__facts li, .project__bullets li, .project__stack', card), {
        y: 70, opacity: 0, stagger: 0.12, ease: 'power2.out', scrollTrigger: { trigger: card, start: 'top 95%', end: 'top 45%', scrub: 0.8 }
      });
      const next = cards[index + 1];
      if (next && getComputedStyle(card).position === 'sticky') {
        gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: next, start: 'top bottom', end: 'top 15%', scrub: 0.8 } })
          .to(card, { scale: 0.92, rotationX: -7, transformPerspective: 1400 }, 0).to($('.project__shade', card), { opacity: 0.6 }, 0);
      }
    });
  },
  papers: (add, section) => {
    add($$('.paper', section), { y: 36, opacity: 0, duration: 0.8, stagger: 0.12, ease: 'expo.out' }, $('.papers', section));
  },
  skill: (add, section) => {
    const panel = $('.skills', section);
    add($$('.skill-row', section), { y: 20, opacity: 0, duration: 0.6, stagger: 0.08, ease: 'expo.out' }, panel);
    add($$('.chip', section), { scale: 0.9, opacity: 0, duration: 0.4, stagger: 0.02, ease: 'back.out(2)' }, panel, 'top 75%');
  },
  education: (add, section) => {
    add($$('.panel', section), { y: 36, opacity: 0, duration: 0.8, stagger: 0.12, ease: 'expo.out' }, $('.education', section));
  },
  writing: (add, section) => {
    add($$('.post-row', section), { y: 18, opacity: 0, duration: 0.6, stagger: 0.06, ease: 'expo.out' }, $('.post-list', section));
  }
};

const ARRIVAL_S = 1.1; // a page has come to rest by then

// First visit: measuring every section at once froze the page in the middle of the flight, so only the section being
// opened is armed at that moment. The others follow one by one after the arrival.
function armReveals(first) {
  setupReveals([first], { alone: true });
  const rest = Object.keys(REVEALS);
  const next = () => {
    if (state.route?.name !== 'about') return; // left early: the next visit starts over
    const id = rest.find((name) => !state.revealCtx[name] && !document.getElementById(name).hidden);
    if (!id) {
      state.aboutArmed = true;
      // Project cards above were measured while stuck to the top; a full refresh measures from the start of the page.
      window.ScrollTrigger?.refresh();
      return;
    }
    setupReveals([id], { alone: true, late: true });
    gsap.delayedCall(0.08, next);
  };
  gsap?.delayedCall(ARRIVAL_S, next);
}

// alone: measure only these sections. late: the page is already being read, so what is on screen or above stays as it is.
function setupReveals(ids = Object.keys(REVEALS), { alone = false, late = false } = {}) {
  if (!motion || !window.ScrollTrigger || state.route?.name !== 'about') return;
  gsap.registerPlugin(window.ScrollTrigger);
  // The mobile URL bar resizes the viewport while scrolling; re-measuring every trigger then causes jank.
  window.ScrollTrigger.config({ ignoreMobileResize: true });
  // ScrollTrigger remembers the scroll position of the page just left until the next scroll event; a full refresh would clear that.
  if (alone) window.ScrollTrigger.getScrollFunc(window)(window.scrollY);
  const seen = (el) => late && el.getBoundingClientRect().top < window.innerHeight;
  ids.forEach((id) => {
    state.revealCtx[id]?.revert();
    delete state.revealCtx[id];
    const section = document.getElementById(id);
    if (!section || section.hidden) return;
    state.revealCtx[id] = gsap.context(() => {
      const add = (targets, vars, trigger, start = 'top 82%') => {
        const nodes = [].concat(targets).filter(Boolean);
        if (!nodes.length || !trigger || seen(trigger)) return;
        gsap.from(nodes, { ...vars, scrollTrigger: { trigger, start, once: true } });
      };
      const head = $('[data-reveal="head"]', section);
      add(head, { y: 32, opacity: 0, duration: 0.9, ease: 'expo.out' }, head);
      REVEALS[id](add, section, seen);
    }, section);
  });
  if (alone) window.ScrollTrigger.getAll().filter((trigger) => ids.includes(trigger.trigger?.closest('section')?.id)).forEach((trigger) => trigger.refresh());
  else window.ScrollTrigger.refresh();
}

// ---------------------------------------------------------------- Events

function bindEvents() {
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a.nav-link');
    if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) {
      const href = link.getAttribute('href');
      if (href?.startsWith('/') && !href.startsWith('//')) {
        event.preventDefault();
        if (link.closest('.stop--end')) leaveTunnel(href);
        else navigate(href);
        return;
      }
    }

    const tocLink = event.target.closest('[data-toc]');
    if (tocLink) {
      event.preventDefault();
      const target = document.getElementById(tocLink.dataset.toc);
      target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      history.replaceState(null, '', `#${tocLink.dataset.toc}`);
      tocLink.closest('details')?.removeAttribute('open');
      return;
    }

    const toolButton = event.target.closest('[data-install]');
    if (toolButton) {
      const open = toolButton.getAttribute('aria-expanded') !== 'true';
      $$('[data-install]', toolButton.parentElement).forEach((button) => {
        const shown = open && button === toolButton;
        button.setAttribute('aria-expanded', String(shown));
        document.getElementById(button.getAttribute('aria-controls')).hidden = !shown;
      });
      return;
    }

    const copyButton = event.target.closest('[data-copy]');
    if (copyButton) {
      const label = copyButton.querySelector('span:last-child');
      const before = label.textContent;
      if (before === ui('copied')) return;
      navigator.clipboard?.writeText(copyButton.dataset.copy).then(() => {
        label.textContent = ui('copied');
        setTimeout(() => {
          label.textContent = before;
        }, 1800);
      }).catch(() => {});
      return;
    }

    if (event.target.closest('[data-retry]')) {
      handleRoute();
    }
  });

  $('#lang-toggle').addEventListener('click', () => {
    state.lang = state.lang === 'en' ? 'vn' : 'en';
    try {
      localStorage.setItem('preferred_lang', state.lang);
    } catch (_error) {
      // Preference just will not persist.
    }
    applyUiStrings();
    renderHome();
    setupReveals();
    if (state.route?.name === 'blog') showBlogList();
    if (state.route?.name === 'project') showProject(state.route.slug);
    if (state.route?.name === 'post') {
      const slug = postVersion(state.route.slug);
      if (slug === state.route.slug) showPost(slug);
      else navigate(`/blog/${encodeURIComponent(slug)}`);
    }
    updateNav(currentNav());
  });

  document.addEventListener('pointermove', (event) => {
    const lens = event.target.closest?.('.lens[data-specular]');
    if (!lens) return;
    const rect = lens.getBoundingClientRect();
    lens.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    lens.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }, { passive: true });

  // An opened abstract moves everything below it.
  $('#papers').addEventListener('toggle', () => window.ScrollTrigger?.refresh(), true);

  // Sections not scrolled to yet are only transparent, so the keyboard can reach their links: show them at once.
  $('#view-about').addEventListener('focusin', (event) => {
    const reveals = state.revealCtx[event.target.closest('section')?.id]?.getTweens() || [];
    reveals.forEach((tween) => tween.vars.scrollTrigger?.once && tween.play());
  });

  // Someone who takes over the scroll decides where it ends.
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((type) => window.addEventListener(type, () => {
    state.jump = null;
  }, { passive: true, capture: true }));
  window.addEventListener('popstate', () => handleRoute());
  bindSearch();
  window.addEventListener('scroll', onScrollFrame, { passive: true });
  window.addEventListener('resize', () => {
    if (!isFlat() && state.route?.name === 'home') showcase.measure();
    updateNav(currentNav());
    onScrollFrame();
  });
}

// ---------------------------------------------------------------- Showcase + search

const showcase = createShowcase($('#showcase'), {
  // The address follows the stop, so a link can be shared and Back returns to the same product.
  onStop(index) {
    state.stop = index;
    if (state.route?.name !== 'home') return;
    // Stops passed on the way to a link's target are not where the visitor is.
    if (state.jump !== null && state.jump !== index) return;
    state.jump = null;
    const items = showcaseItems();
    const id = items[index - 1]?.id;
    // Resting at the links to the other pages: lay the next page out now, unseen, so the flight does not wait for it.
    clearTimeout(state.readyTimer);
    if (index > items.length) state.readyTimer = setTimeout(() => $('#view-about').classList.add('is-ready'), 500);
    else $('#view-about').classList.remove('is-ready');
    history.replaceState(history.state, '', id ? `/${location.search}#${id}` : `/${location.search}`);
  }
});
// The player bar appears when someone reaches for the clip, so it does not cover each clip as it starts.
['pointerover', 'focusin', 'click'].forEach((type) => $('#showcase').addEventListener(type, (event) => {
  if (event.target.tagName === 'VIDEO') event.target.controls = true;
}));
if (motion) {
  gsap.ticker.lagSmoothing(0);
  gsap.ticker.add((_time, deltaMs) => {
    if (state.route?.name === 'home' && !isFlat()) showcase.tick(Math.min(deltaMs, 250) / 1000);
  });
}

// Everything a visitor can look for. Titles follow the current language; both languages are searchable.
function searchEntries() {
  const { about, papers, skills, education, contact } = state.content;
  const both = (value) => (value && typeof value === 'object' ? `${value.en || ''} ${value.vn || ''}` : String(value || ''));
  const entry = (kind, title, href, note, ...text) => ({ kind, title: title || '', href, note: note || '', text: text.join(' ') });
  const twin = (post) => (state.posts || []).filter((other) => other.slug.replace(/-vi$/, '') === post.slug.replace(/-vi$/, ''));
  return [
    ...showcaseItems().map((item) => entry(item.skill ? 'kind_tool' : 'kind_product', item.name, item.skill ? `/#${item.id}` : `/projects/${item.id}`, t(item.summary), both(item.summary), item.role, ...(item.stack || []), ...(item.bullets || []).map(both))),
    ...orderedPosts().map((post) => ({ ...entry('kind_post', post.title, `/blog/${encodeURIComponent(post.slug)}`, post.excerpt, ...twin(post).flatMap((other) => [other.title, other.excerpt, ...(other.tags || [])]).filter(Boolean)), body: twin(post).flatMap((other) => (other.contentBlocks || []).map((block) => block.data?.text || '')).join(' ') })),
    ...(papers.items || []).map((paper) => entry('kind_paper', paper.title, '/research', paper.venue, paper.venue, paper.authors, both(paper.note), both(paper.abstract))),
    ...(about.experience || []).map((job) => entry('kind_job', `${t(job.role)}, ${job.org}`, '/about', job.period, both(job.role), both(job.description))),
    ...(skills.groups || []).map((group) => entry('kind_skill', group.name, '/skill', (group.items || []).join(', '), ...(group.items || []))),
    ...(education.schools || []).map((school) => entry('kind_education', school.name, '/education', t(school.degree), both(school.degree))),
    ...(education.certifications || []).map((cert) => entry('kind_education', cert.name, '/education', t(education.certTitle), both(education.certTitle))),
    entry('kind_contact', t(contact.title), '/contact', [contact.phone, contact.email].filter(Boolean).join(' · '), both(contact.title), both(contact.phoneLabel), 'LinkedIn GitHub Facebook Zalo email phone số điện thoại')
  ];
}

function bindSearch() {
  const dialog = $('#search');
  const input = $('#search-input');
  const results = $('#search-results');
  let find = null;
  let entries = [];
  const list = (hits) => {
    results.innerHTML = hits.length
      ? `<ul>${hits.map((hit) => `<li>${anchor(hit.href, 'search__hit', `<span class="search__kind">${esc(ui(hit.kind))}</span><strong>${esc(hit.title)}</strong><span>${esc(hit.note)}</span>`)}</li>`).join('')}</ul>`
      : `<p>${esc(ui('search_empty'))}</p>`;
  };
  const update = () => {
    const query = input.value.trim();
    if (!query) list(entries.filter((entry) => ['kind_product', 'kind_tool'].includes(entry.kind)));
    else if (find) list(find(query));
    else results.innerHTML = `<p>${esc(ui('search_loading'))}</p>`;
  };
  const open = async () => {
    if (dialog.open) return;
    dialog.showModal();
    input.select();
    find = null;
    entries = searchEntries();
    update();
    await fetchPosts().catch(() => {}); // Without the API the rest of the site is still searchable.
    entries = searchEntries();
    try {
      find = await (await import('./search.js')).buildSearch(entries);
      update();
    } catch (_error) {
      results.innerHTML = `<p>${esc(ui('search_failed'))}</p>`;
    }
  };
  $('#search-open').addEventListener('click', open);
  input.addEventListener('input', update);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('a')) dialog.close();
  });
  $('#search-close').addEventListener('click', () => dialog.close());
  $('.search__bar', dialog).addEventListener('submit', (event) => {
    event.preventDefault();
    $('a', results)?.click();
  });
  dialog.addEventListener('keydown', (event) => {
    // Without this, Escape in a search field only clears the text.
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const stops = [input, ...$$('a', results)];
    const next = stops[stops.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1)];
    event.preventDefault();
    next?.focus();
  });
  document.addEventListener('keydown', (event) => {
    const typing = event.target.closest?.('input, textarea, [contenteditable]');
    if ((event.key === '/' && !typing) || (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      open();
    }
  });
}

// ---------------------------------------------------------------- Boot

async function loadSiteContent() {
  try {
    const data = await apiFetch('/api/site', { timeoutMs: 6000 });
    return data?.sections || null;
  } catch (_error) {
    return null;
  }
}

// The saved content came after the defaults were drawn.
function applySiteContent(sections) {
  state.content = mergeSections(sections);
  const lines = () => $$('#hero [data-hero]').map((el) => ({ el, text: el.textContent, top: el.getBoundingClientRect().top }));
  const before = lines();
  // New words fade in and the lines around them slide to their new place.
  if (renderShowcase() && root.classList.contains('hero-done') && !isFlat() && state.route?.name === 'home') {
    lines().forEach(({ el, text, top }, index) => gsap.from(el, { y: before[index].top - top, opacity: Number(text === before[index].text), duration: 0.6, ease: 'expo.out', clearProps: 'all' }));
  }
  renderFooter();
  if (state.route?.name === 'project') showProject(state.route.slug);
  const renders = { about: renderAbout, project: renderProjects, papers: renderPapers, skill: renderSkills, education: renderEducation, writing: () => Boolean(state.posts) && renderWriting() };
  setupReveals(Object.keys(renders).filter((id) => renders[id]() !== false));
}

async function boot() {
  restoreSpaRedirect();
  applyUiStrings();
  renderHome();
  bindEvents();
  observeSections();
  let intro;
  loadSiteContent().then(async (sections) => {
    if (!sections) return;
    // Text that is moving is never replaced: an answer that comes during the opening waits for its end.
    if (intro) await intro;
    applySiteContent(sections);
  });
  await handleRoute({ initial: true });

  // SplitText measures lines, and letters must not change shape while they move, so wait for the display font.
  await Promise.race([document.fonts?.ready, new Promise((resolve) => setTimeout(resolve, 1500))]);
  intro = playHeroIntro();
  if (state.route?.name === 'about') window.ScrollTrigger?.refresh();
  // Building the 3D scene blocks the page for a moment, so it waits until the text has come to rest.
  if (intro) intro.call(startSceneWhenIdle);
  else startSceneWhenIdle();

  fetchPosts().then(() => {
    renderWriting();
    setupReveals(['writing']);
    // The list just pushed the footer down.
    if (location.pathname === '/contact') scrollToSection('site-footer');
    onScrollFrame();
  }).catch(() => {});
}

const ScrollTrigger = window.ScrollTrigger;
boot();
