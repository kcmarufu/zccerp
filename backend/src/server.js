/**
 * Express Server Entry Point
 * Finance Module - ERP System
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { testConnection, logger } = require('./config/database');
const routes = require('./routes');
const leaveAccrualScheduler = require('./scheduler/leaveAccrual.scheduler');
const zeroRateLeaveScheduler = require('./scheduler/zeroRateLeave.scheduler');
const budgetReservationScheduler = require('./scheduler/budgetReservation.scheduler');
const approverDigestScheduler = require('./scheduler/approverDigest.scheduler');

const app = express();
const PORT = process.env.PORT || 5000;

// Trust the first proxy (Nginx) so that express-rate-limit can correctly
// identify client IPs from the X-Forwarded-For header.
app.set('trust proxy', 1);

// Security middleware
app.use(helmet());
const _corsAllowed = (process.env.CORS_ORIGIN || 'http://localhost:3000').split(',').map(s => s.trim());
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (server-to-server, curl, health checks)
    if (!origin || _corsAllowed.includes(origin)) return callback(null, origin || true);
    // Unknown origin — don't set ACAO; browser will enforce the block
    callback(null, false);
  },
  credentials: true
}));

// General API rate limiter.
//
// Counted per signed-in user, not per IP. Everyone in the office reaches the
// server through the same internet connection, so an IP-based limit made the
// whole organisation share one budget — normal use (notification polling,
// queue refreshes, page loads) exhausted it and people got "Too many requests".
// Requests without a valid token (e.g. probing) are still limited per IP.
const userIdFromToken = (req) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  try {
    return jwt.verify(header.slice(7), process.env.JWT_SECRET).userId || null;
  } catch {
    return null; // expired/invalid — fall back to the IP
  }
};

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: (req) => (userIdFromToken(req)
    ? parseInt(process.env.RATE_LIMIT_MAX_PER_USER) || 1500
    : parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 300),
  keyGenerator: (req) => {
    const userId = userIdFromToken(req);
    return userId ? `user:${userId}` : `ip:${req.ip}`;
  },
  message: { success: false, error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false
});

// Strict auth rate limiter — 15 login attempts per 15 minutes per IP
// This blocks brute-force attacks on the login endpoint
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15,
  message: { success: false, error: 'Too many login attempts. Please wait 15 minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Only count failed attempts toward the limit
});

// Apply auth limiter first (for auth routes)
app.use('/api/auth/', authLimiter);

// Apply general limiter to all other API routes
app.use('/api/', (req, res, next) => {
  // Skip auth routes as they already have their own limiter
  if (req.path.includes('/auth/')) {
    return next();
  }
  return limiter(req, res, next);
});

// Body parsing — 2mb max (file uploads use multipart, not JSON)
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Prevent browsers and proxies from caching any API response.
// Without this, a shared device could serve one user's private data to the next
// user who opens the same URL (e.g. GET /api/requests).
app.use('/api/', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// API routes
app.use('/api', routes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  
  res.status(err.status || 500).json({
    success: false,
    error: process.env.NODE_ENV === 'production' 
      ? 'Internal server error' 
      : err.message
  });
});

// Start server
const startServer = async () => {
  try {
    // Test database connection
    await testConnection();
    
    // Bind to loopback only: nginx is the sole client (it proxies to
    // 127.0.0.1:5000), so the API has no reason to answer on the public
    // interface. It was listening on 0.0.0.0, which meant the only thing
    // standing between the unencrypted API and the internet was the ufw rule
    // set — one accidental `ufw allow 5000` or a firewall reset away from
    // exposing every endpoint directly, bypassing Cloudflare and TLS.
    const HOST = process.env.BIND_HOST || '127.0.0.1';
    app.listen(PORT, HOST, () => {
      logger.info(`Server running on port ${PORT}`);
      console.log(`
╔═══════════════════════════════════════════════════════════════╗
║           Finance Module - ERP System                         ║
║           Server started successfully                         ║
╠═══════════════════════════════════════════════════════════════╣
║  Port: ${PORT}                                                  ║
║  Environment: ${process.env.NODE_ENV || 'development'}                              ║
║  Database: Connected                                          ║
╚═══════════════════════════════════════════════════════════════╝
      `);

      // Start leave accrual scheduler (fires monthly on the 25th)
      leaveAccrualScheduler.start();

      // Reject approved requests whose 10-working-day budget reservation ran out
      budgetReservationScheduler.start();

      // Reject pending leave raised from zero-accrual-rate accounts (boot + hourly)
      zeroRateLeaveScheduler.start();

      // Approver email digest: queued desk emails go out at 08:00 and 14:00 Harare
      approverDigestScheduler.start();
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received. Shutting down gracefully...');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received. Shutting down gracefully...');
  process.exit(0);
});

module.exports = app;
