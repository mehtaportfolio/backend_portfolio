import { supabase } from '../db/supabaseClient.js';
import { login, sessionData, smartApi, ensureSmartApi } from './angelOneService.js';

let priceUpdateInterval = null;
let marketHoursCheckInterval = null;
let isUpdating = false;

/**
 * Get market hours check times
 * Market open: 9:15 AM IST (Monday-Friday)
 * Market close: 3:30 PM IST (Monday-Friday)
 */
function isMarketOpen() {
  const now = new Date();
  const istTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  
  const dayOfWeek = istTime.getDay();
  const hours = istTime.getHours();
  const minutes = istTime.getMinutes();
  const timeInMinutes = hours * 60 + minutes;
  
  // Monday (1) to Friday (5)
  if (dayOfWeek < 1 || dayOfWeek > 5) {
    return false; // Weekend
  }
  
  // Market hours: 9:15 AM (555 minutes) to 3:30 PM (930 minutes)
  const marketOpenTime = 9 * 60 + 15;  // 555
  const marketCloseTime = 15 * 60 + 30; // 930
  
  return timeInMinutes >= marketOpenTime && timeInMinutes <= marketCloseTime;
}

/**
 * Get all unique symbols and their tokens from equity_positions
 */
async function getSymbolTokens() {
  try {
    const { data, error } = await supabase
      .from('equity_positions')
      .select('symbol');

    if (error) {
      console.error('[LivePrice] Error fetching symbols:', error.message);
      return [];
    }

    const symbols = [...new Set((data || []).map(p => p.symbol))];
    
    if (symbols.length === 0) {
      return [];
    }

    // Get symbol_token for all symbols
    const { data: stockData, error: stockError } = await supabase
      .from('stock_master')
      .select('symbol, symbol_token')
      .in('symbol', symbols);

    if (stockError) {
      console.error('[LivePrice] Error fetching symbol tokens:', stockError.message);
      return [];
    }

    const tokens = (stockData || [])
      .filter(s => s.symbol_token)
      .map(s => ({
        symbol: s.symbol,
        token: s.symbol_token.trim()
      }));

    return tokens;
  } catch (err) {
    console.error('[LivePrice] getSymbolTokens error:', err.message);
    return [];
  }
}

/**
 * Fetch live prices from Angel One API
 */
async function fetchLivePrices() {
  console.log('[LivePrice] Angel One live price polling is disabled; skipping equity_positions updates.');
  return;
}

/**
 * Update last_price in equity_positions for a symbol
 */
async function updatePrice(symbol, lastPrice) {
  console.log(`[LivePrice] Skipping price write for ${symbol}; equity_positions updates are handled elsewhere.`);
}

/**
 * Update all positions with closing price when market closes
 */
async function updateClosingPrices() {
  console.log('[LivePrice] Closing-price update is disabled; skipping equity_positions writes.');
}

/**
 * Initialize live price service with polling
 */
export async function initializeLivePriceService() {
  try {
    console.log('[LivePrice] Initializing Angel One live price service (polling mode)...');

    // Check market hours every minute and update prices every 5 seconds during market hours
    marketHoursCheckInterval = setInterval(async () => {
      const open = isMarketOpen();

      if (open) {
        // During market hours: fetch prices every 5 seconds
        if (!priceUpdateInterval) {
          console.log('[LivePrice] Market open, starting price polling (every 5 seconds)...');
          
          // Fetch immediately
          await fetchLivePrices();
          
          // Then set interval for subsequent updates
          priceUpdateInterval = setInterval(fetchLivePrices, 5000); // 5 seconds
        }
      } else {
        // Market closed: stop polling and update with closing prices
        if (priceUpdateInterval) {
          console.log('[LivePrice] Market closed, stopping polling...');
          clearInterval(priceUpdateInterval);
          priceUpdateInterval = null;
          
          // Update with closing prices once
          await updateClosingPrices();
        }
      }
    }, 60000); // Check every minute

    // Initial check
    if (isMarketOpen()) {
      console.log('[LivePrice] Market is open, starting price updates...');
      await fetchLivePrices();
      priceUpdateInterval = setInterval(fetchLivePrices, 5000);
    } else {
      console.log('[LivePrice] Market is closed, will start polling at market open');
    }
  } catch (err) {
    console.error('[LivePrice] initializeLivePriceService error:', err.message);
  }
}

/**
 * Stop live price service
 */
export function stopLivePriceService() {
  if (priceUpdateInterval) {
    clearInterval(priceUpdateInterval);
    priceUpdateInterval = null;
  }
  if (marketHoursCheckInterval) {
    clearInterval(marketHoursCheckInterval);
    marketHoursCheckInterval = null;
  }
  console.log('[LivePrice] Service stopped');
}

export default { initializeLivePriceService, stopLivePriceService };
