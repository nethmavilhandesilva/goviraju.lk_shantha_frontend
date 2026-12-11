// 📱 Loan SMS (text.lk) on the loans pages:
//  - සැකසුම්: enter the text.lk API token + sender ID. They are checked with text.lk before they are
//    saved; loan SMS only work after that. The token is kept encrypted on the server and shown masked.
//  - මාසික SMS: who gets this month's loan balance SMS, who already got it, "send now"
//  - SMS ලොග්: the SMS sent from this page (loan given / settled and monthly)
import React, { useCallback, useEffect, useState } from 'react';
import api from '../../api';

const customerLoanService = {
    getSmsSettings: async () => (await api.get('/loan-sms/settings')).data,
    getSmsBalance: async () => (await api.get('/loan-sms/balance')).data,
    saveSmsSettings: async (fields) => (await api.post('/loan-sms/settings', fields)).data,
    getSmsStatus: async () => (await api.get('/loan-sms/status')).data,
    sendMonthlySms: async () => (await api.post('/loan-sms/monthly')).data,
};

const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const errText = (err, fallback) => {
    const r = err?.response?.data;
    const first = r?.errors && Object.values(r.errors)[0];
    return r?.message || (Array.isArray(first) ? first[0] : first) || err?.message || fallback;
};

const LoanSmsPanel = ({ onClose, onSettingsChanged, onBalance }) => {
    const [tab, setTab] = useState('settings');
    const [settings, setSettings] = useState(null);
    const [form, setForm] = useState({ api_key: '', sender_id: '', shop_name: '', monthly_day: 1, enabled: true, entry_sms: true, monthly_sms: true, test_phone: '' });
    const [saving, setSaving] = useState(false);
    const [note, setNote] = useState(null);       // { kind: ok|fail, text }
    const [status, setStatus] = useState(null);
    const [statusLoading, setStatusLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [balance, setBalance] = useState(null);   // live text.lk balance { ok, balance, message, checked_at }
    const [balLoading, setBalLoading] = useState(false);

    const loadBalance = useCallback(() => {
        setBalLoading(true);
        customerLoanService.getSmsBalance()
            .then((b) => { setBalance(b); onBalance?.(b); })
            .catch((e) => setBalance({ ok: false, message: errText(e, 'ශේෂය ලබා ගත නොහැකි විය') }))
            .finally(() => setBalLoading(false));
    }, [onBalance]);

    const applySettings = (s) => {
        setSettings(s);
        setForm((f) => ({
            ...f,
            api_key: '',
            sender_id: s.sender_id || '',
            shop_name: s.shop_name || '',
            monthly_day: s.monthly_day || 1,
            enabled: s.enabled !== false,
            entry_sms: s.entry_sms !== false,
            monthly_sms: s.monthly_sms !== false,
        }));
        if (!s.configured) setTab('settings');
    };

    useEffect(() => {
        customerLoanService.getSmsSettings()
            .then((s) => { applySettings(s); if (s.working) { setTab('monthly'); loadBalance(); } })
            .catch((e) => setNote({ kind: 'fail', text: errText(e, 'SMS සැකසුම් ලබා ගත නොහැකි විය') }));
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const loadStatus = useCallback(() => {
        setStatusLoading(true);
        customerLoanService.getSmsStatus()
            .then(setStatus)
            .catch((e) => setNote({ kind: 'fail', text: errText(e, 'SMS තත්ත්වය ලබා ගත නොහැකි විය') }))
            .finally(() => setStatusLoading(false));
    }, []);

    useEffect(() => { if (tab !== 'settings' && !status) loadStatus(); }, [tab, status, loadStatus]);

    const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

    const save = async (e) => {
        e.preventDefault();
        setSaving(true);
        setNote(null);
        try {
            const res = await customerLoanService.saveSmsSettings({
                ...form,
                api_key: form.api_key.trim(),
                sender_id: form.sender_id.trim(),
                monthly_day: Number(form.monthly_day) || 1,
                test_phone: form.test_phone.trim() || null,
            });
            applySettings(res.settings);
            setNote({ kind: 'ok', text: res.message });
            onSettingsChanged?.(res.settings);
            setStatus(null);
            if (res.settings?.working) loadBalance();
        } catch (err) {
            setNote({ kind: 'fail', text: errText(err, 'සුරැකීම අසාර්ථකයි') });
        } finally {
            setSaving(false);
        }
    };

    const sendNow = async () => {
        const waiting = (status?.recipients || []).filter((r) => !r.sent).length;
        if (!window.confirm(`මෙම මාසයේ ණය ශේෂ SMS තවම නොලැබූ සියලුම ගනුදෙනුකරුවන්ට දැන් යවන්නද?${waiting ? `\n(මෙම පිටුවේ ${waiting} දෙනෙක්)` : ''}`)) return;
        setSending(true);
        setNote(null);
        try {
            const r = await customerLoanService.sendMonthlySms();
            setNote(r.busy
                ? { kind: 'ok', text: 'මාසික SMS දැනටමත් යැවෙමින් පවතී. මඳ වේලාවකින් නැවත බලන්න.' }
                : { kind: r.failed ? 'fail' : 'ok', text: `මාසික SMS (${r.period}): යැව්වා ${r.sent} · අසාර්ථක ${r.failed} · කලින් යවා ඇති ${r.skipped}` });
            loadStatus();
            loadBalance();
        } catch (err) {
            setNote({ kind: 'fail', text: errText(err, 'මාසික SMS යැවීම අසාර්ථකයි') });
        } finally {
            setSending(false);
        }
    };

    const working = !!settings?.working;

    return (
        <div className="cl-sms-backdrop" role="dialog" aria-modal="true" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
            <div className="cl-sms-modal">
                <div className="d-flex align-items-center justify-content-between mb-2">
                    <h5 className="m-0 fw-bold">📱 ණය SMS (text.lk)</h5>
                    <button type="button" className="btn-close" onClick={onClose} aria-label="close" />
                </div>

                <div className={`cl-sms-state ${working ? 'on' : 'off'}`}>
                    {settings == null ? 'පූරණය වෙමින්…'
                        : working ? (
                            <div className="d-flex flex-wrap align-items-center gap-2">
                                <span>✅ SMS ක්‍රියාත්මකයි · Sender ID: <b>{settings.sender_id}</b></span>
                                <span className="cl-sms-balance">
                                    💰 text.lk ශේෂය:{' '}
                                    {balLoading && !balance ? 'ලබා ගනිමින්…'
                                        : balance?.ok ? <b>{balance.balance ?? '—'}</b>
                                            : <span className="text-danger">{balance?.message || '—'}</span>}
                                    {balance?.checked_at && <small className="ms-1 text-muted">({balance.checked_at.slice(11, 16)})</small>}
                                </span>
                                <button type="button" className="btn btn-sm btn-outline-success py-0" onClick={loadBalance} disabled={balLoading} title="ශේෂය නැවත ලබාගන්න">
                                    {balLoading ? <span className="spinner-border spinner-border-sm" /> : '⟳'}
                                </button>
                            </div>
                        )
                            : settings.configured && !settings.enabled ? '⏸ SMS නවතා ඇත (පහත "SMS ක්‍රියාත්මකයි" සලකුණු කරන්න)'
                                : '⚠ SMS සකසා නැත: text.lk API Token සහ Sender ID ඇතුළත් කර සුරකින්න. නිවැරදි විස්තර ඇතුළත් කරන තුරු SMS නොයැවේ.'}
                </div>

                {settings?.from_env && settings?.configured && (
                    <div className="alert alert-info py-2 mt-2 mb-0">
                        ℹ දැනට server .env හි text.lk විස්තර භාවිතා වේ. මාසික SMS සහ මෙහි සැකසුම් ක්‍රියාත්මක වීමට පහත විස්තර තහවුරු කර සුරකින්න.
                    </div>
                )}

                {/^textlkdemo$/i.test(settings?.sender_id || '') && (
                    <div className="alert alert-warning py-2 mt-2 mb-0">
                        ⚠ <b>TextLKDemo</b> යනු text.lk පරීක්ෂණ Sender ID එකයි. එයින් යවන සෑම SMS එකකම පණිවිඩය text.lk විසින්
                        "[TEST SMS] Original message replaced…" ලෙස වෙනස් කරයි. text.lk හි ඔබේම Sender ID එකක් (උදා: ආයතනයේ නම) ලියාපදිංචි කර,
                        අනුමත වූ පසු පහත Sender ID කොටුවට ඇතුළත් කර සුරකින්න.
                    </div>
                )}

                <div className="btn-group my-2">
                    <button type="button" className={`btn btn-sm ${tab === 'settings' ? 'btn-dark' : 'btn-outline-dark'}`} onClick={() => setTab('settings')}>⚙️ සැකසුම්</button>
                    <button type="button" className={`btn btn-sm ${tab === 'monthly' ? 'btn-dark' : 'btn-outline-dark'}`} onClick={() => setTab('monthly')}>📅 මාසික SMS</button>
                    <button type="button" className={`btn btn-sm ${tab === 'log' ? 'btn-dark' : 'btn-outline-dark'}`} onClick={() => setTab('log')}>📜 SMS ලොග්</button>
                </div>

                {note && <div className={`alert py-2 ${note.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}>{note.text}</div>}

                {tab === 'settings' && (
                    <form onSubmit={save} autoComplete="off">
                        <div className="row g-2">
                            <div className="col-md-8">
                                <label className="form-label fw-bold mb-0">API Token *</label>
                                <input type="password" className="form-control" value={form.api_key} onChange={(e) => set('api_key', e.target.value)}
                                    placeholder={settings?.api_key_masked ? `සුරැකි: ${settings.api_key_masked} (වෙනස් කිරීමට පමණක් ටයිප් කරන්න)` : 'text.lk → Developers → API Token'} autoComplete="new-password" />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label fw-bold mb-0">Sender ID *</label>
                                <input type="text" className="form-control" value={form.sender_id} maxLength={11} onChange={(e) => set('sender_id', e.target.value)} placeholder="text.lk හි අනුමත නම" />
                            </div>
                            <div className="col-md-5">
                                <label className="form-label fw-bold mb-0">SMS අවසානයේ ආයතනයේ නම</label>
                                <input type="text" className="form-control" value={form.shop_name} maxLength={60} onChange={(e) => set('shop_name', e.target.value)} placeholder="උදා: ශාන්ත ට්‍රේඩර්ස්" />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label fw-bold mb-0">මාසික SMS දිනය</label>
                                <select className="form-select" value={form.monthly_day} onChange={(e) => set('monthly_day', e.target.value)}>
                                    {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>සෑම මසකම {d} වන දින</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label fw-bold mb-0">පරීක්ෂණ SMS අංකය (අවශ්‍ය නම්)</label>
                                <input type="tel" className="form-control" value={form.test_phone} onChange={(e) => set('test_phone', e.target.value)} placeholder="0771234567" />
                            </div>
                            <div className="col-12 d-flex flex-wrap gap-3 mt-2">
                                <label><input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} /> SMS ක්‍රියාත්මකයි</label>
                                <label><input type="checkbox" checked={form.entry_sms} onChange={(e) => set('entry_sms', e.target.checked)} /> ණය දීමේදී / පියවීමේදී SMS</label>
                                <label><input type="checkbox" checked={form.monthly_sms} onChange={(e) => set('monthly_sms', e.target.checked)} /> මාසික ණය ශේෂ SMS</label>
                            </div>
                            <div className="col-12 small text-muted">
                                සුරකින විට විස්තර text.lk සමඟ පරීක්ෂා කෙරේ; වැරදි නම් සුරැකෙන්නේ නැත. පරීක්ෂණ අංකයක් දුන්නොත් එයට පරීක්ෂණ SMS එකක් යවයි.
                                SMS යැවෙන්නේ දත්ත ගබඩාවේ දුරකථන අංකයක් ඇති ගනුදෙනුකරුවන්ට / ගොවීන්ට පමණි.
                            </div>
                            <div className="col-12">
                                <button type="submit" className="btn btn-success fw-bold" disabled={saving || settings?.ready === false}>
                                    {saving ? 'text.lk සමඟ පරීක්ෂා කරමින්…' : '✔ පරීක්ෂා කර සුරකින්න'}
                                </button>
                                {settings?.ready === false && <span className="ms-2 text-danger small">දත්ත ගබඩා යාවත්කාලීනය තවම නැත (deploy අවසන් වන තුරු රැඳී සිටින්න)</span>}
                            </div>
                        </div>
                    </form>
                )}

                {tab === 'monthly' && (
                    <div>
                        {statusLoading && !status ? <div className="py-3 text-center"><span className="spinner-border spinner-border-sm" /> පූරණය වෙමින්…</div> : status && (
                            <>
                                <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                                    <span>මාසය <b>{status.period}</b> · සෑම මසකම <b>{status.monthly_day}</b> වන දින ස්වයංක්‍රීයව යැවේ ·{' '}
                                        {status.monthly_ran ? <span className="text-success fw-bold">මෙම මාසයේ යවා ඇත</span> : <span className="text-warning fw-bold">මෙම මාසයේ තවම නැත</span>}
                                    </span>
                                    <button type="button" className="btn btn-sm btn-warning fw-bold ms-auto" onClick={sendNow} disabled={sending || !status.monthly_on}>
                                        {sending ? 'යවමින්…' : '📤 නොලැබූ අයට දැන් යවන්න'}
                                    </button>
                                    <button type="button" className="btn btn-sm btn-outline-dark" onClick={loadStatus} disabled={statusLoading}>⟳</button>
                                </div>
                                {!status.monthly_on && <div className="alert alert-warning py-1">මාසික SMS ක්‍රියාත්මක නැත (සැකසුම් බලන්න).</div>}
                                <div className="cl-sms-table">
                                    <table className="table table-sm table-striped mb-0">
                                        <thead><tr><th>ගනුදෙනුකරු</th><th>දුරකථන</th><th className="text-end">ණය ශේෂය (රු.)</th><th>මෙම මාසය</th></tr></thead>
                                        <tbody>
                                            {status.recipients.length === 0 && <tr><td colSpan={4} className="text-center text-muted">ණය ශේෂයක් සහ දුරකථන අංකයක් ඇති කිසිවෙක් නැත.</td></tr>}
                                            {status.recipients.map((r) => (
                                                <tr key={r.key}>
                                                    <td>{r.name}</td><td>{r.phone}</td><td className="text-end">{money(r.balance)}</td>
                                                    <td>{r.sent ? <span className="text-success fw-bold">✔ යවා ඇත</span> : <span className="text-muted">තවම නැත</span>}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {tab === 'log' && (
                    <div>
                        <div className="d-flex mb-2"><button type="button" className="btn btn-sm btn-outline-dark ms-auto" onClick={loadStatus} disabled={statusLoading}>⟳</button></div>
                        <div className="cl-sms-table">
                            <table className="table table-sm table-striped mb-0">
                                <thead><tr><th>වේලාව</th><th>වර්ගය</th><th>ගනුදෙනුකරු / ගොවියා</th><th>දුරකථන</th><th className="text-end">ශේෂය</th><th>තත්ත්වය</th></tr></thead>
                                <tbody>
                                    {(!status || status.logs.length === 0) && <tr><td colSpan={6} className="text-center text-muted">{statusLoading ? 'පූරණය වෙමින්…' : 'තවම SMS යවා නැත.'}</td></tr>}
                                    {status?.logs.map((l) => (
                                        <tr key={l.id} title={l.message || ''}>
                                            <td className="text-nowrap">{String(l.created_at || '').slice(0, 16).replace('T', ' ')}</td>
                                            <td>{l.kind === 'monthly' ? `මාසික ${l.period || ''}` : (l.party_type === 'farmer' ? 'ගොවි ණය / පියවීම' : 'ණය / පියවීම')}</td>
                                            <td>{l.party_name || l.party_key}</td>
                                            <td>{l.phone}</td>
                                            <td className="text-end">{l.balance != null ? money(l.balance) : ''}</td>
                                            <td>{l.status === 'sent' ? <span className="text-success fw-bold">✔ යැව්වා</span> : <span className="text-danger fw-bold">✖ අසාර්ථක</span>}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export const LOAN_SMS_CSS = `
.cl-sms-balance { background: #fff; border: 1px solid #198754; border-radius: 6px; padding: 1px 8px; }
.cl-sms-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.55); z-index: 1050; display: flex; align-items: flex-start; justify-content: center; padding: 40px 12px; overflow-y: auto; }
.cl-sms-modal { background: #fff; color: #212529; border-radius: 10px; padding: 16px 18px; width: 100%; max-width: 860px; box-shadow: 0 10px 40px rgba(0,0,0,.4); }
.cl-sms-state { border-radius: 8px; padding: 8px 12px; font-weight: 600; }
.cl-sms-state.on { background: #e9f7ef; color: #146c43; border: 1px solid #198754; }
.cl-sms-state.off { background: #fff3cd; color: #664d03; border: 1px solid #ffc107; }
.cl-sms-table { max-height: 50vh; overflow-y: auto; border: 1px solid #dee2e6; border-radius: 6px; }
.cl-sms-table th { position: sticky; top: 0; background: #f1f3f5; }
`;

export default LoanSmsPanel;
