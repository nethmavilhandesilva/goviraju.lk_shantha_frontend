import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import api from "../api";
import { API_BASE_URL } from '../config/paths';
import { tr } from '../i18n';
import { SupplierThermalBillHTML } from '../components/BillTemplates';

const ViewSupplierBill = () => {
    const { token } = useParams();
    const [bill, setBill] = useState(null);
    const [billSize, setBillSize] = useState('3inch'); // Changed to '3inch' to match the format
    const [loading, setLoading] = useState(true);

    // Configuration
    const is4Inch = billSize === '4inch';
    const receiptMaxWidth = is4Inch ? '4in' : '350px';

    useEffect(() => {
        fetchBillData();
    }, [token]);

    const fetchBillData = () => {
        setLoading(true);
        api.get(`${API_BASE_URL}/public/supplier-bill/${token}`)
            .then(res => {
                setBill(res.data);
                if (res.data && res.data.bill_no) {
                    document.title = `${res.data.bill_no}`;
                }
                setLoading(false);
            })
            .catch(err => {
                console.error("Error fetching bill:", err);
                setLoading(false);
            });
    };

    const handlePrint = () => {
        if (bill && bill.bill_no) {
            document.title = `${bill.bill_no}`;
        }
        window.print();
    };

    const toggleBillSize = () => {
        setBillSize(billSize === '3inch' ? '4inch' : '3inch');
    };

    const formatDecimal = (value, decimals = 2) => (parseFloat(value) || 0).toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
    });

    if (loading) return <div style={{ padding: '20px', textAlign: 'center' }}>Loading Bill...</div>;
    if (!bill) return <div style={{ padding: '20px', textAlign: 'center', color: 'red' }}>Bill Not Found</div>;

    // Data Parsing
    const items = typeof bill.sales_data === 'string' 
        ? JSON.parse(bill.sales_data) 
        : bill.sales_data || [];
    
    const advanceAmount = parseFloat(bill.advance_amount || 0);
    const totalsupplierSales = items.reduce((s, i) => s + (parseFloat(i.SupplierTotal) || 0), 0);
    const totalPacksSum = items.reduce((s, i) => s + (parseInt(i.packs) || 0), 0);
    // Pack cost is per pack (packs × cost), not once per record
    const totalCustomerPackCost = items.reduce((s, i) => s + (parseInt(i.packs) || 0) * (parseFloat(i.CustomerPackCost) || 0), 0);
    const netPayable = totalsupplierSales - advanceAmount + totalCustomerPackCost;
    const time = new Date().toLocaleTimeString('si-LK', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

    // Build item summary data
    const itemSummaryData = {};
    items.forEach(record => {
        const itemName = record.item_name || 'Unknown Item';
        const weight = parseFloat(record.weight) || 0;
        const packs = parseInt(record.packs) || 0;
        
        if (!itemSummaryData[itemName]) {
            itemSummaryData[itemName] = { totalWeight: 0, totalPacks: 0 };
        }
        itemSummaryData[itemName].totalWeight += weight;
        itemSummaryData[itemName].totalPacks += packs;
    });

    const billContent = `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
    @page { size: 80mm auto; margin: 0mm; }
    @media print { html, body { margin: 0; padding: 0; } }
</style>
</head>
<body>${SupplierThermalBillHTML({
        supplierCode: bill.supplier_code,
        billNo: bill.bill_no,
        wide: is4Inch,
        lines: items.map(r => ({
            itemName: r.item_name, packs: parseInt(r.packs) || 0, weight: parseFloat(r.weight) || 0,
            price: parseFloat(r.SupplierPricePerKg) || 0, total: parseFloat(r.SupplierTotal) || 0, customerCode: r.customer_code,
        })),
        totalPacks: totalPacksSum,
        totalSales: totalsupplierSales,
        rows: [
            { label: tr("මෙම බිලට මුළු අගය:"), amount: totalsupplierSales, underline: true },
            { label: tr("මලු වියදම:"), amount: totalCustomerPackCost },
            { label: tr("අත්තිකාරම්"), amount: advanceAmount, minus: true },
            { label: tr("ශුද්ධ ඉතිරි ශේෂය:"), amount: netPayable, grand: true },
        ],
        summary: Object.entries(itemSummaryData).map(([name, d]) => ({ name, weight: d.totalWeight, packs: d.totalPacks })),
    })}</body>
</html>`;

    return (
        <div style={{ padding: '20px', background: '#f0f0f0', minHeight: '100vh' }}>
            <div style={{ display: 'flex', gap: '20px', justifyContent: 'center', marginBottom: '20px' }}>
                <button 
                    onClick={toggleBillSize}
                    className="no-print"
                    style={{ 
                        padding: '12px 24px', 
                        cursor: 'pointer', 
                        backgroundColor: '#2563eb', 
                        color: 'white', 
                        border: 'none', 
                        borderRadius: '5px',
                        fontWeight: 'bold',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                    }}
                >
                    {tr("බිල්පත් ප්‍රමාණය:")} {billSize}
                </button>
                <button 
                    onClick={handlePrint} 
                    className="no-print"
                    style={{ 
                        padding: '12px 24px', 
                        cursor: 'pointer', 
                        backgroundColor: '#007bff', 
                        color: 'white', 
                        border: 'none', 
                        borderRadius: '5px',
                        fontWeight: 'bold',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                    }}
                >
                    📥 Download PDF (Bill: {bill.bill_no})
                </button>
            </div>

            {/* MAIN RECEIPT CONTAINER */}
            <div 
                id="bill-content"
                style={{ 
                    width: receiptMaxWidth, 
                    margin: '0 auto', 
                    padding: '10px', 
                    fontFamily: "'Courier New', monospace", 
                    color: '#000', 
                    background: '#fff',
                    boxShadow: '0 0 10px rgba(0,0,0,0.1)' 
                }}
                dangerouslySetInnerHTML={{ __html: billContent }}
            />

            <style>{`
                @media print {
                    .no-print { display: none !important; }
                    body { background: white !important; padding: 0 !important; }
                    @page { margin: 0; }
                }
            `}</style>
        </div>
    );
};

export default ViewSupplierBill;