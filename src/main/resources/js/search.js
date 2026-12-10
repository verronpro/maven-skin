/* maven-skin — per-submodule docs search.
 * Uses search.json when present (blog-style [{title,url,description}]),
 * otherwise builds the index from this site's sitemap.xml and page headings.
 */
(function () {
    'use strict';

    const input = document.getElementById('docs-search');
    const results = document.getElementById('docs-search-results');
    if (!input || !results) return;

    const sitemapLink = document.querySelector('link[rel="sitemap"]');
    const root = sitemapLink && sitemapLink.href
        ? new URL('.', sitemapLink.href)
        : new URL('.', document.baseURI);
    const searchUrl = new URL('search.json', root).href;
    const sitemapUrl = new URL('sitemap.xml', root).href;
    let index = null;
    let pending = null;
    let timer = null;

    function fromSitemap() {
        return fetch(sitemapUrl)
            .then(function (response) {
                if (!response.ok) throw new Error('sitemap unavailable');
                return response.text();
            })
            .then(function (xml) {
                const urls = [];
                const pattern = /<loc>([^<]+)<\/loc>/g;
                let match;
                while ((match = pattern.exec(xml)) !== null) urls.push(match[1]);
                return Promise.all(urls.map(function (url) {
                    return fetch(url)
                        .then(function (response) {
                            return response.ok ? response.text() : '';
                        })
                        .then(function (html) {
                            if (!html) return null;
                            const doc = new DOMParser().parseFromString(html, 'text/html');
                            const titleEl = doc.querySelector('title');
                            const descEl = doc.querySelector('meta[name="description"]');
                            const headings = Array.prototype.map.call(
                                doc.querySelectorAll('article h2, article h3'),
                                function (heading) { return heading.textContent.trim(); }
                            ).join(' ');
                            return {
                                title: (titleEl ? titleEl.textContent : url).trim(),
                                url: url,
                                description: (headings || (descEl ? descEl.content : '')).trim()
                            };
                        })
                        .catch(function () { return null; });
                }));
            })
            .then(function (items) {
                index = items.filter(Boolean);
                return index;
            });
    }

    function loadIndex() {
        if (index) return Promise.resolve(index);
        if (pending) return pending;
        pending = fetch(searchUrl)
            .then(function (response) {
                if (!response.ok) throw new Error('search.json unavailable');
                return response.json();
            })
            .catch(fromSitemap)
            .catch(function () {
                index = [];
                return index;
            })
            .then(function (items) {
                index = Array.isArray(items) ? items : [];
                pending = null;
                return index;
            });
        return pending;
    }

    function render(query) {
        const needle = query.trim().toLowerCase();
        results.textContent = '';
        if (!needle) return;
        loadIndex().then(function (items) {
            if (input.value.trim().toLowerCase() !== needle) return;
            const matches = items.filter(function (item) {
                const haystack = ((item.title || '') + ' ' + (item.description || '')).toLowerCase();
                return haystack.indexOf(needle) !== -1;
            }).slice(0, 10);
            if (!matches.length) {
                const empty = document.createElement('li');
                empty.className = 'muted';
                empty.textContent = 'No results found';
                results.appendChild(empty);
                return;
            }
            matches.forEach(function (item) {
                const li = document.createElement('li');
                const link = document.createElement('a');
                link.href = item.url;
                link.textContent = item.title || item.url;
                li.appendChild(link);
                results.appendChild(li);
            });
        });
    }

    input.addEventListener('input', function () {
        window.clearTimeout(timer);
        timer = window.setTimeout(function () { render(input.value); }, 150);
    });

    input.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
            input.value = '';
            results.textContent = '';
        }
    });
})();
