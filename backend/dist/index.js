import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import authRouter from './routes/auth.js';
import metaRouter from './routes/meta.js';
const app = express();
const port = Number(process.env.PORT ?? 4000);
app.use(cors({
    origin: process.env.CORS_ORIGIN?.split(',').map((item) => item.trim()) ?? true,
    credentials: true,
}));
app.use(express.json());
app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
});
app.use('/api/auth', authRouter);
app.use('/api/meta', metaRouter);
app.use((_req, res) => {
    res.status(404).json({ ok: false, error: 'Not found' });
});
app.listen(port, () => {
    console.log(`API running on http://localhost:${port}`);
});
