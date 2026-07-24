export interface FlattenOptions {
    /** Separator for nested keys. Default: '.' */
    separator?: string;
    /** Maximum recursion depth. Default: 10 */
    maxDepth?: number;
    /** Key prefix (used internally). Default: '' */
    prefix?: string;
}

export interface UnflattenOptions {
    /** Separator used in the flat keys. Default: '.' */
    separator?: string;
}

/**
 * Flattens a nested object into a single-level object with dot-notation keys.
 */
export function flatten(obj: Record<string, any>, options?: FlattenOptions): Record<string, any>;

/**
 * Unflattens a flat object (dot-notation keys) back into a nested object.
 */
export function unflatten(flatObj: Record<string, any>, options?: UnflattenOptions): Record<string, any>;

/**
 * Standardizes an array of flat objects so they all have the same keys.
 * Missing keys are filled with null.
 */
export function standardizeKeys(arr: Record<string, any>[]): Record<string, any>[];

/**
 * Flattens an array of nested objects and standardizes their keys.
 * Ready to be converted to CSV rows.
 */
export function flattenArray(data: Record<string, any>[], options?: FlattenOptions): Record<string, any>[];
