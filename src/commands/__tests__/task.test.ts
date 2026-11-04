import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTaskCommand } from '../task.js';

// Create mock functions
const mockExportTasks = vi.fn().mockResolvedValue([
  {
    folder: null,
    project: 'TestProject',
    tasks: [
      {
        id: 'task-1',
        name: 'Completed Task',
        status: 'completed',
        completionDate: '2026-06-10T10:00:00Z',
      },
    ],
  },
]);

const mockCreateTask = vi.fn().mockResolvedValue({
  id: 'new-task-id',
  name: 'New Task',
});

const mockListTasks = vi.fn().mockResolvedValue([{ id: 'task-1', name: 'Task 1' }]);

const mockUpdateTask = vi.fn().mockResolvedValue({
  id: 'task-1',
  name: 'Updated Task',
});

const mockDeleteTask = vi.fn().mockImplementation(async (id: string) => ({ success: true, id }));

const mockGetTask = vi.fn().mockResolvedValue({
  id: 'task-1',
  name: 'Task 1',
});

const mockGetTaskStats = vi.fn().mockResolvedValue({
  totalTasks: 10,
  activeTasks: 5,
});

// Mock the OmniFocus class
vi.mock('../../lib/omnifocus.js', () => {
  return {
    OmniFocus: class {
      exportTasks = mockExportTasks;
      createTask = mockCreateTask;
      listTasks = mockListTasks;
      updateTask = mockUpdateTask;
      deleteTask = mockDeleteTask;
      getTask = mockGetTask;
      getTaskStats = mockGetTaskStats;
    },
  };
});

describe('task command', () => {
  let originalExitCode: string | number | null | undefined;

  beforeEach(() => {
    originalExitCode = process.exitCode;
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
  });

  describe('task export', () => {
    it('calls exportTasks with default options', async () => {
      const command = createTaskCommand();
      command.exitOverride();

      await new Promise<void>((resolve, reject) => {
        command
          .parseAsync(['node', 'test', 'export'])
          .then(() => resolve())
          .catch((err: Error) => {
            if (err.message.includes('exited')) {
              resolve();
            } else {
              reject(err);
            }
          });
      });

      expect(mockExportTasks).toHaveBeenCalledWith({
        project: undefined,
        from: undefined,
        to: undefined,
        includeDropped: undefined,
        includeCompleted: undefined,
      });
    });

    it('calls exportTasks with project filter', async () => {
      const command = createTaskCommand();
      command.exitOverride();

      await new Promise<void>((resolve, reject) => {
        command
          .parseAsync(['node', 'test', 'export', '--project', 'MyProject'])
          .then(() => resolve())
          .catch((err: Error) => {
            if (err.message.includes('exited')) {
              resolve();
            } else {
              reject(err);
            }
          });
      });

      expect(mockExportTasks).toHaveBeenCalledWith(
        expect.objectContaining({
          project: 'MyProject',
        })
      );
    });

    it('calls exportTasks with date range', async () => {
      const command = createTaskCommand();
      command.exitOverride();

      await new Promise<void>((resolve, reject) => {
        command
          .parseAsync(['node', 'test', 'export', '--from', '2026-06-01', '--to', '2026-06-10'])
          .then(() => resolve())
          .catch((err: Error) => {
            if (err.message.includes('exited')) {
              resolve();
            } else {
              reject(err);
            }
          });
      });

      expect(mockExportTasks).toHaveBeenCalledWith(
        expect.objectContaining({
          from: '2026-06-01',
          to: '2026-06-10',
        })
      );
    });

    it('calls exportTasks with include-dropped flag', async () => {
      const command = createTaskCommand();
      command.exitOverride();

      await new Promise<void>((resolve, reject) => {
        command
          .parseAsync(['node', 'test', 'export', '--include-dropped'])
          .then(() => resolve())
          .catch((err: Error) => {
            if (err.message.includes('exited')) {
              resolve();
            } else {
              reject(err);
            }
          });
      });

      expect(mockExportTasks).toHaveBeenCalledWith(
        expect.objectContaining({
          includeDropped: true,
        })
      );
    });
  });
});
