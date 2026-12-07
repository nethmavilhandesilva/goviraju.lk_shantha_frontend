// Builds a plain black-and-white print document that always fits on ONE A4 page.
// The content is laid out at a readable size, then (inside the print document) shrunk with
// CSS zoom just enough to fit the printable area, so long reports never spill onto page 2.

export const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// A4 portrait with 10 mm margins -> 190 x 277 mm printable; keep a little spare height
const PAGE_WIDTH_MM = 190;
const PAGE_HEIGHT_MM = 272;

export const onePageDocument = ({ title, body, landscape = false }) => {
    const widthMm = landscape ? 277 : PAGE_WIDTH_MM;
    const heightMm = landscape ? 185 : PAGE_HEIGHT_MM;
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${escapeHtml(title)}</title>
<style>
    @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 10mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { background: #fff; color: #000; }
    body { width: ${widthMm}mm; font-family: Arial, 'Iskoola Pota', 'Nirmala UI', 'Noto Sans Sinhala', sans-serif; font-size: 13px; line-height: 1.3; }
    .op-head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 8px; }
    .op-shop { font-size: 22px; font-weight: 900; }
    .op-title { font-size: 17px; font-weight: bold; }
    .op-date { font-size: 13px; font-weight: bold; }
    .op-meta { font-size: 12px; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th, td { border: 1px solid #000; padding: 3px 6px; vertical-align: middle; }
    th { background: #e6e6e6; font-weight: bold; text-align: left; }
    .r { text-align: right; white-space: nowrap; }
    .c { text-align: center; }
    .b { font-weight: bold; }
    .op-section { font-weight: bold; font-size: 14px; margin: 6px 0 3px; }
    .op-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; margin-bottom: 8px; }
    .op-kv { display: flex; justify-content: space-between; border-bottom: 1px dotted #888; padding: 2px 0; }
    .op-kv span:last-child { font-weight: bold; white-space: nowrap; }
    .op-total td { font-weight: bold; background: #f2f2f2; }
    .op-big { font-size: 15px; font-weight: 900; }
</style>
</head>
<body>
<div id="op-page">${body}</div>
<script>
    (function () {
        var page = document.getElementById('op-page');
        var mm = 96 / 25.4;
        var scale = Math.min(1, (${heightMm} * mm) / page.scrollHeight, (${widthMm} * mm) / page.scrollWidth);
        if (scale < 1) page.style.zoom = scale;
    })();
</script>
</body>
</html>`;
};
