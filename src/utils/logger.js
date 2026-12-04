import { EventEmitter } from 'events';

const EXCLUDED_SCRIPT_LOG_SERVICES = new Set([
    'angelone_live_price_reconnect',
    'angelone_market_data_sync',
    'nse_index_updater'
]);

export function shouldCreateScriptLogEntry(previousRunAt, now = new Date()) {
    return true;
}

class LogEmitter extends EventEmitter {
    log(message) {
        const timestamp = new Date().toLocaleTimeString();
        const formattedMessage = `[${timestamp}] ${message}`;
        console.log(formattedMessage);
        this.emit('log', formattedMessage);
    }

    /**
     * Logs the script execution details to the script_logs table for every run,
     * except for the explicitly excluded services.
     */
    async logScriptRun(serviceName, status, errorDetails = null, runBy = 'system') {
        try {
            if (EXCLUDED_SCRIPT_LOG_SERVICES.has(serviceName)) {
                return;
            }

            const { supabase } = await import('../db/supabaseClient.js');
            const { error } = await supabase
                .from('script_logs')
                .insert({
                    service_name: serviceName,
                    status: status,
                    error_details: errorDetails,
                    run_by: runBy
                });
            if (error) console.error(`Error logging script run for ${serviceName}:`, error);
        } catch (err) {
            console.error(`Unexpected error logging script run for ${serviceName}:`, err);
        }
    }
}

const logEmitter = new LogEmitter();
export default logEmitter;
