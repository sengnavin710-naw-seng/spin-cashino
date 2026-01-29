// Rate Limiting Middleware
// ป้องกัน spam และ abuse

// Simple in-memory rate limiter (no external package needed)
const rateLimitStore = new Map();

// Clean up old entries every 5 minutes
setInterval(() => {
    const now = Date.now();
    for (const [key, data] of rateLimitStore.entries()) {
        if (now - data.startTime > 60 * 60 * 1000) { // 1 hour
            rateLimitStore.delete(key);
        }
    }
}, 5 * 60 * 1000);

/**
 * Create rate limiter middleware
 * @param {Object} options
 * @param {number} options.windowMs - Time window in milliseconds
 * @param {number} options.max - Max requests per window
 * @param {string} options.message - Error message
 */
function createRateLimiter(options = {}) {
    const windowMs = options.windowMs || 60 * 1000; // 1 minute default
    const max = options.max || 100; // 100 requests default
    const message = options.message || 'Too many requests, please try again later.';

    return (req, res, next) => {
        // Get client identifier (IP + optional user)
        const ip = req.ip || req.connection.remoteAddress || 'unknown';
        const userId = req.session?.user?.id || req.session?.admin?.id || '';
        const key = `${ip}_${userId}_${req.path}`;

        const now = Date.now();
        let data = rateLimitStore.get(key);

        if (!data || (now - data.startTime > windowMs)) {
            // Reset or create new window
            data = { count: 1, startTime: now };
            rateLimitStore.set(key, data);
        } else {
            data.count++;
        }

        // Set rate limit headers
        res.setHeader('X-RateLimit-Limit', max);
        res.setHeader('X-RateLimit-Remaining', Math.max(0, max - data.count));
        res.setHeader('X-RateLimit-Reset', new Date(data.startTime + windowMs).toISOString());

        if (data.count > max) {
            console.log(`[RateLimit] Blocked: ${key} (${data.count}/${max})`);
            return res.status(429).json({
                ok: false,
                message: message,
                retryAfter: Math.ceil((data.startTime + windowMs - now) / 1000)
            });
        }

        next();
    };
}

// Pre-configured limiters for different use cases
const limiters = {
    // Strict limiter for spin (5 spins per minute per user)
    spin: createRateLimiter({
        windowMs: 60 * 1000,
        max: 10,
        message: 'ကစားမှု များလွန်းနေသည်၊ ခဏစောင့်ပါ (Too many spins, please wait)'
    }),

    // Auth limiter (10 attempts per minute)
    auth: createRateLimiter({
        windowMs: 60 * 1000,
        max: 10,
        message: 'Login attempts exceeded, please wait a moment'
    }),

    // Admin code generation (20 per minute)
    codeGenerate: createRateLimiter({
        windowMs: 60 * 1000,
        max: 20,
        message: 'Code generation limit reached, please wait'
    }),

    // General API (100 per minute)
    general: createRateLimiter({
        windowMs: 60 * 1000,
        max: 100,
        message: 'Too many requests, please slow down'
    })
};

module.exports = { createRateLimiter, limiters };
