const express = require('express');
const crypto = require('crypto');
const { getDb } = require('../database');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();

function computeHash(entry) {
    const data = `${entry.employee_id}|${entry.type}|${entry.timestamp}|${entry.date}|${entry.time}|${entry.previous_hash || ''}`;
    return crypto.createHash('sha256').update(data).digest('hex');
}

router.post('/', verifyToken, (req, res) => {
    const { type, notes: entryNotes, method } = req.body;
    if (!type || !['entrada', 'salida', 'pausa', 'reanudacion'].includes(type)) {
        return res.status(400).json({ error: 'Tipo de fichaje inválido. Válidos: entrada, salida, pausa, reanudacion' });
    }

    const db = getDb();
    const employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.user.employeeId);
    if (!employee) return res.status(404).json({ error: 'Empleado no encontrado' });

    const now = Date.now();
    const d = new Date();
    const date = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

    const lastEntry = db.prepare('SELECT hash FROM time_entries ORDER BY id DESC LIMIT 1').get();
    const previousHash = lastEntry ? lastEntry.hash : '';

    const insertData = {
        employee_id: req.user.employeeId,
        type,
        timestamp: now,
        date,
        time,
        method: method || 'web',
        ip_address: req.ip || '',
        user_agent: req.headers['user-agent'] || '',
        notes: entryNotes || '',
        previous_hash: previousHash,
        hash: ''
    };
    insertData.hash = computeHash(insertData);

    const stmt = db.prepare(`INSERT INTO time_entries
        (employee_id, type, timestamp, date, time, method, ip_address, user_agent, notes, previous_hash, hash)
        VALUES (@employee_id, @type, @timestamp, @date, @time, @method, @ip_address, @user_agent, @notes, @previous_hash, @hash)`);
    const result = stmt.run(insertData);

    const entry = db.prepare('SELECT * FROM time_entries WHERE id = ?').get(result.lastInsertRowid);
    res.json({ entry });
});

router.post('/correct', verifyToken, (req, res) => {
    const { entryId, newType, reason } = req.body;
    if (!entryId || !newType || !reason) {
        return res.status(400).json({ error: 'entryId, newType y reason son requeridos' });
    }
    if (!['entrada', 'salida', 'pausa', 'reanudacion'].includes(newType)) {
        return res.status(400).json({ error: 'Tipo inválido' });
    }

    const db = getDb();
    const original = db.prepare('SELECT * FROM time_entries WHERE id = ?').get(entryId);
    if (!original) return res.status(404).json({ error: 'Fichaje no encontrado' });

    if (original.corrected) {
        return res.status(400).json({ error: 'Este fichaje ya fue corregido' });
    }

    const lastEntry = db.prepare('SELECT hash FROM time_entries ORDER BY id DESC LIMIT 1').get();
    const previousHash = lastEntry ? lastEntry.hash : '';

    const now = Date.now();
    const insertData = {
        employee_id: original.employee_id,
        type: newType,
        timestamp: original.timestamp,
        date: original.date,
        time: original.time,
        method: 'web',
        ip_address: req.ip || '',
        user_agent: req.headers['user-agent'] || '',
        notes: `Corrección del fichaje #${entryId}: ${reason}`,
        previous_hash: previousHash,
        hash: ''
    };
    insertData.hash = computeHash(insertData);

    const stmt = db.prepare(`INSERT INTO time_entries
        (employee_id, type, timestamp, date, time, method, ip_address, user_agent, notes, previous_hash, hash, corrected)
        VALUES (@employee_id, @type, @timestamp, @date, @time, @method, @ip_address, @user_agent, @notes, @previous_hash, @hash, 0)`);
    const result = stmt.run(insertData);
    const newEntryId = result.lastInsertRowid;

    db.prepare('UPDATE time_entries SET corrected = 1 WHERE id = ?').run(entryId);

    db.prepare(`INSERT INTO corrections (original_entry_id, new_entry_id, corrected_by, reason)
        VALUES (?, ?, ?, ?)`).run(entryId, newEntryId, req.user.employeeId, reason);

    const newEntry = db.prepare('SELECT * FROM time_entries WHERE id = ?').get(newEntryId);
    res.json({ entry: newEntry, correctedEntryId: entryId });
});

router.get('/', verifyToken, requireRole('admin', 'oficial'), (req, res) => {
    const db = getDb();
    const { employee_id, date_from, date_to, type } = req.query;
    let sql = `SELECT te.*, e.name as employee_name, e.icon as employee_icon, e.color as employee_color
               FROM time_entries te JOIN employees e ON e.id = te.employee_id WHERE 1=1`;
    const params = [];

    if (req.user.role === 'oficial') {
        sql += ` AND (te.employee_id = ? OR te.employee_id IN (SELECT peon_id FROM oficial_peon WHERE oficial_id = ?))`;
        params.push(req.user.employeeId, req.user.employeeId);
    }
    if (employee_id) { sql += ` AND te.employee_id = ?`; params.push(employee_id); }
    if (date_from) { sql += ` AND te.date >= ?`; params.push(date_from); }
    if (date_to) { sql += ` AND te.date <= ?`; params.push(date_to); }
    if (type) { sql += ` AND te.type = ?`; params.push(type); }

    sql += ` ORDER BY te.timestamp DESC LIMIT 5000`;
    const entries = db.prepare(sql).all(...params);
    res.json({ entries });
});

router.get('/mine', verifyToken, (req, res) => {
    const db = getDb();
    const { date_from, date_to, type, limit } = req.query;
    let sql = `SELECT * FROM time_entries WHERE employee_id = ?`;
    const params = [req.user.employeeId];

    if (date_from) { sql += ` AND date >= ?`; params.push(date_from); }
    if (date_to) { sql += ` AND date <= ?`; params.push(date_to); }
    if (type) { sql += ` AND type = ?`; params.push(type); }

    sql += ` ORDER BY timestamp DESC`;
    if (limit) { sql += ` LIMIT ?`; params.push(parseInt(limit)); }

    const entries = db.prepare(sql).all(...params);
    res.json({ entries });
});

router.get('/today', verifyToken, (req, res) => {
    const db = getDb();
    const d = new Date();
    const today = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

    const entries = db.prepare(
        `SELECT * FROM time_entries WHERE employee_id = ? AND date = ? ORDER BY timestamp ASC`
    ).all(req.user.employeeId, today);

    const schedule = db.prepare('SELECT time_slots FROM work_schedules WHERE is_default = 1 LIMIT 1').get();
    const scheduleSlots = schedule ? JSON.parse(schedule.time_slots) : [];

    res.json({ entries, date: today, schedule: scheduleSlots });
});

module.exports = router;
