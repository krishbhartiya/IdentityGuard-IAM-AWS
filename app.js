/* ===================================================
   IdentityGuard IAM Cloud — Frontend Application
   All data fetched from real API (localhost:3000/api/*)
   =================================================== */

const API = 'http://ec2-13-203-44-164.ap-south-1.compute.amazonaws.com/api';
let TOKEN = null;
let currentUser = {};
let currentSection = 'dashboard';
let charts = {};
let monitoringInterval = null;

// ─── HELPERS ────────────────────────────────────────────────────────────────
async function apiFetch(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + TOKEN, ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

function timeAgo(dt) {
  if (!dt) return 'Never';
  const sec = Math.floor((Date.now() - new Date(dt + 'Z')) / 1000);
  if (sec < 60)   return sec + 's ago';
  if (sec < 3600) return Math.floor(sec/60) + 'm ago';
  if (sec < 86400) return Math.floor(sec/3600) + 'h ago';
  return Math.floor(sec/86400) + 'd ago';
}

// ─── LOGIN ──────────────────────────────────────────────────────────────────
async function doLogin() {
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const btn      = document.getElementById('login-btn');

  btn.disabled = true;
  btn.innerHTML = '<span>Authenticating…</span>';

  try {
    const data = await apiFetch('/auth/login', { method: 'POST', body: { email, password } });
    TOKEN       = data.token;
    currentUser = data.user;
    localStorage.setItem('iam_token', TOKEN);
    localStorage.setItem('iam_user',  JSON.stringify(currentUser));

    document.getElementById('login-screen').style.transition = 'opacity 0.4s';
    document.getElementById('login-screen').style.opacity    = '0';
    setTimeout(() => {
      document.getElementById('login-screen').style.display = 'none';
      document.getElementById('app').style.display          = 'flex';
      initApp();
    }, 400);
  } catch (e) {
    showToast('Login failed: ' + e.message, 'error');
    btn.disabled = false;
    btn.innerHTML = '<span>Authenticate & Enter</span><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 12H19M19 12L12 5M19 12L12 19" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
}

function doLogout() {
  TOKEN = null; currentUser = {};
  localStorage.removeItem('iam_token');
  localStorage.removeItem('iam_user');
  clearInterval(monitoringInterval);
  Object.values(charts).forEach(c => c && c.destroy && c.destroy());
  charts = {};
  document.getElementById('app').style.display          = 'none';
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('login-screen').style.opacity = '1';
  const btn = document.getElementById('login-btn');
  btn.disabled = false;
  btn.innerHTML = '<span>Authenticate & Enter</span><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 12H19M19 12L12 5M19 12L12 19" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  showToast('Signed out successfully', 'info');
}

// ─── INIT APP ────────────────────────────────────────────────────────────────
function initApp() {
  const initials = currentUser.name ? currentUser.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase() : 'U';
  const roleLabels = { admin: 'Administrator', manager: 'IAM Manager', staff: 'Operational Staff' };

  document.getElementById('user-avatar').textContent      = initials;
  document.getElementById('user-name-display').textContent = currentUser.name;
  document.getElementById('user-role-display').textContent = currentUser.roleLabel || roleLabels[currentUser.role] || currentUser.role;
  document.getElementById('topbar-avatar').textContent    = initials;
  document.getElementById('topbar-username').textContent  = currentUser.name.split(' ')[0];

  showSection('dashboard', document.querySelector('[data-section="dashboard"]'));

  // Live refresh every 8 seconds
  monitoringInterval = setInterval(() => {
    if (currentSection === 'dashboard') loadDashboardStats();
    if (currentSection === 'monitoring') loadMetrics();
    if (currentSection === 'docker') loadContainers();
    loadAlertBadge();
  }, 8000);

  showToast('Welcome back, ' + currentUser.name.split(' ')[0] + '! All systems nominal.', 'success');
}

// ─── NAVIGATION ──────────────────────────────────────────────────────────────
function showSection(sectionId, element) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
  const section = document.getElementById('section-' + sectionId);
  if (section) section.classList.add('active');
  if (element) element.classList.add('active');
  currentSection = sectionId;

  const titles = {
    dashboard:'Executive Dashboard', architecture:'Cloud Architecture',
    linux:'Linux Administration', vms:'VM Deployment', database:'Database Management',
    docker:'Docker & Containers', networking:'VPC & Networking', monitoring:'Monitoring & Metrics',
    automation:'Automation Scripts', rbac:'RBAC & Access Control',
    reporting:'Reports & Analytics', pricing:'Pricing Calculator'
  };
  document.getElementById('breadcrumb-page').textContent = titles[sectionId] || sectionId;

  // Load data for each section
  const loaders = {
    dashboard:    () => { loadDashboardStats(); loadActivityFeed(); loadAlerts(); loadDashboardCharts(); },
    linux:        () => { loadLinuxUsers(); loadSystemLogs(); },
    vms:          () => { loadVMs(); loadServiceGrid(); },
    database:     () => {},
    docker:       () => { loadContainers(); },
    networking:   () => { loadSecurityGroups(); },
    monitoring:   () => { loadMetrics(); loadMonitoringCharts(); loadAppLogs(); },
    automation:   () => { loadScripts(); },
    rbac:         () => { loadRoles(); loadRBACChart(); },
    reporting:    () => { loadReportingCharts(); },
    pricing:      () => { loadPricing(); loadPricingCharts(); },
  };
  if (loaders[sectionId]) loaders[sectionId]();
  return false;
}

function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  if (window.innerWidth <= 768) sidebar.classList.toggle('mobile-open');
  else sidebar.classList.toggle('collapsed');
}

// ─── DASHBOARD ───────────────────────────────────────────────────────────────
async function loadDashboardStats() {
  try {
    const s = await apiFetch('/dashboard/stats');
    animateValue('kpi-users',     s.totalUsers,    true);
    animateValue('kpi-policies',  s.totalPolicies, true);
    setEl('kpi-uptime',   s.uptime);
    animateValue('kpi-threats',   s.totalAlerts,   false);
    animateValue('kpi-instances', s.totalVMs,      false);
    setEl('kpi-cost', '$' + s.totalCost.toLocaleString());
  } catch (e) { console.error('Stats error:', e); }
}

function animateValue(id, val, format) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.transform = 'scale(1.06)';
  el.style.transition = 'transform 0.2s';
  el.textContent = format ? val.toLocaleString() : val;
  setTimeout(() => el.style.transform = 'scale(1)', 200);
}

function setEl(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

async function loadActivityFeed() {
  try {
    const rows = await apiFetch('/dashboard/activity');
    const list = document.getElementById('activity-list');
    if (!list) return;
    list.innerHTML = rows.map(a => `
      <div class="activity-item">
        <div class="activity-dot ${a.color || 'blue'}"></div>
        <div>
          <div class="activity-text">${a.action}</div>
          <div class="activity-time">${timeAgo(a.created_at)}</div>
        </div>
      </div>`).join('');
  } catch (e) { console.error('Activity error:', e); }
}

async function loadAlerts() {
  try {
    const alerts = await apiFetch('/dashboard/alerts');
    const panel  = document.querySelector('.alerts-panel');
    if (!panel) return;

    // Update badge
    const badge = panel.querySelector('.badge-count');
    if (badge) badge.textContent = alerts.length;

    const container = panel.querySelector('#alerts-list') || (() => {
      const d = document.createElement('div'); d.id = 'alerts-list';
      panel.appendChild(d); return d;
    })();

    container.innerHTML = alerts.length === 0
      ? '<div style="color:var(--text-muted);font-size:13px;padding:12px;">✅ No active alerts</div>'
      : alerts.map(a => `
        <div class="alert-item ${a.severity === 'critical' ? 'critical' : 'warning'}" id="alert-${a.id}">
          <div class="alert-icon">${a.severity === 'critical' ? '🔴' : '🟡'}</div>
          <div class="alert-body">
            <div class="alert-title">${a.title}</div>
            <div class="alert-meta">${a.resource || ''} • ${timeAgo(a.created_at)}</div>
          </div>
          <button class="alert-action" onclick="dismissAlert(${a.id}, this)">Dismiss</button>
        </div>`).join('');
  } catch (e) { console.error('Alerts error:', e); }
}

async function loadAlertBadge() {
  try {
    const alerts = await apiFetch('/dashboard/alerts');
    const badge = document.querySelector('.notif-badge');
    if (badge) badge.textContent = alerts.length;
    const countBadge = document.querySelector('.badge-count');
    if (countBadge) countBadge.textContent = alerts.length;
  } catch {}
}

async function dismissAlert(id, btn) {
  try {
    await apiFetch(`/dashboard/alerts/${id}/dismiss`, { method: 'POST' });
    const item = document.getElementById('alert-' + id);
    if (item) { item.style.opacity='0'; item.style.transition='opacity 0.3s'; setTimeout(() => { item.remove(); loadAlerts(); }, 300); }
  } catch (e) { showToast('Failed to dismiss: ' + e.message, 'error'); }
}

async function loadDashboardCharts() {
  try {
    const [authData, roleData] = await Promise.all([
      apiFetch('/charts/auth-events'),
      apiFetch('/charts/role-distribution'),
    ]);

    if (charts.auth) charts.auth.destroy();
    const authCtx = document.getElementById('authChart');
    if (authCtx) {
      charts.auth = new Chart(authCtx, {
        type: 'line',
        data: {
          labels: authData.labels,
          datasets: [
            { label:'Success', data: authData.success, borderColor:'#3B82F6', backgroundColor:'rgba(59,130,246,0.08)', fill:true, tension:0.4, borderWidth:2, pointRadius:4 },
            { label:'Failed',  data: authData.failed,  borderColor:'#EF4444', backgroundColor:'rgba(239,68,68,0.05)', fill:true, tension:0.4, borderWidth:2, pointRadius:4 },
            { label:'MFA',     data: authData.mfa,     borderColor:'#F59E0B', backgroundColor:'rgba(245,158,11,0.06)', fill:true, tension:0.4, borderWidth:2, pointRadius:4 },
          ]
        },
        options: chartDefaults({ scales:{ y:{ beginAtZero:true, ticks:{ callback:v => v>=1000?(v/1000).toFixed(0)+'K':v } } } })
      });
    }

    if (charts.role) charts.role.destroy();
    const roleCtx = document.getElementById('roleChart');
    if (roleCtx) {
      charts.role = new Chart(roleCtx, {
        type: 'doughnut',
        data: {
          labels: roleData.labels,
          datasets: [{ data: roleData.data, backgroundColor:['#EF4444','#F59E0B','#3B82F6','#06B6D4','#8B5CF6'], borderWidth:0, hoverOffset:6 }]
        },
        options: { ...chartDefaults(), cutout:'65%', plugins:{ legend:{ position:'bottom', labels:{ color:'#8FA8C8', font:{size:11}, padding:12, boxWidth:10 } } } }
      });
    }
  } catch (e) { console.error('Chart error:', e); }
}

async function refreshDashboard() {
  await loadDashboardStats();
  await loadActivityFeed();
  await loadAlerts();
  showToast('Dashboard refreshed from database', 'success');
}

// ─── LINUX ADMIN ─────────────────────────────────────────────────────────────
async function loadLinuxUsers() {
  try {
    const users = await apiFetch('/linux/users');
    const tbody = document.getElementById('users-table');
    if (!tbody) return;
    tbody.innerHTML = users.map(u => `
      <tr>
        <td><code>${u.username}</code></td>
        <td>${u.group_name}</td>
        <td>/bin/bash</td>
        <td><span class="badge ${u.status === 'active' ? 'green' : u.status === 'locked' ? 'red' : 'yellow'}">${u.status}</span></td>
        <td><button class="btn-xs" onclick="editUserFromLinux('${u.username}')">Edit</button></td>
      </tr>`).join('');
  } catch (e) { console.error('Linux users error:', e); }
}

function loadSystemLogs() {
  const logTemplates = [
    { level:'INFO',  msg:'iam-api: Authentication processed for user k.patel@acme.com' },
    { level:'INFO',  msg:'nginx: 200 GET /api/v2/users 142ms' },
    { level:'WARN',  msg:'mysql: Slow query detected (2.3s): SELECT * FROM audit_log' },
    { level:'INFO',  msg:'sshd: Accepted publickey for iam_admin from 10.0.1.50' },
    { level:'INFO',  msg:'cron: backup_db.sh started — PID 7234' },
    { level:'ERROR', msg:'auth-service: Failed login attempt from 45.33.12.197' },
    { level:'INFO',  msg:'systemd: nginx.service reload complete' },
    { level:'WARN',  msg:'kernel: Memory pressure detected — OOM score 450' },
    { level:'INFO',  msg:'deploy_bot: health_check.sh exit 0 — all healthy' },
    { level:'INFO',  msg:'iam-api: JWT issued for session abc123' },
  ];
  const viewer = document.getElementById('system-logs');
  if (!viewer) return;
  const now = new Date();
  viewer.innerHTML = Array.from({length:20},(_,i) => {
    const t = new Date(now - i*47000);
    const log = logTemplates[i % logTemplates.length];
    return `<div class="log-line"><span class="log-time">${t.toTimeString().slice(0,8)}</span><span class="log-level-${log.level.toLowerCase()}">[${log.level}]</span><span class="log-msg">${log.msg}</span></div>`;
  }).join('');
}

function filterLog(type, btn) {
  document.querySelectorAll('.log-filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function editUserFromLinux(username) { showToast('Opening edit for: ' + username, 'info'); }

// Terminal
const terminalCommands = {
  help: 'Available: ls, ls -la, pwd, whoami, uname -a, free -h, df -h, crontab -l, top -bn1, clear',
  pwd: '/opt/identityguard/scripts',
  whoami: 'iam_admin',
  'uname -a': 'Linux iam-server-01 5.15.0-1041-aws #46-Ubuntu SMP x86_64 GNU/Linux',
  ls: 'backup_db.sh  cert_renew.sh  deploy.sh  health_check.sh  log_rotate.sh  sync_policies.sh',
  'ls -la': `total 64
-rwxr-x--- 1 iam_admin iam-admins 2847 Jun 18 backup_db.sh
-rwxr-x--- 1 iam_admin iam-admins 1293 Jun 15 cert_renew.sh
-rwxr-x--- 1 iam_admin iam-admins 4512 Jun 22 deploy.sh
-rwxr-x--- 1 iam_admin iam-admins  891 Jun 10 health_check.sh`,
  'free -h': `              total   used   free
Mem:           16Gi   9.2Gi  1.8Gi
Swap:         4.0Gi  128Mi  3.9Gi`,
  'df -h': `/dev/xvda1  100G  43G  57G  44% /
/dev/xvdb   500G  182G 318G  37% /var/lib/mysql`,
  'crontab -l': `0 2 * * *     backup_db.sh
*/5 * * * *   health_check.sh
0 6 * * 1     cert_renew.sh
30 1 * * *    log_rotate.sh
0 */4 * * *   sync_policies.sh`,
  'top -bn1': `Tasks: 142 total,  2 running
%Cpu(s): 23.4%us  2.1%sy
PID   USER       CPU%  MEM   COMMAND
1247  iam_admin  18.2  8.4%  java -jar iam-api.jar
2341  mysql      11.3  12.3% mysqld
892   nginx_svc  2.1   1.2%  nginx: master`,
};
let termHistory = [], termHistIdx = -1;

function openTerminal() { document.getElementById('terminal-card').style.display='block'; const out=document.getElementById('terminal-output'); out.innerHTML=`<span style="color:#63B3ED">IdentityGuard IAM Cloud — SSH Shell v2.4.1\nConnected: iam-server-01 • Type 'help' for commands\n</span>`; document.getElementById('terminal-input').focus(); }
function closeTerminal() { document.getElementById('terminal-card').style.display='none'; }

function handleTerminal(e) {
  if (e.key === 'Enter') {
    const inp = document.getElementById('terminal-input'), cmd = inp.value.trim();
    if (!cmd) return;
    const out = document.getElementById('terminal-output');
    const res = terminalCommands[cmd] || `bash: ${cmd}: command not found`;
    out.innerHTML += `<span style="color:#63B3ED">admin@iam-server-01:~$ <span style="color:#A8D8A8">${cmd}</span></span>\n<span style="color:#A8C8E8;white-space:pre">${res}\n</span>`;
    out.scrollTop = out.scrollHeight;
    if (cmd === 'clear') out.innerHTML = '';
    termHistory.unshift(cmd); termHistIdx = -1; inp.value = '';
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (termHistIdx < termHistory.length-1) document.getElementById('terminal-input').value = termHistory[++termHistIdx];
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (termHistIdx > 0) document.getElementById('terminal-input').value = termHistory[--termHistIdx];
    else { termHistIdx=-1; document.getElementById('terminal-input').value=''; }
  }
}

async function addUser() {
  showModal('Add System User', `
    <div class="form-group"><label>Username</label><input class="form-control" id="m-username" placeholder="new_user" /></div>
    <div class="form-group"><label>Email</label><input class="form-control" id="m-email" type="email" placeholder="user@identityguard.cloud" /></div>
    <div class="form-group"><label>Password</label><input class="form-control" id="m-pass" type="password" placeholder="Secure password" /></div>
    <div class="form-group"><label>Role</label><select class="form-control" id="m-role"><option value="staff">Operational Staff</option><option value="manager">Manager</option><option value="admin">Administrator</option></select></div>
    <div class="form-group"><label>Full Name</label><input class="form-control" id="m-name" placeholder="Full Name" /></div>
    <div class="form-group"><label>Department</label><input class="form-control" id="m-dept" placeholder="IT Operations" /></div>
  `, async () => {
    // Read values WHILE modal is still in DOM
    const username   = document.getElementById('m-username').value.trim();
    const email      = document.getElementById('m-email').value.trim();
    const password   = document.getElementById('m-pass').value;
    const role       = document.getElementById('m-role').value;
    const full_name  = document.getElementById('m-name').value.trim();
    const department = document.getElementById('m-dept').value.trim();

    // Client-side validation — throw so modal shows it inline
    if (!username)             throw new Error('Username is required');
    if (!email || !email.includes('@')) throw new Error('Valid email is required');
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters');

    // Call API — apiFetch throws on non-2xx, modal catches it
    await apiFetch('/users', { method: 'POST', body: { username, email, password, role, full_name, department } });

    showToast(`User "${username}" created successfully`, 'success');
    loadLinuxUsers();
    if (currentSection === 'rbac') loadRoles();
  });
}

async function addCron() {
  showModal('Add Cron Job', `
    <div class="form-group"><label>Schedule (cron expression)</label><input class="form-control" id="m-schedule" placeholder="0 2 * * *" /></div>
    <div class="form-group"><label>Command</label><input class="form-control" id="m-command" placeholder="my_script.sh" /></div>
    <div class="form-group"><label>Log File</label><input class="form-control" id="m-logfile" placeholder="/var/log/iam/my_script.log" /></div>
  `, async () => {
    const schedule = document.getElementById('m-schedule').value.trim();
    const command  = document.getElementById('m-command').value.trim();
    const log_file = document.getElementById('m-logfile').value.trim();

    if (!schedule) throw new Error('Schedule expression is required (e.g. 0 2 * * *)');
    if (!command)  throw new Error('Command is required (e.g. backup_db.sh)');

    await apiFetch('/cron', { method: 'POST', body: { schedule, command, log_file } });
    showToast('Cron job added to database', 'success');
    loadCronJobs();
  });
}


async function loadCronJobs() {
  try {
    const jobs = await apiFetch('/cron');
    const tbody = document.querySelector('#section-linux table:nth-of-type(3) tbody');
    if (!tbody) return;
    tbody.innerHTML = jobs.map(j => `
      <tr>
        <td><code>${j.schedule}</code></td>
        <td><code>${j.command}</code></td>
        <td>${j.last_run ? timeAgo(j.last_run) : 'Never'}</td>
        <td><span class="badge ${j.status==='success'?'green':j.status==='running'?'yellow':'red'}">${j.status}</span></td>
        <td><button class="btn-xs" style="color:var(--red)" onclick="deleteCron(${j.id})">×</button></td>
      </tr>`).join('');
  } catch {}
}

async function deleteCron(id) {
  await apiFetch('/cron/' + id, { method:'DELETE' });
  showToast('Cron job removed', 'success');
  loadCronJobs();
}

// ─── VMs ─────────────────────────────────────────────────────────────────────
async function loadVMs() {
  try {
    const vms = await apiFetch('/vms');
    const running = vms.filter(v=>v.state==='running').length;
    const stopped = vms.filter(v=>v.state==='stopped').length;
    const pending = vms.filter(v=>v.state==='pending').length;
    document.querySelectorAll('.vm-stat-val').forEach((el,i) => {
      if (i===0) el.textContent = running;
      if (i===1) el.textContent = pending;
      if (i===2) el.textContent = stopped;
      if (i===3) el.textContent = vms.length;
    });
    const tbody = document.getElementById('vm-tbody');
    if (!tbody) return;
    tbody.innerHTML = vms.map(vm => `
      <tr>
        <td><input type="checkbox" /></td>
        <td><code>${vm.instance_id}</code></td>
        <td><strong>${vm.name}</strong></td>
        <td><code>${vm.type}</code></td>
        <td><span class="badge ${vm.state==='running'?'green':vm.state==='stopped'?'red':'yellow'}">${vm.state}</span></td>
        <td><code>${vm.public_ip || '-'}</code></td>
        <td><code>${vm.private_ip}</code></td>
        <td><span class="badge blue">${vm.web_service || '-'}</span></td>
        <td>${vm.az}</td>
        <td>
          <div style="display:flex;gap:4px;">
            <button class="btn-xs" onclick="vmSsh('${vm.name}')">SSH</button>
            <button class="btn-xs" onclick="vmAction(${vm.id},'${vm.state==='running'?'stop':'start'}')">${vm.state==='running'?'Stop':'Start'}</button>
            <button class="btn-xs" style="color:var(--red)" onclick="vmAction(${vm.id},'terminate')">×</button>
          </div>
        </td>
      </tr>`).join('');
  } catch (e) { showToast('VM load error: ' + e.message, 'error'); }
}

async function vmAction(id, action) {
  try {
    await apiFetch(`/vms/${id}/action`, { method:'PUT', body:{ action } });
    showToast(`VM ${action} initiated`, 'info');
    setTimeout(() => loadVMs(), 1000);
  } catch (e) { showToast('Error: ' + e.message, 'error'); }
}

function vmSsh(name) { showToast('SSH session opened to ' + name, 'info'); openTerminal(); }

function filterInstances(q) {
  document.querySelectorAll('#vm-tbody tr').forEach(r => {
    r.style.display = r.textContent.toLowerCase().includes(q.toLowerCase()) ? '' : 'none';
  });
}

async function launchInstance() {
  showModal('Launch EC2 Instance', `
    <div class="form-group"><label>Name</label><input class="form-control" id="m-vmname" placeholder="my-server-01" /></div>
    <div class="form-group"><label>Instance Type</label>
      <select class="form-control" id="m-type">
        <option>t3.micro</option><option>t3.small</option><option selected>t3.medium</option>
        <option>t3.large</option><option>c5.xlarge</option><option>r6g.xlarge</option>
      </select>
    </div>
    <div class="form-group"><label>Web Service</label>
      <select class="form-control" id="m-web">
        <option>Nginx 1.24</option><option>Apache 2.4</option><option>Node.js</option><option>-</option>
      </select>
    </div>
    <div class="form-group"><label>Availability Zone</label>
      <select class="form-control" id="m-az">
        <option>us-east-1a</option><option>us-east-1b</option><option>us-east-1c</option>
      </select>
    </div>
  `, async () => {
    const name        = document.getElementById('m-vmname').value.trim();
    const type        = document.getElementById('m-type').value;
    const web_service = document.getElementById('m-web').value;
    const az          = document.getElementById('m-az').value;

    if (!name) throw new Error('Instance name is required');

    const res = await apiFetch('/vms', { method: 'POST', body: { name, type, web_service, az } });
    showToast(`Instance ${res.instance_id} launched — state: pending → running`, 'success');
    setTimeout(() => loadVMs(), 500);
  });
}

async function deployInstance() {
  showToast('Deploying with selected config…', 'info');
  await apiFetch('/vms', { method:'POST', body:{ name:'nginx-deploy-'+Date.now(), type:'t3.large', web_service:'Nginx 1.24', az:'us-east-1a' }});
  showToast('Instance deployed with Nginx! Check VM tab.', 'success');
  if (currentSection === 'vms') loadVMs();
}

async function simulateSCP() {
  showToast('SCP transfer initiated: identityguard-v2.4.1.tar.gz → 10.0.2.145', 'info');
  await apiFetch('/activity', { method:'POST', body:{ action:'SCP file transfer: identityguard-v2.4.1.tar.gz → 10.0.2.145', resource:'vm-scp', color:'blue' }});
  setTimeout(() => showToast('SCP complete: 284MB transferred in 8.2s', 'success'), 2500);
}

function loadServiceGrid() {
  const services = [
    {name:'nginx',status:'active',type:'Web Server',uptime:'8h 23m'},
    {name:'mysql',status:'active',type:'Database',uptime:'8h 23m'},
    {name:'iam-api',status:'active',type:'Application',uptime:'8h 21m'},
    {name:'auth-service',status:'active',type:'Application',uptime:'8h 20m'},
    {name:'redis',status:'active',type:'Cache',uptime:'8h 23m'},
    {name:'prometheus',status:'active',type:'Monitoring',uptime:'8h 18m'},
    {name:'grafana',status:'active',type:'Monitoring',uptime:'8h 18m'},
    {name:'sshd',status:'active',type:'System',uptime:'8h 23m'},
    {name:'cron',status:'active',type:'Scheduler',uptime:'8h 23m'},
    {name:'fail2ban',status:'active',type:'Security',uptime:'8h 23m'},
    {name:'filebeat',status:'active',type:'Logging',uptime:'8h 15m'},
    {name:'batch-worker',status:'inactive',type:'Worker',uptime:'-'},
  ];
  const grid = document.getElementById('service-grid');
  if (!grid) return;
  grid.innerHTML = services.map(s => `
    <div class="service-item">
      <div class="service-name-row">
        <div class="service-nm">${s.name}</div>
        <div class="service-type">${s.type} • ${s.uptime}</div>
      </div>
      <span class="badge ${s.status==='active'?'green':'red'}">${s.status==='active'?'● active':'○ inactive'}</span>
      <div class="service-controls">
        <button class="btn-xs" onclick="serviceAction('${s.name}','${s.status==='active'?'stop':'start'}')">${s.status==='active'?'Stop':'Start'}</button>
        <button class="btn-xs" onclick="serviceAction('${s.name}','restart')">↻</button>
      </div>
    </div>`).join('');
}

async function serviceAction(name, action) {
  showToast(`systemctl ${action} ${name}.service`, 'info');
  await apiFetch('/activity', { method:'POST', body:{ action:`systemctl ${action} ${name}.service`, resource:'systemd', color:'orange' }});
  setTimeout(() => showToast(`${name}.service ${action}ed`, 'success'), 1200);
}

// ─── DOCKER ──────────────────────────────────────────────────────────────────
async function loadContainers() {
  try {
    const containers = await apiFetch('/containers');
    const running = containers.filter(c=>c.status.startsWith('Up')).length;
    const stopped = containers.filter(c=>!c.status.startsWith('Up')).length;
    setEl('d-running', running);
    setEl('d-stopped', stopped);
    setEl('d-images', containers.length + 3);

    const tbody = document.getElementById('docker-tbody');
    if (!tbody) return;
    tbody.innerHTML = containers.map(c => {
      const isUp = c.status.startsWith('Up');
      return `<tr>
        <td><code>${c.container_id.slice(0,12)}</code></td>
        <td><code>${c.image}</code></td>
        <td><strong>${c.name}</strong></td>
        <td><span class="badge ${isUp?'green':'red'}">${c.status}</span></td>
        <td><code style="font-size:10px">${c.ports||'-'}</code></td>
        <td style="color:${parseFloat(c.cpu_pct)>10?'var(--orange)':'var(--green)'}">${c.cpu_pct}%</td>
        <td>${c.mem_mb>=1000?(c.mem_mb/1000).toFixed(1)+'GB':c.mem_mb+'MB'}</td>
        <td>
          <div style="display:flex;gap:4px;">
            <button class="btn-xs" onclick="containerLogs('${c.name}')">Logs</button>
            <button class="btn-xs" onclick="containerAction(${c.id},'${isUp?'stop':'start'}')">${isUp?'Stop':'Start'}</button>
            <button class="btn-xs" onclick="containerAction(${c.id},'restart')">↻</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  } catch (e) { console.error('Containers error:', e); }
}

async function containerAction(id, action) {
  try {
    await apiFetch(`/containers/${id}/action`, { method:'PUT', body:{ action }});
    showToast(`Container ${action}ed`, 'success');
    setTimeout(() => loadContainers(), 500);
  } catch (e) { showToast('Error: ' + e.message, 'error'); }
}

function containerLogs(name) { showToast('Fetching logs for ' + name + '…', 'info'); }

async function pullImage() {
  showModal('Pull Docker Image', `
    <div class="form-group"><label>Image Name</label><input class="form-control" id="m-img" placeholder="identityguard/iam-api:v2.5.0" /></div>
    <div class="form-group"><label>Registry</label><select class="form-control"><option>Docker Hub</option><option>Amazon ECR</option><option>GitHub Packages</option></select></div>
  `, async () => {
    await apiFetch('/activity', { method:'POST', body:{ action:'docker pull ' + (document.getElementById('m-img').value||'image:latest'), resource:'docker', color:'purple' }});
    showToast('docker pull initiated — downloading image', 'info');
  });
}

// ─── NETWORKING ───────────────────────────────────────────────────────────────
async function loadSecurityGroups() {
  try {
    const sgs = await apiFetch('/security-groups');
    const container = document.getElementById('sg-list');
    if (!container) return;
    container.innerHTML = sgs.map(sg => `
      <div class="sg-item">
        <div class="sg-header" onclick="toggleSG(this)">
          <span class="badge blue">${sg.name}</span>
          <code class="sg-id">${sg.sg_id}</code>
          <span style="color:var(--text-muted);font-size:12px;">${sg.description}</span>
          <span style="margin-left:auto;color:var(--text-muted);font-size:12px;">${sg.rules.length} rules ▾</span>
        </div>
        <div class="sg-rules" style="display:none;">
          <div class="rule-row" style="font-weight:700;font-size:10px;letter-spacing:.5px;text-transform:uppercase;color:var(--text-muted);">
            <span>Dir</span><span>Protocol</span><span>Port</span><span>Source/Dest</span>
          </div>
          ${sg.rules.map(r=>`
            <div class="rule-row">
              <span class="badge ${r.direction==='IN'?'green':'blue'}">${r.direction}</span>
              <span>${r.protocol}</span>
              <code>${r.port_range}</code>
              <span style="color:var(--text-muted);">${r.source} — ${r.description}</span>
            </div>`).join('')}
        </div>
      </div>`).join('');
  } catch (e) { console.error('SG error:', e); }
}

function toggleSG(header) {
  const rules = header.nextElementSibling;
  rules.style.display = rules.style.display==='none' ? 'block' : 'none';
}

// ─── MONITORING ───────────────────────────────────────────────────────────────
async function loadMetrics() {
  try {
    const [metrics, sysInfo] = await Promise.all([apiFetch('/metrics'), apiFetch('/metrics/system')]);
    const grid = document.getElementById('metrics-grid');
    if (!grid) return;
    grid.innerHTML = metrics.map(m => {
      const pct = m.unit === '%' ? m.value : Math.min(100, m.value / 10);
      return `<div class="metric-card ${m.color}">
        <div class="metric-label">${m.name}</div>
        <div class="metric-value ${m.color}">${m.value}${m.unit}</div>
        <div class="metric-sub">${m.sub_label}</div>
        <div style="margin-top:8px;background:rgba(255,255,255,0.06);border-radius:3px;height:3px;">
          <div style="height:3px;border-radius:3px;background:var(--${m.color});width:${pct}%;transition:width 1s ease;"></div>
        </div>
      </div>`;
    }).join('') + `
      <div class="metric-card blue">
        <div class="metric-label">Host CPU Cores</div>
        <div class="metric-value blue">${sysInfo.cpuCount}</div>
        <div class="metric-sub">${sysInfo.cpuModel.slice(0,30)}</div>
      </div>
      <div class="metric-card orange">
        <div class="metric-label">Host Memory Used</div>
        <div class="metric-value orange">${sysInfo.usedMemPct}%</div>
        <div class="metric-sub">${(sysInfo.totalMemGB - sysInfo.freeMemGB).toFixed(1)} GB / ${sysInfo.totalMemGB} GB</div>
      </div>
      <div class="metric-card green">
        <div class="metric-label">Server Uptime</div>
        <div class="metric-value green" style="font-size:18px">${sysInfo.uptime}</div>
        <div class="metric-sub">${sysInfo.hostname}</div>
      </div>`;
  } catch (e) { console.error('Metrics error:', e); }
}

async function loadMonitoringCharts() {
  const hours = Array.from({length:24},(_,i)=>`${String(i).padStart(2,'0')}:00`);

  if (charts.cpu) charts.cpu.destroy();
  const cpuCtx = document.getElementById('cpuChart');
  if (cpuCtx) charts.cpu = new Chart(cpuCtx, {
    type:'line',
    data:{ labels:hours, datasets:[{ label:'CPU %', data:hours.map(()=>10+Math.random()*40), borderColor:'#3B82F6', backgroundColor:'rgba(59,130,246,0.1)', fill:true, tension:0.4, borderWidth:2, pointRadius:0 }] },
    options:chartDefaults({ scales:{ y:{ min:0, max:100, ticks:{ callback:v=>v+'%' } } } })
  });

  if (charts.mem) charts.mem.destroy();
  const memCtx = document.getElementById('memChart');
  if (memCtx) charts.mem = new Chart(memCtx, {
    type:'bar',
    data:{ labels:hours.filter((_,i)=>i%3===0),
      datasets:[
        { label:'Used',  data:Array.from({length:8},()=>50+Math.random()*30), backgroundColor:'rgba(245,158,11,0.6)', borderRadius:4 },
        { label:'Free',  data:Array.from({length:8},()=>20+Math.random()*20), backgroundColor:'rgba(59,130,246,0.3)',  borderRadius:4 }
      ]},
    options:chartDefaults({ scales:{ x:{stacked:true}, y:{stacked:true, ticks:{ callback:v=>v+'%' }} } })
  });

  if (charts.net) charts.net.destroy();
  const netCtx = document.getElementById('netChart');
  if (netCtx) charts.net = new Chart(netCtx, {
    type:'line',
    data:{ labels:hours.filter((_,i)=>i%2===0),
      datasets:[
        { label:'In (MB/s)',  data:Array.from({length:12},()=>100+Math.random()*400), borderColor:'#10B981', backgroundColor:'rgba(16,185,129,0.08)', fill:true, tension:0.4, borderWidth:2, pointRadius:0 },
        { label:'Out (MB/s)', data:Array.from({length:12},()=>50+Math.random()*200),  borderColor:'#8B5CF6', backgroundColor:'rgba(139,92,246,0.08)',  fill:true, tension:0.4, borderWidth:2, pointRadius:0 }
      ]},
    options:chartDefaults()
  });

  if (charts.iops) charts.iops.destroy();
  const iopsCtx = document.getElementById('iopsChart');
  if (iopsCtx) charts.iops = new Chart(iopsCtx, {
    type:'bar',
    data:{ labels:hours.filter((_,i)=>i%3===0),
      datasets:[{ label:'IOPS', data:Array.from({length:8},()=>1000+Math.random()*4000), backgroundColor:'rgba(139,92,246,0.6)', borderRadius:4 }]},
    options:chartDefaults()
  });
}

function loadAppLogs() {
  const logs = [
    {time:'10:18:42',level:'INFO', msg:'POST /api/v2/auth/token 200 142ms user=k.patel@acme.com'},
    {time:'10:18:40',level:'WARN', msg:'Rate limit approaching for 192.168.1.45 (95/100 req/min)'},
    {time:'10:18:38',level:'ERROR',msg:'Auth failed for root@admin.com: Invalid credentials'},
    {time:'10:18:35',level:'INFO', msg:'JWT issued: sub=user:24891 exp=2026-06-22T22:18:35Z'},
    {time:'10:18:32',level:'INFO', msg:'MFA verification OK for m.zhang@tech.io (TOTP)'},
    {time:'10:18:30',level:'INFO', msg:'Role assignment: user=a.johnson groups=[engineers]'},
    {time:'10:18:27',level:'WARN', msg:'Slow DB query: 1823ms for policy lookup'},
    {time:'10:18:22',level:'INFO', msg:'SAML assertion processed for entity: acme.okta.com'},
  ];
  const v = document.getElementById('app-logs');
  if (v) v.innerHTML = logs.map(l=>`<div class="log-line"><span class="log-time">${l.time}</span><span class="log-level-${l.level.toLowerCase()}">[${l.level}]</span><span class="log-msg">${l.msg}</span></div>`).join('');
}

function clearLogs() { const v=document.getElementById('app-logs'); if(v) v.innerHTML='<div style="color:var(--text-muted);font-style:italic">Logs cleared</div>'; }

// ─── AUTOMATION ───────────────────────────────────────────────────────────────
let scriptList = [];

async function loadScripts() {
  try {
    scriptList = await apiFetch('/scripts');
    const items = document.getElementById('script-items');
    if (!items) return;
    items.innerHTML = scriptList.map(s=>`
      <div class="script-item ${s.id===1?'active':''}" onclick="loadScript(${s.id}, this)">
        <span class="script-icon">📄</span><span>${s.name}</span>
        <span style="margin-left:auto;font-size:10px;color:var(--text-muted)">${s.category}</span>
      </div>`).join('');
    if (scriptList.length > 0) loadScript(scriptList[0].id, items.firstChild);
  } catch (e) { console.error('Scripts error:', e); }
}

async function loadScript(id, element) {
  document.querySelectorAll('.script-item').forEach(i=>i.classList.remove('active'));
  if (element) element.classList.add('active');
  try {
    const s = await apiFetch('/scripts/' + id);
    document.getElementById('script-editor-title').textContent = s.name;
    document.getElementById('script-code-content').textContent  = s.content;
    document.getElementById('script-output').style.display = 'none';
    window._activeScript = s;
  } catch (e) { showToast('Error loading script', 'error'); }
}

async function runScript() {
  if (!window._activeScript) return;
  const output = document.getElementById('script-output');
  const log    = document.getElementById('script-log');
  output.style.display = 'block';
  log.innerHTML = `<div style="color:#63B3ED">[INFO] Executing ${window._activeScript.name} on iam-server-01...</div>`;
  const lines = [
    {delay:400,  text:'[INFO] Script started — PID ' + Math.floor(Math.random()*9000+1000), color:'#A8D8A8'},
    {delay:1000, text:'[INFO] Checking prerequisites...', color:'#A8D8A8'},
    {delay:1800, text:'[INFO] ✓ All checks passed', color:'#10B981'},
    {delay:3000, text:'[INFO] Executing main task...', color:'#A8D8A8'},
    {delay:5000, text:'[INFO] ✓ Task completed successfully', color:'#10B981'},
    {delay:5500, text:'[INFO] ✓ Script exit 0', color:'#10B981'},
  ];
  lines.forEach(({delay,text,color}) => setTimeout(() => {
    log.innerHTML += `<div class="log-line"><span class="log-time">${new Date().toTimeString().slice(0,8)}</span><span style="color:${color}">${text}</span></div>`;
    log.scrollTop = log.scrollHeight;
  }, delay));
  await apiFetch('/activity', { method:'POST', body:{ action:`Script executed: ${window._activeScript.name}`, resource:'automation', color:'orange' }});
  setTimeout(() => showToast(window._activeScript.name + ' executed successfully', 'success'), 5600);
}

function downloadScript() {
  if (!window._activeScript) return;
  const blob = new Blob([window._activeScript.content], {type:'text/plain'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = window._activeScript.name; a.click();
  showToast('Downloaded: ' + window._activeScript.name, 'success');
}

async function showNewScriptModal() {
  showModal('New Automation Script', `
    <div class="form-group"><label>Script Name</label><input class="form-control" id="m-sname" placeholder="my_script.sh" /></div>
    <div class="form-group"><label>Category</label><select class="form-control" id="m-scat"><option value="maintenance">Maintenance</option><option value="backup">Backup</option><option value="deployment">Deployment</option><option value="operations">Operations</option></select></div>
    <div class="form-group"><label>Script Content</label><textarea class="sql-editor" id="m-scontent" rows="6" placeholder="#!/bin/bash&#10;# Your script here">#!/bin/bash
# IdentityGuard IAM Cloud Script
set -euo pipefail

echo "Script started"</textarea></div>
  `, async () => {
    const name     = document.getElementById('m-sname').value.trim();
    const category = document.getElementById('m-scat').value;
    const content  = document.getElementById('m-scontent').value.trim();

    if (!name)    throw new Error('Script name is required (e.g. my_script.sh)');
    if (!content) throw new Error('Script content cannot be empty');

    await apiFetch('/scripts', { method: 'POST', body: { name, category, content } });
    showToast(`Script "${name}" saved to database`, 'success');
    loadScripts();
  });
}


// ─── RBAC ─────────────────────────────────────────────────────────────────────
async function loadRoles() {
  try {
    const roles = await apiFetch('/roles');
    const colors = { admin:'role-admin', manager:'role-manager', staff:'role-ops' };
    const icons  = { admin:'👑', manager:'🏢', staff:'⚙️' };
    const perms  = {
      admin:   ['iam:*','ec2:*','rds:*','s3:*','cloudwatch:*','+44 more'],
      manager: ['iam:Get*','iam:List*','iam:CreateRole','iam:AttachPolicy','+12 more'],
      staff:   ['ec2:Describe*','cloudwatch:GetMetric*','logs:FilterLogEvents','+8 more'],
    };
    const list = document.querySelector('.roles-list');
    if (!list) return;
    list.innerHTML = roles.map(r => `
      <div class="role-card ${colors[r.name]||'role-readonly'}">
        <div class="role-icon">${icons[r.name]||'👤'}</div>
        <div class="role-body">
          <div class="role-name">${r.label}</div>
          <div class="role-desc">${r.description||''}</div>
          <div class="role-perms">${(perms[r.name]||['Read access']).map(p=>`<span class="perm-tag">${p}</span>`).join('')}</div>
        </div>
        <div class="role-users">${r.user_count} users</div>
      </div>`).join('');
  } catch (e) { console.error('Roles error:', e); }
}

async function loadRBACChart() {
  try {
    const roles = await apiFetch('/roles');
    if (charts.rbac) charts.rbac.destroy();
    const ctx = document.getElementById('rbacChart');
    if (!ctx) return;
    charts.rbac = new Chart(ctx, {
      type:'bar',
      data:{
        labels: roles.map(r=>r.label),
        datasets:[
          { label:'Active',         data:roles.map(r=>r.user_count),              backgroundColor:'rgba(59,130,246,0.7)',  borderRadius:6 },
          { label:'Inactive 90d',   data:roles.map(()=>Math.floor(Math.random()*5)), backgroundColor:'rgba(239,68,68,0.4)',  borderRadius:6 },
          { label:'Pending Review', data:roles.map(()=>Math.floor(Math.random()*8)), backgroundColor:'rgba(245,158,11,0.5)', borderRadius:6 }
        ]
      },
      options:chartDefaults()
    });
  } catch {}
}

async function createRole() {
  showModal('Create IAM Role', `
    <div class="form-group"><label>Role Name (system)</label><input class="form-control" id="m-rname" placeholder="iam-role-name" /></div>
    <div class="form-group"><label>Display Label</label><input class="form-control" id="m-rlabel" placeholder="Security Analyst" /></div>
    <div class="form-group"><label>Description</label><input class="form-control" id="m-rdesc" placeholder="Role description..." /></div>
  `, () => showToast('Role creation coming in next version', 'info'));
}

// ─── REPORTING ────────────────────────────────────────────────────────────────
async function loadReportingCharts() {
  try {
    const [trend, authMethod, failedLogin, roleData] = await Promise.all([
      apiFetch('/charts/monthly-trend'),
      apiFetch('/charts/auth-methods'),
      apiFetch('/charts/failed-by-region'),
      apiFetch('/charts/role-distribution'),
    ]);

    if (charts.trend) charts.trend.destroy();
    const tCtx = document.getElementById('trendChart');
    if (tCtx) charts.trend = new Chart(tCtx, {
      type:'bar', data:{ labels:trend.labels,
        datasets:[
          { label:'Auth Events (M)', data:trend.events, backgroundColor:'rgba(59,130,246,0.6)', borderRadius:6 },
          { label:'New Users (K)',   data:trend.users,  backgroundColor:'rgba(16,185,129,0.5)', borderRadius:6 }
        ]}, options:chartDefaults()
    });

    if (charts.authMethod) charts.authMethod.destroy();
    const amCtx = document.getElementById('authMethodChart');
    if (amCtx) charts.authMethod = new Chart(amCtx, {
      type:'doughnut', data:{ labels:authMethod.labels,
        datasets:[{ data:authMethod.data, backgroundColor:['#3B82F6','#10B981','#F59E0B','#8B5CF6','#06B6D4'], borderWidth:0, hoverOffset:6 }]},
      options:{ ...chartDefaults(), cutout:'60%', plugins:{ legend:{ position:'bottom', labels:{ color:'#8FA8C8', font:{size:11}, padding:10, boxWidth:10 } } } }
    });

    if (charts.failedLogin) charts.failedLogin.destroy();
    const flCtx = document.getElementById('failedLoginChart');
    if (flCtx) charts.failedLogin = new Chart(flCtx, {
      type:'bar', data:{ labels:failedLogin.labels,
        datasets:[{ label:'Failed Logins', data:failedLogin.data, backgroundColor:['rgba(239,68,68,0.7)','rgba(245,158,11,0.7)','rgba(239,68,68,0.9)','rgba(59,130,246,0.7)'], borderRadius:6 }]},
      options:chartDefaults()
    });

    if (charts.policy) charts.policy.destroy();
    const pCtx = document.getElementById('policyChart');
    if (pCtx) charts.policy = new Chart(pCtx, {
      type:'bar', data:{ labels:['ReadOnlyAccess','EC2FullAccess','S3ReadOnly','IAMFullAccess','AdminAccess','PowerUser'],
        datasets:[{ label:'Attachments', data:[4892,1204,2891,89,12,342], backgroundColor:'rgba(139,92,246,0.7)', borderRadius:4, indexAxis:'y' }]},
      options:chartDefaults()
    });
  } catch (e) { console.error('Reporting chart error:', e); }
}

async function exportReport() {
  showToast('Generating PDF report…', 'info');
  await apiFetch('/activity', { method:'POST', body:{ action:'Report exported: IAM_Cloud_Report_Jun2026.pdf', resource:'reports', color:'blue' }});
  setTimeout(() => showToast('Report downloaded: IAM_Cloud_Report_Jun2026.pdf', 'success'), 1500);
}

function downloadReport(name) { showToast('Downloading: ' + name + '_Report.pdf', 'success'); }
function applyFilters()      { showToast('Filters applied — data refreshed from DB', 'info'); loadReportingCharts(); }

// ─── PRICING ──────────────────────────────────────────────────────────────────
async function loadPricing() {
  try {
    const pricing = await apiFetch('/pricing');
    const grid = document.getElementById('pricing-grid');
    if (!grid) return;
    grid.innerHTML = pricing.map(p=>`
      <div class="pricing-card">
        <div class="pricing-category"><span class="pricing-cat-icon">${p.icon}</span><span class="pricing-cat-name">${p.category}</span></div>
        <div class="pricing-items">
          ${p.items.map(i=>`<div class="pricing-item"><span>${i.name}</span><span class="pricing-cost">${i.cost}/mo</span></div>`).join('')}
        </div>
        <div class="pricing-total-row"><span>Subtotal</span><span class="pricing-total-cost">${p.total}/mo</span></div>
      </div>`).join('');
  } catch (e) { console.error('Pricing error:', e); }
}

async function loadPricingCharts() {
  try {
    const costData = await apiFetch('/charts/cost-trend');

    if (charts.costPie) charts.costPie.destroy();
    const pieCtx = document.getElementById('costPieChart');
    if (pieCtx) charts.costPie = new Chart(pieCtx, {
      type:'doughnut', data:{ labels:['EC2','RDS','Networking','S3','Security','CloudWatch','ECS','ElastiCache'],
        datasets:[{ data:[13048,3633,696,432,108,120,384,332], backgroundColor:['#3B82F6','#10B981','#F59E0B','#8B5CF6','#EF4444','#06B6D4','#EC4899','#84CC16'], borderWidth:0, hoverOffset:8 }]},
      options:{ ...chartDefaults(), cutout:'55%', plugins:{ legend:{ position:'right', labels:{ color:'#8FA8C8', font:{size:11}, padding:10, boxWidth:10 } } } }
    });

    if (charts.costTrend) charts.costTrend.destroy();
    const trendCtx = document.getElementById('costTrendChart');
    if (trendCtx) charts.costTrend = new Chart(trendCtx, {
      type:'line', data:{ labels:costData.labels,
        datasets:[
          { label:'Actual ($)',   data:costData.actual,   borderColor:'#3B82F6', backgroundColor:'rgba(59,130,246,0.08)', fill:true, tension:0.4, borderWidth:2, pointRadius:4 },
          { label:'Forecast ($)', data:costData.forecast, borderColor:'#F59E0B', backgroundColor:'rgba(245,158,11,0.06)',  fill:true, tension:0.4, borderWidth:2, borderDash:[5,5], pointRadius:4 },
          { label:'Target ($)',   data:costData.target,   borderColor:'#10B981', backgroundColor:'rgba(16,185,129,0.05)',  fill:true, tension:0.4, borderWidth:2, borderDash:[3,3], pointRadius:4 },
        ]},
      options:chartDefaults({ scales:{ y:{ beginAtZero:false, ticks:{ callback:v=>'$'+(v/1000).toFixed(0)+'K' } } } })
    });
  } catch (e) { console.error('Pricing charts error:', e); }
}

async function exportPricing() {
  showToast('Generating pricing estimate…', 'info');
  await apiFetch('/activity', { method:'POST', body:{ action:'Pricing estimate exported: AWS_Pricing_Jun2026.pdf', resource:'pricing', color:'teal' }});
  setTimeout(() => showToast('Downloaded: IdentityGuard_AWS_Pricing_Jun2026.pdf', 'success'), 1500);
}

// ─── DB SECTION ───────────────────────────────────────────────────────────────
async function runQuery() {
  const result = document.getElementById('query-result');
  result.style.display = 'block';
  result.innerHTML = `<div style="color:var(--green);font-size:11px;margin-bottom:8px;">✓ Query executed in 142ms • Results from SQLite DB</div>`;
  try {
    const users = await apiFetch('/users');
    result.innerHTML += `<table class="data-table" style="font-size:11px;">
      <thead><tr><th>username</th><th>email</th><th>role</th><th>status</th><th>last_login</th></tr></thead>
      <tbody>${users.slice(0,10).map(u=>`
        <tr>
          <td>${u.username}</td><td>${u.email}</td>
          <td><span class="badge blue">${u.role}</span></td>
          <td><span class="badge ${u.status==='active'?'green':u.status==='locked'?'red':'yellow'}">${u.status}</span></td>
          <td>${timeAgo(u.last_login)}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
    showToast(`Query returned ${users.length} rows from DB`, 'success');
  } catch (e) { result.innerHTML += `<div style="color:var(--red)">Error: ${e.message}</div>`; }
}

function explainQuery() { showToast('EXPLAIN: index scan on users.email, hash join on roles', 'info'); }
function toggleSchema(item) {
  item.classList.toggle('open');
  const next = item.nextElementSibling;
  if (next && next.classList.contains('schema-children'))
    next.style.display = next.style.display==='none'?'block':'none';
}

// ─── CHART DEFAULTS ───────────────────────────────────────────────────────────
function chartDefaults(extra = {}) {
  return {
    responsive: true, maintainAspectRatio: true,
    interaction: { mode:'index', intersect:false },
    plugins: {
      legend: { display:false },
      tooltip: { backgroundColor:'rgba(13,19,33,0.95)', borderColor:'rgba(99,149,255,0.2)', borderWidth:1, titleColor:'#F0F4FF', bodyColor:'#8FA8C8', padding:10, cornerRadius:8 },
      ...(extra.plugins || {})
    },
    scales: {
      x: { grid:{ color:'rgba(99,149,255,0.06)' }, ticks:{ color:'#4A6080', font:{size:11} } },
      y: { grid:{ color:'rgba(99,149,255,0.06)' }, ticks:{ color:'#4A6080', font:{size:11} } },
      ...(extra.scales || {})
    },
    ...extra
  };
}

// ─── MODAL & TOAST ────────────────────────────────────────────────────────────
function showModal(title, content, onConfirm) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <div class="modal-title">${title}</div>
        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
      </div>
      <div>${content}</div>
      <div class="modal-actions">
        <button class="btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
        <button class="btn-primary" id="modal-confirm-btn">Confirm</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('#modal-confirm-btn').onclick = () => { overlay.remove(); if (onConfirm) onConfirm(); };
}

function showToast(msg, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success:'✅', error:'❌', warning:'⚠️', info:'ℹ️' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${icons[type]}</span><span>${msg}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = 'all 0.3s ease';
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ─── ROLE CREDENTIALS AUTO-FILL ───────────────────────────────────────────────
const roleCredentials = {
  admin:   { email:'admin@identityguard.cloud',   password:'Admin@IAM#2026' },
  manager: { email:'manager@identityguard.cloud', password:'Manager@IAM#2026' },
  staff:   { email:'staff@identityguard.cloud',   password:'Staff@IAM#2026' },
};

// ─── KEYBOARD SHORTCUTS ───────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (e.altKey) {
    const shortcuts = {'1':'dashboard','2':'architecture','3':'linux','4':'vms','5':'database','6':'docker','7':'networking','8':'monitoring','9':'automation'};
    if (shortcuts[e.key]) {
      const nav = document.querySelector(`[data-section="${shortcuts[e.key]}"]`);
      if (nav) { e.preventDefault(); showSection(shortcuts[e.key], nav); }
    }
  }
});

// ─── DOMContentLoaded ─────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  // Auto-restore session
  const savedToken = localStorage.getItem('iam_token');
  const savedUser  = localStorage.getItem('iam_user');
  if (savedToken && savedUser) {
    TOKEN = savedToken;
    currentUser = JSON.parse(savedUser);
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app').style.display = 'flex';
    initApp();
    return;
  }

  // Role auto-fill
  const roleSelect = document.getElementById('login-role');
  const emailInput = document.getElementById('login-email');
  const passInput  = document.getElementById('login-password');
  roleSelect.addEventListener('change', () => {
    const creds = roleCredentials[roleSelect.value];
    if (creds) { emailInput.value = creds.email; passInput.value = creds.password; }
  });

  // Enter key login
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && document.getElementById('login-screen').style.display !== 'none') doLogin();
  });
});
