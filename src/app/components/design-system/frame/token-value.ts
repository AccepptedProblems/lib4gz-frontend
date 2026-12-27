export function tokenValue(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function isColor(value: string): boolean {
  return value !== '' && CSS.supports('color', value);
}
