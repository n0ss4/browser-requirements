import { useState } from 'react';

// Server only: loaders never ship to the browser, so this must not appear in the client report.
export const loader = () => ({ server: Iterator.from([1, 2]).toArray() });

export default function Home() {
  const [items, setItems] = useState([3, 1, 2]);
  return <button onClick={() => setItems(items.toSorted((a, b) => a - b))}>{items.join(',')}</button>;
}
