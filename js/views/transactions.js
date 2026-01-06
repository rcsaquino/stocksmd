/**
 * StocksMD - Transactions View
 * Unified view for both stock trades and cash transactions
 */

import { getState, removeTransaction, updateTransaction, getStockById } from '../state.js';
import { formatCurrency, formatDate, formatNumber, escapeHtml } from '../utils.js';
import { showToast, showModal, hideModal, navigate } from '../app.js';
import { showCashModal } from './cash.js';

export async function renderTransactions() {
    const state = getState();
    const { transactions, cashTransactions } = state;

    if (transactions.length === 0 && cashTransactions.length === 0) {
        return renderEmptyState();
    }

    // Merge and sort all transactions
    const allTransactions = [
        ...transactions.map(t => ({ ...t, isStock: true })),
        ...cashTransactions.map(t => ({ ...t, isCash: true }))
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    const grouped = groupTransactionsByDate(allTransactions);

    return `
        <div class="transactions-list" id="transactionsList">
            ${renderGroupedTransactions(grouped)}
        </div>
    `;
}

function renderEmptyState() {
    return `
        <div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="12" y1="1" x2="12" y2="23"/>
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
            </svg>
            <h3>No transactions</h3>
            <p>Your history will appear here</p>
            <div class="flex gap-3 mt-4">
                <a href="#/add" class="btn btn-primary">Add Trade</a>
                <a href="#/cash" class="btn btn-secondary">Add Cash</a>
            </div>
        </div>
    `;
}

function groupTransactionsByDate(transactions) {
    const groups = new Map();

    for (const tx of transactions) {
        const date = tx.date;
        if (!groups.has(date)) {
            groups.set(date, []);
        }
        groups.get(date).push(tx);
    }

    return groups;
}

function renderGroupedTransactions(grouped) {
    let html = '';

    for (const [date, transactions] of grouped) {
        html += `
            <div class="transaction-group mb-4">
                <div class="text-muted mb-2" style="font-size: 0.875rem; font-weight: 500;">
                    ${formatDate(date, 'medium')}
                </div>
                ${transactions.map(tx => tx.isStock ? renderStockCard(tx) : renderCashCard(tx)).join('')}
            </div>
        `;
    }

    return html;
}

function renderStockCard(tx) {
    const stock = getStockById(tx.stockId);
    if (!stock) return '';

    if (tx.type === 'SPLIT') {
        return `
            <div class="card list-item mb-2 card-clickable" data-tx-id="${tx.id}" data-type="stock">
                <div class="list-icon" style="background: var(--color-bg-tertiary); color: var(--color-accent);">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 2v10M12 12l-4-4M12 12l4-4M12 22v-10M12 12l4 4M12 12l-4 4"/>
                    </svg>
                </div>
                <div class="list-content">
                    <div class="list-title">
                        ${escapeHtml(stock.symbol)} Split ${escapeHtml(tx.ratio || '?').toString()}:1
                        <span class="badge ml-2" style="font-size: 0.65rem; padding: 2px 6px; background: var(--color-bg-tertiary);">SPLIT</span>
                    </div>
                    <div class="list-subtitle">Stock Adjustment</div>
                </div>
                <div class="list-value">
                    <div class="text-muted">No cost change</div>
                </div>
            </div>
        `;
    }

    const isBuy = tx.type === 'BUY';
    const total = tx.shares * tx.pricePerShare;
    const totalWithFees = isBuy ? total + tx.fees : total - tx.fees;

    return `
        <div class="card list-item mb-2 card-clickable" data-tx-id="${tx.id}" data-type="stock">
            <div class="list-icon" style="background: ${isBuy ? 'var(--color-success-bg)' : 'var(--color-danger-bg)'}; color: ${isBuy ? 'var(--color-success)' : 'var(--color-danger)'};">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    ${isBuy
            ? '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>'
            : '<polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/>'}
                </svg>
            </div>
            <div class="list-content">
                <div class="list-title">
                    ${isBuy ? 'Bought' : 'Sold'} ${escapeHtml(stock.symbol)}
                    <span class="badge ml-2" style="font-size: 0.65rem; padding: 2px 6px; background: var(--color-bg-tertiary);">TRADE</span>
                </div>
                <div class="list-subtitle">
                    ${formatNumber(tx.shares, 4)} ${tx.shares === 1 ? 'share' : 'shares'} @ ${formatCurrency(tx.pricePerShare, stock.currency)}
                </div>
            </div>
            <div class="list-value">
                <div class="${isBuy ? 'amount-negative' : 'amount-positive'}">
                    ${isBuy ? '-' : '+'}${formatCurrency(totalWithFees, stock.currency)}
                </div>
            </div>
        </div>
    `;
}

function renderCashCard(tx) {
    const type = tx.type || 'DEPOSIT';
    const isOutflow = type === 'WITHDRAWAL' || type === 'FEE';

    return `
        <div class="card list-item mb-2 card-clickable" data-tx-id="${tx.id}" data-type="cash">
            <div class="list-icon" style="background: var(--color-bg-tertiary); color: ${isOutflow ? 'var(--color-danger)' : 'var(--color-success)'};">
                 <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
                </svg>
            </div>
            <div class="list-content">
                <div class="list-title">
                    ${type.charAt(0) + type.slice(1).toLowerCase()} 
                    ${escapeHtml(tx.toCurrency)}
                    <span class="badge ml-2" style="font-size: 0.65rem; padding: 2px 6px; background: var(--color-bg-tertiary);">CASH</span>
                </div>
                <div class="list-subtitle">
                    ${tx.notes ? escapeHtml(tx.notes) : (tx.fromCurrency !== tx.toCurrency ? `From ${escapeHtml(tx.fromCurrency)}` : 'Manual entry')}
                </div>
            </div>
            <div class="list-value">
                <div class="${isOutflow ? 'amount-negative' : 'amount-positive'}">
                    ${isOutflow ? '-' : '+'}${formatCurrency(tx.toAmount, tx.toCurrency)}
                </div>
            </div>
        </div>
    `;
}

export function showEditTransactionModal(transaction) {
    const stock = getStockById(transaction.stockId);
    if (!stock) return;

    const content = `
        <div class="modal-header">
            <h2 class="modal-title">Edit Trade</h2>
            <button class="btn-icon" onclick="closeModal(null)">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        </div>
        
        <p class="text-muted mb-4">${escapeHtml(stock.symbol)} - ${escapeHtml(stock.name)}</p>
        
        <form id="editTransactionForm">
            <input type="hidden" name="id" value="${transaction.id}">
            <input type="hidden" name="stockId" value="${transaction.stockId}">
            
            <div class="form-group">
                <label class="form-label">Transaction Type</label>
                <div class="tabs">
                    <button type="button" class="tab ${transaction.type === 'BUY' ? 'active' : ''}" data-type="BUY">Buy</button>
                    <button type="button" class="tab ${transaction.type === 'SELL' ? 'active' : ''}" data-type="SELL">Sell</button>
                </div>
                <input type="hidden" name="type" id="txType" value="${transaction.type}">
            </div>
            
            <div class="form-group ${transaction.type === 'SPLIT' ? 'hidden' : ''}" id="sharesInputGroup">
                <label class="form-label">Number of Shares</label>
                <input type="number" name="shares" id="sharesInput" class="form-input" placeholder="0" step="any" min="0" value="${transaction.shares || ''}">
            </div>

            <div class="form-group ${transaction.type === 'SPLIT' ? 'hidden' : ''}" id="inputModeGroup">
                <label class="form-label">Input Mode</label>
                <div class="tabs tabs-sm">
                    <button type="button" class="tab active" data-mode="price">Price per Share</button>
                    <button type="button" class="tab" data-mode="total">Total Amount</button>
                </div>
            </div>
            
            <div class="form-group ${transaction.type === 'SPLIT' ? 'hidden' : ''}" id="priceInputGroup">
                <label class="form-label">Price per Share (${stock.currency})</label>
                <input type="number" name="pricePerShare" id="priceInput" class="form-input" placeholder="0.00" step="any" min="0" value="${transaction.pricePerShare || ''}">
            </div>

            <div class="form-group hidden" id="totalInputGroup">
                <label class="form-label">Total Amount (${stock.currency})</label>
                <input type="number" id="totalInput" class="form-input" placeholder="0.00" step="any" min="0" value="${transaction.shares && transaction.pricePerShare ? (transaction.shares * transaction.pricePerShare).toFixed(2) : ''}">
                <p class="form-hint">Excluding fees</p>
            </div>

            <div class="form-group ${transaction.type !== 'SPLIT' ? 'hidden' : ''}" id="ratioInputGroup">
                <label class="form-label">Split Ratio</label>
                <div class="flex items-center gap-3">
                    <input type="number" name="ratio" class="form-input" placeholder="2" step="any" min="0.0001" value="${transaction.ratio || ''}">
                    <span style="font-weight: 600;">: 1</span>
                </div>
            </div>
            
            <div class="form-group">
                <label class="form-label">Broker Fees (${stock.currency})</label>
                <input type="number" name="fees" class="form-input" placeholder="0.00" step="any" min="0" value="${transaction.fees}">
            </div>
            
            <div class="form-group">
                <label class="form-label">Date</label>
                <input type="date" name="date" class="form-input" value="${transaction.date}" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">Notes (optional)</label>
                <input type="text" name="notes" class="form-input" value="${transaction.notes || ''}" placeholder="Optional notes">
            </div>
            
            <button type="submit" class="btn btn-primary btn-block btn-lg mb-3">
                Update Trade
            </button>
            
            <button type="button" class="btn btn-ghost btn-block" id="deleteTxBtn" style="color: var(--color-danger);">
                Delete Trade
            </button>
        </form>
    `;

    showModal(content);

    setTimeout(() => {
        const form = document.getElementById('editTransactionForm');
        const typeTabs = document.querySelectorAll('#editTransactionForm .tabs:not(.tabs-sm) .tab');
        const modeTabs = document.querySelectorAll('#editTransactionForm .tabs-sm .tab');
        const typeInput = document.getElementById('txType');
        const deleteBtn = document.getElementById('deleteTxBtn');
        const priceInputGroup = document.getElementById('priceInputGroup');
        const totalInputGroup = document.getElementById('totalInputGroup');
        const sharesInput = document.getElementById('sharesInput');
        const priceInput = document.getElementById('priceInput');
        const totalInput = document.getElementById('totalInput');

        let currentMode = 'price';

        typeTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                typeTabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                typeInput.value = tab.dataset.type;
            });
        });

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

        deleteBtn.addEventListener('click', async () => {
            if (confirm('Are you sure you want to delete this trade?')) {
                try {
                    await removeTransaction(transaction.id);
                    hideModal();
                    showToast('Trade deleted', 'success');
                    navigate(window.location.hash.substring(1), { t: Date.now() });
                } catch (error) {
                    showToast('Failed to delete trade', 'error');
                }
            }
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

                await updateTransaction({
                    id: formData.get('id'),
                    stockId: formData.get('stockId'),
                    type: formData.get('type'),
                    shares: shares,
                    pricePerShare: pricePerShare,
                    ratio: formData.get('ratio') ? parseFloat(formData.get('ratio')) : undefined,
                    fees: parseFloat(formData.get('fees')) || 0,
                    date: formData.get('date'),
                    notes: formData.get('notes'),
                    createdAt: transaction.createdAt
                });

                hideModal();
                showToast('Trade updated', 'success');
                navigate(window.location.hash.substring(1), { t: Date.now() });
            } catch (error) {
                console.error('Update error:', error);
                showToast('Failed to update trade', 'error');
                submitBtn.disabled = false;
                submitBtn.innerHTML = 'Update Trade';
            }
        });
    }, 100);
}

// Event handlers
document.addEventListener('viewRendered', (e) => {
    if (e.detail.route !== '/transactions') return;

    const list = document.getElementById('transactionsList');
    if (list) {
        list.addEventListener('click', (e) => {
            const card = e.target.closest('[data-tx-id]');
            if (card) {
                const txId = card.dataset.txId;
                const type = card.dataset.type;
                const state = getState();

                if (type === 'stock') {
                    const transaction = state.transactions.find(t => t.id === txId);
                    if (transaction) showEditTransactionModal(transaction);
                } else {
                    const transaction = state.cashTransactions.find(d => d.id === txId);
                    if (transaction) showCashModal(transaction);
                }
            }
        });
    }
});
