/* ============================================================
   GESTOR RUTINA 2026 · Monteflor · OTIV
   app.js — lógica de la aplicación
   Almacenamiento: Firebase Firestore (nube) en vez de localStorage
   Fotos: guardadas como documentos en Firestore (no en Drive)
   Permisos: roles admin / supervisor / técnico vía Firebase Auth
   ============================================================ */

let CONFIG = null;
let auth, db;
let currentUser = null;           // { uid, email, rol, aprobado }
let datos = [], auditoria = [], usuarios = [];
let unsubMantenimientos = null, unsubAuditoria = null, unsubUsuarios = null;
let editandoId = null, fotosAntesTemp = [], fotosDespuesTemp = [];
let chartZona, chartEstado;
let tabActiva = 'gestor';
let listenersActivos = false;

/* ====================== ARRANQUE ====================== */
window.addEventListener('load', async () => {
    try {
        await cargarConfig();
        initFirebase();
        vigilarConexion();
        initAuthListener();
    } catch (err) {
        console.error(err);
        mostrarErrorFatal('No se pudo inicializar la aplicación. Revisa firebase-config.js y config.json.');
    }
});

async function cargarConfig() {
    const res = await fetch('config.json');
    if (!res.ok) throw new Error('config.json no encontrado');
    CONFIG = await res.json();
    document.title = `🔧 ${CONFIG.app.nombre} • ${CONFIG.app.unidad} • ${CONFIG.app.subtitulo}`;
    document.getElementById('appNombre').textContent = CONFIG.app.nombre;
    document.getElementById('appUnidad').textContent = `${CONFIG.app.unidad} • ${CONFIG.app.subtitulo}`;
    // Poblar selects que dependen del catálogo
    llenarOpciones('filtroEtapa', CONFIG.etapas, true);
    llenarOpciones('etapa', CONFIG.etapas, false);
    llenarOpciones('filtroEstado', CONFIG.estados, true);
    llenarOpciones('estado', CONFIG.estados, false);
    llenarOpciones('filtroEficaz', CONFIG.eficazOpciones, true);
}

function llenarOpciones(idSelect, opciones, conTodos) {
    const el = document.getElementById(idSelect);
    if (!el) return;
    el.innerHTML = (conTodos ? '<option value="">Todas</option>' : '') +
        opciones.map(o => `<option value="${o}">${o}</option>`).join('');
}

function initFirebase() {
    if (typeof firebaseConfig === 'undefined') throw new Error('firebase-config.js no cargado');
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db = firebase.firestore();
    db.enablePersistence({ synchronizeTabs: true }).catch(err => {
        console.warn('Persistencia offline no disponible:', err.code);
    });
}

function mostrarErrorFatal(msg) {
    document.body.innerHTML = `<div class="min-h-screen flex items-center justify-center bg-slate-900 text-white p-6">
        <div class="max-w-md text-center space-y-4">
            <div class="text-5xl">⚠️</div>
            <h1 class="text-xl font-bold">No se pudo iniciar</h1>
            <p class="text-slate-400 text-sm">${msg}</p>
        </div></div>`;
}

/* ====================== CONEXIÓN / SINCRONIZACIÓN ====================== */
function vigilarConexion() {
    window.addEventListener('online', () => actualizarSyncStatus(navigator.onLine));
    window.addEventListener('offline', () => actualizarSyncStatus(navigator.onLine));
    actualizarSyncStatus(navigator.onLine);
}

function actualizarSyncStatus(online, sincronizando = false) {
    const dot = document.getElementById('syncDot');
    const label = document.getElementById('syncLabel');
    if (!dot || !label) return;
    if (sincronizando) {
        dot.className = 'sync-dot sync-syncing';
        label.textContent = 'Sincronizando…';
    } else if (online) {
        dot.className = 'sync-dot sync-online';
        label.textContent = 'En línea · Nube';
    } else {
        dot.className = 'sync-dot sync-offline';
        label.textContent = 'Sin conexión (modo local temporal)';
    }
}

/* ====================== AUTENTICACIÓN Y PERMISOS ====================== */
function initAuthListener() {
    auth.onAuthStateChanged(async user => {
        if (!user) {
            currentUser = null;
            detenerListeners();
            mostrarPantallaLogin();
            return;
        }
        const ref = db.collection('usuarios').doc(user.uid);
        const snap = await ref.get();
        if (!snap.exists) {
            await ref.set({
                email: user.email,
                rol: 'tecnico',
                aprobado: false,
                creado: firebase.firestore.FieldValue.serverTimestamp()
            });
        }
        ref.onSnapshot(d => {
            if (!d.exists) return;
            currentUser = { uid: user.uid, email: user.email, ...d.data() };
            if (currentUser.aprobado) {
                ocultarPantallasAuth();
                document.getElementById('userEmail').textContent = currentUser.email;
                pintarBadgeRol();
                aplicarPermisosUI();
                iniciarListeners();
            } else {
                mostrarPantallaEspera();
            }
        });
    });
}

function tienePermiso(accion) {
    if (!currentUser || !currentUser.aprobado || !CONFIG) return false;
    const rolCfg = CONFIG.roles[currentUser.rol];
    return !!(rolCfg && rolCfg.permisos.includes(accion));
}

function pintarBadgeRol() {
    const el = document.getElementById('userRolBadge');
    if (!el || !CONFIG) return;
    const etiqueta = CONFIG.roles[currentUser.rol]?.etiqueta || currentUser.rol;
    el.textContent = etiqueta;
    el.className = `badge-rol badge-${currentUser.rol}`;
}

function aplicarPermisosUI() {
    document.querySelectorAll('[data-permiso]').forEach(el => {
        const requerido = el.getAttribute('data-permiso');
        el.classList.toggle('hidden', !tienePermiso(requerido));
    });
    document.getElementById('navUsuarios').classList.toggle('hidden', !tienePermiso('usuarios'));
}

async function registrarUsuario(email, password) {
    await auth.createUserWithEmailAndPassword(email, password);
}
async function iniciarSesion(email, password) {
    await auth.signInWithEmailAndPassword(email, password);
}
function cerrarSesion() {
    detenerListeners();
    auth.signOut();
}

function mostrarPantallaLogin() {
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('waitApprovalScreen').classList.add('hidden');
    document.querySelector('.layout').classList.add('hidden');
}
function mostrarPantallaEspera() {
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('waitApprovalScreen').classList.remove('hidden');
    document.querySelector('.layout').classList.add('hidden');
}
function ocultarPantallasAuth() {
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('waitApprovalScreen').classList.add('hidden');
    document.querySelector('.layout').classList.remove('hidden');
}

function cambiarTabAuth(tab) {
    document.getElementById('authTabLogin').classList.toggle('active', tab === 'login');
    document.getElementById('authTabRegistro').classList.toggle('active', tab === 'registro');
    document.getElementById('formLogin').classList.toggle('hidden', tab !== 'login');
    document.getElementById('formRegistro').classList.toggle('hidden', tab !== 'registro');
}

async function submitLogin() {
    const email = document.getElementById('loginEmail').value.trim();
    const pass = document.getElementById('loginPass').value;
    if (!email || !pass) return showToast('Completa correo y contraseña', 'warning');
    try {
        await iniciarSesion(email, pass);
    } catch (err) {
        showToast(traducirErrorAuth(err), 'error');
    }
}

async function submitRegistro() {
    const email = document.getElementById('regEmail').value.trim();
    const pass = document.getElementById('regPass').value;
    const nombre = document.getElementById('regNombre').value.trim();
    if (!email || !pass || !nombre) return showToast('Completa todos los campos', 'warning');
    if (pass.length < 6) return showToast('La contraseña debe tener mínimo 6 caracteres', 'warning');
    try {
        await registrarUsuario(email, pass);
        const uid = auth.currentUser.uid;
        await db.collection('usuarios').doc(uid).set({
            email, nombre, rol: 'tecnico', aprobado: false,
            creado: firebase.firestore.FieldValue.serverTimestamp()
        });
        showToast('Cuenta creada. Espera la aprobación de un administrador.', 'success');
    } catch (err) {
        showToast(traducirErrorAuth(err), 'error');
    }
}

function traducirErrorAuth(err) {
    const map = {
        'auth/email-already-in-use': 'Ese correo ya está registrado',
        'auth/invalid-email': 'Correo inválido',
        'auth/weak-password': 'Contraseña muy débil',
        'auth/user-not-found': 'Usuario no encontrado',
        'auth/wrong-password': 'Contraseña incorrecta',
        'auth/invalid-credential': 'Credenciales inválidas'
    };
    return map[err.code] || 'Ocurrió un error. Intenta de nuevo.';
}

/* ====================== ESCUCHA EN TIEMPO REAL (NUBE) ====================== */
function iniciarListeners() {
    if (listenersActivos) return;
    listenersActivos = true;

    actualizarSyncStatus(navigator.onLine, true);
    unsubMantenimientos = db.collection('mantenimientos').orderBy('creado', 'desc')
        .onSnapshot(snap => {
            datos = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            actualizarTodo();
            actualizarSyncStatus(navigator.onLine);
        }, err => {
            console.error(err);
            showToast('Error de sincronización con la nube', 'error');
        });

    unsubAuditoria = db.collection('auditoria').orderBy('fecha', 'desc')
        .limit(CONFIG.auditoriaMaxRegistros)
        .onSnapshot(snap => {
            auditoria = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            if (tabActiva === 'auditoria') actualizarListaAuditoria();
        });

    if (tienePermiso('usuarios')) {
        unsubUsuarios = db.collection('usuarios').onSnapshot(snap => {
            usuarios = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            if (tabActiva === 'usuarios') actualizarListaUsuarios();
        });
    }
    showTab('gestor');
    showToast('✅ Conectado a la nube correctamente', 'success');
}

function detenerListeners() {
    listenersActivos = false;
    if (unsubMantenimientos) unsubMantenimientos();
    if (unsubAuditoria) unsubAuditoria();
    if (unsubUsuarios) unsubUsuarios();
    unsubMantenimientos = unsubAuditoria = unsubUsuarios = null;
    datos = []; auditoria = []; usuarios = [];
}

/* ====================== GESTIÓN DE USUARIOS (solo admin) ====================== */
function actualizarListaUsuarios() {
    const cont = document.getElementById('listaUsuarios');
    if (!cont) return;
    cont.innerHTML = usuarios.map(u => `
        <div class="card flex items-center justify-between gap-4">
            <div>
                <div class="font-semibold">${u.nombre || u.email}</div>
                <div class="text-xs text-slate-400">${u.email}</div>
                ${!u.aprobado ? '<span class="text-xs text-amber-400">Pendiente de aprobación</span>' : ''}
            </div>
            <div class="flex items-center gap-3">
                <select onchange="cambiarRolUsuario('${u.id}', this.value)" class="rounded-lg px-2 py-1 text-xs">
                    ${Object.keys(CONFIG.roles).map(r => `<option value="${r}" ${u.rol === r ? 'selected' : ''}>${CONFIG.roles[r].etiqueta}</option>`).join('')}
                </select>
                <button onclick="toggleAprobacion('${u.id}', ${!u.aprobado})"
                    class="px-3 py-1 rounded-lg text-xs font-semibold ${u.aprobado ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'} text-white">
                    ${u.aprobado ? 'Revocar' : 'Aprobar'}
                </button>
            </div>
        </div>
    `).join('') || '<p class="text-slate-400 text-center py-12">Sin usuarios registrados.</p>';
}

async function cambiarRolUsuario(uid, rol) {
    await db.collection('usuarios').doc(uid).update({ rol });
    registrarAuditoria('Rol modificado', `Usuario ${uid} → ${rol}`);
    showToast('Rol actualizado', 'success');
}
async function toggleAprobacion(uid, aprobar) {
    await db.collection('usuarios').doc(uid).update({ aprobado: aprobar });
    registrarAuditoria(aprobar ? 'Usuario aprobado' : 'Acceso revocado', `Usuario ${uid}`);
    showToast(aprobar ? 'Usuario aprobado' : 'Acceso revocado', aprobar ? 'success' : 'warning');
}

/* ====================== FOTOS — GUARDADAS EN LA BASE DE DATOS (Firestore) ====================== */
async function compressImage(base64) {
    return new Promise(resolve => {
        const img = new Image();
        img.src = base64;
        img.onload = () => {
            const maxW = CONFIG.foto.maxAncho;
            let w = img.width, h = img.height;
            if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', CONFIG.foto.calidadJpeg));
        };
    });
}

function fileToBase64(file) {
    return new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
    });
}

// Guarda la foto como documento en la colección "fotos" de Firestore (NO en Drive ni en disco)
async function saveFoto(base64, tipo) {
    const doc = await db.collection('fotos').add({
        data: base64,
        tipo,
        autor: currentUser.email,
        creado: firebase.firestore.FieldValue.serverTimestamp()
    });
    return doc.id;
}

async function getFoto(id) {
    const snap = await db.collection('fotos').doc(id).get();
    return snap.exists ? snap.data().data : null;
}

async function agregarFoto(tipo) {
    const limite = CONFIG.foto.maxPorSolicitud;
    const actuales = tipo === 'antes' ? fotosAntesTemp : fotosDespuesTemp;
    if (actuales.length >= limite) return showToast(`Máximo ${limite} fotos por sección`, 'warning');
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.multiple = true;
    input.onchange = async e => {
        showToast('Subiendo fotos a la base de datos…', 'warning');
        for (let file of e.target.files) {
            const compressed = await compressImage(await fileToBase64(file));
            const fotoId = await saveFoto(compressed, tipo);
            if (tipo === 'antes') fotosAntesTemp.push(fotoId);
            else fotosDespuesTemp.push(fotoId);
        }
        renderFotosPreview();
        showToast('Fotos guardadas en la base de datos', 'success');
    };
    input.click();
}

async function renderFotosPreview() {
    const divAntes = document.getElementById('fotosAntes'); divAntes.innerHTML = '';
    for (let id of fotosAntesTemp) {
        const data = await getFoto(id);
        if (data) divAntes.appendChild(createPhotoElement(data, id, 'antes'));
    }
    const divDespues = document.getElementById('fotosDespues'); divDespues.innerHTML = '';
    for (let id of fotosDespuesTemp) {
        const data = await getFoto(id);
        if (data) divDespues.appendChild(createPhotoElement(data, id, 'despues'));
    }
}

function createPhotoElement(src, id, tipo) {
    const container = document.createElement('div');
    container.className = 'relative group';
    const img = document.createElement('img');
    img.src = src; img.className = 'photo';
    img.onclick = () => mostrarFotoAmpliada(src);
    container.appendChild(img);
    const del = document.createElement('button');
    del.className = 'absolute -top-2 -right-2 bg-red-600 text-white text-xs w-5 h-5 rounded-full hidden group-hover:flex items-center justify-center';
    del.textContent = '×';
    del.onclick = (e) => {
        e.stopPropagation();
        if (tipo === 'antes') fotosAntesTemp = fotosAntesTemp.filter(f => f !== id);
        else fotosDespuesTemp = fotosDespuesTemp.filter(f => f !== id);
        renderFotosPreview();
    };
    container.appendChild(del);
    return container;
}

function mostrarFotoAmpliada(src) {
    document.getElementById('imgAmpliada').src = src;
    document.getElementById('modalFoto').classList.remove('hidden');
}
function closeModalFoto() { document.getElementById('modalFoto').classList.add('hidden'); }

/* ====================== AUDITORÍA (en la nube) ====================== */
function registrarAuditoria(accion, detalle, idSolicitud = null) {
    db.collection('auditoria').add({
        fecha: new Date().toISOString(),
        accion, detalle, idSolicitud,
        usuario: currentUser ? currentUser.email : 'desconocido'
    }).catch(err => console.error('Error registrando auditoría', err));
}

function actualizarListaAuditoria() {
    const cont = document.getElementById('listaAuditoria');
    let html = '';
    auditoria.forEach(a => {
        const fecha = new Date(a.fecha).toLocaleString('es-ES');
        html += `<div class="bg-slate-800 p-4 rounded-2xl border border-slate-700 flex gap-4">
            <div class="text-2xl">📋</div>
            <div class="flex-1">
                <div class="flex justify-between flex-wrap gap-2">
                    <span class="font-medium text-emerald-400">${a.accion}</span>
                    <span class="text-xs text-slate-500">${fecha}</span>
                </div>
                <div class="text-slate-300 mt-1">${a.detalle}</div>
                ${a.usuario ? `<div class="text-xs text-slate-500 mt-1">por ${a.usuario}</div>` : ''}
            </div>
        </div>`;
    });
    cont.innerHTML = html || `<p class="text-slate-400 text-center py-12">Sin registros de auditoría.</p>`;
}

/* ====================== BACKUP EN LA NUBE ====================== */
async function exportFullBackup() {
    showToast('Preparando backup…', 'warning');
    const fotosSnap = await db.collection('fotos').get();
    const fotos = fotosSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const backup = { mantenimientos: datos, fotos, auditoria, timestamp: new Date().toISOString() };

    // Guarda también una copia de referencia en la nube (colección backups)
    await db.collection('backups').add({
        timestamp: firebase.firestore.FieldValue.serverTimestamp(),
        totalMantenimientos: datos.length,
        totalFotos: fotos.length,
        autor: currentUser.email,
        snapshot: JSON.stringify({ mantenimientos: datos, auditoria })
    });

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `backup_completo_rutina_${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(url);
    registrarAuditoria('Backup exportado', `${datos.length} solicitudes, ${fotos.length} fotos`);
    showToast('Backup completo exportado y respaldado en la nube', 'success');
}

async function importFullBackup(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (!confirm("¿Importar backup completo? Esto agregará/actualizará registros en la nube.")) return;
    const reader = new FileReader();
    reader.onload = async ev => {
        try {
            const imported = JSON.parse(ev.target.result);
            const batch = db.batch();
            (imported.mantenimientos || []).forEach(m => {
                const { id, ...resto } = m;
                const ref = id ? db.collection('mantenimientos').doc(String(id)) : db.collection('mantenimientos').doc();
                batch.set(ref, resto, { merge: true });
            });
            (imported.fotos || []).forEach(f => {
                const { id, ...resto } = f;
                const ref = id ? db.collection('fotos').doc(String(id)) : db.collection('fotos').doc();
                batch.set(ref, resto, { merge: true });
            });
            await batch.commit();
            registrarAuditoria('Backup importado', `${(imported.mantenimientos || []).length} solicitudes`);
            showToast('Backup importado correctamente en la nube', 'success');
        } catch (err) {
            console.error(err);
            showToast('Error al importar backup', 'error');
        }
    };
    reader.readAsText(file);
    e.target.value = '';
}

async function restoreLastBackup() {
    if (!confirm("¿Restaurar el último backup guardado en la nube? Esto sobreescribirá los datos actuales.")) return;
    const snap = await db.collection('backups').orderBy('timestamp', 'desc').limit(1).get();
    if (snap.empty) return showToast('No hay backups en la nube todavía', 'warning');
    const ultimo = snap.docs[0].data();
    const contenido = JSON.parse(ultimo.snapshot);
    const batch = db.batch();
    (contenido.mantenimientos || []).forEach(m => {
        const { id, ...resto } = m;
        batch.set(db.collection('mantenimientos').doc(String(id)), resto, { merge: true });
    });
    await batch.commit();
    registrarAuditoria('Backup restaurado', `Snapshot del ${ultimo.timestamp?.toDate?.().toLocaleString('es-ES') || 'último respaldo'}`);
    showToast('Backup restaurado desde la nube', 'success');
}

/* ====================== TOASTS ====================== */
function showToast(msg, type = 'success') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast flex items-center gap-3 px-5 py-3 rounded-2xl shadow-2xl text-sm font-medium ${type === 'success' ? 'bg-emerald-600' : type === 'error' ? 'bg-red-600' : 'bg-amber-600'} text-white`;
    toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : type === 'error' ? 'fa-xmark-circle' : 'fa-info-circle'}"></i><span>${msg}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 4500);
}

/* ====================== MODAL DE SOLICITUD ====================== */
function newSolicitud() {
    if (!tienePermiso('crear')) return showToast('No tienes permiso para crear solicitudes', 'error');
    editandoId = null; fotosAntesTemp = []; fotosDespuesTemp = [];
    document.getElementById('modalTitle').textContent = 'Nueva Solicitud';
    document.getElementById('etapa').value = CONFIG.etapas[0];
    ['zona', 'lugar', 'orden', 'tipo', 'persona', 'telefono', 'fechaEstimada'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = '';
    });
    document.getElementById('estado').value = 'EN PROCESO';
    document.querySelectorAll('input[name="eficaz"]').forEach(r => r.checked = false);
    toggleEficaz();
    renderFotosPreview();
    document.getElementById('modal').classList.remove('hidden');
}

function editar(id) {
    const r = datos.find(d => d.id === id);
    if (!r) return;
    const soloLectura = !tienePermiso('editar') && !(tienePermiso('finalizar') && r.estado !== 'FINALIZADO');
    editandoId = id;
    document.getElementById('modalTitle').textContent = soloLectura ? 'Ver Solicitud' : 'Editar Solicitud';
    ['etapa', 'zona', 'lugar', 'orden', 'tipo', 'persona', 'telefono', 'estado', 'fechaEstimada'].forEach(k => {
        const el = document.getElementById(k); if (el) el.value = r[k] || '';
    });
    fotosAntesTemp = [...(r.fotosAntes || [])];
    fotosDespuesTemp = [...(r.fotosDespues || [])];
    if (r.eficaz) document.querySelector(`input[name="eficaz"][value="${r.eficaz}"]`)?.click();
    toggleEficaz();
    renderFotosPreview();
    document.querySelectorAll('#modal input, #modal select').forEach(el => {
        if (!tienePermiso('editar')) el.disabled = true;
    });
    document.getElementById('modal').classList.remove('hidden');
}

function closeModal() {
    document.getElementById('modal').classList.add('hidden');
    document.querySelectorAll('#modal input, #modal select').forEach(el => el.disabled = false);
}
function toggleEficaz() {
    document.getElementById('eficazDiv').classList.toggle('hidden', document.getElementById('estado').value !== 'FINALIZADO');
}

async function guardar() {
    if (!tienePermiso('editar') && !tienePermiso('crear') && !tienePermiso('finalizar')) {
        return showToast('No tienes permiso para guardar cambios', 'error');
    }
    const reg = {
        etapa: document.getElementById('etapa').value,
        zona: document.getElementById('zona').value.trim(),
        lugar: document.getElementById('lugar').value.trim(),
        orden: document.getElementById('orden').value.trim(),
        tipo: document.getElementById('tipo').value.trim(),
        persona: document.getElementById('persona').value.trim(),
        telefono: document.getElementById('telefono').value.trim(),
        estado: document.getElementById('estado').value,
        eficaz: document.getElementById('estado').value === 'FINALIZADO' ? (document.querySelector('input[name="eficaz"]:checked')?.value || '') : '',
        fechaEstimada: document.getElementById('fechaEstimada').value || '',
        fotosAntes: fotosAntesTemp,
        fotosDespues: fotosDespuesTemp,
        ultimaModificacion: new Date().toISOString(),
        modificadoPor: currentUser.email
    };

    try {
        if (editandoId) {
            await db.collection('mantenimientos').doc(String(editandoId)).update(reg);
            registrarAuditoria('Solicitud actualizada', `${reg.lugar || reg.zona || 'Sin lugar'}`, editandoId);
            showToast('Solicitud actualizada', 'success');
        } else {
            reg.creado = firebase.firestore.FieldValue.serverTimestamp();
            reg.creadoPor = currentUser.email;
            const ref = await db.collection('mantenimientos').add(reg);
            registrarAuditoria('Nueva solicitud creada', `${reg.lugar || reg.zona || 'Sin lugar'}`, ref.id);
            showToast('Nueva solicitud guardada', 'success');
        }
        closeModal();
    } catch (err) {
        console.error(err);
        showToast('Error al guardar en la nube', 'error');
    }
}

/* ====================== OT + WHATSAPP ====================== */
async function generarOrdenTrabajo(id) {
    if (!tienePermiso('generarOT')) return showToast('No tienes permiso para generar OT', 'error');
    const tarea = datos.find(r => r.id === id);
    if (!tarea || tarea.estado !== 'EN PROCESO') return alert('Solo desde EN PROCESO');
    const numeroOT = prompt('Número de OT', `OT-2026-${String(datos.length + 1).padStart(3, '0')}`);
    if (!numeroOT) return;
    const fechaEst = prompt('Fecha estimada (YYYY-MM-DD)', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    if (!fechaEst) return;
    await db.collection('mantenimientos').doc(String(id)).update({
        numeroOrden: numeroOT, fechaEstimada: fechaEst, estado: 'ASIGNADA'
    });
    registrarAuditoria('OT generada', `${numeroOT} — ${tarea.lugar || ''}`, id);
    if (tarea.telefono && confirm(`OT ${numeroOT} generada.\n¿Enviar por WhatsApp?`)) notificarWhatsApp(id);
}

function notificarWhatsApp(id) {
    if (!tienePermiso('notificar')) return showToast('No tienes permiso para notificar', 'error');
    const tarea = datos.find(r => r.id === id);
    if (!tarea || !tarea.telefono) return alert('Sin teléfono');
    const mensaje = encodeURIComponent(`🔧 *Orden de Trabajo Generada*\nNúmero OT: *${tarea.numeroOrden}*\nEtapa: ${tarea.etapa}\nLugar: ${tarea.lugar}\nFecha estimada: ${tarea.fechaEstimada}\nPor favor confirma recepción.`);
    window.open(`https://wa.me/${tarea.telefono.replace(/\D/g, '')}?text=${mensaje}`, '_blank');
}

async function finalizarOT(id) {
    if (!tienePermiso('finalizar')) return showToast('No tienes permiso para finalizar', 'error');
    await db.collection('mantenimientos').doc(String(id)).update({
        estado: 'FINALIZADO',
        ultimaModificacion: new Date().toISOString(),
        modificadoPor: currentUser.email
    });
    registrarAuditoria('OT finalizada', `Registro ${id}`, id);
    showToast('OT finalizada con éxito', 'success');
}

async function eliminarSolicitud(id) {
    if (!tienePermiso('eliminar')) return showToast('No tienes permiso para eliminar', 'error');
    if (!confirm('¿Eliminar esta solicitud de forma permanente?')) return;
    await db.collection('mantenimientos').doc(String(id)).delete();
    registrarAuditoria('Solicitud eliminada', `Registro ${id}`, id);
    showToast('Solicitud eliminada', 'success');
}

/* ====================== TABLA Y GRÁFICOS ====================== */
function actualizarTodo() {
    const filtrados = filtrarDatos();
    actualizarTabla(filtrados);
    actualizarStats(filtrados);
    actualizarGraficos(filtrados);
}

function filtrarDatos() {
    const fEtapa = document.getElementById('filtroEtapa').value;
    const fZona = document.getElementById('filtroZona').value.toLowerCase();
    const fPersona = document.getElementById('filtroPersona').value.toLowerCase();
    const fEstado = document.getElementById('filtroEstado').value;
    const fEficaz = document.getElementById('filtroEficaz').value;
    const busqueda = document.getElementById('search').value.toLowerCase();

    return datos.filter(r =>
        (!fEtapa || r.etapa === fEtapa) &&
        (!fZona || (r.zona || '').toLowerCase().includes(fZona)) &&
        (!fPersona || (r.persona || '').toLowerCase().includes(fPersona)) &&
        (!fEstado || r.estado === fEstado) &&
        (!fEficaz || (r.eficaz || '').toUpperCase() === fEficaz) &&
        (!busqueda || [r.lugar, r.orden, r.persona, r.numeroOrden].some(t => (t || '').toLowerCase().includes(busqueda)))
    );
}

function colorEstado(estado) {
    return estado === 'FINALIZADO' ? 'text-emerald-400' : estado === 'ASIGNADA' ? 'text-blue-400' : 'text-amber-400';
}

function actualizarTabla(lista) {
    const tbody = document.getElementById('tabla');
    tbody.innerHTML = lista.map(r => `
        <tr class="hover:bg-slate-700 cursor-pointer border-b border-slate-700" onclick="editar('${r.id}')">
            <td class="p-3">${r.etapa || '-'}</td>
            <td class="p-3">${r.zona || '-'}</td>
            <td class="p-3">${r.lugar || '-'}</td>
            <td class="p-3">${r.orden || r.tipo || '-'}</td>
            <td class="p-3 hidden md:table-cell">${r.persona || '-'}</td>
            <td class="p-3 text-center"><span class="${colorEstado(r.estado)}">${r.estado}</span></td>
            <td class="p-3 text-center">${r.eficaz || '-'}</td>
            <td class="p-3 text-center">${r.numeroOrden || '-'}</td>
            <td class="p-3 text-center whitespace-nowrap">
                <button onclick="event.stopPropagation();editar('${r.id}')" class="text-sky-400 mx-1" title="Ver / editar"><i class="fa-solid fa-edit"></i></button>
                ${r.estado !== 'FINALIZADO' && tienePermiso('finalizar') ? `<button onclick="event.stopPropagation();finalizarOT('${r.id}')" class="text-emerald-400 mx-1" title="Finalizar"><i class="fa-solid fa-check"></i></button>` : ''}
                ${r.estado === 'EN PROCESO' && tienePermiso('generarOT') ? `<button onclick="event.stopPropagation();generarOrdenTrabajo('${r.id}')" class="bg-emerald-600 text-white text-xs px-3 py-1 rounded">Generar OT</button>` : ''}
                ${tienePermiso('eliminar') ? `<button onclick="event.stopPropagation();eliminarSolicitud('${r.id}')" class="text-rose-400 mx-1" title="Eliminar"><i class="fa-solid fa-trash"></i></button>` : ''}
            </td>
        </tr>
    `).join('') || `<tr><td colspan="9" class="p-8 text-center text-slate-400">Sin resultados con los filtros actuales.</td></tr>`;
}

function actualizarStats(lista) {
    const total = lista.length;
    const finalizadas = lista.filter(d => d.estado === 'FINALIZADO').length;
    const enProceso = lista.filter(d => d.estado === 'EN PROCESO' || d.estado === 'ASIGNADA').length;
    const eficacia = finalizadas > 0 ? Math.round((lista.filter(d => d.eficaz === 'SÍ').length / finalizadas) * 100) : 0;
    document.getElementById('total').textContent = total;
    document.getElementById('proceso').textContent = enProceso;
    document.getElementById('finalizadas').textContent = finalizadas;
    document.getElementById('eficacia').textContent = eficacia + '%';
}

function actualizarGraficos(lista) {
    const zonaData = lista.reduce((acc, d) => { const k = d.zona || 'Sin zona'; acc[k] = (acc[k] || 0) + 1; return acc; }, {});
    if (chartZona) chartZona.destroy();
    chartZona = new Chart(document.getElementById('chartZona'), {
        type: 'bar',
        data: { labels: Object.keys(zonaData), datasets: [{ data: Object.values(zonaData), backgroundColor: CONFIG.coloresZona, borderRadius: 6 }] },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, datalabels: { color: '#cbd5e1', font: { size: 10 } } } }
    });

    const estadoData = lista.reduce((acc, d) => { const k = d.estado || 'Sin estado'; acc[k] = (acc[k] || 0) + 1; return acc; }, {});
    if (chartEstado) chartEstado.destroy();
    chartEstado = new Chart(document.getElementById('chartEstado'), {
        type: 'bar',
        data: {
            labels: Object.keys(estadoData),
            datasets: [{ data: Object.values(estadoData), backgroundColor: Object.keys(estadoData).map(k => CONFIG.coloresEstado[k] || '#64748b'), borderRadius: 6 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, datalabels: { color: '#cbd5e1', font: { size: 10 } } } }
    });
}

/* ====================== TABS ====================== */
function showTab(tab) {
    tabActiva = tab;
    document.querySelectorAll('[id^="tab-"]').forEach(t => t.classList.add('hidden'));
    document.getElementById(`tab-${tab}`).classList.remove('hidden');
    const titulos = { gestor: 'Gestor de Rutina 2026', informes: 'Informes', auditoria: 'Auditoría', usuarios: 'Gestión de Usuarios' };
    document.getElementById('tabTitle').textContent = titulos[tab] || '';
    document.querySelectorAll('.nav-btn').forEach(b => {
        const activo = b.dataset.tab === tab;
        b.classList.toggle('bg-slate-800', activo);
        b.classList.toggle('text-emerald-400', activo);
        b.classList.toggle('text-slate-400', !activo);
    });
    if (tab === 'auditoria') actualizarListaAuditoria();
    if (tab === 'usuarios') actualizarListaUsuarios();
}

function showInformeTab(tab) {
    document.getElementById('panelBasicos').classList.toggle('hidden', tab !== 'basicos');
    document.getElementById('panelAvanzados').classList.toggle('hidden', tab !== 'avanzados');
    document.getElementById('btnBasicos').classList.toggle('border-b-2', tab === 'basicos');
    document.getElementById('btnBasicos').classList.toggle('text-emerald-400', tab === 'basicos');
    document.getElementById('btnAvanzados').classList.toggle('border-b-2', tab === 'avanzados');
    document.getElementById('btnAvanzados').classList.toggle('text-emerald-400', tab === 'avanzados');
    if (tab === 'basicos') actualizarVistaPrevia();
}

/* ====================== INFORMES ====================== */
function obtenerDatosInforme() {
    const acaciaCheck = document.getElementById('filtroInforme-ACACIA').checked;
    const azaleaCheck = document.getElementById('filtroInforme-AZALEA').checked;
    let filtrados = datos;
    if (acaciaCheck || azaleaCheck) {
        const etapas = [];
        if (acaciaCheck) etapas.push('ACACIA');
        if (azaleaCheck) etapas.push('AZALEA');
        filtrados = filtrados.filter(d => etapas.includes(d.etapa));
    }
    return filtrados;
}

function filaTablaHtml(r, bordeClase) {
    return `<tr>
        <td class="${bordeClase}">${r.etapa || '-'}</td>
        <td class="${bordeClase}">${r.zona || '-'}</td>
        <td class="${bordeClase}">${r.lugar || '-'}</td>
        <td class="${bordeClase}">${r.orden || '-'}</td>
        <td class="${bordeClase}">${r.persona || '-'}</td>
        <td class="${bordeClase} text-center">${r.estado || '-'}</td>
        <td class="${bordeClase} text-center">${r.eficaz || '-'}</td>
        <td class="${bordeClase} text-center">${r.numeroOrden || '-'}</td>
    </tr>`;
}

function actualizarVistaPrevia() {
    const tipoInforme = document.getElementById('tipoInforme').value;
    const datosInforme = obtenerDatosInforme();
    let html = `<p class="text-xs text-slate-500 mb-3">📊 Total: ${datosInforme.length} registros</p>`;

    if (tipoInforme === 'todos') {
        html += `<table class="w-full text-xs border-collapse mt-2"><thead><tr>
            <th class="border p-2 bg-slate-700 text-left">Etapa</th><th class="border p-2 bg-slate-700 text-left">Zona</th>
            <th class="border p-2 bg-slate-700 text-left">Lugar</th><th class="border p-2 bg-slate-700 text-left">Orden</th>
            <th class="border p-2 bg-slate-700 text-left">Persona</th><th class="border p-2 bg-slate-700 text-center">Estado</th>
            <th class="border p-2 bg-slate-700 text-center">Eficaz</th><th class="border p-2 bg-slate-700 text-center">OT</th>
            </tr></thead><tbody>`;
        datosInforme.forEach(r => { html += filaTablaHtml(r, 'border p-2'); });
        html += `</tbody></table>`;
    } else if (tipoInforme === 'por-etapa') {
        CONFIG.etapas.forEach(etapa => {
            const subset = datosInforme.filter(r => r.etapa === etapa);
            html += `<div class="mb-4"><p class="font-bold text-emerald-400">${etapa} (${subset.length})</p></div>`;
        });
    } else if (tipoInforme === 'por-persona') {
        const porPersona = datosInforme.reduce((acc, r) => { const k = r.persona || 'Sin asignar'; acc[k] = (acc[k] || 0) + 1; return acc; }, {});
        html += Object.entries(porPersona).map(([p, n]) => `<p><strong>${p}:</strong> ${n}</p>`).join('');
    } else if (tipoInforme === 'por-estado') {
        CONFIG.estados.forEach(estado => {
            const subset = datosInforme.filter(r => r.estado === estado);
            html += `<p><strong>${estado}:</strong> ${subset.length}</p>`;
        });
    } else if (tipoInforme === 'eficacia') {
        const finalizados = datosInforme.filter(r => r.estado === 'FINALIZADO');
        const eficaces = finalizados.filter(r => (r.eficaz || '').toUpperCase() === 'SÍ').length;
        const pct = finalizados.length > 0 ? Math.round((eficaces / finalizados.length) * 100) : 0;
        html += `<div class="space-y-3"><p><strong>Finalizados:</strong> ${finalizados.length}</p><p><strong>Eficaces:</strong> ${eficaces}</p><p class="text-lg font-bold text-emerald-400">Eficiencia: ${pct}%</p></div>`;
    }
    document.getElementById('vistaPreviaInforme').innerHTML = html;
}

function generarPDF() {
    if (!tienePermiso('exportar')) return showToast('No tienes permiso para exportar informes', 'error');
    const tipoInforme = document.getElementById('tipoInforme').value;
    const datosInforme = obtenerDatosInforme();
    const ahora = new Date().toLocaleDateString('es-CO');
    const titulos = { todos: 'Todos los Servicios', 'por-etapa': 'Informe por Etapa', 'por-persona': 'Informe por Persona/Empresa', 'por-estado': 'Informe por Estado', eficacia: 'Análisis de Eficacia' };

    let html = `<div style="font-family: Arial, sans-serif; padding: 30px; max-width: 1250px; margin: 0 auto;">
        <div style="text-align: center; margin-bottom: 40px;">
            <h1 style="font-size: 34px; color: #1e2937;">🔧 ${CONFIG.app.nombre}</h1>
            <p style="font-size: 20px; color: #475569;">${CONFIG.app.unidad}</p>
            <p style="color: #64748b;">${ahora}</p>
        </div>
        <h2 style="font-size: 24px; margin-bottom: 25px;">${titulos[tipoInforme] || 'Informe'}</h2>
        <p>Total: <strong>${datosInforme.length}</strong></p>`;

    if (tipoInforme === 'todos') {
        const th = 'border:1px solid #9ca3af; padding:8px;';
        const td = 'border:1px solid #d1d5db; padding:8px;';
        html += `<table style="width:100%; border-collapse: collapse; font-size:13px;"><thead><tr style="background:#f1f5f9;">
            <th style="${th}">Etapa</th><th style="${th}">Zona</th><th style="${th}">Lugar</th><th style="${th}">Orden</th>
            <th style="${th}">Persona</th><th style="${th}">Estado</th><th style="${th}">Eficaz</th><th style="${th}">OT</th>
            </tr></thead><tbody>`;
        datosInforme.forEach(r => {
            html += `<tr><td style="${td}">${r.etapa || '-'}</td><td style="${td}">${r.zona || '-'}</td><td style="${td}">${r.lugar || '-'}</td><td style="${td}">${r.orden || '-'}</td><td style="${td}">${r.persona || '-'}</td><td style="${td}">${r.estado}</td><td style="${td}">${r.eficaz || '-'}</td><td style="${td}">${r.numeroOrden || '-'}</td></tr>`;
        });
        html += `</tbody></table>`;
    }
    html += `</div>`;

    const elemento = document.createElement('div');
    elemento.innerHTML = html;
    const opt = { margin: [20, 15, 25, 15], filename: `informe_rutina_${new Date().toISOString().slice(0, 10)}.pdf`, image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' } };
    html2pdf().set(opt).from(elemento).save();
    registrarAuditoria('PDF generado', titulos[tipoInforme] || tipoInforme);
}

function exportarExcelInformes() {
    if (!tienePermiso('exportar')) return showToast('No tienes permiso para exportar', 'error');
    if (datos.length === 0) return showToast("No hay datos", "warning");
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(datos.map(d => ({
        Etapa: d.etapa, Zona: d.zona, Lugar: d.lugar, Orden: d.orden,
        Persona: d.persona, Estado: d.estado, Eficaz: d.eficaz, OT: d.numeroOrden
    })));
    XLSX.utils.book_append_sheet(wb, ws, "Todas las OT");
    XLSX.writeFile(wb, `Informe_Rutina_${new Date().toISOString().slice(0, 10)}.xlsx`);
    registrarAuditoria('Excel exportado', `${datos.length} registros`);
    showToast("Excel exportado correctamente", "success");
}

function exportarAuditoria() {
    if (!tienePermiso('exportar')) return showToast('No tienes permiso para exportar', 'error');
    if (!auditoria.length) return showToast("Sin datos de auditoría", "warning");
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(auditoria);
    XLSX.utils.book_append_sheet(wb, ws, "Auditoría");
    XLSX.writeFile(wb, `Auditoria_Rutina_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/* ====================== TEMA ====================== */
function toggleTheme() {
    document.body.classList.toggle('dark');
    const btn = document.getElementById('themeBtn');
    btn.innerHTML = document.body.classList.contains('dark') ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
}

/* ====================== EXPONER FUNCIONES GLOBALES ====================== */
Object.assign(window, {
    showTab, newSolicitud, editar, closeModal, toggleEficaz, agregarFoto, guardar,
    generarOrdenTrabajo, notificarWhatsApp, finalizarOT, eliminarSolicitud,
    exportFullBackup, importFullBackup, restoreLastBackup,
    showInformeTab, generarPDF, exportarExcelInformes, exportarAuditoria,
    toggleTheme, closeModalFoto, mostrarFotoAmpliada,
    cambiarTabAuth, submitLogin, submitRegistro, cerrarSesion,
    cambiarRolUsuario, toggleAprobacion, actualizarTodo
});
