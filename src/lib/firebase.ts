import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map((provider) => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL,
      })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. The client is offline.');
      return false;
    }
    // Permission-denied on test/connection proves reachability to Firestore
    return true;
  }
}

export async function signInWithGooglePopup(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    if (user) {
      const defaultRole = user.email === 'chinmaylahoti33@gmail.com' ? 'administrator' : 'citizen';
      await setDoc(
        doc(db, 'users', user.uid),
        {
          uid: user.uid,
          name: user.displayName || user.email?.split('@')[0] || 'FROSTGUARD Operator',
          email: user.email || 'operator@frostguard.org',
          role: defaultRole,
          district: 'Minneapolis Metro Sector',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
    return user;
  } catch (err) {
    console.warn('Google sign-in popup dismissed or unavailable:', err);
    return null;
  }
}

export async function signOutFirebase(): Promise<void> {
  await firebaseSignOut(auth);
}

export async function syncIncidentToFirestore(incident: {
  id: string;
  title: string;
  category: string;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  status: 'submitted' | 'under_review' | 'verified' | 'assigned' | 'in_progress' | 'resolved';
  locationName: string;
  lat: number;
  lng: number;
  description: string;
  reporterName?: string;
  createdAt: string;
}): Promise<boolean> {
  if (!auth.currentUser) return false;
  const path = `incidents/${incident.id}`;
  try {
    await setDoc(doc(db, 'incidents', incident.id), {
      id: incident.id.slice(0, 40),
      title: incident.title.slice(0, 140),
      category: incident.category.slice(0, 60),
      severity: incident.severity,
      status: incident.status,
      locationName: incident.locationName.slice(0, 140),
      lat: Number(incident.lat),
      lng: Number(incident.lng),
      description: incident.description.slice(0, 1200),
      reporterId: auth.currentUser.uid,
      reporterName: (incident.reporterName || auth.currentUser.displayName || 'Field Reporter').slice(0, 80),
      createdAt: incident.createdAt.slice(0, 40),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export { onAuthStateChanged, collection, onSnapshot, query, orderBy, limit };
export type { User };
