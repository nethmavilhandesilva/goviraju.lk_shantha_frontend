// 💬 WhatsApp (Meta Cloud API) alerts: when a printed bill is changed or a line of it deleted,
// a Sinhala WhatsApp message goes to the owner's number.
//  - සැකසුම්: Meta access token, phone number ID, owner number(s), optional template name.
//    Checked with Meta before saving; the token is kept encrypted on the server and shown masked.
//  - ලොග්: messages sent / failed
import React, { useCallback, useEffect, useState } from 'react';
import api from '../../api';

const errText = (err, fallback) => {
    const r = err?.response?.data;
    const first = r?.errors && Object.values(r.errors)[0];
    return r?.message || (Array.isArray(first) ? first[0] : first) || err?.message || fallback;
};

const CSS = `
.wa-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.55); z-index: 1060; display: flex; align-items: flex-start; justify-content: center; padding: 40px 12px; overflow-y: auto; }
.wa-modal { background: #fff; color: #212529; border-radius: 10px; padding: 16px 18px; width: 100%; max-width: 860px; box-shadow: 0 10px 40px rgba(0,0,0,.4); }
.wa-state { border-radius: 8px; padding: 8px 12px; font-weight: 600; }
.wa-state.on { background: #e9f7ef; color: #146c43; border: 1px solid #198754; }
.wa-state.off { background: #fff3cd; color: #664d03; border: 1px solid #ffc107; }
.wa-table { max-height: 50vh; overflow-y: auto; border: 1px solid #dee2e6; border-radius: 6px; }
.wa-table th { position: sticky; top: 0; background: #f1f3f5; }
.wa-help li { margin-bottom: 4px; }
`;

const WhatsAppPanel = ({ onClose }) => {
    const [tab, setTab] = useState('settings');
    const [settings, setSettings] = useState(null);
    const [form, setForm] = useState({ access_token: '', phone_number_id: '', recipients: '0702758908', template_name: '', template_lang: 'si', enabled: true, send_test: true });
    const [saving, setSaving] = useState(false);
    const [note, setNote] = useState(null);
    const [logs, setLogs] = useState(null);

    const applySettings = (s) => {
        setSettings(s);
        setForm((f) => ({
            ...f,
            access_token: '',
            phone_number_id: s.phone_number_id || '',
            recipients: s.recipients || '0702758908',
            template_name: s.template_name || '',
            template_lang: s.template_lang || 'si',
            enabled: s.enabled !== false,
        }));
    };

    useEffect(() => {
        api.get('/whatsapp/settings')
            .then(({ data }) => applySettings(data))
            .catch((e) => setNote({ kind: 'fail', text: errText(e, 'WhatsApp සැකසුම් ලබා ගත නොහැකි විය') }));
    }, []);

    const loadLogs = useCallback(() => {
        api.get('/whatsapp/logs').then(({ data }) => setLogs(data.logs || [])).catch(() => setLogs([]));
    }, []);
    useEffect(() => { if (tab === 'log') loadLogs(); }, [tab, loadLogs]);

    const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

    const save = async (e) => {
        e.preventDefault();
        setSaving(true);
        setNote(null);
        try {
            const { data } = await api.post('/whatsapp/settings', {
                ...form,
                access_token: form.access_token.trim(),
                phone_number_id: form.phone_number_id.trim(),
                template_name: form.template_name.trim(),
            });
            applySettings(data.settings);
            setNote({ kind: 'ok', text: data.message });
        } catch (err) {
            setNote({ kind: 'fail', text: errText(err, 'සුරැකීම අසාර්ථකයි') });
        } finally {
            setSaving(false);
        }
    };

    const working = !!settings?.working;

    return (
        <div className="wa-backdrop" role="dialog" aria-modal="true" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
            <style>{CSS}</style>
            <div className="wa-modal">
                <div className="d-flex align-items-center justify-content-between mb-2">
                    <h5 className="m-0 fw-bold">💬 WhatsApp පණිවිඩ (Meta)</h5>
                    <button type="button" className="btn-close" onClick={onClose} aria-label="close" />
                </div>

                <div className={`wa-state ${working ? 'on' : 'off'}`}>
                    {settings == null ? 'පූරණය වෙමින්…'
                        : working ? <>✅ WhatsApp ක්‍රියාත්මකයි · මුද්‍රිත බිල්පතක් වෙනස් කළ විට <b>{settings.recipients}</b> ට පණිවිඩයක් යැවේ{settings.template_name ? <> · Template: <b>{settings.template_name}</b></> : ''}</>
                            : settings.configured && !settings.enabled ? '⏸ WhatsApp නවතා ඇත'
                                : '⚠ WhatsApp සකසා නැත: Meta විස්තර ඇතුළත් කර සුරකින්න.'}
                </div>

                <div className="btn-group my-2">
                    <button type="button" className={`btn btn-sm ${tab === 'settings' ? 'btn-dark' : 'btn-outline-dark'}`} onClick={() => setTab('settings')}>⚙️ සැකසුම්</button>
                    <button type="button" className={`btn btn-sm ${tab === 'log' ? 'btn-dark' : 'btn-outline-dark'}`} onClick={() => setTab('log')}>📜 ලොග්</button>
                    <button type="button" className={`btn btn-sm ${tab === 'help' ? 'btn-dark' : 'btn-outline-dark'}`} onClick={() => setTab('help')}>❓ සකසන ආකාරය</button>
                </div>

                {note && <div className={`alert py-2 ${note.kind === 'ok' ? 'alert-success' : 'alert-danger'}`} style={{ wordBreak: 'break-word' }}>{note.text}</div>}

                {tab === 'settings' && (
                    <form onSubmit={save} autoComplete="off">
                        <div className="row g-2">
                            <div className="col-md-8">
                                <label className="form-label fw-bold mb-0">Access Token *</label>
                                <input type="password" className="form-control" value={form.access_token} onChange={(e) => set('access_token', e.target.value)}
                                    placeholder={settings?.token_masked ? `සුරැකි: ${settings.token_masked} (වෙනස් කිරීමට පමණක් ටයිප් කරන්න)` : 'Meta → WhatsApp → API Setup → Access token'} autoComplete="new-password" />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label fw-bold mb-0">Phone number ID *</label>
                                <input type="text" className="form-control" value={form.phone_number_id} onChange={(e) => set('phone_number_id', e.target.value)} placeholder="උදා: 123456789012345" />
                            </div>
                            <div className="col-md-5">
                                <label className="form-label fw-bold mb-0">පණිවිඩ ලැබෙන WhatsApp අංකය *</label>
                                <input type="text" className="form-control" value={form.recipients} onChange={(e) => set('recipients', e.target.value)} placeholder="0702758908 (කිහිපයක් නම් කොමාවෙන් වෙන් කරන්න)" />
                            </div>
                            <div className="col-md-5">
                                <label className="form-label fw-bold mb-0">Template නම (අවශ්‍ය නම්)</label>
                                <input type="text" className="form-control" value={form.template_name} onChange={(e) => set('template_name', e.target.value)} placeholder="උදා: bill_change_alert" />
                            </div>
                            <div className="col-md-2">
                                <label className="form-label fw-bold mb-0">භාෂාව</label>
                                <input type="text" className="form-control" value={form.template_lang} onChange={(e) => set('template_lang', e.target.value)} placeholder="si" />
                            </div>
                            <div className="col-12 d-flex flex-wrap gap-3 mt-2">
                                <label><input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} /> WhatsApp ක්‍රියාත්මකයි</label>
                                <label><input type="checkbox" checked={form.send_test} onChange={(e) => set('send_test', e.target.checked)} /> සුරකින විට පරීක්ෂණ පණිවිඩයක් යවන්න</label>
                            </div>
                            <div className="col-12 small text-muted">
                                සුරකින විට විස්තර Meta සමඟ පරීක්ෂා කෙරේ; වැරදි නම් සුරැකෙන්නේ නැත.
                                Template නමක් නොදුන්නොත් සාමාන්‍ය පණිවිඩයක් යැවේ: එය ලැබෙන්නේ ලබන අංකයෙන් පසුගිය පැය 24 තුළ ව්‍යාපාරික අංකයට පණිවිඩයක් යවා ඇත්නම් පමණි ("❓ සකසන ආකාරය" බලන්න).
                            </div>
                            <div className="col-12">
                                <button type="submit" className="btn btn-success fw-bold" disabled={saving || settings?.ready === false}>
                                    {saving ? 'Meta සමඟ පරීක්ෂා කරමින්…' : '✔ පරීක්ෂා කර සුරකින්න'}
                                </button>
                                {settings?.ready === false && <span className="ms-2 text-danger small">දත්ත ගබඩා යාවත්කාලීනය තවම නැත (deploy අවසන් වන තුරු රැඳී සිටින්න)</span>}
                            </div>
                        </div>
                    </form>
                )}

                {tab === 'log' && (
                    <div>
                        <div className="d-flex mb-2"><button type="button" className="btn btn-sm btn-outline-dark ms-auto" onClick={loadLogs}>⟳</button></div>
                        <div className="wa-table">
                            <table className="table table-sm table-striped mb-0">
                                <thead><tr><th>වේලාව</th><th>වර්ගය</th><th>අංකය</th><th>පණිවිඩය</th><th>තත්ත්වය</th></tr></thead>
                                <tbody>
                                    {(!logs || logs.length === 0) && <tr><td colSpan={5} className="text-center text-muted">{logs ? 'තවම පණිවිඩ යවා නැත.' : 'පූරණය වෙමින්…'}</td></tr>}
                                    {logs?.map((l) => (
                                        <tr key={l.id}>
                                            <td className="text-nowrap">{String(l.created_at || '').slice(0, 16).replace('T', ' ')}</td>
                                            <td>{l.kind === 'bill_changed' ? 'බිල වෙනස් කිරීම' : l.kind === 'bill_deleted' ? 'බිල මකා දැමීම' : l.kind}</td>
                                            <td>{l.phone}</td>
                                            <td style={{ whiteSpace: 'pre-line', fontSize: 12 }}>{l.message}</td>
                                            <td title={l.status === 'failed' ? (l.response || '') : ''}>
                                                {l.status === 'sent' ? <span className="text-success fw-bold">✔ යැව්වා</span> : <span className="text-danger fw-bold">✖ අසාර්ථක</span>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {tab === 'help' && (
                    <ol className="wa-help small">
                        <li><b>developers.facebook.com</b> හි Meta developer ගිණුමක් සාදා, <b>Create App → Business → WhatsApp</b> එක් කරන්න.</li>
                        <li><b>WhatsApp → API Setup</b> හි <b>Phone number ID</b> සහ <b>Access token</b> ලැබේ. Meta දෙන නොමිලේ පරීක්ෂණ අංකය (test number) භාවිතා කළ හැක.</li>
                        <li>පරීක්ෂණ අංකය භාවිතා කරන්නේ නම්, එම පිටුවේ <b>"To"</b> ලැයිස්තුවට <b>0702758908</b> එක් කර, WhatsApp වෙත ලැබෙන කේතයෙන් තහවුරු කරන්න (අංක 5ක් දක්වා).</li>
                        <li>තාවකාලික token එක පැය 24 කින් කල් ඉකුත් වේ. ස්ථිර token එකක් සඳහා: <b>Business Settings → System users</b> හි system user කෙනෙක් සාදා, app එක පවරා, <b>whatsapp_business_messaging</b> අවසරය සමඟ token එකක් සාදන්න.</li>
                        <li>සාමාන්‍ය පණිවිඩ ලැබෙන්නේ 0702758908 අංකයෙන් පසුගිය පැය 24 තුළ ව්‍යාපාරික අංකයට පණිවිඩයක් යවා ඇත්නම් පමණි. සැමවිටම ලැබීමට, <b>WhatsApp Manager → Message templates</b> හි <b>Utility</b> template එකක් (භාෂාව Sinhala) සාදන්න, උදා: නම <b>bill_change_alert</b>, අන්තර්ගතය: <code>{'මුද්‍රිත බිල්පතක් වෙනස් කර ඇත: {{1}}'}</code>. අනුමත වූ පසු එහි නම ඉහත "Template නම" කොටුවට දමන්න.</li>
                        <li>ඉන්පසු මෙහි විස්තර ඇතුළත් කර "පරීක්ෂා කර සුරකින්න" ඔබන්න; පරීක්ෂණ පණිවිඩයක් ලැබේ.</li>
                    </ol>
                )}
            </div>
        </div>
    );
};

export default WhatsAppPanel;
