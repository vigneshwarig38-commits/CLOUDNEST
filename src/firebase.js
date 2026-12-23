
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCm976EHdukku1PZGoduERzmO4FMQJQ_8U",
  authDomain: "cloudnest-74393.firebaseapp.com",
  projectId: "cloudnest-74393",
  storageBucket: "cloudnest-74393.firebasestorage.app",
  messagingSenderId: "703297946709",
  appId: "1:703297946709:web:80db64b3782cb9fac440dc"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
