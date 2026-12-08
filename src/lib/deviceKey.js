/**
 * This computer's device key, used to lock some logins to one device.
 *
 * On first use the browser creates an ECDSA P-256 key pair. The private key is created as
 * NON-EXTRACTABLE and kept in this browser's IndexedDB: it can sign, but it can never be read,
 * exported or copied to another computer (not even by this app's own code). The server only
 * ever sees the public key. A locked account must sign each login challenge with the private
 * key of the device it was registered on, so its credentials do not work anywhere else.
 */
const DB_NAME = 'sms-device';
const STORE = 'keys';
const KEY_ID = 'device-key';

const openDb = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
});

const idb = async (mode, fn) => {
    const db = await openDb();
    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const req = fn(tx.objectStore(STORE));
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    } finally {
        db.close();
    }
};

const toBase64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));

/** True when this browser can hold a device key (needs HTTPS or localhost). */
export const deviceKeySupported = () =>
    typeof window !== 'undefined' && !!window.crypto?.subtle && typeof indexedDB !== 'undefined';

const getKeyPair = async () => {
    const existing = await idb('readonly', (s) => s.get(KEY_ID));
    if (existing?.privateKey && existing?.publicKey) return existing;
    const pair = await crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        false, // private key cannot be exported
        ['sign', 'verify']
    );
    await idb('readwrite', (s) => s.put(pair, KEY_ID));
    return pair;
};

/**
 * Signs `message` with this device's private key.
 * Returns { publicKey, signature } (base64), or null if the browser cannot do it.
 */
export const signWithDeviceKey = async (message) => {
    if (!deviceKeySupported()) return null;
    try {
        const pair = await getKeyPair();
        const publicKey = toBase64(await crypto.subtle.exportKey('spki', pair.publicKey));
        const signature = toBase64(await crypto.subtle.sign(
            { name: 'ECDSA', hash: 'SHA-256' },
            pair.privateKey,
            new TextEncoder().encode(message)
        ));
        return { publicKey, signature };
    } catch (err) {
        console.error('Device key unavailable:', err);
        return null;
    }
};
