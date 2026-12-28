/* Shared diagram enhancer — maven-skin & blog
 * Renders ```mermaid```, ```plantuml``` and ```dot``` fenced code blocks and
 * AsciiDoc/Doxia <pre> listings as SVG diagrams, entirely in the browser.
 * Mermaid and @plantuml/core (with its bundled Viz.js) load only when needed.
 * If an engine fails to load or render, the original source stays visible.
 *
 * Host pages set window.diagramAssets = {vizUrl, themesUrl, plantumlUrl,
 * vizIntegrity, themesIntegrity, plantumlIntegrity}; window.mermaid is loaded
 * ahead of this script when Mermaid blocks are present.
 */
(function () {
    'use strict';

    // Opening-line signatures for bare <pre> blocks emitted by Asciidoctor's
    // Doxia module, which drops the language class of verbatim listings.
    var SIGNATURES = [
        {
            type: 'mermaid',
            pattern: /^(?:%%\{init:|graph\b|flowchart\b|sequenceDiagram\b|classDiagram\b|stateDiagram(?:-v2)?\b|erDiagram\b|gantt\b|pie\b|gitGraph\b|mindmap\b|timeline\b|journey\b|C4\w+\b|requirementDiagram\b|(?:block|xychart|sankey|architecture|packet|kanban|radar|treemap)-beta\b)/i
        },
        {type: 'plantuml', pattern: /^@startuml\b/i},
        {type: 'dot', pattern: /^(?:strict\s+)?(?:digraph|graph)(?:\s+(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_]*))?\s*\{/i}
    ];
    var ENGINE_TYPES = {plantuml: true, dot: true};

    function detectDiagramType(text) {
        var line = (text || '').trim();
        for (var i = 0; i < SIGNATURES.length; i++) {
            if (SIGNATURES[i].pattern.test(line)) return SIGNATURES[i].type;
        }
        return null;
    }

    function createDiagramElement(className) {
        var element = document.createElement('div');
        element.className = className;
        return element;
    }

    function darkTheme() {
        return document.documentElement.getAttribute('data-theme') === 'dark';
    }

    function sourceText(container) {
        var source = container.querySelector('.diagram-source');
        if (!source) return '';
        var clone = source.cloneNode(true);
        clone.querySelectorAll('.copy-code').forEach(function (button) {
            button.remove();
        });
        var code = clone.querySelector('code');
        return (code || clone).textContent;
    }

    function wrapPre(pre, type) {
        if (!pre || pre.closest('.diagram')) return null;

        var wrapper = createDiagramElement('diagram');
        wrapper.dataset.diagramType = type;

        var grid = createDiagramElement('diagram-grid');
        var srcCol = createDiagramElement('diagram-source');
        srcCol.appendChild(pre.cloneNode(true));
        var rendCol = createDiagramElement('diagram-render');
        rendCol.hidden = true;

        grid.appendChild(srcCol);
        grid.appendChild(rendCol);
        wrapper.appendChild(grid);

        pre.replaceWith(wrapper);
        return wrapper;
    }

    function unwrap(container) {
        var pre = container.querySelector('.diagram-source > pre');
        if (pre && container.parentNode) container.replaceWith(pre);
    }

    var enginePromise = null;

    function loadScript(url, integrity) {
        return new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            script.src = url;
            script.async = true;
            if (integrity) {
                script.integrity = integrity;
                script.crossOrigin = 'anonymous';
            }
            script.addEventListener('load', resolve);
            script.addEventListener('error', function () {
                reject(new Error('Failed to load ' + url));
            });
            document.head.appendChild(script);
        });
    }

    function importModule(url, integrity) {
        if (!integrity) return import(url);
        // Dynamic import() cannot verify SRI itself; fetch with integrity first.
        return fetch(url, {integrity: integrity}).then(function (response) {
            if (!response.ok) throw new Error('Failed to fetch ' + url + ': ' + response.status);
            return response.text();
        }).then(function (code) {
            var blobUrl = URL.createObjectURL(new Blob([code], {type: 'text/javascript'}));
            return import(blobUrl).finally(function () {
                URL.revokeObjectURL(blobUrl);
            });
        });
    }

    function loadEngine() {
        if (enginePromise) return enginePromise;
        var assets = window.diagramAssets || {};
        if (!assets.plantumlUrl) {
            return Promise.reject(new Error('No PlantUML engine URL configured'));
        }
        enginePromise = Promise.resolve()
            .then(function () {
                if (!assets.vizUrl) return null;
                // Viz.js is optional for PlantUML (Smetana fallback), required for DOT.
                return loadScript(assets.vizUrl, assets.vizIntegrity).catch(function () {
                    return null;
                });
            })
            .then(function () {
                if (!assets.themesUrl) return null;
                // Bundled !theme definitions are optional.
                return loadScript(assets.themesUrl, assets.themesIntegrity).catch(function () {
                    return null;
                });
            })
            .then(function () {
                return importModule(assets.plantumlUrl, assets.plantumlIntegrity);
            })
            .then(function (module) {
                return {
                    renderToString: module.renderToString,
                    viz: window.PLANTUML_VIZ || window.Viz || null
                };
            })
            .catch(function (error) {
                enginePromise = null;
                throw error;
            });
        return enginePromise;
    }

    function initializeMermaid() {
        if (!window.mermaid) return;
        window.mermaid.initialize({startOnLoad: false, theme: darkTheme() ? 'dark' : 'default'});
    }

    function runMermaid() {
        if (!window.mermaid) return;
        window.mermaid.run({querySelector: '.diagram-render .mermaid'});
    }

    function renderMermaid(container) {
        var source = sourceText(container);
        if (!source || !window.mermaid) return Promise.reject(new Error('Mermaid is not loaded'));
        var slot = createDiagramElement('mermaid');
        slot.dataset.diagramSource = source;
        slot.textContent = source;
        var target = container.querySelector('.diagram-render');
        target.innerHTML = '';
        target.appendChild(slot);
        target.hidden = false;
        runMermaid();
        return Promise.resolve();
    }

    function renderPlantuml(container, engine) {
        var source = sourceText(container);
        if (!source || !engine || !engine.renderToString) {
            return Promise.reject(new Error('PlantUML engine is not loaded'));
        }
        return new Promise(function (resolve, reject) {
            engine.renderToString(
                source.split(/\r\n|\r|\n/),
                function (svg) {
                    var target = container.querySelector('.diagram-render');
                    if (target && container.isConnected) {
                        target.innerHTML = svg;
                        target.hidden = false;
                    }
                    resolve();
                },
                function (message) {
                    reject(new Error(message || 'PlantUML render failed'));
                },
                {dark: darkTheme()}
            );
        });
    }

    function renderDot(container, engine) {
        var source = sourceText(container);
        if (!source || !engine.viz || !engine.viz.instance) {
            return Promise.reject(new Error('Viz.js is not loaded'));
        }
        var dark = darkTheme();
        // Viz.js default attributes only apply to nodes/edges built via its API,
        // so theme defaults are injected into the DOT source (user settings win).
        var defaults = dark
            ? '  graph [bgcolor="none", color="#9aa0a6", fontcolor="#e8e8e8"];\n' +
              '  node [color="#9aa0a6", fontcolor="#e8e8e8"];\n' +
              '  edge [color="#9aa0a6"];\n'
            : '  graph [bgcolor="none"];\n';
        var themedSource = source.replace('{', '{\n' + defaults);
        return engine.viz.instance().then(function (viz) {
            var svg = viz.renderSVGElement(themedSource);
            var target = container.querySelector('.diagram-render');
            if (target && container.isConnected) {
                target.innerHTML = '';
                target.appendChild(svg);
                target.hidden = false;
            }
        });
    }

    function renderEngineDiagram(container, engine) {
        var fn = container.dataset.diagramType === 'dot' ? renderDot : renderPlantuml;
        return fn(container, engine).catch(function () {
            unwrap(container);
        });
    }

    function createZoomOverlay(contentEl) {
        const overlay = document.createElement('div');
        overlay.className = 'diagram-zoom-overlay';
        const inner = document.createElement('div');
        inner.className = 'diagram-zoom-overlay__inner';
        const clone = contentEl.cloneNode(true);
        if (clone.removeAttribute) clone.removeAttribute('tabindex');
        inner.appendChild(clone);
        overlay.appendChild(inner);
        overlay.addEventListener('click', function () {
            overlay.remove();
        });
        return overlay;
    }

    function renderEngineInPlace() {
        var containers = Array.prototype.slice.call(
            document.querySelectorAll('.diagram[data-diagram-type="plantuml"], .diagram[data-diagram-type="dot"]')
        );
        if (!containers.length) return;
        loadEngine().then(function (engine) {
            return Promise.all(containers.map(function (container) {
                return renderEngineDiagram(container, engine);
            }));
        }).catch(function () {
            containers.forEach(unwrap);
        });
    }

    document.addEventListener('themechange', function () {
        initializeMermaid();
        document.querySelectorAll('.diagram-render .mermaid').forEach(function (slot) {
            if (slot.dataset.diagramSource) slot.textContent = slot.dataset.diagramSource;
            slot.removeAttribute('data-processed');
        });
        runMermaid();
        renderEngineInPlace();
    });

    document.addEventListener('DOMContentLoaded', function () {
        initializeMermaid();

        var mermaidBlocks = [];
        var engineBlocks = [];

        document.querySelectorAll('pre').forEach(function (pre) {
            if (pre.closest('.diagram')) return;
            var code = pre.querySelector(':scope > code');
            var match = code && code.className.match(/language-([a-z0-9_-]+)/i);
            var lang = match && match[1];
            var type = (lang === 'mermaid' || ENGINE_TYPES[lang])
                ? lang
                : detectDiagramType((code || pre).textContent);
            if (type === 'mermaid') mermaidBlocks.push({pre: pre, type: type});
            else if (ENGINE_TYPES[type]) engineBlocks.push({pre: pre, type: type});
        });

        // Explicit markup from passthrough HTML is rendered in place.
        var explicit = Array.prototype.slice.call(
            document.querySelectorAll('.diagram[data-diagram-type]')
        );
        var explicitEngines = explicit.filter(function (container) {
            return ENGINE_TYPES[container.dataset.diagramType];
        });
        explicit.forEach(function (container) {
            if (container.dataset.diagramType === 'mermaid' && window.mermaid) {
                renderMermaid(container).catch(function () { unwrap(container); });
            }
        });

        // Mermaid is loaded statically on pages that need it; leave source text if absent.
        mermaidBlocks.forEach(function (block) {
            if (!window.mermaid) return;
            var wrapper = wrapPre(block.pre, 'mermaid');
            renderMermaid(wrapper).catch(function () { unwrap(wrapper); });
        });

        var wrapped = engineBlocks.map(function (block) {
            return wrapPre(block.pre, block.type);
        }).concat(explicitEngines);

        if (wrapped.length) {
            loadEngine().then(function (engine) {
                return Promise.all(wrapped.map(function (container) {
                    return renderEngineDiagram(container, engine);
                }));
            }).catch(function () {
                wrapped.forEach(unwrap);
            });
        }

        document.body.addEventListener('click', function (e) {
            const target = e.target;
            if (!target) return;
            const isZoomable = (target.tagName === 'IMG' || target.tagName === 'SVG') && target.closest('.diagram-render');
            if (!isZoomable) return;
            document.body.appendChild(createZoomOverlay(target));
        });
    });
})();
