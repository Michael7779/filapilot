import { useEffect, useState } from "react";
import type { WishlistItem } from "@filapilot/shared";
import type { GroupOrder } from "../../hooks/useGroupOrder.js";
import { useAuthStore } from "../../stores/useAuthStore.js";
import { SendWishesDialog } from "./SendWishesDialog.js";
import { TakeoverDialog } from "./TakeoverDialog.js";

export type GroupDialog = "send" | "takeover" | null;

interface WishlistGroupDialogsProps {
  dialog: GroupDialog;
  order: GroupOrder;
  // Die gerade angezeigte Liste
  items: readonly WishlistItem[];
  onClose: () => void;
  onDone: () => void;
}

// Die eigenen Wuensche, die sich noch schicken lassen
function SendDialog({ order, items, onClose, onDone }: Omit<WishlistGroupDialogsProps, "dialog">): React.JSX.Element | null {
  const userId = useAuthStore((state) => state.user?.id);
  const [chosen, setChosen] = useState<string | null>(null);
  // Beim Oeffnen festgehalten: das Schicken entfernt die Eintraege aus der Liste
  const [wishes, setWishes] = useState<WishlistItem[] | null>(null);
  useEffect(() => {
    setWishes(items.filter((item) => item.addedByUserId === userId && item.status !== "DONE" && !item.stockedAt));
    // Stand beim Oeffnen
  }, []);
  const connection = order.sources.find((source) => source.connectionId === chosen) ?? order.sources[0];
  if (!wishes || !connection) {
    return null;
  }
  return (
    <SendWishesDialog
      key={connection.connectionId}
      kind="filament"
      connection={connection}
      connections={order.sources}
      onConnection={setChosen}
      wishes={wishes}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

export function WishlistGroupDialogs({ dialog, ...props }: WishlistGroupDialogsProps): React.JSX.Element | null {
  const { order, items, onClose, onDone } = props;
  if (dialog === "send" && !order.group) {
    return <SendDialog {...props} />;
  }
  if (dialog !== "takeover" || !order.group) {
    return null;
  }
  const me = order.group.me.userId;
  const mine = items.filter((item) => item.addedByUserId === me && item.kind === "FILAMENT" && item.inOrder && !item.stockedAt);
  return <TakeoverDialog connection={order.group} items={mine} onClose={onClose} onDone={onDone} />;
}
