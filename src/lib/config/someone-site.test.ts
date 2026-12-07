import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSomeoneSiteConfig } from './someone-site';

test('an absent section yields the defaults', () => {
  for (const raw of [undefined, null, {}]) {
    const resolved = normalizeSomeoneSiteConfig(raw);
    assert.equal(resolved.enabled, true);
    assert.equal(resolved.name, '某人');
    assert.deepEqual(resolved.bio, []);
    assert.deepEqual(resolved.photos, []);
    assert.deepEqual(resolved.milestones, []);
    assert.equal(resolved.since, '');
  }
});

test('photos keep src and caption; entries without src are dropped', () => {
  const resolved = normalizeSomeoneSiteConfig({
    photos: [{ src: '/img/images/1.webp', caption: '海边' }, { caption: '没有图' }, null, '/not/an/object'],
  });
  assert.deepEqual(resolved.photos, [{ src: '/img/images/1.webp', caption: '海边' }]);
});

test('milestones need a valid ISO date and a title, and come back chronological', () => {
  const resolved = normalizeSomeoneSiteConfig({
    milestones: [
      { date: '2026-12-01', title: '小站建立' },
      { date: 'not-a-date', title: '无效' },
      { date: '2026-01-01', title: '在一起' },
      { date: '2027-02-14', title: '' },
    ],
  });
  assert.deepEqual(
    resolved.milestones.map((m) => m.title),
    ['在一起', '小站建立'],
  );
});

test('bad dates on since/birthday are normalised to empty rather than thrown at the build', () => {
  const resolved = normalizeSomeoneSiteConfig({ since: '2026-1-1', birthday: 42 });
  assert.equal(resolved.since, '');
  assert.equal(resolved.birthday, '');
});

test('enabled: false turns the page off without deleting its content', () => {
  const resolved = normalizeSomeoneSiteConfig({
    enabled: false,
    name: '某人',
    bio: ['内容还在'],
  });
  assert.equal(resolved.enabled, false);
  assert.equal(resolved.name, '某人');
  assert.deepEqual(resolved.bio, ['内容还在']);
});
