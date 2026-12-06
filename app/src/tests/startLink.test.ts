import { describe, expect, it } from 'vitest';
import { taskFromStartLink } from '$lib/startLink';

describe('start link', () => {
  it('reads the task name and ignores anything else', () => {
    expect(taskFromStartLink('fuwa-focus://start?task=Lab%204')).toBe('Lab 4');
    expect(taskFromStartLink('fuwa-focus://start?task=')).toBe('');
    expect(taskFromStartLink('fuwa-focus://start')).toBe('');
    expect(taskFromStartLink('fuwa-focus://other?task=Lab')).toBeNull();
    expect(taskFromStartLink('https://example.com/start?task=Lab')).toBeNull();
    expect(taskFromStartLink('fuwafocus://pair?c=1')).toBeNull();
    expect(taskFromStartLink('not a link')).toBeNull();
  });

  it('cleans the name the same way as other names', () => {
    expect(taskFromStartLink('fuwa-focus://start?task=' + encodeURIComponent('  Lab \n 4  '))).toBe('Lab 4');
    expect(taskFromStartLink('fuwa-focus://start?task=' + encodeURIComponent('あ'.repeat(50)))).toBe('あ'.repeat(40));
  });
});
