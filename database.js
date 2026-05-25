const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'plataforma.db');
let db;

function getDb() {
    if (!db) {
        db = new Database(DB_PATH);
        db.pragma('journal_mode = WAL');
        db.pragma('foreign_keys = ON');
    }
    return db;
}

function initDatabase() {
    const db = getDb();

    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('admin','oficial','peon')),
            employee_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS employees (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            icon TEXT DEFAULT '👷',
            color TEXT DEFAULT '#667eea',
            initial TEXT,
            phone TEXT DEFAULT '',
            role TEXT NOT NULL CHECK(role IN ('oficial','peon')),
            partner_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS oficial_peon (
            oficial_id INTEGER NOT NULL,
            peon_id INTEGER NOT NULL,
            PRIMARY KEY (oficial_id, peon_id),
            FOREIGN KEY (oficial_id) REFERENCES employees(id),
            FOREIGN KEY (peon_id) REFERENCES employees(id)
        );

        CREATE TABLE IF NOT EXISTS time_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id INTEGER NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('entrada','salida','pausa','reanudacion')),
            timestamp INTEGER NOT NULL,
            date TEXT NOT NULL,
            time TEXT NOT NULL,
            method TEXT NOT NULL DEFAULT 'web' CHECK(method IN ('web','qr','app')),
            ip_address TEXT DEFAULT '',
            user_agent TEXT DEFAULT '',
            location_lat REAL,
            location_lng REAL,
            hash TEXT DEFAULT '',
            previous_hash TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            corrected INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (employee_id) REFERENCES employees(id)
        );

        CREATE TABLE IF NOT EXISTS corrections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            original_entry_id INTEGER,
            new_entry_id INTEGER,
            corrected_by INTEGER NOT NULL,
            reason TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (original_entry_id) REFERENCES time_entries(id),
            FOREIGN KEY (new_entry_id) REFERENCES time_entries(id),
            FOREIGN KEY (corrected_by) REFERENCES employees(id)
        );

        CREATE TABLE IF NOT EXISTS work_schedules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            employee_id INTEGER,
            day_of_week INTEGER CHECK(day_of_week BETWEEN 0 AND 6),
            time_slots TEXT NOT NULL,
            is_default INTEGER DEFAULT 0,
            FOREIGN KEY (employee_id) REFERENCES employees(id)
        );

        CREATE TABLE IF NOT EXISTS obras (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            text TEXT NOT NULL,
            status TEXT DEFAULT 'open' CHECK(status IN ('open','pending','finalizada')),
            direccion TEXT DEFAULT '',
            oficial TEXT DEFAULT '',
            cliente TEXT DEFAULT '',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS obra_checklist (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            obra_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            done INTEGER DEFAULT 0,
            FOREIGN KEY (obra_id) REFERENCES obras(id)
        );

        CREATE TABLE IF NOT EXISTS obra_files (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            obra_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            type TEXT DEFAULT '',
            data TEXT DEFAULT '',
            size INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (obra_id) REFERENCES obras(id)
        );

        CREATE TABLE IF NOT EXISTS obra_assignments (
            obra_id INTEGER NOT NULL,
            employee_name TEXT NOT NULL,
            PRIMARY KEY (obra_id, employee_name),
            FOREIGN KEY (obra_id) REFERENCES obras(id)
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            text TEXT NOT NULL,
            done INTEGER DEFAULT 0,
            asignado TEXT DEFAULT '',
            completed_at INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            text TEXT NOT NULL,
            asignado TEXT DEFAULT '',
            done INTEGER DEFAULT 0,
            type TEXT DEFAULT 'nota' CHECK(type IN ('nota','tarea')),
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            from_name TEXT NOT NULL,
            to_name TEXT NOT NULL,
            text TEXT NOT NULL,
            time TEXT DEFAULT '',
            timestamp INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    const count = db.prepare('SELECT COUNT(*) as c FROM users').get();
    if (count.c === 0) {
        seedDatabase(db);
    }
}

function seedDatabase(db) {
    const salt = bcrypt.genSaltSync(10);
    const hash = (pwd) => bcrypt.hashSync(pwd, salt);

    db.prepare(`INSERT INTO users (username, password_hash, role, employee_id) VALUES (?,?,?,?)`).run('dcajul@yahoo.com', hash('123456789'), 'admin', null);

    const insEmp = db.prepare(`INSERT INTO employees (name, icon, color, initial, phone, role, partner_id) VALUES (?,?,?,?,?,?,?)`);
    const insUser = db.prepare(`INSERT INTO users (username, password_hash, role, employee_id) VALUES (?,?,?,?)`);
    const insRel = db.prepare(`INSERT INTO oficial_peon (oficial_id, peon_id) VALUES (?,?)`);

    const david = insEmp.run('David', '👷', '#667eea', 'D', '+34 600 000 001', 'oficial', null);
    const bernardo = insEmp.run('Bernardo', '👷', '#f5576c', 'B', '+34 600 000 002', 'oficial', null);
    const pablo = insEmp.run('Pablo', '👷', '#4facfe', 'P', '+34 600 000 003', 'oficial', null);

    insUser.run('david', hash('12345'), 'oficial', david.lastInsertRowid);
    insUser.run('bernardo', hash('12345'), 'oficial', bernardo.lastInsertRowid);
    insUser.run('pablo', hash('12345'), 'oficial', pablo.lastInsertRowid);

    const alejandro = insEmp.run('Alejandro', '🔨', '#e67e22', 'A', '+34 600 000 004', 'peon', bernardo.lastInsertRowid);
    const tomas = insEmp.run('Tomas', '🔨', '#f093fb', 'T', '+34 600 000 005', 'peon', pablo.lastInsertRowid);
    const antonio = insEmp.run('Antonio', '🔨', '#1abc9c', 'A', '+34 600 000 006', 'peon', david.lastInsertRowid);
    const hector = insEmp.run('Hector', '🔨', '#9b59b6', 'H', '+34 600 000 007', 'peon', david.lastInsertRowid);

    insUser.run('alejandro', hash('12345'), 'peon', alejandro.lastInsertRowid);
    insUser.run('tomas', hash('12345'), 'peon', tomas.lastInsertRowid);
    insUser.run('antonio', hash('12345'), 'peon', antonio.lastInsertRowid);
    insUser.run('hector', hash('12345'), 'peon', hector.lastInsertRowid);

    insRel.run(david.lastInsertRowid, hector.lastInsertRowid);
    insRel.run(david.lastInsertRowid, antonio.lastInsertRowid);
    insRel.run(bernardo.lastInsertRowid, alejandro.lastInsertRowid);
    insRel.run(pablo.lastInsertRowid, tomas.lastInsertRowid);

    const scheduleJSON = JSON.stringify([
        { time: '08:00', label: 'Inicio jornada' },
        { time: '09:30', label: 'Descanso 30min' },
        { time: '10:00', label: 'Reinicio tras descanso' },
        { time: '13:00', label: 'Almuerzo' },
        { time: '13:30', label: 'Reinicio tras almuerzo' },
        { time: '17:00', label: 'Fin jornada' }
    ]);
    db.prepare(`INSERT INTO work_schedules (name, employee_id, day_of_week, time_slots, is_default) VALUES (?,?,?,?,?)`)
        .run('Jornada estándar', null, null, scheduleJSON, 1);

    const checklistNames = ['Estructura de madera','Machimbrado','Panel','Aislamiento','Impermeabilización','Listonado','Marcaje','Colocación de teja','Remates'];
    const insObra = db.prepare(`INSERT INTO obras (text, status, direccion, oficial, cliente) VALUES (?,?,?,?,?)`);
    const insCheck = db.prepare(`INSERT INTO obra_checklist (obra_id, name, done) VALUES (?,?,?)`);
    const insAssign = db.prepare(`INSERT INTO obra_assignments (obra_id, employee_name) VALUES (?,?)`);

    const o1 = insObra.run('Remodelación oficina', 'open', 'Av. Principal 123', 'David', 'Empresa ABC');
    const o2 = insObra.run('Puente peatonal', 'pending', 'Ruta 5 km 15', 'Bernardo', 'Municipalidad');
    const o3 = insObra.run('Edificio residencial', 'open', 'Calle Los Pinos 45', 'Pablo', 'Constructora XYZ');
    const o4 = insObra.run('Mantenimiento vial', 'pending', 'Av. Central', 'David', 'Gobierno Regional');

    [o1, o2, o3, o4].forEach(o => {
        checklistNames.forEach(name => insCheck.run(o.lastInsertRowid, name, 0));
        ['David','Bernardo','Pablo'].forEach(n => insAssign.run(o.lastInsertRowid, n));
    });

    const insTask = db.prepare(`INSERT INTO tasks (text, done, asignado, completed_at) VALUES (?,?,?,?)`);
    insTask.run('Diseñar interfaz', 0, null, null);
    insTask.run('Revisión de código', 0, null, null);
    insTask.run('Preparar presentación', 0, null, null);
}

module.exports = { getDb, initDatabase };
