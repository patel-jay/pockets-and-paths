export function uniqueTestAddress(): string {
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 16).match(/.{4}/g)!;
  return `2001:db8:${suffix.join(':')}`;
}
