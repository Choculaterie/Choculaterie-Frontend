import { Injectable, computed, signal } from '@angular/core';

@Injectable()
export class ImageRevealQueue {
    private readonly order = signal<string[]>([]);
    private readonly done = signal(new Set<string>());

    private readonly frontier = computed(() => {
        const order = this.order();
        const done = this.done();
        let i = 0;
        while (i < order.length && done.has(order[i])) i++;
        return i;
    });

    setOrder(ids: string[]): void {
        this.order.set(ids);
    }

    markDone(id: string): void {
        if (this.done().has(id)) return;
        this.done.update(set => new Set(set).add(id));
    }

    canLoad(id: string, ahead = 4): boolean {
        const i = this.order().indexOf(id);
        return i < 0 || i < this.frontier() + ahead;
    }

    isRevealed(id: string): boolean {
        const i = this.order().indexOf(id);
        return i < 0 || i < this.frontier();
    }
}
