import cron from 'node-cron';
import { supabase } from '../db/supabaseClient.js';
import { deleteRows } from '../db/queries.js';
import logEmitter from '../utils/logger.js';

export async function cleanupOldScriptLogs() {
    try {
        const threeMonthsAgo = new Date();
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
        const cutoffDate = threeMonthsAgo.toISOString();

        console.log(`[Maintenance] Cleaning up script_logs older than ${cutoffDate}...`);

        const { error, count } = await supabase
            .from('script_logs')
            .delete({ count: 'exact' })
            .lt('created_at', cutoffDate);

        if (error) throw error;

        console.log(`[Maintenance] Successfully cleaned up ${count ?? 0} old script_logs records`);
        await logEmitter.logScriptRun('maintenance_script_log_cleanup', 'success', null, 'system');
    } catch (error) {
        console.error(`[Maintenance] Failed to cleanup script_logs: ${error.message}`);
        await logEmitter.logScriptRun('maintenance_script_log_cleanup', 'failed', error.message, 'system');
    }
}

/**
 * Cleanup bank_transactions older than 3 months for Savings account type
 */
export async function cleanupSavingsTransactions() {
    try {
        const threeMonthsAgo = new Date();
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
        const dateStr = threeMonthsAgo.toISOString().split('T')[0];

        console.log(`[Maintenance] Cleaning up Savings bank_transactions older than ${dateStr}...`);
        
        const { error } = await deleteRows(supabase, 'bank_transactions', (q) => 
            q.lt('txn_date', dateStr).eq('account_type', 'Savings')
        );

        if (error) throw error;
        console.log(`[Maintenance] Successfully cleaned up old Savings bank_transactions records`);
        await logEmitter.logScriptRun('maintenance_savings_cleanup', 'success', null, 'system');
    } catch (error) {
        console.error(`[Maintenance] Failed to cleanup Savings bank_transactions: ${error.message}`);
        await logEmitter.logScriptRun('maintenance_savings_cleanup', 'failed', error.message, 'system');
    }
}

/**
 * Initialize maintenance schedules
 */
export function initMaintenanceService() {
    console.log('[Maintenance] Initializing maintenance service...');

    // Schedule cleanup at 1:00 AM IST daily
    cron.schedule('0 1 * * *', async () => {
        console.log('[Maintenance] Running scheduled Savings transaction cleanup (1:00 AM IST)...');
        await cleanupSavingsTransactions();
    }, {
        scheduled: true,
        timezone: "Asia/Kolkata"
    });

    // Schedule script log cleanup at midnight daily
    cron.schedule('0 0 * * *', async () => {
        console.log('[Maintenance] Running scheduled script log cleanup (12:00 AM IST)...');
        await cleanupOldScriptLogs();
    }, {
        scheduled: true,
        timezone: "Asia/Kolkata"
    });

    console.log('[Maintenance] Maintenance service initialized: 1:00 AM IST daily and midnight script log cleanup');
}

export default {
    cleanupSavingsTransactions,
    initMaintenanceService
};
