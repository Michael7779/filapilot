import { prisma } from "../prisma.js";

// Lagervorschlag beim Anlegen der Spulen: in welches Lager gehoeren die Spulen der Person, von der der Wunsch stammt?
// Vorgeschlagen werden ausschliesslich Lager, in die der anfragende Nutzer selbst schreiben darf (`editable`).
// Reihenfolge: 1. das Lager traegt ihren Namen, 2. sie ist dort Besitzer - je weniger Mitbesitzer, desto eher ist es ihres
// (wer ein Lager anlegt, wird Besitzer, ein Admin steht deshalb oft in fremden Lagern), 3. sie darf dort bearbeiten.
// Bei Gleichstand entscheidet der Name des Lagers.

interface Wish {
  id: string;
  addedByUserId: string | null;
  addedByName: string;
}

// "Marcus", "Lager Marcus" und "Marcus Regal" gehoeren zu "Marcus"
function namedAfter(inventoryName: string, person: string): boolean {
  const lager = inventoryName.trim().toLowerCase();
  const name = person.trim().toLowerCase();
  return lager === name || lager.split(/[^\p{L}\p{N}]+/u).some((word) => word === name || word === `${name}s`);
}

interface Memberships {
  roles: Map<string, string>;
  owners: Map<string, number>;
}

// Kleinere Werte sind besser; null = dieses Lager hat nichts mit der Person zu tun
function scoreOf(wish: Wish, inventory: { id: string; name: string }, position: number, members: Memberships): number[] | null {
  const role = members.roles.get(`${wish.addedByUserId}:${inventory.id}`);
  const named = namedAfter(inventory.name, wish.addedByName);
  if (!named && !role) {
    return null;
  }
  return [named ? 0 : 1, role === "OWNER" ? 0 : 1, members.owners.get(inventory.id) ?? 0, position];
}

function compareScores(left: readonly number[], right: readonly number[]): number {
  const differs = left.findIndex((value, index) => value !== right[index]);
  return differs < 0 ? 0 : (left[differs] ?? 0) - (right[differs] ?? 0);
}

function bestInventory(wish: Wish, editable: readonly { id: string; name: string }[], members: Memberships): string | null {
  const ranked = editable
    .map((inventory, position) => ({ id: inventory.id, score: scoreOf(wish, inventory, position, members) }))
    .filter((entry): entry is { id: string; score: number[] } => entry.score !== null)
    .sort((left, right) => compareScores(left.score, right.score));
  return ranked[0]?.id ?? null;
}

// Wunsch-ID -> Lager-ID. `editable` ist nach Namen sortiert.
export async function suggestInventories(editable: readonly { id: string; name: string }[], wishes: readonly Wish[]): Promise<Map<string, string>> {
  const memberships = await prisma.inventoryMember.findMany({
    where: { inventoryId: { in: editable.map((inventory) => inventory.id) }, role: { in: ["OWNER", "EDITOR"] } },
    select: { userId: true, inventoryId: true, role: true }
  });
  const roles = new Map(memberships.map((entry) => [`${entry.userId}:${entry.inventoryId}`, entry.role]));
  const owners = new Map<string, number>();
  for (const entry of memberships) {
    if (entry.role === "OWNER") {
      owners.set(entry.inventoryId, (owners.get(entry.inventoryId) ?? 0) + 1);
    }
  }

  const suggestions = new Map<string, string>();
  for (const wish of wishes) {
    const best = bestInventory(wish, editable, { roles, owners });
    if (best) {
      suggestions.set(wish.id, best);
    }
  }
  return suggestions;
}
