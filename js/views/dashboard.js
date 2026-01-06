/**
 * StocksMD - Dashboard View
 * Portfolio overview with summary cards and allocation chart
 */

import { getState, subscribe, refreshPrices, getEnrichedHoldings } from '../state.js';
import { formatCurrency, formatPercent, getGainClass, escapeHtml } from '../utils.js';
import { navigate } from '../app.js';

export async function renderDashboard() {
    const state = getState();
    const { settings, portfolioMetrics, stocks } = state;
    const displayCurrency = settings?.displayCurrency || 'USD';
    const holdings = getEnrichedHoldings();

    // Default metrics if loading or null
    const metrics = portfolioMetrics || {
        totalValue: 0, totalStockValue: 0, totalCashValue: 0,
        totalSourceDeposited: 0, totalGain: 0, totalGainPercent: 0,
        totalDayChange: 0, dayChangePercent: 0, cashBalances: new Map()
    };

    // If no stocks and no cash transactions, show empty state
    // But ONLY if we are actually initialized (i.e. we've checked the DB)
    if (state.initialized && stocks.length === 0 && (!state.cashTransactions || state.cashTransactions.length === 0)) {
        return renderEmptyState();
    }

    return `
        <!-- Portfolio Summary Card -->
        <div id="summaryContainer">
            ${renderSummaryCard(metrics, displayCurrency)}
        </div>

        <!-- Stats Grid -->
        <div class="section-header">
            <h2 class="section-title">Portfolio Performance</h2>
        </div>
        <div id="statsContainer">
            ${renderStatsGrid(metrics, displayCurrency)}
        </div>

        <!-- Cash Balances Section -->
        <div class="section-header">
            <h2 class="section-title">Available Cash</h2>
        </div>
        <div id="cashContainer">
            ${renderCashBalances(metrics.cashBalances)}
        </div>
        
        <!-- Holdings Section -->
        <div class="section-header">
            <h2 class="section-title">Positions</h2>
            <a href="#/portfolio" class="section-action">View All</a>
        </div>
        
        <div class="holdings-list" id="holdingsList">
            ${renderHoldingsList(holdings, displayCurrency)}
        </div>
        
        <!-- Refresh Button -->
        <button class="btn btn-secondary btn-block mt-4" id="refreshPricesBtn">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="23 4 23 10 17 10"/>
                <polyline points="1 20 1 14 7 14"/>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            Refresh Prices
        </button>
    `;
}

function renderCashBalances(balances) {
    if (balances.size === 0) {
        return `
            <div class="card p-4 text-center text-muted mb-6">
                No cash available.
            </div>
        `;
    }

    let html = '<div class="stats-grid mb-6">';
    for (const [currency, amount] of balances) {
        html += `
            <div class="card stat-card">
                <div class="stat-label">${currency} Balance</div>
                <div class="stat-value ${amount < 0 ? 'text-danger' : ''}">
                    ${formatCurrency(amount, currency)}
                </div>
            </div>
        `;
    }
    html += '</div>';
    return html;
}

function renderEmptyState() {
    return `
        <div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
                <path d="M22 12A10 10 0 0 0 12 2v10z" />
            </svg>
            <h3>Portfolio Overview</h3>
            <p>Your portfolio performance will appear here.</p>
            <div class="flex flex-col gap-3 w-full" style="max-width: 250px;">
                <a href="#/add" class="btn btn-primary justify-center">Add Stock</a>
                <a href="#/cash" class="btn btn-secondary justify-center">Record Deposit</a>
            </div>
        </div>
    `;
}

function renderSummaryCard(metrics, displayCurrency) {
    return `
        <div class="summary-card card">
            <div class="label">Portfolio Value</div>
            <div class="value">${formatCurrency(metrics.totalValue, displayCurrency)}</div>
            <div class="change ${getGainClass(metrics.totalGain)}">
                <span style="font-weight: 500;">
                    ${metrics.totalGain >= 0 ? '+' : ''}${formatCurrency(metrics.totalGain, displayCurrency, { compact: true })}
                </span>
                <span style="opacity: 0.8;">
                    (${formatPercent(metrics.totalGainPercent)}) all time
                </span>
            </div>
        </div>
    `;
}

function renderStatsGrid(metrics, displayCurrency) {
    return `
        <div class="stats-grid mb-6">
            <div class="card stat-card">
                <div class="stat-label">Day Change</div>
                <div class="stat-value ${getGainClass(metrics.totalDayChange)}">
                    ${formatCurrency(metrics.totalDayChange, displayCurrency, { showSign: true, compact: true })}
                    <span class="text-xs" style="font-weight: 400; opacity: 0.8;">
                        (${formatPercent(metrics.dayChangePercent)})
                    </span>
                </div>
            </div>
            <div class="card stat-card">
                <div class="stat-label">All Time Gain</div>
                <div class="stat-value ${getGainClass(metrics.totalGain)}">
                    ${formatCurrency(metrics.totalGain, displayCurrency, { showSign: true, compact: true })}
                    <span class="text-xs" style="font-weight: 400; opacity: 0.8;">
                        (${formatPercent(metrics.totalGainPercent)})
                    </span>
                </div>
            </div>
            <div class="card stat-card">
                <div class="stat-label">Stock Equity</div>
                <div class="stat-value">
                    ${formatCurrency(metrics.totalStockValue, displayCurrency, { compact: true })}
                </div>
            </div>
            <div class="card stat-card">
                <div class="stat-label">Total Deposits</div>
                <div class="stat-value">
                    ${formatCurrency(metrics.totalSourceDeposited, displayCurrency, { compact: true })}
                </div>
            </div>
        </div>
    `;
}

function renderHoldingsList(holdings, displayCurrency) {
    if (holdings.length === 0) {
        return '<p class="text-center text-muted">No holdings to display</p>';
    }

    return holdings.map(({ stock, holding, priceData, currentValue, gain, gainPercent }) => {
        const hasPrice = priceData !== null;

        // Show item in NATIVE currency, but we might want to hint at value
        // User asked: "Individual stocks should stay their original currency"
        // But dashboard is summary, so let's show value in Display Currency for consistency in the dashboard list
        // Or should we honor the rule everywhere?
        // "When changing global currency via settings, individual stocks should stay their original currency."
        // Let's show Native Currency here.

        return `
            <div class="card stock-card card-clickable" data-stock-id="${stock.id}">
                <div class="stock-icon">${escapeHtml(stock.symbol.substring(0, 2))}</div>
                <div class="stock-info">
                    <div class="stock-symbol">${escapeHtml(stock.symbol)}</div>
                    <div class="stock-name">${holding.shares} ${holding.shares === 1 ? 'share' : 'shares'}</div>
                </div>
                <div class="stock-values">
                    <div class="stock-price">
                        ${hasPrice ? formatCurrency(currentValue, stock.currency) : '-'}
                    </div>
                    <div class="stock-change ${hasPrice ? getGainClass(gain) : ''}">
                        ${hasPrice ? formatPercent(gainPercent) : 'Loading...'}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// Event handlers
document.addEventListener('viewRendered', (e) => {
    if (e.detail.route !== '/') return;

    const updateUI = () => {
        const state = getState();
        const { settings, portfolioMetrics } = state;
        const displayCurrency = settings?.displayCurrency || 'USD';
        const holdings = getEnrichedHoldings();

        const metrics = portfolioMetrics || {
            totalValue: 0, totalStockValue: 0, totalCashValue: 0,
            totalSourceDeposited: 0, totalGain: 0, totalGainPercent: 0,
            totalDayChange: 0, dayChangePercent: 0, cashBalances: new Map()
        };

        // Granular DOM updates
        const summary = document.getElementById('summaryContainer');
        const stats = document.getElementById('statsContainer');
        const cash = document.getElementById('cashContainer');
        const list = document.getElementById('holdingsList');

        if (summary) summary.innerHTML = renderSummaryCard(metrics, displayCurrency);
        if (stats) stats.innerHTML = renderStatsGrid(metrics, displayCurrency);
        if (cash) cash.innerHTML = renderCashBalances(metrics.cashBalances);
        if (list) list.innerHTML = renderHoldingsList(holdings, displayCurrency);
    };

    // Granular subscriptions
    const unsubPrice = subscribe('prices', updateUI);
    const unsubMetrics = subscribe('portfolioMetrics', updateUI);
    const unsubSettings = subscribe('settings', updateUI);
    const unsubLoading = subscribe('loading', updateUI);

    // Immediate update to catch current state if we just subscribed
    updateUI();

    // Clean up on view change
    const cleanup = (ev) => {
        if (ev.detail.route !== '/') {
            unsubPrice();
            unsubMetrics();
            unsubSettings();
            unsubLoading();
            document.removeEventListener('viewRendered', cleanup);
        }
    };
    document.addEventListener('viewRendered', cleanup);

    // Refresh button
    const refreshBtn = document.getElementById('refreshPricesBtn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', async () => {
            refreshBtn.disabled = true;
            refreshBtn.innerHTML = `
                <div class="spinner" style="width: 20px; height: 20px; border-width: 2px;"></div>
                Refreshing...
            `;

            try {
                // Don't await the entire sequential loop to keep UI unblocked,
                // but we await it here just to know when the button can be re-enabled.
                // However, let's make it more resilient.
                refreshPrices().finally(() => {
                    refreshBtn.disabled = false;
                    refreshBtn.innerHTML = `
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="23 4 23 10 17 10"/>
                            <polyline points="1 20 1 14 7 14"/>
                            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
                        </svg>
                        Refresh Prices
                    `;
                });
            } catch (error) {
                console.error('Failed to refresh prices:', error);
                refreshBtn.disabled = false;
            }
        });
    }

    // Stock card clicks
    const holdingsList = document.getElementById('holdingsList');
    if (holdingsList) {
        holdingsList.addEventListener('click', (e) => {
            const card = e.target.closest('.stock-card');
            if (card) {
                const stockId = card.dataset.stockId;
                navigate(`/stock/${stockId}`);
            }
        });
    }
});
