'use client';
import { useState } from 'react';

export function Sorted() {
  const [items, setItems] = useState([3, 1, 2]);
  return <button onClick={() => setItems(items.toSorted((a, b) => a - b))}>{items.join(',')}</button>;
}
