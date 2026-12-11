// Hand-written polyfill: recognized as an install pattern.
if (!Array.prototype.at) {
  Array.prototype.at = function at(index) {
    const i = index < 0 ? this.length + index : index;
    return this[i];
  };
}
