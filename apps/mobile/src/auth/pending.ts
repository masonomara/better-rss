let name = '';

export const pending = {
  setName(value: string | undefined): void {
    name = value ?? '';
  },
  takeName(): string {
    return name;
  },
  clear(): void {
    name = '';
  },
};
