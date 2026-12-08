const sb = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);

const app = document.getElementById('app');
let currentSession = null;
let rows = [];
let filterYear = 'all';
let filterMonth = 'all';
let filterIT = 'all'; // סינון לפי איחורים שאינם באחריות IT
let offRows = [];          // רשומות סיום העסקה
let offLoadError = null;

// משקלים לציון המשוקלל - קובעים כמה כל היבט משפיע על ציון הקליטה הכולל
const WEIGHTS = {
  permissions_timing_rating: 0.30,
  support_response_rating: 0.30,
  equipment_satisfaction_rating: 0.25,
  training_quality_rating: 0.15,
};

function weightedScore(r) {
  let total = 0;
  let weightSum = 0;
  for (const key in WEIGHTS) {
    const v = r[key];
    if (v != null) {
      total += v * WEIGHTS[key];
      weightSum += WEIGHTS[key];
    }
  }
  return weightSum > 0 ? total / weightSum : null;
}

// --- boot ---
sb.auth.getSession().then(({ data }) => {
  currentSession = data.session;
  render();
});
sb.auth.onAuthStateChange((_event, session) => {
  currentSession = session;
  render();
});

function render() {
  if (!currentSession) {
    renderLogin('');
  } else {
    renderDashboard();
  }
}

// ================= LOGIN =================

function renderLogin(errorMsg) {
  app.innerHTML = `
    <div class="login-shell">
      <form class="card-dark login-card" id="login-form">
        <div class="eyebrow">ADMIN ACCESS</div>
        <h1>כניסת מנהל/ת</h1>
        <p class="sub">גישה מוגבלת לצוות ה-IT בלבד.</p>

        <div class="field">
          <label>אימייל</label>
          <input type="email" required id="l-email" />
        </div>
        <div class="field">
          <label>סיסמה</label>
          <input type="password" required id="l-password" />
        </div>

        ${errorMsg ? `<p class="error-text">${errorMsg}</p>` : ''}

        <button type="submit" class="btn-primary" id="l-submit">התחברות</button>
        <p class="hint" style="color:var(--mute); margin-top:14px;">
          אין הרשמה עצמית. משתמש המנהל נוצר ידנית ב-Supabase — ראו README.md.
        </p>
      </form>
    </div>
  `;

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('l-email').value;
    const password = document.getElementById('l-password').value;
    const submitBtn = document.getElementById('l-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'מתחבר/ת…';
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      renderLogin('אימייל או סיסמה שגויים.');
    }
    // הצלחה מטופלת אוטומטית ע"י onAuthStateChange
  });
}

// ================= DASHBOARD =================

async function loadRows() {
  const { data, error } = await sb
    .from('feedback_responses')
    .select('*')
    .order('created_at', { ascending: false });
  if (!error) rows = data;
  return error;
}

// משובים שלא סומנו (—) תמיד נשארים; מוסתרים רק משובים שסומנו "לא"
function passesItFilter(r) {
  if (filterIT === 'no-k2-delay') return r.k2_opened_on_time !== false;
  if (filterIT === 'no-delay') return r.k2_opened_on_time !== false && r.permissions_on_time !== false;
  return true;
}

function getFilteredRows() {
  return rows.filter((r) => {
    if (!passesItFilter(r)) return false;
    if (!r.onboarding_date) return filterYear === 'all' && filterMonth === 'all';
    const [y, m] = r.onboarding_date.split('-');
    if (filterYear !== 'all' && y !== filterYear) return false;
    if (filterMonth !== 'all' && m !== filterMonth) return false;
    return true;
  });
}

function computeStats(dataRows) {
  const n = dataRows.length;
  const avg = (fn) => {
    const vals = dataRows.map(fn).filter((v) => v != null);
    return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  };
  return {
    count: n,
    weightedScore: avg((r) => weightedScore(r)),
    equipmentSatisfaction: avg((r) => r.equipment_satisfaction_rating),
    permissionsTiming: avg((r) => r.permissions_timing_rating),
    training: avg((r) => r.training_quality_rating),
    supportResponse: avg((r) => r.support_response_rating),
    avgDays: avg((r) => r.days_to_resolution),
    avgTickets: avg((r) => r.tickets_first_week),
    avgRating: avg((r) => r.overall_rating),
  };
}

const HEBREW_MONTHS = [
  '01 - ינואר', '02 - פברואר', '03 - מרץ', '04 - אפריל', '05 - מאי', '06 - יוני',
  '07 - יולי', '08 - אוגוסט', '09 - ספטמבר', '10 - אוקטובר', '11 - נובמבר', '12 - דצמבר',
];

async function renderDashboard() {
  app.innerHTML = `
    <div class="byd-loading">
      <img src="logo.png" class="byd-loading-logo" alt="logo" />
    </div>
  `;
  const minDelay = new Promise((resolve) => setTimeout(resolve, 1500));
  const [error] = await Promise.all([loadRows(), loadOffboarding(), minDelay]);
  renderView(error);
}

function renderView(error) {
  const filtered = getFilteredRows();
  const s = computeStats(filtered);

  const years = Array.from(new Set(rows.map((r) => (r.onboarding_date || '').slice(0, 4)).filter(Boolean))).sort().reverse();

  app.innerHTML = `
    <div class="wrap-wide">
      <div class="header-row">
        <div>
          <div class="eyebrow">ADMIN DASHBOARD</div>
          <h1>משוב קליטה — ניתוח מרוכז</h1>
          <p class="email">${currentSession.user.email}</p>
        </div>
        <div class="btn-row">
          <button class="btn-secondary" id="back-to-site-btn">↩ חזרה לאתר</button>
          <button class="btn-accent" id="export-btn" ${filtered.length ? '' : 'disabled'}>ייצוא לאקסל ↓</button>
          <button class="btn-secondary" id="logout-btn">התנתקות</button>
        </div>
      </div>

      ${error ? '<p class="error-text">שגיאה בטעינת הנתונים.</p>' : ''}

      <div class="top-row top-row-centered">
        <div class="small-stat-card">
          <span class="small-stat-value">${s.avgDays != null ? s.avgDays.toFixed(1) : '—'}</span>
          <span class="small-stat-label">ימים מפתיחת K2 עד משתמש תקין</span>
        </div>
        <div class="big-score-card">
          <div class="gauge gauge-big" style="--pct:${s.weightedScore != null ? Math.round((s.weightedScore / 5) * 100) : 0}; --ring:${ringColorForValue(s.weightedScore)}">
            <div class="gauge-inner gauge-inner-big">${s.weightedScore != null ? s.weightedScore.toFixed(1) : '—'}</div>
          </div>
          <span class="gauge-label" style="font-size:15px;">ציון משוקלל</span>
        </div>
        <div class="big-score-card">
          <div class="gauge gauge-big" style="--pct:${s.avgRating != null ? Math.round((s.avgRating / 5) * 100) : 0}; --ring:${ringColorForValue(s.avgRating)}">
            <div class="gauge-inner gauge-inner-big">${s.avgRating != null ? s.avgRating.toFixed(1) : '—'}</div>
          </div>
          <span class="gauge-label" style="font-size:15px;">ממוצע דירוג משתמש</span>
        </div>
        ${trendChart(rows.filter(passesItFilter))}
        <div class="small-stat-card">
          <span class="small-stat-value">${s.avgTickets != null ? s.avgTickets.toFixed(1) : '—'}</span>
          <span class="small-stat-label">פניות למוקד לאחר הקליטה</span>
        </div>
      </div>

      <div class="gauge-grid">
        ${gaugeCard('מועד קבלת הרשאות', s.permissionsTiming, false, 30)}
        ${gaugeCard('מענה תמיכה', s.supportResponse, false, 30)}
        ${gaugeCard('קבלת ציוד פיזי', s.equipmentSatisfaction, false, 25)}
        ${gaugeCard('איכות הדרכה', s.training, false, 15)}
      </div>

      <div class="bottom-row" style="margin-top:36px;">
        ${distributionDonut(filtered)}
        ${departmentDonut(filtered)}
      </div>

      <div class="card-dark">
        <div class="panel-header panel-header-row">
          <span>כל המשובים (${filtered.length})</span>
          <div class="filter-inline">
            <select id="filter-year">
              <option value="all" ${filterYear === 'all' ? 'selected' : ''}>כל השנים</option>
              ${years.map((y) => `<option value="${y}" ${filterYear === y ? 'selected' : ''}>${y}</option>`).join('')}
            </select>
            <select id="filter-month">
              <option value="all" ${filterMonth === 'all' ? 'selected' : ''}>כל החודשים</option>
              ${HEBREW_MONTHS.map((label, i) => {
                const val = String(i + 1).padStart(2, '0');
                return `<option value="${val}" ${filterMonth === val ? 'selected' : ''}>${label}</option>`;
              }).join('')}
            </select>
            <select id="filter-it">
              <option value="all" ${filterIT === 'all' ? 'selected' : ''}>כל המשובים</option>
              <option value="no-k2-delay" ${filterIT === 'no-k2-delay' ? 'selected' : ''}>ללא איחור ב-K2</option>
              <option value="no-delay" ${filterIT === 'no-delay' ? 'selected' : ''}>ללא איחור ב-K2 או בהרשאות</option>
            </select>
          </div>
        </div>
        ${filtered.length === 0 ? '<div class="empty-state">אין משובים בטווח שנבחר.</div>' : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>תאריך</th><th>מנהל/ת</th><th>עובד/ת</th><th>יחידה עסקית</th><th>ציון משוקלל</th><th>דירוג</th><th>K2 בזמן</th><th>הרשאות בזמן</th><th>הערות</th><th></th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((r) => {
                  const ws = weightedScore(r);
                  const wsDisplay = ws != null ? ws.toFixed(1) : '—';
                  const hasComment = !!(r.comments && r.comments.trim());
                  return `
                  <tr class="clickable-row" data-row-id="${r.id}">
                    <td class="font-mono muted-cell">${r.onboarding_date}</td>
                    <td>${escapeHtml(r.manager_name)}</td>
                    <td>${escapeHtml(r.employee_name)}</td>
                    <td>${escapeHtml(r.department)}</td>
                    <td><span class="rating-cell ${ws >= 4 ? 'high' : ws <= 2 ? 'low' : 'mid'}">${wsDisplay}</span></td>
                    <td><span class="rating-cell ${r.overall_rating >= 4 ? 'high' : r.overall_rating <= 2 ? 'low' : 'mid'}">${r.overall_rating}</span></td>
                    <td>${yesNoPill(r.k2_opened_on_time)}</td>
                    <td>${yesNoPill(r.permissions_on_time)}</td>
                    <td>${hasComment ? '<span class="pill-yes">יש</span>' : '<span class="pill-no">אין</span>'}</td>
                    <td style="text-align:left"><button class="link-btn" data-id="${r.id}">מחיקה</button></td>
                  </tr>
                `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>

      ${offboardingSection()}
    </div>
  `;

  document.getElementById('back-to-site-btn').addEventListener('click', () => {
    app.innerHTML = `
      <div class="byd-loading">
        <img src="logo.png" class="byd-loading-logo" alt="logo" />
      </div>
    `;
    setTimeout(() => {
      window.location.href = 'index.html';
    }, 1500);
  });

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await sb.auth.signOut();
  });

  document.getElementById('export-btn')?.addEventListener('click', () => exportToExcel(filtered));

  document.getElementById('filter-year')?.addEventListener('change', (e) => {
    filterYear = e.target.value;
    renderView(false);
  });
  document.getElementById('filter-month')?.addEventListener('change', (e) => {
    filterMonth = e.target.value;
    renderView(false);
  });
  document.getElementById('filter-it')?.addEventListener('change', (e) => {
    filterIT = e.target.value;
    renderView(false);
  });

  document.querySelectorAll('.link-btn[data-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('למחוק את המשוב הזה?')) return;
      const id = btn.dataset.id;
      const { error: delError } = await sb.from('feedback_responses').delete().eq('id', id);
      if (!delError) {
        rows = rows.filter((r) => r.id !== id);
        renderView(false);
      }
    });
  });

  document.querySelectorAll('.clickable-row[data-row-id]').forEach((tr) => {
    tr.addEventListener('click', () => {
      const row = rows.find((r) => r.id === tr.dataset.rowId);
      if (row) openDetailModal(row);
    });
  });

  bindOffboardingHandlers();
}

// ================= סיום העסקה =================

const DEPARTMENTS = [
  'אולם איילון', 'אולם אשדוד', 'אולם באר שבע', 'אולם הרצליה',
  'אולם חיפה', 'אולם ירושלים', 'אולם כפר סבא', 'אולם מסירה ראם',
  'אולם נצרת', 'אולם נתניה', 'אולם פתח תקווה', 'אולם ראשון לציון',
  'הנהלה', 'כספים, רכש, משפטים ואחזקה', 'מוצר',
  'מוקד מכירות ומוקד AFTERSALE', 'מסחריות ואוטובוסים', 'מערכות מידע',
  'משאבי אנוש', 'פארק מסירה ראם', 'צי רכב', 'שיווק',
  'שירות לוגיסטי וחלפים', 'אחר',
];

async function loadOffboarding() {
  const { data, error } = await sb
    .from('offboarding_records')
    .select('*')
    .order('termination_date', { ascending: false });
  offLoadError = error || null;
  if (!error) offRows = data;
}

// התאריך של היום (לפי שעון המחשב), בפורמט '2026-12-01'
function todayLocalISO() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

// כמה ימים עברו מהמועד האחרון להחזרת ציוד (סיום העסקה + 14 יום).
// מחזיר null אם הציוד הוחזר או שהמועד עוד לא עבר.
function offOverdueDays(o) {
  if (o.equipment_return_date || !o.termination_date) return null;
  const deadline = addDays(o.termination_date, 14);
  const today = todayLocalISO();
  if (today <= deadline) return null;
  const toUTC = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((toUTC(today) - toUTC(deadline)) / 86400000);
}

function offboardingSection() {
  const overdueCount = offRows.filter((o) => offOverdueDays(o) != null).length;
  const body = offLoadError
    ? '<div class="empty-state">שגיאה בטעינת נתוני סיום העסקה.</div>'
    : offRows.length === 0
      ? '<div class="empty-state">עדיין אין רשומות סיום העסקה.</div>'
      : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>תאריך סיום העסקה</th><th>עובד/ת</th><th>מנהל/ת</th><th>יחידה עסקית</th><th>החזרת ציוד</th><th>מייל סגירת רישיונות</th><th>הערות</th><th></th>
              </tr>
            </thead>
            <tbody>
              ${offRows.map((o) => `
                <tr class="clickable-row" data-off-id="${escapeHtml(o.id)}" ${offOverdueDays(o) != null ? 'style="background:#F8E1E1;"' : ''}>
                  <td class="font-mono muted-cell">${escapeHtml(o.termination_date)}</td>
                  <td>${escapeHtml(o.employee_name)}</td>
                  <td>${escapeHtml(o.manager_name)}</td>
                  <td>${escapeHtml(o.department)}</td>
                  <td>${o.equipment_return_date
                    ? `<span class="font-mono muted-cell">${escapeHtml(o.equipment_return_date)}</span>`
                    : offOverdueDays(o) != null
                      ? `<span class="pill-yes" style="background:#5C1716; color:#FFFFFF;">באיחור ${offOverdueDays(o)} ימים</span>`
                      : '<span class="pill-no">טרם</span>'}</td>
                  <td>${o.license_email_sent ? '<span class="pill-yes">נשלח</span>' : '<span class="pill-no">לא נשלח</span>'}</td>
                  <td>${o.notes && o.notes.trim() ? '<span class="pill-yes">יש</span>' : '<span class="pill-no">אין</span>'}</td>
                  <td style="text-align:left"><button class="link-btn" data-off-del="${escapeHtml(o.id)}">מחיקה</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;

  return `
    <div class="card-dark" style="margin-top:24px;">
      <div class="panel-header panel-header-row">
        <span>סיום העסקה (${offRows.length})${overdueCount ? ` · <span style="color:#5C1716;">${overdueCount} באיחור בהחזרת ציוד</span>` : ''}</span>
        <button class="btn-accent" id="off-add-btn" ${offLoadError ? 'disabled' : ''}>+ הוספת סיום העסקה</button>
      </div>
      ${body}
    </div>
  `;
}

function bindOffboardingHandlers() {
  document.getElementById('off-add-btn')?.addEventListener('click', () => openOffboardingModal(null));

  document.querySelectorAll('.clickable-row[data-off-id]').forEach((tr) => {
    tr.addEventListener('click', () => {
      const rec = offRows.find((o) => o.id === tr.dataset.offId);
      if (rec) openOffboardingModal(rec);
    });
  });

  document.querySelectorAll('.link-btn[data-off-del]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('למחוק את רשומת סיום ההעסקה?')) return;
      const id = btn.dataset.offDel;
      const { data, error } = await sb.from('offboarding_records').delete().eq('id', id).select();
      if (error || !data || data.length === 0) {
        alert('המחיקה נכשלה. נסה/י שוב.');
        return;
      }
      offRows = offRows.filter((o) => o.id !== id);
      renderView(false);
    });
  });
}

// '2026-12-01' → '01/12/2026'
function formatDateIL(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

// תאריך + מספר ימים, בפורמט '2026-12-15'
function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// שני המיילים לסיום העסקה — הניסוחים שסוכמו
function buildOffboardingEmails(v) {
  const term = formatDateIL(v.termination_date);
  const returnBy = formatDateIL(addDays(v.termination_date, 14));
  return [
    {
      title: 'מייל למנהל/ת — תזכורת להחזרת ציוד',
      subject: `תזכורת: החזרת ציוד מחשוב – ${v.employee_name}`,
      body:
`שלום ${v.manager_name},

בהמשך לסיום ההעסקה של ${v.employee_name} מיחידת ${v.department} בתאריך ${term}, נבקש לוודא את החזרת ציוד המחשוב שנופק לעובד/ת: מחשב, מסך, מקלדת, עכבר, טלפון וכל ציוד נוסף.

יש להחזיר את הציוד לצוות מערכות המידע עד ${returnBy}.

לתיאום מועד החזרה, אני זמינה.

תודה`,
    },
    {
      title: "מייל לצוות צ'מפיון — תזכורת השהיית רישיונות וחיובים",
      subject: `תזכורת: השהיית רישיונות וחיובים – ${v.employee_name}`,
      body:
`שלום רב,

תזכורת: ההעסקה של ${v.employee_name} מסתיימת בתאריך ${term}.
נא לוודא שכלל הרישיונות והחיובים המשויכים למשתמש מושהים החל מתאריך זה.

• שם: ${v.employee_name}
• יחידה עסקית: ${v.department}
• מנהל/ת ישיר/ה: ${v.manager_name}
• תאריך סיום העסקה: ${term}

תודה`,
    },
  ];
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // גיבוי לדפדפנים שחוסמים את ה-clipboard
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

// rec = null → הוספה חדשה; אחרת → עריכה של רשומה קיימת
function openOffboardingModal(rec) {
  document.getElementById('off-modal-root')?.remove();

  const isNew = !rec;
  const v = rec || {
    employee_name: '', manager_name: '', department: DEPARTMENTS[0],
    termination_date: '', equipment_return_date: '', license_email_sent: false, notes: '',
  };
  let emailSent = !!v.license_email_sent;

  const root = document.createElement('div');
  root.id = 'off-modal-root';
  root.className = 'modal-overlay';
  root.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <div>
          <div class="eyebrow" style="margin-bottom:4px;">OFFBOARDING</div>
          <h2 class="modal-title">${isNew ? 'הוספת סיום העסקה' : escapeHtml(v.employee_name)}</h2>
        </div>
        <button class="modal-close" id="off-close-btn">✕</button>
      </div>

      <div class="row2">
        <div class="field">
          <label>שם העובד/ת</label>
          <input id="o-employee" value="${escapeHtml(v.employee_name)}" />
        </div>
        <div class="field">
          <label>שם המנהל/ת</label>
          <input id="o-manager" value="${escapeHtml(v.manager_name)}" />
        </div>
      </div>
      <div class="field">
        <label>יחידה עסקית</label>
        <select id="o-dept">
          ${DEPARTMENTS.map((d) => `<option value="${escapeHtml(d)}" ${d === v.department ? 'selected' : ''}>${escapeHtml(d)}</option>`).join('')}
          ${v.department && !DEPARTMENTS.includes(v.department) ? `<option value="${escapeHtml(v.department)}" selected>${escapeHtml(v.department)}</option>` : ''}
        </select>
      </div>
      <div class="row2">
        <div class="field">
          <label>תאריך סיום העסקה</label>
          <input type="date" id="o-term" value="${escapeHtml(v.termination_date || '')}" />
        </div>
        <div class="field">
          <label>תאריך החזרת ציוד</label>
          <input type="date" id="o-return" value="${escapeHtml(v.equipment_return_date || '')}" />
        </div>
      </div>
      <div class="yn-row" style="margin:8px 0 14px;">
        <span>נשלח מייל לסגירת רישיונות?</span>
        <div class="toggle" id="o-email">
          <button type="button" data-v="true" class="${emailSent ? 'active-yes' : ''}">כן</button>
          <button type="button" data-v="false" class="${!emailSent ? 'active-no' : ''}">לא</button>
        </div>
      </div>
      <div class="field">
        <label>הערות</label>
        <textarea id="o-notes" rows="3" placeholder="הערות על סיום ההעסקה…">${escapeHtml(v.notes)}</textarea>
      </div>

      <p class="error-text" id="o-error" style="display:none;"></p>
      <button type="button" class="btn-primary" id="o-save" ${isNew ? '' : 'style="display:none;"'}>${isNew ? 'הוספה' : 'שמירת שינויים'}</button>

      <div id="o-emails"></div>
    </div>
  `;
  document.body.appendChild(root);

  const close = () => root.remove();
  document.getElementById('off-close-btn').addEventListener('click', close);
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  });

  root.querySelectorAll('#o-email button').forEach((btn) => {
    btn.addEventListener('click', () => {
      emailSent = btn.dataset.v === 'true';
      root.querySelectorAll('#o-email button').forEach((b) => {
        const bVal = b.dataset.v === 'true';
        b.classList.toggle('active-yes', emailSent && bVal);
        b.classList.toggle('active-no', !emailSent && !bVal);
      });
    });
  });

  // --- מיילים מוכנים: נבנים מהפרטים שבחלון ומתעדכנים תוך כדי הקלדה ---
  const emailsEl = document.getElementById('o-emails');
  const currentValues = () => ({
    employee_name: document.getElementById('o-employee').value.trim(),
    manager_name: document.getElementById('o-manager').value.trim(),
    department: document.getElementById('o-dept').value,
    termination_date: document.getElementById('o-term').value,
  });
  const renderEmails = () => {
    const vals = currentValues();
    if (!vals.employee_name || !vals.manager_name || !vals.termination_date) {
      emailsEl.innerHTML = `
        <div class="modal-section">
          <p class="modal-section-title">מיילים מוכנים</p>
          <div class="empty-state" style="padding:0;">המיילים יופיעו כאן אחרי מילוי שם עובד/ת, שם מנהל/ת ותאריך סיום העסקה.</div>
        </div>
      `;
      return;
    }
    const emails = buildOffboardingEmails(vals);
    emailsEl.innerHTML = emails.map((m, i) => `
      <div class="modal-section">
        <p class="modal-section-title">${m.title}</p>
        <p class="modal-sub" style="margin:0 0 8px;">נושא: ${escapeHtml(m.subject)}</p>
        <div style="background:var(--panel2); border:1px solid var(--line); border-radius:12px; padding:14px;">
          <p class="modal-comments">${escapeHtml(m.body)}</p>
        </div>
        <div class="btn-row" style="margin-top:10px;">
          <button type="button" class="btn-accent" data-mail-open="${i}">פתיחה בתוכנת המייל</button>
          <button type="button" class="btn-accent" data-mail-copy="${i}">העתקת הטקסט</button>
        </div>
      </div>
    `).join('');

    emailsEl.querySelectorAll('[data-mail-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = emails[Number(btn.dataset.mailOpen)];
        window.location.href = `mailto:?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
      });
    });
    emailsEl.querySelectorAll('[data-mail-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const m = emails[Number(btn.dataset.mailCopy)];
        const ok = await copyText(m.body);
        btn.textContent = ok ? 'הועתק ✓' : 'ההעתקה נכשלה';
        setTimeout(() => { btn.textContent = 'העתקת הטקסט'; }, 1500);
      });
    });
  };
  ['o-employee', 'o-manager', 'o-dept', 'o-term'].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener('input', renderEmails);
    el.addEventListener('change', renderEmails);
  });
  renderEmails();

  // ברשומה קיימת, כפתור השמירה מופיע רק אחרי ששינית משהו
  const showSave = () => { document.getElementById('o-save').style.display = ''; };
  ['o-employee', 'o-manager', 'o-dept', 'o-term', 'o-return', 'o-notes'].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener('input', showSave);
    el.addEventListener('change', showSave);
  });
  root.querySelectorAll('#o-email button').forEach((btn) => btn.addEventListener('click', showSave));

  const errEl = document.getElementById('o-error');
  const showError = (msg) => {
    errEl.textContent = msg;
    errEl.style.display = 'block';
  };

  document.getElementById('o-save').addEventListener('click', async () => {
    const payload = {
      employee_name: document.getElementById('o-employee').value.trim(),
      manager_name: document.getElementById('o-manager').value.trim(),
      department: document.getElementById('o-dept').value,
      termination_date: document.getElementById('o-term').value || null,
      equipment_return_date: document.getElementById('o-return').value || null,
      license_email_sent: emailSent,
      notes: document.getElementById('o-notes').value.trim() || null,
    };
    if (!payload.employee_name || !payload.manager_name || !payload.termination_date) {
      showError('נא למלא שם עובד/ת, שם מנהל/ת ותאריך סיום העסקה.');
      return;
    }

    const saveBtn = document.getElementById('o-save');
    saveBtn.disabled = true;
    saveBtn.textContent = 'שומר…';
    errEl.style.display = 'none';

    const query = isNew
      ? sb.from('offboarding_records').insert([payload]).select()
      : sb.from('offboarding_records').update(payload).eq('id', rec.id).select();
    const { data, error } = await query;

    if (error || !data || data.length === 0) {
      saveBtn.disabled = false;
      saveBtn.textContent = isNew ? 'הוספה' : 'שמירת שינויים';
      showError(`השמירה נכשלה. ${error?.message ? `(${error.message})` : 'נסה/י שוב.'}`);
      return;
    }

    const saved = data[0];
    offRows = isNew ? [saved, ...offRows] : offRows.map((o) => (o.id === saved.id ? saved : o));
    offRows.sort((a, b) => (b.termination_date || '').localeCompare(a.termination_date || ''));
    close();
    renderView(false);
  });
}

// כן / לא / טרם צוין — לעמודות "טיפול IT" בטבלה
function yesNoPill(v) {
  if (v === true) return '<span class="pill-yes">כן</span>';
  if (v === false) return '<span class="pill-no">לא</span>';
  return '<span class="muted-cell">—</span>';
}

function ringColorForValue(value) {
  if (value == null) return 'var(--line)';
  if (value < 1.5) return '#5C1716';
  if (value < 2.5) return '#7A3B54';
  if (value < 3.5) return '#7B5C8C';
  if (value < 4.5) return '#5C74B0';
  return '#2F6FA8';
}

function gaugeCard(label, value, accent, weightPct) {
  const display = value != null ? value.toFixed(1) : '—';
  const pct = value != null ? Math.round((value / 5) * 100) : 0;
  const ring = ringColorForValue(value);
  return `
    <div class="gauge-card">
      <div class="gauge" style="--pct:${pct}; --ring:${ring}">
        <div class="gauge-inner">${display}</div>
      </div>
      <span class="gauge-label">${label}</span>
      ${weightPct != null ? `<span class="gauge-weight">משקל ${weightPct}%</span>` : ''}
    </div>
  `;
}

function formatMonthLabel(key) {
  const [y, m] = key.split('-');
  return `${m}/${y.slice(2)}`;
}

function trendChart(allRows) {
  const groups = {};
  allRows.forEach((r) => {
    if (!r.onboarding_date) return;
    const ws = weightedScore(r);
    if (ws == null) return;
    const key = r.onboarding_date.slice(0, 7);
    if (!groups[key]) groups[key] = [];
    groups[key].push(ws);
  });

  const points = Object.keys(groups).sort().map((key) => ({
    key,
    avg: groups[key].reduce((a, b) => a + b, 0) / groups[key].length,
  }));

  if (points.length < 2) {
    return `
      <div class="card-dark trend-card">
        <span class="gauge-label" style="font-size:13px; margin-bottom:6px;">מגמת ציון משוקלל</span>
        <div class="empty-state" style="padding:12px 8px; text-align:center;">צריך משוב מלפחות שני חודשים שונים כדי להציג מגמה.</div>
      </div>
    `;
  }

  const w = 340, h = 220, padX = 32, padTop = 30, padBottom = 30;
  const minVal = 1, maxVal = 5;
  const xStep = (w - padX * 2) / (points.length - 1);
  const yFor = (v) => padTop + (1 - (v - minVal) / (maxVal - minVal)) * (h - padTop - padBottom);
  const coords = points.map((p, i) => ({ x: padX + i * xStep, y: yFor(p.avg) }));
  const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');

  const trendUp = points[points.length - 1].avg >= points[0].avg;
  const lineColor = trendUp ? 'var(--signal)' : 'var(--signal2)';

  // show only first and last month labels to keep it readable in a small square
  const dots = coords.map((c, i) => {
    const showLabel = i === 0 || i === coords.length - 1;
    return `
    <circle cx="${c.x}" cy="${c.y}" r="5" fill="${lineColor}" />
    ${showLabel ? `<text x="${c.x}" y="${c.y - 14}" text-anchor="middle" font-size="16" fill="var(--paper)" font-family="'IBM Plex Mono', monospace">${points[i].avg.toFixed(1)}</text>` : ''}
    ${showLabel ? `<text x="${c.x}" y="${h - 6}" text-anchor="middle" font-size="13" fill="var(--mute)" font-family="'IBM Plex Mono', monospace">${formatMonthLabel(points[i].key)}</text>` : ''}
  `;
  }).join('');

  return `
    <div class="card-dark trend-card">
      <div class="trend-card-header">
        <span class="gauge-label" style="font-size:13px;">מגמת ציון משוקלל</span>
        <span style="color:${lineColor}; font-family:'IBM Plex Mono', monospace; font-size:11px;">${trendUp ? '↑ עולה' : '↓ יורדת'}</span>
      </div>
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" style="width:100%; height:220px;">
        <path d="${pathD}" fill="none" stroke="${lineColor}" stroke-width="3.5" />
        ${dots}
      </svg>
    </div>
  `;
}

const GRADIENT_STOPS = ['#5C1716', '#7A3B54', '#7B5C8C', '#5C74B0', '#2F6FA8'];

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// מדגם N צבעים לאורך אותה סקאלה בורדו→סגול→כחול שמשמשת בהתפלגות הדירוג
function gradientShades(n) {
  if (n <= 1) return [GRADIENT_STOPS[0]];
  const stops = GRADIENT_STOPS.map(hexToRgb);
  const shades = [];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (stops.length - 1);
    const idx = Math.min(Math.floor(t), stops.length - 2);
    const localT = t - idx;
    const a = stops[idx];
    const b = stops[idx + 1];
    const mixed = [
      a[0] + (b[0] - a[0]) * localT,
      a[1] + (b[1] - a[1]) * localT,
      a[2] + (b[2] - a[2]) * localT,
    ];
    shades.push(rgbToHex(mixed));
  }
  return shades;
}

function normalizeDepartment(dept) {
  if (!dept) return 'לא צוין';
  return dept.startsWith('אולם') ? 'אולמות' : dept;
}

function departmentDonut(dataRows) {
  const counts = {};
  dataRows.forEach((r) => {
    const key = normalizeDepartment(r.department);
    counts[key] = (counts[key] || 0) + 1;
  });

  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const total = dataRows.length;

  if (total === 0) {
    return `
      <div class="card-dark dist-card">
        <span class="gauge-label" style="font-size:13px; margin-bottom:6px;">עובדים שנקלטו לפי יחידה עסקית</span>
        <div class="empty-state" style="padding:12px 8px; text-align:center;">אין נתונים להצגה.</div>
      </div>
    `;
  }

  const colors = gradientShades(entries.length);

  let cumulative = 0;
  const stops = entries.map(([, c], i) => {
    const start = (cumulative / total) * 360;
    cumulative += c;
    const end = (cumulative / total) * 360;
    return `${colors[i]} ${start}deg ${end}deg`;
  }).join(', ');

  const legend = entries.map(([label, c], i) => `
    <div class="dist-legend-item">
      <span class="legend-label">
        <span class="donut-swatch" style="background:${colors[i]}"></span>
        <span>${escapeHtml(label)}</span>
      </span>
      <span class="legend-count">${c}</span>
    </div>
  `).join('');

  return `
    <div class="card-dark dist-card">
      <span class="gauge-label" style="font-size:13px; margin-bottom:2px;">עובדים שנקלטו לפי יחידה עסקית</span>
      <div class="dist-donut" style="background: conic-gradient(${stops});">
        <div class="dist-donut-inner">
          <span class="donut-total">${total}</span>
        </div>
      </div>
      <div class="dist-legend">${legend}</div>
    </div>
  `;
}

function distributionDonut(dataRows) {
  const counts = [1, 2, 3, 4, 5].map((n) => dataRows.filter((r) => r.overall_rating === n).length);
  const total = counts.reduce((a, b) => a + b, 0);
  const colors = ['#5C1716', '#7A3B54', '#7B5C8C', '#5C74B0', '#2F6FA8'];
  const labels = ['1', '2', '3', '4', '5'];

  if (total === 0) {
    return `
      <div class="card-dark dist-card">
        <span class="gauge-label" style="font-size:13px; margin-bottom:6px;">התפלגות דירוג</span>
        <div class="empty-state" style="padding:12px 8px; text-align:center;">אין נתונים להצגה.</div>
      </div>
    `;
  }

  let cumulative = 0;
  const stops = counts.map((c, i) => {
    const start = (cumulative / total) * 360;
    cumulative += c;
    const end = (cumulative / total) * 360;
    return `${colors[i]} ${start}deg ${end}deg`;
  }).join(', ');

  const legend = counts.map((c, i) => `
    <div class="dist-legend-item">
      <span class="legend-label">
        <span class="donut-swatch" style="background:${colors[i]}"></span>
        <span>דירוג ${labels[i]}</span>
      </span>
      <span class="legend-count">${c}</span>
    </div>
  `).join('');

  return `
    <div class="card-dark dist-card">
      <span class="gauge-label" style="font-size:13px; margin-bottom:2px;">התפלגות דירוג</span>
      <div class="dist-donut" style="background: conic-gradient(${stops});">
        <div class="dist-donut-inner">
          <span class="donut-total">${total}</span>
        </div>
      </div>
      <div class="dist-legend">${legend}</div>
    </div>
  `;
}

function statCard(label, value, accent) {
  return `
    <div class="stat-card">
      <span class="label">${label}</span>
      <span class="value ${accent ? 'accent' : ''}">${value}</span>
    </div>
  `;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// ================= EXPORT =================

const DETAIL_QUESTIONS = [
  { key: 'permissions_timing_rating', label: 'שביעות רצון - מועד קבלת הרשאות' },
  { key: 'support_response_rating', label: 'שביעות רצון - מענה תמיכה' },
  { key: 'equipment_satisfaction_rating', label: 'שביעות רצון - קבלת ציוד פיזי' },
  { key: 'training_quality_rating', label: 'איכות ההדרכה' },
];

function openDetailModal(r) {
  const existing = document.getElementById('detail-modal-root');
  if (existing) existing.remove();

  const ws = weightedScore(r);
  const wsDisplay = ws != null ? ws.toFixed(1) : '—';

  const root = document.createElement('div');
  root.id = 'detail-modal-root';
  root.className = 'modal-overlay';
  root.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <div>
          <div class="eyebrow" style="margin-bottom:4px;">${r.onboarding_date}</div>
          <h2 class="modal-title">${escapeHtml(r.employee_name)}</h2>
          <p class="modal-sub">מנהל/ת: ${escapeHtml(r.manager_name)} · ${escapeHtml(r.department)}</p>
        </div>
        <button class="modal-close" id="modal-close-btn">✕</button>
      </div>

      <div class="modal-scores">
        <div class="modal-score-box accent">
          <span class="modal-score-value">${wsDisplay}</span>
          <span class="modal-score-label">ציון משוקלל</span>
        </div>
        <div class="modal-score-box accent">
          <span class="modal-score-value">${r.overall_rating}</span>
          <span class="modal-score-label">דירוג כללי</span>
        </div>
      </div>

      <div class="modal-section">
        <p class="modal-section-title">דירוגים מלאים</p>
        ${DETAIL_QUESTIONS.map((q) => `
          <div class="modal-rating-row">
            <span>${q.label}</span>
            <span class="rating-cell ${r[q.key] >= 4 ? 'high' : r[q.key] <= 2 ? 'low' : 'mid'}">${r[q.key] ?? '—'}</span>
          </div>
        `).join('')}
      </div>

      <div class="modal-section">
        <p class="modal-section-title">נתוני טיפול</p>
        <div class="modal-rating-row"><span>ציוד ניתן ביום ההגעה</span><span>${r.equipment_given_on_arrival === true ? 'כן' : r.equipment_given_on_arrival === false ? 'לא' : '—'}</span></div>
        <div class="modal-rating-row"><span>הרשאות שבוקשו ניתנו ביום ההגעה</span><span>${r.permissions_given_on_arrival === true ? 'כן' : r.permissions_given_on_arrival === false ? 'לא' : '—'}</span></div>
        <div class="modal-rating-row"><span>תאריך פתיחת K2</span><span>${r.k2_opened_date ?? '—'}</span></div>
        <div class="modal-rating-row"><span>תאריך אישור מנהל והעברת הרשאות ב-K2</span><span>${r.k2_approval_date ?? '—'}</span></div>
        <div class="modal-rating-row"><span>ימים K2 עד משתמש תקין</span><span>${r.days_to_resolution ?? '—'}</span></div>
        <div class="modal-rating-row"><span>פניות למוקד לאחר הקליטה</span><span>${r.tickets_first_week ?? '—'}</span></div>
        <div class="modal-rating-row"><span>זמן ממוצע לפתרון פניה (שעות)</span><span>${r.avg_ticket_resolution_hours ?? '—'}</span></div>
      </div>

      <div class="modal-section">
        <p class="modal-section-title">הערות והצעות לשיפור</p>
        <p class="modal-comments">${r.comments && r.comments.trim() ? escapeHtml(r.comments) : 'לא נכתבו הערות.'}</p>
      </div>

      <div class="modal-section">
        <p class="modal-section-title">טיפול IT</p>
        <div class="yn-row">
          <span>K2 נפתח בזמן?</span>
          <div class="toggle" data-key="k2_opened_on_time">
            <button type="button" data-v="true" class="${r.k2_opened_on_time === true ? 'active-yes' : ''}">כן</button>
            <button type="button" data-v="false" class="${r.k2_opened_on_time === false ? 'active-no' : ''}">לא</button>
          </div>
        </div>
        <div class="yn-row">
          <span>ההרשאות ואישור המנהל הועברו בזמן?</span>
          <div class="toggle" data-key="permissions_on_time">
            <button type="button" data-v="true" class="${r.permissions_on_time === true ? 'active-yes' : ''}">כן</button>
            <button type="button" data-v="false" class="${r.permissions_on_time === false ? 'active-no' : ''}">לא</button>
          </div>
        </div>
        <div class="field" style="margin-top:12px;">
          <label>הערת מנהל IT</label>
          <textarea id="admin-note" rows="3" placeholder="הערה פנימית על המשוב…">${escapeHtml(r.admin_note)}</textarea>
        </div>
        <p class="error-text" id="admin-save-error" style="display:none;"></p>
        <button type="button" class="btn-primary" id="admin-save-btn">שמירה</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  // --- טיפול IT: כן/לא + הערה ---
  const draft = {
    k2_opened_on_time: r.k2_opened_on_time ?? null,
    permissions_on_time: r.permissions_on_time ?? null,
  };

  root.querySelectorAll('.toggle[data-key]').forEach((group) => {
    const key = group.dataset.key;
    group.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.v === 'true';
        // לחיצה חוזרת על הבחירה הנוכחית מבטלת אותה
        draft[key] = draft[key] === val ? null : val;
        group.querySelectorAll('button').forEach((b) => {
          const bVal = b.dataset.v === 'true';
          b.classList.toggle('active-yes', draft[key] === true && bVal);
          b.classList.toggle('active-no', draft[key] === false && !bVal);
        });
      });
    });
  });

  const saveBtn = document.getElementById('admin-save-btn');
  const saveError = document.getElementById('admin-save-error');
  saveBtn.addEventListener('click', async () => {
    const note = document.getElementById('admin-note').value.trim();
    saveBtn.disabled = true;
    saveBtn.textContent = 'שומר…';
    saveError.style.display = 'none';

    const { data, error } = await sb
      .from('feedback_responses')
      .update({
        k2_opened_on_time: draft.k2_opened_on_time,
        permissions_on_time: draft.permissions_on_time,
        admin_note: note || null,
      })
      .eq('id', r.id)
      .select();

    saveBtn.disabled = false;
    if (error || !data || data.length === 0) {
      saveBtn.textContent = 'שמירה';
      saveError.textContent = 'השמירה נכשלה. נסה/י שוב.';
      saveError.style.display = 'block';
      return;
    }
    Object.assign(r, data[0]); // מעדכן גם את הנתונים לייצוא לאקסל
    renderView(false); // מרענן את הטבלה מאחורי החלון, כדי שהסימון יופיע מיד
    saveBtn.textContent = 'נשמר ✓';
    setTimeout(() => { saveBtn.textContent = 'שמירה'; }, 1500);
  });

  const close = () => root.remove();
  document.getElementById('modal-close-btn').addEventListener('click', close);
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  });
}

function applyCalibri(sheet) {
  sheet.eachRow({ includeEmpty: true }, (row) => {
    row.eachCell({ includeEmpty: true }, (cell) => {
      const font = { ...(cell.font || {}) };
      delete font.scheme; // בלי scheme — אחרת אקסל לוקח את גופן ערכת הנושא
      cell.font = { size: 11, ...font, name: 'Calibri', family: 2 };
    });
  });
}

function exportToExcel(rows) {

  const avg = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'IT Onboarding Feedback';
  workbook.created = new Date();

  const INK = 'FF1F1B19';
  const SIGNAL = 'FF5C1716';
  const SIGNAL2 = 'FF6E6862';
  const LIGHT = 'FFF5EFE3';
  const BORDER = { style: 'thin', color: { argb: 'FFDDD5C4' } };

  // ===== גיליון 1: משוב קליטה (נתונים גולמיים) =====
  const rawHeader = [
    'תאריך קליטה', 'שם המנהל/ת', 'שם העובד/ת', 'יחידה עסקית',
    'שביעות רצון - מועד קבלת הרשאות (1-5)', 'שביעות רצון - מענה תמיכה (1-5)',
    'שביעות רצון - קבלת ציוד פיזי (1-5)', 'איכות ההדרכה (1-5)',
    'ימים מפתיחת K2 עד משתמש תקין', 'מספר פניות למוקד לאחר יום הקליטה',
    'זמן ממוצע לפתרון פניה (שעות)', 'ציון משוקלל (1-5)', 'דירוג כללי לחוויית הקליטה (1-5)',
    'הערות והצעות לשיפור',
    'תאריך פתיחת K2', 'תאריך אישור מנהל והעברת הרשאות ב-K2',
    'K2 נפתח בזמן', 'הרשאות ואישור מנהל בזמן', 'הערת מנהל IT',
    'ציוד ניתן ביום ההגעה', 'הרשאות שבוקשו ניתנו ביום ההגעה',
  ];

  const yesNo = (v) => (v === true ? 'כן' : v === false ? 'לא' : '');

  const rawSheet = workbook.addWorksheet('משוב קליטה', {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 2 }],
  });

  rawSheet.mergeCells(1, 1, 1, rawHeader.length);
  const titleCell = rawSheet.getCell(1, 1);
  titleCell.value = 'משוב קליטת עובד/ת - מערכות מידע';
  titleCell.font = { size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } };
  rawSheet.getRow(1).height = 30;

  const headerRow = rawSheet.getRow(2);
  headerRow.values = rawHeader;
  headerRow.height = 34;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SIGNAL } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
  });

  rows.forEach((r, i) => {
    const ws = weightedScore(r);
    const row = rawSheet.addRow([
      r.onboarding_date, r.manager_name, r.employee_name, r.department,
      r.permissions_timing_rating, r.support_response_rating,
      r.equipment_satisfaction_rating, r.training_quality_rating,
      r.days_to_resolution ?? '', r.tickets_first_week ?? '',
      r.avg_ticket_resolution_hours ?? '', ws != null ? Math.round(ws * 100) / 100 : '',
      r.overall_rating, r.comments,
      r.k2_opened_date ?? '', r.k2_approval_date ?? '',
      yesNo(r.k2_opened_on_time), yesNo(r.permissions_on_time), r.admin_note ?? '',
      yesNo(r.equipment_given_on_arrival), yesNo(r.permissions_given_on_arrival),
    ]);
    row.height = 20;
    row.eachCell((cell, colNumber) => {
      cell.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
      cell.alignment = { vertical: 'middle', horizontal: colNumber >= 5 && colNumber <= 13 ? 'center' : 'right', wrapText: colNumber === 14 || colNumber === 19 };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } };
      if (colNumber === 12 || colNumber === 13) {
        const v = cell.value;
        if (typeof v === 'number' && v <= 2) cell.font = { color: { argb: 'FF5C1716' }, bold: true };
        if (typeof v === 'number' && v >= 4) cell.font = { color: { argb: 'FF2F6FA8' }, bold: true };
      }
    });
  });

  rawSheet.columns = [
    { width: 14 }, { width: 20 }, { width: 20 }, { width: 16 },
    { width: 24 }, { width: 20 }, { width: 20 }, { width: 18 },
    { width: 22 }, { width: 18 }, { width: 16 },
    { width: 16 }, { width: 18 }, { width: 36 },
    { width: 16 }, { width: 22 },
    { width: 14 }, { width: 20 }, { width: 36 },
    { width: 18 }, { width: 26 },
  ];
  rawSheet.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: rawHeader.length } };

  // ===== גיליון 2: ניתוח מרוכז =====
  const n = rows.length;
  const summarySheet = workbook.addWorksheet('ניתוח מרוכז', {
    views: [{ rightToLeft: true }],
  });

  summarySheet.mergeCells(1, 1, 1, 2);
  const sTitle = summarySheet.getCell(1, 1);
  sTitle.value = 'ניתוח מרוכז - משוב קליטה';
  sTitle.font = { size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  sTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  sTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } };
  summarySheet.getRow(1).height = 30;

  const metrics = [
    ['מספר עובדים שנקלטו (עם נתונים)', n],
    ['ציון משוקלל ממוצע (1-5)', avg(rows.map((r) => weightedScore(r)).filter((v) => v != null))],
    ['ממוצע - שביעות רצון ממועד קבלת הרשאות (1-5)', avg(rows.map((r) => r.permissions_timing_rating))],
    ['ממוצע - שביעות רצון ממענה התמיכה (1-5)', avg(rows.map((r) => r.support_response_rating))],
    ['ממוצע - שביעות רצון מקבלת ציוד פיזי (1-5)', avg(rows.map((r) => r.equipment_satisfaction_rating))],
    ['ממוצע - איכות ההדרכה (1-5)', avg(rows.map((r) => r.training_quality_rating))],
    ['ממוצע ימים מפתיחת K2 עד משתמש תקין', avg(rows.map((r) => r.days_to_resolution).filter((v) => v != null))],
    ['ממוצע מספר פניות למוקד לאחר יום הקליטה', avg(rows.map((r) => r.tickets_first_week).filter((v) => v != null))],
    ['זמן ממוצע לפתרון פניה (שעות)', avg(rows.map((r) => r.avg_ticket_resolution_hours).filter((v) => v != null))],
    ['דירוג ממוצע לחוויית הקליטה (1-5)', avg(rows.map((r) => r.overall_rating))],
  ];

  summarySheet.addRow([]);
  metrics.forEach(([label, value], i) => {
    const row = summarySheet.addRow([label, value == null ? '—' : Math.round(value * 100) / 100]);
    row.height = 22;
    row.getCell(1).font = { color: { argb: INK } };
    row.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };
    row.getCell(2).font = { bold: true, color: { argb: 'FF5C1716' } };
    row.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
    row.eachCell((cell) => {
      cell.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } };
    });
  });

  summarySheet.columns = [{ width: 42 }, { width: 16 }];

  summarySheet.addRow([]);
  const weightsTitleRow = summarySheet.addRow(['משקלים שנעשה בהם שימוש בציון המשוקלל']);
  weightsTitleRow.getCell(1).font = { bold: true, color: { argb: INK } };
  weightsTitleRow.getCell(1).alignment = { horizontal: 'right' };

  const weightLabels = {
    permissions_timing_rating: 'שביעות רצון ממועד קבלת הרשאות',
    support_response_rating: 'שביעות רצון ממענה תמיכה',
    equipment_satisfaction_rating: 'שביעות רצון מקבלת ציוד פיזי',
    training_quality_rating: 'איכות ההדרכה',
  };
  Object.entries(WEIGHTS).forEach(([key, weight]) => {
    const wRow = summarySheet.addRow([weightLabels[key], `${Math.round(weight * 100)}%`]);
    wRow.getCell(1).alignment = { horizontal: 'right' };
    wRow.getCell(2).alignment = { horizontal: 'center' };
    wRow.getCell(2).font = { color: { argb: 'FF6E6862' } };
  });

  // גופן Calibri קבוע לכל התאים (גם לעברית — אחרת אקסל עלול להחליף לגופן אחר)
  [rawSheet, summarySheet].forEach(applyCalibri);

  const dateStr = new Date().toISOString().slice(0, 10);
  workbook.xlsx.writeBuffer().then((buffer) => {
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `סיכום_משוב_קליטה_${dateStr}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });
}
