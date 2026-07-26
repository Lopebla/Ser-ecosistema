/*
  ============================================================
  CONFIGURACIÓN DE FIREBASE — COMPLETAR ANTES DE USAR
  ============================================================
  1. Ve a https://console.firebase.google.com y crea un proyecto
     gratuito (plan Spark es suficiente para empezar).
  2. Dentro del proyecto: Configuración del proyecto > General >
     "Tus apps" > agrega una app Web (</>) y copia el objeto
     firebaseConfig que te entrega la consola.
  3. Pega esos valores reemplazando los que están abajo.
  4. Activa en la consola:
       - Authentication > Sign-in method > Correo/contraseña
       - Firestore Database > Crear base de datos (modo producción)
       - Sube las reglas del archivo firestore.rules (ver README.md)
  ============================================================
*/
const firebaseConfig = {
  apiKey: "AIzaSyALaner7Vjxdi0GHhgJZY5vnrxptWIHAlw",
  authDomain: "mantenimiento-m.firebaseapp.com",
  projectId: "mantenimiento-m",
  storageBucket: "mantenimiento-m.firebasestorage.app",
  messagingSenderId: "569160161772",
  appId: "1:569160161772:web:4e5c6c83b77fb246ffccd1"
};
