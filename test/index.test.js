const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { flatten, unflatten, standardizeKeys, flattenArray } = require('../index');

// ─── flatten ───────────────────────────────────────────────

describe('flatten', () => {
    it('flattens a simple nested object', () => {
        const input = { user: { name: 'John', address: { city: 'Kyiv' } } };
        const expected = { 'user.name': 'John', 'user.address.city': 'Kyiv' };
        assert.deepStrictEqual(flatten(input), expected);
    });

    it('flattens arrays with numeric indices', () => {
        const input = { tags: ['a', 'b', 'c'] };
        const expected = { 'tags.0': 'a', 'tags.1': 'b', 'tags.2': 'c' };
        assert.deepStrictEqual(flatten(input), expected);
    });

    it('flattens arrays of objects', () => {
        const input = { users: [{ name: 'John' }, { name: 'Jane' }] };
        const expected = { 'users.0.name': 'John', 'users.1.name': 'Jane' };
        assert.deepStrictEqual(flatten(input), expected);
    });

    it('handles flat objects (no nesting)', () => {
        const input = { name: 'John', age: 30 };
        assert.deepStrictEqual(flatten(input), input);
    });

    it('handles empty objects', () => {
        assert.deepStrictEqual(flatten({}), {});
    });

    it('handles null and undefined input', () => {
        assert.deepStrictEqual(flatten(null), {});
        assert.deepStrictEqual(flatten(undefined), {});
    });

    it('handles empty arrays', () => {
        const input = { items: [] };
        assert.deepStrictEqual(flatten(input), { 'items': '' });
    });

    it('respects custom separator', () => {
        const input = { user: { name: 'John' } };
        const expected = { 'user_name': 'John' };
        assert.deepStrictEqual(flatten(input, { separator: '_' }), expected);
    });

    it('respects maxDepth and stops recursion', () => {
        const input = { a: { b: { c: { d: 'deep' } } } };
        const result = flatten(input, { maxDepth: 2 });
        // At depth 2, the key "a.b.c" should hit the limit
        assert.ok(Object.values(result).some(v => v === '[MAX_DEPTH exceeded]'));
    });

    it('handles mixed nested structures', () => {
        const input = {
            id: 1,
            user: { name: 'John', scores: [90, 85] },
            active: true,
        };
        const expected = {
            'id': 1,
            'user.name': 'John',
            'user.scores.0': 90,
            'user.scores.1': 85,
            'active': true,
        };
        assert.deepStrictEqual(flatten(input), expected);
    });

    it('handles values with special types (booleans, numbers, null)', () => {
        const input = { a: true, b: false, c: 0, d: null, e: '' };
        const expected = { a: true, b: false, c: 0, d: null, e: '' };
        assert.deepStrictEqual(flatten(input), expected);
    });
});

// ─── unflatten ─────────────────────────────────────────────

describe('unflatten', () => {
    it('unflattens dot-notation keys back to nested object', () => {
        const input = { 'user.name': 'John', 'user.address.city': 'Kyiv' };
        const expected = { user: { name: 'John', address: { city: 'Kyiv' } } };
        assert.deepStrictEqual(unflatten(input), expected);
    });

    it('reconstructs arrays from numeric indices', () => {
        const input = { 'tags.0': 'a', 'tags.1': 'b', 'tags.2': 'c' };
        const result = unflatten(input);
        assert.deepStrictEqual(result, { tags: ['a', 'b', 'c'] });
    });

    it('handles custom separator', () => {
        const input = { 'user_name': 'John', 'user_city': 'Kyiv' };
        const expected = { user: { name: 'John', city: 'Kyiv' } };
        assert.deepStrictEqual(unflatten(input, { separator: '_' }), expected);
    });

    it('auto-detects numeric strings', () => {
        const input = { 'age': '30' };
        const result = unflatten(input);
        assert.strictEqual(result.age, 30);
    });

    it('auto-detects boolean strings', () => {
        const input = { 'active': 'true', 'deleted': 'false' };
        const result = unflatten(input);
        assert.strictEqual(result.active, true);
        assert.strictEqual(result.deleted, false);
    });

    it('preserves leading zeros as strings', () => {
        const input = { 'zipcode': '01234' };
        const result = unflatten(input);
        assert.strictEqual(result.zipcode, '01234');
    });

    it('skips empty string and null values', () => {
        const input = { 'a': 'hello', 'b': '', 'c': null };
        const result = unflatten(input);
        assert.deepStrictEqual(result, { a: 'hello' });
    });
});

// ─── security: prototype pollution ─────────────────────────

describe('unflatten: prototype pollution protection', () => {
    it('ignores __proto__ path (reported PoC)', () => {
        const result = unflatten(JSON.parse('{"__proto__.polluted": "yes"}'));
        assert.strictEqual({}.polluted, undefined);
        assert.strictEqual(Object.prototype.polluted, undefined);
        assert.deepStrictEqual(result, {});
    });

    it('ignores constructor.prototype path', () => {
        unflatten({ 'constructor.prototype.polluted': 'yes' });
        assert.strictEqual({}.polluted, undefined);
    });

    it('ignores unsafe segments anywhere in the path, including the last one', () => {
        const result = unflatten({
            'a.__proto__.polluted': 'yes',
            'a.b.__proto__': 'yes',
            'a.prototype': 'yes',
            'a.constructor': 'yes',
            '__proto__': 'yes',
        });
        assert.strictEqual({}.polluted, undefined);
        assert.strictEqual(Object.getPrototypeOf(result), Object.prototype);
        assert.deepStrictEqual(result, {});
    });

    it('ignores unsafe keys with a custom separator', () => {
        unflatten({ '__proto___polluted': 'yes' }, { separator: '___' });
        assert.strictEqual({}.polluted, undefined);
    });

    it('still unflattens safe keys next to unsafe ones', () => {
        const result = unflatten({ '__proto__.polluted': 'yes', 'user.name': 'John' });
        assert.strictEqual({}.polluted, undefined);
        assert.deepStrictEqual(result, { user: { name: 'John' } });
    });
});

// ─── round-trip ────────────────────────────────────────────

describe('round-trip (flatten → unflatten)', () => {
    it('preserves data through flatten → unflatten cycle', () => {
        const original = {
            user: { name: 'John', address: { city: 'Kyiv', zip: 1001 } },
            active: true,
        };
        const flat = flatten(original);
        const restored = unflatten(flat);
        assert.deepStrictEqual(restored, original);
    });

    it('preserves arrays through round-trip', () => {
        const original = { tags: ['js', 'node'], count: 2 };
        const flat = flatten(original);
        const restored = unflatten(flat);
        assert.deepStrictEqual(restored, original);
    });
});

// ─── standardizeKeys ──────────────────────────────────────

describe('standardizeKeys', () => {
    it('fills missing keys with null', () => {
        const input = [{ a: 1, b: 2 }, { a: 3, c: 4 }];
        const result = standardizeKeys(input);
        assert.strictEqual(result[0].c, null);
        assert.strictEqual(result[1].b, null);
    });

    it('preserves all existing values', () => {
        const input = [{ x: 10 }, { x: 20 }];
        const result = standardizeKeys(input);
        assert.strictEqual(result[0].x, 10);
        assert.strictEqual(result[1].x, 20);
    });
});

// ─── flattenArray ─────────────────────────────────────────

describe('flattenArray', () => {
    it('flattens and standardizes an array of nested objects', () => {
        const input = [
            { user: { name: 'John' }, age: 30 },
            { user: { name: 'Jane', city: 'London' }, age: 25 },
        ];
        const result = flattenArray(input);

        assert.strictEqual(result.length, 2);
        assert.strictEqual(result[0]['user.name'], 'John');
        assert.strictEqual(result[0]['user.city'], null); // missing → null
        assert.strictEqual(result[1]['user.city'], 'London');
    });
});
