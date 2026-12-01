export function memberSlug(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().split(/[\s/]+/).filter(Boolean).join('-'); // '/' quebra o id do documento no Firestore
}
