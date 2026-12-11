// Newest feature: Array.prototype.toSorted (Chrome 110, Firefox 115, Safari 16).
const sorted = [3, 1, 2].toSorted();
document.getElementById('app')!.textContent = sorted.join(', ');
