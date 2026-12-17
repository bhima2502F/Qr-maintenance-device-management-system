import {
  apiRequest,
  clearSession,
  escapeHtml,
  formatDate,
  getStoredUser,
  getToken,
  saveSession,
  showToast
} from './api.js';
import { QrScannerController } from './qrScanner.js';

const state = {
  user: getStoredUser(),
  currentView: 'dashboard',
  devices: [],
  tickets: [],
  schedules: [],
  users: [],
  pendingScanToken: new URLSearchParams(window.location.search).get('scan') || ''
};

const VIEW_TITLES = {
  dashboard: 'Operations Dashboard',
  scanner: 'QR Code Scanner & Lookup',
  devices: 'Devices & QR Asset Tags',
  tickets: 'Maintenance Tickets',
  schedules: 'Preventive Schedules'
};

// Elements
const authScreen = document.getElementById('auth-screen');
const appShell = document.getElementById('app-shell');
const modalEl = document.getElementById('app-modal');
const modalTitleEl = document.getElementById('modal-title');
const modalBodyEl = document.getElementById('modal-body');

let qrController = null;

function isAdminOrTech() {
  return state.user && (state.user.role === 'admin' || state.user.role === 'technician');
}

function openModal(title, htmlContent) {
  modalTitleEl.textContent = title;
  modalBodyEl.innerHTML = htmlContent;
  modalEl.showModal();
}

function closeModal() {
  if (modalEl.open) modalEl.close();
}

async function checkHealth() {
  const pill = document.getElementById('db-status-pill');
  const authBanner = document.getElementById('auth-db-banner');
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    if (data.database && data.database.connected) {
      if (pill) {
        pill.textContent = `MySQL: ${data.database.database}`;
        pill.className = 'status-pill ok';
      }
      if (authBanner) authBanner.classList.add('hidden');
    } else {
      throw new Error((data.database && data.database.error) || 'Disconnected');
    }
  } catch (err) {
    if (pill) {
      pill.textContent = 'MySQL: Disconnected';
      pill.className = 'status-pill err';
    }
    if (authBanner) {
      authBanner.textContent = `Database notice: ${err.message}. Configure .env and run "npm run db:init".`;
      authBanner.classList.remove('hidden');
    }
  }
}

function updateUserUI() {
  if (!state.user) return;
  document.getElementById('user-name').textContent = state.user.full_name;
  document.getElementById('user-role-badge').textContent = state.user.role;
  document.getElementById('user-avatar').textContent = (state.user.full_name || 'U')[0].toUpperCase();

  document.querySelectorAll('.admin-tech-only').forEach((el) => {
    el.classList.toggle('hidden', !isAdminOrTech());
  });
}

function switchView(viewName) {
  if (qrController && state.currentView === 'scanner' && viewName !== 'scanner') {
    stopCameraUI();
  }
  state.currentView = viewName;
  document.getElementById('view-title').textContent = VIEW_TITLES[viewName] || 'QR Maintain';

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  document.querySelectorAll('.view').forEach((sec) => {
    const active = sec.id === `view-${viewName}`;
    sec.classList.toggle('hidden', !active);
    sec.classList.toggle('active', active);
  });

  document.querySelector('.sidebar')?.classList.remove('open');

  if (viewName === 'dashboard') loadDashboard();
  if (viewName === 'devices') loadDevices();
  if (viewName === 'tickets') loadTickets();
  if (viewName === 'schedules') loadSchedules();
}

/* ---------------- DASHBOARD ---------------- */
async function loadDashboard() {
  try {
    const data = await apiRequest('/api/dashboard/summary');
    const k = data.kpis;
    const opRate = k.totalDevices > 0 ? Math.round((k.operationalDevices / k.totalDevices) * 100) : 0;

    document.getElementById('dashboard-kpis').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Total Registered Devices</div>
        <div class="kpi-value">${k.totalDevices}</div>
        <div class="kpi-sub">${opRate}% operational fleet</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Active Maintenance Tickets</div>
        <div class="kpi-value">${k.openTickets}</div>
        <div class="kpi-sub">${k.criticalTickets} critical priority</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Overdue Preventive Checks</div>
        <div class="kpi-value">${k.overdueSchedules}</div>
        <div class="kpi-sub">${k.completedTickets} tickets completed</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Logged Maintenance Cost</div>
        <div class="kpi-value">$${Number(k.totalMaintenanceCost).toLocaleString()}</div>
        <div class="kpi-sub">${k.faultyDevices} faulty / ${k.maintenanceDevices} servicing</div>
      </div>
    `;

    drawHealthChart([
      { label: 'Operational', count: k.operationalDevices, color: '#16a34a' },
      { label: 'Maintenance', count: k.maintenanceDevices, color: '#d97706' },
      { label: 'Faulty', count: k.faultyDevices, color: '#dc2626' },
      { label: 'Retired', count: k.retiredDevices, color: '#64748b' }
    ]);

    const catEl = document.getElementById('category-bars');
    const maxCat = Math.max(1, ...data.categories.map((c) => Number(c.count)));
    catEl.innerHTML = data.categories.length
      ? data.categories
          .map(
            (c) => `
          <div class="bar-row">
            <div class="bar-meta">
              <span>${escapeHtml(c.category)}</span>
              <strong>${c.count}</strong>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${Math.round((Number(c.count) / maxCat) * 100)}%"></div>
            </div>
          </div>`
          )
          .join('')
      : '<p class="muted">No devices registered yet.</p>';

    const schedEl = document.getElementById('dash-schedules');
    schedEl.innerHTML = data.upcomingSchedules.length
      ? data.upcomingSchedules
          .map((s) => {
            const overdue = Number(s.days_until_due) < 0;
            const badgeClass = overdue ? 'badge-overdue' : 'badge-open';
            const dueLabel = overdue
              ? `${Math.abs(s.days_until_due)}d overdue`
              : s.days_until_due === 0
              ? 'Due today'
              : `In ${s.days_until_due}d`;
            return `
            <div class="compact-item">
              <div>
                <strong>${escapeHtml(s.task_title)}</strong>
                <p>${escapeHtml(s.asset_tag)} &middot; ${escapeHtml(s.device_name)}</p>
              </div>
              <span class="badge ${badgeClass}">${dueLabel}</span>
            </div>`;
          })
          .join('')
      : '<p class="muted">No active preventive schedules.</p>';

    const logsEl = document.getElementById('dash-logs');
    logsEl.innerHTML = data.recentLogs.length
      ? data.recentLogs
          .map(
            (l) => `
          <div class="compact-item">
            <div>
              <strong>${escapeHtml(l.asset_tag)} &middot; ${escapeHtml(l.device_name)}</strong>
              <p>${escapeHtml(l.action_taken)}</p>
              <p>${escapeHtml(l.technician_name || 'Technician')} &middot; ${formatDate(l.logged_at)}</p>
            </div>
            <span class="badge badge-completed">${l.downtime_minutes}m</span>
          </div>`
          )
          .join('')
      : '<p class="muted">No maintenance logs recorded yet.</p>';
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function drawHealthChart(segments) {
  const canvas = document.getElementById('health-chart');
  const legend = document.getElementById('health-legend');
  if (!canvas || !legend) return;

  const ctx = canvas.getContext('2d');
  const total = segments.reduce((sum, s) => sum + s.count, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const radius = 82;
  const innerRadius = 52;

  if (total === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = radius - innerRadius;
    ctx.stroke();
  } else {
    let startAngle = -Math.PI / 2;
    segments.forEach((seg) => {
      if (seg.count <= 0) return;
      const slice = (seg.count / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, (radius + innerRadius) / 2, startAngle, startAngle + slice);
      ctx.strokeStyle = seg.color;
      ctx.lineWidth = radius - innerRadius;
      ctx.stroke();
      startAngle += slice;
    });
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 22px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(total), cx, cy - 8);
  ctx.fillStyle = '#64748b';
  ctx.font = '600 12px Segoe UI, sans-serif';
  ctx.fillText('Devices', cx, cy + 14);

  legend.innerHTML = segments
    .map(
      (s) => `
    <div class="legend-row">
      <span><span class="legend-dot" style="background:${s.color}"></span>${s.label}</span>
      <strong>${s.count}</strong>
    </div>`
    )
    .join('');
}

/* ---------------- DEVICES & QR TAGS ---------------- */
async function loadDevices() {
  try {
    const search = document.getElementById('device-search').value.trim();
    const status = document.getElementById('device-status-filter').value;
    const category = document.getElementById('device-category-filter').value;

    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (category) params.set('category', category);

    const data = await apiRequest(`/api/devices?${params.toString()}`);
    state.devices = data.devices;

    // Populate category filter if empty
    const catFilter = document.getElementById('device-category-filter');
    if (catFilter.options.length <= 1 && state.devices.length > 0) {
      const cats = [...new Set(state.devices.map((d) => d.category))].sort();
      cats.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c;
        opt.textContent = c;
        catFilter.appendChild(opt);
      });
    }

    renderDevicesTable();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderDevicesTable() {
  const tbody = document.getElementById('devices-tbody');
  if (!state.devices.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:2rem;">No matching devices found.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.devices
    .map(
      (d) => `
    <tr>
      <td><strong>${escapeHtml(d.asset_tag)}</strong><br><small class="muted">${escapeHtml(d.serial_number)}</small></td>
      <td><strong>${escapeHtml(d.name)}</strong><br><small class="muted">${escapeHtml(d.manufacturer || '')} ${escapeHtml(d.model || '')}</small></td>
      <td>${escapeHtml(d.category)}</td>
      <td>${escapeHtml(d.location)}<br><small class="muted">${escapeHtml(d.department || '')}</small></td>
      <td><span class="badge badge-${escapeHtml(d.status)}">${escapeHtml(d.status)}</span></td>
      <td>${Number(d.open_tickets_count || 0)}</td>
      <td>
        <div class="action-row">
          <button type="button" class="btn btn-outline btn-sm" data-qr-device="${d.id}">QR Tag</button>
          <button type="button" class="btn btn-outline btn-sm" data-inspect-token="${escapeHtml(d.qr_token)}">Inspect</button>
          ${
            isAdminOrTech()
              ? `<button type="button" class="btn btn-outline btn-sm" data-edit-device="${d.id}">Edit</button>`
              : ''
          }
          ${
            state.user?.role === 'admin'
              ? `<button type="button" class="btn btn-danger btn-sm" data-delete-device="${d.id}">Delete</button>`
              : ''
          }
        </div>
      </td>
    </tr>`
    )
    .join('');
}

function openDeviceFormModal(device = null) {
  const isEdit = Boolean(device);
  openModal(
    isEdit ? `Edit Device — ${device.asset_tag}` : 'Register New Device',
    `
    <form id="device-modal-form">
      <div class="form-grid">
        <div class="field">
          <label for="dev-asset">Asset Tag *</label>
          <input id="dev-asset" required value="${escapeHtml(device?.asset_tag || '')}" placeholder="AST-1007" />
        </div>
        <div class="field">
          <label for="dev-serial">Serial Number *</label>
          <input id="dev-serial" required value="${escapeHtml(device?.serial_number || '')}" placeholder="SN-2026-9910" />
        </div>
        <div class="field full">
          <label for="dev-name">Device Name *</label>
          <input id="dev-name" required value="${escapeHtml(device?.name || '')}" placeholder="Precision Centrifuge X2" />
        </div>
        <div class="field">
          <label for="dev-category">Category *</label>
          <input id="dev-category" required value="${escapeHtml(device?.category || '')}" placeholder="Lab Equipment / HVAC / IT" />
        </div>
        <div class="field">
          <label for="dev-status">Status</label>
          <select id="dev-status">
            ${['operational', 'maintenance', 'faulty', 'retired']
              .map((s) => `<option value="${s}" ${device?.status === s ? 'selected' : ''}>${s}</option>`)
              .join('')}
          </select>
        </div>
        <div class="field">
          <label for="dev-mfg">Manufacturer</label>
          <input id="dev-mfg" value="${escapeHtml(device?.manufacturer || '')}" placeholder="Siemens" />
        </div>
        <div class="field">
          <label for="dev-model">Model</label>
          <input id="dev-model" value="${escapeHtml(device?.model || '')}" placeholder="S7-1500" />
        </div>
        <div class="field">
          <label for="dev-location">Location *</label>
          <input id="dev-location" required value="${escapeHtml(device?.location || '')}" placeholder="Building B - Floor 1" />
        </div>
        <div class="field">
          <label for="dev-dept">Department</label>
          <input id="dev-dept" value="${escapeHtml(device?.department || 'Operations')}" />
        </div>
        <div class="field">
          <label for="dev-purchase">Purchase Date</label>
          <input id="dev-purchase" type="date" value="${escapeHtml(formatDate(device?.purchase_date) === '—' ? '' : formatDate(device?.purchase_date))}" />
        </div>
        <div class="field">
          <label for="dev-warranty">Warranty Expiry</label>
          <input id="dev-warranty" type="date" value="${escapeHtml(formatDate(device?.warranty_expiry) === '—' ? '' : formatDate(device?.warranty_expiry))}" />
        </div>
        <div class="field full">
          <label for="dev-notes">Technical Notes</label>
          <textarea id="dev-notes" rows="2">${escapeHtml(device?.notes || '')}</textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Register & Generate QR'}</button>
      </div>
    </form>
  `
  );

  document.getElementById('modal-cancel-btn').onclick = closeModal;
  document.getElementById('device-modal-form').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      asset_tag: document.getElementById('dev-asset').value,
      serial_number: document.getElementById('dev-serial').value,
      name: document.getElementById('dev-name').value,
      category: document.getElementById('dev-category').value,
      status: document.getElementById('dev-status').value,
      manufacturer: document.getElementById('dev-mfg').value,
      model: document.getElementById('dev-model').value,
      location: document.getElementById('dev-location').value,
      department: document.getElementById('dev-dept').value,
      purchase_date: document.getElementById('dev-purchase').value || null,
      warranty_expiry: document.getElementById('dev-warranty').value || null,
      notes: document.getElementById('dev-notes').value
    };

    try {
      if (isEdit) {
        await apiRequest(`/api/devices/${device.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Device updated.', 'success');
        closeModal();
        loadDevices();
      } else {
        const res = await apiRequest('/api/devices', { method: 'POST', body: JSON.stringify(payload) });
        showToast(`Device ${res.device.asset_tag} registered with QR tag!`, 'success');
        closeModal();
        await loadDevices();
        showQrModal(res.device.id);
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
}

async function showQrModal(deviceId) {
  try {
    const { device, qr } = await apiRequest(`/api/devices/${deviceId}/qr-image`);
    openModal(
      `QR Asset Tag — ${device.asset_tag}`,
      `
      <div class="qr-card">
        <img src="${qr.dataUrl}" alt="QR code for ${escapeHtml(device.asset_tag)}" />
        <h4 style="margin:0 0 0.25rem;">${escapeHtml(device.name)}</h4>
        <p class="muted" style="margin:0 0 0.25rem;">Asset: <strong>${escapeHtml(device.asset_tag)}</strong> &middot; Serial: ${escapeHtml(device.serial_number)}</p>
        <p class="muted" style="margin:0 0 0.75rem;">Token: <code>${escapeHtml(qr.qrToken)}</code></p>
        <div class="action-row" style="justify-content:center;">
          <a class="btn btn-outline btn-sm" href="${qr.dataUrl}" download="${escapeHtml(device.asset_tag)}-QR.png">Download PNG</a>
          <button type="button" class="btn btn-primary btn-sm" id="print-single-qr-btn">Print Sticker</button>
        </div>
      </div>
    `
    );

    document.getElementById('print-single-qr-btn').onclick = () => {
      printQrStickers([{ device, dataUrl: qr.dataUrl }]);
    };
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function printAllDeviceStickers() {
  if (!state.devices.length) {
    showToast('No devices loaded to print.', 'warning');
    return;
  }
  try {
    showToast('Preparing QR sticker sheet...', 'info');
    const items = await Promise.all(
      state.devices.map(async (d) => {
        const res = await apiRequest(`/api/devices/${d.id}/qr-image`);
        return { device: res.device, dataUrl: res.qr.dataUrl };
      })
    );
    printQrStickers(items);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function printQrStickers(items) {
  const sheet = document.getElementById('print-sheet');
  sheet.innerHTML = items
    .map(
      ({ device, dataUrl }) => `
    <div class="qr-sticker">
      <img src="${dataUrl}" alt="QR ${escapeHtml(device.asset_tag)}" />
      <div>
        <h4>${escapeHtml(device.asset_tag)} &mdash; ${escapeHtml(device.name)}</h4>
        <p><strong>Serial:</strong> ${escapeHtml(device.serial_number)}</p>
        <p><strong>Location:</strong> ${escapeHtml(device.location)}</p>
        <p><strong>Token:</strong> ${escapeHtml(device.qr_token)}</p>
      </div>
    </div>`
    )
    .join('');
  window.print();
}

/* ---------------- QR SCANNER ---------------- */
function stopCameraUI() {
  if (qrController) qrController.stopCamera();
  document.getElementById('camera-stage').classList.add('hidden');
  document.getElementById('stop-camera-btn').classList.add('hidden');
  document.getElementById('start-camera-btn').classList.remove('hidden');
}

async function lookupByQrToken(rawToken) {
  const clean = String(rawToken || '').trim();
  if (!clean) return;

  try {
    const data = await apiRequest(`/api/devices/qr/${encodeURIComponent(clean)}`);
    renderScannedDevice(data);
    showToast(`Loaded ${data.device.asset_tag}`, 'success');
  } catch (err) {
    document.getElementById('scanned-result-panel').innerHTML = `
      <div class="empty-state">
        <h4>Device Not Found</h4>
        <p>${escapeHtml(err.message)}</p>
      </div>
    `;
    showToast(err.message, 'error');
  }
}

function renderScannedDevice({ device, tickets, logs, schedules, qr }) {
  const panel = document.getElementById('scanned-result-panel');
  panel.innerHTML = `
    <div class="device-detail-header">
      <div>
        <span class="badge badge-${escapeHtml(device.status)}">${escapeHtml(device.status)}</span>
        <h3 style="margin:0.4rem 0 0.2rem;">${escapeHtml(device.name)}</h3>
        <p class="muted" style="margin:0;">${escapeHtml(device.asset_tag)} &middot; ${escapeHtml(device.manufacturer || '')} ${escapeHtml(device.model || '')}</p>
      </div>
      <img src="${qr.dataUrl}" alt="Device QR" style="width:76px;height:76px;border:1px solid var(--border);border-radius:8px;" />
    </div>

    <div class="device-meta-grid">
      <div class="meta-box"><small>Serial Number</small><strong>${escapeHtml(device.serial_number)}</strong></div>
      <div class="meta-box"><small>Category</small><strong>${escapeHtml(device.category)}</strong></div>
      <div class="meta-box"><small>Location</small><strong>${escapeHtml(device.location)}</strong></div>
      <div class="meta-box"><small>Warranty Expiry</small><strong>${formatDate(device.warranty_expiry)}</strong></div>
    </div>

    <div class="action-row" style="margin-bottom:1.1rem;">
      <button type="button" class="btn btn-primary btn-sm" id="scan-report-issue-btn">+ Report Issue / Ticket</button>
      ${
        isAdminOrTech()
          ? `<button type="button" class="btn btn-success btn-sm" id="scan-log-service-btn">Log Service Check</button>`
          : ''
      }
      <button type="button" class="btn btn-outline btn-sm" id="scan-print-tag-btn">Print QR Tag</button>
    </div>

    <h4 style="margin:0 0 0.5rem;">Active &amp; Recent Tickets (${tickets.length})</h4>
    <div class="compact-list" style="margin-bottom:1rem;">
      ${
        tickets.length
          ? tickets
              .slice(0, 4)
              .map(
                (t) => `
          <div class="compact-item">
            <div>
              <strong>${escapeHtml(t.ticket_number)} &middot; ${escapeHtml(t.title)}</strong>
              <p>${escapeHtml(t.maintenance_type)} &middot; Priority: ${escapeHtml(t.priority)}</p>
            </div>
            <span class="badge badge-${escapeHtml(t.status)}">${escapeHtml(t.status.replace('_', ' '))}</span>
          </div>`
              )
              .join('')
          : '<p class="muted">No maintenance tickets for this device.</p>'
      }
    </div>

    <h4 style="margin:0 0 0.5rem;">Service History (${logs.length})</h4>
    <div class="compact-list">
      ${
        logs.length
          ? logs
              .slice(0, 4)
              .map(
                (l) => `
          <div class="compact-item">
            <div>
              <strong>${escapeHtml(l.action_taken)}</strong>
              <p>${escapeHtml(l.technician_name || 'Technician')} &middot; ${formatDate(l.logged_at)} &middot; Downtime: ${l.downtime_minutes}m</p>
            </div>
          </div>`
              )
              .join('')
          : '<p class="muted">No service logs recorded yet.</p>'
      }
    </div>

    ${
      schedules.length
        ? `<h4 style="margin:1rem 0 0.5rem;">Preventive Schedules</h4>
           <div class="compact-list">
             ${schedules
               .map(
                 (s) => `
               <div class="compact-item">
                 <div><strong>${escapeHtml(s.task_title)}</strong><p>Every ${s.frequency_days} days</p></div>
                 <span class="badge badge-open">Next: ${formatDate(s.next_due_at)}</span>
               </div>`
               )
               .join('')}
           </div>`
        : ''
    }
  `;

  document.getElementById('scan-report-issue-btn').onclick = () => {
    openTicketModal(device.id, () => lookupByQrToken(device.qr_token));
  };
  document.getElementById('scan-print-tag-btn').onclick = () => {
    printQrStickers([{ device, dataUrl: qr.dataUrl }]);
  };
  const logBtn = document.getElementById('scan-log-service-btn');
  if (logBtn) {
    logBtn.onclick = () => {
      openLogWorkModal({ deviceId: device.id, deviceLabel: `${device.asset_tag} - ${device.name}` }, () =>
        lookupByQrToken(device.qr_token)
      );
    };
  }
}

/* ---------------- TICKETS & LOGS ---------------- */
async function loadTickets() {
  try {
    const search = document.getElementById('ticket-search').value.trim();
    const status = document.getElementById('ticket-status-filter').value;
    const priority = document.getElementById('ticket-priority-filter').value;

    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (priority) params.set('priority', priority);

    const data = await apiRequest(`/api/tickets?${params.toString()}`);
    state.tickets = data.tickets;
    renderTicketsTable();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderTicketsTable() {
  const tbody = document.getElementById('tickets-tbody');
  if (!state.tickets.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:2rem;">No maintenance tickets found.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.tickets
    .map(
      (t) => `
    <tr>
      <td><strong>${escapeHtml(t.ticket_number)}</strong><br><small class="muted">${formatDate(t.created_at)}</small></td>
      <td><strong>${escapeHtml(t.asset_tag)}</strong><br><small class="muted">${escapeHtml(t.device_name)}</small></td>
      <td><strong>${escapeHtml(t.title)}</strong><br><small class="muted">${escapeHtml(t.description)}</small></td>
      <td>
        <span class="badge badge-${escapeHtml(t.priority)}">${escapeHtml(t.priority)}</span>
        <small class="muted" style="display:block;margin-top:3px;">${escapeHtml(t.maintenance_type)}</small>
      </td>
      <td>${escapeHtml(t.assignee_name || 'Unassigned')}</td>
      <td><span class="badge badge-${escapeHtml(t.status)}">${escapeHtml(t.status.replace('_', ' '))}</span></td>
      <td>
        <div class="action-row">
          ${
            isAdminOrTech() && t.status === 'open'
              ? `<button type="button" class="btn btn-outline btn-sm" data-start-ticket="${t.id}">Start</button>`
              : ''
          }
          ${
            isAdminOrTech() && t.status !== 'completed' && t.status !== 'cancelled'
              ? `<button type="button" class="btn btn-primary btn-sm" data-log-ticket="${t.id}">Log &amp; Complete</button>`
              : ''
          }
        </div>
      </td>
    </tr>`
    )
    .join('');
}

async function ensureReferenceLists() {
  if (!state.devices.length) {
    const devRes = await apiRequest('/api/devices');
    state.devices = devRes.devices;
  }
  if (!state.users.length) {
    const usrRes = await apiRequest('/api/auth/users');
    state.users = usrRes.users;
  }
}

async function openTicketModal(preselectedDeviceId = null, onSuccess = null) {
  await ensureReferenceLists();
  const techs = state.users.filter((u) => u.role === 'technician' || u.role === 'admin');

  openModal(
    'Report Maintenance Issue / Ticket',
    `
    <form id="ticket-modal-form">
      <div class="form-grid">
        <div class="field full">
          <label for="tkt-device">Device *</label>
          <select id="tkt-device" required>
            <option value="">Select a device...</option>
            ${state.devices
              .map(
                (d) =>
                  `<option value="${d.id}" ${Number(preselectedDeviceId) === d.id ? 'selected' : ''}>${escapeHtml(d.asset_tag)} — ${escapeHtml(d.name)}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="field full">
          <label for="tkt-title">Issue / Task Title *</label>
          <input id="tkt-title" required placeholder="e.g. Coolant pressure warning on startup" />
        </div>
        <div class="field">
          <label for="tkt-type">Maintenance Type</label>
          <select id="tkt-type">
            <option value="corrective">Corrective Repair</option>
            <option value="preventive">Preventive</option>
            <option value="inspection">Inspection</option>
            <option value="calibration">Calibration</option>
          </select>
        </div>
        <div class="field">
          <label for="tkt-priority">Priority</label>
          <select id="tkt-priority">
            <option value="low">Low</option>
            <option value="medium" selected>Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
        </div>
        <div class="field">
          <label for="tkt-assignee">Assign Technician</label>
          <select id="tkt-assignee">
            <option value="">Unassigned</option>
            ${techs.map((u) => `<option value="${u.id}">${escapeHtml(u.full_name)} (${escapeHtml(u.role)})</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="tkt-due">Due Date</label>
          <input id="tkt-due" type="date" />
        </div>
        <div class="field full">
          <label for="tkt-desc">Description *</label>
          <textarea id="tkt-desc" rows="3" required placeholder="Describe symptoms, error codes, or required work..."></textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">Create Ticket</button>
      </div>
    </form>
  `
  );

  document.getElementById('modal-cancel-btn').onclick = closeModal;
  document.getElementById('ticket-modal-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          device_id: Number(document.getElementById('tkt-device').value),
          title: document.getElementById('tkt-title').value,
          maintenance_type: document.getElementById('tkt-type').value,
          priority: document.getElementById('tkt-priority').value,
          assigned_to: document.getElementById('tkt-assignee').value || null,
          due_date: document.getElementById('tkt-due').value || null,
          description: document.getElementById('tkt-desc').value
        })
      });
      showToast('Maintenance ticket created.', 'success');
      closeModal();
      if (onSuccess) onSuccess();
      if (state.currentView === 'tickets') loadTickets();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
}

function openLogWorkModal({ ticketId = null, deviceId = null, deviceLabel = '' }, onSuccess = null) {
  openModal(
    ticketId ? 'Log Maintenance & Complete Ticket' : `Log Service — ${deviceLabel}`,
    `
    <form id="log-work-form">
      <div class="field">
        <label for="log-action">Action Taken *</label>
        <textarea id="log-action" rows="3" required placeholder="Replaced worn gasket, tested pressure seal, verified normal operation..."></textarea>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="log-parts">Parts Used</label>
          <input id="log-parts" placeholder="e.g. Silicone gasket kit #G22" />
        </div>
        <div class="field">
          <label for="log-downtime">Downtime (minutes)</label>
          <input id="log-downtime" type="number" min="0" value="30" />
        </div>
        ${
          ticketId
            ? `<div class="field">
                 <label for="log-cost">Total Cost ($)</label>
                 <input id="log-cost" type="number" min="0" step="0.01" placeholder="0.00" />
               </div>
               <div class="field" style="justify-content:center;">
                 <label style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;">
                   <input id="log-complete" type="checkbox" checked style="width:auto;" />
                   Mark ticket completed
                 </label>
               </div>`
            : ''
        }
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-success">Save Service Log</button>
      </div>
    </form>
  `
  );

  document.getElementById('modal-cancel-btn').onclick = closeModal;
  document.getElementById('log-work-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const targetId = ticketId || 'direct';
      await apiRequest(`/api/tickets/${targetId}/logs`, {
        method: 'POST',
        body: JSON.stringify({
          device_id: deviceId,
          action_taken: document.getElementById('log-action').value,
          parts_used: document.getElementById('log-parts').value,
          downtime_minutes: Number(document.getElementById('log-downtime').value || 0),
          mark_completed: ticketId ? document.getElementById('log-complete').checked : false,
          cost: ticketId ? document.getElementById('log-cost').value : undefined
        })
      });
      showToast('Maintenance log recorded.', 'success');
      closeModal();
      if (onSuccess) onSuccess();
      if (state.currentView === 'tickets') loadTickets();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
}

/* ---------------- PREVENTIVE SCHEDULES ---------------- */
async function loadSchedules() {
  try {
    const data = await apiRequest('/api/schedules');
    state.schedules = data.schedules;
    renderSchedulesTable();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderSchedulesTable() {
  const tbody = document.getElementById('schedules-tbody');
  if (!state.schedules.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:2rem;">No preventive schedules configured.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.schedules
    .map((s) => {
      const overdue = Number(s.is_overdue) === 1;
      return `
      <tr>
        <td><strong>${escapeHtml(s.asset_tag)}</strong><br><small class="muted">${escapeHtml(s.device_name)}</small></td>
        <td><strong>${escapeHtml(s.task_title)}</strong><br><small class="muted">${escapeHtml(s.instructions || '')}</small></td>
        <td>Every ${s.frequency_days} days</td>
        <td>${formatDate(s.last_performed_at)}</td>
        <td>
          <strong>${formatDate(s.next_due_at)}</strong><br>
          <span class="badge ${overdue ? 'badge-overdue' : 'badge-operational'}">
            ${overdue ? `${Math.abs(s.days_until_due)}d overdue` : `in ${s.days_until_due}d`}
          </span>
        </td>
        <td>${escapeHtml(s.assignee_name || 'Unassigned')}</td>
        <td>
          <div class="action-row">
            ${
              isAdminOrTech()
                ? `<button type="button" class="btn btn-success btn-sm" data-complete-schedule="${s.id}">Complete Check</button>
                   <button type="button" class="btn btn-danger btn-sm" data-delete-schedule="${s.id}">Delete</button>`
                : '<span class="muted">View only</span>'
            }
          </div>
        </td>
      </tr>`;
    })
    .join('');
}

async function openScheduleModal() {
  await ensureReferenceLists();
  const techs = state.users.filter((u) => u.role === 'technician' || u.role === 'admin');

  openModal(
    'New Preventive Maintenance Schedule',
    `
    <form id="schedule-modal-form">
      <div class="form-grid">
        <div class="field full">
          <label for="sch-device">Device *</label>
          <select id="sch-device" required>
            <option value="">Select a device...</option>
            ${state.devices.map((d) => `<option value="${d.id}">${escapeHtml(d.asset_tag)} — ${escapeHtml(d.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field full">
          <label for="sch-title">Task Title *</label>
          <input id="sch-title" required placeholder="e.g. Monthly Filter & Calibration Check" />
        </div>
        <div class="field">
          <label for="sch-freq">Frequency (days) *</label>
          <input id="sch-freq" type="number" min="1" value="30" required />
        </div>
        <div class="field">
          <label for="sch-due">First Due Date *</label>
          <input id="sch-due" type="date" required />
        </div>
        <div class="field full">
          <label for="sch-assignee">Assigned Technician</label>
          <select id="sch-assignee">
            <option value="">Unassigned</option>
            ${techs.map((u) => `<option value="${u.id}">${escapeHtml(u.full_name)}</option>`).join('')}
          </select>
        </div>
        <div class="field full">
          <label for="sch-notes">Checklist Instructions</label>
          <textarea id="sch-notes" rows="2" placeholder="Steps to verify during preventive check..."></textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">Create Schedule</button>
      </div>
    </form>
  `
  );

  document.getElementById('modal-cancel-btn').onclick = closeModal;
  document.getElementById('schedule-modal-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/schedules', {
        method: 'POST',
        body: JSON.stringify({
          device_id: Number(document.getElementById('sch-device').value),
          task_title: document.getElementById('sch-title').value,
          frequency_days: Number(document.getElementById('sch-freq').value),
          next_due_at: document.getElementById('sch-due').value,
          assigned_to: document.getElementById('sch-assignee').value || null,
          instructions: document.getElementById('sch-notes').value
        })
      });
      showToast('Preventive schedule added.', 'success');
      closeModal();
      loadSchedules();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
}

/* ---------------- AUTH & INIT ---------------- */
async function enterApp(user) {
  state.user = user;
  authScreen.classList.add('hidden');
  appShell.classList.remove('hidden');
  updateUserUI();
  checkHealth();

  if (state.pendingScanToken) {
    const tokenToScan = state.pendingScanToken;
    state.pendingScanToken = '';
    switchView('scanner');
    document.getElementById('manual-qr-input').value = tokenToScan;
    await lookupByQrToken(tokenToScan);
  } else {
    switchView('dashboard');
  }
}

function exitApp() {
  clearSession();
  state.user = null;
  stopCameraUI();
  appShell.classList.add('hidden');
  authScreen.classList.remove('hidden');
  checkHealth();
}

function bindEvents() {
  // Auth tabs
  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.authTab;
      document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === tab));
      document.getElementById('login-form').classList.toggle('hidden', target !== 'login');
      document.getElementById('register-form').classList.toggle('hidden', target !== 'register');
    });
  });

  // Login form
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: document.getElementById('login-email').value,
          password: document.getElementById('login-password').value
        })
      });
      saveSession(res.token, res.user);
      await enterApp(res.user);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Register form
  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: document.getElementById('reg-name').value,
          email: document.getElementById('reg-email').value,
          department: document.getElementById('reg-dept').value,
          password: document.getElementById('reg-password').value
        })
      });
      saveSession(res.token, res.user);
      showToast('Account created and signed in!', 'success');
      await enterApp(res.user);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Demo sign-in buttons
  document.querySelectorAll('[data-demo-email]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      document.getElementById('login-email').value = btn.dataset.demoEmail;
      document.getElementById('login-password').value = 'Password123!';
      document.getElementById('login-form').dispatchEvent(new Event('submit'));
    });
  });

  document.getElementById('logout-btn').addEventListener('click', exitApp);
  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('mobile-menu-btn').addEventListener('click', () => {
    document.querySelector('.sidebar').classList.toggle('open');
  });

  // Nav
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.goto));
  });
  document.getElementById('quick-scan-btn').addEventListener('click', () => switchView('scanner'));

  // Devices filters & actions
  document.getElementById('device-search').addEventListener('input', loadDevices);
  document.getElementById('device-status-filter').addEventListener('change', loadDevices);
  document.getElementById('device-category-filter').addEventListener('change', loadDevices);
  document.getElementById('add-device-btn').addEventListener('click', () => openDeviceFormModal(null));
  document.getElementById('print-all-qr-btn').addEventListener('click', printAllDeviceStickers);

  document.getElementById('devices-tbody').addEventListener('click', async (e) => {
    const qrBtn = e.target.closest('[data-qr-device]');
    const inspectBtn = e.target.closest('[data-inspect-token]');
    const editBtn = e.target.closest('[data-edit-device]');
    const delBtn = e.target.closest('[data-delete-device]');

    if (qrBtn) showQrModal(Number(qrBtn.dataset.qrDevice));
    if (inspectBtn) {
      switchView('scanner');
      document.getElementById('manual-qr-input').value = inspectBtn.dataset.inspectToken;
      lookupByQrToken(inspectBtn.dataset.inspectToken);
    }
    if (editBtn) {
      const dev = state.devices.find((d) => d.id === Number(editBtn.dataset.editDevice));
      if (dev) openDeviceFormModal(dev);
    }
    if (delBtn) {
      if (!confirm('Delete this device and its maintenance history?')) return;
      try {
        await apiRequest(`/api/devices/${delBtn.dataset.deleteDevice}`, { method: 'DELETE' });
        showToast('Device deleted.', 'success');
        loadDevices();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  // Scanner
  qrController = new QrScannerController({
    videoEl: document.getElementById('qr-video'),
    canvasEl: document.getElementById('qr-canvas'),
    onDetected: (value) => {
      stopCameraUI();
      document.getElementById('manual-qr-input').value = value;
      lookupByQrToken(value);
    },
    onError: (err) => showToast(err.message, 'error')
  });

  document.getElementById('start-camera-btn').addEventListener('click', async () => {
    try {
      document.getElementById('camera-stage').classList.remove('hidden');
      document.getElementById('stop-camera-btn').classList.remove('hidden');
      document.getElementById('start-camera-btn').classList.add('hidden');
      await qrController.startCamera();
    } catch (err) {
      stopCameraUI();
      showToast(err.message, 'warning');
    }
  });

  document.getElementById('stop-camera-btn').addEventListener('click', stopCameraUI);

  document.getElementById('qr-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const decoded = await qrController.decodeImageFile(file);
      document.getElementById('manual-qr-input').value = decoded;
      await lookupByQrToken(decoded);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('manual-scan-form').addEventListener('submit', (e) => {
    e.preventDefault();
    lookupByQrToken(document.getElementById('manual-qr-input').value);
  });

  document.querySelectorAll('[data-sample-scan]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('manual-qr-input').value = btn.dataset.sampleScan;
      lookupByQrToken(btn.dataset.sampleScan);
    });
  });

  // Tickets
  document.getElementById('ticket-search').addEventListener('input', loadTickets);
  document.getElementById('ticket-status-filter').addEventListener('change', loadTickets);
  document.getElementById('ticket-priority-filter').addEventListener('change', loadTickets);
  document.getElementById('add-ticket-btn').addEventListener('click', () => openTicketModal());

  document.getElementById('tickets-tbody').addEventListener('click', async (e) => {
    const startBtn = e.target.closest('[data-start-ticket]');
    const logBtn = e.target.closest('[data-log-ticket]');

    if (startBtn) {
      try {
        await apiRequest(`/api/tickets/${startBtn.dataset.startTicket}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'in_progress' })
        });
        showToast('Ticket marked In Progress.', 'success');
        loadTickets();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
    if (logBtn) {
      openLogWorkModal({ ticketId: Number(logBtn.dataset.logTicket) }, loadTickets);
    }
  });

  // Schedules
  document.getElementById('add-schedule-btn').addEventListener('click', openScheduleModal);
  document.getElementById('schedules-tbody').addEventListener('click', async (e) => {
    const compBtn = e.target.closest('[data-complete-schedule]');
    const delBtn = e.target.closest('[data-delete-schedule]');

    if (compBtn) {
      try {
        await apiRequest(`/api/schedules/${compBtn.dataset.completeSchedule}/complete`, {
          method: 'POST',
          body: JSON.stringify({ notes: 'Completed scheduled preventive check.' })
        });
        showToast('Preventive check logged and next due date updated.', 'success');
        loadSchedules();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
    if (delBtn) {
      if (!confirm('Delete this preventive schedule?')) return;
      try {
        await apiRequest(`/api/schedules/${delBtn.dataset.deleteSchedule}`, { method: 'DELETE' });
        showToast('Schedule deleted.', 'success');
        loadSchedules();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });
}

async function bootstrap() {
  bindEvents();
  checkHealth();

  if (getToken()) {
    try {
      const res = await apiRequest('/api/auth/me');
      saveSession(getToken(), res.user);
      await enterApp(res.user);
      return;
    } catch {
      clearSession();
    }
  }
  authScreen.classList.remove('hidden');
}

bootstrap();
