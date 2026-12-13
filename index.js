'use strict';

const DEFAULT_MAX_DEPTH = 10;

// Path segments that would let an input key reach and modify Object.prototype
// (prototype pollution). Any flat key containing one of them is ignored.
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function _isUnsafePath(path) {
    return path.some(segment => UNSAFE_KEYS.has(segment));
}

/**
 * Flattens a nested object into a single-level object with dot-notation keys.
 *
 * @param {Object} obj - The object to flatten
 * @param {Object} [options] - Options
 * @param {string} [options.separator='.'] - Separator for nested keys
 * @param {number} [options.maxDepth=10] - Maximum recursion depth (protection against circular refs)
 * @param {string} [options.prefix=''] - Key prefix (used internally for recursion)
 * @returns {Object} A flat object with dot-notation keys
 *
 * @example
 * flatten({ user: { name: 'John', address: { city: 'Kyiv' } } })
 * // => { 'user.name': 'John', 'user.address.city': 'Kyiv' }
 */
function flatten(obj, options = {}) {
    const separator = options.separator || '.';
    const maxDepth = options.maxDepth !== undefined ? options.maxDepth : DEFAULT_MAX_DEPTH;
    const prefix = options.prefix || '';

    return _flattenRecursive(obj, prefix, separator, maxDepth, 0);
}

function _flattenRecursive(obj, prefix, separator, maxDepth, depth) {
    if (depth > maxDepth) {
        return { [prefix || '(too deep)']: '[MAX_DEPTH exceeded]' };
    }

    const result = {};

    // Handle null, undefined or primitive types
    if (obj === null || obj === undefined) return result;
    if (typeof obj !== 'object') {
        result[prefix || 'value'] = obj;
        return result;
    }

    for (const key in obj) {
        if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;

        const newKey = prefix ? `${prefix}${separator}${key}` : key;
        const value = obj[key];

        if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
            Object.assign(result, _flattenRecursive(value, newKey, separator, maxDepth, depth + 1));
        } else if (Array.isArray(value)) {
            if (value.length === 0) {
                result[newKey] = '';
            } else {
                value.forEach((item, index) => {
                    if (item !== null && typeof item === 'object') {
                        Object.assign(result, _flattenRecursive(item, `${newKey}${separator}${index}`, separator, maxDepth, depth + 1));
                    } else {
                        result[`${newKey}${separator}${index}`] = item;
                    }
                });
            }
        } else {
            result[newKey] = value;
        }
    }
    return result;
}

/**
 * Unflattens a flat object (dot-notation keys) back into a nested object.
 * Keys whose path contains `__proto__`, `constructor` or `prototype` are
 * ignored, so untrusted input (e.g. CSV headers) cannot pollute prototypes.
 *
 * @param {Object} flatObj - The flat object to unflatten
 * @param {Object} [options] - Options
 * @param {string} [options.separator='.'] - Separator used in the flat keys
 * @returns {Object} A nested object
 *
 * @example
 * unflatten({ 'user.name': 'John', 'user.address.city': 'Kyiv' })
 * // => { user: { name: 'John', address: { city: 'Kyiv' } } }
 */
function unflatten(flatObj, options = {}) {
    const separator = options.separator || '.';
    const result = {};

    for (const flatKey in flatObj) {
        if (!Object.prototype.hasOwnProperty.call(flatObj, flatKey)) continue;

        let value = flatObj[flatKey];

        // Skip empty values
        if (value === '' || value === null) continue;

        // Auto-detect types from strings
        if (typeof value === 'string') {
            const lower = value.toLowerCase();
            if (lower === 'true') value = true;
            else if (lower === 'false') value = false;
            else if (lower === 'null') value = null;
            else if (!isNaN(Number(value)) && value.trim() !== '') {
                const num = Number(value);
                if (String(num) === value.trim()) {
                    value = num;
                }
            }
        }

        // Split the key by separator
        const escapedSep = separator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const path = flatKey.split(new RegExp(escapedSep));

        // Skip keys like '__proto__.polluted' or 'constructor.prototype.x'
        if (_isUnsafePath(path)) continue;

        _setNestedValue(result, path, value);
    }

    return _cleanArrays(result);
}

function _setNestedValue(obj, path, value) {
    // Defense in depth: never walk into or write to prototype-related keys
    if (_isUnsafePath(path)) return;

    let current = obj;
    for (let i = 0; i < path.length - 1; i++) {
        const key = path[i];
        const nextKey = path[i + 1];

        if (!current[key] || typeof current[key] !== 'object') {
            current[key] = /^\d+$/.test(nextKey) ? [] : {};
        }
        current = current[key];
    }
    current[path[path.length - 1]] = value;
}

function _cleanArrays(obj) {
    if (obj === null || typeof obj !== 'object') return obj;

    const keys = Object.keys(obj);
    if (keys.length > 0 && keys.every(key => /^\d+$/.test(key))) {
        const arr = [];
        keys.forEach(key => {
            arr[parseInt(key, 10)] = _cleanArrays(obj[key]);
        });
        return arr;
    }

    for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
            obj[key] = _cleanArrays(obj[key]);
        }
    }
    return obj;
}

/**
 * Standardizes an array of flat objects so they all have the same keys.
 * Missing keys are filled with null.
 *
 * @param {Array<Object>} arr - Array of flat objects
 * @returns {Array<Object>} Standardized array where every object has every key
 *
 * @example
 * standardizeKeys([{ a: 1, b: 2 }, { a: 3, c: 4 }])
 * // => [{ a: 1, b: 2, c: null }, { a: 3, b: null, c: 4 }]
 */
function standardizeKeys(arr) {
    const allKeys = new Set();
    arr.forEach(obj => {
        Object.keys(obj).forEach(key => allKeys.add(key));
    });

    return arr.map(obj => {
        const newObj = {};
        allKeys.forEach(key => {
            newObj[key] = obj[key] !== undefined ? obj[key] : null;
        });
        return newObj;
    });
}

/**
 * Flattens an array of nested objects and standardizes their keys.
 * Ready to be converted to CSV rows.
 *
 * @param {Array<Object>} data - Array of nested objects
 * @param {Object} [options] - Options (same as flatten)
 * @returns {Array<Object>} Array of flat, standardized objects
 *
 * @example
 * flattenArray([
 *   { user: { name: 'John' }, age: 30 },
 *   { user: { name: 'Jane', city: 'London' }, age: 25 }
 * ])
 * // => [
 * //   { 'user.name': 'John', 'user.city': null, age: 30 },
 * //   { 'user.name': 'Jane', 'user.city': 'London', age: 25 }
 * // ]
 */
function flattenArray(data, options = {}) {
    const flatArray = data.map(item => flatten(item, options));
    return standardizeKeys(flatArray);
}

module.exports = {
    flatten,
    unflatten,
    standardizeKeys,
    flattenArray,
};
