// --- Supabase client (global `supabase` object comes from the CDN script) ---
const sb = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);

const DEPARTMENTS = [
  'אולם איילון', 'אולם אשדוד', 'אולם באר שבע', 'אולם הרצליה',
  'אולם חיפה', 'אולם ירושלים', 'אולם כפר סבא', 'אולם מסירה ראם',
  'אולם נצרת', 'אולם נתניה', 'אולם פתח תקווה', 'אולם ראשון לציון',
  'הנהלה', 'כספים, רכש, משפטים ואחזקה', 'מוצר',
  'מוקד מכירות ומוקד AFTERSALE', 'מסחריות ואוטובוסים', 'מערכות מידע',
  'משאבי אנוש', 'פארק מסירה ראם', 'צי רכב', 'שיווק',
  'שירות לוגיסטי וחלפים', 'אחר',
];

const RATING_QUESTIONS = [
  { key: 'equipment_satisfaction_rating', label: 'מה שביעות רצונך מחוויית קבלת הציוד הפיזי של העובד (עמדת עבודה הכוללת מסך, מקלדת, עכבר, מחשב וטלפון קווי)?' },
  { key: 'permissions_timing_rating', label: 'מה שביעות רצונך ממועד קבלת ההרשאות הנדרשות לתפקידו של העובד (האם הן היו זמינות עבורו ביום כניסתו לתפקיד)?' },
  { key: 'training_quality_rating', label: 'מה שביעות רצונך מההדרכה שהעובד קיבל על הכלים והמערכות המרכזיים לצרכי עבודתו?' },
  { key: 'support_response_rating', label: 'מה שביעות רצונך ממהירות הטיפול ומאיכות המענה של המוקד, במקרה שהעובד נתקל בקושי טכני או צורך בהרשאה נוספת?' },
];

// שאלות כן/לא בנתוני טיפול
const ARRIVAL_QUESTIONS = [
  { key: 'equipment_given_on_arrival', label: 'ציוד ניתן ביום ההגעה' },
  { key: 'permissions_given_on_arrival', label: 'הרשאות שבוקשו ניתנו ביום ההגעה' },
];

const state = {
  onboarding_date: new Date().toISOString().slice(0, 10),
  manager_name: '',
  employee_name: '',
  department: DEPARTMENTS[0],
  equipment_satisfaction_rating: 3,
  permissions_timing_rating: 3,
  training_quality_rating: 3,
  support_response_rating: 3,
  equipment_given_on_arrival: null,
  permissions_given_on_arrival: null,
  k2_opened_date: null,
  k2_approval_date: null,
  days_to_resolution: null,
  tickets_first_week: null,
  avg_ticket_resolution_hours: null,
  overall_rating: 4,
  comments: '',
};

const app = document.getElementById('app');


function renderSplash() {
  app.innerHTML = `
    <div class="splash-hero splash-hero-photo fade-in">
      <div class="splash-overlay"></div>
      <div class="splash-content">
        <div class="splash-eyebrow">ONBOARDING FEEDBACK</div>
        <div class="splash-tagline">BUILD YOUR DREAM</div>
        <div class="splash-info-box">
          <p>לפני שממשיכים בעבודה השוטפת — כמה דקות שיעזרו לצוות ה-IT להבין איך עבר עליך תהליך הקליטה.</p>
        </div>
        <button type="button" class="splash-cta" id="start-btn">
          בואו נתחיל ←
        </button>
        <a href="admin.html" class="splash-admin-link">כניסת מנהל/ת ↗</a>
      </div>
    </div>
  `;
  document.getElementById('start-btn').addEventListener('click', () => {
    const hero = document.querySelector('.splash-hero-photo');
    hero.classList.add('fade-out');
    setTimeout(() => {
      app.innerHTML = `
        <div class="byd-loading">
          <img src="logo.png" class="byd-loading-logo" alt="logo" />
        </div>
      `;
      setTimeout(() => renderForm('', false), 1500);
    }, 320);
  });
}

function renderForm(errorMsg, sending) {
  app.innerHTML = `
    <div class="fade-in">
    <div class="eyebrow">IT · ONBOARDING FEEDBACK</div>
    <h1>משוב קליטת עובד/ת</h1>
    <p class="sub">כמה דקות שיעזרו לנו לחדד את התהליך. התשובות מגיעות ישירות לצוות ה-IT.</p>

    <form class="card" id="feedback-form">
      <div class="section">
        <p class="section-title">פרטים בסיסיים</p>
        <div class="row3">
          <div class="field">
            <label>שם המנהל/ת</label>
            <input required id="f-manager-name" value="${escapeHtml(state.manager_name)}" placeholder="לדוגמה: דנה כהן" />
          </div>
          <div class="field">
            <label>שם העובד/ת</label>
            <input required id="f-name" value="${escapeHtml(state.employee_name)}" placeholder="לדוגמה: נויה קרואני" />
          </div>
          <div class="field">
            <label>יחידה עסקית</label>
            <select id="f-dept">
              ${DEPARTMENTS.map((d) => `<option value="${d}" ${d === state.department ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field" style="max-width:220px">
          <label>תאריך קליטה</label>
          <input type="date" required id="f-date" value="${state.onboarding_date}" />
        </div>
      </div>

      <div class="section">
        <p class="section-title">דרג/דרגי את תהליך קליטת העובד</p>
        ${RATING_QUESTIONS.map((q) => `
          <div class="yn-row">
            <span>${q.label}</span>
            <div class="rating-mini" data-key="${q.key}">
              ${[1,2,3,4,5].map((n) => `<button type="button" data-n="${n}" class="${state[q.key] === n ? 'active' : ''}">${n}</button>`).join('')}
            </div>
          </div>
        `).join('')}
      </div>

      <div class="section">
        <p class="section-title">נתוני טיפול (אם ידוע — לא חובה)</p>
        ${ARRIVAL_QUESTIONS.map((q) => `
          <div class="yn-row">
            <span>${q.label}</span>
            <div class="toggle" data-key="${q.key}">
              <button type="button" data-v="true" class="${state[q.key] === true ? 'active-yes' : ''}">כן</button>
              <button type="button" data-v="false" class="${state[q.key] === false ? 'active-no' : ''}">לא</button>
            </div>
          </div>
        `).join('')}
        <div class="row2">
          <div class="field">
            <label>תאריך פתיחת K2</label>
            <input type="date" id="f-k2-opened" value="${state.k2_opened_date ?? ''}" />
          </div>
          <div class="field">
            <label>תאריך אישור מנהל והעברת הרשאות ב-K2</label>
            <input type="date" id="f-k2-approval" value="${state.k2_approval_date ?? ''}" />
          </div>
        </div>
        <div class="row2">
          <div class="field">
            <label>ימים מפתיחת K2 עד משתמש תקין</label>
            <input type="number" min="0" id="f-days" value="${state.days_to_resolution ?? ''}" />
          </div>
          <div class="field">
            <label>מספר פניות למוקד לאחר יום הקליטה</label>
            <input type="number" min="0" id="f-tickets" value="${state.tickets_first_week ?? ''}" />
          </div>
        </div>
        <div class="field" style="max-width:260px">
          <label>זמן ממוצע לפתרון פניה (שעות)</label>
          <input type="number" min="0" step="0.5" id="f-hours" value="${state.avg_ticket_resolution_hours ?? ''}" />
        </div>
      </div>

      <div class="section">
        <p class="section-title">דירוג כללי לחוויית הקליטה</p>
        <div class="rating">
          ${[1,2,3,4,5].map((n) => `<button type="button" data-n="${n}" class="${state.overall_rating === n ? 'active' : ''}">${n}</button>`).join('')}
        </div>
        <p class="hint">1 = חוויה גרועה · 5 = חוויה מצוינת</p>
      </div>

      <div class="section">
        <p class="section-title">הערות והצעות לשיפור</p>
        <div class="field">
          <textarea id="f-comments" rows="2" placeholder="כל מה שיעזור לנו להשתפר…">${escapeHtml(state.comments)}</textarea>
        </div>
      </div>

      <div class="section">
        ${errorMsg ? `<p class="error-text">${errorMsg}</p>` : ''}
        <button type="submit" class="btn-primary" ${sending ? 'disabled' : ''}>${sending ? 'שולח…' : 'שליחת המשוב'}</button>
      </div>
    </form>
    ${renderAdminLink()}
    </div>
  `;

  document.getElementById('f-manager-name').addEventListener('input', (e) => { state.manager_name = e.target.value; });
  document.getElementById('f-name').addEventListener('input', (e) => { state.employee_name = e.target.value; });
  document.getElementById('f-dept').addEventListener('change', (e) => { state.department = e.target.value; });
  document.getElementById('f-date').addEventListener('change', (e) => { state.onboarding_date = e.target.value; });
  document.getElementById('f-days').addEventListener('input', (e) => { state.days_to_resolution = e.target.value === '' ? null : Number(e.target.value); });
  document.getElementById('f-tickets').addEventListener('input', (e) => { state.tickets_first_week = e.target.value === '' ? null : Number(e.target.value); });
  document.getElementById('f-hours').addEventListener('input', (e) => { state.avg_ticket_resolution_hours = e.target.value === '' ? null : Number(e.target.value); });
  document.getElementById('f-k2-opened').addEventListener('change', (e) => { state.k2_opened_date = e.target.value || null; });
  document.getElementById('f-k2-approval').addEventListener('change', (e) => { state.k2_approval_date = e.target.value || null; });
  document.getElementById('f-comments').addEventListener('input', (e) => { state.comments = e.target.value; });

  // כן/לא — לחיצה חוזרת על הבחירה מבטלת אותה
  document.querySelectorAll('.toggle[data-key]').forEach((group) => {
    const key = group.dataset.key;
    group.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.v === 'true';
        state[key] = state[key] === val ? null : val;
        group.querySelectorAll('button').forEach((b) => {
          const bVal = b.dataset.v === 'true';
          b.classList.toggle('active-yes', state[key] === true && bVal);
          b.classList.toggle('active-no', state[key] === false && !bVal);
        });
      });
    });
  });

  document.querySelectorAll('.rating-mini').forEach((group) => {
    const key = group.dataset.key;
    group.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state[key] = Number(btn.dataset.n);
        renderForm(errorMsg, sending);
      });
    });
  });

  document.querySelectorAll('.rating button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.overall_rating = Number(btn.dataset.n);
      renderForm(errorMsg, sending);
    });
  });

  document.getElementById('feedback-form').addEventListener('submit', handleSubmit);
}

function renderAdminLink() {
  return `
    <div style="text-align:center; margin-top:18px;">
      <a href="admin.html" style="color:#FFFFFF; font-size:12px; text-decoration:none; font-family:'IBM Plex Mono', monospace;">
        כניסת מנהל/ת ↗
      </a>
    </div>
  `;
}

function renderDone() {
  app.innerHTML = `
    <div class="card success-card fade-in">
      <div class="success-icon">✓</div>
      <h1 style="text-align:center">תודה, המשוב נקלט</h1>
      <p class="sub" style="text-align:center">התשובות שלך יעזרו לנו לשפר את תהליך הקליטה לעובדים הבאים.</p>
    </div>
  `;
}

async function handleSubmit(e) {
  e.preventDefault();
  if (!state.manager_name.trim() || !state.employee_name.trim()) {
    renderForm('נא למלא שם מנהל/ת ושם עובד/ת.', false);
    return;
  }
  if (state.k2_opened_date && state.k2_approval_date && state.k2_approval_date < state.k2_opened_date) {
    renderForm('תאריך האישור לא יכול להיות לפני תאריך פתיחת K2.', false);
    return;
  }
  renderForm('', true);
  const { error } = await sb.from('feedback_responses').insert([state]);
  if (error) {
    renderForm('השליחה נכשלה. נסה/י שוב בעוד רגע.', false);
    return;
  }
  renderDone();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

renderSplash();
