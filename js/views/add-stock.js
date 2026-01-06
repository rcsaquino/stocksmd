/**
 * StocksMD - Add Stock View
 * Search and add stocks to portfolio
 */

import { searchSymbols, getQuote } from '../api.js';
import { addStock, addTransaction, getStockBySymbol, getState } from '../state.js';
import { debounce, formatCurrency, getTodayDate, escapeHtml } from '../utils.js';
import { showToast, navigate, showModal, hideModal } from '../app.js';

let searchResults = [];

export async function renderAddStock() {
    const recents = getRecents();
    const hasRecents = recents.length > 0;

    return `
        <div class="search-container mb-4">
            <svg class="search-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input 
                type="text" 
                id="stockSearch" 
                class="form-input search-input" 
                placeholder="Search stocks (e.g., AAPL, TSLA)"
                autocomplete="off"
                autocapitalize="characters"
            >
            <div id="searchResults" class="search-results hidden"></div>
        </div>
        
        <div class="section-header mt-4">
            <h3 class="section-title">${hasRecents ? 'Recent Searches' : 'Popular Stocks'}</h3>
        </div>
        
        <div class="quick-add-grid" id="recentsGrid">
            ${hasRecents ? renderRecentsList(recents) : renderPopularStocks()}
        </div>
    `;
}

function getRecents() {
    try {
        const stored = localStorage.getItem('stocksmd_recents');
        return stored ? JSON.parse(stored) : [];
    } catch (e) {
        return [];
    }
}

function addToRecents(stock) {
    try {
        let recents = getRecents();
        // Remove duplicate if exists
        recents = recents.filter(s => s.symbol !== stock.symbol);
        // Add to front
        recents.unshift({
            symbol: stock.symbol,
            name: stock.name,
            currency: stock.currency || 'USD'
        });
        // Limit to 6
        recents = recents.slice(0, 6);
        localStorage.setItem('stocksmd_recents', JSON.stringify(recents));
    } catch (e) {
        console.error('Failed to save recents', e);
    }
}

function renderRecentsList(recents) {
    return recents.map(stock => `
        <button class="btn btn-secondary quick-add-btn" data-symbol="${escapeHtml(stock.symbol)}" data-name="${escapeHtml(stock.name)}" data-currency="${escapeHtml(stock.currency || 'USD')}">
            <span class="stock-icon" style="width: 32px; height: 32px; font-size: 0.75rem;">${escapeHtml(stock.symbol.substring(0, 2))}</span>
            <span>${escapeHtml(stock.symbol)}</span>
        </button>
    `).join('');
}

function renderPopularStocks() {
    const popularStocks = [
        { symbol: 'AAPL', name: 'Apple Inc.' },
        { symbol: 'MSFT', name: 'Microsoft' },
        { symbol: 'GOOGL', name: 'Alphabet' },
        { symbol: 'AMZN', name: 'Amazon' },
        { symbol: 'TSLA', name: 'Tesla' },
        { symbol: 'NVDA', name: 'NVIDIA' }
    ];

    return popularStocks.map(stock => `
        <button class="btn btn-secondary quick-add-btn" data-symbol="${stock.symbol}" data-name="${stock.name}" data-currency="USD">
            <span class="stock-icon" style="width: 32px; height: 32px; font-size: 0.75rem;">${stock.symbol.substring(0, 2)}</span>
            <span>${stock.symbol}</span>
        </button>
    `).join('');
}

function renderSearchResults(results) {
    if (results.length === 0) {
        return '<div class="list-item text-muted">No results found</div>';
    }

    return results.map((result, index) => `
        <div class="list-item list-item-clickable" data-index="${index}">
            <div class="list-icon">
                <span style="font-weight: 600; font-size: 0.75rem;">${escapeHtml(result.symbol.substring(0, 2))}</span>
            </div>
            <div class="list-content">
                <div class="list-title">${escapeHtml(result.symbol)}</div>
                <div class="list-subtitle">${escapeHtml(result.name)}</div>
            </div>
            <div class="badge">${escapeHtml(result.currency)}</div>
        </div>
    `).join('');
}

async function showAddTransactionModal(stock) {
    // Add to recents when opening modal (intent to add)
    addToRecents(stock);

    const content = `
        <div class="modal-header">
            <h2 class="modal-title">Add ${escapeHtml(stock.symbol)}</h2>
            <button class="btn-icon" onclick="closeModal(null)">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        </div>
        
        <p class="text-muted mb-4">${escapeHtml(stock.name)}</p>
        
        <form id="addTransactionForm">
            <div class="form-group">
                <label class="form-label">Transaction Type</label>
                <div class="tabs">
                    <button type="button" class="tab active" data-type="BUY">Buy</button>
                    <button type="button" class="tab" data-type="SELL">Sell</button>
                </div>
                <input type="hidden" name="type" id="txType" value="BUY">
            </div>
            
            <div class="form-group">
                <label class="form-label">Number of Shares</label>
                <input type="number" name="shares" id="sharesInput" class="form-input" placeholder="0" step="any" min="0" required>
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
            
            <button type="submit" class="btn btn-primary btn-block btn-lg">
                Add Transaction
            </button>
        </form>
    `;

    showModal(content);

    // Set up form handlers inside modal
    setTimeout(() => {
        const form = document.getElementById('addTransactionForm');
        const typeTabs = document.querySelectorAll('#addTransactionForm .tabs:not(.tabs-sm) .tab');
        const modeTabs = document.querySelectorAll('#addTransactionForm .tabs-sm .tab');
        const typeInput = document.getElementById('txType');
        const priceInputGroup = document.getElementById('priceInputGroup');
        const totalInputGroup = document.getElementById('totalInputGroup');
        const sharesInput = document.getElementById('sharesInput');
        const priceInput = document.getElementById('priceInput');
        const totalInput = document.getElementById('totalInput');

        let currentMode = 'price'; // 'price' or 'total'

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

        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const formData = new FormData(form);
            const submitBtn = form.querySelector('button[type="submit"]');

            submitBtn.disabled = true;
            submitBtn.innerHTML = '<div class="spinner" style="width: 20px; height: 20px; border-width: 2px;"></div>';

            try {
                // First, ensure stock exists in database
                let existingStock = getStockBySymbol(stock.symbol);
                if (!existingStock) {
                    existingStock = await addStock({
                        symbol: stock.symbol,
                        name: stock.name,
                        currency: stock.currency,
                        exchange: stock.exchange || stock.region,
                        timezone: stock.timezone,
                        marketOpen: stock.marketOpen,
                        marketClose: stock.marketClose
                    });
                }

                const shares = parseFloat(formData.get('shares'));
                let pricePerShare = parseFloat(formData.get('pricePerShare'));

                if (currentMode === 'total') {
                    const total = parseFloat(totalInput.value);
                    if (shares > 0) {
                        pricePerShare = total / shares;
                    }
                }

                // Add transaction
                await addTransaction({
                    stockId: existingStock.id,
                    type: formData.get('type'),
                    shares: shares,
                    pricePerShare: pricePerShare,
                    fees: parseFloat(formData.get('fees')) || 0,
                    date: formData.get('date'),
                    notes: formData.get('notes')
                });

                hideModal();
                showToast(`Added ${stock.symbol} transaction successfully!`, 'success');
                navigate('/');
            } catch (error) {
                console.error('Failed to add transaction:', error);
                showToast('Failed to add transaction. Please try again.', 'error');
                submitBtn.disabled = false;
                submitBtn.innerHTML = 'Add Transaction';
            }
        });
    }, 100);
}

// Event handlers
document.addEventListener('viewRendered', (e) => {
    if (e.detail.route !== '/add') return;

    const searchInput = document.getElementById('stockSearch');
    const searchResultsEl = document.getElementById('searchResults');
    const recentsGrid = document.getElementById('recentsGrid');

    // Debounced search
    const doSearch = debounce(async (query) => {
        if (query.length < 2) {
            searchResultsEl.classList.add('hidden');
            return;
        }

        searchResultsEl.innerHTML = '<div class="list-item text-muted">Searching...</div>';
        searchResultsEl.classList.remove('hidden');

        try {
            searchResults = await searchSymbols(query);
            searchResultsEl.innerHTML = renderSearchResults(searchResults);
        } catch (error) {
            searchResultsEl.innerHTML = '<div class="list-item text-muted">Search failed. Try again.</div>';
        }
    }, 500);

    searchInput.addEventListener('input', (e) => {
        doSearch(e.target.value.trim());
    });

    // Click on search result
    searchResultsEl.addEventListener('click', async (e) => {
        const item = e.target.closest('.list-item-clickable');
        if (item) {
            const index = parseInt(item.dataset.index);
            const stock = searchResults[index];

            searchResultsEl.classList.add('hidden');
            searchInput.value = stock.symbol;

            await showAddTransactionModal(stock);
        }
    });

    // Close search results when clicking outside
    document.addEventListener('click', (e) => {
        if (!searchInput.contains(e.target) && !searchResultsEl.contains(e.target)) {
            searchResultsEl.classList.add('hidden');
        }
    });

    // Recents/Popular buttons
    recentsGrid.addEventListener('click', async (e) => {
        const btn = e.target.closest('.quick-add-btn');
        if (btn) {
            const stock = {
                symbol: btn.dataset.symbol,
                name: btn.dataset.name,
                currency: btn.dataset.currency || 'USD'
            };
            await showAddTransactionModal(stock);
        }
    });
});
