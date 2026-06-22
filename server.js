// server.js — IdentityGuard IAM Cloud — Express API Server
'use strict';
const express    = require('express');
const cors       = require('cors');
const bcrypt     = require('bcryptjs');
const jwt        = require('jsonwebtoken');
const Database   = require('better-sqlite3');
const path       = require('path');
const fs         = require('fs');
const os         = require('os');

const JWT_SECRET = 'identityguard-iam-secret-2026';
const PORT       = 3000;
const DB_PATH    = path.join(__dirname, 'data', 'identityguard.db');

// Init DB (run setup if needed)
require('./db/setup.js');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // serve frontend files

// ─── AUTH MIDDLEWARE ──────────────────────────────────────────────────────────
function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Invalid token' }); }
}

// ─── AUTH ROUTES ──────────────────────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare(`
    SELECT u.*, r.name as role_name, r.label as role_label
    FROM users u JOIN roles r ON u.role_id = r.id
    WHERE u.email = ? AND u.status != 'locked'
  `).get(email);

  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Invalid credentials' });

  // Update last login
  db.prepare(`UPDATE users SET last_login = datetime('now') WHERE id = ?`).run(user.id);

  // Log activity
  db.prepare(`INSERT INTO activity_log(user_id,action,resource,color,ip_address) VALUES(?,?,?,?,?)`)
    .run(user.id, `${user.full_name} authenticated via platform login`, 'auth-service', 'green', req.ip || '127.0.0.1');

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role_name, name: user.full_name },
    JWT_SECRET, { expiresIn: '8h' }
  );
  res.json({ token, user: { id: user.id, name: user.full_name, email: user.email, role: user.role_name, roleLabel: user.role_label } });
});

// ─── DASHBOARD ────────────────────────────────────────────────────────────────
app.get('/api/dashboard/stats', auth, (req, res) => {
  const totalUsers    = db.prepare('SELECT COUNT(*) as c FROM users WHERE status = "active"').get().c;
  const totalPolicies = db.prepare('SELECT COUNT(*) as c FROM sg_rules').get().c + 1200;
  const totalVMs      = db.prepare('SELECT COUNT(*) as c FROM vms WHERE state = "running"').get().c;
  const totalAlerts   = db.prepare('SELECT COUNT(*) as c FROM alerts WHERE dismissed = 0').get().c;
  const totalCost     = 18420;
  res.json({ totalUsers, totalPolicies, uptime: '99.97%', totalAlerts, totalVMs, totalCost });
});

app.get('/api/dashboard/activity', auth, (req, res) => {
  const rows = db.prepare(`
    SELECT a.*, u.full_name, u.email
    FROM activity_log a
    LEFT JOIN users u ON a.user_id = u.id
    ORDER BY a.created_at DESC LIMIT 10
  `).all();
  res.json(rows);
});

app.get('/api/dashboard/alerts', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM alerts WHERE dismissed = 0 ORDER BY severity DESC, created_at DESC').all());
});

app.post('/api/dashboard/alerts/:id/dismiss', auth, (req, res) => {
  db.prepare('UPDATE alerts SET dismissed = 1 WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ─── USERS ────────────────────────────────────────────────────────────────────
app.get('/api/users', auth, (req, res) => {
  const rows = db.prepare(`
    SELECT u.id, u.username, u.email, u.full_name, u.department, u.status, u.mfa_enabled, u.last_login, u.created_at,
           r.name as role, r.label as role_label
    FROM users u JOIN roles r ON u.role_id = r.id
    ORDER BY u.created_at DESC
  `).all();
  res.json(rows);
});

app.post('/api/users', auth, (req, res) => {
  const { username, email, password, role, full_name, department } = req.body;
  if (!username || !email || !password || !role)
    return res.status(400).json({ error: 'username, email, password, role required' });
  const roleRow = db.prepare('SELECT id FROM roles WHERE name = ?').get(role);
  if (!roleRow) return res.status(400).json({ error: 'Invalid role' });
  try {
    const info = db.prepare(`INSERT INTO users(username,email,password,role_id,full_name,department) VALUES(?,?,?,?,?,?)`)
      .run(username, email, bcrypt.hashSync(password, 10), roleRow.id, full_name || username, department || 'General');
    db.prepare(`INSERT INTO activity_log(user_id,action,resource,color) VALUES(?,?,?,?)`)
      .run(req.user.id, `New user created: ${email}`, 'iam-core', 'green');
    res.json({ id: info.lastInsertRowid, username, email });
  } catch (e) {
    res.status(409).json({ error: 'Username or email already exists' });
  }
});

app.put('/api/users/:id', auth, (req, res) => {
  const { status, role, full_name, department } = req.body;
  const updates = [];
  const params  = [];
  if (status)     { updates.push('status = ?');     params.push(status); }
  if (full_name)  { updates.push('full_name = ?');  params.push(full_name); }
  if (department) { updates.push('department = ?'); params.push(department); }
  if (role) {
    const r = db.prepare('SELECT id FROM roles WHERE name = ?').get(role);
    if (r) { updates.push('role_id = ?'); params.push(r.id); }
  }
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
  params.push(req.params.id);
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  db.prepare(`INSERT INTO activity_log(user_id,action,resource,color) VALUES(?,?,?,?)`)
    .run(req.user.id, `User #${req.params.id} updated`, 'iam-core', 'blue');
  res.json({ success: true });
});

app.delete('/api/users/:id', auth, (req, res) => {
  if (parseInt(req.params.id) === req.user.id)
    return res.status(400).json({ error: 'Cannot delete yourself' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ─── ROLES ────────────────────────────────────────────────────────────────────
app.get('/api/roles', auth, (req, res) => {
  const rows = db.prepare(`
    SELECT r.*, COUNT(u.id) as user_count
    FROM roles r LEFT JOIN users u ON r.id = u.role_id
    GROUP BY r.id
  `).all();
  res.json(rows);
});

// ─── VMs ─────────────────────────────────────────────────────────────────────
app.get('/api/vms', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM vms ORDER BY created_at DESC').all());
});

app.post('/api/vms', auth, (req, res) => {
  const { name, type, az, web_service, ami, key_pair } = req.body;
  if (!name || !type || !az) return res.status(400).json({ error: 'name, type, az required' });
  const instance_id  = 'i-' + Math.random().toString(16).slice(2, 14);
  const private_ip   = `10.0.${Math.floor(Math.random()*20)+10}.${Math.floor(Math.random()*200)+10}`;
  const info = db.prepare(`INSERT INTO vms(instance_id,name,type,state,public_ip,private_ip,web_service,az,region,ami,key_pair)
    VALUES(?,?,?,'pending','-',?,?,?,'us-east-1',?,?)`)
    .run(instance_id, name, type, private_ip, web_service || 'Nginx 1.24', az, ami || 'Amazon Linux 2023', key_pair || 'iam-prod-keypair');
  // After 3s simulate running
  setTimeout(() => db.prepare(`UPDATE vms SET state='running' WHERE id=?`).run(info.lastInsertRowid), 3000);
  db.prepare(`INSERT INTO activity_log(user_id,action,resource,color) VALUES(?,?,?,?)`)
    .run(req.user.id, `EC2 instance ${name} launched in ${az}`, 'ec2', 'blue');
  res.json({ id: info.lastInsertRowid, instance_id, name, state: 'pending' });
});

app.put('/api/vms/:id/action', auth, (req, res) => {
  const { action } = req.body;
  const stateMap = { start: 'running', stop: 'stopped', terminate: 'terminated' };
  const newState = stateMap[action];
  if (!newState) return res.status(400).json({ error: 'Invalid action' });
  db.prepare('UPDATE vms SET state = ? WHERE id = ?').run(newState, req.params.id);
  db.prepare(`INSERT INTO activity_log(user_id,action,resource,color) VALUES(?,?,?,?)`)
    .run(req.user.id, `VM #${req.params.id} ${action}ed`, 'ec2', action === 'terminate' ? 'red' : 'orange');
  res.json({ success: true, state: newState });
});

// ─── CONTAINERS ───────────────────────────────────────────────────────────────
app.get('/api/containers', auth, (req, res) => {
  // Slightly randomise CPU for live feel
  const rows = db.prepare('SELECT * FROM containers ORDER BY created_at DESC').all();
  rows.forEach(r => {
    if (r.status.startsWith('Up')) r.cpu_pct = +(r.cpu_pct + (Math.random() * 2 - 1)).toFixed(1);
  });
  res.json(rows);
});

app.put('/api/containers/:id/action', auth, (req, res) => {
  const { action } = req.body;
  const c = db.prepare('SELECT * FROM containers WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Container not found' });
  let newStatus = c.status;
  if (action === 'stop')    newStatus = 'Exited (0)';
  if (action === 'start')   newStatus = 'Up just now';
  if (action === 'restart') newStatus = 'Up just now';
  db.prepare('UPDATE containers SET status = ? WHERE id = ?').run(newStatus, req.params.id);
  db.prepare(`INSERT INTO activity_log(user_id,action,resource,color) VALUES(?,?,?,?)`)
    .run(req.user.id, `Container ${c.name} ${action}ed`, 'docker', 'purple');
  res.json({ success: true, status: newStatus });
});

// ─── CRON JOBS ────────────────────────────────────────────────────────────────
app.get('/api/cron', auth, (req, res) => res.json(db.prepare('SELECT * FROM cron_jobs ORDER BY id').all()));

app.post('/api/cron', auth, (req, res) => {
  const { schedule, command, log_file } = req.body;
  if (!schedule || !command) return res.status(400).json({ error: 'schedule and command required' });
  const info = db.prepare(`INSERT INTO cron_jobs(schedule,command,log_file,status) VALUES(?,?,?,'success')`)
    .run(schedule, command, log_file || `/var/log/iam/${command.replace('.sh','')}.log`);
  res.json({ id: info.lastInsertRowid });
});

app.delete('/api/cron/:id', auth, (req, res) => {
  db.prepare('DELETE FROM cron_jobs WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ─── SCRIPTS ─────────────────────────────────────────────────────────────────
app.get('/api/scripts', auth, (req, res) => {
  res.json(db.prepare('SELECT id, name, category, created_at FROM scripts ORDER BY id').all());
});

app.get('/api/scripts/:id', auth, (req, res) => {
  const s = db.prepare('SELECT * FROM scripts WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Not found' });
  res.json(s);
});

app.post('/api/scripts', auth, (req, res) => {
  const { name, content, category } = req.body;
  if (!name || !content) return res.status(400).json({ error: 'name and content required' });
  try {
    const info = db.prepare(`INSERT INTO scripts(name,content,category) VALUES(?,?,?)`).run(name, content, category || 'maintenance');
    res.json({ id: info.lastInsertRowid });
  } catch { res.status(409).json({ error: 'Script name already exists' }); }
});

// ─── SECURITY GROUPS ──────────────────────────────────────────────────────────
app.get('/api/security-groups', auth, (req, res) => {
  const sgs = db.prepare('SELECT * FROM security_groups ORDER BY id').all();
  sgs.forEach(sg => sg.rules = db.prepare('SELECT * FROM sg_rules WHERE sg_id = ? ORDER BY id').all(sg.id));
  res.json(sgs);
});

// ─── METRICS ──────────────────────────────────────────────────────────────────
app.get('/api/metrics', auth, (req, res) => {
  // Fetch from DB and add live variation
  const rows = db.prepare('SELECT * FROM metrics ORDER BY id').all();
  rows.forEach(m => {
    const jitter = (Math.random() * 4 - 2);
    m.value = Math.max(0, +(m.value + jitter).toFixed(1));
  });
  res.json(rows);
});

// System metrics from actual OS
app.get('/api/metrics/system', auth, (req, res) => {
  const cpus   = os.cpus();
  const total  = os.totalmem();
  const free   = os.freemem();
  const usedMem = ((total - free) / total * 100).toFixed(1);
  const load   = os.loadavg();
  res.json({
    cpuModel: cpus[0]?.model || 'Unknown',
    cpuCount: cpus.length,
    cpuLoad1m:  load[0].toFixed(2),
    cpuLoad5m:  load[1].toFixed(2),
    cpuLoad15m: load[2].toFixed(2),
    totalMemGB: (total / 1e9).toFixed(1),
    freeMemGB:  (free  / 1e9).toFixed(1),
    usedMemPct: usedMem,
    platform: os.platform(),
    uptime: Math.floor(os.uptime() / 3600) + 'h ' + Math.floor((os.uptime() % 3600) / 60) + 'm',
    hostname: os.hostname(),
  });
});

// ─── BACKUPS ──────────────────────────────────────────────────────────────────
app.get('/api/backups', auth, (req, res) => res.json(db.prepare('SELECT * FROM backups ORDER BY id').all()));

// ─── ACTIVITY LOG ─────────────────────────────────────────────────────────────
app.get('/api/activity', auth, (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  res.json(db.prepare(`
    SELECT a.*, u.full_name, u.email
    FROM activity_log a LEFT JOIN users u ON a.user_id = u.id
    ORDER BY a.created_at DESC LIMIT ?
  `).all(limit));
});

// POST new activity (used by frontend actions)
app.post('/api/activity', auth, (req, res) => {
  const { action, resource, color } = req.body;
  db.prepare(`INSERT INTO activity_log(user_id,action,resource,color) VALUES(?,?,?,?)`)
    .run(req.user.id, action, resource || '-', color || 'blue');
  res.json({ success: true });
});

// ─── CHART DATA ───────────────────────────────────────────────────────────────
app.get('/api/charts/auth-events', auth, (req, res) => {
  // Generate realistic 7-day data
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  res.json({
    labels: days,
    success: days.map(() => Math.floor(250000 + Math.random() * 100000)),
    failed:  days.map(() => Math.floor(800  + Math.random() * 600)),
    mfa:     days.map(() => Math.floor(40000 + Math.random() * 15000)),
  });
});

app.get('/api/charts/cost-trend', auth, (req, res) => {
  res.json({
    labels:   ['Jan','Feb','Mar','Apr','May','Jun','Jul*','Aug*','Sep*'],
    actual:   [14200,15800,16900,17400,19200,18420,null,null,null],
    forecast: [null,null,null,null,null,18420,19100,18000,17200],
    target:   [null,null,null,null,null,10443,10200,9800,9500],
  });
});

app.get('/api/charts/auth-methods', auth, (req, res) => {
  res.json({ labels: ['SSO/SAML','Password+MFA','API Key','OAuth2','Certificate'], data: [45,30,12,10,3] });
});

app.get('/api/charts/failed-by-region', auth, (req, res) => {
  res.json({ labels: ['us-east-1','us-west-2','ap-south-1','eu-central-1'], data: [1240,890,1345,234] });
});

app.get('/api/charts/monthly-trend', auth, (req, res) => {
  res.json({
    labels: ['Jan','Feb','Mar','Apr','May','Jun'],
    events: [1.2,1.4,1.6,1.8,1.9,2.1],
    users:  [8.2,9.4,11.2,13.8,16.1,18.4],
  });
});

app.get('/api/charts/role-distribution', auth, (req, res) => {
  const rows = db.prepare(`
    SELECT r.label, COUNT(u.id) as count
    FROM roles r LEFT JOIN users u ON r.id = u.role_id
    GROUP BY r.id ORDER BY r.id
  `).all();
  res.json({ labels: rows.map(r => r.label), data: rows.map(r => r.count) });
});

// ─── PRICING DATA ────────────────────────────────────────────────────────────
app.get('/api/pricing', auth, (req, res) => {
  res.json([
    { icon:'🖥️', category:'EC2 Compute',   items:[
      {name:'24× t3.large (prod)',cost:'$7,680'},{name:'12× t3.medium (staging)',cost:'$2,304'},
      {name:'6× t3.small (dev)',cost:'$576'},{name:'4× c5.xlarge (auth)',cost:'$2,488'}], total:'$13,048'},
    { icon:'🗄️', category:'RDS (MySQL)',    items:[
      {name:'db.r6g.xlarge Primary Multi-AZ',cost:'$2,184'},{name:'db.r6g.large Read Replica',cost:'$873'},
      {name:'Storage 2TB × 3 gp3',cost:'$384'},{name:'Automated backups (30d)',cost:'$192'}], total:'$3,633'},
    { icon:'📦', category:'S3 Storage',     items:[
      {name:'8 TB logs + backups',cost:'$184'},{name:'S3 Glacier 90-day',cost:'$72'},
      {name:'Data transfer out',cost:'$128'},{name:'S3 API requests',cost:'$48'}], total:'$432'},
    { icon:'🌐', category:'Networking',     items:[
      {name:'2× NAT Gateway',cost:'$136'},{name:'Data transfer via NAT',cost:'$248'},
      {name:'ALB: 2 load balancers',cost:'$144'},{name:'CloudFront 50TB/mo',cost:'$168'}], total:'$696'},
    { icon:'📊', category:'CloudWatch',     items:[
      {name:'Custom metrics (2000)',cost:'$60'},{name:'5 Dashboards',cost:'$15'},
      {name:'Log storage 500GB',cost:'$25'},{name:'Alarms (200)',cost:'$20'}], total:'$120'},
    { icon:'🔒', category:'Security',       items:[
      {name:'AWS WAF',cost:'$44'},{name:'AWS Shield Standard',cost:'$0'},
      {name:'KMS (10 keys)',cost:'$10'},{name:'Secrets Manager 50',cost:'$30'},
      {name:'CloudTrail',cost:'$24'}], total:'$108'},
    { icon:'🚀', category:'ECS Fargate',    items:[{name:'12 Fargate tasks',cost:'$384'}], total:'$384'},
    { icon:'💾', category:'ElastiCache',    items:[
      {name:'cache.r7g.large (2 nodes)',cost:'$284'},{name:'Backup storage',cost:'$48'}], total:'$332'},
  ]);
});

// ─── LINUX USERS ─────────────────────────────────────────────────────────────
app.get('/api/linux/users', auth, (req, res) => {
  const rows = db.prepare(`
    SELECT u.username, r.name as group_name, u.status, u.mfa_enabled
    FROM users u JOIN roles r ON u.role_id = r.id ORDER BY u.id
  `).all();
  res.json(rows);
});

// ─── START SERVER ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n✅  IdentityGuard IAM Cloud API running at http://localhost:${PORT}`);
  console.log(`📂  Serving frontend from ${__dirname}`);
  console.log(`🗄️   SQLite DB: ${DB_PATH}\n`);
});
