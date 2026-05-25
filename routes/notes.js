const express = require('express');
const { getDb } = require('../database');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', verifyToken, (req, res) => {
    const db = getDb();
    const { date } = req.query;
    let notes;
    if (date) {
        notes = db.prepare('SELECT * FROM notes WHERE date = ? ORDER BY id').all(date);
    } else {
        notes = db.prepare('SELECT * FROM notes ORDER BY date DESC, id').all();
    }
    const grouped = {};
    notes.forEach(n => {
        if (!grouped[n.date]) grouped[n.date] = [];
        grouped[n.date].push(n);
    });
    res.json({ notes: grouped });
});

router.post('/', verifyToken, (req, res) => {
    const db = getDb();
    const { date, text, asignado, type } = req.body;
    if (!date || !text) return res.status(400).json({ error: 'Fecha y texto requeridos' });

    const result = db.prepare(`INSERT INTO notes (date, text, asignado, done, type) VALUES (?, ?, ?, 0, ?)`)
        .run(date, text, asignado || '', type || 'nota');
    const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(result.lastInsertRowid);
    res.json({ note });
});

router.put('/:id', verifyToken, (req, res) => {
    const db = getDb();
    const { done, text } = req.body;
    const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(req.params.id);
    if (!note) return res.status(404).json({ error: 'Nota no encontrada' });

    db.prepare(`UPDATE notes SET done = ?, text = ? WHERE id = ?`)
        .run(done !== undefined ? (done ? 1 : 0) : note.done, text || note.text, req.params.id);
    const updated = db.prepare('SELECT * FROM notes WHERE id = ?').get(req.params.id);
    res.json({ note: updated });
});

router.delete('/:id', verifyToken, (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM notes WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
});

module.exports = router;
