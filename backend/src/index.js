require('dotenv').config()
const fs = require('fs')
const path = require('path')
const express = require('express')

// Ensure upload directory exists
fs.mkdirSync(path.join(__dirname, '../uploads'), { recursive: true })
const cors = require('cors')
const helmet = require('helmet')
const rateLimit = require('express-rate-limit')
const errorHandler = require('./middleware/errorHandler')

const transactionsRouter = require('./routes/transactions')
const metricsRouter = require('./routes/metrics')
const forecastRouter = require('./routes/forecast')
const riskRouter = require('./routes/risk')
const reportRouter = require('./routes/report')
const businessesRouter = require('./routes/businesses')
const simulateRouter = require('./routes/simulate')
const chatRouter = require('./routes/chat')
const usageRouter = require('./routes/usage')

const app = express()
const PORT = process.env.PORT || 3000

// Railway/Vercel sit behind a reverse proxy — trust the first hop's
// X-Forwarded-For so req.ip and rate limiting key off the real client,
// not the proxy (otherwise every user shares one IP-based bucket).
app.set('trust proxy', 1)

// 1. Security headers
app.use(helmet())

// 2. CORS — whitelist frontend origins (comma-separated env var, always includes localhost)
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  ...(process.env.FRONTEND_ORIGIN
    ? process.env.FRONTEND_ORIGIN.split(',').map(o => o.trim().replace(/\/$/, ''))
    : []),
]
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (curl, mobile apps, Render health checks)
    if (!origin) return callback(null, true)
    if (allowedOrigins.includes(origin)) return callback(null, true)
    callback(new Error(`CORS: origin ${origin} not allowed`))
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}))

// 3. Global rate limiter — 200 req / 15 min / IP
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
})
app.use(globalLimiter)

// 4. Body parsing
app.use(express.json())

app.use('/api/transactions', transactionsRouter)
app.use('/api/metrics', metricsRouter)
app.use('/api/forecast', forecastRouter)
app.use('/api/risk', riskRouter)
app.use('/api/report', reportRouter)
app.use('/api/businesses', businessesRouter)
app.use('/api/simulate', simulateRouter)
app.use('/api/chat', chatRouter)
app.use('/api/usage', usageRouter)

app.get('/health', (_, res) => res.json({ status: 'ok' }))

// Touches the database so scheduled pings count as activity (keeps the
// Supabase free-tier project from auto-pausing). No data is returned.
app.get('/health/db', async (_, res) => {
  try {
    await require('./lib/prisma').$queryRaw`select 1`
    res.json({ status: 'ok', db: 'up' })
  } catch {
    res.status(503).json({ status: 'error', db: 'down' })
  }
})

app.use(errorHandler)

app.listen(PORT, () => {
  console.log(`RunwayIQ backend running on http://localhost:${PORT}`)
})
