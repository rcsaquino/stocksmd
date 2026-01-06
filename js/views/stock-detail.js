/**
 * StocksMD - Stock Detail View
 * Individual stock details and transactions
 */

import {
    getStockById,
    getHolding,
    getPrice,
    getTransactionsForStock,
    removeStock,
    addTransaction,
    refreshPrice,
    getState,
    subscribe
} from '../state.js';
import { formatCurrency, formatPercent, formatNumber, formatDate, getGainClass, getTodayDate, escapeHtml } from '../utils.js';
import { navigate, showToast, showModal, hideModal } from '../app.js';
import { showEditTransactionModal } from './transactions.js';

export async function renderStockDetail(params) {
    const stockId = params.id;
    const stock = getStockById(stockId);

    if (!stock) {
        return `
            <div class="empty-state">
                <h3>Stock not found</h3>
                <p>This stock doesn't exist in your portfolio</p>
                <a href="#/portfolio" class="btn btn-primary">Back to Portfolio</a>
            </div>
        `;
    }

    const holding = getHolding(stockId);
    const priceData = getPrice(stock.symbol);
    const transactions = getTransactionsForStock(stockId);

    const hasHolding = holding && holding.shares > 0;
    const currentValue = hasHolding && priceData ? holding.shares * priceData.price : 0;
    const gain = hasHolding && priceData ? currentValue - holding.costBasis : 0;
    const gainPercent = hasHolding && holding.costBasis > 0 ? (gain / holding.costBasis) * 100 : 0;
    const avgCost = hasHolding && holding.shares > 0 ? holding.costBasis / holding.shares : 0;

    return `
        <!-- Stock Header -->
        <div class="stock-header text-center mb-4">
            <div class="stock-icon" style="width: 64px; height: 64px; font-size: 1.5rem; margin: 0 auto 1rem;">
                ${escapeHtml(stock.symbol.substring(0, 2))}
            </div>
            <h2 style="font-size: var(--font-size-xl); margin-bottom: 0.25rem;">${escapeHtml(stock.symbol)}</h2>
            <p class="text-muted">${escapeHtml(stock.name)}</p>
            <p class="text-muted" style="font-size: 0.75rem;">
                ${stock.exchange || 'Unknown Exchange'} • ${stock.currency}
            </p>
        </div>
        
        <!-- Current Price -->
        <div id="priceContainer">
            ${renderPriceCard(stock, priceData)}
        </div>
        
        <div id="positionContainer">
            ${hasHolding ? renderPositionStats(stock, holding, priceData) : `
                <div class="card mb-4 text-center">
                    <p class="text-muted">No shares held</p>
                </div>
            `}
        </div>
        
        <!-- Action Buttons -->
        <div class="flex gap-2 mb-4">
            <button class="btn btn-success flex-1" id="buyBtn">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="12" y1="5" x2="12" y2="19"/>
                    <line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Buy
            </button>
            <button class="btn btn-danger flex-1" id="sellBtn" ${!hasHolding ? 'disabled' : ''}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Sell
            </button>
            <button class="btn btn-secondary flex-1" id="splitBtn" ${!hasHolding ? 'disabled' : ''}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 2v10M12 12l-4-4M12 12l4-4M12 22v-10M12 12l4 4M12 12l-4 4"/>
                </svg>
                Split
            </button>
        </div>
        
        <!-- Transactions -->
        <div class="section-header">
            <h3 class="section-title">Transactions</h3>
        </div>
        
        <div id="stockTransactions">
            ${transactions.length > 0 ? renderTransactionsList(transactions, stock) : `
                <p class="text-muted text-center">No transactions yet</p>
            `}
        </div>
        
        <!-- Delete Stock -->
        <button class="btn btn-ghost btn-block mt-4" id="deleteStockBtn" style="color: var(--color-danger);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
            Remove Stock
        </button>
    `;
}

function renderTransactionsList(transactions, stock) {
    // Sort transactions by date descending for the list display
    const sorted = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date));

    return sorted.map(tx => {
        if (tx.type === 'SPLIT') {
            return `
                <div class="card list-item mb-2 card-clickable" data-tx-id="${tx.id}">
                    <div class="list-icon" style="background: var(--color-bg-tertiary); color: var(--color-accent);">
                        S
                    </div>
                    <div class="list-content">
                        <div class="list-title">Stock Split ${escapeHtml(tx.ratio.toString())}:1</div>
                        <div class="list-subtitle">Adjustment</div>
                    </div>
                    <div class="list-value text-muted">
                        ${formatDate(tx.date, 'short')}
                    </div>
                </div>
            `;
        }

        const isBuy = tx.type === 'BUY';
        return `
            <div class="card list-item mb-2 card-clickable" data-tx-id="${tx.id}">
                <div class="list-icon" style="background: ${isBuy ? 'var(--color-success-bg)' : 'var(--color-danger-bg)'}; color: ${isBuy ? 'var(--color-success)' : 'var(--color-danger)'};">
                    ${isBuy ? '+' : '-'}
                </div>
                <div class="list-content">
                    <div class="list-title">${tx.type} ${formatNumber(tx.shares, 4)} ${tx.shares === 1 ? 'share' : 'shares'}</div>
                    <div class="list-subtitle">
                        @ ${formatCurrency(tx.pricePerShare, stock.currency)}
                        ${tx.fees > 0 ? ` • ${formatCurrency(tx.fees, stock.currency)} fees` : ''}
                    </div>
                </div>
                <div class="list-value text-muted">
                    ${formatDate(tx.date, 'short')}
                </div>
            </div>
        `;
    }).join('');
}

function renderPriceCard(stock, priceData) {
    return `
        <div class="card mb-4 text-center">
            <div class="text-muted" style="font-size: 0.875rem;">Current Price</div>
            <div class="amount-large" style="margin: 0.5rem 0;">
                ${priceData ? formatCurrency(priceData.price, stock.currency) : 'Loading...'}
            </div>
            ${priceData ? `
                <div class="${getGainClass(priceData.change)}">
                    ${formatCurrency(priceData.change, stock.currency, { showSign: true })}
                    (${formatPercent(priceData.changePercent)}) today
                </div>
            ` : ''}
            <button class="btn btn-ghost mt-2" id="refreshPriceBtn" style="font-size: 0.875rem;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="23 4 23 10 17 10"/>
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                </svg>
                Refresh
            </button>
        </div>
    `;
}

function renderPositionStats(stock, holding, priceData) {
    const hasHolding = holding && holding.shares > 0;
    const currentValue = hasHolding && priceData ? holding.shares * priceData.price : 0;
    const gain = hasHolding && priceData ? currentValue - holding.costBasis : 0;
    const gainPercent = hasHolding && holding.costBasis > 0 ? (gain / holding.costBasis) * 100 : 0;
    const avgCost = hasHolding && holding.shares > 0 ? holding.costBasis / holding.shares : 0;

    return `
        <div class="section-header">
            <h3 class="section-title">Your Position</h3>
        </div>
        
        <div class="stats-grid mb-4">
            <div class="card stat-card">
                <div class="stat-label">Shares</div>
                <div class="stat-value">${formatNumber(holding.shares, 4)}</div>
            </div>
            <div class="card stat-card">
                <div class="stat-label">Value</div>
                <div class="stat-value">${formatCurrency(currentValue, stock.currency)}</div>
            </div>
            <div class="card stat-card">
                <div class="stat-label">Avg Cost</div>
                <div class="stat-value">${formatCurrency(avgCost, stock.currency)}</div>
            </div>
            <div class="card stat-card">
                <div class="stat-label">Gain/Loss</div>
                <div class="stat-value ${getGainClass(gain)}">
                    ${formatPercent(gainPercent)}
                </div>
            </div>
        </div>
        
        <div class="card mb-4">
            <div class="flex justify-between mb-2">
                <span class="text-muted">Cost Basis</span>
                <span>${formatCurrency(holding.costBasis, stock.currency)}</span>
            </div>
            <div class="flex justify-between mb-2">
                <span class="text-muted">Current Value</span>
                <span>${formatCurrency(currentValue, stock.currency)}</span>
            </div>
            <div class="flex justify-between mb-2">
                <span class="text-muted">Total Fees</span>
                <span>${formatCurrency(holding.totalFees || 0, stock.currency)}</span>
            </div>
            <div class="flex justify-between" style="font-weight: 600;">
                <span>Net Gain/Loss</span>
                <span class="${getGainClass(gain - (holding.totalFees || 0))}">
                    ${formatCurrency(gain - (holding.totalFees || 0), stock.currency, { showSign: true })}
                </span>
            </div>
        </div>
    `;
}

function showTransactionModal(stock, type) {
    const holding = getHolding(stock.id);
    const maxShares = type === 'SELL' && holding ? holding.shares : Infinity;

    const content = `
        <div class="modal-header">
            <h2 class="modal-title">${type === 'BUY' ? 'Buy' : 'Sell'} ${stock.symbol}</h2>
            <button class="btn-icon" onclick="closeModal(null)">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        </div>
        
        <form id="transactionForm">
            <input type="hidden" name="type" value="${type}">
            
            <div class="form-group">
                <label class="form-label">Number of Shares</label>
                <input type="number" name="shares" id="sharesInput" class="form-input" placeholder="0" step="any" min="0" 
                    ${type === 'SELL' ? `max="${maxShares}"` : ''} required>
                ${type === 'SELL' && holding ? `<p class="form-hint">Available: ${formatNumber(holding.shares, 4)} ${holding.shares === 1 ? 'share' : 'shares'}</p>` : ''}
            </div>

            <div class="form-group">
                <label class="form-label">Input Mode</label>
                <div class="tabs tabs-sm">
                    <button type="button" class="tab active" data-mode="price">Price per Share</button>
                    <button type="button" class="tab" data-mode="total">Total Amount</button>
                </div>
            </div>
            
            <div class="form-group" id="priceInputGroup">
                <label class="form-label">Price per Share (${stock.currency})</label>
                <input type="number" name="pricePerShare" id="priceInput" class="form-input" placeholder="0.00" step="any" min="0">
            </div>

            <div class="form-group hidden" id="totalInputGroup">
                <label class="form-label">Total Amount (${stock.currency})</label>
                <input type="number" id="totalInput" class="form-input" placeholder="0.00" step="any" min="0">
                <p class="form-hint">Excluding fees</p>
            </div>
            
            <div class="form-group">
                <label class="form-label">Broker Fees (${stock.currency})</label>
                <input type="number" name="fees" class="form-input" placeholder="0.00" step="any" min="0" value="0">
            </div>
            
            <div class="form-group">
                <label class="form-label">Date</label>
                <input type="date" name="date" class="form-input" value="${getTodayDate()}" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">Notes (optional)</label>
                <input type="text" name="notes" class="form-input" placeholder="Optional notes">
            </div>
            
            <button type="submit" class="btn ${type === 'BUY' ? 'btn-success' : 'btn-danger'} btn-block btn-lg">
                ${type === 'BUY' ? 'Buy' : 'Sell'} ${escapeHtml(stock.symbol)}
            </button>
        </form>
    `;

    showModal(content);

    setTimeout(() => {
        const form = document.getElementById('transactionForm');
        const modeTabs = document.querySelectorAll('#transactionForm .tabs-sm .tab');
        const priceInputGroup = document.getElementById('priceInputGroup');
        const totalInputGroup = document.getElementById('totalInputGroup');
        const sharesInput = document.getElementById('sharesInput');
        const priceInput = document.getElementById('priceInput');
        const totalInput = document.getElementById('totalInput');

        let currentMode = 'price';

        modeTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                modeTabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                currentMode = tab.dataset.mode;

                if (currentMode === 'price') {
                    priceInputGroup.classList.remove('hidden');
                    totalInputGroup.classList.add('hidden');
                    priceInput.required = true;
                } else {
                    priceInputGroup.classList.add('hidden');
                    totalInputGroup.classList.remove('hidden');
                    priceInput.required = false;
                }
            });
        });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const formData = new FormData(form);
            const submitBtn = form.querySelector('button[type="submit"]');

            submitBtn.disabled = true;
            submitBtn.innerHTML = '<div class="spinner" style="width: 20px; height: 20px; border-width: 2px;"></div>';

            try {
                const shares = parseFloat(formData.get('shares'));
                let pricePerShare = parseFloat(formData.get('pricePerShare'));

                if (currentMode === 'total') {
                    const total = parseFloat(totalInput.value);
                    if (shares > 0) {
                        pricePerShare = total / shares;
                    }
                }

                await addTransaction({
                    stockId: stock.id,
                    type: formData.get('type'),
                    shares: shares,
                    pricePerShare: pricePerShare,
                    fees: parseFloat(formData.get('fees')) || 0,
                    date: formData.get('date'),
                    notes: formData.get('notes')
                });

                hideModal();
                showToast(`${type === 'BUY' ? 'Buy' : 'Sell'} order recorded`, 'success');

                // Refresh the view
                navigate(`/stock/${stock.id}`, { t: Date.now() });
            } catch (error) {
                console.error('Failed to add transaction:', error);
                showToast('Failed to add transaction', 'error');
                submitBtn.disabled = false;
                submitBtn.innerHTML = `${type === 'BUY' ? 'Buy' : 'Sell'} ${stock.symbol}`;
            }
        });
    }, 100);
}

function showSplitModal(stock) {
    const content = `
        <div class="modal-header">
            <h2 class="modal-title">Record Stock Split</h2>
            <button class="btn-icon" onclick="closeModal(null)">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        </div>
        
        <form id="splitForm">
            <div class="form-group">
                <label class="form-label">Split Ratio (e.g., enter 2 for a 2-for-1 split)</label>
                <div class="flex items-center gap-3">
                    <input type="number" name="ratio" class="form-input" placeholder="2" step="any" min="0.0001" required>
                    <span style="font-weight: 600;">: 1</span>
                </div>
                <p class="form-hint">Existing shares will be multiplied by this ratio.</p>
            </div>
            
            <div class="form-group">
                <label class="form-label">Split Date</label>
                <input type="date" name="date" class="form-input" value="${getTodayDate()}" required>
            </div>
            
            <button type="submit" class="btn btn-primary btn-block btn-lg">
                Record Split
            </button>
        </form>
    `;

    showModal(content);

    setTimeout(() => {
        const form = document.getElementById('splitForm');
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const formData = new FormData(form);
            const submitBtn = form.querySelector('button[type="submit"]');

            submitBtn.disabled = true;
            submitBtn.innerHTML = '<div class="spinner" style="width: 20px; height: 20px; border-width: 2px;"></div>';

            try {
                await addTransaction({
                    stockId: stock.id,
                    type: 'SPLIT',
                    ratio: parseFloat(formData.get('ratio')),
                    date: formData.get('date'),
                    notes: `Stock Split ${formData.get('ratio')}:1`
                });

                hideModal();
                showToast('Stock split recorded', 'success');
                navigate(`/stock/${stock.id}`, { t: Date.now() });
            } catch (error) {
                console.error('Split error:', error);
                showToast('Failed to record split', 'error');
                submitBtn.disabled = false;
                submitBtn.innerHTML = 'Record Split';
            }
        });
    }, 100);
}

// Event handlers
document.addEventListener('viewRendered', (e) => {
    if (!e.detail.route.startsWith('/stock/')) return;

    const stockId = e.detail.params.id;
    const stock = getStockById(stockId);

    if (!stock) return;

    const updateUI = () => {
        const priceData = getPrice(stock.symbol);
        const holding = getHolding(stockId);

        const priceContainer = document.getElementById('priceContainer');
        const positionContainer = document.getElementById('positionContainer');

        if (priceContainer) priceContainer.innerHTML = renderPriceCard(stock, priceData);
        if (positionContainer && holding) positionContainer.innerHTML = renderPositionStats(stock, holding, priceData);
    };

    const unsubPrice = subscribe('prices', updateUI);
    const unsubMetrics = subscribe('portfolioMetrics', updateUI);

    const cleanup = (ev) => {
        if (ev.detail.route !== `/stock/${stockId}`) {
            unsubPrice();
            unsubMetrics();
            document.removeEventListener('viewRendered', cleanup);
        }
    };
    document.addEventListener('viewRendered', cleanup);

    // Refresh price button
    const refreshBtn = document.getElementById('refreshPriceBtn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', async () => {
            refreshBtn.disabled = true;
            refreshBtn.innerHTML = '<div class="spinner" style="width: 16px; height: 16px; border-width: 2px;"></div>';

            try {
                await refreshPrice(stock.symbol);
                // No need to navigate, updateUI will trigger from subscribe
            } catch (error) {
                showToast('Failed to refresh price', 'error');
            }

            refreshBtn.disabled = false;
        });
    }

    // Buy button
    const buyBtn = document.getElementById('buyBtn');
    if (buyBtn) {
        buyBtn.addEventListener('click', () => {
            showTransactionModal(stock, 'BUY');
        });
    }

    // Sell button
    const sellBtn = document.getElementById('sellBtn');
    if (sellBtn) {
        sellBtn.addEventListener('click', () => {
            showTransactionModal(stock, 'SELL');
        });
    }

    // Split button
    const splitBtn = document.getElementById('splitBtn');
    if (splitBtn) {
        splitBtn.addEventListener('click', () => {
            showSplitModal(stock);
        });
    }

    // Delete stock button
    const deleteBtn = document.getElementById('deleteStockBtn');
    if (deleteBtn) {
        deleteBtn.addEventListener('click', async () => {
            if (!confirm(`Remove ${stock.symbol} from your portfolio? This will permanently delete all ${stock.symbol} transaction history.`)) {
                return;
            }

            try {
                await removeStock(stockId);
                showToast('Stock removed', 'success');
                navigate('/portfolio');
            } catch (error) {
                showToast('Failed to remove stock', 'error');
            }
        });
    }

    // Transaction clicks
    const txList = document.getElementById('stockTransactions');
    if (txList) {
        txList.addEventListener('click', (e) => {
            const card = e.target.closest('[data-tx-id]');
            if (card) {
                const txId = card.dataset.txId;
                const state = getState();
                const transaction = state.transactions.find(t => t.id === txId);
                if (transaction) {
                    showEditTransactionModal(transaction);
                }
            }
        });
    }
});
