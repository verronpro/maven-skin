/* Shared diagram enhancer — maven-skin & blog
 * Renders ```mermaid```, ```plantuml```, ```dot``` fenced code blocks and
 * AsciiDoc/Doxia <pre> diagram listings as diagrams.
 * Mermaid runs locally; PlantUML/Graphviz go to Kroki via deflate+base64url (Pako).
 * Click a rendered diagram to zoom.
 *
 * Globals it expects (loaded ahead of this script): window.mermaid, window.pako.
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
        {type: 'dot', pattern: /^(?:strict\s+)?(?:digraph|graph)\s*\{/i}
    ];
    var KROKI_MAP = {plantuml: 'plantuml', dot: 'graphviz'};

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

        grid.appendChild(srcCol);
        grid.appendChild(rendCol);
        wrapper.appendChild(grid);

        pre.replaceWith(wrapper);
        return wrapper;
    }

    function base64UrlEncode(bytes) {
        let binary = '';
        const len = bytes.byteLength;
        for (let i = 0; i < len; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary)
            .replaceAll('+', '-')
            .replaceAll('/', '_')
            .replace(/=+$/, '');
    }

    function krokiBaseUrl() {
        const base = window.krokiBaseUrl || 'https://kroki.io/';
        return base.endsWith('/') ? base : base + '/';
    }

    function renderKroki(container) {
        if (!container) return;
        const type = KROKI_MAP[container.dataset.diagramType];
        const source = sourceText(container);
        if (!type || !source) return;
        let target = container.querySelector('.diagram-render');
        try {
            const deflated = window.pako ? window.pako.deflate(source, {level: 9}) : null;
            if (!deflated) return;
            const encoded = base64UrlEncode(deflated);
            const img = document.createElement('img');
            img.loading = 'lazy';
            img.alt = (container.getAttribute('aria-label') || 'Diagram') + ' (rendered)';
            img.src = krokiBaseUrl() + type + '/svg/' + encoded;
            if (target) {
                target.innerHTML = '';
                target.appendChild(img);
            }
        } catch (e) {
            if (target) {
                const pre = document.createElement('pre');
                pre.textContent = 'Failed to render diagram via Kroki: ' + (e && e.message ? e.message : e);
                target.innerHTML = '';
                target.appendChild(pre);
            }
        }
    }

    function initializeMermaid() {
        if (!window.mermaid) return;
        const dark = document.documentElement.getAttribute('data-theme') === 'dark';
        window.mermaid.initialize({startOnLoad: false, theme: dark ? 'dark' : 'default'});
    }

    function runMermaid() {
        if (!window.mermaid) return;
        window.mermaid.run({querySelector: '.diagram-render .mermaid'});
    }

    function renderMermaid(container) {
        const source = sourceText(container);
        if (!source || !window.mermaid) return;
        const slot = createDiagramElement('mermaid');
        slot.dataset.diagramSource = source;
        slot.textContent = source;
        const target = container.querySelector('.diagram-render');
        if (target) {
            target.innerHTML = '';
            target.appendChild(slot);
            runMermaid();
        }
    }

    function renderDiagram(container) {
        const type = container.dataset.diagramType;
        if (type === 'mermaid') renderMermaid(container);
        else renderKroki(container);
    }

    document.addEventListener('themechange', function () {
        initializeMermaid();
        document.querySelectorAll('.diagram-render .mermaid').forEach(function (slot) {
            if (slot.dataset.diagramSource) slot.textContent = slot.dataset.diagramSource;
            slot.removeAttribute('data-processed');
        });
        runMermaid();
    });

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

    document.addEventListener('DOMContentLoaded', function () {
        initializeMermaid();

        // Fenced Markdown code blocks (blog-style), keeping the source visible.
        document.querySelectorAll('pre > code').forEach(function (code) {
            if (code.parentElement.closest('.diagram')) return;
            const match = code.className.match(/language-([a-z0-9_-]+)/i);
            const type = match && (match[1] === 'mermaid' || KROKI_MAP[match[1]])
                ? match[1]
                : detectDiagramType(code.textContent);
            if (type) wrapPre(code.parentElement, type);
        });

        // Bare <pre> listings from Asciidoctor's Doxia module (maven-skin sites).
        document.querySelectorAll('pre').forEach(function (pre) {
            if (pre.closest('.diagram')) return;
            const type = detectDiagramType(pre.textContent);
            if (type) wrapPre(pre, type);
        });

        document.querySelectorAll('.diagram[data-diagram-type]').forEach(renderDiagram);

        document.body.addEventListener('click', function (e) {
            const target = e.target;
            if (!target) return;
            const isZoomable = (target.tagName === 'IMG' || target.tagName === 'SVG') && target.closest('.diagram-render');
            if (!isZoomable) return;
            document.body.appendChild(createZoomOverlay(target));
        });
    });
})();
