import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  computeCutoffApple,
  buildSql,
  filterMessages,
  truncate,
  APPLE_EPOCH_BASE,
  type ScanMessage,
  type ScanState,
} from '../messages.js';

describe('messages scan pure functions', () => {
  describe('truncate', () => {
    it('returns original string if within max length', () => {
      expect(truncate('hello', 10)).toBe('hello');
    });

    it('truncates and appends ellipsis if over max length', () => {
      expect(truncate('hello world', 8)).toBe('hello wo...');
    });
  });

  describe('computeCutoffApple', () => {
    it('computes correct cutoff for 0 hours (now)', () => {
      const now = Date.now();
      const cutoff = computeCutoffApple(0);
      const expected = Math.floor((now - APPLE_EPOCH_BASE) * 1000000);
      expect(cutoff).toBeCloseTo(expected, -3); // Allow some ms difference
    });

    it('computes correct cutoff for 24 hours', () => {
      const cutoff24 = computeCutoffApple(24);
      const cutoff0 = computeCutoffApple(0);
      const diff = cutoff0 - cutoff24;
      const expected = 24 * 3600 * 1000 * 1000000;
      expect(diff).toBe(expected);
    });
  });

  describe('buildSql', () => {
    it('includes cutoff and limit in SQL', () => {
      const sql = buildSql(12345, 100);
      expect(sql).toContain('m.date > 12345');
      expect(sql).toContain('LIMIT 100');
    });

    it('includes required columns', () => {
      const sql = buildSql(0, 10);
      expect(sql).toContain('m.ROWID');
      expect(sql).toContain('m.text');
      expect(sql).toContain('m.date');
      expect(sql).toContain('h.id');
      expect(sql).toContain('m.is_from_me');
    });
  });

  describe('filterMessages', () => {
    const baseMsg: ScanMessage = {
      ROWID: 1,
      text: '快递已到达',
      date: 700000000000000,
      id: 'sender1',
      is_from_me: 0,
    };

    it('matches messages containing keyword', () => {
      const matched = filterMessages([baseMsg], ['快递'], {});
      expect(matched).toHaveLength(1);
      expect(matched[0].text).toBe('快递已到达');
      expect(matched[0].sender).toBe('sender1');
    });

    it('ignores messages from self', () => {
      const msg = { ...baseMsg, is_from_me: 1 };
      const matched = filterMessages([msg], ['快递'], {});
      expect(matched).toHaveLength(0);
    });

    it('ignores messages without text', () => {
      const msg = { ...baseMsg, text: '' };
      const matched = filterMessages([msg], ['快递'], {});
      expect(matched).toHaveLength(0);
    });

    it('ignores already seen messages', () => {
      const state: ScanState = { 1: true };
      const matched = filterMessages([baseMsg], ['快递'], state);
      expect(matched).toHaveLength(0);
    });

    it('matches any of multiple keywords', () => {
      const msg1 = { ...baseMsg, text: '银行通知' };
      const msg2 = { ...baseMsg, text: '快递已到达' };
      const matched = filterMessages([msg1, msg2], ['快递', '银行'], {});
      expect(matched).toHaveLength(2);
    });

    it('does not match unrelated messages', () => {
      const msg = { ...baseMsg, text: '普通消息' };
      const matched = filterMessages([msg], ['快递', '银行'], {});
      expect(matched).toHaveLength(0);
    });

    it('converts apple epoch date to ISO string', () => {
      const matched = filterMessages([baseMsg], ['快递'], {});
      expect(matched[0].date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });

    it('uses unknown sender when id is null', () => {
      const msg = { ...baseMsg, id: null };
      const matched = filterMessages([msg], ['快递'], {});
      expect(matched[0].sender).toBe('unknown');
    });
  });
});
