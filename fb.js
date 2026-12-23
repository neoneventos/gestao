// Firebase (SDK oficial, via CDN do Google)
export { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
export { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, signOut, reload } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
export { getFirestore, doc, getDoc, getDocs, collection, query, where, orderBy, limit, writeBatch, serverTimestamp, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
