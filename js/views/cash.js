/**
 * StocksMD - Cash View
 * Track cash deposits, withdrawals, fees, and income
 */

import { getState, addCashTransaction, updateCashTransaction, removeCashTransaction } from '../state.js';
import { CURRENCIES } from '../api.js';
import { formatCurrency, formatNumber, formatDate, getTodayDate, escapeHtml } from '../utils.js';
import { showToast, showModal, hideModal, navigate } from '../app.js';

export async function renderCash() {
    const state = getState();
    const { cashTransactions, settings, portfolioMetrics } = state;

    const cashBalances = portfolioMetrics?.cashBalances || new Map();

    return `
        <div class="section-header">
            <h2 class="section-title">Cash & Deposits</h2>
            <button class="btn btn-ghost" id="addCashBtn">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="12" y1="5" x2="12" y2="19"/>
                    <line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Add Transaction
            </button>
        </div>
        
        <!-- Cash Available Card -->
        <h3 class="section-title text-sm mb-2 text-muted">Available Cash</h3>
        ${renderCashBalances(cashBalances)}
        
        <h3 class="section-title text-sm mb-2 text-muted mt-6">Recent Cash Activity</h3>
        <div id="cashTransactionsList">
            ${cashTransactions.length > 0 ? renderCashTransactionsList(cashTransactions) : renderEmptyState()}
        </div>
    `;
}

function renderCashBalances(balances) {
    if (balances.size === 0) {
        return `
            <div class="card p-4 text-center text-muted mb-6">
                No cash available. Record a transaction to get started.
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
        <div class="empty-state" style="padding: 2rem;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 48px; height: 48px;">
                <rect x="2" y="5" width="20" height="14" rx="2"/>
                <line x1="2" y1="10" x2="22" y2="10"/>
            </svg>
            <h3>No activity yet</h3>
            <p>Record deposits, withdrawals, fees, or income here.</p>
        </div>
    `;
}

function getIconForType(type) {
    switch (type) {
        case 'WITHDRAWAL':
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 12H1m0 0l7-7m-7 7l7 7"/></svg>';
        case 'FEE':
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M16 8l-8 8m0-8l8 8"/></svg>';
        case 'INCOME':
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20m0-20l-5 5m5-5l5 5"/></svg>';
        default: // DEPOSIT
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>';
    }
}

function getColorForType(type) {
    switch (type) {
        case 'WITHDRAWAL':
        case 'FEE':
            return 'var(--color-danger)';
        case 'INCOME':
        case 'DEPOSIT':
            return 'var(--color-success)';
        default:
            return 'var(--color-accent)';
    }
}

function renderCashTransactionsList(transactions) {
    // Sort by date descending
    const sorted = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date));

    return sorted.map(tx => {
        const type = tx.type || 'DEPOSIT';
        const isOutflow = type === 'WITHDRAWAL' || type === 'FEE';

        return `
            <div class="card list-item mb-4 card-clickable" data-tx-id="${tx.id}">
                <div class="list-icon" style="background: var(--color-bg-tertiary); color: ${getColorForType(type)};">
                    ${getIconForType(type)}
                </div>
                <div class="list-content">
                    <div class="list-title">
                        ${isOutflow ? '-' : '+'}${formatCurrency(tx.toAmount, tx.toCurrency)}
                        <span class="badge ml-2" style="font-size: 0.65rem; padding: 2px 6px;">${escapeHtml(type)}</span>
                    </div>
                    <div class="list-subtitle">
                        ${tx.fromCurrency !== tx.toCurrency ? `From ${formatCurrency(tx.fromAmount, tx.fromCurrency)}` : ''}
                        ${tx.notes ? ` • ${escapeHtml(tx.notes)}` : ''}
                    </div>
                </div>
                <div class="list-value text-muted">
                    ${formatDate(tx.date, 'short')}
                </div>
            </div>
        `;
    }).join('');
}

export function showCashModal(initialData = null) {
    showModal(renderCashModalContent(initialData));
    setTimeout(() => setupCashForm(!!initialData, initialData), 100);
}

function renderCashModalContent(initialData = null) {
    const isEdit = !!initialData;
    const type = initialData?.type || 'DEPOSIT';
    const currencyOptions = CURRENCIES.map(c =>
        `<option value="${c.code}">${c.code} - ${c.name}</option>`
    ).join('');

    return `
        <div class="modal-header">
            <h2 class="modal-title">${isEdit ? 'Edit' : 'Record'} Transaction</h2>
            <button class="btn-icon" onclick="closeModal(null)">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        </div>
        
        <form id="cashForm">
            ${isEdit ? `<input type="hidden" name="id" value="${initialData.id}">` : ''}
            
            <div class="form-group">
                <label class="form-label">Type</label>
                <select name="type" class="form-input form-select" id="typeSelect" required>
                    <option value="DEPOSIT" ${type === 'DEPOSIT' ? 'selected' : ''}>Deposit</option>
                    <option value="WITHDRAWAL" ${type === 'WITHDRAWAL' ? 'selected' : ''}>Withdrawal</option>
                    <option value="FEE" ${type === 'FEE' ? 'selected' : ''}>Fee</option>
                    <option value="INCOME" ${type === 'INCOME' ? 'selected' : ''}>Income</option>
                </select>
            </div>

            <div class="form-group" id="fromAmountGroup">
                <label class="form-label">Source Amount (What you sent/paid)</label>
                <div class="flex gap-2">
                    <input type="number" name="fromAmount" class="form-input flex-1" placeholder="10000" step="any" min="0" value="${initialData?.fromAmount || ''}" required>
                    <select name="fromCurrency" id="fromCurrency" class="form-input form-select" style="width: 120px;" required>
                        <option value="PHP">PHP</option>
                        ${currencyOptions}
                    </select>
                </div>
            </div>
            
            <div class="form-group">
                <label class="form-label">Received/Net Amount</label>
                <div class="flex gap-2">
                    <input type="number" name="toAmount" class="form-input flex-1" placeholder="180.50" step="any" min="0" value="${initialData?.toAmount || ''}" required>
                    <select name="toCurrency" id="toCurrency" class="form-input form-select" style="width: 120px;" required>
                        <option value="USD">USD</option>
                        ${currencyOptions}
                    </select>
                </div>
                <p class="form-hint" id="netHint">Amount reflected in your ledger</p>
            </div>
            
            <div class="form-group" id="feeGroup">
                <label class="form-label">Additional Fees (optional)</label>
                <div class="flex gap-2 items-center">
                    <input type="number" name="fees" class="form-input flex-1" placeholder="0" step="any" min="0" value="${initialData?.fees || 0}">
                    <span class="text-muted" id="feesCurrencyLabel">PHP</span>
                </div>
                <p class="form-hint">Cost of transfer (if not included in source)</p>
            </div>
            
            <div class="form-group">
                <label class="form-label">Date</label>
                <input type="date" name="date" class="form-input" value="${initialData?.date || getTodayDate()}" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">Notes (optional)</label>
                <input type="text" name="notes" class="form-input" value="${initialData?.notes || ''}" placeholder="e.g., Monthly deposit or Dividend">
            </div>
            
            <div id="ratePreview" class="card mb-4 hidden" style="background: var(--color-bg-tertiary);">
                <div class="text-muted" style="font-size: 0.875rem;">Implied Exchange Rate</div>
                <div class="stat-value" id="calculatedRate">-</div>
            </div>
            
            <button type="submit" class="btn btn-primary btn-block btn-lg">
                ${isEdit ? 'Update' : 'Record'} Transaction
            </button>
            
            ${isEdit ? `
                <button type="button" class="btn btn-ghost btn-block mt-3" id="deleteTxBtn" style="color: var(--color-danger);">
                    Delete Transaction
                </button>
            ` : ''}
        </form>
    `;
}

function setupCashForm(isEdit = false, initialData = null) {
    const form = document.getElementById('cashForm');
    if (!form) return;

    const typeSelect = document.getElementById('typeSelect');
    const fromAmountGroup = document.getElementById('fromAmountGroup');
    const fromAmount = form.querySelector('[name="fromAmount"]');
    const toAmount = form.querySelector('[name="toAmount"]');
    const fromCurrency = document.getElementById('fromCurrency');
    const toCurrency = document.getElementById('toCurrency');
    const ratePreview = document.getElementById('ratePreview');
    const rateDisplay = document.getElementById('calculatedRate');
    const feesCurrencyLabel = document.getElementById('feesCurrencyLabel');
    const netHint = document.getElementById('netHint');

    const feeGroup = document.getElementById('feeGroup');

    if (isEdit) {
        fromCurrency.value = initialData.fromCurrency;
        toCurrency.value = initialData.toCurrency;
    }

    const updateUI = () => {
        const type = typeSelect.value;
        const isForex = fromCurrency.value !== toCurrency.value;

        // Hide fromAmount if same currency and Not a deposit (usually fees/income are simple)
        if (!isForex && (type === 'FEE' || type === 'INCOME')) {
            fromAmountGroup.classList.add('hidden');
            fromAmount.required = false;
        } else {
            fromAmountGroup.classList.remove('hidden');
            fromAmount.required = true;
        }

        // Hide additional fees field if the type is already FEE
        if (type === 'FEE') {
            feeGroup.classList.add('hidden');
        } else {
            feeGroup.classList.remove('hidden');
        }

        if (isForex) {
            ratePreview.classList.remove('hidden');
        } else {
            ratePreview.classList.add('hidden');
        }

        switch (type) {
            case 'WITHDRAWAL': netHint.textContent = 'Amount removed from account'; break;
            case 'FEE': netHint.textContent = 'Amount subtracted from balance'; break;
            case 'INCOME': netHint.textContent = 'Amount added to balance'; break;
            default: netHint.textContent = 'Amount added to available cash'; break;
        }

        feesCurrencyLabel.textContent = fromCurrency.value;
    };

    const updateRate = () => {
        const from = parseFloat(fromAmount.value) || 0;
        const to = parseFloat(toAmount.value) || 0;

        if (from > 0 && to > 0 && fromCurrency.value !== toCurrency.value) {
            const rate = from / to;
            rateDisplay.textContent = `1 ${toCurrency.value} = ${formatNumber(rate, 4)} ${fromCurrency.value}`;
        } else {
            rateDisplay.textContent = '-';
        }
    };

    typeSelect.addEventListener('change', updateUI);
    fromAmount.addEventListener('input', updateRate);
    toAmount.addEventListener('input', updateRate);
    fromCurrency.addEventListener('change', () => { updateUI(); updateRate(); });
    toCurrency.addEventListener('change', () => { updateUI(); updateRate(); });

    updateUI();
    updateRate();

    if (isEdit) {
        const deleteBtn = document.getElementById('deleteTxBtn');
        deleteBtn.addEventListener('click', async () => {
            if (confirm('Are you sure you want to delete this transaction?')) {
                try {
                    await removeCashTransaction(initialData.id);
                    hideModal();
                    showToast('Transaction deleted', 'success');
                    navigate(window.location.hash.includes('cash') ? '/cash' : '/transactions', { t: Date.now() });
                } catch (error) {
                    showToast('Failed to delete transaction', 'error');
                }
            }
        });
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const formData = new FormData(form);
        const submitBtn = form.querySelector('button[type="submit"]');

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<div class="spinner" style="width: 20px; height: 20px; border-width: 2px;"></div>';

        const data = {
            type: formData.get('type'),
            fromCurrency: formData.get('fromCurrency'),
            fromAmount: parseFloat(formData.get('fromAmount')),
            toCurrency: formData.get('toCurrency'),
            toAmount: parseFloat(formData.get('toAmount')),
            fees: parseFloat(formData.get('fees')) || 0,
            date: formData.get('date'),
            notes: formData.get('notes')
        };

        // If fromAmountGroup hidden, ensure fromAmount equals toAmount
        if (fromAmountGroup.classList.contains('hidden')) {
            data.fromAmount = data.toAmount;
            data.fromCurrency = data.toCurrency;
        }

        try {
            if (isEdit) {
                data.id = initialData.id;
                data.createdAt = initialData.createdAt;
                await updateCashTransaction(data);
                showToast('Transaction updated', 'success');
            } else {
                await addCashTransaction(data);
                showToast('Transaction added', 'success');
            }
            hideModal();
            navigate(window.location.hash.includes('cash') ? '/cash' : '/transactions', { t: Date.now() });
        } catch (error) {
            console.error('Cash form error:', error);
            showToast('Failed to save transaction', 'error');
            submitBtn.disabled = false;
            submitBtn.innerHTML = isEdit ? 'Update Transaction' : 'Record Transaction';
        }
    });
}

// Event handlers
document.addEventListener('viewRendered', (e) => {
    if (e.detail.route !== '/cash') return;

    const addBtn = document.getElementById('addCashBtn');
    const list = document.getElementById('cashTransactionsList');

    if (addBtn) {
        addBtn.addEventListener('click', () => {
            showCashModal();
        });
    }

    if (list) {
        list.addEventListener('click', async (e) => {
            const card = e.target.closest('[data-tx-id]');
            if (card) {
                const txId = card.dataset.txId;
                const state = getState();
                const transaction = state.cashTransactions.find(d => d.id === txId);
                if (transaction) {
                    showCashModal(transaction);
                }
            }
        });
    }
});
