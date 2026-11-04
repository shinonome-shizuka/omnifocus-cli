import { expect, it } from 'vitest';
import vm from 'node:vm';
import { OmniFocus } from '../omnifocus.js';

it('prefers exact task IDs over names and rejects duplicate names', () => {
  const context = vm.createContext({
    flattenedTasks: [
      { id: { primaryKey: 'other' }, name: 'target' },
      { id: { primaryKey: 'target' }, name: 'duplicate' },
      { id: { primaryKey: 'third' }, name: 'duplicate' },
    ],
  });
  vm.runInContext(new OmniFocus()['OMNI_HELPERS'], context);
  expect(vm.runInContext('findTask("target").id.primaryKey', context)).toBe('target');
  expect(() => vm.runInContext('findTask("duplicate")', context)).toThrow(/target, third/);
  expect(() => vm.runInContext('findTask("missing")', context)).toThrow(/Task not found/);
});

it('serializes complete folder ancestry and handles the root', () => {
  const context = vm.createContext({
    folder: { name: 'Child', parent: { name: 'Root', parent: null } },
  });
  vm.runInContext(new OmniFocus()['OMNI_HELPERS'], context);
  expect(vm.runInContext('getFolderPath(folder)', context)).toBe('Root / Child');
  expect(vm.runInContext('getFolderPath(null)', context)).toBeNull();
});
