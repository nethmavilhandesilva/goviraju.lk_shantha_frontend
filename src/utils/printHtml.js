// Prints an HTML document through a hidden iframe.
// With Chrome started as `chrome --kiosk-printing` this goes straight to the default
// printer without Chrome's own print dialog. Resolves once printing has been handed off.
//
// The iframe stays in the page for a while after that: removing it while a long bill is still
// being sent to the printer loses the pages that have not gone out yet.
const KEEP_AFTER_PRINT_MS = 60000;

export const printHtml = (html) => new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    // Off screen at a real page size (not 0 x 0), so the whole bill is laid out before printing
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;visibility:hidden;';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    win.document.open();
    win.document.write(html);
    win.document.close();

    let finished = false;
    const finish = () => {
        if (finished) return;
        finished = true;
        resolve();
    };

    let started = false;
    const start = () => {
        if (started) return;
        started = true;
        win.onafterprint = () => {
            setTimeout(() => iframe.remove(), KEEP_AFTER_PRINT_MS);
            finish();
        };
        win.focus();
        win.print();
        // print() blocks in Chrome until done; fallback for browsers that return at once.
        // Only the caller goes on here: the iframe is removed after "afterprint" (above).
        setTimeout(finish, 3000);
    };

    // Print only when the document is complete and its fonts are ready (never wait over 1 s)
    const whenReady = () => {
        const fonts = win.document.fonts?.ready || Promise.resolve();
        fonts.then(start, start);
    };
    if (win.document.readyState === 'complete') whenReady();
    else win.addEventListener('load', whenReady, { once: true });
    setTimeout(start, 1000);
});
