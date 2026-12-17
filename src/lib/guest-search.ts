export function searchText(value: unknown): string {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function matchesGuestSearch(guest: { nombre?: unknown; cedula?: unknown; institucion?: unknown; tipo?: unknown; correo?: unknown; telefono?: unknown; esPrensa?: boolean }, query: string): boolean {
  const search = searchText(query).trim();
  if (!search) return true;
  const text = [guest.nombre, guest.institucion, guest.tipo, guest.correo, guest.telefono, guest.esPrensa ? 'Prensa' : ''].map(searchText).join(" ");
  const document = search.replace(/[^a-z0-9]/g, "");
  return search.split(/\s+/).every(word => text.includes(word)) ||
    (!!document && [guest.cedula, guest.telefono].some(value => searchText(value).replace(/[^a-z0-9]/g, "").includes(document)));
}
