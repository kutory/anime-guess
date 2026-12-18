// Вход через Firebase Authentication и профиль в базе. Что именно хранится
// и когда считается игра, описано в profile.js.
import {
  getAuth, GoogleAuthProvider, linkWithPopup, signInAnonymously, signInWithCredential, signInWithPopup, signOut,
} from 'firebase/auth';
import { ref, runTransaction, serverTimestamp } from 'firebase/database';
import { explainErrors, openApp, openDatabase } from './firebase.js';
import { addResult, createStatsRecorder, isGoogleUser, newProfile, signInGoogle, signInProblem } from './profile.js';

const api = { GoogleAuthProvider, linkWithPopup, signInWithCredential, signInWithPopup };

// Ждёт, пока Firebase вспомнит прошлый вход.
async function openAuth() {
  const auth = getAuth(openApp());
  await auth.authStateReady();
  return auth;
}

// Меняет профиль (или создаёт его) и возвращает, что получилось.
async function changeProfile(userId, nick, change = (profile) => profile) {
  const { snapshot } = await explainErrors(
    runTransaction(
      ref(openDatabase(), `users/${userId}`),
      (current) => change(current ?? newProfile(nick, serverTimestamp())),
      { applyLocally: false },
    ),
  );
  return snapshot.val();
}

// Для главного экрана. Кто не вошёл через Google, входит анонимно: такой профиль
// потом привязывается к Google. Если не получилось, игра работает и без этого.
export async function openAccount() {
  const auth = await openAuth();
  const enterAnonymously = () => signInAnonymously(auth).catch((error) => console.warn(error));
  if (!auth.currentUser) await enterAnonymously();

  const readProfile = (nick) => changeProfile(auth.currentUser.uid, nick);

  return {
    isSignedIn: () => isGoogleUser(auth.currentUser),
    readProfile,
    // Вызывать прямо из нажатия на кнопку. null - игрок сам закрыл окно.
    async signIn(nick) {
      try {
        await signInGoogle(api, auth);
      } catch (error) {
        const problem = signInProblem(error);
        if (!problem) return null;
        console.warn(error.code);
        throw new Error(problem);
      }
      return readProfile(nick);
    },
    async signOut() {
      await signOut(auth);
      await enterAnonymously();
    },
  };
}

// Добавляет законченную игру в статистику вошедшего через Google.
export const recordGame = createStatsRecorder({
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
  getUserId: async () => {
    const { currentUser } = await openAuth();
    return isGoogleUser(currentUser) ? currentUser.uid : null;
  },
  save: (userId, result) => changeProfile(userId, result.nick, (profile) => addResult(profile, result)),
});
