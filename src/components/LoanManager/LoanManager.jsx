import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getMaster, useMasterSync } from '../../lib/queryClient';
import CreatableSelect from 'react-select/creatable'; 
import api from '../../api';
import Sidebar from '../Sidebar';
import { APP_BASE } from '../../config/paths';
import { tr } from '../../i18n';
import DateRangeLock from '../common/DateRangeLock';
import LoanSmsPanel, { LOAN_SMS_CSS } from './LoanSmsPanel';

const formatCustomerOptions = (customers) => customers.map(c => ({
    value: c.id,
    label: `${c.short_name}`,
    shortName: c.short_name,
    creditLimit: c.credit_limit
}));

const formatSupplierOptions = (suppliers) => suppliers.map(s => ({
    value: s.code,
    label: `${s.code}`,
    shortName: s.code,
}));

const expenseOptions = [
    { value: 'petro', label: 'Petrol' },
    { value: 'diesel', label: 'Diesel' },
    { value: 'other', label: tr("වෙනත් වියදම්") }
];

const getInitialFormState = () => ({
    loan_id: '',
    _method: 'POST',
    loan_type: 'old',
    settling_way: 'cash',
    customer_id: null,
    customer_short_name: '', // typed-in customer name when not picked from the list
    supplier_code: null,
    telephone_no: '', // typed phone for SMS, saved for a customer / farmer that has none
    bill_no: '',
    amount: '',
    description: '',
    cheque_no: '',
    bank: '',
    cheque_date: new Date().toISOString().slice(0, 10),
    wasted_code: null,
    wasted_packs: '',
    wasted_weight: '',
    return_grn_code: null,
    return_item_code: '',
    return_bill_no: null,
    return_weight: '',
    return_packs: '',
    return_reason: '',
});

// 0771234567 / 771234567 / +94771234567 -> 0771234567, or '' when it is not a usable mobile number
const smsPhone = (phone) => {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.length === 11 && d.startsWith('94')) d = '0' + d.slice(2);
    if (d.length === 9 && d.startsWith('7')) d = '0' + d;
    return /^07\d{8}$/.test(d) ? d : '';
};

const LoanManager = () => {
    const [form, setForm] = useState(getInitialFormState());
    const [customersRaw, setCustomersRaw] = useState([]);
    const [suppliersRaw, setSuppliersRaw] = useState([]);
    const [grnCodes, setGrnCodes] = useState([]);
    const [loans, setLoans] = useState([]);
    const [billNos, setBillNos] = useState([]);
    const [totalLoanDisplay, setTotalLoanDisplay] = useState('');
    const [creditLimitMessage, setCreditLimitMessage] = useState('');
    const [loading, setLoading] = useState(true);
    const [isEditMode, setIsEditMode] = useState(false);
    // Date range for the records list: empty = the working day's records (as before)
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [appliedRange, setAppliedRange] = useState(null); // { start, end } once "Show" is pressed
    const formRef = useRef(null);

    const isCustomerRelated = form.loan_type === 'old' || form.loan_type === 'today';
    const isFarmerRelated = form.loan_type === 'farmer_old' || form.loan_type === 'farmer_today';
    const isLoanRelated = isCustomerRelated || isFarmerRelated;
    const isSettlingWayVisible = form.loan_type === 'old' || form.loan_type === 'farmer_old';
    const isCheque = form.settling_way === 'cheque';
    const isReturns = form.loan_type === 'returns';
    const isIncomeOrExpense = form.loan_type === 'ingoing' || form.loan_type === 'outgoing';
    const isExpense = form.loan_type === 'outgoing';

    useMasterSync('customers', setCustomersRaw);
    useMasterSync('suppliers', setSuppliersRaw);

    const fetchCustomers = useCallback(async () => {
        try {
            setCustomersRaw(await getMaster('customers'));
        } catch (error) {
            console.error('Error fetching customers:', error);
        }
    }, []);

    const fetchSuppliers = useCallback(async () => {
        try {
            setSuppliersRaw(await getMaster('suppliers'));
        } catch (error) {
            console.error('Error fetching suppliers:', error);
        }
    }, []);

    const fetchData = useCallback(async () => {
        try {
            const params = appliedRange ? { start_date: appliedRange.start, end_date: appliedRange.end } : {};
            const { data } = await api.get('/customers-loans/data', { params });
            setGrnCodes(data.grnCodes.map(code => ({ value: code, label: code })));
            setLoans(data.loans);
        } catch (error) {
            console.error('Error fetching initial loan data:', error);
        } finally {
            setLoading(false);
        }
    }, [appliedRange]);

    const showDateRange = () => {
        if (!startDate && !endDate) return;
        const start = startDate || endDate;
        const end = endDate || startDate;
        setAppliedRange(start <= end ? { start, end } : { start: end, end: start });
    };

    const clearDateRange = () => {
        setStartDate('');
        setEndDate('');
        setAppliedRange(null);
    };

    const fetchBillNos = useCallback(async () => {
        try {
            const { data } = await api.get('/api/all-bill-nos');
            setBillNos(data.map(bill => ({ value: bill, label: bill })));
        } catch (error) {
            console.error('Error fetching bill numbers:', error);
        }
    }, []);

    useEffect(() => {
        fetchCustomers();
        fetchSuppliers();
        fetchData();
        fetchBillNos();
    }, [fetchCustomers, fetchSuppliers, fetchData, fetchBillNos]);

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    // Customer: pick an existing customer, or type a new name (stored as customer_short_name)
    const handleCustomerChange = (selectedOption) => {
        if (!selectedOption) {
            setForm(prev => ({ ...prev, customer_id: null, customer_short_name: '' }));
        } else if (selectedOption.__isNew__) {
            setForm(prev => ({ ...prev, customer_id: null, customer_short_name: selectedOption.value.trim().toUpperCase() }));
        } else {
            setForm(prev => ({ ...prev, customer_id: selectedOption.value, customer_short_name: '' }));
        }
    };

    // Typed customer text, so a code typed and then left (Tab / click away) is still used:
    // an exact existing code selects that customer, anything else becomes a new customer code
    const [customerInput, setCustomerInput] = useState('');
    const handleCustomerBlur = () => {
        const typed = customerInput.trim().toUpperCase();
        if (!typed) return;
        const existing = customerOptions.find(o => String(o.shortName || '').toUpperCase() === typed);
        handleCustomerChange(existing || { value: typed, label: typed, __isNew__: true });
        setCustomerInput('');
    };

    // Farmer: pick an existing supplier code, or type a new farmer name
    const handleFarmerChange = (selectedOption) => {
        setForm(prev => ({
            ...prev,
            supplier_code: selectedOption ? selectedOption.value.trim().toUpperCase() : null,
        }));
    };

    // Description. For other income / expenses a customer or farmer code can be picked (or typed)
    // in the description box: it is put in front, e.g. "M - වෙනත් වියදම්", so reports show who it was.
    const [descriptionInput, setDescriptionInput] = useState('');
    const handleDescriptionChange = (selectedOption) => {
        if (selectedOption?.code) {
            setForm(prev => {
                const known = new Set(codeOptionsRef.current.map(o => o.code));
                const m = String(prev.description || '').match(/^(\S+) - (.*)$/s);
                let base = m && known.has(m[1]) ? m[2] : (prev.description || '');
                if (!base) base = prev.loan_type === 'outgoing' ? tr("වෙනත් වියදම්") : tr("වෙනත් ලාභීම/ආදායම්");
                return { ...prev, description: `${selectedOption.code} - ${base}` };
            });
            return;
        }
        setForm(prev => ({ 
            ...prev, 
            description: selectedOption ? (selectedOption.label || selectedOption.value) : '' 
        }));
    };
    // Text typed in the description box and then left (Tab / click away) is kept
    const handleDescriptionBlur = () => {
        const typed = descriptionInput.trim();
        if (typed) setForm(prev => ({ ...prev, description: typed }));
        setDescriptionInput('');
    };

    const handleLoanTypeChange = (e) => {
        const { value } = e.target;
        let resetFields = {};
        if (value === 'ingoing' || value === 'outgoing' || value === 'returns') {
            resetFields = { customer_id: null, customer_short_name: '', supplier_code: null, bill_no: '', settling_way: 'cash' };
        } else if (value === 'farmer_old' || value === 'farmer_today') {
            resetFields = { customer_id: null, customer_short_name: '' };
        } else {
            resetFields = { supplier_code: null };
        }

        if (value === 'returns') setIsEditMode(false);

        setForm(prev => ({
            ...prev,
            loan_type: value,
            ...resetFields
        }));
    };

    const fetchLoanTotal = useCallback(async (totalUrl) => {
        if (totalUrl) {
            try {
                const res = await api.get(totalUrl);
                const totalAmount = Math.abs(parseFloat(res.data.total_amount));
                setTotalLoanDisplay(`(Total Loans: ${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`);
            } catch (error) {
                setTotalLoanDisplay('(Could not fetch total loans)');
            }
        } else {
            setTotalLoanDisplay('');
        }
    }, []);

    useEffect(() => {
        if (isEditMode) return;

        const { loan_type, settling_way, bank } = form;
        let newDescription = "";

        if (loan_type === 'old') {
            newDescription = settling_way === 'cheque' ? `Cheque payment from ${bank || 'bank'}` : tr("වෙළෙන්දාගේ ලාද පරණ නය");
        } else if (loan_type === 'today') {
            newDescription = tr("වෙළෙන්දාගේ අද දින නය ගැනීම");
        } else if (loan_type === 'farmer_old') {
            newDescription = settling_way === 'cheque' ? `Cheque payment from ${bank || 'bank'}` : tr("ගොවියා ලාද පරණ නය");
        } else if (loan_type === 'farmer_today') {
            newDescription = tr("ගොවියා අද දින නය ගැනීම");
        } else if (loan_type === 'ingoing') {
            newDescription = tr("වෙනත් ලාභීම/ආදායම්");
        } else if (loan_type === 'outgoing') {
            newDescription = tr("වෙනත් වියදම්");
        }

        if (newDescription) {
            setForm(prev => ({ ...prev, description: newDescription }));
        }
    }, [form.loan_type, form.settling_way, form.bank, isEditMode]);

    useEffect(() => {
        let totalUrl = null;
        if (isCustomerRelated && form.customer_id) {
            totalUrl = `/customers/${form.customer_id}/loans-total`;
        } else if (isCustomerRelated && form.customer_short_name) {
            totalUrl = `/customers-loans-total-by-name?name=${encodeURIComponent(form.customer_short_name)}`;
        } else if (isFarmerRelated && form.supplier_code) {
            totalUrl = `/farmers/${encodeURIComponent(form.supplier_code)}/loans-total`;
        }
        fetchLoanTotal(totalUrl);
    }, [form.customer_id, form.customer_short_name, form.supplier_code, isCustomerRelated, isFarmerRelated, fetchLoanTotal]);

    useEffect(() => {
        const { customer_id, amount } = form;
        const submitButton = document.getElementById('submitButton');
        const selectedCustomerData = customersRaw.find(c => c.id === customer_id);
        const creditLimit = selectedCustomerData?.credit_limit;

        setCreditLimitMessage('');
        if (submitButton) submitButton.disabled = false;

        if (isCustomerRelated && customer_id && parseFloat(amount) > 0) {
            if (creditLimit && parseFloat(amount) > parseFloat(creditLimit)) {
                setCreditLimitMessage('Amount exceeds credit limit!');
                if (submitButton) submitButton.disabled = true;
            }
        }
    }, [form.customer_id, form.amount, customersRaw, isCustomerRelated]);

    // ⭐ Modified to accept a description to keep
    const handleCancelEdit = (preservedDescription = '') => {
        setIsEditMode(false);
        setForm({
            ...getInitialFormState(),
            description: preservedDescription || form.description,
            loan_type: form.loan_type, // Also keeping loan type for convenience
            settling_way: form.settling_way
        });
    };

    // 📱 SMS button: text.lk settings / monthly SMS / log, with the live text.lk balance
    const [showSms, setShowSms] = useState(false);
    const [smsWorking, setSmsWorking] = useState(null);   // null = not known yet
    const [smsBalance, setSmsBalance] = useState(null);
    const onSmsBalance = useCallback((b) => setSmsBalance(b?.ok ? b.balance : null), []);
    const loadSmsBalance = useCallback(() => {
        api.get('/loan-sms/balance').then(r => onSmsBalance(r.data)).catch(() => {});
    }, [onSmsBalance]);
    useEffect(() => {
        api.get('/loan-sms/settings').then(({ data }) => {
            setSmsWorking(!!data.working);
            if (data.working) loadSmsBalance();
        }).catch(() => setSmsWorking(false));
    }, [loadSmsBalance]);

    // Loan given / settled: who gets the SMS (customer or farmer saved in the database with a phone)
    const [smsNote, setSmsNote] = useState('');
    const smsParty = useMemo(() => {
        if (isCustomerRelated) {
            const typed = String(form.customer_short_name || '').toUpperCase();
            return customersRaw.find(c => c.id === form.customer_id)
                || (typed ? customersRaw.find(c => String(c.short_name || '').toUpperCase() === typed) : null)
                || null;
        }
        if (isFarmerRelated && form.supplier_code) {
            const code = String(form.supplier_code).toUpperCase().trim();
            return suppliersRaw.find(s => String(s.code || '').toUpperCase().trim() === code) || null;
        }
        return null;
    }, [isCustomerRelated, isFarmerRelated, form.customer_id, form.customer_short_name, form.supplier_code, customersRaw, suppliersRaw]);
    const partyChosen = isCustomerRelated ? !!(form.customer_id || form.customer_short_name) : (isFarmerRelated && !!form.supplier_code);
    const savedPhone = smsPhone(smsParty?.telephone_no);

    const handleSubmit = async (e, isReturn = false) => {
        e.preventDefault();
        setLoading(true);

        // ⭐ Store the description before the reset happens
        const currentDescription = form.description;

        let formData = { ...form };
        let url = isEditMode ? `/customers-loans/${form.loan_id}` : '/customers-loans';

        if (isReturn) {
            formData = { ...form, loan_type: 'returns', amount: 0, description: 'Return entry' };
            url = '/customers-loans';
        }

        try {
            const payload = isEditMode ? { ...formData, _method: 'PUT' } : { ...formData, send_sms: !isReturn };
            const res = await api({ url, method: 'POST', data: payload });
            const sms = !isEditMode ? res?.data?.sms : null;
            setSmsNote(sms?.message || '');
            if (sms?.status === 'queued') setTimeout(loadSmsBalance, 6000); // balance after the SMS goes
            
            // ⭐ Pass the current description back into the reset function
            handleCancelEdit(currentDescription);
            
            fetchData();
            fetchCustomers();
            if (formData.telephone_no) fetchSuppliers();
        } catch (error) {
            alert(error.response?.data?.message || 'An unexpected error occurred.');
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (loan) => {
        setIsEditMode(true);
        setForm({
            ...getInitialFormState(),
            loan_id: loan.id,
            _method: 'PUT',
            loan_type: loan.loan_type,
            settling_way: loan.settling_way || 'cash',
            customer_id: loan.customer_id,
            customer_short_name: (!loan.customer_id && !loan.supplier_code) ? (loan.customer_short_name || '') : '',
            supplier_code: loan.supplier_code || null,
            bill_no: loan.bill_no || '',
            amount: Math.abs(loan.amount),
            description: loan.description,
            cheque_no: loan.cheque_no || '',
            bank: loan.bank || '',
            cheque_date: loan.cheque_date || new Date().toISOString().slice(0, 10),
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this record?')) return;
        try {
            await api.delete(`/customers-loans/${id}`);
            fetchData();
            fetchCustomers();
        } catch (error) {
            alert('Failed to delete record.');
        }
    };

    const customerOptions = useMemo(() => formatCustomerOptions(customersRaw), [customersRaw]);
    const supplierOptions = useMemo(() => formatSupplierOptions(suppliersRaw), [suppliersRaw]);
    // Customer and farmer codes offered in the description box of other income / expenses
    const customerCodeOptions = useMemo(() => customerOptions
        .filter(o => o.shortName)
        .map(o => ({ value: `customer:${o.shortName}`, label: `${o.shortName}`, code: String(o.shortName).toUpperCase(), shortName: o.shortName })), [customerOptions]);
    const farmerCodeOptions = useMemo(() => supplierOptions
        .filter(o => o.shortName)
        .map(o => ({ value: `farmer:${o.shortName}`, label: `${o.shortName}`, code: String(o.shortName).toUpperCase(), shortName: o.shortName })), [supplierOptions]);
    const codeOptionsRef = useRef([]);
    codeOptionsRef.current = [...customerCodeOptions, ...farmerCodeOptions];
    const descriptionOptions = useMemo(() => {
        if (!isIncomeOrExpense) return [];
        return [
            { label: tr("ගනුදෙනුකරුවන්"), options: customerCodeOptions },
            { label: tr("ගොවියන්"), options: farmerCodeOptions },
        ];
    }, [isIncomeOrExpense, customerCodeOptions, farmerCodeOptions]);

    // Enter moves the cursor to the next field instead of submitting the form.
    // For dropdowns, react-select picks the highlighted option first, then focus moves on.
    // Enter on the submit button still submits. Loan-type radios are skipped as targets.
    const handleFormKeyDown = (e) => {
        if (e.key !== 'Enter' || e.target.type === 'submit') return;
        e.preventDefault();

        const current = e.target;
        setTimeout(() => {
            const form = formRef.current;
            if (!form) return;
            const fields = Array.from(form.querySelectorAll(
                'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button[type="submit"]:not([disabled])'
            )).filter(el => el.type !== 'radio' && el.offsetParent !== null);

            // Field after the current one in page order (works for radios, which are not in the list)
            const next = fields.find(el => current.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
            if (next) next.focus();
        }, 0);
    };

    const customFilter = (option, searchText) => {
        const term = searchText.toLowerCase().trim();
        const optionText = option.label.toLowerCase();
        if (term.length === 1 && option.data && option.data.shortName) {
            return option.data.shortName.toLowerCase().startsWith(term);
        }
        return optionText.includes(term);
    };

    if (loading) return <div className="text-center mt-5">Loading...</div>;

    return (
        <div style={{ display: 'flex', minHeight: '100vh' }}>
            <Sidebar />
            <div style={{ marginLeft: '260px', flexGrow: 1, padding: '20px', width: 'calc(100vw - 260px)' }}>
                <style>{`
                    body { background-color: #99ff99 !important; }
                    .custom-card { background-color: #004d00 !important; color: #fff; padding: 25px; border-radius: 10px; }
                    .form-control, .form-select { padding: 0.15rem 0.4rem !important; font-size: 0.75rem !important; border: 1px solid black !important; color: black !important; font-weight: bold !important; background-color: white !important; }
                    .table td, .table th { padding: 0.3rem; font-size: 0.875rem; }
                    label { font-weight: 500; margin-bottom: 0.2rem; color: #fff; }
                    .table th { background-color: #006600; color: white; }
                    .bg-custom-dark { background-color: #004d00 !important; color: #fff; }
                    .creatable-select__control { min-height: 25px !important; border-color: black !important; box-shadow: none !important; }
                `}</style>

                <div className="custom-card">
                    <style>{LOAN_SMS_CSS}</style>
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4">
                        <h3 className="m-0">{tr("ණය කළමනාකරණ පුවරුව")}</h3>
                        <button
                            type="button"
                            className={`btn fw-bold ${smsWorking ? 'btn-success' : 'btn-outline-light'}`}
                            onClick={() => setShowSms(true)}
                            title={smsWorking ? 'SMS ක්‍රියාත්මකයි' : 'text.lk විස්තර ඇතුළත් කරන්න'}
                        >
                            📱 SMS{smsWorking === false ? ' ⚠ සකසා නැත' : smsWorking ? (smsBalance != null ? ` ✓ · ශේෂය ${smsBalance}` : ' ✓') : ''}
                        </button>
                    </div>
                    {showSms && (
                        <LoanSmsPanel
                            onClose={() => setShowSms(false)}
                            onSettingsChanged={(st) => setSmsWorking(!!st?.working)}
                            onBalance={onSmsBalance}
                        />
                    )}

                    <form ref={formRef} onSubmit={e => handleSubmit(e, isReturns)} onKeyDown={handleFormKeyDown} className="p-3 border border-2 border-dark rounded bg-custom-dark">
                        <div className="row gy-2">
                            <div className="col-md-8">
                                {/* "අද දින නය ගැනීම" (loan given today = money paid out) is shown first, then "ලාද පරණ නය" (old loan repaid = money received) */}
                                {['today', 'old', 'farmer_today', 'farmer_old', 'ingoing', 'outgoing', 'returns'].map(type => (
                                    <label key={type} className="me-3">
                                        <input type="radio" name="loan_type" value={type} checked={form.loan_type === type} onChange={handleLoanTypeChange} />
                                        {' '}
                                        {type === 'old' && tr("වෙළෙන්දාගේ ලාද පරණ නය")}
                                        {type === 'today' && tr("වෙළෙන්දාගේ අද දින නය ගැනීම")}
                                        {type === 'farmer_old' && tr("ගොවියා ලාද පරණ නය")}
                                        {type === 'farmer_today' && tr("ගොවියා අද දින නය ගැනීම")}
                                        {type === 'ingoing' && tr("වෙනත් ලාභීම/ආදායම්")}
                                        {type === 'outgoing' && tr("වි‍යදම්")}
                                        {type === 'returns' && 'Returns'}
                                    </label>
                                ))}
                            </div>

                            {isSettlingWayVisible && (
                                <div className="col-md-4">
                                    <label className="text-form-label d-block"><strong>{tr("ගෙවීමේ ක්‍රමය:")}</strong></label>
                                    {['cash', 'cheque'].map(way => (
                                        <label key={way} className="me-3">
                                            <input type="radio" name="settling_way" value={way} checked={form.settling_way === way} onChange={handleInputChange} />
                                            {' '} {way.charAt(0).toUpperCase() + way.slice(1)}
                                        </label>
                                    ))}
                                </div>
                            )}

                            {isCustomerRelated && (
                                <div className="col-md-4">
                                    <label className="text-form-label">{tr("ගෙණුම්කරු")}</label>
                                    <CreatableSelect
                                        options={customerOptions}
                                        onChange={handleCustomerChange}
                                        value={
                                            customerOptions.find(opt => opt.value === form.customer_id) ||
                                            (form.customer_short_name ? { value: form.customer_short_name, label: form.customer_short_name } : null)
                                        }
                                        formatCreateLabel={(inputValue) => `${tr("නව ගෙණුම්කරු:")} ${inputValue.toUpperCase()}`}
                                        // Typed code first: Enter uses exactly what was typed (an exact existing
                                        // code is still picked as that customer, since no "new" option is offered then)
                                        createOptionPosition="first"
                                        inputValue={customerInput}
                                        onInputChange={(v, { action }) => {
                                            if (action === 'input-change') setCustomerInput(v.toUpperCase());
                                            else if (action === 'menu-close' || action === 'set-value') setCustomerInput('');
                                        }}
                                        onBlur={handleCustomerBlur}
                                        filterOption={customFilter}
                                        placeholder="-- Select Customer --"
                                        isClearable
                                        classNamePrefix="select"
                                        styles={{
                                            option: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                            singleValue: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                        }}
                                    />
                                </div>
                            )}

                            {isFarmerRelated && (
                                <div className="col-md-4">
                                    <label className="text-form-label">{tr("ගොවියා")}</label>
                                    <CreatableSelect
                                        options={supplierOptions}
                                        onChange={handleFarmerChange}
                                        value={
                                            supplierOptions.find(opt => opt.value === form.supplier_code) ||
                                            (form.supplier_code ? { value: form.supplier_code, label: form.supplier_code } : null)
                                        }
                                        formatCreateLabel={(inputValue) => `${tr("නව ගොවියා:")} ${inputValue.toUpperCase()}`}
                                        filterOption={customFilter}
                                        placeholder="-- Select Farmer --"
                                        isClearable
                                        classNamePrefix="select"
                                        styles={{
                                            option: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                            singleValue: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                        }}
                                    />
                                </div>
                            )}

                            {isLoanRelated && !isCheque && (
                                <div className="col-md-3">
                                    <label className="text-form-label">{tr("බිල් අං")}</label>
                                    <input type="text" className="form-control form-control-sm" name="bill_no" value={form.bill_no} onChange={handleInputChange} />
                                </div>
                            )}

                            {!isReturns && (
                                <div className="row gx-2 mt-2">
                                    <div className={`col-md-${isIncomeOrExpense ? 4 : 2}`}>
                                        <label className="text-form-label">{tr("මුදල")}</label>
                                        <input type="number" step="0.01" className="form-control form-control-sm" name="amount" value={form.amount} onChange={handleInputChange} required />
                                        {isCustomerRelated && <span className="text-danger small fw-bold">{creditLimitMessage}</span>}
                                    </div>
                                    <div className={`col-md-${isIncomeOrExpense ? 8 : 5}`}>
                                        <label className="text-form-label">{tr("විස්තරය")}</label>
                                        {isIncomeOrExpense ? (
                                            // Other income / expenses: type any description; a customer or farmer
                                            // code picked on the right is put in front of it ("M - ...")
                                            <div className="d-flex gap-2">
                                                <input
                                                    type="text"
                                                    className="form-control form-control-sm fw-bold"
                                                    style={{ color: '#000', borderColor: 'black' }}
                                                    name="description"
                                                    value={form.description}
                                                    onChange={handleInputChange}
                                                    onFocus={(e) => e.target.select()}
                                                    list={isExpense ? 'loan-expense-descriptions' : undefined}
                                                    placeholder={tr("විස්තරය ටයිප් කරන්න")}
                                                    required
                                                />
                                                {isExpense && (
                                                    <datalist id="loan-expense-descriptions">
                                                        {expenseOptions.map(o => <option key={o.value} value={o.label} />)}
                                                    </datalist>
                                                )}
                                                <div style={{ minWidth: 200 }}>
                                                    <CreatableSelect
                                                        options={descriptionOptions}
                                                        value={null}
                                                        onChange={handleDescriptionChange}
                                                        isValidNewOption={() => false}
                                                        filterOption={customFilter}
                                                        placeholder={tr("කේතය")}
                                                        classNamePrefix="creatable-select"
                                                        styles={{
                                                            control: (provided) => ({ ...provided, minHeight: '25px', borderColor: 'black' }),
                                                            option: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                                            input: (provided) => ({ ...provided, color: '#000' }),
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                        <CreatableSelect
                                            options={descriptionOptions}
                                            onChange={handleDescriptionChange}
                                            onCreateOption={(inputValue) => {
                                                setForm(prev => ({ ...prev, description: inputValue }));
                                                setDescriptionInput('');
                                            }}
                                            inputValue={descriptionInput}
                                            onInputChange={(v, { action }) => {
                                                if (action === 'input-change') setDescriptionInput(v);
                                                else if (action === 'menu-close' || action === 'set-value') setDescriptionInput('');
                                            }}
                                            onBlur={handleDescriptionBlur}
                                            filterOption={(option, text) => !option.data?.code ? option.label.toLowerCase().includes(text.toLowerCase().trim()) : customFilter(option, text)}
                                            formatCreateLabel={(inputValue) => `${tr("භාවිතා කරන්න:")} ${inputValue}`}
                                            value={
                                                (isExpense && expenseOptions.find(opt => opt.label === form.description)) || 
                                                (form.description ? { value: form.description, label: form.description } : null)
                                            }
                                            placeholder="Type or select..."
                                            isClearable
                                            classNamePrefix="creatable-select"
                                            styles={{
                                                control: (provided) => ({ ...provided, minHeight: '25px', borderColor: 'black' }),
                                                option: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                                singleValue: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                                input: (provided) => ({ ...provided, color: '#000' }),
                                            }}
                                        />
                                        )}
                                        {isLoanRelated && <span className="text-white-50 small fw-bold">{totalLoanDisplay}</span>}
                                    </div>
                                </div>
                            )}

                            {isSettlingWayVisible && isCheque && (
                                <div className="col-md-6 mt-2">
                                    <div className="border rounded p-2 bg-light text-dark">
                                        <h6 className="text-success fw-bold">{tr("චෙක් විස්තර")}</h6>
                                        <div className="row g-2">
                                            <div className="col-4">
                                                <label className="text-dark small">{tr("දිනය")}</label>
                                                <input type="date" className="form-control form-control-sm" name="cheque_date" value={form.cheque_date} onChange={handleInputChange} />
                                            </div>
                                            <div className="col-4">
                                                <label className="text-dark small">{tr("අංකය")}</label>
                                                <input type="text" className="form-control form-control-sm" name="cheque_no" value={form.cheque_no} onChange={handleInputChange} />
                                            </div>
                                            <div className="col-4">
                                                <label className="text-dark small">{tr("බැංකුව")}</label>
                                                <input type="text" className="form-control form-control-sm" name="bank" value={form.bank} onChange={handleInputChange} />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* SMS to the customer / farmer when a loan is given or settled */}
                            {isLoanRelated && !isEditMode && partyChosen && (
                                <div className="col-12 mt-2">
                                    {!smsParty ? (
                                        <span className="small fw-bold text-warning">📱 {tr("දත්ත ගබඩාවේ නැති කේතයක් · SMS නොයැවේ")}</span>
                                    ) : savedPhone ? (
                                        <span className="small fw-bold" style={{ color: '#b9f6ca' }}>📱 {tr("SMS ස්වයංක්‍රීයව යැවේ")} → {savedPhone}</span>
                                    ) : (
                                        <div className="d-flex flex-wrap align-items-center gap-2">
                                            <input
                                                type="tel"
                                                className="form-control form-control-sm"
                                                style={{ maxWidth: 260 }}
                                                name="telephone_no"
                                                value={form.telephone_no}
                                                onChange={handleInputChange}
                                                placeholder={tr("📱 දුරකථන අංකය (SMS සඳහා) උදා: 0771234567")}
                                            />
                                            <span className="small fw-bold text-warning">
                                                {smsPhone(form.telephone_no)
                                                    ? `📱 ${tr("අංකය සුරැකී SMS යැවේ")} → ${smsPhone(form.telephone_no)}`
                                                    : `📱 ${tr("දුරකථන අංකයක් නැත · SMS නොයැවේ")}`}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {!isReturns && (
                                <div className="col-12 mt-3">
                                    <button type="submit" className={`btn btn-sm ${isEditMode ? 'btn-success' : 'btn-light'}`} id="submitButton" disabled={loading || (isCustomerRelated && creditLimitMessage)}>
                                        {isEditMode ? 'Update Loan' : 'Add'}
                                    </button>
                                    {isEditMode && <button type="button" className="btn btn-sm btn-secondary ms-2" onClick={() => handleCancelEdit(form.description)}>Cancel</button>}
                                    {smsNote && <span className="small fw-bold ms-3" style={{ color: '#b9f6ca' }}>{smsNote}</span>}
                                </div>
                            )}
                        </div>
                    </form>

                    <h4 className="mt-4">
                        {appliedRange
                            ? `${tr("ණය වාර්තා")} (${appliedRange.start}${appliedRange.end !== appliedRange.start ? ` - ${appliedRange.end}` : ''})`
                            : tr("අදේණු ණය වාර්තා")}
                    </h4>
                    <div className="d-flex flex-wrap align-items-end gap-2 mt-2">
                        <DateRangeLock>
                        <>
                        <div>
                            <label className="small d-block">{tr("ආරම්භක දිනය")}</label>
                            <input type="date" className="form-control form-control-sm" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                        </div>
                        <div>
                            <label className="small d-block">{tr("අවසන් දිනය")}</label>
                            <input type="date" className="form-control form-control-sm" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                        </div>
                        <button type="button" className="btn btn-sm btn-light" onClick={showDateRange} disabled={!startDate && !endDate}>{tr("පෙන්වන්න")}</button>
                        {appliedRange && <button type="button" className="btn btn-sm btn-secondary" onClick={clearDateRange}>{tr("අද දිනය")}</button>}
                        </>
                        </DateRangeLock>
                    </div>
                    <div className="table-responsive">
                        <table className="table table-bordered table-sm mt-2 bg-white text-dark">
                            <thead>
                                <tr className="text-center">
                                    <th>{tr("දිනය")}</th>
                                    <th>{tr("විස්තරය")}</th>
                                    <th>{tr("මුදල")}</th>
                                    <th>{tr("විලා")}</th>
                                    <th>{tr("වර්ගය")}</th>
                                    <th>{tr("බිල්පත් අං")}</th>
                                    <th>{tr("ක්‍රියා")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loans.length > 0 ? (
                                    loans.map(loan => (
                                        <tr key={loan.id}>
                                            <td className="text-center text-nowrap">{loan.date || '-'}</td>
                                            <td>{loan.description}</td>
                                            <td className="text-end">{loan.display_amount}</td>
                                            <td>{loan.customer_short_name}</td>
                                            <td>{loan.loan_type}</td>
                                            <td className="text-center">{loan.bill_no || '-'}</td>
                                            <td className="text-center">
                                                <button className="btn btn-xs btn-warning me-1" onClick={() => handleEdit(loan)}>{tr("සංස්කරණය")}</button>
                                                <button className="btn btn-xs btn-danger" onClick={() => handleDelete(loan.id)}>{tr("මකන්න")}</button>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr><td colSpan="7" className="text-center">{appliedRange ? tr("මෙම දින පරාසය සඳහා ණය වාර්තා කිසිවක් සොයාගත නොහැක") : tr("අද සඳහා ණය වාර්තා කිසිවක් සොයාගත නොහැක")}</td></tr>
                                )}
                            </tbody>
                        </table>
                        <div className="d-flex flex-wrap gap-2 mt-3">
                            <a href={`${APP_BASE}/loan-report`} className="btn btn-sm btn-dark">{tr("ණය වාර්තාව")}</a>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LoanManager;