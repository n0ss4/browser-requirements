import { lastBig } from 'lagging-lib';
import { double } from 'shaken-lib';

export const result = double(lastBig([1, 2, 3]));
