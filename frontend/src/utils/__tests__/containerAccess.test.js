import { describe, expect, it } from 'vitest';
import { canDeleteContainer, canEditContainer } from '../containerAccess';

const can = (permissions) => (permission) => permissions.includes(permission);
const MANAGER = can(['containers:update', 'containers:update_any', 'containers:delete']);
const OPERATOR = can(['containers:update']);
const VIEWER = can(['containers:read']);

describe('canEditContainer — même règle que le serveur (containerService)', () => {
  it('lets admin and supervisor edit any container, processed or not', () => {
    expect(canEditContainer(MANAGER, { id: 1 }, { created_by: 9, is_processed: true })).toBe(true);
  });

  it('lets an operator edit only the unprocessed containers he created', () => {
    const operator = { id: 2 };
    expect(canEditContainer(OPERATOR, operator, { created_by: 2, is_processed: false })).toBe(true);
    expect(canEditContainer(OPERATOR, operator, { created_by: 2, is_processed: true })).toBe(false);
    expect(canEditContainer(OPERATOR, operator, { created_by: 3, is_processed: false })).toBe(false);
    expect(canEditContainer(OPERATOR, operator, { created_by: null, is_processed: false })).toBe(false);
  });

  it('never lets a viewer edit', () => {
    expect(canEditContainer(VIEWER, { id: 4 }, { created_by: 4, is_processed: false })).toBe(false);
  });
});

describe('canDeleteContainer', () => {
  it('needs the permission and a container without history', () => {
    expect(canDeleteContainer(MANAGER, { is_processed: false })).toBe(true);
    expect(canDeleteContainer(MANAGER, { is_processed: true })).toBe(false);
    expect(canDeleteContainer(OPERATOR, { is_processed: false })).toBe(false);
  });

  it('is not offered for an unprocessed container that keeps a cancelled movement', () => {
    expect(canDeleteContainer(MANAGER, { is_processed: false, has_movements: true })).toBe(false);
  });
});
