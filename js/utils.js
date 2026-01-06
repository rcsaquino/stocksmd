/**
 * StocksMD - Utility Functions
 * Formatting, calculations, and helpers
 */

import { getCurrencyInfo } from './api.js';

/**
 * Format a number as currency
 * @param {number} amount 
 * @param {string} currency 
 * @param {object} options
 * @returns {string}
 */
export function formatCurrency(amount, currency = 'USD', options = {}) {
    const { compact = false, showSign = false } = options;

    if (amount === null || amount === undefined || isNaN(amount)) {
        return '-';
    }

    const sign = showSign && amount > 0 ? '+' : '';

    try {
        const formatter = new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: currency,
            minimumFractionDigits: compact && Math.abs(amount) >= 1000 ? 0 : 2,
            maximumFractionDigits: 2,
            notation: compact && Math.abs(amount) >= 1000000 ? 'compact' : 'standard'
        });

        return sign + formatter.format(amount);
    } catch {
        // Fallback for unsupported currencies
        const currencyInfo = getCurrencyInfo(currency);
        const symbol = currencyInfo?.symbol || currency;
        return sign + symbol + formatNumber(amount, 2);
    }
}

/**
 * Format a number with commas and decimals
 * @param {number} num 
 * @param {number} decimals 
 * @returns {string}
 */
export function formatNumber(num, decimals = 2) {
    if (num === null || num === undefined || isNaN(num)) {
        return '-';
    }

    return new Intl.NumberFormat('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    }).format(num);
}

/**
 * Format a percentage
 * @param {number} value 
 * @param {object} options
 * @returns {string}
 */
export function formatPercent(value, options = {}) {
    const { showSign = true, decimals = 2 } = options;

    if (value === null || value === undefined || isNaN(value)) {
        return '-';
    }

    const sign = showSign && value > 0 ? '+' : '';
    return sign + formatNumber(value, decimals) + '%';
}

/**
 * Format a date for display
 * @param {string|Date} date 
 * @param {string} format - 'short', 'medium', 'long'
 * @returns {string}
 */
export function formatDate(date, format = 'medium') {
    if (!date) return '-';

    const d = new Date(date);
    if (isNaN(d.getTime())) return '-';

    const options = {
        short: { month: 'short', day: 'numeric' },
        medium: { year: 'numeric', month: 'short', day: 'numeric' },
        long: { year: 'numeric', month: 'long', day: 'numeric' }
    };

    return new Intl.DateTimeFormat('en-US', options[format]).format(d);
}

/**
 * Format relative time (e.g., "2 hours ago")
 * @param {string|Date} date 
 * @returns {string}
 */
export function formatRelativeTime(date) {
    if (!date) return '-';

    const d = new Date(date);
    if (isNaN(d.getTime())) return '-';

    const now = new Date();
    const diffMs = now - d;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    return formatDate(date, 'short');
}

/**
 * Parse a currency string to number
 * @param {string} str 
 * @returns {number}
 */
export function parseCurrency(str) {
    if (typeof str === 'number') return str;
    if (!str) return 0;

    // Remove currency symbols and commas
    const cleaned = str.toString().replace(/[^0-9.-]/g, '');
    return parseFloat(cleaned) || 0;
}

/**
 * Get gain/loss class name
 * @param {number} value 
 * @returns {string}
 */
export function getGainClass(value) {
    if (value > 0) return 'positive';
    if (value < 0) return 'negative';
    return '';
}

/**
 * Generate stock icon initials
 * @param {string} symbol 
 * @returns {string}
 */
export function getStockInitials(symbol) {
    if (!symbol) return '?';
    return symbol.substring(0, 2).toUpperCase();
}

/**
 * Debounce function
 * @param {Function} func 
 * @param {number} wait 
 * @returns {Function}
 */
export function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

/**
 * Calculate portfolio holdings from transactions
 * @param {Array} transactions 
 * @returns {Map<string, {shares: number, costBasis: number, totalFees: number}>}
 */
export function calculateHoldings(transactions) {
    const holdings = new Map();

    // Sort transactions by date (and time if available) to ensure splits are applied correctly
    const sortedTransactions = [...transactions].sort((a, b) => new Date(a.date) - new Date(b.date));

    for (const tx of sortedTransactions) {
        if (!holdings.has(tx.stockId)) {
            holdings.set(tx.stockId, {
                shares: 0,
                costBasis: 0,
                totalFees: 0
            });
        }

        const holding = holdings.get(tx.stockId);

        if (tx.type === 'BUY' && !isNaN(tx.shares) && !isNaN(tx.pricePerShare)) {
            holding.shares += tx.shares;
            holding.costBasis += tx.shares * tx.pricePerShare;
        } else if (tx.type === 'SELL' && !isNaN(tx.shares)) {
            // For sells, reduce shares and proportionally reduce cost basis
            const avgCost = holding.shares > 0 ? holding.costBasis / holding.shares : 0;
            holding.shares -= tx.shares;
            holding.costBasis -= tx.shares * avgCost;
        } else if (tx.type === 'SPLIT' && tx.ratio && !isNaN(tx.ratio)) {
            // tx.ratio is the split ratio (e.g., 2 for a 2-for-1 split)
            // shares are multiplied, cost basis remains the same
            holding.shares *= tx.ratio;
        }

        holding.totalFees += tx.fees || 0;
    }

    // Remove holdings with 0 or negative shares
    for (const [stockId, holding] of holdings) {
        if (holding.shares <= 0.000001) {
            holdings.delete(stockId);
        }
    }

    return holdings;
}

/**
 * Calculate portfolio metrics including cash balance
 * @param {Map} holdings - Holdings map
 * @param {Map} prices - Price map (symbol -> price data)
 * @param {Array} stocks - Stock objects
 * @param {Array} cashTransactions - Cash transactions
 * @param {Array} transactions - All transactions
 * @param {string} displayCurrency - Currency to display in
 * @param {Function} getRate - Function to get conversion rate
 * @returns {object}
 */
export async function calculatePortfolioMetrics(holdings, prices, stocks, cashTransactions, transactions, displayCurrency, getRate) {
    let totalStockValue = 0;
    let totalDayChange = 0;

    const stockMap = new Map(stocks.map(s => [s.id, s]));

    // 1. Calculate Stock Value
    for (const [stockId, holding] of holdings) {
        const stock = stockMap.get(stockId);
        if (!stock) continue;

        const priceData = prices.get(stock.symbol);
        if (!priceData) continue;

        const rate = await getRate(stock.currency, displayCurrency);
        totalStockValue += holding.shares * priceData.price * rate;
        totalDayChange += holding.shares * priceData.change * rate;
    }

    // 2. Calculate Cash Balances per Currency
    const cashBalances = new Map();
    const touchedCurrencies = new Set();

    // Add cash transactions
    for (const tx of cashTransactions) {
        const toCur = tx.toCurrency;
        const fromCur = tx.fromCurrency || tx.toCurrency;
        const amount = tx.toAmount || 0;
        const fromAmount = tx.fromAmount || 0;
        const fees = tx.fees || 0;
        const type = tx.type || 'DEPOSIT';

        if (amount !== 0) touchedCurrencies.add(toCur);
        if (fromAmount !== 0 || fees !== 0) touchedCurrencies.add(fromCur);

        // Handle primary transaction amount
        if (type === 'DEPOSIT' || type === 'INCOME') {
            // Add to target currency
            cashBalances.set(toCur, (cashBalances.get(toCur) || 0) + amount);
        } else if (type === 'WITHDRAWAL' || type === 'FEE') {
            // Subtract from target currency
            cashBalances.set(toCur, (cashBalances.get(toCur) || 0) - amount);
        }

        // Always subtract fees from the source currency (usually where the fee is charged)
        if (fees !== 0) {
            cashBalances.set(fromCur, (cashBalances.get(fromCur) || 0) - fees);
        }
    }

    // Subtract buys / Add sells
    for (const tx of transactions) {
        const stock = stockMap.get(tx.stockId);
        if (!stock) continue;

        const cur = stock.currency;
        const total = tx.shares * tx.pricePerShare;

        if (total !== 0 || tx.fees !== 0) touchedCurrencies.add(cur);

        if (tx.type === 'BUY') {
            const cost = total + (tx.fees || 0);
            cashBalances.set(cur, (cashBalances.get(cur) || 0) - cost);
        } else if (tx.type === 'SELL') {
            const proceeds = total - (tx.fees || 0);
            cashBalances.set(cur, (cashBalances.get(cur) || 0) + proceeds);
        }
    }

    // Ensure all touched currencies are present in the map
    for (const cur of touchedCurrencies) {
        if (!cashBalances.has(cur)) {
            cashBalances.set(cur, 0);
        }
    }

    // 3. Convert Cash Balances to Display Currency
    let totalCashValue = 0;
    for (const [currency, amount] of cashBalances) {
        const rate = await getRate(currency, displayCurrency);
        totalCashValue += amount * rate;
    }

    // 4. Calculate Total Deposited (in Display Currency)
    let totalDeposited = 0;
    let totalSourceDeposited = 0;
    for (const tx of cashTransactions) {
        const type = tx.type || 'DEPOSIT';
        const rateTo = await getRate(tx.toCurrency, displayCurrency);
        const rateFrom = await getRate(tx.fromCurrency, displayCurrency);

        if (type === 'DEPOSIT') {
            totalDeposited += tx.toAmount * rateTo;
            totalSourceDeposited += tx.fromAmount * rateFrom;

            if (tx.fees) {
                totalDeposited += tx.fees * rateFrom;
                totalSourceDeposited += tx.fees * rateFrom;
            }
        } else if (type === 'WITHDRAWAL') {
            totalDeposited -= tx.toAmount * rateTo;
            totalSourceDeposited -= tx.fromAmount * rateFrom;

            if (tx.fees) {
                totalDeposited -= tx.fees * rateFrom;
                totalSourceDeposited -= tx.fees * rateFrom;
            }
        }
    }

    const totalValue = totalStockValue + totalCashValue;
    const totalGain = totalValue - totalDeposited;
    const totalGainPercent = totalDeposited > 0 ? (totalGain / totalDeposited) * 100 : 0;
    const dayChangePercent = totalStockValue > 0 ? (totalDayChange / totalStockValue) * 100 : 0;

    return {
        totalValue,
        totalStockValue,
        totalCashValue,
        totalDeposited,
        totalSourceDeposited,
        totalGain,
        totalGainPercent,
        totalDayChange,
        dayChangePercent,
        cashBalances
    };
}

/**
 * Get today's date in YYYY-MM-DD format
 * @returns {string}
 */
export function getTodayDate() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Simple HTML escaping for user input
 * @param {string} str 
 * @returns {string}
 */
export function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}
