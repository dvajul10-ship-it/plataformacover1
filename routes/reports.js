const express = require('express');
const { getDb } = require('../database');
const { verifyToken, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/inspection', verifyToken, requireRole('admin'), (req, res) => {
    const db = getDb();
    const { from, to } = req.query;

    let sql = `SELECT te.id, e.name as empleado, e.role as rol, te.type as tipo,
               te.date as fecha, te.time as hora, te.timestamp,
               te.method as metodo, te.ip_address, te.notes as observaciones,
               te.corrected, te.hash
               FROM time_entries te JOIN employees e ON e.id = te.employee_id`;
    const params = [];
    const conditions = [];

    if (from) { conditions.push(`te.date >= ?`); params.push(from); }
    if (to) { conditions.push(`te.date <= ?`); params.push(to); }
    if (conditions.length) sql += ` WHERE ` + conditions.join(' AND ');
    sql += ` ORDER BY te.timestamp ASC`;

    const entries = db.prepare(sql).all(...params);

    const headers = ['ID','Empleado','Rol','Tipo','Fecha','Hora','Timestamp','Método','IP','Observaciones','Corregido','Hash'];
    const csvRows = [headers.join(',')];
    entries.forEach(e => {
        csvRows.push([
            e.id, `"${e.empleado}"`, `"${e.rol}"`, `"${e.tipo}"`, e.fecha, e.hora, e.timestamp,
            `"${e.metodo}"`, `"${e.ip_address}"`, `"${(e.observaciones || '').replace(/"/g, '""')}"`,
            e.corrected ? 'Sí' : 'No', `"${e.hash}"`
        ].join(','));
    });

    const dateStr = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=informe_inspeccion_${dateStr}.csv`);
    res.send('\uFEFF' + csvRows.join('\n'));
});

router.get('/daily', verifyToken, requireRole('admin', 'oficial'), (req, res) => {
    const db = getDb();
    const { date } = req.query;
    const targetDate = date || (() => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; })();

    let sql, params;
    if (req.user.role === 'oficial') {
        sql = `SELECT te.*, e.name as employee_name, e.role as employee_role
               FROM time_entries te JOIN employees e ON e.id = te.employee_id
               WHERE te.date = ? AND (te.employee_id = ? OR te.employee_id IN
               (SELECT peon_id FROM oficial_peon WHERE oficial_id = ?))
               ORDER BY te.employee_id, te.timestamp ASC`;
        params = [targetDate, req.user.employeeId, req.user.employeeId];
    } else {
        sql = `SELECT te.*, e.name as employee_name, e.role as employee_role
               FROM time_entries te JOIN employees e ON e.id = te.employee_id
               WHERE te.date = ? ORDER BY te.employee_id, te.timestamp ASC`;
        params = [targetDate];
    }

    const entries = db.prepare(sql).all(...params);

    const grouped = {};
    entries.forEach(e => {
        if (!grouped[e.employee_id]) {
            grouped[e.employee_id] = { employee_name: e.employee_name, role: e.employee_role, entries: [] };
        }
        grouped[e.employee_id].entries.push(e);
    });

    res.json({ date: targetDate, employees: Object.values(grouped) });
});

module.exports = router;
