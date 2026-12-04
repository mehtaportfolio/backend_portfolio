import express from 'express';
import multer from 'multer';
import fs from 'fs';
import { processCAS } from '../services/casService.js';
import { fetchAndProcessGmailCAS } from '../services/gmailCasService.js';
import authMiddleware from '../middleware/auth.js';
import logEmitter from '../utils/logger.js';

const router = express.Router();

// Memory storage is better for processing small files without leaving local leftovers
const storage = multer.memoryStorage();
const upload = multer({ storage });

/**
 * POST /api/cas/upload
 * Expects 'file' as CAS PDF and 'accountName' in the body
 */
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const { accountName } = req.body;
    if (!accountName) {
      return res.status(400).json({ error: "Account name is required" });
    }

    const buffer = req.file.buffer;
    const result = await processCAS(buffer, accountName);

    res.json(result);
  } catch (err) {
    console.error("CAS Processing ERROR:", err);
    res.status(500).json({
      error: err.message || "CAS processing failed",
    });
  }
});

/**
 * POST /api/cas/gmail-fetch
 * Connects to Gmail and fetches latest CAS
 */
router.post('/gmail-fetch', async (req, res) => {
  const { accountName } = req.body;
  try {
    if (!accountName) {
      return res.status(400).json({ error: "Account name is required" });
    }

    const result = await fetchAndProcessGmailCAS(accountName);
    if (result.success) {
      await logEmitter.logScriptRun('gmailCasService', 'success', null, `manual_${accountName}`);
    } else {
      await logEmitter.logScriptRun('gmailCasService', 'failed', result.message, `manual_${accountName}`);
    }
    res.json(result);
  } catch (err) {
    console.error("CAS Gmail-Fetch ERROR:", err);
    await logEmitter.logScriptRun('gmailCasService', 'failed', err.message, `manual_${accountName}`);
    res.status(500).json({
      error: err.message || "CAS gmail-fetch failed",
    });
  }
});

/**
 * GET /api/cas/script-logs
 * Fetches script logs with optional filters
 */
router.get('/script-logs', authMiddleware, async (req, res) => {
  try {
    const { serviceName, status, month, page, limit } = req.query;
    const { supabase } = await import('../db/supabaseClient.js');

    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 6, 1), 100);

    const buildFilters = (queryBuilder) => {
      let filteredQuery = queryBuilder;

      if (serviceName) {
        filteredQuery = filteredQuery.eq('service_name', serviceName);
      }
      if (status) {
        filteredQuery = filteredQuery.eq('status', status);
      }
      if (month) {
        const [year, monthNumber] = month.split('-').map(Number);
        const startDate = new Date(Date.UTC(year, monthNumber - 1, 1, 0, 0, 0)).toISOString();
        const endDate = new Date(Date.UTC(year, monthNumber, 0, 23, 59, 59)).toISOString();
        filteredQuery = filteredQuery.gte('created_at', startDate).lte('created_at', endDate);
      }

      return filteredQuery;
    };

    const countQuery = buildFilters(
      supabase.from('script_logs').select('*', { count: 'exact', head: true })
    );
    const { count, error: countError } = await countQuery;
    if (countError) throw countError;

    let dataQuery = buildFilters(
      supabase
        .from('script_logs')
        .select('*')
        .order('created_at', { ascending: false })
    );

    const from = (parsedPage - 1) * parsedLimit;
    const to = from + parsedLimit - 1;
    dataQuery = dataQuery.range(from, to);

    const { data, error } = await dataQuery;

    if (error) throw error;

    const serviceNamesQuery = buildFilters(
      supabase.from('script_logs').select('service_name')
    );
    const { data: serviceNameRows, error: serviceNamesError } = await serviceNamesQuery;
    if (serviceNamesError) throw serviceNamesError;

    const serviceNames = [...new Set((serviceNameRows || [])
      .map((row) => row.service_name)
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));

    res.json({
      data: data || [],
      serviceNames,
      totalCount: count || 0,
      page: parsedPage,
      limit: parsedLimit,
      totalPages: Math.max(1, Math.ceil((count || 0) / parsedLimit))
    });
  } catch (err) {
    console.error("Fetch Script Logs ERROR:", err);
    res.status(500).json({ error: err.message || "Failed to fetch logs" });
  }
});

/**
 * GET /api/cas/logs
 * SSE endpoint for live logs
 */
router.get('/logs', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const onLog = (message) => {
    res.write(`data: ${JSON.stringify({ message })}\n\n`);
  };

  logEmitter.on('log', onLog);

  req.on('close', () => {
    logEmitter.removeListener('log', onLog);
  });
});

export default router;
