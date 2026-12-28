import { Component, computed, input } from '@angular/core';
import { isColor, tokenValue } from './token-value';

export interface TokenRow {
  name: string;
  use?: string;
}

@Component({
  selector: 'app-ds-token-table',
  template: `
    <div class="scroll" tabindex="0" role="region" [attr.aria-label]="label()">
      <table>
        <thead>
          <tr>
            @if (hasColors()) {
              <th scope="col" class="text-label-large">Color</th>
            }
            <th scope="col" class="text-label-large">Token</th>
            <th scope="col" class="text-label-large">Value</th>
            @if (hasUses()) {
              <th scope="col" class="text-label-large">Used for</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of resolved(); track row.name) {
            <tr [attr.data-token]="row.name">
              @if (hasColors()) {
                <td>
                  @if (row.color) {
                    <span class="swatch" [style.background]="'var(' + row.name + ')'"></span>
                  }
                </td>
              }
              <td class="text-body-medium"><code>{{ row.name }}</code></td>
              <td class="text-body-medium" data-value>{{ row.value }}</td>
              @if (hasUses()) {
                <td class="text-body-medium">{{ row.use }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styleUrl: './table.scss',
})
export class TokenTableComponent {
  label = input('Tokens');
  tokens = input.required<TokenRow[]>();

  readonly resolved = computed(() => this.tokens().map(row => {
    const value = tokenValue(row.name);
    return { ...row, value, color: isColor(value) };
  }));
  readonly hasColors = computed(() => this.resolved().some(row => row.color));
  readonly hasUses = computed(() => this.tokens().some(row => row.use));
}
