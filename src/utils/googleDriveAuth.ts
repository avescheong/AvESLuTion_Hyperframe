import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

export interface GoogleAccountProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export function mapFirebaseUserToProfile(user: User): GoogleAccountProfile {
  return {
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0] || 'Google User',
    email: user.email || '',
    photoURL: user.photoURL || null,
  };
}

export function initGoogleAuth(
  onAuthSuccess: (profile: GoogleAccountProfile, token: string) => void,
  onNeedsAuth: (signedInWithoutToken: GoogleAccountProfile | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const profile = mapFirebaseUserToProfile(user);
      if (cachedAccessToken) {
        onAuthSuccess(profile, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onNeedsAuth(profile);
      }
    } else {
      cachedAccessToken = null;
      onNeedsAuth(null);
    }
  });
}

export async function googleSignIn(): Promise<{
  profile: GoogleAccountProfile;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in completed, but no Google Drive access token was returned.');
    }
    cachedAccessToken = credential.accessToken;
    return {
      profile: mapFirebaseUserToProfile(result.user),
      accessToken: cachedAccessToken,
    };
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google sign-in was cancelled before completion.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Sign-in popup was blocked by the browser. Please allow popups and try again.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error('This domain is not yet authorized for Google sign-in.');
    }
    throw err instanceof Error ? err : new Error('Google sign-in failed.');
  } finally {
    isSigningIn = false;
  }
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedAccessToken = null;
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}
