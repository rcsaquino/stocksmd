/**
 * StocksMD - Global State Management
 * Simple pub/sub pattern for reactive updates
 */

import * as db from './db.js';
import { getQuote, getForexRate, getMultipleQuotes } from './api.js';
import { calculateHoldings, calculatePortfolioMetrics, escapeHtml } from './utils.js';

// State container
const state = {
    settings: null,
    stocks: [],
    transactions: [],
    cashTransactions: [], // Renamed from forexDeposits
    holdings: new Map(),
    prices: new Map(),
    portfolioMetrics: null,
    loading: false,
    initialized: false
};

// Subscribers
const subscribers = new Map();

/**
 * Subscribe to state changes
 * @param {string} key - State key to watch
 * @param {Function} callback - Callback when state changes
 * @returns {Function} Unsubscribe function
 */
export function subscribe(key, callback) {
    if (!subscribers.has(key)) {
        subscribers.set(key, new Set());
    }
    subscribers.get(key).add(callback);

    return () => {
        subscribers.get(key).delete(callback);
    };
}

/**
 * Notify subscribers of state change
 * @param {string} key 
 */
function notify(key) {
    if (subscribers.has(key)) {
        for (const callback of subscribers.get(key)) {
            try {
                callback(state[key]);
            } catch (error) {
                console.error('Subscriber error:', error);
            }
        }
    }
    // Also notify 'all' subscribers
    if (subscribers.has('all')) {
        for (const callback of subscribers.get('all')) {
            try {
                callback(state);
            } catch (error) {
                console.error('Subscriber error:', error);
            }
        }
    }
}

/**
 * Get current state
 * @returns {object}
 */
export function getState() {
    return { ...state };
}

/**
 * Import data from JSON
 */
export async function importData(data) {
    if (!data.stocks || !data.transactions) {
        throw new Error('Invalid backup file: Missing stocks or transactions');
    }

    state.loading = true;
    notify('loading');

    try {
        await db.clearAllStores();

        // 1. Sanitize and validate settings
        if (data.settings) {
            const sanitizedSettings = {
                id: 'app-settings',
                displayCurrency: (data.settings.displayCurrency || 'USD').substring(0, 3).toUpperCase(),
                theme: ['auto', 'dark', 'light'].includes(data.settings.theme) ? data.settings.theme : 'auto',
                apiKey: (data.settings.apiKey || '').substring(0, 100)
            };
            await db.saveSettings(sanitizedSettings);
        }

        // 2. Sanitize and validate stocks
        if (Array.isArray(data.stocks)) {
            for (const stock of data.stocks) {
                if (!stock.symbol || !stock.name) continue;
                await db.saveStock({
                    id: stock.id,
                    symbol: stock.symbol.substring(0, 20).toUpperCase(),
                    name: stock.name.substring(0, 100),
                    currency: (stock.currency || 'USD').substring(0, 3).toUpperCase(),
                    exchange: (stock.exchange || '').substring(0, 50),
                    createdAt: stock.createdAt
                });
            }
        }

        // 3. Sanitize and validate transactions
        if (Array.isArray(data.transactions)) {
            for (const tx of data.transactions) {
                if (!tx.stockId || !tx.type) continue;
                await db.saveTransaction({
                    id: tx.id,
                    stockId: tx.stockId,
                    type: tx.type,
                    shares: parseFloat(tx.shares),
                    pricePerShare: parseFloat(tx.pricePerShare),
                    ratio: tx.ratio ? parseFloat(tx.ratio) : undefined,
                    fees: parseFloat(tx.fees) || 0,
                    date: tx.date,
                    notes: (tx.notes || '').substring(0, 500),
                    createdAt: tx.createdAt
                });
            }
        }

        // 4. Sanitize and validate cash transactions
        if (Array.isArray(data.cashTransactions)) {
            for (const tx of data.cashTransactions) {
                if (!tx.toCurrency || !tx.type) continue;
                await db.saveCashTransaction({
                    id: tx.id,
                    fromCurrency: (tx.fromCurrency || tx.toCurrency).substring(0, 3).toUpperCase(),
                    fromAmount: parseFloat(tx.fromAmount) || 0,
                    toCurrency: tx.toCurrency.substring(0, 3).toUpperCase(),
                    toAmount: parseFloat(tx.toAmount) || 0,
                    fees: parseFloat(tx.fees) || 0,
                    type: tx.type,
                    date: tx.date,
                    notes: (tx.notes || '').substring(0, 500),
                    createdAt: tx.createdAt
                });
            }
        }

        // Re-initialize app
        await initState();
        return true;
    } catch (error) {
        console.error('Import failed:', error);
        state.loading = false;
        notify('loading');
        throw error;
    }
}

/**
 * Initialize state from database
 */
export async function initState() {
    state.loading = true;
    notify('loading');

    try {
        // 1. FAST: Load core infrastructure
        state.settings = await db.getSettings();
        notify('settings');

        const [stocks, stockTransactions, cashTransactions] = await Promise.all([
            db.getAllStocks(),
            db.getAllTransactions(),
            db.getAllCashTransactions()
        ]);

        state.stocks = stocks;
        state.transactions = stockTransactions;
        state.cashTransactions = cashTransactions;
        state.holdings = calculateHoldings(stockTransactions);

        // Calculate initial metrics with just holdings/cash (even without prices)
        await recalculateMetrics();

        // Notify that we have the structure ready (UI will show partial data)
        notify('stocks');
        notify('all');

        // 2. STALE: Load cached prices immediately
        const cachedPrices = await db.getAllCachedPrices();
        if (cachedPrices.length > 0) {
            state.prices = new Map(cachedPrices.map(p => [p.symbol, p]));
            await recalculateMetrics(true); // ignoreTTL = true
            notify('all');
        }

        state.initialized = true;
        state.loading = false;
        notify('loading');
        notify('all');

        // 3. REVALIDATE: Trigger background refresh of prices if we have holdings
        if (state.holdings.size > 0) {
            try {
                await refreshPrices();
                await recalculateMetrics(false); // ignoreTTL = false (use fresh rates if possible)
                notify('all');
            } catch (error) {
                console.error('Background refresh failed:', error);
            }
        }
    } catch (error) {
        console.error('Failed to initialize state:', error);
        state.loading = false;
        notify('loading');
    }
}

export async function refreshPrices(forceRefresh = false) {
    const stocksWithHoldings = state.stocks.filter(s => state.holdings.has(s.id));
    const symbols = stocksWithHoldings.map(s => s.symbol);

    if (symbols.length === 0) return;

    for (const symbol of symbols) {
        try {
            const quote = await getQuote(symbol, !forceRefresh);
            if (quote) {
                state.prices.set(symbol.toUpperCase(), quote);
                notify('prices');
                // Notify 'all' to trigger silent re-render of views like dashboard
                notify('all');
            }
        } catch (error) {
            console.error(`Failed to refresh ${symbol}:`, error);
        }
    }
}

/**
 * Recalculate portfolio metrics
 */
export async function recalculateMetrics(ignoreTTL = false) {
    const getRate = async (from, to) => {
        const rate = await getForexRate(from, to, true, ignoreTTL);
        return rate || 1;
    };

    state.portfolioMetrics = await calculatePortfolioMetrics(
        state.holdings,
        state.prices,
        state.stocks,
        state.cashTransactions,
        state.transactions,
        state.settings?.displayCurrency || 'USD',
        getRate
    );

    notify('portfolioMetrics');
}

// ============ Settings ============

export async function updateSettings(newSettings) {
    const oldApiKey = state.settings?.apiKey;
    await db.saveSettings(newSettings);
    state.settings = await db.getSettings();
    notify('settings');

    // Recalculate if display currency changed
    if (newSettings.displayCurrency) {
        await recalculateMetrics();
    }

    // If API key changed and we have one, refresh prices
    if (newSettings.apiKey && newSettings.apiKey !== oldApiKey) {
        refreshPrices(true).then(() => {
            recalculateMetrics().then(() => notify('all'));
        });
    }
}

// ============ Stocks ============

export async function addStock(stockData) {
    const stock = await db.saveStock(stockData);
    state.stocks = await db.getAllStocks();
    notify('stocks');
    return stock;
}

export async function removeStock(stockId) {
    await db.deleteStock(stockId);
    state.stocks = await db.getAllStocks();
    state.transactions = await db.getAllTransactions();
    state.holdings = calculateHoldings(state.transactions);
    await recalculateMetrics();
    notify('stocks');
    notify('transactions');
}

export function getStockById(id) {
    return state.stocks.find(s => s.id === id);
}

export function getStockBySymbol(symbol) {
    return state.stocks.find(s => s.symbol.toUpperCase() === symbol.toUpperCase());
}

// ============ Stock Transactions ============

export async function addTransaction(txData) {
    const transaction = await db.saveTransaction(txData);
    state.transactions = await db.getAllTransactions();
    state.holdings = calculateHoldings(state.transactions);

    // Get price for the stock if we don't have it
    const stock = getStockById(txData.stockId);
    if (stock && !state.prices.has(stock.symbol)) {
        const quote = await getQuote(stock.symbol);
        if (quote) {
            state.prices.set(stock.symbol, quote);
        }
    }

    await recalculateMetrics();
    notify('transactions');
    return transaction;
}

export async function updateTransaction(txData) {
    if (!txData.id) throw new Error('Transaction ID is required for update');

    const transaction = await db.saveTransaction(txData);
    state.transactions = await db.getAllTransactions();
    state.holdings = calculateHoldings(state.transactions);

    await recalculateMetrics();
    notify('transactions');
    return transaction;
}

export async function removeTransaction(id) {
    await db.deleteTransaction(id);
    state.transactions = await db.getAllTransactions();
    state.holdings = calculateHoldings(state.transactions);
    await recalculateMetrics();
    notify('transactions');
}

export function getTransactionsForStock(stockId) {
    return state.transactions.filter(t => t.stockId === stockId);
}

// ============ Cash Transactions ============

export async function addCashTransaction(data) {
    const transaction = await db.saveCashTransaction(data);
    state.cashTransactions = await db.getAllCashTransactions();
    await recalculateMetrics();
    notify('cashTransactions');
    return transaction;
}

export async function updateCashTransaction(data) {
    if (!data.id) throw new Error('Transaction ID is required for update');

    const transaction = await db.saveCashTransaction(data);
    state.cashTransactions = await db.getAllCashTransactions();
    await recalculateMetrics();
    notify('cashTransactions');
    return transaction;
}

export async function removeCashTransaction(id) {
    await db.deleteCashTransaction(id);
    state.cashTransactions = await db.getAllCashTransactions();
    await recalculateMetrics();
    notify('cashTransactions');
}

// ============ Helpers ============

/**
 * Get holding for a specific stock
 * @param {string} stockId 
 * @returns {object|null}
 */
export function getHolding(stockId) {
    return state.holdings.get(stockId) || null;
}

/**
 * Get all holdings with stock and price data
 * @returns {Array}
 */
export function getEnrichedHoldings() {
    const enriched = [];

    for (const [stockId, holding] of state.holdings) {
        const stock = getStockById(stockId);
        if (!stock) continue;

        const priceData = state.prices.get(stock.symbol);

        enriched.push({
            stock,
            holding,
            priceData,
            currentValue: priceData ? holding.shares * priceData.price : null,
            gain: priceData ? (holding.shares * priceData.price) - holding.costBasis : null,
            gainPercent: priceData && holding.costBasis > 0
                ? ((holding.shares * priceData.price - holding.costBasis) / holding.costBasis) * 100
                : null
        });
    }

    // Sort by current value descending
    return enriched.sort((a, b) => (b.currentValue || 0) - (a.currentValue || 0));
}

/**
 * Get price for a symbol
 * @param {string} symbol 
 * @returns {object|null}
 */
export function getPrice(symbol) {
    return state.prices.get(symbol.toUpperCase()) || null;
}

/**
 * Force a price refresh for a single symbol
 * @param {string} symbol 
 */
export async function refreshPrice(symbol) {
    const quote = await getQuote(symbol, false);
    if (quote) {
        state.prices.set(symbol.toUpperCase(), quote);
        await recalculateMetrics();
        notify('prices');
    }
    return quote;
}
