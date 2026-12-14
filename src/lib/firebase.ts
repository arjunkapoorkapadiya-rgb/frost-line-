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
  initializeFirestore,
  FirestoreSettings,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  updateDoc,
  collection,
  onSnapshot,
  query,
  orderBy,
  where,
  limit,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CloudAssistanceDoc,
  CloudIncidentDoc,
  mapAssistanceToCloudPayload,
  mapIncidentToCloudPayload,
} from '../utils/cloudSync';
import { AssistanceRequest, IncidentRecord } from '../utils/frostguardLogic';

type FirestoreTransportSettings = FirestoreSettings & {
  useFetchStreams?: boolean;
};

const app = initializeApp(firebaseConfig);

// Disable FetchXmlHttp streaming in @firebase/webchannel-wrapper so Firestore
// uses standard XMLHttpRequest transport instead of aborting Fetch ReadableStreams
// with an uncaught AbortError ("signal is aborted without reason") on stream close.
const firestoreSettings: FirestoreTransportSettings = {
  experimentalAutoDetectLongPolling: true,
  useFetchStreams: false,
};

function createFirestoreInstance() {
  try {
    return initializeFirestore(app, firestoreSettings, firebaseConfig.firestoreDatabaseId);
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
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
      const userRef = doc(db, 'users', user.uid);
      const existingSnap = await getDoc(userRef);
      const existingRole = existingSnap.exists() ? existingSnap.data()?.role : null;
      const resolvedRole =
        existingRole ||
        (user.email === 'chinmaylahoti33@gmail.com' && user.emailVerified
          ? 'administrator'
          : 'citizen');
      await setDoc(
        userRef,
        {
          uid: user.uid,
          name: (user.displayName || user.email?.split('@')[0] || 'Frostline Operator').slice(0, 80),
          email: user.email || 'operator@frostline.org',
          role: resolvedRole,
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

export async function fetchCloudIncidents(): Promise<CloudIncidentDoc[]> {
  const path = 'incidents';
  try {
    const q = query(
      collection(db, path),
      where('status', 'in', [
        'submitted',
        'under_review',
        'verified',
        'assigned',
        'in_progress',
        'resolved',
      ]),
      limit(50)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as CloudIncidentDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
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
  verified?: boolean;
  assignedTeam?: string;
  createdAt: string;
}): Promise<boolean> {
  if (!auth.currentUser) return false;
  const path = `incidents/${incident.id}`;
  try {
    const docPayload: Record<string, unknown> = {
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
      verified: Boolean(incident.verified),
      createdAt: incident.createdAt.slice(0, 40),
    };
    if (incident.assignedTeam && incident.assignedTeam.trim()) {
      docPayload.assignedTeam = incident.assignedTeam.trim().slice(0, 80);
    }
    await setDoc(doc(db, 'incidents', incident.id), docPayload);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function syncIncidentUpdateToFirestore(incident: IncidentRecord): Promise<boolean> {
  if (!auth.currentUser) return false;
  const path = `incidents/${incident.id}`;
  try {
    const ref = doc(db, 'incidents', incident.id);
    const snap = await getDoc(ref);
    const mapped = mapIncidentToCloudPayload(
      incident,
      auth.currentUser.uid,
      auth.currentUser.displayName || undefined
    );
    if (!snap.exists()) {
      await setDoc(ref, mapped);
      return true;
    }
    const patch: Record<string, unknown> = {
      status: mapped.status,
      severity: mapped.severity,
      verified: mapped.verified,
    };
    if (mapped.assignedTeam) {
      patch.assignedTeam = mapped.assignedTeam;
    }
    await updateDoc(ref, patch);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    return false;
  }
}

export async function fetchCloudAssistanceRequests(): Promise<CloudAssistanceDoc[]> {
  if (!auth.currentUser) return [];
  const path = 'assistanceRequests';
  try {
    const q = query(
      collection(db, path),
      where('requesterUid', '==', auth.currentUser.uid),
      limit(50)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as CloudAssistanceDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function syncAssistanceRequestToFirestore(
  request: AssistanceRequest
): Promise<boolean> {
  if (!auth.currentUser) return false;
  const path = `assistanceRequests/${request.id}`;
  try {
    const payload = mapAssistanceToCloudPayload(request, auth.currentUser.uid);
    const ref = doc(db, 'assistanceRequests', request.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, payload);
      return true;
    }
    await updateDoc(ref, {
      status: payload.status,
      ...(payload.assignedVolunteerName
        ? {
            assignedVolunteerUid: auth.currentUser.uid,
            assignedVolunteerName: payload.assignedVolunteerName,
          }
        : {}),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export { onAuthStateChanged, collection, onSnapshot, query, orderBy, limit };
export type { User };
