import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createProjectCommand } from '../project.js';

// Create a mock instance that will be used by the command
const mockAddTagToProject = vi.fn().mockResolvedValue({
  id: 'test-id',
  name: 'TestProject',
  tags: ['existing-tag', 'new-tag'],
  status: 'active',
  folder: null,
  sequential: false,
  taskCount: 5,
  remainingCount: 3,
});

const mockClearProjectTasks = vi.fn().mockResolvedValue({
  count: 5,
  project: 'TestProject',
});

const mockListProjectTasks = vi.fn().mockResolvedValue([
  { id: 'task-1', name: 'Task 1' },
  { id: 'task-2', name: 'Task 2' },
]);

const mockDeleteProject = vi.fn().mockResolvedValue(undefined);

// Mock the OmniFocus class
vi.mock('../../lib/omnifocus.js', () => {
  return {
    OmniFocus: class {
      addTagToProject = mockAddTagToProject;
      clearProjectTasks = mockClearProjectTasks;
      listProjectTasks = mockListProjectTasks;
      deleteProject = mockDeleteProject;
    },
  };
});

describe('project command', () => {
  let originalExitCode: string | number | null | undefined;

  beforeEach(() => {
    originalExitCode = process.exitCode;
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
  });

  describe('project tag', () => {
    it('calls addTagToProject with correct arguments', async () => {
      const command = createProjectCommand();
      command.exitOverride();

      await new Promise<void>((resolve, reject) => {
        command
          .parseAsync(['node', 'test', 'tag', 'TestProject', 'new-tag'])
          .then(() => resolve())
          .catch((err: Error) => {
            if (err.message.includes('exited')) {
              resolve();
            } else {
              reject(err);
            }
          });
      });

      expect(mockAddTagToProject).toHaveBeenCalledWith('TestProject', 'new-tag');
    });
  });

  describe('project clear', () => {
    it('shows dry-run result by default', async () => {
      const command = createProjectCommand();
      command.exitOverride();

      await new Promise<void>((resolve, reject) => {
        command
          .parseAsync(['node', 'test', 'clear', 'TestProject'])
          .then(() => resolve())
          .catch((err: Error) => {
            if (err.message.includes('exited')) {
              resolve();
            } else {
              reject(err);
            }
          });
      });

      // dry-run: should NOT call clearProjectTasks
      expect(mockClearProjectTasks).not.toHaveBeenCalled();
      // dry-run: should call listProjectTasks
      expect(mockListProjectTasks).toHaveBeenCalledWith('TestProject');
    });

    it('calls clearProjectTasks when --apply is passed', async () => {
      const command = createProjectCommand();
      command.exitOverride();

      await new Promise<void>((resolve, reject) => {
        command
          .parseAsync(['node', 'test', 'clear', 'TestProject', '--apply'])
          .then(() => resolve())
          .catch((err: Error) => {
            if (err.message.includes('exited')) {
              resolve();
            } else {
              reject(err);
            }
          });
      });

      expect(mockClearProjectTasks).toHaveBeenCalledWith('TestProject');
    });
  });
});
