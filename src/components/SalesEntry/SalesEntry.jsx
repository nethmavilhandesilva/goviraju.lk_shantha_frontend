import React, { useState, useEffect, useMemo, useRef, useCallback, useLayoutEffect } from "react";
import Select from "react-select";
import Layout from "../Layout/Layout";
import '../../App.css';
import api from "../../api";
import AdminView from "../AdminView";
import { ThermalBillHTML, A4BillHTML } from '../BillTemplates';
import ImagePreviewModal from '../ImagePreviewModal';
import { SHOP_PHONE } from '../../config/shop';
import { BACKEND_URL } from '../../config/paths';
import { printHtml } from '../../utils/printHtml';
import PrintPreviewDialog from '../PrintPreviewDialog';
import { tr } from '../../i18n';
import { useMaster, queryClient, salesKey } from '../../lib/queryClient';

const EMPTY_LIST = [];

// How often the billing screen re-reads the open sales list (other PCs' bills show up within this time)
const SALES_POLL_MS = 15000;
// Bill buttons drawn per sidebar before "show more"
const SIDEBAR_PAGE = 150;
// New bill lines are queued here and saved together in ONE request (each request to the server
// costs ~0.3 s and the server takes them one at a time, so one request per line made F1/F5 wait
// for every line). The queue is kept in localStorage so a reload or crash never loses a line.
const SAVE_QUEUE_KEY = 'sales-save-queue-v1';
const SAVE_BATCH_DELAY_MS = 1000; // send this long after the last Enter
const SAVE_BATCH_MAX = 10;        // ...or as soon as this many lines are waiting
const newClientKey = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

const routes = {
    nextBillNo: "/sales/next-bill-no",
    emailBill: "/sales/email-bill",
    markPrinted: "/sales/mark-printed",
    confirmPrint: "/sales/confirm-print",
    cancelPrint: "/sales/cancel-print",
    getLoanAmount: "/get-loan-amount",
    markAllProcessed: "/sales/mark-all-processed",
    givenAmount: "/sales",
    sales: "/sales",
    bulkStore: "/sales/bulk-store",
    customers: "/customers",
    items: "/items",
    suppliers: "/suppliers",
    getCustomerGivenAmount: "/sales/customer/given-amount",
    bulkUpdateCustomer: "/sales/bulk-update-supplier",
    ttsSpeak: "/tts/speak"
};

// --- Sinhala number-to-words + speech announcement for the bill total (F1 print) ---
const numberToSinhalaWords = (num) => {
    const ones = ['', 'එක', 'දෙක', 'තුන', 'හතර', 'පහ', 'හය', 'හත', 'අට', 'නවය'];
    const teens = ['දහය', 'එකොළහ', 'දොළහ', 'දහතුන', 'දාහතර', 'පහළොව්', 'දහසය', 'දාහත', 'දහඅට', 'දහනවය'];
    const tensPrefix = ['', '', 'විසි', 'තිස්', 'හතළිස්', 'පණස්', 'හැට', 'හැත්තෑ', 'අසූ', 'අනූ'];
    const tensStandalone = ['', '', 'විස්ස', 'තිහ', 'හතළිහ', 'පනහ', 'හැට', 'හැත්තෑව', 'අසූව', 'අනූව'];
    const hundredsWord = ['', 'එකසිය', 'දෙසිය', 'තුන්සිය', 'හාරසිය', 'පන්සිය', 'හයසිය', 'හත්සිය', 'අටසිය', 'නවසිය'];

    const twoDigits = (n) => {
        if (n === 0) return '';
        if (n < 10) return ones[n];
        if (n < 20) return teens[n - 10];
        const t = Math.floor(n / 10);
        const o = n % 10;
        return o === 0 ? tensStandalone[t] : tensPrefix[t] + ones[o];
    };

    const threeDigits = (n) => {
        const h = Math.floor(n / 100);
        const rest = n % 100;
        const parts = [];
        if (h > 0) parts.push(hundredsWord[h]);
        if (rest > 0) parts.push(twoDigits(rest));
        return parts.join(' ');
    };

    const groupWords = (n, suffix) => (n > 0 ? `${threeDigits(n)} ${suffix}` : '');

    let n = Math.round(Math.abs(num));
    if (n === 0) return 'බිංදුව';

    const crore = Math.floor(n / 10000000); n %= 10000000;
    const lakh = Math.floor(n / 100000); n %= 100000;
    const thousand = Math.floor(n / 1000); n %= 1000;
    const rest = n;

    const parts = [];
    if (crore > 0) parts.push(groupWords(crore, 'කෝටි'));
    if (lakh > 0) parts.push(groupWords(lakh, 'ලක්ෂ'));
    if (thousand > 0) parts.push(groupWords(thousand, 'දහස්'));
    if (rest > 0) parts.push(threeDigits(rest));

    return parts.join(' ').trim();
};

// Fetches Sinhala speech audio from the backend (Google Cloud TTS proxy, cached server-side
// by text) once, then plays that single clip back-to-back `times` times.
const speakSinhalaBillTotal = async (amount, times = 3) => {
    const words = numberToSinhalaWords(amount);
    const text = `බිල්පත් එකතුව රුපියල් ${words} යි`;
    try {
        const res = await api.post(routes.ttsSpeak, { text });
        const audioContent = res.data?.audioContent;
        if (!audioContent) throw new Error("No audio returned from TTS endpoint");
        const audioSrc = `data:audio/mp3;base64,${audioContent}`;

        for (let i = 0; i < times; i++) {
            await new Promise((resolve) => {
                const audioEl = new Audio(audioSrc);
                audioEl.onended = resolve;
                audioEl.onerror = resolve;
                audioEl.play().catch(resolve);
            });
        }
    } catch (e) {
        console.warn("Sinhala bill total announcement failed:", e);
    }
};

// --- Sub-Components  ---
const BreakdownDisplay = ({ sale, formatDecimal }) => {
    if (!sale?.breakdown_history) return null;
    let history = [];
    try {
        history = typeof sale.breakdown_history === 'string' ? JSON.parse(sale.breakdown_history) : sale.breakdown_history;
    } catch (e) { return null; }
    if (!Array.isArray(history) || history.length < 2) return null;

    return (
        <div className="mt-4 p-3 bg-white rounded-lg border-2 border-blue-500 shadow-sm" style={{ width: '450px', margin: '10px auto' }}>
            <div style={{ maxHeight: '150px' }}>
                <table className="w-full text-xs text-black" style={{ marginTop: "-6px" }}>
                    <thead>
                        <tr className="text-gray-500 border-b">
                            <th className="text-left py-1">{tr("(වේලාව)")}</th>
                            <th className="text-right py-1">{tr("(බර)")}</th>
                            <th className="text-right py-1">{tr("(මලු)")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {history.map((entry, i) => (
                            <tr key={i} className="border-b border-gray-50 last:border-0">
                                <td className="py-1 text-white">{entry.time}</td>
                                <td className="py-1 text-right font-bold text-white">{formatDecimal(entry.weight)} kg</td>
                                <td className="py-1 text-right font-bold text-white">{entry.packs}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="mt-2 pt-1 border-t-2 border-blue-200 text-right font-black text-sm text-black">
                Total: {formatDecimal(sale.weight)}kg / {sale.packs}p
            </div>
        </div>
    );
};

//customer list section
const CustomerList = React.memo(({ customers, type, searchQuery, onSearchChange, selectedPrintedCustomer, selectedUnprintedCustomer, handleCustomerClick, formatDecimal, allSales, lastUpdate, isCashFilterActive, toggleCashFilter }) => {
    // Groups (and each group's sales) are built in ONE pass over the day's sales and kept until the
    // sales change. The list used to scan all sales again for every bill it showed, so drawing it
    // cost bills × sales: fine in the morning, very slow by evening (and it ran on every click,
    // refresh and window focus).
    const { printedCustomerGroups, unprintedCustomerMap, salesByGroup } = useMemo(() => {
        const groups = {};
        const customerMap = {};
        const byGroup = new Map();
        if (type === "printed") {
            for (const sale of allSales) {
                if (sale.bill_printed !== 'Y' || !sale.bill_no) continue;
                const groupKey = `${sale.customer_code}-${sale.bill_no}`;
                // Same lines the old per-bill filter found (customer + bill, before the cash/credit filter)
                if (!byGroup.has(groupKey)) byGroup.set(groupKey, []);
                byGroup.get(groupKey).push(sale);
                if (isCashFilterActive) {
                    // When ticked: show only 'N' (Cash)
                    if (sale.credit_transaction !== 'Y') continue;
                } else {
                    // When unticked (Default): show only 'Y' (Credit)
                    if (sale.credit_transaction !== 'N') continue;
                }
                if (!groups[groupKey]) groups[groupKey] = {
                    customerCode: sale.customer_code,
                    billNo: sale.bill_no,
                    displayText: sale.customer_code
                };
            }
        } else {
            for (const sale of allSales) {
                const isUnprinted = sale.bill_printed === 'N' || !sale.bill_printed || sale.bill_printed === '';
                if (!isUnprinted) continue;
                const customerCode = sale.customer_code;
                if (!byGroup.has(customerCode)) byGroup.set(customerCode, []);
                byGroup.get(customerCode).push(sale);
                if (sale.bill_printed !== 'N') continue;
                const ts = sale.timestamp || sale.created_at || sale.date || sale.id;
                if (!customerMap[customerCode] || new Date(ts) > new Date(customerMap[customerCode].latestTimestamp)) {
                    customerMap[customerCode] = { customerCode, latestTimestamp: ts, originalItem: customerCode };
                }
            }
        }
        return { printedCustomerGroups: groups, unprintedCustomerMap: customerMap, salesByGroup: byGroup };
    }, [allSales, type, isCashFilterActive]);

    const filteredPrintedGroups = useMemo(() => {
        if (type !== "printed") return [];
        let groupsArray = Object.values(printedCustomerGroups);
        if (searchQuery) {
            const lowerQuery = searchQuery.toLowerCase();
            groupsArray = groupsArray.filter(g => g.customerCode.toLowerCase().startsWith(lowerQuery) || g.billNo.toString().toLowerCase().startsWith(lowerQuery) || g.displayText.toLowerCase().startsWith(lowerQuery));
        }
        return groupsArray.sort((a, b) => (parseInt(b.billNo) || 0) - (parseInt(a.billNo) || 0));
    }, [printedCustomerGroups, searchQuery, type]);

    const filteredUnprintedCustomers = useMemo(() => {
        if (type !== "unprinted") return [];
        let customersArray = Object.values(unprintedCustomerMap);
        if (searchQuery) customersArray = customersArray.filter(c => c.customerCode.toLowerCase().startsWith(searchQuery.toLowerCase()));
        return customersArray.sort((a, b) => new Date(b.latestTimestamp) - new Date(a.latestTimestamp));
    }, [unprintedCustomerMap, searchQuery, type]);

    const allDisplayItems = type === "printed" ? filteredPrintedGroups : filteredUnprintedCustomers;
    // Draw the newest bills only; by evening there are hundreds and drawing every button slows each
    // click. "Show more" adds more, and the search box always searches all of them.
    const [visibleCount, setVisibleCount] = useState(SIDEBAR_PAGE);
    const displayItems = searchQuery ? allDisplayItems : allDisplayItems.slice(0, visibleCount);
    const hiddenCount = allDisplayItems.length - displayItems.length;
    const isSelected = (item) => type === "printed" ? selectedPrintedCustomer === `${item.customerCode}-${item.billNo}` : selectedUnprintedCustomer === item.customerCode;

    return (
        <div key={type} className="w-full shadow-xl rounded-xl overflow-y-auto border border-black" style={{ backgroundColor: "#1ec139ff", maxHeight: "80.5vh", overflowY: "auto" }}>
            <div style={{ backgroundColor: "#006400" }} className="p-1 rounded-t-xl">
                <div className="flex items-center justify-center gap-2 mb-1">
                    <h2 className="font-bold text-white whitespace-nowrap" style={{ fontSize: '14px' }}>
                        {type === "printed" ? tr("මුද්‍රණය කළ") : tr("මුද්‍රණය නොකළ")}
                    </h2>

                    {/* Only show the checkbox for the "printed" column */}
                    {type === "printed" && (
                        <div onClick={() => toggleCashFilter()} className="cursor-pointer transition-all border border-white rounded" style={{ width: '18px', height: '18px', backgroundColor: isCashFilterActive ? '#2563eb' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: '90px', marginTop: '-22px' }}>
                            {isCashFilterActive && <span style={{ color: 'white', fontSize: '12px', fontWeight: 'bold' }}>✓</span>}
                        </div>
                    )}
                </div>

                <input
                    type="text"
                    name={`${type}-customer-search`}
                    autoComplete="off"
                    placeholder={`${tr("සෙවීම")} ${type === "printed" ? tr("බිල්පත් අංකය/කේතය...") : tr("ගනුදෙනු කේතය...")}`}
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value.toUpperCase())}
                    className="px-4 py-0.5 border rounded-xl focus:ring-2 focus:ring-blue-300 uppercase block mx-auto"
                    style={{ width: '169px' }}
                />
            </div>
            <div className="py-1">
                {displayItems.length === 0 ? (<p className="text-gray-700 p-2 text-center text-xs">{tr("වාර්තා නොමැත.")}</p>) : (
                    <ul className="flex flex-col px-1">
                        {displayItems.map((item) => {
                            let customerCode, displayText, billSales;
                            if (type === "printed") {
                                customerCode = item.customerCode;
                                // Show customer_code-bill_no in the printed section without total amount
                                displayText = `${item.customerCode}-${item.billNo}`;
                                billSales = salesByGroup.get(`${item.customerCode}-${item.billNo}`) || [];
                            } else {
                                customerCode = item.customerCode;
                                displayText = item.customerCode;
                                billSales = salesByGroup.get(item.customerCode) || [];
                            }
                            const isItemSelected = isSelected(item);
                            // Remove the total amount from button text
                            const buttonText = displayText.replace(/\n/g, ' ');

                            return (
                                <li key={type === "printed" ? `${item.customerCode}-${item.billNo}` : item.customerCode} className="flex">
                                    <button
                                        onClick={() => handleCustomerClick(type, customerCode, item.billNo || null, billSales)}
                                        className={`py-1 mb-2 rounded-xl border ${isItemSelected ? "border-blue-600" : "bg-gray-50 hover:bg-gray-100 border-gray-200"}`}
                                        style={isItemSelected ? { backgroundColor: '#93C5FD', paddingLeft: '05px', width: '280px', textAlign: 'left' } : { paddingLeft: '1px', width: '280px', textAlign: 'left' }}
                                    >
                                        <span
                                            style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'inherit', width: '100%' }}
                                            className={`font-semibold ${isItemSelected ? 'text-black' : 'text-gray-700'}`}
                                            title={buttonText}
                                        >
                                            {buttonText}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                        {hiddenCount > 0 && (
                            <li className="flex">
                                <button type="button" onClick={() => setVisibleCount(c => c + SIDEBAR_PAGE)}
                                    className="py-1 mb-2 rounded-xl border bg-white hover:bg-gray-100 border-gray-300 font-semibold text-gray-700"
                                    style={{ width: '280px' }}>
                                    {tr("තවත් පෙන්වන්න")} ({hiddenCount})
                                </button>
                            </li>
                        )}
                    </ul>
                )}
            </div>
        </div>
    );
});

const ItemSummary = ({ sales }) => {

    const formatWeight = (value) => {
        if (!value) return "0";
        const num = parseFloat(value);
        return num % 1 === 0 ? num.toString() : num.toFixed(1);
    };

    const formatPacks = (value) => {
        if (!value) return "0";
        return parseInt(value).toString();
    };

    const summary = useMemo(() => {
        const result = {};
        sales.forEach(sale => {
            const itemName = sale.item_name || 'Unknown';
            if (!result[itemName]) result[itemName] = { totalWeight: 0, totalPacks: 0 };
            result[itemName].totalWeight += parseFloat(sale.weight) || 0;
            result[itemName].totalPacks += parseInt(sale.packs) || 0;
        });
        return result;
    }, [sales]);

    if (Object.keys(summary).length === 0) return null;

    const items = Object.entries(summary);

    const rows = [];
    for (let i = 0; i < items.length; i += 3) {
        rows.push(items.slice(i, i + 3));
    }

    return (
        <div style={{
            width: '100%',
            backgroundColor: '#ffffff',
            color: '#000000',
            fontFamily: "'Segoe UI', Tahoma",
            marginTop: '10px'
        }}>
            <div style={{
                textAlign: 'center',
                marginBottom: '10px'
            }}>
                <span style={{ fontSize: '18px', fontWeight: '800' }}>Item Summary</span>
            </div>

            {rows.map((row, rowIndex) => (
                <div
                    key={rowIndex}
                    style={{
                        display: 'flex',
                        gap: '10px',
                        marginBottom: '5px',
                        backgroundColor: '#ffffff'
                    }}
                >
                    {row.map(([itemName, data]) => (
                        <div key={itemName} style={{ flex: 1 }}>

                            {/* Compact format */}
                            <span style={{
                                fontSize: '16px',
                                fontWeight: '700',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                display: 'block'
                            }}>
                                {itemName}: {formatWeight(data.totalWeight)}kg/{formatPacks(data.totalPacks)}p
                            </span>

                        </div>
                    ))}

                    {row.length < 3 &&
                        Array.from({ length: 3 - row.length }).map((_, idx) => (
                            <div key={idx} style={{ flex: 1 }} />
                        ))
                    }
                </div>
            ))}
        </div>
    );
};


const SalesSummaryFooter = ({ sales, formatDecimal }) => {
    const totals = useMemo(() => {
        return sales.reduce((acc, s) => {
            const weight = parseFloat(s.weight) || 0;
            const price = parseFloat(s.price_per_kg) || 0;
            const packs = parseFloat(s.packs) || 0;
            const packCost = parseFloat(s.CustomerPackCost) || 0;
            const packLabour = parseFloat(s.CustomerPackLabour) || 0;
            acc.billTotal += (weight * price);
            acc.totalBagPrice += (packs * packCost);
            acc.totalLabour += (packs * packLabour);
            acc.totalKuliya += parseFloat(s.Kuliya) || 0;
            return acc;
        }, { billTotal: 0, totalBagPrice: 0, totalLabour: 0, totalKuliya: 0 });
    }, [sales]);

    const finalPayable = totals.billTotal + totals.totalBagPrice + totals.totalKuliya;

    return (
        <div className="sales-totals-bar flex flex-row flex-nowrap items-center justify-between w-full p-2 mt-2 rounded-xl border-2 border-blue-500 bg-gray-900 text-white font-bold shadow-lg overflow-hidden">
            <div className="flex items-center gap-4 px-3 border-r border-gray-700 flex-1 justify-center">
                <span className="text-gray-400 uppercase text-[10px] whitespace-nowrap">{tr("එකතුව:")}</span>
                <span className="text-white text-sm whitespace-nowrap" style={{ marginLeft: '6px' }}>
                    {formatDecimal(totals.billTotal)}
                </span>

            </div>
            <div className="flex items-center gap-2 px-3 border-r border-gray-700 flex-1 justify-center" style={{ marginLeft: '20px', transform: 'translateY(-24px)' }}>
                <span className="text-gray-400 uppercase text-[10px] whitespace-nowrap" style={{ marginLeft: '140px' }}>{tr("බෑග් මිල:")}</span>
                <span className="text-white text-sm whitespace-nowrap" style={{ marginLeft: '6px' }}>{formatDecimal(totals.totalBagPrice)}</span>
            </div>
            <div className="flex flex-row items-center whitespace-nowrap px-4 border-r border-gray-700 h-full ml-auto" style={{ transform: 'translateY(-48px)' }}>
                <span className="text-gray-400 uppercase text-[10px] mr-2" style={{ marginLeft: '310px' }}>{tr("කාම්කරු:")}</span>
                <span className="font-bold text-sm" style={{ marginLeft: '6px' }}>0</span>
            </div>
            <div className="flex flex-row items-center whitespace-nowrap px-4 border-r border-gray-700 h-full ml-auto" style={{ transform: 'translateY(-72px)' }}>
                <span className="text-gray-400 uppercase text-[10px] mr-2" style={{ marginLeft: '480px' }}>{tr("ගෙවිය:")}</span>
                <span className="font-bold text-sm text-yellow-400" style={{ marginLeft: '6px' }}>{formatDecimal(finalPayable)}</span>
                <span className="text-gray-400 text-[10px]" style={{ marginLeft: '6px' }}>{tr("(කුලිය:")} {formatDecimal(totals.totalKuliya)})</span>
            </div>
        </div>
    );
};

// --- Main Export Component ---
// Hoisted to module scope so it keeps a stable identity across SalesEntry re-renders.
// Defined inside SalesEntry, the 5s sales poll made React remount it on every render,
// wiping the typed customer code and stealing focus from the input.
const ContextMenu = React.memo(({ show, onClose, onUpdate, selectionCriteria, selectedCount }) => {
    const [localCustomerCode, setLocalCustomerCode] = React.useState('');

    React.useEffect(() => {
        if (show) {
            setLocalCustomerCode('');
        }
    }, [show]);

    const handleInputChange = (e) => {
        const value = e.target.value.toUpperCase();
        setLocalCustomerCode(value);
    };

    const handleUpdate = () => {
        if (localCustomerCode.trim()) {
            onUpdate(localCustomerCode.trim().toUpperCase());
            setLocalCustomerCode('');
        } else {
            alert("Please enter a customer code");
        }
    };

    const handleClose = () => {
        setLocalCustomerCode('');
        onClose();
    };

    if (!show) return null;

    return (
        <>
            {/* Backdrop Overlay */}
            <div
                style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(0, 0, 0, 0.5)',
                    backdropFilter: 'blur(4px)',
                    zIndex: 9999
                }}
                onClick={handleClose}
            />

            {/* Modal Container */}
            <div
                style={{
                    position: 'fixed',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    backgroundColor: '#ffffff',
                    borderRadius: '16px',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                    zIndex: 10000,
                    width: '90%',
                    maxWidth: '450px',
                    maxHeight: '90vh',
                    overflow: 'auto'
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <style>{`
                @keyframes fadeIn { 
                    from { opacity: 0; } 
                    to { opacity: 1; } 
                } 
                .modal-button { 
                    transition: all 0.2s ease; 
                    cursor: pointer; 
                } 
                .modal-button:hover { 
                    transform: translateY(-1px); 
                    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15); 
                } 
                .modal-button:active { 
                    transform: translateY(0); 
                }
            `}</style>

                {/* Header with Icon */}
                <div style={{
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    padding: '12px 20px',
                    borderTopLeftRadius: '16px',
                    borderTopRightRadius: '16px',
                    color: 'white'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                            width: '32px',
                            height: '32px',
                            background: 'rgba(255, 255, 255, 0.2)',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '16px'
                        }}>
                            ⚡
                        </div>
                        <div>
                            <h2 style={{
                                margin: 0,
                                fontSize: '16px',
                                fontWeight: 'bold',
                                letterSpacing: '-0.5px'
                            }}>
                                Bulk Update Customer
                            </h2>
                            <p style={{
                                margin: '2px 0 0 0',
                                fontSize: '11px',
                                opacity: 0.9
                            }}>
                                Update multiple customer codes at once
                            </p>
                        </div>
                    </div>
                </div>

                {/* Content */}
                <div style={{ padding: '16px 20px' }}>
                    {/* Selection Criteria Card */}
                    {selectionCriteria && (
                        <div style={{
                            background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
                            borderRadius: '10px',
                            padding: '10px 12px',
                            marginBottom: '16px',
                            border: '1px solid #fbbf24'
                        }}>
                            <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                marginBottom: '8px'
                            }}>
                                <span style={{ fontSize: '14px' }}>📋</span>
                                <span style={{
                                    fontWeight: 'bold',
                                    fontSize: '11px',
                                    color: '#92400e',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.5px'
                                }}>
                                    Current Selection
                                </span>
                            </div>

                            <div style={{ display: 'grid', gap: '6px' }}>
                                <div style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    padding: '6px 8px',
                                    background: 'white',
                                    borderRadius: '6px'
                                }}>
                                    <span style={{ fontSize: '11px', color: '#78350f' }}>Customer:</span>
                                    <span style={{
                                        fontWeight: 'bold',
                                        fontSize: '12px',
                                        color: '#92400e',
                                        fontFamily: 'monospace'
                                    }}>
                                        {selectionCriteria.customer_code}
                                    </span>
                                </div>

                                <div style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    padding: '6px 8px',
                                    background: 'white',
                                    borderRadius: '6px'
                                }}>
                                    <span style={{ fontSize: '11px', color: '#78350f' }}>Item:</span>
                                    <span style={{
                                        fontWeight: 'bold',
                                        fontSize: '12px',
                                        color: '#92400e',
                                        fontFamily: 'monospace'
                                    }}>
                                        {selectionCriteria.item_code}
                                    </span>
                                </div>

                                <div style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    padding: '6px 8px',
                                    background: '#10b981',
                                    borderRadius: '6px',
                                    color: 'white'
                                }}>
                                    <span style={{ fontSize: '11px' }}>Selected:</span>
                                    <span style={{
                                        fontWeight: 'bold',
                                        fontSize: '14px'
                                    }}>
                                        {selectedCount || 0}
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Input Field */}
                    <div style={{ marginBottom: '20px' }}>
                        <label style={{
                            display: 'block',
                            marginBottom: '6px',
                            fontWeight: '600',
                            fontSize: '12px',
                            color: '#374151'
                        }}>
                            ✏️ New Customer Code
                        </label>
                        <input
                            type="text"
                            value={localCustomerCode}
                            onChange={handleInputChange}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleUpdate();
                                }
                            }}
                            style={{
                                width: '100%',
                                padding: '10px 12px',
                                border: '2px solid #e5e7eb',
                                borderRadius: '10px',
                                fontSize: '13px',
                                fontWeight: '500',
                                transition: 'all 0.2s ease',
                                outline: 'none',
                                boxSizing: 'border-box',
                                fontFamily: 'monospace'
                            }}
                            onFocus={(e) => {
                                e.target.style.borderColor = '#667eea';
                                e.target.style.boxShadow = '0 0 0 3px rgba(102, 126, 234, 0.1)';
                            }}
                            onBlur={(e) => {
                                e.target.style.borderColor = '#e5e7eb';
                                e.target.style.boxShadow = 'none';
                            }}
                            autoFocus
                            placeholder="e.g., CUST001"
                        />
                    </div>

                    {/* Primary Action Button */}
                    <button
                        onClick={handleUpdate}
                        className="modal-button"
                        style={{
                            width: '100%',
                            padding: '12px',
                            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                            color: 'white',
                            border: 'none',
                            borderRadius: '10px',
                            cursor: 'pointer',
                            fontWeight: 'bold',
                            fontSize: '14px',
                            marginBottom: '0'
                        }}
                    >
                        🚀 Update {selectedCount || 0} Record{selectedCount !== 1 ? 's' : ''}
                    </button>
                </div>

                {/* Footer with Close Button */}
                <div style={{
                    padding: '12px 20px',
                    background: '#f9fafb',
                    borderBottomLeftRadius: '16px',
                    borderBottomRightRadius: '16px',
                    borderTop: '1px solid #e5e7eb',
                    display: 'flex',
                    justifyContent: 'flex-end'
                }}>
                    <button
                        onClick={handleClose}
                        style={{
                            padding: '6px 16px',
                            background: 'transparent',
                            border: '1px solid #e5e7eb',
                            borderRadius: '6px',
                            color: '#6b7280',
                            fontSize: '12px',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                            fontWeight: '500'
                        }}
                        onMouseEnter={(e) => {
                            e.target.style.background = '#f3f4f6';
                            e.target.style.borderColor = '#d1d5db';
                        }}
                        onMouseLeave={(e) => {
                            e.target.style.background = 'transparent';
                            e.target.style.borderColor = '#e5e7eb';
                        }}
                    >
                        Cancel (ESC)
                    </button>
                </div>
            </div>
        </>
    );
});

// One shared formatter: creating an Intl.NumberFormat per call was the most expensive part of
// re-rendering the tables on every keystroke.
const decimalFormatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatDecimal = (value) => decimalFormatter.format(Number(value || 0));

// Tick "1 kg less + Rs. 100" on the billing screen: every NEW line weighs 1 kg less and its pack
// cost is Rs. 100 more. Same numbers as Sale::TICK_KG / TICK_PACK_COST in the backend.
const TICK_KG = 1;
const TICK_PACK_COST = 100;
const round3 = (n) => Math.round(n * 1000) / 1000;
const initialFormData = { customer_code: "", customer_name: "", supplier_code: "", code: "", item_code: "", item_name: "", weight: "", price_per_kg: "", pack_due: "", total: "", packs: "", given_amount: "", pack_cost: "", telephone_no: "", kuliya: "", };
const fieldOrder = ["telephone_no", "customer_code_input", "customer_code_select", "supplier_code", "item_code_select", "weight", "price_per_kg_grid_item", "packs", "kuliya"];
const skipMap = { telephone_no: "customer_code_input", customer_code_input: "supplier_code", customer_code_select: "supplier_code", given_amount: "supplier_code", supplier_code: "item_code_select", item_code_select: "weight", price_per_kg: "packs", price_per_kg_grid_item: "packs", packs: "kuliya", kuliya: null };

// Printed-bill keys are "CUSTOMERCODE-BILLNO". Customer codes can contain dashes themselves
// (e.g. B-2-6), so split at the LAST dash: "B-2-6-1424" -> ["B-2-6", "1424"]
const splitPrintedKey = (key) => {
    const i = String(key).lastIndexOf('-');
    return i < 0 ? [String(key), ''] : [String(key).slice(0, i), String(key).slice(i + 1)];
};

export default function SalesEntry({ printMode: propPrintMode = 'thermal', setPrintMode: propSetPrintMode }) {
    const [localPrintMode, setLocalPrintMode] = useState(propPrintMode || 'thermal');

    // Use propPrintMode if available, otherwise use local state
    const printMode = propPrintMode || localPrintMode;
    const setPrintMode = propSetPrintMode || setLocalPrintMode;
    // True until the first load of sales data finishes (drives the records table's loading row)
    // Open sales already in memory (from the last visit to this screen) show at once while they refresh
    const [cachedOpenSales] = useState(() => queryClient.getQueryData(salesKey));
    const [isLoadingAllSales, setIsLoadingAllSales] = useState(!cachedOpenSales);
    // Last printed bill's final total, persisted in localStorage so it survives reloads/navigation
    // Bill waiting in the app's own print window (F1): nothing is marked printed until Print
    const [printJob, setPrintJob] = useState(null);
    // 📲 Free WhatsApp alert: after a PRINTED bill line is changed/deleted the server sends a wa.me link
    const [waAlert, setWaAlert] = useState(null);
    // "All Sales Records": the list is just tall enough for its header and first 3 records
    const allSalesScrollRef = useRef(null);
    const [allSalesListHeight, setAllSalesListHeight] = useState(null);
    const printJobIdRef = useRef(0);
    // Number shown for a new bill in the F2 preview
    const [previewNextBillNo, setPreviewNextBillNo] = useState("...");
    const [lastPrintedBill, setLastPrintedBill] = useState(() => {
        try {
            const saved = localStorage.getItem('lastPrintedBill');
            return saved ? JSON.parse(saved) : null;
        } catch (e) {
            return null;
        }
    });
    const refs = {
        telephone_no: useRef(null), customer_code_input: useRef(null), customer_code_select: useRef(null), given_amount: useRef(null),
        supplier_code: useRef(null), item_code_select: useRef(null), item_name: useRef(null),
        weight: useRef(null), price_per_kg: useRef(null), packs: useRef(null), total: useRef(null),
        price_per_kg_grid_item: useRef(null), kuliya: useRef(null),
    };
    const adminViewRef = useRef(null);
    // Tracks in-flight /sales save requests so printing (F1) can wait for them to land
    // before snapshotting what to print — otherwise a record entered a split second
    // before F1 could still be mid-request and get left out of the bill.
    const pendingSaveRequestsRef = useRef([]);
    const saveQueueRef = useRef([]);          // [{ key, tempId, payload, row }]
    const flushTimerRef = useRef(null);
    const flushInFlightRef = useRef(null);

    const [state, setState] = useState({
        allSales: cachedOpenSales || [], selectedPrintedCustomer: null, selectedUnprintedCustomer: null, editingSaleId: null,
        searchQueries: { printed: "", unprinted: "", farmerPrinted: "", farmerUnprinted: "" }, errors: {}, loanAmount: 0, isManualClear: false,
        isSubmitting: false, formData: initialFormData, packCost: 0, customerSearchInput: "", itemSearchInput: "",
        supplierSearchInput: "", currentBillNo: null, isLoading: false,
        forceUpdate: null, windowFocused: null, isPrinting: false, billSize: '3inch', priceManuallyChanged: false,
        gridPricePerKg: "", selectedSaleForBreakdown: null, showSavePhoneButton: false, isTelephoneValid: false,
        currentUser: null, bulkUpdateCustomerCode: "",
        isGivenAmountManuallyTouched: false, filterOnlyCash: false, customerProfilePic: null, supplierProfilePic: null, customerNameDisplay: "", supplierNameDisplay: "", isImageModalOpen: false, selectedImageData: { profile: null, nic_front: null, nic_back: null, title: "" }, selectedSalesIds: [], selectionCriteria: null, isBulkUpdateModalOpen: false, bulkUpdateSupplierCode: "", bulkUpdateContextMenu: { x: 0, y: 0, show: false }, isBulkPrintEnabled: false, isKuliyaManuallyChanged: false, showBillPreview: false,
    });

    const setFormData = (updater) => setState(prev => ({ ...prev, formData: typeof updater === 'function' ? updater(prev.formData) : updater }));
    const updateState = (updates) => setState(prev => ({ ...prev, ...updates }));

    const { allSales, customerSearchInput, selectedPrintedCustomer, selectedUnprintedCustomer, editingSaleId,
        searchQueries, errors, loanAmount, isManualClear, formData, packCost, isLoading, isPrinting, billSize, gridPricePerKg, selectedSaleForBreakdown, currentUser,
    } = state;

    // Customers, items and suppliers come from the shared TanStack Query cache: shown at once from
    // the cache (also after a reload) and refreshed in the background; any change made anywhere
    // in the app refreshes them.
    const { data: customers = EMPTY_LIST } = useMaster('customers');
    const { data: items = EMPTY_LIST } = useMaster('items');

    // Dropdown options are built only when the list or the typed text changes. The screen re-renders
    // every few seconds (live sales refresh); new option objects on each render made react-select
    // lose the highlighted option and jump the highlight back to the top of the list.
    const itemSearchInput = state.itemSearchInput;
    const itemOptions = useMemo(() => [...items]
        .filter(item => {
            if (!itemSearchInput) return true;
            return String(item.no).toUpperCase().startsWith(itemSearchInput.toUpperCase());
        })
        .sort((a, b) => {
            const isANumeric = !isNaN(a.no);
            const isBNumeric = !isNaN(b.no);
            if (isANumeric && !isBNumeric) return 1;
            if (!isANumeric && isBNumeric) return -1;
            return String(a.no).toUpperCase().localeCompare(String(b.no).toUpperCase());
        })
        .map(item => ({ value: item.no, label: `${item.no} - ${item.type}`, item })), [items, itemSearchInput]);
    const customerOptions = useMemo(() => customers
        .filter(c => !customerSearchInput || c.short_name.charAt(0).toUpperCase() === customerSearchInput.charAt(0).toUpperCase())
        .map(c => ({ value: c.short_name, label: `${c.short_name}` })), [customers, customerSearchInput]);
    const { data: suppliers = EMPTY_LIST } = useMaster('suppliers');

    // Keep the open sales list in the in-memory cache so coming back to this screen is instant
    useEffect(() => {
        const saved = allSales.filter(s => !s._pending);
        queryClient.setQueryData(salesKey, saved);
    }, [allSales]);

    // --- Single source of truth for the sales list ---
    // allSalesRef always holds the latest list, even between a setState and the next render,
    // so async handlers (F1/F5/save callbacks) never work from a stale closure snapshot.
    const allSalesRef = useRef(allSales);
    allSalesRef.current = allSales;
    // Bumped on every local change to the list; a poll response that started before a local
    // change is discarded so it can't wipe out a record that was just saved/printed.
    const localSalesVersionRef = useRef(0);
    const salesFetchInFlightRef = useRef(false);
    const lastSalesSignatureRef = useRef('');
    const commitAllSales = (updater) => {
        const next = typeof updater === 'function' ? updater(allSalesRef.current) : updater;
        allSalesRef.current = next;
        localSalesVersionRef.current += 1;
        lastSalesSignatureRef.current = ''; // local change: the next refresh must apply the server's list
        setState(prev => ({ ...prev, allSales: next }));
    };

    // The "All Sales Records" table shows the same /sales list (it used to be fetched twice)
    const allSalesRecords = allSales;
    // Newest-first view for the records table, without disturbing the original array's order
    const sortedAllSalesRecords = useMemo(() => {
        return [...allSalesRecords].sort((a, b) => (b.id || 0) - (a.id || 0));
    }, [allSalesRecords]);

    // --- Logic for Farmer Lists (Admin View) ---
    const printedFarmers = useMemo(() => {
        const groups = {};
        allSales.filter(s => s.supplier_bill_printed === 'Y').forEach(sale => {
            const code = sale.supplier_code;
            if (code && !groups[code]) groups[code] = { supplier_code: code };
        });
        return Object.values(groups);
    }, [allSales]);
    // Add this function to combine sales records for bulk printing
    // Add this function to combine sales records for bulk printing
    const combineSalesForPrinting = (salesData) => {
        const combinedMap = new Map();

        salesData.forEach(sale => {
            // Create a unique key based on supplier_code, item_code, and price_per_kg
            const key = `${sale.supplier_code}|${sale.item_code}|${sale.price_per_kg}`;

            if (combinedMap.has(key)) {
                // Combine existing record with new one
                const existing = combinedMap.get(key);

                // Check if CustomerPackCost and Kuliya are the same
                const existingPackCost = parseFloat(existing.CustomerPackCost) || 0;
                const newPackCost = parseFloat(sale.CustomerPackCost) || 0;
                const existingKuliya = parseFloat(existing.Kuliya) || 0;
                const newKuliyaValue = parseFloat(sale.Kuliya) || 0;

                // If pack costs are different, we should NOT combine
                if (existingPackCost !== newPackCost) {
                    console.warn(`Different CustomerPackCost for key ${key}: ${existingPackCost} vs ${newPackCost}`);
                    // Add a new entry with a modified key including pack cost
                    const newKey = `${key}|${newPackCost}|${newKuliyaValue}`;
                    if (!combinedMap.has(newKey)) {
                        combinedMap.set(newKey, {
                            ...sale,
                            original_ids: [sale.id]
                        });
                    } else {
                        const existingAlt = combinedMap.get(newKey);
                        existingAlt.weight = (parseFloat(existingAlt.weight) || 0) + (parseFloat(sale.weight) || 0);
                        existingAlt.packs = (parseInt(existingAlt.packs) || 0) + (parseInt(sale.packs) || 0);
                        existingAlt.total = existingAlt.weight * (parseFloat(sale.price_per_kg) || 0);
                        existingAlt.Kuliya = (parseFloat(existingAlt.Kuliya) || 0) + newKuliyaValue;
                        existingAlt.CustomerPackCost = newPackCost;
                        existingAlt.original_ids.push(sale.id);
                    }
                    return;
                }

                // If pack costs are the same, combine weights, packs, and kuliya
                const newWeight = (parseFloat(existing.weight) || 0) + (parseFloat(sale.weight) || 0);
                const newPacks = (parseInt(existing.packs) || 0) + (parseInt(sale.packs) || 0);
                const newTotal = newWeight * (parseFloat(sale.price_per_kg) || 0);
                const combinedKuliya = existingKuliya + newKuliyaValue;

                combinedMap.set(key, {
                    ...existing,
                    weight: newWeight,
                    packs: newPacks,
                    total: newTotal,
                    Kuliya: combinedKuliya,
                    CustomerPackCost: existingPackCost,
                    original_ids: [...(existing.original_ids || [existing.id]), sale.id]
                });
            } else {
                // Add new record
                combinedMap.set(key, {
                    ...sale,
                    original_ids: [sale.id]
                });
            }
        });

        // Convert map back to array
        return Array.from(combinedMap.values());
    };
    // The tick applies to the next new lines until it is unticked. While a saved line is edited the
    // box shows and changes that line only (its weight is already the reduced one).
    const isEditingLine = state.editingSaleId !== null;
    const isTicked = isEditingLine ? Number(formData.extra_pack_cost) > 0 : !!state.lessOneKg;
    const newLineTickKg = !isEditingLine && state.lessOneKg ? TICK_KG : 0;
    const handleTickChange = (checked) => {
        if (!isEditingLine) { updateState({ lessOneKg: checked, errors: {} }); return; }
        const weight = round3((parseFloat(formData.weight) || 0) + (checked ? -TICK_KG : TICK_KG));
        if (weight <= 0) { updateState({ errors: { form: tr("බර 1kg ට වඩා වැඩි විය යුතුය") } }); return; }
        setFormData(prev => ({ ...prev, weight: String(weight), extra_pack_cost: checked ? TICK_PACK_COST : 0 }));
        updateState({ isKuliyaManuallyChanged: false, errors: {} });
    };
    // Auto-fill Kuliya when the item, weight or packs change (unless the cashier typed their own
    // amount). Computed here with no server round-trip; the value in the field is what gets saved.
    useEffect(() => {
        if (!formData.item_code) return;
        if (state.isKuliyaManuallyChanged) return;

        const autoKuliya = calculateKuliyaLocally(
            formData.item_code,
            parseFloat(formData.weight) || 0,
            parseInt(formData.packs) || 0,
            items,
            newLineTickKg
        );
        setFormData(prev => (prev.kuliya === autoKuliya ? prev : { ...prev, kuliya: autoKuliya }));
    }, [formData.item_code, formData.weight, formData.packs, items, state.isKuliyaManuallyChanged, newLineTickKg]);

    // Kuliya rule:
    //   item has a kuliya per bag (pack_due, "මල්ලක කුලිය") -> pack_due × packs
    //       (before packs are entered, one bag's kuliya is shown)
    //   item has none -> by net weight: under 50 kg = the weight, 50 kg or more = 50
    // Must match calculateKuliya() in the backend's SalesEntryController.php.
    const calculateKuliyaLocally = (itemCode, weight, packs, items, tickKg = 0) => {
        const selectedItem = items.find(i => String(i.no) === String(itemCode));
        const perBag = parseFloat(selectedItem?.pack_due) || 0;
        if (perBag > 0) {
            return Math.round(perBag * (packs > 0 ? packs : 1) * 100) / 100;
        }
        if (!weight) return "";
        const bagWeightPerUnit = parseFloat(selectedItem?.bag_real_price) || 0;
        const netWeight = round3(weight - bagWeightPerUnit * packs - tickKg);
        if (netWeight <= 0) return 0;
        if (netWeight >= 50) return 50;
        return Math.round(netWeight * 100) / 100;
    };
    const handleKuliyaChange = (value) => {
        // Allow only numbers and decimal point
        if (/^\d*\.?\d*$/.test(value) || value === "") {
            setFormData(prev => ({ ...prev, kuliya: value }));
            updateState({ isKuliyaManuallyChanged: true });
        }
    };
    //functions related to multiselect and bulk update
    const toggleSaleSelection = (saleId, e) => {
        if (e) {
            e.stopPropagation();
            e.preventDefault();
        }

        const saleToSelect = displayedSales.find(s => s.id === saleId);
        if (!saleToSelect || saleToSelect._pending) return;

        const isCurrentlySelected = state.selectedSalesIds.includes(saleId);

        if (isCurrentlySelected) {
            setState(prev => {
                const newSelectedIds = prev.selectedSalesIds.filter(id => id !== saleId);
                return {
                    ...prev,
                    selectedSalesIds: newSelectedIds,
                    selectionCriteria: newSelectedIds.length === 0 ? null : prev.selectionCriteria
                };
            });
            return;
        }

        // Any record can be selected; criteria just records the first selection for the bulk-update modal header
        setState(prev => ({
            ...prev,
            selectedSalesIds: [...prev.selectedSalesIds, saleId],
            selectionCriteria: prev.selectionCriteria || {
                customer_code: saleToSelect.customer_code,
                item_code: saleToSelect.item_code
            }
        }));
    };

    // Select-all checkbox: ticks/unticks every record currently shown in the table
    const toggleSelectAllSales = () => {
        const allDisplayedSelected = displayedSales.length > 0 && displayedSales.every(s => state.selectedSalesIds.includes(s.id));
        if (allDisplayedSelected) {
            setState(prev => ({ ...prev, selectedSalesIds: [], selectionCriteria: null }));
            return;
        }
        const first = displayedSales[0];
        setState(prev => ({
            ...prev,
            selectedSalesIds: displayedSales.filter(s => !s._pending).map(s => s.id),
            selectionCriteria: prev.selectionCriteria || { customer_code: first.customer_code, item_code: first.item_code }
        }));
    };
    useEffect(() => {
        const handleEsc = (e) => {
            if (e.key === 'Escape' && state.bulkUpdateContextMenu.show) {
                closeContextMenu();
            }
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [state.bulkUpdateContextMenu.show]);

    // Handle right-click on selected records on bulk update
    const handleRightClick = (e, sale) => {
        e.preventDefault();
        e.stopPropagation();
        if (sale?._pending) return;

        const isSelected = state.selectedSalesIds.includes(sale.id);

        if (!isSelected) {
            setState(prev => ({
                ...prev,
                selectedSalesIds: [...prev.selectedSalesIds, sale.id],
                selectionCriteria: prev.selectionCriteria || {
                    customer_code: sale.customer_code,
                    item_code: sale.item_code
                }
            }));
        }

        setState(prev => ({
            ...prev,
            bulkUpdateContextMenu: {
                show: true,
                x: e.clientX,
                y: e.clientY
            },
            bulkUpdateCustomerCode: ""  // ← CHANGED
        }));
    };
    const handleBulkUpdateCustomer = async (newCustomerCode) => {
        const customerCodeToUpdate = newCustomerCode || state.bulkUpdateCustomerCode;
        const finalCustomerCode = customerCodeToUpdate.trim().toUpperCase();

        if (!finalCustomerCode) {
            alert("Please enter a customer code");
            return;
        }

        if (state.selectedSalesIds.length === 0) {
            alert("No sales selected");
            return;
        }

        try {
            updateState({ isSubmitting: true });

            // Same endpoint the Supplier Report bulk edit uses; it updates customer_code
            // when given only that field. (POST /sales/bulk-update-customer 404s on the live server.)
            await api.put(routes.bulkUpdateCustomer, {
                transaction_ids: state.selectedSalesIds,
                customer_code: finalCustomerCode
            });

            // Full page refresh
            window.location.reload();
        } catch (error) {
            console.error("Bulk update error:", error);
            const data = error.response?.data;
            const reason = data?.errors ? Object.values(data.errors).flat().join('\n') : (data?.message || data?.error || error.message);
            alert("Failed to update customer codes:\n" + reason);
            updateState({ isSubmitting: false });
        }
    };

    // Handle bulk update submission
    const handleBulkUpdateSupplier = async (newSupplierCode) => {
        // Use the passed parameter instead of state
        const supplierCodeToUpdate = newSupplierCode || state.bulkUpdateSupplierCode;
        const finalSupplierCode = supplierCodeToUpdate.trim().toUpperCase();

        if (!finalSupplierCode) {
            alert("Please enter a supplier code");
            return;
        }

        if (state.selectedSalesIds.length === 0) {
            alert("No sales selected");
            return;
        }

        try {
            // Show loading state
            updateState({ isSubmitting: true });

            // Send bulk update request
            const response = await api.post('/sales/bulk-update-supplier', {
                sale_ids: state.selectedSalesIds,
                supplier_code: finalSupplierCode
            });

            if (response.data.success) {
                // Update local state with new supplier codes
                const updatedSales = response.data.sales || [];
                const updatedSalesMap = {};
                updatedSales.forEach(sale => {
                    updatedSalesMap[sale.id] = sale;
                });

                commitAllSales(prev => prev.map(s => updatedSalesMap[s.id] ? updatedSalesMap[s.id] : s));
                updateState({
                    selectedSalesIds: [], // Clear selection after update
                    bulkUpdateContextMenu: { show: false, x: 0, y: 0 },
                    bulkUpdateSupplierCode: "", // Reset
                    isSubmitting: false
                });
                fetchSalesOnly();

            } else {
                throw new Error(response.data.message || "Update failed");
            }
        } catch (error) {
            console.error("Bulk update error:", error);
            alert("Failed to update supplier codes. Please try again.");
            updateState({ isSubmitting: false });
        }
    };

    // Close context menu
    const closeContextMenu = () => {
        setState(prev => ({
            ...prev,
            bulkUpdateContextMenu: { show: false, x: 0, y: 0 },
            bulkUpdateSupplierCode: "",
            bulkUpdateCustomerCode: ""
        }));
    };
    //End of functions releated to multiselect and bulk update

    const unprintedFarmers = useMemo(() => {
        const groups = {};
        allSales.filter(s => s.supplier_bill_printed === 'N' || !s.supplier_bill_printed).forEach(sale => {
            const code = sale.supplier_code;
            if (code && !groups[code]) groups[code] = { supplier_code: code };
        });
        return Object.values(groups);
    }, [allSales]);

    const { newSales, printedSales, unprintedSales } = useMemo(() => ({
        newSales: allSales.filter(s => s.id && s.bill_printed !== 'Y' && s.bill_printed !== 'N'),
        printedSales: allSales.filter(s => s.bill_printed === 'Y'),
        unprintedSales: allSales.filter(s => s.bill_printed === 'N' || !s.bill_printed || s.bill_printed === '')
    }), [allSales]);

    const filterCustomers = (sales, query, searchByBillNo = false) => {
        const allCustomers = [...new Set(sales.map(s => s.customer_code))];
        if (!query) return allCustomers;
        const lowerQuery = query.toLowerCase();
        if (searchByBillNo) {
            const byBillNo = sales.filter(s => (s.bill_no?.toString() || '').toLowerCase().includes(lowerQuery)).map(s => s.customer_code);
            const byCode = allCustomers.filter(code => code.toLowerCase().includes(lowerQuery));
            return [...new Set([...byBillNo, ...byCode])];
        }
        return allCustomers.filter(code => code.toLowerCase().includes(lowerQuery));
    };

    const printedCustomers = useMemo(() => filterCustomers(printedSales, searchQueries.printed, true), [printedSales, searchQueries.printed]);
    const unprintedCustomers = useMemo(() => filterCustomers(unprintedSales, searchQueries.unprinted), [unprintedSales, searchQueries.unprinted]);

    const displayedSales = useMemo(() => {
        let sales = newSales;

        if (selectedUnprintedCustomer) {
            // Filter by customer code for unprinted records
            sales = [...sales, ...unprintedSales.filter(s => s.customer_code === selectedUnprintedCustomer)];
        }
        else if (selectedPrintedCustomer) {
            if (selectedPrintedCustomer.includes('-')) {
                // Split the key "CODE-BILLNO" and filter by both fields
                const [cCode, bNo] = splitPrintedKey(selectedPrintedCustomer);
                sales = [...sales, ...printedSales.filter(s =>
                    s.customer_code === cCode && String(s.bill_no) === String(bNo)
                )];
            } else {
                // Fallback for single code selection
                sales = [...sales, ...printedSales.filter(s => s.customer_code === selectedPrintedCustomer)];
            }
        }

        return sales.slice().reverse();
    }, [newSales, unprintedSales, printedSales, selectedUnprintedCustomer, selectedPrintedCustomer]);

    const allDisplayedSelected = displayedSales.length > 0 && displayedSales.every(s => state.selectedSalesIds.includes(s.id));
    // Customers/items across every ticked record, for the bulk-update modal's "Current Selection" card
    const selectedSalesSummary = useMemo(() => {
        const selected = displayedSales.filter(s => state.selectedSalesIds.includes(s.id));
        if (selected.length === 0) return null;
        const unique = (key) => [...new Set(selected.map(s => s[key]).filter(Boolean))].join(', ');
        return { customer_code: unique('customer_code'), item_code: unique('item_code') };
    }, [displayedSales, state.selectedSalesIds]);
    const autoCustomerCode = useMemo(() => displayedSales.length > 0 && !isManualClear ? displayedSales[0].customer_code || "" : "", [displayedSales, isManualClear]);
    const currentBillNo = useMemo(() => {
        if (selectedPrintedCustomer && selectedPrintedCustomer.includes('-')) return splitPrintedKey(selectedPrintedCustomer)[1] || "N/A";
        if (selectedPrintedCustomer) return printedSales.find(s => s.customer_code === selectedPrintedCustomer)?.bill_no || "N/A";
        return "";
    }, [selectedPrintedCustomer, printedSales]);


    const fetchLoanAmount = async (customerCode) => {
        if (!customerCode) return updateState({ loanAmount: 0 });
        try {
            const response = await api.post(routes.getLoanAmount, { customer_short_name: customerCode });
            updateState({ loanAmount: parseFloat(response.data.total_loan_amount) || 0 });
        } catch { updateState({ loanAmount: 0 }); }
    };

    const fetchInitialData = async () => {
        try {
            const userData = JSON.parse(localStorage.getItem('user'));
            // Customers, items and suppliers are loaded by useMaster (cached); only sales here
            const resSales = await api.get(routes.sales);
            const salesData = resSales.data.data || resSales.data.sales || resSales.data || [];
            const pendingRows = allSalesRef.current.filter(s => s._pending);
            const fresh = Array.isArray(salesData) ? salesData : [];
            commitAllSales(pendingRows.length ? [...fresh, ...pendingRows] : fresh);
            updateState({
                isLoading: false,
                currentUser: userData
            });
        } catch {
            updateState({ errors: { form: 'Failed to load data. Check console.' } });
        } finally {
            setIsLoadingAllSales(false);
        }
    };

    // Lightweight refresh of just the sales list (used for real-time sidebar sync, no full page reload).
    // If the list was changed locally while this request was in flight (a save, print or F5),
    // the response is older than what is on screen, so it is dropped; the next poll catches up.
    // Records still being saved (pending rows) are kept on screen.
    const fetchSalesOnly = async () => {
        // Only one refresh at a time: if the server is slow, refreshes must not pile up behind each other
        if (salesFetchInFlightRef.current) return;
        salesFetchInFlightRef.current = true;
        const versionAtStart = localSalesVersionRef.current;
        try {
            const res = await api.get(routes.sales);
            if (localSalesVersionRef.current !== versionAtStart) return;
            const salesData = res.data.data || res.data.sales || res.data || [];
            if (!Array.isArray(salesData)) return;
            // Nothing changed since the last refresh: keep the same list, so the screen is not
            // rebuilt every few seconds for nothing (that got slower as the day's bills grew)
            const signature = JSON.stringify(salesData);
            if (signature === lastSalesSignatureRef.current) return;
            lastSalesSignatureRef.current = signature;
            const pendingRows = allSalesRef.current.filter(s => s._pending);
            allSalesRef.current = pendingRows.length ? [...salesData, ...pendingRows] : salesData;
            setState(prev => ({ ...prev, allSales: allSalesRef.current }));
        } catch (error) {
            console.error("Failed to refresh sales data:", error);
        } finally {
            salesFetchInFlightRef.current = false;
        }
    };

    // Poll the database periodically so the printed/unprinted sidebars stay live without reloading the page.
    // Skipped while saves are in flight, the print window is open or this tab is not visible, so the poll
    // never competes with the requests the cashier is actually waiting on. (The server handles one request
    // at a time, so every extra poll delays saves and prints on all PCs.)
    const printJobOpenRef = useRef(false);
    printJobOpenRef.current = !!printJob;
    useEffect(() => {
        const interval = setInterval(() => {
            if (document.hidden || pendingSaveRequestsRef.current.length > 0 || saveQueueRef.current.length > 0 || flushInFlightRef.current || printJobOpenRef.current) return;
            fetchSalesOnly();
        }, SALES_POLL_MS);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        if (displayedSales.length > 0) {
            const totals = displayedSales.reduce((acc, s) => {
                const weight = parseFloat(s.weight) || 0;
                const price = parseFloat(s.price_per_kg) || 0;
                const packs = parseFloat(s.packs) || 0;
                const pCost = parseFloat(s.CustomerPackCost) || 0;
                const pLabour = parseFloat(s.CustomerPackLabour) || 0;
                acc.billTotal += (weight * price);
                acc.totalBagPrice += (packs * pCost);
                acc.totalLabour += (packs * pLabour);
                return acc;
            }, { billTotal: 0, totalBagPrice: 0, totalLabour: 0 });
            const calculatedFinal = totals.billTotal + totals.totalBagPrice;
            //  setFormData(prev => prev.given_amount === null || prev.given_amount === "" ? { ...prev, given_amount: calculatedFinal.toFixed(2) } : prev);
        } else {
            setFormData(prev => ({ ...prev, given_amount: "" }));
        }
    }, [displayedSales]);
    useEffect(() => {
        // Determine the code to search for: manually entered, phone-matched, or sidebar-selected
        const code = formData.customer_code || autoCustomerCode;

        if (code && customers.length > 0) {
            const customer = customers.find(c =>
                String(c.short_name).toUpperCase() === String(code).toUpperCase()
            );

            if (customer) {
                const baseUrl = BACKEND_URL;
                let fileName = customer.profile_pic;
                let fullPath = null;

                if (fileName) {
                    if (fileName.startsWith('http')) {
                        fullPath = fileName;
                    } else {
                        const cleanFileName = fileName.replace('public/', '');
                        const subPath = cleanFileName.includes('customers')
                            ? cleanFileName
                            : `customers/${cleanFileName}`;

                        fullPath = `${baseUrl}/storage/${subPath}`;
                    }
                }

                updateState({
                    customerProfilePic: fullPath,
                    customerNameDisplay: customer.name || ""
                });
            } else {
                updateState({ customerProfilePic: null, customerNameDisplay: "" });
            }
        } else {
            updateState({ customerProfilePic: null, customerNameDisplay: "" });
        }
    }, [formData.customer_code, autoCustomerCode, customers]);
    // useEffect to fetch Supplier profile pic
    useEffect(() => {
        const code = formData.supplier_code;
        if (code && suppliers.length > 0) {
            const supplier = suppliers.find(s =>
                String(s.code).toUpperCase() === String(code).toUpperCase()
            );

            if (supplier) {
                // Root path where the 'storage' symlink is located
                const baseUrl = BACKEND_URL;
                let fileName = supplier.profile_pic;

                let fullPath = null;

                if (fileName) {
                    if (fileName.startsWith('http')) {
                        // Use directly if it's already a full URL
                        fullPath = fileName;
                    } else {
                        // Check if 'suppliers/profiles' is already in the filename string from DB
                        // If not, we manually add it to match your folder structure
                        const subPath = fileName.includes('suppliers/profiles')
                            ? fileName.replace('public/', '')
                            : `suppliers/profiles/${fileName.replace('public/', '')}`;

                        fullPath = `${baseUrl}/storage/${subPath}`;
                    }
                }

                updateState({
                    supplierProfilePic: fullPath,
                    supplierNameDisplay: supplier.name || ""
                });
            } else {
                updateState({ supplierProfilePic: null, supplierNameDisplay: "" });
            }
        } else {
            updateState({ supplierProfilePic: null, supplierNameDisplay: "" });
        }
    }, [formData.supplier_code, suppliers]);
    useEffect(() => {
        const w = parseFloat(formData.weight) || 0;
        const p = parseFloat(formData.price_per_kg) || 0;
        const packs = parseInt(formData.packs) || 0;
        const packDue = parseFloat(formData.pack_due) || 0;
        const total = (w * p);
        setFormData(prev => ({ ...prev, total: Number(total.toFixed(2)) }));
        if (!state.priceManuallyChanged) updateState({ gridPricePerKg: formData.price_per_kg });
    }, [formData.weight, formData.price_per_kg, formData.packs, formData.pack_due]);

    useEffect(() => {
        const handleWindowFocus = () => {
            updateState({ windowFocused: Date.now() });
            fetchSalesOnly();
        };
        window.addEventListener('focus', handleWindowFocus);
        return () => window.removeEventListener('focus', handleWindowFocus);
    }, []);

    useEffect(() => { fetchInitialData(); refs.customer_code_input.current?.focus(); }, []);

    const handleKeyDown = async (e, currentFieldName) => {
        if (e.key === "Enter") {
            e.preventDefault();

            // 1. Handle Given Amount
            if (currentFieldName === "given_amount") {
                const success = await handleSubmitGivenAmount(e);
                if (success) {
                    handlePrintAndClear();
                }
                return;
            }

            // 2. Handle KULIYA field - Submit form when Enter pressed on kuliya
            if (currentFieldName === "kuliya") {
                await handleSubmit(e);
                return;
            }

            // 3. Logic for TELEPHONE input
            if (currentFieldName === "telephone_no") {
                updateState({ showSavePhoneButton: false });
                refs.customer_code_input.current?.focus();
                return;
            }

            // 4. Logic for CUSTOMER CODE input
            if (currentFieldName === "customer_code_input") {
                const code = (formData.customer_code || autoCustomerCode).trim().toUpperCase();

                // IF EMPTY: Smoothly pass the cursor forward to supplier_code anyway
                if (!code) {
                    refs.supplier_code.current?.focus();
                    return;
                }

                // If filled, process profile mappings normally
                const match = customers.find(c => String(c.short_name).toUpperCase() === code);
                if (match) {
                    setFormData(prev => ({ ...prev, customer_name: match.name || "" }));
                    fetchLoanAmount(code);
                }

                refs.supplier_code.current?.focus();
                return;
            }

            // 5. Logic for SUPPLIER CODE input
            if (currentFieldName === "supplier_code") {
                // IF EMPTY or filled: Pass focus seamlessly to item selection container
                if (refs.item_code_select.current) {
                    refs.item_code_select.current.focus();
                }
                return;
            }

            // 6. Logic for ITEM SELECT
            if (currentFieldName === "item_code_select") {
                // IF EMPTY or filled: Move straight into the weight input box
                if (refs.weight.current) {
                    refs.weight.current.focus();
                    refs.weight.current.select();
                }
                return;
            }

            // 7. Logic for WEIGHT field (The Hard Boundary Stop)
            if (currentFieldName === "weight") {
                const weightValue = formData.weight?.trim();

                // STOP RIGHT HERE: If weight is completely blank, enforce input
                if (!weightValue) {
                    updateState({ errors: { form: tr("කරුණාකර බර ඇතුළත් කරන්න") } });
                    refs.weight.current?.focus();
                    refs.weight.current?.select();
                    return; // Enforces the hold at the weight field
                }

                // Enforce correct value formatting
                const weightNum = parseFloat(weightValue);
                if (isNaN(weightNum) || weightNum <= 0) {
                    updateState({ errors: { form: tr("කරුණාකර වලංගු බරක් ඇතුළත් කරන්න") } });
                    refs.weight.current?.focus();
                    refs.weight.current?.select();
                    return;
                }

                // SUCCESS: If a correct weight value exists, step to the price element
                if (refs.price_per_kg_grid_item.current) {
                    refs.price_per_kg_grid_item.current.focus();
                    refs.price_per_kg_grid_item.current.select();
                }
                return;
            }

            // 8. Logic for PRICE field
            if (currentFieldName === "price_per_kg_grid_item") {
                if (refs.packs.current) {
                    refs.packs.current.focus();
                    refs.packs.current.select();
                }
                return;
            }

            // 9. Logic for PACKS field
            if (currentFieldName === "packs") {
                if (refs.kuliya.current) {
                    refs.kuliya.current.focus();
                    refs.kuliya.current.select();
                }
                return;
            }

            // 10. Fallback standard positioning loop
            let nextFieldName = skipMap[currentFieldName];

            if (!nextFieldName && currentFieldName !== "kuliya") {
                const currentIndex = fieldOrder.indexOf(currentFieldName);
                let nextIndex = currentIndex + 1;
                while (nextIndex < fieldOrder.length &&
                    ["customer_code_select", "item_name"].includes(fieldOrder[nextIndex])) {
                    nextIndex++;
                }
                nextFieldName = nextIndex < fieldOrder.length ? fieldOrder[nextIndex] : null;
            }

            if (nextFieldName) {
                const nextRef = refs[nextFieldName];
                if (nextRef?.current) {
                    nextRef.current.focus();
                    if (!nextFieldName.includes("select")) nextRef.current.select();
                }
            }
        }
    };

    const salesTotal = displayedSales.reduce((sum, s) => sum + ((parseFloat(s.weight) || 0) * (parseFloat(s.price_per_kg) || 0)), 0);
    const packCostTotal = displayedSales.reduce((sum, s) => sum + ((parseFloat(s.CustomerPackCost) || 0) * (parseFloat(s.packs) || 0)), 0);
    const kuliyaTotal = displayedSales.reduce((sum, s) => sum + (parseFloat(s.Kuliya) || 0), 0);
    const totalSalesValue = salesTotal + packCostTotal + kuliyaTotal;

    const handleInputChange = (field, value) => {
        if (field === 'price_per_kg') {
            setFormData(prev => ({ ...prev, [field]: value }));
            updateState({ priceManuallyChanged: true, gridPricePerKg: value });
        } else if (field === 'price_per_kg_grid_item') {
            setFormData(prev => ({ ...prev, 'price_per_kg': value }));
            updateState({ gridPricePerKg: value, priceManuallyChanged: false });
        } else {
            setFormData(prev => ({ ...prev, [field]: value }));
        }

        if (field === 'customer_code') {
            const trimmedValue = value.trim();
            updateState({ isManualClear: value === '' });
            const matchingCustomer = unprintedCustomers.find(code => code.toLowerCase() === trimmedValue.toLowerCase());

            if (matchingCustomer) updateState({ selectedUnprintedCustomer: matchingCustomer, selectedPrintedCustomer: null });
            else if (selectedUnprintedCustomer) updateState({ selectedUnprintedCustomer: null });

            if (!trimmedValue) {
                updateState({ loanAmount: 0 });
                setFormData(prev => ({ ...prev, given_amount: "" }));
            }

            const customer = customers.find(c => c.short_name === value);
            const customerSales = allSales.filter(s => s.customer_code === trimmedValue);
            const firstSale = customerSales[0];
            const givenAmount = firstSale?.given_amount || "";
            setFormData(prev => ({ ...prev, customer_name: customer?.name || "", given_amount: givenAmount }));
            fetchLoanAmount(trimmedValue);

            // Check if both conditions are met to show the save button
            const telephoneNo = formData.telephone_no || "";
            const hasValidPhone = telephoneNo.length === 10 && /^\d+$/.test(telephoneNo);
            updateState({
                showSavePhoneButton: value.trim().length > 0 && hasValidPhone
            });
        }

        if (field === 'telephone_no') {
            // Check if phone number has exactly 10 digits
            const isValidPhone = value.length === 10 && /^\d+$/.test(value);
            updateState({ isTelephoneValid: isValidPhone });

            // Show save button only if customer code is filled AND phone number has 10 digits
            const customerCode = formData.customer_code || autoCustomerCode;
            updateState({
                showSavePhoneButton: customerCode.trim().length > 0 && isValidPhone
            });
        }

        if (field === 'supplier_code') setFormData(prev => ({ ...prev, supplier_code: value }));
        if (field === "given_amount") {
            updateState({ isGivenAmountManuallyTouched: true });
        }
    };
    const handleItemSelect = (selectedOption) => {
        if (selectedOption) {
            const { item } = selectedOption;
            const fetchedPackDue = parseFloat(item?.pack_due) || 0;
            const fetchedPackCost = parseFloat(item?.pack_cost) || 0;

            // Grab instant values from input references to bypass React state sync lags
            const liveWeightVal = refs.weight.current ? refs.weight.current.value : formData.weight;
            const livePacksVal = refs.packs.current ? refs.packs.current.value : formData.packs;

            const parsedWeight = parseFloat(liveWeightVal) || 0;
            const parsedPacks = parseInt(livePacksVal) || 0;

            // Update form data synchronously with new item codes AND live grid values
            setFormData(prev => ({
                ...prev,
                item_code: item.no,
                item_name: item.type,
                pack_due: fetchedPackDue,
                weight: liveWeightVal,
                packs: livePacksVal
            }));

            updateState({
                packCost: fetchedPackCost,
                itemSearchInput: "",
                gridPricePerKg: formData.price_per_kg || "",
                isKuliyaManuallyChanged: false  // ← ADD THIS LINE - Reset manual flag when item changes
            });

            // Show the item's kuliya straight away (the auto-fill effect keeps it in step
            // with packs/weight afterwards)
            const instantKuliya = calculateKuliyaLocally(item.no, parsedWeight, parsedPacks, items, newLineTickKg);
            setFormData(prev => ({ ...prev, kuliya: instantKuliya }));

            refs.weight.current?.focus();
        } else {
            setFormData(prev => ({
                ...prev,
                item_code: "",
                item_name: "",
                pack_due: ""
            }));
            updateState({ packCost: 0, itemSearchInput: "", isKuliyaManuallyChanged: false }); // Also reset here
        }
    };

    const handleCustomerSelect = (selectedOption) => {
        const short = selectedOption ? selectedOption.value : "";
        const customer = customers.find(x => String(x.short_name) === String(short));
        updateState({ selectedUnprintedCustomer: unprintedCustomers.includes(short) ? short : null, selectedPrintedCustomer: null, customerSearchInput: "" });
        const existingGivenAmount = allSales.find(s => s.customer_code === short)?.given_amount || "";
        setFormData(prev => ({ ...prev, customer_code: short || "", customer_name: customer?.name || "", given_amount: existingGivenAmount }));
        fetchLoanAmount(short);
        updateState({ isManualClear: false });
        refs.price_per_kg.current?.focus();
        refs.price_per_kg.current?.select();
    };
    //function to display customer image
    const handleImageClick = (entityType) => {
        const code = entityType === 'customer' ? (formData.customer_code || autoCustomerCode) : formData.supplier_code;
        const list = entityType === 'customer' ? customers : suppliers;

        const person = list.find(p =>
            String(entityType === 'customer' ? p.short_name : p.code).toUpperCase() === String(code).toUpperCase()
        );

        if (person) {
            updateState({
                isImageModalOpen: true,
                selectedImageData: {
                    profile: entityType === 'customer' ? state.customerProfilePic : state.supplierProfilePic,
                    nic_front: person.nic_front,
                    nic_back: person.nic_back,
                    title: person.name || code,
                    type: entityType // <--- ADD THIS LINE
                }
            });
        }
    };

    const handleEditClick = (sale) => {
        // A row still being saved has no real id yet: send the queue now; it becomes editable once saved
        if (sale?._pending) { flushSaveQueue(); return; }
        // If same record clicked again → clear fields EXCEPT customer/contact fields
        if (state.editingSaleId === sale.id) {
            setFormData((prev) => ({
                ...prev,
                customer_code: sale.customer_code || "",
                customer_name: sale.customer_name || "",
                telephone_no: prev.telephone_no || "",
                supplier_code: "",
                item_code: "",
                item_name: "",
                weight: "",
                price_per_kg: "",
                pack_due: "",
                total: "",
                packs: "",
                kuliya: ""  // ← ADD THIS
            }));

            updateState({
                editingSaleId: null,
                isManualClear: true,
                priceManuallyChanged: false,
                gridPricePerKg: "",
                selectedSaleForBreakdown: null,
                isKuliyaManuallyChanged: false  // ← ADD THIS
            });

            setTimeout(() => {
                refs.supplier_code?.current?.focus();
                refs.supplier_code?.current?.select();
            }, 0);

            return;
        }

        // === Normal behavior when selecting a record to edit ===
        let fetchedPackDue = sale.pack_due || "";
        if (sale.item_code) {
            const matchingItem = items.find(i => String(i.no) === String(sale.item_code));
            fetchedPackDue = parseFloat(matchingItem?.pack_due) || sale.pack_due || "";
        }

        setFormData((prev) => ({
            ...sale,
            item_name: sale.item_name || "",
            customer_code: sale.customer_code || "",
            customer_name: sale.customer_name || "",
            telephone_no: sale.telephone_no || prev.telephone_no || "",
            supplier_code: sale.supplier_code || "",
            item_code: sale.item_code || "",
            weight: sale.weight || "",
            price_per_kg: sale.price_per_kg || "",
            pack_due: fetchedPackDue,
            total: sale.total || "",
            packs: sale.packs || "",
            kuliya: sale.Kuliya ?? ""  // a saved kuliya of 0 shows as 0, not blank
        }));
        updateState({
            editingSaleId: sale.id,
            isManualClear: false,
            priceManuallyChanged: false,
            gridPricePerKg: sale.price_per_kg || "",
            selectedSaleForBreakdown: sale,
            // Keep the record's saved kuliya (it may be a custom amount); changing the weight or
            // packs switches back to the automatic value
            isKuliyaManuallyChanged: sale.Kuliya !== null && sale.Kuliya !== undefined && sale.Kuliya !== ''
        });

        // FIX: Set focus to weight field and ensure Enter key navigation works
        setTimeout(() => {
            if (refs.weight.current) {
                refs.weight.current.focus();
                // Select the text so user can type over it if they want
                refs.weight.current.select();

                // Add a one-time keydown listener to handle Enter when value hasn't changed
                const handleWeightEnter = (e) => {
                    if (e.key === "Enter") {
                        e.preventDefault();
                        // Remove this listener to avoid duplicates
                        refs.weight.current.removeEventListener('keydown', handleWeightEnter);
                        // Move focus to price field
                        if (refs.price_per_kg_grid_item.current) {
                            refs.price_per_kg_grid_item.current.focus();
                            refs.price_per_kg_grid_item.current.select();
                        }
                    }
                };

                // Remove any existing listener first to avoid duplicates
                refs.weight.current.removeEventListener('keydown', handleWeightEnter);
                // Add the new listener
                refs.weight.current.addEventListener('keydown', handleWeightEnter);
            }
        }, 0);
    };

    const handleClearForm = (clearBillNo = false) => {
        setFormData(initialFormData);
        updateState({
            editingSaleId: null,
            loanAmount: 0,
            isManualClear: false,
            packCost: 0,
            customerSearchInput: "",
            itemSearchInput: "",
            supplierSearchInput: "",
            priceManuallyChanged: false,
            isKuliyaManuallyChanged: false,  // ← ADD THIS
            gridPricePerKg: "",
            isGivenAmountManuallyTouched: false,
            selectedSaleForBreakdown: null,
            ...(clearBillNo && { currentBillNo: null })
        });
    };
    const handleDeleteRecord = async (saleId) => {
        if (!saleId || saleId < 0 || !window.confirm("Are you sure you want to delete this sales record?")) return;
        try {
            const delRes = await api.delete(`${routes.sales}/${saleId}`);
            if (delRes?.data?.whatsapp?.url) setWaAlert(delRes.data.whatsapp);
            commitAllSales(prev => prev.filter(s => s.id !== saleId));
            if (editingSaleId === saleId) handleClearForm();
        } catch (error) { updateState({ errors: { form: error.response?.data?.message || error.message } }); }
    };

    // Waits for any record saves still in flight, so the latest list includes them
    // --- Batched saving of new lines (see SAVE_QUEUE_KEY) ---
    const persistSaveQueue = () => {
        try {
            if (saveQueueRef.current.length) localStorage.setItem(SAVE_QUEUE_KEY, JSON.stringify(saveQueueRef.current));
            else localStorage.removeItem(SAVE_QUEUE_KEY);
        } catch { /* storage full or blocked: the queue still lives in memory */ }
    };

    // Sends every queued line in one request and swaps the pending rows for the saved records.
    // Only one batch is in flight at a time; lines queued meanwhile go in the next batch.
    // Network/server failure: the lines stay queued (and on screen as pending) and are retried.
    const flushSaveQueue = () => {
        if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
        if (flushInFlightRef.current) {
            return flushInFlightRef.current.then(() => (saveQueueRef.current.length ? flushSaveQueue() : undefined));
        }
        const batch = saveQueueRef.current.slice();
        if (!batch.length) return Promise.resolve();
        const run = (async () => {
            try {
                const res = await api.post(routes.bulkStore, { lines: batch.map(b => ({ ...b.payload, client_key: b.key })) });
                const results = Array.isArray(res.data?.results) ? res.data.results : [];
                const finished = new Set();
                const saved = new Map();
                let firstError = null;
                results.forEach(r => {
                    finished.add(r.client_key);
                    if (r.ok && r.sale) saved.set(r.sale.id, r.sale);
                    else if (!firstError) firstError = r.error || 'Save failed';
                });
                const finishedTempIds = new Set(batch.filter(b => finished.has(b.key)).map(b => b.tempId));
                saveQueueRef.current = saveQueueRef.current.filter(b => !finished.has(b.key));
                persistSaveQueue();
                commitAllSales(prev => prev
                    .filter(s => !finishedTempIds.has(s.id) && !saved.has(s.id))
                    .concat([...saved.values()]));
                updateState(firstError ? { errors: { form: firstError } } : { errors: {} });
            } catch (error) {
                // Not saved (connection or server problem): keep the lines and try again shortly
                updateState({ errors: { form: `${tr("සුරැකීම ප්‍රමාද විය, නැවත උත්සාහ කරයි...")} (${error.response?.data?.message || error.message || 'network'})` } });
                if (!flushTimerRef.current) flushTimerRef.current = setTimeout(() => flushSaveQueue(), 3000);
            } finally {
                flushInFlightRef.current = null;
            }
        })();
        flushInFlightRef.current = run;
        return run;
    };

    const scheduleSaveFlush = () => {
        if (saveQueueRef.current.length >= SAVE_BATCH_MAX) { flushSaveQueue(); return; }
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
        flushTimerRef.current = setTimeout(() => flushSaveQueue(), SAVE_BATCH_DELAY_MS);
    };

    // Lines left in the queue by a reload or crash: show them again and send them
    // (each line's key makes a resend safe even if the first send had reached the server).
    useEffect(() => {
        let restored = [];
        try { restored = JSON.parse(localStorage.getItem(SAVE_QUEUE_KEY) || '[]'); } catch { restored = []; }
        if (!Array.isArray(restored) || !restored.length) return;
        saveQueueRef.current = restored;
        commitAllSales(prev => [...prev.filter(s => !restored.some(b => b.tempId === s.id)), ...restored.map(b => b.row)]);
        flushSaveQueue();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Closing/reloading the page: hand any waiting lines to the browser to send anyway
    useEffect(() => {
        const onPageHide = () => {
            if (!saveQueueRef.current.length) return;
            try {
                fetch(`${api.defaults.baseURL}${routes.bulkStore}`, {
                    method: 'POST', keepalive: true,
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
                    body: JSON.stringify({ lines: saveQueueRef.current.map(b => ({ ...b.payload, client_key: b.key })) }),
                });
            } catch { /* the queue is still in localStorage and is sent on the next load */ }
        };
        window.addEventListener('pagehide', onPageHide);
        return () => window.removeEventListener('pagehide', onPageHide);
    }, []);

    // Sends queued lines and waits for every save still in flight, so the latest list includes
    // them. Returns false if some lines could not be saved (F1/F5 must not go ahead without them).
    const waitForPendingSaves = async () => {
        await flushSaveQueue();
        const pending = pendingSaveRequestsRef.current.slice();
        if (pending.length > 0) await Promise.allSettled(pending);
        return saveQueueRef.current.length === 0;
    };
    const unsavedLinesMessage = () => tr("සමහර වාර්තා තවම සුරැකී නැත. සම්බන්ධතාවය පරීක්ෂා කර නැවත උත්සාහ කරන්න.");

    // The records on the current bill (same selection the table shows), taken from the latest
    // list rather than this render's snapshot. Rows still being saved are left out.
    const getCurrentBillSales = () => {
        const list = allSalesRef.current.filter(s => !s._pending);
        let sales = list.filter(s => s.id && s.bill_printed !== 'Y' && s.bill_printed !== 'N');
        if (selectedUnprintedCustomer) {
            sales = [...sales, ...list.filter(s => (s.bill_printed === 'N' || !s.bill_printed) && s.customer_code === selectedUnprintedCustomer)];
        } else if (selectedPrintedCustomer) {
            if (selectedPrintedCustomer.includes('-')) {
                const [cCode, bNo] = splitPrintedKey(selectedPrintedCustomer);
                sales = [...sales, ...list.filter(s => s.bill_printed === 'Y' && s.customer_code === cCode && String(s.bill_no) === String(bNo))];
            } else {
                sales = [...sales, ...list.filter(s => s.bill_printed === 'Y' && s.customer_code === selectedPrintedCustomer)];
            }
        }
        const seenIds = new Set();
        return sales.filter(s => {
            if (!s.id || seenIds.has(s.id)) return false;
            seenIds.add(s.id);
            return true;
        });
    };

    const handleSubmitGivenAmount = async (e) => {
        if (e) e.preventDefault();
        updateState({ errors: {} });

        const customerCode = (formData.customer_code || autoCustomerCode).trim().toUpperCase();
        if (!customerCode) return null;

        if (!(await waitForPendingSaves())) { updateState({ errors: { form: unsavedLinesMessage() } }); return null; }
        const salesToUpdate = getCurrentBillSales();
        if (salesToUpdate.length === 0) return null;

        try {
            // 1. Get the entered amount
            const currentInputAmount = parseFloat(formData.given_amount.toString().replace(/,/g, "")) || 0;

            // 2. DETECT CREDIT STATUS based on your calculated logic
            // We calculate it here to know if we should block the process before the API call
            const totals = salesToUpdate.reduce((acc, s) => {
                const weight = parseFloat(s.weight) || 0;
                const price = parseFloat(s.price_per_kg) || 0;
                const packs = parseFloat(s.packs) || 0;
                const pCost = parseFloat(s.CustomerPackCost) || 0;
                const pLabour = parseFloat(s.CustomerPackLabour) || 0;
                acc.billTotal += (weight * price);
                acc.totalBagPrice += (packs * pCost);
                acc.totalLabour += (packs * pLabour);
                return acc;
            }, { billTotal: 0, totalBagPrice: 0, totalLabour: 0 });

            const autoCalculatedGrandTotal = totals.billTotal + totals.totalBagPrice;
            const isCredit = Math.abs(currentInputAmount - autoCalculatedGrandTotal) > 0.01;
            const creditTransactionStatus = isCredit ? 'Y' : 'N';

            // 4. PROCEED: Update database with the determined status
            const updatePromises = salesToUpdate.map(sale =>
                api.put(`${routes.sales}/${sale.id}/given-amount`, {
                    given_amount: currentInputAmount,
                    credit_transaction: creditTransactionStatus
                })
            );

            const results = await Promise.all(updatePromises);
            updateState({ isGivenAmountManuallyTouched: false });

            const updatedSalesFromApi = results.map(response => response.data.sale);
            const updatedSalesMap = {};
            updatedSalesFromApi.forEach(sale => { updatedSalesMap[sale.id] = sale; });

            commitAllSales(prev => prev.map(s => updatedSalesMap[s.id] ? updatedSalesMap[s.id] : s));

            return updatedSalesFromApi;
        } catch (error) {
            updateState({ errors: { form: error.response?.data?.message || error.message } });
            return null;
        }
    };
    const handleSubmit = async (e) => {
        e.preventDefault();
        // NOTE: no isSubmitting guard here — each Enter press is a distinct, legitimate
        // record. Rapid typing must let every one of them fire its own save request
        // concurrently; blocking on a shared flag silently drops records that were
        // never actually sent to the server. Safety against clobbering state when
        // several saves resolve out of order is handled below via functional setState.

        // --- 1. VALIDATION LOGIC ---
        const requiredFields = [
            { key: "customer_code", ref: "customer_code_input", label: "Customer Code" },
            { key: "supplier_code", ref: "supplier_code", label: "Supplier Code" },
            { key: "item_code", ref: "item_code_select", label: "Item" },
            { key: "weight", ref: "weight", label: "Weight" },
            { key: "packs", ref: "packs", label: "Packs" }
        ];

        for (const field of requiredFields) {
            const value = formData[field.key];
            if (value === null || value === undefined || value.toString().trim() === "") {
                updateState({ errors: { form: `${tr("කරුණාකර")} ${field.label} ${tr("ඇතුළත් කරන්න")}` } });
                const targetRef = refs[field.ref];
                if (targetRef?.current) {
                    targetRef.current.focus();
                    if (!field.ref.includes("select")) targetRef.current.select();
                }
                return;
            }
        }

        // --- 2. PRE-FLIGHT PREPARATION ---
        // Capture these now so they are available for the reset after the async gap
        const isEditing = editingSaleId !== null;

        // Printed bills are closed: existing records can still be edited, but no new ones added
        if (!isEditing && selectedPrintedCustomer) {
            updateState({ errors: { form: tr("මුද්‍රණය කළ බිලට නව වාර්තා එක් කළ නොහැක") } });
            return;
        }
        const selectedItem = items.find(i => String(i.no) === String(formData.item_code));
        const grossWeight = parseFloat(formData.weight) || 0;
        const packsNum = parseInt(formData.packs) || 0;
        const netWeight = round3(grossWeight - (parseFloat(selectedItem?.bag_real_price) || 0) * packsNum - newLineTickKg);
        if (newLineTickKg && netWeight <= 0) {
            updateState({ errors: { form: tr("බර 1kg ට වඩා වැඩි විය යුතුය") } });
            refs.weight.current?.focus();
            refs.weight.current?.select();
            return;
        }
        const extraPackCost = isTicked ? TICK_PACK_COST : 0;
        const customerCode = (formData.customer_code || autoCustomerCode).toUpperCase();
        const currentSupplierCode = formData.supplier_code;
        const currentCustomerName = formData.customer_name;
        const currentTelephone = formData.telephone_no;
        const shouldUpdateRelatedPrice = state.priceManuallyChanged;

        // --- 3. BILLING LOGIC ---
        let billPrintedStatus = undefined, billNoToUse = null;
        if (!isEditing) {
            if (state.currentBillNo) {
                billPrintedStatus = 'Y';
                billNoToUse = state.currentBillNo;
            } else if (selectedPrintedCustomer) {
                billPrintedStatus = 'Y';
                billNoToUse = selectedPrintedCustomer.includes('-')
                    ? splitPrintedKey(selectedPrintedCustomer)[1]
                    : printedSales.find(s => s.customer_code === selectedPrintedCustomer)?.bill_no;
            } else if (selectedUnprintedCustomer) {
                billPrintedStatus = 'N';
            }
        }

        const payload = {
            supplier_code: currentSupplierCode.toUpperCase(),
            customer_code: customerCode,
            customer_name: currentCustomerName,
            item_code: formData.item_code,
            item_name: formData.item_name,
            weight: parseFloat(formData.weight) || 0,
            price_per_kg: parseFloat(formData.price_per_kg) || 0,
            pack_due: parseFloat(formData.pack_due) || 0,
            total: parseFloat(formData.total) || 0,
            packs: parseFloat(formData.packs) || 0,
            given_amount: formData.given_amount ? parseFloat(formData.given_amount) : null,
            kuliya: (formData.kuliya !== '' && formData.kuliya !== null && formData.kuliya !== undefined && !isNaN(parseFloat(formData.kuliya))) ? parseFloat(formData.kuliya) : null,
            ...(billPrintedStatus && { bill_printed: billPrintedStatus }),
            ...(billNoToUse && { bill_no: billNoToUse }),
            update_related_price: shouldUpdateRelatedPrice,
            less_one_kg: isTicked
        };

        const url = isEditing ? `${routes.sales}/${editingSaleId}` : routes.sales;
        const method = isEditing ? "put" : "post";

        // --- INSTANT UI: show the record in the table right away as a pending row (computed the
        // same way the server does: net weight = weight − bag weight × packs), clear the form and
        // jump the cursor to supplier_code. The pending row is swapped for the saved record when
        // the server answers, or removed again if the save fails. Pending rows can't be edited,
        // deleted, selected or printed until they are saved. ---
        const optimisticFields = {
            supplier_code: payload.supplier_code,
            customer_code: payload.customer_code,
            customer_name: payload.customer_name,
            item_code: payload.item_code,
            item_name: payload.item_name,
            weight: netWeight,
            price_per_kg: payload.price_per_kg,
            pack_due: payload.pack_due,
            packs: packsNum,
            total: netWeight * payload.price_per_kg,
            Kuliya: payload.kuliya || 0,
            CustomerPackCost: (parseFloat(selectedItem?.pack_cost) || 0) + extraPackCost,
            extra_pack_cost: extraPackCost,
            _pending: true,
        };

        const tempId = isEditing ? null : -(Date.now() + Math.random());
        const originalRecord = isEditing ? allSalesRef.current.find(s => s.id === editingSaleId) : null;
        if (isEditing) {
            commitAllSales(prev => prev.map(s => s.id === editingSaleId ? { ...s, ...optimisticFields } : s));
        } else {
            const newRow = {
                id: tempId,
                ...optimisticFields,
                CustomerPackLabour: parseFloat(selectedItem?.pack_due) || 0,
                given_amount: payload.given_amount,
                ...(billPrintedStatus && { bill_printed: billPrintedStatus }),
                ...(billNoToUse && { bill_no: billNoToUse }),
            };
            commitAllSales(prev => [...prev, newRow]);
            // Queued: saved together with the other lines in one request (see flushSaveQueue)
            saveQueueRef.current = [...saveQueueRef.current, { key: newClientKey(), tempId, payload, row: newRow }];
            persistSaveQueue();
        }

        setFormData({ ...initialFormData, customer_code: customerCode, customer_name: currentCustomerName, telephone_no: currentTelephone, supplier_code: currentSupplierCode });
        updateState({ errors: {}, editingSaleId: null, isManualClear: false, priceManuallyChanged: false, gridPricePerKg: "", isKuliyaManuallyChanged: false });
        if (refs.supplier_code.current) {
            refs.supplier_code.current.focus();
            refs.supplier_code.current.select();
        }

        if (!isEditing) {
            scheduleSaveFlush();
            return;
        }

        // --- 4. API EXECUTION (edits are saved straight away) ---
        // The tracked promise covers the request AND merging its result into the list, so
        // F1/F5/given-amount can wait on it and then read a list that already includes it.
        const savePromise = (async () => {
            try {
                const response = await api[method](url, payload);

                // --- 5. DATA SYNC: merge against the LATEST list (allSalesRef), not this
                // submit's snapshot, so several saves resolving out of order never erase each other.
                if (response?.data?.whatsapp?.url) setWaAlert(response.data.whatsapp);
                const updatedSales = response.data.sales || [response.data.sale || response.data.data || response.data];
                const updatedIds = new Set(updatedSales.map(s => s.id));
                commitAllSales(prev => prev
                    .filter(s => s.id !== tempId && !updatedIds.has(s.id))
                    .concat(updatedSales));
            } catch (error) {
                // Roll back the pending row (or the edited row's original values)
                if (isEditing) {
                    commitAllSales(prev => prev.map(s => s.id === editingSaleId ? (originalRecord || { ...s, _pending: false }) : s));
                } else {
                    commitAllSales(prev => prev.filter(s => s.id !== tempId));
                }
                updateState({
                    errors: { form: error.response?.data?.message || error.message || "An error occurred" }
                });
            }
        })();
        pendingSaveRequestsRef.current.push(savePromise);
        await savePromise;
        pendingSaveRequestsRef.current = pendingSaveRequestsRef.current.filter(p => p !== savePromise);
    };
    const handleCustomerClick = async (type, customerCode, billNo = null, salesRecords = []) => {
        if (state.isPrinting) return;

        if (currentUser?.role === 'Admin') {
            console.log("Admin user clicked customer:", { customerCode, billNo, salesRecords });
            console.log("adminViewRef current:", adminViewRef.current);

            // Call the function from AdminView to open customer bill modal
            if (adminViewRef.current && adminViewRef.current.openCustomerBill) {
                adminViewRef.current.openCustomerBill(customerCode, billNo, salesRecords);
            } else {
                console.error("AdminView ref not available", adminViewRef.current);
                alert("Customer bill view is loading. Please try again.");
            }
            return;
        }

        const isPrinted = type === 'printed';
        let selectionKey = customerCode;
        if (isPrinted && billNo) selectionKey = `${customerCode}-${billNo}`;
        const isCurrentlySelected = isPrinted ? selectedPrintedCustomer === selectionKey : selectedUnprintedCustomer === selectionKey;

        if (isPrinted) {
            updateState({
                selectedPrintedCustomer: isCurrentlySelected ? null : selectionKey,
                selectedUnprintedCustomer: null,
                currentBillNo: isCurrentlySelected ? null : billNo
            });
        } else {
            updateState({
                selectedUnprintedCustomer: isCurrentlySelected ? null : selectionKey,
                selectedPrintedCustomer: null,
                currentBillNo: null
            });
        }

        const customer = customers.find(x => String(x.short_name).toUpperCase() === String(customerCode).toUpperCase());

        if (!isCurrentlySelected) {
            // --- NEW CALCULATION LOGIC FOR GIVEN AMOUNT ---
            // We calculate the sum of the records that are about to be displayed
            const totals = salesRecords.reduce((acc, s) => {
                const weight = parseFloat(s.weight) || 0;
                const price = parseFloat(s.price_per_kg) || 0;
                const packs = parseFloat(s.packs) || 0;
                const pCost = parseFloat(s.CustomerPackCost) || 0;

                acc.billTotal += (weight * price);
                acc.totalBagPrice += (packs * pCost);

                return acc;
            }, { billTotal: 0, totalBagPrice: 0, totalLabour: 0 });

            const calculatedFinal = totals.billTotal + totals.totalBagPrice;

            try {
                let fetchedGivenAmount = "";
                // If it's a printed bill, try to fetch the amount already stored
                if (isPrinted) {
                    try {
                        const response = await api.get(`${routes.getCustomerGivenAmount}/${customerCode}`);
                        fetchedGivenAmount = response.data?.given_amount ?? calculatedFinal.toFixed(2);
                    } catch (error) {
                        fetchedGivenAmount = salesRecords[0]?.given_amount || calculatedFinal.toFixed(2);
                    }
                }

                setFormData({
                    ...initialFormData,
                    customer_code: customerCode,
                    customer_name: customer?.name || "",
                    telephone_no: customer?.telephone_no || "",
                    given_amount: fetchedGivenAmount // This fills the field immediately
                });

                fetchLoanAmount(customerCode);
                refs.supplier_code.current?.focus();

            } catch (error) {
                setFormData({
                    ...initialFormData,
                    customer_code: customerCode,
                    customer_name: customer?.name || "",
                    telephone_no: customer?.telephone_no || "",
                    given_amount: calculatedFinal.toFixed(2)
                });
                fetchLoanAmount(customerCode);
            }
        } else {
            handleClearForm();
        }

        updateState({ editingSaleId: null, isManualClear: false, customerSearchInput: "", priceManuallyChanged: false, gridPricePerKg: "" });
    };
    // Stable callbacks for the memoized sidebar lists (new functions every render made
    // React.memo useless, so both lists re-rendered on every keystroke).
    const handleCustomerClickRef = useRef(handleCustomerClick);
    handleCustomerClickRef.current = handleCustomerClick;
    const stableHandleCustomerClick = useCallback((...args) => handleCustomerClickRef.current(...args), []);
    const handlePrintedSearchChange = useCallback((value) => setState(prev => ({ ...prev, searchQueries: { ...prev.searchQueries, printed: value } })), []);
    const handleUnprintedSearchChange = useCallback((value) => setState(prev => ({ ...prev, searchQueries: { ...prev.searchQueries, unprinted: value } })), []);
    const toggleCashFilter = useCallback(() => setState(prev => ({ ...prev, isCashFilterActive: !prev.isCashFilterActive })), []);

    // "All Sales Records" table: rebuilt only when the list or the row being edited changes,
    // not on every keystroke in the entry form.
    const handleEditClickRef = useRef(handleEditClick);
    handleEditClickRef.current = handleEditClick;
    const allSalesRecordRows = useMemo(() => (
        sortedAllSalesRecords.map((sale, index) => (
                                                            <tr
                                                                key={sale.id || index}
                                                                onClick={() => handleEditClickRef.current(sale)}
                                                                style={{
                                                                    borderBottom: "1px solid #2a2a3e",
                                                                    cursor: "pointer",
                                                                    backgroundColor:
                                                                        editingSaleId === sale.id
                                                                            ? "#1e3a5f"
                                                                            : "transparent",
                                                                    transition: "background-color 0.2s"
                                                                }}
                                                                onMouseEnter={(e) => {
                                                                    if (editingSaleId !== sale.id) {
                                                                        e.currentTarget.style.backgroundColor = "#252540";
                                                                    }
                                                                }}
                                                                onMouseLeave={(e) => {
                                                                    if (editingSaleId !== sale.id) {
                                                                        e.currentTarget.style.backgroundColor = "transparent";
                                                                    }
                                                                }}
                                                            >
                                                                <td style={{ padding: "8px" }}>
                                                                    {sale.bill_no || "-"}
                                                                </td>

                                                                <td style={{ padding: "8px", fontWeight: "500" }}>
                                                                    {sale.customer_code || "-"}
                                                                </td>

                                                                <td style={{ padding: "8px" }}>
                                                                    {sale.supplier_code || "-"}
                                                                </td>

                                                                <td style={{ padding: "8px" }}>
                                                                    {sale.item_code || "-"}
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding: "8px",
                                                                        maxWidth: "150px",
                                                                        overflow: "hidden",
                                                                        textOverflow: "ellipsis",
                                                                        whiteSpace: "nowrap"
                                                                    }}
                                                                    title={sale.item_name}
                                                                >
                                                                    {sale.item_name || "-"}
                                                                </td>

                                                                <td style={{ padding: "8px", textAlign: "right" }}>
                                                                    {formatDecimal(sale.weight)}
                                                                </td>

                                                                <td style={{ padding: "8px", textAlign: "right" }}>
                                                                    {formatDecimal(sale.price_per_kg)}
                                                                </td>

                                                                <td style={{ padding: "8px", textAlign: "right" }}>
                                                                    {sale.packs || "0"}
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding: "8px",
                                                                        textAlign: "right",
                                                                        color:
                                                                            sale.Kuliya > 0
                                                                                ? "#ffd700"
                                                                                : "#888"
                                                                    }}
                                                                >
                                                                    {formatDecimal(sale.Kuliya || 0)}
                                                                </td>

                                                                <td
                                                                    style={{
                                                                        padding: "8px",
                                                                        textAlign: "right",
                                                                        fontWeight: "bold",
                                                                        color: "#4ade80"
                                                                    }}
                                                                >
                                                                    {formatDecimal(sale.total || 0)}
                                                                </td>
                                                            </tr>
                                                        ))
    ), [sortedAllSalesRecords, editingSaleId]);
    useLayoutEffect(() => {
        const box = allSalesScrollRef.current;
        if (!box) return;
        const head = box.querySelector('thead');
        const rows = [...box.querySelectorAll('tbody > tr')].slice(0, 3);
        const height = (head?.offsetHeight || 0) + rows.reduce((sum, row) => sum + row.offsetHeight, 0);
        setAllSalesListHeight(height > 0 ? height + 2 : null);
    }, [allSalesRecordRows, isLoadingAllSales]);
    const allSalesRecordTotals = useMemo(() => allSalesRecords.reduce((acc, s) => {
        acc.weight += parseFloat(s.weight) || 0;
        acc.total += parseFloat(s.total) || 0;
        return acc;
    }, { weight: 0, total: 0 }), [allSalesRecords]);

    // F5 (hold bill): the bill moves to the unprinted list and the screen clears at once; the
    // server is told in the background. If the server refuses, the records are put back.
    const holdInFlightRef = useRef(false);
    const handleMarkAllProcessed = async () => {
        if (holdInFlightRef.current) return;
        holdInFlightRef.current = true;
        try {
            // Records entered a moment ago must be saved first, or they'd be left behind
            if (!(await waitForPendingSaves())) { updateState({ errors: { form: unsavedLinesMessage() } }); return; }

            const salesToProcess = allSalesRef.current.filter(s =>
                !s._pending && s.id && (s.bill_printed === 'N' || !s.bill_printed || s.bill_printed === ''));
            if (salesToProcess.length === 0) return;

            const ids = new Set(salesToProcess.map(s => s.id));
            const previousStatus = new Map(salesToProcess.map(s => [s.id, s.bill_printed]));

            // --- Instant UI ---
            commitAllSales(prev => prev.map(s => ids.has(s.id) ? { ...s, bill_printed: "N" } : s));
            handleClearForm();
            updateState({ selectedUnprintedCustomer: null, selectedPrintedCustomer: null });
            refs.customer_code_input.current?.focus();

            // --- Server in the background ---
            const rollback = (reason) => {
                console.error("Failed to mark sales as processed:", reason);
                commitAllSales(prev => prev.map(s => ids.has(s.id) ? { ...s, bill_printed: previousStatus.get(s.id) } : s));
                updateState({ errors: { form: "Hold (F5) failed — the bill was not saved as unprinted. Please press F5 again." } });
            };
            api.post(routes.markAllProcessed, { sales_ids: [...ids] })
                .then(response => { if (!response.data.success) rollback(response.data.message); })
                .catch(err => rollback(err.message));
        } finally {
            holdInFlightRef.current = false;
        }
    };
    const printSingleContent = async (html, customerName) => {
        return new Promise((resolve) => {
            const printWindow = window.open('', '_blank', 'width=800,height=600');
            if (!printWindow) { alert("Please allow pop-ups for printing"); resolve(); return; }
            printWindow.document.open();
            printWindow.document.write(`<!DOCTYPE html><html><head><title>Print Bill - ${customerName}</title><style>body { margin: 0; padding: 20px; }@media print { body { padding: 0; } }</style></head><body>${html}<script>window.onload = function() { setTimeout(function() { window.print(); setTimeout(function() { window.close(); }, 1000); }, 500); }; window.onafterprint = function() { setTimeout(function() { window.close(); }, 500); };</script></body></html>`);
            printWindow.document.close();
            const checkPrintWindow = setInterval(() => { if (printWindow.closed) { clearInterval(checkPrintWindow); resolve(); } }, 500);
            setTimeout(() => { clearInterval(checkPrintWindow); if (!printWindow.closed) printWindow.close(); resolve(); }, 10000);
        });
    };

    const buildFullReceiptHTML = (salesData, billNo, customerName, mobile, globalLoanAmount = 0, billSize = '3inch') => {
        return ThermalBillHTML({ salesData, billNo, customerName, mobile, globalLoanAmount, billSize });
    };

    const formatReceiptValue = (value) => {
        if (value === null || value === undefined || value === '') return '0.00';
        const num = parseFloat(value);
        if (isNaN(num)) return '0.00';
        return num.toFixed(2);
    };
    const buildA4ReceiptHTML = (salesData, billNo, customerName, mobile, globalLoanAmount = 0) => {
        return A4BillHTML({ salesData, billNo, customerName, mobile, globalLoanAmount });
    };

    // The number the next new bill will get (preview only; nothing is reserved). The printed
    // bill always uses the number saved by mark-printed. "(Auto)" if the server can't say.
    const fetchNextBillNo = async () => {
        try {
            const res = await api.get(routes.nextBillNo);
            return res.data?.next_bill_no || "(Auto)";
        } catch (error) {
            console.warn("Could not load the next bill number:", error.message);
            return "(Auto)";
        }
    };

    useEffect(() => {
        if (!state.showBillPreview) return;
        let cancelled = false;
        setPreviewNextBillNo("...");
        fetchNextBillNo().then(no => { if (!cancelled) setPreviewNextBillNo(no); });
        return () => { cancelled = true; };
    }, [state.showBillPreview]);

    // F2 quick preview: shows the bill exactly as F1 would print it, built straight from
    // the currently displayed sales (no server refetch), in a small modal — no print dialog.
    const renderBillPreviewModal = () => {
        if (!state.showBillPreview) return null;
        if (displayedSales.length === 0) return null;

        const onClose = () => updateState({ showBillPreview: false });

        const printData = state.isBulkPrintEnabled ? combineSalesForPrinting(displayedSales) : displayedSales;
        const customerName = displayedSales[0]?.customer_code || "N/A";
        const mobile = formData.telephone_no || SHOP_PHONE;
        const currentLoan = loanAmount || 0;
        const isA4 = printMode === 'a4';
        const previewBillNo = displayedSales.find(s => s.bill_no)?.bill_no || previewNextBillNo;
        const previewHtml = isA4
            ? buildA4ReceiptHTML(printData, previewBillNo, customerName, mobile, currentLoan)
            : buildFullReceiptHTML(printData, previewBillNo, customerName, mobile, currentLoan, billSize);

        return (
            <div
                style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', backgroundColor: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000 }}
                onClick={onClose}
            >
                <div
                    style={{ backgroundColor: '#ffffff', borderRadius: '12px', width: '95%', maxWidth: isA4 ? '650px' : '380px', maxHeight: '90vh', padding: '0', position: 'relative', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', backgroundColor: '#111439' }}>
                        <span style={{ color: 'white', fontWeight: 'bold', fontSize: '14px' }}>
                            {tr("බිල් පෙරදසුන (F2) —")} {customerName}
                        </span>
                        <button
                            onClick={onClose}
                            style={{ background: '#374151', border: 'none', color: 'white', width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', fontSize: '14px' }}
                        > ✕ </button>
                    </div>
                    <div style={{ overflowY: 'auto', padding: '16px', backgroundColor: '#f1f1f1' }}>
                        <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                    </div>
                    <div style={{ padding: '12px 16px', borderTop: '1px solid #ddd', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                        <button
                            onClick={() => { onClose(); handlePrintAndClear(); }}
                            style={{ padding: '8px 18px', backgroundColor: '#ffc107', color: '#343a40', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}
                        >🖨️ Print (F1)</button>
                        <button
                            onClick={onClose}
                            style={{ padding: '8px 18px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}
                        >Close</button>
                    </div>
                </div>
            </div>
        );
    };

    // In your SalesEntry component, modify the handlePrintAndClear function:

    const handlePrintAndClear = async () => {
        // If any record submitted moments ago is still mid-request, wait for it to land
        // before deciding what belongs on this bill — otherwise it can get left out.
        // Each save merges its server result into allSalesRef before its promise settles, so
        // after this the local list is exactly what the server saved: no full refetch needed.
        if (!(await waitForPendingSaves())) { updateState({ errors: { form: unsavedLinesMessage() } }); return; }

        let salesData = getCurrentBillSales();

        if (!salesData.length) {
            alert(tr("මුද්‍රණය කිරීමට දත්ත නොමැත!"));
            return;
        }

        // Apply bulk printing combination if enabled
        const shouldCombine = state.isBulkPrintEnabled;
        let printData = salesData;

        if (shouldCombine) {
            printData = combineSalesForPrinting(salesData);
        }

        // --- ZERO PRICE VALIDATION ---
        const hasZeroPrice = printData.some(s => parseFloat(s.price_per_kg) === 0);
        if (hasZeroPrice) {
            alert(tr("මිල 0 ලෙස ඇති අයිතම මුද්‍රණය කළ නොහැක."));
            return;
        }

        const customerCode = salesData[0].customer_code || "N/A";
        const customerName = salesData[0].customer_code || salesData[0].customer_code || customerCode;
        const mobile = salesData[0].mobile || SHOP_PHONE;

        // Reuse the loan amount already tracked in state (kept fresh as the customer is
        // selected/typed via fetchLoanAmount) instead of re-fetching it here.
        const currentLoan = loanAmount || 0;

        // Get original IDs for marking as printed
        let idsToMark = salesData.map(s => s.id);
        if (shouldCombine) {
            idsToMark = printData.flatMap(s => s.original_ids);
        }

        // Compute the same bill total shown as "එකතුව" on the receipt (weight*price + pack cost + Kuliya,
        // grouped by row id the same way ThermalBillHTML groups it) so the spoken amount matches the print.
        const billFinalTotal = printData.reduce((sum, s) => {
            const weight = parseFloat(s.weight) || 0;
            const price = parseFloat(s.price_per_kg) || 0;
            const packs = parseInt(s.packs) || 0;
            const packCost = parseFloat(s.CustomerPackCost) || 0;
            const kuliya = parseFloat(s.Kuliya) || 0;
            return sum + (weight * price) + (packs * packCost) + kuliya;
        }, 0);

        // FIXED: Use the printMode prop to determine which template to use
        const buildReceipt = (billNo) => (printMode === 'a4'
            ? buildA4ReceiptHTML(printData, billNo, customerName, mobile, currentLoan)
            : buildFullReceiptHTML(printData, billNo, customerName, mobile, currentLoan, billSize));
        // Emailed copy: the same bill, with each record's supplier code above its value
        const buildEmailCopy = (billNo) => (printMode === 'a4'
            ? buildA4ReceiptHTML(printData, billNo, customerName, mobile, currentLoan)
            : ThermalBillHTML({ salesData: printData, billNo, customerName, mobile, globalLoanAmount: currentLoan, billSize, showSupplierCodes: true }));

        // Open the app's own print window at once. A reprint already has its number; for a new
        // bill the next number is filled in as soon as the server answers.
        const existingBillNo = salesData.find(s => s.bill_no)?.bill_no;
        const jobId = ++printJobIdRef.current;
        if (!existingBillNo) {
            fetchNextBillNo().then(no => setPrintJob(prev => (
                prev?.jobId === jobId ? { ...prev, previewHtml: buildReceipt(no) } : prev
            )));
        }
        setPrintJob({
            jobId,
            previewHtml: buildReceipt(existingBillNo || "..."),
            buildReceipt,
            buildEmailCopy,
            customerCode,
            customerName,
            currentLoan,
            idsToMark,
            telephoneNo: formData.telephone_no,
            billFinalTotal,
            busy: false,
            error: '',
        });
    };

    // Cancel in the print window: nothing was marked, the bill stays where it is
    const handleCancelPrintJob = () => {
        setPrintJob(null);
        refs.customer_code_input.current?.focus();
    };

    // Print in the print window: mark printed (bill number + SMS), then print
    const executePrintJob = async () => {
        const job = printJob;
        if (!job || job.busy) return;

        setPrintJob(prev => (prev ? { ...prev, busy: true, error: '' } : prev));
        updateState({ isPrinting: true });

        try {
            const { idsToMark, customerName, billFinalTotal } = job;

            const printResponse = await api.post(routes.markPrinted, {
                sales_ids: idsToMark,
                telephone_no: job.telephoneNo,
                customer_code: job.customerCode,
                customer_name: customerName,
                loan_amount: job.currentLoan
            });

            if (printResponse.data.status !== "success") {
                throw new Error(tr("මුද්‍රණය අසාර්ථකයි"));
            }

            // The backend returns the number as `customer_bill_no`; missing it here used to
            // trigger a full sales refetch before every print.
            let billNo = printResponse.data.customer_bill_no
                || printResponse.data.bill_no
                || printResponse.data.data?.bill_no
                || printResponse.data.sale?.bill_no
                || printResponse.data.sales?.[0]?.bill_no
                || (Array.isArray(printResponse.data.data) && printResponse.data.data[0]?.bill_no)
                || "";

            if (!billNo) {
                console.warn("mark-printed response did not include a bill_no, refetching sales to find it:", printResponse.data);
                try {
                    const freshRes = await api.get(routes.sales);
                    const freshSales = freshRes.data.data || freshRes.data.sales || freshRes.data || [];
                    const matched = freshSales.find(s => idsToMark.includes(s.id) && s.bill_no);
                    billNo = matched?.bill_no || "";
                } catch (refetchErr) {
                    console.warn("Failed to refetch sales for bill_no fallback:", refetchErr);
                }
            }

            // Never print a customer bill without its number. Pressing Print again is safe:
            // the server reuses the number already saved on these records.
            if (!billNo) throw new Error("No bill number was returned for this bill");

            // Persist the last printed bill's total so it's still shown after a page reload/navigation
            const lastPrintedBillInfo = { billNo, customerName, total: billFinalTotal, timestamp: Date.now() };
            try {
                localStorage.setItem('lastPrintedBill', JSON.stringify(lastPrintedBillInfo));
            } catch (e) {
                console.warn("Failed to persist last printed bill to localStorage:", e);
            }
            setLastPrintedBill(lastPrintedBillInfo);

            // Announce the bill total in Sinhala (x3) as it prints (starts its audio request
            // in the background), then send the bill straight to the printer — nothing else
            // stands between the server's bill number and the printout.
            speakSinhalaBillTotal(billFinalTotal);
            const printedHtml = job.buildReceipt(billNo);
            const printDone = printHtml(printedHtml);

            // Email a copy of this bill (with supplier codes). Not awaited: the server answers at once and sends
            // the mail afterwards, and a failure here never affects printing or the screen.
            api.post(routes.emailBill, {
                bill_no: String(billNo),
                customer_code: job.customerCode,
                customer_name: customerName,
                total: billFinalTotal,
                html: job.buildEmailCopy(billNo),
            }).catch(err => console.warn("Bill email copy failed:", err?.message || err));

            // Update local state immediately (no page reload), merged against the latest list
            // so it doesn't clobber any save that resolved meanwhile.
            const markedIds = new Set(idsToMark);
            commitAllSales(prev => prev.map(s =>
                markedIds.has(s.id) ? { ...s, bill_printed: "Y", bill_no: billNo } : s
            ));
            updateState({ selectedPrintedCustomer: null, selectedUnprintedCustomer: null, isPrinting: false });

            setPrintJob(null);
            handleClearForm(true);

            // Keep the cursor in the customer code field — the screen is ready for the next
            // bill without waiting for the printer to finish.
            refs.customer_code_input.current?.focus();

            // Sync with the server in the background once the print has been handed off
            printDone.then(() => fetchSalesOnly());

        } catch (error) {
            console.error("Printing error:", error);
            setPrintJob(prev => (prev ? { ...prev, busy: false, error: tr("මුද්‍රණය කිරීමේදී දෝෂයක් ඇති විය. / Printing failed, please try again.") } : prev));
            updateState({ isPrinting: false });
        }
    };
    const handleBillSizeChange = (e) => updateState({ billSize: e.target.value });
    useEffect(() => {
        if (currentUser?.role === 'Admin') {
            console.log("AdminView ref after mount:", adminViewRef.current);
        }
    }, [currentUser]);


    useEffect(() => {
        const handleShortcut = (e) => {
            if (e.key === "F10") {
                e.preventDefault();
                // This reloads the entire page from the server
                window.location.reload();
            }
            if (selectedPrintedCustomer && e.key === "F5") {
                e.preventDefault();
                return;
            }
            if (e.key === "F1") {
                e.preventDefault();
                // Directly call print function without focusing on given amount field
                handlePrintAndClear();
            }
            else if (e.key === "F5") {
                e.preventDefault();
                if (typeof handleMarkAllProcessed === "function") handleMarkAllProcessed();
            }
            else if (e.key === "F2" && displayedSales.length > 0) {
                e.preventDefault();
                updateState({ showBillPreview: true });
            }
        };
        window.addEventListener("keydown", handleShortcut);
        return () => window.removeEventListener("keydown", handleShortcut);
    }, [displayedSales, newSales, selectedPrintedCustomer, handlePrintAndClear, handleMarkAllProcessed, handleSubmitGivenAmount]);

    //new function to save phone no 
    const savePhoneNumber = async () => {
        const phoneNumber = formData.telephone_no;
        const customerCode = formData.customer_code || autoCustomerCode;

        if (!phoneNumber || !customerCode) {
            alert("Please enter both phone number and customer code");
            return;
        }

        // Validate phone number has exactly 10 digits
        if (phoneNumber.length !== 10 || !/^\d+$/.test(phoneNumber)) {
            alert("Please enter a valid 10-digit phone number");
            return;
        }

        try {
            const response = await api.post('/customers/check-or-create', {
                short_name: customerCode,
                telephone_no: phoneNumber
            });

            if (response.data.customer) {
                // Update the customer name if returned
                setFormData(prev => ({
                    ...prev,
                    customer_name: response.data.customer.name || prev.customer_name
                }));
                // Hide the save button after saving
                updateState({
                    showSavePhoneButton: false,
                    isTelephoneValid: false
                });
            }
        } catch (err) {
            console.error("Failed to save phone number:", err);
            alert("Failed to save phone number. Please try again.");
        }
    };

    const hasData = allSales.length > 0 || customers.length > 0 || items.length > 0 || suppliers.length > 0;
    //context related to bulkupdate
    return (
        <div className="sales-layout" style={{ maxWidth: '1400px', margin: '0 auto' }}>
            {isLoading && (<div className="fixed top-0 left-0 right-0 bg-blue-500 text-white py-1 text-center text-sm z-50">Refreshing data...</div>)}
            {state.isPrinting && (<div className="fixed top-0 left-0 right-0 bg-yellow-500 text-black py-1 text-center text-sm z-50">Printing in progress... Please wait</div>)}

            <div className="three-column-layout" style={{ opacity: isLoading ? 0.7 : 1, display: 'grid', gridTemplateColumns: '200px 1fr 200px', gap: '16px', padding: '10px', marginTop: '-149px' }}>
                <div className="left-sidebar" style={{ backgroundColor: '#1ec139ff', borderRadius: '0.75rem', maxHeight: '80.5vh', overflowY: 'auto' }}>
                    {hasData ? (
                        <CustomerList customers={printedCustomers} type="printed" searchQuery={searchQueries.printed} onSearchChange={handlePrintedSearchChange} selectedPrintedCustomer={selectedPrintedCustomer} selectedUnprintedCustomer={selectedUnprintedCustomer} handleCustomerClick={stableHandleCustomerClick} formatDecimal={formatDecimal} allSales={allSales} isCashFilterActive={state.isCashFilterActive} toggleCashFilter={toggleCashFilter} />
                    ) : (
                        <div className="w-full shadow-xl rounded-xl overflow-y-auto border border-black p-4 text-center" style={{ backgroundColor: "#1ec139ff", maxHeight: "80.5vh" }}>
                            <div style={{ backgroundColor: "#006400" }} className="p-1 rounded-t-xl">
                                <h2 className="font-bold text-white mb-1 whitespace-nowrap text-center" style={{ fontSize: '14px' }}>
                                    {tr("මුද්‍රණය කළ")}
                                </h2>
                            </div>
                            <div className="py-4">
                                <p className="text-gray-700">{tr("මුද්‍රණය කළ ගනුදෙනු දත්ත නොමැත.")}</p>
                            </div>
                        </div>
                    )}
                </div>

                <div className="center-form flex flex-col" style={{ backgroundColor: '#111439ff', padding: '20px', borderRadius: '0.75rem', color: 'white', minHeight: '80.5vh', height: 'auto', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', gridColumnStart: 2, gridColumnEnd: 3 }}>
                    {currentUser?.role === 'Admin' ? (
                        <AdminView
                            ref={adminViewRef}
                            allSales={allSales}
                            customers={customers}
                            items={items}
                            suppliers={suppliers}
                        />
                    ) : (
                        <div className="pos-sales-view flex flex-col h-full" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                            <div className="flex-shrink-0">
                                <form onSubmit={handleSubmit} className="space-y-4">
                                    <div className="w-full flex justify-between items-center">
                                        <div style={{ position: 'relative', top: '-20px', display: 'flex', alignItems: 'center', flexWrap: 'nowrap', flexShrink: 0, zIndex: 20 }}>
                                            <div className="font-bold text-lg whitespace-nowrap" style={{ color: 'red', fontSize: '1.35rem' }}>
                                                {tr("බිල් අං:")} {currentBillNo}
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginLeft: '100px' }}>
                                                <div className="font-bold text-xl whitespace-nowrap" style={{ color: 'red', fontSize: '1.15rem' }}>
                                                    {tr("මුළු විකුණුම්: Rs.")} {formatDecimal(totalSalesValue)}
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    <input
                                                        type="checkbox"
                                                        id="bulkPrintCheckbox"
                                                        checked={state.isBulkPrintEnabled}
                                                        onChange={(e) => updateState({ isBulkPrintEnabled: e.target.checked })}
                                                        style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#4CAF50' }}
                                                    />
                                                    <label htmlFor="bulkPrintCheckbox" style={{ color: 'white', fontSize: '0.9rem', fontWeight: 'bold', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                                                        Bulk Printing
                                                    </label>
                                                    {lastPrintedBill && (
                                                        <div className="font-bold text-xl whitespace-nowrap" style={{ color: '#4ade80', fontSize: '1.15rem', marginLeft: '15px' }}>
                                                            {tr("අවසන් බිල් එකතුව: Rs.")} {formatDecimal(lastPrintedBill.total)} (#{lastPrintedBill.billNo})
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex gap-10 items-center justify-start mt-4 mb-4 relative" style={{ minHeight: '150px' }}>
                                            {state.customerProfilePic && (
                                                <div onClick={() => handleImageClick('customer')} className="cursor-pointer hover:scale-105 transition-transform" style={{ position: 'absolute', left: '805px', top: '100px', display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '8px', zIndex: 10 }}>
                                                    <span className="text-xs text-gray-400">{tr("ගැ")}</span>
                                                    <div style={{ width: '100px', height: '100px', backgroundColor: 'white', border: '5px solid #1ec139', borderRadius: '15px', overflow: 'hidden', boxShadow: '0 10px 20px rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                                                        <img src={state.customerProfilePic} alt="Customer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                    </div>
                                                </div>
                                            )}
                                            {state.supplierProfilePic && (
                                                <div onClick={() => handleImageClick('supplier')} className="cursor-pointer hover:scale-105 transition-transform" style={{ position: 'absolute', left: '940px', top: '100px', display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
                                                    <span className="text-xs text-gray-400">{tr("සැ")}</span>
                                                    <div style={{ width: '100px', height: '100px', backgroundColor: 'white', border: '5px solid #3b82f6', borderRadius: '15px', overflow: 'hidden', boxShadow: '0 10px 20px rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                                                        <img src={state.supplierProfilePic} alt="Supplier Profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                    </div>
                                                </div>
                                            )}
                                            <ImagePreviewModal isOpen={state.isImageModalOpen} onClose={() => updateState({ isImageModalOpen: false })} data={state.selectedImageData} />
                                        </div>
                                    </div>

                                    <div className="flex items-end gap-3 w-full" style={{ marginTop: '-160px' }}>
                                        <div className="flex flex-col gap-2 w-full">
                                            <div className="flex-1 min-w-0" style={{ position: 'relative', top: '-50px' }}>
                                                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                                    <input id="telephone_no" ref={refs.telephone_no} name="telephone_no" value={formData.telephone_no || ""} onChange={(e) => handleInputChange("telephone_no", e.target.value)} onKeyDown={(e) => handleKeyDown(e, "telephone_no")} type="tel" maxLength="10" pattern="\d*" placeholder={tr("දුරකථන අංකය (10 ඉලක්කම්)")} disabled={!!selectedPrintedCustomer} className="px-2 py-1 font-bold text-sm w-full border rounded text-black placeholder-gray-500" style={{ backgroundColor: selectedPrintedCustomer ? '#4a5568' : '#f6f6ff', border: '1px solid #4a5568', color: 'white', height: '36px', fontSize: '1rem', padding: '0 0.75rem', borderRadius: '0.5rem', boxSizing: 'border-box', cursor: selectedPrintedCustomer ? 'not-allowed' : 'text', opacity: selectedPrintedCustomer ? 0.7 : 1, flex: 1 }} />
                                                    {state.showSavePhoneButton && (
                                                        <button onClick={savePhoneNumber} style={{ backgroundColor: '#4CAF50', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '0.5rem', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem', whiteSpace: 'nowrap', height: '36px' }}>
                                                            Save
                                                        </button>
                                                    )}
                                                    {/* No width of its own, so the fields below stay where they are.
                                                        onMouseDown: clicking the tick keeps the cursor in the field being typed */}
                                                    <div style={{ width: 0, marginLeft: '-8px', display: 'flex' }}>
                                                        <label
                                                            onMouseDown={(e) => e.preventDefault()}
                                                            style={{ display: 'flex', alignItems: 'center', gap: '8px', position: 'relative', zIndex: 21, flexShrink: 0, marginLeft: '18px', padding: '5px 12px', borderRadius: '6px', border: '1px solid #facc15', backgroundColor: isTicked ? '#facc15' : 'transparent', color: isTicked ? '#111' : 'white', fontSize: '0.9rem', fontWeight: 'bold', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                                        >
                                                            <input
                                                                type="checkbox"
                                                                id="lessOneKgCheckbox"
                                                                checked={isTicked}
                                                                onChange={(e) => handleTickChange(e.target.checked)}
                                                                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                                            />
                                                            -1kg / +Rs.100
                                                        </label>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex-1 min-w-0" style={{ marginTop: '-40px' }}>
                                                <input id="customer_code_input" ref={refs.customer_code_input} name="customer_code" value={formData.customer_code || autoCustomerCode} onChange={(e) => handleInputChange("customer_code", e.target.value.toUpperCase())} onKeyDown={(e) => handleKeyDown(e, "customer_code_input")} type="text" placeholder={tr("පාරිභෝගික කේතය")} className="px-2 py-1 uppercase font-bold text-sm w-full border rounded bg-white text-black placeholder-gray-500" style={{ backgroundColor: '#0d0d4d', border: '1px solid #4a5568', color: 'white', height: '36px', fontSize: '1rem', padding: '0 0.75rem', borderRadius: '0.5rem', boxSizing: 'border-box' }} />
                                            </div>
                                        </div>
                                        <div style={{ flex: '0 0 150px', minWidth: '120px', marginLeft: '-100px' }}>
                                            <Select id="customer_code_select" ref={refs.customer_code_select} value={formData.customer_code ? { value: formData.customer_code, label: `${formData.customer_code}` } : null} onChange={handleCustomerSelect} options={customerOptions} onInputChange={(v, { action }) => action === "input-change" && updateState({ customerSearchInput: v.toUpperCase() })} inputValue={customerSearchInput} placeholder={tr("පාරිභෝගිකයා තෝරන්න")} isClearable isSearchable styles={{ control: b => ({ ...b, minHeight: "36px", height: "36px", fontSize: "25px", backgroundColor: "white", borderColor: "#4a5568", borderRadius: "0.5rem" }), valueContainer: b => ({ ...b, padding: "0 6px", height: "36px" }), placeholder: b => ({ ...b, fontSize: "12px", color: "#a0aec0" }), input: b => ({ ...b, fontSize: "12px", color: "black", fontWeight: "bold" }), singleValue: b => ({ ...b, color: "black", fontSize: "12px", fontWeight: "bold" }), option: (b, s) => ({ ...b, color: "black", fontWeight: "bold", fontSize: "12px", backgroundColor: s.isFocused ? "#e5e7eb" : "white", cursor: "pointer" }) }} />
                                        </div>
                                        <div style={{ flex: '0 0 60px', minWidth: '120px' }}>
                                            <input id="price_per_kg" ref={refs.price_per_kg} name="price_per_kg" type="text" value={formData.price_per_kg} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && handleInputChange('price_per_kg', e.target.value)} onKeyDown={(e) => handleKeyDown(e, "price_per_kg")} placeholder={tr("එකවර මිල")} className="px-2 py-1 uppercase font-bold text-sm w-full border rounded bg-white text-black placeholder-gray-500" style={{ backgroundColor: '#0d0d4d', border: '1px solid #4a5568', color: 'white', height: '36px', fontSize: '1rem', padding: '0 0.75rem', borderRadius: '0.5rem', boxSizing: 'border-box' }} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="rounded-lg border relative bg-white flex items-center justify-start pl-2 pt-2.5" style={{ flex: "0 0 100px", marginLeft: "5px", height: "36px" }}>
                                                <span className="absolute left-2 top-1 text-gray-400 text-[10px] pointer-events-none">Loan Amount</span>
                                                <span className="text-black font-bold text-sm">Rs. {loanAmount < 0 ? formatDecimal(Math.abs(loanAmount)) : formatDecimal(loanAmount)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="w-full" style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", columnGap: "8px", alignItems: "end", marginTop: "8px" }}>
                                        <div style={{ gridColumnStart: 1, gridColumnEnd: 3 }}>
                                            <input id="supplier_code" ref={refs.supplier_code} name="supplier_code" value={formData.supplier_code} onChange={(e) => handleInputChange("supplier_code", e.target.value.toUpperCase())} onKeyDown={(e) => handleKeyDown(e, "supplier_code")} type="text" placeholder={tr("සැපයුම්කරු")} className="px-2 py-1 uppercase font-bold text-xs border rounded bg-white text-black placeholder-gray-500 w-full" style={{ width: "150px", backgroundColor: '#0d0d4d', border: '1px solid #4a5568', color: 'white', height: '44px', fontSize: '1.25rem', padding: '0 1rem', borderRadius: '0.5rem', boxSizing: 'border-box' }} />
                                        </div>
                                        {/* Above the customer section (20) but below pop-up windows (Bootstrap modals are 1055); its list opens in its own layer */}
                                        <div style={{ gridColumnStart: 5, gridColumnEnd: 7, marginLeft: "-120px", marginRight: "-2px", position: "relative", zIndex: 30 }}>
                                            {(() => {
                                                const currentFilteredOptions = itemOptions;

                                                return (
                                                    <Select
                                                        id="item_code_select"
                                                        ref={refs.item_code_select}
                                                        openMenuOnFocus={false}
                                                        isSearchable
                                                        tabSelectsValue={false}
                                                        closeMenuOnSelect={true}
                                                        blurInputOnSelect={true}
                                                        inputValue={state.itemSearchInput}
                                                        options={currentFilteredOptions}
                                                        placeholder={tr("භාණ්ඩය")}
                                                        defaultMenuIsOpen={false}
                                                        value={formData.item_code ? { value: formData.item_code, label: `${formData.item_code} - ${formData.item_name}` } : null}
                                                        onInputChange={(value, meta) => { if (meta.action === "input-change") { updateState({ itemSearchInput: value.toUpperCase() }); } }}
                                                        onChange={(selectedOption) => {
                                                            if (!selectedOption) return;
                                                            handleItemSelect(selectedOption);
                                                            updateState({ itemSearchInput: "" });
                                                            refs.weight.current?.focus();
                                                            refs.weight.current?.select();
                                                        }}
                                                        onKeyDown={(e) => {
                                                            // Handle Enter key - Let react-select handle selection when menu is open
                                                            if (e.key === "Enter") {
                                                                // Check if the user is currently highlighting an item in the open menu using arrow keys
                                                                const isMenuFocused = refs.item_code_select.current?.state?.focusedOptionId;

                                                                if (isMenuFocused) {
                                                                    // Let react-select natively select the highlighted item with Enter.
                                                                    // The native onChange handler above will automatically push focus to the weight field.
                                                                    return;
                                                                }

                                                                // FIXED: Prevent native HTML form submission from jumping focus back to Customer Code
                                                                e.preventDefault();

                                                                // Don't prevent default if menu might be open
                                                                // The onChange will handle moving to weight after selection
                                                                // We'll let react-select do its thing first
                                                                setTimeout(() => {
                                                                    // After a short delay, check if an item was selected
                                                                    // If no item was selected (formData.item_code is still empty), move to weight
                                                                    if (!formData.item_code) {
                                                                        // Check for shortcut keys (+, 0, 1, 2, 3)
                                                                        const shortcutKeys = ["+", "0", "1", "2", "3"];
                                                                        if (shortcutKeys.includes(state.itemSearchInput)) {
                                                                            const searchValue = state.itemSearchInput;
                                                                            let itemToUse = null;
                                                                            if (searchValue !== "+") {
                                                                                const matchingItem = items.find(item => String(item.no).toUpperCase() === searchValue.toUpperCase());
                                                                                if (matchingItem) {
                                                                                    itemToUse = { no: matchingItem.no, type: matchingItem.type, pack_due: matchingItem.pack_due, price_per_kg: matchingItem.price_per_kg };
                                                                                }
                                                                            }
                                                                            if (!itemToUse) {
                                                                                const lastSale = displayedSales[0];
                                                                                if (lastSale) {
                                                                                    itemToUse = { no: lastSale.item_code, type: lastSale.item_name, pack_due: lastSale.pack_due, price_per_kg: lastSale.price_per_kg };
                                                                                }
                                                                            }
                                                                            if (itemToUse) {
                                                                                const mockOption = { value: itemToUse.no, label: `${itemToUse.no} - ${itemToUse.type}`, item: { no: itemToUse.no, type: itemToUse.type, pack_due: itemToUse.pack_due, pack_cost: itemToUse.pack_cost, price_per_kg: itemToUse.price_per_kg } };
                                                                                handleItemSelect(mockOption);
                                                                                updateState({ itemSearchInput: "" });
                                                                            }
                                                                        }

                                                                        // Move to weight field after a short delay
                                                                        setTimeout(() => {
                                                                            if (refs.weight.current) {
                                                                                refs.weight.current.focus();
                                                                                refs.weight.current.select();
                                                                            }
                                                                        }, 100);
                                                                    }
                                                                }, 50);
                                                                // Don't call preventDefault here - let react-select handle selection
                                                                return;
                                                            }
                                                        }}
                                                        className="react-select-container font-bold text-sm w-full"
                                                        styles={{
                                                            control: base => ({
                                                                ...base,
                                                                height: "44px",
                                                                minHeight: "44px",
                                                                fontSize: "1.25rem",
                                                                backgroundColor: "white",
                                                                borderColor: "#4a5568",
                                                                borderRadius: "0.5rem",
                                                                zIndex: 10001
                                                            }),
                                                            valueContainer: base => ({ ...base, padding: "0 1rem", height: "44px" }),
                                                            input: base => ({ ...base, color: "black", fontSize: "1.25rem" }),
                                                            singleValue: base => ({ ...base, color: "black", fontWeight: "bold", fontSize: "1.25rem" }),
                                                            option: (base, state) => ({
                                                                ...base,
                                                                fontWeight: "bold",
                                                                color: "black",
                                                                backgroundColor: state.isFocused ? "#e5e7eb" : "white",
                                                                fontSize: "1rem",
                                                                ...(state.isSelected && { backgroundColor: "#e5e7eb" }),
                                                                zIndex: 10002
                                                            }),
                                                            menu: base => ({
                                                                ...base,
                                                                marginTop: "4px",
                                                                zIndex: 10003,
                                                                position: "absolute"
                                                            }),
                                                            menuPortal: base => ({ ...base, zIndex: 10003 })
                                                        }}
                                                        openMenuOnClick={true}
                                                        menuPlacement="auto"
                                                        menuPortalTarget={document.body}
                                                    />
                                                );
                                            })()}
                                        </div>
                                        {[
                                            { id: 'weight', placeholder: tr("බර"), fieldRef: refs.weight },
                                            { id: 'price_per_kg_grid_item', placeholder: tr("මිල"), fieldRef: refs.price_per_kg_grid_item },
                                            { id: 'packs', placeholder: tr("අසුරුම්"), fieldRef: refs.packs },
                                            { id: 'kuliya', placeholder: tr("කුලිය"), fieldRef: refs.kuliya, isReadOnly: false }
                                        ].map(({ id, placeholder, fieldRef, isReadOnly = false }) => (
                                            <div key={id} style={{
                                                ...(id === 'weight' && { gridColumnStart: 8, gridColumnEnd: 9, marginLeft: "-70px", width: "100px" }),
                                                ...(id === 'price_per_kg_grid_item' && { gridColumnStart: 9, gridColumnEnd: 10, marginLeft: "-30px", width: "105px" }),
                                                ...(id === 'packs' && { gridColumnStart: 10, gridColumnEnd: 11 }),
                                                ...(id === 'kuliya' && { gridColumnStart: 11, gridColumnEnd: 13, marginLeft: "10px" })
                                            }}>
                                                <input
                                                    id={id}
                                                    ref={fieldRef}
                                                    name={id}
                                                    type="text"
                                                    value={id === 'price_per_kg_grid_item' ? gridPricePerKg : formData[id]}
                                                    onChange={(e) => {
                                                        if (id === 'price_per_kg_grid_item') {
                                                            handleInputChange(id, e.target.value);
                                                        } else if (id === 'kuliya') {
                                                            const newValue = e.target.value;
                                                            // Allow empty or numbers (including 0)
                                                            if (newValue === '' || /^\d*\.?\d*$/.test(newValue)) {
                                                                handleKuliyaChange(newValue);
                                                                handleInputChange(id, newValue);
                                                            }
                                                        } else if (/^\d*\.?\d*$/.test(e.target.value)) {
                                                            handleInputChange(id, e.target.value);
                                                            if (id === 'weight' || id === 'packs') {
                                                                updateState({ isKuliyaManuallyChanged: false });
                                                            }
                                                        }
                                                    }}
                                                    onKeyDown={(e) => {
                                                        if (id === 'kuliya') {
                                                            // Submit via handleKeyDown so focus moves to supplier_code afterward
                                                            if (e.key === 'Enter') {
                                                                handleKeyDown(e, id);
                                                                return;
                                                            }
                                                            // Digits and '.' are allowed so the cashier can type their own kuliya;
                                                            // only signs/exponents are blocked.
                                                            const blockedKeys = ['-', 'e', 'E', '+'];
                                                            if (blockedKeys.includes(e.key)) {
                                                                e.preventDefault();
                                                            }
                                                        } else {
                                                            handleKeyDown(e, id);
                                                        }
                                                    }}
                                                    onBlur={(e) => {
                                                        if (id === 'kuliya') {
                                                            // If value is empty or not a number, set to 0
                                                            if (!e.target.value || isNaN(parseFloat(e.target.value))) {
                                                                const zeroValue = '0';
                                                                handleKuliyaChange(zeroValue);
                                                                handleInputChange(id, zeroValue);
                                                            }
                                                        }
                                                    }}
                                                    placeholder={placeholder}
                                                    readOnly={isReadOnly}
                                                    className="px-2 py-1 uppercase font-bold text-xs border rounded bg-white text-black placeholder-gray-500 text-center"
                                                    style={{
                                                        backgroundColor: isReadOnly ? '#e2e8f0' : 'white',
                                                        borderRadius: '0.5rem',
                                                        textAlign: 'right',
                                                        fontSize: '1.125rem',
                                                        height: '40px',
                                                        boxSizing: 'border-box',
                                                        width: '100%'
                                                    }}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                    <button type="submit" style={{ display: "none" }}></button>
                                </form>
                                {errors.form && <div className="mt-6 p-3 bg-red-100 text-red-700 rounded-xl">{errors.form}</div>}
                            </div>

                            {/* MAIN TABLE SECTION - ONLY ONE INSTANCE */}
                            {/* With no bill on screen, All Sales Records sits at the bottom of the panel, level with the sidebars */}
                            <div className="flex-grow overflow-y-auto mt-1" style={displayedSales.length === 0 ? { flex: 1, display: 'flex', flexDirection: 'column' } : undefined}>
                                {displayedSales.length > 0 ? (
                                    <>
                                        <table className="min-w-full border-gray-200 rounded-xl text-sm" style={{ backgroundColor: '#000000', color: 'white', borderCollapse: 'collapse', margin: '0px 0', width: '100%' }}>
                                            <thead>
                                                <tr style={{ backgroundColor: '#000000' }}>
                                                    <th className="px-2 py-2 border text-center" style={{ backgroundColor: '#f5fafb', color: '#000000', width: '40px' }}>
                                                        <input type="checkbox" checked={allDisplayedSelected} onChange={toggleSelectAllSales} disabled={displayedSales.length === 0} title="Select all" style={{ cursor: 'pointer' }} />
                                                    </th>
                                                    {['Sup code', tr("කේතය"), tr("අයිතමය"), tr("බර(kg)"), tr("මිල"), tr("අගය"), tr("මලු"), 'Actions'].map((header, index) => (
                                                        <th key={index} className="px-4 py-2 border" style={{ backgroundColor: '#f5fafb', color: '#000000' }}>{header}</th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {displayedSales.map((s, idx) => {
                                                    const isSelected = state.selectedSalesIds.includes(s.id);
                                                    return (
                                                        <tr key={idx} tabIndex={0} className={`text-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 ${isSelected ? 'bg-blue-900' : ''}`} onClick={() => handleEditClick(s)} onContextMenu={(e) => handleRightClick(e, s)} style={{ backgroundColor: isSelected ? '#1e40af' : 'transparent', opacity: s._pending ? 0.6 : 1 }} title={s._pending ? 'Saving…' : undefined}>
                                                            <td className="px-2 py-2 border text-center" onClick={(e) => e.stopPropagation()}>
                                                                <input type="checkbox" checked={isSelected} onChange={() => toggleSaleSelection(s.id)} onClick={(e) => e.stopPropagation()} style={{ cursor: 'pointer' }} />
                                                            </td>
                                                            <td className="px-4 py-2 border">{s.supplier_code}</td>
                                                            <td className="px-4 py-2 border">{s.item_code}</td>
                                                            <td className="px-4 py-2 border">{s.item_name}</td>
                                                            <td className="px-2 py-2 border">{formatDecimal(s.weight)}</td>
                                                            <td className="px-2 py-2 border">{formatDecimal(s.price_per_kg)}</td>
                                                            <td className="px-2 py-2 border">
                                                                {formatDecimal((parseFloat(s.weight) || 0) * (parseFloat(s.price_per_kg) || 0) + (parseFloat(s.packs) || 0) * (parseFloat(s.pack_due) || 0))}
                                                            </td>
                                                            <td className="px-2 py-2 border">{s.packs}</td>
                                                            <td className="px-2 py-2 border text-center">
                                                                <button onClick={(e) => { e.stopPropagation(); handleDeleteRecord(s.id); }} className="text-black font-bold p-1 rounded-full bg-white hover:bg-gray-200">🗑️</button>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>

                                        <ContextMenu show={state.bulkUpdateContextMenu.show} onClose={closeContextMenu} onUpdate={handleBulkUpdateCustomer} selectionCriteria={selectedSalesSummary} selectedCount={state.selectedSalesIds.length} />

                                        {displayedSales.length > 0 && (<SalesSummaryFooter sales={displayedSales} formatDecimal={formatDecimal} />)}

                                        <div className="flex gap-4 items-start">
                                            <ItemSummary sales={displayedSales} formatDecimal={formatDecimal} />
                                            <BreakdownDisplay sale={selectedSaleForBreakdown} formatDecimal={formatDecimal} />
                                        </div>

                                        <div className="flex items-center justify-between mb-4" style={{ marginTop: "35px" }}>
                                            {displayedSales.length > 0 && (
                                                <div className="text-2xl font-bold" style={{ color: 'red' }}>
                                                    {tr("(විකුණුම්: Rs.")} {formatDecimal(salesTotal)} {tr("+ මල්ලක අගය: Rs.")} {formatDecimal(packCostTotal)} {tr("+ කුලිය: Rs.")} {formatDecimal(kuliyaTotal)} )
                                                </div>
                                            )}
                                        </div>
                                    </>
                                ) : (
                                    <div
                                        style={{
                                            marginTop: "auto",
                                            paddingTop: "40px",
                                            display: "flex",
                                            flexDirection: "column"
                                        }}
                                    >
                                        {/* Header */}
                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                marginBottom: "8px",
                                                padding: "0 4px",
                                                flexShrink: 0
                                            }}
                                        >
                                            <span
                                                style={{
                                                    color: "#888",
                                                    fontSize: "13px",
                                                    fontWeight: "500"
                                                }}
                                            >
                                                📋 All Sales Records ({allSalesRecords.length} total)
                                            </span>

                                            {isLoadingAllSales && (
                                                <span
                                                    style={{
                                                        color: "#ffd700",
                                                        fontSize: "12px"
                                                    }}
                                                >
                                                    Loading...
                                                </span>
                                            )}
                                        </div>

                                        {/* Scrollable Table Container */}
                                        <div
                                            ref={allSalesScrollRef}
                                            className="all-sales-scroll"
                                            style={{
                                                maxHeight: allSalesListHeight ? `${allSalesListHeight}px` : "160px",
                                                overflowY: "scroll",
                                                overflowX: "auto",
                                                border: "1px solid #4a5568",
                                                borderRadius: "0.5rem",
                                                backgroundColor: "#1a1a2e"
                                            }}
                                        >
                                            <table
                                                style={{
                                                    width: "100%",
                                                    borderCollapse: "collapse",
                                                    color: "white",
                                                    fontSize: "13px",
                                                    margin: 0 // App.css adds 90px above .center-form tables
                                                }}
                                            >
                                                {/* Transparent Sticky Header */}
                                                <thead
                                                    style={{
                                                        position: "sticky",
                                                        top: 0,
                                                        zIndex: 1, // lower than dropdown
                                                        background: "#1a1a2e" // solid, so rows scrolling under it don't show through
                                                    }}
                                                >
                                                    <tr
                                                        style={{
                                                            backgroundColor: "transparent",
                                                            borderBottom: "1px solid rgba(255,255,255,0.1)"
                                                        }}
                                                    >
                                                        <th style={{ padding: "10px 8px", textAlign: "left", fontWeight: "bold" }}>Bill No</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "left", fontWeight: "bold" }}>Customer</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "left", fontWeight: "bold" }}>Supplier</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "left", fontWeight: "bold" }}>Item Code</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "left", fontWeight: "bold" }}>Item Name</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "right", fontWeight: "bold" }}>Weight (kg)</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "right", fontWeight: "bold" }}>Price/kg</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "right", fontWeight: "bold" }}>Packs</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "right", fontWeight: "bold" }}>Kuliya</th>
                                                        <th style={{ padding: "10px 8px", textAlign: "right", fontWeight: "bold" }}>Total</th>
                                                    </tr>
                                                </thead>

                                                <tbody>
                                                    {isLoadingAllSales ? (
                                                        <tr>
                                                            <td
                                                                colSpan="10"
                                                                style={{
                                                                    padding: "40px",
                                                                    textAlign: "center",
                                                                    color: "#888"
                                                                }}
                                                            >
                                                                Loading sales records...
                                                            </td>
                                                        </tr>
                                                    ) : allSalesRecords.length === 0 ? (
                                                        <tr>
                                                            <td
                                                                colSpan="10"
                                                                style={{
                                                                    padding: "40px",
                                                                    textAlign: "center",
                                                                    color: "#888",
                                                                    fontStyle: "italic"
                                                                }}
                                                            >
                                                                No sales records found in database.
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        allSalesRecordRows
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>

                                        {/* Footer Summary */}
                                        {allSalesRecords.length > 0 && !isLoadingAllSales && (
                                            <div
                                                style={{
                                                    padding: "12px",
                                                    backgroundColor: "#0f0f23",
                                                    borderRadius: "0.5rem",
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    marginTop: "6px",
                                                    flexShrink: 0
                                                }}
                                            >
                                                <span style={{ color: "#888", fontSize: "12px" }}>
                                                    Total Records: {allSalesRecords.length}
                                                </span>

                                                <span style={{ color: "#888", fontSize: "12px" }}>
                                                    Total Weight:{" "}
                                                    {formatDecimal(allSalesRecordTotals.weight)}{" "}
                                                    kg
                                                </span>

                                                <span
                                                    style={{
                                                        color: "#4ade80",
                                                        fontSize: "12px",
                                                        fontWeight: "bold"
                                                    }}
                                                >
                                                    Total Value: Rs.{" "}
                                                    {formatDecimal(allSalesRecordTotals.total)}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="right-sidebar" style={{ backgroundColor: '#1ec139ff', borderRadius: '0.75rem', maxHeight: '80.5vh', overflowY: 'auto', gridColumnStart: 3, gridColumnEnd: 4 }}>
                    {hasData ? (
                        <CustomerList customers={unprintedCustomers} type="unprinted" searchQuery={searchQueries.unprinted} onSearchChange={handleUnprintedSearchChange} selectedPrintedCustomer={selectedPrintedCustomer} selectedUnprintedCustomer={selectedUnprintedCustomer} handleCustomerClick={stableHandleCustomerClick} formatDecimal={formatDecimal} allSales={allSales} />
                    ) : (
                        <div className="w-full shadow-xl rounded-xl overflow-y-auto border border-black p-4 text-center" style={{ backgroundColor: "#1ec139ff", maxHeight: "80.5vh" }}>
                            <div style={{ backgroundColor: "#006400" }} className="p-1 rounded-t-xl">
                                <h2 className="font-bold text-white mb-1 whitespace-nowrap text-center" style={{ fontSize: '14px' }}>{tr("මුද්‍රණය නොකළ")}</h2>
                            </div>
                            <div className="py-4">
                                <p className="text-gray-700">{tr("මුද්‍රණය නොකළ විකුණුම් කිසිවක් සොයාගත නොහැක")}</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>
            {waAlert && (
                <div role="alertdialog" style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 2000, width: 340, background: '#fff', color: '#111', borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,.35)', border: '2px solid #25D366', padding: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <b style={{ color: '#128C7E' }}>📲 මුද්‍රිත බිල්පතක් වෙනස් විය</b>
                        <button type="button" onClick={() => setWaAlert(null)} aria-label="close" style={{ border: 'none', background: 'transparent', fontSize: 18, cursor: 'pointer' }}>✕</button>
                    </div>
                    <div style={{ fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 140, overflowY: 'auto', background: '#f6f6f6', borderRadius: 6, padding: 6, marginBottom: 8 }}>{waAlert.text}</div>
                    <a href={waAlert.url} target="_blank" rel="noopener noreferrer" onClick={() => setTimeout(() => setWaAlert(null), 300)}
                        style={{ display: 'block', textAlign: 'center', background: '#25D366', color: '#fff', fontWeight: 700, borderRadius: 8, padding: '8px 10px', textDecoration: 'none' }}>
                        📲 WhatsApp යවන්න ({waAlert.phone})
                    </a>
                </div>
            )}
            {renderBillPreviewModal()}
            {printJob && (
                <PrintPreviewDialog
                    html={printJob.previewHtml}
                    title={`${tr("බිල මුද්‍රණය / Print bill —")} ${printJob.customerName}`}
                    onPrint={executePrintJob}
                    onCancel={handleCancelPrintJob}
                    busy={printJob.busy}
                    error={printJob.error}
                    wide={printMode === 'a4'}
                />
            )}
        </div>
    );
}