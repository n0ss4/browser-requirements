/**
 * Global singleton objects and the Web API interface they are an instance of.
 * This is naming (code → dataset key), not support data: versions always come from BCD.
 */
export const GLOBAL_SINGLETONS: Readonly<Record<string, string>> = {
  navigator: 'Navigator',
  document: 'Document',
  window: 'Window',
  self: 'Window',
  location: 'Location',
  history: 'History',
  screen: 'Screen',
  crypto: 'Crypto',
  performance: 'Performance',
  localStorage: 'Storage',
  sessionStorage: 'Storage',
  customElements: 'CustomElementRegistry',
  visualViewport: 'VisualViewport',
  caches: 'CacheStorage',
  indexedDB: 'IDBFactory',
};
