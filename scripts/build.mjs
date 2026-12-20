// 静的サイト生成スクリプト: content/ の Markdown を dist/ の HTML に変換する
import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'site.config.json'), 'utf8'));
const SITE_URL = (process.env.SITE_URL || cfg.url).replace(/\/$/, '');
const BASE = new URL(SITE_URL + '/').pathname.replace(/\/$/, ''); // 例: /ai-katsuyo-guide
const dist = path.join(root, 'dist');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function parse(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('frontmatter がありません: ' + file);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  meta.slug = path.basename(file, '.md');
  meta.body = m[2];
  return meta;
}

// アフィリエイトリンク: [[rakuten:検索語|リンクテキスト]] を もしもアフィリエイト経由の楽天リンクに変換
const AFF = JSON.parse(fs.readFileSync(path.join(root, 'ops/affiliate.json'), 'utf8'));
function affiliate(md) {
  let used = false;
  const out = md.replace(/\[\[rakuten:([^|\]]+)\|([^\]]+)\]\]/g, (_, q, text) => {
    used = true;
    const r = AFF.rakuten;
    const target = `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(q.trim()).replace(/%20/g, '+')}/`;
    const href = `https://af.moshimo.com/af/c/click?a_id=${r.a_id}&p_id=${r.p_id}&pc_id=${r.pc_id}&pl_id=${r.pl_id}&url=${encodeURIComponent(target)}`;
    const imp = `https://i.moshimo.com/af/i/impression?a_id=${r.a_id}&p_id=${r.p_id}&pc_id=${r.pc_id}&pl_id=${r.pl_id}`;
    return `<a class="aff" href="${esc(href)}" rel="nofollow sponsored noopener" target="_blank" referrerpolicy="no-referrer-when-downgrade">${esc(text.trim())}</a><img src="${esc(imp)}" width="1" height="1" style="border:none;" alt="" loading="lazy">`;
  });
  return { md: out, used };
}

// 見出しに id を付け、目次を作る
function render(md) {
  const toc = [];
  let n = 0;
  const renderer = new marked.Renderer();
  renderer.heading = function ({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    if (depth === 2 || depth === 3) {
      const id = 'h' + (++n);
      if (depth === 2) toc.push({ id, text: text.replace(/<[^>]+>/g, '') });
      return `<h${depth} id="${id}">${text}</h${depth}>\n`;
    }
    return `<h${depth}>${text}</h${depth}>\n`;
  };
  renderer.link = function ({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    const ext = /^https?:\/\//.test(href) && !href.startsWith(SITE_URL);
    const rel = ext ? ' rel="noopener" target="_blank"' : '';
    const h = href.startsWith('/') ? BASE + href : href;
    return `<a href="${esc(h)}"${title ? ` title="${esc(title)}"` : ''}${rel}>${text}</a>`;
  };
  const html = marked.parse(md, { renderer, gfm: true });
  return { html, toc };
}

function layout({ title, description, canonical, body, jsonld, isHome }) {
  const fullTitle = isHome ? `${cfg.name}｜${cfg.tagline}` : `${title}｜${cfg.name}`;
  return `<!DOCTYPE html>
<html lang="${cfg.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${isHome ? 'website' : 'article'}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:site_name" content="${esc(cfg.name)}">
<link rel="stylesheet" href="${BASE}/style.css">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.name)}" href="${BASE}/feed.xml">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : ''}
</head>
<body>
<header class="site-header"><div class="wrap">
<a class="logo" href="${BASE}/">${esc(cfg.name)}</a>
<nav><a href="${BASE}/">記事一覧</a><a href="${BASE}/about/">このサイトについて</a></nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer class="site-footer"><div class="wrap">
<p class="notice">当サイトはアフィリエイト広告(プロモーション)を含む場合があります。Amazonのアソシエイトとして、当メディアは適格販売により収入を得ています。</p>
<nav><a href="${BASE}/about/">このサイトについて</a><a href="${BASE}/disclosure/">広告について</a><a href="${BASE}/privacy/">プライバシーポリシー</a></nav>
<p>&copy; ${new Date().getFullYear()} ${esc(cfg.name)}</p>
</div></footer>
</body>
</html>`;
}

function write(rel, content) {
  const f = path.join(dist, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'static'))) fs.copyFileSync(path.join(root, 'static', f), path.join(dist, f));

const postsDir = path.join(root, 'content/posts');
const posts = fs.readdirSync(postsDir).filter((f) => f.endsWith('.md')).map((f) => parse(path.join(postsDir, f)))
  .filter((p) => p.draft !== 'true')
  .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

const fmtDate = (d) => d ? d.replace(/-/g, '/') : '';

for (const p of posts) {
  const aff = affiliate(p.body);
  const { html, toc } = render(aff.md);
  const canonical = `${SITE_URL}/${p.slug}/`;
  const related = posts.filter((q) => q.slug !== p.slug && q.category === p.category).slice(0, 3);
  const others = related.length ? related : posts.filter((q) => q.slug !== p.slug).slice(0, 3);
  const body = `<article class="post">
<p class="cat">${esc(p.category || '')}</p>
<h1>${esc(p.title)}</h1>
<p class="meta">公開: ${fmtDate(p.date)}${p.updated ? ` ／ 更新: ${fmtDate(p.updated)}` : ''}</p>
${aff.used ? '<p class="pr">この記事にはプロモーション(広告)を含みます。</p>' : ''}
${toc.length > 2 ? `<nav class="toc"><p>目次</p><ol>${toc.map((t) => `<li><a href="#${t.id}">${t.text}</a></li>`).join('')}</ol></nav>` : ''}
${html}
</article>
<section class="related"><h2>あわせて読みたい</h2><ul>${others.map((q) => `<li><a href="${BASE}/${q.slug}/">${esc(q.title)}</a></li>`).join('')}</ul></section>`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'Article', headline: p.title, description: p.description,
    datePublished: p.date, dateModified: p.updated || p.date, mainEntityOfPage: canonical,
    author: { '@type': 'Organization', name: cfg.name + ' 編集部' }, publisher: { '@type': 'Organization', name: cfg.name } };
  write(`${p.slug}/index.html`, layout({ title: p.title, description: p.description, canonical, body, jsonld }));
}

const pagesDir = path.join(root, 'content/pages');
const pages = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.md')).map((f) => parse(path.join(pagesDir, f)));
for (const p of pages) {
  const { html } = render(p.body);
  const canonical = `${SITE_URL}/${p.slug}/`;
  write(`${p.slug}/index.html`, layout({ title: p.title, description: p.description, canonical, body: `<article class="post"><h1>${esc(p.title)}</h1>${html}</article>` }));
}

const cats = [...new Set(posts.map((p) => p.category).filter(Boolean))];
const home = `<section class="hero"><h1>${esc(cfg.name)}</h1><p>${esc(cfg.tagline)}</p></section>
${cats.map((c) => `<section class="cat-list"><h2>${esc(c)}</h2><ul class="cards">${posts.filter((p) => p.category === c).map((p) => `<li><a href="${BASE}/${p.slug}/"><strong>${esc(p.title)}</strong><span>${esc(p.description)}</span></a></li>`).join('')}</ul></section>`).join('\n')}`;
write('index.html', layout({ title: cfg.name, description: cfg.tagline, canonical: SITE_URL + '/', body: home, isHome: true }));

const urls = [SITE_URL + '/', ...posts.map((p) => ({ u: `${SITE_URL}/${p.slug}/`, d: p.updated || p.date })), ...pages.map((p) => `${SITE_URL}/${p.slug}/`)];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((x) => typeof x === 'string' ? `<url><loc>${x}</loc></url>` : `<url><loc>${x.u}</loc>${x.d ? `<lastmod>${x.d}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
write('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(cfg.name)}</title><link>${SITE_URL}/</link><description>${esc(cfg.tagline)}</description>\n${posts.slice(0, 20).map((p) => `<item><title>${esc(p.title)}</title><link>${SITE_URL}/${p.slug}/</link><guid>${SITE_URL}/${p.slug}/</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join('\n')}\n</channel></rss>\n`);
write('404.html', layout({ title: 'ページが見つかりません', description: 'お探しのページは見つかりませんでした。', canonical: SITE_URL + '/404.html', body: `<article class="post"><h1>ページが見つかりません</h1><p><a href="${BASE}/">トップページへ戻る</a></p></article>` }));
console.log(`built ${posts.length} posts, ${pages.length} pages -> dist/`);
