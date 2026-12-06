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
    <body>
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

            <div class="cb-summary">${summaryHtml}</div>
        </div>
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
        </style>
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
        </div>`;
};

// src/components/BillTemplates.jsx

export const A4BillHTML = ({ salesData, billNo, customerName, mobile, globalLoanAmount = 0, billWidth = '98mm', topMargin = '10mm' }) => {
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

    // ALL SIZES ARE NOW AT 65% OF ORIGINAL (multiplied by 0.65)
    const getStyles = (width) => {
        const widthNum = parseInt(width);

        let headerFontSize, shopFontSize, normalFontSize, smallFontSize, tinyFontSize;
        let tableHeaderFontSize, tableDataFontSize, totalRowFontSize, netTotalFontSize;

        if (widthNum <= 58) {
            headerFontSize = '2.9mm';    // 4.5mm × 0.65
            shopFontSize = '2.3mm';      // 3.5mm × 0.65
            normalFontSize = '2.3mm';    // 3.5mm × 0.65
            smallFontSize = '2.1mm';     // 3.2mm × 0.65
            tinyFontSize = '2mm';        // 3mm × 0.65
            tableHeaderFontSize = '2.1mm'; // 3.2mm × 0.65
            tableDataFontSize = '3.3mm';   // 5mm × 0.65
            totalRowFontSize = '2.5mm';    // 3.8mm × 0.65
            netTotalFontSize = '2.9mm';    // 4.5mm × 0.65
        } else if (widthNum <= 80) {
            headerFontSize = '3.6mm';    // 5.5mm × 0.65
            shopFontSize = '2.6mm';      // 4mm × 0.65
            normalFontSize = '2.6mm';    // 4mm × 0.65
            smallFontSize = '2.4mm';     // 3.7mm × 0.65
            tinyFontSize = '2.3mm';      // 3.5mm × 0.65
            tableHeaderFontSize = '2.4mm'; // 3.7mm × 0.65
            tableDataFontSize = '3.4mm';   // 5.3mm × 0.65
            totalRowFontSize = '2.7mm';    // 4.2mm × 0.65
            netTotalFontSize = '3.3mm';    // 5mm × 0.65
        } else {
            headerFontSize = '4.6mm';    // 7mm × 0.65
            shopFontSize = '2.9mm';      // 4.5mm × 0.65
            normalFontSize = '2.7mm';    // 4.2mm × 0.65
            smallFontSize = '2.6mm';     // 4mm × 0.65
            tinyFontSize = '2.4mm';      // 3.7mm × 0.65
            tableHeaderFontSize = '2.6mm'; // 4mm × 0.65
            tableDataFontSize = '3.6mm';   // 5.5mm × 0.65
            totalRowFontSize = '2.9mm';    // 4.5mm × 0.65
            netTotalFontSize = '3.6mm';    // 5.5mm × 0.65
        }

        return {
            containerWidth: width,
            headerFontSize,
            shopFontSize,
            normalFontSize,
            smallFontSize,
            tinyFontSize,
            tableHeaderFontSize,
            tableDataFontSize,
            totalRowFontSize,
            netTotalFontSize,
            padding: widthNum <= 58 ? '2mm' : '2.6mm',      // 3mm/4mm × 0.65
            cellPadding: widthNum <= 58 ? '1mm' : '1.3mm'  // 1.5mm/2mm × 0.65
        };
    };

    const styles = getStyles(billWidth);

    const ITEMS_PER_PAGE = 9;

    const splitItemsIntoPages = (items, itemsPerPage = 9) => {
        const pages = [];
        for (let i = 0; i < items.length; i += itemsPerPage) {
            pages.push(items.slice(i, i + itemsPerPage));
        }
        return pages;
    };

    const itemPages = splitItemsIntoPages(itemsList, ITEMS_PER_PAGE);

    const generatePage = (pageItems, pageNumber, isLastPage) => {
        const pageItemsRows = pageItems.map((item) => {
            return `
            <tr style="page-break-inside: avoid;">
                <td style="text-align: center; padding: ${styles.cellPadding}; font-size: ${styles.tableDataFontSize};">${item.id}</td>
                <td style="padding: ${styles.cellPadding}; font-size: ${styles.tableDataFontSize};">${item.name}<br><span style="font-size: ${parseFloat(styles.tableDataFontSize) * 0.9}mm;">${item.code}</span></td>
                <td class="text-right" style="padding: ${styles.cellPadding}; font-size: ${styles.tableDataFontSize};">${formatNumber(item.weight)}</td>
                <td class="text-right" style="padding: ${styles.cellPadding}; font-size: ${styles.tableDataFontSize};">${formatNumber(item.price)}</td>
                <td class="text-center" style="padding: ${styles.cellPadding}; font-size: ${styles.tableDataFontSize};">${item.packs}</td>
                <td class="text-right" style="padding: ${styles.cellPadding}; font-size: ${styles.tableDataFontSize};">${formatNumber(item.total)}</td>
            </tr>
        `;
        }).join('');

        let pageTotalSales = 0;
        let pageTotalPacks = 0;
        pageItems.forEach(item => {
            pageTotalSales += item.total;
            pageTotalPacks += item.packs;
        });

        return `
        <div class="receipt-container" style="page-break-after: ${isLastPage ? 'avoid' : 'always'};">
            ${pageNumber === 1 ? `
            <div class="header">
                <div class="shop-name">${SHOP_NAME}</div>
                <div class="shop-address">${tr("දඹුල්ල විශේෂ ආර්ථික මධ්‍යස්ථානය")}</div>
                <div class="shop-phone">${tr("දුරකථන:")} ${SHOP_PHONE}</div>
            </div>
            
            <div class="info-row" style="display: flex; justify-content: space-between; align-items: center;">
                <div style="font-size: 4.6mm; font-weight: bold;">${SHOP_STALL_NO}</div>
                <div style="font-size: 4.6mm; font-weight: bold;">${tr("ගණුම්කරු:")} ${(customerName || '').toUpperCase()}</div>
            </div>
            
            <div class="info-row">
                <div style="font-size: 3.6mm;">${tr("අංකය:")} ${billNo}</div>
                <div style="font-size: 3.6mm;">${tr("දිනය:")} ${date}</div>
            </div>
            ` : `
            <div class="header-continued">
                <div class="continued-label">${tr("(පිටුව")} ${pageNumber} / ${itemPages.length} ${tr("- කරුණාකර දිගටම කියවන්න)")}</div>
            </div>
            `}

            ${itemPages.length > 1 ? `
            <div style="margin-bottom: 1.3mm; font-size: ${styles.tinyFontSize}; text-align: center; font-weight: bold;">
                ${tr("පිටුව")} ${pageNumber} / ${itemPages.length}
            </div>
            ` : ''}

            <table>
                <colgroup>
                    <col style="width: 8%">
                    <col style="width: 32%">
                    <col style="width: 15%">
                    <col style="width: 15%">
                    <col style="width: 10%">
                    <col style="width: 20%">
                </colgroup>
                <thead>
                    <tr>
                        <th style="font-size: ${styles.tableHeaderFontSize};">#</th>
                        <th style="font-size: ${styles.tableHeaderFontSize};">${tr("අයිතමය")}</th>
                        <th style="font-size: ${styles.tableHeaderFontSize};">${tr("බර(kg)")}</th>
                        <th style="font-size: ${styles.tableHeaderFontSize};">${tr("මිල")}</th>
                        <th style="font-size: ${styles.tableHeaderFontSize};">${tr("මලු")}</th>
                        <th style="font-size: ${styles.tableHeaderFontSize};">${tr("එකතුව")}</th>
                    </tr>
                </thead>
                <tbody>
                    ${pageItemsRows || ''}
                </tbody>
                <tfoot>
                    <tr style="background: #f0f0f0;">
                        <td colspan="2" style="font-size: ${styles.smallFontSize}; font-weight: bold; padding: ${styles.cellPadding};">${tr("මෙම පිටුවේ එකතුව")}</td>
                        <td class="text-right" style="font-size: ${styles.smallFontSize}; font-weight: bold; padding: ${styles.cellPadding};">${formatNumber(pageTotalSales)}</td>
                        <td style="font-size: ${styles.smallFontSize}; font-weight: bold; padding: ${styles.cellPadding};"></td>
                        <td class="text-center" style="font-size: ${styles.smallFontSize}; font-weight: bold; padding: ${styles.cellPadding};">${pageTotalPacks}</td>
                        <td style="font-size: ${styles.smallFontSize}; font-weight: bold; padding: ${styles.cellPadding};"></td>
                    </tr>
                </tfoot>
            </table>

            ${isLastPage ? `
            <div class="totals-section">
                <div class="total-row"><span>${tr("භාණ්ඩ එකතුව:")}</span><span>${tr("රු.")} ${formatNumber(totalSales)}</span></div>
                <div class="total-row"><span>${tr("මලු වියදම:")}</span><span>${tr("රු.")} ${formatNumber(totalPackCost)}</span></div>
                <div class="total-row"><span>${tr("කුලිය:")}</span><span>${tr("රු.")} ${formatNumber(totalKuliya)}</span></div>
                ${globalLoanAmount !== 0 ? `<div class="total-row"><span>${tr("පෙර ණය:")}</span><span>${tr("රු.")} ${formatNumber(Math.abs(globalLoanAmount))}</span></div>` : ''}
                <div class="net-total">
                    <span>${tr("මුළු ගෙවිය යුතු මුදල:")}</span>
                    <span>${tr("රු.")} ${formatNumber(finalGrandTotal)}</span>
                </div>
            </div>

            <div class="item-summary" style="border-bottom: 0.3mm solid #000; padding: 2mm 1mm; font-size: ${styles.smallFontSize}; font-weight: bold;">${itemSummaryHtml(itemsList)}</div>
            
            <div class="footer">
                ${tr("*** ස්තුතියි! නැවත පැමිණෙන්න ***")}
                <div style="margin-top: 1mm; font-size: ${styles.tinyFontSize};">${date} | ${time}</div>
            </div>
            ` : `
            <div class="footer" style="margin-top: 2.6mm; text-align: center; font-size: ${styles.smallFontSize}; border-top: 0.3mm dashed #000; padding-top: 1.6mm;">
                ${tr("*** කරුණාකර පහත පිටුවට හැරෙන්න ***")}
            </div>
            `}
        </div>
    `;
    };

    let allPagesHTML = '';
    if (itemsList.length === 0) {
        allPagesHTML = `
            <div class="receipt-container">
                <div class="header">
                    <div class="shop-name">${SHOP_NAME}</div>
                    <div class="shop-address">${tr("දඹුල්ල විශේෂ ආර්ථික මධ්‍යස්ථානය")}</div>
                    <div class="shop-phone">${tr("දුරකථන:")} ${SHOP_PHONE}</div>
                </div>
                
                <div class="info-row" style="display: flex; justify-content: space-between; align-items: center;">
                    <div style="font-size: 4.6mm; font-weight: bold;">${SHOP_STALL_NO}</div>
                    <div style="font-size: 4.6mm; font-weight: bold;">${tr("ගණුම්කරු:")} ${(customerName || '').toUpperCase()}</div>
                </div>
                
                <div class="info-row">
                    <div style="font-size: 3.6mm;">${tr("අංකය:")} ${billNo}</div>
                    <div style="font-size: 3.6mm;">${tr("දිනය:")} ${date}</div>
                </div>
                
                <div style="text-align: center; padding: 6.5mm; font-size: ${styles.normalFontSize}; font-weight: bold;">
                    ${tr("අයිතම නොමැත")}
                </div>
                
                <div class="footer">
                    ${tr("*** ස්තුතියි! නැවත පැමිණෙන්න ***")}
                    <div style="margin-top: 1mm; font-size: ${styles.tinyFontSize};">${date} | ${time}</div>
                </div>
            </div>
        `;
    } else {
        itemPages.forEach((page, idx) => {
            allPagesHTML += generatePage(page, idx + 1, idx === itemPages.length - 1);
        });
    }

    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        * { 
            margin: 0; 
            padding: 0; 
            box-sizing: border-box; 
            -webkit-print-color-adjust: exact; 
            print-color-adjust: exact;
        }
        
        body { 
            font-family: 'Iskoola Pota', Arial, sans-serif; 
            background: #f0f0f0; 
            padding: 0;
            margin: 0;
        }

        .receipt-container { 
            width: ${styles.containerWidth}; 
            max-width: ${styles.containerWidth};
            min-width: ${styles.containerWidth};
            background: white;
            padding: ${styles.padding};
            margin: ${topMargin} auto 0 auto;
            box-shadow: 0 0 10px rgba(0,0,0,0.1);
            page-break-after: always;
            page-break-inside: avoid;
        }

        @media print {
            body { 
                background: white; 
                padding: 0; 
                margin: 0;
            }
            .receipt-container { 
                box-shadow: none; 
                margin: 0 auto !important;
                page-break-after: always;
                page-break-inside: avoid;
            }
            /* A4 sheet with a margin inside the printer's printable area, so nothing is cut off */
            @page { 
                size: A4 portrait;
                margin: 12mm 10mm;
            }
        }

        div, span, p, td, th, strong, .shop-name, .shop-address, .shop-phone, 
        .info-row, .total-row, .net-total, .footer, .header-continued { 
            color: #000 !important; 
            font-weight: bold !important; 
        }

        .header { 
            text-align: center; 
            border-bottom: 0.5mm solid #000; 
            padding-bottom: 1.6mm; 
            margin-bottom: 1.6mm; 
        }
        
        .header-continued {
            text-align: center;
            border-bottom: 0.3mm solid #000;
            padding-bottom: 1.3mm;
            margin-bottom: 1.6mm;
        }
        
        .continued-label {
            font-size: ${styles.smallFontSize};
            font-weight: bold;
            color: #333;
        }
        
        .shop-name { 
            font-size: ${styles.headerFontSize}; 
            margin-bottom: 1mm; 
            font-weight: 900 !important;
            color: #000 !important;
        }
        .shop-address, .shop-phone { 
            font-size: ${styles.shopFontSize}; 
            margin: 0.7mm 0; 
            font-weight: bold;
        }

        .info-row { 
            display: flex; 
            justify-content: space-between; 
            margin-bottom: 1.6mm; 
            padding: 1.3mm; 
            border: 0.3mm solid #000; 
            font-size: ${styles.normalFontSize};
            font-weight: bold;
        }

        table { 
            width: 100%; 
            border-collapse: collapse; 
            margin-bottom: 1.6mm;
            table-layout: fixed;
        }
        
        th { 
            border: 0.3mm solid #000; 
            padding: ${styles.cellPadding}; 
            background: #eee; 
            font-weight: bold;
        }
        
        td { 
            border: 0.2mm solid #000; 
            vertical-align: top;
            font-weight: bold;
        }

        .text-right { text-align: right; }
        .text-center { text-align: center; }

        .totals-section { 
            margin-top: 1.6mm; 
            border-top: 0.3mm solid #000; 
            padding-top: 1.6mm;
        }
        
        .total-row { 
            display: flex; 
            justify-content: space-between; 
            padding: 1mm 0; 
            font-size: ${styles.totalRowFontSize};
            font-weight: bold;
        }
        
        .net-total { 
            display: flex; 
            justify-content: space-between; 
            padding: 1.6mm 1mm; 
            border-top: 0.5mm solid #000; 
            border-bottom: 0.5mm solid #000;
            font-size: ${styles.netTotalFontSize};
            margin-top: 1.3mm; 
            background: #f9f9f9;
            font-weight: bold;
        }

        .footer { 
            margin-top: 2.6mm; 
            text-align: center; 
            font-size: ${styles.smallFontSize}; 
            border-top: 0.3mm dashed #000; 
            padding-top: 1.6mm; 
            font-weight: bold;
        }
    </style>
</head>
<body>
    ${allPagesHTML}
</body>
</html>`;
};