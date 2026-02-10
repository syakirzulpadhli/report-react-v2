import jwt from 'jsonwebtoken';
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret';
const JWT_EXPIRES_IN = (process.env.JWT_EXPIRES_IN ?? '7d');
export const signAccessToken = (userId) => jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
export const requireAuth = (req, res, next) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ ok: false, error: 'Unauthorized.' });
    }
    const token = header.slice(7);
    try {
        const payload = jwt.verify(token, JWT_SECRET);
        const userId = payload.sub ?? payload.id;
        if (!userId) {
            return res.status(401).json({ ok: false, error: 'Unauthorized.' });
        }
        ;
        req.userId = userId;
        return next();
    }
    catch (error) {
        return res.status(401).json({ ok: false, error: 'Unauthorized.' });
    }
};
