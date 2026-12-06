import 'core-js/actual/array/to-sorted';
import './polyfills';
import { lastBig } from 'late-dep';
import { swap } from '@scope/scoped-dep';
import { highest, reversed, sorted } from './list';

export const pick = (o?: { a?: number }) => o?.a ?? 0;

console.log(pick({ a: 1 }), sorted([3, 1, 2]), highest([1, 2]), reversed([1, 2]), lastBig([1, 2, 3]), swap('aa'));
