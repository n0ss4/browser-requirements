import './polyfills.js';
import { lastBig } from 'late-dep';
import { lastIndex } from './guarded.js';
import { sorted } from './list/sort.js';

console.log(sorted([3, 1, 2]), lastBig([1, 2, 3]), lastIndex([1, 2]), [1, 2].at(-1));
