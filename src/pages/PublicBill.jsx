import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import html2pdf from 'html2pdf.js';
import { ThermalBillHTML } from '../components/BillTemplates';
import { API_BASE_URL } from '../config/paths';
import { tr } from '../i18n';

const PublicBill = () => {
    const { token } = useParams();
    const [billData, setBillData] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        axios.get(`${API_BASE_URL}/public/bill/${token}`)
            .then(res => {
                setBillData(res.data);
                setLoading(false);
            })
            .catch(err => {
                console.error("Bill fetch error:", err);
                setLoading(false);
            });
    }, [token]);

    const handleDownload = () => {
        const element = document.getElementById('bill-content');
        const opt = {
            margin: [10, 5, 10, 5],
            filename: `Bill_${billData.bill_no}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 3, useCORS: true, letterRendering: true },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };
        html2pdf().set(opt).from(element).save();
    };

    if (loading) return <div className="p-10 text-center text-xl">Loading Bill...</div>;
    if (!billData) return <div className="p-10 text-center text-red-500">Bill Not Found.</div>;

    const salesArray = typeof billData.sales_data === 'string'
        ? JSON.parse(billData.sales_data)
        : billData.sales_data;

    return (
        <div className="bg-gray-200 min-h-screen p-4 flex flex-col items-center">
            <button 
                onClick={handleDownload}
                className="mb-6 text-white px-12 py-4 rounded-full font-black shadow-2xl uppercase tracking-widest transition-all transform hover:scale-105 active:scale-95 border-b-4 border-red-900"
                style={{ 
                    backgroundColor: '#dc2626',
                    display: 'block',
                    margin: '0 auto 24px auto' 
                }}
            >
                {tr("Download PDF (බාගත කරන්න)")}
            </button>

            <div id="bill-content" className="bg-white shadow-2xl p-2 rounded-sm">
                <div dangerouslySetInnerHTML={{
                    __html: ThermalBillHTML({
                        salesData: salesArray,
                        billNo: billData.bill_no,
                        customerName: billData.customer_name,
                        globalLoanAmount: billData.loan_amount || 0
                    })
                }} />
            </div>
        </div>
    );
};

export default PublicBill;