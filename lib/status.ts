export const STATUS_LABEL: Record<string, string> = {
  pending_payment: "Awaiting payment",
  confirmed: "Confirmed",
  retailer_accepted: "Accepted by store",
  picking: "Being picked",
  ready: "Ready for collection",
  driver_assigned: "Driver assigned",
  collected: "Collected",
  en_route: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed: "Failed",
  returned: "Returned",
};

export const HAPPY_PATH = ["confirmed", "retailer_accepted", "picking", "ready", "driver_assigned", "collected", "en_route", "delivered"];
