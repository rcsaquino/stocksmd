/**
 * StocksMD - IndexedDB Database Layer
 * Handles all persistent storage operations
 */

const DB_NAME = 'stocksmd';
const DB_VERSION = 1;

// Store definitions
const STORES = {
    SETTINGS: 'settings',
    STOCKS: 'stocks',
    TRANSACTIONS: 'transactions',
    FOREX_DEPOSITS: 'forex_deposits',
    PRICE_CACHE: 'price_cache',
    FOREX_RATES: 'forex_rates'
};

let db = null;

/**
 * Initialize the database
 * @returns {Promise<IDBDatabase>}
 */
export async function initDB() {
    if (db) return db;

    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            db = request.result;
            resolve(db);
        };

        request.onupgradeneeded = (event) => {
            const database = event.target.result;

            // Settings store (single document)
            if (!database.objectStoreNames.contains(STORES.SETTINGS)) {
                database.createObjectStore(STORES.SETTINGS, { keyPath: 'id' });
            }

            // Stocks store
            if (!database.objectStoreNames.contains(STORES.STOCKS)) {
                const stocksStore = database.createObjectStore(STORES.STOCKS, { keyPath: 'id' });
                stocksStore.createIndex('symbol', 'symbol', { unique: true });
            }

            // Transactions store
            if (!database.objectStoreNames.contains(STORES.TRANSACTIONS)) {
                const transactionsStore = database.createObjectStore(STORES.TRANSACTIONS, { keyPath: 'id' });
                transactionsStore.createIndex('stockId', 'stockId', { unique: false });
                transactionsStore.createIndex('date', 'date', { unique: false });
                transactionsStore.createIndex('type', 'type', { unique: false });
            }

            // Forex deposits store
            if (!database.objectStoreNames.contains(STORES.FOREX_DEPOSITS)) {
                const forexStore = database.createObjectStore(STORES.FOREX_DEPOSITS, { keyPath: 'id' });
                forexStore.createIndex('date', 'date', { unique: false });
            }

            // Price cache store
            if (!database.objectStoreNames.contains(STORES.PRICE_CACHE)) {
                database.createObjectStore(STORES.PRICE_CACHE, { keyPath: 'symbol' });
            }

            // Forex rates store
            if (!database.objectStoreNames.contains(STORES.FOREX_RATES)) {
                database.createObjectStore(STORES.FOREX_RATES, { keyPath: 'pair' });
            }
        };
    });
}

/**
 * Generate a UUID
 * @returns {string}
 */
export function generateId() {
    return crypto.randomUUID();
}

/**
 * Get a transaction for the specified stores
 * @param {string[]} storeNames 
 * @param {string} mode 
 * @returns {IDBTransaction}
 */
function getDBTransaction(storeNames, mode = 'readonly') {
    return db.transaction(storeNames, mode);
}

/**
 * Generic get by key
 * @param {string} storeName 
 * @param {string} key 
 * @returns {Promise<any>}
 */
async function get(storeName, key) {
    return new Promise((resolve, reject) => {
        const transaction = getDBTransaction([storeName]);
        const store = transaction.objectStore(storeName);
        const request = store.get(key);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

/**
 * Generic get all from store
 * @param {string} storeName 
 * @returns {Promise<any[]>}
 */
async function getAll(storeName) {
    return new Promise((resolve, reject) => {
        const transaction = getDBTransaction([storeName]);
        const store = transaction.objectStore(storeName);
        const request = store.getAll();

        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
    });
}

/**
 * Generic put (insert or update)
 * @param {string} storeName 
 * @param {object} data 
 * @returns {Promise<void>}
 */
async function put(storeName, data) {
    return new Promise((resolve, reject) => {
        const transaction = getDBTransaction([storeName], 'readwrite');
        const store = transaction.objectStore(storeName);
        const request = store.put(data);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

/**
 * Generic delete by key
 * @param {string} storeName 
 * @param {string} key 
 * @returns {Promise<void>}
 */
async function remove(storeName, key) {
    return new Promise((resolve, reject) => {
        const transaction = getDBTransaction([storeName], 'readwrite');
        const store = transaction.objectStore(storeName);
        const request = store.delete(key);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

/**
 * Clear all data stores (except price cache and rates if desired)
 */
export async function clearAllStores() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([
            STORES.SETTINGS,
            STORES.STOCKS,
            STORES.TRANSACTIONS,
            STORES.FOREX_DEPOSITS
        ], 'readwrite');

        transaction.objectStore(STORES.SETTINGS).clear();
        transaction.objectStore(STORES.STOCKS).clear();
        transaction.objectStore(STORES.TRANSACTIONS).clear();
        transaction.objectStore(STORES.FOREX_DEPOSITS).clear();

        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
    });
}

/**
 * Get items by index
 * @param {string} storeName 
 * @param {string} indexName 
 * @param {any} value 
 * @returns {Promise<any[]>}
 */
async function getByIndex(storeName, indexName, value) {
    return new Promise((resolve, reject) => {
        const transaction = getDBTransaction([storeName]);
        const store = transaction.objectStore(storeName);
        const index = store.index(indexName);
        const request = index.getAll(value);

        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
    });
}

// ============ Settings ============

const DEFAULT_SETTINGS = {
    id: 'app-settings',
    displayCurrency: 'USD',
    theme: 'auto',
    apiKey: ''
};

export async function getSettings() {
    const settings = await get(STORES.SETTINGS, 'app-settings');
    return settings || DEFAULT_SETTINGS;
}

export async function saveSettings(settings) {
    const current = await getSettings();
    return put(STORES.SETTINGS, { ...current, ...settings, id: 'app-settings' });
}

// ============ Stocks ============

export async function getAllStocks() {
    return getAll(STORES.STOCKS);
}

export async function getStock(id) {
    return get(STORES.STOCKS, id);
}

export async function getStockBySymbol(symbol) {
    const results = await getByIndex(STORES.STOCKS, 'symbol', symbol);
    return results[0] || null;
}

export async function saveStock(stock) {
    const data = {
        id: stock.id || generateId(),
        symbol: stock.symbol.toUpperCase(),
        name: stock.name,
        currency: stock.currency || 'USD',
        exchange: stock.exchange || '',
        timezone: stock.timezone || 'UTC',
        marketOpen: stock.marketOpen || '09:30',
        marketClose: stock.marketClose || '16:00',
        createdAt: stock.createdAt || new Date().toISOString()
    };
    await put(STORES.STOCKS, data);
    return data;
}

export async function deleteStock(id) {
    return new Promise(async (resolve, reject) => {
        try {
            const transactions = await getTransactionsByStock(id);
            const dbTransaction = db.transaction([STORES.STOCKS, STORES.TRANSACTIONS], 'readwrite');
            const stocksStore = dbTransaction.objectStore(STORES.STOCKS);
            const txStore = dbTransaction.objectStore(STORES.TRANSACTIONS);

            // Delete all associated transactions
            for (const tx of transactions) {
                txStore.delete(tx.id);
            }

            // Delete the stock itself
            stocksStore.delete(id);

            dbTransaction.oncomplete = () => resolve();
            dbTransaction.onerror = () => reject(dbTransaction.error);
        } catch (error) {
            reject(error);
        }
    });
}

// ============ Transactions ============

export async function getAllTransactions() {
    const transactions = await getAll(STORES.TRANSACTIONS);
    return transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
}

export async function getTransaction(id) {
    return get(STORES.TRANSACTIONS, id);
}

export async function getTransactionsByStock(stockId) {
    return getByIndex(STORES.TRANSACTIONS, 'stockId', stockId);
}

export async function saveTransaction(transaction) {
    const data = {
        id: transaction.id || generateId(),
        stockId: transaction.stockId,
        type: transaction.type, // 'BUY', 'SELL', or 'SPLIT'
        shares: transaction.shares !== undefined ? parseFloat(transaction.shares) : undefined,
        pricePerShare: transaction.pricePerShare !== undefined ? parseFloat(transaction.pricePerShare) : undefined,
        ratio: transaction.ratio !== undefined ? parseFloat(transaction.ratio) : undefined,
        fees: parseFloat(transaction.fees) || 0,
        date: transaction.date || new Date().toISOString().split('T')[0],
        notes: transaction.notes || '',
        createdAt: transaction.createdAt || new Date().toISOString()
    };

    // Clean up undefined values to avoid IndexedDB issues if any
    Object.keys(data).forEach(key => data[key] === undefined && delete data[key]);

    await put(STORES.TRANSACTIONS, data);
    return data;
}

export async function deleteTransaction(id) {
    return remove(STORES.TRANSACTIONS, id);
}

// ============ Cash Transactions ============

export async function getAllCashTransactions() {
    const transactions = await getAll(STORES.FOREX_DEPOSITS);
    return transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
}

export async function getCashTransaction(id) {
    return get(STORES.FOREX_DEPOSITS, id);
}

export async function saveCashTransaction(transaction) {
    const data = {
        id: transaction.id || generateId(),
        fromCurrency: transaction.fromCurrency.toUpperCase(),
        fromAmount: parseFloat(transaction.fromAmount),
        toCurrency: transaction.toCurrency.toUpperCase(),
        toAmount: parseFloat(transaction.toAmount),
        fees: parseFloat(transaction.fees) || 0,
        type: transaction.type || 'DEPOSIT',
        date: transaction.date || new Date().toISOString().split('T')[0],
        notes: transaction.notes || '',
        createdAt: transaction.createdAt || new Date().toISOString()
    };
    await put(STORES.FOREX_DEPOSITS, data);
    return data;
}

export async function deleteCashTransaction(id) {
    return remove(STORES.FOREX_DEPOSITS, id);
}

// ============ Price Cache ============

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export async function getCachedPrice(symbol, ignoreTTL = false) {
    const cached = await get(STORES.PRICE_CACHE, symbol.toUpperCase());
    if (!cached) return null;

    if (!ignoreTTL) {
        const age = Date.now() - new Date(cached.lastUpdated).getTime();
        if (age > CACHE_TTL) return null;
    }

    return cached;
}

export async function setCachedPrice(symbol, priceData) {
    return put(STORES.PRICE_CACHE, {
        symbol: symbol.toUpperCase(),
        price: priceData.price,
        change: priceData.change,
        changePercent: priceData.changePercent,
        previousClose: priceData.previousClose,
        lastUpdated: new Date().toISOString()
    });
}

export async function getAllCachedPrices() {
    return getAll(STORES.PRICE_CACHE);
}

// ============ Forex Rates ============

const FOREX_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

export async function getCachedForexRate(from, to, ignoreTTL = false) {
    const pair = `${from.toUpperCase()}_${to.toUpperCase()}`;
    const cached = await get(STORES.FOREX_RATES, pair);
    if (!cached) return null;

    if (!ignoreTTL) {
        const age = Date.now() - new Date(cached.lastUpdated).getTime();
        if (age > FOREX_CACHE_TTL) return null;
    }

    return cached.rate;
}

export async function setCachedForexRate(from, to, rate) {
    const pair = `${from.toUpperCase()}_${to.toUpperCase()}`;
    return put(STORES.FOREX_RATES, {
        pair,
        rate,
        lastUpdated: new Date().toISOString()
    });
}

export async function getAllForexRates() {
    return getAll(STORES.FOREX_RATES);
}

// Export store names for direct access if needed
export { STORES };
