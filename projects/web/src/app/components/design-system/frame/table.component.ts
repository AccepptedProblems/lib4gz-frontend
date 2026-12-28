import { Component, input } from '@angular/core';

@Component({
  selector: 'app-ds-table',
  template: `
    <div class="scroll" tabindex="0" role="region" [attr.aria-label]="label()">
      <table>
        <thead>
          <tr>
            @for (column of columns(); track column) {
              <th scope="col" class="text-label-large">{{ column }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track $index) {
            <tr>
              @for (cell of row; track $index; let i = $index) {
                <td class="text-body-medium">
                  @if (code().includes(i) && cell) {
                    <code>{{ cell }}</code>
                  } @else {
                    {{ cell }}
                  }
                </td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styleUrl: './table.scss',
})
export class TableComponent {
  label = input.required<string>();
  columns = input.required<string[]>();
  rows = input.required<string[][]>();
  code = input<number[]>([0]);
}
