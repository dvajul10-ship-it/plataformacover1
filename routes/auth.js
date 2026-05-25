const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../database');
const { generateToken, verifyToken } = require('../middleware/auth');

const router = express.Router();

router.post('/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Usuario y contraseña requeridos' });

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) return res.status(401).json({ error: 'Credenciales inválidas' });

    const valid = bcrypt.compareSync(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Credenciales inválidas' });

    let employee = null;
    if (user.employee_id) {
        employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(user.employee_id);

        if (employee && user.role === 'oficial') {
            const peonRelations = db.prepare(
                `SELECT e.* FROM employees e
                 JOIN oficial_peon op ON op.peon_id = e.id
                 WHERE op.oficial_id = ?`
            ).all(user.employee_id);
            employee.partners = peonRelations.map(p => p.name);
        }
    }

    const token = generateToken(user);

    res.json({
        token,
        user: {
            id: user.id,
            username: user.username,
            role: user.role,
            employee: employee
        }
    });
});

router.get('/me', verifyToken, (req, res) => {
    const db = getDb();
    const user = db.prepare('SELECT id, username, role, employee_id FROM users WHERE id = ?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });

    let employee = null;
    if (user.employee_id) {
        employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(user.employee_id);
        if (employee && user.role === 'oficial') {
            const peonRelations = db.prepare(
                `SELECT e.* FROM employees e
                 JOIN oficial_peon op ON op.peon_id = e.id
                 WHERE op.oficial_id = ?`
            ).all(user.employee_id);
            employee.partners = peonRelations.map(p => ({ id: p.id, name: p.name, icon: p.icon, color: p.color }));
        }
    }

    res.json({ user: { id: user.id, username: user.username, role: user.role, employee } });
});

module.exports = router;
