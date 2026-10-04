import { Injectable } from "@angular/core";
import { initializeApp } from "firebase/app";
import { browserLocalPersistence, initializeAuth, signInAnonymously } from "firebase/auth";
import {
  collection, doc, getDocFromCache, getDocFromServer, getDocsFromServer, initializeFirestore,
  onSnapshot, persistentLocalCache, persistentMultipleTabManager, setDoc,
  writeBatch, type Firestore, type Unsubscribe,
} from "firebase/firestore";
import { firebaseConfig } from "../environments/firebase-config";
import { Plan, samplePlans, validatePlan } from "./planner";

export interface CloudSnapshot {
  plans: Plan[];
  fromCache: boolean;
  pendingWrites: boolean;
}

export function decodePlan(id: string, data: unknown): Plan {
  const plan = { ...(data as Plan), id };
  if (!id || validatePlan(plan)) throw new Error("A saved Firebase plan contains invalid data.");
  return plan;
}

function deadline<T>(work: Promise<T>, ms = 15000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Connection timed out. Check your connection and retry.")), ms);
    work.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

@Injectable({ providedIn: "root" })
export class PlanCloud {
  uid = "";
  private db?: Firestore;
  private unsubscribe?: Unsubscribe;
  private generation = 0;

  async start(update: (snapshot: CloudSnapshot) => void, fail: (error: unknown) => void): Promise<void> {
    this.unsubscribe?.();
    const generation = ++this.generation;
    const app = initializeApp(firebaseConfig);
    const auth = initializeAuth(app, { persistence: browserLocalPersistence });
    this.db ??= initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
    await deadline(auth.authStateReady());
    const user = auth.currentUser ?? (await deadline(signInAnonymously(auth))).user;
    if (generation !== this.generation) return;
    this.uid = user.uid;
    const profile = doc(this.db, "users", this.uid);
    // A server read prevents an empty offline cache from recreating sample plans.
    let existing;
    let offline = false;
    try { existing = await deadline(getDocFromServer(profile)); }
    catch (error) {
      existing = await getDocFromCache(profile);
      if (!existing.exists()) throw error;
      offline = true;
    }
    if (!existing.exists()) {
      const batch = writeBatch(this.db);
      batch.set(profile, { initialized: true });
      for (const plan of samplePlans()) batch.set(doc(this.db, "users", this.uid, "plans", plan.id), plan);
      await deadline(batch.commit());
    }
    const plans = collection(this.db, "users", this.uid, "plans");
    if (!offline) {
      const first = await deadline(getDocsFromServer(plans));
      if (generation !== this.generation) return;
      update({ plans: first.docs.map(item => decodePlan(item.id, item.data())), fromCache: false, pendingWrites: first.metadata.hasPendingWrites });
    }
    if (generation !== this.generation) return;
    this.unsubscribe = onSnapshot(plans, { includeMetadataChanges: true }, snapshot => {
      try {
        update({ plans: snapshot.docs.map(item => decodePlan(item.id, item.data())), fromCache: snapshot.metadata.fromCache, pendingWrites: snapshot.metadata.hasPendingWrites });
      } catch (error) { fail(error); }
    }, fail);
  }

  save(plan: Plan): Promise<void> {
    if (!this.db || !this.uid) return Promise.reject(new Error("Firebase is not connected."));
    return setDoc(doc(this.db, "users", this.uid, "plans", plan.id), plan);
  }

  importPlans(plans: Plan[]): Promise<void> {
    if (!this.db || !this.uid) return Promise.reject(new Error("Firebase is not connected."));
    const batch = writeBatch(this.db);
    for (const plan of plans) batch.set(doc(this.db, "users", this.uid, "plans", plan.id), plan);
    return batch.commit();
  }

  stop(): void { this.generation++; this.unsubscribe?.(); }
}
