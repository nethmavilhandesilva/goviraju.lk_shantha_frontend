import { SHOP_NAME, SHOP_PHONE, SHOP_STALL_NO } from '../config/shop';
import { tr } from '../i18n';
// src/components/BillTemplates.jsx

// showSupplierCodes: put each record's supplier code above its value (used only for the emailed copy)
/**
 * Item summary line used on every bill: "(පතෝල 26/1) (වම්බටු 74/2)" = item, total weight / total packs.
 * `items` is [{ name, weight, packs }]; records with the same name are added together.
 */
export const itemSummaryHtml = (items = []) => {
    const totals = new Map();
    items.forEach(({ name, weight, packs }) => {
        const key = name || 'Unknown';
        const t = totals.get(key) || { weight: 0, packs: 0 };
        t.weight += parseFloat(weight) || 0;
        t.packs += parseInt(packs) || 0;
        totals.set(key, t);
    });
    const num = (n) => String(parseFloat((parseFloat(n) || 0).toFixed(3)));
    return Array.from(totals, ([name, t]) => `<span style="display:inline-block;margin-right:6px;">(${name} ${num(t.weight)}/${t.packs})</span>`).join(' ');
};

/**
 * Billing screen tick: the shop takes 1 kg off for each pack. The saved weight is the one after that,
 * so the weight on the scale is worked out again here (bag weight, if any, was taken off as well).
 * Returns { real, reduced, less } for a ticked line, otherwise null.
 */
const KG_LESS_PER_PACK = 1; // same as TICK_KG in SalesEntry.jsx and Sale::TICK_KG in the backend
const weightReduction = (sale) => {
    const packs = parseInt(sale.packs) || 0;
    const reduced = parseFloat(sale.weight) || 0;
    if (!(parseFloat(sale.extra_pack_cost) > 0) || packs <= 0 || reduced <= 0) return null;
    const less = packs * (KG_LESS_PER_PACK + (parseFloat(sale.bag_real_weight) || 0));
    return { real: reduced + less, reduced, less };
};
const kg = (n) => `${parseFloat((n || 0).toFixed(3))} kg`;
// One row per ticked line: item name, then the weight on the scale and the weight after the reduction. They go in one box.
const weightNotesHtml = (sales) => sales.map(s => {
    const r = weightReduction(s);
    return r ? `<div><b class="name">${s.item_name || s.item_code || ''}</b><span>${tr("මුළු බර")} <b>${kg(r.real)}</b></span><i>&#10132;</i><span>${tr("අඩු කළ පසු")} <b>${kg(r.reduced)}</b></span></div>` : '';
}).join('');

/**
 * Thermal bills print with no page margin, so on a bill longer than one sheet the lines next to a
 * page break used to fall on the paper edge, where the printer cannot print, and were lost.
 * A table's head and foot repeat on every printed page: empty ones keep 6mm clear at each edge.
 * They have no height on screen.
 */
const withPageGaps = (bill) => `
        <style>
            .bill-pages { width: 100%; border-collapse: collapse; border: 0; }
            .bill-pages > * > tr > td { padding: 0; border: 0; }
            .bill-pages .bill-gap { height: 0; line-height: 0; font-size: 0; }
            @media print {
                .bill-pages > thead { display: table-header-group; }
                .bill-pages > tfoot { display: table-footer-group; }
                .bill-pages .bill-gap { height: 6mm; }
            }
        </style>
        <table class="bill-pages">
            <thead><tr><td><div class="bill-gap"></div></td></tr></thead>
            <tfoot><tr><td><div class="bill-gap"></div></td></tr></tfoot>
            <tbody><tr><td>${bill}</td></tr></tbody>
        </table>`;

const A4_SHEET_HEIGHT_MM = 148;   // the paper really in the printer
const A4_TOP_MM = 12;
const A4_BOTTOM_GAP_MM = 11;      // left empty at the bottom of the sheet (holds the page number)

/**
 * A4 bill used for both customers and suppliers: a complete print document.
 * The shop details and the large code are printed once, on the first page. The items are ONE table
 * that flows over as many pages as needed; its small head (code, bill number, column titles)
 * repeats on every page, and no row is ever split between two pages.
 *
 * The shop's "A4" printer is loaded with small sheets (about 105 x 148 mm) while the printer
 * itself is set to A4: anything lower than 148 mm on the page misses the paper. So the page stays
 * A4 (that keeps the bill centred on the sheet) and the bottom margin ends each page in time.
 *
 *   columns: [{ title, width, align }]     rows: [[cell html, ...]]
 *   totals:  [{ label, amount, grand }]    (amounts already formatted)
 *   notesHtml: rows for the box under the summary
 */
export const A4BillDocument = ({ partyLabel, partyCode, billNo, date, time, columns, rows, totalCells, totals = [], summaryHtml = '', notesHtml = '', width = '98mm' }) => {
    const span = columns.length;
    const cells = (tag, values) => columns.map((c, i) => `<${tag} style="text-align:${c.align || 'left'};">${values[i] ?? ''}</${tag}>`).join('');
    const body = rows.length
        ? rows.map(r => `<tr class="a4-item">${cells('td', r)}</tr>`).join('') + (totalCells ? `<tr class="a4-item a4-sum">${cells('td', totalCells)}</tr>` : '')
        : `<tr><td colspan="${span}" class="a4-empty">${tr("අයිතම නොමැත")}</td></tr>`;

    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        @media print {
            html, body { margin: 0; padding: 0; background: #fff; }
            @page {
                size: A4 portrait;
                margin: ${A4_TOP_MM}mm 10mm ${297 - A4_SHEET_HEIGHT_MM + A4_BOTTOM_GAP_MM}mm;
                @bottom-center { content: counter(page) " / " counter(pages); font: bold 3.4mm Arial, sans-serif; vertical-align: top; padding-top: 1mm; }
            }
        }
        .a4-bill, .a4-bill * { margin: 0; padding: 0; box-sizing: border-box; color: #000; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .a4-bill { width: ${width}; max-width: 100%; margin: 0 auto; background: #fff; font-family: Arial, 'Iskoola Pota', 'Nirmala UI', 'Noto Sans Sinhala', sans-serif; font-size: 3.6mm; line-height: 1.3; }
        .a4-bill table { width: 100%; border-collapse: collapse; table-layout: fixed; background: #fff; }
        .a4-bill thead { display: table-header-group; }
        .a4-bill tr { page-break-inside: avoid; break-inside: avoid; }
        .a4-bill tr.a4-flow { page-break-inside: auto; break-inside: auto; }
        .a4-bill .a4-plain { border: 0; text-align: left; background: #fff; }
        .a4-bill .a4-shop { border-top: 0.6mm solid #000; padding: 1mm 0; font-size: 8mm; line-height: 1.2; font-weight: 900; text-align: center; white-space: nowrap; }
        .a4-bill .a4-boxes { display: flex; justify-content: space-between; align-items: stretch; gap: 3mm; padding-bottom: 1mm; }
        .a4-bill .a4-box { display: flex; align-items: center; justify-content: center; border: 0.5mm solid #000; padding: 0.5mm 2.5mm; font-size: 7.4mm; line-height: 1.15; font-weight: 900; white-space: nowrap; }
        .a4-bill .a4-party { flex: 1; gap: 2mm; }
        .a4-bill .a4-party small { font-size: 4.2mm; }
        .a4-bill .a4-party b { font-weight: 900; white-space: normal; overflow-wrap: anywhere; }
        .a4-bill .a4-address { font-size: 4.4mm; line-height: 1.2; text-align: center; white-space: nowrap; }
        .a4-bill .a4-phone { font-size: 4.8mm; line-height: 1.2; text-align: center; padding-bottom: 1mm; }
        .a4-bill .a4-row { display: flex; justify-content: space-between; gap: 2mm; font-size: 3.8mm; white-space: nowrap; padding-bottom: 1mm; }
        .a4-bill .a4-head th { border: 0.3mm solid #000; background: #eee; padding: 0.6mm 0.8mm; font-size: 3.4mm; }
        .a4-bill .a4-item td { border: 0.2mm solid #000; padding: 0.7mm 0.8mm; font-size: 3.6mm; line-height: 1.2; vertical-align: middle; overflow-wrap: anywhere; }
        .a4-bill .a4-item .a4-long { font-size: 3mm; }
        .a4-bill .a4-notes { border: 0.5mm solid #000; border-radius: 2mm; margin: 1.5mm 0 1mm; padding: 0.5mm 2mm; }
        .a4-bill .a4-notes div { display: grid; grid-template-columns: 1fr 5mm 1.14fr; align-items: baseline; column-gap: 1mm; padding: 0.6mm 0; font-size: 3.5mm; white-space: nowrap; page-break-inside: avoid; break-inside: avoid; }
        .a4-bill .a4-notes div + div { border-top: 0.2mm dashed #000; }
        .a4-bill .a4-notes b { font-size: 4mm; font-weight: 900; }
        .a4-bill .a4-notes .name { grid-column: 1 / -1; white-space: normal; overflow-wrap: anywhere; }
        .a4-bill .a4-notes span + i + span { text-align: right; }
        .a4-bill .a4-notes i { text-align: center; }
        .a4-bill .a4-notes i { font-style: normal; }
        .a4-bill .a4-sum td { background: #f0f0f0; border-top: 0.5mm solid #000; }
        .a4-bill .a4-empty { border: 0.2mm solid #000; padding: 6mm; text-align: center; font-size: 4.6mm; }
        .a4-bill .a4-total { display: flex; justify-content: space-between; gap: 2mm; padding: 0.4mm 1mm; font-size: 3.8mm; }
        .a4-bill .a4-total span { white-space: nowrap; }
        .a4-bill .a4-grand { border-top: 0.5mm solid #000; border-bottom: 0.5mm solid #000; margin: 0.6mm 0 1mm; padding: 1mm; font-size: 4.8mm; }
        .a4-bill .a4-summary { border-bottom: 0.3mm solid #000; padding: 1mm; font-size: 3.3mm; }
        .a4-bill .a4-thanks { padding-top: 1mm; text-align: center; font-size: 3.2mm; }
    </style>
</head>
<body>
    <div class="a4-bill">
        <div class="a4-shop">${SHOP_NAME}</div>
        <div class="a4-boxes">
            <div class="a4-box">${SHOP_STALL_NO}</div>
            <div class="a4-box a4-party"><small>${partyLabel}</small><b>${(partyCode || '').toUpperCase()}</b></div>
        </div>
        <div class="a4-address">${tr("දඹුල්ල විශේෂ ආර්ථික මධ්‍යස්ථානය")}</div>
        <div class="a4-phone">${tr("දුරකථන:")} ${SHOP_PHONE}</div>
        <table>
            <colgroup>${columns.map(c => `<col style="width:${c.width};">`).join('')}</colgroup>
            <thead>
                <tr><th colspan="${span}" class="a4-plain">
                    <div class="a4-row">
                        <span>${(partyCode || '').toUpperCase()}</span>
                        <span>${tr("අංකය:")} ${billNo ?? ''}</span>
                        <span>${tr("දිනය:")} ${date}</span>
                        <span>${time}</span>
                    </div>
                </th></tr>
                <tr class="a4-head">${cells('th', columns.map(c => c.title))}</tr>
            </thead>
            <tbody>${body}
                ${rows.length ? `
                <tr><td colspan="${span}" class="a4-plain">
                    ${totals.map(t => `<div class="a4-total${t.grand ? ' a4-grand' : ''}"><span>${t.label}</span><span>${t.amount}</span></div>`).join('')}
                </td></tr>
                <tr class="a4-flow"><td colspan="${span}" class="a4-plain"><div class="a4-summary">${summaryHtml}</div>${notesHtml ? `<div class="a4-notes">${notesHtml}</div>` : ''}</td></tr>` : ''}
                <tr><td colspan="${span}" class="a4-plain"><div class="a4-thanks">${tr("*** ස්තුතියි! නැවත පැමිණෙන්න ***")}</div></td></tr>
            </tbody>
        </table>
    </div>
</body>
</html>`;
};

// Black-and-white drawing of vegetables printed between the totals of the supplier A4 bill, as on the
// shop's old printed bill (drawn for this bill, not a photo)
const VEGETABLES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 110" width="320" height="110"><defs><radialGradient id="tom" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#e8e8e8"/><stop offset=".35" stop-color="#8a8a8a"/><stop offset="1" stop-color="#2a2a2a"/></radialGradient><radialGradient id="cab" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#f2f2f2"/><stop offset=".6" stop-color="#b5b5b5"/><stop offset="1" stop-color="#5a5a5a"/></radialGradient><radialGradient id="pum" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#dcdcdc"/><stop offset=".5" stop-color="#9a9a9a"/><stop offset="1" stop-color="#404040"/></radialGradient><linearGradient id="egg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9c9c9c"/><stop offset=".25" stop-color="#4a4a4a"/><stop offset="1" stop-color="#111"/></linearGradient><linearGradient id="car" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5c5c5c"/><stop offset=".45" stop-color="#c8c8c8"/><stop offset="1" stop-color="#6a6a6a"/></linearGradient><linearGradient id="cuc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8f8f8f"/><stop offset=".3" stop-color="#d0d0d0"/><stop offset="1" stop-color="#3c3c3c"/></linearGradient><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a3a"/><stop offset="1" stop-color="#151515"/></linearGradient><clipPath id="cucclip"><path d="M96 92 C110 76 150 74 170 80 C182 84 180 98 166 100 C140 104 110 104 96 92 Z"/></clipPath><pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".7" fill="#000" opacity=".25"/></pattern></defs><rect width="320" height="110" fill="url(#bg)"/><!-- leaves in the back --><g transform="translate(4 40) rotate(-25) scale(1.1)"><path d="M0 0 C14 -16 44 -16 60 0 C44 16 14 16 0 0 Z" fill="#767676" stroke="#2b2b2b" stroke-width="1"/><path d="M2 0 L58 0" stroke="#3e3e3e" stroke-width="1.2"/><path d="M16 0 L24 -7 M28 0 L36 -8 M40 0 L47 -6 M16 0 L24 7 M28 0 L36 8 M40 0 L47 6" stroke="#4a4a4a" stroke-width=".8"/></g><g transform="translate(250 40) rotate(-20) scale(1.15)"><path d="M0 0 C14 -16 44 -16 60 0 C44 16 14 16 0 0 Z" fill="#767676" stroke="#2b2b2b" stroke-width="1"/><path d="M2 0 L58 0" stroke="#3e3e3e" stroke-width="1.2"/><path d="M16 0 L24 -7 M28 0 L36 -8 M40 0 L47 -6 M16 0 L24 7 M28 0 L36 8 M40 0 L47 6" stroke="#4a4a4a" stroke-width=".8"/></g><g transform="translate(118 30) rotate(-35) scale(0.9)"><path d="M0 0 C14 -16 44 -16 60 0 C44 16 14 16 0 0 Z" fill="#767676" stroke="#2b2b2b" stroke-width="1"/><path d="M2 0 L58 0" stroke="#3e3e3e" stroke-width="1.2"/><path d="M16 0 L24 -7 M28 0 L36 -8 M40 0 L47 -6 M16 0 L24 7 M28 0 L36 8 M40 0 L47 6" stroke="#4a4a4a" stroke-width=".8"/></g><g transform="translate(205 28) rotate(-10) scale(0.8)"><path d="M0 0 C14 -16 44 -16 60 0 C44 16 14 16 0 0 Z" fill="#767676" stroke="#2b2b2b" stroke-width="1"/><path d="M2 0 L58 0" stroke="#3e3e3e" stroke-width="1.2"/><path d="M16 0 L24 -7 M28 0 L36 -8 M40 0 L47 -6 M16 0 L24 7 M28 0 L36 8 M40 0 L47 6" stroke="#4a4a4a" stroke-width=".8"/></g><!-- cabbage --><g><circle cx="58" cy="62" r="34" fill="url(#cab)" stroke="#333" stroke-width="1.2"/><g fill="none" stroke="#6f6f6f" stroke-width="1.3"><path d="M30 55 C45 45 70 45 88 58"/><path d="M33 72 C50 60 72 62 90 72"/><path d="M58 30 C50 50 52 75 60 95"/><path d="M75 34 C66 52 68 76 78 92"/><path d="M42 34 C40 52 42 74 48 92"/></g></g><!-- pumpkin --><g><ellipse cx="268" cy="70" rx="40" ry="30" fill="url(#pum)" stroke="#2e2e2e" stroke-width="1.2"/><g fill="none" stroke="#3d3d3d" stroke-width="1.4"><path d="M268 41 C258 58 258 84 268 100"/><path d="M268 41 C278 58 278 84 268 100"/><path d="M268 41 C243 55 240 86 260 99"/><path d="M268 41 C293 55 296 86 276 99"/></g><path d="M265 42 C263 34 266 28 272 26" stroke="#1d1d1d" stroke-width="4" fill="none" stroke-linecap="round"/></g><!-- carrots --><g stroke="#2a2a2a" stroke-width="1"><path d="M150 30 L176 26 L120 104 Z" fill="url(#car)"/><path d="M170 34 L194 34 L150 108 Z" fill="url(#car)"/><g fill="none" stroke="#4a4a4a" stroke-width="1"><path d="M150 46 L160 45"/><path d="M143 58 L154 57"/><path d="M136 70 L146 69"/><path d="M168 50 L178 50"/><path d="M162 62 L172 62"/></g><path d="M160 28 C150 14 156 6 152 0 M164 28 C170 14 166 6 174 2 M182 34 C178 20 186 12 184 4 M186 34 C196 22 196 12 204 8" stroke="#9a9a9a" stroke-width="2.4" fill="none" stroke-linecap="round"/></g><!-- eggplants --><g><path d="M186 70 C186 52 214 44 236 52 C252 58 248 84 226 88 C206 92 186 86 186 70 Z" fill="url(#egg)" stroke="#000" stroke-width="1"/><path d="M186 66 C180 58 182 50 190 50 C192 56 196 60 200 62 Z" fill="#8c8c8c" stroke="#222"/><ellipse cx="212" cy="58" rx="12" ry="3" fill="#cfcfcf" opacity=".55"/></g><!-- cucumber --><g><path d="M96 92 C110 76 150 74 170 80 C182 84 180 98 166 100 C140 104 110 104 96 92 Z" fill="url(#cuc)" stroke="#262626" stroke-width="1"/><rect x="96" y="76" width="86" height="28" fill="url(#dots)" opacity=".8" clip-path="url(#cucclip)"/></g><!-- tomatoes --><g stroke="#111" stroke-width="1"><circle cx="106" cy="56" r="17" fill="url(#tom)"/><circle cx="128" cy="78" r="15" fill="url(#tom)"/><circle cx="232" cy="92" r="15" fill="url(#tom)"/><circle cx="20" cy="94" r="16" fill="url(#tom)"/></g><g fill="#3a3a3a"><path d="M106 40 l4 4 l5 -1 l-3 4 l3 4 l-6 -1 l-3 4 l-1 -5 l-5 -2 l5 -2 Z"/><path d="M128 64 l3 3 l5 -1 l-3 3 l3 4 l-5 -1 l-3 3 l-1 -4 l-4 -2 l4 -2 Z"/><path d="M232 78 l3 3 l5 -1 l-3 3 l3 4 l-5 -1 l-3 3 l-1 -4 l-4 -2 l4 -2 Z"/></g><!-- green chillies --><g fill="none" stroke-linecap="round"><path d="M62 104 C80 96 96 98 112 106" stroke="#5e5e5e" stroke-width="6"/><path d="M62 104 C80 96 96 98 112 106" stroke="#bdbdbd" stroke-width="1.6"/><path d="M286 104 C298 92 306 90 318 96" stroke="#5e5e5e" stroke-width="6"/><path d="M286 104 C298 92 306 90 318 96" stroke="#bdbdbd" stroke-width="1.6"/></g><!-- shine on tomatoes --><g fill="#fff" opacity=".7"><ellipse cx="100" cy="50" rx="4" ry="2.5"/><ellipse cx="123" cy="73" rx="3.5" ry="2"/><ellipse cx="227" cy="87" rx="3.5" ry="2"/><ellipse cx="15" cy="89" rx="3.5" ry="2"/></g><rect width="320" height="110" fill="none" stroke="#000" stroke-width="2"/></svg>`;
const VEGETABLES_IMG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(VEGETABLES_SVG)}`;

/**
 * Supplier (farmer) bill on the small A4 sheets, laid out like the shop's old printed farmer bill:
 *   [අයිතිය : CODE]                       [B-2-3]
 *   ශාන්ත ට්‍රේඩර්ස්
 *   address / phone                        දිනය : 2026-12-19
 *   වර්ගය | මලු | බර | මිල | එකතුව        (this heading block repeats on every page)
 *   item lines ... total packs and total, then මලු, (advance / paid if any), එකතුව, item summary.
 *   The heading must stay under a quarter of the printable height (about 31 mm), or Chrome stops repeating it.
 *   lines: [{ itemName, packs, weight, price, total }]   rows: [{ label, amount, minus, grand }]
 */
export const SupplierA4BillHTML = ({ supplierCode, date, lines = [], totalPacks = 0, totalSales = 0, rows = [], summaryHtml = '', width = '98mm' }) => {
    const n2 = (v) => (parseFloat(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const plain2 = (v) => (parseFloat(v) || 0).toFixed(2);
    const p = (v) => String(parseFloat((parseFloat(v) || 0).toFixed(3)));
    const body = lines.map(l => `
                <tr class="sa-line">
                    <td class="sa-name">${l.itemName || ''}</td>
                    <td class="c">${p(l.packs)}</td>
                    <td>${n2(l.weight)}</td>
                    <td>${n2(l.price)}</td>
                    <td>${n2(l.total)}</td>
                </tr>`).join('');
    // The vegetable picture sits beside all the amount rows (packs ... total), between label and amount
    const picture = `<td class="sa-pic" colspan="2" rowspan="${rows.length}"><img src="${VEGETABLES_IMG}" alt=""></td>`;
    const rowsHtml = rows.map((r, i) => `
                <tr class="sa-amt${r.grand ? ' sa-grand' : ''}"><td class="sa-label">${r.label}</td>${i === 0 ? picture : ''}<td colspan="2"><span>${r.minus ? '- ' : ''}${plain2(r.amount)}</span></td></tr>`).join('');

    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        @media print {
            html, body { margin: 0; padding: 0; background: #fff; }
            @page {
                size: A4 portrait;
                margin: ${A4_TOP_MM}mm 10mm ${297 - A4_SHEET_HEIGHT_MM + A4_BOTTOM_GAP_MM}mm;
                @bottom-center { content: counter(page) " / " counter(pages); font: bold 3.4mm Arial, sans-serif; vertical-align: top; padding-top: 1mm; }
            }
        }
        .sa-bill, .sa-bill * { margin: 0; padding: 0; box-sizing: border-box; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .sa-bill { width: ${width}; max-width: 100%; margin: 0 auto; background: #fff; font-family: Arial, 'Iskoola Pota', 'Nirmala UI', 'Noto Sans Sinhala', sans-serif; font-size: 3.6mm; line-height: 1.3; }
        .sa-bill table { width: 100%; border-collapse: collapse; table-layout: fixed; background: #fff; }
        .sa-bill thead { display: table-header-group; }
        .sa-bill tr { page-break-inside: avoid; break-inside: avoid; }
        .sa-bill td, .sa-bill th { text-align: right; vertical-align: bottom; font-weight: normal; }
        .sa-bill .sa-frame { border-left: 0.3mm solid #000; border-right: 0.3mm solid #000; }
        .sa-bill .sa-top { display: flex; justify-content: space-between; align-items: center; padding: 0.6mm 1.5mm 0; }
        .sa-bill .sa-owner { display: flex; align-items: center; gap: 1.5mm; font-size: 3.4mm; }
        .sa-bill .sa-box { border: 0.4mm solid #000; padding: 0 4mm; font-size: 5mm; font-weight: bold; line-height: 1.2; text-align: center; min-width: 22mm; }
        .sa-bill .sa-stall { border: 0.4mm solid #000; padding: 0 2mm; font-size: 5mm; font-weight: bold; line-height: 1.2; }
        .sa-bill .sa-shop { padding: 0.5mm 1.5mm 0; font-size: 6.2mm; font-weight: 900; line-height: 1.15; text-align: left; white-space: nowrap; }
        .sa-bill .sa-info { display: flex; justify-content: space-between; align-items: flex-end; padding: 0 1.5mm 0.5mm; font-size: 3mm; line-height: 1.2; text-align: left; }
        .sa-bill .sa-info .sa-date { font-size: 3.6mm; white-space: nowrap; }
        .sa-bill .sa-head th { border-top: 0.3mm solid #000; border-bottom: 0.3mm solid #000; padding: 0.3mm 1.2mm; font-size: 3.2mm; line-height: 1.2; }
        .sa-bill .sa-line td { padding: 0.35mm 1.2mm; font-size: 3.6mm; line-height: 1.25; white-space: nowrap; }
        .sa-bill .c, .sa-bill th.c { text-align: center; }
        .sa-bill .sa-name, .sa-bill th.sa-name { text-align: left; overflow: hidden; text-overflow: clip; }
        .sa-bill .sa-sum td { border-top: 0.3mm solid #000; padding: 1mm 1.2mm 1.4mm; font-size: 3.9mm; }
        .sa-bill .sa-amt td { padding: 0.7mm 1.2mm; font-size: 3.7mm; vertical-align: middle; }
        .sa-bill .sa-amt .sa-label { text-align: left; padding-left: 4mm; }
        .sa-bill .sa-grand td span { display: inline-block; min-width: 26mm; border-top: 0.3mm solid #000; border-bottom: 0.9mm double #000; padding: 0.8mm 0; font-size: 4.6mm; font-weight: bold; }
        .sa-bill .sa-pic { padding: 0.8mm 1mm; vertical-align: middle; text-align: center; }
        .sa-bill .sa-pic img { display: block; width: 100%; height: auto; max-height: 15mm; object-fit: cover; }
        .sa-bill .sa-summary { padding: 1.5mm 1mm 0; font-size: 3.4mm; text-align: left; }
        .sa-bill .sa-summary span { display: inline-block; margin-right: 2mm; }
        .sa-bill .sa-empty td { padding: 6mm; text-align: center; }
    </style>
</head>
<body>
    <div class="sa-bill">
        <table class="sa-frame">
            <colgroup><col style="width:31%;"><col style="width:11%;"><col style="width:18%;"><col style="width:17%;"><col style="width:23%;"></colgroup>
            <thead>
                <tr><th colspan="5">
                    <div class="sa-top">
                        <div class="sa-owner">${tr("අයිතිය :")} <span class="sa-box">${(supplierCode || '').toUpperCase()}</span></div>
                        <div class="sa-stall">${SHOP_STALL_NO}</div>
                    </div>
                    <div class="sa-shop">${SHOP_NAME}</div>
                    <div class="sa-info">
                        <div>${tr("විශේෂ ආර්ථික මධ්‍යස්ථානය දඹුල්ල")}<br>${tr("දුර :")} ${SHOP_PHONE}</div>
                        <div class="sa-date">${tr("දිනය :")} &nbsp;${date}</div>
                    </div>
                </th></tr>
                <tr class="sa-head">
                    <th class="sa-name">${tr("වර්ගය")}</th>
                    <th class="c">${tr("මලු")}</th>
                    <th>${tr("බර")}</th>
                    <th>${tr("මිල")}</th>
                    <th>${tr("එකතුව")}</th>
                </tr>
            </thead>
            <tbody>${body || `<tr class="sa-empty"><td colspan="5">${tr("අයිතම නොමැත")}</td></tr>`}
                <tr class="sa-sum"><td></td><td class="c">${p(totalPacks)}</td><td></td><td></td><td>${plain2(totalSales)}</td></tr>${rowsHtml}
            </tbody>
        </table>
        ${summaryHtml ? `<div class="sa-summary">${summaryHtml}</div>` : ''}
    </div>
</body>
</html>`;
};

// Long amounts get a smaller font instead of running out of their column
export const a4Amount = (text, max = 9) => (String(text).length > max ? `<span class="a4-long">${text}</span>` : text);

export const ThermalBillHTML = ({ salesData, billNo, customerName, globalLoanAmount = 0, showSupplierCodes = false }) => {
    // 9540 -> "9,540.00" (item rows)
    const formatAmount = (num) => (parseFloat(num) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    // 9540 -> "9540.00" (totals)
    const formatTotal = (num) => (parseFloat(num) || 0).toFixed(2);
    // 18 -> "18", 18.5 -> "18.5" (summary line)
    const formatWeight = (num) => String(parseFloat((parseFloat(num) || 0).toFixed(3)));

    // Always MM/DD/YYYY, whatever the computer's regional settings are
    const now = new Date();
    const date = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}/${now.getFullYear()}`;
    // Printed time, always hh:mm AM/PM
    const hours12 = now.getHours() % 12 || 12;
    const time = `${String(hours12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} ${now.getHours() < 12 ? 'AM' : 'PM'}`;

    const groupedById = new Map();
    salesData.forEach((s, index) => {
        const id = s.id ?? `__row_${index}`;
        if (!groupedById.has(id)) {
            groupedById.set(id, {
                ...s,
                weight: parseFloat(s.weight) || 0,
                price_per_kg: parseFloat(s.price_per_kg) || 0,
                packs: parseInt(s.packs) || 0,
                CustomerPackCost: parseFloat(s.CustomerPackCost) || 0,
                Kuliya: parseFloat(s.Kuliya) || 0
            });
        } else {
            const existing = groupedById.get(id);
            existing.weight += parseFloat(s.weight) || 0;
            existing.packs += parseInt(s.packs) || 0;
            existing.Kuliya += parseFloat(s.Kuliya) || 0;
        }
    });

    const uniqueSalesData = Array.from(groupedById.values());

    let totalSales = 0;
    let totalPackCost = 0;
    let totalKuliyaSum = 0;
    let totalPacksSum = 0;
    const consolidatedSummary = {};

    uniqueSalesData.forEach(s => {
        const itemName = s.item_name || 'Unknown';
        if (!consolidatedSummary[itemName]) consolidatedSummary[itemName] = { totalWeight: 0, totalPacks: 0 };
        consolidatedSummary[itemName].totalWeight += s.weight;
        consolidatedSummary[itemName].totalPacks += s.packs;

        totalSales += s.weight * s.price_per_kg;
        totalPackCost += s.packs * s.CustomerPackCost;
        totalKuliyaSum += s.Kuliya;
        totalPacksSum += s.packs;
    });

    const finalGrandTotal = totalSales + totalPackCost + totalKuliyaSum;

    // Each record: item name on its own line, then packs / weight / price / value
    const itemsHtml = uniqueSalesData.map(s => `
                <tbody class="cb-item">
                    <tr>${showSupplierCodes
                        ? `<td colspan="3" class="cb-item-name">${s.item_name || ''}</td><td class="cb-supplier">${(s.supplier_code || '').toUpperCase()}</td>`
                        : `<td colspan="4" class="cb-item-name">${s.item_name || ''}</td>`}</tr>
                    <tr class="cb-item-values">
                        <td>${s.packs}</td>
                        <td>${formatAmount(s.weight)}</td>
                        <td>${formatAmount(s.price_per_kg)}</td>
                        <td>${formatAmount(s.weight * s.price_per_kg)}</td>
                    </tr>
                </tbody>`).join('');

    const notesHtml = weightNotesHtml(uniqueSalesData);

    const summaryHtml = Object.entries(consolidatedSummary)
        .map(([name, d]) => `<span>(${name} ${formatWeight(d.totalWeight)}/${d.totalPacks})</span>`)
        .join(' ');

    // 72mm is the printable width of an 80mm printer (Epson TM-T81III); centred, so nothing is
    // cut off on either side. Every text block shares the same left/right inset (--cb-inset) and
    // only the rules run the full width. Styles are scoped to .cust-bill because the F2 preview
    // and the public bill page put this HTML straight into the app's own page.
    return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <style>
            @media print {
                @page { margin: 0; }
                body { margin: 0; }
            }
            .cust-bill, .cust-bill * { margin: 0; padding: 0; box-sizing: border-box; }
            .cust-bill {
                --cb-inset: 8px;
                --cb-digits: 'Times New Roman', 'Iskoola Pota', 'Nirmala UI', 'Noto Sans Sinhala', serif;
                width: 72mm; max-width: 100%; margin: 0 auto; padding: 4px 2px; background: #fff; color: #000;
                font-family: Arial, 'Iskoola Pota', 'Nirmala UI', 'Noto Sans Sinhala', sans-serif;
                font-size: 13px; line-height: 1.35; text-align: left;
                -webkit-print-color-adjust: exact; print-color-adjust: exact;
            }
            .cust-bill .cb-shop { border-top: 2px solid #000; padding: 4px var(--cb-inset) 6px; color: #000; font-size: 25px; font-weight: 900; white-space: nowrap; }
            .cust-bill .cb-boxes, .cust-bill .cb-bill-row { display: flex; justify-content: space-between; }
            .cust-bill .cb-boxes { align-items: stretch; padding: 0 var(--cb-inset) 4px; }
            .cust-bill .cb-box { display: flex; align-items: center; justify-content: center; border: 1.5px solid #000; padding: 4px 3px; font-size: 22px; line-height: 1.2; font-weight: bold; text-align: center; white-space: nowrap; }
            .cust-bill .cb-customer { width: 56%; white-space: normal; overflow-wrap: anywhere; }
            .cust-bill .cb-info { padding: 0 var(--cb-inset) 4px; }
            .cust-bill .cb-address { font-style: italic; font-weight: bold; white-space: nowrap; }
            .cust-bill .cb-bill-row { align-items: baseline; gap: 6px; font-size: 12px; font-weight: bold; white-space: nowrap; padding: 2px 0; }
            .cust-bill .cb-bill-row b { font-family: var(--cb-digits); font-size: 14px; }
            .cust-bill .cb-phone { font-family: var(--cb-digits); font-size: 14px; font-style: italic; font-weight: bold; }
            .cust-bill table { width: 100%; border-collapse: collapse; table-layout: fixed; color: #000; background: #fff; }
            .cust-bill td, .cust-bill th { border: 0; color: #000; background: #fff; vertical-align: top; text-align: right; font-weight: bold; }
            .cust-bill thead { display: table-row-group; }
            .cust-bill tr > :first-child { text-align: left; padding-left: var(--cb-inset); }
            .cust-bill tr > :last-child { padding-right: var(--cb-inset); }
            .cust-bill .cb-head th { border-top: 1px solid #000; border-bottom: 1px solid #000; padding-top: 2px; padding-bottom: 2px; font-size: 13px; }
            .cust-bill .cb-item { page-break-inside: avoid; break-inside: avoid; }
            .cust-bill .cb-item-name { padding-top: 2px; font-size: 16px; line-height: 1.2; }
            .cust-bill .cb-supplier { padding-top: 2px; font-size: 14px; line-height: 1.2; vertical-align: bottom; overflow-wrap: anywhere; }
            .cust-bill .cb-item-values td { padding-top: 0; padding-bottom: 1px; font-size: 13px; line-height: 1.2; white-space: nowrap; }
            .cust-bill .cb-item-values td:first-child { padding-left: 24px; }
            .cust-bill .cb-notes { margin: 0 4px 14px; border: 1.5px solid #000; border-radius: 6px; padding: 2px 5px; }
            .cust-bill .cb-notes div { display: grid; grid-template-columns: 1fr 14px 1.14fr; align-items: baseline; column-gap: 3px; padding: 3px 0; font-size: 11px; line-height: 1.3; font-weight: bold; white-space: nowrap; page-break-inside: avoid; break-inside: avoid; }
            .cust-bill .cb-notes div + div { border-top: 1px dashed #000; }
            .cust-bill .cb-notes b { font-size: 13px; font-weight: 900; }
            .cust-bill .cb-notes .name { grid-column: 1 / -1; font-size: 14px; white-space: normal; overflow-wrap: anywhere; }
            .cust-bill .cb-notes span + i + span { text-align: right; }
            .cust-bill .cb-notes i { font-style: normal; }
            .cust-bill .cb-totals-wrap { border-top: 1px solid #000; padding: 0 var(--cb-inset); }
            .cust-bill .cb-totals td { padding: 2px 0; vertical-align: middle; }
            .cust-bill .cb-totals .cb-label { padding-left: 24px; font-size: 13px; white-space: nowrap; }
            .cust-bill .cb-totals .cb-packs { padding-left: 16px; font-size: 14px; }
            .cust-bill .cb-totals .cb-amount { font-size: 17px; white-space: nowrap; }
            .cust-bill .cb-totals .cb-grand { border-top: 1px solid #000; border-bottom: 4px double #000; font-size: 20px; padding-top: 4px; padding-bottom: 4px; }
            .cust-bill .cb-summary { border-bottom: 1px solid #000; padding: 8px var(--cb-inset) 18px; font-family: var(--cb-digits); font-size: 13px; }
            .cust-bill .cb-summary span { display: inline-block; margin-right: 6px; }
        </style>
    </head>
    <body>${withPageGaps(`
        <div class="cust-bill">
            <div class="cb-shop">${SHOP_NAME}</div>
            <div class="cb-boxes">
                <div class="cb-box">${SHOP_STALL_NO}</div>
                <div class="cb-box cb-customer">${(customerName || '').toUpperCase()}</div>
            </div>
            <div class="cb-info">
                <div class="cb-address">${tr("විශේෂ ආර්ථික මධ්‍යස්ථානය දඹුල්ල")}</div>
                <div class="cb-bill-row">
                    <span>${tr("බිල් අංකය")} <b>${billNo}</b></span>
                    <span>${tr("දිනය")} : <b>${date}</b></span>
                </div>
                <div class="cb-bill-row">
                    <span class="cb-phone">${tr("දුර:")} ${SHOP_PHONE}</span>
                    <span>${tr("වේලාව")} : <b>${time}</b></span>
                </div>
            </div>

            <table>
                <colgroup><col style="width:22%;"><col style="width:22%;"><col style="width:23%;"><col style="width:33%;"></colgroup>
                <thead>
                    <tr class="cb-head">
                        <th>${tr("වර්ගය")}<br>${tr("මලු")}</th>
                        <th>${tr("බර")}</th>
                        <th>${tr("මිල")}</th>
                        <th>${tr("අගය")}</th>
                    </tr>
                </thead>${itemsHtml}
            </table>

            <div class="cb-totals-wrap"><table class="cb-totals">
                <colgroup><col style="width:44%;"><col style="width:56%;"></colgroup>
                <tbody>
                    <tr><td class="cb-packs">${totalPacksSum}</td><td class="cb-amount">${formatTotal(totalSales)}</td></tr>
                    <tr><td class="cb-label">${tr("මලු")}</td><td class="cb-amount">${formatTotal(totalPackCost)}</td></tr>
                    <tr><td class="cb-label">${tr("කුලිය")}</td><td class="cb-amount">${formatTotal(totalKuliyaSum)}</td></tr>
                    <tr><td class="cb-label">${tr("එකතුව")} :</td><td class="cb-amount cb-grand">${formatTotal(finalGrandTotal)}</td></tr>
                    ${Number(globalLoanAmount) ? `<tr><td class="cb-label">${tr("පෙර ණය:")}</td><td class="cb-amount">${formatTotal(Math.abs(globalLoanAmount))}</td></tr>` : ''}
                </tbody>
            </table></div>

            <div class="cb-summary"${notesHtml ? ' style="border-bottom:0;padding-bottom:8px;"' : ''}>${summaryHtml}</div>${notesHtml ? `
            <div class="cb-notes">${notesHtml}</div>` : ''}
        </div>`)}
    </body>
    </html>`;
};

/**
 * Farmer (supplier) thermal bill, laid out like the customer bill: same width, fonts and insets.
 * Returns a <style> + <div> fragment, so it can go inside any page or print document.
 *
 *   lines:   [{ itemName, packs, weight, price, total, customerCode }]
 *   rows:    amounts under the table, in order: [{ label, amount, minus, underline, grand }]
 *   summary: [{ name, weight, packs }]  -> "(වම්බටු 74/2)" line at the bottom
 */
export const SupplierThermalBillHTML = ({ supplierCode, billNo, lines = [], totalPacks = 0, totalSales = 0, rows = [], summary = [], wide = false }) => {
    // 7837.5 -> "7,837.5", 55 -> "55" (up to 3 decimals, trailing zeros dropped)
    const formatNumber = (value, maxDecimals = 3) => {
        const number = parseFloat(value);
        if (isNaN(number)) return '0';
        return number.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: maxDecimals });
    };
    const formatTotal = (num) => (parseFloat(num) || 0).toFixed(2);

    // Always DD/MM/YYYY and hh:mm AM/PM, whatever the computer's regional settings are
    const now = new Date();
    const date = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    const hours12 = now.getHours() % 12 || 12;
    const time = `${String(hours12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} ${now.getHours() < 12 ? 'AM' : 'PM'}`;

    const totalText = (l) => formatNumber((parseFloat(l.total) || 0).toFixed(2));
    const itemsHtml = lines.map(l => `
                <tbody class="sb-item">
                    <tr class="sb-item-head">
                        <td colspan="3" class="sb-item-name">${l.itemName || ''}</td>
                        <td class="sb-code">${(l.customerCode || '').toUpperCase()}</td>
                    </tr>
                    <tr class="sb-item-values">
                        <td>${formatNumber(l.packs)}</td>
                        <td>${formatNumber(l.weight)}</td>
                        <td>${formatNumber(l.price)}</td>
                        <td${totalText(l).length > 9 ? ' class="sb-long"' : ''}>${totalText(l)}</td>
                    </tr>
                </tbody>`).join('');

    const rowsHtml = rows.map(r => `
                    <tr>
                        <td class="sb-label">${r.label}</td>
                        <td class="sb-amount${r.grand ? ' sb-grand' : ''}${r.underline ? ' sb-underline' : ''}">${r.minus ? '- ' : ''}${formatTotal(r.amount)}</td>
                    </tr>`).join('');

    const summaryHtml = summary
        .map(s => `<span>(${s.name} ${formatNumber(s.weight)}/${formatNumber(s.packs)})</span>`)
        .join(' ');

    return `
        <style>
            .sup-bill2, .sup-bill2 * { margin: 0; padding: 0; box-sizing: border-box; }
            .sup-bill2 {
                --sb-inset: 8px;
                --sb-digits: 'Times New Roman', 'Iskoola Pota', 'Nirmala UI', 'Noto Sans Sinhala', serif;
                width: ${wide ? '100mm' : '72mm'}; max-width: 100%; margin: 0 auto; padding: 4px 2px; background: #fff; color: #000;
                font-family: Arial, 'Iskoola Pota', 'Nirmala UI', 'Noto Sans Sinhala', sans-serif;
                font-size: 15px; line-height: 1.35; text-align: left; font-weight: bold;
                -webkit-print-color-adjust: exact; print-color-adjust: exact;
            }
            .sup-bill2 .sb-shop { border-top: 2px solid #000; padding: 4px var(--sb-inset) 6px; font-size: 25px; font-weight: 900; color: #000; white-space: nowrap; }
            .sup-bill2 .sb-boxes, .sup-bill2 .sb-row { display: flex; justify-content: space-between; }
            .sup-bill2 .sb-boxes { align-items: center; gap: 6px; padding: 0 var(--sb-inset) 4px; }
            .sup-bill2 .sb-box { border: 1.5px solid #000; padding: 4px 6px; font-size: 22px; line-height: 1.2; text-align: center; white-space: nowrap; }
            .sup-bill2 .sb-farmer { display: flex; align-items: center; gap: 4px; font-size: 15px; white-space: nowrap; }
            .sup-bill2 .sb-farmer .sb-box { min-width: 70px; overflow-wrap: anywhere; white-space: normal; }
            .sup-bill2 .sb-info { padding: 0 var(--sb-inset) 4px; }
            .sup-bill2 .sb-address { font-style: italic; white-space: nowrap; font-size: 14px; }
            .sup-bill2 .sb-row { align-items: baseline; gap: 6px; font-size: 13px; white-space: nowrap; padding: 2px 0; }
            .sup-bill2 .sb-row b { font-family: var(--sb-digits); font-size: 15px; }
            .sup-bill2 .sb-phone { font-family: var(--sb-digits); font-size: 15px; font-style: italic; }
            .sup-bill2 table { width: 100%; border-collapse: collapse; table-layout: fixed; color: #000; background: #fff; }
            .sup-bill2 td, .sup-bill2 th { border: 0; color: #000; background: #fff; vertical-align: bottom; text-align: right; font-weight: bold; }
            .sup-bill2 thead { display: table-row-group; }
            .sup-bill2 tr > :first-child { text-align: left; padding-left: var(--sb-inset); }
            .sup-bill2 tr > :last-child { padding-right: var(--sb-inset); }
            .sup-bill2 .sb-head1 th { border-top: 1px solid #000; padding-top: 2px; font-size: 14px; }
            .sup-bill2 .sb-head2 th { border-bottom: 1px solid #000; padding-bottom: 3px; font-size: 14px; }
            .sup-bill2 .sb-item { page-break-inside: avoid; break-inside: avoid; }
            .sup-bill2 .sb-item-name { padding-top: 2px; font-size: 18px; line-height: 1.2; white-space: nowrap; overflow: hidden; }
            .sup-bill2 .sb-code { padding-top: 2px; font-size: 19px; line-height: 1.15; overflow-wrap: anywhere; }
            .sup-bill2 .sb-item-values td { padding-top: 0; padding-bottom: 1px; font-size: 16px; line-height: 1.2; white-space: nowrap; }
            .sup-bill2 .sb-item-values td + td { padding-left: 4px; }
            .sup-bill2 .sb-item-values td.sb-long { font-size: 13px; }
            .sup-bill2 .sb-totals-wrap { border-top: 1px solid #000; padding: 0 var(--sb-inset); }
            .sup-bill2 .sb-totals td { padding: 3px 0; vertical-align: middle; }
            .sup-bill2 .sb-totals .sb-packs { padding-left: 0; font-size: 20px; }
            .sup-bill2 .sb-totals .sb-label { font-size: 14px; white-space: nowrap; }
            .sup-bill2 .sb-totals .sb-amount { font-size: 19px; white-space: nowrap; }
            .sup-bill2 .sb-totals .sb-sales { font-size: 21px; }
            .sup-bill2 .sb-totals .sb-underline { border-bottom: 1px solid #000; }
            .sup-bill2 .sb-totals .sb-grand { border-top: 1px solid #000; border-bottom: 4px double #000; font-size: 22px; padding-top: 4px; padding-bottom: 4px; }
            .sup-bill2 .sb-summary { border-bottom: 1px solid #000; padding: 8px var(--sb-inset) 18px; font-family: var(--sb-digits); font-size: 14px; }
            .sup-bill2 .sb-summary span { display: inline-block; margin-right: 6px; }
        </style>${withPageGaps(`
        <div class="sup-bill2">
            <div class="sb-shop">${SHOP_NAME}</div>
            <div class="sb-boxes">
                <div class="sb-box">${SHOP_STALL_NO}</div>
                <div class="sb-farmer">${tr("ගොවියා:")} <span class="sb-box">${(supplierCode || '').toUpperCase()}</span></div>
            </div>
            <div class="sb-info">
                <div class="sb-address">${tr("විශේෂ ආර්ථික මධ්‍යස්ථානය දඹුල්ල")}</div>
                <div class="sb-row">
                    <span>${tr("බිල් අංකය")} <b>${billNo ?? ''}</b></span>
                    <span>${tr("දිනය")} : <b>${date}</b></span>
                </div>
                <div class="sb-row">
                    <span class="sb-phone">${tr("දුර:")} ${SHOP_PHONE}</span>
                    <span>${tr("වේලාව")} : <b>${time}</b></span>
                </div>
            </div>

            <table>
                <colgroup><col style="width:18%;"><col style="width:23%;"><col style="width:23%;"><col style="width:36%;"></colgroup>
                <thead>
                    <tr class="sb-head1"><th colspan="3">${tr("වර්ගය")}</th><th>${tr("කේතය")}</th></tr>
                    <tr class="sb-head2">
                        <th>${tr("මලු")}</th>
                        <th>${tr("කිලෝ")}</th>
                        <th>${tr("මිල")}</th>
                        <th>${tr("අගය")}</th>
                    </tr>
                </thead>${itemsHtml}
            </table>

            <div class="sb-totals-wrap"><table class="sb-totals">
                <colgroup><col style="width:50%;"><col style="width:50%;"></colgroup>
                <tbody>
                    <tr><td class="sb-packs">${formatNumber(totalPacks)}</td><td class="sb-amount sb-sales">${formatTotal(totalSales)}</td></tr>
                    ${rowsHtml}
                </tbody>
            </table></div>

            <div class="sb-summary">${summaryHtml}</div>
        </div>`)}`;
};

// src/components/BillTemplates.jsx

export const A4BillHTML = ({ salesData, billNo, customerName, globalLoanAmount = 0, billWidth = '98mm' }) => {
    const formatNumber = (num) => {
        if (typeof num !== 'number' && typeof num !== 'string') return '0.00';
        const number = parseFloat(num);
        if (isNaN(number)) return '0.00';
        return number.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    const date = new Date().toLocaleDateString('si-LK');
    const time = new Date().toLocaleTimeString('si-LK', { hour: '2-digit', minute: '2-digit', hour12: false });

    const groupedById = new Map();
    salesData.forEach((s, index) => {
        const id = s.id ?? `__row_${index}`;
        if (!groupedById.has(id)) {
            groupedById.set(id, {
                ...s,
                weight: parseFloat(s.weight) || 0,
                price_per_kg: parseFloat(s.price_per_kg) || 0,
                packs: parseInt(s.packs) || 0,
                CustomerPackCost: parseFloat(s.CustomerPackCost) || 0,
                Kuliya: parseFloat(s.Kuliya) || 0
            });
        } else {
            const existing = groupedById.get(id);
            existing.weight += parseFloat(s.weight) || 0;
            existing.packs += parseInt(s.packs) || 0;
            existing.Kuliya += parseFloat(s.Kuliya) || 0;
        }
    });

    const uniqueSalesData = Array.from(groupedById.values());

    let totalSales = 0;
    let totalPacks = 0;
    let totalWeight = 0;
    let totalPackCost = 0;
    let totalKuliya = 0;
    const itemsList = [];

    uniqueSalesData.forEach((s, index) => {
        const weight = s.weight;
        const price = s.price_per_kg;
        const packs = s.packs;
        const packCost = s.CustomerPackCost;
        const kuliya = s.Kuliya;
        const itemTotal = weight * price;

        totalSales += itemTotal;
        totalPacks += packs;
        totalWeight += weight;
        totalPackCost += packs * packCost;
        totalKuliya += kuliya;

        itemsList.push({
            id: index + 1,
            name: s.item_name || 'Unknown',
            code: s.item_code || '',
            weight: weight,
            price: price,
            packs: packs,
            total: itemTotal
        });
    });

    const finalGrandTotal = totalSales + totalPackCost + totalKuliya + globalLoanAmount;

    const rs = (amount) => `${tr("රු.")} ${formatNumber(amount)}`;

    return A4BillDocument({
        partyLabel: tr("ගණුම්කරු:"),
        partyCode: customerName,
        billNo, date, time,
        width: billWidth,
        columns: [
            { title: '#', width: '7%', align: 'center' },
            { title: tr("අයිතමය"), width: '29%' },
            { title: tr("බර(kg)"), width: '17%', align: 'right' },
            { title: tr("මිල"), width: '16%', align: 'right' },
            { title: tr("මලු"), width: '9%', align: 'center' },
            { title: tr("එකතුව"), width: '22%', align: 'right' },
        ],
        rows: itemsList.map(item => [
            item.id, `${item.name} ${item.code}`, a4Amount(formatNumber(item.weight), 7), a4Amount(formatNumber(item.price), 6), item.packs, a4Amount(formatNumber(item.total)),
        ]),
        notesHtml: weightNotesHtml(uniqueSalesData),
        totalCells: ['', tr("එකතුව"), a4Amount(formatNumber(totalWeight), 7), '', totalPacks, a4Amount(formatNumber(totalSales))],
        totals: [
            { label: tr("භාණ්ඩ එකතුව:"), amount: rs(totalSales) },
            { label: tr("මලු වියදම:"), amount: rs(totalPackCost) },
            { label: tr("කුලිය:"), amount: rs(totalKuliya) },
            ...(globalLoanAmount !== 0 ? [{ label: tr("පෙර ණය:"), amount: rs(Math.abs(globalLoanAmount)) }] : []),
            { label: tr("මුළු ගෙවිය යුතු මුදල:"), amount: rs(finalGrandTotal), grand: true },
        ],
        summaryHtml: itemSummaryHtml(itemsList),
    });
};
