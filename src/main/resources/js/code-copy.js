/* maven-skin — keyboard-accessible copy buttons for code blocks. */
(function () {
    'use strict';

    function legacyWrite(text) {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        try {
            document.execCommand('copy');
        } finally {
            area.remove();
        }
        return Promise.resolve();
    }

    function write(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text).catch(function () {
                return legacyWrite(text);
            });
        }
        return legacyWrite(text);
    }

    document.addEventListener('DOMContentLoaded', function () {
        document.querySelectorAll('pre > code').forEach(function (code) {
            const pre = code.parentElement;
            if (!pre || pre.querySelector(':scope > .copy-code')) return;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'copy-code';
            button.textContent = 'Copy';
            button.setAttribute('aria-label', 'Copy code to clipboard');
            button.addEventListener('click', function () {
                write(code.textContent).then(function () {
                    button.textContent = 'Copied';
                    window.setTimeout(function () { button.textContent = 'Copy'; }, 1500);
                }).catch(function () {
                    button.textContent = 'Copy failed';
                    window.setTimeout(function () { button.textContent = 'Copy'; }, 1500);
                });
            });
            pre.appendChild(button);
        });
    });
})();
