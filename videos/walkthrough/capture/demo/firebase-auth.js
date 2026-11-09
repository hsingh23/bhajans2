// @ts-nocheck
// Capture-only stand-in for the "firebase/auth" functions Login/Logout call.
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const onAuthStateChanged = (auth, cb) => auth.onAuthStateChanged(cb);
export const isSignInWithEmailLink = () => false;
export const signInWithEmailAndPassword = async (auth) => {
  await pause(600);
  return auth._signIn();
};
export const signInWithEmailLink = async (auth) => auth._signIn();
export const sendSignInLinkToEmail = async () => pause(600);
export const sendPasswordResetEmail = async () => pause(600);
