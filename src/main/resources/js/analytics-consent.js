/* Shared analytics consent UI for the Maven skin and the Jekyll blog.
 *
 * No analytics provider script is injected until a stored or freshly selected
 * consent decision enables it. The host page supplies ids/keys through the
 * #analytics-consent element's data-* attributes.
 */
(function () {
    'use strict';

    const container = document.getElementById('analytics-consent');
    if (!container) return;

    const storageKey = container.dataset.storageKey || 'analytics-consent';
    const cookieMaxAge = Number(container.dataset.cookieMaxAge) || 365 * 24 * 60 * 60;
    const cookieDomain = container.dataset.cookieDomain
        || (/(^|\.)verron\.pro$/.test(location.hostname) ? '.verron.pro' : '');
    const triggers = Array.from(document.querySelectorAll('[data-analytics-consent-trigger]'));
    const providers = [];

    if (container.dataset.gaId) {
        providers.push({
            key: 'ga',
            label: 'Google Analytics',
            load: function () {
                window.dataLayer = window.dataLayer || [];
                window.gtag = function () {
                    window.dataLayer.push(arguments);
                };
                window.gtag('js', new Date());
                window.gtag('config', container.dataset.gaId);
                loadScript('ga',
                    'https://www.googletagmanager.com/gtag/js?id='
                        + encodeURIComponent(container.dataset.gaId));
            },
            unload: function () {
                removeScripts('ga');
                window.gtag = function () { /* consent revoked */ };
            }
        });
    }

    if (container.dataset.ahrefsKey) {
        providers.push({
            key: 'ahrefs',
            label: 'Ahrefs',
            load: function () {
                loadScript('ahrefs', 'https://analytics.ahrefs.com/analytics.js', {
                    'data-key': container.dataset.ahrefsKey
                });
            },
            unload: function () {
                removeScripts('ahrefs');
            }
        });
    }

    if (!providers.length) return;

    const loaded = new Set();
    let hasDecision = false;

    function loadScript(name, src, attributes) {
        if (loaded.has(name)) return;
        const selector = 'script[data-analytics-consent-script="' + name + '"]';
        if (document.querySelector(selector)) {
            loaded.add(name);
            return;
        }
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.dataset.analyticsConsentScript = name;
        Object.keys(attributes || {}).forEach(function (key) {
            script.setAttribute(key, attributes[key]);
        });
        document.head.appendChild(script);
        loaded.add(name);
    }

    function removeScripts(name) {
        const selector = 'script[data-analytics-consent-script="' + name + '"]';
        document.querySelectorAll(selector).forEach(function (script) {
            script.remove();
        });
        loaded.delete(name);
    }

    function cookieAttributes(maxAge) {
        let attributes = '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax';
        if (cookieDomain) attributes += '; Domain=' + cookieDomain;
        if (location.protocol === 'https:') attributes += '; Secure';
        return attributes;
    }

    function readCookie() {
        const prefix = encodeURIComponent(storageKey) + '=';
        const parts = document.cookie ? document.cookie.split(';') : [];
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i].trim();
            if (part.indexOf(prefix) === 0) {
                try {
                    return decodeURIComponent(part.slice(prefix.length));
                } catch (error) {
                    return null;
                }
            }
        }
        return null;
    }

    function parseConsent(raw) {
        if (!raw) return null;
        try {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return null;
            if (typeof parsed.expires === 'number' && parsed.expires <= Date.now()) return null;
            const decided = typeof parsed.all === 'boolean'
                || providers.some(function (provider) {
                    return typeof parsed[provider.key] === 'boolean';
                });
            return decided ? parsed : null;
        } catch (error) {
            return null;
        }
    }

    function readLegacyConsent() {
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = parseConsent(raw);
            if (!parsed) return null;
            const complete = providers.every(function (provider) {
                return typeof parsed[provider.key] === 'boolean';
            });
            if (!complete) return null;
            const values = providers.map(function (provider) {
                return parsed[provider.key];
            });
            if (values.every(Boolean)) parsed.all = true;
            else if (values.every(function (value) { return !value; })) parsed.all = false;
            return parsed;
        } catch (error) {
            return null;
        }
    }

    function readConsent() {
        const cookieConsent = parseConsent(readCookie());
        if (cookieConsent) return cookieConsent;
        const legacy = readLegacyConsent();
        if (legacy) writeConsent(legacy);
        return legacy;
    }

    function writeConsent(state) {
        const record = Object.assign({}, state, {expires: Date.now() + cookieMaxAge * 1000});
        try {
            document.cookie = encodeURIComponent(storageKey) + '='
                + encodeURIComponent(JSON.stringify(record))
                + cookieAttributes(cookieMaxAge);
        } catch (error) {
            /* Cookies can be unavailable; the choice still applies this page. */
        }
        try {
            localStorage.removeItem(storageKey);
        } catch (error) {
            /* Ignore storage errors when clearing the legacy key. */
        }
        hasDecision = true;
    }

    function isAllowed(state, provider) {
        if (!state) return false;
        if (typeof state.all === 'boolean') return state.all;
        return state[provider.key] === true;
    }

    function applyConsent(state) {
        providers.forEach(function (provider) {
            if (isAllowed(state, provider)) provider.load();
            else provider.unload();
        });
    }

    function stateForAll(enabled) {
        const state = {all: enabled};
        providers.forEach(function (provider) {
            state[provider.key] = enabled;
        });
        return state;
    }

    const shell = document.createElement('div');
    shell.className = 'analytics-consent';
    shell.innerHTML = ''
        + '<div class="analytics-consent__banner" role="dialog" aria-modal="false"'
        + ' aria-labelledby="analytics-consent-title">'
        + '<h2 class="analytics-consent__title" id="analytics-consent-title">Optional analytics</h2>'
        + '<p>Help us see which pages are useful. '
        + 'No script loads until you choose.</p>'
        + '<div class="analytics-consent__actions">'
        + '<button type="button" class="analytics-consent__button analytics-consent__button--primary"'
        + ' data-action="accept-all">Accept all</button>'
        + '<button type="button" class="analytics-consent__button"'
        + ' data-action="essential-only">Essential only</button>'
        + '<button type="button" class="analytics-consent__button"'
        + ' data-action="preferences">Preferences</button>'
        + '</div>'
        + '</div>'
        + '<div class="analytics-consent__preferences" hidden>'
        + '<h3 class="analytics-consent__title">Analytics preferences</h3>'
        + '<form>'
        + '<div class="analytics-consent__options"></div>'
        + '<div class="analytics-consent__actions">'
        + '<button type="submit" class="analytics-consent__button analytics-consent__button--primary"'
        + ' data-action="save">Save choices</button>'
        + '<button type="button" class="analytics-consent__button"'
        + ' data-action="cancel">Cancel</button>'
        + '</div>'
        + '</form>'
        + '</div>';
    container.appendChild(shell);
    container.hidden = false;

    const banner = shell.querySelector('.analytics-consent__banner');
    const preferences = shell.querySelector('.analytics-consent__preferences');
    const options = shell.querySelector('.analytics-consent__options');

    providers.forEach(function (provider) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        const text = document.createElement('span');
        input.type = 'checkbox';
        input.value = provider.key;
        text.textContent = provider.label;
        label.appendChild(input);
        label.appendChild(text);
        options.appendChild(label);
    });

    function showBanner() {
        banner.hidden = false;
        preferences.hidden = true;
        shell.hidden = false;
    }

    function openPreferences() {
        const current = readConsent() || {};
        options.querySelectorAll('input').forEach(function (input) {
            const provider = providers.find(function (item) {
                return item.key === input.value;
            });
            input.checked = isAllowed(current, provider);
        });
        banner.hidden = true;
        preferences.hidden = false;
        shell.hidden = false;
    }

    function save(state) {
        writeConsent(state);
        applyConsent(state);
        shell.hidden = true;
    }

    shell.addEventListener('click', function (event) {
        const button = event.target.closest('button[data-action]');
        if (!button) return;
        const action = button.dataset.action;
        if (action === 'accept-all') save(stateForAll(true));
        else if (action === 'essential-only') save(stateForAll(false));
        else if (action === 'preferences') openPreferences();
        else if (action === 'cancel') {
            if (hasDecision) shell.hidden = true;
            else showBanner();
        }
    });

    shell.querySelector('form').addEventListener('submit', function (event) {
        event.preventDefault();
        const state = {};
        let allAllowed = true;
        let allDenied = true;
        options.querySelectorAll('input').forEach(function (input) {
            state[input.value] = input.checked;
            allAllowed = allAllowed && input.checked;
            allDenied = allDenied && !input.checked;
        });
        if (allAllowed) state.all = true;
        else if (allDenied) state.all = false;
        save(state);
    });

    triggers.forEach(function (trigger) {
        trigger.hidden = false;
        trigger.addEventListener('click', openPreferences);
    });

    const initialConsent = readConsent();
    hasDecision = initialConsent !== null;
    applyConsent(initialConsent || {});
    if (hasDecision) shell.hidden = true;
    else showBanner();
})();
