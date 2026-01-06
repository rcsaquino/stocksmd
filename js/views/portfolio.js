/**
 * StocksMD - Portfolio View
 * Full holdings list with cleaner design
 */

import { getState, getEnrichedHoldings, subscribe } from '../state.js';
import { formatCurrency, formatPercent, getGainClass, formatNumber, escapeHtml } from '../utils.js';
import { navigate } from '../app.js';

export async function renderPortfolio() {
    const state = getState();
    const holdings = getEnrichedHoldings();

    if (holdings.length === 0) {
        return renderEmptyState();
    }

    // Sort logic could go here (Value, Name, Daily Change, etc.)
    // Default is Value (descending) from getEnrichedHoldings

    return `
        <div class="section-header">
            <h2 class="section-title">Your Holdings</h2>
            <div class="text-sm text-muted">${holdings.length} ${holdings.length === 1 ? 'stock' : 'stocks'}</div>
        </div>
        
        <div class="holdings-list-modern" id="holdingsList">
            ${holdings.map(data => renderHoldingItem(data)).join('')}
        </div>
    `;
}

function renderEmptyState() {
    return `
        <div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
            </svg>
            <h3>No holdings</h3>
            <p>Add stocks to see your portfolio here</p>
            <a href="#/add" class="btn btn-primary">Add Stock</a>
        </div>
    `;
}

function renderHoldingItem({ stock, holding, priceData, currentValue, gain, gainPercent }) {
    const hasPrice = priceData !== null;
    const avgCost = holding.shares > 0 ? holding.costBasis / holding.shares : 0;

    // "Holdings tab looks ugly" - Improvements:
    // 1. Cleaner typography
    // 2. Better hierarchy
    // 3. Compact but detailed
    // 4. Subtle background for card

    return `
        <div class="stock-item-row card-clickable" data-stock-id="${stock.id}">
            <div class="row-header">
                <div class="flex items-center gap-3">
                    <div class="stock-logo-sm">${escapeHtml(stock.symbol.substring(0, 2))}</div>
                    <div>
                        <div class="stock-symbol-bold">${escapeHtml(stock.symbol)}</div>
                        <div class="stock-name-sm">${escapeHtml(stock.name)}</div>
                    </div>
                </div>
                <div class="text-right">
                    <div class="stock-price-lg">
                        ${hasPrice ? formatCurrency(priceData.price, stock.currency) : '-'}
                    </div>
                    <div class="stock-change-sm ${hasPrice ? getGainClass(priceData.change) : ''}">
                        ${hasPrice ? `${formatCurrency(priceData.change, stock.currency, { showSign: true })} (${formatPercent(priceData.changePercent)})` : 'Loading...'}
                    </div>
                </div>
            </div>
            
            <div class="row-details">
                <div class="detail-col">
                    <div class="label-xs">Your Position</div>
                    <div class="value-md">${formatNumber(holding.shares, 4)} ${holding.shares === 1 ? 'share' : 'shares'}</div>
                    <div class="sub-value">Avg ${formatCurrency(avgCost, stock.currency)}</div>
                </div>
                <div class="detail-col text-right">
                    <div class="label-xs">Market Value</div>
                    <div class="value-md">${formatCurrency(currentValue, stock.currency)}</div>
                    <div class="sub-value ${getGainClass(gain)}">
                        ${formatCurrency(gain, stock.currency, { showSign: true })} (${formatPercent(gainPercent)})
                    </div>
                </div>
            </div>
        </div>
    `;
}

// Add styles via JS injection or we'll update styles.css?
// Let's rely on classes we'll add to styles.css or reuse existing utility classes where possible.
// I will add some inline styles or simple classes here for "stock-item-row".
// Ideally I should update styles.css, but I can use utility-like classes.

// Event handlers
document.addEventListener('viewRendered', (e) => {
    if (e.detail.route !== '/portfolio') return;

    const updateUI = () => {
        const holdings = getEnrichedHoldings();
        const list = document.getElementById('holdingsList');
        if (list) {
            list.innerHTML = holdings.map(data => renderHoldingItem(data)).join('');
        }
    };

    const unsubPrice = subscribe('prices', updateUI);
    const unsubMetrics = subscribe('portfolioMetrics', updateUI);

    const cleanup = (ev) => {
        if (ev.detail.route !== '/portfolio') {
            unsubPrice();
            unsubMetrics();
            document.removeEventListener('viewRendered', cleanup);
        }
    };
    document.addEventListener('viewRendered', cleanup);

    const holdingsList = document.getElementById('holdingsList');
    if (holdingsList) {
        holdingsList.addEventListener('click', (e) => {
            const card = e.target.closest('.stock-item-row');
            if (card) {
                const stockId = card.dataset.stockId;
                navigate(`/stock/${stockId}`);
            }
        });
    }
});
