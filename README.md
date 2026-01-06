# StocksMD - Portfolio Tracker

StocksMD is a sleek, modern, and privacy-focused stocks portfolio tracker designed as a Progressive Web App (PWA). It allows you to track your holdings across multiple currencies, manage cash flows, and visualize your portfolio's performance without a complex backend or data collection.

![StocksMD App Icon](./icon.png)

## ✨ Features

-   **📈 Comprehensive Dashboard**: A premium overview of your total portfolio value, all-time gain/loss, and daily performance.
-   **💹 Multi-Currency Support**: Record trades in any currency and view your total portfolio in your preferred display currency (USD, PHP, EUR, etc.) with automatic forex conversion.
-   **💰 Cash Flow Management**: Detailed tracking of deposits, withdrawals, fees, and income across different currencies.
-   **🔄 Stock Splits**: Robust handling of stock splits to maintain accurate share counts and cost basis history.
-   **🛡️ Privacy First**: Your data stays on your device. All information is stored in your browser's IndexedDB. No server-side storage or tracking.
-   **📥 Data Portability**: Easily export your entire portfolio as a JSON file and import it on other devices.
-   **📱 PWA Ready**: Install as a native app on iOS, Android, or Desktop. Works offline using Service Workers.
-   **🌓 Dark Mode**: A premium, high-contrast dark theme designed for modern displays.

## 🚀 Getting Started

StocksMD is built with vanilla web technologies and requires no build step.

### Local Development

1. Clone or download the repository.
2. Serve the files using any local web server.
    ```bash
    # Example using Python
    python3 -m http.server 8080
    ```
3. Open `http://localhost:8080` in your browser.

### API Configuration

To get live stock prices, you'll need a free API key from [Alpha Vantage](https://www.alphavantage.co/support/#api-key).
1. Go to **Settings** in the app.
2. Enter your Alpha Vantage API key.
3. Your prices will now sync automatically.

## 🛠️ Technology Stack

-   **Structure**: Semantic HTML5
-   **Logic**: Vanilla JavaScript (ES6+ Modules)
-   **Styling**: Modern CSS3 (CSS Variables, Flexbox, Grid)
-   **Storage**: IndexedDB (Local database)
-   **Persistence**: PWA (Service Workers, Manifest)
-   **API**: [Alpha Vantage](https://www.alphavantage.co/) for Market Data

## 📱 Installation

### iOS
1. Open the app in Safari.
2. Tap the **Share** button.
3. Select **"Add to Home Screen"**.

### Android / Chrome
1. Open the app in Chrome.
2. Tap the **three dots** (menu).
3. Select **"Install app"** or **"Add to Home Screen"**.

## ⚖️ License

MIT
