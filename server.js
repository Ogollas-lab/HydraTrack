require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

// Import routes
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const reportRoutes = require('./routes/reports');
const dashboardRoutes = require('./routes/dashboard');
const siteInstructionRoutes = require('./routes/siteInstructions');
const milestoneRoutes = require('./routes/milestones');
const paymentRoutes = require('./routes/payments');
const geofenceRoutes = require('./routes/geofence');
const photoRoutes = require('./routes/photos');
const userRoutes = require('./routes/users');
const auditRoutes = require('./routes/audit');
const cronJobs = require('./cron');

const app = express();

// =============================================
// DATABASE CONNECTION POOL
// =============================================
let pool = null;
function isValidPgUrl(u) {
    try {
        const parsed = new URL(u);
        return /^postgres(?:ql)?:$/.test(parsed.protocol) && parsed.hostname && parsed.pathname.length > 1;
    } catch {
        return false;
    }
}
try {
    if (process.env.DATABASE_URL && isValidPgUrl(process.env.DATABASE_URL)) {
        pool = new Pool({
            connectionString: process.env.DATABASE_URL,
            ssl: { rejectUnauthorized: false },
            max: 20,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 2000,
        });
        app.locals.pool = pool;
        pool.connect((err, client, release) => {
            if (err) {
                console.error('Error connecting to database:', err.stack);
            } else {
                console.log(' Connected to PostgreSQL database');
                release();
            }
        });
    } else {
        console.warn(' Warning: DATABASE_URL is missing or invalid. API will start without DB.');
    }
} catch (e) {
    console.error(' Failed to initialize database pool:', e);
}

// =============================================
// MIDDLEWARE
// =============================================

// Security middleware
app.use(helmet({
    contentSecurityPolicy: false, // Disable for development
}));

// Compression for faster responses
app.use(compression());

// Logging
app.use(morgan('combined'));

// Rate limiting - prevent abuse
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: 'Too many requests from this IP, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

// Apply rate limiting to API routes
app.use('/api/', limiter);

// Body parser
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// CORS - allow specific origins
app.use(cors({
    origin: ['http://localhost:3001', 'http://localhost:3000', 'http://localhost:5000', 'http://localhost:5173'],
    credentials: true,
    optionsSuccessStatus: 200
}));

// =============================================
// CUSTOM MIDDLEWARE
// =============================================

// Authentication middleware (JWT verification)
const authenticateToken = require('./middleware/auth');

// Geofence verification middleware
const verifyGeofence = require('./middleware/geofence');

// Request logger middleware
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

// =============================================
// ROUTES
// =============================================

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).json({
        status: 'OK',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: process.env.NODE_ENV
    });
});

const path = require('path');
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', authenticateToken, projectRoutes);
app.use('/api/reports', authenticateToken, reportRoutes);
app.use('/api/dashboard', authenticateToken, dashboardRoutes);
app.use('/api/site-instructions', authenticateToken, siteInstructionRoutes);
app.use('/api/milestones', authenticateToken, milestoneRoutes);
app.use('/api/payments', authenticateToken, paymentRoutes);
app.use('/api/geofence', authenticateToken, geofenceRoutes);
app.use('/api/photos', authenticateToken, photoRoutes);
app.use('/api/users', authenticateToken, userRoutes);
app.use('/api/audit', authenticateToken, auditRoutes);

// Public routes (no auth required)
app.use('/api/public', require('./routes/public'));

// =============================================
// ERROR HANDLING
// =============================================

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'Route not found',
        path: req.path
    });
});

// Global error handler
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err.stack);
    
    // Log to audit table
    try {
        pool && pool.query(
            'INSERT INTO audit_log (user_id, action, entity_type, new_data) VALUES ($1, $2, $3, $4)',
            [req.user?.user_id || null, 'ERROR', 'SYSTEM', JSON.stringify({ error: err.message, stack: err.stack })]
        );
    } catch (auditErr) {
        console.error('Failed to log error to audit:', auditErr);
    }
    
    res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Internal server error',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
});

// =============================================
// START SERVER
// =============================================
const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
    console.log(` Maji-Metric API running on port ${PORT}`);
    console.log(` Environment: ${process.env.NODE_ENV}`);
    console.log(`🔗 http://localhost:${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM signal received: closing HTTP server');
    server.close(() => {
        console.log('HTTP server closed');
        pool.end(() => {
            console.log('Database pool closed');
            process.exit(0);
        });
    });
});

module.exports = app; // For testing
