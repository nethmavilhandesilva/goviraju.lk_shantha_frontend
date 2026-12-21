import { tr } from '../i18n';

/**
 * A price of 1 per kg is not a real price (usually typed by mistake or as a placeholder), so a bill
 * with such a line must not be printed: customer bills and supplier bills alike.
 * Returns the error message to show, or null when the bill can be printed.
 */
export const priceOneError = (lines = []) => {
    const bad = lines.filter(l => parseFloat(l?.price_per_kg) === 1);
    if (!bad.length) return null;
    const names = [...new Set(bad.map(l => `${l.item_name || l.item_code || ''}${l.customer_code ? ` (${l.customer_code})` : ''}`))];
    return `${tr("මිල 1 ලෙස ඇති අයිතම මුද්‍රණය කළ නොහැක. කරුණාකර නිවැරදි මිල ඇතුළත් කරන්න.")}\n\n${names.join('\n')}`;
};
