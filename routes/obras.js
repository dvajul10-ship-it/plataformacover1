const express = require('express');
const { getDb } = require('../database');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', verifyToken, (req, res) => {
    const db = getDb();
    let obras;
    if (req.user.role === 'admin') {
        obras = db.prepare('SELECT * FROM obras ORDER BY id').all();
    } else {
        const emp = db.prepare('SELECT name FROM employees WHERE id = ?').get(req.user.employeeId);
        if (!emp) return res.json({ obras: [] });
        obras = db.prepare(
            `SELECT o.* FROM obras o JOIN obra_assignments oa ON oa.obra_id = o.id
             WHERE oa.employee_name = ? ORDER BY o.id`
        ).all(emp.name);
    }

    obras.forEach(o => {
        o.checklist = db.prepare('SELECT * FROM obra_checklist WHERE obra_id = ? ORDER BY id').all(o.id);
        o.files = db.prepare('SELECT * FROM obra_files WHERE obra_id = ? ORDER BY id').all(o.id);
        const assigns = db.prepare('SELECT employee_name FROM obra_assignments WHERE obra_id = ?').all(o.id);
        o.asignadoA = assigns.map(a => a.employee_name);
    });

    res.json({ obras });
});

router.post('/', verifyToken, requireRole('admin'), (req, res) => {
    const db = getDb();
    const { text, direccion, oficial, cliente, asignadoA } = req.body;
    if (!text) return res.status(400).json({ error: 'Nombre de obra requerido' });

    const defaultChecklist = ['Estructura de madera','Machimbrado','Panel','Aislamiento','Impermeabilización','Listonado','Marcaje','Colocación de teja','Remates'];

    const result = db.prepare(`INSERT INTO obras (text, status, direccion, oficial, cliente) VALUES (?, 'open', ?, ?, ?)`)
        .run(text, direccion || '', oficial || '', cliente || '');
    const obraId = result.lastInsertRowid;

    const insCheck = db.prepare(`INSERT INTO obra_checklist (obra_id, name, done) VALUES (?, ?, 0)`);
    defaultChecklist.forEach(name => insCheck.run(obraId, name));

    const insAssign = db.prepare(`INSERT INTO obra_assignments (obra_id, employee_name) VALUES (?, ?)`);
    (asignadoA || ['David','Bernardo','Pablo']).forEach(name => insAssign.run(obraId, name));

    const obra = db.prepare('SELECT * FROM obras WHERE id = ?').get(obraId);
    obra.checklist = db.prepare('SELECT * FROM obra_checklist WHERE obra_id = ? ORDER BY id').all(obraId);
    obra.files = [];
    const assigns = db.prepare('SELECT employee_name FROM obra_assignments WHERE obra_id = ?').all(obraId);
    obra.asignadoA = assigns.map(a => a.employee_name);

    res.json({ obra });
});

router.put('/:id', verifyToken, requireRole('admin'), (req, res) => {
    const db = getDb();
    const { text, direccion, oficial, cliente, status } = req.body;
    const obra = db.prepare('SELECT * FROM obras WHERE id = ?').get(req.params.id);
    if (!obra) return res.status(404).json({ error: 'Obra no encontrada' });

    db.prepare(`UPDATE obras SET text=?, direccion=?, oficial=?, cliente=?, status=? WHERE id=?`)
        .run(text || obra.text, direccion ?? obra.direccion, oficial ?? obra.oficial,
             cliente ?? obra.cliente, status || obra.status, req.params.id);

    const updated = db.prepare('SELECT * FROM obras WHERE id = ?').get(req.params.id);
    updated.checklist = db.prepare('SELECT * FROM obra_checklist WHERE obra_id = ? ORDER BY id').all(req.params.id);
    updated.files = db.prepare('SELECT * FROM obra_files WHERE obra_id = ? ORDER BY id').all(req.params.id);
    const assigns = db.prepare('SELECT employee_name FROM obra_assignments WHERE obra_id = ?').all(req.params.id);
    updated.asignadoA = assigns.map(a => a.employee_name);
    res.json({ obra: updated });
});

router.delete('/:id', verifyToken, requireRole('admin'), (req, res) => {
    const db = getDb();
    const obra = db.prepare('SELECT * FROM obras WHERE id = ?').get(req.params.id);
    if (!obra) return res.status(404).json({ error: 'Obra no encontrada' });
    db.prepare('DELETE FROM obra_files WHERE obra_id = ?').run(req.params.id);
    db.prepare('DELETE FROM obra_checklist WHERE obra_id = ?').run(req.params.id);
    db.prepare('DELETE FROM obra_assignments WHERE obra_id = ?').run(req.params.id);
    db.prepare('DELETE FROM obras WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
});

router.post('/:id/checklist/:itemId/toggle', verifyToken, (req, res) => {
    const db = getDb();
    const item = db.prepare('SELECT * FROM obra_checklist WHERE id = ? AND obra_id = ?').get(req.params.itemId, req.params.id);
    if (!item) return res.status(404).json({ error: 'Item no encontrado' });

    const newDone = item.done ? 0 : 1;
    db.prepare('UPDATE obra_checklist SET done = ? WHERE id = ?').run(newDone, req.params.itemId);

    const allDone = db.prepare('SELECT COUNT(*) as total, SUM(done) as done FROM obra_checklist WHERE obra_id = ?').get(req.params.id);
    if (allDone.total > 0 && allDone.done === allDone.total) {
        db.prepare("UPDATE obras SET status = 'finalizada' WHERE id = ?").run(req.params.id);
    } else {
        db.prepare("UPDATE obras SET status = 'open' WHERE id = ?").run(req.params.id);
    }

    res.json({ done: !!newDone, allCompleted: allDone.total > 0 && allDone.done === allDone.total });
});

router.post('/:id/files', verifyToken, (req, res) => {
    const db = getDb();
    const { name, type, data, size } = req.body;
    if (!name || !data) return res.status(400).json({ error: 'Nombre y datos requeridos' });

    const result = db.prepare(`INSERT INTO obra_files (obra_id, name, type, data, size) VALUES (?, ?, ?, ?, ?)`)
        .run(req.params.id, name, type || '', data, size || 0);
    const file = db.prepare('SELECT * FROM obra_files WHERE id = ?').get(result.lastInsertRowid);
    res.json({ file });
});

router.delete('/:id/files/:fileId', verifyToken, (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM obra_files WHERE id = ? AND obra_id = ?').run(req.params.fileId, req.params.id);
    res.json({ deleted: true });
});

module.exports = router;
