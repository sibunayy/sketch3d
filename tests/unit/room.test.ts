import { describe, expect, it } from 'vitest';
import { createStore } from '../../src/app/state';
import { createDoc } from '../../src/core/doc/schema';
import { makeDoc, makePart } from './helpers/docs';

describe('room', () => {
  it('a new empty toy starts in the drawing room', () => {
    expect(createStore(createDoc()).room.value).toBe('draw');
  });

  it('a toy with parts starts in the 3D room', () => {
    expect(createStore(makeDoc([makePart({ id: 'a' })])).room.value).toBe('3d');
  });

  it('loading a toy picks the room by whether it has parts', () => {
    const s = createStore(createDoc());
    s.load(makeDoc([makePart({ id: 'a' })]));
    expect(s.room.value).toBe('3d');
    s.load(createDoc());
    expect(s.room.value).toBe('draw');
  });
});

describe('tool on a new toy', () => {
  it('an empty toy starts with Draw chosen, one with parts with Pick', () => {
    expect(createStore(createDoc()).tool.value).toBe('draw');
    expect(createStore(makeDoc([makePart({ id: 'a' })])).tool.value).toBe('select');
  });
});
