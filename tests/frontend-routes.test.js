import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const srcRoot = path.join(projectRoot, 'src');

test('every lazy-loaded page used by App.jsx exists', async () => {
  const app = await readFile(path.join(srcRoot, 'App.jsx'), 'utf8');
  const imports = [...app.matchAll(/import\(["']([^"']+\.jsx)["']\)/g)]
    .map((match) => path.resolve(path.dirname(path.join(srcRoot, 'App.jsx')), match[1]));

  assert.ok(imports.length >= 10, 'expected the public and protected page set');
  for (const file of imports) assert.ok(existsSync(file), `missing route component: ${file}`);
});

test('dashboard documents remain isolated by account scope', async () => {
  const values = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (key) => values.has(key) ? values.get(key) : null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
  };
  const store = await import('../src/lib/dashboardStore.js');

  store.setDashboardScope('account-a');
  store.saveDocumentToLibrary({ documentId: 'doc-a', ownerUid: 'account-a', title: 'Private notes' });
  assert.equal(store.getSavedDocuments().length, 1);

  store.setDashboardScope('account-b');
  assert.deepEqual(store.getSavedDocuments(), []);
  store.saveDocumentToLibrary({ documentId: 'doc-b', ownerUid: 'account-b', title: 'Other notes' });

  store.setDashboardScope('account-a');
  assert.deepEqual(store.getSavedDocuments().map((doc) => doc.documentId), ['doc-a']);
});
