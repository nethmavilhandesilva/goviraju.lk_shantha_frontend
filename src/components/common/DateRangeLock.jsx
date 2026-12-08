import React, { useState } from 'react';
import { tr } from '../../i18n';

/** Password that opens the date range (past records) on the reports. */
export const REPORT_DATE_PASSWORD = 'ST@1234';

/**
 * Shows a password box; once the report password is typed, shows its children (the date range
 * inputs) for as long as this stays on screen. `className` / `style` apply to the password box.
 */
export default function DateRangeLock({ children, className = '', style, inputClassName = 'form-control form-control-sm' }) {
    const [password, setPassword] = useState('');

    if (password === REPORT_DATE_PASSWORD) return children;

    return (
        <div className={className} style={style}>
            <label className="form-label mb-0 small fw-bold">{tr("දින පරාසය සඳහා මුරපදය")}</label>
            <input
                type="password"
                autoComplete="new-password"
                className={inputClassName}
                style={{ maxWidth: 220 }}
                placeholder={tr("මුරපදය")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
            />
        </div>
    );
}
