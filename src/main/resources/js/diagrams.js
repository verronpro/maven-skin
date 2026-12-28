/* Shared diagram enhancer — maven-skin & blog
 * Renders ```mermaid```, ```plantuml``` and ```dot``` fenced code blocks and
 * AsciiDoc/Doxia <pre> listings as SVG diagrams, entirely in the browser.
 * Mermaid and @plantuml/core (with its bundled Viz.js) load only when needed.
 * If an engine fails to load or render, the original source stays visible.
 *
 * Diagram themes read the live CSS custom properties from the shared
 * tokens.css (resolved via getComputedStyle), so light and dark diagrams use
 * the exact colours of the active site theme rather than approximations.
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
        {type: 'plantuml', pattern: /^@start(?:uml|gantt|salt|mindmap|wbs|nwdiag|ditaa)\b/i},
        {type: 'dot', pattern: /^(?:strict\s+)?(?:digraph|graph)(?:\s+(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_]*))?\s*\{/i}
    ];
    var ENGINE_TYPES = {plantuml: true, dot: true};

    // Every colour used by the Mermaid / PlantUML / DOT themes comes from the
    // shared design tokens — no diagram-specific hex literals.
    var TOKEN_NAMES = [
        '--cc-primary', '--cc-primary-05', '--cc-primary-10', '--cc-primary-text',
        '--cc-bg', '--cc-surface', '--cc-text', '--cc-muted', '--cc-border',
        '--code-bg', '--code-fg', '--code-border',
        '--hl-comment', '--hl-keyword', '--hl-const', '--hl-attr', '--hl-entity',
        '--hl-error', '--hl-num', '--hl-str', '--hl-op',
        '--st-success', '--st-failure', '--st-warning',
        '--cc-table-header-bg', '--cc-table-stripe-bg'
    ];
    // Categorical accents reuse the contrast-corrected syntax palette.
    var CATEGORY_TOKENS = [
        '--hl-attr', '--hl-str', '--hl-const', '--hl-entity', '--hl-num',
        '--hl-op', '--hl-keyword', '--hl-error', '--st-success', '--st-warning',
        '--st-failure', '--hl-comment'
    ];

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

    function normalizeColor(value) {
        // Mermaid's colour parser and PlantUML's skinparam parser both need
        // #RRGGBB / #RRGGBBAA; computed CSS tokens may be rgb()/rgba().
        var probe = document.createElement('span');
        probe.style.color = value;
        probe.hidden = true;
        document.documentElement.appendChild(probe);
        var computed = getComputedStyle(probe).color;
        probe.remove();
        var match = computed.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/);
        if (!match) return value;
        var hex = [match[1], match[2], match[3]].map(function (part) {
            return Math.round(Number(part)).toString(16).padStart(2, '0');
        }).join('').toUpperCase();
        if (match[4] !== undefined && Number(match[4]) < 1) {
            hex += Math.round(Number(match[4]) * 255).toString(16).padStart(2, '0').toUpperCase();
        }
        return '#' + hex;
    }

    function designTokens() {
        var root = getComputedStyle(document.documentElement);
        var body = getComputedStyle(document.body);
        var tokens = {};
        TOKEN_NAMES.forEach(function (name) {
            var raw = root.getPropertyValue(name).trim();
            if (raw) tokens[name] = normalizeColor(raw);
        });
        tokens.fontFamily = body.fontFamily.replace(/"/g, '').trim();
        tokens.fontSize = Math.max(10, parseInt(body.fontSize, 10) || 16);
        tokens.monoFontFamily = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        return tokens;
    }

    function mermaidThemeVariables(t, dark) {
        var cats = CATEGORY_TOKENS.map(function (name) { return t[name]; }).filter(Boolean);
        var v = {
            darkMode: dark,
            background: t['--cc-surface'],
            fontFamily: t.fontFamily,
            fontSize: t.fontSize + 'px',
            primaryColor: t['--cc-primary-10'],
            primaryTextColor: t['--cc-text'],
            primaryBorderColor: t['--cc-primary'],
            secondaryColor: t['--cc-table-header-bg'],
            secondaryBorderColor: t['--cc-border'],
            secondaryTextColor: t['--cc-text'],
            tertiaryColor: t['--cc-bg'],
            tertiaryBorderColor: t['--cc-border'],
            tertiaryTextColor: t['--cc-text'],
            lineColor: t['--cc-primary'],
            arrowheadColor: t['--cc-primary'],
            defaultLinkColor: t['--cc-primary'],
            border1: t['--cc-border'],
            border2: t['--cc-primary'],
            textColor: t['--cc-text'],
            titleColor: t['--cc-text'],
            mainBkg: t['--cc-primary-10'],
            nodeBkg: t['--cc-primary-10'],
            nodeBorder: t['--cc-primary'],
            clusterBkg: t['--cc-bg'],
            clusterBorder: t['--cc-border'],
            edgeLabelBackground: t['--cc-surface'],
            actorBkg: t['--cc-primary-10'],
            actorBorder: t['--cc-primary'],
            actorTextColor: t['--cc-text'],
            actorLineColor: t['--cc-border'],
            signalColor: t['--cc-text'],
            signalTextColor: t['--cc-text'],
            labelBoxBkgColor: t['--cc-primary-10'],
            labelBoxBorderColor: t['--cc-primary'],
            labelTextColor: t['--cc-text'],
            labelBackground: t['--cc-primary-10'],
            loopTextColor: t['--cc-text'],
            noteBkgColor: t['--cc-bg'],
            noteBorderColor: t['--cc-border'],
            noteTextColor: t['--cc-text'],
            activationBkgColor: t['--cc-table-header-bg'],
            activationBorderColor: t['--cc-primary'],
            sequenceNumberColor: t['--cc-primary-text'],
            sectionBkgColor: t['--cc-bg'],
            sectionBkgColor2: t['--cc-table-header-bg'],
            altSectionBkgColor: t['--cc-surface'],
            excludeBkgColor: t['--cc-table-stripe-bg'],
            taskBkgColor: t['--cc-primary-10'],
            taskBorderColor: t['--cc-primary'],
            taskTextColor: t['--cc-text'],
            taskTextOutsideColor: t['--cc-text'],
            taskTextLightColor: t['--cc-text'],
            taskTextDarkColor: t['--cc-text'],
            taskTextClickableColor: t['--cc-primary-text'],
            activeTaskBkgColor: t['--cc-primary-05'],
            activeTaskBorderColor: t['--cc-primary'],
            doneTaskBkgColor: t['--cc-table-header-bg'],
            doneTaskBorderColor: t['--cc-border'],
            critBkgColor: t['--st-failure'],
            critBorderColor: t['--st-failure'],
            gridColor: t['--cc-border'],
            todayLineColor: t['--st-failure'],
            personBkg: t['--cc-primary-10'],
            personBorder: t['--cc-primary'],
            transitionColor: t['--cc-primary'],
            transitionLabelColor: t['--cc-text'],
            stateLabelColor: t['--cc-text'],
            stateBkg: t['--cc-primary-10'],
            labelBackgroundColor: t['--cc-primary-10'],
            compositeBackground: t['--cc-bg'],
            compositeTitleBackground: t['--cc-table-header-bg'],
            compositeBorder: t['--cc-primary'],
            altBackground: t['--cc-bg'],
            errorBkgColor: t['--st-failure'],
            errorTextColor: t['--cc-text'],
            classText: t['--cc-text'],
            fillType0: t['--cc-primary-10'],
            fillType1: t['--cc-table-header-bg'],
            fillType2: t['--cc-bg'],
            scaleLabelColor: t['--cc-text']
        };
        for (var i = 0; i < 12; i++) {
            var cat = cats[i % cats.length];
            v['cScale' + i] = cat;
            v['cScaleLabel' + i] = t['--cc-text'];
            v['pie' + (i + 1)] = cat;
        }
        for (var s = 0; s < 5; s++) {
            v['surface' + s] = t['--cc-bg'];
            v['surfacePeer' + s] = t['--cc-surface'];
        }
        return v;
    }

    function plantumlThemeSource(t) {
        var vars = {
            CANVAS: t['--cc-surface'],
            PAGE: t['--cc-bg'],
            TEXT: t['--cc-text'],
            MUTED: t['--cc-muted'],
            BORDER: t['--cc-border'],
            PRIMARY: t['--cc-primary'],
            PRIMARY_TEXT: t['--cc-primary-text'],
            TINT: t['--cc-primary-10'],
            TINT_SOFT: t['--cc-primary-05'],
            ALT: t['--cc-table-header-bg'],
            STRIPE: t['--cc-table-stripe-bg'],
            FONT: t.fontFamily,
            MONO: t.monoFontFamily,
            FONT_SIZE: t.fontSize,
            C1: t['--hl-attr'],
            C2: t['--hl-str'],
            C3: t['--hl-const'],
            C4: t['--hl-entity'],
            C5: t['--hl-num'],
            C6: t['--hl-op'],
            C7: t['--hl-keyword'],
            C8: t['--hl-error'],
            SUCCESS: t['--st-success'],
            WARNING: t['--st-warning'],
            FAILURE: t['--st-failure']
        };
        var lines = [
            '---',
            'name: verron',
            'display_name: Verron.pro',
            'description: Live design tokens from tokens.css',
            '---',
            '',
            '!$THEME = "verron"'
        ];
        Object.keys(vars).forEach(function (key) {
            lines.push('!$' + key + ' = "' + vars[key] + '"');
        });
        lines.push(
            '',
            'skinparam backgroundColor $CANVAS',
            'skinparam defaultFontName $FONT',
            'skinparam defaultMonospacedFontName $MONO',
            'skinparam defaultFontSize $FONT_SIZE',
            'skinparam shadowing false',
            'skinparam roundcorner 0',
            'skinparam dpi 100',
            'skinparam arrowColor $PRIMARY',
            'skinparam title {',
            '  FontColor $TEXT',
            '  BorderColor $BORDER',
            '  BackgroundColor $CANVAS',
            '  BorderThickness 0',
            '}',
            'skinparam legend {',
            '  BackgroundColor $PAGE',
            '  BorderColor $BORDER',
            '  FontColor $TEXT',
            '}',
            'skinparam stereotype {',
            '  CBackgroundColor $ALT',
            '  CBorderColor $BORDER',
            '  ABackgroundColor $ALT',
            '  ABorderColor $BORDER',
            '  IBackgroundColor $TINT',
            '  IBorderColor $PRIMARY',
            '  EBackgroundColor $STRIPE',
            '  EBorderColor $BORDER',
            '  NBackgroundColor $PAGE',
            '  NBorderColor $BORDER',
            '}'
        );
        var elementBlocks = {
            activity: '  BarColor $PRIMARY\n  StartColor $PRIMARY\n  EndColor $PRIMARY\n  DiamondBackgroundColor $ALT\n  DiamondBorderColor $BORDER\n  DiamondFontColor $TEXT',
            actor: '  FontColor $TEXT',
            agent: '  FontColor $TEXT',
            arrow: '  Color $PRIMARY\n  FontColor $TEXT',
            artifact: '  FontColor $TEXT',
            boundary: '  FontColor $TEXT',
            card: '  FontColor $TEXT',
            class: '  AttributeFontColor $MUTED\n  StereotypeFontColor $MUTED\n  HeaderBackgroundColor $ALT',
            cloud: '  BackgroundColor $PAGE\n  BorderColor $BORDER\n  FontColor $TEXT',
            collections: '  FontColor $TEXT',
            component: '  FontColor $TEXT',
            control: '  FontColor $TEXT',
            database: '  FontColor $TEXT',
            entity: '  FontColor $TEXT',
            file: '  BackgroundColor $PAGE\n  BorderColor $BORDER\n  FontColor $TEXT',
            folder: '  BackgroundColor $PAGE\n  BorderColor $BORDER\n  FontColor $TEXT',
            frame: '  BackgroundColor $PAGE\n  BorderColor $BORDER\n  FontColor $TEXT',
            interface: '  FontColor $TEXT',
            node: '  BackgroundColor $PAGE\n  BorderColor $BORDER\n  FontColor $TEXT',
            note: '  BackgroundColor $PAGE\n  BorderColor $BORDER\n  FontColor $TEXT',
            object: '  AttributeFontColor $MUTED\n  StereotypeFontColor $MUTED',
            package: '  BackgroundColor $PAGE\n  BorderColor $BORDER\n  FontColor $TEXT',
            participant: '  FontColor $TEXT',
            partition: '  BackgroundColor $PAGE\n  BorderColor $BORDER\n  FontColor $TEXT',
            queue: '  FontColor $TEXT',
            rectangle: '  FontColor $TEXT',
            stack: '  FontColor $TEXT',
            state: '  AttributeFontColor $MUTED\n  StartColor $PRIMARY\n  EndColor $PRIMARY',
            storage: '  FontColor $TEXT',
            usecase: '  StereotypeFontColor $MUTED'
        };
        Object.keys(elementBlocks).forEach(function (name) {
            lines.push(
                'skinparam ' + name + ' {',
                '  BackgroundColor $TINT',
                '  BorderColor $PRIMARY',
                '  FontColor $TEXT',
                elementBlocks[name],
                '}'
            );
        });
        lines.push(
            'skinparam arrow {',
            '  Thickness 1.5',
            '  Color $PRIMARY',
            '  FontColor $TEXT',
            '}',
            'skinparam sequenceParticipantBackgroundColor $TINT',
            'skinparam sequenceParticipantBorderColor $PRIMARY',
            'skinparam sequenceParticipantFontColor $TEXT',
            'skinparam sequenceActorBackgroundColor $TINT',
            'skinparam sequenceActorBorderColor $PRIMARY',
            'skinparam sequenceActorFontColor $TEXT',
            'skinparam sequenceBoxBackgroundColor $PAGE',
            'skinparam sequenceBoxBorderColor $BORDER',
            'skinparam sequenceBoxFontColor $TEXT',
            'skinparam sequenceGroupBackgroundColor $PAGE',
            'skinparam sequenceGroupBorderColor $BORDER',
            'skinparam sequenceGroupFontColor $TEXT',
            'skinparam sequenceNoteBackgroundColor $PAGE',
            'skinparam sequenceNoteBorderColor $BORDER',
            'skinparam sequenceNoteFontColor $TEXT',
            'skinparam sequenceDividerBackgroundColor $ALT',
            'skinparam sequenceDividerBorderColor $BORDER',
            'skinparam sequenceDividerFontColor $TEXT',
            'skinparam sequenceReferenceBackgroundColor $PAGE',
            'skinparam sequenceReferenceBorderColor $BORDER',
            'skinparam sequenceReferenceFontColor $TEXT',
            'skinparam sequence {',
            '  BorderColor $BORDER',
            '  TitleFontColor $TEXT',
            '  LifeLineBorderColor $BORDER',
            '  LifeLineBackgroundColor $BORDER',
            '  BoxBackgroundColor $PAGE',
            '  BoxBorderColor $BORDER',
            '  BoxFontColor $TEXT',
            '  GroupBackgroundColor $PAGE',
            '  GroupBorderColor $BORDER',
            '  GroupFontColor $TEXT',
            '  GroupHeaderBackgroundColor $ALT',
            '  GroupHeaderFontColor $TEXT',
            '  DividerBackgroundColor $ALT',
            '  DividerBorderColor $BORDER',
            '  DividerFontColor $TEXT',
            '  ReferenceBackgroundColor $PAGE',
            '  ReferenceBorderColor $BORDER',
            '  ReferenceFontColor $TEXT',
            '  StartColor $PRIMARY',
            '  EndColor $PRIMARY',
            '  StereotypeFontColor $MUTED',
            '}',
            'skinparam swimlane {',
            '  BorderColor $BORDER',
            '  TitleBackgroundColor $ALT',
            '  TitleFontColor $TEXT',
            '}',
            '<style>',
            '  root {',
            '    BackgroundColor transparent',
            '    FontColor $TEXT',
            '    FontName $FONT',
            '    HyperLinkColor $PRIMARY_TEXT',
            '    LineColor $PRIMARY',
            '    LineThickness 1',
            '    Margin 6',
            '    Padding 6',
            '    Shadowing 0.0',
            '  }',
            '  title {',
            '    FontColor $TEXT',
            '    BackgroundColor $CANVAS',
            '    BorderThickness 0',
            '  }',
            '  ganttDiagram {',
            '    task {',
            '      BackgroundColor $TINT',
            '      BorderColor $PRIMARY',
            '      FontColor $TEXT',
            '    }',
            '    note {',
            '      BackgroundColor $PAGE',
            '      BorderColor $BORDER',
            '      FontColor $TEXT',
            '    }',
            '    milestone {',
            '      BackgroundColor $ALT',
            '      BorderColor $BORDER',
            '      FontColor $TEXT',
            '    }',
            '    timeline {',
            '      BackgroundColor $PAGE',
            '      FontColor $MUTED',
            '    }',
            '    closed {',
            '      BackgroundColor $STRIPE',
            '      FontColor $MUTED',
            '    }',
            '  }',
            '</style>'
        );
        return lines.join('\n');
    }

    function registerPlantumlTheme() {
        var themes = window.PLANTUML_THEMES || (window.PLANTUML_THEMES = {});
        var source = plantumlThemeSource(designTokens());
        themes.verron = source;
        return source;
    }

    function applyPlantumlTheme(source) {
        if (/^\s*!theme\b/im.test(source)) return source;
        if (/^[ \t]*@start[a-z]+\b/im.test(source)) {
            return source.replace(/^([ \t]*@start[a-z]+\b[^\r\n]*)/im, '$1\n!theme verron');
        }
        // @plantuml/core also accepts implicit diagrams without @startuml.
        return '!theme verron\n' + source;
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
                registerPlantumlTheme();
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
        window.mermaid.initialize({
            startOnLoad: false,
            theme: 'base',
            themeVariables: mermaidThemeVariables(designTokens(), darkTheme())
        });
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
        registerPlantumlTheme();
        var lines = applyPlantumlTheme(source).split(/\r\n|\r|\n/);
        return new Promise(function (resolve, reject) {
            engine.renderToString(
                lines,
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
        var t = designTokens();
        // Viz.js default attributes only apply to nodes/edges built via its API,
        // so token defaults are injected into the DOT source (user settings win).
        var defaults = '  graph [bgcolor="none", color="' + t['--cc-border'] +
            '", fontcolor="' + t['--cc-text'] + '"];\n' +
            '  node [color="' + t['--cc-primary'] + '", fontcolor="' + t['--cc-text'] + '"];\n' +
            '  edge [color="' + t['--cc-primary'] + '"];\n';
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
