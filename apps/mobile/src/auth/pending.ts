let password = '';
let name = '';

export const pending = {
  setPassword(value: string): void {
    password = value;
  },
  takePassword(): string {
    return password;
  },
  setName(value: string | undefined): void {
    name = value ?? '';
  },
  takeName(): string {
    return name;
  },
  clear(): void {
    password = '';
    name = '';
  },
};
