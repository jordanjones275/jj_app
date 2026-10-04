// Optional integration check against this project's live Firebase database.
// Creates five public sample plans under a new anonymous test identity.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, signInAnonymously } = require('firebase/auth');
const { getFirestore, doc, collection, writeBatch, getDocsFromServer,
  getDocFromServer, updateDoc, terminate } = require('firebase/firestore');

(async () => {
  const configText = fs.readFileSync('src/environments/firebase-config.ts', 'utf8');
  const config = Object.fromEntries([...configText.matchAll(/(apiKey|authDomain|projectId|appId):\s*"([^"]+)"/g)]
    .map(match => [match[1], match[2]]));
  const app = initializeApp(config, 'integration-check');
  const auth = getAuth(app);
  const user = (await signInAnonymously(auth)).user;
  const db = getFirestore(app);
  const names = ['Morning Walk', 'Soccer Practice', 'Garden Work', 'Weekend Hike', 'Family Cookout'];
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', user.uid), { initialized: true });
  names.forEach((activityName, index) => batch.set(doc(db, 'users', user.uid, 'plans', `sample-${index + 1}`), {
    id: `sample-${index + 1}`, activityName, locationName: 'Lincoln, Nebraska (public sample)',
    plannedDate: '2026-10-09T16:00', latitude: 40.8136, longitude: -96.7026,
    maxRainChance: 40, minTemperature: 60, status: 'scheduled',
  }));
  await batch.commit();
  const plans = await getDocsFromServer(collection(db, 'users', user.uid, 'plans'));
  assert.equal(plans.size, 5);
  assert.equal(plans.metadata.fromCache, false);
  assert.deepEqual(plans.docs.map(item => item.data().activityName).sort(), names.sort());
  console.log('PASS: five plan documents retrieved from the Firebase server');
  const plan = doc(db, 'users', user.uid, 'plans', 'sample-1');
  await updateDoc(plan, { status: 'completed', maxRainChance: 35 });
  assert.equal((await getDocFromServer(plan)).data().status, 'completed');
  assert.equal((await getDocFromServer(plan)).data().maxRainChance, 35);
  console.log('PASS: edit and completion persisted on the server');
  await assert.rejects(updateDoc(plan, { latitude: 1000 }), error => error.code === 'permission-denied');
  await assert.rejects(updateDoc(plan, { extraField: 'invalid' }), error => error.code === 'permission-denied');
  await assert.rejects(getDocFromServer(doc(db, 'users', 'other-installation', 'plans', 'sample-1')),
    error => error.code === 'permission-denied');
  console.log('PASS: invalid coordinates, extra fields, and another user path rejected');
  await updateDoc(plan, { status: 'scheduled', maxRainChance: 40 });
  await terminate(db);
  await deleteApp(app);
})().catch(error => { console.error(error.code || error.message); process.exitCode = 1; });
