import React, { useState, useEffect } from 'react';
import api from '../../api';
import Layout from '../Layout/Layout';
import './FinancialReport.css';
import { SHOP_NAME } from '../../config/shop';
import { tr } from '../../i18n';
import { printHtml } from '../../utils/printHtml';
import { onePageDocument, escapeHtml } from '../../utils/onePagePrint';
import DateRangeLock from '../common/DateRangeLock';

const FinancialReport = () => {
    const [loanRows, setLoanRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    // Morning drawer cash: typed in the box, applied to the calculations on Enter
    const [openingCash, setOpeningCash] = useState(() => {
        try { return localStorage.getItem('financial_opening_cash') || '0'; } catch { return '0'; }
    });
    const [savedOpeningCash, setSavedOpeningCash] = useState(() => parseFloat(openingCash) || 0);
    // Date range: empty = the open working day (as before); past days come from sales history
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [appliedRange, setAppliedRange] = useState(null); // { start, end } once "Show" is pressed
    // Drawer cash for a chosen past date range (typed here, not saved)
    const [rangeCash, setRangeCash] = useState('0');
    const [appliedRangeCash, setAppliedRangeCash] = useState(0);
    const appliedOpeningCash = appliedRange ? appliedRangeCash : savedOpeningCash;
    // Tick next to cash in hand: take off unprinted customer bills and add unprinted supplier amounts
    const [includeUnprinted, setIncludeUnprinted] = useState(false);

    // State for financial report
    const [financialData, setFinancialData] = useState({
        totalDr: 0,
        totalCr: 0,
        salesTotal: 0,
        supplierTotalCost: 0,
        commissionProfit: 0,
        kuliyaTotal: 0,
        totalProfit: 0,
        totalDamages: 0,
        totalOldLoans: 0,
        totaltodayLoans: 0,
        totalQtySold: 0,
        totalBillsPrinted: 0,
        firstBillTime: '',
        lastBillTime: '',
        firstBillNo: '',
        lastBillNo: '',
        unprintedBillsTotal: 0,
        unprintedSupplierTotal: 0,
        companyName: SHOP_NAME,
        reportDate: new Date().toLocaleString(),
    });

    useEffect(() => {
        fetchSettings();
    }, []);

    useEffect(() => {
        fetchFinancialReport(appliedRange);
    }, [appliedRange]);

    const showDateRange = () => {
        if (!startDate && !endDate) return;
        const start = startDate || endDate;
        const end = endDate || startDate;
        setRangeCash('0');
        setAppliedRangeCash(0);
        setAppliedRange(start <= end ? { start, end } : { start: end, end: start });
    };

    const clearDateRange = () => {
        setStartDate('');
        setEndDate('');
        setAppliedRange(null);
    };

    // Fetch company name and report date from backend
    const fetchSettings = async () => {
        try {
            const response = await api.get('/settings');
            if (response.data) {
                setFinancialData(prev => ({
                    ...prev,
                    companyName: SHOP_NAME,
                    reportDate: response.data.value || new Date().toLocaleString()
                }));
            }
        } catch (err) {
            console.error("Error fetching settings:", err);
        }
    };

    const fetchFinancialReport = async (range) => {
        try {
            setLoading(true);
            setError('');
            const params = range ? { start_date: range.start, end_date: range.end } : {};
            const response = await api.get('/financial-report', { params });
            if (response.data.success) {
                const data = response.data.data;
                setLoanRows(data.loanRows || []);
                if (!range) syncOpeningCash(data.openingCash);
                setFinancialData(prev => ({
                    ...prev,
                    totalDr: data.totalDr || 0,
                    totalCr: data.totalCr || 0,
                    salesTotal: data.salesTotal || 0,
                    supplierTotalCost: data.supplierTotalCost || 0,
                    commissionProfit: data.commissionProfit || 0,
                    kuliyaTotal: data.kuliyaTotal || 0,
                    totalProfit: data.totalProfit || 0,
                    totalDamages: data.totalDamages || 0,
                    totalOldLoans: data.totalOldLoans || 0,
                    totaltodayLoans: data.totaltodayLoans || 0,
                    totalQtySold: data.totalQtySold || 0,
                    totalBillsPrinted: data.totalBillsPrinted || 0,
                    firstBillTime: data.firstBillTime || 'N/A',
                    lastBillTime: data.lastBillTime || 'N/A',
                    firstBillNo: data.firstBillNo || 'N/A',
                    lastBillNo: data.lastBillNo || 'N/A',
                    unprintedBillsTotal: data.unprintedBillsTotal || 0,
                    unprintedSupplierTotal: data.unprintedSupplierTotal || 0,
                }));
            } else {
                setError('Failed to load financial report');
            }
        } catch (err) {
            setError('Error fetching financial report: ' + (err.response?.data?.message || err.message));
            console.error('Error:', err);
        } finally {
            setLoading(false);
        }
    };


    // The drawer cash is saved on the server for the working day, so the day end email
    // (sent by Process Day from any computer) uses exactly the figure shown here.
    const saveOpeningCashToServer = (amount) => {
        api.post('/financial-report/opening-cash', { amount }).catch(err => console.error('Could not save drawer cash:', err));
    };

    // Server value wins; if none is saved yet, the value on this computer is shown and saved
    const syncOpeningCash = (serverValue) => {
        if (serverValue !== null && serverValue !== undefined) {
            const v = String(serverValue);
            setOpeningCash(v);
            setSavedOpeningCash(parseFloat(v) || 0);
            try { localStorage.setItem('financial_opening_cash', v); } catch { /* ignore */ }
        } else {
            let local = '0';
            try { local = localStorage.getItem('financial_opening_cash') || '0'; } catch { /* ignore */ }
            setOpeningCash(local);
            setSavedOpeningCash(parseFloat(local) || 0);
            saveOpeningCashToServer(parseFloat(local) || 0);
        }
    };

    const applyOpeningCash = () => {
        if (appliedRange) {
            setAppliedRangeCash(parseFloat(rangeCash) || 0);
            return;
        }
        setSavedOpeningCash(parseFloat(openingCash) || 0);
        try { localStorage.setItem('financial_opening_cash', openingCash); } catch { /* ignore */ }
        saveOpeningCashToServer(parseFloat(openingCash) || 0);
    };

    const formatNumber = (num) => {
        if (num === null || num === undefined) return '';
        return parseFloat(num).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    };

    const rangeLabel = appliedRange
        ? (appliedRange.start === appliedRange.end ? appliedRange.start : `${appliedRange.start} – ${appliedRange.end}`)
        : '';
    const multiDay = !!appliedRange && appliedRange.start !== appliedRange.end;
    const headerDate = appliedRange ? rangeLabel : financialData.reportDate;

    const dateBar = (
        <div className="fr-date-bar d-flex flex-wrap align-items-end gap-2 mb-3 p-2 rounded" style={{ background: '#e8f5e9', color: '#000' }}>
            <DateRangeLock>
            <>
            <div>
                <label className="form-label mb-0 small fw-bold">{tr("ආරම්භක දිනය")}</label>
                <input type="date" className="form-control form-control-sm" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
                <label className="form-label mb-0 small fw-bold">{tr("අවසන් දිනය")}</label>
                <input type="date" className="form-control form-control-sm" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <button type="button" className="btn btn-sm btn-success" onClick={showDateRange}>{tr("පෙන්වන්න")}</button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={clearDateRange} disabled={!appliedRange && !startDate && !endDate}>{tr("අද දිනය")}</button>
            </>
            </DateRangeLock>
            <span className="small fw-bold ms-2">
                {appliedRange ? `${tr("පෙන්වන්නේ")}: ${rangeLabel}` : tr("අද වැඩ කරන දිනය")}
            </span>
        </div>
    );

    if (loading) return (
        <Layout>
            <div className="container mt-4 text-center">
                <div className="spinner-border text-success" role="status">
                    <span className="visually-hidden">Loading...</span>
                </div>
                <p className="mt-2">Loading financial report...</p>
            </div>
        </Layout>
    );

    if (error) return (
        <Layout>
            <div className="container mt-4">
                {dateBar}
                <div className="alert alert-danger">{error}</div>
            </div>
        </Layout>
    );

    const salesTotal = financialData.salesTotal;
    const supplierTotal = financialData.supplierTotalCost;
    const commissionProfit = financialData.commissionProfit;
    const kuliyaTotal = financialData.kuliyaTotal;
    const loansReceived = loanRows.reduce((sum, r) => sum + Math.abs(r.received || 0), 0);
    const loansPaid = loanRows.reduce((sum, r) => sum + Math.abs(r.paid || 0), 0);

    // Same as the desktop day-end report:
    //   received = sales + morning drawer cash + loans/other money received
    //   paid     = farmers (after commission) + kuliya + loans/expenses paid out
    //   cash in hand = received - paid; the second figure is the cash without the kuliya taken off
    //   (kuliya not yet paid out to the porters), so the kuliya is added back
    const totalReceived = salesTotal + appliedOpeningCash + loansReceived;
    const totalPaid = supplierTotal + kuliyaTotal + loansPaid;
    const baseCashInHand = totalReceived - totalPaid;
    // Unprinted bills live in today's sales table only, so the tick applies to the open day
    const unprintedBillsTotal = financialData.unprintedBillsTotal;
    const unprintedSupplierTotal = financialData.unprintedSupplierTotal;
    const unprintedApplied = includeUnprinted && !appliedRange;
    const cashInHand = unprintedApplied
        ? baseCashInHand - unprintedBillsTotal + unprintedSupplierTotal
        : baseCashInHand;
    const cashInHandLessKuliya = cashInHand + kuliyaTotal;

    // Print: one organised A4 page (black and white), whatever the number of loan rows
    const handlePrint = () => {
        const n = (v) => escapeHtml(formatNumber(v));
        const row = (label, received, paid) => `<tr><td>${escapeHtml(label)}</td><td class="r">${received}</td><td class="r">${paid}</td></tr>`;
        const loanRowsHtml = loanRows.map(r => row(
            multiDay && r.date ? `${r.date}  ${r.description}` : r.description,
            r.received ? n(Math.abs(r.received)) : '',
            r.paid ? n(Math.abs(r.paid)) : ''
        )).join('');
        const body = `
            <div class="op-head">
                <div class="op-shop">${escapeHtml(financialData.companyName)}</div>
                <div class="op-title">${escapeHtml(tr("විකුණුම් වාර්තාව"))}</div>
                <div class="op-date">${escapeHtml(headerDate)}</div>
            </div>
            <div class="op-grid">
                <div class="op-kv"><span>${escapeHtml(tr("මුළු වෙළදාමේ එකතුව :"))}</span><span>${n(salesTotal)}</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("ලොරි වලින් ලද ආදායම :"))}</span><span>${n(0)}</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("ගොවියන්ගෙන් ලද ආදායම :"))}</span><span>${n(commissionProfit)}</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("කොමිස් අඩු කළ සැපයුම්කරු එකතුව"))}</span><span>${n(supplierTotal)}</span></div>
            </div>
            <table>
                <thead><tr><th style="width:50%">${escapeHtml(tr("විස්තරය"))}</th><th class="r">${escapeHtml(tr("ලැබීම"))}</th><th class="r">${escapeHtml(tr("ගෙවීම"))}</th></tr></thead>
                <tbody>
                    ${row(tr("මුළු වෙළදාමේ එකතුව"), n(salesTotal), '')}
                    ${row(tr("කොමිස් අඩු කර ලොරි වලට ගෙවූ මුදල"), '', n(0))}
                    ${row(tr("කොමිස් අඩු කර ගොවියන්ට ගෙවූ මුදල"), '', n(supplierTotal))}
                    ${row(tr("බෙදා හරිනු ලැබූ මුළු කුලී එකතුව"), '', n(kuliyaTotal))}
                    ${row(tr("දවස ආරම්භයේ ලාච්චුවේ තිබූ මුදල"), n(appliedOpeningCash), '')}
                    ${row(tr("වෙනත් ලැබීම්/ආදායම"), n(0), '')}
                    ${loanRowsHtml}
                    <tr class="op-total"><td>${escapeHtml(tr("එකතුවන්"))}</td><td class="r">${n(totalReceived)}</td><td class="r">${n(totalPaid)}</td></tr>
                </tbody>
            </table>
            <div class="op-grid">
                <div class="op-kv op-big"><span>${escapeHtml(tr("ඇතැති මුදල"))}</span><span>${n(cashInHand)}</span></div>
                <div class="op-kv op-big"><span>${escapeHtml(tr("කුලී මුදල අඩු නොකර ඇතැති මුදල :"))}</span><span>${n(cashInHandLessKuliya)}</span></div>
                <div class="op-kv op-big"><span>${escapeHtml(tr("මුළු කොමිස් ආදායම"))}</span><span>${n(commissionProfit)}</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("මුළු හානිය"))}</span><span>${n(financialData.totalDamages)}</span></div>
            </div>
            <div class="op-grid">
                <div class="op-kv"><span>${escapeHtml(tr("අද දින පරණ නය"))}</span><span>${n(financialData.totalOldLoans)}</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("අද දින නය ගැනීම"))}</span><span>${n(Math.abs(financialData.totaltodayLoans))}</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("මුළු විකිණුම් ප්‍රමාණය"))}</span><span>${n(financialData.totalQtySold)}</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("මුළු මුද්‍රිත බිල්පත්"))}</span><span>${escapeHtml(financialData.totalBillsPrinted)}</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("පළමු බිල් මුද්‍රණ කාලය"))}</span><span>${escapeHtml(financialData.firstBillTime)} (${escapeHtml(financialData.firstBillNo)})</span></div>
                <div class="op-kv"><span>${escapeHtml(tr("අවසන් බිල් මුද්‍රණ කාලය"))}</span><span>${escapeHtml(financialData.lastBillTime)} (${escapeHtml(financialData.lastBillNo)})</span></div>
            </div>`;
        printHtml(onePageDocument({ title: tr("විකුණුම් වාර්තාව"), body }));
    };

    return (
        <Layout>
            <div className="container mt-4 financial-report-container fr-fullscreen">
                <div className="report-card">
                    <div className="report-title-bar" style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        background: 'linear-gradient(90deg, #004d00, #007700)',
                        color: 'white',
                        padding: '15px 20px',
                        borderRadius: '8px',
                        marginBottom: '20px'
                    }}>
                        <h2 style={{ margin: 0, fontWeight: '700' }}>{financialData.companyName}</h2>
                        <h4 style={{ margin: 0 }}>{tr("📄 විකුණුම් වාර්තාව")}</h4>
                        <div>
                            <span>{headerDate}</span>
                            <button className="btn btn-light btn-sm ms-2" onClick={handlePrint}>{tr("🖨️ මුද්‍රණය")}</button>
                        </div>
                    </div>

                    {dateBar}

                    {/* Summary: sales, commission profit, farmers' payout */}
                    <div className="fr-summary">
                        <div className="fr-summary-row">
                            <span className="fr-summary-label">{tr("මුළු වෙළදාමේ එකතුව :")}</span>
                            <span className="fr-summary-value">{formatNumber(salesTotal)}</span>
                        </div>
                        <div className="fr-summary-row">
                            <span className="fr-summary-label">{tr("ලොරි වලින් ලද ආදායම :")}</span>
                            <span className="fr-summary-value">{formatNumber(0)}</span>
                            <span className="fr-summary-value">{formatNumber(0)}</span>
                            <span className="fr-summary-label ms-auto">{tr("ගොවියන්ගෙන් ලද ආදායම :")}</span>
                            <span className="fr-summary-value" title={tr("ගනුදෙ මිල - සැපයුම් මිල (ලාභය)")}>{formatNumber(commissionProfit)}</span>
                            <span className="fr-summary-value" title={tr("කොමිස් අඩු කළ සැපයුම්කරු එකතුව")}>{formatNumber(supplierTotal)}</span>
                        </div>
                    </div>

                    {/* Cash ledger */}
                    <table className="fr-ledger">
                        <thead>
                            <tr>
                                <th>{tr("විස්තරය")}</th>
                                <th>{tr("ලැබීම")}</th>
                                <th>{tr("ගෙවීම")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr className="fr-row-a">
                                <td>{tr("මුළු වෙළදාමේ එකතුව")}</td>
                                <td className="text-end">{formatNumber(salesTotal)}</td>
                                <td></td>
                            </tr>
                            <tr className="fr-row-b">
                                <td>{tr("කොමිස් අඩු කර ලොරි වලට ගෙවූ මුදල")}</td>
                                <td></td>
                                <td className="text-end">{formatNumber(0)}</td>
                            </tr>
                            <tr className="fr-row-a">
                                <td>{tr("කොමිස් අඩු කර ගොවියන්ට ගෙවූ මුදල")}</td>
                                <td></td>
                                <td className="text-end">{formatNumber(supplierTotal)}</td>
                            </tr>
                            <tr className="fr-row-b">
                                <td>{tr("බෙදා හරිනු ලැබූ මුළු කුලී එකතුව")}</td>
                                <td></td>
                                <td className="text-end">{formatNumber(kuliyaTotal)}</td>
                            </tr>
                            <tr className="fr-row-a">
                                <td>{tr("දවස ආරම්භයේ ලාච්චුවේ තිබූ මුදල")}</td>
                                <td className="text-end">
                                    <input
                                        type="number"
                                        className="fr-opening-input"
                                        value={appliedRange ? rangeCash : openingCash}
                                        onChange={(e) => (appliedRange ? setRangeCash : setOpeningCash)(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyOpeningCash(); } }}
                                        onFocus={(e) => e.target.select()}
                                    />
                                </td>
                                <td></td>
                            </tr>
                            <tr className="fr-row-b">
                                <td>{tr("වෙනත් ලැබීම්/ආදායම")}</td>
                                <td className="text-end">{formatNumber(0)}</td>
                                <td></td>
                            </tr>
                        </tbody>
                    </table>

                    {/* Loans received / given today */}
                    <div className="fr-loans">
                        <table>
                            <thead>
                                <tr>
                                    {multiDay && <th>{tr("දිනය")}</th>}
                                    <th>{tr("විස්තරය")}</th>
                                    <th>{tr("ලැබීම")}</th>
                                    <th>{tr("ගෙවීම")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loanRows.length === 0 ? (
                                    <tr><td colSpan={multiDay ? 4 : 3} className="text-center">{tr("ණය වාර්තා නැත")}</td></tr>
                                ) : loanRows.map((row, index) => (
                                    <tr key={index}>
                                        {multiDay && <td>{row.date}</td>}
                                        <td>{row.description}</td>
                                        <td className="text-end">{row.received ? formatNumber(Math.abs(row.received)) : ''}</td>
                                        <td className="text-end">{row.paid ? formatNumber(Math.abs(row.paid)) : ''}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Cash in hand */}
                    <div className="fr-summary">
                        <div className="fr-summary-row">
                            <span className="fr-summary-label">{tr("එකතුවන්")} ({tr("වෙනත් ආදායම")} : {formatNumber(0)})</span>
                            <span className="fr-summary-value">{formatNumber(totalReceived)}</span>
                            <span className="fr-summary-value ms-auto">{formatNumber(totalPaid)}</span>
                        </div>
                        <div className="fr-summary-row">
                            <label className="fr-summary-label" style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', margin: 0 }}>
                                {!appliedRange && (
                                    <input
                                        type="checkbox"
                                        checked={includeUnprinted}
                                        onChange={(e) => setIncludeUnprinted(e.target.checked)}
                                        style={{ width: '22px', height: '22px', cursor: 'pointer' }}
                                    />
                                )}
                                {tr("ඇතැති මුදල")}
                            </label>
                            <span className="fr-summary-value">{formatNumber(cashInHand)}</span>
                            {unprintedApplied && (
                                <span className="fr-summary-value" style={{ fontSize: '0.6em' }}>
                                    ({formatNumber(baseCashInHand)} - {formatNumber(unprintedBillsTotal)} + {formatNumber(unprintedSupplierTotal)})
                                </span>
                            )}
                            <span className="fr-summary-label ms-auto">{tr("කුලී මුදල අඩු නොකර ඇතැති මුදල :")}</span>
                            <span className="fr-summary-value">{formatNumber(cashInHandLessKuliya)}</span>
                        </div>
                        <div className="fr-summary-row">
                            <span className="fr-summary-label">{tr("මුළු කොමිස් ආදායම")}</span>
                            <span className="fr-summary-value">{formatNumber(commissionProfit)}</span>
                        </div>
                    </div>

                    {/* Other details */}
                    <div className="table-responsive mt-3">
                        <table className="table table-bordered table-striped">
                            <tfoot>
                                <tr className="fw-bold table-warning">
                                    <td>{tr("මුළු හානිය")}</td>
                                    <td colSpan="2" className="text-end text-danger">
                                        {formatNumber(financialData.totalDamages)}
                                    </td>
                                </tr>

                                {/* Loans */}
                                <tr className="fw-bold table-warning">
                                    <td colSpan="3">
                                        <div className="d-flex flex-wrap gap-3">
                                            <div className="loan-box">
                                                <div>{tr("අද දින පරණ නය")}</div>
                                                <div className="fw-bold">{formatNumber(financialData.totalOldLoans)}</div>
                                            </div>
                                            <div className="loan-box">
                                                <div>{tr("අද දින නය ගැනීම")}</div>
                                                <div className="fw-bold">{formatNumber(Math.abs(financialData.totaltodayLoans))}</div>
                                            </div>
                                        </div>
                                    </td>
                                </tr>

                                {/* Sales Stats */}
                                <tr className="fw-bold table-warning">
                                    <td colSpan="3">
                                        <div className="d-flex flex-wrap gap-3">
                                            <div className="stat-box">
                                                <div>{tr("මුළු විකිණුම් ප්‍රමාණය")}</div>
                                                <div className="fw-bold">{formatNumber(financialData.totalQtySold)}</div>
                                            </div>
                                            <div className="stat-box">
                                                <div>{tr("මුළු මුද්‍රිත බිල්පත්")}</div>
                                                <div className="fw-bold">{financialData.totalBillsPrinted}</div>
                                            </div>
                                        </div>
                                    </td>
                                </tr>

                                {/* Bill Times */}
                                <tr className="fw-bold table-warning">
                                    <td colSpan="3">
                                        <div className="d-flex flex-wrap gap-3">
                                            <div className="bill-time-box">
                                                <div>{tr("පළමු බිල් මුද්‍රණ කාලය")}</div>
                                                <div className="fw-bold">{financialData.firstBillTime}</div>
                                                <small>{tr("බිල් අංකය:")} {financialData.firstBillNo}</small>
                                            </div>
                                            <div className="bill-time-box">
                                                <div>{tr("අවසන් බිල් මුද්‍රණ කාලය")}</div>
                                                <div className="fw-bold">{financialData.lastBillTime}</div>
                                                <small>{tr("බිල් අංකය:")} {financialData.lastBillNo}</small>
                                            </div>
                                        </div>
                                    </td>
                                </tr>

                            </tfoot>
                        </table>
                    </div>
                </div>
            </div>
        </Layout>
    );
};

export default FinancialReport;