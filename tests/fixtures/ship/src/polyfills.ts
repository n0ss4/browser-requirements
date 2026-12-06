// Hand-written polyfill: recognized as an install pattern.
if (!Array.prototype.at) {
  Array.prototype.at = function at<T>(this: T[], index: number) {
    const i = index < 0 ? this.length + index : index;
    return this[i];
  };
}
