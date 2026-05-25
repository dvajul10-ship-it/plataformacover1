const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'PlataformaCover2026SecretKey';

function generateToken(user) {
    return jwt.sign(
        { id: user.id, username: user.username, role: user.role, employeeId: user.employee_id },
        JWT_SECRET,
        { expiresIn: '24h' }
    );
}

function verifyToken(req, res, next) {
    const header = req.headers['authorization'];
    if (!header) return res.status(401).json({ error: 'Token requerido' });

    const token = header.startsWith('Bearer ') ? header.slice(7) : header;
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (e) {
        return res.status(401).json({ error: 'Token inválido o expirado' });
    }
}

function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'No autenticado' });
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'No tienes permisos para esta acción' });
        }
        next();
    };
}

module.exports = { generateToken, verifyToken, requireRole, JWT_SECRET };
