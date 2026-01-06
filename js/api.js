/**
 * StocksMD - Alpha Vantage API Service
 * Handles all external API calls with rate limiting and caching
 */

import { getCachedPrice, setCachedPrice, getCachedForexRate, setCachedForexRate, getSettings, getStockBySymbol } from './db.js';

const BASE_URL = 'https://www.alphavantage.co/query';

// Rate limiting - Alpha Vantage free tier: 5 calls/min, 500 calls/day
const RATE_LIMIT = {
    calls: [],
    maxPerMinute: 5,
    minInterval: 1000
};

let apiKey = null;

/**
 * Initialize API with key from settings
 */
export async function initAPI() {
    const settings = await getSettings();
    apiKey = settings.apiKey;
}

/**
 * Check if we can make an API call (rate limiting)
 * @returns {boolean}
 */
function canMakeCall() {
    const now = Date.now();
    // Remove calls older than 1 minute
    RATE_LIMIT.calls = RATE_LIMIT.calls.filter(time => now - time < 60000);
    return RATE_LIMIT.calls.length < RATE_LIMIT.maxPerMinute;
}

/**
 * Wait for rate limit if needed
 */
async function waitForRateLimit() {
    if (canMakeCall()) {
        const lastCall = RATE_LIMIT.calls[RATE_LIMIT.calls.length - 1] || 0;
        const timeSinceLastCall = Date.now() - lastCall;
        if (timeSinceLastCall < RATE_LIMIT.minInterval) {
            await new Promise(resolve =>
                setTimeout(resolve, RATE_LIMIT.minInterval - timeSinceLastCall)
            );
        }
        return;
    }

    // Wait until oldest call is more than 1 minute old
    const oldestCall = RATE_LIMIT.calls[0];
    const waitTime = 60000 - (Date.now() - oldestCall) + 1000;
    await new Promise(resolve => setTimeout(resolve, waitTime));
}

/**
 * Make an API call with rate limiting
 * @param {object} params 
 * @returns {Promise<object>}
 */
async function apiCall(params) {
    if (!apiKey) {
        throw new Error('API key is missing. Please set it in Settings.');
    }

    await waitForRateLimit();

    const url = new URL(BASE_URL);
    Object.keys(params).forEach(key => url.searchParams.append(key, params[key]));
    url.searchParams.append('apikey', apiKey);

    RATE_LIMIT.calls.push(Date.now());

    try {
        const response = await fetch(url.toString());
        if (!response.ok) {
            throw new Error(`HTTP error: ${response.status}`);
        }

        const data = await response.json();

        // Check for API errors
        if (data['Error Message']) {
            throw new Error(data['Error Message']);
        }
        if (data['Note']) {
            // Rate limit hit
            throw new Error('API rate limit reached. Please try again later.');
        }

        return data;
    } catch (error) {
        console.error('API call failed:', error);
        throw error;
    }
}

/**
 * Search for stocks by keyword
 * @param {string} keywords 
 * @returns {Promise<Array<{symbol: string, name: string, type: string, region: string, currency: string}>>}
 */
export async function searchSymbols(keywords) {
    if (!keywords || keywords.length < 1) {
        return [];
    }

    try {
        const data = await apiCall({
            function: 'SYMBOL_SEARCH',
            keywords: keywords
        });

        const matches = data.bestMatches || [];
        return matches.map(match => ({
            symbol: match['1. symbol'],
            name: match['2. name'],
            type: match['3. type'],
            region: match['4. region'],
            marketOpen: match['5. marketOpen'],
            marketClose: match['6. marketClose'],
            timezone: match['7. timezone'],
            currency: match['8. currency'],
            matchScore: parseFloat(match['9. matchScore'])
        }));
    } catch (error) {
        console.error('Symbol search failed:', error);
        return [];
    }
}

/**
 * Check if a market is currently open
 * @param {string} timezone 
 * @param {string} openTime - HH:MM
 * @param {string} closeTime - HH:MM
 * @returns {boolean}
 */
export function isMarketOpen(timezone = 'America/New_York', openTime = '09:30', closeTime = '16:00') {
    try {
        const now = new Date();
        const localTimeStr = now.toLocaleString('en-US', { timeZone: timezone });
        const localDate = new Date(localTimeStr);

        const day = localDate.getDay();
        if (day === 0 || day === 6) return false; // Weekend

        const hours = localDate.getHours();
        const minutes = localDate.getMinutes();
        const currentTime = hours * 60 + minutes;

        const [openH, openM] = openTime.split(':').map(Number);
        const [closeH, closeM] = closeTime.split(':').map(Number);

        const openTotal = openH * 60 + openM;
        const closeTotal = closeH * 60 + closeM;

        return currentTime >= openTotal && currentTime <= closeTotal;
    } catch (e) {
        // Fallback to true if timezone is invalid or something fails
        return true;
    }
}

/**
 * Get the current quote for a symbol
 * @param {string} symbol 
 * @param {boolean} useCache 
 * @returns {Promise<{price: number, change: number, changePercent: number, previousClose: number} | null>}
 */
export async function getQuote(symbol, useCache = true, ignoreTTL = false) {
    symbol = symbol.toUpperCase();

    // Check cache first
    const cached = await getCachedPrice(symbol, ignoreTTL);

    if (useCache && cached) {
        // Market awareness: If market is closed, don't refresh even if TTL expired
        // because the price won't have changed anyway.
        const stock = await getStockBySymbol(symbol);
        if (stock) {
            const open = isMarketOpen(stock.timezone, stock.marketOpen, stock.marketClose);
            if (!open) {
                return {
                    ...cached,
                    fromCache: true,
                    marketClosed: true
                };
            }
        }

        return {
            price: cached.price,
            change: cached.change,
            changePercent: cached.changePercent,
            previousClose: cached.previousClose,
            fromCache: true
        };
    }

    try {
        const data = await apiCall({
            function: 'GLOBAL_QUOTE',
            symbol: symbol
        });

        const quote = data['Global Quote'];
        if (!quote || !quote['05. price']) {
            return null;
        }

        const priceData = {
            price: parseFloat(quote['05. price']),
            change: parseFloat(quote['09. change']),
            changePercent: parseFloat(quote['10. change percent']?.replace('%', '') || 0),
            previousClose: parseFloat(quote['08. previous close']),
            fromCache: false
        };

        // Cache the result
        await setCachedPrice(symbol, priceData);

        return priceData;
    } catch (error) {
        console.error(`Failed to get quote for ${symbol}:`, error);

        // Try to return stale cache if available
        const staleCache = await getCachedPrice(symbol);
        if (staleCache) {
            return {
                ...staleCache,
                fromCache: true,
                stale: true
            };
        }

        return null;
    }
}

/**
 * Get quotes for multiple symbols
 * @param {string[]} symbols 
 * @returns {Promise<Map<string, object>>}
 */
export async function getMultipleQuotes(symbols, useCache = true) {
    const results = new Map();

    for (const symbol of symbols) {
        const quote = await getQuote(symbol, useCache);
        if (quote) {
            results.set(symbol.toUpperCase(), quote);
        }
    }

    return results;
}

/**
 * Get forex exchange rate
 * @param {string} fromCurrency 
 * @param {string} toCurrency 
 * @param {boolean} useCache 
 * @returns {Promise<number | null>}
 */
export async function getForexRate(fromCurrency, toCurrency, useCache = true, ignoreTTL = false) {
    fromCurrency = fromCurrency.toUpperCase();
    toCurrency = toCurrency.toUpperCase();

    // Same currency = rate of 1
    if (fromCurrency === toCurrency) {
        return 1;
    }

    // Check cache first
    if (useCache) {
        const cached = await getCachedForexRate(fromCurrency, toCurrency, ignoreTTL);
        if (cached !== null) {
            return cached;
        }
    }

    try {
        const data = await apiCall({
            function: 'CURRENCY_EXCHANGE_RATE',
            from_currency: fromCurrency,
            to_currency: toCurrency
        });

        const rateData = data['Realtime Currency Exchange Rate'];
        if (!rateData || !rateData['5. Exchange Rate']) {
            return null;
        }

        const rate = parseFloat(rateData['5. Exchange Rate']);

        // Cache the result
        await setCachedForexRate(fromCurrency, toCurrency, rate);

        return rate;
    } catch (error) {
        console.error(`Failed to get forex rate for ${fromCurrency}/${toCurrency}:`, error);
        return null;
    }
}

/**
 * Get company overview (for additional stock info)
 * @param {string} symbol 
 * @returns {Promise<object | null>}
 */
export async function getCompanyOverview(symbol) {
    try {
        const data = await apiCall({
            function: 'OVERVIEW',
            symbol: symbol.toUpperCase()
        });

        if (!data || !data.Symbol) {
            return null;
        }

        return {
            symbol: data.Symbol,
            name: data.Name,
            description: data.Description,
            exchange: data.Exchange,
            currency: data.Currency,
            country: data.Country,
            sector: data.Sector,
            industry: data.Industry,
            marketCap: parseFloat(data.MarketCapitalization) || 0,
            peRatio: parseFloat(data.PERatio) || 0,
            dividendYield: parseFloat(data.DividendYield) || 0,
            eps: parseFloat(data.EPS) || 0,
            week52High: parseFloat(data['52WeekHigh']) || 0,
            week52Low: parseFloat(data['52WeekLow']) || 0
        };
    } catch (error) {
        console.error(`Failed to get company overview for ${symbol}:`, error);
        return null;
    }
}

/**
 * Check API key validity
 * @returns {Promise<boolean>}
 */
export async function validateApiKey() {
    try {
        const data = await apiCall({
            function: 'GLOBAL_QUOTE',
            symbol: 'IBM'
        });
        return !data['Error Message'];
    } catch {
        return false;
    }
}

// Common currency codes for dropdown
export const CURRENCIES = [
    { code: 'USD', name: 'US Dollar', symbol: '$' },
    { code: 'EUR', name: 'Euro', symbol: '€' },
    { code: 'GBP', name: 'British Pound', symbol: '£' },
    { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
    { code: 'PHP', name: 'Philippine Peso', symbol: '₱' },
    { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
    { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
    { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
    { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' },
    { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$' },
    { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
    { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
    { code: 'KRW', name: 'South Korean Won', symbol: '₩' },
    { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$' },
    { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
    { code: 'THB', name: 'Thai Baht', symbol: '฿' },
    { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM' },
    { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp' },
    { code: 'VND', name: 'Vietnamese Dong', symbol: '₫' },
    { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$' }
];

/**
 * Get currency info by code
 * @param {string} code 
 * @returns {object | undefined}
 */
export function getCurrencyInfo(code) {
    return CURRENCIES.find(c => c.code === code.toUpperCase());
}
