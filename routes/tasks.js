const express = require('express');
const { getDb } = require('../database');
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', verifyToken, (req, res) => {
    const db = getDb();
    const tasks = db.prepare('SELECT * FROM tasks ORDER BY id').all();
    const historyTasks = db.prepare(
        `SELECT text, asignado, completedAt FROM tasks WHERE done = 1 AND completedAt IS NOT NULL ORDER BY completedAt DESC`
    ).all();
    res.json({ tasks, historyTasks });
});

router.post('/', verifyToken, (req, res) => {
    const db = getDb();
    const { text, asignado } = req.body;
    if (!text) return res.status(400).json({ error: 'Texto requerido' });
    const result = db.prepare(`INSERT INTO tasks (text, done, asignado) VALUES (?, 0, ?)`)
        .run(text, asignado || null);
    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(result.lastInsertRowid);
    res.json({ task });
});

router.put('/:id', verifyToken, (req, res) => {
    const db = getDb();
    const { done, text } = req.body;
    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
    if (!task) return res.status(404).json({ error: 'Tarea no encontrada' });

    const completedAt = done ? Date.now() : null;
    db.prepare(`UPDATE tasks SET done = ?, text = ?, completed_at = ? WHERE id = ?`)
        .run(done !== undefined ? (done ? 1 : 0) : task.done,
             text || task.text, completedAt, req.params.id);
    const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
    res.json({ task: updated });
});

module.exports = router;
