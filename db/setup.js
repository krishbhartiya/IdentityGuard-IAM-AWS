// db/setup.js — IdentityGuard IAM Cloud Database Setup & Seed
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'identityguard.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ─── SCHEMA ───────────────────────────────────────────────────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS roles (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL UNIQUE,
    label      TEXT NOT NULL,
    description TEXT,
    color      TEXT DEFAULT 'blue',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS users (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    username     TEXT NOT NULL UNIQUE,
    email        TEXT NOT NULL UNIQUE,
    password     TEXT NOT NULL,
    role_id      INTEGER NOT NULL REFERENCES roles(id),
    full_name    TEXT,
    department   TEXT,
    status       TEXT DEFAULT 'active' CHECK(status IN ('active','inactive','locked')),
    mfa_enabled  INTEGER DEFAULT 1,
    last_login   DATETIME,
    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS vms (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    instance_id TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    type        TEXT NOT NULL,
    state       TEXT DEFAULT 'running' CHECK(state IN ('running','stopped','pending','terminated')),
    public_ip   TEXT,
    private_ip  TEXT NOT NULL,
    web_service TEXT,
    az          TEXT NOT NULL,
    region      TEXT DEFAULT 'us-east-1',
    ami         TEXT DEFAULT 'Amazon Linux 2023',
    key_pair    TEXT DEFAULT 'iam-prod-keypair',
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS containers (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    container_id TEXT NOT NULL UNIQUE,
    name         TEXT NOT NULL,
    image        TEXT NOT NULL,
    status       TEXT DEFAULT 'running',
    ports        TEXT,
    cpu_pct      REAL DEFAULT 0,
    mem_mb       REAL DEFAULT 0,
    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS cron_jobs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    schedule   TEXT NOT NULL,
    command    TEXT NOT NULL,
    log_file   TEXT,
    last_run   DATETIME,
    status     TEXT DEFAULT 'success' CHECK(status IN ('success','running','failed')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS scripts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL UNIQUE,
    content    TEXT NOT NULL,
    category   TEXT DEFAULT 'maintenance',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS security_groups (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    sg_id       TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    description TEXT,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sg_rules (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    sg_id      INTEGER NOT NULL REFERENCES security_groups(id) ON DELETE CASCADE,
    direction  TEXT NOT NULL CHECK(direction IN ('IN','OUT')),
    protocol   TEXT NOT NULL,
    port_range TEXT NOT NULL,
    source     TEXT NOT NULL,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS activity_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER REFERENCES users(id),
    action     TEXT NOT NULL,
    resource   TEXT,
    color      TEXT DEFAULT 'blue',
    ip_address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS alerts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT NOT NULL,
    message    TEXT,
    severity   TEXT DEFAULT 'warning' CHECK(severity IN ('critical','warning','info')),
    resource   TEXT,
    dismissed  INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS metrics (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    value       REAL NOT NULL,
    unit        TEXT,
    color       TEXT DEFAULT 'blue',
    sub_label   TEXT,
    recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS backups (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    type       TEXT NOT NULL,
    details    TEXT,
    retention  TEXT,
    size_gb    REAL DEFAULT 0,
    status     TEXT DEFAULT 'success' CHECK(status IN ('success','running','failed')),
    last_run   DATETIME DEFAULT CURRENT_TIMESTAMP,
    next_run   DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// ─── SEED ─────────────────────────────────────────────────────────────────────
const count = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
if (count > 0) { console.log('DB already seeded.'); module.exports = db; return; }

const hash = (p) => bcrypt.hashSync(p, 10);

// Roles
const insertRole = db.prepare('INSERT OR IGNORE INTO roles(name,label,description,color) VALUES(?,?,?,?)');
insertRole.run('admin',   'Administrator',     'Full platform access — all resources, all regions', 'red');
insertRole.run('manager', 'IAM Manager',       'Manage identities, policies, and access reviews',  'orange');
insertRole.run('staff',   'Operational Staff', 'Infrastructure operations, monitoring, deployments','blue');

const roles = {};
db.prepare('SELECT * FROM roles').all().forEach(r => roles[r.name] = r.id);

// Users
const insertUser = db.prepare(`INSERT INTO users(username,email,password,role_id,full_name,department,status,mfa_enabled,last_login)
  VALUES(?,?,?,?,?,?,?,?,datetime('now',?))`);

insertUser.run('admin',        'admin@identityguard.cloud',   hash('Admin@IAM#2026'),   roles.admin,   'Admin User',        'IT Operations', 'active', 1, '-1 minutes');
insertUser.run('manager',      'manager@identityguard.cloud', hash('Manager@IAM#2026'), roles.manager, 'Priya Sharma',      'IAM Team',      'active', 1, '-5 minutes');
insertUser.run('staff',        'staff@identityguard.cloud',   hash('Staff@IAM#2026'),   roles.staff,   'Raj Kumar',         'DevOps',        'active', 1, '-15 minutes');
insertUser.run('k.patel',      'k.patel@acme.com',            hash('pass1234'),          roles.manager, 'Krish Patel',       'Security',      'active', 1, '-2 minutes');
insertUser.run('j.smith',      'j.smith@corp.com',            hash('pass1234'),          roles.staff,   'John Smith',        'Engineering',   'active', 1, '-8 minutes');
insertUser.run('m.zhang',      'm.zhang@tech.io',             hash('pass1234'),          roles.staff,   'Min Zhang',         'Platform',      'active', 1, '-30 minutes');
insertUser.run('a.johnson',    'a.johnson@corp.com',          hash('pass1234'),          roles.staff,   'Alice Johnson',     'Engineering',   'active', 0, '-2 hours');
insertUser.run('r.kumar',      'r.kumar@acme.com',            hash('pass1234'),          roles.manager, 'Rahul Kumar',       'IAM Team',      'active', 1, '-1 hours');
insertUser.run('audit_user',   'audit@identityguard.cloud',   hash('Audit@IAM#2026'),    roles.staff,   'Audit Reader',      'Compliance',    'locked', 0, '-3 days');
insertUser.run('deploy_bot',   'deploy@identityguard.cloud',  hash('Deploy@IAM#2026'),   roles.staff,   'Deploy Service Acct','DevOps',       'active', 0, '-5 minutes');

// VMs
const insertVM = db.prepare(`INSERT INTO vms(instance_id,name,type,state,public_ip,private_ip,web_service,az,region) VALUES(?,?,?,?,?,?,?,?,?)`);
insertVM.run('i-0a1b2c3d4e5f','iam-api-01',      't3.large',  'running','54.12.34.56','-',           'Nginx 1.24','us-east-1a','us-east-1');
insertVM.run('i-0b2c3d4e5f6a','iam-api-02',      't3.large',  'running','54.12.34.57','-',           'Nginx 1.24','us-east-1b','us-east-1');
insertVM.run('i-0c3d4e5f6a7b','auth-server-01',  't3.medium', 'running','-',          '10.0.10.31',  'Node.js',   'us-east-1a','us-east-1');
insertVM.run('i-0d4e5f6a7b8c','db-primary-01',   'r6g.xlarge','running','-',          '10.0.20.11',  'MySQL 8.0', 'us-east-1a','us-east-1');
insertVM.run('i-0e5f6a7b8c9d','db-replica-01',   'r6g.large', 'running','-',          '10.0.20.12',  'MySQL 8.0', 'us-east-1b','us-east-1');
insertVM.run('i-0f6a7b8c9d0e','admin-portal-01', 't3.small',  'running','54.12.34.58','10.0.10.41',  'Apache 2.4','us-east-1c','us-east-1');
insertVM.run('i-0a7b8c9d0e1f','monitoring-01',   't3.medium', 'running','-',          '10.0.10.51',  'Grafana',   'us-east-1a','us-east-1');
insertVM.run('i-0b8c9d0e1f2a','bastion-01',      't3.micro',  'running','52.1.2.3',   '10.0.1.10',   'SSH Only',  'us-east-1a','us-east-1');
insertVM.run('i-0c9d0e1f2a3b','batch-worker-01', 't3.large',  'stopped','-',          '10.0.10.61',  '-',         'us-east-1b','us-east-1');
insertVM.run('i-0d0e1f2a3b4c','test-server-01',  't3.micro',  'pending', '-',         '10.0.10.71',  '-',         'us-east-1c','us-east-1');

// Containers
const insertC = db.prepare(`INSERT INTO containers(container_id,name,image,status,ports,cpu_pct,mem_mb) VALUES(?,?,?,?,?,?,?)`);
insertC.run('a1b2c3d4e5f6','iam-api',     'identityguard/iam-api:v2.4.1',     'Up 8 hours',   '0.0.0.0:8080->8080/tcp',18.2,284);
insertC.run('b2c3d4e5f6a7','iam-auth',    'identityguard/auth-service:v2.1.0','Up 8 hours',   '0.0.0.0:8081->8081/tcp', 6.4,128);
insertC.run('c3d4e5f6a7b8','nginx-proxy', 'nginx:1.24-alpine',                'Up 8 hours',   '80/tcp, 443/tcp',         1.2, 28);
insertC.run('d4e5f6a7b8c9','mysql-primary','mysql:8.0',                       'Up 8 hours',   '3306/tcp',               11.3,1228);
insertC.run('e5f6a7b8c9d0','redis-cache', 'redis:7-alpine',                   'Up 8 hours',   '6379/tcp',                0.8, 42);
insertC.run('f6a7b8c9d0e1','prometheus',  'prom/prometheus:latest',           'Up 8 hours',   '0.0.0.0:9090->9090/tcp',  2.1,148);
insertC.run('a7b8c9d0e1f2','grafana',     'grafana/grafana:latest',           'Up 8 hours',   '0.0.0.0:3000->3000/tcp',  3.4,212);
insertC.run('b8c9d0e1f2a3','iam-api-old', 'identityguard/iam-api:v2.3.0',    'Exited (0)',   '-',                       0,  0);
insertC.run('c9d0e1f2a3b4','db-migrate',  'identityguard/migrate:v2.4',       'Exited (0)',   '-',                       0,  0);

// Cron jobs
const insertCron = db.prepare(`INSERT INTO cron_jobs(schedule,command,log_file,last_run,status) VALUES(?,?,?,datetime('now',?),?)`);
insertCron.run('0 2 * * *',   'backup_db.sh',     '/var/log/iam/backup.log',  '-8 hours', 'success');
insertCron.run('*/5 * * * *', 'health_check.sh',  '/var/log/iam/health.log',  '-5 minutes','success');
insertCron.run('0 6 * * 1',   'cert_renew.sh',    '/var/log/iam/cert.log',    '-3 days',  'success');
insertCron.run('30 1 * * *',  'log_rotate.sh',    '/var/log/iam/rotate.log',  '-9 hours', 'success');
insertCron.run('0 */4 * * *', 'sync_policies.sh', '/var/log/iam/sync.log',    '-2 hours', 'running');

// Alerts
const insertAlert = db.prepare(`INSERT INTO alerts(title,message,severity,resource) VALUES(?,?,?,?)`);
insertAlert.run('Unusual Login Pattern Detected','Multiple failed attempts from new geo-location','critical','User: dev-bot-07 • Region: ap-south-1');
insertAlert.run('Certificate Expiring in 7 Days','Wildcard cert needs renewal before expiry','warning','wildcard.identityguard.cloud');
insertAlert.run('High Memory on db-primary-01','Memory usage at 87.3%, above 85% threshold','warning','db-primary-01 • us-east-1');

// Metrics
const insertMetric = db.prepare(`INSERT INTO metrics(name,value,unit,color,sub_label) VALUES(?,?,?,?,?)`);
insertMetric.run('CPU Utilization',      23.4,  '%',       'green',  'Avg across 48 instances');
insertMetric.run('Memory Usage',         67.2,  '%',       'orange', '9.2 GB / 16 GB per node');
insertMetric.run('Disk Usage',           44.1,  '%',       'blue',   '182 GB / 500 GB');
insertMetric.run('Network In',          284,    'MB/s',    'purple', 'Peak: 512 MB/s');
insertMetric.run('Network Out',         142,    'MB/s',    'teal',   'Peak: 280 MB/s');
insertMetric.run('DB Connections',      340,    '/500',    'blue',   'Primary: 248 / Replica: 92');
insertMetric.run('Auth Latency (P99)',  142,    'ms',      'green',  'SLA threshold: 500ms');
insertMetric.run('Error Rate',           0.13,  '%',       'green',  'Last 15 minutes');
insertMetric.run('Active Sessions',  48291,    '',        'blue',   'Peak today: 52,100');
insertMetric.run('Cache Hit Rate',      94.8,  '%',       'green',  'Redis ElastiCache');
insertMetric.run('Disk IOPS',         3200,    '',        'purple', 'Provisioned: 6,000');
insertMetric.run('App Threads',        248,    '/512',    'orange', 'JVM thread pool');

// Backups
const insertBackup = db.prepare(`INSERT INTO backups(type,details,retention,size_gb,status,last_run,next_run) VALUES(?,?,?,?,?,datetime('now',?),datetime('now',?))`);
insertBackup.run('Automated Daily Snapshot','S3: s3://iam-db-backups/daily/','30 days',847,'success','-8 hours','+16 hours');
insertBackup.run('Transaction Log Backup','Frequency: Every 5 minutes • RPO: <5 min','7 days',12,'success','-5 minutes','+5 minutes');
insertBackup.run('Weekly Full Backup (mysqldump)','Encrypted with KMS • Offsite: S3 Glacier','90 days',847,'success','-3 days','+4 days');
insertBackup.run('Cross-Region Backup','Destination: us-west-2 • RTO: <15 min','30 days',847,'success','-1 hours','+23 hours');

// Security groups
const insertSG = db.prepare(`INSERT INTO security_groups(sg_id,name,description) VALUES(?,?,?)`);
const insertRule = db.prepare(`INSERT INTO sg_rules(sg_id,direction,protocol,port_range,source,description) VALUES(?,?,?,?,?,?)`);

const sg1 = insertSG.run('sg-0a1b2c3d','sg-iam-alb',          'Application Load Balancer').lastInsertRowid;
insertRule.run(sg1,'IN', 'TCP','443','0.0.0.0/0',    'HTTPS from internet');
insertRule.run(sg1,'IN', 'TCP','80', '0.0.0.0/0',    'HTTP redirect');
insertRule.run(sg1,'OUT','ALL','ALL','sg-iam-web',    'To web servers');

const sg2 = insertSG.run('sg-0b2c3d4e','sg-iam-web-servers',  'IAM API / Web Servers').lastInsertRowid;
insertRule.run(sg2,'IN', 'TCP','8080','sg-iam-alb',  'From ALB only');
insertRule.run(sg2,'IN', 'TCP','22',  'sg-bastion',  'SSH from bastion');
insertRule.run(sg2,'OUT','TCP','3306','sg-iam-db',   'MySQL access');
insertRule.run(sg2,'OUT','TCP','6379','sg-iam-db',   'Redis access');
insertRule.run(sg2,'OUT','TCP','443', '0.0.0.0/0',   'HTTPS egress');

const sg3 = insertSG.run('sg-0c3d4e5f','sg-iam-database',     'MySQL / RDS Private').lastInsertRowid;
insertRule.run(sg3,'IN', 'TCP','3306','sg-iam-web',  'MySQL from app servers');
insertRule.run(sg3,'IN', 'TCP','3306','sg-bastion',  'MySQL from bastion (admin)');
insertRule.run(sg3,'OUT','NONE','-',  '-',           'No outbound');

const sg4 = insertSG.run('sg-0d4e5f6a','sg-bastion',          'Bastion Host / Jump Server').lastInsertRowid;
insertRule.run(sg4,'IN', 'TCP','22','10.10.0.0/24',  'SSH from corporate VPN');
insertRule.run(sg4,'OUT','TCP','22','10.0.0.0/16',   'SSH to private subnets');

// Activity log (recent entries)
const insertActivity = db.prepare(`INSERT INTO activity_log(user_id,action,resource,color,ip_address,created_at) VALUES(?,?,?,?,?,datetime('now',?))`);
insertActivity.run(4,'User k.patel@acme.com authenticated via SAML SSO',    'auth-service','blue',  '10.0.1.21', '-1 minutes');
insertActivity.run(1,'IAM role EC2-ReadOnly created by iam_admin',           'iam-core',    'green', '10.0.1.10', '-3 minutes');
insertActivity.run(3,'MFA device enrolled for m.zhang@tech.io',              'auth-service','orange','10.0.1.31', '-5 minutes');
insertActivity.run(9,'Brute-force protection triggered — user audit locked', 'security',    'red',   '45.33.12.197','-8 minutes');
insertActivity.run(1,'CloudWatch alarm HIGH_CPU_iam-api-01 resolved',        'cloudwatch',  'blue',  '10.0.1.10', '-12 minutes');
insertActivity.run(10,'backup_db.sh completed successfully',                  'cron',        'green', '10.0.1.10', '-18 minutes');

// Scripts
const insertScript = db.prepare(`INSERT INTO scripts(name,content,category) VALUES(?,?,?)`);
insertScript.run('backup_db.sh', `#!/bin/bash
# IdentityGuard IAM Cloud — Database Backup Script
# Runs daily at 02:00 UTC via cron
set -euo pipefail
DB_HOST="10.0.20.11"
DB_USER="backup_user"
DB_NAME="iam_core iam_auth iam_analytics"
BACKUP_DIR="/opt/backups/mysql"
S3_BUCKET="s3://iam-db-backups"
RETENTION_DAYS=30
DATE=$(date +%Y%m%d_%H%M%S)
LOG="/var/log/iam/backup.log"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG"; }
log "Starting IAM database backup — $DATE"
mkdir -p "$BACKUP_DIR/$DATE"

for DB in $DB_NAME; do
    log "Backing up database: $DB"
    mysqldump -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASS" \\
        --single-transaction --routines --triggers --master-data=2 \\
        "$DB" | gzip > "$BACKUP_DIR/$DATE/\${DB}_\${DATE}.sql.gz"
    log "✓ $DB backup complete"
done

aws s3 cp "$BACKUP_DIR/$DATE/" "$S3_BUCKET/daily/$DATE/" \\
    --recursive --sse aws:kms --sse-kms-key-id alias/iam-backup-key \\
    --storage-class STANDARD_IA

find "$BACKUP_DIR" -type d -mtime +$RETENTION_DAYS -exec rm -rf {} + 2>/dev/null || true
log "✓ Backup complete. Uploaded to $S3_BUCKET/daily/$DATE/"

aws sns publish \\
    --topic-arn "arn:aws:sns:us-east-1:123456789:iam-backup-alerts" \\
    --message "IAM DB backup successful: $DATE" \\
    --subject "✅ IAM Backup Success"`, 'backup');

insertScript.run('health_check.sh', `#!/bin/bash
# IdentityGuard IAM Cloud — Health Check Script
# Runs every 5 minutes via cron
SERVICES=("nginx" "mysql" "iam-api" "redis" "auth-service")
LOG="/var/log/iam/health.log"
FAILED=0

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG"; }

for SVC in "\${SERVICES[@]}"; do
    if systemctl is-active --quiet "$SVC"; then
        log "✓ $SVC: active"
    else
        log "✗ $SVC: FAILED — attempting restart"
        systemctl restart "$SVC" && log "  → $SVC restarted" || {
            log "  → $SVC restart FAILED"
            FAILED=$((FAILED + 1))
        }
    fi
done

check_http() {
    local STATUS=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$1")
    [ "$STATUS" = "$2" ] && log "✓ HTTP $1: $STATUS" || { log "✗ HTTP $1: $STATUS"; FAILED=$((FAILED+1)); }
}

check_http "http://localhost:8080/health" "200"
check_http "http://localhost:8081/health" "200"

DISK=$(df / | awk 'NR==2{print $5}' | tr -d '%')
[ "$DISK" -gt 85 ] && { log "⚠ Disk critical: $DISK%"; FAILED=$((FAILED+1)); }

if [ "$FAILED" -gt 0 ]; then
    aws sns publish --topic-arn "arn:aws:sns:us-east-1:123456789:iam-ops-alerts" \\
        --message "Health check FAILED: $FAILED services down" --subject "🚨 IAM Health Alert"
    exit 1
fi
log "✓ All health checks passed"`, 'operations');

insertScript.run('deploy.sh', `#!/bin/bash
# IdentityGuard IAM Cloud — Blue-Green Deployment Script
set -euo pipefail
VERSION=\${1:-"latest"}
ENV=\${2:-"production"}
SERVICE="iam-api"
LOG="/var/log/iam/deploy.log"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] [$ENV] $1" | tee -a "$LOG"; }
log "Deploying $SERVICE v$VERSION → $ENV"

docker pull "identityguard/$SERVICE:$VERSION"

OLD=$(docker ps -q --filter name=$SERVICE)
docker run -d --name "\${SERVICE}-green" -e "ENV=$ENV" -e "VERSION=$VERSION" \\
    -p 8082:8080 "identityguard/$SERVICE:$VERSION"

sleep 10
HEALTH=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:8082/health)
if [ "$HEALTH" != "200" ]; then
    log "ERROR: Health check failed ($HEALTH) — rolling back"
    docker rm -f "\${SERVICE}-green"
    exit 1
fi

docker rm -f $OLD 2>/dev/null || true
docker rename "\${SERVICE}-green" "$SERVICE"
nginx -s reload

log "✓ Deployment complete: $SERVICE v$VERSION on $ENV"

aws sns publish --topic-arn "arn:aws:sns:us-east-1:123456789:iam-deploy-alerts" \\
    --message "Deployment successful: $SERVICE v$VERSION to $ENV" \\
    --subject "✅ IAM Deploy Success"`, 'deployment');

insertScript.run('log_rotate.sh', `#!/bin/bash
# IdentityGuard IAM Cloud — Log Rotation Script
LOG_DIR="/var/log/iam"
ARCHIVE_DIR="/opt/archives/logs"
MAX_AGE_DAYS=30
DATE=$(date +%Y%m%d)

mkdir -p "$ARCHIVE_DIR/$DATE"
for LOG in "$LOG_DIR"/*.log; do
    NAME=$(basename "$LOG" .log)
    gzip -c "$LOG" > "$ARCHIVE_DIR/$DATE/\${NAME}_\${DATE}.log.gz"
    truncate -s 0 "$LOG"
    echo "$(date) Log rotated: $NAME" >> "$LOG_DIR/rotate.log"
done

aws s3 sync "$ARCHIVE_DIR/$DATE/" "s3://iam-logs-archive/$DATE/" --sse aws:kms
find "$ARCHIVE_DIR" -type d -mtime +$MAX_AGE_DAYS -exec rm -rf {} + 2>/dev/null || true
echo "✓ Log rotation complete"`, 'maintenance');

insertScript.run('sync_policies.sh', `#!/bin/bash
# IdentityGuard IAM Cloud — Policy Sync Script
# Syncs IAM policies from AWS to local DB every 4 hours
DB_HOST="10.0.20.11"
LOG="/var/log/iam/sync.log"
log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG"; }

log "Starting policy sync from AWS IAM..."
POLICIES=$(aws iam list-policies --scope Local --query 'Policies[*].[PolicyName,Arn,AttachmentCount]' --output text)

COUNT=0
while IFS=$'\\t' read -r NAME ARN ATTACHMENTS; do
    mysql -h "$DB_HOST" -u iam_app -p"$DB_PASS" iam_core \\
        -e "INSERT INTO policies(name,arn,attachment_count) VALUES('$NAME','$ARN',$ATTACHMENTS)
            ON DUPLICATE KEY UPDATE attachment_count=$ATTACHMENTS, updated_at=NOW();"
    COUNT=$((COUNT+1))
done <<< "$POLICIES"

log "✓ Synced $COUNT policies from AWS IAM"`, 'sync');

console.log('✅  Database seeded successfully at', DB_PATH);
module.exports = db;
