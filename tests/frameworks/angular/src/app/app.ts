import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-root',
  template: `<button (click)="sort()">{{ items().join(',') }}</button>`,
})
export class App {
  items = signal([3, 1, 2]);
  sort() {
    this.items.set(this.items().toSorted((a, b) => a - b));
  }
}
