import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { Day, DayCount } from '../admin-api.service';

/** How many people used the app on each day. Days rebuilt from older data are drawn paler. */
@Component({
  selector: 'app-daily-chart',
  imports: [DatePipe, DecimalPipe],
  templateUrl: './daily-chart.component.html',
  styleUrl: './daily-chart.component.scss',
})
export class DailyChartComponent {
  days = input.required<DayCount[]>();
  recordedFrom = input.required<Day | null>();

  readonly shown = signal<number | null>(null);
  readonly top = computed(() => niceTop(Math.max(0, ...this.days().map(day => day.active))));
  readonly ticks = computed(() => [this.top(), this.top() / 2, 0]);
  readonly hasRebuilt = computed(() => this.days().some(day => this.isRebuilt(day)));

  isRebuilt(day: DayCount): boolean {
    const from = this.recordedFrom();
    return from === null || day.day < from;
  }

  height(day: DayCount): number {
    return (day.active / this.top()) * 100;
  }

  /** Under every seventh column, counted back from today. */
  hasLabel(index: number): boolean {
    return (this.days().length - 1 - index) % 7 === 0;
  }

  onKeydown(event: KeyboardEvent): void {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const last = this.days().length - 1;
    this.shown.update(at => (at === null ? last : Math.min(last, Math.max(0, at + step))));
  }
}

/** The lowest 2, 4 or 10 times a power of ten that holds `max`, so the middle line is a whole number. */
export function niceTop(max: number): number {
  for (let power = 1; ; power *= 10) {
    for (const step of [2, 4, 10]) {
      if (step * power >= max) return step * power;
    }
  }
}
