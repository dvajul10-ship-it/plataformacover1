const express = require('express');
const { getDb } = require('../database');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', verifyToken, (req, res) => {
    const db = getDb();
    const { with: withPerson } = req.query;
    let rows;
    if (withPerson) {
        const emp = db.prepare('SELECT name FROM employees WHERE id = ?').get(req.user.employeeId);
        const myName = emp ? emp.name : req.user.username;
        rows = db.prepare(
            `SELECT * FROM messages WHERE (from_name = ? AND to_name = ?) OR (from_name = ? AND to_name = ?) ORDER BY timestamp ASC`
        ).all(myName, withPerson, withPerson, myName);
    } else {
        rows = db.prepare('SELECT * FROM messages ORDER BY timestamp ASC').all();
    }
    const messages = rows.map(r => ({ id: r.id, from: r.from_name, to: r.to_name, text: r.text, time: r.time, timestamp: r.timestamp }));
    res.json({ messages });
});

router.post('/', verifyToken, (req, res) => {
    const db = getDb();
    const { to, text } = req.body;
    if (!to || !text) return res.status(400).json({ error: 'Destinatario y texto requeridos' });

    const emp = db.prepare('SELECT name FROM employees WHERE id = ?').get(req.user.employeeId);
    const fromName = emp ? emp.name : req.user.username;
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const timestamp = now.getTime();

    const result = db.prepare(`INSERT INTO messages (from_name, to_name, text, time, timestamp) VALUES (?, ?, ?, ?, ?)`)
        .run(fromName, to, text, time, timestamp);
    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(result.lastInsertRowid);
    const msg = { id: row.id, from: row.from_name, to: row.to_name, text: row.text, time: row.time, timestamp: row.timestamp };
    res.json({ message: msg });
});

module.exports = router;
