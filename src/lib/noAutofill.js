/**
 * Stop the browser from showing its saved "previously entered" suggestions under the app's
 * fields (billing screen and everywhere else). Every input, textarea and form gets
 * autocomplete="off" as soon as it appears, unless it already sets its own value (the login
 * page keeps username/password saving) or is a password field.
 */
const SKIP_TYPES = new Set(['password', 'checkbox', 'radio', 'hidden', 'file', 'button', 'submit', 'reset', 'range', 'color']);

const disable = (el) => {
    if (el.hasAttribute('autocomplete')) return;
    if (el.tagName === 'INPUT' && SKIP_TYPES.has(el.type)) return;
    el.setAttribute('autocomplete', 'off');
};

const scan = (root) => {
    if (root.nodeType !== 1) return;
    if (root.matches('input, textarea, form')) disable(root);
    root.querySelectorAll('input, textarea, form').forEach(disable);
};

export function disableBrowserAutofill() {
    scan(document.body);
    new MutationObserver((mutations) => {
        for (const m of mutations) m.addedNodes.forEach(scan);
    }).observe(document.body, { childList: true, subtree: true });
    // Safety net for any field that slipped through (e.g. type changed later)
    document.addEventListener('focusin', (e) => {
        const el = e.target;
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) disable(el);
    }, true);
}
