import { describe, expect, it } from 'vitest';
import { parseProjectJson, serializeProject } from '../src/domain/schema.ts';
import { cloneWithNewIds } from '../src/domain/model.ts';
import { generateSnowflake } from '../src/generators/index.ts';
import { loadSample } from './helpers.ts';

describe('JSON import/export', () => {
  it('round-trips the sample project losslessly', () => {
    const p = loadSample();
    const res = parseProjectJson(serializeProject(p));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.project).toEqual(p);
  });
  it('rejects invalid JSON with a friendly message', () => {
    const res = parseProjectJson('{not json');
    expect(res).toEqual({ ok: false, error: 'The file is not valid JSON.' });
  });
  it('rejects JSON that is not a project', () => {
    const res = parseProjectJson(JSON.stringify({ hello: 'world' }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/doesn't look like a DW Modeler project \(missing id, name/);
  });
  it('rejects bad enum values', () => {
    const p = loadSample() as unknown as { tables: { kind: string }[] };
    p.tables[0].kind = 'cube';
    expect(parseProjectJson(JSON.stringify(p)).ok).toBe(false);
  });
  it('fills defaults for optional fields', () => {
    const p = JSON.parse(serializeProject(loadSample()));
    delete p.layout;
    delete p.tables[0].physical;
    const res = parseProjectJson(JSON.stringify(p));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.project.layout).toEqual({});
      expect(res.project.tables[0].physical.dlc.formatVersion).toBe('2');
    }
  });
  it('duplicate (clone with new ids) produces identical DDL', () => {
    const p = loadSample();
    const c = cloneWithNewIds(p, p.name);
    expect(c.id).not.toBe(p.id);
    expect(c.tables[0].id).not.toBe(p.tables[0].id);
    expect(generateSnowflake(c)).toBe(generateSnowflake(p));
  });
});

import { LocalProjectRepository, MemoryStorage } from '../src/storage/localRepository.ts';

describe('LocalProjectRepository', () => {
  it('save / list / get / delete', async () => {
    const repo = new LocalProjectRepository(new MemoryStorage());
    const p = loadSample();
    await repo.save(p);
    expect((await repo.list()).map((s) => s.id)).toEqual([p.id]);
    expect(await repo.get(p.id)).toEqual(p);
    await repo.delete(p.id);
    expect(await repo.list()).toEqual([]);
    expect(await repo.get(p.id)).toBeNull();
  });
});
