import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey: "AIzaSyBLdo1z-_dCA0WeVmoFdmM0WEqUcTBNuoA",
  authDomain: "citypulse-d291d.firebaseapp.com",
  projectId: "citypulse-d291d",
  storageBucket: "citypulse-d291d.firebasestorage.app",
  messagingSenderId: "657874767969",
  appId: "1:657874767969:web:fe50a3393f448f76831a20",
  measurementId: "G-VWKK41Q53P"
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)