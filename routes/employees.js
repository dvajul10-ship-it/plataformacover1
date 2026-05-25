const express = require('express');
const { getDb } = require('../database');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', verifyToken, (req, res) => {
    const db = getDb();
    const oficiales = db.prepare("SELECT * FROM employees WHERE role = 'oficial' ORDER BY id").all();
    const peones = db.prepare("SELECT * FROM employees WHERE role = 'peon' ORDER BY id").all();

    oficiales.forEach(o => {
        const rel = db.prepare('SELECT peon_id FROM oficial_peon WHERE oficial_id = ?').all(o.id);
        o.partners = rel.map(r => {
            const p = peones.find(pe => pe.id === r.peon_id);
            return p ? peones.indexOf(p) : -1;
        }).filter(i => i >= 0);
    });

    peones.forEach(p => {
        if (p.partner_id) {
            const o = oficiales.find(of => of.id === p.partner_id);
            p.partner = o ? oficiales.indexOf(o) : 0;
        }
    });

    res.json({ oficiales, peones });
});

router.get('/:id', verifyToken, (req, res) => {
    const db = getDb();
    const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
    if (!emp) return res.status(404).json({ error: 'Empleado no encontrado' });
    res.json({ employee: emp });
});

router.put('/:id', verifyToken, requireRole('admin'), (req, res) => {
    const db = getDb();
    const { name, icon, color, phone } = req.body;
    const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
    if (!emp) return res.status(404).json({ error: 'Empleado no encontrado' });

    db.prepare(`UPDATE employees SET name = ?, icon = ?, color = ?, phone = ? WHERE id = ?`)
        .run(name || emp.name, icon || emp.icon, color || emp.color, phone || emp.phone, req.params.id);
    const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
    res.json({ employee: updated });
});

router.post('/', verifyToken, requireRole('admin'), (req, res) => {
    const db = getDb();
    const { name, phone, role, partnerId } = req.body;
    if (!name || !role) return res.status(400).json({ error: 'Nombre y rol requeridos' });

    const icon = role === 'oficial' ? '👷' : '🔨';
    const color = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
    const initial = name.charAt(0).toUpperCase();

    const result = db.prepare(`INSERT INTO employees (name, icon, color, initial, phone, role, partner_id) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(name, icon, color, initial, phone || '', role, partnerId || null);
    const empId = result.lastInsertRowid;

    if (role === 'peon' && partnerId) {
        db.prepare(`INSERT OR IGNORE INTO oficial_peon (oficial_id, peon_id) VALUES (?, ?)`).run(partnerId, empId);
    }

    const username = name.toLowerCase().replace(/\s+/g, '');
    const bcrypt = require('bcryptjs');
    const hash = bcrypt.hashSync('12345', 10);
    try {
        db.prepare(`INSERT INTO users (username, password_hash, role, employee_id) VALUES (?, ?, ?, ?)`)
            .run(username, hash, role, empId);
    } catch(e) {}

    const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
    res.json({ employee: emp, username: username, defaultPassword: '12345' });
});

router.delete('/:id', verifyToken, requireRole('admin'), (req, res) => {
    const db = getDb();
    const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
    if (!emp) return res.status(404).json({ error: 'Empleado no encontrado' });

    db.prepare('DELETE FROM oficial_peon WHERE oficial_id = ? OR peon_id = ?').run(req.params.id, req.params.id);
    db.prepare('DELETE FROM users WHERE employee_id = ?').run(req.params.id);
    db.prepare('DELETE FROM employees WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
});

router.post('/reassign', verifyToken, requireRole('admin'), (req, res) => {
    const db = getDb();
    const { assignments } = req.body;
    if (!Array.isArray(assignments)) return res.status(400).json({ error: 'Se requiere array de asignaciones' });

    const transaction = db.transaction(() => {
        assignments.forEach(a => {
            const { peonId, oficialId } = a;
            if (!peonId || !oficialId) return;
            db.prepare('UPDATE employees SET partner_id = ? WHERE id = ?').run(oficialId, peonId);
            db.prepare('DELETE FROM oficial_peon WHERE peon_id = ?').run(peonId);
            db.prepare('INSERT OR IGNORE INTO oficial_peon (oficial_id, peon_id) VALUES (?, ?)').run(oficialId, peonId);
        });
    });
    transaction();
    res.json({ success: true });
});

module.exports = router;
