import { useState } from "react";
import { sizzleProductLabel, type SizzleWish } from "@filapilot/shared";
import type { GroupOrder } from "../../hooks/useGroupOrder.js";
import { useAuthStore } from "../../stores/useAuthStore.js";
import { SendWishesDialog } from "./SendWishesDialog.js";

interface SendSizzleDialogProps {
  order: GroupOrder;
  wishes: readonly SizzleWish[];
  onClose: () => void;
  onDone: () => void;
}

// Die eigenen offenen Wuensche, die noch nicht in der Bestellliste stehen
export function SendSizzleDialog({ order, wishes, onClose, onDone }: SendSizzleDialogProps): React.JSX.Element | null {
  const userId = useAuthStore((state) => state.user?.id);
  const [chosen, setChosen] = useState<string | null>(null);
  // Beim Oeffnen festgehalten: das Schicken entfernt die Eintraege aus der Liste
  const [sendable] = useState(() =>
    wishes
      .filter((wish) => wish.addedByUserId === userId && wish.status === "OPEN" && !wish.inOrder)
      .map((wish) => ({ id: wish.id, title: sizzleProductLabel(wish.product), quantity: wish.quantity }))
  );
  const connection = order.sources.find((source) => source.connectionId === chosen) ?? order.sources[0];
  if (!connection) {
    return null;
  }
  return (
    <SendWishesDialog
      key={connection.connectionId}
      kind="sizzle"
      connection={connection}
      connections={order.sources}
      onConnection={setChosen}
      wishes={sendable}
      onClose={onClose}
      onDone={onDone}
    />
  );
}
