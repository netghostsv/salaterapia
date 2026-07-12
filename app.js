// --- MODELOS DE DATOS INICIALES (Local Storage fallback) ---
const DEFAULT_PATIENTS = [
    { id: "p1", nombre: "Juan Pérez", tarifa_terapia: 3, inscrito_cena: true, activo: true, fecha_registro: new Date().toISOString() },
    { id: "p2", nombre: "María Gómez", tarifa_terapia: 4, inscrito_cena: false, activo: true, fecha_registro: new Date().toISOString() },
    { id: "p3", nombre: "Carlos López", tarifa_terapia: 5, inscrito_cena: true, activo: true, fecha_registro: new Date().toISOString() },
    { id: "p4", nombre: "Ana Martínez", tarifa_terapia: 4, inscrito_cena: true, activo: true, fecha_registro: new Date().toISOString() }
];

// --- VARIABLES DE ESTADO ---
let state = {
    patients: [],
    attendance: {}, // { 'YYYY-MM-DD': { patientId: { asistio: true, monto: 3 } } }
    dinnerPayments: {}, // { 'YYYY-Www': { patientId: { pagado: true, monto: 5, fecha_pago: '...' } } }
    closures: { daily: {}, weekly: {} } // daily: { 'YYYY-MM-DD': { total_terapia, total_cena, cerrado: true } }
};

let currentHistoryView = 'daily';

// --- INICIALIZACIÓN ---
document.addEventListener("DOMContentLoaded", () => {
    loadState();
    initWeeklyDinnerForCurrentWeek();
    updateDateLabels();
    switchView('dashboard');
    setupWeeklyResetListener();
});

// --- CARGA Y GUARDADO DE ESTADO ---
function loadState() {
    const patients = localStorage.getItem("patients");
    const attendance = localStorage.getItem("attendance");
    const dinnerPayments = localStorage.getItem("dinnerPayments");
    const closures = localStorage.getItem("closures");

    if (patients) {
        state.patients = JSON.parse(patients);
    } else {
        state.patients = DEFAULT_PATIENTS;
        savePatients();
    }

    state.attendance = attendance ? JSON.parse(attendance) : {};
    state.dinnerPayments = dinnerPayments ? JSON.parse(dinnerPayments) : {};
    state.closures = closures ? JSON.parse(closures) : { daily: {}, weekly: {} };
}

function savePatients() {
    localStorage.setItem("patients", JSON.stringify(state.patients));
}

function saveAttendance() {
    localStorage.setItem("attendance", JSON.stringify(state.attendance));
}

function saveDinnerPayments() {
    localStorage.setItem("dinnerPayments", JSON.stringify(state.dinnerPayments));
}

function saveClosures() {
    localStorage.setItem("closures", JSON.stringify(state.closures));
}

// --- FECHAS Y UTILERÍAS ---
function getTodayDateString() {
    const now = new Date();
    const offset = now.getTimezoneOffset();
    const localNow = new Date(now.getTime() - (offset * 60 * 1000));
    return localNow.toISOString().split('T')[0];
}

function getWeekOfYearString(dateInput = new Date()) {
    const d = new Date(dateInput);
    d.setHours(0, 0, 0, 0);
    // Jueves de la semana en curso determina el año
    d.setDate(d.getDate() + 4 - (d.getDay() || 7));
    const yearStart = new Date(d.getFullYear(), 0, 1);
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function formatCurrency(value) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

function updateDateLabels() {
    const options = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    const dateStr = new Date().toLocaleDateString('es-ES', options);
    document.getElementById("current-date-label").innerText = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
    
    // Label de la pestaña cenas
    const currentWeekStr = getWeekOfYearString();
    document.getElementById("dinner-week-label").innerText = `Semana Actual: ${currentWeekStr}`;
}

// --- GESTIÓN DE PESTAÑAS (VIEW SWITCHER) ---
function switchView(viewName) {
    // Esconder todas las vistas
    const views = document.querySelectorAll(".app-view");
    views.forEach(v => v.classList.remove("active"));
    
    // Quitar active de nav
    const navItems = document.querySelectorAll(".nav-item");
    navItems.forEach(n => n.classList.remove("active"));

    // Activar vista y nav item
    const targetView = document.getElementById(`view-${viewName}`);
    if (targetView) targetView.classList.add("active");

    const targetNav = document.getElementById(`nav-${viewName}`);
    if (targetNav) targetNav.classList.add("active");

    // Ejecutar lógica de renderizado específica de la vista
    if (viewName === 'dashboard') {
        renderDashboard();
    } else if (viewName === 'attendance') {
        renderAttendanceList();
    } else if (viewName === 'dinner') {
        initWeeklyDinnerForCurrentWeek();
        renderDinnerList();
    } else if (viewName === 'patients') {
        renderPatientsList();
    } else if (viewName === 'history') {
        renderHistory();
    }
}

// --- LÓGICA DE CONTROL DIARIO (ASISTENCIA) ---
function isDailyBoxClosed(dateStr = getTodayDateString()) {
    return state.closures.daily[dateStr] && state.closures.daily[dateStr].cerrado;
}

function renderAttendanceList() {
    const dateStr = getTodayDateString();
    const closed = isDailyBoxClosed(dateStr);
    
    const badge = document.getElementById("daily-status-badge");
    const btnClose = document.getElementById("btn-close-daily-box");
    
    if (closed) {
        badge.innerText = "Cerrado";
        badge.className = "status-badge status-closed";
        btnClose.disabled = true;
        btnClose.innerText = "🔒 Caja Diaria Cerrada";
    } else {
        badge.innerText = "Abierto";
        badge.className = "status-badge status-open";
        btnClose.disabled = false;
        btnClose.innerText = "🔒 Cerrar Caja Diaria";
    }

    const searchQuery = document.getElementById("search-attendance").value.toLowerCase();
    const container = document.getElementById("attendance-list");
    container.innerHTML = "";

    // Asegurar estructura para el día
    if (!state.attendance[dateStr]) {
        state.attendance[dateStr] = {};
    }

    const activePatients = state.patients.filter(p => p.activo && p.nombre.toLowerCase().includes(searchQuery));
    
    if (activePatients.length === 0) {
        container.innerHTML = `<div class="item-card"><p style="color: var(--text-muted); text-align: center; width: 100%;">No hay pacientes que coincidan.</p></div>`;
        updateAttendanceMetrics();
        return;
    }

    activePatients.forEach(patient => {
        const attendanceRecord = state.attendance[dateStr][patient.id];
        const asistio = attendanceRecord ? attendanceRecord.asistio : false;

        const card = document.createElement("div");
        card.className = "item-card";
        
        card.innerHTML = `
            <div class="item-main">
                <span class="item-name">${patient.nombre}</span>
                <div class="item-subtext">
                    <span class="badge badge-fee">Tarifa: $${patient.tarifa_terapia}</span>
                    ${patient.inscrito_cena ? '<span class="badge badge-dinner">Cena</span>' : ''}
                </div>
            </div>
            <label class="switch">
                <input type="checkbox" 
                       id="att-chk-${patient.id}" 
                       ${asistio ? "checked" : ""} 
                       ${closed ? "disabled" : ""} 
                       onchange="toggleAttendance('${patient.id}', this.checked)">
                <span class="slider"></span>
            </label>
        `;
        container.appendChild(card);
    });

    updateAttendanceMetrics();
}

function toggleAttendance(patientId, checked) {
    const dateStr = getTodayDateString();
    
    if (isDailyBoxClosed(dateStr)) {
        alert("La caja diaria ya está cerrada. No se pueden modificar las asistencias.");
        renderAttendanceList();
        return;
    }

    const patient = state.patients.find(p => p.id === patientId);
    if (!patient) return;

    if (!state.attendance[dateStr]) {
        state.attendance[dateStr] = {};
    }

    if (checked) {
        state.attendance[dateStr][patientId] = {
            asistio: true,
            monto: parseFloat(patient.tarifa_terapia)
        };
    } else {
        delete state.attendance[dateStr][patientId];
    }

    saveAttendance();
    updateAttendanceMetrics();
}

function updateAttendanceMetrics() {
    const dateStr = getTodayDateString();
    const dayAttendance = state.attendance[dateStr] || {};
    const activePatients = state.patients.filter(p => p.activo);
    
    let totalMonto = 0;
    let asistenciasCount = 0;

    Object.keys(dayAttendance).forEach(pid => {
        if (dayAttendance[pid].asistio) {
            totalMonto += dayAttendance[pid].monto;
            asistenciasCount++;
        }
    });

    document.getElementById("attendance-total-monto").innerText = formatCurrency(totalMonto);
    document.getElementById("attendance-ratio").innerText = `${asistenciasCount} / ${activePatients.length}`;
}

function closeDailyCashBox() {
    const dateStr = getTodayDateString();
    if (isDailyBoxClosed(dateStr)) {
        alert("La caja de hoy ya está cerrada.");
        return;
    }

    // Calcular montos de terapia
    const dayAttendance = state.attendance[dateStr] || {};
    let totalTerapia = 0;
    Object.keys(dayAttendance).forEach(pid => {
        if (dayAttendance[pid].asistio) {
            totalTerapia += dayAttendance[pid].monto;
        }
    });

    // Calcular montos de cena recaudados HOY
    let totalCenaHoy = 0;
    const currentWeekStr = getWeekOfYearString();
    const weekCenas = state.dinnerPayments[currentWeekStr] || {};
    Object.keys(weekCenas).forEach(pid => {
        // Si el pago se realizó hoy
        const payment = weekCenas[pid];
        if (payment.pagado && payment.fecha_pago && payment.fecha_pago.startsWith(dateStr)) {
            totalCenaHoy += payment.monto;
        }
    });

    const totalDia = totalTerapia + totalCenaHoy;

    const confirmacion = confirm(`¿Estás seguro de cerrar la caja para el día de hoy?\n\nResumen:\n• Recaudado Terapias: ${formatCurrency(totalTerapia)}\n• Recaudado Cenas Hoy: ${formatCurrency(totalCenaHoy)}\n• Total Caja Hoy: ${formatCurrency(totalDia)}\n\nUna vez cerrada, no podrás modificar los registros de asistencia de hoy.`);
    
    if (confirmacion) {
        state.closures.daily[dateStr] = {
            total_terapia: totalTerapia,
            total_cena_cobrado: totalCenaHoy,
            total_dia: totalDia,
            cerrado: true,
            fecha_cierre: new Date().toISOString()
        };
        saveClosures();
        renderAttendanceList();
        alert("Caja diaria cerrada con éxito.");
    }
}


// --- LÓGICA DE CONTROL SEMANAL (CENAS) ---
function initWeeklyDinnerForCurrentWeek() {
    const weekStr = getWeekOfYearString();
    
    if (!state.dinnerPayments[weekStr]) {
        state.dinnerPayments[weekStr] = {};
    }

    // Inicializar a todos los pacientes inscritos a cena y activos
    state.patients.forEach(patient => {
        if (patient.activo && patient.inscrito_cena) {
            if (!state.dinnerPayments[weekStr][patient.id]) {
                state.dinnerPayments[weekStr][patient.id] = {
                    pagado: false,
                    monto: 0,
                    fecha_pago: null
                };
            }
        }
    });
    
    saveDinnerPayments();
}

function isWeeklyBoxClosed(weekStr = getWeekOfYearString()) {
    return state.closures.weekly[weekStr] && state.closures.weekly[weekStr].cerrado;
}

function renderDinnerList() {
    const weekStr = getWeekOfYearString();
    const closed = isWeeklyBoxClosed(weekStr);
    
    const badge = document.getElementById("dinner-closure-badge");
    const btnClose = document.getElementById("btn-close-weekly-box");
    
    if (closed) {
        badge.innerText = "Cerrada";
        badge.className = "badge status-closed";
        btnClose.disabled = true;
        btnClose.innerText = "🔒 Caja Semanal Cerrada";
    } else {
        badge.innerText = "Abierta";
        badge.className = "badge status-open";
        btnClose.disabled = false;
        btnClose.innerText = "🔒 Cerrar Caja Semanal (Cenas)";
    }

    const pendingContainer = document.getElementById("dinner-pending-list");
    const paidContainer = document.getElementById("dinner-paid-list");
    
    pendingContainer.innerHTML = "";
    paidContainer.innerHTML = "";

    const weekCenas = state.dinnerPayments[weekStr] || {};
    let totalCenas = 0;
    let pendingCount = 0;
    let paidCount = 0;

    // Solo pacientes activos e inscritos en cena
    const dinnerPatients = state.patients.filter(p => p.activo && p.inscrito_cena);

    dinnerPatients.forEach(patient => {
        const paymentRecord = weekCenas[patient.id] || { pagado: false, monto: 0, fecha_pago: null };
        
        const card = document.createElement("div");
        card.className = "item-card";

        if (paymentRecord.pagado) {
            totalCenas += 5.00;
            paidCount++;
            
            const localPaymentDate = paymentRecord.fecha_pago 
                ? new Date(paymentRecord.fecha_pago).toLocaleDateString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
                : 'Recientemente';

            card.innerHTML = `
                <div class="item-main">
                    <span class="item-name">${patient.nombre}</span>
                    <div class="item-subtext">
                        <span class="badge" style="background-color: var(--success-light); color: var(--success);">Pagado: $5.00</span>
                        <span>${localPaymentDate}</span>
                    </div>
                </div>
                <span style="font-size: 20px;">✅</span>
            `;
            paidContainer.appendChild(card);
        } else {
            pendingCount++;
            card.innerHTML = `
                <div class="item-main">
                    <span class="item-name">${patient.nombre}</span>
                    <div class="item-subtext">
                        <span class="badge" style="background-color: var(--warning-light); color: var(--warning);">Pendiente: $5.00</span>
                    </div>
                </div>
                <button class="btn btn-primary" 
                        style="padding: 6px 12px; font-size: 11px;" 
                        ${closed ? "disabled" : ""}
                        onclick="payDinner('${patient.id}')">
                    Pagar $5
                </button>
            `;
            pendingContainer.appendChild(card);
        }
    });

    if (pendingCount === 0) {
        pendingContainer.innerHTML = `<p style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 10px;">¡No hay cenas pendientes de pago!</p>`;
    }
    if (paidCount === 0) {
        paidContainer.innerHTML = `<p style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 10px;">Aún no hay cobros registrados esta semana.</p>`;
    }

    document.getElementById("count-pending-dinner").innerText = pendingCount;
    document.getElementById("count-paid-dinner").innerText = paidCount;
    document.getElementById("dinner-total-monto").innerText = formatCurrency(totalCenas);
}

function payDinner(patientId) {
    const weekStr = getWeekOfYearString();
    
    if (isWeeklyBoxClosed(weekStr)) {
        alert("La caja semanal ya está cerrada. No se pueden registrar más pagos de cenas.");
        return;
    }

    // El pago se asigna al día de hoy para que sume a la caja del día correspondiente
    if (!state.dinnerPayments[weekStr]) {
        state.dinnerPayments[weekStr] = {};
    }

    state.dinnerPayments[weekStr][patientId] = {
        pagado: true,
        monto: 5.00,
        fecha_pago: new Date().toISOString()
    };

    saveDinnerPayments();
    
    // Si la caja diaria de hoy ya estuviese cerrada (caso atípico pero posible), advertir
    if (isDailyBoxClosed()) {
        alert("¡Advertencia! La caja de hoy ya se encuentra cerrada. Este pago se consolidará en el reporte semanal de cenas, pero no afectará a la caja diaria ya cerrada.");
    }

    renderDinnerList();
}

function closeWeeklyCashBox() {
    const weekStr = getWeekOfYearString();
    if (isWeeklyBoxClosed(weekStr)) {
        alert("La caja semanal ya está cerrada.");
        return;
    }

    // Calcular cenas recaudadas esta semana
    const weekCenas = state.dinnerPayments[weekStr] || {};
    let totalCenas = 0;
    Object.keys(weekCenas).forEach(pid => {
        if (weekCenas[pid].pagado) {
            totalCenas += 5.00;
        }
    });

    const confirmacion = confirm(`¿Estás seguro de cerrar el control semanal de cenas?\n\nResumen de Semana:\n• Cenas Recaudadas: ${formatCurrency(totalCenas)}\n\nUna vez cerrado, no se podrán registrar nuevos cobros de cena para esta semana.`);
    
    if (confirmacion) {
        state.closures.weekly[weekStr] = {
            total_cena: totalCenas,
            cerrado: true,
            fecha_cierre: new Date().toISOString()
        };
        saveClosures();
        renderDinnerList();
        alert("Caja semanal de cenas cerrada con éxito.");
    }
}

// --- LÓGICA DE GESTIÓN DE PACIENTES (CRUD) ---
function renderPatientsList() {
    const searchQuery = document.getElementById("search-patients").value.toLowerCase();
    const container = document.getElementById("patients-list");
    container.innerHTML = "";

    const filtered = state.patients.filter(p => p.activo && p.nombre.toLowerCase().includes(searchQuery));

    if (filtered.length === 0) {
        container.innerHTML = `<div class="item-card"><p style="color: var(--text-muted); text-align: center; width: 100%;">No hay pacientes registrados.</p></div>`;
        return;
    }

    filtered.forEach(patient => {
        const card = document.createElement("div");
        card.className = "item-card";

        card.innerHTML = `
            <div class="item-main">
                <span class="item-name">${patient.nombre}</span>
                <div class="item-subtext">
                    <span class="badge badge-fee">Terapia: $${patient.tarifa_terapia}/día</span>
                    ${patient.inscrito_cena ? '<span class="badge badge-dinner">Cena Activa</span>' : '<span class="badge" style="background-color: var(--border-color); color: var(--text-muted);">Sin Cena</span>'}
                </div>
            </div>
            <div style="display: flex; gap: 8px;">
                <button class="btn btn-secondary" style="padding: 8px 12px; font-size: 11px;" onclick="openPatientModal('${patient.id}')">✏️ Editar</button>
                <button class="btn" style="padding: 8px 12px; font-size: 11px; background-color: var(--danger-light); color: var(--danger);" onclick="deletePatient('${patient.id}')">🗑️</button>
            </div>
        `;
        container.appendChild(card);
    });
}

function openPatientModal(id = null) {
    const modal = document.getElementById("patient-modal");
    const form = document.getElementById("patient-form");
    const modalTitle = document.getElementById("modal-title");

    form.reset();
    document.getElementById("patient-id").value = "";

    if (id) {
        modalTitle.innerText = "Editar Paciente";
        const patient = state.patients.find(p => p.id === id);
        if (patient) {
            document.getElementById("patient-id").value = patient.id;
            document.getElementById("patient-name").value = patient.nombre;
            document.querySelector(`input[name="patient-fee"][value="${patient.tarifa_terapia}"]`).checked = true;
            document.getElementById("patient-dinner").checked = patient.inscrito_cena;
        }
    } else {
        modalTitle.innerText = "Nuevo Paciente";
    }

    modal.classList.add("active");
}

function closePatientModal() {
    const modal = document.getElementById("patient-modal");
    modal.classList.remove("active");
}

function savePatient(event) {
    event.preventDefault();

    const id = document.getElementById("patient-id").value;
    const nombre = document.getElementById("patient-name").value.trim();
    const tarifa_terapia = parseInt(document.querySelector('input[name="patient-fee"]:checked').value);
    const inscrito_cena = document.getElementById("patient-dinner").checked;

    if (!nombre) return;

    if (id) {
        // Modo Edición
        const patientIndex = state.patients.findIndex(p => p.id === id);
        if (patientIndex > -1) {
            const wasInscritoCena = state.patients[patientIndex].inscrito_cena;
            state.patients[patientIndex].nombre = nombre;
            state.patients[patientIndex].tarifa_terapia = tarifa_terapia;
            state.patients[patientIndex].inscrito_cena = inscrito_cena;
            
            // Si antes no tenía cena y ahora sí, sincronizar cena semanal
            if (!wasInscritoCena && inscrito_cena) {
                initWeeklyDinnerForCurrentWeek();
            }
        }
    } else {
        // Modo Creación
        const newPatient = {
            id: 'p_' + Date.now(),
            nombre,
            tarifa_terapia,
            inscrito_cena,
            activo: true,
            fecha_registro: new Date().toISOString()
        };
        state.patients.push(newPatient);
        if (inscrito_cena) {
            initWeeklyDinnerForCurrentWeek();
        }
    }

    savePatients();
    closePatientModal();
    renderPatientsList();
}

function deletePatient(id) {
    if (confirm("¿Estás seguro de eliminar a este paciente? Esto no borrará sus históricos de cobro anteriores.")) {
        const patientIndex = state.patients.findIndex(p => p.id === id);
        if (patientIndex > -1) {
            // Soft delete: se inactiva para no alterar asistencias históricas
            state.patients[patientIndex].activo = false;
            savePatients();
            renderPatientsList();
        }
    }
}

// --- RENDERING DEL DASHBOARD ---
function renderDashboard() {
    const today = getTodayDateString();
    const currentWeek = getWeekOfYearString();
    
    // Total recaudado hoy: Terapias que asistieron hoy + Cenas pagadas hoy
    const attendanceToday = state.attendance[today] || {};
    let totalTerapiaHoy = 0;
    let asistieronHoy = 0;
    
    Object.keys(attendanceToday).forEach(pid => {
        if (attendanceToday[pid].asistio) {
            totalTerapiaHoy += attendanceToday[pid].monto;
            asistieronHoy++;
        }
    });

    let totalCenaHoy = 0;
    const weekCenas = state.dinnerPayments[currentWeek] || {};
    Object.keys(weekCenas).forEach(pid => {
        const payment = weekCenas[pid];
        if (payment.pagado && payment.fecha_pago && payment.fecha_pago.startsWith(today)) {
            totalCenaHoy += payment.monto;
        }
    });

    const activePatientsCount = state.patients.filter(p => p.activo).length;

    // Calcular cenas pendientes esta semana
    let cenasPendientes = 0;
    const cenaPatients = state.patients.filter(p => p.activo && p.inscrito_cena);
    cenaPatients.forEach(p => {
        const payment = weekCenas[p.id];
        if (!payment || !payment.pagado) {
            cenasPendientes++;
        }
    });

    document.getElementById("dash-recaudado-hoy").innerText = formatCurrency(totalTerapiaHoy + totalCenaHoy);
    document.getElementById("dash-asistencia-hoy").innerText = `${asistieronHoy} / ${activePatientsCount}`;
    document.getElementById("dash-cenas-pendientes").innerText = cenasPendientes;
}

// --- HISTORIAL / REPORTES ---
function toggleHistoryView(type) {
    currentHistoryView = type;
    document.getElementById("btn-hist-daily").className = type === 'daily' ? 'toggle-tab active' : 'toggle-tab';
    document.getElementById("btn-hist-weekly").className = type === 'weekly' ? 'toggle-tab active' : 'toggle-tab';
    renderHistory();
}

function renderHistory() {
    const container = document.getElementById("history-list");
    container.innerHTML = "";

    if (currentHistoryView === 'daily') {
        const dailyClosures = Object.keys(state.closures.daily).sort().reverse();
        
        if (dailyClosures.length === 0) {
            container.innerHTML = `<div class="item-card"><p style="color: var(--text-muted); text-align: center; width: 100%;">No hay cierres de caja diarios registrados.</p></div>`;
            return;
        }

        dailyClosures.forEach(date => {
            const closure = state.closures.daily[date];
            const dateObj = new Date(date + "T00:00:00");
            const dateStrFormatted = dateObj.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

            const card = document.createElement("div");
            card.className = "history-item";
            card.innerHTML = `
                <div class="history-item-header">
                    <span>📅 ${dateStrFormatted}</span>
                    <span class="history-item-total">${formatCurrency(closure.total_dia)}</span>
                </div>
                <div class="history-item-body">
                    <span>Terapias: ${formatCurrency(closure.total_terapia)}</span>
                    <span>Cenas Recaudadas: ${formatCurrency(closure.total_cena_cobrado)}</span>
                </div>
                <div style="font-size: 9px; color: var(--text-muted); text-align: right;">Cerrado el: ${new Date(closure.fecha_cierre).toLocaleString()}</div>
            `;
            container.appendChild(card);
        });
    } else {
        const weeklyClosures = Object.keys(state.closures.weekly).sort().reverse();

        if (weeklyClosures.length === 0) {
            container.innerHTML = `<div class="item-card"><p style="color: var(--text-muted); text-align: center; width: 100%;">No hay cierres de caja semanales registrados.</p></div>`;
            return;
        }

        weeklyClosures.forEach(week => {
            const closure = state.closures.weekly[week];
            
            const card = document.createElement("div");
            card.className = "history-item";
            card.innerHTML = `
                <div class="history-item-header">
                    <span>🗓️ ${week}</span>
                    <span class="history-item-total">${formatCurrency(closure.total_cena)}</span>
                </div>
                <div class="history-item-body">
                    <span>Recaudación Cenas: ${formatCurrency(closure.total_cena)}</span>
                </div>
                <div style="font-size: 9px; color: var(--text-muted); text-align: right;">Cerrado el: ${new Date(closure.fecha_cierre).toLocaleString()}</div>
            `;
            container.appendChild(card);
        });
    }
}

// --- ESCUCHA DE CAMBIO DE SEMANA (RESET DE CENAS AUTOMÁTICO EN SEGUNDO PLANO) ---
function setupWeeklyResetListener() {
    // Al abrir o volver al foco, inicializar/comprobar la semana actual
    window.addEventListener("focus", () => {
        initWeeklyDinnerForCurrentWeek();
        if (document.getElementById("view-dinner").classList.contains("active")) {
            renderDinnerList();
        }
        updateDateLabels();
    });
}
