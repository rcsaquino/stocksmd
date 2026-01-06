/**
 * StocksMD - Main Application
 * SPA Router and Application Shell
 */

import { initDB } from './db.js';
import { initAPI } from './api.js';
import { initState, getState, subscribe } from './state.js';

// Import views
import { renderDashboard } from './views/dashboard.js';
import { renderPortfolio } from './views/portfolio.js';
import { renderAddStock } from './views/add-stock.js';
import { renderTransactions } from './views/transactions.js';
import { renderCash } from './views/cash.js';
import { renderSettings } from './views/settings.js';
import { renderStockDetail } from './views/stock-detail.js';

// Route definitions
const routes = {
    '/': { title: 'Portfolio', render: renderDashboard },
    '/portfolio': { title: 'Holdings', render: renderPortfolio },
    '/add': { title: 'Add Stock', render: renderAddStock },
    '/transactions': { title: 'Transactions', render: renderTransactions },
    '/cash': { title: 'Cash', render: renderCash },
    '/settings': { title: 'Settings', render: renderSettings },
    '/stock/:id': { title: 'Stock Detail', render: renderStockDetail, dynamic: true }
};

// DOM elements
let mainContent = null;
let headerTitle = null;
let backBtn = null;
let settingsBtn = null;
let bottomNav = null;

// Current route
let currentRoute = '/';
let routeParams = {};

/**
 * Initialize the application
 */
async function init() {
    // Cache DOM elements
    mainContent = document.getElementById('mainContent');
    headerTitle = document.getElementById('headerTitle');
    backBtn = document.getElementById('backBtn');
    settingsBtn = document.getElementById('settingsBtn');
    bottomNav = document.getElementById('bottomNav');

    // Show loading state
    showLoading();

    try {
        // Initialize database
        await initDB();

        // Initialize API
        await initAPI();

        // Set up event listeners (subscribers) BEFORE loading state
        setupEventListeners();

        // Start state initialization (don't await the whole background process)
        initState();

        // Initial route - this will render the skeleton/loading state
        handleRoute();

        // Apply theme
        applyTheme();

        // Register Service Worker
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('./sw.js')
                .then(() => console.log('Service Worker Registered'))
                .catch(err => console.error('Service Worker Registration Failed', err));
        }
    } catch (error) {
        console.error('Failed to initialize app:', error);
        showError('Failed to load application. Please refresh the page.');
    }
}

/**
 * Set up global event listeners
 */
function setupEventListeners() {
    // Hash change for routing
    window.addEventListener('hashchange', handleRoute);

    // Back button
    backBtn.addEventListener('click', () => {
        window.history.back();
    });

    // Settings button
    settingsBtn.addEventListener('click', () => {
        navigate('/settings');
    });

    // Bottom nav clicks
    bottomNav.addEventListener('click', (e) => {
        const navItem = e.target.closest('.nav-item');
        if (navItem) {
            updateActiveNav(navItem.getAttribute('href'));
        }
    });

    // Subscribe to settings changes for theme
    subscribe('settings', (settings) => {
        if (settings) applyTheme(settings.theme);
    });
}

/**
 * Handle route changes
 */
/**
 * Find route configuration for a path
 * @param {string} path 
 * @returns {object} { route, params }
 */
function findRoute(path) {
    let route = routes[path];
    let params = {};

    if (!route) {
        for (const [pattern, config] of Object.entries(routes)) {
            if (config.dynamic) {
                const regex = new RegExp('^' + pattern.replace(/:(\w+)/g, '([^/]+)') + '$');
                const match = path.match(regex);
                if (match) {
                    route = config;
                    const paramNames = pattern.match(/:(\w+)/g) || [];
                    paramNames.forEach((name, index) => {
                        params[name.slice(1)] = match[index + 1];
                    });
                    break;
                }
            }
        }
    }
    return { route, params };
}

function handleRoute() {
    const hash = window.location.hash.slice(1) || '/';
    const [path, queryString] = hash.split('?');

    // Parse query parameters
    const params = new URLSearchParams(queryString || '');
    routeParams = Object.fromEntries(params);

    // Find matching route
    const { route, params: dynamicParams } = findRoute(path);

    if (!route) {
        // 404 - redirect to home
        navigate('/');
        return;
    }

    currentRoute = path;
    routeParams = { ...routeParams, ...dynamicParams };

    // Update UI
    updateHeader(route);
    updateActiveNav(path);

    // Render view
    renderView(route);
}

/**
 * Navigate to a route
 * @param {string} path 
 * @param {object} params 
 */
export function navigate(path, params = {}) {
    let hash = path;
    if (Object.keys(params).length > 0) {
        const searchParams = new URLSearchParams(params);
        hash += '?' + searchParams.toString();
    }
    window.location.hash = hash;
}

/**
 * Update header based on route
 * @param {object} route 
 */
function updateHeader(route) {
    headerTitle.textContent = route.title;

    // Show back button for nested routes
    const showBack = currentRoute !== '/' &&
        currentRoute !== '/portfolio' &&
        currentRoute !== '/transactions' &&
        currentRoute !== '/cash';

    backBtn.classList.toggle('hidden', !showBack);

    // Hide settings button on settings page
    settingsBtn.classList.toggle('hidden', currentRoute === '/settings');
}

/**
 * Update active nav item
 * @param {string} path 
 */
function updateActiveNav(path) {
    const navItems = bottomNav.querySelectorAll('.nav-item');
    const basePath = path.startsWith('/stock') ? '/portfolio' : path;

    navItems.forEach(item => {
        const href = item.getAttribute('href').slice(1) || '/';
        item.classList.toggle('active', href === basePath);
    });
}

/**
 * Render a view
 * @param {object} route 
 */
async function renderView(route, silent = false) {
    if (!silent) {
        mainContent.innerHTML = '<div class="loading-spinner"><div class="spinner"></div></div>';
    }

    try {
        const html = await route.render(routeParams);
        mainContent.innerHTML = `<div class="view">${html}</div>`;

        // Dispatch event for view-specific initialization
        const event = new CustomEvent('viewRendered', {
            detail: { route: currentRoute, params: routeParams }
        });
        document.dispatchEvent(event);

        // Scroll to top
        mainContent.scrollTop = 0;
    } catch (error) {
        console.error('Failed to render view:', error);
        mainContent.innerHTML = `
            <div class="view">
                <div class="empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/>
                        <line x1="12" y1="8" x2="12" y2="12"/>
                        <line x1="12" y1="16" x2="12.01" y2="16"/>
                    </svg>
                    <h3>Something went wrong</h3>
                    <p>Failed to load this page. Please try again.</p>
                    <button class="btn btn-primary" onclick="location.reload()">Reload</button>
                </div>
            </div>
        `;
    }
}

/**
 * Show loading spinner
 */
function showLoading() {
    if (mainContent) {
        mainContent.innerHTML = '<div class="loading-spinner"><div class="spinner"></div></div>';
    }
}

/**
 * Show error message
 * @param {string} message 
 */
function showError(message) {
    if (mainContent) {
        mainContent.innerHTML = `
            <div class="view">
                <div class="empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/>
                        <line x1="12" y1="8" x2="12" y2="12"/>
                        <line x1="12" y1="16" x2="12.01" y2="16"/>
                    </svg>
                    <h3>Error</h3>
                    <p>${message}</p>
                </div>
            </div>
        `;
    }
}

/**
 * Apply theme
 * @param {string} theme 
 */
function applyTheme(theme) {
    const html = document.documentElement;

    if (!theme) {
        const state = getState();
        theme = state.settings?.theme || 'auto';
    }

    html.removeAttribute('data-theme');
    html.classList.remove('auto-theme');

    if (theme === 'auto') {
        html.classList.add('auto-theme');
    } else if (theme === 'light') {
        html.setAttribute('data-theme', 'light');
    }
    // dark is default, no attribute needed
}

/**
 * Show toast notification
 * @param {string} message 
 * @param {string} type - 'success', 'error', 'warning'
 * @param {number} duration 
 */
export function showToast(message, type = 'success', duration = 3000) {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
        <span>${message}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('toast-exit');
        setTimeout(() => toast.remove(), 200);
    }, duration);
}

/**
 * Show modal
 * @param {string} content 
 * @param {object} options 
 * @returns {Promise}
 */
export function showModal(content, options = {}) {
    return new Promise((resolve) => {
        const container = document.getElementById('modalContainer');
        container.innerHTML = `
            <div class="modal">
                <div class="modal-handle"></div>
                ${content}
            </div>
        `;
        container.classList.remove('hidden');

        // Close on backdrop click
        const closeModal = (result) => {
            container.classList.add('hidden');
            container.innerHTML = '';
            resolve(result);
        };

        container.addEventListener('click', (e) => {
            if (e.target === container) {
                closeModal(null);
            }
        });

        // Expose close function
        window.closeModal = closeModal;
    });
}

/**
 * Hide modal
 */
export function hideModal() {
    const container = document.getElementById('modalContainer');
    container.classList.add('hidden');
    container.innerHTML = '';
}

/**
 * Get current route parameters
 * @returns {object}
 */
export function getRouteParams() {
    return { ...routeParams };
}

// Initialize app when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
