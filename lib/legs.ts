// Human labels for one store's delivery leg (fulfilment stage first, then delivery stage).
export function legStage(fulfilment: string, delivery: string): { label: string; tone: "pending" | "approved" | "suspended" } {
  if (fulfilment === "rejected") return { label: "Could not be fulfilled", tone: "suspended" };
  if (delivery === "failed") return { label: "Delivery failed", tone: "suspended" };
  if (delivery === "returned") return { label: "Returned", tone: "suspended" };
  if (fulfilment === "new") return { label: "Waiting for the store", tone: "pending" };
  if (fulfilment === "accepted") return { label: "Accepted by the store", tone: "approved" };
  if (fulfilment === "picking") return { label: "Being picked", tone: "approved" };
  switch (delivery) {
    case "unassigned": return { label: "Ready, finding a driver", tone: "pending" };
    case "assigned": return { label: "Driver assigned", tone: "approved" };
    case "collected": return { label: "Collected by the driver", tone: "approved" };
    case "en_route": return { label: "On the way", tone: "approved" };
    case "delivered": return { label: "Delivered", tone: "approved" };
    default: return { label: delivery, tone: "pending" };
  }
}

export const VEHICLES = ["Motorbike", "Car", "Bakkie", "Bicycle", "On foot"];

export function mapsLink(address: string, lat?: number | null, lon?: number | null) {
  const dest = lat && lon ? `${lat},${lon}` : encodeURIComponent(`${address}, Thohoyandou, Limpopo`);
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
}
