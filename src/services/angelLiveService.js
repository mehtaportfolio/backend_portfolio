import { SmartAPI, WebSocketV2 } from "smartapi-javascript";
import { WebSocketServer } from 'ws';
import cron from 'node-cron';
import { supabase } from '../db/supabaseClient.js';
import { fetchAllRows } from '../db/queries.js';
import { isMarketHours, login as angelLogin, sessionData as angelSession } from './angelOneService.js';
import logEmitter from '../utils/logger.js';

let smartWS = null;
let lastTicks = {};
let wss = null;
let clients = new Set();
let tokenToSymbolMap = {};
let equityPositionSymbols = new Set();
let isLoggingIn = false;

const dynamicSubscriptions = new Map();

async function refreshEquityPositionSymbols() {
  try {
    const { data, error } = await fetchAllRows(supabase, 'equity_positions', {
      select: 'symbol'
    });

    if (error) {
      console.error('[Angel] Error refreshing equity position symbols:', error.message);
      return;
    }

    equityPositionSymbols = new Set((data || [])
      .map(row => row.symbol)
      .filter(Boolean));
    try {
      // Debug sample
      const sample = Array.from(equityPositionSymbols).slice(0, 10);
      console.log(`[Angel] Refreshed equityPositionSymbols (${equityPositionSymbols.size}) sample:`, sample);
    } catch (e) {}
  } catch (err) {
    console.error('[Angel] refreshEquityPositionSymbols error:', err.message);
  }
}

function normalizeSymbol(symbol) {
  if (!symbol) return symbol;

  symbol = symbol.trim();

  const normalized = symbol.toUpperCase().endsWith('-EQ')
    ? symbol.slice(0, -3)
    : symbol;

  return normalized.trim().toUpperCase();
}

async function getEquityPositionTokens() {
  try {
    const { data: positions, error: positionError } = await supabase
      .from('equity_positions')
      .select('symbol, exchange');

    if (positionError) {
      console.error('[Angel] Error fetching equity positions:', positionError.message);
      return [];
    }

const uniquePositions = Array.from(
  new Map(
    (positions || [])
      .filter((row) => row.symbol)
      .map((row) => [row.symbol.trim(), row])
  ).values()
);

if (uniquePositions.length === 0) {
  return [];
}

const symbols = uniquePositions.map((row) =>
  normalizeSymbol(row.symbol)
);


    // Query `stock_master` for tokens matching stock_name.
    // We normalize exchange values later, because stock_master may store null or lowercase exchange names.
    const tokenRows = [];
    try {
      const { data: byName, error: byNameErr } = await supabase
        .from('stock_master')
        .select('stock_name, symbol_token, exchange, symbol')
        .in('stock_name', symbols);
      if (byNameErr) {
        console.error('[Angel] Error fetching from stock_master by stock_name:', byNameErr.message);
      } else if (byName && byName.length) {
        tokenRows.push(...byName);
      }
    } catch (e) {
      console.error('[Angel] Error querying stock_master for tokens:', e.message || e);
      return [];
    }

    // Deduplicate by stock_name + exchange
    const seen = new Set();
    const uniqueTokenRows = (tokenRows || []).filter(r => {
      if (!r || !r.stock_name) return false;
      const key = `${(r.stock_name || '').toString().trim()}|${(r.exchange || 'NSE').toString().trim()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const tokenMap = new Map();
    uniqueTokenRows
      .filter((row) => row.stock_name && row.symbol_token)
      .forEach((row) => {
        const stockNameKey = row.stock_name.trim();
        const exchangeKey = ((row.exchange || 'NSE').toString().trim() || 'NSE').toUpperCase();
        const tokenData = { token: row.symbol_token.toString().trim(), exchange: exchangeKey };

        tokenMap.set(`${stockNameKey}|${exchangeKey}`, tokenData);
        tokenMap.set(stockNameKey, tokenData);
      });

    // Debug: log how many tokens were found vs requested
    try {
      const requested = symbols.slice(0, 20);
      const found = uniqueTokenRows.map(r => `${r.stock_name}|${r.exchange}`).slice(0, 20);
      console.log(`[Angel] getEquityPositionTokens: requested ${symbols.length}, found ${uniqueTokenRows?.length || 0} in stock_master`);
      console.log('[Angel] requested sample:', requested);
      console.log('[Angel] found sample (from stock_master):', found);
    } catch (e) {}

    return uniquePositions
      .map((row) => {
        const exchangeKey = ((row.exchange || 'NSE').toString().trim() || 'NSE').toUpperCase();
        const normalizedSymbol = normalizeSymbol(row.symbol);

const symbolData =
  tokenMap.get(`${normalizedSymbol}|${exchangeKey}`) ||
  tokenMap.get(normalizedSymbol);
     
return {
          symbol: row.symbol,
          token: symbolData?.token,
          exchange: row.exchange || symbolData?.exchange || 'NSE'
        };
      })
      .filter((item) => item.token);
  } catch (err) {
    console.error('[Angel] getEquityPositionTokens error:', err.message);
    return [];
  }
}



// --- LOGIN ---
export async function loginToAngel() {
  console.log("[Angel] Live portfolio subscription is disabled; skipping Angel login and websocket startup.");
  return null;
}

// --- ANGEL WEBSOCKET ---
export function stopAngelWS() {
  if (smartWS) {
    try {
      smartWS.close();
    } catch (e) {
      // Ignore close errors while the feature is disabled
    }
    smartWS = null;
  }
}

async function startAngelWS() {
  console.log("[Angel] Live portfolio subscription is disabled; skipping websocket startup.");
  return;
}

// --- PORTFOLIO SUBSCRIPTION ---
async function subscribeToPortfolioStocks() {
  console.log('[Angel] Portfolio subscription is disabled; skipping equity_positions-based subscription.');
  return;
}

async function resubscribeAllTokens() {
  console.log('[Angel] Portfolio resubscription is disabled; skipping token resubscription.');
  return;
}

export async function subscribeSingleStock(symbol) {
  console.log(`[Angel] Single-stock subscription is disabled for ${symbol}; skipping.`);
  return false;
}


// --- TICK HANDLING ---
async function updateEquityPositionLastPrice(symbol, lastPrice) {
  console.log(`[Angel] Skipping equity_positions price update for ${symbol}; the other backend handles that.`);
}

function isHeartbeatMessage(msg) {
  if (typeof msg === 'string') {
    const normalized = msg.trim().toLowerCase();
    return normalized === 'pong' || normalized === 'ping' || normalized === 'heartbeat';
  }

  if (msg && typeof msg === 'object') {
    const possibleType =
      typeof msg.type === 'string' ? msg.type :
      typeof msg.messageType === 'string' ? msg.messageType :
      typeof msg.event === 'string' ? msg.event :
      null;

    if (possibleType) {
      const normalized = possibleType.trim().toLowerCase();
      return normalized === 'pong' || normalized === 'ping' || normalized === 'heartbeat';
    }
  }

  return false;
}

export function handleTick(msg) {
    try {
        if (isHeartbeatMessage(msg)) {
            return;
        }

        if (!msg || typeof msg !== 'object' || !msg.token) {
            return;
        }

        const rawToken = String(msg.token).replace(/"/g, '');
        const tokenEntry = tokenToSymbolMap[rawToken] || tokenToSymbolMap[rawToken.toString()];
        const symbol = tokenEntry ? (typeof tokenEntry === 'string' ? tokenEntry : tokenEntry.symbol) : null;

        if (!symbol) {
            return;
        }

        const lastPrice = parseFloat(msg.last_traded_price);
        if (Number.isNaN(lastPrice)) {
            return;
        }

        const tick = {
            symbol,
            ltp: lastPrice / 100
        };

        const previousTick = lastTicks[symbol];
        lastTicks[symbol] = tick;

        broadcast(tick);

        if (!previousTick || previousTick.ltp !== tick.ltp) {
            updateEquityPositionLastPrice(symbol, tick.ltp);
        }
    } catch (err) {
        // Ignore malformed tick payloads while the price-update feature is disabled
    }
}

// --- BROADCAST ---
function broadcast(tick) {
  clients.forEach((client) => {
    if (client.readyState === 1) { // OPEN
      // If client has subscribed to specific symbols, filter
      if (!client.symbols || client.symbols.includes(tick.symbol)) {
        client.send(JSON.stringify(tick));
      }
    }
  });
}

// --- CLIENT WEBSOCKET SERVER ---
export function initLivePriceServer(server) {
  wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const { pathname } = new URL(request.url, `http://${request.headers.host}`);

    if (pathname === '/ws/live-prices') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on("connection", (ws) => {
    clients.add(ws);

    // Initial check if we need to login (only if market is open)
    if (!angelSession && !isLoggingIn) {
      if (isMarketHours()) {
        loginToAngel();
      } else {
        console.log("[Angel] Live price requested outside market hours. Skipping login.");
      }
    }

    ws.on("message", (msg) => {
      try {
        const data = JSON.parse(msg);
        if (data.type === "subscribe") {
          ws.symbols = data.symbols;
          
          // Send cached ticks immediately
          ws.symbols.forEach(symbol => {
            if (lastTicks[symbol]) {
              ws.send(JSON.stringify(lastTicks[symbol]));
            }
          });
        }
      } catch (err) {
        console.error("❌ Error handling client message:", err.message);
      }
    });

    ws.on("close", () => {
      clients.delete(ws);
    });
    
    ws.on("error", (err) => {
      console.error("❌ Client WebSocket error:", err.message);
    });
  });

  // Schedule stop at 3:31 PM IST (Monday to Friday)
  cron.schedule('31 15 * * 1-5', async () => {
    console.log("⏰ [Cron] Market hours ended. Stopping Angel One Live prices...");
    try {
      stopAngelWS();
      await logEmitter.logScriptRun('angelone_live_price_stop', 'success', null, 'system');
    } catch (error) {
      await logEmitter.logScriptRun('angelone_live_price_stop', 'failed', error.message, 'system');
    }
  }, { timezone: "Asia/Kolkata" });

  // Schedule start at 9:15 AM IST (Monday to Friday)
  cron.schedule('15 9 * * 1-5', async () => {
    console.log("⏰ [Cron] Market hours started. Checking Angel One Live prices...");
    try {
      if (angelSession) {
        if (!smartWS) {
          console.log("[Angel] Session exists, starting WebSocket...");
          startAngelWS();
        }
      } else if (!isLoggingIn) {
        console.log("[Angel] Session missing, logging in...");
        loginToAngel();
      }
      await logEmitter.logScriptRun('angelone_live_price_start', 'success', null, 'system');
    } catch (error) {
      await logEmitter.logScriptRun('angelone_live_price_start', 'failed', error.message, 'system');
    }
  }, { timezone: "Asia/Kolkata" });

  // Periodic check during market hours to ensure we are connected (Every 5 mins)
  cron.schedule('*/5 9-15 * * 1-5', async () => {
    if (isMarketHours()) {
      try {
        if (angelSession) {
          if (!smartWS) {
            console.log("⏰ [Cron] Market is open, session exists but WebSocket missing. Starting...");
            startAngelWS();
          }
        } else if (!isLoggingIn) {
          console.log("⏰ [Cron] Market is open but Angel session missing. Retrying login...");
          loginToAngel();
        }
        await logEmitter.logScriptRun('angelone_live_price_reconnect', 'success', null, 'system');
      } catch (error) {
        await logEmitter.logScriptRun('angelone_live_price_reconnect', 'failed', error.message, 'system');
      }
    }
  }, { timezone: "Asia/Kolkata" });

  return wss;
}

export function getLivePrice(symbol) {
  return lastTicks[symbol]?.ltp || null;
}

export async function refreshAngelPositionSubscriptions() {
  console.log('[Angel] Live portfolio subscriptions are disabled; nothing to refresh.');
}
