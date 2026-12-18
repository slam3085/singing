import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "../app/card-layout.mjs";

test("[4] single note", () => {
  assert.deepEqual(layout([{ degree: 4, beats: 1 }]), {
    total: 1,
    rows: 1,
    bars: [{ column: 1, span: 1, row: 1 }],
  });
});

test("[6] single note", () => {
  assert.deepEqual(layout([{ degree: 6, beats: 2 }]), {
    total: 2,
    rows: 1,
    bars: [{ column: 1, span: 2, row: 1 }],
  });
});

test("[1,1,2] degrees", () => {
  assert.deepEqual(
    layout([
      { degree: 1, beats: 1 },
      { degree: 1, beats: 1 },
      { degree: 2, beats: 2 },
    ]),
    {
      total: 4,
      rows: 2,
      bars: [
        { column: 1, span: 1, row: 2 },
        { column: 2, span: 1, row: 2 },
        { column: 3, span: 2, row: 1 },
      ],
    }
  );
});

test("[2,2] degrees", () => {
  assert.deepEqual(
    layout([
      { degree: 2, beats: 1 },
      { degree: 2, beats: 1 },
    ]),
    {
      total: 2,
      rows: 1,
      bars: [
        { column: 1, span: 1, row: 1 },
        { column: 2, span: 1, row: 1 },
      ],
    }
  );
});

test("rising scale", () => {
  assert.deepEqual(
    layout([
      { degree: 1, beats: 1 },
      { degree: 2, beats: 1 },
      { degree: 3, beats: 1 },
    ]),
    {
      total: 3,
      rows: 3,
      bars: [
        { column: 1, span: 1, row: 3 },
        { column: 2, span: 1, row: 2 },
        { column: 3, span: 1, row: 1 },
      ],
    }
  );
});

test("falling scale", () => {
  assert.deepEqual(
    layout([
      { degree: 3, beats: 1 },
      { degree: 2, beats: 1 },
      { degree: 1, beats: 1 },
    ]),
    {
      total: 3,
      rows: 3,
      bars: [
        { column: 1, span: 1, row: 1 },
        { column: 2, span: 1, row: 2 },
        { column: 3, span: 1, row: 3 },
      ],
    }
  );
});

test("repeated degree", () => {
  assert.deepEqual(
    layout([
      { degree: 5, beats: 1 },
      { degree: 5, beats: 1 },
      { degree: 5, beats: 1 },
    ]),
    {
      total: 3,
      rows: 1,
      bars: [
        { column: 1, span: 1, row: 1 },
        { column: 2, span: 1, row: 1 },
        { column: 3, span: 1, row: 1 },
      ],
    }
  );
});

test("spans longer than one beat", () => {
  assert.deepEqual(
    layout([
      { degree: 1, beats: 2 },
      { degree: 3, beats: 3 },
      { degree: 2, beats: 1 },
    ]),
    {
      total: 6,
      rows: 3,
      bars: [
        { column: 1, span: 2, row: 3 },
        { column: 3, span: 3, row: 1 },
        { column: 6, span: 1, row: 2 },
      ],
    }
  );
});

test("full range 1..12", () => {
  const result = layout([
    { degree: 1, beats: 1 },
    { degree: 12, beats: 1 },
  ]);
  assert.equal(result.total, 2);
  assert.equal(result.rows, 12);
  assert.equal(result.bars[0].row, 12);
  assert.equal(result.bars[1].row, 1);
});

test("empty array throws", () => {
  assert.throws(() => layout([]), TypeError);
});

test("bad degree throws", () => {
  assert.throws(() => layout([{ degree: 0, beats: 1 }]), TypeError);
  assert.throws(() => layout([{ degree: 13, beats: 1 }]), TypeError);
  assert.throws(() => layout([{ degree: 1.5, beats: 1 }]), TypeError);
});

test("bad beats throws", () => {
  assert.throws(() => layout([{ degree: 1, beats: 0 }]), TypeError);
  assert.throws(() => layout([{ degree: 1, beats: -1 }]), TypeError);
});
