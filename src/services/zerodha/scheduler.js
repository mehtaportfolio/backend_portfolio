import cron from 'node-cron';
import tokenManager from './tokenManager.js';
import logger from './logger.js';
import fundService from './fundService.js';
import logEmitter from '../../utils/logger.js';

/**
 * Sets up scheduled tasks for Zerodha
 */
const initializeZerodhaScheduler = () => {
    logger.info('Initializing Zerodha daily scheduler...');

    // Schedule login at 8:00 AM IST every day
    cron.schedule('0 8 * * *', async () => {
        logger.info('Running scheduled Zerodha login and token refresh for all accounts (8:00 AM IST)...');
        const accounts = ['PM', 'PDM', 'PSM'];
        for (const account of accounts) {
            try {
                logger.info(`Starting scheduled refresh for ${account}...`);
                await tokenManager.refreshAccessToken(account);
                logger.info(`Scheduled Zerodha login and token refresh successful for ${account}`);
                await logEmitter.logScriptRun('zerodha_login_refresh', 'success', null, 'system');
            } catch (error) {
                logger.error(`Scheduled Zerodha login failed for ${account}: ${error.message}`, error);
                await logEmitter.logScriptRun('zerodha_login_refresh', 'failed', error.message, 'system');
            }
        }
    }, {
        scheduled: true,
        timezone: "Asia/Kolkata"
    });

    // Schedule Daily Fund Fetch - 4:00 PM IST
    cron.schedule('0 16 * * *', async () => {
        logger.info('Running scheduled Zerodha fund value fetch (4:00 PM IST)...');
        try {
            await fundService.fetchAndLogZerodhaFunds();
            await logEmitter.logScriptRun('zerodha_fund_fetch', 'success', null, 'system');
        } catch (error) {
            logger.error(`Scheduled Zerodha fund fetch failed: ${error.message}`);
            await logEmitter.logScriptRun('zerodha_fund_fetch', 'failed', error.message, 'system');
        }
    }, {
        scheduled: true,
        timezone: "Asia/Kolkata"
    });

    // Optional: Schedule a health check or token validation at 8:15 AM IST
    cron.schedule('15 8 * * *', async () => {
        const accounts = ['PM', 'PDM', 'PSM'];
        logger.info('Running Zerodha token health check (8:15 AM IST)...');
        for (const account of accounts) {
            try {
                await tokenManager.loadTokenFromDB(account);
                const isValid = tokenManager.isTokenValid();
                logger.info(`Zerodha Token Health Check for ${account} (8:15 AM IST): ${isValid ? 'VALID' : 'INVALID'}`);
                if (!isValid) {
                    logger.warn(`Token invalid for ${account} at health check, attempting emergency refresh...`);
                    await tokenManager.refreshAccessToken(account);
                }
                await logEmitter.logScriptRun('zerodha_token_health_check', 'success', null, 'system');
            } catch (error) {
                logger.error(`Health check failed for ${account}`, error);
                await logEmitter.logScriptRun('zerodha_token_health_check', 'failed', error.message, 'system');
            }
        }
    }, {
        scheduled: true,
        timezone: "Asia/Kolkata"
    });

    // Re-initiate token generation every 15 minutes for each account whose
    // stored token is missing or whose updated_at date is not today in IST.
    cron.schedule('*/15 * * * *', async () => {
        const accounts = ['PM', 'PDM', 'PSM'];
        logger.info('Checking Zerodha tokens for stale accounts...');

        for (const account of accounts) {
            try {
                await tokenManager.loadTokenFromDB(account);
                const isValid = tokenManager.isTokenUpdatedToday(account);

                if (isValid) {
                    logger.debug(`Zerodha token for ${account} is already updated today.`);
                    continue;
                }

                logger.warn(`Zerodha token for ${account} is stale or missing. Initiating refresh...`);
                await tokenManager.refreshAccessToken(account);
                logger.info(`Zerodha token refresh completed for stale account ${account}`);
                await logEmitter.logScriptRun('zerodha_stale_token_refresh', 'success', null, 'system');
            } catch (error) {
                logger.error(`Stale-token refresh failed for ${account}: ${error.message}`, error);
                await logEmitter.logScriptRun('zerodha_stale_token_refresh', 'failed', error.message, 'system');
            }
        }
    }, {
        scheduled: true,
        timezone: "Asia/Kolkata"
    });

    logger.info('Zerodha scheduler successfully initialized: daily refresh at 8:00 AM IST and stale-token recovery every 15 minutes');
};

export default initializeZerodhaScheduler;
