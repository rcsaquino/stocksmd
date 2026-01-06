/**
 * StocksMD - Settings View
 * App configuration and preferences
 */

import { getState, updateSettings, importData } from '../state.js';
import { CURRENCIES } from '../api.js';
import { showToast } from '../app.js';

export async function renderSettings() {
    const state = getState();
    const { settings } = state;

    const currencyOptions = CURRENCIES.map(c =>
        `<option value="${c.code}" ${settings?.displayCurrency === c.code ? 'selected' : ''}>
            ${c.code}
        </option>`
    ).join('');

    return `
        <div class="settings-group">
            <div class="settings-group-title">Display</div>
            
            <div class="settings-item">
                <div class="settings-item-content">
                    <div class="settings-item-title">Display Currency</div>
                    <div class="settings-item-subtitle">Currency for portfolio totals</div>
                </div>
                <select id="displayCurrency" class="form-input form-select" style="width: 100px;">
                    ${currencyOptions}
                </select>
            </div>
            
            <div class="settings-item">
                <div class="settings-item-content">
                    <div class="settings-item-title">Theme</div>
                    <div class="settings-item-subtitle">App appearance</div>
                </div>
                <select id="themeSelect" class="form-input form-select" style="width: 100px;">
                    <option value="auto" ${settings?.theme === 'auto' ? 'selected' : ''}>Auto</option>
                    <option value="dark" ${settings?.theme === 'dark' ? 'selected' : ''}>Dark</option>
                    <option value="light" ${settings?.theme === 'light' ? 'selected' : ''}>Light</option>
                </select>
            </div>
        </div>
        
        <div class="settings-group">
            <div class="settings-group-title">API</div>
            
            <div class="settings-item">
                <div class="settings-item-content">
                    <div class="settings-item-title">Alpha Vantage API Key</div>
                    <div class="settings-item-subtitle">For stock data</div>
                </div>
            </div>
            <div class="card" style="margin-top: -1px; border-radius: 0 0 var(--radius-xl) var(--radius-xl);">
                <input 
                    type="text" 
                    id="apiKeyInput" 
                    class="form-input" 
                    value="${settings?.apiKey || ''}"
                    placeholder="Enter your API key"
                >
                <p class="form-hint">
                    Get a free key at <a href="https://www.alphavantage.co/support/#api-key" target="_blank" style="color: var(--color-accent);">alphavantage.co</a>
                </p>
            </div>
        </div>
        
        <div class="settings-group">
            <div class="settings-group-title">Data</div>
            
            <div class="settings-item" id="exportDataBtn" style="cursor: pointer;">
                <div class="settings-item-content">
                    <div class="settings-item-title">Export Data</div>
                    <div class="settings-item-subtitle">Download all portfolio data as JSON</div>
                </div>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-muted)" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
            </div>

            <div class="settings-item" id="importDataBtn" style="cursor: pointer;">
                <div class="settings-item-content">
                    <div class="settings-item-title">Import Data</div>
                    <div class="settings-item-subtitle">Upload portfolio data from JSON</div>
                </div>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-muted)" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 14 12 9 7 14"/>
                    <line x1="12" y1="9" x2="12" y2="21"/>
                </svg>
                <input type="file" id="importFileInput" style="display: none;" accept=".json">
            </div>
            
            <div class="settings-item" id="clearDataBtn" style="cursor: pointer;">
                <div class="settings-item-content">
                    <div class="settings-item-title" style="color: var(--color-danger);">Clear All Data</div>
                    <div class="settings-item-subtitle">Delete all stocks and transactions</div>
                </div>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-danger)" stroke-width="2">
                    <polyline points="3 6 5 6 21 6"/>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                </svg>
            </div>
        </div>
        
        <div class="settings-group">
            <div class="settings-group-title">About</div>
            
            <div class="settings-item">
                <div class="settings-item-content">
                    <div class="settings-item-title">StocksMD</div>
                    <div class="settings-item-subtitle">Version 1.0.0</div>
                </div>
            </div>
        </div>
        
        <p class="text-center text-muted mt-4" style="font-size: 0.75rem;">
            Built with ❤️ using vanilla JavaScript
        </p>
    `;
}

async function exportData() {
    const state = getState();

    const exportData = {
        exportDate: new Date().toISOString(),
        settings: state.settings,
        stocks: state.stocks,
        transactions: state.transactions,
        cashTransactions: state.cashTransactions
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `stocksmd-export-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast('Data exported successfully', 'success');
}

async function clearAllData() {
    if (!confirm('Are you sure you want to delete ALL data? This cannot be undone.')) {
        return;
    }

    if (!confirm('This will delete all stocks, transactions, and forex deposits. Continue?')) {
        return;
    }

    try {
        // Clear IndexedDB
        const dbName = 'stocksmd';
        indexedDB.deleteDatabase(dbName);

        showToast('All data cleared. Reloading...', 'success');

        setTimeout(() => {
            window.location.reload();
        }, 1500);
    } catch (error) {
        console.error('Failed to clear data:', error);
        showToast('Failed to clear data', 'error');
    }
}

// Event handlers
document.addEventListener('viewRendered', (e) => {
    if (e.detail.route !== '/settings') return;

    const displayCurrency = document.getElementById('displayCurrency');
    const themeSelect = document.getElementById('themeSelect');
    const apiKeyInput = document.getElementById('apiKeyInput');
    const exportBtn = document.getElementById('exportDataBtn');
    const clearBtn = document.getElementById('clearDataBtn');

    // Display currency change
    displayCurrency.addEventListener('change', async () => {
        await updateSettings({ displayCurrency: displayCurrency.value });
        showToast('Display currency updated', 'success');
    });

    // Theme change
    themeSelect.addEventListener('change', async () => {
        await updateSettings({ theme: themeSelect.value });
        showToast('Theme updated', 'success');
    });

    // API key change (debounced)
    let apiKeyTimeout;
    apiKeyInput.addEventListener('input', () => {
        clearTimeout(apiKeyTimeout);
        apiKeyTimeout = setTimeout(async () => {
            await updateSettings({ apiKey: apiKeyInput.value });
            showToast('API key updated', 'success');
        }, 1000);
    });

    // Export
    exportBtn.addEventListener('click', exportData);

    // Import
    const importBtn = document.getElementById('importDataBtn');
    const importInput = document.getElementById('importFileInput');

    importBtn.addEventListener('click', () => {
        importInput.click();
    });

    importInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (!confirm('Importing data will REPLACE all current data. Are you sure you want to continue?')) {
            importInput.value = '';
            return;
        }

        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                const data = JSON.parse(event.target.result);
                await importData(data);
                showToast('Data imported successfully', 'success');
                setTimeout(() => window.location.hash = '#/', 1500);
            } catch (error) {
                console.error('Import error:', error);
                showToast('Failed to import data: ' + error.message, 'error');
            }
        };
        reader.readAsText(file);
    });

    // Clear data
    clearBtn.addEventListener('click', clearAllData);
});
