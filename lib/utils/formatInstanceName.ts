export function formatInstanceName(name: string) {
  return name.replace(/\s*-\s*WhatsApp\s*$/i, '').trim();
}
